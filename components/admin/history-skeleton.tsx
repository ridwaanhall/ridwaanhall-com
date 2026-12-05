import { ScreenHeadSkeleton, SkeletonBar } from "@/components/skeleton";

/**
 * One change's detail page, while it loads: the breadcrumb, the head with its
 * meta line, and the before/after table under its section title.
 *
 * Its own rather than `RecordSkeleton`, because the page is a three-column
 * table between rules, not a column of label/control rows. Five rows, which is
 * what a typical edit records. A `<div>`, never a `<main>`.
 */
export function HistorySkeleton() {
  return (
    <div className="skeleton-pulse" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div className="space-y-8" aria-hidden="true">
        <SkeletonBar className="h-3 w-28" />
        <ScreenHeadSkeleton lead={false} meta />

        <div>
          <div className="mb-3 flex items-center justify-between">
            <SkeletonBar className="h-6 w-24" />
            <SkeletonBar className="h-7 w-24 rounded-lg" />
          </div>
          <div className="border-y border-zinc-800">
            <div className="border-b border-zinc-800 px-3 py-2.5">
              <SkeletonBar className="h-3 w-full max-w-md" />
            </div>
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="grid grid-cols-3 gap-6 border-t border-zinc-800/70 px-3 py-3 first:border-t-0">
                <SkeletonBar className="h-3.5 w-24" />
                <SkeletonBar className="h-3.5 w-full" />
                <SkeletonBar className="h-3.5 w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
