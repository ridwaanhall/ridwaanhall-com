"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { jumpSearch } from "@/lib/actions/admin-jump";
import { JUMP_MIN, recordItem, staticJumpItems, type JumpItem, type JumpRecord } from "@/lib/admin/jump";
import { useClosedWhenHidden } from "@/lib/motion/use-closed-when-hidden";
import { useBodyScrollLock } from "@/lib/utils/use-modal";

/** How long typing has to pause before records are asked for. */
const SEARCH_DELAY_MS = 220;

const GLYPH: Record<JumpItem["icon"], string> = {
  record: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5",
  screen: "M4 6h16M4 12h16M4 18h10",
  add: "M12 5v14M5 12h14",
};

/** A keystroke that belongs to a field somebody is typing in. */
function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName);
}

/**
 * Jump: every screen this account may open, "New" for each it may add to, and
 * records by name -- Ctrl K or Cmd K, the rail's button, or the phone's tab.
 *
 * Screens and actions are worked out from `permitted` and `addable`, which the
 * layout computed and passed down as plain arrays, so they cost nothing to
 * offer. **Records are never in the page.** They are asked for as the reader
 * types, from `jumpSearch`, which gates itself and returns names only; a
 * response that arrives after a newer keystroke is dropped.
 *
 * Opening is wired by attribute rather than by prop: anything carrying
 * `data-admin-jump` opens it, which is how the rail and the tab bar reach a
 * component that is not their child. The shortcut stands down while focus is
 * in a field -- Ctrl K in a rich-text box is that editor's -- unless the field
 * is this palette's own, where it closes.
 *
 * Enter clicks the marked row's link rather than pushing the route, so a form
 * with unsaved edits still gets to ask first: its guard listens for clicks.
 */
export function JumpPalette({ permitted, addable }: { permitted: string[]; addable: string[] }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  /*
   * Closed by any navigation, including one a row's link starts after a form
   * asked first: the palette lives in the layout, which a navigation keeps.
   */
  const pathname = usePathname();
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (open) setOpen(false);
  }

  const show = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    setOpen(false);
    const back = opener.current;
    opener.current = null;
    if (back?.isConnected) back.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.isComposing || event.key.toLowerCase() !== "k") return;
      const own = event.target instanceof HTMLElement && event.target.closest("[data-admin-palette]") !== null;
      if (typingIn(event.target) && !own) return;
      event.preventDefault();
      if (own) hide();
      else show();
    }
    function onClick(event: MouseEvent) {
      if (!(event.target instanceof Element) || !event.target.closest("[data-admin-jump]")) return;
      event.preventDefault();
      show();
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onClick);
    };
  }, [show, hide]);

  // A navigation hides the page this was opened over rather than unmounting it.
  useClosedWhenHidden(() => setOpen(false));

  if (!open) return null;
  return <Palette permitted={permitted} addable={addable} onClose={hide} onPick={() => setOpen(false)} />;
}

function Palette({
  permitted,
  addable,
  onClose,
  onPick,
}: {
  permitted: string[];
  addable: string[];
  /** Escape, the scrim: closes and hands focus back to the opener. */
  onClose: () => void;
  /** A row followed: closes, and the page it leads to takes the focus. */
  onPick: () => void;
}) {
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<{ query: string; rows: JumpRecord[] } | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const asked = useRef(0);
  const listId = useId();

  useBodyScrollLock(true);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const trimmed = query.trim();
  const searching = trimmed.length >= JUMP_MIN;

  useEffect(() => {
    if (!searching) return;
    const ticket = ++asked.current;
    const timer = window.setTimeout(() => {
      jumpSearch(trimmed)
        .then((rows) => {
          if (ticket === asked.current) setRecords({ query: trimmed, rows });
        })
        .catch(() => {
          if (ticket === asked.current) setRecords({ query: trimmed, rows: [] });
        });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [trimmed, searching]);

  const items = useMemo(() => {
    const found = searching && records ? records.rows.map(recordItem) : [];
    const all = [...found, ...staticJumpItems(permitted, addable, trimmed)];
    // A group's heading goes above its first row.
    return all.map((item, index) => ({ ...item, heading: index === 0 || all[index - 1]?.group !== item.group }));
  }, [searching, records, permitted, addable, trimmed]);

  const current = Math.min(active, Math.max(items.length - 1, 0));
  const waiting = searching && records?.query !== trimmed;

  function go(index: number) {
    const link = listRef.current?.querySelector<HTMLAnchorElement>(`[data-index="${index}"]`);
    link?.click();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (current + step + items.length) % items.length;
      setActive(next);
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (items.length > 0) go(current);
    } else if (event.key === "Tab") {
      // The input is the palette's one stop; rows are reached by arrow.
      event.preventDefault();
      inputRef.current?.focus();
    }
  }

  return (
    <div className="admin-overlay admin-overlay-top" data-admin-palette onKeyDown={onKeyDown}>
      <div className="admin-scrim" onClick={onClose} aria-hidden="true" />
      <div className="admin-pal" role="dialog" aria-modal="true" aria-label="Jump to">
        <div className="admin-pal-in">
          <svg className="admin-i admin-mute" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={items.length > 0 ? `${listId}-${current}` : undefined}
            aria-label="Jump to a screen or record"
            placeholder="Jump to a screen, a record or an action"
            className="admin-pal-q"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            autoComplete="off"
            spellCheck={false}
          />
          <span className="admin-kbd" aria-hidden="true">
            Esc
          </span>
        </div>

        <div ref={listRef} id={listId} role="listbox" aria-label="Results" className="admin-pal-list">
          {items.map((item, index) => {
            return (
              <div key={item.id} role="presentation">
                {item.heading && (
                  <div className="admin-pal-g" role="presentation">
                    {item.group}
                  </div>
                )}
                <Link
                  id={`${listId}-${index}`}
                  href={item.href as Route}
                  // Dozens of rows are on screen at once; prefetching every one
                  // of them on open would be a burst of requests for one jump.
                  prefetch={false}
                  role="option"
                  aria-selected={index === current}
                  tabIndex={-1}
                  data-index={index}
                  className="admin-pal-i"
                  onMouseMove={() => setActive(index)}
                  onClick={onPick}
                >
                  <svg className="admin-i" viewBox="0 0 24 24" aria-hidden="true">
                    <path d={GLYPH[item.icon]} />
                  </svg>
                  <span className="admin-pal-t">{item.label}</span>
                  <span className="admin-pal-r">{item.hint}</span>
                </Link>
              </div>
            );
          })}
          <p className="admin-pal-note admin-meta" role="status">
            {waiting
              ? "Searching records…"
              : items.length === 0
                ? "Nothing by that name."
                : trimmed.length > 0 && trimmed.length < JUMP_MIN
                  ? `Type ${JUMP_MIN} letters to search records too.`
                  : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
