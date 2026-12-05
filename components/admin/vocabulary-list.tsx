import type { Route } from "next";
import Link from "next/link";

import { modelCounts } from "@/lib/admin/overview";
import { ADMIN_SECTIONS, adminPath, sectionTabs } from "@/lib/admin/registry";
import { can } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";

/**
 * Every vocabulary this account may open, beside whichever one is on screen.
 *
 * It replaces a strip of tabs for one section. Seventeen word lists are one
 * thing to the reader -- the choices the other screens offer -- so they are
 * listed together, grouped by the registry's own sections, with the open one
 * marked. **Each is still its own route with its own `view` gate and grant
 * row**: this only draws links, and a list the account may not open is simply
 * not offered, the same rule the rail follows.
 *
 * One `<nav>` per section, labelled "<section> settings": the group is the
 * navigation landmark, and `check-admin.mjs` reads exactly that landmark to
 * prove a section's links and its one current marker.
 *
 * A server component with no state -- the URL is the state -- which is also
 * what lets it ask who is reading. The `requireStaff` is free: memoised per
 * request, and the page above has already run it.
 */
export async function VocabularyList({ activeKey }: { activeKey: string }) {
  const actor = await requireStaff();

  const groups = ADMIN_SECTIONS.map((section) => ({
    section,
    tabs: sectionTabs(section.key).filter((tab) => can(actor, tab.key, "view")),
  })).filter((group) => group.tabs.length > 0);

  // Counts are row data, so they ask `can(view)` per key inside; a failure
  // here costs the numbers, not the list.
  const counts = await modelCounts(
    actor,
    groups.flatMap((group) => group.tabs.map((tab) => tab.key)),
  ).catch(() => ({}) as Record<string, number>);

  return (
    <div className="admin-voc">
      {groups.map(({ section, tabs }) => (
        <nav aria-label={`${section.label} settings`} key={section.key} className="admin-voc-group">
          <div className="admin-voc-g">{section.label}</div>
          {tabs.map((tab) => (
            <Link
              key={tab.key}
              href={adminPath(tab) as Route}
              aria-current={tab.key === activeKey ? "page" : undefined}
              className="admin-voc-link"
            >
              {tab.labelPlural}
              {counts[tab.key] !== undefined && <span className="admin-voc-n">{counts[tab.key]}</span>}
            </Link>
          ))}
        </nav>
      ))}
    </div>
  );
}
