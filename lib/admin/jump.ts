import { ADMIN_ENTRIES, ADMIN_ENTRIES_BY_KEY, adminPath } from "@/lib/admin/registry";
import { isUuid } from "@/lib/utils/uuid";

/**
 * The jump palette's vocabulary: what it offers, and how a record search is
 * shaped on the way back.
 *
 * A plain module both sides import. The palette is a client component and the
 * search is a server action, and the rules they share -- how short a query is
 * too short, how many results come back, what a result carries -- have to be
 * the same constant on both sides, which a value exported from a `"use client"`
 * module would not be on the server.
 *
 * Screens and actions come from the permitted keys the layout already passes
 * down, so they cost nothing to offer. Records are never in the page: they are
 * asked for, as the reader types, and only by name.
 */

/** Shorter than this and the search is not run: two letters already narrow it. */
export const JUMP_MIN = 2;
/** The most records one search returns, across every screen. */
export const JUMP_CAP = 20;
/** The most from any one screen, so a big table cannot crowd out the rest. */
export const JUMP_PER_MODEL = 5;
/** Longer than this is not a name somebody is typing. */
export const JUMP_MAX = 80;

export type JumpRecord = { model: string; id: string; title: string; href: string };

export type JumpItem = {
  id: string;
  group: "Records" | "Screens" | "Actions";
  label: string;
  /** Right-aligned and quiet: the screen a record is on, or the area. */
  hint: string;
  href: string;
  icon: "record" | "screen" | "add";
};

/**
 * The query as the search runs it, or `null` where it should not run at all.
 *
 * Whitespace collapses (a pasted name brings CRLF and runs of spaces with it),
 * and anything not a string is nothing.
 */
export function normaliseJumpQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const query = raw.replace(/\s+/g, " ").trim();
  if (query.length < JUMP_MIN || query.length > JUMP_MAX) return null;
  return query;
}

/**
 * `%` and `_` are wildcards to `ILIKE` and `\` is its escape, so a name that
 * contains one is matched as itself rather than as a pattern.
 */
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Rows from the search, as the palette receives them.
 *
 * Only the four fields the palette draws leave the server. A row whose id is
 * not a uuid or whose screen is not in the registry is dropped rather than
 * linked; names starting with the query lead, then the shorter, then the
 * alphabet; the total is capped.
 */
export function shapeJumpResults(
  rows: readonly { model: unknown; id: unknown; title: unknown }[],
  query: string,
): JumpRecord[] {
  const needle = query.toLowerCase();
  const shaped: JumpRecord[] = [];
  for (const row of rows) {
    const entry = typeof row.model === "string" ? ADMIN_ENTRIES_BY_KEY.get(row.model) : undefined;
    if (!entry || entry.singleton || !isUuid(row.id)) continue;
    const title = typeof row.title === "string" ? row.title.trim() : "";
    if (!title) continue;
    shaped.push({ model: entry.key, id: row.id, title, href: `${adminPath(entry)}/${row.id}` });
  }
  return shaped
    .sort((a, b) => {
      const lead = Number(b.title.toLowerCase().startsWith(needle)) - Number(a.title.toLowerCase().startsWith(needle));
      return lead || a.title.length - b.title.length || a.title.localeCompare(b.title);
    })
    .slice(0, JUMP_CAP);
}

/** A found record as a palette row. */
export function recordItem(record: JumpRecord): JumpItem {
  return {
    id: `record:${record.model}:${record.id}`,
    group: "Records",
    label: record.title,
    hint: ADMIN_ENTRIES_BY_KEY.get(record.model)?.label ?? "",
    href: record.href,
    icon: "record",
  };
}

/**
 * Every screen this account may open, then "New <model>" for each it may add
 * to, filtered by what has been typed.
 *
 * `addable` is decided on the server with `permits(add)` and arrives as keys,
 * like `permitted`; a key in it that is not also permitted is ignored, since
 * an add form behind a screen that cannot be viewed is not somewhere to send
 * anybody.
 */
export function staticJumpItems(permitted: readonly string[], addable: readonly string[], query: string): JumpItem[] {
  const allowed = new Set(permitted);
  const canAdd = new Set(addable.filter((key) => allowed.has(key)));
  const needle = query.replace(/\s+/g, " ").trim().toLowerCase();
  const matches = (text: string) => needle === "" || text.toLowerCase().includes(needle);

  const screens: JumpItem[] = [
    { id: "screen:overview", group: "Screens", label: "Overview", hint: "Workspace", href: "/admin", icon: "screen" },
  ];
  const actions: JumpItem[] = [];
  for (const entry of ADMIN_ENTRIES) {
    if (!allowed.has(entry.key)) continue;
    screens.push({
      id: `screen:${entry.key}`,
      group: "Screens",
      label: entry.labelPlural,
      hint: entry.group,
      href: adminPath(entry),
      icon: "screen",
    });
    if (canAdd.has(entry.key) && !entry.singleton && !entry.custom) {
      actions.push({
        id: `add:${entry.key}`,
        group: "Actions",
        label: `New ${entry.label.toLowerCase()}`,
        hint: entry.labelPlural,
        href: `${adminPath(entry)}/new`,
        icon: "add",
      });
    }
  }
  return [...screens, ...actions].filter((item) => matches(item.label) || matches(item.hint));
}
