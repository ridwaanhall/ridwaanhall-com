/**
 * A status drawn as a shape, from the colour token its row carries.
 *
 * The admin's rule is that a status is a shape and not a hue: filled is done,
 * dashed is still to come, struck through is stopped. The row already says
 * which family a status belongs to by the token chosen for it
 * (`project_status.color`), so the shape follows that choice and nothing here
 * reads a label or a slug -- both are editorial, and a reworded status must not
 * change shape. A token this map does not know draws as `open`, the plain
 * outline, rather than as a lie.
 *
 * Pure and client-safe. The map covers every token the schema's check
 * constraint allows; `status-shape.test.ts` holds that against
 * `PROJECT_STATUS_COLOR_TOKENS`.
 */
export type StatusShape = "done" | "plan" | "stop" | "open";

const SHAPE: Record<string, StatusShape> = {
  // Green family: finished or live.
  green: "done",
  emerald: "done",
  teal: "done",
  lime: "done",
  // Warm and neutral: waiting, held, not started.
  zinc: "plan",
  yellow: "plan",
  amber: "plan",
  orange: "plan",
  sky: "plan",
  cyan: "plan",
  // Red family: stopped.
  red: "stop",
  rose: "stop",
  // Cool and loud: under way.
  purple: "open",
  violet: "open",
  indigo: "open",
  blue: "open",
  pink: "open",
  fuchsia: "open",
};

export function statusShape(token: string | null | undefined): StatusShape {
  return (token && SHAPE[token]) || "open";
}

export const STATUS_SHAPE_TOKENS = Object.keys(SHAPE);
