import { Comments } from "@/components/foothill/comments";
import { Bar, InlineSkeleton } from "@/components/foothill/skeleton";
import type { CommentTargetLabel } from "@/lib/data/comment-shapes";
import { getCommentSection } from "@/lib/data/comments";

/**
 * The comment section, resolved for one target.
 *
 * A server component that reads only the cached section, so the blog and
 * project detail pages stay static. Who is reading, and so who may post or
 * delete, is settled in the browser by `Comments` from `/api/viewer`; the
 * actions re-check every permission, so what the markup offers is a hint.
 *
 * The caller wraps this in `<Suspense>` for the cached read's own wait.
 */
export async function CommentSectionFor({
  label,
  targetId,
  slug,
}: {
  label: CommentTargetLabel;
  targetId: string;
  /** The detail page's slug, so an action knows what to revalidate. */
  slug: string;
}) {
  const section = await getCommentSection({ label, targetId });
  return <Comments section={section} slug={slug} />;
}

/** Holds the section's height while it streams, so the page does not jump. */
export function CommentSectionSkeleton() {
  return (
    <InlineSkeleton label="Loading comments">
      <div style={{ display: "grid", gap: 12 }}>
        <Bar w={200} h={36} />
        <Bar w={220} h={14} />
        <div style={{ maxWidth: 760, marginTop: 20 }}>
          <Bar w="100%" h={72} r="var(--fh-r-m)" />
        </div>
      </div>
    </InlineSkeleton>
  );
}
