"use client";

import { AnimatePresence, m } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { EASE } from "@/components/foothill/controls";
import { Icon, type IconName } from "@/components/foothill/icons";
import type { AboutData } from "@/lib/data/about";
import { useClosedWhenHidden } from "@/lib/motion/use-closed-when-hidden";
import { useLockedPage } from "@/lib/motion/use-locked-page";
import { isActive, type NavItem, visibleNavItems } from "@/lib/nav";
import { hasOpenhire } from "@/lib/site/display";
import { cn } from "@/lib/utils/cn";

/** Each page's own glyph: in the phone tab bar, its More sheet and the palette. */
export const PAGE_ICON: Record<string, IconName> = {
  "/": "home",
  "/projects": "grid",
  "/blog": "pen",
  "/about": "user",
  "/dashboard": "chart",
  "/guestbook": "msg",
  "/contact": "mail",
  "/openhire": "briefcase",
  "/privacy-policy": "file",
  "/terms": "file",
};

/** The four pages a thumb reaches first; everything else sits behind More. */
const TABS = ["/", "/projects", "/blog", "/dashboard"];

const here = (item: Pick<NavItem, "href" | "matchNested">, pathname: string) =>
  item.href === "/" ? pathname === "/" : isActive(item, pathname);

/**
 * The phone's navigation: four pages and More, fixed along the foot of the
 * screen. From 768px up the dock in the top bar carries the same links and
 * this is not drawn (`.tabbar` in styles/site.css).
 *
 * The sheet that More opens takes what the bar has no room for, from the same
 * `visibleNavItems` the dock reads, so a page switched off appears in neither.
 */
export function TabBar({ about, account, pathname }: { about: AboutData; account: React.ReactNode; pathname: string }) {
  const [open, setOpen] = useState(false);
  const [openAt, setOpenAt] = useState(pathname);

  const all: NavItem[] = visibleNavItems();
  const tabs = all.filter((item) => TABS.includes(item.href));
  const more: NavItem[] = [
    ...all.filter((item) => !TABS.includes(item.href)),
    ...(hasOpenhire(about) ? [{ label: "Open-hire", href: "/openhire" as const, matchNested: false }] : []),
  ];
  const moreOn = open || more.some((item) => here(item, pathname));

  // Leaving the page closes the sheet during render, so it never paints open
  // over the page it led to.
  if (open && openAt !== pathname) {
    setOpen(false);
    setOpenAt(pathname);
  }
  const close = () => setOpen(false);
  useLockedPage(open, close);
  useClosedWhenHidden(close);

  return (
    <>
      <nav className="tabbar" aria-label="Tabs">
        {tabs.map((item) => {
          const on = here(item, pathname);
          return (
            <Link key={item.href} href={item.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
              <Icon name={PAGE_ICON[item.href] ?? "file"} size={20} />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          className={moreOn ? "on" : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="fh-more"
          onClick={() => {
            setOpenAt(pathname);
            setOpen(!open);
          }}
        >
          <Icon name="more" size={20} />
          More
        </button>
      </nav>

      <AnimatePresence>
        {open && (
          <>
            <m.div
              key="back"
              className="more-back"
              onClick={close}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            />
            <m.div
              key="sheet"
              id="fh-more"
              className="more"
              role="dialog"
              aria-modal="true"
              aria-label="More pages"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.32, ease: EASE }}
            >
              <div className="more-head">
                <span className="t3">More</span>
                <button type="button" className="ib" onClick={close} aria-label="Close" autoFocus>
                  <Icon name="x" size={18} />
                </button>
              </div>
              <nav aria-label="More">
                {more.map((item) => {
                  const on = here(item, pathname);
                  return (
                    <Link key={item.href} href={item.href} className={cn("more-link", on && "on")} aria-current={on ? "page" : undefined}>
                      <Icon name={PAGE_ICON[item.href] ?? "file"} size={18} />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
              <div className="more-foot">
                <div className="more-acct">{account}</div>
                <div className="row-meta">
                  <Link className="ul" href="/privacy-policy">
                    Privacy
                  </Link>
                  <Link className="ul" href="/terms">
                    Terms
                  </Link>
                  <span>
                    {about.location.residency || about.location.regency}, {about.location.country || "Indonesia"}
                  </span>
                </div>
              </div>
            </m.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
