"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { deleteMessageIn, togglePinIn } from "@/lib/actions/moderation";
import { getViewer } from "@/lib/auth/viewer";
import { guestbookTooFast, lockPosting, SLOW_DOWN } from "@/lib/auth/throttle";
import { db } from "@/lib/db/client";
import { notifyNewGuestbookMessage } from "@/lib/email/guestbook-notify";
import { guestMessage } from "@/lib/db/app-schema";
import { MAX_MESSAGE_LENGTH, MAX_PINNED, MIN_MESSAGE_LENGTH } from "@/lib/data/guestbook-tree";
import { normaliseNewlines } from "@/lib/utils/newlines";
import { isUuid } from "@/lib/utils/uuid";

/**
 * The guestbook's mutations.
 *
 * **None of these returns markup, and that is the point.** Appending one
 * message client-side means deciding where it goes, which depends on the depth
 * cap and on whether its parent fell inside the fetched window -- a second
 * implementation of the threading, free to disagree with the first.
 * `revalidatePath` avoids that: the server re-runs `getThread()` and React
 * reconciles the result, so there is one implementation of the threading and
 * one definition of the markup.
 *
 * **Every action re-checks permission from the database.** The session token
 * says who you are; `getUserProfile` says what you may do. Sessions are
 * thirty-day JWTs, so a token that carried the answer would keep asserting it
 * for a month after somebody's staff flag was cleared -- and deleting other
 * people's messages is not a thing to be wrong about for a month.
 *
 * Notices are worded here rather than in the client, so these and the comment
 * views stay parallel: a reader sees one feature and it should not phrase
 * itself differently depending on which mechanism carried it.
 */

export type ActionResult = { ok: true; notice: string } | { ok: false; error: string };

const GUESTBOOK_PATH = "/guestbook";

export async function sendMessage(formData: FormData): Promise<ActionResult> {
  const profile = await getViewer();
  if (!profile) return { ok: false, error: "Sign in to post a message." };

  /*
   * And being signed in is no longer the whole of it. `can.guestbook` is false
   * for an account switched off on the Public access screen, and for any
   * inactive one -- which until now meant nothing outside the admin.
   */
  if (!profile.can.guestbook) {
    return { ok: false, error: "This account cannot post to the guestbook." };
  }

  /*
   * Normalised, because the composer is a `<textarea>` and a message is stored
   * exactly as typed. A browser submitting a form rewrites every line break in
   * every field value to CRLF, so without this a two-line message is stored
   * with carriage returns that were never typed -- and the length checked below
   * counts one character per line that nobody wrote.
   */
  const text = normaliseNewlines(String(formData.get("message") ?? "")).trim();
  if (!text) return { ok: false, error: "Message cannot be empty" };
  if (text.length < MIN_MESSAGE_LENGTH) {
    return { ok: false, error: `Message must be at least ${MIN_MESSAGE_LENGTH} characters long` };
  }
  if (text.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, error: `Message must be ${MAX_MESSAGE_LENGTH} characters or less` };
  }

  /*
   * An unknown or malformed `reply_to` posts the message anyway, just not as a
   * reply: rejecting the whole post would lose what someone typed over a stale
   * button. Malformed is checked first, because a key that is not a uuid makes
   * Postgres raise rather than find nothing.
   */
  const replyToId = String(formData.get("reply_to") ?? "");
  let replyTo: string | null = null;
  if (isUuid(replyToId)) {
    const [parent] = await db
      .select({ id: guestMessage.id })
      .from(guestMessage)
      .where(eq(guestMessage.id, replyToId))
      .limit(1);
    replyTo = parent?.id ?? null;
  }

  // The limit is counted and the message written under one lock, or posts
  // sent at once all read a count under it (see `lockPosting`).
  const created = await db.transaction(async (tx) => {
    await lockPosting(tx, profile.id);
    if (await guestbookTooFast(profile.id, tx)) return "too-fast" as const;
    const [row] = await tx
      .insert(guestMessage)
      .values({
        accountId: profile.id,
        body: text,
        postedAt: new Date().toISOString(),
        replyToId: replyTo,
        isPinned: false,
        pinnedAt: null,
      })
      .returning({ id: guestMessage.id });
    return row;
  });
  if (created === "too-fast") return { ok: false, error: SLOW_DOWN };

  /*
   * Three notifications: the owner, the sender, and whoever is being replied
   * to.
   *
   * `after` rather than `await`, so the reader is not kept waiting on three
   * SMTP round trips for a message that is already saved -- and `void` on top,
   * because `notifyNewGuestbookMessage` never rejects: a mail server having a
   * bad day must not stop someone leaving a message.
   */
  if (created) after(() => void notifyNewGuestbookMessage(created.id));

  revalidatePath(GUESTBOOK_PATH);
  return { ok: true, notice: replyTo ? "Reply posted." : "Message posted." };
}

export async function deleteMessage(messageId: string): Promise<ActionResult> {
  const profile = await getViewer();
  if (!profile) return { ok: false, error: "Sign in to manage messages." };
  // Superuser, where pinning below is staff: a guestbook delete is a recursive
  // hard delete with no tombstone, so it is the one public act nothing can undo.
  if (!profile.can.deleteMessages) {
    return { ok: false, error: "Only the owner can delete a guestbook message." };
  }
  if (!isUuid(messageId)) return { ok: false, error: "Message not found" };

  // The branch goes with the node, and the delete and its history row share
  // one transaction (see `deleteMessageIn`).
  const deleted = await db.transaction((tx) => deleteMessageIn(tx, profile, messageId));

  if (deleted === 0) return { ok: false, error: "Message not found" };

  revalidatePath(GUESTBOOK_PATH);
  return { ok: true, notice: "Message deleted." };
}

export async function togglePin(messageId: string): Promise<ActionResult> {
  const profile = await getViewer();
  if (!profile) return { ok: false, error: "Sign in to manage messages." };
  if (!profile.can.pin) {
    return { ok: false, error: "Only an editor can pin a guestbook message." };
  }
  if (!isUuid(messageId)) return { ok: false, error: "Message not found" };

  // The read, the cap, the flag and its history row in one transaction, under
  // the pin lock (see `togglePinIn`).
  const outcome = await db.transaction((tx) => togglePinIn(tx, profile, messageId));

  if (outcome === "missing") return { ok: false, error: "Message not found" };
  if (outcome === "full") {
    return { ok: false, error: `Maximum of ${MAX_PINNED} pinned messages reached. Unpin one first.` };
  }
  revalidatePath(GUESTBOOK_PATH);
  return { ok: true, notice: outcome === "pinned" ? "Message pinned." : "Message unpinned." };
}
