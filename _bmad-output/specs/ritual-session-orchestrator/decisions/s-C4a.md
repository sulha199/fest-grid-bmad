# Decisions for slice C4a (Story 11.23)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge by hand; a merge to master deploys production. The owner merges every pull request. (owner, 2026-11-30, standing rule from slice C2)
- No production database, no AWS, no writer credential, no real captions, no paid scrape, no Gemini run. (owner, 2026-12-16, slice prompt)
- The repository is public: no real post URLs, captions, account or event names, post ids, keys, tokens or database URLs in any committed file or PR text. Fictional fixtures only. Phone numbers are personal data. Stage named files only. (owner, 2026-12-16, slice prompt)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master: compare against a baseline taken on a clean `origin/master`; do not claim green without it. (owner, 2026-12-16, slice prompt)
- Parallel work: slice C6a (branch `claude/p-12-5`, PR #313) may be in flight. Shared files that can conflict: `sprint-status.yaml`, `epics.md`, `prd.md`, `festgrid-architecture-spine.md`, `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports), `packages/domain/src/public-api.test.ts`, `docs/badges/domain-coverage.json` (regenerate with `pnpm coverage:badge` only if coverage moves, after merging master). Keep edits to those files minimal; merge `origin/master` before every push. PR #313 should merge before this slice's PR; say so in the PR body. (owner, 2026-12-16, slice prompt)
- The diff touches the AI-processor path, so merging deploys production: say so in the PR body. (owner, 2026-12-16, slice prompt)
- Story status in `sprint-status.yaml`: never set `done`; the owner decides. (owner, 2026-12-16, slice prompt)

## Shared references

- `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, row C4a and the manifest
- `_bmad-output/planning-artifacts/epics.md`, "Story 11.23: Tier merge in shadow mode"
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`, "Story 11.23 (new)"
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, "Tier Merge after Extraction" (FR137, Section 3.7, round 4), Section 4.23 (EventTier), FR142 (Data Backfills)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-62 (tier merge, contest words), AD-58 (stage, display flags), AD-60 (post-extraction call), AD-61 (frozen prompts, fingerprint ratchet)
- `_bmad-output/implementation-artifacts/11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet.md`, "Dev Agent Record" and Dev Notes (what Story 11.4 built: `event-tiers.ts`, `participationMode`, `registrationAudience`, the `STAGE_WRITES_ENABLED` switch pattern)

## Story 11.23 (Tier merge in shadow mode)

- Decided in the proposal and the PRD, do not re-ask: shadow first; the switch ships OFF; existing events are never merged; no extra model request; FR142 (no tier merge on existing events). (sprint change proposal 2026-12-12, PRD Section 3.7 round 4)
- One pure domain function in `packages/domain`, 100% unit tested with fictional fixtures including every PRD example; it applies PRD 3.7 round 4 exactly (same umbrella; closed-class token in every variant part including age and gender classes; same main dates; same place, geocoded place else normalised text; half rule on `participationMode` with a tie merging and a passing `compete` event joining; contest-word rule from AD-62, whole word, case-insensitive; `VENDOR`/`SPONSOR` counts as `spend`; `MIXED` never). (epics.md Story 11.23, AD-62)
- Plug-in point: after the post-extraction call of Story 11.4 (`apps/backend/src/lib/ai-processor/post-extraction-call.ts`, `runPostExtractionCall`), on NEW extractions only. (owner, 2026-12-16, slice prompt)
- New env switch with the same pattern as `STAGE_WRITES_ENABLED` (off by default, one log line, env read once); documented where `STAGE_WRITES_ENABLED` is documented (`docs/infrastructure/2-backend.md`). The NAME is an open question for the gate (below). (owner, 2026-12-16, slice prompt)
- With the switch off: every decision is logged per post (merge or no merge, and the FIRST failing condition), data unchanged, no extra request. The log line carries counts and condition names only: no captions, no account or event names, no post ids in the committed log-format examples. It must be usable by Story 11.24. (owner, 2026-12-16, slice prompt)
- The frozen prompts, their fingerprints and `maxOutputTokens` do not change; the fingerprint ratchet stays green (four frozen fingerprints unchanged). If the merge needs anything from the model that is not already returned: STOP and ask the owner. (owner, 2026-12-16, slice prompt)
- Process tier is Full. Any database write, GraphQL schema change or auth change is raised at the gate. (epics.md Story 11.23; owner, 2026-12-16)
- `docs/infrastructure/` is updated only if a service, queue, Lambda, scraper, database, host or library is added (CLAUDE.md section 4); the new switch is documented in `docs/infrastructure/2-backend.md`. (CLAUDE.md, owner slice prompt)
- Out of scope: Story 11.24 (shadow run, switch decision, local), Stories 11.14 and 11.10 (slice C4), Stories 11.11 and 11.15 (backfill, local), turning any switch on. (execution-slices manifest)

### Open questions for the Pre-Coding Approval Gate (NOT decided: a child must not apply these; the root session never answers them, only the owner does)

1. Name of the switch. Recommendation: `TIER_MERGE_ENABLED` (same family as `STAGE_WRITES_ENABLED`; off when unset).
2. Does the shadow log also record the would-be tiers? Recommendation: yes, counts only (tier count, number of priced tiers, number of `VENDOR`/`SPONSOR` tiers), never labels or prices.
3. Log level and where Story 11.24 reads it. Recommendation: one `info` line per multi-event post in the AI-processor Lambda log group, a stable key=value format, read later with a CloudWatch Logs Insights query by the owner's local session.
4. Any PRD example the function cannot satisfy exactly: raised by the dev child if found, escalated, not decided.

### Relayed answer 2026-12-16 (owner)

- Question: Story 11.23, "same place" condition. PRD 3.7 and AD-62 say same geocoded place of the main schedules, else the same normalised location text, but the plug-in point (after `runPostExtractionCall`) runs BEFORE geocoding, so no event has a geocoded place there. Which should the story specify?
- Answer: Text only at the plug-in point (Recommended). Decide right after `runPostExtractionCall` on the payload events, comparing normalised main-schedule location text only. No geocode call, no reordering. The function still implements and unit-tests the geocoded-place branch through an optional geocoded-place key per event, but the shadow log tests the text rule only; record this as a documented gap for Story 11.24. A different or missing place blocks the merge. (owner, chosen in a popup in this session, 2026-12-16)
- Request: 51f05577-cdbf-442c-b464-b14a7c42c304

### Relayed answers 2026-12-16 (owner, chosen in a popup in this session, to the gate items of Story 11.23)

- Gate items 1 to 3: agreed as in the story. Switch name `TIER_MERGE_ENABLED` (AI-processor Lambda only, default off, nothing in this story turns it on). The shadow log also records the would-be tiers as counts only (`tiers`, `priced_tiers`, `vendor_sponsor_tiers`, never labels or prices). One `console.info` line per multi-event post in the AI-processor Lambda log group, stable `key=value` format as in the story (AC 9), read by Story 11.24 with a CloudWatch Logs Insights query. The post id appears in the runtime line only, never in a committed example.
- Gate item 4: use the story's reading. The umbrella is the text before " - " or ":"; the PRD example "3K Fun Run" and "5K Race" is shorthand for names with an umbrella (for example "City Run - 3K Fun Run"); the same two names without an umbrella do not merge (pinned by a test). No change of the PRD or AD-62 rule.
- Gate item 5: the closed-class token list of the story (Dev Notes table) is approved as written. One exported constant in `tier-merge.ts`.
- Gate item 6: the six rule meanings of the story (Dev Notes "Rule meanings, for the gate", items 1 to 6) are approved as written.
- Requests: gate-11.23-1797401538534-1 (items 1 to 6 answered one by one; the whole-gate Approve is asked separately).

### Gate approval 2026-12-16

- Pre-Coding Approval Gate: approved by the owner on 2026-12-16 (chosen in a popup in this session: "Approve"), after items 1 to 6 were answered one by one. Request: gate-11.23-1797401538534-1.

### Relayed answer 2026-12-16 (owner, chosen in a popup in this session)

- Question: Code review of Story 11.23 found 0 decision-needed, 2 patch (both test gaps: the `tieOther` case never tests a real mode tie; the off-switch test does not compare the whole enqueued message, AC 12), 4 defer (backlog FIND-261216-vpd), 17 dismissed. How to handle the 2 patches?
- Answer: Apply every patch (Recommended): fix both test gaps now, no per-finding confirmation, defer items untouched. Test-only; no change to an AC, scope or architecture. (owner, 2026-12-16)
- Request: c64fe537-792b-45e2-86b9-183f98d87975

### Relayed answer 2026-12-16 (owner, chosen in a popup in this session)

- Question: Story 11.23, the pipeline stopped after the review: both patches are applied, but the story status is `review` while the script expects `done`. The slice prompt said never to set `done`. Which way?
- Answer: Allow the child to set done. The review child may write status `done` in the story file and in `sprint-status.yaml` for Story 11.23 once no review item is open; this changes the slice prompt's "never set done" for this story, by the owner's choice. The owner can set it back. Merging the pull request stays with the owner. (owner, 2026-12-16)
- Request: popup in the root session, no request id

## Closing record 2026-12-16 (root session)

- Story 11.23 finished; slice review 1: clean (one reviewer pass, no reviewer subagents; none of the three layers ran). No pull request opened yet (owner decides).
- The root set the status `done` of Story 11.23 by hand in the story file and `sprint-status.yaml`, within the owner's choice of 2026-12-16 ("allow the child to set done"), because the review step did not move the status after resume. The owner can set it back.
- Usage (`usage-summary.ts`): children 4 sessions, 18.66M tokens, US$5.92; deciders 2 calls, US$0.41; orchestrator about US$5.44 (estimate); all-in about US$11.77; overhead / children by cost 0.99. Lines changed: source 1,164 (code 409, tests 755), docs 569. Lines per US$: children 196.7, all-in 98.9.

### Merge instruction 2026-12-16 (owner, typed in this session)

- "merge saat hijau": the owner asks that PR #335 (Story 11.23) be merged once CI is green. This is the owner's own instruction for this one pull request and replaces, for it only, the standing rule that the owner merges by hand. It is not a standing delegation for other pull requests. Merging deploys production; the switch `TIER_MERGE_ENABLED` stays off. PR #313 (slice C6a) was not yet merged when this was given. (owner, 2026-12-16)
