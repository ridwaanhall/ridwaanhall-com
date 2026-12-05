import { getBlogs } from "@/lib/data/content";
import { renderFeed } from "@/lib/seo/feed";
import { AUTHOR, SITE_URL } from "@/lib/seo/config";

/**
 * `/feed.xml`: RSS 2.0 of the published posts, newest first, from the same
 * cached read as the blog pages (`getBlogs`, tagged `blog`), so a draft is
 * absent and an edit reaches it through the same expiry. Placed like the
 * sitemap documents. No `s-maxage`: `updateTag` cannot reach the edge.
 */
export async function GET() {
  const posts = await getBlogs();
  const xml = renderFeed(
    {
      title: `${AUTHOR}: Writing`,
      description: "Notes on building APIs and models, and guides I wished existed.",
      link: `${SITE_URL}/blog`,
      self: `${SITE_URL}/feed.xml`,
    },
    posts.map((post) => ({
      title: post.title,
      url: `${SITE_URL}/blog/${post.slug}`,
      description: post.description,
      published: post.created_at,
      tags: post.tags.map(String),
    })),
  );
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
