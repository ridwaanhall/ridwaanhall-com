"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { Icon } from "@/components/foothill/icons";
import { openMarkdown } from "@/components/foothill/markdown";
import { Roll } from "@/components/foothill/roll";
import { gsapIfLoaded, MOTION_OK } from "@/lib/motion/gsap";
import { useGsapEffect } from "@/lib/motion/use-gsap";
import { hasTwin, twinOf } from "@/lib/site/twins";
import { subscribeNever } from "@/lib/utils/use-hydrated";

const visitorYear = () => new Date().getFullYear();

/**
 * The year where the visitor is, by their own clock and timezone: at New Year
 * Jakarta reads 2027 while New York still reads 2026. The server's HTML carries
 * `fallback`, the build year, so the page stays prerendered.
 */
export function LocalYear({ fallback }: { fallback: number }) {
  return useSyncExternalStore(subscribeNever, visitorYear, () => fallback);
}

/**
 * The username, set as large as the page is wide and cropped at the foot,
 * climbing into place as the reader reaches the end. Its size is measured
 * rather than guessed: the word is set at 100px, measured, and scaled to 96%
 * of its band, so a longer username still fits.
 *
 * The fit does not wait for GSAP: the word is sized and its band measured in
 * the first layout, so the footer is right before any script has loaded. GSAP
 * only adds the climb, and refreshes its triggers once it has landed (and after
 * each later fit) so they measure the band as it now is.
 */
export function GiantWord({ word }: { word: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.parentElement) return;
    const fit = () => {
      el.style.fontSize = "100px";
      const width = el.getBoundingClientRect().width;
      if (!width) return;
      const size = (100 * el.parentElement!.clientWidth * 0.96) / width;
      el.style.fontSize = `${size}px`;
      // The band is as tall as the letters are, at any width: a height set by
      // the viewport alone crops the word differently at every resolution.
      el.parentElement!.style.height = `${size * 0.8}px`;
      gsapIfLoaded()?.ScrollTrigger.refresh();
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useGsapEffect(({ gsap, ScrollTrigger }) => {
    const el = ref.current;
    if (!el?.parentElement) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.fromTo(
        el,
        { yPercent: 25 },
        {
          yPercent: 0,
          ease: "none",
          scrollTrigger: { trigger: el.parentElement, start: "top bottom", end: "bottom bottom", scrub: true },
        },
      );
    });
    ScrollTrigger.refresh();
    return () => mm.revert();
  });

  return <span ref={ref}>{word}</span>;
}

/**
 * "This page as Markdown", on the footer's bottom line of every page that has
 * one. A not-found page under a twin-shaped path hides it (`data-twin`, in
 * styles/site.css): the path cannot say whether the page behind it exists.
 */
export function FooterTwin() {
  const pathname = usePathname();
  if (!hasTwin(pathname)) return null;
  const file = twinOf(pathname);
  return (
    <a
      className="ul"
      data-twin=""
      href={file}
      onClick={(event) => {
        event.preventDefault();
        openMarkdown(file);
      }}
    >
      This page as Markdown
    </a>
  );
}

/** llms.txt among the Site links. It opens in the viewer; the address is real. */
export function LlmsLink() {
  return (
    <a
      href="/llms.txt"
      onClick={(event) => {
        event.preventDefault();
        openMarkdown("/llms.txt");
      }}
    >
      <Icon name="md" />
      <Roll>llms.txt</Roll>
    </a>
  );
}
