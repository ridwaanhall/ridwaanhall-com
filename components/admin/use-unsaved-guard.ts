"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";

import { useConfirm } from "@/components/providers/confirm-dialog";
import { formSnapshot } from "@/lib/admin/form-snapshot";
import { startPageLoading } from "@/lib/utils/page-loading";

/**
 * Ask before leaving an admin form that holds unsaved edits.
 *
 * **Dirty is computed at the moment of leaving**, by serialising the form and
 * comparing it with a baseline -- never tracked from events. The drawn controls
 * (select, date picker, rich-text and list editors) change their native inputs
 * from React state and fire no DOM `input` event, so an event listener would
 * miss exactly the fields that matter.
 *
 * **The baseline is taken in an effect keyed on `version`**, the form's data
 * version, so it runs after the fields have (re)mounted: a save that changed
 * data remounts them and re-baselines; "No changes to save." leaves the form
 * equal to its baseline; a failed save keeps the edits dirty, which is right.
 *
 * Covers: reload, close and external URLs (`beforeunload`, the browser's own
 * dialog), and in-app anchors (a capture-phase click listener that stops Next's
 * `Link` from ever seeing the click and asks through `useConfirm`).
 *
 * **Known limit: the back and forward buttons are not intercepted.** The App
 * Router offers no reliable API for it. `beforeunload` still covers a back that
 * leaves the app.
 *
 * **The click listener is on `window`, not `document`**, because the loading bar
 * starts on any anchor click in a document-level capture listener; window capture
 * runs first, so a cancelled click is stopped before the bar ever sees it and
 * no bar creeps over a page that did not leave.
 *
 * Nothing is asked while `disabled` (a save or delete in flight, or a form that
 * cannot be saved), and navigation the form starts itself -- delete's push, a
 * create's server redirect -- is never intercepted: only anchor clicks are.
 */
export function useUnsavedGuard(
  formRef: RefObject<HTMLFormElement | null>,
  version: string,
  { disabled = false }: { disabled?: boolean } = {},
) {
  const router = useRouter();
  const confirm = useConfirm();
  const baseline = useRef<string | null>(null);
  const live = useRef({ disabled, router, confirm });
  // Written in an effect, not during render: the listeners below read the latest.
  useEffect(() => {
    live.current = { disabled, router, confirm };
  });

  useEffect(() => {
    const form = formRef.current;
    baseline.current = form ? formSnapshot(new FormData(form)) : null;
  }, [formRef, version]);

  useEffect(() => {
    const isDirty = () => {
      const form = formRef.current;
      if (!form || baseline.current === null || live.current.disabled) return false;
      return formSnapshot(new FormData(form)) !== baseline.current;
    };

    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!isDirty()) return;
      event.preventDefault();
      event.returnValue = "";
    }

    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.target && anchor.target !== "_self") return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!isDirty()) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      const href = `${url.pathname}${url.search}${url.hash}`;
      void live.current
        .confirm({
          title: "Leave without saving?",
          message: "Your changes to this record have not been saved.",
          label: "Leave",
          variant: "danger",
        })
        .then((yes) => {
          if (!yes) return;
          // No click reaches the loading bar's own listener a second time.
          startPageLoading();
          live.current.router.push(href as Route);
        });
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("click", onClick, true);
    };
  }, [formRef]);
}
