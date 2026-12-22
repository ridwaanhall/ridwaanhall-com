"use client";

import { AnimatePresence, LayoutGroup, m } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { PostCard, PostRow } from "@/components/foothill/cards";
import { Chips, Seg } from "@/components/foothill/controls";
import { FilterBar, FilterGroup, type ActiveFilter } from "@/components/foothill/filter-bar";
import { Icon } from "@/components/foothill/icons";
import type { PostView } from "@/components/foothill/rows";
import { Empty } from "@/components/foothill/ui";
import { useTextMatches } from "@/components/foothill/use-text-matches";
import { resolveCategoryParam } from "@/lib/site/category-param";
import { DEFAULT_WRITING_FILTERS, searchToWritingFilters, sortPosts, writingFiltersToSearch, type WritingFilters } from "@/lib/site/writing-filters";

// `filters.topic` is a category slug; a link carrying the old label is mapped to it.
const withTopicSlug = (filters: WritingFilters, posts: PostView[]): WritingFilters =>
  filters.topic
    ? { ...filters, topic: resolveCategoryParam(filters.topic, posts.map((post) => ({ slug: post.categorySlug, label: post.category }))) }
    : filters;

const matches = (post: PostView, q: string) =>
  [post.title, post.summary, post.category, ...post.tags].join(" ").toLowerCase().includes(q.toLowerCase());

/**
 * The index with the address applied. Reading the address is what makes a page
 * dynamic, so the page prerenders `WritingList` with no filters as the
 * fallback of the boundary around this, and a crawler is sent every row.
 */
export function WritingIndex({ posts }: { posts: PostView[] }) {
  return <WritingList posts={posts} params={useSearchParams()} />;
}

/** The unfiltered index: what the page prerenders while the address is unread. */
export function WritingUnfiltered({ posts }: { posts: PostView[] }) {
  return <WritingList posts={posts} params={new URLSearchParams()} />;
}

/**
 * Every post, with a search, a filter by topic, four orders and two layouts.
 *
 * The filters are written to the address as they change (with
 * `history.replaceState`, so back still means the page before) and read from
 * it on arrival, so a filtered list is a link. A search matches title,
 * summary, topic and tags at once, and adds the posts whose full text the
 * server finds it in.
 */
export function WritingList({ posts, params }: { posts: PostView[]; params: URLSearchParams }) {
  const [filters, setFilters] = useState(() => withTopicSlug(searchToWritingFilters(params), posts));
  // Next keeps a visited route mounted in a hidden Activity, so a link to
  // /blog?q=X re-shows this instance with its old state, and the replaceState
  // effect below then rewrote the address back, erasing the query. So the
  // address is read again whenever it is not the one last seen.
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
      setFilters(withTopicSlug(searchToWritingFilters(params), posts));
    }
  }
  const set = (patch: Partial<WritingFilters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setWrote((list) => [...list.filter((entry) => entry !== writingFiltersToSearch(next).slice(1)), writingFiltersToSearch(next).slice(1)].slice(-8));
  };

  useEffect(() => {
    const next = `${window.location.pathname}${writingFiltersToSearch(filters)}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next);
  }, [filters]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    const labels = new Map<string, string>();
    posts.forEach((post) => {
      // An uncategorised post counts under All; a "" chip would share All's key.
      if (!post.categorySlug) return;
      counts.set(post.categorySlug, (counts.get(post.categorySlug) ?? 0) + 1);
      labels.set(post.categorySlug, post.category);
    });
    return [...counts.entries()].map(([slug, count]) => [slug, labels.get(slug) ?? slug, count] as [string, string, number]);
  }, [posts]);

  const text = useTextMatches("/api/blog", filters.q);

  const rows = sortPosts(
    posts.filter(
      (post) =>
        (!filters.topic || post.categorySlug === filters.topic) &&
        (!filters.q || matches(post, filters.q) || text.slugs.has(post.slug)),
    ),
    filters.sort,
  );
  const clear = () => setFilters({ ...DEFAULT_WRITING_FILTERS, sort: filters.sort, view: filters.view });
  const active: ActiveFilter[] = filters.topic ? [{ key: "topic", label: `Topic: ${categories.find(([slug]) => slug === filters.topic)?.[1] ?? filters.topic}`, onRemove: () => set({ topic: "" }) }] : [];

  // The index groups by year when it is ordered by date, so a long list has landmarks.
  const byDate = filters.sort === "new" || filters.sort === "old";
  const items: React.ReactNode[] = [];
  let lastYear: number | undefined;
  for (const post of rows) {
    const year = post.time ? new Date(post.time).getUTCFullYear() : undefined;
    if (filters.view === "rows" && byDate && year !== lastYear) {
      lastYear = year;
      items.push(
        <m.div layout key={`y${year}`} className="yr mono mute" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          {year ?? "Undated"}
        </m.div>,
      );
    }
    items.push(
      filters.view === "grid" ? (
        <m.div
          layout
          key={post.slug}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.3 }}
        >
          <PostCard post={post} />
        </m.div>
      ) : (
        <m.div layout key={post.slug} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <PostRow post={post} note={`${post.category} · ${post.views.toLocaleString("en-US")} views`} />
        </m.div>
      ),
    );
  }

  return (
    <>
      <FilterBar
        active={active}
        onClear={() => set({ topic: "" })}
        search={
          <form role="search" className="field" action="/blog" onSubmit={(event) => event.preventDefault()}>
            <Icon name="search" />
            <input
              name="q"
              type="search"
              placeholder="Search titles, tags and topics"
              value={filters.q}
              onChange={(event) => set({ q: event.target.value })}
              aria-label="Search posts"
            />
          </form>
        }
        sort={
          <Seg
            id="writing-sort"
            label="Sort"
            value={filters.sort}
            onChange={(sort) => set({ sort })}
            items={[
              ["new", "Newest"],
              ["old", "Oldest"],
              ["az", "A to Z"],
              ["read", "Most read"],
            ]}
          />
        }
        view={
          <Seg
            id="writing-view"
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
        <FilterGroup label="Topic">
          <Chips
            id="cat"
            label="Topic"
            value={filters.topic}
            onChange={(topic) => set({ topic })}
            items={[["", "All", posts.length], ...categories]}
          />
        </FilterGroup>
      </FilterBar>
      <LayoutGroup>
        <m.div layout className={filters.view === "grid" ? "pgrid three" : "rows"}>
          <AnimatePresence mode="popLayout" initial={false}>
            {items}
          </AnimatePresence>
        </m.div>
      </LayoutGroup>
      {!rows.length && !text.pending && (
        <div style={{ marginTop: 16 }}>
          <Empty
            icon="search"
            title={filters.q ? `No post matches “${filters.q}”` : "No post in this topic"}
            note="Try a shorter word, or a topic like Python."
            action={
              <button type="button" className="btn ghost sm" onClick={clear}>
                <Icon name="x" />
                Clear search and filter
              </button>
            }
          />
        </div>
      )}
    </>
  );
}
