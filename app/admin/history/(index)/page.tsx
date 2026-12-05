import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ChangelistScreen } from "@/components/admin/changelist-screen";
import { ScreenHead } from "@/components/admin/screen-head";
import { historyList } from "@/lib/admin/models/history";
import { ADMIN_ENTRIES_BY_KEY } from "@/lib/admin/registry";
import { can } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";

/**
 * Every admin write, newest first.
 *
 * A static segment beside `[model]`, in its own `(index)` group for the same
 * reason the access screen is: a `loading.tsx` beside a page is also the
 * fallback for that segment's children, and the list skeleton must not stand
 * in front of a change's detail page.
 *
 * The list is the ordinary changelist over an ordinary descriptor -- see
 * `lib/admin/models/history.ts`. Nothing on it writes: there is no form, and
 * `permits` refuses add, change and delete on a `readOnly` screen to everybody.
 */
export const metadata: Metadata = {
  title: "Change history · Admin",
};

/** Never prerendered, like every other admin route: the session comes first. */
export const instant = false;

export default async function AdminHistoryPage({ searchParams }: PageProps<"/admin/history">) {
  /*
   * The two questions, in order, before anything is read. `can` refuses a
   * `superuserOnly` screen to every staff account whatever its grant rows say,
   * so this is a superuser gate asked the way every model page asks. Refused as
   * not-found, so a staff account is not told the screen exists.
   */
  const actor = await requireStaff();
  if (!can(actor, "history", "view")) notFound();

  const entry = ADMIN_ENTRIES_BY_KEY.get("history")!;

  return (
    <div className="admin-fade space-y-8">
      <ScreenHead title={entry.labelPlural} lead={entry.blurb} />

      <ChangelistScreen entry={entry} model={historyList} searchParams={searchParams} />
    </div>
  );
}
