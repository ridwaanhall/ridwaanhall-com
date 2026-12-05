"use client";

import { useCallback, useState } from "react";

import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { DeleteDialogProvider } from "@/components/admin/delete-dialog";
import { JumpPalette } from "@/components/admin/jump-palette";
import { RAIL_COOKIE, RAIL_MAX_AGE, RAIL_MINI } from "@/lib/admin/rail";

/**
 * The admin's frame: the rail, and the column beside it. The rail sticks and the
 * column takes the rest, so neither needs to know the other's width.
 *
 * A client component for one piece of state -- whether the rail is collapsed --
 * and everything else passes straight through. `topbar` and `children` arrive
 * as `ReactNode`, which is what keeps every page and the topbar itself server
 * components: they are rendered on the server and handed here already-formed,
 * so nothing holding a Drizzle column ever crosses the boundary.
 *
 * **The state starts on the server.** `app/admin/layout.tsx` reads the cookie
 * and seeds `initialMini`, so the first paint is already the right width. The
 * alternative -- `localStorage` in an effect -- paints 16rem and then snaps to
 * 4.5rem on every full page load, which is a flash on the one route that never
 * gets a prerendered shell.
 *
 * **Writing it back is `document.cookie`, deliberately.** A server action would
 * be a round trip and a re-render for a preference the browser can record by
 * itself, and cookies cannot be set during render at all -- Next's own
 * documentation is explicit that `.set` belongs in a server function or a route
 * handler. Nothing on the server reads this until the next request, by which
 * time the browser has sent it.
 *
 * The cookie's *name* comes from `lib/admin/rail.ts` rather than from here, and
 * that is not tidiness: this module is `"use client"`, so a constant exported
 * from it reaches the layout as a client reference instead of a string. It is
 * written up there.
 */
export function AdminShell({
  signedInAs,
  isSuperuser,
  initialMini,
  permitted,
  addable,
  counts,
  topbar,
  children,
}: {
  signedInAs: string;
  /**
   * Which of the two roles this account holds.
   *
   * Computed in `app/admin/layout.tsx` and passed down, like `permitted`
   * beside it and for the same reason: the answer needs the session and the
   * database, `lib/auth/staff.ts` is `server-only`, and the rail is a client
   * component. A boolean rather than a `SiteRole`, because that is the shape
   * the row is in -- staff is the floor for reaching this admin at all.
   */
  isSuperuser: boolean;
  initialMini: boolean;
  /**
   * The registry keys this account may open, in registry order.
   *
   * Passed straight through to the rail. A plain array rather than a `Set`
   * because this is the server/client boundary and a Set arrives as `{}`; the
   * rail builds the Set once on its own side.
   */
  permitted: string[];
  /**
   * The keys this account may add to, for the palette's "New" actions --
   * `permits(add)` asked on the server, passed as an array for the same reason.
   */
  addable: string[];
  /** Row counts the rail shows beside a few screens; a plain object, for the same reason. */
  counts: Record<string, number>;
  topbar: React.ReactNode;
  children: React.ReactNode;
}) {
  const [mini, setMini] = useState(initialMini);

  const toggle = useCallback(() => {
    const next = !mini;
    setMini(next);
    /*
     * Not `httpOnly`: this is the one cookie here the client has to be able to
     * write. `secure` only where it can be honoured -- adding it on plain HTTP
     * makes the browser drop the cookie outright, which in development reads as
     * a rail that forgets on every reload.
     */
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${RAIL_COOKIE}=${next ? RAIL_MINI : "full"}; path=/; max-age=${RAIL_MAX_AGE}; samesite=lax${secure}`;
  }, [mini]);

  return (
    <div className="admin-shell">
      <AdminSidebar
        signedInAs={signedInAs}
        isSuperuser={isSuperuser}
        permitted={permitted}
        counts={counts}
        mini={mini}
        onToggleMini={toggle}
      />
      <div className="admin-col">
        {topbar}
        <DeleteDialogProvider>{children}</DeleteDialogProvider>
      </div>
      <JumpPalette permitted={permitted} addable={addable} />
    </div>
  );
}
