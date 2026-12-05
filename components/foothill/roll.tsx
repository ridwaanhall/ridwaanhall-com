/**
 * A label that rolls up to a copy of itself under a hover or a focus.
 *
 * The copy is drawn by CSS from `data-t` (`.roll` in styles/site.css), so
 * there is nothing to split, measure or listen for: the markup is one span, and
 * the first pointer to arrive costs the same as the last. The rule is
 * `a:hover > .roll`, so it rolls only as a direct child of the link. A plain module on
 * purpose, so the server-rendered footer and the client navbar share it.
 */
export function Roll({ children }: { children: string }) {
  return (
    <span className="roll">
      <span data-t={children}>{children}</span>
    </span>
  );
}
