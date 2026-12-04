import { Bar, LinesSkeleton, PageSkeleton } from "@/components/foothill/skeleton";

/** A project while it loads: the head, the cover, the facts row and the story. */
export default function Loading() {
  return (
    <PageSkeleton>
      <section className="pd-head wrap">
        <Bar w={60} h={16} style={{ marginBottom: 18 }} />
        <div className="pd-head-row">
          <div className="pd-head-text" style={{ display: "grid", gap: 12 }}>
            <Bar w="60%" h="clamp(40px, 8vw, 84px)" />
            <Bar w="90%" h={18} style={{ marginTop: 14 }} />
            <Bar w="58%" h={18} />
          </div>
          <div className="pd-actions">
            <Bar w={150} h={34} r="var(--fh-r-m)" />
            <Bar w={140} h={34} r="var(--fh-r-m)" />
          </div>
        </div>
      </section>
      <section className="wrap pd-media">
        <Bar w="100%" h="auto" r="var(--fh-r-img)" style={{ aspectRatio: "16 / 10" }} />
      </section>
      <section className="wrap pd-facts-wrap">
        <div className="pd-facts" data-n="4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i}>
              <Bar w="38%" h={12} />
              <Bar w="70%" h={18} style={{ marginTop: 8 }} />
            </div>
          ))}
        </div>
      </section>
      <section className="wrap pd-story">
        <div className="pd-toc" />
        <div className="pd-main">
          <LinesSkeleton count={6} />
        </div>
      </section>
    </PageSkeleton>
  );
}
