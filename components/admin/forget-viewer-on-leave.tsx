"use client";

import { useLayoutEffect } from "react";

import { forgetViewer } from "@/components/layout/viewer";

/**
 * Makes the public site ask who is signed in again after leaving the admin.
 *
 * The answer is cached for the life of the document, and the admin can change
 * it: a sign-out, or an edit to the reader's own role. Done on the way out
 * rather than in the sign-out forms, so those stay server actions that post
 * before hydration.
 *
 * A layout effect, because `cacheComponents` hides a left route in `<Activity>`
 * and shows the next in one commit: its cleanup runs before the public panel's
 * effect asks, so that effect cannot be handed the cached answer.
 */
export function ForgetViewerOnLeave() {
  useLayoutEffect(() => forgetViewer, []);
  return null;
}
