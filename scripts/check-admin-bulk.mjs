/**
 * Bulk actions on a changelist, against the running app and the live database.
 *
 * What it proves, each through the real `bulkRecords` action:
 *
 *   - set status and feature change exactly the ticked rows, and each changed
 *     row leaves one `change` row in the history naming the field;
 *   - delete asks first (named, counted), removes the row, and logs `delete`;
 *   - before hydration the same form posts by itself, so the boxes are real;
 *   - an account granted view and change but not delete is refused a delete,
 *     and one granted view alone is refused a feature -- posted from a form
 *     drawn for somebody who may, because the page's offer is not the gate.
 *     Each refusal is paired with the same post from the superuser succeeding,
 *     so a refusal cannot pass by the post never reaching the action at all.
 *
 * Follows the live-write pattern: every row it touches is one it created, with
 * a `zz-` title and slug, unpublished so no reader ever sees it; the narrowed
 * accounts are `zz-` too. The `finally` deletes all of them, proves they are
 * gone, and purges the change history by the exact record ids this run used.
 *
 * Needs `npm run dev` (or a base URL) and `AUTH_SECRET` to mint sessions.
 *
 *   node scripts/check-admin-bulk.mjs [base]
 */
import { config } from "dotenv";

import { staffAccountId } from "./fixture-ids.mjs";
import { baseUrl, cookieScope, mintSession, pgPool, purgeChangeHistory, reporter, sessionCookieName } from "./harness.mjs";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { chromium } = await import("playwright");

const BASE = baseUrl();
const COOKIE = sessionCookieName(BASE);
const { check, finish } = reporter();
const pool = pgPool(2);

const stamp = Date.now();
const MARK = `zz-bulk-${stamp}`;
const LIST = `${BASE}/admin/project?q=${MARK}`;

/** Every record id this run created, kept after the rows go, for the history purge. */
const touched = new Set();
const projects = [];
const accounts = [];

async function rowsNow(ids) {
  const { rows } = await pool.query(
    "select id::text, status_id::text as status, is_featured as featured from app.project where id = any($1::uuid[]) order by title",
    [ids],
  );
  return rows;
}

async function history(ids, action) {
  const { rows } = await pool.query(
    "select record_id::text as id, changes from app.admin_change where record_id = any($1::uuid[]) and action = $2 and model_key = 'project'",
    [ids, action],
  );
  return rows;
}

async function makeAccount(suffix, grant) {
  const username = `${MARK}-${suffix}`;
  const { rows } = await pool.query(
    `insert into app.account (username, email, first_name, last_name, is_staff, is_superuser, is_active)
     values ($1, $2, 'zz', 'bulk', true, false, true) returning id::text`,
    [username, `${username}@example.invalid`],
  );
  const id = rows[0].id;
  accounts.push(id);
  touched.add(id);
  await pool.query(
    `insert into app.admin_access (account_id, model_key, can_view, can_add, can_change, can_delete)
     values ($1, 'project', $2, false, $3, $4)`,
    [id, grant.view, grant.change, grant.delete],
  );
  return id;
}

async function context(browser, userId, { bare = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (bare) await ctx.route("**/_next/static/chunks/**", (route) => route.abort());
  await ctx.addCookies([{ name: COOKIE, value: await mintSession(userId, BASE), ...cookieScope(BASE) }]);
  return ctx;
}

/** Swap the session under an open page, so the next post is somebody else's. */
async function becomes(ctx, userId) {
  await ctx.clearCookies();
  await ctx.addCookies([{ name: COOKIE, value: await mintSession(userId, BASE), ...cookieScope(BASE) }]);
}

/**
 * Wait until the database says the action landed. The toast says so too, but
 * two operations in a row raise the same sentence, so the row is the signal
 * that cannot be the previous one's.
 */
async function until(read, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await read()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

/** Press a submit button on an unhydrated page and wait for its POST to answer. */
async function post(page, selector) {
  const answered = page.waitForResponse((response) => response.request().method() === "POST", { timeout: 30000 });
  await page.locator(selector).click();
  await answered;
}

const tick = (page, id) => page.locator(`input[name="ids"][value="${id}"]`).check();

let browser;
try {
  const ownerId = await staffAccountId();
  const { rows: statuses } = await pool.query(
    "select id::text, label from app.project_status order by position, label limit 2",
  );
  if (statuses.length < 2) throw new Error("Need two project statuses to move rows between.");
  const [from, to] = statuses;

  for (const letter of ["a", "b", "c"]) {
    const { rows } = await pool.query(
      `insert into app.project (slug, title, status_id, is_featured, is_published)
       values ($1, $2, $3, false, false) returning id::text`,
      [`${MARK}-${letter}`, `${MARK} ${letter.toUpperCase()}`, from.id],
    );
    projects.push(rows[0].id);
    touched.add(rows[0].id);
  }
  const [a, b, c] = projects;
  const before = await rowsNow(projects);
  check("setup: three zz- projects on one status, none featured", before.length === 3 && before.every((r) => r.status === from.id && !r.featured));

  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

  // --- hydrated, as the owner ------------------------------------------------
  {
    const ctx = await context(browser, ownerId);
    const page = await ctx.newPage();
    await page.goto(LIST, { waitUntil: "load" });
    await page.locator('input[name="ids"]').first().waitFor({ timeout: 20000 });

    check("each row has a real checkbox named ids", (await page.locator('input[type="checkbox"][name="ids"]').count()) === 3);
    check("the bar waits for a selection", !(await page.locator(".admin-bulk").isVisible()));

    await tick(page, a);
    await tick(page, b);
    check("ticking shows the count", (await page.locator(".admin-bulk-n").innerText()).includes("2 selected"));

    await page.locator('select[name="statusId"] + [role="combobox"]').click();
    await page.locator('[role="option"]', { hasText: to.label }).first().click();
    await page.locator('button[name="op"][value="status"]').click();
    await page.getByText("2 projects updated.").first().waitFor({ timeout: 15000 });

    const afterStatus = await rowsNow(projects);
    const byId = Object.fromEntries(afterStatus.map((r) => [r.id, r]));
    check("set status moved exactly the ticked rows", byId[a].status === to.id && byId[b].status === to.id && byId[c].status === from.id);
    const statusLog = await history(projects, "change");
    check(
      "one change row per moved record, naming the status",
      statusLog.length === 2 && statusLog.every((row) => "statusId" in (row.changes ?? {})),
      JSON.stringify(statusLog.map((row) => Object.keys(row.changes ?? {}))),
    );
    check("the selection clears after a success", (await page.locator('input[name="ids"]:checked').count()) === 0);

    await tick(page, b);
    await tick(page, c);
    await page.locator('button[name="op"][value="feature"]').click();
    await until(async () => (await rowsNow([b, c])).every((r) => r.featured));
    const afterFeature = Object.fromEntries((await rowsNow(projects)).map((r) => [r.id, r]));
    check("feature set exactly the ticked rows", !afterFeature[a].featured && afterFeature[b].featured && afterFeature[c].featured);
    const featureLog = (await history(projects, "change")).filter((row) => "isFeatured" in (row.changes ?? {}));
    check("one change row per featured record", featureLog.length === 2, `${featureLog.length}`);

    // The row update lands before the selection clears; ticking in between
    // is undone by the clear, so wait for it as the status step does.
    await until(async () => (await page.locator('input[name="ids"]:checked').count()) === 0);
    await tick(page, c);
    await page.locator('button[name="op"][value="delete"]').click();
    const dialog = page.locator('[aria-labelledby="admin-delete-title"]');
    await dialog.waitFor({ timeout: 5000 });
    const wording = (await dialog.innerText()).replace(/\s+/g, " ");
    check("delete asks first, counted", wording.includes("Delete 1 project?"), wording.slice(0, 80));
    check("and names the record", wording.includes(`${MARK} C`), wording.slice(0, 160));
    check("focus starts on the button that keeps it", await page.evaluate(() => document.activeElement?.textContent?.trim() === "Keep it"));
    await dialog.locator("button").last().click();
    await page.getByText("1 project deleted.").first().waitFor({ timeout: 15000 });
    check("delete removed the row", await until(async () => (await rowsNow([c])).length === 0));
    check("and logged one delete", (await history([c], "delete")).length === 1);

    await ctx.close();
  }

  // --- unhydrated: the boxes post by themselves ---------------------------------
  const viewChange = await makeAccount("change", { view: true, change: true, delete: false });
  const viewOnly = await makeAccount("view", { view: true, change: false, delete: false });
  {
    const ctx = await context(browser, ownerId, { bare: true });
    const page = await ctx.newPage();
    const fresh = async () => {
      await page.goto(LIST, { waitUntil: "domcontentloaded" });
      await page.locator('input[name="ids"]').first().waitFor({ timeout: 20000 });
    };

    // A refused delete from somebody without the grant, posted from the owner's form.
    await fresh();
    await tick(page, a);
    await page.locator('input[name="confirm"]').check();
    await becomes(ctx, viewChange);
    await post(page, 'button[name="op"][value="delete"]');
    check("view+change without delete: a posted delete is refused", (await rowsNow([a])).length === 1);
    check("and logs nothing", (await history([a], "delete")).length === 0);

    // A refused feature from view alone.
    await becomes(ctx, ownerId);
    await fresh();
    await tick(page, a);
    await becomes(ctx, viewOnly);
    await post(page, 'button[name="op"][value="feature"]');
    check("view only: a posted feature is refused", (await rowsNow([a]))[0]?.featured === false);

    // The same post from the owner works, so the refusals above were refusals.
    await becomes(ctx, ownerId);
    await fresh();
    await tick(page, a);
    await post(page, 'button[name="op"][value="feature"]');
    check(
      "unhydrated, the owner's identical post features the row",
      await until(async () => (await rowsNow([a]))[0]?.featured === true),
    );

    // And a delete with nobody confirming is refused even for the owner.
    await fresh();
    await tick(page, b);
    await post(page, 'button[name="op"][value="delete"]');
    check("an unconfirmed delete is refused", (await rowsNow([b])).length === 1);

    await ctx.close();
  }
} finally {
  await browser?.close();

  if (projects.length) {
    await pool.query("delete from app.project where id = any($1::uuid[])", [projects]);
    check("cleanup: every zz- project is gone", (await rowsNow(projects)).length === 0);
  }
  if (accounts.length) {
    await pool.query("delete from app.account where id = any($1::uuid[])", [accounts]);
    const { rows } = await pool.query("select count(*)::int as n from app.admin_access where account_id = any($1::uuid[])", [accounts]);
    check("cleanup: the zz- accounts and their grants are gone", rows[0].n === 0);
  }
  await purgeChangeHistory(pool, touched, check);

  const { rows: strays } = await pool.query(
    "select (select count(*) from app.project where slug like $1)::int + (select count(*) from app.account where username like $1)::int as n",
    [`${MARK}%`],
  );
  check("cleanup: nothing from this run is left behind", strays[0].n === 0);
  await pool.end();
}

process.exit(finish((n) => `All ${n} bulk checks passed.`));
