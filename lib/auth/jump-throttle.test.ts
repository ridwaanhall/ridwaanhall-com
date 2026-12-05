import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { JUMP_CALLS, JUMP_WINDOW_MS, jumpTooFast } from "./jump-throttle";

describe("jumpTooFast", () => {
  it("allows the limit and refuses the next, per account", () => {
    const t = 1_000_000;
    for (let i = 0; i < JUMP_CALLS; i++) assert.equal(jumpTooFast("a", t + i), false);
    assert.equal(jumpTooFast("a", t + JUMP_CALLS), true);
    assert.equal(jumpTooFast("b", t + JUMP_CALLS), false);
  });

  it("lets an account back in once the window has passed", () => {
    const t = 5_000_000;
    for (let i = 0; i < JUMP_CALLS; i++) jumpTooFast("c", t);
    assert.equal(jumpTooFast("c", t + 1), true);
    assert.equal(jumpTooFast("c", t + JUMP_WINDOW_MS + 1), false);
  });
});
