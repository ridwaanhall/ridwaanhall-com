/**
 * Read-your-own-write on the cached comment section, in a browser.
 *
 * The section is cached per target and the page prerenders, so a reader who
 * posts has to see the comment on the next load, and a delete has to take it
 * away. Signed out, the same page shows the list, no delete control and a
 * sign-in prompt.
 *
 * Writes one `zz-` comment as a reader. The `finally` deletes every comment
 * carrying the marker body by that account and proves none is left.
 *
 *   npx tsx scripts/check-comments-own-write.mjs [base]
 */
import { config } from "dotenv";
import { baseUrl, pgPool, reporter, sessionCookie } from "./harness.mjs";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { nonStaffAccountId } = await import("./fixture-ids.mjs");
const BASE = baseUrl();
const { check, finish } = reporter();
const pool = pgPool(2);
const readerId = await nonStaffAccountId();
const body = `zz-own-write ${Date.now()}`;
const { chromium } = await import("playwright");
const browser = await chromium.launch();
let ok = true;

const left = async () =>
  (await pool.query("select count(*)::int c from app.comment where body like 'zz-own-write%'")).rows[0].c;

try {
  const { rows } = await pool.query("select slug from app.blog_post where is_published order by slug limit 1");
  const url = `${BASE}/blog/${rows[0].slug}`;
  console.log(`\nComments, read-your-own-write on ${url}\n`);

  // Signed out
  const anon = await browser.newContext();
  const ap = await anon.newPage();
  const errors = [];
  ap.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  ap.on("pageerror", (e) => errors.push(String(e)));
  await ap.goto(url);
  await ap.waitForSelector("#comments");
  await ap.getByText(/Sign in with GitHub/).first().waitFor({ timeout: 20000 });
  check("signed out: sign-in prompt shown", (await ap.getByText("Sign in with GitHub").count()) >= 1);
  check("signed out: no Delete buttons", (await ap.getByRole("button", { name: "Delete" }).count()) === 0);
  check("signed out: no comment form", (await ap.locator("textarea[name=body]").count()) === 0);
  check("signed out: console clean", errors.length === 0, errors.join(" | "));
  await anon.close();

  // Signed in reader
  const ctx = await browser.newContext();
  await ctx.addCookies([await sessionCookie(readerId, BASE, 600)]);
  const page = await ctx.newPage();
  await page.goto(url);
  await page.locator("textarea[name=body]").waitFor({ timeout: 20000 });
  await page.locator("textarea[name=body]").fill(body);
  await page.getByRole("button", { name: /Post comment/ }).click();
  await page.getByText("Comment posted.").first().waitFor({ timeout: 20000 }).catch(() => {});
  check("a row was written", (await left()) === 1);
  await page.waitForTimeout(500);
  await page.goto(url);
  await page.locator("#comments").waitFor();
  await page.waitForTimeout(1500);
  check("next load shows the new comment", (await page.getByText(body).count()) === 1);
  check("and it offers Delete to its author", (await page.getByRole("button", { name: "Delete" }).count()) >= 1);

  // A fresh signed-out load sees it too (shared cache invalidated)
  const anon2 = await browser.newContext();
  const p2 = await anon2.newPage();
  await p2.goto(url);
  await p2.waitForSelector("#comments");
  check("a signed-out reader sees it as well", (await p2.getByText(body).count()) === 1);
  await anon2.close();

  const del = page.locator("article.msg", { hasText: body }).getByRole("button", { name: "Delete" });
  await del.click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await page.waitForFunction(() => true);
  for (let i = 0; i < 40 && (await pool.query("select 1 from app.comment where body = $1 and not is_deleted", [body])).rowCount; i++)
    await page.waitForTimeout(250);
  await page.goto(url);
  await page.locator("#comments").waitFor();
  await page.waitForTimeout(1500);
  check("after delete the words are gone on the next load", (await page.getByText(body).count()) === 0);
  await ctx.close();
} catch (e) {
  ok = false;
  console.log("ERROR", e);
} finally {
  await pool.query("delete from app.comment where body like 'zz-own-write%' and account_id = $1", [readerId]);
  check("cleanup: no zz-own-write comment survives", (await left()) === 0);
  await browser.close();
  await pool.end();
}
process.exit(ok ? finish(true) : 1);
