import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/*
 * React 19 resets a `<form action={fn}>` after the action finishes, which puts
 * every controlled select back to its first option and every controlled
 * checkbox to its mount state -- so the *next* save posts the wrong values.
 * `useActionSubmit` opts a form out. This reads the source rather than
 * rendering anything, because the mistake is writing a new `<form action={fn}>`
 * and forgetting it, which nothing else notices until a second Save.
 * `scripts/check-form-reset.mjs` proves the mechanism in a browser.
 */

/**
 * Forms that deliberately keep the reset, with the reason. Restore holds only a
 * file input and a typed confirmation, both uncontrolled; the reset clearing
 * that confirmation after a destructive action is the behaviour wanted.
 */
const EXEMPT = new Set(["components/admin/restore-form.tsx"]);

const ROOT = join(import.meta.dirname, "..", "..");

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sources(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

/** The text of a JSX opening tag, from `<form` to its closing `>` outside braces. */
function openingTag(source: string, start: number): string {
  let depth = 0;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (char === "{") depth++;
    else if (char === "}") depth--;
    else if (char === ">" && depth === 0 && source[index - 1] !== "=") return source.slice(start, index + 1);
  }
  return source.slice(start);
}

describe("a form bound to an action is not reset by React", () => {
  it("every `<form action={fn}>` carries its own onSubmit", () => {
    const offenders: string[] = [];
    for (const file of [...sources("components"), ...sources("app")]) {
      const source = readFileSync(join(ROOT, file), "utf8");
      for (const match of source.matchAll(/(?<!`)<form\s/g)) {
        const tag = openingTag(source, match.index);
        const action = /\baction=\{\s*([^}]*)/.exec(tag)?.[1] ?? null;
        if (action === null) continue; // a string action or none
        if (/^async\b/.test(action)) continue; // an inline server action, no controlled state
        if (/\bonSubmit=/.test(tag) || EXEMPT.has(file)) continue;
        offenders.push(file);
      }
    }
    assert.deepEqual(offenders, [], "add onSubmit={useActionSubmit(action)} to the <form> tag of these files");
  });
});
