"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { useBodyScrollLock } from "@/lib/utils/use-modal";

/**
 * The admin's delete confirmation: named, counted, and drawn with the dashed
 * button every destructive action here wears.
 *
 * Its own dialog rather than the site's `useConfirm`, which is shared with the
 * public pages and draws its confirm button solid -- the admin reserves solid
 * for Save. One promise per question, as that one works: the caller awaits a
 * boolean and does its own work after.
 *
 * Focus goes to the button that keeps the records, never the one that deletes
 * them, so a stray Enter cannot carry out what somebody only meant to look at.
 * Tab stays inside the dialog, Escape and the scrim keep the records, and
 * closing hands focus back to whatever opened it.
 */
export type DeleteQuestion = {
  title: string;
  message: string;
  /** The record named, quoted under the message. */
  detail?: string;
  /** "Delete", or "Delete 3". */
  confirmLabel: string;
  /** "Keep it", or "Keep them". */
  cancelLabel: string;
};

const DeleteContext = createContext<((question: DeleteQuestion) => Promise<boolean>) | null>(null);

export function useDeleteConfirm() {
  const ask = useContext(DeleteContext);
  if (!ask) throw new Error("useDeleteConfirm must be used inside <DeleteDialogProvider>");
  return ask;
}

export function DeleteDialogProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<{ question: DeleteQuestion; resolve: (yes: boolean) => void } | null>(null);

  const ask = useCallback(
    (question: DeleteQuestion) =>
      new Promise<boolean>((resolve) => {
        setPending((current) => {
          // A second question while one is open answers the first "no".
          current?.resolve(false);
          return { question, resolve };
        });
      }),
    [],
  );

  const settle = useCallback((yes: boolean) => {
    setPending((current) => {
      current?.resolve(yes);
      return null;
    });
  }, []);

  return (
    <DeleteContext.Provider value={ask}>
      {children}
      {pending && <DeleteDialog question={pending.question} onSettle={settle} />}
    </DeleteContext.Provider>
  );
}

function DeleteDialog({ question, onSettle }: { question: DeleteQuestion; onSettle: (yes: boolean) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  useBodyScrollLock(true);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    keepRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onSettle(false);
        return;
      }
      if (event.key !== "Tab") return;
      const buttons = [...(boxRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
      const first = buttons[0];
      const last = buttons.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!boxRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      if (opener?.isConnected) opener.focus();
    };
  }, [onSettle]);

  return (
    <div className="admin-overlay">
      <div className="admin-scrim" onClick={() => onSettle(false)} aria-hidden="true" />
      <div
        ref={boxRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="admin-delete-title"
        aria-describedby="admin-delete-message"
        className="admin-dlg"
      >
        <h2 id="admin-delete-title" className="admin-t2">
          {question.title}
        </h2>
        <p id="admin-delete-message" className="admin-meta">
          {question.message}
        </p>
        {question.detail && <blockquote className="admin-dlg-detail">{question.detail}</blockquote>}
        <div className="admin-dlg-actions">
          <button ref={keepRef} type="button" className="admin-btn admin-btn-ghost" onClick={() => onSettle(false)}>
            {question.cancelLabel}
          </button>
          <button type="button" className="admin-btn admin-btn-danger" onClick={() => onSettle(true)}>
            {question.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
