import { ImageResponse } from "next/og";

import { card, OG_SIZE } from "@/lib/og/card";
import { WSRV_ORIGIN } from "@/lib/site/image-service";

/**
 * The share image for a post or project: its own cover when it has one, the
 * text card otherwise. A file-based image outranks `generateMetadata`, so the
 * cover has to be drawn here or it would be lost from shares.
 *
 * Satori cannot decode WebP, which covers often are, so the cover goes through
 * wsrv.nl (already an allowed image host) as a 1200x630 JPEG and is inlined as
 * bytes. Any failure falls back to the text card rather than a broken image.
 */
async function coverData(src: string): Promise<string | null> {
  try {
    const url = `${WSRV_ORIGIN}/?url=${encodeURIComponent(src)}&w=${OG_SIZE.width}&h=${OG_SIZE.height}&fit=cover&output=jpg&q=85`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) return null;
    return `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function itemImage(item: { title: string; lead: string; cover?: string } | undefined) {
  if (!item) return card({ title: "Ridwan Halim", lead: "Full stack developer and AI/ML engineer" });
  const data = item.cover ? await coverData(item.cover) : null;
  if (!data) return card({ title: item.title, lead: item.lead });
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element -- ImageResponse, not a page
    <img src={data} alt={item.title} width={OG_SIZE.width} height={OG_SIZE.height} style={{ width: "100%", height: "100%", objectFit: "cover" }} />,
    OG_SIZE,
  );
}
