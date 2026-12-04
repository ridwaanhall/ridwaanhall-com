"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Ctrl+S (Cmd+S on a Mac) saves the admin form on screen.
 *
 * **It submits the form, never the action.** `requestSubmit()` is the same path
 * as pressing Save: the browser's own `required` validation runs, the `submit`
 * event reaches `useActionSubmit`, and the FormData is built exactly as a click
 * builds it, hidden `__version` included. Calling the action directly would be
 * a second way to build a save, and the one that drifts.
 *
 * It acts only when nothing else plausibly owns the key:
 *
 * - **never while a modal is open** (the confirm dialog marks itself
 *   `role="dialog"` with `aria-modal="true"`): pressing it behind "Leave
 *   without saving?" submits nothing. The key is still swallowed there, so the
 *   browser's own Save-page dialog does not open on top of ours;
 * - **only when focus is on the page itself, inside this form, or elsewhere in
 *   the admin's `<main>` and not in another form** -- so the rail, the topbar's
 *   search and any other form keep the browser's behaviour;
 * - **not while `disabled`** (a save or delete in flight, or a form that cannot
 *   be saved), and not for a held key's auto-repeat, which would otherwise
 *   queue a second save behind the first.
 *
 * A form Next keeps alive in a hidden `<Activity>` has its effects cleaned up,
 * so its listener is gone; a form that is not rendered (no layout box) is
 * skipped as well, in case that ever stops being true.
 */
const OPEN_MODAL = 'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"]';

export function useSaveShortcut(
  formRef: RefObject<HTMLFormElement | null>,
  { disabled = false }: { disabled?: boolean } = {},
) {
  const live = useRef(disabled);
  // Written in an effect, not during render: the listener reads the latest.
  useEffect(() => {
    live.current = disabled;
  });

  useEffect(() => {
    function focusAllows(form: HTMLFormElement): boolean {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) return true;
      if (form.contains(active)) return true;
      if (active.closest("form")) return false;
      return active.closest("main") !== null;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.isComposing || event.key.toLowerCase() !== "s") return;
      const form = formRef.current;
      if (!form || live.current) return;
      if (form.getClientRects().length === 0) return;
      if (document.querySelector(OPEN_MODAL)) {
        event.preventDefault();
        return;
      }
      if (!focusAllows(form)) return;

      event.preventDefault();
      if (event.repeat) return;
      form.requestSubmit();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formRef]);
}
