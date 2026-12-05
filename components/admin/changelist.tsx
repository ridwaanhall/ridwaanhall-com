import type { Route } from "next";
import Link from "next/link";

import { PlusIcon, SearchIcon, SortIcon } from "@/components/admin/admin-icons";
import { BulkForm, SelectAll } from "@/components/admin/bulk-form";
import { FilterSelect } from "@/components/admin/filter-select";
import { NothingMatches } from "@/components/admin/nothing-here";
import { SearchShortcut } from "@/components/admin/search-shortcut";
import { adminDate, adminDateTime } from "@/lib/admin/format";
import { listHref, sortHref } from "@/lib/admin/href";
import {
  DATE_FILTER_CHOICES,
  type AdminListModel,
  type AdminListPage,
  type ColumnKind,
  type FilterChoice,
  type ListParams,
  ADMIN_PER_PAGE,
  type StatusChip,
} from "@/lib/admin/list";
import type { BulkOffer } from "@/lib/admin/bulk";
import { statusShape } from "@/lib/admin/status-shape";
import { adminPath, type AdminEntry } from "@/lib/admin/registry";
import { cn } from "@/lib/utils/cn";

/**
 * The changelist, rendered from a descriptor.
 *
 * One component for every model. Everything it needs -- which columns, which of
 * them sort, what the filters offer, what the search covers -- comes from
 * `lib/admin/models/`, so a new screen is a descriptor, never a copy of this
 * file.
 *
 * It is a server component and stays one. Sorting, filtering, searching and
 * paging are all expressed in the URL and answered by SQL, which means the back
 * button works, a filtered list can be bookmarked and linked, and no table
 * state has to be shipped to the browser and kept in step with the server's.
 */
export function Changelist<Row>({
  entry,
  model,
  params,
  page,
  filterChoices,
  chips,
  canCreate,
  bulk,
}: {
  entry: AdminEntry;
  model: AdminListModel<Row>;
  params: ListParams;
  page: AdminListPage<Row>;
  /** Options for any filter declaring `"distinct"`, resolved by the page. */
  filterChoices: Record<string, FilterChoice[]>;
  /** Status chips with their counts, for a model that declares `chips`. */
  chips: { chips: StatusChip[]; total: number; unset: number } | null;
  /** Whether this model has a form, and one that may create. */
  canCreate: boolean;
  /**
   * What this account may do to many rows at once, decided by the page with
   * `bulkOffer`. `null`, or an offer of nothing, draws no boxes at all.
   */
  bulk: BulkOffer | null;
}) {
  const { defaultSort } = model;
  const filtered = params.q !== "" || Object.keys(params.filters).length > 0;
  const first = page.total === 0 ? 0 : (page.page - 1) * ADMIN_PER_PAGE + 1;
  const last = first === 0 ? 0 : first + page.rows.length - 1;
  // The chips are the status filter's own control, so it is not offered twice.
  const filters = (model.filters ?? []).filter((filter) => filter.key !== model.chips?.filter);
  const selectable = Boolean(bulk && (bulk.status || bulk.feature || bulk.delete)) && page.rows.length > 0;
  const titleOf = (row: Row) => String(model.columns[0]?.value(row) ?? "");
  const plural = entry.labelPlural.toLowerCase();
  const chipFilter = model.chips ? params.filters[model.chips.filter] : undefined;
  const chosenChip = chipFilter ? chips?.chips.find((chip) => chip.id === chipFilter) : undefined;
  const onlyChip = Boolean(chosenChip) && params.q === "" && Object.keys(params.filters).length === 1;

  const listing = (
    <>
      <div className="admin-tbl-box">
        <table className="admin-tbl">
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className="admin-tbl-check">
                  <SelectAll label={`Select every ${entry.label.toLowerCase()} on this page`} />
                </th>
              )}
              {model.columns.map((column) => {
                const active = params.sort === column.key;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={cn(isNumeric(column.kind) && "admin-num")}
                    aria-sort={active ? (params.dir === "asc" ? "ascending" : "descending") : undefined}
                  >
                    {column.sort ? (
                      <Link
                        href={sortHref(entry, params, defaultSort, column.key)}
                        className="admin-sortlink"
                        data-active={active ? "true" : undefined}
                      >
                        {column.label}
                        <SortIcon dir={active ? params.dir : null} />
                      </Link>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {page.rows.map((row) => {
              const id = model.rowId(row);
              return (
                <tr key={id}>
                  {selectable && (
                    <td className="admin-tbl-check">
                      <input
                        type="checkbox"
                        name="ids"
                        value={id}
                        data-label={titleOf(row)}
                        aria-label={`Select ${titleOf(row)}`}
                        className="admin-check"
                      />
                    </td>
                  )}
                  {model.columns.map((column, columnIndex) => (
                    <td
                      key={column.key}
                      className={cn(
                        isNumeric(column.kind) && "admin-num",
                        // A date is short and fixed-width; letting it wrap
                        // turns "2026-01-23" into two lines and doubles the
                        // row's height for nothing.
                        atomic(column.kind) && "admin-nowrap",
                        /*
                          Everything else may break mid-token if it has to, and
                          `anywhere` rather than `break-word` because only
                          `anywhere` lowers the column's *minimum* width, which
                          decides whether the table fits.
                        */
                        !atomic(column.kind) && "admin-wrap",
                        column.prose && "admin-prose",
                      )}
                    >
                      {columnIndex === 0 ? (
                        <Link href={`${adminPath(entry)}/${id}` as Route} className="admin-rowlink">
                          {String(column.value(row) ?? "")}
                        </Link>
                      ) : column.href?.(row) ? (
                        <Link href={column.href(row) as Route} className="admin-celllink">
                          {String(column.value(row) ?? "")}
                        </Link>
                      ) : (
                        <Cell kind={column.kind} value={column.value(row)} tone={column.tone?.(row)} />
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}

          </tbody>
        </table>
      </div>

      {/* The phone's list: the first column is the title, the rest ride under
          it as a line of small labelled values. */}
      <div className="admin-cards">
        {page.rows.map((row) => {
          const id = model.rowId(row);
          const [titleColumn, ...rest] = model.columns;
          const status = rest.find((column) => column.kind === "status");
          const others = rest.filter(
            (column) => column !== status && column.kind !== "bool" && column.value(row) !== null && column.value(row) !== "",
          );
          return (
            <Link key={id} href={`${adminPath(entry)}/${id}` as Route} className="admin-card">
              <span className="admin-list-main">
                <span className="admin-t3">{String(titleColumn?.value(row) ?? "")}</span>
                <span className="admin-inline">
                  {status && (
                    <Cell kind="status" value={status.value(row)} tone={status.tone?.(row)} />
                  )}
                  <span className="admin-meta">
                    {others
                      .slice(0, 2)
                      .map((column) => String(column.value(row)))
                      .join(" · ")}
                  </span>
                </span>
              </span>
              <svg className="admin-i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </Link>
          );
        })}
      </div>
    </>
  );

  return (
    <div>
      <SearchShortcut />

      {/* --- toolbar ------------------------------------------------------- */}
      <form method="get" className="admin-tbar">
        {/* Sorting is not a form control, so it has to ride along as hidden
            fields or every search would silently reset the order. `page` is
            deliberately absent: a new search starts at page 1. A chip's filter
            rides along for the same reason. */}
        {(params.sort !== defaultSort.key || params.dir !== defaultSort.dir) && (
          <>
            <input type="hidden" name="sort" value={params.sort} />
            <input type="hidden" name="dir" value={params.dir} />
          </>
        )}
        {model.chips && params.filters[model.chips.filter] && (
          <input type="hidden" name={model.chips.filter} value={params.filters[model.chips.filter]} />
        )}

        {model.search && (
          <>
            <label className="admin-searchbox">
              <SearchIcon aria-hidden="true" height={14} width={14} />
              <input
                type="search"
                name="q"
                data-admin-search
                defaultValue={params.q}
                placeholder={model.search.placeholder}
                aria-label={model.search.placeholder}
                className="admin-search"
              />
              <span className="admin-kbd" aria-hidden="true">
                /
              </span>
            </label>
            <button type="submit" className="admin-btn">
              Search
            </button>
          </>
        )}

        {filters.map((filter) => (
          <FilterSelect
            key={filter.key}
            name={filter.key}
            label={filter.label}
            value={params.filters[filter.key] ?? ""}
            anyLabel={filter.kind === "date" ? "Any date" : "All"}
            choices={
              filter.kind === "boolean"
                ? [
                    { value: "1", label: "Yes" },
                    { value: "0", label: "No" },
                  ]
                : filter.kind === "date"
                  ? DATE_FILTER_CHOICES
                  : // A fixed vocabulary is used as declared; anything else --
                    // `"distinct"` or a foreign key -- was looked up by the page.
                    Array.isArray(filter.choices)
                    ? filter.choices
                    : (filterChoices[filter.key] ?? [])
            }
          />
        ))}

        {filtered && (
          <Link href={adminPath(entry) as Route} className="admin-btn admin-btn-ghost">
            Clear
          </Link>
        )}

        <span className="admin-meta admin-tbar-count">
          {page.total} {page.total === 1 ? entry.label.toLowerCase() : entry.labelPlural.toLowerCase()}
          {filtered && " matching"}
        </span>
        {canCreate && (
          <Link href={`${adminPath(entry)}/new` as Route} className="admin-btn admin-btn-solid">
            <PlusIcon height={13} width={13} />
            Add
          </Link>
        )}
      </form>

      {/* --- status chips ---------------------------------------------------- */}
      {model.chips && chips && (
        <div className="admin-chips" role="toolbar" aria-label="Status">
          <Link
            href={listHref(entry, params, defaultSort, {
              filters: { [model.chips.filter]: "" },
              page: 1,
            })}
            className="admin-chip"
            aria-current={params.filters[model.chips.filter] ? undefined : "true"}
          >
            All <span className="admin-chip-n">{chips.total}</span>
          </Link>
          {chips.chips.map((chip) => (
            <Link
              key={chip.slug}
              href={listHref(entry, params, defaultSort, {
                filters: { [model.chips!.filter]: chip.id },
                page: 1,
              })}
              className="admin-chip"
              aria-current={params.filters[model.chips!.filter] === chip.id ? "true" : undefined}
            >
              {chip.label} <span className="admin-chip-n">{chip.count}</span>
            </Link>
          ))}
        </div>
      )}

      {/* --- table --------------------------------------------------------- */}
      {/*
        Three shapes by width, all in `styles/admin-shell.css`: a phone gets
        cards (the table is not drawn at all), a laptop a table that scrolls
        sideways inside its own box, and a wide screen one whose header sticks
        under the top bar. The header cannot stick inside a scrolling box --
        the box would be its nearest scroll container -- so the scroll goes
        where the width does.
      */}
      {page.rows.length === 0 ? (
        <NothingMatches
          title={
            onlyChip && chosenChip
              ? `No ${plural} are ${chosenChip.label}`
              : filtered
                ? `No ${plural} match that.`
                : `No ${plural} yet.`
          }
          hint={onlyChip ? "The status exists, but nothing holds it yet." : undefined}
          clearHref={filtered ? (adminPath(entry) as Route) : undefined}
          addHref={canCreate ? (`${adminPath(entry)}/new` as Route) : undefined}
          addLabel={filtered ? `Add ${entry.label.toLowerCase()}` : "Add the first one"}
        />
      ) : selectable && bulk ? (
        <BulkForm
          modelKey={entry.key}
          label={entry.label}
          labelPlural={entry.labelPlural}
          offer={bulk}
          statuses={(chips?.chips ?? []).map((chip) => ({ value: chip.id, label: chip.label }))}
        >
          {listing}
        </BulkForm>
      ) : (
        listing
      )}

      {/* --- pagination ---------------------------------------------------- */}
      {page.total > 0 && (
        <nav className="admin-pager" aria-label="Pages">
          <span className="admin-meta admin-num">
            {first} to {last} of {page.total}
          </span>
          <span className="admin-inline">
            <Step
              entry={entry}
              params={params}
              defaultSort={defaultSort}
              to={page.page - 1}
              disabled={page.page <= 1}
              label="Previous"
            />
            <span className="admin-mono">
              {page.page} / {page.pages}
            </span>
            <Step
              entry={entry}
              params={params}
              defaultSort={defaultSort}
              to={page.page + 1}
              disabled={page.page >= page.pages}
              label="Next"
            />
          </span>
        </nav>
      )}
    </div>
  );
}

/**
 * One end of the pager.
 *
 * A disabled `<span>` when there is nowhere to go, not a link to the page you
 * are on. `aria-disabled` on an anchor still leaves it focusable and
 * followable, and a pager that answers the last page with the last page is a
 * control that lies about having done something.
 */
function Step({
  entry,
  params,
  defaultSort,
  to,
  disabled,
  label,
}: {
  entry: AdminEntry;
  params: ListParams;
  defaultSort: AdminListModel<unknown>["defaultSort"];
  to: number;
  disabled: boolean;
  label: string;
}) {
  if (disabled) {
    return (
      <span aria-hidden="true" className="admin-btn admin-btn-sm admin-btn-off">
        {label}
      </span>
    );
  }

  return (
    <Link
      href={listHref(entry, params, defaultSort, { page: to })}
      aria-label={`${label} page`}
      className="admin-btn admin-btn-sm"
    >
      {label}
    </Link>
  );
}

function isNumeric(kind: ColumnKind | undefined): boolean {
  return kind === "number";
}

/** Values that must never be broken across lines. */
function atomic(kind: ColumnKind | undefined): boolean {
  return kind === "number" || kind === "date" || kind === "datetime" || kind === "status";
}

/** The non-linking cells. `kind` decides the treatment; the value stays raw. */
function Cell({
  kind,
  value,
  tone,
}: {
  kind: ColumnKind | undefined;
  value: string | number | boolean | null;
  tone?: string | null;
}) {
  if (kind === "bool") {
    return (
      <span className="admin-inline" style={{ gap: 6 }}>
        <span className={value ? "admin-dot" : "admin-dot admin-dot-off"} aria-hidden="true" />
        <span className="sr-only">{value ? "Yes" : "No"}</span>
      </span>
    );
  }

  if (value === null || value === "") return <span className="admin-mute">—</span>;

  // A shape, not a hue: filled is done, dashed is to come, struck is stopped.
  // The label is the row's and is only drawn; the shape comes from its token.
  if (kind === "status") {
    return <span className={`admin-tag admin-tag-${statusShape(tone)}`}>{String(value)}</span>;
  }
  if (kind === "date") return <span className="admin-mute admin-num">{adminDate(String(value))}</span>;
  if (kind === "datetime")
    return <span className="admin-mute admin-num">{adminDateTime(String(value))}</span>;
  if (kind === "code")
    // Broken anywhere, since a slug is one unbroken token and would otherwise
    // set the column's width by itself.
    return <code className="admin-code">{String(value)}</code>;
  if (kind === "muted") return <span className="admin-mute">{String(value)}</span>;

  return <span>{String(value)}</span>;
}
