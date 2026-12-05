import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { countChanged, formSnapshot } from "./form-snapshot";

const build = (entries: [string, string | File][]) => {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
};

describe("formSnapshot", () => {
  it("is equal for the same entries built separately", () => {
    assert.equal(
      formSnapshot(build([["a", "1"], ["b", "2"]])),
      formSnapshot(build([["a", "1"], ["b", "2"]])),
    );
  });

  it("differs when a value changes", () => {
    assert.notEqual(formSnapshot(build([["a", "1"]])), formSnapshot(build([["a", "2"]])));
  });

  it("differs when an entry is added or removed", () => {
    const base = build([["a", "1"]]);
    assert.notEqual(formSnapshot(base), formSnapshot(build([["a", "1"], ["b", ""]])));
    assert.notEqual(formSnapshot(build([["a", "1"], ["b", "2"]])), formSnapshot(base));
  });

  it("differs when repeated values are reordered", () => {
    assert.notEqual(
      formSnapshot(build([["t", "x"], ["t", "y"]])),
      formSnapshot(build([["t", "y"], ["t", "x"]])),
    );
  });

  it("treats an empty file input as no change", () => {
    const empty = new File([], "");
    assert.equal(formSnapshot(build([["a", "1"], ["img", empty]])), formSnapshot(build([["a", "1"]])));
  });

  it("treats a chosen file as a change", () => {
    const file = new File(["abc"], "p.png");
    assert.notEqual(formSnapshot(build([["img", new File([], "")]])), formSnapshot(build([["img", file]])));
    assert.notEqual(
      formSnapshot(build([["img", file]])),
      formSnapshot(build([["img", new File(["abcd"], "p.png")]])),
    );
  });
});

describe("countChanged", () => {
  it("counts fields, not entries", () => {
    const a = JSON.stringify([["title", "A"], ["tags", "1"], ["tags", "2"]]);
    const b = JSON.stringify([["title", "A"], ["tags", "1"], ["tags", "3"], ["tags", "4"]]);
    assert.equal(countChanged(a, a), 0);
    assert.equal(countChanged(a, b), 1);
    assert.equal(countChanged(a, JSON.stringify([["title", "B"], ["tags", "1"], ["tags", "2"]])), 1);
    assert.equal(countChanged(a, "[]"), 2);
  });
});
