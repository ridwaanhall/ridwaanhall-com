import { domMax } from "motion/react";

/**
 * The features `LazyMotion` loads, alone in a module so the dynamic import in
 * `SiteShell` makes its own chunk.
 *
 * The full set rather than the animation-only one: `layoutId` (the sliding
 * pills, the palette's highlight), `layout` and `LayoutGroup` need the layout
 * features, and a component using one without them simply does not animate.
 */
export default domMax;
