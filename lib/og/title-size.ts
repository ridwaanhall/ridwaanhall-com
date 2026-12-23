/**
 * The card's title size for a title this long. The card is a fixed 630 tall and
 * holds the wordmark, the title, a two-line lead and the footer, so there is
 * room for two lines at the two large sizes and three below them. A line takes
 * about twenty characters at 112 and words do not break, so the steps are well
 * short of what two full lines would hold.
 */
export function titleSize(length: number): number {
  if (length <= 24) return 112;
  if (length <= 36) return 92;
  if (length <= 64) return 76;
  return 64;
}
