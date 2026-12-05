import type { Route } from "next";
import Link from "next/link";

import { BackIcon } from "@/components/admin/admin-icons";
import { PILL_BUTTON, ROW_LINK } from "@/components/admin/control-classes";
import { ScreenHead } from "@/components/admin/screen-head";

/**
 * "That is not here", inside the admin rather than on the public 404 page.
 *
 * Rendered two ways, which is why it is a component and not just the body of
 * `app/admin/not-found.tsx`:
 *
 * - as that segment's `not-found.tsx`, for a URL the router itself rejects --
 *   an unbuilt screen, a key that is not in the registry. Those do get a real
 *   404 status.
 * - **returned normally** from inside the record route's `<Suspense>` boundary,
 *   for a row that does not exist. `notFound()` cannot be used there: once the
 *   shell is committed and the fallback is on screen, throwing it resolves the
 *   boundary to nothing at all, leaving an empty page. A missing record is
 *   ordinary content here, so it is rendered as content.
 */
export function NothingHere({
  message,
  backLabel = "Admin",
  backHref = "/admin" as Route,
}: {
  message: string;
  backLabel?: string;
  backHref?: Route;
}) {
  return (
    <div className="max-w-3xl space-y-4">
      <Link
        href={backHref}
        className={ROW_LINK}
      >
        <BackIcon height={14} width={14} />
        {backLabel}
      </Link>

      <ScreenHead title="Nothing here" lead={message} />
      <Link href={backHref} className={PILL_BUTTON}>
        <BackIcon height={13} width={13} />
        Back to {backLabel}
      </Link>
    </div>
  );
}

/**
 * A list with nothing in it, said in the list's own place.
 *
 * Drawn instead of the table and the phone's cards rather than as a row inside
 * the table, because the table is not drawn at all on a phone and an empty
 * state in it was empty there too. `title` is load-bearing as well as human:
 * `check-admin.mjs` reads "No blog posts match that." back out of the response
 * to prove a search that matches nothing said so.
 */
export function NothingMatches({
  title,
  hint,
  clearHref,
  addHref,
  addLabel,
}: {
  title: string;
  hint?: string;
  /** Where "Clear the filters" goes; omitted for a list that is simply empty. */
  clearHref?: Route;
  addHref?: Route;
  addLabel?: string;
}) {
  return (
    <div className="admin-nothing">
      <svg className="admin-i admin-nothing-i" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" />
      </svg>
      <p className="admin-t3">{title}</p>
      {hint && <p className="admin-meta admin-nothing-hint">{hint}</p>}
      {(clearHref || addHref) && (
        <div className="admin-nothing-actions">
          {clearHref && (
            <Link href={clearHref} className="admin-btn admin-btn-sm">
              Clear the filters
            </Link>
          )}
          {addHref && (
            <Link href={addHref} className="admin-btn admin-btn-sm admin-btn-solid">
              {addLabel ?? "Add"}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
