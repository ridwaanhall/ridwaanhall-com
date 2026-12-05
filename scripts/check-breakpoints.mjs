/**
 * Verify the one-visible-theme-toggle invariant across breakpoints.
 *
 * The toggle lives in the navbar at every width, and the More sheet
 * behind the phone's tab bar deliberately does not carry a second one -- exactly one must be
 * on screen at any width. A breakpoint band with none, or with two, is
 * invisible to tsc, eslint and the build, so this checks it directly in a real
 * browser. The widths bracket every boundary that matters.
 *
 *   node scripts/check-breakpoints.mjs [url]
 */
import { chromium } from "playwright";
import { baseUrl, reporter } from "./harness.mjs";

const PAGE = `${baseUrl()}/`;
const WIDTHS = [375, 767, 768, 900, 1023, 1024, 1440];

const browser = await chromium.launch();
const page = await browser.newPage();
const { check, finish } = reporter();

for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  // `load`, not `networkidle`. Every <Link> in the viewport prefetches its RSC
  // payload (`?_rsc=...`), and navigating to the same URL seven times in a row
  // keeps a fresh batch of those in flight, so the network never goes idle --
  // the same reason the other harnesses in this directory wait on `load`. A
  // fixed settle afterwards covers fonts and layout.
  await page.goto(PAGE, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(600);

  const counts = await page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
    };
    const seen = (sel) => [...document.querySelectorAll(sel)].filter(visible).length;
    return {
      toggles: seen("[data-theme-toggle]"),
      navLinks: seen('nav[aria-label="Primary"] a'),
      menuButtons: seen('[aria-controls="fh-more"]'),
    };
  });

  check(
    `${String(width).padStart(4)}px has one visible toggle`,
    counts.toggles === 1,
    `toggles=${counts.toggles} links=${counts.navLinks} menu=${counts.menuButtons}`,
  );
}

// Nothing fixed or sticky may sit on the phone tab bar. The back-to-top button
// once rendered over the More tab on every page, and no type check or build
// can see that: it takes a real layout at the bottom of a long page.
const LONG_PAGES = ["/", "/projects", "/blog", "/dashboard"];
await page.setViewportSize({ width: 375, height: 812 });
for (const path of LONG_PAGES) {
  await page.goto(`${baseUrl()}${path}`, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(600);
  // Scroll in steps so lazy sections grow the page before the final jump.
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(250);
  }
  const totop = await page
    .waitForSelector(".totop", { state: "visible", timeout: 5000 })
    .then(() => true, () => false);

  const found = await page.evaluate(() => {
    const bar = document.querySelector(".tabbar");
    if (!bar) return { noBar: true };
    const b = bar.getBoundingClientRect();
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
    };
    // Open overlays are meant to cover the bar.
    const overlay =
      ".tabbar, .palette, .backdrop, .more, .more-back, .drawer, .dialog, .cv-view, [data-sonner-toaster], .cursor";
    const name = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${[...el.classList].map((c) => "." + c).join("")}`;
    const hits = [];
    for (const el of document.body.querySelectorAll("*")) {
      const pos = getComputedStyle(el).position;
      if (pos !== "fixed" && pos !== "sticky") continue;
      if (el.closest(overlay) || !visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) {
        hits.push(`${name(el)} ${Math.round(r.top)}-${Math.round(r.bottom)}`);
      }
    }
    let footerEnd = null;
    const footer = document.querySelector("footer");
    if (footer) {
      const walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT);
      let last = null;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.textContent.trim() && visible(n.parentElement)) last = n;
      }
      if (last) {
        const range = document.createRange();
        range.selectNodeContents(last);
        // Measure what is on screen: a band such as the giant word crops its
        // text on purpose, so clip each rect by every ancestor that clips.
        const clipped = [];
        for (const r of range.getClientRects()) {
          let top = r.top;
          let bottom = r.bottom;
          for (let a = last.parentElement; a && a !== document.documentElement; a = a.parentElement) {
            if (getComputedStyle(a).overflowY === "visible") continue;
            const ar = a.getBoundingClientRect();
            top = Math.max(top, ar.top);
            bottom = Math.min(bottom, ar.bottom);
          }
          if (bottom > top) clipped.push(bottom);
        }
        if (clipped.length) footerEnd = {
          bottom: Math.max(...clipped),
          who: name(last.parentElement),
          text: last.textContent.trim().slice(0, 30),
        };
      }
    }
    return { barTop: b.top, barBottom: b.bottom, hits, footerEnd };
  });

  check(`375px ${path}: tab bar present`, !found.noBar);
  if (found.noBar) continue;
  check(`375px ${path}: .totop appears at the bottom`, totop);
  check(
    `375px ${path}: nothing fixed/sticky over the tab bar`,
    found.hits.length === 0,
    `bar ${Math.round(found.barTop)}-${Math.round(found.barBottom)}; offending: ${found.hits.join(", ")}`,
  );
  check(
    `375px ${path}: footer text ends above the tab bar`,
    !found.footerEnd || found.footerEnd.bottom <= found.barTop + 1, // sub-pixel rounding
    found.footerEnd
      ? `${found.footerEnd.who} "${found.footerEnd.text}" ends ${Math.round(found.footerEnd.bottom)}, bar top ${Math.round(found.barTop)}`
      : "",
  );
}

await browser.close();
process.exit(finish("Exactly one visible toggle at every width, and nothing over the tab bar."));
