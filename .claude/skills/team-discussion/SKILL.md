---
name: team-discussion
description: How the main session handles every request in this repo, as the owner requires - discuss it with tech-lead and the agents whose areas it touches, decide, assign each accepted piece to the owning agent, review and prove, then report. Use at the start of every request, including questions and small fixes.
---

# Every request goes through the team

Source of truth: the "Every request goes through the team" section of the root
`CLAUDE.md`. If this file and that section disagree, that section wins and this
file should be fixed.

The main session is the **engineering manager**. It coordinates; the agents in
`.claude/agents/` hold the expertise and do the building.

## 0. Model and effort: Haiku, Sonnet or Opus, always the newest

The owner's rule, to keep usage low: the main session runs on **Opus**
and does the thinking (discussion synthesis, decisions, briefs, coaching);
each delegated task runs on the cheapest model that will get it right first
time. Name models only by alias: `haiku`, `sonnet`, `opus`. An alias moves to
each new release by itself; a versioned ID (`claude-sonnet-X-Y`) stays on the
old one until somebody edits every file, so never write one here, in `CLAUDE.md`
or in an agent's frontmatter.

- **Default: Sonnet.** Every agent's frontmatter sets
  `model: sonnet` and a default `effort`, so a plain delegation is
  already the newest Sonnet. Ordinary builds, reviews and discussion stay here; do
  not pass `model`.
- **Step down to Haiku** by passing `model: "haiku"` on that call when the
  task is easier than an ordinary build:
  - a one-line or copy change whose file and wording are already decided;
  - a lookup or inventory ("which files use X", "list the columns of Y");
  - running named checks and reporting pass/fail, with no diagnosis expected;
  - a commit or push whose message and files are already decided.
  If a Haiku attempt fails, rerun it on Sonnet; do not retry on Haiku.
- **Step up to Opus** by passing `model: "opus"` on that one call (the
  main session's own family). Escalate when:
  - the design spans two or more areas (schema, descriptor and UI together);
  - it touches auth, grants, RLS, `proxy.ts`, CSP or sanitising;
  - it is a schema delta or any write to live rows;
  - debugging has no known cause after one Sonnet pass;
  - a Sonnet attempt failed review twice (escalate, do not try a third time);
  - it is the final review behind a security-sensitive change.
- **Effort**, passed per call when it differs from the agent's default:
  `low` for discussion, verification runs, commits and every Haiku call; `medium` for ordinary
  builds and reviews; `high` for Opus work (security review, schema or
  live-DB work, unknown-cause debugging). `xhigh`/`max` only on the owner's word.
- **Briefs are where Opus earns its cost.** An agent succeeds first time
  when the brief carries: the goal and the decisions already made (so it does
  not reopen them); the exact files to touch and the files that are off
  limits; the traps that apply, one line each from the `CLAUDE.md` files; the
  exact proof commands, marking which need `npm run dev` or
  `--conditions=react-server`; a "no live data unless stated" line; the report
  format (pass/fail per command, files changed, open questions) and a word
  limit (about 150 for discussion, 200 to 400 for builds).
- **Cheaper beyond the model.**
  - Write the shared context once to a brief file in the scratchpad and point
    every agent at it, adding only its own question.
  - Run discussion read-only and in parallel, in one message.
  - Ask for verdicts and `file:line`, never code recaps.
  - Consult only the agents whose areas the request touches (`tech-lead`
    always).
  - Continue an agent with a message while its context is still relevant
    instead of starting a new one.
  - Review once on the combined diff, not piece by piece.
  - Skip the UI harnesses when no UI path changed.
- **Coach a failed attempt.** When an agent's work fails review, send it the
  findings with the exact fix expected. Do not do the fix yourself, and do not
  restart the agent from nothing.

## Security requests: Cloudflare's `security-audit` skill

Any request to check, review, audit or pen-test security goes through
`.claude/skills/security-audit/` (vendored from Cloudflare; `VENDORED.md`).
Load it with the Skill tool before briefing anyone, and pick its mode the way
its `SKILL.md` says:

- **Guidance mode** -- a security question, one change, one alert, one area.
  Run the usual discussion below with `security-engineer` (who reads the skill's
  `SKILL.md` and the reference files for the surface) plus the owner of that
  area. Findings come back as `confirmed` / `needs_validation` / `rejected`.
- **Full audit mode** -- "check the security" of the site as a whole, an audit,
  a pen test, or a request for a report. The main session runs the skill's six
  phases itself, because agents here cannot start agents. Recon and the
  coverage ledger are the main session's; the hunters are `security-engineer`
  plus the owner of each ledger unit (`admin-engineer` for `/admin` and server
  actions, `data-engineer` for RLS, grants and storage, `frontend-engineer` for
  rendered HTML and client components, `perf-seo-engineer` for twins, caching
  and `llms.txt`, `release-engineer` for CI and Vercel); each candidate gets a
  fresh verifier that did not find it, as the skill requires; `tech-lead`
  reviews the final records. Escalate the verifiers and the final review to
  Opus (step 0: security-sensitive).

This repo's limits override anything in the skill's execution guidance:
everything reads the **live production database**, so an audit is read-only
source review. No `scripts/` harness that writes, no `npm run dev`, no request
to the live site beyond a plain read-only GET, nothing holding
`STORAGE_POSTGRES_URL`, unless the owner says so for that run. Output goes to
`~/security-audit-skill/ridwaanhall-com/run-N`, never into the repo; validate
it with the skill's `validate-coverage-ledger.cjs` and `validate-findings.cjs`.
The report to the owner names each `confirmed` finding, its fix and its owner;
fixes then go through the normal assign/review/prove steps below.

## 1. Discuss (parallel)

Pick the agents from the ownership tables in the root `CLAUDE.md` and in
`.claude/agents/tech-lead.md`. Always include `tech-lead`. Add:

- the owner of every area the request touches (`frontend-engineer`,
  `admin-engineer`, `data-engineer`, `perf-seo-engineer`, `release-engineer`);
- `security-engineer` for auth, grants, anything made public, data exposure,
  secrets or the schema;
- `qa-engineer` for how the change will be proved.

Send them in **one message, in parallel**, each with the same brief:

- the owner's request in their words;
- what the session already knows (facts found, data measured, constraints), so
  no agent re-derives it;
- the question for that agent: for each proposed piece, **accept, reject or
  change**, with the reason, the files it would touch, the risks from its
  `CLAUDE.md`, and the proof it would want.

Discussion agents only read. They do not edit.

## 2. Decide

Merge the answers into a table: piece, verdict, owner, reason. Where agents
disagree, or the piece is the owner's call (stored copy, what becomes public,
spend figures, destructive data changes), ask the owner. Do not settle it
yourself.

## 3. Assign

Each accepted piece goes to the agent that owns its files, with a complete
brief: what to build, the decisions already made, the files, and the proof to
run. One writer per set of files. Pieces that touch different files may run in
parallel; pieces that share files run one after another.

## 4. Review and prove

- `tech-lead` reviews the combined diff against the root `CLAUDE.md` traps.
- `security-engineer` reviews anything touching auth, data exposure or schema.
- `qa-engineer` runs `verify-change` and reports with evidence.

Fix what they find through the owning agent, then review again.

## 5. Report

Say who was consulted and what each said, what was decided and why, who built
what, and what proves it. For any UI or UX change, the report carries
screenshots of the changed screens (dark and light, 375px and desktop), sent
with `SendUserFile` so the owner can review the look, as `verify-change`
step 3 describes. Nothing is committed, pushed, opened as a PR or
merged until the owner asks; then `release-engineer` does it with
`ship-change`.
