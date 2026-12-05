import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ADMIN_ENTRIES } from "@/lib/admin/registry";
import { grantsWithin } from "@/lib/auth/grant-scope";
import {
  ADMIN_ACTIONS,
  NO_GRANT,
  can,
  grantableEntries,
  type AdminActor,
  type Grant,
  type Grants,
} from "@/lib/auth/permissions";
import { DEFAULT_STAFF_PRESET, grantsForPreset, presetByKey } from "@/lib/auth/presets";

/**
 * The grant seed's bound, offline.
 *
 * Asserted against the registry and the real default preset, never against a
 * list written here: the keys come from `grantableEntries`, and the expected
 * answer for each is derived through `can` per action rather than by a second
 * copy of the intersection.
 */

const FULL: Grant = { view: true, add: true, change: true, delete: true };
const READ: Grant = { view: true, add: false, change: false, delete: false };

const PRESET = grantsForPreset(presetByKey(DEFAULT_STAFF_PRESET)!);
const GRANTABLE = grantableEntries(ADMIN_ENTRIES);

/** Two screens the default preset writes to, from different groups if it can. */
const WRITTEN = GRANTABLE.filter((entry) => PRESET[entry.key]?.change);
const [FIRST, SECOND] = [WRITTEN[0]!.key, WRITTEN.find((entry) => entry.group !== WRITTEN[0]!.group)!.key];

function actor(overrides: Partial<AdminActor> = {}): AdminActor {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    username: "tester",
    fullName: "Tester",
    email: "tester@example.com",
    isSuperuser: false,
    grants: {},
    ...overrides,
  };
}

/** Whether any action on any screen is granted. */
const grantsAnything = (grants: Grants) =>
  Object.values(grants).some((grant) => ADMIN_ACTIONS.some((action) => grant[action]));

describe("grantsWithin", () => {
  it("has screens to test against", () => {
    assert.ok(WRITTEN.length >= 2, "the default preset writes to at least two screens");
    assert.notEqual(FIRST, SECOND);
  });

  it("keeps the whole preset for a superuser", () => {
    assert.deepEqual(grantsWithin(PRESET, actor({ isSuperuser: true })), PRESET);
  });

  it("gives nothing for an actor who holds only change on Users", () => {
    const usersOnly = actor({ grants: { user: { ...READ, change: true } } });
    const seeded = grantsWithin(PRESET, usersOnly);
    assert.equal(grantsAnything(seeded), false);
    // Every key the preset names is still present, as no grant.
    assert.deepEqual(Object.keys(seeded).sort(), Object.keys(PRESET).sort());
  });

  it("is never wider than the actor, action by action", () => {
    const narrow = actor({
      grants: {
        [FIRST]: FULL,
        [SECOND]: READ,
        user: FULL,
      },
    });
    const seeded = grantsWithin(PRESET, narrow);
    for (const [key, grant] of Object.entries(seeded)) {
      for (const action of ADMIN_ACTIONS) {
        if (grant[action]) {
          assert.ok(can(narrow, key, action), `seeded ${action} on ${key} the actor lacks`);
          assert.ok(PRESET[key]?.[action], `seeded ${action} on ${key} the preset lacks`);
        }
      }
    }
    assert.deepEqual(seeded[FIRST], PRESET[FIRST], "a screen the actor holds fully keeps the preset's row");
    assert.deepEqual(seeded[SECOND], READ, "a screen the actor only reads is seeded read-only");
  });

  it("never seeds a screen the preset leaves out, whatever the actor holds", () => {
    const seeded = grantsWithin(PRESET, actor({ grants: { user: FULL } }));
    assert.deepEqual(seeded.user ?? NO_GRANT, NO_GRANT);
  });

  it("drops a row whose view the actor lacks rather than repairing it", () => {
    const blind = actor({ grants: { [FIRST]: { view: false, add: true, change: true, delete: true } } });
    assert.deepEqual(grantsWithin(PRESET, blind)[FIRST], NO_GRANT);
  });

  it("ignores a stored grant naming a screen the registry does not have", () => {
    const stale = actor({ grants: { "zz-no-such-screen": FULL } });
    assert.deepEqual(grantsWithin({ "zz-no-such-screen": FULL }, stale)["zz-no-such-screen"], NO_GRANT);
  });

  it("does not change the grants it was given", () => {
    const before = structuredClone(PRESET);
    grantsWithin(PRESET, actor({ grants: { [FIRST]: READ } }));
    assert.deepEqual(PRESET, before);
  });
});
