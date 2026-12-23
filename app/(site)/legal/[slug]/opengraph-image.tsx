import { getLegalDocuments } from "@/lib/data/legal";
import { legalCard } from "@/lib/og/legal";

/** The sharing card for one legal document, drawn by `lib/og/card.tsx`. */
export const alt = "A legal document on ridwaanhall.com";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The published documents, as the page lists them, so each card is prerendered. */
export async function generateStaticParams() {
  return (await getLegalDocuments()).map(({ slug }) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return legalCard(slug);
}
