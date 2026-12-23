import { getLegalDocument } from "@/lib/data/legal";
import { card } from "@/lib/og/card";

/** A legal document's card: the heading and summary its page shows, from the same cached read. */
export async function legalCard(slug: string) {
  const document = await getLegalDocument(slug);
  return card({ title: document?.title ?? "ridwaanhall.com", lead: document?.summary || undefined });
}
