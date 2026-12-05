"use client";

import { useEffect, useState } from "react";

import { sectionErrors, type RecordSection } from "@/components/admin/record-sections";

/**
 * The form's contents: a sticky list from 1024px, a strip of tabs below it.
 *
 * Plain in-page anchors, so it works before hydration and the unsaved guard
 * leaves it alone (the path does not change). What JavaScript adds is the
 * current marker, which follows the scroll, and nothing depends on it. Each
 * entry carries the number of field errors inside its section, from the result
 * the form already holds.
 */
export function RecordToc({
  sections,
  fieldErrors,
}: {
  sections: RecordSection[];
  fieldErrors: Record<string, string>;
}) {
  const [current, setCurrent] = useState(sections[0]?.id ?? "");

  useEffect(() => {
    const elements = sections
      .map((section) => document.getElementById(section.id))
      .filter((element): element is HTMLElement => element !== null);
    if (elements.length === 0) return;

    // The section nearest the top of the viewport that has begun, which is the
    // one a reader is in; a band under the sticky bar rather than the edge.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setCurrent(visible.target.id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav className="admin-toc" aria-label="Sections of this record">
      {sections.map((section) => {
        const errors = sectionErrors(section, fieldErrors);
        return (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="admin-toc-link"
            aria-current={current === section.id ? "true" : undefined}
            onClick={() => setCurrent(section.id)}
          >
            {section.title}
            {errors > 0 && (
              <span className="admin-toc-e" title={`${errors} to fix`}>
                {errors}
              </span>
            )}
          </a>
        );
      })}
    </nav>
  );
}
