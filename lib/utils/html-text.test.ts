import assert from "node:assert/strict";
import { test } from "node:test";
import { htmlToText } from "../markdown/html";
import { outlineHtml } from "./outline";
import { decodeEntities, stripTags } from "./html-text";

test("stripTags removes nested and reassembled tags", () => {
  assert.equal(stripTags("<b>a <i>b</i></b>"), "a b");
  assert.equal(stripTags("<<b>script>x"), "script>x");
});

test("htmlToText output is pinned, including &#x27;", () => {
  assert.equal(htmlToText("<p>Tom &amp; <em>Jerry&#39;s</em>&nbsp;it&#x27;s &lt;ok&gt; &quot;q&quot; &copy;</p>"), `Tom & Jerry's it's <ok> "q" &copy;`);
});

test("outline labels are pinned, and &#x27; stays undecoded there", () => {
  const { headings } = outlineHtml("<h2>A &amp; <em>B</em> &#39;x&#39; &#x27;y&#x27;</h2><h3>&lt;t&gt;&nbsp;&quot;q&quot;</h3>");
  assert.deepEqual(headings.map((h) => h.label), ["A & B 'x' &#x27;y&#x27;", '<t> "q"']);
});

test("decodeEntities skip list", () => {
  assert.equal(decodeEntities("&#x27;&#39;", ["&#x27;"]), "&#x27;'");
});
