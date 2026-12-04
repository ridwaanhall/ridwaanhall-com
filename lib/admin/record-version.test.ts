import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  accessVersion,
  isCurrentVersion,
  manyToManyValue,
  postedVersion,
  recordVersion,
  STALE_ACCESS,
  STALE_RECORD,
  VERSION_FIELD,
  type StoredGrant,
} from "./record-version";

describe("recordVersion", () => {
  const values = { title: "A", day: "2024-01-01", org: "x" };
  const rows = { images: [{ __id: "1", alt: "a" }, { __id: "2", alt: "b" }] };

  it("is identical for equal data built separately, whatever the key order", () => {
    const again = { org: "x", day: "2024-01-01", title: "A" };
    const rowsAgain = { images: [{ alt: "a", __id: "1" }, { alt: "b", __id: "2" }] };
    assert.equal(recordVersion(values, rows), recordVersion(again, rowsAgain));
  });

  it("changes when a field changes", () => {
    assert.notEqual(recordVersion(values, rows), recordVersion({ ...values, title: "B" }, rows));
  });

  it("changes when an inline row changes, is reordered, added or removed", () => {
    const base = recordVersion(values, rows);
    assert.notEqual(base, recordVersion(values, { images: [{ __id: "1", alt: "z" }, rows.images[1]] }));
    assert.notEqual(base, recordVersion(values, { images: [rows.images[1], rows.images[0]] }));
    assert.notEqual(base, recordVersion(values, { images: [...rows.images, { __id: "3", alt: "c" }] }));
    assert.notEqual(base, recordVersion(values, { images: [rows.images[0]] }));
  });

  it("treats no inline rows the same as an empty map", () => {
    assert.equal(recordVersion(values), recordVersion(values, {}));
  });
});

describe("the posted version", () => {
  const form = (entries: [string, string][]) => {
    const data = new FormData();
    for (const [name, value] of entries) data.append(name, value);
    return data;
  };

  it("is read from the hidden input, and is absent when missing or blank", () => {
    assert.equal(postedVersion(form([[VERSION_FIELD, "v1"]])), "v1");
    assert.equal(postedVersion(form([["title", "A"]])), null);
    assert.equal(postedVersion(form([[VERSION_FIELD, ""]])), null);
  });

  it("lets a save through only when it matches what is stored now", () => {
    const stored = recordVersion({ title: "A" });
    assert.equal(isCurrentVersion(stored, stored), true);
    assert.equal(isCurrentVersion(recordVersion({ title: "B" }), stored), false);
  });

  it("refuses a post that carried no version rather than skipping the check", () => {
    assert.equal(isCurrentVersion(null, recordVersion({ title: "A" })), false);
    assert.equal(isCurrentVersion(null, ""), false);
  });

  it("refuses with a sentence that carries no row data", () => {
    for (const sentence of [STALE_RECORD, STALE_ACCESS]) {
      assert.match(sentence, /changed since you opened/);
      assert.match(sentence, /Reload the page/);
    }
  });
});

describe("accessVersion", () => {
  const grant = (key: string, view = true, add = false, change = false, del = false): StoredGrant => ({
    key,
    view,
    add,
    change,
    delete: del,
  });
  const rows = [grant("blog"), grant("skill", true, true, true, false)];

  it("is identical whatever order the rows were read in, since they are a set", () => {
    assert.equal(accessVersion(false, rows), accessVersion(false, [...rows].reverse()));
  });

  it("treats a row of four falses as no row at all, as `can` does", () => {
    assert.equal(accessVersion(false, rows), accessVersion(false, [...rows, grant("tag", false)]));
  });

  it("changes when the role changes", () => {
    assert.notEqual(accessVersion(false, rows), accessVersion(true, rows));
  });

  it("changes when any one flag of any grant changes, or a grant appears or goes", () => {
    const base = accessVersion(false, rows);
    for (const flag of ["view", "add", "change", "delete"] as const) {
      const flipped = rows.map((row) => (row.key === "skill" ? { ...row, [flag]: !row[flag] } : row));
      assert.notEqual(base, accessVersion(false, flipped), `flipping ${flag} went unnoticed`);
    }
    assert.notEqual(base, accessVersion(false, [...rows, grant("tag")]));
    assert.notEqual(base, accessVersion(false, [rows[1]]));
  });

  it("does not confuse the same flags on a different screen", () => {
    assert.notEqual(accessVersion(false, [grant("blog")]), accessVersion(false, [grant("tag")]));
  });
});

describe("manyToManyValue", () => {
  const a = "0b6f2c1e-0000-4000-8000-000000000001";
  const b = "7d1e9a40-0000-4000-8000-000000000002";
  const c = "f3a8b2d6-0000-4000-8000-000000000003";

  it("gives the same version whatever order the join rows were read in", () => {
    const one = recordVersion({ title: "A", skills: manyToManyValue([c, a, b]) });
    const two = recordVersion({ title: "A", skills: manyToManyValue([b, c, a]) });
    assert.equal(one, two);
  });

  it("still changes when a link is added or removed", () => {
    const base = recordVersion({ skills: manyToManyValue([a, b]) });
    assert.notEqual(base, recordVersion({ skills: manyToManyValue([a, b, c]) }));
    assert.notEqual(base, recordVersion({ skills: manyToManyValue([a]) }));
  });
});
