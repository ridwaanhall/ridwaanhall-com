/**
 * The public page an admin screen is about, where there is one.
 *
 * Keyed on the registry key, which does not move, rather than on a label. A
 * record's own page needs its slug, which the URL does not carry, so a record
 * links to its listing; a screen with no public counterpart answers `null` and
 * the top bar draws nothing rather than a link to the home page that implies
 * a relationship that is not there.
 */
export const PUBLIC_PAGE: Record<string, string> = {
  "blog-post": "/blog",
  project: "/projects",
  profile: "/about",
  experience: "/about",
  education: "/about",
  certification: "/about",
  award: "/about",
  membership: "/about",
  skill: "/about",
  "hiring-profile": "/openhire",
  "job-opening": "/openhire",
  "open-to-work-profile": "/openhire",
  "patch-note": "/patch-notes",
  "chat-message": "/guestbook",
};

export function publicUrlFor(pathname: string): string | null {
  const [, , first] = pathname.split("/");
  if (!first) return "/";
  return PUBLIC_PAGE[first] ?? null;
}
