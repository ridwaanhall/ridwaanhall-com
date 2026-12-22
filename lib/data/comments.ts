import { and, asc, eq, inArray } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { getUserProfiles } from "@/lib/auth/profile";
import {
  type CommentNode,
  type CommentSection,
  type CommentTargetLabel,
} from "@/lib/data/comment-shapes";
import { commentsTag, TAGS } from "@/lib/data/tags";
import { db } from "@/lib/db/client";
import { comment } from "@/lib/db/app-schema";

/**
 * Comments on blog posts and projects.
 *
 * One table with a generic relation serves both, rather than a
 * BlogComment/ProjectComment pair duplicating the query, the actions and the
 * markup as well as the rows.
 *
 * **Cached, and independent of the viewer.** A section carries no per-reader
 * state (no `canDelete`; the client decides that from `canDeleteComment` and
 * `/api/viewer`), which is what lets a post's page prerender instead of being
 * dynamic for reading the session. It is tagged per target, so a comment on one
 * post rebuilds that post's section only, plus the global `comments` tag for
 * writes that cannot name a target.
 *
 * What it cannot see: a provider's display name and avatar live on
 * `account_identity.extra`, refreshed by a sign-in in the Auth.js route -- not a
 * server action, and a sign-in is not worth purging every thread. A renamed
 * reader shows their old name until `cacheLife` runs out (or any comment
 * write on that post). A username or role change made in the admin expires the
 * global tag.
 */

/**
 * Just the verbs this file uses, so a drizzle transaction satisfies it as
 * readily as the pooled connection does -- `scripts/check-comments.mjs` drives
 * these against the live schema inside a transaction it rolls back. The rules
 * worth checking -- the target scoping, the `reply_to` cascade, `is_deleted` --
 * are enforced by Postgres and by nothing else.
 */
export type Database = Pick<typeof db, "select" | "insert" | "update" | "delete">;

/**
 * The whole section for one commented object.
 *
 * Two queries: the comments, then their authors' profiles in one batch. Not
 * one query per author, which is what a naive render of a thread produces.
 *
 * **The count comes from what was fetched**, not a second `COUNT(*)`: the rows
 * are already in memory, so a round trip would buy nothing.
 */
export async function getCommentSection({
  label,
  targetId,
}: {
  label: CommentTargetLabel;
  targetId: string;
}): Promise<CommentSection> {
  "use cache";
  cacheTag(TAGS.comments, commentsTag(label, targetId));
  cacheLife("days");

  return readCommentSection({ label, targetId });
}

/**
 * The uncached read behind `getCommentSection`, taking the connection so
 * `scripts/check-comments.mjs` can drive it inside a transaction it rolls back
 * (a database handle cannot be an argument of a cached function).
 */
export async function readCommentSection({
  label,
  targetId,
  database = db,
}: {
  label: CommentTargetLabel;
  targetId: string;
  database?: Database;
}): Promise<CommentSection> {
  const rows = await database
    .select({
      id: comment.id,
      body: comment.body,
      isDeleted: comment.isDeleted,
      createdAt: comment.createdAt,
      replyToId: comment.replyToId,
      userId: comment.accountId,
    })
    .from(comment)
    // Two plain columns, no join: a comment names what it is attached to
    // directly, so finding a thread never needs a second table.
    .where(and(eq(comment.targetKind, label), eq(comment.targetId, targetId)))
    .orderBy(asc(comment.createdAt), asc(comment.id));

  const profiles = await getUserProfiles(rows.map((row) => row.userId), database);

  const toNode = (row: (typeof rows)[number]): CommentNode => {
    const profile = profiles.get(row.userId);
    return {
      id: row.id,
      /*
       * The same name the guestbook shows, which is a deliberate change.
       *
       * The stored `first_name`/`last_name` are written once, at sign-up, and
       * never again -- so a comment rendered from them and a guestbook message
       * rendered from the live provider profile show the same person under two
       * different names on the same page. Both read the provider profile.
       */
      displayName: profile?.fullName ?? profile?.username ?? "Unknown",
      username: profile?.username ?? "unknown",
      userId: row.userId,
      profileImage: profile?.profileImage ?? null,
      role: profile?.role ?? "public",
      body: row.isDeleted ? "" : row.body,
      isDeleted: row.isDeleted,
      createdAt: row.createdAt,
      replies: [],
    };
  };

  const byId = new Map<string, CommentNode>();
  const roots: CommentNode[] = [];

  // One level, so a single pass in created order suffices: a reply's parent is
  // always a root and roots are never replies. The flattening that guarantees
  // that happens on write, in `lib/actions/comments.ts`.
  for (const row of rows) {
    const node = toNode(row);
    byId.set(node.id, node);
    if (row.replyToId === null) roots.push(node);
  }
  for (const row of rows) {
    if (row.replyToId === null) continue;
    const parent = byId.get(row.replyToId);
    const node = byId.get(row.id);
    if (parent && node) parent.replies.push(node);
    // A reply whose parent is missing is dropped rather than promoted: the
    // parent row cannot be absent (`reply_to` cascades), so this can only mean
    // a reply that outlived its target, and showing it detached would be worse
    // than not showing it.
  }

  const count = rows.filter((row) => !row.isDeleted).length;

  return { comments: roots, count, targetLabel: label, targetId };
}

/** Fetch a comment for a permission check, scoped to nothing -- see the action. */
export async function getComment(id: string) {
  const [row] = await db
    .select({
      id: comment.id,
      userId: comment.accountId,
      isDeleted: comment.isDeleted,
      body: comment.body,
      targetKind: comment.targetKind,
      targetId: comment.targetId,
      replyToId: comment.replyToId,
    })
    .from(comment)
    .where(eq(comment.id, id))
    .limit(1);
  return row ?? null;
}

/** Ids that exist on this target, for scoping a reply's parent. */
export async function commentIdsOnTarget(
  targetKind: CommentTargetLabel,
  targetId: string,
  ids: string[],
  database: Database = db,
) {
  if (ids.length === 0) return [];
  return database
    .select({ id: comment.id, replyToId: comment.replyToId })
    .from(comment)
    .where(
      and(
        eq(comment.targetKind, targetKind),
        eq(comment.targetId, targetId),
        inArray(comment.id, ids),
      ),
    );
}
