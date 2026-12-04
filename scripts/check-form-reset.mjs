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

try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setContent('<!doctype html><html><body><div id="root"></div></body></html>');
  await page.addScriptTag({ content: script });
  // Hydrated means the native selects have been hidden in favour of the drawn ones.
  await page.waitForFunction(() => document.querySelectorAll('select[hidden]').length === 6);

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
  check("no page errors", errors.length === 0, errors.join("; "));
} finally {
  await browser.close();
}

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll clear.");
process.exitCode = failed ? 1 : 0;
