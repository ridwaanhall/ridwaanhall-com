import { findBySlug, getProjects } from "@/lib/data/content";
import { OG_SIZE } from "@/lib/og/card";
import { itemImage } from "@/lib/og/item";

/**
 * Share image for one entry, from the cached `getProjects` read the page uses (so a
 * draft has none): its cover if it has one, else the text card. Unknown slug:
 * the generic card. `twitter-image.tsx` beside it re-exports this, because
 * the docs do not say an opengraph-image file also sets twitter:image.
 */
export const alt = "A project by Ridwan Halim";
export const size = OG_SIZE;
export const contentType = "image/jpeg";

/** The published projects only, from the page's own read, so each share image is prerendered rather than drawn per request. */
export async function generateStaticParams() {
  return (await getProjects()).map(({ slug }) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = findBySlug(await getProjects(), slug);
  return itemImage(item && { title: item.title, lead: item.headline, cover: item.image_url });
}
