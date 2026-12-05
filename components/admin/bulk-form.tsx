"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { AdminSelect } from "@/components/admin/controls/select";
import { useDeleteConfirm } from "@/components/admin/delete-dialog";
import { bulkRecords, type BulkResult } from "@/lib/actions/admin";
import { nameList, type BulkOffer } from "@/lib/admin/bulk";
import type { FilterChoice } from "@/lib/admin/list";
import { notify } from "@/lib/notify";
import { useHydrated } from "@/lib/utils/use-hydrated";

/** The row boxes this form owns. They are plain inputs the server rendered. */
const ROW_BOX = 'input[type="checkbox"][name="ids"]';

/** Clear every row box and the header's, mixed state included. */
function untick(form: HTMLFormElement | null) {
  for (const box of form?.querySelectorAll<HTMLInputElement>(`${ROW_BOX}, [data-select-all]`) ?? []) {
    box.checked = false;
    box.indeterminate = false;
  }
}

/**
 * A changelist's rows as a form, and the bar that acts on the ticked ones.
 *
 * **A real form posting to a real action.** Each row's box is an
 * `<input type="checkbox" name="ids">` the server rendered, and every button
 * in the bar is a submit button carrying `op`, so a selection posts and is
 * acted on before this bundle has arrived. What hydration adds is the count,
 * the select-all box, Clear, and asking before a delete -- which before
 * hydration is a box beside the button that has to be ticked, because the
 * action refuses a delete nobody confirmed.
 *
 * The count is asked of the DOM on every change rather than tracked: the boxes
 * are uncontrolled, and a list revalidated after the action keeps the same
 * inputs, so there is no second copy of the selection to fall out of step.
 *
 * `onSubmit` dispatches the action itself, as `useActionSubmit` does, so React
 * does not reset the form afterwards -- the status picker is controlled.
 */
export function BulkForm({
  modelKey,
  label,
  labelPlural,
  offer,
  statuses,
  children,
}: {
  modelKey: string;
  label: string;
  labelPlural: string;
  offer: BulkOffer;
  /** The status vocabulary, in its own order, where `offer.status`. */
  statuses: FilterChoice[];
  children: React.ReactNode;
}) {
  const [state, action, pending] = useActionState<BulkResult | null, FormData>(
    bulkRecords.bind(null, modelKey),
    null,
  );
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  const [count, setCount] = useState(0);
  const [status, setStatus] = useState("");
  const confirmDelete = useDeleteConfirm();

  const boxes = () => [...(formRef.current?.querySelectorAll<HTMLInputElement>(ROW_BOX) ?? [])];
  const recount = () => setCount(boxes().filter((box) => box.checked).length);

  // Announced once per result; a success clears the selection it acted on.
  const announced = useRef<BulkResult | null>(null);
  useEffect(() => {
    if (!state || announced.current === state) return;
    announced.current = state;
    if (state.ok) {
      notify(state.notice, "success");
      untick(formRef.current);
      window.setTimeout(() => setCount(0));
    } else {
      notify(state.error, "error");
    }
  }, [state]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(form, submitter);

    if (data.get("op") === "delete") {
      const names = boxes()
        .filter((box) => box.checked)
        .map((box) => box.dataset.label ?? "");
      const n = names.length;
      const noun = n === 1 ? label.toLowerCase() : labelPlural.toLowerCase();
      const yes = await confirmDelete({
        title: `Delete ${n} ${noun}?`,
        message: `${nameList(names) || `The selected ${noun}`} and everything that belongs to ${n === 1 ? "it" : "them"} will be removed. Images go only when nothing else uses them. This cannot be undone.`,
        confirmLabel: `Delete ${n}`,
        cancelLabel: n === 1 ? "Keep it" : "Keep them",
      });
      if (!yes) return;
      data.set("confirm", "yes");
    }

    startTransition(() => action(data));
  }

  function clear() {
    untick(formRef.current);
    setCount(0);
  }

  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} onChange={recount} className="admin-bulk-form">
      {/* Shown by the stylesheet while a row box is ticked, so it behaves the
          same before hydration as after and never flashes in on load. */}
      <div className="admin-bulk" role="region" aria-label="Selection">
        <span className="admin-bulk-n" aria-live="polite">
          {hydrated ? `${count} selected` : "With the ticked rows:"}
        </span>

        {offer.status && (
          <span className="admin-bulk-set">
            <AdminSelect
              name="statusId"
              value={status}
              onValueChange={setStatus}
              options={statuses}
              emptyLabel="Choose a status"
              className="admin-select max-w-56 rounded-lg border border-zinc-800 bg-transparent px-3 py-1.5 text-xs text-zinc-200 transition-colors hover:border-zinc-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400"
              triggerClassName="admin-select w-full max-w-56 rounded-lg border border-zinc-800 bg-transparent py-1.5 pl-3 text-xs text-zinc-200 transition-colors hover:border-zinc-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400"
            />
            <button
              type="submit"
              name="op"
              value="status"
              disabled={pending || (hydrated && status === "")}
              className="admin-btn admin-btn-sm"
            >
              Set status
            </button>
          </span>
        )}

        {offer.feature && (
          <>
            <button type="submit" name="op" value="feature" disabled={pending} className="admin-btn admin-btn-sm">
              Feature
            </button>
            <button type="submit" name="op" value="unfeature" disabled={pending} className="admin-btn admin-btn-sm">
              Unfeature
            </button>
          </>
        )}

        {offer.delete && (
          <>
            {/* Before hydration there is no dialog to ask, so the question is a box. */}
            {!hydrated && (
              <label className="admin-bulk-confirm">
                <input type="checkbox" name="confirm" value="yes" className="admin-check" />
                Yes, delete them
              </label>
            )}
            <button
              type="submit"
              name="op"
              value="delete"
              disabled={pending}
              className="admin-btn admin-btn-sm admin-btn-danger"
            >
              {hydrated ? `Delete ${count}` : "Delete"}
            </button>
          </>
        )}

        {hydrated && (
          <button type="button" onClick={clear} className="admin-btn admin-btn-sm admin-btn-ghost admin-push">
            Clear
          </button>
        )}
      </div>

      {children}
    </form>
  );
}

/**
 * The header's box: ticks or clears every row on this page.
 *
 * Only drawn once hydrated -- before that it could not do anything, and a box
 * that does nothing when ticked is worse than none. A row ticked by hand
 * leaves it mixed, which `indeterminate` shows.
 */
export function SelectAll({ label }: { label: string }) {
  const hydrated = useHydrated();
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const box = ref.current;
    const form = box?.form;
    if (!box || !form) return;
    const sync = () => {
      const rows = [...form.querySelectorAll<HTMLInputElement>(ROW_BOX)];
      const ticked = rows.filter((row) => row.checked).length;
      box.checked = rows.length > 0 && ticked === rows.length;
      box.indeterminate = ticked > 0 && ticked < rows.length;
    };
    form.addEventListener("change", sync);
    return () => form.removeEventListener("change", sync);
  }, [hydrated]);

  if (!hydrated) return null;
  return (
    <input
      ref={ref}
      type="checkbox"
      data-select-all
      aria-label={label}
      className="admin-check"
      onChange={(event) => {
        const rows = event.currentTarget.form?.querySelectorAll<HTMLInputElement>(ROW_BOX) ?? [];
        for (const row of rows) row.checked = event.currentTarget.checked;
      }}
    />
  );
}
