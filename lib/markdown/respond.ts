import "server-only";

import { SITE_URL } from "@/lib/seo/config";

/**
 * Browsers and Cloudflare revalidate on every request: `s-maxage` would be
 * honoured by Cloudflare, which `updateTag` cannot purge, so it is never sent.
 */
const CACHE = "public, max-age=0, must-revalidate";

/**
 * For the twins, which stay dynamic (they vary on `Accept` through the proxy
 * rewrite). `Vercel-CDN-Cache-Control` is read only by Vercel's own CDN and
 * stripped before the response leaves, so it holds a copy there without
 * Cloudflare keeping one. Every uncached request is function-to-CDN transfer
 * against the host's quota, so a twin may be up to five minutes behind an
 * admin edit, and a day more is served stale while it rebuilds, in exchange
 * for staying under that quota. Only an explicit `.md` address gets it: a page
 * asked for with `Accept: text/markdown` shares its URL with the HTML, so that
 * response (`negotiated`) and any error are `no-store` at the CDN.
 */
const VERCEL_CDN = "max-age=300, stale-while-revalidate=86400";

/**
 * How a Markdown response is sent.
 *
 * `noindex` and a canonical `Link` to the page: the twin is a copy for
 * readers that want text, and a search engine should keep ranking the page.
 * `Vary: Accept` because the page's own address also answers with Markdown to
 * `Accept: text/markdown`, and a cache that stored one format would otherwise
 * serve it to everybody.
 */
export function markdown(body: string, canonical?: string, status = 200, negotiated = false): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": CACHE,
      "Vercel-CDN-Cache-Control": status === 200 && !negotiated ? VERCEL_CDN : "no-store",
      Vary: "Accept",
      "X-Robots-Tag": "noindex",
      ...(canonical ? { Link: `<${SITE_URL}${canonical}>; rel="canonical"` } : {}),
    },
  });
}

export function plain(body: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": CACHE,
    },
  });
}

export const missing = () => markdown("# Not found\n\nThere is no Markdown for that address. See [llms.txt](/llms.txt).\n", undefined, 404);
