import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { describe, it } from "node:test";

import { capReached, fingerprint, SEND_CAPS } from "./send-caps";

const { contact, guestbook } = SEND_CAPS;

/*
 * The counts are what has already been sent inside each window, so a cap is
 * reached when one more would exceed it: at the limit, not past it. Asserted
 * at the boundary on both sides for every cap, because an off-by-one here is a
 * cap that lets one extra email through or refuses the first.
 */
describe("capReached", () => {
  it("lets the first send of the day go", () => {
    assert.equal(capReached(contact, { total: 0, recipient: 0, ip: 0 }), null);
    assert.equal(capReached(guestbook, { total: 0, recipient: 0, account: 0 }), null);
  });

  it("refuses the contact auto-reply at each of its caps, and only there", () => {
    const under = { total: 99, recipient: 0, ip: 2 };
    assert.equal(capReached(contact, under), null);
    assert.equal(capReached(contact, { ...under, total: 100 }), "total");
    assert.equal(capReached(contact, { ...under, recipient: 1 }), "recipient");
    assert.equal(capReached(contact, { ...under, ip: 3 }), "ip");
  });

  it("refuses guestbook mail at each of its caps, and only there", () => {
    const under = { total: 99, recipient: 0, account: 19 };
    assert.equal(capReached(guestbook, under), null);
    assert.equal(capReached(guestbook, { ...under, total: 100 }), "total");
    assert.equal(capReached(guestbook, { ...under, recipient: 1 }), "recipient");
    assert.equal(capReached(guestbook, { ...under, account: 20 }), "account");
  });

  it("skips a cap whose count was not supplied, rather than guessing it", () => {
    // A request with no IP, or a send with no account behind it.
    assert.equal(capReached(contact, { total: 0, recipient: 0 }), null);
    assert.equal(capReached(guestbook, { total: 0, recipient: 0 }), null);
  });

  it("ignores a count for a cap the family does not have", () => {
    assert.equal(capReached(contact, { total: 0, recipient: 0, account: 1_000 }), null);
    assert.equal(capReached(guestbook, { total: 0, recipient: 0, ip: 1_000 }), null);
  });

  it("names the widest cap when several are reached at once", () => {
    assert.equal(capReached(contact, { total: 100, recipient: 1, ip: 3 }), "total");
    assert.equal(capReached(guestbook, { total: 0, recipient: 1, account: 20 }), "account");
  });

  it("holds the windows the caps were decided with", () => {
    assert.equal(contact.ip?.windowSeconds, 60 * 60);
    assert.equal(contact.recipient.windowSeconds, 24 * 60 * 60);
    assert.equal(guestbook.recipient.windowSeconds, 10 * 60);
    for (const caps of [contact, guestbook]) assert.equal(caps.total.windowSeconds, 24 * 60 * 60);
  });
});

describe("fingerprint", () => {
  const secret = "unit-test-secret";

  it("is what the column's check constraint accepts", () => {
    assert.match(fingerprint("someone@example.com", secret), /^[0-9a-f]{64}$/);
    assert.match(fingerprint("2001:db8::1", secret), /^[0-9a-f]{64}$/);
  });

  it("is a domain-labelled HMAC-SHA256, not something merely shaped like one", () => {
    const expected = createHmac("sha256", secret).update("email-send:abc").digest("hex");
    assert.equal(fingerprint("abc", secret), expected);
  });

  it("is not the plain sha256 a dictionary of addresses or IPs would reverse", () => {
    const plain = createHash("sha256").update("abc").digest("hex");
    assert.notEqual(fingerprint("abc", secret), plain);
  });

  it("depends on the secret, so a leaked row is useless without it", () => {
    assert.notEqual(fingerprint("203.0.113.7", secret), fingerprint("203.0.113.7", "another-secret"));
  });

  it("treats one inbox written two ways as one recipient", () => {
    assert.equal(fingerprint("  Someone@Example.COM ", secret), fingerprint("someone@example.com", secret));
  });

  it("keeps different recipients apart, and never stores the address", () => {
    const hash = fingerprint("someone@example.com", secret);
    assert.notEqual(hash, fingerprint("someone.else@example.com", secret));
    assert.ok(!hash.includes("someone"));
  });
});
