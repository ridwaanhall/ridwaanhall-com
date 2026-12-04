import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ProjectCard } from "@/components/foothill/cards";
import { Gallery } from "@/components/foothill/gallery";
import { MAIN } from "@/components/foothill/layout";
import { MarkdownChips } from "@/components/foothill/markdown";
import { PageMotion, Reveal } from "@/components/foothill/motion";
import { featuredProjects, projectView } from "@/components/foothill/rows";
import { Button, Crumb, Heading, ProjectStatus, SkillGlyph, Tag, TextLink } from "@/components/foothill/ui";
import { JsonLdScript } from "@/components/seo/json-ld";
import { CommentSectionFor, CommentSectionSkeleton } from "@/components/site/comments/mount";
import { RichText } from "@/components/site/rich-text";
import { getAboutData } from "@/lib/data/about";
import { findBySlug, getProjects, sortProjects, type Project } from "@/lib/data/content";
import { outlineHtml } from "@/lib/utils/outline";
import { sanitizeRichText } from "@/lib/utils/sanitize";
import { projectDetailSeo } from "@/lib/seo/data";
import { buildMetadata } from "@/lib/seo/metadata";
import { projectDetailSchemas } from "@/lib/seo/schemas-for-page";
import { skillIcon } from "@/lib/site/skills";

export async function generateStaticParams() {
  const projects = await getProjects();
  return projects.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [about, project] = await Promise.all([getAboutData(), getProjects().then((projects) => findBySlug(projects, slug))]);
  if (!about || !project) return {};
  return buildMetadata(projectDetailSeo(project, about), about);
}

/** Open it and its source, wherever the page offers them. */
function Links({ project }: { project: Project }) {
  return (
    <>
      {project.demo_url && (
        <Button href={project.demo_url} icon="out">
          Open the live site
        </Button>
      )}
      {project.github_url && (
        <Button href={project.github_url} ghost brand="github">
          Source on GitHub
        </Button>
      )}
    </>
  );
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [about, all] = await Promise.all([getAboutData(), getProjects()]);
  const project = findBySlug(all, slug);
  if (!project || !about) notFound();

  const sorted = sortProjects(all);
  const views = sorted.map(projectView);
  const view = projectView(project);
  const at = sorted.findIndex((entry) => entry.slug === project.slug);
  const previous = at > 0 ? views[at - 1] : null;
  const next = at < views.length - 1 ? views[at + 1] : null;
  const more = featuredProjects(views)
    .filter((entry) => entry.slug !== project.slug)
    .slice(0, 3);
  const usedBy = (name: string) => views.filter((entry) => entry.stack.includes(name)).length;
  const linked = Boolean(project.demo_url || project.github_url);
  // Bodies are written with h3 sections as often as h2, so the outline uses the top level the body actually has.
  const outline = outlineHtml(sanitizeRichText(project.description_html)).headings;
  const level = outline.some((entry) => entry.level === 2) ? 2 : 3;
  const story = outline.filter((entry) => entry.level === level);
  const toc = [...story.map(({ id, label }) => ({ id, label })), ...(project.features.length > 0 ? [{ id: "pd-features", label: "What it does" }] : [])];
  const timeline = view.started && view.updated && view.updated !== view.started ? `${view.started} \u2192 ${view.updated}` : view.started || view.updated;
  const stack = project.tech_stack.length > 0;

  return (
    <main className={MAIN}>
      <JsonLdScript schemas={projectDetailSchemas(about, project)} />
      <div>
        <section className="pd-head wrap">
          <Crumb href="/projects">Work</Crumb>
          <div className="pd-head-row">
            <div className="pd-head-text">
              <h1 className="t1" data-fh-split="">
                {project.title}
              </h1>
              {project.headline && <p className="lead">{project.headline}</p>}
              <MarkdownChips path={`/projects/${project.slug}`} />
            </div>
            {linked && (
              <div className="pd-actions" data-fh-enter="">
                <Links project={project} />
              </div>
            )}
          </div>
        </section>

        {project.image_list && project.image_list.length > 0 && (
          <section className="wrap pd-media">
            <Gallery images={project.image_list} alts={project.image_alts} title={project.title} />
          </section>
        )}

        <section className="wrap pd-facts-wrap">
          <dl className="pd-facts" data-n={String(1 + (view.kind ? 1 : 0) + (timeline ? 1 : 0) + (stack ? 1 : 0))}>
            <div>
              <dt>Status</dt>
              <dd>
                <span className="fact-tags">
                  <ProjectStatus slug={project.status} label={project.status_label} description={project.status_description} />
                  {project.is_featured && <Tag>Featured</Tag>}
                </span>
              </dd>
            </div>
            {view.kind && (
              <div>
                <dt>Kind</dt>
                <dd>{view.kind}</dd>
              </div>
            )}
            {timeline && (
              <div>
                <dt>Timeline</dt>
                <dd className="mono">{timeline}</dd>
              </div>
            )}
            {stack && (
              <div className="pd-stack">
                <dt>Built with</dt>
                <dd>
                  <span className="sk-list">
                    {project.tech_stack.map((skill) => (
                      <Link
                        key={skill.name}
                        className="sk sk-btn"
                        href={`/projects?skill=${encodeURIComponent(skill.name)}` as Route}
                        title={`Every project built with ${skill.name}`}
                      >
                        <SkillGlyph skill={skillIcon(skill)} />
                        {skill.name}
                        <span className="n mono">{usedBy(skill.name)}</span>
                      </Link>
                    ))}
                  </span>
                </dd>
              </div>
            )}
          </dl>
        </section>

        <section className="wrap pd-story" data-toc={toc.length > 1 ? "" : undefined}>
          {toc.length > 1 && (
            <nav className="pd-toc" aria-label="On this page">
              <p className="pd-toc-h mono">On this page</p>
              <ol>
                {toc.map((entry) => (
                  <li key={entry.id}>
                    <a href={`#${entry.id}`}>{entry.label}</a>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <div className="pd-main" data-lv={level}>
            <RichText html={project.description_html} className="article" outline />
            {project.features.length > 0 && (
              <section id="pd-features" className="pd-sec">
                <h2 className="t2">What it does</h2>
                <Reveal stagger className="pd-feats">
                  {project.features.map((feature) => (
                    <div key={feature.title} className="pd-feat">
                      <h3>{feature.title}</h3>
                      {feature.description && <p>{feature.description}</p>}
                    </div>
                  ))}
                </Reveal>
              </section>
            )}
            {project.tags.length > 0 && (
              <div className="sk-list pd-tags" aria-label="Tags">
                {project.tags.map((tag) => (
                  <Link key={tag} className="tag" href={`/projects?q=${encodeURIComponent(tag)}` as Route}>
                    #{tag}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>

        {(previous || next) && (
          <nav className="wrap pn pd-pn" aria-label="More projects">
            {previous ? (
              <Link href={`/projects/${previous.slug}` as Route} className="pn-a">
                <span className="mono mute">Previous project</span>
                <span className="t3">{previous.title}</span>
                <span className="meta">
                  {previous.kind}
                  {previous.year && ` · ${previous.year}`}
                </span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link href={`/projects/${next.slug}` as Route} className="pn-a r">
                <span className="mono mute">Next project</span>
                <span className="t3">{next.title}</span>
                <span className="meta">
                  {next.kind}
                  {next.year && ` · ${next.year}`}
                </span>
              </Link>
            )}
          </nav>
        )}

        <section className="wrap sec">
          <Suspense fallback={<CommentSectionSkeleton />}>
            <CommentSectionFor label="project" targetId={project.id} slug={project.slug} />
          </Suspense>
        </section>

        {more.length > 0 && (
          <section className="wrap sec">
            <Heading title="More work">
              <TextLink href="/projects" icon="grid">
                {`All ${views.length}`}
              </TextLink>
            </Heading>
            <Reveal stagger className="pgrid three">
              {more.map((entry) => (
                <ProjectCard key={entry.slug} project={entry} />
              ))}
            </Reveal>
          </section>
        )}
      </div>
      <PageMotion />
    </main>
  );
}
