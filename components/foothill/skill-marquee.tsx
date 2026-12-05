"use client";

import { useEffect, useRef } from "react";

import { whileSeen } from "@/components/foothill/motion";
import { SkillChip, type SkillIcon } from "@/components/foothill/ui";
import { loadGsap, MOTION_OK, type GsapKit } from "@/lib/motion/gsap";

type Row = { loop: ReturnType<GsapKit["gsap"]["fromTo"]>; speed: (value: number) => void };

/**
 * Every skill with its icon, drifting past in two rows that run opposite ways
 * and quicken with the speed of the scroll.
 *
 * Each row is drawn twice and slides by exactly half its width, so the seam
 * never shows. Under reduced motion the rows stand still and scroll sideways
 * by hand instead.
 *
 * GSAP is fetched the first time the band is on screen, not on mount: it sits
 * far down the home page, and a reader who never reaches it never pays for the
 * library on its account. The rows stand still until it has landed.
 */
export function SkillMarquee({ skills }: { skills: SkillIcon[] }) {
  const root = useRef<HTMLDivElement>(null);
  const half = Math.ceil(skills.length / 2);
  const rows = [skills.slice(0, half), skills.slice(half)];

  useEffect(() => {
    const root_ = root.current;
    if (!root_ || !window.matchMedia(MOTION_OK).matches) return;

    let cancelled = false;
    let requested = false;
    let visible = false;
    let running: Row[] = [];
    let revert: (() => void) | undefined;

    const start = ({ gsap, ScrollTrigger }: GsapKit) => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        // One endless tween per row, and one quickTo on each tween's timeScale:
        // the scroll's speed retargets it, and the end of a scroll sets it back
        // to 1, so nothing creates a tween per scroll tick.
        running = Array.from(root_.querySelectorAll<HTMLElement>(".marq-row")).map((row, index) => {
          const loop = gsap.fromTo(
            row,
            { xPercent: index % 2 ? -50 : 0 },
            { xPercent: index % 2 ? 0 : -50, duration: 220, ease: "none", repeat: -1, paused: true },
          );
          return { loop, speed: gsap.quickTo(loop, "timeScale", { duration: 0.4, ease: "power2.out" }) };
        });
        // The import took a moment: the band may have scrolled out of view since.
        if (visible) running.forEach(({ loop }) => loop.play());
        // The scroll's speed quickens it; ScrollTrigger is only the speed gauge here.
        const gauge = ScrollTrigger.create({
          start: 0,
          end: "max",
          onUpdate: (self) => {
            const boost = Math.min(Math.abs(self.getVelocity()) / 600, 2);
            running.forEach(({ speed }) => speed(1 + boost));
          },
        });
        const settle = () => running.forEach(({ speed }) => speed(1));
        ScrollTrigger.addEventListener("scrollEnd", settle);
        return () => {
          ScrollTrigger.removeEventListener("scrollEnd", settle);
          gauge.kill();
          running = [];
        };
      });
      revert = () => mm.revert();
    };

    // Running only while the band is on screen: off screen it costs nothing.
    const stopWatching = whileSeen(root_, (now) => {
      visible = now;
      running.forEach(({ loop }) => (now ? loop.play() : loop.pause()));
      if (!now || requested) return;
      requested = true;
      loadGsap().then(
        (kit) => {
          if (!cancelled) start(kit);
        },
        () => {
          // Asked once: a failed import stays failed for this page view, and the rows keep still.
        },
      );
    });

    return () => {
      cancelled = true;
      stopWatching();
      revert?.();
    };
  }, []);

  return (
    <div ref={root} className="marq" role="region" aria-label="Every skill">
      {rows.map((row, index) => (
        <div key={index} className="marq-row">
          {[0, 1].map((copy) =>
            row.map((skill) => (
              <span key={`${copy}-${skill.name}`} aria-hidden={copy === 1 ? true : undefined}>
                <SkillChip skill={skill} />
              </span>
            )),
          )}
        </div>
      ))}
    </div>
  );
}
