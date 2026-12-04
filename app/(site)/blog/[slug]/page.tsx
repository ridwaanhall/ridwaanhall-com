import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PostCard } from "@/components/foothill/cards";
import { CopyButton } from "@/components/foothill/controls";
import { Icon } from "@/components/foothill/icons";
import { MAIN } from "@/components/foothill/layout";
import { MarkdownChips } from "@/components/foothill/markdown";
import { PageMotion, Reveal } from "@/components/foothill/motion";
import { ArticleTools, PostBar, PostContents, ShareCopy } from "@/components/foothill/post";
import { postView } from "@/components/foothill/rows";
import { Button, Crumb, Heading, TextLink, Thumb } from "@/components/foothill/ui";
import { JsonLdScript } from "@/components/seo/json-ld";
import { CommentSectionFor, CommentSectionSkeleton } from "@/components/site/comments/mount";
import { RichText } from "@/components/site/rich-text";
import { ViewCounter } from "@/components/site/view-counter";
import { getAboutData } from "@/lib/data/about";
import { findBySlug, getBlogs } from "@/lib/data/content";
import { SITE_URL } from "@/lib/seo/config";
import { blogDetailSeo } from "@/lib/seo/data";
import { buildMetadata } from "@/lib/seo/metadata";
import { blogDetailSchemas } from "@/lib/seo/schemas-for-page";
import { outlineHtml } from "@/lib/utils/outline";
import { sanitizeRichText } from "@/lib/utils/sanitize";

export async function generateStaticParams() {
  const posts = await getBlogs();
  return posts.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [about, post] = await Promise.all([getAboutData(), getBlogs().then((posts) => findBySlug(posts, slug))]);
  if (!about || !post) return {};
  return buildMetadata(blogDetailSeo(post, about), about);
}

export default async function BlogDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [about, posts] = await Promise.all([getAboutData(), getBlogs()]);
  const post = findBySlug(posts, slug);
  if (!post || !about) notFound();

  const view = postView(post);
  // The posts either side of this one, as the projects carry theirs, so a
  // reader finishing one has somewhere to go besides the index. `getBlogs` is
  // newest first, so the one before in the list is the newer post.
  const at = posts.findIndex((entry) => entry.slug === post.slug);
  const newer = at > 0 ? postView(posts[at - 1]) : null;
  const older = at < posts.length - 1 ? postView(posts[at + 1]) : null;
  const url = `${SITE_URL}/blog/${post.slug}`;
  // Posts that share a tag with this one, most shared first, then the newest.
  const related = posts
    .filter((entry) => entry.slug !== post.slug)
    .map((entry, index) => ({ entry, shared: entry.tags.filter((tag) => post.tags.includes(tag)).length, index }))
    .sort((a, b) => b.shared - a.shared || a.index - b.index)
    .slice(0, 3)
    .map(({ entry }) => postView(entry));
  // The post's own sections, for the contents beside it. The top level the
  // body actually has (a post may use only the third level), listed when
  // there are at least two.
  const { headings } = outlineHtml(sanitizeRichText(post.content_html));
  const level = headings.some((heading) => heading.level === 2) ? 2 : 3;
  const contents = headings.filter((heading) => heading.level === level).map(({ id, label }) => ({ id, label }));
  const share = encodeURIComponent(url);
  const said = encodeURIComponent(post.title);
  const by = post.author || about.name;
  const views = post.views.toLocaleString("en-US");
  const facts: [string, string][] = [
    ["By", by],
    ["Published", view.date],
    ["Reading", `${view.minutes} min`],
    ["Views", views],
  ];

  return (
    <main className={MAIN}>
      <div className="fh-progress" aria-hidden="true" />
      <JsonLdScript schemas={blogDetailSchemas(about, post)} />
      <div>
        <div className="wrap bd">
          <aside className="bd-rail" aria-label="About this post">
            <Crumb href="/blog">Writing</Crumb>
            <span className="tag bd-cat">{view.category}</span>
            <dl className="bd-facts">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="bd-block">
              <span className="mono mute">Share</span>
              <div className="bd-icons">
                <ShareCopy url={url} />
                <a className="bd-ib" aria-label="Share on X" title="Share on X" href={`https://x.com/intent/post?url=${share}&text=${said}`} target="_blank" rel="noopener noreferrer">
                  <Icon name="xlogo" />
                </a>
                <a className="bd-ib" aria-label="Share on LinkedIn" title="Share on LinkedIn" href={`https://www.linkedin.com/sharing/share-offsite/?url=${share}`} target="_blank" rel="noopener noreferrer">
                  <Icon name="linkedin" />
                </a>
                <a className="bd-ib" aria-label="Share by email" title="Share by email" href={`mailto:?subject=${said}&body=${share}`}>
                  <Icon name="mail" />
                </a>
              </div>
            </div>
            {contents.length >= 2 && (
              <div className="bd-block">
                <span className="mono mute">On this page</span>
                <PostContents entries={contents} />
              </div>
            )}
          </aside>

          <article className="bd-main">
            <header className="bd-head">
              <div className="bd-crumb">
                <Crumb href="/blog">{`Writing · ${view.category}`}</Crumb>
              </div>
              <h1 className="t1" data-fh-split="">
                {post.title}
              </h1>
              {post.description && <p className="lead">{post.description}</p>}
              <MarkdownChips path={`/blog/${post.slug}`} />
              <dl className="bd-strip">
                {facts.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="bd-line">{`${by} · ${view.date} · ${view.minutes} min read · ${views} views`}</p>
              {contents.length >= 2 && <PostContents entries={contents} variant="chips" />}
            </header>
            {view.image && (
              <div className="bd-cover">
                <Thumb src={view.image} alt={view.imageAlt} title={post.title} ratio="16 / 8" priority eye={false} sizes="(min-width: 1200px) 700px, 100vw" />
              </div>
            )}
            <div id="post-body" className="bd-body">
              <RichText html={post.content_html} className="article" outline />
            </div>
            <div data-bd-end="" aria-hidden="true" />
            <div className="bd-foot">
              {post.tags.length > 0 && (
                <div className="sk-list" aria-label="Tags">
                  {post.tags.map((tag) => (
                    <Link key={tag} className="tag" href={`/blog?q=${encodeURIComponent(tag)}`}>
                      #{tag}
                    </Link>
                  ))}
                </div>
              )}
              <div className="share bd-share">
                <span className="meta" style={{ marginRight: 6 }}>
                  Share
                </span>
                <CopyButton sm text={url} label="Copy link" doneLabel="Link copied" message="Link copied" />
                <Button sm ghost icon="xlogo" href={`https://x.com/intent/post?url=${share}&text=${said}`}>
                  X
                </Button>
                <Button sm ghost icon="linkedin" href={`https://www.linkedin.com/sharing/share-offsite/?url=${share}`}>
                  LinkedIn
                </Button>
                <Button sm ghost icon="mail" href={`mailto:?subject=${said}&body=${share}`}>
                  Email
                </Button>
              </div>
            </div>
            {(newer || older) && (
              <nav className="pn bd-pn" aria-label="More posts">
                {older ? (
                  <Link href={`/blog/${older.slug}`} className="pn-a">
                    <span className="mono mute">Older post</span>
                    <span className="t3">{older.title}</span>
                    <span className="meta">
                      {older.category} · {older.date}
                    </span>
                  </Link>
                ) : (
                  <span />
                )}
                {newer && (
                  <Link href={`/blog/${newer.slug}`} className="pn-a r">
                    <span className="mono mute">Newer post</span>
                    <span className="t3">{newer.title}</span>
                    <span className="meta">
                      {newer.category} · {newer.date}
                    </span>
                  </Link>
                )}
              </nav>
            )}
          </article>
        </div>

        <section className="wrap sec">
          <Suspense fallback={<CommentSectionSkeleton />}>
            <CommentSectionFor label="blog_post" targetId={post.id} slug={post.slug} />
          </Suspense>
        </section>

        {related.length > 0 && (
          <section className="wrap sec">
            <Heading title="Related" note="Posts that share a tag with this one.">
              <TextLink href="/blog" icon="book">
                {`All ${posts.length} posts`}
              </TextLink>
            </Heading>
            <Reveal stagger className="pgrid three">
              {related.map((entry) => (
                <PostCard key={entry.slug} post={entry} />
              ))}
            </Reveal>
          </section>
        )}
      </div>
      {/* After the content, not before: the route's skeleton is measured
          against the first block in `<main>`, and these draw nothing there. */}
      <PostBar entries={contents} url={url} title={post.title} />
      <ArticleTools target="#post-body" url={url} />
      <ViewCounter slug={post.slug} />
      <PageMotion />
    </main>
  );
}
