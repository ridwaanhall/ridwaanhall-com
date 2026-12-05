import { ScreenHeadSkeleton, SkeletonBar } from "@/components/skeleton";

/**
 * A changelist, while it loads.
 *
 * The table is held at ten rows: enough that the filter bar and the header do
 * not sit alone above white space, and short enough that a model with three
 * records does not collapse by half a screen when it arrives.
 *
 * The toolbar is drawn as loose pills over the table's opening rule, as the
 * real one is. That distinction is exactly the drift this repository keeps
 * catching: a skeleton that is the right height and the wrong furniture still
 * makes the page appear to rebuild itself, because a box it drew and the page
 * does not -- or the reverse -- is a frame appearing or vanishing around
 * things already on screen.
 *
 * A singleton model renders its record form here instead of a table, which
 * this cannot know yet. The table is the far commoner case and the one worth
 * matching.
 *
 * `heading` is false where the page has already drawn one. A section's tab
 * page renders its heading and its strip immediately and streams only the
 * list, so the bars for a title that is already on screen would be a second
 * title arriving under the first.
 */
export function ChangelistSkeleton({ heading = true }: { heading?: boolean }) {
  return (
    <div className="skeleton-pulse" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div className="space-y-8" aria-hidden="true">
        {heading && <ScreenHeadSkeleton />}

        <div>
          {/* The toolbar's own shape: a 34px search box, a filter or two, the
              count and Add pushed to the right. */}
          <div className="admin-tbar">
            <SkeletonBar className="h-[34px] w-56 rounded-lg sm:w-72" />
            <SkeletonBar className="h-[34px] w-20 rounded-lg" />
            <SkeletonBar className="h-[34px] w-32 rounded-lg" />
            <SkeletonBar className="ml-auto h-[34px] w-20 rounded-lg" />
          </div>

          {/* A table from tablet up, ruled rows of the same height. On a phone
              the real list is cards, which are taller than a table row. */}
          <div className="hidden border-t border-zinc-800 md:block">
            <div className="flex h-[40px] items-center border-b border-zinc-800">
              <SkeletonBar className="h-3.5 w-full max-w-2xl" />
            </div>
            {Array.from({ length: 10 }, (_, row) => (
              <div key={row} className="flex h-[42px] items-center border-b border-zinc-800">
                <SkeletonBar className="h-3.5 w-full" />
              </div>
            ))}
          </div>
          <div className="border-t border-zinc-800 md:hidden">
            {Array.from({ length: 6 }, (_, row) => (
              <div key={row} className="flex h-[76px] flex-col justify-center gap-2 border-b border-zinc-800">
                <SkeletonBar className="h-4 w-48 max-w-full" />
                <SkeletonBar className="h-4 w-32" />
              </div>
            ))}
          </div>

          <div className="mt-4 flex h-7 items-center justify-between">
            <SkeletonBar className="h-4 w-28" />
            <SkeletonBar className="h-7 w-40 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}
