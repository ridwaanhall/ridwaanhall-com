"use client";

import { useRef } from "react";

import type { SplitText as SplitTextInstance } from "gsap/SplitText";

import { EASE, MOTION_OK, type GsapKit } from "@/lib/motion/gsap";
import { useGsapEffect } from "@/lib/motion/use-gsap";
import { useMountedByHydration } from "@/lib/motion/use-hydrated-mount";
import { cn } from "@/lib/utils/cn";

/*
 * The site's motion, in one module.
 *
 * Server components mark what moves and these do the moving, so no page has to
 * become a client component to animate. Two rules hold for every one of them:
 *
 * - **Each animates only what it rendered, after it has hydrated.** A
 *   page-wide script runs before the `<Suspense>` boundaries under it have
 *   hydrated, and styling markup React has not claimed yet is a hydration
 *   mismatch. So motion is a component wrapped round its content, never a
 *   selector run from the top of the page.
 * - **Markup the server painted is not hidden and shown again.** On the
 *   document's first page, a block already on screen when it hydrates stays
 *   put -- unless it is marked `hold`, which hides it from CSS until the
 *   animation takes over (`[data-fh-hold]` in styles/site.css, with a fallback
 *   that reveals it anyway if no script ever runs).
 *
 * Everything is gated on `prefers-reduced-motion: no-preference`.
 *
 * GSAP is not part of the page's own script: `useGsapEffect` fetches it when a
 * component mounts. On a document's first page it lands after the server's
 * markup has been painted, so every setup below also takes `late` and leaves
 * what is already on screen alone -- a held element still hidden by the CSS
 * fallback may still enter, one the fallback has revealed is never played
 * again, and nothing visible is hidden to be shown a moment later.
 */

/** Whether a block that just mounted may play its entrance. */
function mayEnter(el: Element, byHydration: boolean): boolean {
  if (el.hasAttribute("data-fh-hold")) return true;
  return !byHydration || el.getBoundingClientRect().top > window.innerHeight;
}

/**
 * Play an entrance the first time its element is on screen.
 *
 * An IntersectionObserver rather than a ScrollTrigger, for one reason: it
 * answers from where the element actually is when it starts watching. A
 * trigger computes its start position against the scroll offset of the
 * moment -- and on a client navigation that is still the previous page's
 * offset, so a block already on screen was judged "scrolled past" and never
 * entered: the projects index arrived blank until the reader scrolled.
 */
function onSeen(el: Element, play: () => void): () => void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      play();
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  observer.observe(el);
  return () => observer.disconnect();
}

/**
 * Tell `toggle` whether an element is on screen, each time that changes.
 *
 * The same observer as `onSeen`, kept running in both directions: for what
 * should only run while it can be seen -- a marquee, say -- and never a
 * ScrollTrigger, whose start would be worked out against the previous page's
 * scroll after a client navigation.
 */
export function whileSeen(el: Element, toggle: (visible: boolean) => void): () => void {
  const observer = new IntersectionObserver((entries) => toggle(entries[entries.length - 1].isIntersecting));
  observer.observe(el);
  return () => observer.disconnect();
}

/** Hand a held element from the CSS fallback to GSAP. */
function release({ gsap }: GsapKit, el: Element) {
  if (el.hasAttribute("data-fh-hold")) gsap.set(el, { animation: "none", visibility: "visible" });
}

/**
 * Whether an entrance may still start for an element, given that GSAP arrived
 * `late` (after the page was painted).
 *
 * A held element is still invisible until the CSS fallback reveals it, so it
 * may enter for as long as it is hidden; once revealed, playing it again would
 * be a replay. Anything else is visible from the first paint, so it may be
 * hidden for an entrance only while it is wholly below the fold.
 */
function mayStart(el: Element, late: boolean): boolean {
  if (!late) return true;
  if (el.hasAttribute("data-fh-hold")) return getComputedStyle(el).visibility === "hidden";
  return el.getBoundingClientRect().top >= window.innerHeight;
}

/**
 * The page's heading block, declared by attribute.
 *
 *   data-fh-split    a heading whose lines rise out of a mask on arrival
 *   data-fh-enter    rises and fades in on arrival, in document order
 *   data-fh-hold     with either: animate on the document's first page too
 *
 * Rendered once inside each page's `<main>` and scoped to it. It touches only
 * the heading block, which sits outside every `<Suspense>` boundary.
 */
export function PageMotion() {
  const marker = useRef<HTMLSpanElement>(null);
  const fresh = useMountedByHydration();

  useGsapEffect((kit, late) => {
    const { gsap, SplitText } = kit;
    const scope = marker.current?.closest("main");
    if (!scope) return;
    const arriving = (selector: string) =>
      Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter(
        (el) =>
          !el.closest("[data-fh-scope]") && (!fresh || el.hasAttribute("data-fh-hold")) && mayStart(el, late),
      );

    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      // Read before releasing: whether the fallback has already revealed an
      // element is what `mayStart` asks, and releasing makes everything visible.
      const splits = arriving("[data-fh-split]");
      const chars = arriving("[data-fh-chars]");
      const enter = arriving("[data-fh-enter]");
      scope.querySelectorAll("[data-fh-hold]").forEach((el) => {
        if (!el.closest("[data-fh-scope]")) release(kit, el);
      });

      splits.forEach((heading) => {
        SplitText.create(heading, {
          type: "lines,words",
          mask: "lines",
          linesClass: "fh-line",
          autoSplit: true,
          onSplit: (self) =>
            gsap.from(self.words, {
              yPercent: 110,
              rotate: 4,
              duration: 1,
              ease: "expo.out",
              stagger: 0.035,
            }),
        });
      });

      // A name rises letter by letter, out of a mask one line tall.
      chars.forEach((heading) => {
        SplitText.create(heading, {
          type: "chars",
          mask: "chars",
          charsClass: "fh-char",
          autoSplit: true,
          onSplit: (self) =>
            gsap.from(self.chars, { yPercent: 105, duration: 1.1, ease: "expo.out", stagger: 0.035, delay: 0.1 }),
        });
      });

      if (enter.length) {
        gsap.from(enter, {
          y: 18,
          autoAlpha: 0,
          duration: 0.8,
          ease: EASE,
          stagger: 0.07,
          delay: 0.25,
          clearProps: "transform,opacity",
        });
      }

      // Section titles rise by line the first time they scroll into view --
      // only those below the fold when the page arrived, so nothing the
      // server painted on screen is hidden and shown again. The split happens
      // in the callback: a title never seen is never measured, and until it is
      // seen it is simply held invisible.
      const stops: (() => void)[] = [];
      scope.querySelectorAll<HTMLElement>(".sec-h h2").forEach((heading) => {
        if (heading.closest("[data-fh-scope]")) return;
        if ((fresh || late) && heading.getBoundingClientRect().top < window.innerHeight) return;
        gsap.set(heading, { autoAlpha: 0 });
        stops.push(
          onSeen(heading, () => {
            const split = SplitText.create(heading, { type: "lines", mask: "lines", linesClass: "fh-line" });
            gsap.set(heading, { autoAlpha: 1 });
            gsap.from(split.lines, { yPercent: 105, duration: 0.9, ease: "expo.out", onComplete: () => split.revert() });
          }),
        );
      });

      return () => stops.forEach((stop) => stop());
    });

    // A statement sharpens word by word, tied to the scroll. Opacity only: a
    // blur filter repaints every word on every frame, and a phone has no room
    // for that, so under 768px the statement is simply there.
    mm.add(`${MOTION_OK} and (min-width: 768px)`, () => {
      scope.querySelectorAll<HTMLElement>("[data-fh-blur]").forEach((paragraph) => {
        // A statement already on screen when GSAP lands is left whole: dimming
        // it now would be the late hiding of text the reader may be reading.
        if (!mayStart(paragraph, late)) return;
        const words = SplitText.create(paragraph, { type: "words" });
        gsap.fromTo(
          words.words,
          { opacity: 0.12 },
          {
            opacity: 1,
            stagger: 0.08,
            ease: "none",
            scrollTrigger: { trigger: paragraph, start: "top 82%", end: "bottom 50%", scrub: true },
          },
        );
      });
    });

    return () => mm.revert();
  });

  return <span ref={marker} hidden />;
}

type Tag = "div" | "section" | "ul" | "ol" | "dl" | "p" | "li" | "h2" | "h3" | "span" | "figure";

/**
 * A block that arrives the first time it scrolls into view.
 *
 * - default: the block rises and fades in
 * - `stagger`: its children arrive one after another
 * - `lines`: its text rises line by line out of a mask -- for headings and
 *   the few large statements, never for running text
 */
export function Reveal({
  as: Component = "div",
  stagger = false,
  lines = false,
  delay = 0,
  className,
  children,
  ...rest
}: {
  as?: Tag;
  stagger?: boolean;
  lines?: boolean;
  delay?: number;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  const ref = useRef<HTMLElement>(null);
  const byHydration = useMountedByHydration();

  useGsapEffect((kit, late) => {
    const { gsap, SplitText } = kit;
    const block = ref.current;
    if (!block || !mayEnter(block, byHydration) || !mayStart(block, late)) return;

    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      release(kit, block);
      let split: SplitTextInstance | null = null;
      if (lines) {
        // Split when seen, not on mount. Held invisible until then only when
        // below the fold: a block already on screen is never hidden and shown again.
        if (block.getBoundingClientRect().top >= window.innerHeight) gsap.set(block, { autoAlpha: 0 });
        const stop = onSeen(block, () => {
          split = SplitText.create(block, { type: "lines,words", mask: "lines", linesClass: "fh-line" });
          gsap.set(block, { autoAlpha: 1 });
          gsap.from(split.words, { yPercent: 110, rotate: 3, duration: 1, ease: "expo.out", stagger: 0.025, delay });
        });
        return () => {
          stop();
          split?.revert();
        };
      }
      const tween = gsap.from(stagger ? Array.from(block.children) : block, {
        y: 28,
        autoAlpha: 0,
        duration: 0.9,
        ease: EASE,
        stagger: 0.07,
        delay,
        paused: true,
        clearProps: "transform,opacity",
      });
      return onSeen(block, () => tween.play());
    });
    return () => mm.revert();
  });

  return (
    <Component
      ref={ref as React.Ref<never>}
      data-fh-scope=""
      className={className}
      {...rest}
    >
      {children}
    </Component>
  );
}

/**
 * A number that counts up the first time it scrolls into view.
 *
 * The server renders the final figure, so it is right before any script runs
 * and stays right under reduced motion.
 */
export function CountUp({
  value,
  decimals = 0,
  className,
}: {
  value: number;
  decimals?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const byHydration = useMountedByHydration();
  const format = (n: number) =>
    n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  useGsapEffect(({ gsap }) => {
    const el = ref.current;
    if (!el || !value) return;
    // A figure the server painted on screen still counts: the number is the
    // same at both ends, so there is nothing to flash, only to replay. Until
    // the count starts, the element holds the final figure the server wrote, so
    // GSAP arriving late leaves nothing at zero.
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const counter = { n: 0 };
      const onScreen = byHydration && el.getBoundingClientRect().top < window.innerHeight;
      const tween = gsap.to(counter, {
        n: value,
        duration: 1.6,
        ease: "power3.out",
        delay: onScreen ? 0.2 : 0,
        paused: true,
        onStart: () => {
          el.textContent = format(0);
        },
        onUpdate: () => {
          el.textContent = format(counter.n);
        },
      });
      const stop = onSeen(el, () => tween.play());
      return () => {
        stop();
        el.textContent = format(value);
      };
    });
    return () => mm.revert();
  });

  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {format(value)}
    </span>
  );
}

/**
 * The entrance for a chart, or anything else drawn from many small marks.
 *
 * It looks inside itself for what to move, by attribute, so the chart stays a
 * server component that only labels its parts:
 *
 *   data-fh-bar    grows from its left edge
 *   data-fh-col    grows from its baseline
 *   data-fh-sweep  uncovered left to right behind a soft edge -- one tween
 *                  for a whole grid, where a tween per cell (a year is 371)
 *                  is what made the dashboard stutter
 *   data-fh-draw   an SVG stroke that draws itself
 *   data-fh-fade   fades in once the strokes are under way
 */
export function Animate({
  as: Component = "div",
  className,
  children,
  ...rest
}: {
  as?: Tag;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  const ref = useRef<HTMLElement>(null);
  const byHydration = useMountedByHydration();

  useGsapEffect((kit, late) => {
    const { gsap } = kit;
    const scope = ref.current;
    // A chart already on screen when GSAP lands is left drawn, not emptied and
    // grown back: the bars would sit at zero for the length of the replay.
    if (!scope || !mayEnter(scope, byHydration) || !mayStart(scope, late)) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      release(kit, scope);
      const q = <T extends Element>(selector: string) => Array.from(scope.querySelectorAll<T>(selector));
      const tl = gsap.timeline({ defaults: { ease: EASE }, paused: true });
      tl.from(scope, { autoAlpha: 0, y: 12, duration: 0.45, clearProps: "transform,opacity" });
      const bars = q("[data-fh-bar]");
      if (bars.length)
        tl.from(bars, { scaleX: 0, transformOrigin: "0% 50%", duration: 1.1, ease: "expo.out", stagger: 0.04 }, 0.1);
      const cols = q("[data-fh-col]");
      if (cols.length)
        tl.from(cols, { scaleY: 0, transformOrigin: "50% 100%", duration: 0.9, ease: "expo.out", stagger: 0.03 }, 0.1);
      const sweeps = q("[data-fh-sweep]");
      if (sweeps.length)
        tl.fromTo(
          sweeps,
          { "--fh-sweep": "-20%" },
          { "--fh-sweep": "120%", duration: 1.8, ease: "power2.inOut", clearProps: "--fh-sweep" },
          0.1,
        );
      const strokes = q<SVGGeometryElement>("[data-fh-draw]");
      strokes.forEach((path) => {
        // A path drawn with `pathLength` is measured in those units, which is
        // the only measure that survives `vector-effect: non-scaling-stroke`.
        const length = Number(path.getAttribute("pathLength")) || path.getTotalLength?.() || 0;
        if (!length) return;
        tl.fromTo(
          path,
          { strokeDasharray: length, strokeDashoffset: length },
          { strokeDashoffset: 0, duration: 1.1, ease: "power2.out", clearProps: "strokeDasharray,strokeDashoffset" },
          0,
        );
      });
      const fades = q("[data-fh-fade]");
      if (fades.length) tl.from(fades, { autoAlpha: 0, duration: 0.7, ease: "power1.out" }, 0.2);
      return onSeen(scope, () => tl.play());
    });
    return () => mm.revert();
  });

  return (
    <Component
      ref={ref as React.Ref<never>}
      data-fh-scope=""
      className={className}
      {...rest}
    >
      {children}
    </Component>
  );
}
