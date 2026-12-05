/**
 * How fast one account may use the admin's jump palette.
 *
 * **This one cannot be counted from rows**, which is how the limits above work:
 * a search writes nothing, so there is nothing to count and no schema to add a
 * table to for it. It is a sliding window held in memory instead, which makes it
 * best-effort in the way the others are not -- each serverless instance keeps
 * its own, so the real ceiling is the limit times the instances warm at once.
 * That is acceptable for what it guards: every call is already bounded by
 * `JUMP_PER_MODEL` rows per screen and the screens the account may view, and
 * the limit is there to stop a loop, not to meter a person.
 */
export const JUMP_CALLS = 30;
export const JUMP_WINDOW_MS = 10_000;

const jumpCalls = new Map<string, number[]>();

/** Records a call and says whether it is over the limit; `now` is for tests. */
export function jumpTooFast(accountId: string, now: number = Date.now()): boolean {
  const recent = (jumpCalls.get(accountId) ?? []).filter((at) => now - at < JUMP_WINDOW_MS);
  const over = recent.length >= JUMP_CALLS;
  // A refused call is not recorded, so a caller that stops is let back in after
  // one window rather than being held out by its own retries.
  if (!over) recent.push(now);
  if (recent.length === 0) jumpCalls.delete(accountId);
  else jumpCalls.set(accountId, recent);
  return over;
}
