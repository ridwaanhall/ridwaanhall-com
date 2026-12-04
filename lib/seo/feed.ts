/**
 * The RSS 2.0 feed document, pure so it is tested offline.
 *
 * Only the posts `getBlogs` returns reach it, so a draft is absent without a
 * check here. The route supplies the rows; this turns them into text.
 */

export type FeedItem = { title: string; url: string; description: string; published: Date; tags: string[] };
export type FeedChannel = { title: string; description: string; link: string; self: string; language?: string };

/**
 * Escape text for an XML body or attribute. Characters XML 1.0 forbids outright
 * (most control characters, lone surrogates) are dropped: escaping cannot make
 * them legal, and one in a post title would make the whole feed unparseable.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function renderFeed(channel: FeedChannel, items: FeedItem[]): string {
  const newest = items.reduce<Date | null>((max, item) => (!max || item.published > max ? item.published : max), null);
  const body = items
    .map(
      (item) =>
        "<item>" +
        `<title>${escapeXml(item.title)}</title>` +
        `<link>${escapeXml(item.url)}</link>` +
        `<guid isPermaLink="true">${escapeXml(item.url)}</guid>` +
        `<pubDate>${item.published.toUTCString()}</pubDate>` +
        `<description>${escapeXml(item.description)}</description>` +
        item.tags.map((tag) => `<category>${escapeXml(tag)}</category>`).join("") +
        "</item>",
    )
    .join("\n");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n' +
    `<title>${escapeXml(channel.title)}</title>\n` +
    `<link>${escapeXml(channel.link)}</link>\n` +
    `<description>${escapeXml(channel.description)}</description>\n` +
    `<language>${escapeXml(channel.language ?? "en")}</language>\n` +
    (newest ? `<lastBuildDate>${newest.toUTCString()}</lastBuildDate>\n` : "") +
    `<atom:link href="${escapeXml(channel.self)}" rel="self" type="application/rss+xml"/>\n` +
    `${body}\n</channel>\n</rss>`
  );
}
