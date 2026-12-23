import { findBySlug, getBlogs } from "@/lib/data/content";
import { OG_SIZE } from "@/lib/og/card";
import { itemImage } from "@/lib/og/item";

/**
 * Share image for one entry, from the cached `getBlogs` read the page uses (so a
 * draft has none): its cover if it has one, else the text card. Unknown slug:
 * the generic card. `twitter-image.tsx` beside it re-exports this, because
 * the docs do not say an opengraph-image file also sets twitter:image.
 */
export const alt = "A post by Ridwan Halim";
export const size = OG_SIZE;
export const contentType = "image/jpeg";

/** The published posts only, from the page's own read, so each share image is prerendered rather than drawn per request. */
export async function generateStaticParams() {
  return (await getBlogs()).map(({ slug }) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = findBySlug(await getBlogs(), slug);
  return itemImage(item && { title: item.title, lead: item.description, cover: item.image_url });
}
