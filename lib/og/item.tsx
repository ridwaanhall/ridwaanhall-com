import { cacheLife } from "next/cache";
import sharp from "sharp";

import { getAboutData } from "@/lib/data/about";
import { card, OG_SIZE } from "@/lib/og/card";
import { WSRV_ORIGIN } from "@/lib/site/image-service";

/**
 * The share image for a post or project: its own cover when it has one, the
 * text card otherwise. Images named in `generateMetadata` outrank a file-based
 * one, so the detail pages name none and the cover is drawn here, cropped to
 * the card's size.
 *
 * Every answer here is a JPEG, because the route declares one content type for
 * all its items. A cover is sent as the bytes wsrv.nl returns: redrawing it
 * would make it a PNG several times the weight, which some apps will not
 * preview.
 *
 * Satori cannot decode WebP, which covers often are, so the cover goes through
 * wsrv.nl (already an allowed image host) as a 1200x630 JPEG and is inlined as
 * bytes. Any failure falls back to the text card rather than a broken image.
 *
 * The fetch is its own `"use cache"` scope so the lifetime can depend on the
 * outcome: a route's revalidation is the shortest `cacheLife` read inside it
 * (`revalidate` and the route segment config are gone under Cache Components,
 * and an ImageResponse is not cacheable itself). A cover is stable, so a hit
 * keeps `max`; a miss -- wsrv.nl down or slow -- is retried after 15 minutes
 * instead of pinning the text card until the content tag moves. `expire` stays
 * at an hour, above the five-minute floor under which a scope leaves the
 * prerender.
 */
async function coverData(src: string): Promise<string | null> {
  "use cache";
  try {
    const url = `${WSRV_ORIGIN}/?url=${encodeURIComponent(src)}&w=${OG_SIZE.width}&h=${OG_SIZE.height}&fit=cover&output=jpg&q=85`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (res.ok && res.headers.get("content-type")?.startsWith("image/jpeg")) {
      cacheLife("max");
      return Buffer.from(await res.arrayBuffer()).toString("base64");
    }
  } catch {
    // fall through to the short-lived miss
  }
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  return null;
}

const jpeg = (base64: string) =>
  new Response(new Uint8Array(Buffer.from(base64, "base64")), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=0, must-revalidate" } });

/**
 * The text card as a JPEG, base64. Rendering it and re-encoding it are
 * asynchronous work, and outside a `"use cache"` scope that takes the route out
 * of the prerender, so every share would redraw it. The title and lead are the
 * key, so an edit makes a new entry, and the profile read in the footer passes
 * its tags up to this one. `days` is the lifetime of the reads around it.
 */
async function textCardData(text: Parameters<typeof card>[0]): Promise<string> {
  "use cache";
  cacheLife("days");
  const png = Buffer.from(await (await card(text)).arrayBuffer());
  return (await sharp(png).jpeg({ quality: 90 }).toBuffer()).toString("base64");
}

export async function itemImage(item: { title: string; lead: string; cover?: string } | undefined) {
  if (!item) {
    const about = await getAboutData();
    return jpeg(await textCardData({ title: about?.name ?? "Ridwan Halim", lead: about?.role }));
  }
  const data = item.cover ? await coverData(item.cover) : null;
  return jpeg(data ?? (await textCardData({ title: item.title, lead: item.lead })));
}
