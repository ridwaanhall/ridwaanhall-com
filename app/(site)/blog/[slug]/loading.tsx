import { Bar, LinesSkeleton, PageSkeleton } from "@/components/foothill/skeleton";

/**
 * A post while it loads, in the shape the page settles into: the rail of
 * facts beside the text on a wide screen, one column of head, cover and first
 * lines below it.
 */
export default function Loading() {
  return (
    <PageSkeleton>
      <div className="wrap bd">
        <aside className="bd-rail" style={{ overflow: "visible" }}>
          <Bar w={96} h={16} />
          <Bar w={72} h={22} r="var(--fh-r-s)" />
          <div style={{ display: "grid", gap: 20 }}>
            {Array.from({ length: 4 }, (_, i) => (
              <Bar key={i} h={16} />
            ))}
          </div>
          <div style={{ display: "grid", gap: 14 }}>
            <Bar w={90} h={12} />
            <Bar w="85%" h={14} />
            <Bar w="70%" h={14} />
            <Bar w="78%" h={14} />
          </div>
          <div style={{ display: "grid", gap: 12 }}>
            <Bar w={48} h={12} />
            <div style={{ display: "flex", gap: 8 }}>
              {Array.from({ length: 4 }, (_, i) => (
                <Bar key={i} w={36} h={36} r="var(--fh-r-m)" />
              ))}
            </div>
          </div>
        </aside>
        <div className="bd-main">
          <div style={{ display: "grid", gap: 12 }}>
            <Bar w={140} h={16} style={{ marginBottom: 6 }} />
            <Bar w="90%" h="clamp(36px, 5vw, 52px)" />
            <Bar w="60%" h="clamp(36px, 5vw, 52px)" />
            <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
              <Bar w="92%" h={16} />
              <Bar w="58%" h={16} />
            </div>
          </div>
          <div className="bd-cover">
            <Bar w="100%" h="auto" r="var(--fh-r-img)" style={{ aspectRatio: "16 / 8" }} />
          </div>
          <div className="bd-body">
            <LinesSkeleton count={10} />
          </div>
        </div>
      </div>
    </PageSkeleton>
  );
}
