/**
 * React must not reset an admin form after a save.
 *
 * React 19 calls `form.reset()` when a `<form action>` action finishes, which
 * puts a controlled select back to its first option and a controlled checkbox
 * back to its mount state; the next Save then posted those. An experience
 * changed organization, employment and location on a second Save that way, and
 * `check-admin-noop-save.mjs` pressed Save once, so it never saw it.
 *
 * Offline: no database, no dev server. The real `AdminSelect` and
 * `AdminDatePicker` and a controlled checkbox are bundled into a page twice --
 * once with `useActionSubmit` as the real forms have it, once without -- and
 * Save is pressed twice on each. The fixed form must post the same data both
 * times. The control form must NOT, which proves this harness can see the bug:
 * if React stops resetting, that line fails loudly rather than the check
 * passing without ever having been able to fail.
 *
 * Ctrl/Cmd+S is proved on the same page: it must post exactly what clicking
 * Save posts, once, and nothing (but swallow the key) while the confirm dialog
 * is open.
 *
 *   node scripts/check-form-reset.mjs
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const esbuild = require("../node_modules/tsx/node_modules/esbuild");
const { chromium } = require("playwright");

const built = await esbuild.build({
  entryPoints: [`${root}scripts/fixtures/form-reset-entry.jsx`],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  jsx: "automatic",
  tsconfig: `${root}tsconfig.json`,
  define: { "process.env.NODE_ENV": '"production"' },
  // The image field imports a key helper that hashes with node:crypto, which a
  // browser build resolves to nothing; no case here uploads, so an empty module will do.
  plugins: [
    {
      // The guard's router comes from next/navigation, which does not exist offline.
      name: "stub-next-navigation",
      setup(build) {
        build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: `${root}scripts/fixtures/next-navigation-stub.js` }));
      },
    },
    {
      name: "stub-node-crypto",
      setup(build) {
        build.onResolve({ filter: /^node:crypto$/ }, () => ({ path: "node-crypto-stub", namespace: "stub" }));
        build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const createHash = () => { throw new Error('stub'); };", loader: "js" }));
      },
    },
  ],
  logLevel: "error",
});
const script = built.outputFiles[0].text;

// CHROMIUM_PATH is only for a machine whose Playwright browser build differs from the installed one.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let failed = 0;
const check = (name, pass, detail = "") => {
  console.log(`  ${pass ? "ok  " : "FAIL"}  ${name}${pass ? "" : detail ? `  ${detail}` : ""}`);
  if (!pass) failed += 1;
};

// The guard only acts on same-origin links, and about:blank has no origin, so pages load from a real one.
const HTML = '<!doctype html><html><body><div id="root"></div></body></html>';
const open = async (target) => {
  await target.route("http://harness.test/**", (route) => route.fulfill({ contentType: "text/html", body: HTML }));
  await target.goto("http://harness.test/form");
};

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page);
  await page.addScriptTag({ content: script });
  // Hydrated means the native selects have been hidden in favour of the drawn ones.
  await page.waitForFunction(() => document.querySelectorAll('select[hidden]').length === 8);

  for (const id of ["fixed", "control"]) {
    const form = page.locator(`#${id}`);
    await form.locator("[data-edit]").click();
    for (let press = 1; press <= 2; press++) {
      await form.locator("[data-save]").click();
      await page.waitForFunction(([key, count]) => window.__posts[key].length >= count, [id, press]);
      // Let React's post-action commit (and any reset) happen before the next press.
      await page.waitForTimeout(100);
    }
  }

  const posts = await page.evaluate(() => window.__posts);
  const [first, second] = posts.fixed;
  console.log(`  fixed   save 1: ${first}\n  fixed   save 2: ${second}`);
  check("fixed form posts the edited values", first.includes('["org","b"]') && first.includes('["loc","c"]') && first.includes('["grant","on"]'), first);
  check("fixed form posts identical data on the second save", first === second, second);
  check("fixed form still posts the date", first.includes('["day","2024-05-06"]'), first);

  const [one, two] = posts.control;
  check(
    "control form (no onSubmit) is reset by React, so its second post differs",
    one !== two,
    "React no longer resets the form: this harness can no longer see the bug it guards",
  );
  // A record whose data changed on the server: the keyed fields must post the new values.
  for (const id of ["keyed", "unkeyed"]) {
    const form = page.locator(`#${id}`);
    await form.locator("[data-revalidate]").click();
    await page.waitForTimeout(100);
    await form.locator("[data-save]").click();
    await page.waitForFunction((key) => window.__posts[key].length >= 1, id);
  }
  const after = await page.evaluate(() => window.__posts);
  const [keyedPost] = after.keyed;
  const [unkeyedPost] = after.unkeyed;
  console.log(`  keyed   after revalidation: ${keyedPost}\n  unkeyed after revalidation: ${unkeyedPost}`);
  check("keyed RecordFields posts the new reference after revalidation", keyedPost.includes('["org","c"]'), keyedPost);
  check("keyed RecordFields posts the new date after revalidation", keyedPost.includes('["day","2025-02-03"]'), keyedPost);
  check("keyed RecordFields posts the new text after revalidation", keyedPost.includes('["title","New title"]'), keyedPost);
  check(
    "unkeyed fields keep stale state, so the harness can see the bug",
    unkeyedPost.includes('["org","a"]') || unkeyedPost.includes('["day","2024-01-01"]') || unkeyedPost.includes('["title","Old title"]'),
    "state now follows props without a key: the keyed case no longer proves anything",
  );

  // The unsaved-changes guard. A click on the page's own link is counted by its
  // handler, which runs only when the guard let the click through.
  const link = page.locator("#elsewhere");
  const dialog = page.locator("#confirm-dialog");
  await link.click();
  check("clean form: the link click is not intercepted", (await page.evaluate(() => window.__clicks)) === 1 && (await dialog.count()) === 0);

  await page.locator("#guarded input[name=title]").fill("Typed");
  await link.click();
  await dialog.waitFor();
  check("typed edit: the link opens the leave dialog", (await dialog.textContent()).includes("Leave without saving?"));
  check("typed edit: the link's own handler did not run", (await page.evaluate(() => window.__clicks)) === 1);
  check("cancelled leave never reaches the loading bar's listener", (await page.evaluate(() => window.__barStarts)) === 1, "bar count should only hold the clean click");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "detached" });
  check("cancel keeps the page and the typed value", (await page.locator("#guarded input[name=title]").inputValue()) === "Typed" && (await page.evaluate(() => window.__pushes.length)) === 0);

  // Back to clean, then a drawn select: no DOM input event fires, the lazy compare must still see it.
  await page.locator("#guarded input[name=title]").fill("Old title");
  await link.click();
  check("restoring the value makes the form clean again", (await page.evaluate(() => window.__clicks)) === 2 && (await dialog.count()) === 0);
  await page.locator("#guarded button[aria-haspopup]").first().click();
  await page.getByRole("option", { name: "Beta" }).click();
  await link.click();
  await dialog.waitFor({ timeout: 3000 }).catch(() => {});
  check("drawn select change is dirty too", (await dialog.count()) === 1 && (await page.evaluate(() => window.__clicks)) === 2);
  await dialog.getByRole("button", { name: "Leave" }).click();
  await page.waitForFunction(() => window.__pushes.length === 1);
  check("Leave pushes the href", (await page.evaluate(() => window.__pushes[0])) === "/elsewhere");

  // beforeunload: a dirty page raises a dialog on close, a clean one does not.
  const closeRaises = async (edit) => {
    // A context's last page is not asked about beforeunload when closed, so keep a spare beside it.
    const context = await browser.newContext();
    await context.newPage();
    const probe = await context.newPage();
    await open(probe);
    await probe.addScriptTag({ content: script });
    await probe.waitForFunction(() => document.querySelectorAll("select[hidden]").length === 8);
    // Chromium raises beforeunload only for a page the user has interacted with, so click first.
    await probe.locator("#guarded input[name=title]").click();
    if (edit) await probe.locator("#guarded input[name=title]").fill("Typed");
    const seen = probe.waitForEvent("dialog", { timeout: 1500 }).catch(() => null);
    await probe.close({ runBeforeUnload: true });
    const dialog = await seen;
    const raised = dialog?.type() === "beforeunload";
    await dialog?.dismiss().catch(() => {});
    await context.close();
    return raised;
  };
  check("beforeunload: dirty raises a dialog", await closeRaises(true));
  check("beforeunload: clean does not", !(await closeRaises(false)));

  // Ctrl/Cmd+S: the same path as the Save button, once, and never behind a dialog.
  {
    const form = page.locator("#shortcut");
    const title = form.locator("input[name=title]");
    const posts = () => page.evaluate(() => window.__posts.shortcut.length);
    await title.fill("Shortcut edit");
    await title.focus();
    await page.keyboard.press("Control+s");
    await page.waitForFunction(() => window.__posts.shortcut.length >= 1, null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
    check("Ctrl+S on a dirty form submits exactly once", (await posts()) === 1, `posts: ${await posts()}`);

    await form.locator("[data-save]").click();
    await page.waitForFunction(() => window.__posts.shortcut.length >= 2, null, { timeout: 3000 }).catch(() => {});
    const [byKey, byClick] = await page.evaluate(() => window.__posts.shortcut);
    console.log(`  shortcut Ctrl+S: ${byKey}\n  shortcut click:  ${byClick}`);
    check("Ctrl+S posts the same FormData as clicking Save", Boolean(byKey) && byKey === byClick, `${byKey} vs ${byClick}`);
    check("the post carries the edit and the version", Boolean(byKey) && byKey.includes('["title","Shortcut edit"]') && byKey.includes('["__version",'), byKey);

    await page.keyboard.press("Meta+s");
    await page.waitForTimeout(300);
    check("Cmd+S does the same", (await posts()) === 3, `posts: ${await posts()}`);

    // Registered now, after the hook's own window listener, so it reads the event once that has run.
    await page.evaluate(() =>
      window.addEventListener("keydown", (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") window.__lastSaveKey = { prevented: event.defaultPrevented };
      }),
    );
    await form.locator("[data-ask]").click();
    await dialog.waitFor();
    // Focus back inside the form, so the only thing standing the shortcut down is the open dialog.
    await title.focus();
    await page.keyboard.press("Control+s");
    await page.waitForTimeout(300);
    check("Ctrl+S while the confirm dialog is open does not submit", (await posts()) === 3, `posts: ${await posts()}`);
    const lastKey = await page.evaluate(() => window.__lastSaveKey);
    check("and is default-prevented, so the browser's Save-page dialog never opens", lastKey?.prevented === true, JSON.stringify(lastKey));
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await dialog.waitFor({ state: "detached" });
  }

  check("no page errors", errors.length === 0, errors.join("; "));
} finally {
  await browser.close();
}

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll clear.");
process.exitCode = failed ? 1 : 0;
