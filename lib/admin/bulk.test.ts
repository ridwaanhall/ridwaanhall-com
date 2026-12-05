import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BULK_CAP,
  BULK_OPS,
  bulkFields,
  bulkOffer,
  bulkPermission,
  nameList,
  NO_BULK,
  offers,
  parseBulkRequest,
} from "@/lib/admin/bulk";
import { formModelFor, listModelFor } from "@/lib/admin/models";
import { ADMIN_ENTRIES, ADMIN_ENTRIES_BY_KEY } from "@/lib/admin/registry";
import type { AdminActor, Grant } from "@/lib/auth/permissions";

/**
 * The bulk rules, offline, against the real descriptors.
 *
 * What these hold is the half of the gate that needs no database: a post is
 * refused before a query for anything a list page would never send, and the
 * grant asked for follows the operation. The fields are found on the models
 * as they stand -- projects have the status chips, blog posts and
 * certifications a featured box -- rather than on a fixture that agrees with
 * the code because it was written beside it.
 */

const UUID = "0b6d3c1e-8f7a-4a5b-9c2d-1e2f3a4b5c6d";
const OTHER = "1c7e4d2f-9a8b-4b6c-8d3e-2f3a4b5c6d7e";

function post(entries: [string, string][]) {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

function actor(grants: Record<string, Partial<Grant>>, isSuperuser = false): AdminActor {
  return {
    id: UUID,
    username: "zz-bulk",
    fullName: "",
    email: "",
    isSuperuser,
    grants: Object.fromEntries(
      Object.entries(grants).map(([key, grant]) => [
        key,
        { view: false, add: false, change: false, delete: false, ...grant },
      ]),
    ),
  };
}

const entry = (key: string) => ADMIN_ENTRIES_BY_KEY.get(key)!;
const list = (key: string) => listModelFor(key)!;

describe("parseBulkRequest", () => {
  it("accepts a status change with uuids, trimmed of the CRLF a form adds", () => {
    const parsed = parseBulkRequest(post([["op", "status"], ["ids", `${UUID}\r\n`], ["ids", OTHER], ["statusId", OTHER]]));
    assert.deepEqual(parsed, { ok: true, op: "status", ids: [UUID, OTHER], statusId: OTHER });
  });

  it("collapses a repeated id, so the cap counts rows", () => {
    const parsed = parseBulkRequest(post([["op", "feature"], ["ids", UUID], ["ids", UUID]]));
    assert.ok(parsed.ok);
    assert.deepEqual(parsed.ids, [UUID]);
  });

  it("refuses an unknown operation, no ids, and a status with no choice", () => {
    assert.equal(parseBulkRequest(post([["op", "drop"], ["ids", UUID]])).ok, false);
    assert.equal(parseBulkRequest(post([["op", "feature"]])).ok, false);
    assert.equal(parseBulkRequest(post([["op", "status"], ["ids", UUID]])).ok, false);
    assert.equal(parseBulkRequest(post([["op", "status"], ["ids", UUID], ["statusId", "1"]])).ok, false);
  });

  it("refuses the whole request when any id is not a uuid", () => {
    const parsed = parseBulkRequest(post([["op", "feature"], ["ids", UUID], ["ids", "1 or 1=1"]]));
    assert.equal(parsed.ok, false);
  });

  it(`refuses more than ${BULK_CAP} rows and accepts exactly that many`, () => {
    const ids = (n: number) =>
      Array.from({ length: n }, (_, i): [string, string] => ["ids", `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`]);
    assert.equal(parseBulkRequest(post([["op", "unfeature"], ...ids(BULK_CAP)])).ok, true);
    assert.equal(parseBulkRequest(post([["op", "unfeature"], ...ids(BULK_CAP + 1)])).ok, false);
  });

  it("refuses a delete nobody confirmed", () => {
    assert.equal(parseBulkRequest(post([["op", "delete"], ["ids", UUID]])).ok, false);
    assert.equal(parseBulkRequest(post([["op", "delete"], ["ids", UUID], ["confirm", "yes"]])).ok, true);
  });
});

describe("bulkPermission", () => {
  it("asks for delete on a delete and change on everything else", () => {
    for (const op of BULK_OPS) assert.equal(bulkPermission(op), op === "delete" ? "delete" : "change");
  });
});

describe("bulkFields", () => {
  it("finds the status behind the chips, and the featured box", () => {
    const fields = bulkFields(list("project"), formModelFor("project")!);
    assert.equal(fields.status?.column, list("project").chips?.column);
    assert.equal(fields.feature?.column.name, "is_featured");
  });

  it("offers featured without chips, and nothing on a model with neither", () => {
    const blog = bulkFields(list("blog-post"), formModelFor("blog-post")!);
    assert.equal(blog.status, null);
    assert.equal(blog.feature?.column.name, "is_featured");
    const tag = bulkFields(list("tag"), formModelFor("tag")!);
    assert.deepEqual(tag, { status: null, feature: null });
  });

  it("gives nothing to a model whose form has a rule bulk would skip", () => {
    for (const key of ADMIN_ENTRIES.map((e) => e.key)) {
      const form = formModelFor(key);
      const model = listModelFor(key);
      if (!form?.validate || !model) continue;
      assert.deepEqual(bulkFields(model, form), { status: null, feature: null }, key);
    }
  });
});

describe("bulkOffer", () => {
  it("follows the grant: change for status and feature, delete for delete", () => {
    const project = entry("project");
    const form = formModelFor("project");
    assert.deepEqual(bulkOffer(actor({ project: { view: true } }), project, list("project"), form), NO_BULK);
    assert.deepEqual(bulkOffer(actor({ project: { view: true, change: true } }), project, list("project"), form), {
      status: true,
      feature: true,
      delete: false,
    });
    assert.deepEqual(bulkOffer(actor({ project: { view: true, delete: true } }), project, list("project"), form), {
      status: false,
      feature: false,
      delete: true,
    });
  });

  it("resolves a superuser-only delete through permits, never the flag", () => {
    const user = entry("user");
    const form = formModelFor("user")!;
    assert.equal(form.canDelete, "superuser");
    const staff = actor({ user: { view: true, change: true, delete: true } });
    assert.equal(bulkOffer(staff, user, list("user"), form).delete, false);
    assert.equal(bulkOffer(actor({}, true), user, list("user"), form).delete, true);
  });

  it("offers nothing on a read-only or custom screen, even to a superuser", () => {
    const owner = actor({}, true);
    for (const key of ["history", "access"]) {
      const model = listModelFor(key);
      if (!model) continue;
      assert.deepEqual(bulkOffer(owner, entry(key), model, formModelFor(key)), NO_BULK, key);
    }
  });

  it("offers nothing where the form refuses the action outright", () => {
    const owner = actor({}, true);
    for (const e of ADMIN_ENTRIES) {
      const form = formModelFor(e.key);
      const model = listModelFor(e.key);
      if (!form || !model || form.canDelete !== false) continue;
      assert.equal(bulkOffer(owner, e, model, form).delete, false, e.key);
    }
  });

  it("maps each operation to the offer it needs", () => {
    const offer = { status: true, feature: false, delete: false };
    assert.equal(offers(offer, "status"), true);
    assert.equal(offers(offer, "feature"), false);
    assert.equal(offers(offer, "unfeature"), false);
    assert.equal(offers(offer, "delete"), false);
  });
});

describe("nameList", () => {
  it("names up to three and counts the rest", () => {
    assert.equal(nameList(["Universe"]), "Universe");
    assert.equal(nameList(["Universe", "Fastur"]), "Universe and Fastur");
    assert.equal(nameList(["A", "B", "C"]), "A, B and C");
    assert.equal(nameList(["A", "B", "C", "D", "E"]), "A, B, C and 2 more");
    assert.equal(nameList([" ", ""]), "");
  });
});
