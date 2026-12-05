import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { recordSections, sectionErrors } from "./record-sections";

const field = (name: string) => ({ name }) as never;

describe("recordSections", () => {
  const sections = recordSections(
    [{ title: "Basics", fields: [field("title"), field("slug")] }, { fields: [field("body")] }],
    [{ name: "images", title: "Images", fields: [] }],
  );

  it("names every fieldset and inline, with distinct ids", () => {
    assert.deepEqual(sections.map((s) => s.title), ["Basics", "Details", "Images"]);
    assert.equal(new Set(sections.map((s) => s.id)).size, 3);
  });

  it("counts a section's own errors and its inline rows' errors", () => {
    const errors = { title: "x", body: "y", "images:0:mediaId": "z", "images:2:alt": "z" };
    assert.deepEqual(sections.map((s) => sectionErrors(s, errors)), [1, 1, 2]);
  });
});
