import { createHash } from "node:crypto";

import { formFieldsFor, type AdminFormModel, type FormField, type FormValue, type FormValues } from "@/lib/admin/form";
import { sameFormValue } from "@/lib/admin/same-value";
import type { Grant } from "@/lib/auth/permissions";

/**
 * What one admin write is recorded as in `app.admin_change`.
 *
 * **Pure: no database, no `server-only`.** The save actions load the record
 * before and after the write, inside their own transaction, and hand both
 * here; this decides what of the difference is fit to keep. The rows are kept
 * forever, so the rule that matters most is what is *not* written down:
 *
 *   * **Personal or secret fields** record only that they changed. That is any
 *     field typed `email`, any whose name reads as a credential, any marked
 *     `logRedact` on its descriptor (a reader's comment or guestbook message), any
 *     with a `display` (a person's username), and every field on a model in
 *     `REDACTED_MODELS` -- the Users screen, which is other people's addresses
 *     and sign-in identities. One function, `isRedacted`, says which.
 *   * **Long text** (rich HTML, a post body) is a length and a digest, so the
 *     log can say "this changed, to that many characters" without becoming a
 *     second copy of every draft ever saved.
 *   * **Images** are their storage key, which is what the loaders already hand
 *     a form; never a URL, which would bake a host into a row kept forever.
 *
 * Only the form's declared fields are read, the same rule `parseFormValues`
 * follows for writing, so a column the form does not offer never reaches the
 * log either.
 */

/** What a redacted field records instead of its values. */
export const REDACTED = "(changed)";

/** Text longer than this is recorded as `{ len, sha256 }`. */
export const LONG_TEXT = 200;

/**
 * Models whose every field is redacted, keyed by registry key -- never by a
 * label, which is editorial.
 */
export const REDACTED_MODELS: ReadonlySet<string> = new Set(["user"]);

/**
 * Models whose delete records no snapshot, because their label is a reader's
 * words or a person: a comment's and a message's label is an excerpt of the
 * body, a public-access row's is a username.
 */
export const NO_DELETE_SNAPSHOT: ReadonlySet<string> = new Set([
  ...REDACTED_MODELS,
  "comment",
  "chat-message",
  "public-access",
]);

/** A field name that reads as a credential. */
const SECRET_NAME = /password|passwd|secret|token|api[-_]?key|private[-_]?key|credential/i;

/** The record as its form was drawn -- the shape `loadStoredRecord` returns. */
export type LoggedRecord = {
  values: FormValues;
  inlines?: Record<string, (FormValues & { __id: string | null })[]>;
};

export type HashedText = { len: number; sha256: string };
export type InlineSummary = { added: number; removed: number; changed: number; reordered?: true };

/** `{ field: [before, after] }`, `{ field: ["(changed)"] }`, or an inline summary. */
export type LoggedChanges = Record<string, unknown>;

/** Whether this field's values may be written into the log at all. */
export function isRedacted(
  modelKey: string,
  field: Pick<FormField, "name" | "kind" | "logRedact" | "display">,
): boolean {
  if (REDACTED_MODELS.has(modelKey)) return true;
  if (field.logRedact) return true;
  // A `display` field loads a person's username from another table -- a
  // message's author, a comment's -- so it is redacted on every action,
  // create included.
  if (field.display) return true;
  if (field.kind === "email") return true;
  // `credentialUrl` on a certification is a public link, not a credential.
  return SECRET_NAME.test(field.name) && !/url$/i.test(field.name);
}

function digest(text: string): HashedText {
  return { len: text.length, sha256: createHash("sha256").update(text).digest("hex") };
}

/** One value as the log keeps it: long text and large structures hashed. */
export function logValue(field: Pick<FormField, "kind">, value: FormValue | undefined): unknown {
  if (value === undefined || value === null) return null;
  if (field.kind === "many-to-many" && Array.isArray(value)) return [...value].map(String).sort();
  if (typeof value === "string") return value.length > LONG_TEXT ? digest(value) : value;
  if (typeof value === "object") {
    const json = JSON.stringify(value);
    return json.length > LONG_TEXT ? digest(json) : value;
  }
  return value;
}

function isBlank(value: FormValue | undefined): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

/** Inline rows compared by id: what was added, removed, edited or moved. */
function summariseInline(
  fields: FormField[],
  before: (FormValues & { __id: string | null })[],
  after: (FormValues & { __id: string | null })[],
): InlineSummary | null {
  const beforeById = new Map(before.filter((row) => row.__id).map((row) => [row.__id as string, row]));
  const afterIds = new Set(after.map((row) => row.__id).filter(Boolean) as string[]);

  let added = 0;
  let changed = 0;
  for (const row of after) {
    const old = row.__id ? beforeById.get(row.__id) : undefined;
    if (!old) {
      added++;
      continue;
    }
    if (fields.some((field) => !sameFormValue(field, old[field.name], row[field.name]))) changed++;
  }
  const removed = [...beforeById.keys()].filter((id) => !afterIds.has(id)).length;

  const keptBefore = before.map((row) => row.__id).filter((id): id is string => !!id && afterIds.has(id));
  const keptAfter = after.map((row) => row.__id).filter((id): id is string => !!id && beforeById.has(id));
  const reordered = keptBefore.some((id, index) => keptAfter[index] !== id);

  if (!added && !removed && !changed && !reordered) return null;
  return { added, removed, changed, ...(reordered ? { reordered: true as const } : {}) };
}

/**
 * The difference between two loads of one record, fit to keep forever.
 *
 * `before` is `null` for a create, and then every field with a value is
 * recorded against `null`. Unchanged fields are omitted, so an empty object is
 * a save that changed nothing a form shows -- which the caller does not log.
 */
export function diffForLog(
  model: AdminFormModel,
  before: LoggedRecord | null,
  after: LoggedRecord,
): LoggedChanges {
  const changes: LoggedChanges = {};
  // Read-only settled for the record being edited; on a create, `afterCreate`
  // fields are writable and so are part of what was made.
  const fields = formFieldsFor(model, before ? "existing" : null);

  for (const field of fields) {
    const was = before?.values[field.name];
    const now = after.values[field.name];
    if (before ? sameFormValue(field, was, now) : isBlank(now)) continue;
    changes[field.name] = isRedacted(model.key, field)
      ? [REDACTED]
      : [logValue(field, before ? was : null), logValue(field, now)];
  }

  for (const inline of model.inlines ?? []) {
    const summary = summariseInline(
      inline.fields,
      before?.inlines?.[inline.name] ?? [],
      after.inlines?.[inline.name] ?? [],
    );
    if (summary) changes[`inline:${inline.name}`] = summary;
  }

  return changes;
}

/**
 * What a delete records: the record's name and slug, and nothing else.
 *
 * Enough to say which row went in a list of a thousand; not a copy of it. A
 * model in `NO_DELETE_SNAPSHOT` records nothing, since its label is a person
 * or a reader's words.
 */
export function deleteSnapshot(model: AdminFormModel, values: FormValues): LoggedChanges {
  if (NO_DELETE_SNAPSHOT.has(model.key)) return {};
  const snapshot: LoggedChanges = {};
  const label = model.label(values);
  if (label) snapshot.label = logValue({ kind: "text" }, label);
  const slug = values.slug;
  const slugField = fieldsByName(model).get("slug");
  if (typeof slug === "string" && slug && slugField && !isRedacted(model.key, slugField)) snapshot.slug = slug;
  return snapshot;
}

function fieldsByName(model: AdminFormModel): Map<string, FormField> {
  return new Map(model.fieldsets.flatMap((set) => set.fields).map((field) => [field.name, field]));
}

/** A grant as one short word list, so a row reads `"view,change"`. */
function grantWords(grant: Grant | undefined): string {
  if (!grant) return "";
  return (["view", "add", "change", "delete"] as const).filter((action) => grant[action]).join(",");
}

/**
 * What an access save records: the role flag, and each screen whose grant
 * moved, as `{ "grant:<key>": [before, after] }`.
 *
 * Grants are left out while the account is a superuser after the save: the
 * matrix is disabled then and nothing is written to the rows.
 */
export function diffAccessForLog(
  before: { isSuperuser: boolean; grants: Record<string, Grant> },
  after: { isSuperuser: boolean; grants: Record<string, Grant> | null },
): LoggedChanges {
  const changes: LoggedChanges = {};
  if (before.isSuperuser !== after.isSuperuser) changes.isSuperuser = [before.isSuperuser, after.isSuperuser];
  if (after.grants) {
    for (const key of Object.keys(after.grants).sort()) {
      const was = grantWords(before.grants[key]);
      const now = grantWords(after.grants[key]);
      if (was !== now) changes[`grant:${key}`] = [was, now];
    }
  }
  return changes;
}

/**
 * The screens a public-site moderation act is logged against: the registry keys
 * of the guestbook and comments screens. Both are in `NO_DELETE_SNAPSHOT`, so a
 * moderated delete records `{}` -- never the reader's words or name.
 */
export const MODERATION_MODELS = { message: "chat-message", comment: "comment" } as const;

/**
 * Whether a public-site act was moderation, and so belongs in the history.
 *
 * Asked of the capability, never the role: it was moderation when the actor was
 * permitted *and* would not have been without the capability -- the same check
 * the action makes, run again with the capability withdrawn. A reader deleting
 * their own comment passes that second check, so it is theirs, not an admin
 * act, and is not logged. Pinning and deleting a guestbook message are never an
 * author's right, so for those the second answer is always `false`.
 */
export function isModeration(permitted: boolean, permittedWithoutCapability: boolean): boolean {
  return permitted && !permittedWithoutCapability;
}

/** How a change row's actor is named: the display name, never the address. */
export function actorLabelFor(actor: { fullName: string; username: string }): string {
  return actor.fullName.trim() || actor.username;
}
