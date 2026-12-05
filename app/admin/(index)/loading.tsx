import { SkeletonBar } from "@/components/skeleton";

/**
 * The admin index, while it loads.
 *
 * These are the admin's most-earned skeletons: every route under `/admin` sets
 * `instant = false`, so each navigation is a real round trip rather than a
 * cached shell, and a skeleton is what the reader looks at every single time.
 *
 * **Which is why `(index)` matters more here than anywhere else on the site.**
 * A segment's loading module covers that segment's child slots, so at
 * `app/admin/` this file was the fallback for every changelist and every
 * record form -- and with nothing prerendered, that slow path was the only
 * path, so a click on any model drew the index's groups of cards before the
 * screen it was actually opening. The group takes it out of their way.
 * `scripts/check-skeleton-scope.mjs` keeps it out.
 *
 * **It names nothing.** Not a group, not a model, not a count that could be
 * read as one -- the same rule `record-skeleton.tsx` records, and for the same
 * reason: a skeleton is drawn before anything is known about who is asking, and
 * `check-admin.mjs` treats the model index as something an anonymous reader
 * must not receive. The shape is copied from the page; the words are not.
 *
 * The row counts are the first three groups' real sizes, so the first screen
 * is filled to roughly the height the page arrives at rather than collapsing
 * by half of it.
 *
 * No page frame of its own -- the admin has its own chrome and its own
 * gutters, which `AdminMain` supplies.
 */
export default function Loading() {
  return (
    <div className="skeleton-pulse" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">
        <div className="admin-head">
          <div>
            <SkeletonBar className="h-10 w-48" />
            <SkeletonBar className="mt-3 h-4 w-72 max-w-full" />
          </div>
        </div>

        <div className="admin-kpis">
          {[0, 1, 2, 3].map((kpi) => (
            <div className="admin-kpi" key={kpi}>
              <SkeletonBar className="h-4 w-16" />
              <SkeletonBar className="my-1 h-7 w-12" />
              <SkeletonBar className="h-4 w-24" />
            </div>
          ))}
        </div>

        <div className="admin-two">
          {[0, 1].map((column) => (
            <div className="admin-sec" key={column}>
              <SkeletonBar className="mb-3 h-6 w-48" />
              {[0, 1, 2, 3].map((row) => (
                <div className="admin-list-row" key={row}>
                  <div className="admin-list-main">
                    <SkeletonBar className="h-[18px] w-40" />
                    <SkeletonBar className="mt-2 h-4 w-56 max-w-full" />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="admin-sec">
          <SkeletonBar className="mb-3 h-6 w-32" />
          <div className="admin-areas">
            {[4, 5, 3, 3, 3, 2].map((rows, column) => (
              <div className="admin-areas-col" key={column}>
                <SkeletonBar className="mb-2 h-3 w-20" />
                {Array.from({ length: rows }, (_, row) => (
                  <SkeletonBar className="my-2 h-4 w-3/4" key={row} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
