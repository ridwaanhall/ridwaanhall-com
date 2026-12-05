"use client";

import { useEffect } from "react";

/**
 * `/` puts the cursor in the list's search box.
 *
 * It stands down when the keystroke belongs to something else: a field, a
 * select, anything editable, a modifier held, or a dialog open over the page --
 * a slash typed into a title must stay a slash. It renders nothing, and the
 * search box is a real input, so the page works the same before this arrives.
 */
export function SearchShortcut() {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target;
      if (target instanceof HTMLElement) {
        if (target.isContentEditable) return;
        if (/^(input|textarea|select)$/i.test(target.tagName)) return;
        if (target.closest("[role='dialog'], [role='listbox']")) return;
      }
      // A modal over the page owns the keyboard, wherever focus happens to be.
      if (document.querySelector("[aria-modal='true']")) return;

      const box = document.querySelector<HTMLInputElement>("[data-admin-search]");
      if (!box || box.offsetParent === null) return;
      event.preventDefault();
      box.focus();
      box.select();
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return null;
}
