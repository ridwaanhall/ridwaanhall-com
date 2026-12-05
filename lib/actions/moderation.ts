import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";

import { isModeration, MODERATION_MODELS } from "@/lib/admin/change-log";
import { recordChange } from "@/lib/admin/change-log-write";
import { canDeleteComment } from "@/lib/data/comment-shapes";
import { MAX_PINNED } from "@/lib/data/guestbook-tree";
import { comment as commentTable, guestMessage } from "@/lib/db/app-schema";
import type { Executor } from "@/lib/db/client";

/**
 * The writes behind the public site's moderation actions, each the *body* of a
 * transaction: it takes `tx`, writes, and logs the act to the change history on
 * the same `tx`, so a rolled-back action logs nothing.
 *
 * **Deliberately not `"use server"`.** Every async export of such a module is a
 * callable endpoint, and none of these checks who is calling -- the actions in
 * `guestbook.ts` and `comments.ts` ask the capability first and then call in
 * here. `server-only` keeps it out of the client. It is a module of its own so
 * `scripts/check-moderation-log.mjs` can drive the real write inside a
 * transaction it rolls back.
 *
 * Only moderation is logged (see `isModeration`): a reader removing their own
 * comment is not an admin act and leaves no row naming them.
 */

/** As much of the acting account as a history row names. */
export type Moderator = { id: string; username: string; fullName: string };

/**
 * The key every guestbook pin contends on.
 *
 * Arbitrary, and it only has to be stable: advisory locks share one namespace
 * across the whole database, so a second feature wanting one picks a different
 * number and records it beside this.
 */
const GUESTBOOK_PIN_LOCK = 8_471_002;

export type PinOutcome = "missing" | "full" | "pinned" | "unpinned";

/**
 * Pin or unpin one message. The caller has already asked `can.pin`; pinning is
 * never an author's right, so every toggle that writes is moderation.
 */
export async function togglePinIn(tx: Executor, actor: Moderator, messageId: string): Promise<PinOutcome> {
  const [message] = await tx
    .select({ id: guestMessage.id, isPinned: guestMessage.isPinned })
    .from(guestMessage)
    .where(eq(guestMessage.id, messageId))
    .limit(1);

  if (!message) return "missing";

  if (message.isPinned) {
    await tx
      .update(guestMessage)
      .set({ isPinned: false, pinnedAt: null })
      .where(eq(guestMessage.id, messageId));
    await logPin(tx, actor, messageId, true, false);
    return "unpinned";
  }

  /*
   * Pinning is capped, and the cap has to hold under concurrency.
   *
   * Two requests could otherwise both read a count under the limit and both
   * save, pushing the pinned set past MAX_PINNED. So every pinner contends on
   * one lock, held for the transaction that reads the count and writes the flag.
   *
   * **An advisory lock, not a row lock**, and the difference is not cosmetic.
   * A row lock has to name a table, and a table name in a raw SQL string is
   * invisible to `tsc`, to eslint, to the build and to the unit suite -- so
   * nothing objects when it names a table this schema does not have, and
   * `search_path` resolves it against whatever schema does. A row lock also has
   * to find a *row*, so it locks nothing while the table is empty, which is
   * precisely when two first pins would race. This names neither: the key is a
   * constant, the lock exists whether or not any message does, and Postgres
   * releases it when the transaction ends rather than in a `finally` somebody
   * has to remember to write.
   *
   * The cast is what picks the overload -- `pg_advisory_xact_lock` accepts one
   * bigint and also two ints, and an untyped parameter leaves that ambiguous.
   */
  await tx.execute(sql`select pg_advisory_xact_lock(${GUESTBOOK_PIN_LOCK}::bigint)`);

  // Excluding this message means a concurrent request that already pinned it
  // does not make re-pinning it look like it would exceed the cap.
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(guestMessage)
    .where(and(eq(guestMessage.isPinned, true), ne(guestMessage.id, messageId)));

  if (n >= MAX_PINNED) return "full";

  await tx
    .update(guestMessage)
    .set({ isPinned: true, pinnedAt: new Date().toISOString() })
    .where(eq(guestMessage.id, messageId));
  await logPin(tx, actor, messageId, false, true);
  return "pinned";
}

/*
 * Logged under the descriptor's own field name, `isPinned`, so the history
 * page labels it "Pinned" from the Messages screen rather than showing a key.
 */
async function logPin(tx: Executor, actor: Moderator, messageId: string, before: boolean, after: boolean) {
  await recordChange(tx, actor, {
    modelKey: MODERATION_MODELS.message,
    recordId: messageId,
    action: "change",
    changes: { isPinned: [before, after] },
  });
}

/**
 * Delete a message and every reply under it; how many rows went.
 *
 * The caller has already asked `can.deleteMessages`. A guestbook delete is
 * never an author's right -- it is superuser-only, and it takes other readers'
 * replies with it -- so every delete that removes anything is moderation, and
 * is logged once, against the message that was asked for.
 */
export async function deleteMessageIn(tx: Executor, actor: Moderator, messageId: string): Promise<number> {
  /*
   * The whole branch goes with the node, and the branch has to be gathered
   * here rather than left to the database.
   *
   * `guest_message.reply_to_id` cascades in the database, so this is belt and
   * braces rather than the only thing standing between a delete and a foreign
   * key violation. It is here because the *notification* side needs the branch
   * gathered anyway, and because a constraint that were ever declared
   * `DEFERRABLE INITIALLY DEFERRED` would be checked only at commit: a
   * transaction that rolls
   * back never reaches the check, which is exactly what a test doing its own
   * cleanup does.
   *
   * `reply_to` is unbounded even though the panel only renders three levels, so
   * this walks the branch rather than assuming a depth. Deferred checking is
   * what lets one statement remove a parent and its children together without
   * caring about order.
   */
  const deleted = await tx.execute<{ id: string }>(sql`
    with recursive branch as (
      select ${guestMessage.id} as id
      from ${guestMessage}
      where ${guestMessage.id} = ${messageId}
      union all
      select reply.id
      from ${guestMessage} as reply
      join branch on reply.reply_to_id = branch.id
    )
    delete from ${guestMessage}
    where ${guestMessage.id} in (select id from branch)
    returning ${guestMessage.id} as id
  `).then((result) => result.rows);

  if (deleted.length > 0) {
    await recordChange(tx, actor, {
      modelKey: MODERATION_MODELS.message,
      recordId: messageId,
      action: "delete",
      changes: {},
    });
  }
  return deleted.length;
}

/**
 * Soft-delete one comment; whether it was still there to delete.
 *
 * The caller has already checked `canDeleteComment`. Logged only when that
 * check needed `moderate`: deleting your own comment is not moderation, and
 * the history keeps no row naming the reader who did it.
 */
export async function deleteCommentIn(
  tx: Executor,
  actor: Moderator,
  viewer: { userId: string; moderate: boolean },
  comment: { id: string; userId: string; isDeleted: boolean },
): Promise<boolean> {
  // Soft delete: a removed parent must not take its replies with it, and the
  // thread stays readable with a tombstone in place of the original text.
  const updated = await tx
    .update(commentTable)
    .set({ isDeleted: true })
    .where(and(eq(commentTable.id, comment.id), eq(commentTable.isDeleted, false)))
    .returning({ id: commentTable.id });

  const moderated = isModeration(
    canDeleteComment(comment, viewer),
    canDeleteComment(comment, { ...viewer, moderate: false }),
  );
  if (updated.length > 0 && moderated) {
    await recordChange(tx, actor, {
      modelKey: MODERATION_MODELS.comment,
      recordId: comment.id,
      action: "delete",
      changes: {},
    });
  }
  return updated.length > 0;
}
