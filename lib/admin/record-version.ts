/**
 * A string that changes when any stored value of a record changes.
 *
 * The form's controls seed their state from props once, so a record whose data
 * changed elsewhere would keep showing -- and saving -- the old values. The
 * fields are keyed on this, which remounts them from the fresh props. Object
 * keys are sorted so equal data built separately gives the same string; array
 * order is kept, because a row reorder is a change.
 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

/**
 * A many-to-many's value as the form is given it: the linked ids, sorted.
 *
 * A many-to-many is a set -- the checklist draws it in its options' order and
 * `sameFormValue` compares it as one -- but the join table is read with no
 * order, so two reads of the same rows could list them differently and the
 * version would call that a change. Sorting here, in the one loader both the
 * record screen and the save's check read through, keeps the two identical.
 * Nothing takes order from this list: `saveManyToMany` places pairs by the
 * join table's own `position`.
 */
export function manyToManyValue(ids: readonly unknown[]): string[] {
  return ids.map(String).sort();
}

export function recordVersion(values: unknown, inlineRows: unknown = {}): string {
  return JSON.stringify(canonical([values, inlineRows]));
}

/**
 * The hidden input a form posts its version in.
 *
 * Admin-internal: no descriptor declares a field of that name, and
 * `parseFormValues` reads only declared names, so it is never written.
 */
export const VERSION_FIELD = "__version";

/**
 * What a save says when the stored data moved since the form was drawn.
 *
 * A sentence and nothing else: the reader is told to reload, and no row data
 * rides in the refusal.
 */
export const STALE_RECORD =
  "This record changed since you opened it. Reload the page to see the latest version, then make your change again.";
export const STALE_ACCESS =
  "These permissions changed since you opened them. Reload the page to see the latest version, then make your change again.";

/** The version a post carried, or `null` when it carried none. */
export function postedVersion(data: FormData): string | null {
  const value = data.get(VERSION_FIELD);
  return typeof value === "string" && value !== "" ? value : null;
}

/**
 * Whether a save may go ahead against what is stored now.
 *
 * **A missing version is refused**, not waved through: every real form posts
 * one (it is server-rendered, so a post before hydration carries it too), and
 * only a hand-made POST would lack it -- which should not be the one way to
 * skip the check.
 */
export function isCurrentVersion(posted: string | null, current: string): boolean {
  return posted !== null && posted === current;
}

/** One stored grant row, in the shape both the access page and `saveAccess` read. */
export type StoredGrant = { key: string; view: boolean; add: boolean; change: boolean; delete: boolean };

/**
 * A string that changes when an account's role or any of its grants changes.
 *
 * The grants are a set keyed by screen, so they are sorted rather than taken in
 * whatever order the query returned them. A row of four falses is dropped: it
 * means exactly what no row means to `can`, and a save writes such rows where
 * none existed, which must not read as somebody else's change.
 */
export function accessVersion(isSuperuser: boolean, grants: readonly StoredGrant[]): string {
  const meaningful = grants
    .filter((grant) => grant.view || grant.add || grant.change || grant.delete)
    .map((grant) => [grant.key, grant.view, grant.add, grant.change, grant.delete] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([isSuperuser, meaningful]);
}
