/**
 * Whether a provider's sign-in may go ahead on the strength of the address it
 * hands over. The decision is a pure function so `npm test` can walk it
 * offline; the GitHub fetch that feeds it takes its `fetch` as an argument for
 * the same reason.
 *
 * The address a provider returns becomes `account.email`: the key Auth.js
 * matches a second provider against (refusing with `OAuthAccountNotLinked`)
 * and the inbox guestbook confirmations are sent to. An address the provider
 * itself says it has not verified is somebody's claim, not their inbox, and
 * accepting it would let one person occupy another's address -- locking the
 * real owner out of signing in with it, and pointing mail carrying the
 * claimant's words at them.
 *
 * **Google:** only an explicit `email_verified: false` refuses. Google's OpenID
 * profile carries the claim whenever the `email` scope is granted, so a missing
 * claim is not a provider saying "unverified"; refusing it would turn an absent
 * field into a lockout for everybody.
 *
 * **GitHub:** the claim is ours, written by `fetchGitHubProfile` below, so only
 * an explicit `email_verified: true` passes. GitHub's `/user` carries no such
 * flag; the verified bit lives on `/user/emails`. A GitHub profile arriving
 * here without the claim means that fetch did not run, and failing closed makes
 * that regression a visible refusal rather than a silent return of the gap.
 */
export function acceptsProviderEmail(
  provider: string | undefined,
  profile: { email_verified?: unknown } | null | undefined,
): boolean {
  if (provider === "google") return profile?.email_verified !== false;
  if (provider === "github") return profile?.email_verified === true;
  return true;
}

/** One entry of GitHub's `GET /user/emails`, as far as this file reads it. */
export type GitHubEmailEntry = {
  email?: unknown;
  primary?: unknown;
  verified?: unknown;
};

/**
 * Which address a GitHub sign-in stores, and whether GitHub has verified it.
 *
 * The choice is the one Auth.js's GitHub provider makes: the public profile
 * address when there is one, else the primary `/user/emails` entry, else the
 * first. It is deliberately not "the first verified entry" -- quietly swapping
 * in a different address than the provider would have chosen changes whose
 * inbox the account belongs to; refusing tells the reader to verify the one
 * they use.
 *
 * `verified` is true only when that exact address appears in `/user/emails`
 * with `verified: true`. A public address is checked against the list too
 * rather than trusted as public, and a list that could not be read (`null`:
 * the request failed, or a hand-edited authorize URL dropped the `user:email`
 * scope) verifies nothing.
 */
export function pickGitHubEmail(
  publicEmail: unknown,
  entries: GitHubEmailEntry[] | null,
): { email: string | null; verified: boolean } {
  const list = (entries ?? []).filter(
    (entry): entry is GitHubEmailEntry & { email: string } =>
      typeof entry?.email === "string" && entry.email !== "",
  );

  const email =
    typeof publicEmail === "string" && publicEmail !== ""
      ? publicEmail
      : ((list.find((entry) => entry.primary === true) ?? list[0])?.email ?? null);
  if (email === null) return { email: null, verified: false };

  const wanted = email.toLowerCase();
  const entry = list.find((candidate) => candidate.email.toLowerCase() === wanted);
  return { email, verified: entry?.verified === true };
}

const GITHUB_API = "https://api.github.com";

/**
 * The GitHub `userinfo` request, replacing the provider's own.
 *
 * The provider's own request fetches `/user/emails` only when the profile
 * address is private, and drops each entry's `verified` on the way. This makes
 * that request on every sign-in instead -- one call, never two -- so a public
 * address is checked as well, and leaves the answer on the profile as
 * `email_verified` for `acceptsProviderEmail` to read in the `signIn`
 * callback, which runs before the adapter stores anything.
 *
 * A failed `/user` throws rather than being parsed into a profile with no `id`
 * (which `String()` would turn into the identity key `"undefined"`); a failed
 * `/user/emails` does not, because `pickGitHubEmail` already turns an
 * unreadable list into a refusal.
 */
export async function fetchGitHubProfile(
  accessToken: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "authjs",
  };

  const userResponse = await fetchImpl(`${GITHUB_API}/user`, { headers });
  if (!userResponse.ok) {
    throw new Error(`GitHub /user answered ${userResponse.status}`);
  }
  const profile = (await userResponse.json()) as Record<string, unknown>;

  let entries: GitHubEmailEntry[] | null = null;
  try {
    const emailsResponse = await fetchImpl(`${GITHUB_API}/user/emails`, { headers });
    if (emailsResponse.ok) {
      const body: unknown = await emailsResponse.json();
      if (Array.isArray(body)) entries = body as GitHubEmailEntry[];
    }
  } catch {
    entries = null;
  }

  const { email, verified } = pickGitHubEmail(profile.email, entries);
  return { ...profile, email, email_verified: verified };
}
