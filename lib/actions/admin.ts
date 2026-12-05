"use server";

import { eq, getTableColumns, getTableName, inArray, sql } from "drizzle-orm";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  ANCESTOR_LIMIT,
  cascadeTargets,
  formFields,
  formFieldsFor,
  manyToManyFields,
  richTextFields,
  parseFormValues,
  valuesForValidation,
  type AdminFormModel,
  type FormField,
  type FormValues,
} from "@/lib/admin/form";
import { inlineImageKeys, prepareInlines, writeInlines, type PreparedInlines } from "@/lib/admin/inlines";
import { keepStoredTime } from "@/lib/admin/same-value";
import { changesNothing, loadStoredRecord, type StoredRecord } from "@/lib/admin/unchanged";
import { deleteSnapshot, diffForLog } from "@/lib/admin/change-log";
import { recordChange } from "@/lib/admin/change-log-write";
import { loadFormValues } from "@/lib/admin/record";
import { isCurrentVersion, postedVersion, recordVersion, STALE_RECORD } from "@/lib/admin/record-version";
import { formModelFor, listModelFor } from "@/lib/admin/models";
import { bulkFields, bulkOffer, bulkPermission, offers, parseBulkRequest } from "@/lib/admin/bulk";
import { blockedDeleteMessage } from "@/lib/admin/blockers";
import { seedDefaultGrants } from "@/lib/auth/grants";
import { adminPath, ADMIN_ENTRIES_BY_KEY } from "@/lib/admin/registry";
import { permits, type AdminActor } from "@/lib/auth/permissions";
import { getStaffUser } from "@/lib/auth/staff";
import { expire } from "@/lib/data/expire";
import { MODEL_TAGS } from "@/lib/data/tags";
import { db, type Executor } from "@/lib/db/client";
import { applyImageFields, imageFields } from "@/lib/admin/images";
import { imageKeysIn } from "@/lib/admin/image-source";
import { keyForMediaId, mediaIdForKey, setImageAlts } from "@/lib/admin/media";
import { deleteUnreferenced } from "@/lib/storage/cleanup";
import { REMOTE_FETCH_BUDGET_MS } from "@/lib/storage/fetch-image";
import { sanitizeRichText } from "@/lib/utils/sanitize";
import { isUuid } from "@/lib/utils/uuid";

/**
 * Saving and deleting from the admin.
 *
 * **Every entry point re-checks staff and permission itself.** A server action
 * is a POST endpoint with a generated id, not a function call from the page
 * that rendered the form -- it does not inherit `app/admin/layout.tsx`'s
 * screen, and neither does it inherit the page's `requireStaff()` or its
 * `can()` check. Anyone who can reach the action id can invoke it, so
 * `getStaffUser()` is the first line of both and `permits()` is the second.
 *
 * The permission is asked with the model in hand, never as `can()` alone: a
 * grant may not widen what a descriptor refuses, and the flags it refuses with
 * are `boolean | "superuser"` -- a truthy string that reads as *allowed* to
 * anything testing `!== false`. `permits` is the one place that resolves them.
 *
 * **Only declared fields are written.** `parseFormValues` walks the descriptor
 * and reads the names it expects rather than iterating the submitted
 * `FormData`, so a hand-crafted POST carrying `is_superuser` writes nothing:
 * no field is named that, and the column never appears in the `set`.
 *
 * Invalidation is per model, from `MODEL_TAGS` -- see `invalidate` below.
 */

export type SaveResult =
  | {
      ok: true;
      notice: string;
      /**
       * Where the form goes next, set by "Save and add another". The client
       * does a full navigation to it, so the new form starts empty rather
       * than inheriting the state of the one just saved.
       */
      next?: string;
    }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/**
 * Thrown inside the save's transaction when the locked row no longer matches
 * the version the form was drawn from, so the transaction rolls back before it
 * writes anything; caught outside it and turned into `STALE_RECORD`.
 */
class StaleRecordError extends Error {}

/** Thrown inside the transaction when the row it went to lock is gone. */
class MissingRecordError extends Error {}

/** Postgres unique-violation, so a clash reads as a message and not a 500. */
const UNIQUE_VIOLATION = "23505";

type PostgresError = { code?: string; constraint?: string };

/**
 * The driver's error, from wherever Drizzle put it.
 *
 * Drizzle wraps a failed query in a `DrizzleQueryError` and hangs the real
 * `pg` error off `cause`, so `error.code` on the thing that was thrown is
 * `undefined` -- which made every unique clash fall through as an unhandled
 * 500 instead of a message on the field. Walking the chain rather than reaching
 * for `.cause` once keeps that true if another layer is added.
 */
function driverError(error: unknown): PostgresError | null {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current === "object" && "code" in current && typeof current.code === "string") {
      return current as PostgresError;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

function isUniqueViolation(error: unknown): boolean {
  return driverError(error)?.code === UNIQUE_VIOLATION;
}

/**
 * Which field a unique violation was about.
 *
 * Postgres names the constraint, not the column (`skill_slug_key`). Looking for
 * a field's column name inside that is a heuristic, and deliberately a soft one:
 * a miss falls back to a form-level message rather than blaming the wrong
 * input.
 */
function uniqueField(model: AdminFormModel, error: unknown): string | null {
  const constraint = String(driverError(error)?.constraint ?? "");
  const field = formFields(model).find((candidate) =>
    constraint.includes(candidate.column.name),
  );
  return field?.name ?? null;
}

/**
 * The URL a model's screen lives at.
 *
 * `revalidatePath` and `redirect` both name the path the browser is on or is
 * about to be on, and a vocabulary that is a tab on a Settings page is two
 * segments rather than one. Composing `/admin/<key>` here would revalidate a
 * path that no longer answers and, worse, send a freshly created row to a 404
 * -- a save that worked, reading as one that failed.
 */
function adminBase(model: AdminFormModel): string {
  const entry = ADMIN_ENTRIES_BY_KEY.get(model.key);
  // Unreachable for a model that has a screen; `descriptors.test.ts` asserts
  // the registry and the descriptors name the same set. The flat path is the
  // honest fallback rather than a throw inside a save that already succeeded.
  return entry ? adminPath(entry) : `/admin/${model.key}`;
}

/**
 * `updateTag`, not `revalidateTag`.
 *
 * Both expire a tag; only `updateTag` does it *immediately*, and it is the one
 * meant for a server action -- Next's own words are "read-your-own-writes",
 * which is exactly the case here. `revalidateTag` takes a `cacheLife` profile
 * and lets a stale copy be served until it expires, so a save would appear to
 * do nothing until the window passed -- which is precisely the wrong answer
 * for the person who just pressed Save.
 *
 * Per model, never global. Saving a skill must not throw away the projects,
 * blog and legal caches, each of which costs a fresh set of round trips to
 * Supabase to rebuild.
 */
function invalidate(model: AdminFormModel) {
  // Through `expire`, which also revalidates the per-slug pages that read these
  // tags: a slug the build did not prerender reads a build-time snapshot that
  // no tag reaches.
  expire(MODEL_TAGS[getTableName(model.from)] ?? []);
  revalidatePath(adminBase(model));
}

/**
 * Map the parsed values onto their columns, dropping the read-only ones.
 *
 * **Keyed by the Drizzle property, not the database column name.** `insert` and
 * `set` take the schema's own keys (`iconSvg`), and `PgColumn.name` is the SQL
 * name (`icon_svg`) -- handing over the latter produced an insert Drizzle had no
 * column for, so every create silently wrote nothing. The two happen to match
 * on the single-word columns, which is exactly why it was worth resolving
 * properly rather than trusting the descriptor's `name` to agree.
 */
function toColumns(
  model: AdminFormModel,
  values: FormValues,
  /** `null` when creating -- see `formFieldsFor`. */
  id: string | null,
): Record<string, unknown> {
  const columns = Object.entries(getTableColumns(model.from));
  const row: Record<string, unknown> = {};

  for (const field of formFieldsFor(model, id)) {
    if (field.readOnly) continue;
    // Written to a join table by `saveManyToMany`, never as a column here --
    // its `column` names this record's primary key, which is the last thing
    // that should be overwritten with a list of skill ids.
    if (field.kind === "many-to-many") continue;
    if (!(field.name in values)) continue;
    const entry = columns.find(([, column]) => column === field.column);
    if (!entry) {
      throw new Error(
        `Admin form "${model.key}" declares a field (${field.name}) whose column is not on ${getTableName(model.from)}.`,
      );
    }
    row[entry[0]] = values[field.name];
  }

  return row;
}

/**
 * The storage keys this save put into image fields -- the record's own and its
 * inline rows' -- which is what is left behind if the write then rolls back.
 */
function uploadedThisSave(
  model: AdminFormModel,
  id: string | null,
  recordImages: FormValues,
  prepared: PreparedInlines | null,
): string[] {
  const keys = imageKeysIn(recordImages, imageFields(formFieldsFor(model, id)).map((field) => field.name));
  for (const { inline, rows } of prepared?.work ?? []) {
    const names = imageFields(inline.fields).map((field) => field.name);
    for (const row of rows) keys.push(...imageKeysIn(row.values, names));
  }
  return keys;
}

/** What the record currently stores for each image field. */
async function currentImages(
  model: AdminFormModel,
  fields: FormField[],
  id: string | null,
): Promise<Record<string, string>> {
  if (id === null || fields.length === 0) return {};
  const shape = Object.fromEntries(fields.map((field) => [field.name, field.column]));
  const [row] = await db.select(shape).from(model.from).where(eq(model.pk, id)).limit(1);
  if (!row) return {};

  /*
   * The column holds an asset id; the image control compares storage keys. The
   * translation happens here so `applyImageFields` keeps working on the strings
   * it was written for -- see `lib/admin/media.ts`.
   */
  const entries = await Promise.all(
    Object.entries(row).map(async ([name, value]) => {
      const stored = typeof value === "string" ? value : "";
      return [name, stored ? await keyForMediaId(stored) : ""] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/**
 * Create or update one record.
 *
 * `id` is `null` to create. On create the action redirects to the new record,
 * so a reload cannot post the form a second time; on update it stays put and
 * returns a notice for the form to hand to `notify()`. That is the same split
 * the comments and guestbook actions already draw, and the wording stays here
 * on the server for the same reason: a reader sees one feature, so the two
 * surfaces have to say the same words.
 */
export async function saveRecord(
  key: string,
  id: string | null,
  _previous: SaveResult | null,
  data: FormData,
): Promise<SaveResult> {
  const actor = await getStaffUser();
  if (!actor) return { ok: false, error: "You are not permitted to do that." };

  const model = formModelFor(key);
  if (!model) return { ok: false, error: "Unknown record type." };
  /*
   * Creating and changing are two permissions, so they are two questions. The
   * wording splits with them: "not created here" is about the model and is the
   * same sentence for everybody, while a refused permission is about this
   * account and must not describe the screen it is refusing -- somebody who
   * cannot open Users should not learn from an error message that Users has an
   * add form.
   */
  const action = id === null ? "add" : "change";
  if (!permits(actor, key, action, model)) {
    if (action === "add" && model.canCreate === false) {
      return { ok: false, error: "Records of this kind are not created here." };
    }
    return { ok: false, error: "You are not permitted to do that." };
  }
  /*
   * The id rides in the form, so it is input. A non-uuid reaching a query
   * against a uuid column raises `22P02` and throws out of the action instead
   * of returning a result the form can show.
   */
  if (id !== null && !isUuid(id)) {
    return { ok: false, error: "That record no longer exists." };
  }

  /*
   * "Save and add another" rides in the form as an intent, so it is input like
   * the id: it is honoured only where this account may add, which is the same
   * question the Add button asks, and otherwise the save behaves as a plain one.
   */
  const next =
    data.get("__intent") === "add" && permits(actor, key, "add", model)
      ? `${adminBase(model)}/new`
      : undefined;

  /*
   * The version the form was drawn from, posted as a hidden input. Only an
   * update has one to compare; a missing one is refused before anything is
   * fetched or uploaded -- see `isCurrentVersion` for why that is not "no check".
   */
  const drawnFrom = id !== null ? postedVersion(data) : null;
  if (id !== null && drawnFrom === null) return { ok: false, error: STALE_RECORD };

  /*
   * The record as stored, loaded once, through the loaders the form was drawn
   * from. It serves three things below: the no-op check, the seconds a
   * datetime keeps, and -- first -- a cheap stale check *before* any image is
   * uploaded or any link fetched, so a form that is already out of date costs
   * no orphaned files and none of the fetch budget. It is only a pre-check: it
   * reads without a lock, so the comparison that decides is the one repeated
   * under the row lock inside the transaction.
   */
  const stored = id !== null ? await loadStoredRecord(model, id) : null;
  if (id !== null) {
    if (!stored) return { ok: false, error: "That record no longer exists." };
    if (!isCurrentVersion(drawnFrom, recordVersion(stored.values, stored.inlines))) {
      return { ok: false, error: STALE_RECORD };
    }
  }

  const parsed = parseFormValues(model, data, id);
  if (!parsed.ok) {
    return { ok: false, error: "Some fields need attention.", fieldErrors: parsed.errors };
  }
  /*
   * One deadline for every image this save has to fetch, opened before the
   * first of them and shared with the inline rows below.
   *
   * A record can carry several image fields and each inline row carries its
   * own, so a budget that applied per fetch would bound one call and say
   * nothing about the save -- which is exactly the shape that turned a
   * struggling upload into a live gateway error once already. Past the
   * deadline a link fails with a sentence the reader can act on, while
   * everything already stored stays stored.
   */
  const deadline = Date.now() + REMOTE_FETCH_BUDGET_MS;

  const pictures = imageFields(formFieldsFor(model, id));
  const images = await applyImageFields(
    pictures,
    data,
    await currentImages(model, pictures, id),
    "",
    { deadline },
  );
  if (!images.ok) {
    return { ok: false, error: "Some fields need attention.", fieldErrors: images.errors };
  }

  /*
   * Sanitised here rather than in the parser, which is reachable from a client
   * component and would drag `sanitize-html` into the browser bundle.
   *
   * This is the same allow-list the page renders through, so the editor cannot
   * store something the reader would never see. It is not a guard against the
   * one person who can reach this form -- it is a guard against the next
   * writer: a paste from Word carrying a `<script>`, an import from another
   * system, an editor that stops escaping something it used to.
   */
  for (const field of richTextFields(model)) {
    const raw = parsed.values[field.name];
    if (typeof raw === "string") parsed.values[field.name] = sanitizeRichText(raw);
  }

  const values = { ...parsed.values, ...images.values };

  /*
   * An update is compared with what is stored before anything is written.
   *
   * Two things come of it. A timestamp keeps the seconds its minute-precision
   * control could not show, so saving a record never moves one. And a form
   * that says exactly what the record already holds writes nothing at all and
   * says so, rather than rewriting every column and claiming "Saved." -- see
   * `lib/admin/unchanged.ts`. An image that was uploaded, linked or cleared is
   * a change by definition, so that case is never asked.
   */
  if (stored && id !== null) {
    for (const field of formFieldsFor(model, id)) {
      if (field.kind !== "datetime" || !(field.name in values)) continue;
      values[field.name] = keepStoredTime(stored.values[field.name], values[field.name]) ?? null;
    }
    const imagesUntouched = Object.keys(images.values).length === 0 && images.stale.length === 0;
    if (imagesUntouched && (await changesNothing(model, id, stored, values, data, images.alts))) {
      return { ok: true, notice: "No changes to save.", next };
    }
  }

  /*
   * The child rows are checked -- and their linked images fetched -- before
   * anything is written, so a mistake in a gallery row cannot leave a new
   * record saved behind an error that invites saving it again.
   */
  let prepared: PreparedInlines | null = null;
  if (model.inlines?.length) {
    const inlines = await prepareInlines(model.inlines, data, { deadline, stored: stored?.inlines });
    if (!inlines.ok) return { ok: false, error: "Some fields need attention.", fieldErrors: inlines.errors };
    prepared = inlines.prepared;
  }

  /*
   * The rule reads the record's stored read-only facts as well as what was
   * submitted -- `valuesForValidation` says why -- while `values`, which is
   * what gets written, stays exactly what the form posted.
   */
  const problem = await model.validate?.(valuesForValidation(model, id, values, stored?.values ?? null), {
    id,
    actorId: actor.id,
    actorIsSuperuser: actor.isSuperuser,
    exists: async (table, column, value) => {
      if (!isUuid(value)) return false;
      const [row] = await db
        .select({ present: sql`1` })
        .from(table)
        .where(eq(column, value))
        .limit(1);
      return row !== undefined;
    },
    /*
     * One lookup per hop, through the query builder rather than a recursive
     * CTE: a raw template renders a column by its bare name, which is the
     * trap `lib/admin/sql.ts` exists for, and the chains here are one or two
     * rows long. The seen-set and the limit are what bound it on data that
     * already holds a cycle.
     */
    ancestors: async (table, idColumn, parentColumn, startId) => {
      const chain: string[] = [];
      let current: string | null = startId;
      while (current !== null && isUuid(current) && chain.length < ANCESTOR_LIMIT) {
        if (chain.includes(current)) break;
        const [row]: { parent: unknown }[] = await db
          .select({ parent: parentColumn })
          .from(table)
          .where(eq(idColumn, current))
          .limit(1);
        if (!row) break;
        chain.push(current);
        current = typeof row.parent === "string" ? row.parent : null;
      }
      return chain;
    },
  });
  if (problem) return { ok: false, error: problem };

  /*
   * **Every write of this save is one transaction**: the record, its join
   * tables, its child rows, the asset rows its images need and their
   * descriptions. They were separate statements, so a database failure part
   * way through left a record saved with half its children, under an error
   * that said nothing had been. Now it all lands or none of it does.
   *
   * What stays outside is what a rollback cannot take back: the files were
   * uploaded to Storage before this (and are orphans at worst, which the
   * storage audit finds), and the cleanup of files the record stopped naming
   * runs only after the commit, so a rolled-back save never deletes one.
   */
  let created: string | null = null;
  const staleFromInlines: string[] = [];
  const alts = { ...images.alts };

  try {
    await db.transaction(async (tx) => {
      /*
       * **An update first locks its row and asks whether the form is stale.**
       *
       * Two people -- or one person with two tabs -- can open the same record;
       * whoever saves second would otherwise write back every value they were
       * shown, silently undoing the first save. So the row is locked `for
       * update` before anything else in this transaction, and the version is
       * recomputed from what is stored *now*, through `tx` and so under that
       * lock, with the very loaders the record screen drew the form from. Read
       * through `db` instead, a save landing between the read and the write
       * would slip past the check it is meant to be caught by.
       *
       * The refusal is a sentence with no row data in it, and nothing remounts:
       * a refused save revalidates nothing, so the typed values stay put.
       */
      let before: StoredRecord | null = null;
      if (id !== null) {
        const [locked] = await tx
          .select({ id: model.pk })
          .from(model.from)
          .where(eq(model.pk, id))
          .for("update");
        if (!locked) throw new MissingRecordError();
        const current = await loadStoredRecord(model, id, tx);
        if (!current) throw new MissingRecordError();
        if (!isCurrentVersion(drawnFrom, recordVersion(current.values, current.inlines))) {
          throw new StaleRecordError();
        }
        before = current;
      }

      /*
       * An image field's value is a storage key coming out of the upload
       * control and an asset id going into the column. Converting here, once,
       * keeps both halves unaware of the other.
       */
      for (const field of imageFields(formFieldsFor(model, id))) {
        /*
         * Only a field that was actually edited. `applyImageFields` returns a
         * value for an upload and for a clear, and nothing at all for an
         * untouched one -- an empty file input means "not edited", never "make
         * it empty". Converting unconditionally put the name into `values` with
         * `null` behind it, and `toColumns` writes whatever it finds there:
         * saving any other field on the record blanked the image.
         */
        if (!(field.name in values)) continue;
        const key = values[field.name];
        values[field.name] = typeof key === "string" && key ? await mediaIdForKey(key, tx) : null;
      }

      const row = toColumns(model, values, id);
      // Columns the form does not carry that the database still demands. Only
      // on insert: an update must not reset a creation timestamp or a counter.
      if (id === null && model.insertDefaults) Object.assign(row, model.insertDefaults());

      if (id === null) {
        const [inserted] = await tx.insert(model.from).values(row).returning({ id: model.pk });
        created = inserted ? String(inserted.id) : null;
      } else {
        await tx.update(model.from).set(row).where(eq(model.pk, id));
      }

      // Child rows go after the parent, and for a create they have no choice:
      // an inline row carries the parent's id, which the insert just returned.
      const parentId = id ?? created;
      if (parentId === null) return;

      // A many-to-many lives in a join table, not in a column, so it is written
      // once the record exists -- and on a create it cannot be written before.
      for (const field of manyToManyFields(model)) {
        const source = field.manyToMany;
        const chosen = values[field.name];
        if (!source || !Array.isArray(chosen)) continue;
        await saveManyToMany(source, parentId, chosen.map(String), tx);
      }

      if (prepared) {
        const inlined = await writeInlines(prepared, parentId, tx);
        if (inlined.ok) {
          staleFromInlines.push(...inlined.stale);
          Object.assign(alts, inlined.alts);
        }
      }

      /*
       * The descriptions, after the rows and before the cleanup. After, because
       * a file uploaded on this save has no `media_asset` row until
       * `mediaIdForKey` made one; before, because the cleanup is what removes
       * an asset the record stopped naming, and describing it then would
       * silently update nothing.
       */
      await setImageAlts(alts, tx);

      /*
       * The change history, last and on the same transaction: a save that
       * rolls back logs nothing, and a log row that cannot be written fails
       * the save. The record is read back through the loaders the form is
       * drawn from, so the diff compares like with like -- storage keys for
       * images, sorted ids for a many-to-many. An update whose diff is empty
       * (only an image description moved, say) is not logged.
       */
      const after = await loadStoredRecord(model, parentId, tx);
      if (after) {
        const changes = diffForLog(model, before, after);
        if (id === null || Object.keys(changes).length > 0) {
          await recordChange(tx, actor, {
            modelKey: model.key,
            recordId: parentId,
            action: id === null ? "add" : "change",
            changes,
          });
        }
      }
    });
  } catch (error) {
    /*
     * The transaction rolled back, so the files this save uploaded or fetched
     * are named by nothing -- their `media_asset` rows were made inside it and
     * went with it. They go through the ordinary cleanup, which keeps any key
     * some row still names (re-uploading the bytes a record already holds
     * gives the same key) and deletes the rest. Never thrown from: a cleanup
     * failure only leaves an orphan for the storage audit.
     */
    await deleteUnreferenced(uploadedThisSave(model, id, images.values, prepared));
    if (error instanceof StaleRecordError) return { ok: false, error: STALE_RECORD };
    if (error instanceof MissingRecordError) return { ok: false, error: "That record no longer exists." };
    if (isUniqueViolation(error)) {
      const field = uniqueField(model, error);
      const message = "Another record already uses that value.";
      return field
        ? { ok: false, error: "Some fields need attention.", fieldErrors: { [field]: message } }
        : { ok: false, error: message };
    }
    throw error;
  }

  const parentId = id ?? created;

  // Only now that the write has landed. A file the record no longer names is
  // still not removed if any other row names it -- one author photo is shared by
  // twenty-one rows, one logo by three.
  const stale = [...images.stale, ...staleFromInlines];
  if (stale.length > 0) await deleteUnreferenced(stale);

  /*
   * Last, because everything it can see has to be committed: the row, its join
   * tables and its inlines. It cannot refuse the save -- there is nothing left
   * to refuse by here -- so a rule that can say no belongs in `validate`.
   *
   * What it needs is handed in rather than imported by the descriptor, for the
   * reason `ValidationContext.exists` exists: `lib/admin/models/` is read by the
   * check harnesses, and a descriptor reaching for the database would open a
   * connection every time one of them asked a form for its shape.
   */
  if (model.afterSave && parentId !== null) {
    await model.afterSave(values, {
      id: parentId,
      created: id === null,
      // Bound to whoever is saving, so the seed can only hand on what they
      // hold: change on Users is not a way to mint content write access.
      seedDefaultGrants: (accountId) => seedDefaultGrants(accountId, actor),
    });
  }

  invalidate(model);
  const base = adminBase(model);
  if (id !== null) {
    revalidatePath(`${base}/${id}`);
    return { ok: true, notice: "Saved.", next };
  }

  // Outside the `try`: `redirect` works by throwing, and catching it there would
  // turn a successful save into "Something went wrong". The cast is because
  // `base` is composed from registry data rather than written as a literal, so
  // it does not narrow to a typed route on its own.
  if (created !== null && !next) redirect(`${base}/${created}` as Route);
  return { ok: true, notice: "Created.", next };
}

/**
 * Replace the rows of a join table for one record.
 *
 * Deleting and re-inserting rather than diffing: a pair has no identity worth
 * preserving. **Its order can be**, which is the one thing this used to drop.
 * `project_skill` carries a `position` that the public site and the CV sort the
 * tech stack by, and the re-insert wrote the column's default of 0 into every
 * row -- so saving a project for any reason turned its curated stack into a
 * tie broken by heap order. Where the join table has a `position`, a pair that
 * survives the save keeps the place it had, and a new one goes after them in
 * the order it was ticked.
 */
async function saveManyToMany(
  source: NonNullable<FormField["manyToMany"]>,
  ownerId: string,
  targetIds: string[],
  // The save's own transaction: the pairs land or roll back with the record.
  tx: Executor,
): Promise<void> {
  const columns = Object.entries(getTableColumns(source.join));
  const ownerKey = columns.find(([, column]) => column === source.ownerFk)?.[0];
  const targetKey = columns.find(([, column]) => column === source.targetFk)?.[0];
  const position = columns.find(([name]) => name === "position");
  if (!ownerKey || !targetKey) return;

  const before = position
    ? await tx
        .select({ target: source.targetFk, position: position[1] })
        .from(source.join)
        .where(eq(source.ownerFk, ownerId))
    : [];
  await tx.delete(source.join).where(eq(source.ownerFk, ownerId));
  if (targetIds.length === 0) return;

  const placed = new Map(before.map((row) => [String(row.target), Number(row.position)]));
  const kept = [...new Set(targetIds)].sort(
    (a, b) => (placed.get(a) ?? Infinity) - (placed.get(b) ?? Infinity),
  );
  await tx.insert(source.join).values(
    kept.map((id, index) => ({
      [ownerKey]: ownerId,
      [targetKey]: id,
      ...(position ? { [position[0]]: index } : {}),
    })),
  );
}

/** Postgres foreign-key violation, so "still in use" reads as a message. */
const FOREIGN_KEY_VIOLATION = "23503";

/**
 * Clear a record's children, then the record.
 *
 * One transaction, children first. **No foreign key here is deferrable**, so
 * each statement is checked as it runs rather than at commit -- which is what
 * makes the order inside this transaction load-bearing, and what makes a
 * violation land on the statement that caused it instead of on the commit.
 *
 * What is *not* cleared is a reference this record does not own: an organization
 * an experience still names stays undeletable, which is what the `RESTRICT` on
 * that foreign key is for. It surfaces as a foreign-key violation, caught below
 * and turned into a sentence naming what is in the way. **No role changes
 * that** -- a superuser is a permission this application grants, and a foreign
 * key is not a permission this application is asked about.
 */
async function deleteWithChildren(model: AdminFormModel, id: string, actor: AdminActor): Promise<void> {
  await db.transaction(async (tx) => {
    await deleteInTransaction(tx, model, id, actor);
  });
}

/**
 * The body of `deleteWithChildren`, on a transaction the caller owns, so a bulk
 * delete runs every record's through one: a row a foreign key refuses rolls
 * the whole batch back rather than leaving half of a selection deleted.
 */
async function deleteInTransaction(tx: Executor, model: AdminFormModel, id: string, actor: AdminActor): Promise<boolean> {
  const targets = cascadeTargets(model);

  /*
   * The parent row is locked first, then its children touched -- the order
   * `saveRecord` takes its locks in. Taken the other way round, a save and a
   * delete of the same record could each hold what the other waits for, and
   * Postgres would end one of them with a deadlock (`40P01`).
   */
  const [locked] = await tx.select({ id: model.pk }).from(model.from).where(eq(model.pk, id)).for("update");

  /*
   * Named in the change history before it goes: its label and slug, read
   * under the lock, and nothing else -- see `deleteSnapshot`. On this
   * transaction, so a delete that a foreign key refuses logs nothing.
   */
  if (locked) {
    const values = await loadFormValues(model, id, tx);
    await recordChange(tx, actor, {
      modelKey: model.key,
      recordId: id,
      action: "delete",
      changes: values ? deleteSnapshot(model, values) : {},
    });
  }

  for (const target of targets) {
    if (target.selfReference) {
      /*
       * `reply_to` and `parent_id` are unbounded, so the branch is walked
       * rather than assumed to be one level deep.
       *
       * `union`, not `union all`: Postgres then discards a row the walk has
       * already produced, so the recursion ends even if the data holds a
       * cycle (A under B, B under A). With `union all` that pair was walked
       * forever, holding a connection inside this transaction. The forms
       * refuse a cycle on the way in; this is what stops one that got in
       * some other way from hanging a delete.
       */
      await tx.execute(sql`
        with recursive branch as (
          select ${target.pk} as id from ${target.table} where ${target.fk} = ${id}
          union
          select child.id
          from ${target.table} as child
          join branch on child.${sql.raw(`"${target.fk.name}"`)} = branch.id
        )
        delete from ${target.table} where ${target.pk} in (select id from branch)
      `);
      continue;
    }

    const children = await tx
      .select({ id: target.pk })
      .from(target.table)
      .where(eq(target.fk, id));
    if (children.length > 0) {
      // Ids stay strings. They were coerced with `Number` when keys were
      // serial, and a uuid through that is `NaN`.
      await tx.delete(target.table).where(inArray(target.pk, children.map((row) => String(row.id))));
    }
  }

  await tx.delete(model.from).where(eq(model.pk, id));
  return locked !== undefined;
}

export async function deleteRecord(key: string, id: string): Promise<SaveResult> {
  const actor = await getStaffUser();
  if (!actor) return { ok: false, error: "You are not permitted to do that." };

  const model = formModelFor(key);
  if (!model) return { ok: false, error: "Unknown record type." };
  if (!permits(actor, key, "delete", model)) {
    // `false` is a property of the model and says so; `"superuser"` and a
    // missing grant are both properties of this account, and neither is
    // described any further than "not permitted".
    if (model.canDelete === false) {
      return { ok: false, error: "Records of this kind are not deleted here." };
    }
    return { ok: false, error: "You are not permitted to do that." };
  }
  if (!isUuid(id)) return { ok: false, error: "That record no longer exists." };

  const orphaned = [
    ...Object.values(await currentImages(model, imageFields(formFieldsFor(model, id)), id)),
    ...(await inlineImageKeys(model, id)),
  ];

  try {
    await deleteWithChildren(model, id, actor);
  } catch (error) {
    if (driverError(error)?.code === FOREIGN_KEY_VIOLATION) {
      /*
       * Named rather than gestured at. No role gets past this -- a foreign key
       * is not one of the questions this application answers -- so the useful
       * thing is to say which rows are in the way and how many. See
       * `lib/admin/blockers.ts`, which falls back to this sentence if the
       * catalogue cannot be read.
       */
      return { ok: false, error: await blockedDeleteMessage(getTableName(model.from), id) };
    }
    throw error;
  }

  if (orphaned.length > 0) await deleteUnreferenced(orphaned);
  invalidate(model);
  // No redirect: the notice is the point, and a redirect thrown from here would
  // leave nothing to show it. The form navigates back to the list itself and
  // hands this string to `notify()`.
  return { ok: true, notice: "Deleted." };
}

export type BulkResult = { ok: true; notice: string } | { ok: false; error: string };

const NOT_PERMITTED = "You are not permitted to do that.";

/** Thrown inside a bulk transaction when the chosen status is not a row of its vocabulary. */
class UnknownChoiceError extends Error {}

/**
 * Set a status, feature or unfeature, or delete, on up to `BULK_CAP` rows of
 * one screen.
 *
 * **Gated here, as every action is**: `getStaffUser()`, then `permits()` for
 * the grant the operation needs (`change`, or `delete` -- which also resolves
 * a `canDelete: "superuser"` descriptor), then `bulkOffer` for whether this
 * screen has the field at all. A singleton, a custom screen and a `readOnly`
 * one are refused by those same questions. The list page asked them too, but
 * only to decide what to draw.
 *
 * **Each row goes the way a single save or delete goes**, inside one
 * transaction for the batch: locked first (in id order, so two batches cannot
 * deadlock on each other), read back through the form's loaders, diffed by
 * `diffForLog`, logged by `recordChange` -- and a delete is
 * `deleteInTransaction`, the body `deleteRecord` runs, with its images handed
 * to the reference-counted cleanup only after the commit. A row already in the
 * state asked for is left alone and logs nothing, as an untouched save does.
 */
export async function bulkRecords(
  key: string,
  _previous: BulkResult | null,
  data: FormData,
): Promise<BulkResult> {
  const actor = await getStaffUser();
  if (!actor) return { ok: false, error: NOT_PERMITTED };

  const entry = ADMIN_ENTRIES_BY_KEY.get(key);
  const form = formModelFor(key);
  const list = listModelFor(key);
  if (!entry || !form || !list) return { ok: false, error: "Unknown record type." };

  const request = parseBulkRequest(data);
  if (!request.ok) return request;

  if (!permits(actor, key, bulkPermission(request.op), form)) return { ok: false, error: NOT_PERMITTED };
  if (!offers(bulkOffer(actor, entry, list, form), request.op)) {
    return { ok: false, error: "That cannot be done to these records here." };
  }

  const ids = [...request.ids].sort();
  const noun = (n: number) => (n === 1 ? entry.label.toLowerCase() : entry.labelPlural.toLowerCase());

  if (request.op === "delete") {
    // What the records name before they go, so the files can be released once
    // the delete has committed -- and kept wherever another row still names them.
    const orphaned: string[] = [];
    for (const id of ids) {
      orphaned.push(
        ...Object.values(await currentImages(form, imageFields(formFieldsFor(form, id)), id)),
        ...(await inlineImageKeys(form, id)),
      );
    }

    const at = { id: null as string | null };
    let deleted = 0;
    try {
      await db.transaction(async (tx) => {
        for (const id of ids) {
          at.id = id;
          if (await deleteInTransaction(tx, form, id, actor)) deleted += 1;
        }
      });
    } catch (error) {
      if (driverError(error)?.code === FOREIGN_KEY_VIOLATION && at.id) {
        // The batch rolled back, so nothing went; name the record in the way.
        const values = await loadFormValues(form, at.id);
        const name = values ? form.label(values) : `One ${entry.label.toLowerCase()}`;
        return {
          ok: false,
          error: `Nothing was deleted. ${name}: ${await blockedDeleteMessage(getTableName(form.from), at.id)}`,
        };
      }
      throw error;
    }

    if (orphaned.length > 0) await deleteUnreferenced(orphaned);
    invalidate(form);
    return deleted === 0
      ? { ok: true, notice: "Those records were already gone." }
      : { ok: true, notice: `${deleted} ${noun(deleted)} deleted.` };
  }

  const fields = bulkFields(list, form);
  const field = request.op === "status" ? fields.status : fields.feature;
  // Unreachable past `offers`, which asked for the same field; kept so the
  // write below never runs without one.
  if (!field) return { ok: false, error: "That cannot be done to these records here." };
  const property = Object.entries(getTableColumns(form.from)).find(([, column]) => column === field.column)?.[0];
  if (!property) return { ok: false, error: "That cannot be done to these records here." };
  const value: string | boolean = request.op === "status" ? request.statusId : request.op === "feature";

  let changed = 0;
  try {
    await db.transaction(async (tx) => {
      const vocabulary = list.chips?.vocabulary;
      if (request.op === "status") {
        const [known] = vocabulary
          ? await tx.select({ id: vocabulary.id }).from(vocabulary).where(eq(vocabulary.id, request.statusId)).limit(1)
          : [];
        if (!known) throw new UnknownChoiceError();
      }

      for (const id of ids) {
        const [locked] = await tx.select({ id: form.pk }).from(form.from).where(eq(form.pk, id)).for("update");
        if (!locked) continue;
        const before = await loadStoredRecord(form, id, tx);
        if (!before || before.values[field.name] === value) continue;

        await tx.update(form.from).set({ [property]: value }).where(eq(form.pk, id));

        const after = await loadStoredRecord(form, id, tx);
        if (!after) continue;
        const changes = diffForLog(form, before, after);
        if (Object.keys(changes).length === 0) continue;
        await recordChange(tx, actor, { modelKey: form.key, recordId: id, action: "change", changes });
        changed += 1;
      }
    });
  } catch (error) {
    if (error instanceof UnknownChoiceError) return { ok: false, error: "That status no longer exists." };
    throw error;
  }

  if (changed === 0) return { ok: true, notice: "No changes to save." };
  invalidate(form);
  const base = adminBase(form);
  for (const id of ids) revalidatePath(`${base}/${id}`);
  return { ok: true, notice: `${changed} ${noun(changed)} updated.` };
}
