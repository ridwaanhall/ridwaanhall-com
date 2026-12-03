import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { recordVersion } from "./record-version";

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
