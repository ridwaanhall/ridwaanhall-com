import { formFieldsFor, type AdminFormModel, type FormField } from "@/lib/admin/form";
import type { AdminListModel } from "@/lib/admin/list";
import type { AdminEntry } from "@/lib/admin/registry";
import { permits, type AdminAction, type AdminActor } from "@/lib/auth/permissions";
import { isUuid } from "@/lib/utils/uuid";

/**
 * The rules a changelist's bulk actions answer to, without the database.
 *
 * Pure for the reason `lib/auth/permissions.ts` is: the unit suite asks it
 * about shape, and the action and the list page both read the same answers --
 * the page to decide what to offer, the action to decide what to refuse. An
 * offer the page draws is an affordance; the refusal in `bulkRecords` is the
 * gate, and it asks these same questions again of whatever was posted.
 */

/** One request touches at most this many rows, so one transaction stays short. */
export const BULK_CAP = 100;

export const BULK_OPS = ["status", "feature", "unfeature", "delete"] as const;
export type BulkOp = (typeof BULK_OPS)[number];

/** What a bulk operation asks `permits` for. Delete is its own grant. */
export function bulkPermission(op: BulkOp): AdminAction {
  return op === "delete" ? "delete" : "change";
}

export type BulkRequest =
  | { ok: true; op: "status"; ids: string[]; statusId: string }
  | { ok: true; op: "feature" | "unfeature" | "delete"; ids: string[] }
  | { ok: false; error: string };

/**
 * Read a bulk post.
 *
 * Every id is checked before anything is asked of the database: a value that
 * is not a uuid is refused with the whole request rather than skipped, since
 * a list page never posts one and a hand-made post gains nothing by being
 * half-honoured. Values are trimmed because a form submission may carry them
 * with CRLF attached, and duplicates collapse so the cap counts rows.
 *
 * A delete has to carry `confirm=yes`. The dialog adds it once it has asked;
 * before hydration it is a box beside the button, so a delete always passes
 * through somebody saying so.
 */
export function parseBulkRequest(data: Pick<FormData, "get" | "getAll">): BulkRequest {
  const op = String(data.get("op") ?? "").trim();
  if (!(BULK_OPS as readonly string[]).includes(op)) {
    return { ok: false, error: "Choose what to do with the selected rows." };
  }

  const ids = [...new Set(data.getAll("ids").map((value) => String(value).trim()).filter(Boolean))];
  if (ids.length === 0) return { ok: false, error: "Select at least one row first." };
  if (ids.length > BULK_CAP) return { ok: false, error: `Select at most ${BULK_CAP} rows at a time.` };
  if (!ids.every(isUuid)) return { ok: false, error: "That selection is not valid. Reload the list and try again." };

  if (op === "status") {
    const statusId = String(data.get("statusId") ?? "").trim();
    if (!isUuid(statusId)) return { ok: false, error: "Choose a status to set." };
    return { ok: true, op, ids, statusId };
  }
  if (op === "delete" && String(data.get("confirm") ?? "").trim() !== "yes") {
    return { ok: false, error: "Confirm the delete first." };
  }
  return { ok: true, op: op as "feature" | "unfeature" | "delete", ids };
}

/**
 * The form fields a bulk change may write, or `null` where the model has none.
 *
 * Read from the *form* descriptor because a bulk change is a save of one field,
 * and the form is what says a field is writable at all: its `readOnly` is
 * resolved as for an existing record (`"afterCreate"` is a truthy string, so
 * only `formFieldsFor` reads it right). Status is the field behind the list's
 * chips; featured is the checkbox on `is_featured`.
 *
 * **A model with a `validate` rule gets neither.** The rule reads the whole
 * record and a bulk change does not run it, so a model that has one keeps its
 * writes to the form, where the rule is asked.
 */
export function bulkFields(
  list: Pick<AdminListModel<never>, "chips">,
  form: AdminFormModel,
): { status: FormField | null; feature: FormField | null } {
  if (form.validate) return { status: null, feature: null };
  const writable = formFieldsFor(form, "existing").filter((field) => !field.readOnly);
  const chips = list.chips;
  return {
    status:
      (chips && writable.find((field) => field.kind === "reference" && field.column === chips.column)) || null,
    feature:
      writable.find((field) => field.kind === "checkbox" && field.column.name === "is_featured") ?? null,
  };
}

export type BulkOffer = { status: boolean; feature: boolean; delete: boolean };

export const NO_BULK: BulkOffer = { status: false, feature: false, delete: false };

/**
 * What this account may do to many rows of this screen at once.
 *
 * A singleton has no list, a custom screen is not written through a form, and
 * a `readOnly` one is refused by `permits` itself. The descriptor's
 * `canDelete: "superuser"` is resolved there too, never read here.
 */
export function bulkOffer(
  actor: AdminActor,
  entry: Pick<AdminEntry, "key" | "singleton" | "custom">,
  list: Pick<AdminListModel<never>, "chips">,
  form: AdminFormModel | null,
): BulkOffer {
  if (!form || entry.singleton || entry.custom) return NO_BULK;
  const change = permits(actor, entry.key, "change", form);
  const fields = bulkFields(list, form);
  return {
    status: change && fields.status !== null,
    feature: change && fields.feature !== null,
    delete: permits(actor, entry.key, "delete", form),
  };
}

/** Whether `offer` covers `op`. */
export function offers(offer: BulkOffer, op: BulkOp): boolean {
  if (op === "status") return offer.status;
  if (op === "delete") return offer.delete;
  return offer.feature;
}

/**
 * The selected records, named for a sentence: three by name and the rest
 * counted, so a dialog says which rows it means without growing a scrollbar.
 */
export function nameList(names: string[], shown = 3): string {
  const clean = names.map((name) => name.trim()).filter(Boolean);
  if (clean.length === 0) return "";
  if (clean.length === 1) return clean[0]!;
  if (clean.length <= shown) return `${clean.slice(0, -1).join(", ")} and ${clean.at(-1)}`;
  const rest = clean.length - shown;
  return `${clean.slice(0, shown).join(", ")} and ${rest} more`;
}
