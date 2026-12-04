/**
 * A form's contents as one comparable string.
 *
 * The unsaved-changes guard compares this at the moment somebody leaves rather
 * than tracking events, because the drawn controls change their native inputs
 * from React state and fire no DOM `input` event. Entries keep their order, so
 * a reordered list is a change; a file is its name and size, since its bytes
 * are not worth reading to learn that one was chosen, and an empty file input
 * (which posts a zero-byte, nameless `File`) is not a change.
 */
export function formSnapshot(data: FormData): string {
  const entries: [string, string][] = [];
  for (const [name, value] of data.entries()) {
    if (typeof value === "string") {
      entries.push([name, value]);
    } else if (value.name !== "" || value.size > 0) {
      entries.push([name, `file:${value.name}:${value.size}`]);
    }
  }
  return JSON.stringify(entries);
}
