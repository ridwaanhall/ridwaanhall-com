/**
 * The public site's moderation acts reach the change history, and nothing else
 * does.
 *
 * Drives the real writes behind `togglePin`, `deleteMessage` and
 * `deleteComment` -- `lib/actions/moderation.ts`, which those actions call once
 * they have asked the capability -- against `zz-` rows, inside one transaction
 * that is thrown away at the end:
 *
 *   - unpinning and pinning a message each log one `change` row, `isPinned`
 *     before and after, against `chat-message`
 *   - deleting a message logs one `delete` row with `{}`, however many replies
 *     went with it
 *   - a moderator deleting someone else's comment logs one `delete` with `{}`;
 *     a moderator or a reader deleting their own logs nothing
 *   - no row carries the reader's words or name
 *
 * Every id it created is then purged from `app.admin_change` by exact id in
 * `finally`, and proved gone: belt and braces under the rollback, and the
 * proof that a rolled-back action left no history behind.
 *
 *   npx tsx --conditions=react-server scripts/check-moderation-log.mjs
 */
import { config } from "dotenv";
import { purgeChangeHistory, reporter } from "./harness.mjs";

config({ path: ".env.local", quiet: true });

const { db, pool } = await import("../lib/db/client.ts");
const { comment, guestMessage } = await import("../lib/db/app-schema.ts");
const { deleteCommentIn, deleteMessageIn, togglePinIn } = await import("../lib/actions/moderation.ts");
const { sql } = await import("drizzle-orm");

const { check, finish } = reporter({ detailOnFailure: true });

const ROLLBACK = Symbol("rollback");
const ids = [];
const READER_WORDS = "zz-moderation-log reader words";

try {
  await db.transaction(async (tx) => {
    const one = async (query) => (await tx.execute(query)).rows[0];
    const staff = await one(
      sql`select id, username, trim(first_name || ' ' || last_name) as "fullName" from app.account where is_staff order by joined_at limit 1`,
    );
    const reader = await one(
      sql`select id, username, trim(first_name || ' ' || last_name) as "fullName" from app.account where not is_staff order by joined_at limit 1`,
    );
    const [{ id: postId }] = (await tx.execute(sql`select id from app.blog_post order by slug limit 1`)).rows;

    const history = async (recordId) =>
      (await tx.execute(
        sql`select actor_id, actor_label, model_key, action, changes from app.admin_change where record_id = ${recordId}`,
      )).rows;
    const leaks = (rows) => JSON.stringify(rows).includes(READER_WORDS) || JSON.stringify(rows).includes(reader.username);

    // --- pin and unpin -------------------------------------------------------
    const message = async (replyToId = null, pinned = false) => {
      const [row] = await tx
        .insert(guestMessage)
        .values({
          accountId: reader.id,
          body: READER_WORDS,
          postedAt: new Date().toISOString(),
          replyToId,
          isPinned: pinned,
          pinnedAt: pinned ? new Date().toISOString() : null,
        })
        .returning({ id: guestMessage.id });
      ids.push(row.id);
      return row.id;
    };

    const pinned = await message(null, true);
    check("unpinning answers unpinned", (await togglePinIn(tx, staff, pinned)) === "unpinned");
    let rows = await history(pinned);
    check(
      "an unpin logs one change row, isPinned [true, false], against chat-message",
      rows.length === 1 &&
        rows[0].model_key === "chat-message" &&
        rows[0].action === "change" &&
        rows[0].actor_id === staff.id &&
        JSON.stringify(rows[0].changes) === JSON.stringify({ isPinned: [true, false] }),
      JSON.stringify(rows),
    );

    const again = await togglePinIn(tx, staff, pinned);
    rows = await history(pinned);
    if (again === "pinned") {
      check(
        "a pin logs a second row, isPinned [false, true]",
        rows.length === 2 && rows.some((r) => JSON.stringify(r.changes) === JSON.stringify({ isPinned: [false, true] })),
        JSON.stringify(rows),
      );
    } else {
      check("a pin refused at the cap logs nothing", again === "full" && rows.length === 1, `${again}, ${rows.length} rows`);
    }

    // --- delete a message and its branch -------------------------------------
    const root = await message();
    const replyId = await message(root);
    await message(replyId);
    check("the branch delete removes all three", (await deleteMessageIn(tx, staff, root)) === 3);
    rows = await history(root);
    check(
      "a message delete logs one delete row with {}",
      rows.length === 1 && rows[0].action === "delete" && JSON.stringify(rows[0].changes) === "{}",
      JSON.stringify(rows),
    );
    check("its replies get no rows of their own", (await history(replyId)).length === 0);
    check("a delete that finds nothing logs nothing", (await deleteMessageIn(tx, staff, root)) === 0 && (await history(root)).length === 1);

    // --- comments ------------------------------------------------------------
    const addComment = async (accountId) => {
      const [row] = await tx
        .insert(comment)
        .values({
          targetKind: "blog_post",
          targetId: postId,
          accountId,
          body: READER_WORDS,
          replyToId: null,
          isDeleted: false,
          createdAt: new Date().toISOString(),
        })
        .returning({ id: comment.id, userId: comment.accountId, isDeleted: comment.isDeleted });
      ids.push(row.id);
      return row;
    };
    const asStaff = { userId: staff.id, moderate: true };

    const theirs = await addComment(reader.id);
    check("a moderator deletes someone else's comment", await deleteCommentIn(tx, staff, asStaff, theirs));
    rows = await history(theirs.id);
    check(
      "and it logs one delete row with {} against comment",
      rows.length === 1 && rows[0].model_key === "comment" && rows[0].action === "delete" && JSON.stringify(rows[0].changes) === "{}",
      JSON.stringify(rows),
    );

    const own = await addComment(staff.id);
    await deleteCommentIn(tx, staff, asStaff, own);
    check("a moderator deleting their own comment logs nothing", (await history(own.id)).length === 0);

    const readers = await addComment(reader.id);
    await deleteCommentIn(tx, reader, { userId: reader.id, moderate: false }, readers);
    check("a reader deleting their own comment logs nothing", (await history(readers.id)).length === 0);

    const all = (await tx.execute(sql`select * from app.admin_change where record_id = any(${`{${ids.join(",")}}`}::uuid[])`)).rows;
    check("no history row carries the reader's words or username", !leaks(all), `${all.length} rows`);

    throw ROLLBACK;
  });
} catch (error) {
  if (error !== ROLLBACK) {
    console.error("\nUnexpected error -- the transaction was rolled back anyway:\n", error);
    process.exitCode = 1;
  }
} finally {
  await purgeChangeHistory(pool, ids, check);
  const { rows } = await pool.query(
    "select (select count(*)::int from app.guest_message where id = any($1::uuid[])) + (select count(*)::int from app.comment where id = any($1::uuid[])) as n",
    [ids],
  );
  check("cleanup: no zz- message or comment survived the rollback", rows[0].n === 0, `${rows[0].n} left`);
  await pool.end();
}

process.exit(process.exitCode || finish((n) => `All ${n} moderation-log checks passed against the live schema.`));
