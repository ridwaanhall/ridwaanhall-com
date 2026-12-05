import "server-only";

import { actorLabelFor, type LoggedChanges } from "@/lib/admin/change-log";
import type { AdminActor } from "@/lib/auth/permissions";
import { adminChange } from "@/lib/db/app-schema";
import type { Executor } from "@/lib/db/client";

export type ChangeAction = "add" | "change" | "delete" | "access";

/**
 * Write one `admin_change` row, on the caller's transaction.
 *
 * **Always on `tx`, never on `db`.** The row is part of the write it
 * describes: a save that rolls back logs nothing, and a log insert that fails
 * fails the save. Kept here, apart from `change-log.ts`, so that module stays
 * pure and testable offline.
 *
 * The actor is only as much of an `AdminActor` as the row names, so the
 * public-site moderation actions (`lib/actions/moderation.ts`) pass the
 * reader's `UserProfile` straight in rather than building an admin actor.
 */
export async function recordChange(
  tx: Executor,
  actor: Pick<AdminActor, "id" | "username" | "fullName">,
  entry: { modelKey: string; recordId: string | null; action: ChangeAction; changes: LoggedChanges },
): Promise<void> {
  await tx.insert(adminChange).values({
    actorId: actor.id,
    actorLabel: actorLabelFor(actor),
    modelKey: entry.modelKey,
    recordId: entry.recordId,
    action: entry.action,
    changes: entry.changes,
  });
}
