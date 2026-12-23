/** A stored line with its first letter raised, for where it stands as a sentence of its own. */
export const sentence = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);
