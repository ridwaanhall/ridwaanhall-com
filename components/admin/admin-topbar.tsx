import Link from "next/link";

import { AdminBreadcrumb } from "@/components/admin/admin-breadcrumb";
import { AdminViewSite } from "@/components/admin/admin-view-site";
import { RolePill } from "@/components/admin/role-pill";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SignOutButton } from "@/components/sign-out-button";
import { signOutHere } from "@/lib/actions/auth";
import { adminRole } from "@/lib/auth/roles";
import type { StaffUser } from "@/lib/auth/staff";

/**
 * The bar above every admin screen.
 *
 * It carries the trail on the left and the account controls on the right. The
 * trail is its own client component: this file has to stay a server component,
 * because sign-out is a form posting a server action rather than a link --
 * signing out is a state change, and a `GET` that ends a session is reachable
 * by a prefetch.
 *
 * Sign-out confirms first, through the same dialog the guestbook and the
 * comment forms use: the button sits at the end of a row that is otherwise all
 * safe controls, and an accidental click costs a round trip through an OAuth
 * provider to undo.
 *
 * **One theme toggle.** The rail does not get a second one -- two visible
 * toggles is the failure `scripts/check-breakpoints.mjs` exists to catch on the
 * public site, and there is no reason for the admin to reintroduce it.
 */
export function AdminTopbar({ user }: { user: StaffUser }) {
  return (
    <header className="admin-top">
      {/* The rail is absent on a phone, so the mark stands in for it. */}
      <Link href="/admin" className="admin-ib admin-top-home" aria-label="Admin home">
        <span className="admin-av" style={{ border: 0 }} aria-hidden="true">
          {user.username.slice(0, 2)}
        </span>
      </Link>

      <AdminBreadcrumb />

      <div className="admin-top-tools">
        {/*
          The name and the role, together, because either alone is half an
          answer: who is signed in, and what that account can do. There is no
          prop to thread -- `staffGate` already read the row this renders.
        */}
        <span className="admin-top-who">
          <span>{user.fullName}</span>
          <RolePill role={adminRole(user.isSuperuser)} />
        </span>

        <AdminViewSite />

        <ThemeToggle iconSize="h-4 w-4" className="admin-ib" />

        <form
          action={async () => {
            "use server";
            await signOutHere("/");
          }}
        >
          <SignOutButton
            message="You'll need to sign in again to reach the admin."
            className="admin-btn admin-btn-sm"
          />
        </form>
      </div>
    </header>
  );
}
