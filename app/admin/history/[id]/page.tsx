import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";

import { BackIcon } from "@/components/admin/admin-icons";
import { ROW_LINK, SECTION_TITLE } from "@/components/admin/control-classes";
import { NothingHere } from "@/components/admin/nothing-here";
import { KeyChip, ScreenHead } from "@/components/admin/screen-head";
import { adminDateTime } from "@/lib/admin/format";
import { changeRows } from "@/lib/admin/history-view";
import { actionLabel, recordHref, screenLabel } from "@/lib/admin/models/history";
import { can } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";
import { db } from "@/lib/db/client";
import { adminChange } from "@/lib/db/app-schema";
import { isUuid } from "@/lib/utils/uuid";

/**
 * One change: who, when, which record, and its fields before and after.
 *
 * Read-only. There is no form, no button and no action anywhere on it, and
 * `permits` refuses every write on this key to a superuser as well.
 *
 * The title is static on purpose: the change's screen and actor are row data,
 * and metadata is resolved apart from the page, so it would need a gate of its
 * own -- the access page shows what that costs.
 */
export const metadata: Metadata = {
  title: "Change · Admin",
};

/** Never prerendered, like every other admin route: the session comes first. */
export const instant = false;

export default async function AdminHistoryRecordPage({ params }: PageProps<"/admin/history/[id]">) {
  // The two questions, before `params` becomes a query. See the list page.
  const actor = await requireStaff();
  if (!can(actor, "history", "view")) notFound();

  const { id } = await params;
  const listHref = "/admin/history" as Route;

  // Not a uuid is not-found, never a `22P02` from Postgres.
  if (!isUuid(id)) return <Missing listHref={listHref} />;

  const [row] = await db
    .select({
      id: adminChange.id,
      at: adminChange.at,
      actorLabel: adminChange.actorLabel,
      modelKey: adminChange.modelKey,
      recordId: adminChange.recordId,
      action: adminChange.action,
      changes: adminChange.changes,
    })
    .from(adminChange)
    .where(eq(adminChange.id, id))
    .limit(1);
  if (!row) return <Missing listHref={listHref} />;

  const rows = changeRows(row.modelKey, row.changes);
  const href = recordHref(row);

  return (
    <div className="admin-fade space-y-8">
      <Link href={listHref} className={ROW_LINK}>
        <BackIcon height={14} width={14} />
        Change history
      </Link>

      <ScreenHead
        title={`${actionLabel(row.action)}: ${screenLabel(row.modelKey)}`}
        meta={
          <>
            {adminDateTime(row.at)}
            <span>by {row.actorLabel || "an unnamed account"}</span>
            {row.recordId &&
              (href ? (
                <Link href={href as Route} className="underline-offset-2 hover:text-indigo-400 hover:underline">
                  <KeyChip>{row.recordId}</KeyChip>
                </Link>
              ) : (
                <KeyChip>{row.recordId}</KeyChip>
              ))}
          </>
        }
      />

      <section>
        <h2 className={`mb-3 ${SECTION_TITLE}`}>Changes</h2>
        {rows.length === 0 ? (
          <p className="border-y border-zinc-800 py-4 text-sm text-zinc-500">No field values were recorded for this change.</p>
        ) : (
          <table className="w-full border-y border-zinc-800 text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-left text-[12px] text-zinc-500">
                <th scope="col" className="px-3 py-2.5 font-medium">Field</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Before</th>
                <th scope="col" className="px-3 py-2.5 font-medium">After</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((change, index) => (
                <tr key={`${change.label}-${index}`} className="border-t border-zinc-800/70 first:border-t-0">
                  <th scope="row" className="px-3 py-2.5 text-left align-top font-medium text-zinc-200">
                    {change.label}
                  </th>
                  {change.note ? (
                    <td colSpan={2} className="px-3 py-2.5 align-top text-zinc-500">
                      {change.note}
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-2.5 align-top wrap-anywhere text-zinc-400">{change.before}</td>
                      <td className="px-3 py-2.5 align-top wrap-anywhere text-zinc-300">{change.after}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Missing({ listHref }: { listHref: Route }) {
  return (
    <NothingHere
      message="There is no change with that id."
      backLabel="Change history"
      backHref={listHref}
    />
  );
}
