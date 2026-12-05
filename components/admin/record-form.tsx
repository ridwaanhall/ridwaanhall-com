"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";

import type { ClientInline, InlineRow } from "@/components/admin/inline-editor";
import { RecordFields } from "@/components/admin/record-fields";
import { recordSections } from "@/components/admin/record-sections";
import { RecordToc } from "@/components/admin/record-toc";
import { useActionSubmit } from "@/components/admin/use-action-submit";
import { useSaveShortcut } from "@/components/admin/use-save-shortcut";
import { useUnsavedGuard } from "@/components/admin/use-unsaved-guard";
import { useDeleteConfirm } from "@/components/admin/delete-dialog";
import { deleteRecord, saveRecord, type SaveResult } from "@/lib/actions/admin";
import type { ClientFieldset, FormValues } from "@/lib/admin/form";
import { recordVersion, VERSION_FIELD } from "@/lib/admin/record-version";
import { notify } from "@/lib/notify";
import { startPageLoading } from "@/lib/utils/page-loading";
import { ERROR_NOTE } from "@/components/admin/control-classes";

/**
 * The change form.
 *
 * A real `<form action={…}>` bound to a server action, so it posts and saves
 * with JavaScript unavailable -- the same property the comment forms have and
 * for the same reason. What JavaScript adds is the toast, the pending state and
 * the field-level errors staying put without a reload -- and `onSubmit`, which
 * dispatches the action itself so React does not reset the form afterwards
 * (see `useActionSubmit`: a reset put every controlled select back to its first
 * option, and the next save posted that).
 *
 * **The wording is the server's.** `saveRecord` returns "Saved." / "Created." /
 * "Deleted." and this hands them straight to `notify()`. Putting the strings in
 * the client would be a second definition of what just happened, which is the
 * duplication the guestbook and comments deliberately avoid.
 *
 * **The layout is derived from the descriptor, not declared in it.** Every form
 * used to be one 768px column, which on a 1440px screen left a third of the
 * window empty and put the save button four thousand pixels below the title.
 * The shape now follows what the fieldsets contain -- see `splitFieldsets` --
 * so a model gets a sensible layout by declaring fields, which is the same
 * bargain the rest of the admin makes.
 */

export function RecordForm({
  modelKey,
  id,
  fieldsets,
  inlines = [],
  inlineRows = {},
  values,
  imageUrls,
  imageAlts,
  label,
  typeLabel,
  canSave,
  canDelete,
  canAddAnother = false,
  deleteWarning,
  listHref,
}: {
  modelKey: string;
  /** `null` when creating. */
  id: string | null;
  fieldsets: ClientFieldset[];
  inlines?: ClientInline[];
  /** The child rows of each inline, keyed by the inline's name. */
  inlineRows?: Record<string, InlineRow[]>;
  values: FormValues;
  /**
   * Stored images, resolved to URLs on the server and keyed by input name.
   *
   * See `imageMeta`: this file is `"use client"`, which puts `Field` in the
   * client bundle with it, and the storage host is not a `NEXT_PUBLIC_`
   * variable -- so the URL has to arrive already built.
   */
  imageUrls?: Record<string, string>;
  imageAlts?: Record<string, string>;
  /** The record, named -- shown quoted in the confirm dialog. */
  label: string;
  /** The model, named -- "Skill", "Message". */
  typeLabel: string;
  /**
   * Whether this account may write the record it is looking at.
   *
   * `view` without `change` is a real grant and the commonest narrow one, so
   * the form has to have a read-only shape. Every fieldset is disabled, the
   * save and delete buttons go, and a line says why -- because the alternative
   * is somebody filling in a long form and finding out at the end.
   *
   * **An affordance, not the gate.** `saveRecord` asks `permits` again on the
   * server, which is what actually refuses the write: a disabled fieldset is a
   * property of the markup, and a server action is a POST endpoint that does
   * not care what the markup said.
   */
  canSave: boolean;
  canDelete: boolean;
  /**
   * Whether "Save and add another" is offered: the actor may add this model.
   * An affordance only -- `saveRecord` asks `permits(add)` again before it
   * honours the intent.
   */
  canAddAnother?: boolean;
  deleteWarning?: string;
  listHref: Route;
}) {
  const [state, action, saving] = useActionState<SaveResult | null, FormData>(
    saveRecord.bind(null, modelKey, id),
    null,
  );
  const onSubmit = useActionSubmit(action);
  const [deleting, startDelete] = useTransition();
  const confirmDelete = useDeleteConfirm();
  const router = useRouter();

  /*
   * Announce each result once.
   *
   * `useActionState` hands back the same object until the next submission, and
   * an effect keyed on it alone fires again on every unrelated re-render. The
   * ref records which result has already been spoken, so a re-render caused by
   * anything else stays silent.
   */
  const announced = useRef<SaveResult | null>(null);
  useEffect(() => {
    if (!state || announced.current === state) return;
    announced.current = state;
    if (state.ok) notify(state.notice, "success");
    else notify(state.error, "error");
  }, [state]);

  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};

  async function onDelete() {
    const confirmed = await confirmDelete({
      title: `Delete this ${typeLabel.toLowerCase()}?`,
      message: deleteWarning ? `${deleteWarning} This cannot be undone.` : "This cannot be undone.",
      detail: label,
      confirmLabel: "Delete",
      cancelLabel: "Keep it",
    });
    if (!confirmed) return;

    startDelete(async () => {
      const result = await deleteRecord(modelKey, id as string);
      if (!result.ok) {
        notify(result.error, "error");
        return;
      }
      // The record is gone, so its own page is not somewhere to stay. The list
      // is refreshed as well: the action revalidated it on the server, but the
      // client cache is what this navigation reads.
      notify(result.notice, "success");
      // No anchor is clicked here, so the loading bar's own listener never sees
      // this one -- and the admin never prerenders, so it is a real wait.
      startPageLoading();
      router.push(listHref);
      router.refresh();
    });
  }

  const busy = saving || deleting;

  /*
   * Read-only disables the same way a save in flight does, so there is one
   * disabled state rather than two that have to agree. `disabled` on the
   * `<fieldset>` rather than on each control: it covers the inputs the admin
   * draws itself as well as the native ones, and a disabled control does not
   * submit -- which is a second reason the save button is gone rather than
   * merely inert.
   */
  const locked = busy || !canSave;
  const version = useMemo(() => recordVersion(values, inlineRows), [values, inlineRows]);
  const formRef = useRef<HTMLFormElement>(null);
  // Derived from the result, not copied into state: the result already is the
  // record of what the save said to do next.
  const leaving = state?.ok ? (state.next ?? null) : null;
  const { readUnsaved } = useUnsavedGuard(formRef, version, { disabled: busy || !canSave || leaving !== null });
  useSaveShortcut(formRef, { disabled: busy || !canSave });
  const intentRef = useRef<HTMLInputElement>(null);

  /*
   * "Save and add another" lands on the add form by a full navigation: the same
   * route would otherwise keep this form's state and offer the record just
   * saved as the next one. `leaving` switches the unsaved guard off first, so
   * the navigation is not met with its own prompt.
   */
  useEffect(() => {
    if (leaving) window.location.assign(leaving);
  }, [leaving]);

  /*
   * Counted by asking, never by listening: the drawn controls set their native
   * inputs from state and fire no `input` event, so an event-driven count would
   * miss exactly the edits the guard exists for. A few comparisons a second on
   * a form is cheap.
   */
  const [unsaved, setUnsaved] = useState(0);
  useEffect(() => {
    if (!canSave) return;
    const timer = window.setInterval(() => setUnsaved(readUnsaved()), 400);
    return () => window.clearInterval(timer);
  }, [canSave, readUnsaved]);

  const sections = useMemo(() => recordSections(fieldsets, inlines), [fieldsets, inlines]);

  function saveAndAdd() {
    const form = formRef.current;
    if (!form || !intentRef.current) return;
    intentRef.current.value = "add";
    form.requestSubmit();
    intentRef.current.value = "";
  }

  return (
    <form ref={formRef} action={action} onSubmit={onSubmit}>
      <div className={sections.length > 1 ? "admin-form" : "admin-form admin-form-single"}>
        {sections.length > 1 && <RecordToc sections={sections} fieldErrors={fieldErrors} />}

        <div className="admin-form-body space-y-12">
          {/* The data this form was drawn from. `saveRecord` recomputes it under a
              row lock and refuses the save when the record has moved on since, so
              a second tab cannot silently write back what it was shown. Outside
              `RecordFields` and server-rendered, so a post before hydration carries
              it too; only an update is compared. */}
          {id !== null && <input type="hidden" name={VERSION_FIELD} value={version} />}
          <input ref={intentRef} type="hidden" name="__intent" defaultValue="" />
          {/* Keyed on the stored data, never the form: the controls seed their state
              once, so a revalidated record has to remount them -- while the form,
              its action state and the "Saved." toast must not remount with them. */}
          <RecordFields
            key={version}
            fieldsets={fieldsets}
            inlines={inlines}
            inlineRows={inlineRows}
            values={values}
            imageUrls={imageUrls}
            imageAlts={imageAlts}
            fieldErrors={fieldErrors}
            locked={locked}
          />

          {/* The form-level message, for a rule no single field owns -- the pin cap,
              or removing your own staff access. Field-level problems are shown at
              the field and summarised here as one line. */}
          {state && !state.ok && (
            <p role="alert" className={ERROR_NOTE}>
              {state.error}
            </p>
          )}
        </div>
      </div>

      {/*
        Sticky, because these forms are long -- a blog post runs to about seven
        thousand pixels. On a phone it sits above the tab bar (see the sheet),
        and says what the page holds rather than leaving the buttons bare.
      */}
      <div className="admin-savebar">
        {canSave ? (
          <span className="admin-savebar-st" role="status">
            {unsaved > 0 ? (
              <>
                <span className="admin-dot" aria-hidden="true" />
                {unsaved} unsaved {unsaved === 1 ? "change" : "changes"}
              </>
            ) : (
              "No unsaved changes"
            )}
            <span className="admin-kbd" aria-hidden="true">
              Ctrl S
            </span>
          </span>
        ) : (
          /*
            The bar keeps its height and its place, so a read-only record is the
            same page with a different sentence in it rather than a page missing
            its footer.
          */
          <span className="admin-savebar-st">
            You can view this {typeLabel.toLowerCase()} but not change it.
          </span>
        )}

        {canDelete && id !== null && (
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className="admin-btn admin-btn-danger"
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        )}

        <Link href={listHref} className="admin-btn admin-btn-ghost">
          {canSave ? "Cancel" : "Back"}
        </Link>

        {canSave && canAddAnother && (
          /*
            Not a submit button: the harnesses and the Ctrl S path both read
            "the" submit button of a form, and this one only differs in the
            intent it sets before it asks the form to submit.
          */
          <button type="button" onClick={saveAndAdd} disabled={busy} className="admin-btn">
            Save and add another
          </button>
        )}

        {canSave && (
          <button type="submit" disabled={busy} className="admin-btn admin-btn-solid">
            {saving ? "Saving…" : id === null ? "Create" : "Save"}
          </button>
        )}
      </div>
    </form>
  );
}
