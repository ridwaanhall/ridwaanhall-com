import type { Metadata, Route } from "next";
import Link from "next/link";

import { AccessMatrix, type MatrixRow } from "@/components/admin/access-matrix";
import { BackIcon } from "@/components/admin/admin-icons";
import { NothingHere } from "@/components/admin/nothing-here";
import { accessAccountSelect } from "@/lib/admin/models/access";
import { formModelFor } from "@/lib/admin/models";
import { accessVersion } from "@/lib/admin/record-version";
import { ADMIN_ENTRIES } from "@/lib/admin/registry";
import {
  grantableEntries,
  NO_GRANT,
  roleAllows,
  type AdminAction,
  type Grant,
} from "@/lib/auth/permissions";
import { getStaffUser, requireSuperuser } from "@/lib/auth/staff";
import { db } from "@/lib/db/client";
import { account, adminAccess } from "@/lib/db/app-schema";
import { isUuid } from "@/lib/utils/uuid";
import { eq } from "drizzle-orm";
import { ROW_LINK } from "@/components/admin/control-classes";
import { KeyChip, ScreenHead } from "@/components/admin/screen-head";

/**
 * One account's role and grants.
 *
 * The rows are the *registry*, not the stored grants: every grantable screen
 * appears whether or not this account has a row for it, because the question
 * the page asks is "what may this person do", and a screen missing from the
 * grid would be a question quietly not asked. A screen with no row reads as
 * four unticked boxes, which is exactly what it means.
 *
 * Two things the descriptors decide, resolved here so the client component
 * takes booleans and never a flag it might read wrongly:
 *
 *   * **`unavailable`** -- actions the model refuses to everybody. The three
 *     singletons have no add and no delete, `user` and `project-status` no add.
 *   * **`superuserOnly`** -- actions the model offers only to that role, which
 *     is to say the two `"superuser"` flags. They are not grantable, so they
 *     are not boxes.
 *
 * Both are read through `roleAllows`, which is the only thing permitted to look
 * at `canCreate`/`canDelete`: they are `boolean | "superuser"`, and a truthy
 * string tested with `!== false` reads as *allowed*.
 */
export async function generateMetadata({
  params,
}: PageProps<"/admin/access/[id]">): Promise<Metadata> {
  // Metadata is resolved apart from the page, so the page's gate does not cover
  // it: without this a signed-out request had the username in its <title>.
  const actor = await getStaffUser();
  if (!actor?.isSuperuser) return { title: "Access · Admin" };
  const { id } = await params;
  if (!isUuid(id)) return { title: "Access · Admin" };

  const [row] = await db
    .select({ username: account.username })
    .from(account)
    .where(eq(account.id, id))
    .limit(1);
  return { title: row ? `${row.username} · Access · Admin` : "Access · Admin" };
}

/** Never prerendered, like every other admin route: the session comes first. */
export const instant = false;

export default async function AdminAccessRecordPage({
  params,
}: PageProps<"/admin/access/[id]">) {
  // First, and before the id is even parsed. Superuser rather than staff: this
  // is the screen that hands out permissions. Held, because the matrix needs to
  // know whether it is being pointed at the account that is editing it.
  const actor = await requireSuperuser();

  const { id } = await params;
  const listHref = "/admin/access" as Route;

  // A key that is not a uuid is not "no such row": Postgres raises `22P02` on
  // it and the page answers 500 where the honest answer is not-found.
  if (!isUuid(id)) return <Missing listHref={listHref} />;

  const [target] = await db
    .select(accessAccountSelect)
    .from(account)
    .where(eq(account.id, id))
    .limit(1);
  if (!target) return <Missing listHref={listHref} />;

  const stored = await db
    .select({
      key: adminAccess.modelKey,
      view: adminAccess.canView,
      add: adminAccess.canAdd,
      change: adminAccess.canChange,
      delete: adminAccess.canDelete,
    })
    .from(adminAccess)
    .where(eq(adminAccess.accountId, id));

  const byKey = new Map<string, Grant>(
    stored.map((row) => [
      row.key,
      { view: row.view, add: row.add, change: row.change, delete: row.delete },
    ]),
  );

  const rows: MatrixRow[] = grantableEntries(ADMIN_ENTRIES).map((entry) => {
    const form = formModelFor(entry.key);
    const unavailable: AdminAction[] = [];
    const superuserOnly: AdminAction[] = [];

    for (const [act, flag] of [
      ["add", form?.canCreate],
      ["delete", form?.canDelete],
    ] as const) {
      // A screen with no form descriptor cannot be written through at all, so
      // both of its write actions are unavailable rather than merely ungranted.
      if (!form) unavailable.push(act as AdminAction);
      else if (flag === "superuser") superuserOnly.push(act as AdminAction);
      else if (!roleAllows(flag, false)) unavailable.push(act as AdminAction);
    }

    // A singleton is one row that is never added to and never removed, whatever
    // its descriptor happens to say -- `/admin/<key>` *is* that record's form.
    if (entry.singleton) {
      for (const act of ["add", "delete"] as AdminAction[]) {
        if (!unavailable.includes(act)) unavailable.push(act);
      }
    }

    // `change` on a screen with no form is not offered either: there is a
    // record page for it, and nothing to write through.
    if (!form && !unavailable.includes("change")) unavailable.push("change");

    return {
      key: entry.key,
      label: entry.labelPlural,
      group: entry.group,
      unavailable,
      superuserOnly: superuserOnly.filter((act) => !unavailable.includes(act)),
      grant: byKey.get(entry.key) ?? NO_GRANT,
    };
  });

  const fullName = `${target.firstName} ${target.lastName}`.trim();

  return (
    <div className="admin-fade space-y-8">
      <Link
        href={listHref}
        className={ROW_LINK}
      >
        <BackIcon height={14} width={14} />
        Access
      </Link>

      <div>
        <ScreenHead
          title={target.username}
          meta={
            <>
              {fullName || target.email || "Account"}
              <KeyChip>{target.id}</KeyChip>
            </>
          }
        />
        {/*
          There is no "not staff" banner beside this one any more: the list this
          screen is reached from is staff only, and `account_superuser_is_staff`
          refuses the one row that used to arrive here without the flag. Being
          inactive is still legal and still stops a sign-in, so it still needs
          saying -- and it is set on Users, not here.
        */}
        {!target.isActive && (
          <p className="mt-4 text-[14px] font-medium text-zinc-200">
            This account is inactive, so it cannot sign in. Also set on Users.
          </p>
        )}
      </div>

      <AccessMatrix
        accountId={target.id}
        username={target.username}
        isSelf={target.id === actor.id}
        initialSuperuser={target.isSuperuser}
        version={accessVersion(target.isSuperuser, stored)}
        rows={rows}
        listHref={listHref}
      />
    </div>
  );
}

/**
 * Rendered rather than thrown.
 *
 * `notFound()` here would answer under an HTTP 200 anyway -- the status is
 * committed as soon as the route is known to be dynamic, and reading the
 * session is what makes it so -- and the admin's own "Nothing here" is the
 * better of the two screens.
 */
function Missing({ listHref }: { listHref: Route }) {
  return (
    <NothingHere
      message="There is no account with that id. It may have been deleted."
      backLabel="Access"
      backHref={listHref}
    />
  );
}
