import { FilterBarSkeleton, HeadSkeleton, PageSkeleton, RowSkeleton } from "@/components/foothill/skeleton";

/** Writing while it loads: heading, the three picked posts as rows, the first rows. */
export default function Loading() {
  return (
    <PageSkeleton>
      <HeadSkeleton facts={4} />
      <section className="wrap sec" style={{ borderTop: 0, paddingTop: 0 }}>
        {Array.from({ length: 3 }, (_, i) => (
          <RowSkeleton key={i} />
        ))}
      </section>
      <section className="wrap" style={{ paddingBottom: 72 }}>
        <FilterBarSkeleton sort={320} view={108} />
        {Array.from({ length: 5 }, (_, i) => (
          <RowSkeleton key={i} />
        ))}
      </section>
    </PageSkeleton>
  );
}
