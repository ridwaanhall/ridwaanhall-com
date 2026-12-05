import type { Route } from "next";
import Link from "next/link";

import { contentFacts, modelCounts, recentWork } from "@/lib/admin/overview";
import { railAreas, VOCABULARIES_KEY } from "@/lib/admin/rail-groups";
import { ADMIN_ENTRIES_BY_KEY, adminPath } from "@/lib/admin/registry";
import { can, hasAnyAccess, permittedKeys } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";

/**
 * The admin index: what changed, what needs a look, and every screen.
 *
 * It shows what *this account* may open, which is not the same as what the
 * admin holds. A row leading to a screen that answers not-found is worse than
 * no row, and a row that names a screen somebody is being kept out of hands
 * them a map of the place instead of an explanation. Every number is held to the
 * same rule: `lib/admin/overview.ts` asks `can(view)` per model before it
 * builds a query, so a count is not row data an account was not meant to see.
 *
 * "Pick up where you left off" is the change log for a superuser and each
 * model's own `updated_at` for everybody else; the log names who changed what
 * on screens a staff account cannot open, so the function that reads it refuses
 * anybody else itself.
 */

/**
 * Never prerendered, for the same reason as the layout and the changelist
 * beside it: the first thing this page does is read the session, so there is no
 * shell to build ahead of the request. The layout carrying `instant = false`
 * does not cover the pages under it -- each route decides for itself.
 */
export const instant = false;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Chevron() {
  return (
    <svg className="admin-i" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--fh-mute)" }}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export default async function AdminIndexPage() {
  // The first await, and the gate: a non-staff reader receives none of this.
  const actor = await requireStaff();
  const permitted = new Set(permittedKeys(actor));

  const areas = railAreas(permitted);
  const screens = areas.reduce((total, { items }) => total + items.length, 0);
  const vocabularies =
    areas.flatMap((area) => area.items).find((item) => item.key === VOCABULARIES_KEY)?.total ?? 0;

  const countKeys = areas
    .flatMap((area) => area.items)
    .map((item) => item.key)
    .filter((key) => key !== VOCABULARIES_KEY && key !== "access" && key !== "history");

  const [facts, recent, counts] = await Promise.all([
    contentFacts(actor),
    recentWork(actor),
    modelCounts(actor, countKeys).catch(() => ({}) as Record<string, number>),
  ]);

  const kpis = [
    facts.projectTotal !== null && {
      label: "Projects",
      value: facts.projectTotal,
      note: `${facts.projectPublished ?? 0} published`,
    },
    facts.blogTotal !== null && {
      label: "Blog posts",
      value: facts.blogTotal,
      note: `${facts.blogPublished ?? 0} published`,
    },
    {
      label: "Screens",
      value: screens,
      note: `across ${plural(areas.length, "area", "areas")}`,
    },
    vocabularies > 0 && {
      label: "Vocabularies",
      value: vocabularies,
      note: "the choices other screens offer",
    },
  ].filter((kpi): kpi is { label: string; value: number; note: string } => kpi !== false);

  const looks = [
    facts.blogTotal !== null &&
      facts.blogPublished !== null &&
      facts.blogTotal > facts.blogPublished && {
        key: "drafts",
        title: plural(facts.blogTotal - facts.blogPublished, "blog post", "blog posts") + " not published",
        note: "Drafts stay off the site until published",
        href: adminPath(ADMIN_ENTRIES_BY_KEY.get("blog-post")!),
        filled: true,
      },
    facts.projectTotal !== null &&
      facts.projectPublished !== null &&
      facts.projectTotal > facts.projectPublished && {
        key: "project-drafts",
        title: plural(facts.projectTotal - facts.projectPublished, "project", "projects") + " not published",
        note: "Hidden from the public list",
        href: adminPath(ADMIN_ENTRIES_BY_KEY.get("project")!),
        filled: true,
      },
    facts.projectNoCategory !== null &&
      facts.projectNoCategory > 0 && {
        key: "uncategorised",
        title: plural(facts.projectNoCategory, "project", "projects") + " without a kind",
        note: "No category, so no filter chip",
        href: adminPath(ADMIN_ENTRIES_BY_KEY.get("project")!),
        filled: false,
      },
    can(actor, "comment", "view") && {
      key: "moderation",
      title: "Comments and guestbook",
      note: "Moderated on the site, logged in History",
      href: adminPath(ADMIN_ENTRIES_BY_KEY.get("comment")!),
      filled: false,
    },
  ].filter((row): row is NonNullable<typeof row> & object => Boolean(row));

  const newProject = can(actor, "project", "add");
  const newPost = can(actor, "blog-post", "add");

  return (
    <div className="admin-fade">
      <div className="admin-head">
        <div>
          <h1 className="admin-t1">Overview</h1>
          <p className="admin-meta admin-note">
            {plural(screens, "screen", "screens")} across {plural(areas.length, "area", "areas")}.
            Everything you can open, one step away.
          </p>
        </div>
        {(newProject || newPost) && (
          <div className="admin-inline">
            {newProject && (
              <Link
                href={`${adminPath(ADMIN_ENTRIES_BY_KEY.get("project")!)}/new` as Route}
                className="admin-btn"
              >
                New project
              </Link>
            )}
            {newPost && (
              <Link
                href={`${adminPath(ADMIN_ENTRIES_BY_KEY.get("blog-post")!)}/new` as Route}
                className="admin-btn admin-btn-solid"
              >
                New post
              </Link>
            )}
          </div>
        )}
      </div>

      {/*
        A staff account with no grants yet is a real state, not a fault: the
        account is in, and nobody has said what it may do. Saying that plainly
        is the difference between "your access has not been set up" and a page
        that looks broken.
      */}
      {!hasAnyAccess(actor) && (
        <p className="admin-meta">
          This account can sign in to the admin, but has not been given access to any screen yet. A
          superuser sets that on the Access screen.
        </p>
      )}

      <div className="admin-kpis" style={{ "--admin-k": kpis.length } as React.CSSProperties}>
        {kpis.map((kpi) => (
          <div className="admin-kpi" key={kpi.label}>
            <span className="admin-meta">{kpi.label}</span>
            <b className="admin-kpi-n">{kpi.value}</b>
            <span className="admin-meta">{kpi.note}</span>
          </div>
        ))}
      </div>

      <div className="admin-two">
        <section className="admin-sec" aria-labelledby="overview-recent">
          <div className="admin-sec-h">
            <h2 className="admin-t2" id="overview-recent">
              Pick up where you left off
            </h2>
            {actor.isSuperuser && (
              <Link href="/admin/history" className="admin-meta">
                History
              </Link>
            )}
          </div>
          {recent.length === 0 ? (
            <p className="admin-meta">Nothing edited yet.</p>
          ) : (
            <div>
              {recent.map((item) => (
                <Link href={item.href as Route} className="admin-list-row" key={item.href}>
                  <span className="admin-list-main">
                    <span className="admin-t3">{item.title}</span>
                    <span className="admin-meta">
                      {item.kind} · {item.meta}
                    </span>
                  </span>
                  <Chevron />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="admin-sec" aria-labelledby="overview-look">
          <div className="admin-sec-h">
            <h2 className="admin-t2" id="overview-look">
              Needs a look
            </h2>
            <span className="admin-meta">from the data</span>
          </div>
          {looks.length === 0 ? (
            <p className="admin-meta">Nothing needs attention.</p>
          ) : (
            <div>
              {looks.map((row) => (
                <Link href={row.href as Route} className="admin-list-row" key={row.key}>
                  <span className={row.filled ? "admin-dot" : "admin-dot admin-dot-off"} />
                  <span className="admin-list-main">
                    <span className="admin-t3">{row.title}</span>
                    <span className="admin-meta">{row.note}</span>
                  </span>
                  <Chevron />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="admin-sec" aria-labelledby="overview-screens">
        <div className="admin-sec-h">
          <h2 className="admin-t2" id="overview-screens">
            Every screen
          </h2>
          {/* Backup is not a registry screen -- there are no rows to list -- so
              it is linked here, and only for the role its route admits. */}
          {actor.isSuperuser && (
            <Link href="/admin/backup" className="admin-meta">
              Back up or restore
            </Link>
          )}
        </div>
        <div className="admin-areas">
          {areas.map((area) => (
            <div className="admin-areas-col" key={area.title}>
              <div className="admin-rg-t admin-areas-t">{area.title}</div>
              {area.items.map((item) => (
                <Link href={item.href as Route} className="admin-areas-link" key={item.key}>
                  <span>{item.label}</span>
                  {item.singleton ? (
                    <span className="admin-mono">1</span>
                  ) : item.total !== undefined ? (
                    <span className="admin-mono">{item.total}</span>
                  ) : counts[item.key] !== undefined ? (
                    <span className="admin-mono">{counts[item.key]}</span>
                  ) : null}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
