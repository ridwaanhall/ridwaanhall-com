import { useLayoutEffect } from "react";

import { gsapIfLoaded, loadGsap, MOTION_OK, type GsapKit } from "@/lib/motion/gsap";

/**
 * Run a setup against GSAP once the component has mounted, and undo it when
 * the component goes.
 *
 * The setup runs inside a `gsap.context`, reverted on unmount, and may return
 * a cleanup of its own. If GSAP is already loaded -- every client navigation
 * after a document's first page -- it runs in the layout effect, before paint,
 * exactly as it did when the library was a static import: nothing that is
 * about to be hidden is ever painted first. If it is not, the import is
 * started and the setup runs when it lands, with `late` true: by then the
 * page has been painted, so a setup must leave anything already on screen
 * alone rather than hide it and play it back in.
 *
 * Nothing is loaded for a reader who asked for less motion; every animation on
 * the site is gated on the same condition and would do nothing with it.
 */
export function useGsapEffect(setup: (kit: GsapKit, late: boolean) => void | (() => void)): void {
  useLayoutEffect(() => {
    if (!window.matchMedia(MOTION_OK).matches) return;

    let cancelled = false;
    let context: { revert: () => void } | undefined;
    let cleanup: void | (() => void);

    const run = (kit: GsapKit, late: boolean) => {
      context = kit.gsap.context(() => {
        cleanup = setup(kit, late);
      });
    };

    const kit = gsapIfLoaded();
    if (kit) run(kit, false);
    else
      loadGsap().then(
        (loaded) => {
          if (!cancelled) run(loaded, true);
        },
        () => {
          // The page is complete without its motion; nothing to undo.
        },
      );

    return () => {
      cancelled = true;
      if (typeof cleanup === "function") cleanup();
      context?.revert();
    };
    // Mount only, as before: a setup reads what its component rendered first.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
