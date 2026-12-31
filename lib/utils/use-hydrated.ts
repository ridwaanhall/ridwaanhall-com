import { useSyncExternalStore } from "react";

/** Never changes after hydration, so there is nothing to subscribe to. */
export const subscribeNever = () => () => {};

/**
 * `true` once the component has hydrated.
 *
 * Every enhanced control needs this, and none of them may ask `typeof window`
 * instead: that answers differently on the server and on the first client
 * render, which is precisely a hydration mismatch.
 *
 * `useSyncExternalStore` with a server snapshot of `false` and a client
 * snapshot of `true` does the job without a `setState` in an effect, which
 * costs a cascading render that React 19 flags.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}
