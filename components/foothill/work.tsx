"use client";

import { AnimatePresence, LayoutGroup, m } from "motion/react";
import { SiteImage } from "@/components/foothill/site-image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Chips, EASE, SPRING, Seg, ToggleChip } from "@/components/foothill/controls";
import type { ProjectStatusOption } from "@/lib/data/content";
import { FilterBar, FilterGroup, type ActiveFilter } from "@/components/foothill/filter-bar";
import { Brand, Icon } from "@/components/foothill/icons";
import { NoImage } from "@/components/foothill/noimg";
import type { ProjectView } from "@/components/foothill/rows";
import { Avail, Empty, ProjectStatus, Tag, Thumb } from "@/components/foothill/ui";
import { useTextMatches } from "@/components/foothill/use-text-matches";
import { resolveCategoryParam } from "@/lib/site/category-param";
import { DEFAULT_FILTERS, filtersToSearch, searchToFilters, type WorkFilters } from "@/lib/site/work-filters";

const BATCH = 12;

// `filters.kind` is a category slug; a link carrying the old label is mapped to it.
const kindOptions = (projects: ProjectView[]) => projects.map((project) => ({ slug: project.kindSlug, label: project.kind }));
const withKindSlug = (filters: WorkFilters, projects: ProjectView[]): WorkFilters =>
  filters.kind ? { ...filters, kind: resolveCategoryParam(filters.kind, kindOptions(projects)) } : filters;

const matches = (project: ProjectView, q: string) =>
  [project.title, project.headline, project.kind, ...project.stack, ...project.tags].join(" ").toLowerCase().includes(q.toLowerCase());

/**
 * Every project, filtered and sorted where the reader stands.
 *
 * Search, the kind, the skill a project was built with, whether it can be
 * tried and whether its source is public; sorted by the order the owner
 * chose, by newest or by name; as pictures or as an index. Twelve at a time.
 *
 * The filters are written to the address as they change (with
 * `history.replaceState`, so the back button still means the page before),
 * and read from it on arrival -- a filtered list is a link. The page is
 * prerendered unfiltered: `WorkExplorer` reads the address, which makes it a
 * client-only part, and `WorkList` with no filters is the fallback around it.
 * A search matches the fields kept here at once, and adds the projects whose
 * description the server finds it in.
 */
export function WorkExplorer({ projects, statuses }: { projects: ProjectView[]; statuses: ProjectStatusOption[] }) {
  return <WorkList projects={projects} statuses={statuses} params={useSearchParams()} />;
}

/** The unfiltered list: what the page prerenders while the address is unread. */
export function WorkUnfiltered({ projects, statuses }: { projects: ProjectView[]; statuses: ProjectStatusOption[] }) {
  return <WorkList projects={projects} statuses={statuses} params={new URLSearchParams()} />;
}

export function WorkList({
  projects,
  statuses,
  params,
}: {
  projects: ProjectView[];
  statuses: ProjectStatusOption[];
  params: URLSearchParams;
}) {
  const [filters, setFilters] = useState(() => withKindSlug(searchToFilters(params), projects));
  const [shown, setShown] = useState(BATCH);
  // Next keeps a visited route mounted in a hidden Activity, so a link to
  // /projects?skill=X re-shows this instance with its old state, and the
  // replaceState effect below then rewrote the address back, erasing the query.
  // So the address is read again whenever it is not the one last seen.
  const [seen, setSeen] = useState(() => params.toString());
  // Our own replaceState comes back here as an address change, later than the
  // keystroke that made it. Every address a change here will write is remembered (in `set`, where setting state is allowed) and
  // skipped (only `seen` moves), so neither a normalised field, like a trimmed q,
  // nor a fast "ab" then "abc" is typed over. An address is forgotten once it
  // has come back, so a later link to the same query still resyncs.
  const [wrote, setWrote] = useState<string[]>([]);
  const search = params.toString();
  if (search !== seen) {
    setSeen(search);
    if (wrote.includes(search)) setWrote(wrote.filter((entry) => entry !== search));
    else {
      setFilters(withKindSlug(searchToFilters(params), projects));
      setShown(BATCH);
    }
  }
  const set = (patch: Partial<WorkFilters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setWrote((list) => [...list.filter((entry) => entry !== filtersToSearch(next).slice(1)), filtersToSearch(next).slice(1)].slice(-8));
    if (!("view" in patch) && !("sort" in patch)) setShown(BATCH);
  };

  useEffect(() => {
    const next = `${window.location.pathname}${filtersToSearch(filters)}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next);
  }, [filters]);

  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    const labels = new Map<string, string>();
    projects.forEach((project) => {
      // An uncategorised project has no slug; it counts under All, and a "" chip would share All's key.
      if (!project.kindSlug) return;
      counts.set(project.kindSlug, (counts.get(project.kindSlug) ?? 0) + 1);
      labels.set(project.kindSlug, project.kind);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([slug, count]) => [slug, labels.get(slug) ?? slug, count] as [string, string, number]);
  }, [projects]);

  // Every status the vocabulary has, in lifecycle order, with how many
  // projects hold it. A status with none is listed and dimmed rather than left
  // out, so the row shows what exists. Matched on the slug, never the label.
  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    projects.forEach((project) => counts.set(project.status, (counts.get(project.status) ?? 0) + 1));
    return counts;
  }, [projects]);

  const text = useTextMatches("/api/projects", filters.q);

  let list = projects.filter(
    (project) =>
      (!filters.kind || project.kindSlug === filters.kind) &&
      (!filters.skill || project.stack.includes(filters.skill)) &&
      (!filters.status || project.status === filters.status) &&
      (!filters.live || project.demo) &&
      (!filters.source || project.source) &&
      (!filters.q || matches(project, filters.q) || text.slugs.has(project.slug)),
  );
  if (filters.sort === "new") list = [...list].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || b.updatedAt - a.updatedAt);
  if (filters.sort === "az") list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  const visible = list.slice(0, shown);
  const clear = () => {
    setFilters({ ...DEFAULT_FILTERS, sort: filters.sort, view: filters.view });
    setShown(BATCH);
  };

  // The index groups by year when it is sorted by year, so a long list has landmarks.
  const items: React.ReactNode[] = [];
  let lastYear: number | null | undefined;
  for (const project of visible) {
    if (filters.view === "rows" && filters.sort === "new" && project.year !== lastYear) {
      lastYear = project.year;
      items.push(
        <m.div layout key={`y${project.year}`} className="yr mono mute" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          {project.year ?? "Undated"}
        </m.div>,
      );
    }
    items.push(
      filters.view === "grid" ? (
        <m.div
          layout
          key={project.slug}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.35, ease: EASE }}
        >
          <Link className="pcard" href={`/projects/${project.slug}`}>
            <Thumb src={project.image} alt={project.imageAlt} title={project.title} kind={project.kindSlug} />
            <div style={{ display: "grid", gap: 6 }}>
              <h3 className="t3" title={project.title}>
                {project.title}
              </h3>
              <p>{project.headline}</p>
            </div>
            <div className="row-meta">
              <ProjectStatus slug={project.status} label={project.statusLabel} description={project.statusDescription} />
              {project.featured && <Tag>Featured</Tag>}
              <span>{project.kind}</span>
              {project.year && <span className="mono">{project.year}</span>}
              <Avail demo={Boolean(project.demo)} source={Boolean(project.source)} />
            </div>
          </Link>
        </m.div>
      ) : (
        <m.div layout key={project.slug} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <Link className="prow" href={`/projects/${project.slug}`}>
            <span className="mini">{project.image ? <SiteImage src={project.image} alt="" width={112} height={70} /> : <NoImage title={project.title} kind={project.kindSlug} />}</span>
            <span className="t">{project.title}</span>
            <span className="s">{project.headline}</span>
            <span className="side">
              <span className="k">{project.kind}</span>
              <span className="y mono mute">{project.year}</span>
              <ProjectStatus slug={project.status} label={project.statusLabel} description={project.statusDescription} />
              {project.featured && <Tag>Featured</Tag>}
            </span>
          </Link>
        </m.div>
      ),
    );
  }

  // What the chosen status means, said once under the controls: a tooltip is
  // not something a phone can open, and the chips alone only name the stage.
  const chosenStatus = filters.status ? statuses.find((status) => status.slug === filters.status) : undefined;

  // What is applied, for the chips under the bar. The search text is not here:
  // it is already in the box, and "Clear all" clears the chips and leaves it.
  const active: ActiveFilter[] = [
    ...(filters.kind ? [{ key: "kind", label: `Kind: ${kinds.find(([slug]) => slug === filters.kind)?.[1] ?? filters.kind}`, onRemove: () => set({ kind: "" }) }] : []),
    ...(filters.status ? [{ key: "status", label: `Status: ${chosenStatus?.label ?? filters.status}`, onRemove: () => set({ status: "" }) }] : []),
    ...(filters.live ? [{ key: "live", label: "Live to try", onRemove: () => set({ live: false }) }] : []),
    ...(filters.source ? [{ key: "source", label: "Has source", onRemove: () => set({ source: false }) }] : []),
    ...(filters.skill ? [{ key: "skill", label: `Built with ${filters.skill}`, onRemove: () => set({ skill: "" }) }] : []),
  ];
  const clearFilters = () => set({ kind: "", status: "", live: false, source: false, skill: "" });

  if (!projects.length)
    return <Empty icon="grid" title="No projects published yet" note="Each project appears here with its screenshot, status, kind and year as soon as it is published." />;

  return (
    <>
      <FilterBar
        active={active}
        onClear={clearFilters}
        search={
          <form role="search" className="field" action="/projects" onSubmit={(event) => event.preventDefault()}>
            <Icon name="search" />
            <input
              name="q"
              type="search"
              placeholder="Search by name, stack or kind"
              value={filters.q}
              onChange={(event) => set({ q: event.target.value })}
              aria-label="Search projects"
            />
          </form>
        }
        sort={
          <Seg
            id="sort"
            label="Sort"
            value={filters.sort}
            onChange={(sort) => set({ sort })}
            items={[
              ["featured", "Featured"],
              ["new", "Newest"],
              ["az", "A to Z"],
            ]}
          />
        }
        view={
          <Seg
            id="view"
            label="View"
            value={filters.view}
            onChange={(view) => set({ view })}
            items={[
              ["grid", "Grid", "grid"],
              ["rows", "Index", "list"],
            ]}
          />
        }
      >
        <FilterGroup label="Kind">
          <Chips
            id="work"
            label="Kind"
            value={filters.kind}
            onChange={(kind) => set({ kind })}
            items={[["", "All", projects.length], ...kinds]}
          />
        </FilterGroup>
        <FilterGroup label="Status">
          <div className="chips" role="toolbar" aria-label="Status">
            {[{ slug: "", label: "All", description: "" }, ...statuses].map(({ slug, label, description }) => {
              const count = slug ? (statusCounts.get(slug) ?? 0) : projects.length;
              const on = filters.status === slug;
              return (
                <button
                  key={slug || "all"}
                  type="button"
                  className={`chip${on ? " on" : ""}${count === 0 && !on ? " none" : ""}`}
                  aria-pressed={on}
                  aria-disabled={count === 0 && !on ? true : undefined}
                  onClick={() => (count === 0 && !on ? undefined : set({ status: slug }))}
                  title={slug ? `${label}: ${[count === 0 && !on ? "no project is at this stage yet." : null, description].filter(Boolean).join(" ")}` : undefined}
                >
                  {on && <m.span className="bgpill" layoutId="chip-status" transition={SPRING} />}
                  <span>{label}</span>
                  <span className="n">{count}</span>
                </button>
              );
            })}
          </div>
        </FilterGroup>
        <FilterGroup label="Show only">
          <ToggleChip on={filters.live} onChange={(live) => set({ live })} icon={<Icon name="globe" size={13} />}>
            Live to try
          </ToggleChip>
          <ToggleChip on={filters.source} onChange={(source) => set({ source })} icon={<Brand name="github" size={12} />}>
            Has source
          </ToggleChip>
        </FilterGroup>
      </FilterBar>
      {chosenStatus?.description && (
        <p className="status-note" role="status">
          <b>{chosenStatus.label}.</b> {chosenStatus.description}
        </p>
      )}
      <LayoutGroup>
        <m.div layout className={filters.view === "grid" ? "pgrid three" : "rows"}>
          {/* `initial={false}`: the cards the server painted are not hidden and shown again. */}
          <AnimatePresence mode="popLayout" initial={false}>
            {items}
          </AnimatePresence>
        </m.div>
      </LayoutGroup>
      {!list.length && !text.pending && (
        <Empty
          icon="search"
          title={filters.q ? `Nothing matches “${filters.q}”` : "No project fits these filters"}
          note="Try a technology, like Python or FastAPI, or loosen a filter."
          action={
            <button type="button" className="btn ghost sm" onClick={clear}>
              <Icon name="x" />
              Clear search and filters
            </button>
          }
        />
      )}
      <div style={{ display: "grid", justifyItems: "center", gap: 12, marginTop: 40 }}>
        {list.length > shown && (
          <button type="button" className="btn ghost" onClick={() => setShown(shown + BATCH)}>
            <Icon name="plus" />
            Show 12 more
          </button>
        )}
        {list.length > 0 && (
          <span className="mono mute" aria-live="polite">
            Showing {visible.length} of {list.length}
          </span>
        )}
      </div>
    </>
  );
}
