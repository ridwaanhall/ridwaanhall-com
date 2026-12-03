/**
 * A string that changes when any stored value of a record changes.
 *
 * The form's controls seed their state from props once, so a record whose data
 * changed elsewhere would keep showing -- and saving -- the old values. The
 * fields are keyed on this, which remounts them from the fresh props. Object
 * keys are sorted so equal data built separately gives the same string; array
 * order is kept, because a row reorder is a change.
 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

export function recordVersion(values: unknown, inlineRows: unknown = {}): string {
  return JSON.stringify(canonical([values, inlineRows]));
}
