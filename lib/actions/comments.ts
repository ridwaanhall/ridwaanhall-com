"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";

import { deleteCommentIn } from "@/lib/actions/moderation";
import { getViewer } from "@/lib/auth/viewer";
import { commentsTooFast, lockPosting, SLOW_DOWN } from "@/lib/auth/throttle";
import {
  canDeleteComment,
  isCommentable,
  MAX_COMMENT_LENGTH,
} from "@/lib/data/comment-shapes";
import { commentIdsOnTarget, getComment } from "@/lib/data/comments";
import { commentsTag } from "@/lib/data/tags";
import { db } from "@/lib/db/client";
import { blogPost, comment as commentTable, project } from "@/lib/db/app-schema";
import { isUuid } from "@/lib/utils/uuid";

/**
 * Posting and deleting comments.
 *
 * Server actions rather than POST-then-redirect, and the progressive
 * enhancement comes with them: the form carries a real `action`, so it still
 * posts with JavaScript unavailable.
 *
 * There is no `next` parameter and no same-site validation to get right,
 * because there is no redirect: the action revalidates the path it already
 * knows and the reader never leaves the page. A destination arriving in the
 * POST body would be an attacker-controlled URL feeding a redirect sink; this
 * shape has neither. The `#comments` fragment such forms carry existed
 * to avoid being dropped at the masthead of a 2000-word post after a reload --
 * also moot when nothing reloads.
 */

export type CommentResult = { ok: true; notice: string } | { ok: false; error: string };

async function viewer() {
  const profile = await getViewer();
  return profile
    ? {
        userId: profile.id,
        moderate: profile.can.moderateComments,
        post: profile.can.comment,
        actor: profile,
      }
    : null;
}

/** Where the section lives, so the action can revalidate it. */
function pathFor(label: string, slug: string): string {
  return label === "blog_post" ? `/blog/${slug}` : `/projects/${slug}`;
}

export async function postComment(formData: FormData): Promise<CommentResult> {
  const who = await viewer();
  // The section hides the form when signed out, but hiding a control is not
  // access control -- the endpoint has to refuse too.
  if (!who) return { ok: false, error: "Sign in to post a comment." };

  /*
   * And being signed in is no longer the whole of it.
   *
   * `can.comment` is false for an account somebody has switched off on the
   * Public access screen, and for any account that is not active -- which used
   * to mean nothing outside the admin, so a deactivated reader could still post
   * here indefinitely. Said once in `lib/auth/public.ts`; asked here.
   */
  if (!who.post) {
    return { ok: false, error: "This account cannot post comments." };
  }

  const label = String(formData.get("content_type") ?? "");
  const targetId = String(formData.get("object_id") ?? "");

  // Without the allowlist, `content_type` is attacker-chosen and comments could
  // be attached to any table in the database.
  if (!isCommentable(label)) return { ok: false, error: "Not commentable" };
  // A key that is not a uuid makes Postgres raise rather than find nothing.
  if (!isUuid(targetId)) return { ok: false, error: "Unknown object" };
  // No foreign key can cover a polymorphic target, so the action is what
  // refuses one that names nothing or a draft: such a comment is shown
  // nowhere, and on a draft it appears the moment the draft is published. The
  // slug comes from the row, not the form, since it names the page to refresh.
  const targetTable = label === "blog_post" ? blogPost : project;
  const [target] = await db
    .select({ slug: targetTable.slug })
    .from(targetTable)
    .where(and(eq(targetTable.id, targetId), eq(targetTable.isPublished, true)))
    .limit(1);
  if (!target) return { ok: false, error: "Unknown object" };

  const body = String(formData.get("body") ?? "").trim();
  // A body of only whitespace passes a `required` check but is not a comment.
  if (!body) return { ok: false, error: "Write something before posting." };
  if (body.length > MAX_COMMENT_LENGTH) {
    return { ok: false, error: `Comments are limited to ${MAX_COMMENT_LENGTH} characters.` };
  }


  /*
   * Resolve the parent, then apply two rules that have to hold however a row is
   * created -- not only on the path this action takes.
   *
   * - **Scope the lookup to this target.** A reply must not be graftable onto
   *   a thread belonging to a different post, which a bare `pk` lookup would
   *   allow.
   * - **Flatten to one level.** Replying to a reply attaches to *its* parent.
   *   The section renders one level of nesting and a deeper row would simply
   *   not appear.
   */
  let replyToId: string | null = null;
  const requested = String(formData.get("reply_to") ?? "");
  if (requested) {
    if (!isUuid(requested)) return { ok: false, error: "That comment is no longer available." };
    const [parent] = await commentIdsOnTarget(label, targetId, [requested]);
    if (!parent) return { ok: false, error: "That comment is no longer available." };
    replyToId = parent.replyToId ?? parent.id;
  }

  // Counted and written under one lock, or posts sent at once all read a count
  // under the limit (see `lockPosting`).
  const posted = await db.transaction(async (tx) => {
    await lockPosting(tx, who.userId);
    if (await commentsTooFast(who.userId, tx)) return false;
    await tx.insert(commentTable).values({
      targetKind: label,
      targetId,
      accountId: who.userId,
      body,
      replyToId,
      isDeleted: false,
      createdAt: new Date().toISOString(),
    });
    return true;
  });
  if (!posted) return { ok: false, error: SLOW_DOWN };

  // Read-your-own-writes: the section is cached per target, so the poster sees
  // their comment on the refresh this action triggers.
  updateTag(commentsTag(label, targetId));
  revalidatePath(pathFor(label, target.slug));
  return { ok: true, notice: replyToId ? "Reply posted." : "Comment posted." };
}

// `_slug` is accepted for the existing call site and deliberately ignored: a
// client-supplied slug fed to `revalidatePath` would let any signed-in reader
// force rebuilds of arbitrary pages. The path comes from the target row.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function deleteComment(id: string, _slug?: string): Promise<CommentResult> {
  const who = await viewer();
  if (!who) return { ok: false, error: "Sign in to manage comments." };

  const comment = isUuid(id) ? await getComment(id) : null;
  if (!comment) return { ok: false, error: "That comment is no longer available." };
  if (!canDeleteComment({ userId: comment.userId, isDeleted: comment.isDeleted }, who)) {
    return { ok: false, error: "You can only delete your own comments." };
  }

  // Soft delete, and a history row only if this was moderation -- both in one
  // transaction (see `deleteCommentIn`).
  await db.transaction((tx) =>
    deleteCommentIn(tx, who.actor, { userId: who.userId, moderate: who.moderate }, comment),
  );

  // The row says which kind and which target, so the tag needs no lookup.
  updateTag(commentsTag(comment.targetKind, comment.targetId));

  // The page to refresh is derived from the published target row, never from
  // the request; no slug (draft, removed target) means no path revalidated.
  if (isCommentable(comment.targetKind)) {
    const targetTable = comment.targetKind === "blog_post" ? blogPost : project;
    const [target] = await db
      .select({ slug: targetTable.slug })
      .from(targetTable)
      .where(and(eq(targetTable.id, comment.targetId), eq(targetTable.isPublished, true)))
      .limit(1);
    if (target?.slug) revalidatePath(pathFor(comment.targetKind, target.slug));
  }
  return { ok: true, notice: "Comment deleted." };
}
