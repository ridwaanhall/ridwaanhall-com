import { cacheLife } from "next/cache";
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { getAboutData } from "@/lib/data/about";
import { titleSize } from "@/lib/og/title-size";

/**
 * The sharing card: 1200 by 630, in the site's own faces and greys.
 *
 * One layout for every kind of page, so a link pasted into X, WhatsApp,
 * LinkedIn or Slack looks like the site it leads to: the address top left,
 * the page's title large, its lead under it in grey, the name and role at the
 * foot, both from the profile. Black and white and the greys between, as the
 * site is. A project or a post with a cover shows that instead (`./item.tsx`).
 *
 * The faces are read from files in `node_modules`, which `ImageResponse`
 * needs as bytes -- `next/font` produces CSS, not a file it can take. The read
 * sits in a `"use cache"` scope because an uncached file read ends a route's
 * prerender, which made every share image a per-request function call. The
 * files change only with a deploy, hence `max`. Base64, so the entry is a
 * plain string.
 */
async function fontBase64(pkg: string, file: string): Promise<string> {
  "use cache";
  cacheLife("max");
  return (await readFile(join(process.cwd(), "node_modules/@fontsource", pkg, "files", file))).toString("base64");
}

const font = async (pkg: string, file: string) => Buffer.from(await fontBase64(pkg, file), "base64");

export const OG_SIZE = { width: 1200, height: 630 };

export async function card({ title, lead }: { title: string; lead?: string }) {
  const [display, text, about] = await Promise.all([font("funnel-display", "funnel-display-latin-500-normal.woff"), font("geist", "geist-latin-400-normal.woff"), getAboutData()]);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#000000",
          color: "#f4f4f4",
          padding: "64px 72px",
          fontFamily: "Geist",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, color: "#8f8f8f" }}>
          <span style={{ fontFamily: "Funnel Display", fontSize: 30, color: "#f4f4f4" }}>ridwaanhall</span>
          <span>ridwaanhall.com</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontFamily: "Funnel Display", display: "block", lineClamp: 3, fontSize: titleSize(title.length), lineHeight: 0.98, letterSpacing: -4, maxWidth: 1000 }}>{title}</div>
          {lead && <div style={{ display: "block", lineClamp: 2, marginTop: 32, fontSize: 32, lineHeight: 1.35, color: "#8f8f8f", maxWidth: 1000 }}>{lead}</div>}
        </div>
        <div style={{ display: "flex", borderTop: "1px solid #333333", paddingTop: 22, fontSize: 24, color: "#8f8f8f" }}>
          {about ? `${about.name}, ${about.role}` : "Ridwan Halim"}
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Funnel Display", data: display, style: "normal", weight: 500 },
        { name: "Geist", data: text, style: "normal", weight: 400 },
      ],
    },
  );
}
