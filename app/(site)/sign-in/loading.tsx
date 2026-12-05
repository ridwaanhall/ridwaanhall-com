import { Bar, PageSkeleton } from "@/components/foothill/skeleton";

/** Sign in while it loads: the title and its line, and the panel with its two buttons. */
export default function Loading() {
  return (
    <PageSkeleton>
      <section className="wrap sign-in">
        <div style={{ display: "grid", gap: 16 }}>
          <Bar w="60%" h="clamp(44px, 6vw, 84px)" />
          <Bar w="80%" h={18} />
        </div>
        <div className="panel sign-card">
          <Bar w="100%" h={34} r="var(--fh-r-m)" />
          <Bar w="100%" h={34} r="var(--fh-r-m)" />
          <Bar w="85%" h={14} />
        </div>
      </section>
    </PageSkeleton>
  );
}
