import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

import { sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import {
  actorLabelFor,
  deleteSnapshot,
  diffAccessForLog,
  diffForLog,
  isModeration,
  isRedacted,
  LONG_TEXT,
  MODERATION_MODELS,
  NO_DELETE_SNAPSHOT,
  REDACTED,
  REDACTED_MODELS,
} from "./change-log";
import type { AdminFormModel, FormField } from "./form";
import { changeRows } from "./history-view";
import { formModelFor } from "./models";
import { ADMIN_ENTRIES_BY_KEY } from "./registry";
import { canDeleteComment } from "../data/comment-shapes";

/*
 * A descriptor built here, because the rules are about field kinds and names
 * rather than about any one screen. The columns are never read by the diff --
 * it works on loaded values -- so a stand-in is enough.
 */
const column = {} as PgColumn;
const field = (name: string, kind: FormField["kind"], extra: Partial<FormField> = {}): FormField => ({
  name,
  column,
  label: name,
  kind,
  ...extra,
});

function model(key: string, fields: FormField[], inlines: AdminFormModel["inlines"] = []): AdminFormModel {
  return {
    key,
    from: {} as PgTable,
    pk: column,
    fieldsets: [{ fields }],
    label: (values) => String(values.title ?? ""),
    inlines,
  };
}

const post = model(
  "blog-post",
  [
    field("title", "text"),
    field("slug", "slug"),
    field("body", "rich-text"),
    field("contactEmail", "email"),
    field("apiToken", "text"),
    field("note", "textarea", { logRedact: true }),
    field("cover", "image"),
    field("skills", "many-to-many"),
    field("published", "checkbox"),
  ],
  [
    {
      name: "tasks",
      table: {} as PgTable,
      pk: column,
      parent: column,
      title: "Tasks",
      itemLabel: "task",
      fields: [field("body", "textarea")],
    },
  ],
);

const base = {
  title: "Hello",
  slug: "hello",
  body: "<p>short</p>",
  contactEmail: "a@example.com",
  apiToken: "t1",
  note: "private",
  cover: "media/abc.png",
  skills: ["b", "a"],
  published: false,
};

describe("diffForLog", () => {
  it("omits every unchanged field, so an untouched save diffs to nothing", () => {
    assert.deepEqual(diffForLog(post, { values: base }, { values: { ...base } }), {});
  });

  it("records a changed field as [before, after]", () => {
    const changes = diffForLog(post, { values: base }, { values: { ...base, title: "Bye", published: true } });
    assert.deepEqual(changes, { title: ["Hello", "Bye"], published: [false, true] });
  });

  it("redacts email fields, credential-like names and opted-in fields to a bare marker", () => {
    const changes = diffForLog(
      post,
      { values: base },
      { values: { ...base, contactEmail: "b@example.com", apiToken: "t2", note: "other" } },
    );
    assert.deepEqual(changes, { contactEmail: [REDACTED], apiToken: [REDACTED], note: [REDACTED] });
    // The address itself must not survive anywhere in the stored diff.
    assert.doesNotMatch(JSON.stringify(changes), /b@example\.com/);
  });

  it("redacts every field on the Users screen", () => {
    assert.ok(REDACTED_MODELS.has("user"));
    assert.ok(ADMIN_ENTRIES_BY_KEY.has("user"), "the redacted key is a real registry key");
    const users = formModelFor("user")!;
    for (const one of users.fieldsets.flatMap((set) => set.fields)) {
      assert.equal(isRedacted("user", one), true, one.name);
    }
  });

  it("does not mistake a public credential link for a secret", () => {
    assert.equal(isRedacted("certification", field("credentialUrl", "url")), false);
  });

  it("hashes long text instead of keeping it", () => {
    const long = `<p>${"x".repeat(LONG_TEXT + 10)}</p>`;
    const changes = diffForLog(post, { values: base }, { values: { ...base, body: long } });
    assert.deepEqual(changes.body, [
      "<p>short</p>",
      { len: long.length, sha256: createHash("sha256").update(long).digest("hex") },
    ]);
    assert.ok(!JSON.stringify(changes).includes("xxxxxxxxxx"));
  });

  it("records an image as its storage key", () => {
    const changes = diffForLog(post, { values: base }, { values: { ...base, cover: "media/def.png" } });
    assert.deepEqual(changes.cover, ["media/abc.png", "media/def.png"]);
  });

  it("treats a many-to-many as a set, and logs it sorted", () => {
    assert.deepEqual(diffForLog(post, { values: base }, { values: { ...base, skills: ["a", "b"] } }), {});
    const changes = diffForLog(post, { values: base }, { values: { ...base, skills: ["c", "a", "b"] } });
    assert.deepEqual(changes.skills, [["a", "b"], ["a", "b", "c"]]);
  });

  it("records a create as every non-blank field against null", () => {
    const changes = diffForLog(post, null, { values: { title: "New", slug: "", skills: [], published: false } });
    assert.deepEqual(changes, { title: [null, "New"], published: [null, false] });
  });

  it("summarises inline rows as counts, never their text", () => {
    const before = { values: base, inlines: { tasks: [{ __id: "1", body: "a" }, { __id: "2", body: "b" }, { __id: "3", body: "c" }] } };
    const after = { values: base, inlines: { tasks: [{ __id: "2", body: "B!" }, { __id: "1", body: "a" }, { __id: "4", body: "d" }] } };
    assert.deepEqual(diffForLog(post, before, after), {
      "inline:tasks": { added: 1, removed: 1, changed: 1, reordered: true },
    });
    assert.deepEqual(diffForLog(post, before, { ...before }), {});
  });
});

describe("readers' own words and people's names", () => {
  it("redacts a comment's body and a guestbook message on the real descriptors", () => {
    for (const [key, name] of [["comment", "body"], ["chat-message", "message"]] as const) {
      const form = formModelFor(key)!;
      const one = form.fieldsets.flatMap((set) => set.fields).find((f) => f.name === name)!;
      assert.ok(one, `${key}.${name} exists`);
      assert.equal(isRedacted(key, one), true, `${key}.${name}`);
      const changes = diffForLog(form, { values: { [name]: "my words" } }, { values: { [name]: "edited words" } });
      assert.deepEqual(changes[name], [REDACTED]);
      assert.ok(!JSON.stringify(changes).includes("words"));
    }
  });

  it("redacts a display field (a person's username) on change and on create", () => {
    const author = field("author", "text", { readOnly: "afterCreate", display: sql`1` });
    const withAuthor = model("zz-model", [field("title", "text"), author]);
    assert.equal(isRedacted("zz-model", author), true);
    assert.deepEqual(
      diffForLog(withAuthor, null, { values: { title: "T", author: "someone" } }),
      { title: [null, "T"], author: [REDACTED] },
    );
    assert.ok(!JSON.stringify(diffForLog(withAuthor, null, { values: { author: "someone" } })).includes("someone"));
  });

  it("finds every display field on the real descriptors redacted", () => {
    for (const key of ["comment", "chat-message", "public-access"]) {
      const form = formModelFor(key);
      if (!form) continue;
      for (const one of form.fieldsets.flatMap((set) => set.fields).filter((f) => f.display)) {
        assert.equal(isRedacted(key, one), true, `${key}.${one.name}`);
      }
    }
  });
});

describe("deleteSnapshot", () => {
  it("keeps nothing for comments, guestbook messages and public access", () => {
    for (const key of ["comment", "chat-message", "public-access"]) {
      const form = formModelFor(key)!;
      assert.ok(form, key);
      assert.deepEqual(deleteSnapshot(form, { body: "words", message: "words", user: "someone" }), {}, key);
    }
  });

  it("keeps the label and slug and nothing else", () => {
    assert.deepEqual(deleteSnapshot(post, base), { label: "Hello", slug: "hello" });
  });

  it("keeps nothing for a redacted model, whose label is a person", () => {
    assert.deepEqual(deleteSnapshot(formModelFor("user")!, { username: "someone", email: "x@y.z" }), {});
  });
});

describe("diffAccessForLog", () => {
  const view = { view: true, add: false, change: false, delete: false };
  const edit = { view: true, add: false, change: true, delete: false };

  it("records the role flag and each grant that moved", () => {
    assert.deepEqual(
      diffAccessForLog(
        { isSuperuser: false, grants: { a: view, b: view } },
        { isSuperuser: false, grants: { a: view, b: edit, c: view } },
      ),
      { "grant:b": ["view", "view,change"], "grant:c": ["", "view"] },
    );
  });

  it("leaves grants out when the account becomes a superuser", () => {
    assert.deepEqual(
      diffAccessForLog({ isSuperuser: false, grants: { a: view } }, { isSuperuser: true, grants: null }),
      { isSuperuser: [false, true] },
    );
  });
});

describe("actorLabelFor", () => {
  it("names the actor by display name, falling back to the username, never the email", () => {
    assert.equal(actorLabelFor({ fullName: "Ada L", username: "ada" }), "Ada L");
    assert.equal(actorLabelFor({ fullName: " ", username: "ada" }), "ada");
  });
});

describe("changeRows", () => {
  it("renders before/after, redactions, hashes and inline summaries as strings", () => {
    const rows = changeRows("no-such-screen", {
      title: ["A", "B"],
      email: [REDACTED],
      body: [null, { len: 300, sha256: "abcdef0123456789" }],
      "inline:tasks": { added: 2, removed: 0, changed: 0 },
      "grant:blog-post": ["view", ""],
    });
    assert.deepEqual(rows[0], { label: "title", before: "A", after: "B" });
    assert.equal(rows[1].note, "Changed (values not recorded)");
    assert.match(rows[2].after, /^300 characters/);
    assert.equal(rows[3].note, "2 added");
    assert.equal(rows[4].label, "Grant: Blog posts");
    for (const row of rows) for (const value of Object.values(row)) assert.equal(typeof value, "string");
  });

  it("uses the screen's own field labels while the screen exists", () => {
    const rows = changeRows("blog-post", { title: ["A", "B"] });
    const label = formModelFor("blog-post")!.fieldsets.flatMap((set) => set.fields).find((f) => f.name === "title")?.label;
    assert.equal(rows[0].label, label ?? "title");
  });
});

describe("public-site moderation", () => {
  // Asked exactly as `deleteCommentIn` asks it: the action's own check, then
  // the same check with the capability withdrawn.
  const moderated = (
    comment: { userId: string; isDeleted: boolean },
    viewer: { userId: string; moderate: boolean },
  ) => isModeration(canDeleteComment(comment, viewer), canDeleteComment(comment, { ...viewer, moderate: false }));

  const theirs = { userId: "reader", isDeleted: false };
  const mine = { userId: "staff", isDeleted: false };

  it("logs a moderator deleting someone else's comment", () => {
    assert.equal(moderated(theirs, { userId: "staff", moderate: true }), true);
  });

  it("does not log anyone deleting their own, moderator or not", () => {
    assert.equal(moderated(mine, { userId: "staff", moderate: true }), false);
    assert.equal(moderated(theirs, { userId: "reader", moderate: false }), false);
  });

  it("does not log what was refused, or a comment already gone", () => {
    assert.equal(moderated(theirs, { userId: "other", moderate: false }), false);
    assert.equal(moderated({ ...theirs, isDeleted: true }, { userId: "staff", moderate: true }), false);
  });

  it("logs against real registry keys whose deletes keep no snapshot", () => {
    for (const key of Object.values(MODERATION_MODELS)) {
      assert.ok(ADMIN_ENTRIES_BY_KEY.has(key), `${key} is a registry key`);
      assert.ok(NO_DELETE_SNAPSHOT.has(key), `${key} keeps no delete snapshot`);
    }
  });

  it("labels a pin from the Messages screen's own field", () => {
    const [row] = changeRows(MODERATION_MODELS.message, { isPinned: [false, true] });
    assert.deepEqual(row, { label: "Pinned", before: "No", after: "Yes" });
  });
});
