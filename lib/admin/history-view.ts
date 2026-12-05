import { REDACTED } from "@/lib/admin/change-log";
import { formFields } from "@/lib/admin/form";
import { formModelFor } from "@/lib/admin/models";
import { screenLabel } from "@/lib/admin/models/history";

/**
 * One `admin_change.changes` object, as the rows of a before/after table.
 *
 * Pure, so the record page stays a thin render and this is tested offline.
 * Every value leaves here as a string -- nothing from the jsonb is handed to
 * React as an object -- and anything of a shape this does not recognise is
 * shown as its JSON rather than dropped, since the rows are kept forever and
 * outlive whatever wrote them.
 */
export type ChangeRow = {
  /** The field's label where the screen still has it, else its name. */
  label: string;
  before: string;
  after: string;
  /** A single line spanning both columns: a redaction or an inline summary. */
  note?: string;
};

const EMPTY = "—";

function isHashed(value: unknown): value is { len: number; sha256: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { len?: unknown }).len === "number" &&
    typeof (value as { sha256?: unknown }).sha256 === "string"
  );
}

/** One logged value, as text. */
export function showValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return EMPTY;
  if (isHashed(value)) return `${value.len} characters (sha256 ${value.sha256.slice(0, 12)}…)`;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.map((item) => showValue(item)).join(", ") : EMPTY;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function inlineNote(summary: unknown): string | null {
  if (typeof summary !== "object" || summary === null) return null;
  const { added, removed, changed, reordered } = summary as Record<string, unknown>;
  if (typeof added !== "number" || typeof removed !== "number" || typeof changed !== "number") return null;
  const parts = [
    added && `${added} added`,
    removed && `${removed} removed`,
    changed && `${changed} changed`,
    reordered === true && "reordered",
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "no rows changed";
}

/** The labels a model's form and inlines carry today, by name. */
function labelsFor(modelKey: string): Map<string, string> {
  const labels = new Map<string, string>();
  const model = formModelFor(modelKey);
  if (!model) return labels;
  for (const field of formFields(model)) labels.set(field.name, field.label);
  for (const inline of model.inlines ?? []) labels.set(`inline:${inline.name}`, inline.title);
  return labels;
}

export function changeRows(modelKey: string, changes: unknown): ChangeRow[] {
  if (typeof changes !== "object" || changes === null || Array.isArray(changes)) return [];
  const labels = labelsFor(modelKey);

  return Object.entries(changes as Record<string, unknown>).map(([name, entry]): ChangeRow => {
    const label =
      labels.get(name) ??
      (name.startsWith("grant:")
        ? `Grant: ${screenLabel(name.slice("grant:".length))}`
        : name === "isSuperuser"
          ? "Owner"
          : name.startsWith("inline:")
            ? name.slice("inline:".length)
            : name);

    if (name.startsWith("inline:")) {
      const note = inlineNote(entry);
      if (note) return { label, before: "", after: "", note };
    }
    if (Array.isArray(entry) && entry.length === 1 && entry[0] === REDACTED) {
      return { label, before: "", after: "", note: "Changed (values not recorded)" };
    }
    if (Array.isArray(entry) && entry.length === 2) {
      return { label, before: showValue(entry[0]), after: showValue(entry[1]) };
    }
    // A delete's snapshot is `{ label, slug }`: one value, no before/after.
    return { label, before: showValue(entry), after: "" };
  });
}
