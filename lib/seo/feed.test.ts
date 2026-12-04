import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { escapeXml, renderFeed } from "./feed";

const channel = { title: "T", description: "D", link: "https://x.test", self: "https://x.test/feed.xml" };

describe("escapeXml", () => {
  it("escapes the five predefined entities, ampersand first", () => {
    assert.equal(escapeXml(`a & b < c > "d" 'e' &amp;`), "a &amp; b &lt; c &gt; &quot;d&quot; &apos;e&apos; &amp;amp;");
  });
  it("drops characters XML 1.0 forbids", () => {
    assert.equal(escapeXml("a\u0000b\u0008c\ud800d\u001fe"), "abcde");
  });
  it("keeps tab, newline, and astral characters", () => {
    assert.equal(escapeXml("a\tb\nc\u{1F600}"), "a\tb\nc\u{1F600}");
  });
});

describe("renderFeed", () => {
  const item = { title: "Tom & <Jerry>", url: "https://x.test/blog/a?b=1&c=2", description: "d", published: new Date("2026-01-02T03:04:05Z"), tags: ["a&b"] };
  it("declares RSS 2.0 and escapes every interpolated value", () => {
    const xml = renderFeed(channel, [item]);
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.ok(xml.includes('<rss version="2.0"'));
    assert.ok(xml.includes("<title>Tom &amp; &lt;Jerry&gt;</title>"));
    assert.ok(xml.includes("<link>https://x.test/blog/a?b=1&amp;c=2</link>"));
    assert.ok(xml.includes("<category>a&amp;b</category>"));
    assert.ok(xml.includes("<pubDate>Fri, 02 Jan 2026 03:04:05 GMT</pubDate>"));
    assert.ok(xml.trimEnd().endsWith("</rss>"));
  });
  it("renders an empty channel without lastBuildDate", () => {
    const xml = renderFeed(channel, []);
    assert.ok(!xml.includes("lastBuildDate"));
    assert.ok(!xml.includes("<item>"));
  });
});
