import "server-only";

import { count, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { adminDateTime } from "@/lib/admin/format";
import { ADMIN_ENTRIES_BY_KEY, adminPath } from "@/lib/admin/registry";
import { listModelFor } from "@/lib/admin/models";
import { can, type AdminActor } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { adminChange, blogPost, project } from "@/lib/db/app-schema";
import { isUuid } from "@/lib/utils/uuid";

/**
 * What the overview and the rail count and list.
 *
 * **Every function asks `can(actor, key, "view")` per model before it builds a
 * query**, because the page above them is the first gate and this is the
 * second: a number is row data too, and an account without view on a screen has
 * no business learning how big it is.
 */

/** Row counts for the screens an account may view, in one round trip. */
export async function modelCounts(
  actor: AdminActor,
  keys: readonly string[],
): Promise<Record<string, number>> {
  const parts = keys.flatMap((key) => {
    const model = listModelFor(key);
    if (!model || !can(actor, key, "view")) return [];
    const where = model.baseWhere ? sql` where ${model.baseWhere}` : sql``;
    return [sql`select ${key}::text as key, count(*)::int as n from ${model.from}${where}`];
  });
  if (parts.length === 0) return {};

  const result = await db.execute<{ key: string; n: number }>(sql.join(parts, sql` union all `));
  return Object.fromEntries(result.rows.map((row) => [row.key, Number(row.n)]));
}

export type ContentFacts = {
  blogTotal: number | null;
  blogPublished: number | null;
  projectTotal: number | null;
  projectPublished: number | null;
  projectNoCategory: number | null;
};

/** The numbers behind the KPIs and "Needs a look"; null where not viewable. */
export async function contentFacts(actor: AdminActor): Promise<ContentFacts> {
  const blog = can(actor, "blog-post", "view");
  const proj = can(actor, "project", "view");

  const [blogRow, projectRow] = await Promise.all([
    blog
      ? db
          .select({
            total: count(),
            published: count(sql`case when ${blogPost.isPublished} then 1 end`),
          })
          .from(blogPost)
      : null,
    proj
      ? db
          .select({
            total: count(),
            published: count(sql`case when ${project.isPublished} then 1 end`),
            noCategory: count(sql`case when ${isNull(project.categoryId)} then 1 end`),
          })
          .from(project)
      : null,
  ]);

  return {
    blogTotal: blogRow?.[0]?.total ?? null,
    blogPublished: blogRow?.[0]?.published ?? null,
    projectTotal: projectRow?.[0]?.total ?? null,
    projectPublished: projectRow?.[0]?.published ?? null,
    projectNoCategory: projectRow?.[0]?.noCategory ?? null,
  };
}

export type RecentItem = {
  title: string;
  /** The screen's name: "Blog posts" reads fine under a title. */
  kind: string;
  href: string;
  /** "12 Mar 2026, 14:03" in Jakarta time, plus who when the log says. */
  meta: string;
};

const RECENT = 5;

/**
 * Recently changed records, from the change log.
 *
 * **The query refuses anybody but a superuser.** The history screen is
 * `superuserOnly` because the log names who changed what on screens a staff
 * account cannot open, so a list drawn from it for anyone else would be that
 * screen by another route. The check is here, in front of the query, and not
 * left to the page that happens to call it.
 */
export async function recentFromChangeLog(actor: AdminActor): Promise<RecentItem[]> {
  if (!actor.isSuperuser) return [];

  const rows = await db
    .select({
      at: adminChange.at,
      actorLabel: adminChange.actorLabel,
      modelKey: adminChange.modelKey,
      recordId: adminChange.recordId,
    })
    .from(adminChange)
    .where(inArray(adminChange.action, ["add", "change"]))
    .orderBy(desc(adminChange.at))
    .limit(40);

  const seen = new Set<string>();
  const candidates: typeof rows = [];
  for (const row of rows) {
    const entry = ADMIN_ENTRIES_BY_KEY.get(row.modelKey);
    if (!entry || entry.custom || entry.readOnly) continue;
    const id = `${row.modelKey}:${row.recordId ?? ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    candidates.push(row);
    if (candidates.length === RECENT + 3) break;
  }

  const resolved = await Promise.all(
    candidates.map(async (row): Promise<RecentItem | null> => {
      const entry = ADMIN_ENTRIES_BY_KEY.get(row.modelKey);
      if (!entry) return null;
      const meta = `${adminDateTime(row.at)}${row.actorLabel ? ` · ${row.actorLabel}` : ""}`;

      if (entry.singleton) {
        return { title: entry.label, kind: entry.labelPlural, href: adminPath(entry), meta };
      }
      const model = listModelFor(row.modelKey);
      if (!model || !isUuid(row.recordId)) return null;

      const [found] = await db
        .select(model.select)
        .from(model.from)
        .where(eq(model.pk, row.recordId))
        .limit(1);
      const first = model.columns[0];
      if (!found || !first) return null;

      const title = String((first.value as (row: never) => unknown)(found as never) ?? "").trim();
      return {
        title: title || entry.label,
        kind: entry.labelPlural,
        href: `${adminPath(entry)}/${row.recordId}`,
        meta,
      };
    }),
  );

  return resolved.filter((item): item is RecentItem => item !== null).slice(0, RECENT);
}

/**
 * Recently edited records for an account that may not read the change log.
 *
 * Only the two tables that carry their own `updated_at`, each asked only when
 * the account may view it. A record somebody else edited appears here too; the
 * timestamp is the row's, not an author's, which is all this account may know.
 */
export async function recentFromRows(actor: AdminActor): Promise<RecentItem[]> {
  const [posts, projects] = await Promise.all([
    can(actor, "blog-post", "view")
      ? db
          .select({ id: blogPost.id, title: blogPost.title, at: blogPost.updatedAt })
          .from(blogPost)
          .orderBy(desc(blogPost.updatedAt))
          .limit(RECENT)
      : [],
    can(actor, "project", "view")
      ? db
          .select({ id: project.id, title: project.title, at: project.updatedAt })
          .from(project)
          .orderBy(desc(project.updatedAt))
          .limit(RECENT)
      : [],
  ]);

  const postEntry = ADMIN_ENTRIES_BY_KEY.get("blog-post");
  const projectEntry = ADMIN_ENTRIES_BY_KEY.get("project");
  if (!postEntry || !projectEntry) return [];

  return [
    ...posts.map((row) => ({ at: row.at, entry: postEntry, id: row.id, title: row.title })),
    ...projects.map((row) => ({ at: row.at, entry: projectEntry, id: row.id, title: row.title })),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, RECENT)
    .map((row) => ({
      title: row.title,
      kind: row.entry.labelPlural,
      href: `${adminPath(row.entry)}/${row.id}`,
      meta: adminDateTime(row.at),
    }));
}

/** The right one for the account; the superuser check lives in the first. */
export function recentWork(actor: AdminActor): Promise<RecentItem[]> {
  return actor.isSuperuser ? recentFromChangeLog(actor) : recentFromRows(actor);
}

