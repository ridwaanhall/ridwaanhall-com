"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";

import { Icon } from "@/components/foothill/icons";

/** Taller than `.story-clamp[data-clamped]` in styles/site.css by enough that a clamp never hides only a line or two. */
const OVERFLOW_AT = 340;

/**
 * Shows the first stretch of a long text and a button for the rest.
 *
 * The whole text is in the server's HTML either way (readers without script,
 * search engines and the Markdown twin all see it); the clamp is applied after
 * mount and only when the text is actually taller than the clamp, so a short
 * story gets no button and a page without script is never cut short.
 */
export function StoryClamp({ children }: { children: React.ReactNode }) {
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const node = body.current;
    if (!node) return;
    const measure = () => setLong((was) => was || node.scrollHeight > OVERFLOW_AT);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  return (
    <div className="story-clamp-wrap">
      <div ref={body} id={id} className="story-clamp" data-clamped={long && !open ? "true" : undefined}>
        {children}
      </div>
      {long && (
        <button type="button" className="btn ghost sm story-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <Icon name={open ? "minus" : "plus"} />
          {open ? "Show less" : "Read the full story"}
        </button>
      )}
    </div>
  );
}
