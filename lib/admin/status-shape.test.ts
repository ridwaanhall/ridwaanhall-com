import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PROJECT_STATUS_COLOR_TOKENS } from "@/lib/data/project-status";

import { STATUS_SHAPE_TOKENS, statusShape } from "./status-shape";

describe("statusShape", () => {
  it("has a shape for every token a status may carry", () => {
    assert.deepEqual([...STATUS_SHAPE_TOKENS].sort(), [...PROJECT_STATUS_COLOR_TOKENS].sort());
  });

  it("draws an unknown or missing token as the plain outline", () => {
    assert.equal(statusShape("chartreuse"), "open");
    assert.equal(statusShape(null), "open");
    assert.equal(statusShape(""), "open");
  });

  it("separates done, plan and stop", () => {
    assert.equal(statusShape("green"), "done");
    assert.equal(statusShape("zinc"), "plan");
    assert.equal(statusShape("red"), "stop");
  });
});
