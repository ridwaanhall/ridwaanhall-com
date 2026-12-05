import assert from "node:assert/strict";
import { test } from "node:test";

import { RAIL_AREAS, isCurrent, railAreas } from "@/lib/admin/rail-groups";
import { ADMIN_ENTRIES, ADMIN_GROUPS } from "@/lib/admin/registry";

test("every registry group sits in exactly one rail area", () => {
  const placed = RAIL_AREAS.flatMap((area) => area.groups);
  assert.deepEqual([...placed].sort(), [...ADMIN_GROUPS].sort());
  assert.equal(new Set(placed).size, placed.length);
});

test("an unfiltered rail offers every screen once, vocabularies folded", () => {
  const areas = railAreas(undefined);
  const rows = areas.flatMap((area) => area.items);
  const vocab = rows.find((row) => row.key === "vocabularies");
  assert.ok(vocab);
  const sectioned = ADMIN_ENTRIES.filter((entry) => entry.section).length;
  assert.equal(vocab.total, sectioned);
  assert.equal(new Set(rows.map((row) => row.key)).size, rows.length);
});

test("a narrowed account sees only its areas", () => {
  const areas = railAreas(new Set(["blog-post"]));
  assert.deepEqual(areas.map((a) => a.title), ["Content"]);
  assert.deepEqual(areas[0].items.map((i) => i.key), ["blog-post"]);
});

test("current matches a prefix on a segment boundary only", () => {
  const row = { matches: ["/admin/blog-post"] };
  assert.ok(isCurrent(row, "/admin/blog-post"));
  assert.ok(isCurrent(row, "/admin/blog-post/new"));
  assert.ok(!isCurrent(row, "/admin/blog-post-x"));
});
