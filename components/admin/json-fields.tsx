"use client";

import { useState } from "react";

import { CONTROL, PILL_BUTTON, ROW_ICON_BUTTON } from "@/components/admin/control-classes";
import { Icon } from "@/components/foothill/icons";
import { useConfirm } from "@/components/providers/confirm-dialog";
import type { ClientField } from "@/lib/admin/form";

/**
 * The structured editors for the `jsonb` columns.
 *
 * Two editors, not five. The three that are gone had nothing left to edit: two
 * served a privacy-policy model that no longer exists, and the third edited
 * a post's body, which is `content_html` and a rich-text editor instead.
 *
 * **The value travels in one control, not one input per entry.** The value is a
 * list or a mapping, and one control carrying it whole is one thing to validate
 * rather than N to reassemble in the right order -- and a cleared list still
 * arrives as an empty list rather than as nothing at all.
 *
 * It also means these degrade honestly. A client component still renders on the
 * server, so with JavaScript unavailable the rows are visible and the hidden
 * control carries the stored value -- editing does nothing, but saving the
 * record does not blank the field.
 */

export function StringListEditor({
  name,
  field,
  value,
}: {
  /** Already prefixed by `Field`, so these work inside an inline row too. */
  name: string;
  field: ClientField;
  value: string[];
}) {
  const [items, setItems] = useState<string[]>(value);
  const noun = field.itemLabel ?? "entry";
  const confirm = useConfirm();

  const update = (index: number, next: string) =>
    setItems(items.map((item, position) => (position === index ? next : item)));

  /**
   * Up and down rather than drag.
   *
   * List order is real -- `jsonb` preserves array order, and these render as
   * ordered steps and numbered bullets -- so reordering has to be possible.
   * Buttons work with a keyboard, a screen reader and a thumb without any of
   * the announcement and focus-management work a drag surface needs to be
   * usable by all three.
   */
  const move = (index: number, by: number) => {
    const target = index + by;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
  };

  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={JSON.stringify(items)} />

      {items.map((item, index) => (
        <div key={index} className="flex items-start gap-1.5">
          <span className="w-5 pt-1.5 text-right text-xs text-zinc-600 tabular-nums">
            {index + 1}
          </span>
          <input
            type="text"
            value={item}
            onChange={(event) => update(index, event.target.value)}
            aria-label={`${noun} ${index + 1}`}
            className={CONTROL}
          />
          <div className="flex shrink-0 gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => move(index, -1)}
              disabled={index === 0}
              className={ROW_ICON_BUTTON}
              aria-label={`Move ${noun} ${index + 1} up`}
            >
              <Icon name="arrow-up" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => move(index, 1)}
              disabled={index === items.length - 1}
              className={ROW_ICON_BUTTON}
              aria-label={`Move ${noun} ${index + 1} down`}
            >
              <Icon name="arrow-down" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={async () => {
                if (item.trim() !== "") {
                  const ok = await confirm({
                    title: `Remove this ${noun}?`,
                    message: "It is removed when you press Save.",
                    label: "Remove",
                    variant: "danger",
                    detail: item,
                  });
                  if (!ok) return;
                }
                setItems((current) => current.filter((_, position) => position !== index));
              }}
              className={ROW_ICON_BUTTON}
              aria-label={`Remove ${noun} ${index + 1}`}
            >
              <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}

      {items.length === 0 && <p className="text-xs text-zinc-500">No {noun} entries yet.</p>}

      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setItems([...items, ""])} className={PILL_BUTTON}>
          <Icon name="plus" className="h-3.5 w-3.5" />
          Add {noun}
        </button>
      </div>
    </div>
  );
}

export function KeyValueEditor({
  name,
  field,
  value,
}: {
  name: string;
  field: ClientField;
  value: Record<string, string>;
}) {
  /**
   * Held as pairs, not as the object itself, so a label can be edited a
   * character at a time without the row jumping or colliding with its
   * neighbour halfway through a rename.
   */
  const [pairs, setPairs] = useState<[string, string][]>(() => Object.entries(value));
  const confirm = useConfirm();

  const update = (index: number, key: string, entry: string) =>
    setPairs(pairs.map((pair, position) => (position === index ? [key, entry] : pair)));

  const asObject = Object.fromEntries(pairs.filter(([key]) => key !== ""));

  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={JSON.stringify(asObject)} />

      {pairs.map(([key, entry], index) => (
        <div key={index} className="flex items-start gap-1.5">
          <input
            type="text"
            value={key}
            onChange={(event) => update(index, event.target.value, entry)}
            placeholder={field.keyLabel ?? "Label"}
            aria-label={`${field.keyLabel ?? "Label"} ${index + 1}`}
            className={`${CONTROL} w-1/3`}
          />
          <textarea
            value={entry}
            rows={2}
            onChange={(event) => update(index, key, event.target.value)}
            placeholder={field.valueLabel ?? "Description"}
            aria-label={`${field.valueLabel ?? "Description"} ${index + 1}`}
            className={`${CONTROL} admin-textarea`}
          />
          <button
            type="button"
            onClick={async () => {
              if (key.trim() !== "" || entry.trim() !== "") {
                const ok = await confirm({
                  title: "Remove this entry?",
                  message: "It is removed when you press Save.",
                  label: "Remove",
                  variant: "danger",
                  detail: key.trim() !== "" ? key : entry,
                });
                if (!ok) return;
              }
              setPairs((current) => current.filter((_, position) => position !== index));
            }}
            className={`${ROW_ICON_BUTTON} mt-0.5`}
            aria-label={`Remove entry ${index + 1}`}
          >
            <Icon name="close" className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      {pairs.length === 0 && <p className="text-xs text-zinc-500">No entries yet.</p>}

      {/*
        No reordering here, and that is deliberate rather than unfinished.
        Production stores these as Postgres `jsonb`, which normalises object key
        order -- a reorder control would appear to work locally and be a silent
        no-op live. List order *is* preserved, which is why the string list above
        does offer it.
      */}
      <button type="button" onClick={() => setPairs([...pairs, ["", ""]])} className={PILL_BUTTON}>
        <Icon name="plus" className="h-3.5 w-3.5" />
        Add entry
      </button>
    </div>
  );
}
