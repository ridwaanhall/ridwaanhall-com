import assert from "node:assert/strict";
import { test } from "node:test";

import { PUBLIC_PAGE, publicUrlFor } from "@/lib/admin/public-url";
import { ADMIN_ENTRIES_BY_KEY } from "@/lib/admin/registry";

test("the overview and a mapped screen have a public page", () => {
  assert.equal(publicUrlFor("/admin"), "/");
  assert.equal(publicUrlFor("/admin/blog-post/abc"), "/blog");
  assert.equal(publicUrlFor("/admin/access"), null);
});

test("every mapped key is a real screen", () => {
  for (const key of Object.keys(PUBLIC_PAGE)) {
    assert.ok(ADMIN_ENTRIES_BY_KEY.has(key), key);
  }
});
