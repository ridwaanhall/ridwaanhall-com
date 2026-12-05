import { ADMIN_ACTIONS, NO_GRANT, can, type AdminActor, type Grant, type Grants } from "@/lib/auth/permissions";

/**
 * A set of grants cut down to what `actor` holds.
 *
 * The grant seed a staff account gets on its first save runs on behalf of
 * whoever pressed Save, and that is not always a superuser: change on Users is
 * a grant like any other. Seeding the whole preset regardless let such an
 * account mint write and delete on every content screen for anybody it ticked
 * as staff -- including a second account of its own. So a seed hands out only
 * what the person handing it out could have done themselves.
 *
 * Pure, like `permissions.ts`, so the rule is tested offline; `grants.ts` is
 * the half that writes it. Every answer goes through `can`, never through
 * `actor.grants`, so the three rules that fail open when skipped still apply:
 * a superuser keeps the whole preset, an unknown key gives nothing, and a
 * `superuserOnly` screen gives nothing to anybody below the role.
 *
 * **No view, no grant.** A preset row always carries view, and an actor holding
 * change on a screen without view reaches nothing there -- the changelist
 * answers not-found. Re-adding view on the way out would hand over a screen the
 * actor cannot open, so such a row is dropped rather than repaired.
 */
export function grantsWithin(grants: Grants, actor: AdminActor): Grants {
  const within: Grants = {};
  for (const [key, grant] of Object.entries(grants)) {
    if (!grant.view || !can(actor, key, "view")) {
      within[key] = NO_GRANT;
      continue;
    }
    const held: Grant = { ...NO_GRANT };
    for (const action of ADMIN_ACTIONS) held[action] = grant[action] && can(actor, key, action);
    within[key] = held;
  }
  return within;
}
