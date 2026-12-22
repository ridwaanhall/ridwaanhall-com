"use client";

import Link from "next/link";

import { AccountMenu } from "@/components/foothill/account-menu";
import { Icon } from "@/components/foothill/icons";
import { Roll } from "@/components/foothill/roll";
import { SignOutButton } from "@/components/sign-out-button";
import { signOutHere } from "@/lib/actions/auth";
import { forgetViewer, useViewer } from "@/components/layout/viewer";
import { GUESTBOOK_ENABLED } from "@/lib/nav";

/**
 * Who is signed in, in the site's chrome.
 *
 * Asked of `/api/viewer` in the browser rather than of the session on the
 * server, because reading the session makes every page that renders it
 * dynamic. Signed out it is a link to `/sign-in`; signed in it is the avatar
 * and its menu, with the admin offered only to an account the endpoint reports
 * as staff -- which it asked of the database, never of the session token.
 */
export function AccountPanel() {
  const viewer = useViewer();

  if (viewer === undefined) return <AccountPanelSkeleton />;

  if (!viewer) {
    return (
      <Link href="/sign-in" className="signin">
        <Roll>Sign in</Roll>
      </Link>
    );
  }

  return (
    <AccountMenu name={viewer.fullName} username={viewer.username} imageUrl={viewer.profileImage} role={viewer.role}>
      {GUESTBOOK_ENABLED && (
        <Link role="menuitem" href="/guestbook">
          <Icon name="msg" />
          Your messages
        </Link>
      )}
      {viewer.staff && (
        <Link role="menuitem" href="/admin">
          <Icon name="layers" />
          Admin
        </Link>
      )}
      {/* A form posting a server action, not a link: signing out is a state
          change, and a `GET` that ends a session is reachable by a prefetch. */}
      <form
        action={async () => {
          try {
            await signOutHere("/");
          } finally {
            forgetViewer();
          }
        }}
      >
        <SignOutButton
          role="menuitem"
          icon={<Icon name="login" />}
          message="You'll be signed out on this device and returned to the home page."
        />
      </form>
    </AccountMenu>
  );
}

/** Holds the slot's width while the session is read, so the bar does not shift. */
export function AccountPanelSkeleton() {
  return <span aria-hidden="true" className="skb" style={{ width: 56, height: 20 }} />;
}
