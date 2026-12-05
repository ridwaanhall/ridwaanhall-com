import { adminDateTime } from "@/lib/admin/format";
import { ADMIN_ENTRIES, ADMIN_ENTRIES_BY_KEY, adminPath } from "@/lib/admin/registry";
import { adminChange } from "@/lib/db/app-schema";

import type { AdminListModel, FilterChoice } from "@/lib/admin/list";

/**
 * The change history's list: one row per admin write, newest first.
 *
 * A list descriptor with no form, like `access`: nothing is written through
 * this screen (`readOnly` on the registry entry, enforced by `permits`), and
 * its record page is a before/after table over one row's `changes`, drawn by
 * `app/admin/history/[id]/`.
 *
 * **The screen is keyed on `model_key`, and the label is only rendered.** A
 * label is editorial and a key is not; a key the registry no longer has is
 * shown raw rather than dropped, since the row still says something true about
 * what happened.
 */

export type HistoryRow = {
  id: string;
  at: string;
  actorLabel: string;
  modelKey: string;
  recordId: string | null;
  action: string;
};

/** The four actions the table's CHECK allows, in the words the screen uses. */
export const HISTORY_ACTIONS: FilterChoice[] = [
  { value: "add", label: "Added" },
  { value: "change", label: "Changed" },
  { value: "delete", label: "Deleted" },
  { value: "access", label: "Access changed" },
];

const ACTION_LABEL = new Map(HISTORY_ACTIONS.map((choice) => [choice.value, choice.label]));

/** The registry's name for a key, or the key itself once the screen is gone. */
export function screenLabel(modelKey: string): string {
  return ADMIN_ENTRIES_BY_KEY.get(modelKey)?.labelPlural ?? modelKey;
}

export function actionLabel(action: string): string {
  return ACTION_LABEL.get(action) ?? action;
}

/**
 * Where the changed record lives now, if it still can.
 *
 * Nothing for a delete (the row is gone), for a key the registry no longer
 * has, or for a row with no record. A singleton's screen *is* its record.
 */
export function recordHref(row: Pick<HistoryRow, "modelKey" | "recordId" | "action">): string | null {
  if (!row.recordId || row.action === "delete") return null;
  const entry = ADMIN_ENTRIES_BY_KEY.get(row.modelKey);
  if (!entry || entry.key === "history") return null;
  return entry.singleton ? adminPath(entry) : `${adminPath(entry)}/${row.recordId}`;
}

export const historyList: AdminListModel<HistoryRow> = {
  key: "history",
  from: adminChange,
  pk: adminChange.id,
  select: {
    id: adminChange.id,
    at: adminChange.at,
    actorLabel: adminChange.actorLabel,
    modelKey: adminChange.modelKey,
    recordId: adminChange.recordId,
    action: adminChange.action,
  },
  columns: [
    // First, so it is the link to the row's detail; formatted here because the
    // first column renders its value as the link text.
    { key: "at", label: "When", sort: adminChange.at, value: (row) => adminDateTime(row.at) },
    { key: "who", label: "Who", sort: adminChange.actorLabel, value: (row) => row.actorLabel },
    { key: "screen", label: "Screen", sort: adminChange.modelKey, value: (row) => screenLabel(row.modelKey) },
    {
      key: "record",
      label: "Record",
      kind: "code",
      value: (row) => (row.recordId ? row.recordId.slice(0, 8) : null),
      href: recordHref,
    },
    { key: "action", label: "Action", sort: adminChange.action, value: (row) => actionLabel(row.action) },
  ],
  filters: [
    {
      key: "screen",
      label: "Screen",
      kind: "choice",
      column: adminChange.modelKey,
      choices: ADMIN_ENTRIES.filter((entry) => entry.key !== "history").map((entry) => ({
        value: entry.key,
        label: entry.labelPlural,
      })),
    },
    { key: "action", label: "Action", kind: "choice", column: adminChange.action, choices: HISTORY_ACTIONS },
    { key: "who", label: "Who", kind: "choice", column: adminChange.actorLabel, choices: "distinct" },
  ],
  defaultSort: { key: "at", dir: "desc" },
  rowId: (row) => row.id,
};
