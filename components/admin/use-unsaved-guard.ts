"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";

import { useConfirm } from "@/components/providers/confirm-dialog";
import { countChanged, formSnapshot } from "@/lib/admin/form-snapshot";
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
 * dialog), in-app anchors -- the rail, the tab bar, the palette's rows (a
 * capture-phase click listener that stops Next's `Link` from ever seeing the
 * click and asks through `useConfirm`) -- and the back and forward buttons.
 *
 * **Back and forward are caught on `popstate` before the router hears it.** A
 * capture listener on `window` runs ahead of the App Router's own (registered
 * without capture), and `stopImmediatePropagation` keeps the router from
 * traversing. The browser has already moved the address by then, so the guard
 * steps straight back with `history.go`, swallows the `popstate` that step
 * raises, and asks; "Leave" repeats the original step with the guard standing
 * aside, and the router traverses as it always would. How far to step is the
 * Navigation API's entry index where the browser has one; elsewhere it is
 * taken as one step back, which is what the button nearly always is.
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
/** The slice of the Navigation API the guard reads, where the browser has it. */
type NavigationLike = {
  currentEntry?: { index: number } | null;
  addEventListener?: (type: "currententrychange", listener: () => void) => void;
  removeEventListener?: (type: "currententrychange", listener: () => void) => void;
};

function unsavedSentence(changed: number): string {
  if (changed <= 0) return "Your changes to this record have not been saved.";
  return `${changed} ${changed === 1 ? "change" : "changes"} to this record ${changed === 1 ? "is" : "are"} not saved.`;
}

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

    const changedNow = () => {
      const form = formRef.current;
      return form && baseline.current !== null ? countChanged(baseline.current, formSnapshot(new FormData(form))) : 0;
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
          message: unsavedSentence(changedNow()),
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

    /*
     * Back and forward. `here` is the history index of this form's own entry,
     * kept current as same-page entries come and go (a contents link adds
     * one); `restoring` marks the step back the guard takes itself, and
     * `leaving` the step it lets through once "Leave" is chosen.
     */
    const navigation = (window as { navigation?: NavigationLike }).navigation;
    const formPath = `${window.location.pathname}${window.location.search}`;
    const onThisPage = () => `${window.location.pathname}${window.location.search}` === formPath;
    let here = navigation?.currentEntry?.index ?? null;
    let restoring = false;
    let leaving = false;
    let restoreTimer = 0;

    function onEntryChange() {
      if (onThisPage()) here = navigation?.currentEntry?.index ?? here;
    }

    function onPopState(event: PopStateEvent) {
      if (restoring) {
        restoring = false;
        window.clearTimeout(restoreTimer);
        event.stopImmediatePropagation();
        return;
      }
      if (leaving || onThisPage() || !isDirty()) return;

      event.stopImmediatePropagation();
      const now = navigation?.currentEntry?.index;
      const delta = here !== null && now !== undefined ? here - now : 1;
      if (delta === 0) return;
      restoring = true;
      // If the step back never raises its popstate, stop waiting for it.
      restoreTimer = window.setTimeout(() => (restoring = false), 1000);
      window.history.go(delta);

      void live.current
        .confirm({
          title: "Leave without saving?",
          message: unsavedSentence(changedNow()),
          label: "Leave",
          variant: "danger",
        })
        .then((yes) => {
          if (!yes) return;
          leaving = true;
          startPageLoading();
          window.history.go(-delta);
        });
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState, true);
    navigation?.addEventListener?.("currententrychange", onEntryChange);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState, true);
      navigation?.removeEventListener?.("currententrychange", onEntryChange);
      window.clearTimeout(restoreTimer);
    };
  }, [formRef]);

  /** How many fields differ from the baseline now; asked, never tracked. */
  return {
    readUnsaved(): number {
      const form = formRef.current;
      if (!form || baseline.current === null) return 0;
      return countChanged(baseline.current, formSnapshot(new FormData(form)));
    },
  };
}
