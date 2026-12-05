"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { publicUrlFor } from "@/lib/admin/public-url";

/**
 * "View on site", only where the screen has a public page.
 *
 * A client component because the screen is read from the path; the mapping is
 * `lib/admin/public-url.ts`, which answers `null` for screens with no public
 * counterpart so the bar shows nothing rather than a link that implies one.
 */
export function AdminViewSite() {
  const href = publicUrlFor(usePathname());
  if (!href) return null;

  return (
    <Link href={href as Route} className="admin-btn admin-btn-sm" title="Open the public site">
      <span className="admin-view-t">View on site</span>
      <svg className="admin-i" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
      </svg>
    </Link>
  );
}
