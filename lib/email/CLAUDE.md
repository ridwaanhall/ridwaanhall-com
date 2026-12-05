# Email

Guidance for working in `lib/email/`. The root `CLAUDE.md` covers everything that applies everywhere.

## Other things worth knowing here

- **Mail to anyone but the owner is capped.** `claimSend` in
  `lib/email/send-caps.ts` counts sends in `app.email_send` under an advisory
  lock, so concurrent requests cannot all pass. The contact auto-reply allows 3
  per IP an hour, 1 per recipient a day and 100 a day in all. Guestbook receipts
  and replies keep the 5-a-minute posting brake and add 20 per account a day,
  1 per recipient every 10 minutes and 100 a day in all. Over a cap, the owner
  is still notified and only the copy to the other person is skipped; a contact
  message is mailed, never stored, so the owner's notification is the record.
  The IP and the recipient are kept only as a keyed hash, never raw, because
  an unkeyed hash of an IPv4 address is reversed by trying them all.

- **An email's dark mode is an overlay, and an inline style outranks a class.**
  `lib/email/layout.ts` writes the light palette inline on every element and
  repaints it from one `<style>` block under `prefers-color-scheme: dark`. Every
  override needs `!important` or the whole dark theme is dead markup, and the
  block must stay **colour only**: a client that strips it — Gmail clipping a
  long message, Outlook, a text-only proxy — has to still receive a complete
  light email, so anything structural in there is what that reader loses.
  `scripts/check-emails.mjs` asserts both directions, and separately that the
  reply notification renders **no address at all**: its `Reply-To` is the owner
  precisely so two visitors never learn each other's addresses.
- **Guestbook mail routes on roles, not on addresses.** `is_superuser` and
  `is_staff` decide who is emailed —
  `lib/email/guestbook-plan.ts` is the whole rule as a pure function, with the
  matrix under test offline. The version before it asked whether the poster's
  address appeared in `CONTACT_EMAIL_RECIPIENT`, which is the owner's *inbox*
  and has no reason to match the address they sign in with, so the exclusion
  never fired. The two roles are not interchangeable: a superuser's own post
  notifies nobody, a staff member's still notifies the owner — and because
  superuser implies staff, the rule that suppresses the receipt covers both
  without naming both.
