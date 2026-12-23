import { getAboutData } from "@/lib/data/about";
import { card } from "@/lib/og/card";
import { sentence } from "@/lib/utils/sentence";

/** The sharing card for this page, drawn by `lib/og/card.tsx`. */
export const alt = "Ridwan Halim";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const about = await getAboutData();
  const lead = about && [`${about.role}.`, sentence(about.short_description)].filter(Boolean).join(" ");
  return card({ title: about?.name ?? "Ridwan Halim", lead: lead ?? undefined });
}
