"use client";

import { Field } from "@/components/admin/field";
import { InlineEditor, type ClientInline, type InlineRow } from "@/components/admin/inline-editor";
import type { ClientFieldset, FormValues } from "@/lib/admin/form";
import { SECTION_TITLE } from "@/components/admin/control-classes";
import { fieldsetId, inlineId } from "@/components/admin/record-sections";

/**
 * Everything inside the change form that renders stored data.
 *
 * Split out so `RecordForm` can key it on `recordVersion`: the controls seed
 * their state from props once, and remounting only this -- not the form -- is
 * what lets a revalidated record show its new values without dropping the
 * "Saved." toast. Imports no server action, so it bundles offline.
 */

/**
 * Where the columns go.
 *
 * Three shapes, chosen by what is in the form rather than by a flag:
 *
 *   editor   A form with a rich-text field is a document with details attached.
 *            The body and everything above it stay in a wide main column; the
 *            fieldsets that follow it -- author, dates, links, placement -- are
 *            the details, and go in a narrower column that stays put while the
 *            body scrolls. Blog posts, projects and the profile are this.
 *   split    No body, but more than one fieldset: they flow two-up.
 *   single   One fieldset has nothing to sit beside, so it keeps a readable
 *            measure instead of stretching to the window.
 *
 * **The split is by position, not by picking fieldsets out.** Fieldsets before
 * the body stay before it and the rest stay after, so the DOM order is the
 * descriptor's order and tabbing runs title, slug, description, body, then the
 * details -- which is also the order someone fills them in.
 */
function splitFieldsets(fieldsets: ClientFieldset[]) {
  const bodyAt = fieldsets.findIndex((fieldset) =>
    fieldset.fields.some((field) => field.kind === "rich-text"),
  );

  if (bodyAt !== -1) {
    return {
      shape: "editor" as const,
      main: fieldsets.slice(0, bodyAt + 1),
      aside: fieldsets.slice(bodyAt + 1),
    };
  }

  return {
    shape: fieldsets.length > 1 ? ("split" as const) : ("single" as const),
    main: fieldsets,
    aside: [],
  };
}
export function RecordFields({
  fieldsets,
  inlines,
  inlineRows,
  values,
  imageUrls,
  imageAlts,
  fieldErrors,
  locked,
}: {
  fieldsets: ClientFieldset[];
  inlines: ClientInline[];
  inlineRows: Record<string, InlineRow[]>;
  values: FormValues;
  imageUrls?: Record<string, string>;
  imageAlts?: Record<string, string>;
  fieldErrors: Record<string, string>;
  locked: boolean;
}) {
  const { shape, main, aside } = splitFieldsets(fieldsets);

  const renderFieldset = (fieldset: ClientFieldset, index: number) => (
    <fieldset
      key={fieldset.title ?? index}
      id={fieldsetId(fieldset, index)}
      disabled={locked}
      className="min-w-0 scroll-mt-20"
    >
      {/*
        A real `<legend>`, first child of its `<fieldset>`, which is what names
        the group for a screen reader -- set in the display face, as a section
        of a public page is titled. The fields under it are ruled rows rather
        than a box: the hairlines carry the grouping a border would.
      */}
      {fieldset.title && <legend className={`${SECTION_TITLE} mb-3`}>{fieldset.title}</legend>}
      {fieldset.help && <p className="-mt-1 mb-3 max-w-2xl text-[13px] leading-relaxed text-zinc-500">{fieldset.help}</p>}
      <div className="divide-y divide-zinc-800 border-y border-zinc-800">
        {fieldset.fields.map((field) => (
          <Field
            key={field.name}
            field={field}
            value={values[field.name] ?? null}
            error={fieldErrors[field.name]}
            imageUrls={imageUrls}
            imageAlts={imageAlts}
          />
        ))}
      </div>
    </fieldset>
  );

  return (
    <>
        {shape === "editor" ? (
          /*
            `items-start` so the details column is only as tall as its contents --
            without it a grid item stretches to the row, and `sticky` inside a
            full-height item has nothing to move against and never sticks.
          */
          <div className="grid items-start gap-12 xl:grid-cols-3 xl:gap-10">
            <div className="min-w-0 space-y-12 xl:col-span-2">{main.map(renderFieldset)}</div>
            {aside.length > 0 && (
              <div className="min-w-0 space-y-12 xl:sticky xl:top-20">{aside.map(renderFieldset)}</div>
            )}
          </div>
        ) : shape === "split" ? (
          <div className="grid items-start gap-12 lg:grid-cols-2 lg:gap-10">{main.map(renderFieldset)}</div>
        ) : (
          <div className="max-w-3xl space-y-12">{main.map(renderFieldset)}</div>
        )}

        {/* Inlines are tables of child rows and are the widest thing on the page,
            so they take the whole width whatever the fieldsets above them did.

            Each in its own `<fieldset>` rather than all of them in one, so the
            form's `space-y-12` still sees one element per inline -- a single
            wrapper would collapse the gaps between them into one. The fieldset is
            here for `disabled`: an inline editor is outside the fieldsets above
            and would otherwise stay live on a record somebody may only read, and
            its rows would post. */}
        {inlines.map((inline) => (
          <fieldset
            key={inline.name}
            id={inlineId(inline.name)}
            disabled={locked}
            className="min-w-0 scroll-mt-20"
          >
            <InlineEditor
              inline={inline}
              imageUrls={imageUrls}
              imageAlts={imageAlts}
              rows={inlineRows[inline.name] ?? []}
              errors={fieldErrors}
            />
          </fieldset>
        ))}
    </>
  );
}
