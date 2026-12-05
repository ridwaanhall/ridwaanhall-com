import type { ClientFieldset, ClientField } from "@/lib/admin/form";

/**
 * The sections of a record form: its titled fieldsets, then its inlines.
 *
 * A plain module both `RecordFields` (which stamps the ids) and the contents
 * list (which links to them and counts their errors) import, so the two cannot
 * disagree about what a section is called or where it is.
 */
export type RecordSection = {
  id: string;
  title: string;
  /** Field names whose errors belong to this section. */
  names: string[];
  /** Inline errors are keyed `<inline>:<row>:<field>`, so they match by prefix. */
  prefix?: string;
};

const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const fieldsetId = (fieldset: ClientFieldset, index: number) =>
  `rec-${slug(fieldset.title ?? "") || `details-${index}`}`;

export const inlineId = (name: string) => `rec-inline-${slug(name)}`;

export function recordSections(
  fieldsets: ClientFieldset[],
  inlines: { name: string; title: string; fields: ClientField[] }[],
): RecordSection[] {
  return [
    ...fieldsets.map((fieldset, index) => ({
      id: fieldsetId(fieldset, index),
      title: fieldset.title ?? "Details",
      names: fieldset.fields.map((field) => field.name),
    })),
    ...inlines.map((inline) => ({
      id: inlineId(inline.name),
      title: inline.title,
      names: [],
      prefix: `${inline.name}:`,
    })),
  ];
}

/** How many of a form's field errors fall inside one section. */
export function sectionErrors(section: RecordSection, fieldErrors: Record<string, string>): number {
  return Object.keys(fieldErrors).filter(
    (name) => section.names.includes(name) || (section.prefix !== undefined && name.startsWith(section.prefix)),
  ).length;
}
