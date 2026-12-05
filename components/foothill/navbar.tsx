"use client";

import { m, useScroll, useSpring } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Icon } from "@/components/foothill/icons";
import { usePalette } from "@/components/foothill/palette";
import { Roll } from "@/components/foothill/roll";
import { TabBar } from "@/components/foothill/tab-bar";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import type { AboutData } from "@/lib/data/about";
import { isActive, visibleNavItems } from "@/lib/nav";
import { cn } from "@/lib/utils/cn";

/**
 * The site's navigation: one sticky bar, in the flow of the page.
 *
 * From 768px the links sit in a capsule dock at the centre, with search, the
 * theme and the account on the right (the search is a field from 1024px, an
 * icon below). On a phone the bar keeps the name, search, theme and account,
 * and the pages move to the tab bar along the foot of the screen. There is
 * exactly one theme toggle at every width (`scripts/check-breakpoints.mjs`).
 *
 * The rule under it appears once the page has moved, and an ink line along
 * that rule fills as the page is read.
 */
export function Navbar({ about, account }: { about: AboutData; account: React.ReactNode }) {
  return <NavbarAt about={about} account={account} pathname={usePathname()} />;
}

/**
 * The bar before the pathname is known.
 *
 * Under Cache Components `usePathname` suspends while prerendering a route
 * whose params were not listed in advance -- a 404 for an unknown slug is
 * one -- so the shell renders the bar inside `<Suspense>` with this as the
 * fallback: the same bar, with no link marked current.
 */
export function NavbarFallback({ about, account }: { about: AboutData; account: React.ReactNode }) {
  return <NavbarAt about={about} account={account} pathname="" />;
}

function NavbarAt({ about, account, pathname }: { about: AboutData; account: React.ReactNode; pathname: string }) {
  const palette = usePalette();
  const [scrolled, setScrolled] = useState(false);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 30 });
  const items = visibleNavItems().filter((item) => item.href !== "/");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <header className={cn("nav", scrolled && "scrolled")}>
        <div className="wrap nav-in">
          <Link className="brand" href="/" aria-label={`${about.username}, home`}>
            <Roll>{about.username}</Roll>
          </Link>
          <nav className="links" aria-label="Primary">
            {items.map((item) => {
              const on = isActive(item, pathname);
              return (
                <Link key={item.href} href={item.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="tools">
            <button type="button" className="ib only-s" onClick={palette.open} aria-label="Search">
              <Icon name="search" size={18} />
            </button>
            <button type="button" className="kbtn" onClick={palette.open} aria-label="Search">
              <Icon name="search" size={15} />
              Search
              <kbd>Ctrl K</kbd>
            </button>
            <ThemeToggle className="ib" />
            <div className="acct-slot">{account}</div>
          </div>
        </div>
        <m.div className="progress" style={{ scaleX: progress }} aria-hidden="true" />
      </header>
      <TabBar about={about} account={account} pathname={pathname} />
    </>
  );
}
