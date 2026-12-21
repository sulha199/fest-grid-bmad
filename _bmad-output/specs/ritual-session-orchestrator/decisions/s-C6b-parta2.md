# Decisions for batch s-C6b-parta2 (Story 12.10 part A2: tiered reveal budget and retryAfterSeconds, API only)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written here without asking, and asks about everything else.
Continues `decisions/s-C6b-partb.md` (the owner's gate answers 1 to 24 and the gate approval are recorded there; READ its Story 12.10 section) and `decisions/s-C6b-parta.md`.

## For every story in this batch

- Never merge by hand; a merge to master deploys production. The owner merges every pull request. Never pass `--merge`. (owner, standing rule)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. (owner, standing rule)
- The repository is public: no real captions, post URLs, account or event names, phone numbers, keys, tokens or database URLs in any committed file, PR text or decisions file. Fictional fixtures only; phones in fixtures are fictional too. Phone numbers are personal data (`_bmad-output/project-rules/security.md`). Stage named files only, never a directory. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) failed on a clean Linux master in 2026-12: compare against a baseline taken on a clean `origin/master`; do not claim green without it. (owner, standing rule)
- A violation reported by the first real axe or e2e run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline. Browser proof comes from CI only. Manual visual checks stay "NOT done" unless someone really ran them. (owner, standing rule)
- Merge `origin/master` into the branch (merge, never rebase) before every push; check that the merge succeeded. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. (owner, standing rule)
- Story status in `sprint-status.yaml`: never set `done`; the owner decides. (owner, standing rule)
- Out of scope, never touch: Story 12.5a "Read the registration options and show the register call to action in the bar" (slice C6c), Story 12.4a, Story 12.6, any local slice (L1, L2, L3, L4, L6, L7), extraction code, `design-artifacts/`. (owner, slice prompt 2026-12-18)
- Questions to the owner: the root session has AskUserQuestion and puts each question to the owner in a popup, one at a time. The Pre-Coding Approval Gate is never answered by the root or the decider: the owner approves it, and the approval is recorded in the story file before dev starts. (owner, standing rule)
- Open review patches: NO owner answer exists yet for this batch. After each review round the root asks the owner what happens to the open patches (fix them, or leave as action items) and records the answer here under the story, with its provenance. The decider must not reuse an answer from another batch (slice C6a lesson: "apply every patch" was reused wrongly). (owner, slice prompt 2026-12-18)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.8: Detect registration phones deterministically, scrub free text and delete them after the event", "Story 12.9 (merged into Story 12.8): Delete registration phones after the event ends (retention sweep)", "Story 12.10: Add WhatsApp and phone actions with a message preview, revealed on action, and the `/go/` ratchet", "Story 12.11z (merged into Story 12.10): Ratchet: the event detail renders organizer or scraped destinations only as `/go/` links"
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` and `epic-11-readiness.md` (carry their corrections into each story)
- PRD `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: FR133 (privacy amendment, PLANNED), FR131 to FR134, sections 3.16, 3.19, 4.22, 4.23, 5 Security (grep, relevant sections only)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-55, AD-56, AD-57, AD-7, AD-8, AD-29
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)", and the area rules in `_bmad-output/project-rules/` (security.md, backend-database.md, testing.md; frontend-ui.md for 12.10)
- `packages/graphql-select/retention-sql.ts` (`buildEventWithinRetentionCondition`: the sweep uses its negation, never a second definition), `apps/web/src/lib/trusted-proxy-headers.ts`, `apps/backend/src/schema/outbound-links.graphql`
- `_bmad-output/project-rules/frontend-ui.md` (design tokens, UI rules, accessibility rules), `apps/web/src/app/go/`, `apps/web/src/features/go/`, `docs/infrastructure/` if a web hosting fact changes, the story file of part A (`12-10-...md`, AC 12 is part B)

## Story 12.10 (Add WhatsApp and phone actions with a message preview, revealed on action, and the /go/ ratchet), part A2

- Scope of THIS batch: the section "Part A2 (API)" of the story file only (ACs A2.1 to A2.9, tasks A2-T1 to A2-T9): the tiered per-IP reveal budget (default `10/5,30/60,120/720,200/1440`, setting `REGISTRATION_CONTACT_BUDGET_TIERS`), `retryAfterSeconds` (nullable Int) on the results of `revealRegistrationContact` and `resolveOutboundLink` when `RATE_LIMITED`, schema and generated files, tests, docs. API only: it changes NO web code and NO web GraphQL document. Part B (the web, ACs B1 to B15, tasks B1 to B10) is NOT built in this batch and its tasks stay unchecked. The gate is approved (owner, 2026-12-21; see `decisions/s-C6b-partb.md`). (owner)
- Branch `claude/s-C6b-parta2` is stacked on `claude/s-C6b-partb` (it carries the story file and the decisions); master already holds part A (pull request 373, merged). The pull request of this batch is API-only; it is merged and deployed (`deploy-infrastructure` green) BEFORE any part B pull request. The pull request is opened only when the owner asks. Never add a `check:graphql-skew` exception. (owner)
- Status after dev: in-progress
- Status after review: in-progress
- (note on the two lines above: the story stays `in-progress` while part B is open; never `done` by a child or the root; owner rule of 2026-12-18 for the multi-part story, applied by the root to part A2)
- Owner's answers that shape part A2: tiers 10 per 5 minutes, 30 per hour, 120 per 12 hours, 200 per day; a request refused by one tier writes nothing in the other tiers (question 22); a rare extra slot under parallel calls is accepted, keep the existing compare-and-swap limiter (question 23); the reveal mutation also returns `retryAfterSeconds` because the tile shows a static "try again in N seconds/minutes/hours" (question 24 as changed at the gate approval). (owner)
- Open review patches: NO owner answer yet; after each review round the root asks the owner what happens to the open patches and records the answer here. The decider never reuses an answer from another batch or story.
- Not done by rule (keep in the story file): the gateway source-IP check (AWS, owner local step), the Vercel visitor-IP header check, any browser or device proof, the production database, the paid scrape, the Gemini run.
- Review round 1 of part A2 (commit ce74425; 0 decision-needed, 6 patches, 3 deferred, 13 dismissed). Owner (popup 2026-12-21, "Perbaiki semua 6"): APPLY EVERY PATCH of the round (stale docs, schema comment wording, weak tests, A2.8(e) test gaps, the two unevidenced ticks A2-T7.2 and A2-T9.1, the takeFixedWindowSlots comment); deferred items are not touched. The story stays `in-progress` (part B is open). This answer covers this round only; a later round asks again.

### Relayed answer 2026-12-21 (owner)

- Question: Code review of Story 12.10 part A2 (commit ce74425, API only) is done. 0 decision-needed, 6 patch, 3 defer, 13 dismissed. Findings are written to the story file under 'Review Findings (Part A2)'. The 6 patches: (1) stale docs: 2-backend.md Limiter bullet, security.md per-IP budget rule, spine AD-7 and AD-55 status, PRD FR132 lacks retryAfterSeconds; (2) schema comments say retryAfterSeconds 'never says which tier', but it does identify the tier and is only a lower bound, so reword; (3) weak tests: the burst test asserts exactly 3 (use <= 3), a loose '300 or null' assertion, a write-order test that doesn't check order, two wrong comments; (4) A2.8(e) gaps: no caller test for RATE_LIMITED with null seconds, and SERVICE_UNAVAILABLE is not tested through the two callers; (5) the story ticks A2-T7.2 and A2-T9.1 without the evidence, so qualify them; (6) a comment in takeFixedWindowSlots understates that a retry can falsely refuse. What should happen to these open patches?
- Answer: Apply every patch
- Request: 876672b1-4215-4497-9f2a-b2861019046d
- Closing (2026-12-21): the pipeline finished the batch (dev, one review round, six patches fixed, lint and build passed). Pull request 375 (API only) was opened on the owner's word ("Buka PR A2"); the owner merges it. Part B runs as the rest of batch `s-C6b-partb` (branch `claude/s-C6b-partb`) only after the owner has merged pull request 375 and its `deploy-infrastructure` job is green; then `origin/master` is merged into the part B branch first and the diff is checked for brought-back code.

