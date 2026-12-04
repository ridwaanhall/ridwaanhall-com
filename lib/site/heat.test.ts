import { test } from "node:test";
import assert from "node:assert/strict";
import { heatGrid } from "./heat";

const WEEKS = 53;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (date: string, n: number) => iso(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000);
const dow = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const NAME = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" });

/** A 53-column Sunday-first window whose last day is `last`, as GitHub draws it. */
function build(last: string) {
  const lastSunday = addDays(last, -dow(last));
  const first = addDays(lastSunday, -7 * (WEEKS - 1));
  const start = addDays(last, -364);
  const weeks = [];
  for (let c = 0; c < WEEKS; c++) {
    const firstDay = addDays(first, c * 7);
    const days = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(firstDay, d);
      if (date >= start && date <= last) days.push({ date, value: 1 });
    }
    weeks.push({ firstDay, days });
  }
  // GitHub: the real 1st of every month the grid touches.
  const months: { firstDay: string; name: string }[] = [];
  for (const week of weeks) {
    for (const day of week.days) {
      if (day.date.slice(0, 7) === months[months.length - 1]?.firstDay.slice(0, 7)) continue;
      const firstDay = day.date.slice(0, 8) + "01";
      months.push({ firstDay, name: NAME.format(new Date(`${day.date}T00:00:00Z`)) });
    }
  }
  return { weeks, months };
}

function check(last: string) {
  const { weeks, months } = build(last);
  const grid = heatGrid(weeks, months, 1, () => "x");
  const labels = grid.months;
  const columns = weeks.map((w) => w.firstDay);
  const trueColumn = (firstDay: string) => columns.findIndex((c) => c >= firstDay);
  const wanted = months
    .map((m) => ({ ...m, column: trueColumn(m.firstDay) }))
    .filter((m) => m.column >= 0);
  const where = `window ending ${last}`;

  labels.forEach((label, i) => {
    const source = wanted.find((m) => m.name === label.name && m.column === label.column);
    assert.ok(source, `${where}: ${label.name} is not at its true column (${label.column})`);
    if (i > 0) assert.ok(label.column - labels[i - 1].column >= 3, `${where}: labels under 3 columns apart`);
    assert.ok(label.column + 3 <= WEEKS, `${where}: ${label.name} runs past the grid`);
  });
  wanted.forEach((m, i) => {
    const end = i + 1 < wanted.length ? wanted[i + 1].column : WEEKS;
    if (end - m.column >= 3) {
      assert.ok(labels.some((l) => l.column === m.column), `${where}: ${m.name} owns ${end - m.column} columns, unlabelled`);
    }
  });
}

test("owner's case: a window starting in late November keeps December", () => {
  // Last day 2026-11-24 gives a first day of 2025-11-25, a Tuesday: a Nov stub,
  // then Dec 1 two columns on. Every weekday for Dec 1 is covered below.
  for (let n = 0; n < 7; n++) {
    const last = addDays("2026-11-24", n);
    const { weeks, months } = build(last);
    const names = heatGrid(weeks, months, 1, () => "x").months.map((m) => m.name);
    assert.ok(names.includes("Dec"), `${last}: ${names.join(" ")}`);
  }
  const { weeks, months } = build("2026-11-24");
  const grid = heatGrid(weeks, months, 1, () => "x");
  assert.deepEqual(grid.months.slice(0, 2).map((m) => m.name), ["Dec", "Jan"]);
  assert.equal(grid.months[0].column, weeks.findIndex((w) => w.firstDay >= "2025-12-01"));
});

test("a month starting on a Sunday labels that exact column", () => {
  const { weeks, months } = build("2026-11-24");
  const sunday = weeks.find((w) => w.firstDay.endsWith("-01"));
  assert.ok(sunday, "fixture has a Sunday 1st");
  const grid = heatGrid(weeks, months, 1, () => "x");
  assert.ok(grid.months.some((m) => m.column === weeks.indexOf(sunday)));
});

test("a leading month that began before the grid sits at column 0", () => {
  const weeks = [{ firstDay: "2025-11-23", days: [] }, ...Array.from({ length: 52 }, (_, i) => ({ firstDay: addDays("2025-11-30", i * 7), days: [] }))];
  const out = heatGrid(weeks, [{ firstDay: "2025-11-01", name: "Nov" }, { firstDay: "2026-01-01", name: "Jan" }], 1, () => "x");
  assert.deepEqual(out.months.map((m) => m.column), [0, weeks.findIndex((w) => w.firstDay >= "2026-01-01")]);
});

test("every end date across 2025, 2026 and a leap-year window", () => {
  for (const [from, days] of [["2025-01-01", 365], ["2026-01-01", 365], ["2028-01-01", 366], ["2028-12-01", 120]] as const) {
    for (let i = 0; i < days; i++) check(addDays(from, i));
  }
});
