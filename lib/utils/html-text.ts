/**
 * Tag stripping and entity decoding shared by `lib/markdown/html.ts` and
 * `lib/utils/outline.ts`. Pure, so `npm test` covers it.
 */

/** The union of the two tables the callers used to carry separately. */
export const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
};

/*
 * Repeated until nothing changes: a tag with another tag inside its text can
 * survive one pass. A loop to a fixed point is complete by construction.
 */
export function stripTags(html: string): string {
  let previous: string;
  let current = html;
  do {
    previous = current;
    current = current.replace(/<[^>]*>/g, "");
  } while (current !== previous);
  return current;
}

/**
 * Single-pass decode. `skip` leaves named entities untouched: the outline never
 * decoded `&#x27;`, and its heading labels (and so their ids) must not change.
 */
export function decodeEntities(text: string, skip: readonly string[] = []): string {
  return text.replace(/&(nbsp|amp|lt|gt|quot|#39|#x27);/g, (entity) => (skip.includes(entity) ? entity : (ENTITIES[entity] ?? entity)));
}
