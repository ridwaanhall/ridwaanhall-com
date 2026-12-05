/**
 * The top of every admin screen: its title, a line saying what it holds, and
 * whatever identifies the record, over a hairline.
 *
 * The public site's `PageHead` at the admin's scale, in the display face, and
 * the one definition of it where eight screens each wrote a title and a
 * paragraph of their own. Its classes live in `styles/admin-shell.css`, and
 * `ScreenHeadSkeleton` draws the same box.
 */
export function ScreenHead({
  title,
  lead,
  meta,
}: {
  title: React.ReactNode;
  lead?: React.ReactNode;
  /** A smaller line under the lead: a record's type and key, a count. */
  meta?: React.ReactNode;
}) {
  return (
    <header className="admin-screenhead">
      <h1 className="admin-t1">{title}</h1>
      {lead && <p className="admin-meta admin-lead">{lead}</p>}
      {meta && <div className="admin-screenhead-meta">{meta}</div>}
    </header>
  );
}

/** A database key shown under a title: selectable, quiet, never wrapped mid-word. */
export function KeyChip({ children }: { children: React.ReactNode }) {
  return <code className="fh-mono rounded-md bg-zinc-900 px-1.5 py-0.5 text-[12px] break-all text-zinc-500">{children}</code>;
}
