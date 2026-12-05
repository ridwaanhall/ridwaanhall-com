"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useTransition } from "react";

import type { ClientInline, InlineRow } from "@/components/admin/inline-editor";
import { RecordFields } from "@/components/admin/record-fields";
import { useActionSubmit } from "@/components/admin/use-action-submit";
import { useSaveShortcut } from "@/components/admin/use-save-shortcut";
import { useUnsavedGuard } from "@/components/admin/use-unsaved-guard";
import { useConfirm } from "@/components/providers/confirm-dialog";
import { deleteRecord, saveRecord, type SaveResult } from "@/lib/actions/admin";
import type { ClientFieldset, FormValues } from "@/lib/admin/form";
import { recordVersion, VERSION_FIELD } from "@/lib/admin/record-version";
import { notify } from "@/lib/notify";
import { startPageLoading } from "@/lib/utils/page-loading";
import { ERROR_NOTE, PRIMARY_BUTTON, QUIET_BUTTON, SAVE_BAR } from "@/components/admin/control-classes";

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
  deleteWarning?: string;
  listHref: Route;
}) {
  const [state, action, saving] = useActionState<SaveResult | null, FormData>(
    saveRecord.bind(null, modelKey, id),
    null,
  );
  const onSubmit = useActionSubmit(action);
  const [deleting, startDelete] = useTransition();
  const confirm = useConfirm();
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
    const confirmed = await confirm({
      title: `Delete this ${typeLabel.toLowerCase()}?`,
      message: deleteWarning ?? "This cannot be undone.",
      detail: label,
      label: "Delete",
      variant: "danger",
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
  useUnsavedGuard(formRef, version, { disabled: busy || !canSave });
  useSaveShortcut(formRef, { disabled: busy || !canSave });

  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} className="space-y-12">
      {/* The data this form was drawn from. `saveRecord` recomputes it under a
          row lock and refuses the save when the record has moved on since, so
          a second tab cannot silently write back what it was shown. Outside
          `RecordFields` and server-rendered, so a post before hydration carries
          it too; only an update is compared. */}
      {id !== null && <input type="hidden" name={VERSION_FIELD} value={version} />}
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

      {/*
        Sticky, because these forms are long -- a blog post runs to about seven
        thousand pixels, and the save button used to be all of it away from the
        title. The negative margin lets the bar meet the edges of the admin's
        content column rather than floating inside its padding; the `px-*` puts
        the padding back so the buttons stay where they were.

        Opaque rather than translucent: `backdrop-blur` over a scrolling form is
        a repaint of the whole strip on every frame, and the palette has a solid
        background that reads just as well.
      */}
      <div className={SAVE_BAR}>
        {canSave ? (
          <button
            type="submit"
            disabled={busy}
            className={PRIMARY_BUTTON}
          >
            {saving ? "Saving…" : id === null ? "Create" : "Save"}
          </button>
        ) : (
          /*
            The bar keeps its height and its place, so a read-only record is the
            same page with a different sentence in it rather than a page missing
            its footer. Said in the bar the button would be in, which is where
            somebody looks when they want to save.
          */
          <p className="text-sm text-zinc-500">
            You can view this {typeLabel.toLowerCase()} but not change it.
          </p>
        )}

        <Link
          href={listHref}
          className={QUIET_BUTTON}
        >
          {canSave ? "Cancel" : "Back"}
        </Link>

        {canDelete && id !== null && (
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className="ml-auto cursor-pointer rounded-full border border-zinc-800 px-4 py-1.5 text-sm text-red-400 transition-colors hover:border-red-900 hover:bg-red-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 disabled:cursor-default disabled:opacity-60"
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        )}
      </div>
    </form>
  );
}
