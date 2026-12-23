import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { titleSize } from "./title-size";

describe("titleSize", () => {
  it("steps down at each boundary", () => {
    assert.deepEqual([1, 24, 25, 36, 37, 64, 65, 200].map(titleSize), [112, 112, 92, 92, 76, 76, 64, 64]);
  });

  // "Learn ML Algorithms from Scratch" wraps to three lines at 112, which leaves
  // the title against the wordmark and the lead on the footer rule.
  it("keeps a 32-character title off the largest size", () => {
    assert.equal(titleSize("Learn ML Algorithms from Scratch".length), 92);
  });
});
