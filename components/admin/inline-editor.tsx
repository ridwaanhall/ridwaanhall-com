"use client";

import { useState } from "react";

import { PILL_BUTTON, ROW_ICON_BUTTON, SECTION_TITLE } from "@/components/admin/control-classes";
import { Field } from "@/components/admin/field";
import { Icon } from "@/components/foothill/icons";
import { useConfirm } from "@/components/providers/confirm-dialog";
import { inlineCountName, INLINE_ID, type ClientField, type FormValues } from "@/lib/admin/form";


/**
 * The child rows of a record, edited on the record's own screen.
 *
 * **A row's position in the list is its order**, and every field name is
 * derived from the array index, so moving a row renumbers its inputs and the
 * server writes the new position straight into the order column. There is no
 * separate order input that could disagree with what is on screen -- which is
 * exactly what goes wrong when a row is inserted between two others and the
 * numbers are carried in fields of their own.
 *
 * Removing a row drops it from the array and its inputs go with it. The server
 * treats an id it stored but did not receive as deleted, so nothing has to
 * carry a "delete me" flag either.
 */
export type ClientInline = {
  name: string;
  title: string;
  help?: string;
  itemLabel: string;
  fields: ClientField[];
  ordered: boolean;
};

export type InlineRow = FormValues & { __id: string | null };

export function InlineEditor({
  imageUrls,
  imageAlts,
  inline,
  rows: initial,
  errors,
}: {
  /** Stored images for this inline's rows, resolved server-side. See `Field`. */
  imageUrls?: Record<string, string>;
  imageAlts?: Record<string, string>;
  inline: ClientInline;
  rows: InlineRow[];
  errors: Record<string, string>;
}) {
  /*
   * Keyed separately from the array index, so React keeps an input's DOM node
   * with its row when the row moves. Keying on the index instead would move the
   * *values* between nodes and take focus and cursor position with them.
   */
  const fromServer = (list: InlineRow[]) =>
    list.map((row, index) => ({ key: `existing-${row.__id ?? index}`, row }));
  const [rows, setRows] = useState(() => fromServer(initial));
  const [nextKey, setNextKey] = useState(0);
  const confirm = useConfirm();

  /*
   * Take the server's rows whenever a save brings new ones.
   *
   * The initialiser above runs once, so a row added here kept `__id: null`
   * after the save that inserted it -- and the next Save, with nothing edited,
   * posted it as new again and inserted a duplicate. Every press of Save added
   * another copy of whatever had been added last. The save revalidates this
   * page, so the stored rows arrive with their ids; adopting them is what makes
   * the second save an update. A failed save revalidates nothing, so whatever
   * was typed survives to be corrected.
   *
   * Compared by content rather than identity: every server render is a new
   * array, and adjusted during render rather than in an effect, as the rail's
   * open group is, so the stale rows never paint.
   */
  const signature = JSON.stringify(initial);
  const [seen, setSeen] = useState(signature);
  if (seen !== signature) {
    setSeen(signature);
    setRows(fromServer(initial));
  }

  const move = (index: number, by: number) => {
    const target = index + by;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    setRows(next);
  };

  /*
   * The inputs are uncontrolled, so what was typed lives in the DOM and not in
   * `rows`; "blank" and the preview are read from the row's own controls.
   * That read happens before the dialog opens, and state is only touched after
   * it resolves, by key because the index may have moved meanwhile.
   */
  const removeRow = async (button: HTMLElement, key: string, row: InlineRow) => {
    const box = button.closest("[data-inline-row]");
    const controls = Array.from(
      box?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea") ?? [],
    ).filter((control) => control.name && !control.name.endsWith(`:${INLINE_ID}`));
    const texts = controls
      .filter((control) => {
        const type = control instanceof HTMLInputElement ? control.type : "text";
        return type !== "checkbox" && type !== "file" && type !== "radio";
      })
      .map((control) => control.value.trim())
      .filter((value) => value !== "" && value !== "[]" && value !== "{}");
    const touched = controls.some(
      (control) =>
        control instanceof HTMLInputElement &&
        ((control.type === "checkbox" && control.checked) || (control.type === "file" && !!control.files?.length)),
    );

    if (row.__id === null && texts.length === 0 && !touched) {
      setRows((current) => current.filter((entry) => entry.key !== key));
      return;
    }

    const ok = await confirm({
      title: `Remove this ${inline.itemLabel}?`,
      message:
        "It is removed when you press Save, and stored rows are deleted then. Nothing is deleted until you save.",
      label: "Remove",
      variant: "danger",
      detail: texts[0],
    });
    if (ok) setRows((current) => current.filter((entry) => entry.key !== key));
  };

  return (
    <fieldset className="min-w-0">
      <legend className={`${SECTION_TITLE} mb-3`}>{inline.title}</legend>
      {inline.help && <p className="-mt-1 mb-3 max-w-2xl text-[13px] leading-relaxed text-zinc-500">{inline.help}</p>}

      <input type="hidden" name={inlineCountName(inline.name)} value={rows.length} />

      {/* Each row opens on a hairline with its number, as a list on the public
          site does, rather than sitting in a box of its own. */}
      <div className="border-b border-zinc-800">
        {rows.map(({ key, row }, index) => (
          <div key={key} data-inline-row className="border-t border-zinc-800 pt-3">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-zinc-400 tabular-nums">
                {inline.itemLabel.charAt(0).toUpperCase() + inline.itemLabel.slice(1)} {index + 1}
              </span>
              <div className="ml-auto flex gap-1">
                {inline.ordered && (
                  <>
                    <button
                      type="button"
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                      className={ROW_ICON_BUTTON}
                      aria-label={`Move ${inline.itemLabel} ${index + 1} up`}
                    >
                      <Icon name="arrow-up" className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, 1)}
                      disabled={index === rows.length - 1}
                      className={ROW_ICON_BUTTON}
                      aria-label={`Move ${inline.itemLabel} ${index + 1} down`}
                    >
                      <Icon name="arrow-down" className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={(event) => removeRow(event.currentTarget, key, row)}
                  className={ROW_ICON_BUTTON}
                  aria-label={`Remove ${inline.itemLabel} ${index + 1}`}
                >
                  <Icon name="close" className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Empty for a row the editor just added, which is how the server
                tells an insert from an update. Present even when empty: an
                absent marker means the row was not submitted at all. */}
            <input
              type="hidden"
              name={`${inline.name}:${index}:${INLINE_ID}`}
              value={row.__id ?? ""}
            />

            <div className="divide-y divide-zinc-800/60 pb-2">
              {inline.fields.map((field) => (
                <Field
                  imageUrls={imageUrls}
                  imageAlts={imageAlts}
                  key={field.name}
                  field={field}
                  namePrefix={`${inline.name}:${index}:`}
                  value={row[field.name] ?? null}
                  error={errors[`${inline.name}:${index}:${field.name}`]}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {rows.length === 0 && (
        <p className="py-5 text-[13px] text-zinc-500">
          No {inline.itemLabel} rows yet.
        </p>
      )}

      <button
        type="button"
        onClick={() => {
          setRows([...rows, { key: `new-${nextKey}`, row: blankRow(inline) }]);
          setNextKey(nextKey + 1);
        }}
        className={`mt-4 ${PILL_BUTTON}`}
      >
        <Icon name="plus" className="h-3.5 w-3.5" />
        Add {inline.itemLabel}
      </button>
    </fieldset>
  );
}

function blankRow(inline: ClientInline): InlineRow {
  const row: InlineRow = { __id: null };
  for (const field of inline.fields) {
    row[field.name] = field.kind === "checkbox" ? false : field.kind === "string-list" ? [] : null;
  }
  return row;
}
