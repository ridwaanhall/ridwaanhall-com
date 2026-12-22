import { NextResponse } from "next/server";

import { handle } from "@/lib/api/response";
import type { UserProfile } from "@/lib/auth/profile";
import { getStaffUser } from "@/lib/auth/staff";
import { getViewer } from "@/lib/auth/viewer";

/**
 * Who is signed in, for the parts of a public page that depend on it.
 *
 * Every public page is served as a static document, so the account panel and
 * the comment section cannot learn the reader on the server; they ask here
 * once the page has loaded. One small answer per reader is what lets the page
 * itself be shared by everybody.
 *
 * **Everything is read from the database, per request.** `getViewer` resolves
 * the profile and its capabilities and `getStaffUser` decides whether the
 * admin is offered -- the same two questions the server-rendered panel asked,
 * so a cleared flag or a revoked permission takes effect on the next request
 * rather than when a thirty-day token expires. The token only says who.
 *
 * **Only what the chrome draws.** No email, no superuser flag, no grants, no
 * provider identities: this is fetched by every page, so it is the one
 * response a script running in the reader's own tab is most likely to see.
 * `staff`, `canComment` and `moderate` are hints for the interface; every
 * action re-checks against the database.
 *
 * **Stored by no cache.** The answer differs per cookie, so a
 * shared cache keeping one copy would hand one reader's identity to the next.
 * All three cache headers say `no-store` because Vercel's CDN reads its own
 * two before the standard one, and `Vary: Cookie` covers any cache that
 * ignores all of them. Not prerendered: `auth()` reads the request headers,
 * which stops prerendering under `cacheComponents`. No CORS headers, so
 * another origin cannot read it with the reader's credentials.
 */

type Viewer = {
  userId: string;
  fullName: string;
  username: string;
  profileImage: string | null;
  role: UserProfile["role"];
  staff: boolean;
  canComment: boolean;
  moderate: boolean;
};

const PRIVATE = {
  "Cache-Control": "private, no-store",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  Vary: "Cookie",
};

export const GET = handle(async () => {
  const profile = await getViewer();

  // Built field by field rather than spread from the profile, so a field added
  // to `UserProfile` later does not start shipping to every page by default.
  const viewer: Viewer | null = profile
    ? {
        userId: profile.id,
        fullName: profile.fullName,
        username: profile.username,
        profileImage: profile.profileImage,
        role: profile.role,
        staff: (await getStaffUser()) !== null,
        canComment: profile.can.comment,
        moderate: profile.can.moderateComments,
      }
    : null;

  return NextResponse.json({ viewer }, { headers: PRIVATE });
});
