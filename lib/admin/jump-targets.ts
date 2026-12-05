import { is, type SQL } from "drizzle-orm";
import { PgColumn, type PgTable } from "drizzle-orm/pg-core";

import { formModelFor, listModelFor } from "@/lib/admin/models";
import { ADMIN_ENTRIES } from "@/lib/admin/registry";
import { permits, type AdminActor } from "@/lib/auth/permissions";

/**
 * Which tables the jump palette may search, and on which one column.
 *
 * **One column, and only a name.** The search matches a record's title as the
 * first column of its list draws it -- never a body, an email, or what a reader
 * wrote. That is enforced twice, because each half alone fails open on the day
 * a descriptor changes: the column must be one the list sorts by, on the list's
 * own table, *and* its SQL name must be one of `NAME_COLUMNS`. A list whose
 * first column is a message body (the guestbook, the comments) is therefore
 * never searched, and `NEVER_SEARCHED` says so by name as well.
 *
 * The Users and Access screens are other people's accounts, and History names
 * who changed what; they are searched only for a superuser, even where a grant
 * would let somebody else open the list.
 *
 * Pure apart from reading the descriptors, so `jump-targets.test.ts` can ask it
 * about any actor without a database.
 */

/** Column names that hold a record's name and nothing a person wrote to us. */
const NAME_COLUMNS = new Set(["title", "name", "label", "heading", "degree", "version", "username"]);

/** Screens whose rows are what readers wrote; never searched, whoever asks. */
const NEVER_SEARCHED = new Set(["chat-message", "comment", "public-access"]);

/** Screens searched only for a superuser. */
const SUPERUSER_SEARCHED = new Set(["user", "access", "history"]);

export type JumpTarget = {
  key: string;
  from: PgTable;
  pk: PgColumn;
  title: PgColumn;
  /** What the list is about (the Access list is staff accounts only). */
  baseWhere?: SQL;
};

/** The column a screen is searched on, or `null` where it is not searched. */
export function jumpTitleColumn(key: string): PgColumn | null {
  if (NEVER_SEARCHED.has(key)) return null;
  const list = listModelFor(key);
  const sort = list?.columns[0]?.sort;
  if (!list || !sort || !is(sort, PgColumn)) return null;
  if (sort.table !== list.from || !NAME_COLUMNS.has(sort.name)) return null;
  return sort;
}

/** Every screen this actor may search, with what to search it on. */
export function jumpTargets(actor: AdminActor): JumpTarget[] {
  const targets: JumpTarget[] = [];
  for (const entry of ADMIN_ENTRIES) {
    if (entry.singleton) continue;
    if (SUPERUSER_SEARCHED.has(entry.key) && !actor.isSuperuser) continue;
    if (!permits(actor, entry.key, "view", formModelFor(entry.key))) continue;
    const title = jumpTitleColumn(entry.key);
    const list = listModelFor(entry.key);
    if (!title || !list) continue;
    targets.push({ key: entry.key, from: list.from, pk: list.pk, title, baseWhere: list.baseWhere });
  }
  return targets;
}
