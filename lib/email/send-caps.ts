import { createHmac } from "node:crypto";

import { and, eq, gt, lt, sql, type SQL } from "drizzle-orm";

import { emailSend } from "@/lib/db/app-schema";
import { db } from "@/lib/db/client";

/**
 * How much mail the site will send to people who are not the owner.
 *
 * The contact form's auto-reply goes to whatever address the form was given,
 * and a guestbook post can mail the poster and whoever they answered. Without a
 * ceiling that is a way to have this domain mail a stranger on demand, which is
 * how a sending reputation is lost. Turnstile and the five-posts-a-minute brake
 * in `lib/auth/throttle.ts` slow a script down; these stop it adding up.
 *
 * **Mail to the owner is never capped or recorded.** The owner's notification
 * is what both forms exist to deliver, so a visitor over a cap still reaches
 * the owner and only loses their own courtesy copy.
 *
 * Counted from rows in `app.email_send`, because a serverless function keeps no
 * memory between requests: a count of rows holds across every instance. Every
 * window is rolling, so "a day" is the last twenty-four hours, not a calendar
 * date that resets at midnight in some zone.
 *
 * Deliberately no `server-only` marker, which throws under the plain node test
 * runner: the rule below is the part worth testing, and it lives beside the
 * query it governs so the two cannot drift apart. The database client connects
 * lazily, so loading this costs a test nothing.
 */

export type SendFamily = "contact" | "guestbook";

export type CapName = "total" | "recipient" | "ip" | "account";

export type Cap = { limit: number; windowSeconds: number };

/** A family's caps. A cap that is absent does not apply to that family. */
export type FamilyCaps = { total: Cap; recipient: Cap; ip?: Cap; account?: Cap };

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const SEND_CAPS: Record<SendFamily, FamilyCaps> = {
  // The auto-reply. One per address a day is all a real visitor ever needs;
  // three per IP an hour still lets a shared connection write in.
  contact: {
    total: { limit: 100, windowSeconds: DAY },
    recipient: { limit: 1, windowSeconds: DAY },
    ip: { limit: 3, windowSeconds: HOUR },
  },
  // The poster's receipt and the reply notification. Per account rather than
  // per IP, because posting needs a session; ten minutes per recipient folds a
  // burst of replies to one person into a single email.
  guestbook: {
    total: { limit: 100, windowSeconds: DAY },
    recipient: { limit: 1, windowSeconds: 10 * MINUTE },
    account: { limit: 20, windowSeconds: DAY },
  },
};

/** Checked in this order, so a refusal names the widest cap that was hit. */
const ORDER: CapName[] = ["total", "account", "ip", "recipient"];

/** Rows already sent inside each cap's window. A missing count means the cap does not apply. */
export type SendCounts = Partial<Record<CapName, number>>;

/**
 * Which cap one more send would break, or `null` when it may go.
 *
 * A cap applies only when the family has it **and** a count was supplied: an
 * IP the request did not carry, or a send with no account behind it, has
 * nothing to count, and treating that as zero or as full would be guessing.
 */
export function capReached(caps: FamilyCaps, counts: SendCounts): CapName | null {
  for (const name of ORDER) {
    const cap = caps[name];
    const sent = counts[name];
    if (cap && sent !== undefined && sent >= cap.limit) return name;
  }
  return null;
}

/** Prefixed to every input, so this HMAC never matches one made elsewhere with the same secret. */
const FINGERPRINT_DOMAIN = "email-send:";

/**
 * The stored form of an address or an IP: HMAC-SHA256 hex, keyed with the
 * server's secret, of the trimmed, lower-cased value.
 *
 * Keyed because a plain hash of an IPv4 address is reversed by hashing all four
 * billion of them, and an address by hashing a list of addresses; without the
 * secret a leaked row is only noise. Lower-cased because `A@x.com` and
 * `a@x.com` reach the same inbox, and a cap that a capital letter steps around
 * is not one. Matching is all a cap needs, so the raw value is never written.
 */
export function fingerprint(value: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(FINGERPRINT_DOMAIN + value.trim().toLowerCase())
    .digest("hex");
}

/** How far back the counts look: the widest window any family uses. */
const LOOKBACK_SECONDS = Math.max(
  ...Object.values(SEND_CAPS).flatMap((caps) =>
    Object.values(caps).map((cap: Cap) => cap.windowSeconds),
  ),
);

/** Rows older than this are deleted whenever a send is claimed. */
const RETENTION_SECONDS = 7 * DAY;

/**
 * The key every claim of one family contends on, beside the guestbook pin
 * (8_471_002), the patch notes (8_471_003) and posting (8_471_004).
 *
 * The total cap spans every sender, so the lock has to as well: keyed on the
 * family, not the recipient. Mail is rare enough that serialising one family's
 * claims costs nothing anyone would notice.
 */
const SEND_LOCK = 8_471_005;

const since = (seconds: number): SQL => sql`now() - make_interval(secs => ${seconds}::int)`;

/** `count(*)` over the family's rows that also match `where`, inside one window. */
function countWithin(seconds: number, where?: SQL) {
  const window = sql`${emailSend.sentAt} > ${since(seconds)}`;
  const filter = where ? sql`${where} and ${window}` : window;
  return sql<number>`count(*) filter (where ${filter})`.mapWith(Number);
}

export type SendRequest = {
  family: SendFamily;
  recipient: string;
  /** The client IP, when the request carried one. */
  ip?: string | null;
  /** The account the mail is sent on behalf of, when there is one. */
  accountId?: string | null;
};

/**
 * Reserve one send, or say it must not go.
 *
 * `true` means a row was written and the caller should send; `false` means a
 * cap was reached **or the check itself failed**. Failing closed is right for
 * mail that is only ever a courtesy copy, and it never throws: both callers
 * have already done the part that matters.
 *
 * The row is written before the send rather than after it succeeds, so a send
 * that fails still counts. That errs towards sending less, which is the side a
 * cap should err on.
 *
 * A request that carried no IP header skips the per-IP contact cap, since there
 * is nothing to count it by; the per-recipient and daily caps still hold, so
 * the worst it buys is one auto-reply per address a day within the global 100.
 *
 * With no `AUTH_SECRET` nothing can be fingerprinted, so nothing is sent:
 * an unkeyed hash is the thing the key exists to avoid.
 */
export async function claimSend({ family, recipient, ip, accountId }: SendRequest): Promise<boolean> {
  if (!recipient.trim()) return false;

  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    console.error(`Email not sent: AUTH_SECRET is unset, so the ${family} caps cannot be checked.`);
    return false;
  }

  const caps = SEND_CAPS[family];
  const recipientHash = fingerprint(recipient, secret);
  const ipHash = ip?.trim() ? fingerprint(ip, secret) : null;
  const account = accountId ?? null;

  try {
    return await db.transaction(async (tx) => {
      // A count is only a limit if nothing inserts between reading it and
      // writing the row: without this, a burst of requests all read a count
      // under the cap and all send.
      await tx.execute(sql`select pg_advisory_xact_lock(${SEND_LOCK}::int, hashtext(${family}))`);

      await tx.delete(emailSend).where(lt(emailSend.sentAt, since(RETENTION_SECONDS)));

      const [row] = await tx
        .select({
          total: countWithin(caps.total.windowSeconds),
          recipient: countWithin(caps.recipient.windowSeconds, sql`${emailSend.recipientHash} = ${recipientHash}`),
          ...(caps.ip && ipHash
            ? { ip: countWithin(caps.ip.windowSeconds, sql`${emailSend.ipHash} = ${ipHash}`) }
            : {}),
          ...(caps.account && account
            ? { account: countWithin(caps.account.windowSeconds, sql`${emailSend.accountId} = ${account}`) }
            : {}),
        })
        .from(emailSend)
        .where(and(eq(emailSend.family, family), gt(emailSend.sentAt, since(LOOKBACK_SECONDS))));

      const reached = capReached(caps, row ?? {});
      if (reached) {
        // The family and the cap only: the address is exactly what is not logged.
        console.warn(`Email not sent: the ${family} ${reached} cap is reached.`);
        return false;
      }

      await tx.insert(emailSend).values({ family, recipientHash, ipHash, accountId: account });
      return true;
    });
  } catch (error) {
    console.error(`Email cap check failed for ${family}; not sending:`, error);
    return false;
  }
}
