/**
 * The rail, the icon rail and the phone tab bar.
 *
 * Everything here is state that only exists in a browser, which is why none of
 * the other admin harnesses can see it. The groups are fixed -- Workspace,
 * Content, About, Open to work, Site, People -- so there is no accordion to
 * hold and no flyout to reach; what can still go wrong is:
 *
 *   - **A screen the account may open missing from the rail**, or a group drawn
 *     with nothing in it.
 *   - **The current row not marked.** `aria-current` drives the marker, so it
 *     is asserted on arrival, on a record under a screen and on a Settings tab
 *     (whose URL names a *section* rather than a model).
 *   - **The column not following the rail.** Collapsing narrows the rail by
 *     CSS and the column is flexed beside it; the content has to start where
 *     the rail ends.
 *   - **A preference that forgets.** The collapse is a cookie precisely so the
 *     first paint is right; a reload that comes back wide means the write never
 *     happened or the layout is not reading it.
 *   - **The wrong chrome at a width.** 1024 and up is the 248px rail, 768 to
 *     1023 the 60px icon rail regardless of the cookie, and below 768 no rail
 *     at all but a tab bar -- with Jump and More, and More opening the list.
 *
 * Read-only: it opens pages, clicks nav controls and writes nothing to the
 * database.
 *
 *   npx tsx scripts/check-admin-nav.mjs [base]
 *
 * Needs the app running (`npm run dev`) and `AUTH_SECRET`, to mint a staff
 * session the same way `check-admin.mjs` does.
 */
import { config } from "dotenv";
import { baseUrl, cookieScope, mintSession, reporter, sessionCookieName } from "./harness.mjs";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { staffAccountId } = await import("./fixture-ids.mjs");
const { ADMIN_SECTIONS, adminPath, sectionTabs } = await import("../lib/admin/registry.ts");

const BASE = baseUrl();

const { check, finish } = reporter();

const cookieName = sessionCookieName(BASE);
const token = await mintSession(String(await staffAccountId()), BASE, 60 * 10);

const { chromium } = await import("playwright");
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addCookies([{ name: cookieName, value: token, ...cookieScope(BASE) }]);
const page = await context.newPage();

const RAIL = "nav[aria-label='Admin sections']";
const current = () => page.locator(`${RAIL} .admin-ri[aria-current='page']`);
const railWidth = () => page.locator(RAIL).evaluate((node) => node.getBoundingClientRect().width);
/** Where the content actually starts, which is the half a width cannot show. */
const contentLeft = () => page.locator("main").evaluate((node) => node.getBoundingClientRect().left);

/*
 * Start from a known rail. The cookie outlives a context, and a run that
 * collapsed the rail and then failed before restoring it would leave every
 * later assertion measuring the wrong state.
 */
await context.addCookies([{ name: "admin-rail", value: "full", ...cookieScope(BASE) }]);

// --- fixed groups ------------------------------------------------------------

await page.goto(`${BASE}/admin`, { waitUntil: "load" });
await page.waitForTimeout(700);

const titles = await page.locator(`${RAIL} .admin-rg-t`).allTextContents();
check(
  "the rail opens with its groups drawn and in order",
  titles[0] === "Workspace" && titles.length >= 2 && new Set(titles).size === titles.length,
  titles.join(", "),
);
const emptyGroups = await page
  .locator(`${RAIL} .admin-rg`)
  .evaluateAll((nodes) => nodes.filter((node) => node.querySelectorAll("a").length === 0).length);
check("no group is drawn with nothing in it", emptyGroups === 0, `${emptyGroups} empty`);
check(
  "the index marks Overview current",
  (await current().count()) === 1 && (await current().first().innerText()).includes("Overview"),
);
check("the rail is the full 248px", Math.abs((await railWidth()) - 248) < 2, `${Math.round(await railWidth())}px`);

// --- the screen you are on ---------------------------------------------------

await page.goto(`${BASE}/admin/legal-document`, { waitUntil: "load" });
await page.waitForTimeout(700);
check(
  "arriving on a screen marks its row",
  (await current().count()) === 1 && (await current().first().innerText()).includes("Legal"),
  `${await current().count()} current`,
);

/*
 * A Settings tab, whose URL names a *section* rather than a model. Driven from
 * the *last* tab of a section: the row links to the first tab, so anything that
 * matched on that href rather than on the section would still pass on the
 * first.
 */
{
  const section = ADMIN_SECTIONS.find((entry) => sectionTabs(entry.key).length > 1);
  const tab = sectionTabs(section.key).at(-1);
  await page.goto(BASE + adminPath(tab), { waitUntil: "load" });
  await page.waitForTimeout(700);
  check(
    `a section's tab URL marks Vocabularies (${adminPath(tab)})`,
    (await current().count()) === 1 && (await current().first().innerText()).includes("Vocabularies"),
    `${await current().count()} current`,
  );
}

// --- collapsing the rail -----------------------------------------------------

const wideRail = await railWidth();
const wideContent = await contentLeft();

await page.click("button[aria-label='Collapse the sidebar']");
// Longer than the 260ms transition, so this measures where it settled.
await page.waitForTimeout(700);

const miniRail = await railWidth();
const miniContent = await contentLeft();

check(
  "collapsing narrows the rail to the icon rail",
  Math.abs(miniRail - 60) < 2,
  `${Math.round(wideRail)}px -> ${Math.round(miniRail)}px`,
);
check(
  "and the content column follows it",
  Math.abs(wideContent - miniContent - (wideRail - miniRail)) < 4,
  `${Math.round(wideContent)}px -> ${Math.round(miniContent)}px`,
);
const hiddenLabel = await page
  .locator(`${RAIL} .admin-ri-t`)
  .first()
  .evaluate((node) => getComputedStyle(node).display);
check("the icon rail hides labels but keeps them in the tree", hiddenLabel === "none", hiddenLabel);

// --- and it is remembered ----------------------------------------------------

await page.reload({ waitUntil: "load" });
// No settle: the point is that it is *already* narrow, not that it animates to
// narrow, which is what a cookie read by the layout buys over a late effect.
await page.waitForTimeout(250);
check(
  "and the collapse survives a reload, without painting wide first",
  Math.abs((await railWidth()) - miniRail) < 4,
  `${Math.round(await railWidth())}px`,
);

await page.click("button[aria-label='Expand the sidebar']");
await page.waitForTimeout(700);
check(
  "expanding puts the rail back",
  Math.abs((await railWidth()) - wideRail) < 4,
  `${Math.round(await railWidth())}px`,
);

// --- tablet: the icon rail whatever the cookie says ----------------------------

await page.setViewportSize({ width: 900, height: 800 });
await page.waitForTimeout(400);
check(
  "768 to 1023 is the 60px icon rail with no tab bar",
  Math.abs((await railWidth()) - 60) < 2 &&
    (await page.locator("nav.admin-tabbar").evaluate((node) => getComputedStyle(node).display)) === "none",
  `${Math.round(await railWidth())}px`,
);

// --- phone: no rail, a tab bar, and the cookie has no opinion ------------------

await context.addCookies([{ name: "admin-rail", value: "mini", ...cookieScope(BASE) }]);
await page.setViewportSize({ width: 390, height: 800 });
await page.goto(`${BASE}/admin/blog-post`, { waitUntil: "load" });
await page.waitForTimeout(700);

const tabbar = page.locator("nav.admin-tabbar");
const labels = (await tabbar.locator(".admin-tabbar-item").allInnerTexts()).map((t) => t.trim());
check(
  "below 768 the rail is gone and the tab bar has Jump and More",
  (await page.locator(RAIL).evaluate((node) => getComputedStyle(node).display)) === "none" &&
    labels.includes("Jump") &&
    labels.includes("More") &&
    labels[0] === "Overview",
  labels.join(", "),
);
check(
  "the tab bar marks the screen you are on",
  (await tabbar.locator("[aria-current='page']").count()) === 1,
);
check(
  "Jump carries the hook the palette will bind to",
  (await tabbar.locator("button[data-admin-jump]").count()) === 1,
);

await tabbar.locator("button[aria-controls='admin-more']").click();
await page.waitForTimeout(300);
const sheetLabel = await page
  .locator("#admin-more .admin-ri-t")
  .first()
  .evaluate((node) => getComputedStyle(node).display);
check(
  "More opens the full list, labels legible",
  (await page.locator("#admin-more .admin-ri").count()) > 5 && sheetLabel !== "none",
  `${await page.locator("#admin-more .admin-ri").count()} rows`,
);

await context.addCookies([{ name: "admin-rail", value: "full", ...cookieScope(BASE) }]);

await browser.close();

process.exit(finish((n) => `All ${n} nav checks passed.`));
