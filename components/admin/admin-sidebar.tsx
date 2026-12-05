"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";

import { isCurrent, railAreas, VOCABULARIES_KEY, type RailArea } from "@/lib/admin/rail-groups";
import { useClosedWhenHidden } from "@/lib/motion/use-closed-when-hidden";
import { ROLE_LABEL, adminRole } from "@/lib/auth/roles";

/**
 * Icon outlines by registry key, as path data. A key with none draws the
 * document, which is the right answer for most of the list screens.
 */
const PATH = {
  home: "M3 11 12 4l9 7v8a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  doc: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  msg: "M4 5h16v11H8l-4 4z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  brief: "M4 8h16v11H4zM9 8V5h6v3",
  scale: "M12 4v16M5 8h14M5 8l-2 6h4zM19 8l-2 6h4z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2L9 3 6 4l.5 2L5 7.5 3 7l-1 3 2 1v2l-2 1 1 3 2-.5L6.5 18 6 20l3 1 1-2h4l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3-2-1z",
  key: "M15 7a4 4 0 1 1-3.5 6L4 20.5V17h3v-3h3l1.5-1.5",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  tag: "M3 12V4h8l9 9-8 8zM8 8h.01",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  out: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  rail: "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 4v16",
} as const;

const ICON_FOR: Record<string, keyof typeof PATH> = {
  "blog-post": "doc",
  project: "grid",
  comment: "msg",
  "chat-message": "msg",
  profile: "user",
  "hiring-profile": "user",
  "open-to-work-profile": "user",
  user: "user",
  experience: "brief",
  application: "brief",
  "job-opening": "brief",
  "legal-document": "scale",
  "legal-section": "scale",
  "site-setting": "gear",
  access: "key",
  "public-access": "key",
  history: "clock",
  [VOCABULARIES_KEY]: "tag",
};

function Glyph({ name }: { name: keyof typeof PATH }) {
  return (
    <svg className="admin-i" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATH[name]} />
    </svg>
  );
}

/**
 * The grouped list, drawn once for the rail and again for the phone's sheet.
 *
 * Fixed groups, always open: there is no accordion and no flyout, because
 * twenty-five rows in six titled groups fit a rail and a titled group needs no
 * disclosure to be scanned. The rail's collapsed form hides labels in CSS, so
 * each row keeps its text and with it its accessible name.
 */
function RailList({
  areas,
  pathname,
  counts,
  onNavigate,
}: {
  areas: RailArea[];
  pathname: string;
  counts: Record<string, number>;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div className="admin-rg">
        <div className="admin-rg-t">Workspace</div>
        <Link
          href="/admin"
          title="Overview"
          onClick={onNavigate}
          aria-current={pathname === "/admin" ? "page" : undefined}
          className="admin-ri"
        >
          <Glyph name="home" />
          <span className="admin-ri-t">Overview</span>
        </Link>
      </div>

      {areas.map((area) => (
        <div className="admin-rg" key={area.title}>
          <div className="admin-rg-t">{area.title}</div>
          {area.items.map((item) => {
            const count = item.total ?? counts[item.key];
            return (
              <Link
                key={item.key}
                href={item.href as Route}
                title={item.label}
                onClick={onNavigate}
                aria-current={isCurrent(item, pathname) ? "page" : undefined}
                className="admin-ri"
              >
                <Glyph name={ICON_FOR[item.key] ?? "doc"} />
                <span className="admin-ri-t">{item.label}</span>
                {item.singleton && <span className="admin-ri-one" title="Single record">1</span>}
                {count !== undefined && !item.singleton && (
                  <span className="admin-ri-c">{count}</span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}

/**
 * The admin's navigation: a rail from tablet up, a tab bar on a phone.
 *
 * Three widths, all CSS (`styles/admin-shell.css`): 248px from 1024, a 60px
 * icon rail below that, and under 768 no rail at all, so the same list is
 * offered by the "More" sheet instead. `mini` is the reader's own collapse on a
 * wide screen, read from a cookie by the layout so the first paint is already
 * the right width.
 *
 * `permitted` arrives as a `string[]` because a Set does not survive the
 * server/client boundary; the Set is built here, once per change of the array.
 * `counts` is a plain object for the same reason and holds only what the layout
 * judged cheap to ask for.
 *
 * Jump is a button carrying `data-admin-jump`; `JumpPalette` listens for clicks
 * on that attribute, so neither component has to hold the other.
 */
export function AdminSidebar({
  signedInAs,
  isSuperuser,
  permitted: permittedKeys,
  counts,
  mini,
  onToggleMini,
}: {
  signedInAs: string;
  /** Computed in the layout -- see `AdminShell`. */
  isSuperuser: boolean;
  /** Registry keys this account may open, from the layout. */
  permitted: string[];
  counts: Record<string, number>;
  mini: boolean;
  onToggleMini: () => void;
}) {
  const pathname = usePathname();
  const [sheet, setSheet] = useState(false);
  const permitted = useMemo(() => new Set(permittedKeys), [permittedKeys]);
  const areas = useMemo(() => railAreas(permitted), [permitted]);

  // View site hides the admin rather than unmounting it; the sheet must not be
  // open over it when the reader comes back.
  useClosedWhenHidden(() => setSheet(false));

  const initials = signedInAs.slice(0, 2);
  const tabs = [
    { key: "overview", label: "Overview", href: "/admin", icon: "home" as const, show: true },
    {
      key: "blog-post",
      label: "Blog",
      href: "/admin/blog-post",
      icon: "doc" as const,
      show: permitted.has("blog-post"),
    },
    {
      key: "project",
      label: "Projects",
      href: "/admin/project",
      icon: "grid" as const,
      show: permitted.has("project"),
    },
  ].filter((tab) => tab.show);

  return (
    <>
      <nav className="admin-rail" data-mini={mini} aria-label="Admin sections">
        <div className="admin-rail-head">
          <Link href="/admin" className="admin-brand">
            <span className="admin-av" aria-hidden="true">
              {initials}
            </span>
            <span className="admin-brand-t">Admin</span>
          </Link>
        </div>

        <button
          type="button"
          className="admin-jump"
          data-admin-jump
          aria-label="Jump to a screen or record"
        >
          <Glyph name="search" />
          <span className="admin-jump-lbl">Jump to</span>
          <span className="admin-kbd">Ctrl K</span>
        </button>

        <div className="admin-rail-body">
          <RailList areas={areas} pathname={pathname} counts={counts} />
        </div>

        <button
          type="button"
          className="admin-rail-collapse"
          onClick={onToggleMini}
          aria-expanded={!mini}
          aria-label={mini ? "Expand the sidebar" : "Collapse the sidebar"}
        >
          <Glyph name="rail" />
          <span className="admin-rail-collapse-t">Collapse</span>
        </button>

        <div className="admin-rail-foot">
          <span className="admin-av" aria-hidden="true">
            {initials}
          </span>
          <span className="admin-rail-who">
            <span className="admin-rail-who-name">{signedInAs}</span>
            {/* The role, then what this account can open. A superuser's access
                does not come from the screens at all, so a count beside it
                would read as a coincidence rather than a rule. */}
            <span className="admin-meta">
              {ROLE_LABEL[adminRole(isSuperuser)]}
              {isSuperuser ? "" : ` · ${permitted.size} ${permitted.size === 1 ? "screen" : "screens"}`}
            </span>
          </span>
          <Link href="/" className="admin-ib admin-rail-site" aria-label="Open the site">
            <svg className="admin-i" viewBox="0 0 24 24" aria-hidden="true">
              <path d={PATH.out} />
            </svg>
          </Link>
        </div>
      </nav>

      <nav
        className="admin-tabbar"
        aria-label="Admin"
        style={{ "--admin-tabs": tabs.length + 2 } as React.CSSProperties}
      >
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href as Route}
            className="admin-tabbar-item"
            aria-current={
              tab.key === "overview" ? (pathname === "/admin" ? "page" : undefined) : isCurrent({ matches: [tab.href] }, pathname) ? "page" : undefined
            }
          >
            <Glyph name={tab.icon} />
            {tab.label}
          </Link>
        ))}
        <button type="button" className="admin-tabbar-item" data-admin-jump>
          <Glyph name="search" />
          Jump
        </button>
        <button
          type="button"
          className="admin-tabbar-item"
          aria-expanded={sheet}
          aria-controls="admin-more"
          onClick={() => setSheet((open) => !open)}
        >
          <Glyph name="dots" />
          More
        </button>
      </nav>

      {sheet && (
        <>
          <button
            type="button"
            className="admin-more-back"
            aria-label="Close the screen list"
            onClick={() => setSheet(false)}
          />
          <div id="admin-more" className="admin-more-panel" role="dialog" aria-label="All screens">
            <RailList
              areas={areas}
              pathname={pathname}
              counts={counts}
              onNavigate={() => setSheet(false)}
            />
          </div>
        </>
      )}
    </>
  );
}
