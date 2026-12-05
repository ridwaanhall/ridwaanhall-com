import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";

// The rolled-in copy is drawn from `data-t`, so a hand-written `.roll` span
// rolls to an empty line and its text vanishes on hover. `Roll` writes both.
function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* sources(path);
    else if (/\.tsx?$/.test(name)) yield path;
  }
}

test("only Roll writes .roll markup", () => {
  const offenders: string[] = [];
  for (const root of ["components", "app"]) {
    for (const file of sources(join(process.cwd(), root))) {
      if (file.endsWith(`foothill${sep}roll.tsx`)) continue;
      if (/class(Name)?=["'{`][^"'`}]*\broll\b/.test(readFileSync(file, "utf8"))) offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], "use <Roll> from components/foothill/roll instead");
});
