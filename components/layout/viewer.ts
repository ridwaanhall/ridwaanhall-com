import { useEffect, useState } from "react";

import type { SiteRole } from "@/lib/auth/roles";

export type Viewer = {
  userId: string;
  fullName: string;
  username: string;
  profileImage: string | null;
  role: SiteRole;
  staff: boolean;
  canComment: boolean;
  moderate: boolean;
};

/*
 * One request for the whole document. The navbar draws the account panel twice
 * (the bar and the drawer) and the comment section asks as well; none may fetch
 * on its own. `null` is "signed out"; `undefined` is "not answered yet".
 * Imported by client components only: it holds module state and a hook.
 */
let pending: Promise<Viewer | null> | null = null;
const listeners = new Set<() => void>();

function loadViewer(): Promise<Viewer | null> {
  if (pending) return pending;
  // A failed answer reads as signed out for this render only: dropping the
  // cached promise lets the next mount ask again, so a transient error does
  // not leave a signed-in reader looking signed out until a reload.
  const request: Promise<Viewer | null> = fetch("/api/viewer", { credentials: "same-origin", cache: "no-store" })
    .then(async (response) => {
      const body = response.ok ? ((await response.json()) as { viewer?: Viewer | null }) : null;
      if (!body || !("viewer" in body)) throw new Error("no viewer answer");
      return body.viewer ?? null;
    })
    .catch(() => {
      if (pending === request) pending = null;
      return null;
    });
  pending = request;
  return request;
}

/** Forget the answer and ask again, after something that changes who is signed in. */
export function forgetViewer() {
  pending = null;
  listeners.forEach((listener) => listener());
}

export function useViewer(): Viewer | null | undefined {
  const [viewer, setViewer] = useState<Viewer | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const read = () => {
      loadViewer().then((next) => {
        if (live) setViewer(next);
      });
    };
    read();
    listeners.add(read);
    return () => {
      live = false;
      listeners.delete(read);
    };
  }, []);
  return viewer;
}
