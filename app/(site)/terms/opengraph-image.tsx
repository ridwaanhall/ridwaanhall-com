import { legalCard } from "@/lib/og/legal";

/** The sharing card for this page, drawn by `lib/og/card.tsx`. */
export const alt = "The terms and conditions of ridwaanhall.com";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return legalCard("terms-and-conditions");
}
