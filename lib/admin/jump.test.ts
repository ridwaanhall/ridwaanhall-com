import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  JUMP_CAP,
  JUMP_MAX,
  JUMP_MIN,
  likePattern,
  normaliseJumpQuery,
  recordItem,
  shapeJumpResults,
  staticJumpItems,
} from "@/lib/admin/jump";
import { jumpTargets, jumpTitleColumn } from "@/lib/admin/jump-targets";
import { ADMIN_ENTRIES, ADMIN_ENTRIES_BY_KEY, adminPath } from "@/lib/admin/registry";
import type { AdminActor, Grant } from "@/lib/auth/permissions";

/**
 * The jump palette's rules, offline: what a search is allowed to look at, and
 * what comes back. The screens are the registry's and the columns the
 * descriptors', so a list whose first column becomes a body stops being
 * searched here before it is searched in production.
 */

const ID = "0b6d3c1e-8f7a-4a5b-9c2d-1e2f3a4b5c6d";

function actor(grants: Record<string, Partial<Grant>>, isSuperuser = false): AdminActor {
  return {
    id: ID,
    username: "zz-jump",
    fullName: "",
    email: "",
    isSuperuser,
    grants: Object.fromEntries(
      Object.entries(grants).map(([key, grant]) => [
        key,
        { view: false, add: false, change: false, delete: false, ...grant },
      ]),
    ),
  };
}

describe("normaliseJumpQuery", () => {
  it(`runs nothing under ${JUMP_MIN} characters, over ${JUMP_MAX}, or for a non-string`, () => {
    assert.equal(normaliseJumpQuery("u"), null);
    assert.equal(normaliseJumpQuery("  u \r\n"), null);
    assert.equal(normaliseJumpQuery("x".repeat(JUMP_MAX + 1)), null);
    assert.equal(normaliseJumpQuery(42), null);
    assert.equal(normaliseJumpQuery({ toString: () => "universe" }), null);
  });

  it("collapses the whitespace a paste brings", () => {
    assert.equal(normaliseJumpQuery("  uni\r\n  verse "), "uni verse");
  });
});

describe("likePattern", () => {
  it("matches wildcards as themselves", () => {
    assert.equal(likePattern("50%_off\\"), "%50\\%\\_off\\\\%");
  });
});

describe("shapeJumpResults", () => {
  it("keeps only the four fields, links through adminPath, and drops what it cannot link", () => {
    const tag = ADMIN_ENTRIES_BY_KEY.get("tag")!;
    const shaped = shapeJumpResults(
      [
        { model: "tag", id: ID, title: " Python ", body: "never" } as never,
        { model: "tag", id: "1", title: "Not a uuid" },
        { model: "nowhere", id: ID, title: "No screen" },
        { model: "profile", id: ID, title: "A singleton" },
        { model: "tag", id: ID, title: "" },
      ],
      "py",
    );
    assert.deepEqual(shaped, [{ model: "tag", id: ID, title: "Python", href: `${adminPath(tag)}/${ID}` }]);
  });

  it("leads with names that start with the query, then shorter, and caps the total", () => {
    const rows = Array.from({ length: JUMP_CAP + 5 }, (_, i) => ({
      model: "project",
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      title: `My universe ${i}`,
    }));
    rows.push({ model: "project", id: ID, title: "Universe" });
    const shaped = shapeJumpResults(rows, "uni");
    assert.equal(shaped.length, JUMP_CAP);
    assert.equal(shaped[0]?.title, "Universe");
  });

  it("names the screen a record is on", () => {
    assert.equal(recordItem({ model: "project", id: ID, title: "Universe", href: "/admin/project/x" }).hint, "Project");
  });
});

describe("staticJumpItems", () => {
  it("offers only permitted screens, and New only where add is also granted", () => {
    const items = staticJumpItems(["project", "tag"], ["project", "user"], "");
    const ids = items.map((item) => item.id);
    assert.ok(ids.includes("screen:overview"));
    assert.ok(ids.includes("screen:project"));
    assert.ok(ids.includes("add:project"));
    assert.ok(!ids.includes("screen:user"));
    assert.ok(!ids.includes("add:user"), "add on a screen that cannot be viewed is not offered");
    assert.ok(!ids.includes("add:tag"));
  });

  it("never offers New on a singleton or a custom screen", () => {
    const keys = ADMIN_ENTRIES.map((entry) => entry.key);
    const items = staticJumpItems(keys, keys, "");
    for (const entry of ADMIN_ENTRIES.filter((e) => e.singleton || e.custom)) {
      assert.ok(!items.some((item) => item.id === `add:${entry.key}`), entry.key);
    }
  });

  it("filters by label or area", () => {
    const labels = staticJumpItems(["project", "tag"], ["project"], "proj").map((item) => item.label);
    assert.deepEqual(labels, ["Projects", "New project"]);
  });
});

describe("jumpTitleColumn", () => {
  it("never searches what readers wrote", () => {
    for (const key of ["chat-message", "comment", "public-access"]) assert.equal(jumpTitleColumn(key), null, key);
  });

  it("only ever searches a name column, never a body or an address", () => {
    for (const entry of ADMIN_ENTRIES) {
      const column = jumpTitleColumn(entry.key);
      if (!column) continue;
      assert.ok(!/body|email|message|content|html|description|summary/.test(column.name), `${entry.key}: ${column.name}`);
    }
  });
});

describe("jumpTargets", () => {
  it("searches only the screens the actor may view", () => {
    const keys = jumpTargets(actor({ project: { view: true }, tag: { change: false } })).map((t) => t.key);
    assert.deepEqual(keys, ["project"]);
  });

  it("keeps Users and Access for a superuser, whatever a grant says", () => {
    const granted = actor({ user: { view: true } });
    assert.ok(!jumpTargets(granted).some((t) => t.key === "user"));
    const owner = jumpTargets(actor({}, true)).map((t) => t.key);
    assert.ok(owner.includes("user"));
    assert.ok(!owner.includes("chat-message"));
    assert.ok(!owner.includes("comment"));
  });

  it("searches nobody's records for an account with no grants", () => {
    assert.deepEqual(jumpTargets(actor({})), []);
  });
});
