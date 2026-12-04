import type { IconName } from "@/components/foothill/icons";

/**
 * Icons for the social and donate links, shared by the footer and Contact.
 *
 * Social keys are the constants `socialLinks` (`lib/site/display.ts`) writes
 * from fixed `social_media` properties, so they are code, not editable copy.
 * Donate keys are `profile_link.platform`, a free-text column with no slug, so
 * they are matched on the label as stored; an edited platform name falls back
 * to the "gift" icon.
 */
export const SOCIAL_ICON: Record<string, IconName> = {
  GitHub: "github",
  LinkedIn: "linkedin",
  X: "xlogo",
  Instagram: "instagram",
  Medium: "medium",
  RoneAI: "globe",
};

export const DONATE_ICON: Record<string, IconName> = {
  "GitHub Sponsors": "heart",
  "Buy Me a Coffee": "coffee",
  Sociabuzz: "gift",
  Saweria: "gift",
};
