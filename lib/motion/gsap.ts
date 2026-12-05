/**
 * GSAP, fetched when something first needs it.
 *
 * Nothing here imports the library statically: a static import would put the
 * core, ScrollTrigger and SplitText in the chunk of every page, whether or not
 * anything on it moves. `loadGsap` imports them together, registers the plugins
 * once, and hands every caller the same promise.
 *
 * What stays static is only what costs nothing: the reduced-motion condition,
 * the site's ease and the types.
 */
import type { gsap as Gsap } from "gsap";
import type { ScrollTrigger as ScrollTriggerPlugin } from "gsap/ScrollTrigger";
import type { SplitText as SplitTextPlugin } from "gsap/SplitText";

/** The one condition every animation on the site is gated on. */
export const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/** The site's ease: quick off the mark, long settle. */
export const EASE = "power3.out";

export type GsapKit = {
  gsap: typeof Gsap;
  ScrollTrigger: typeof ScrollTriggerPlugin;
  SplitText: typeof SplitTextPlugin;
};

let pending: Promise<GsapKit> | null = null;
let ready: GsapKit | null = null;

/**
 * GSAP and its two plugins, imported once. A failure is remembered for the
 * rest of the page view: every caller gets the same rejected promise, so a
 * chunk that will not load is asked for once rather than once per mounted
 * component, and nothing retries in a storm. The content is already visible
 * without the motion (the CSS hold fallback reveals what was held).
 */
export function loadGsap(): Promise<GsapKit> {
  pending ??= Promise.all([import("gsap"), import("gsap/ScrollTrigger"), import("gsap/SplitText")]).then(
    ([core, trigger, split]) => {
      core.gsap.registerPlugin(trigger.ScrollTrigger, split.SplitText);
      ready = { gsap: core.gsap, ScrollTrigger: trigger.ScrollTrigger, SplitText: split.SplitText };
      return ready;
    },
  );
  return pending;
}

/** GSAP if it has already arrived, so a caller can act in the same frame. */
export function gsapIfLoaded(): GsapKit | null {
  return ready;
}
