import type { Metadata, Route } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { MAIN } from "@/components/foothill/layout";
import { PageMotion } from "@/components/foothill/motion";
import { projectView } from "@/components/foothill/rows";
import { PageHead } from "@/components/foothill/ui";
import { WorkExplorer, WorkUnfiltered } from "@/components/foothill/work";
import { JsonLdScript } from "@/components/seo/json-ld";
import { getAboutData } from "@/lib/data/about";
import { getProjects, getProjectStatuses, sortProjects } from "@/lib/data/content";
import { projectsListSeo } from "@/lib/seo/data";
import { buildMetadata } from "@/lib/seo/metadata";
import { projectsListSchemas } from "@/lib/seo/schemas-for-page";

export async function generateMetadata(): Promise<Metadata> {
  const [about, projects] = await Promise.all([getAboutData(), getProjects()]);
  if (!about) return {};
  return buildMetadata(projectsListSeo(sortProjects(projects)), about);
}

export default async function ProjectsPage() {
  const [about, all, statuses] = await Promise.all([getAboutData(), getProjects(), getProjectStatuses()]);
  if (!about) return null;

  const sorted = sortProjects(all);
  const views = sorted.map(projectView);
  const newest = [...sorted].sort((a, b) => (b.created_at?.getTime() ?? 0) - (a.created_at?.getTime() ?? 0))[0];

  return (
    <main className={MAIN}>
      <JsonLdScript schemas={projectsListSchemas(about, sorted)} />
      <div>
        <PageHead
          title="Things I have built, and keep building."
          lead="APIs other developers lean on, dashboards, machine-learning models, a few stores and the occasional experiment."
          markdown="/projects"
          facts={[
            ["Projects", sorted.length],
            ["Live to try", sorted.filter((project) => project.demo_url).length],
            ["With source", sorted.filter((project) => project.github_url).length],
            [
              "Newest",
              newest ? (
                <Link className="ul" href={`/projects/${newest.slug}` as Route}>
                  {newest.title}
                </Link>
              ) : (
                "None yet"
              ),
            ],
          ]}
        />
        <section className="wrap" style={{ paddingBottom: 72 }}>
          {/* The cards are titled at the third level, so the list needs a
              second-level heading above them for the outline not to skip. */}
          <h2 className="sr">All projects</h2>
          {/* The address is read in the browser, so the page itself stays
              static; what is prerendered, and what a crawler reads, is every
              card. */}
          <Suspense fallback={<WorkUnfiltered projects={views} statuses={statuses} />}>
            <WorkExplorer projects={views} statuses={statuses} />
          </Suspense>
        </section>
      </div>
      <PageMotion />
    </main>
  );
}
