import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  acceptsProviderEmail,
  fetchGitHubProfile,
  pickGitHubEmail,
} from "@/lib/auth/provider-email";

/**
 * The sign-in refusal for an address the provider has not verified, offline.
 *
 * The cells that matter are Google with `email_verified: false` and a GitHub
 * address `/user/emails` does not mark verified. The rest assert that each
 * refusal stays that narrow: a Google profile missing the claim, or a provider
 * that has no such claim at all, must still sign in, or the guard becomes a
 * lockout for everybody. GitHub's `/user/emails` is a mocked `fetch`.
 */
describe("acceptsProviderEmail", () => {
  it("accepts a Google profile whose address is verified", () => {
    assert.equal(acceptsProviderEmail("google", { email_verified: true }), true);
  });

  it("refuses a Google profile whose address is not verified", () => {
    assert.equal(acceptsProviderEmail("google", { email_verified: false }), false);
  });

  it("accepts a Google profile that carries no verified claim", () => {
    assert.equal(acceptsProviderEmail("google", {}), true);
    assert.equal(acceptsProviderEmail("google", undefined), true);
    assert.equal(acceptsProviderEmail("google", null), true);
  });

  /*
   * GitHub's claim is the one `fetchGitHubProfile` writes, so the rule is the
   * reverse of Google's: only an explicit `true` passes, and a missing claim
   * means the check did not run.
   */
  it("accepts a GitHub profile only when the address is marked verified", () => {
    assert.equal(acceptsProviderEmail("github", { email_verified: true }), true);
    assert.equal(acceptsProviderEmail("github", { email_verified: false }), false);
    assert.equal(acceptsProviderEmail("github", {}), false);
    assert.equal(acceptsProviderEmail("github", undefined), false);
  });

  it("leaves a provider with no such claim alone", () => {
    assert.equal(acceptsProviderEmail(undefined, { email_verified: false }), true);
    assert.equal(acceptsProviderEmail("other", {}), true);
  });
});

describe("pickGitHubEmail", () => {
  const entries = [
    { email: "second@example.test", primary: false, verified: true },
    { email: "primary@example.test", primary: true, verified: false },
  ];

  it("takes the primary entry and reports its own verified flag", () => {
    assert.deepEqual(pickGitHubEmail(null, entries), {
      email: "primary@example.test",
      verified: false,
    });
  });

  /*
   * Not "the first verified entry": that would quietly store a different
   * address from the one the reader uses on GitHub.
   */
  it("does not swap an unverified primary for a verified secondary", () => {
    assert.equal(pickGitHubEmail(null, entries).email, "primary@example.test");
  });

  it("falls back to the first entry when none is primary", () => {
    assert.deepEqual(
      pickGitHubEmail(null, [{ email: "only@example.test", primary: false, verified: true }]),
      { email: "only@example.test", verified: true },
    );
  });

  it("checks a public address against the list, case-insensitively", () => {
    assert.deepEqual(pickGitHubEmail("Second@Example.test", entries), {
      email: "Second@Example.test",
      verified: true,
    });
    assert.deepEqual(pickGitHubEmail("absent@example.test", entries), {
      email: "absent@example.test",
      verified: false,
    });
  });

  it("verifies nothing when the list could not be read", () => {
    assert.deepEqual(pickGitHubEmail("public@example.test", null), {
      email: "public@example.test",
      verified: false,
    });
    assert.deepEqual(pickGitHubEmail(null, null), { email: null, verified: false });
    assert.deepEqual(pickGitHubEmail(null, []), { email: null, verified: false });
  });

  it("treats a missing verified field as unverified", () => {
    assert.equal(pickGitHubEmail(null, [{ email: "a@example.test", primary: true }]).verified, false);
  });
});

/** A `fetch` that answers the two GitHub endpoints from fixtures and counts calls. */
function mockGitHub(user: { status: number; body: unknown }, emails: { status: number; body: unknown }) {
  const calls: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const answer = url.endsWith("/user/emails") ? emails : user;
    return new Response(JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { impl, calls };
}

describe("fetchGitHubProfile", () => {
  const user = { id: 42, login: "zz-reader", name: null, email: null, avatar_url: "" };

  it("refuses a private address whose primary entry is unverified", async () => {
    const { impl, calls } = mockGitHub(
      { status: 200, body: user },
      { status: 200, body: [{ email: "claim@example.test", primary: true, verified: false }] },
    );
    const profile = await fetchGitHubProfile("token", impl);
    assert.equal(profile.email, "claim@example.test");
    assert.equal(profile.email_verified, false);
    assert.equal(profile.login, "zz-reader");
    assert.equal(acceptsProviderEmail("github", profile), false);
    assert.deepEqual(calls, ["https://api.github.com/user", "https://api.github.com/user/emails"]);
  });

  it("accepts a private address whose primary entry is verified", async () => {
    const { impl } = mockGitHub(
      { status: 200, body: user },
      { status: 200, body: [{ email: "real@example.test", primary: true, verified: true }] },
    );
    const profile = await fetchGitHubProfile("token", impl);
    assert.equal(profile.email, "real@example.test");
    assert.equal(acceptsProviderEmail("github", profile), true);
  });

  it("checks a public address too, with one emails request", async () => {
    const { impl, calls } = mockGitHub(
      { status: 200, body: { ...user, email: "public@example.test" } },
      { status: 200, body: [{ email: "public@example.test", primary: true, verified: true }] },
    );
    const profile = await fetchGitHubProfile("token", impl);
    assert.equal(acceptsProviderEmail("github", profile), true);
    assert.equal(calls.filter((url) => url.endsWith("/user/emails")).length, 1);
  });

  it("refuses when the emails list is unreadable", async () => {
    const { impl } = mockGitHub(
      { status: 200, body: { ...user, email: "public@example.test" } },
      { status: 404, body: { message: "Not Found" } },
    );
    const profile = await fetchGitHubProfile("token", impl);
    assert.equal(profile.email_verified, false);
    assert.equal(acceptsProviderEmail("github", profile), false);
  });

  it("throws rather than building a profile from a failed /user", async () => {
    const { impl } = mockGitHub(
      { status: 401, body: { message: "Bad credentials" } },
      { status: 200, body: [] },
    );
    await assert.rejects(fetchGitHubProfile("token", impl));
  });
});
