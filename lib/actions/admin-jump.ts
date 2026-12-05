"use server";

import { sql } from "drizzle-orm";

import { JUMP_PER_MODEL, likePattern, normaliseJumpQuery, shapeJumpResults, type JumpRecord } from "@/lib/admin/jump";
import { jumpTargets } from "@/lib/admin/jump-targets";
import { getStaffUser } from "@/lib/auth/staff";
import { jumpTooFast } from "@/lib/auth/throttle";
import { db } from "@/lib/db/client";

/**
 * Records for the jump palette, by name, as the reader types.
 *
 * **A server action is a public endpoint**, reachable by anybody holding its
 * id and not nested under the admin layout, so it answers its own two
 * questions: who is asking (`getStaffUser`, read from the database, so a
 * revoked account gets nothing however fresh its token), and which screens
 * they may view (`jumpTargets`, which asks `permits(view)` per screen and
 * keeps Users, Access and History for a superuser). Anybody else gets an empty
 * list, not an error that would confirm the endpoint does something.
 *
 * Only a record's name is matched, and only `{ model, id, title, href }`
 * leaves: see `lib/admin/jump-targets.ts` for which column that is per
 * screen. The query is a bound parameter with its wildcards escaped, and each
 * screen contributes a handful of rows to one round trip.
 */
export async function jumpSearch(query: unknown): Promise<JumpRecord[]> {
  const actor = await getStaffUser();
  if (!actor) return [];
  // An empty list, like every other refusal here: the palette is not told why.
  if (jumpTooFast(actor.id)) return [];

  const needle = normaliseJumpQuery(query);
  if (needle === null) return [];

  const targets = jumpTargets(actor);
  if (targets.length === 0) return [];

  const pattern = likePattern(needle);
  /*
   * One branch per screen, each over a single table -- no correlation, so the
   * bare column names a template renders bind to the only table in scope.
   * Parenthesised so each branch keeps its own order and limit.
   */
  const parts = targets.map((target) => {
    const where = target.baseWhere ? sql` and ${target.baseWhere}` : sql``;
    return sql`(select ${target.key}::text as model, ${target.pk}::text as id, ${target.title}::text as title from ${target.from} where ${target.title} ilike ${pattern}${where} order by ${target.title} limit ${JUMP_PER_MODEL})`;
  });

  const result = await db.execute<{ model: string; id: string; title: string }>(sql.join(parts, sql` union all `));
  return shapeJumpResults(result.rows, needle);
}
