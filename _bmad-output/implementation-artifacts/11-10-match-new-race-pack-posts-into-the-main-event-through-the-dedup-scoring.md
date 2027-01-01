---
baseline_commit: f1100eafa76858fe9aa8fa51061de88b06fe717d
---

# Story 11.10: Match new race-pack posts into the main event through the dedup scoring

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.10 (sprint-status key `11-10-match-new-race-pack-posts-into-the-main-event-through-the-dedup-scoring`)
- **Status:** done
- **Process tier:** Full. **Where:** cloud (slice C4, branch `claude/s-C4`; this story only). **Depends on:** Story 11.4 (done: it writes `core_event_name` and `activity_type`; 11.3 added the columns and the trigram index; 11.5 is done).
- **Created:** 2026-12-16 (bmad-create-story, `claude-sonnet-5-5`). Decisions file (tracked source): `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md` (sections "For every story in this batch" and "Story 11.10"). **One owner answer taken while creating this story** (popup, 2026-12-16): a confident race-pack match keeps the main event's primary post (see Dev Notes, "Owner answer recorded at story creation").
- **Source documents:** `epics.md` "Story 11.10"; `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.10, Story 11.2"; `sprint-change-proposal-2026-11-24-registration-extraction.md` (11.10 block, revision 2); `epic-readiness/epic-11-readiness.md` ("AC-4, 11.3 (new columns) and 11.10 (race-pack matching)"); spine AD-30 Rule 7, AD-60 rule 5, AD-58, AD-61; PRD `coreEventName` and `activityType` (Section 4) and Event Groups Section 3.20; Story 11.4 file; `backend-database.md` "Event dedup entry points".
- **Delivery (owner, standing rules):** one pull request on branch `claude/s-C4`, merged by the owner, never by hand. **The diff changes the dedup path (ingestion matcher and the enrich write), so merging deploys production: say so in the PR body.** Merge `origin/master` before every push. Story 11.14 is in this slice but waits for the owner's card prototype: **do not create, edit, estimate or touch it** (its `sprint-status.yaml` row, its story file, the card code). Do not change the rows or stories of slice C6a (Story 12.5) or L6 (Story 12.1b). Status in `sprint-status.yaml` is never set to `done` by an agent; the owner decides.

## Story

**As a** visitor,
**I want** a race-pack pickup post to join its main race event,
**So that** the list does not show the pickup as a separate event.

## Acceptance Criteria

**The search**

1. **A race-pack event is matched against main events.** When a new event has `activityType = 'RACE_PACK_COLLECTION'`, the matcher looks for the main event it belongs to, using the existing tier decision. Another pickup or a side activity is never treated as the main event.
2. **The name input is the core name.** The matcher uses the stored `core_event_name` where it exists and still runs for events without one.
3. **The candidate query can use the existing indexes.** No migration: `idx_events_core_event_name_trgm` (0106) and `idx_events_event_name_trgm` (0065) serve the query; a test proves the query shape.
4. **A pickup posted some days before the race can still be found.** The shared dedup constants, the backlog drain and the AI reviewer's floor are unchanged by this story.
5. **The date window value is proposed to the owner** on fictional fixtures only (no production data, no real caption); the real gap distribution is a local read-only step (Dev Notes, "Real gaps").
6. **Fallback to today's search.** When no main event is found, the existing search runs unchanged. A race-pack event with no main event is inserted exactly as before, with the display date Story 11.13 already gives it.

**The merge**

7. **A confident match merges without harming the main event (owner answer).** The pickup post is linked to the main event and its date is added as a non-main schedule. The main event's race-day schedule, name, slug, primary post, `activityType`, `coreEventName` and location are unchanged after the merge, and the display date is still the race day.
8. **An uncertain match queues a suggestion, as today.** The pickup is inserted as its own event with one `event_match_candidates` row; the moderator's accept (`resolveSuggestedMatch` to `mergeEvents`, winner = the main event) is unchanged.
9. **No Event Group.** A race-pack event merged into its main event joins no Event Group (Epic 13): this story writes nothing about groups.
10. **The decision log.** The `event_dedup_decision` line gains the fields `racePack` and `windowDays`, ids and numbers only, no name. `docs/infrastructure/7-event-dedup.md` documents them and a Logs Insights query by `racePack`.

**Never displayed, never changed**

11. **`coreEventName` is never displayed.** The ratchet `event-matching-inputs-not-exposed.ratchet.test.ts` stays green and unedited, and one new test proves the evidence the AI reviewer reads does not carry these inputs either.
12. **Frozen artefacts do not move; no new model call.** No prompt text, response schema, model ID, `maxOutputTokens` or fingerprint changes; the fingerprint ratchet, the request lock and the single-place ratchet stay green. A post costs the same number of requests as before. If the matcher needs anything from the model that is not already returned: **STOP and ask the owner.**
13. **No database, GraphQL or auth change.** No migration, no column, no index, no GraphQL type or field, no resolver, no auth path, no production data write. The only writes are the ones ingestion already makes. Anything that turns out to need one of these is raised at the gate, not built.
14. **One decision, shared by every caller.** The moderator re-extract preview and Apply reach the matcher through `evaluateIngestionMatch` and `writeIngestionDecision` (AD-40), so they get race-pack matching without code of their own; no second matcher is written (`backend-database.md`, "Event dedup entry points").
15. **Docs and diagram, same change.** `docs/infrastructure/7-event-dedup.md` and `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html` are updated. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` are **not** touched (no service, queue, Lambda, scraper, database, host or library is added: CLAUDE.md section 4).

## Tasks / Subtasks

- [x] **Task 1: Preflight (AC 12, 13)**
  - [x] 1.1 Branch `claude/s-C4` (exists); main checkout, never a worktree; merge `origin/master` before every push. Cloud setup: `scripts/cloud-db-setup.sh` and `npm install` in `mailbox-runner/` before the first check; config preset `all-claude-medium`.
  - [x] 1.2 Read the area rules (`backend-database.md`, `security.md`, `testing.md`), the Story 11.4 file "Dev Agent Record" and the files this story changes.
  - [x] 1.3 Take a **baseline on a clean `origin/master`** (rebuild `packages/domain` and `packages/database` dist first; backend tests through `run-check.ts`, not raw pnpm). Compare against `mailbox-runner/test-baseline.json` or this baseline; never claim green without it.
  - [x] 1.4 Do not start Task 2 until the Pre-Coding Approval Gate is approved. (Approved by the owner 2026-12-16, recorded in the decisions file.)
- [x] **Task 2: Domain, the race-pack helpers (AC 1, 2, 4, 5)**
  - [x] 2.1 New `packages/domain/src/events/race-pack-match.ts` (pure, dependency-free).
  - [x] 2.2 Export from `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports); `public-api.test.ts` loads it. 100% unit tests. Regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` only if coverage moves, after merging master.
- [x] **Task 3: Backend, the candidate search (AC 1 to 4, 6)**
  - [x] 3.1 In `match-event-to-existing.ts` add the race-pack search beside `findMatchingEvent`, sharing its scoring code (never copied).
  - [x] 3.2 The name condition is one exported builder so the test of AC 3 reads the same SQL the query runs.
  - [x] 3.3 `MatchSignals` gains `racePackLink` and `windowDays`. `drain-match-backlog.ts` and `dedup-review-apply.ts` are not edited.
  - [x] 3.4 `evaluateIngestionMatch` needs no change; a message without the new inputs (a pre-11.4 queued message) takes today's path.
- [x] **Task 4: Backend, the additive write (AC 7, 8)**
  - [x] 4.1 `set-event-primary-post.ts`: `EnrichOptions.racePackLink`; no notification for a linked pickup.
  - [x] 4.2 `write-ingestion-decision.ts`: pass `racePackLink`. The other branches are untouched.
  - [x] 4.3 `build-dedup-decision-log.ts` and its test: the new fields (AC 10).
- [x] **Task 5: Tests (AC 1 to 11, 14)** see Testing Requirements; every DB row a test creates is deleted by the test (row-count ratchet).
- [x] **Task 6: Docs and diagram (AC 15)**
  - [x] 6.1 `docs/infrastructure/7-event-dedup.md`: the race-pack search, the merge, the log fields and a Logs Insights query with placeholders.
  - [x] 6.2 `event-dedup-flow.html`: the race-pack branch and the status section at its foot. `backend-database.md`: one sentence in "Event dedup entry points". Spine AD-30 Rule 7: mark the race-pack matcher BUILT (one sentence). PRD markers and `epics.md` are left to the owner (hand-off list in the Dev Agent Record).
- [ ] **Task 7: Verify and deliver (AC 12, 13)** Verification Plan; PR body: production deploys because the dedup path changed; Story 11.14 untouched; nothing turned on; the owner merges.

## Dev Notes

### Architecture and technical constraints

- **Where the logic lives (`project-context.md`, Code Organization).** The pure helpers go to `packages/domain/src/events/race-pack-match.ts` (no `drizzle-orm`, no Node-only module, no React); the matcher SQL and the write stay in `apps/backend`. The helpers are exported so Stories 11.11 and 11.15 can reuse them.
- **Event dedup (AD-30 Rule 7; `backend-database.md`).** Extend `findMatchingEvent`, `decideMatchTier` and `event_match_candidates`; do not re-implement. `events.links` is a jsonb *string*: raw SQL over it unwraps with `#>> '{}'` (the existing query already does; do not touch it).
- **Frozen prompts (AD-61, AD-60 rule 5).** `coreEventName` and `activityType` are written by Story 11.4 and are matching inputs only. Nothing here edits a prompt, schema or fingerprint.
- **Pipeline (Gate 1 rule).** The matcher runs inside the existing DataIngestionQueue consumer (`processIngestionJob`); no new queue, Lambda or adapter. No GraphQL operation is added.
- **Database (AD-3).** No schema change, so no migration; if the dev finds a schema change is needed, **stop and raise it at the gate**.
- **State management and loaders:** none (backend only). **Analytics (AD-5):** none. **i18n (AD-6):** none. **Reusable UI:** none. **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched. **Package boundaries:** no new dependency; no `zod` in the backend, no `ajv` in the domain.

### Owner answer recorded at story creation (2026-12-16)

At creation the owner chose **"Additive, keep primary"** (popup) for a confident race-pack match, so that the main event's race-day schedule, slug and primary post are never replaced by the pickup's. The other options were declined. The list of fields that are never written onto the main event was gate item 2, confirmed by the owner.

### Measured scoring (pre-computed from `computeMatchScore`, so the dev can check the test against it)

A pure test over the tier decision reproduces the expected outcomes on fictional fixtures; weights and thresholds are unchanged.

### Real gaps (not measured here)

Real pickup-to-race gaps exist only in production and in gitignored `private/` files. This story does not read them. A read-only count of the day gaps of the stored race-pack events that have a main event (counts only, no name, no URL) is a local step, offered to the owner at the gate; Story 11.11's dry run (slice L4, local) is where it would run. The window is one constant, so changing it later is a small change.

### Current state of the files this story changes (read at story creation, against `f1100eaf`)

| File | This story changes | Must be preserved |
|---|---|---|
| `apps/backend/src/lib/events/match-event-to-existing.ts` | A race-pack search beside the ordinary one, the scoring code shared, `MatchSignals.racePackLink` and `windowDays` | The ordinary search; the `#>> '{}'` unwrap; the re-export used by `drain-match-backlog.ts` |
| `packages/domain/src/events/match-scoring.ts` | Nothing | Everything; its tests |
| `apps/backend/src/lib/events/set-event-primary-post.ts` | `EnrichOptions.racePackLink` | The default and the `additive` behaviour for every other caller (`apply-post-reextraction.ts` calls it too); protected fields (moderator corrections) |
| `apps/backend/src/lib/ingestor/write-ingestion-decision.ts` | One more option on the confident-match call | The insert, `refreshEventDerivedFields`, the suggestion queue write, the schedule-count logs |
| `apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts` | Nothing expected (see Task 3.4) | The single decision point |
| `apps/backend/src/lib/ingestor/build-dedup-decision-log.ts` | Two fields | No name, caption, handle or account id |
| `apps/backend/src/lib/events/drain-match-backlog.ts`, `packages/domain/src/events/dedup-review-apply.ts` | **Not edited** | Their constants and tests |

### Known interplay (stated, not fixed here)

- A pending race-pack suggestion re-evaluated by the backlog drain or the AI reviewer goes to a moderator rather than being merged automatically. This is the safe direction (a moderator decides) and is left as it is.
- **A main-event post that arrives after its pickup** is not matched by this story: the AC covers "new race-pack posts". Stored race-pack events are handled by Story 11.11's race-pack step through this matcher. Raised at the gate (item 5).
- **Reconciled with the owner's relayed answer of 2026-12-16 (decisions file):** the race-pack link unions the pickup's registration options and tiers through the existing Story 12.1 path (`unionRegistrationOptions`, skipped when an applied correction named `links`). `events.links` itself is left alone.
- **Stage of the pickup's added date:** the race day stays the main schedule after the merge (AC 7).

### Trap: an EXPLAIN on the small local table proves nothing about the indexes

On the small local database the planner ignores the trigram indexes, so a test that asserts the plan would fail or flake for the wrong reason. The CI proof of AC 3 is structural (the built SQL and the `pg_indexes` rows). Optional evidence on a database loaded with `seed:volume`; clean up with `seed:volume:clean`. The 0106 migration header already records the expression-index limits of drizzle-kit 0.21, so the indexes are not in `schema.ts`: do not "fix" that here.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch. `events.core_event_name` and `events.activity_type` are `text` and nullable; the domain `ActivityType` is a closed union with no database CHECK (Story 11.4), and the message carries `coreEventName?: string` and `activityType?: ActivityType`.
- **Impacted fields and contracts:** `MatchSignals` (backend interface), `EnrichOptions` (one option), `DedupDecisionLog` (new fields, additive, existing Logs Insights queries keep working). No GraphQL, API or queue payload changes. `ExtractedEventMessage` already carries both inputs.
- **Required DB migration changes:** No changes required: `idx_events_core_event_name_trgm` (migration 0106) and `idx_events_event_name_trgm` (0065) exist. No backfill (Stories 11.11 and 11.15 fill `core_event_name`).
- **Required TypeScript type changes:** the interfaces above and the new domain exports; `EventInsertValues` is unchanged.
- **Backward compatibility and rollout:** an old queued message with no `activityType` takes the ordinary search. The new log fields are additive. Deploy is the normal merge deploy; nothing is switched on or off, and there is no flag: **the race-pack search is live for new posts once merged**, which is why the PR body says production deploys.
- **Verification checks:** the structural SQL test and the `pg_indexes` test (AC 3); the integration tests of Testing Requirements; `tsc` of `packages/domain` and `apps/backend`.

### Architecture & UX Gate Findings

- **Epic-wide sweep:** `epic-readiness/epic-11-readiness.md` has `swept: true` (2026-11-27). Gate 1 and Gate 3 are cited from it, not re-run; its findings for this story were re-checked in the code on 2026-12-16. 11.10 depends on 11.4 only (done).
- **Gate 1 (architecture), lightweight guard, no new gap:** the matcher stays in the existing ingestion consumer; no frontend access to a database or domain package, no new API surface, no new infra. The default confident-match write would harm a main event; this is handled in scope by AC 7 (owner answer), so it needs no prerequisite story.
- **Gate 2 (UI complexity and reusability), run for this story (persona Freya, one-shot subagent, 2026-12-16):** **No gap found.** Nothing in `apps/web` or `packages/ui` changes; a suggestion uses the existing moderator screen unchanged.
- **Gate 3 (foundational dependency):** from the sweep, no gap. Result: **no prerequisite story was added to `sprint-status.yaml` or `epics.md`.**

### Previous story intelligence

- **Story 11.4 (done):** writes `core_event_name`, `activity_type`, `registration_audience`, `participation_mode`; the four inputs appear in no `.graphql` type, `packages/ui` or `apps/web` source. Lone surrogates: model text reaches `text` columns through `stripLoneSurrogates`/`cutText`; do not add a new raw cast `(col #>> '{}')::jsonb` over a model-written jsonb value.
- **Story 11.13 (done):** `computeDisplayFlags` and the ratchet `event-matching-inputs-not-exposed.ratchet.test.ts`; `refreshEventDerivedFields` runs on insert and on enrich.
- **Story 11.23 (done, slice C4a):** the shape of a Full story in this slice.
- **Story 3.6v / AD-30 Rule 7 history:** the existing guards were each added after a prod finding; keep them.

### Git intelligence

Recent commits on the slice (`git log`): `9f68eda docs(decisions): slice C4, Story 11.10 only`; `397c670` and `c7da50f` slice-status merges; `b39e38d` marks slice C4a done (Story 11.23, PR 335); `04afcc2` merges PR #313 (slice C6a). Patterns to follow: one domain file with a 100% test and a barrel export, a thin backend change, decision-log fields documented in `7-event-dedup.md`, pull request opened and never merged by the agent.

### Latest technical information

No library is added or upgraded. Supabase keeps `pg_trgm` in the `extensions` schema (the 0106 migration sets the search path for that reason); the query uses the operator, not a schema-qualified function.

### Project Structure Notes

- New: `packages/domain/src/events/race-pack-match.ts` and its test; backend tests beside the files they cover (`match-event-to-existing.race-pack.test.ts`, the existing `set-event-primary-post.test.ts` and `build-dedup-decision-log.test.ts` extended). No new top-level folder.
- `packages/domain` only gets the pure part; the Drizzle query and the write stay in `apps/backend`.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.10"]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.10, Story 11.2", table row 11.10]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` 11.10 block, revision 2]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` "AC-4, 11.3 (new columns) and 11.10 (race-pack matching)"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-30 (Rule 7), AD-60 rule 5, AD-61, AD-58]
- [Source: `_bmad-output/project-rules/backend-database.md` "Event dedup entry points"; `testing.md`; `security.md`]
- [Source: `_bmad-output/implementation-artifacts/11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet.md` Dev Agent Record]
- [Source: `packages/database/migrations/0106_add_stage_display_columns.sql`, `0065_naive_martin_li.sql`; `docs/infrastructure/7-event-dedup.md`; `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` row C4 and manifest; decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight: Epic 11 and Epic 12"; Code Organization rules for `packages/domain`)
- [x] `_bmad-output/project-rules/backend-database.md` (Event dedup entry points, Database Access, Indexing), `security.md` (no auth or public field touched; logs carry ids and numbers only), `testing.md` (100% domain coverage, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- [x] Architecture spine: AD-30 Rule 7, AD-60, AD-58, AD-61 (`_bmad-output/planning-artifacts/festgrid-architecture-spine.md`)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md` (ingestion consumer), `7-event-dedup.md`; PRD sections for `coreEventName`, `activityType` and Event Groups (read by grep, not whole)

## Implementation Plan (Rule-Compliant)

**File Change Plan**

- NEW `packages/domain/src/events/race-pack-match.ts`, `race-pack-match.test.ts`; EDIT `packages/domain/src/events/index.ts` (export); `packages/domain/src/public-api.test.ts` only if the barrel check needs it; `docs/badges/domain-coverage.json` only if coverage moves.
- EDIT `apps/backend/src/lib/events/match-event-to-existing.ts` (race-pack search, shared scoring code, signal fields).
- EDIT `apps/backend/src/lib/events/set-event-primary-post.ts` (`racePackLink`), `apps/backend/src/lib/ingestor/write-ingestion-decision.ts` (pass it), `apps/backend/src/lib/ingestor/build-dedup-decision-log.ts` (new fields).
- NEW tests: `apps/backend/src/lib/events/match-event-to-existing.race-pack.test.ts`; EDIT `set-event-primary-post.test.ts`, `build-dedup-decision-log.test.ts`; one ratchet-style test file (`race-pack-window-isolation.ratchet.test.ts`). `event-matching-inputs-not-exposed.ratchet.test.ts` is NOT edited.
- EDIT docs: `docs/infrastructure/7-event-dedup.md`, `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/project-rules/backend-database.md` (one sentence), spine AD-30 Rule 7 line (one sentence).
- NOT touched: `match-scoring.ts` constants, `drain-match-backlog.ts`, `dedup-review-apply.ts`, any prompt or schema, `packages/database`, any GraphQL file, `apps/web`, `packages/ui`, `apps/infrastructure`, Story 11.14, the rows of C6a and L6.

**Rule Mapping**

| Story decision | Rule |
|---|---|
| Pure helpers in `packages/domain/src/events/` with 100% tests, no DB import | `project-context.md` Code Organization; `testing.md` Unit Test Requirement |
| Query and write in `apps/backend`, one scoring function reused | `backend-database.md` "Event dedup entry points" (extend, never re-implement) |
| No migration | `backend-database.md` Database Indexing; AD-3 (not triggered) |
| Additive write, primary kept | Owner answer 2026-12-16; AD-30 Rule 7; AD-30 Rule 9 (moderator edits preserved) |
| `coreEventName` never displayed | AD-60 rule 5; ratchet of Story 11.13 |
| Log fields ids and numbers only | `backend-database.md` (decision log, public repo); `security.md` |
| Diagram, runbook and rule sentence in the same change | `backend-database.md` ("any change to the dedup flow must update that diagram") |
| No real posts, names, URLs, captions in any file or the PR text | CLAUDE.md section 5; decisions file |
| Check tooling | `run-check.ts` and `run-act-with-checks.ts`, not raw pnpm; baseline from a clean master |

**Verification Plan**

- Rebuild `packages/domain` and `packages/database` dist, then run through `run-check.ts`: domain tests with the 100% gate, backend tests (the new files, then the whole backend run with the row-count ratchet), `tsc` and lint of the touched packages; the web build is not needed (no web or shared-types change).
- Compare the whole backend run with the baseline; no new red.
- Run `node scripts/coverage-badge.mjs --check`; regenerate only if coverage moved.
- Re-run the existing ratchets by name (matching inputs not exposed, fingerprint, request lock, single place, `suggested-match-resolve-ratchet`, `events-postid-write-ratchet`).
- Open the PR (body per Delivery); do not merge.

## Pre-Coding Approval Gate

State: **approved** by the owner on 2026-12-16 (decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md`, "Gate answers 2026-12-16"). Items 1 to 5 are recorded there.

- [x] Scope confirmation: the 15 acceptance criteria; Out of Scope (Story 11.14, Stories 11.11 and 11.15, any production write, any change to the shared dedup constants, the drain and the AI floor).
- [x] Architecture and boundary confirmation: pure helpers in `packages/domain/src/events/`; query and write in `apps/backend`; no migration, GraphQL, auth or infrastructure change; no prerequisite story needed.
- [x] Gate 1/2/3 prerequisites: **no gap found**, so no prerequisite story exists; nothing to complete or to accept.
- [x] Testing plan confirmation: Testing Requirements.
- [x] Owner answer already recorded (2026-12-16, popup at story creation): a confident race-pack match is additive and keeps the main event's primary post.
- [x] **Gate item 1: the date window value.** Approved by the owner.
- [x] **Gate item 2: the fields never written onto the main event.** Confirmed.
- [x] **Gate item 3: which stored events are main-event candidates.** Confirmed.
- [x] **Gate item 4: search order.** Confirmed.
- [x] **Gate item 5: stated consequences and gaps**, including that a main post arriving after its pickup is not matched by this story. Accepted.
- [x] **Any change to an acceptance criterion, scope or architecture, any database write, GraphQL schema change or auth change** is the owner's: none is proposed here.
- [x] Explicit human approval state: **APPROVED** (owner, 2026-12-16).

## Testing Requirements

1. **Domain (`race-pack-match.test.ts`, 100% lines, branches, functions, statements).**
2. **Scoring table (pure, domain)** over the tier decision on fictional fixtures.
3. **Backend integration (`match-event-to-existing.race-pack.test.ts`, local Postgres, fictional names such as "Alpha Run", fictional accounts, fixed dates; every row created is deleted in `t.after`).** Covers the found, not-found, boundary, exclusion and fallback cases, and the existing guards (same-post sibling, `deleted_at`, merged, candidate limit).
4. **The merge (integration, through `writeIngestionDecision` or `processIngestionJob`).** After a confident merge the main event keeps its race-day schedule, name, slug, primary post, `activityType`, `coreEventName` and `location`; the pickup post is linked in `event_posts`; no `event_slug_aliases` row; no new event row; no notification. A moderator-protected field is respected; existing tests in `set-event-primary-post.test.ts` stay green and unedited. An uncertain pair queues one `event_match_candidates` row.
5. **Decision log.** `build-dedup-decision-log.test.ts`: the new fields are present; no name, caption, handle or account id appears.
6. **Index shape (AC 3).** The built SQL and the `pg_indexes` rows. **Do not assert on an EXPLAIN plan on the small local table.**
7. **Isolation and exposure ratchets.** The shared constants and the drain files are unchanged, and the AI reviewer's evidence names none of the matching inputs; the existing matching-inputs ratchet stays green and unedited.
8. **Shared path.** `evaluateIngestionMatch` with `matchWithoutSourcePost` (the moderator preview) returns the race-pack match without writing (AD-40); a message without `activityType` takes the ordinary search.
9. **Row-count ratchet.** The backend run through `run-tests-with-row-count-ratchet.ts` leaves no extra row. Fixed clocks: no assertion depends on the real clock (`testing.md`, "Time in Tests").
10. **E2E:** none (no user flow or UI changes).

## Deliverables Checklist

- [x] `race-pack-match.ts` and its 100% test, exported through the `events` barrel
- [x] The race-pack search in `match-event-to-existing.ts` with the shared scoring code
- [x] `racePackLink` in `enrichAndPromoteEvent` and in `writeIngestionDecision`
- [x] The decision-log fields and their test
- [x] The proposed window value for the owner, recorded in the Dev Agent Record
- [x] The integration, index-shape and isolation tests above
- [x] `7-event-dedup.md`, `event-dedup-flow.html` (flow and status), one sentence each in `backend-database.md` and the spine AD-30 Rule 7 line
- [ ] Pull request opened on `claude/s-C4` (production deploys; Story 11.14 untouched), not merged

## Out of Scope

- **Story 11.14** (the grid card; waits for the owner's prototype): no file of it, no sprint-status row, no card code.
- **Stories 11.11 and 11.15** (backfill, local): this story writes no production data and runs no script.
- **Event Groups** (Epic 13): a merged pickup joins no group.
- **Changing the shared dedup constants**; changing the backlog drain or the AI reviewer's floor; matching a main post that arrives after its pickup (gate item 5).
- Any prompt, schema, fingerprint, model or `maxOutputTokens` change; any new Gemini call; any GraphQL, auth, migration or infrastructure change.
- Showing the core name anywhere; a moderator screen for race-pack suggestions (the existing one is used).

## Definition of Done

- [x] AC satisfaction (all 15), with the owner's approved window value and gate answers recorded
- [x] Required tests passing: domain 100% gate, backend tests against the baseline (no new failure), row-count ratchet clean, the named ratchets green and unedited
- [x] Lint and type checks passing for the touched packages (`packages/domain`, `apps/backend`)
- [x] Docs, diagram and the two one-line rule edits done in the same change
- [ ] PR opened with the production-deploy note; not merged; no file of Story 11.14, C6a or L6 touched; no real post URL, caption, name, id, key or database URL in any committed file or in the PR text

## Completion Status

- [x] Implemented and verified 2026-12-16 (`claude-sonnet-5-5`, bmad-dev-story): status `review`. Pre-Coding Approval Gate approved by the owner. Open: the pull request (Task 7 and the last Deliverables/DoD lines stay unticked until it is opened; the owner merges it, production deploys because the dedup path changed).

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (bmad-dev-story, cloud, branch `claude/s-C4`).

### Implementation Plan

- Domain: `race-pack-match.ts`, exported through the `events` barrel.
- Backend matcher: `findMatchingEvent` keeps its ordinary SQL; shared local functions are used by both searches (no copy). `findRacePackMatch` and `buildRacePackNameCondition` are new and exported.
- Write: `EnrichOptions.racePackLink` in `enrichAndPromoteEvent` (registration options still unioned). `writeIngestionDecision` passes `racePackLink`; `buildDedupDecisionLog` gains `racePack` and `windowDays`.
- No change to `match-scoring.ts`, `drain-match-backlog.ts`, `dedup-review-apply.ts`, any prompt, schema, GraphQL, migration or infrastructure file.

### Debug Log References

- Backend `tsc` caught a `MatchSignals` fixture missing the new fields (fixed in `build-dedup-decision-log.test.ts`). `pnpm build` caught `import.meta` in the new ratchet test (backend builds as CommonJS): it now resolves paths from `process.cwd()` like `suggested-match-resolve-ratchet.test.ts`.

### Completion Notes List

- The window value was proposed on fictional fixtures and approved by the owner at the gate. Real pickup-to-race gaps are NOT measured here (no production data read); the local read-only count belongs to Story 11.11's dry run (slice L4).
- **Owner-decision conflict resolved toward the decisions file:** registration options are unioned on a race-pack link, as the relayed owner answer says; Dev Notes corrected.
- **Stage of the pickup date (needs the owner's eye):** the race day stays the main schedule; a small rule the story did not spell out; AC 7 and the AC text are unchanged.
- Tests added: domain `race-pack-match.test.ts` (100% gate green, badge unchanged); backend `match-event-to-existing.race-pack.test.ts`, `racePackLink` cases in `set-event-primary-post.test.ts`, the race-pack case in `build-dedup-decision-log.test.ts`, `race-pack-window-isolation.ratchet.test.ts`. `event-matching-inputs-not-exposed.ratchet.test.ts` is unedited and green.
- **Verification run (2026-12-16):** lint and build pass; domain tests with the 100% gate pass; coverage badge current. Backend full run through `run-tests-with-row-count-ratchet.ts` (run-check's own 20-minute cap killed the backend task, so the direct command ran): all failures are in the scraper area and reproduce on the clean tree; no dedup, ingestion, matcher, enrich or ratchet test fails. The `infrastructure` workspace (CDK stack tests) shows failures not in the baseline, though the change touches no infrastructure file or env variable; flagged for the owner.
- Not run: nothing against production data; no Gemini call; no new dependency.

### File List

- NEW `packages/domain/src/events/race-pack-match.ts`, `packages/domain/src/events/race-pack-match.test.ts`
- MODIFIED `packages/domain/src/events/index.ts`
- MODIFIED `apps/backend/src/lib/events/match-event-to-existing.ts`, `apps/backend/src/lib/events/set-event-primary-post.ts`, `apps/backend/src/lib/ingestor/write-ingestion-decision.ts`, `apps/backend/src/lib/ingestor/build-dedup-decision-log.ts`
- NEW tests `apps/backend/src/lib/events/match-event-to-existing.race-pack.test.ts`, `apps/backend/src/lib/events/race-pack-window-isolation.ratchet.test.ts`; MODIFIED tests `apps/backend/src/lib/events/set-event-primary-post.test.ts`, `apps/backend/src/lib/ingestor/build-dedup-decision-log.test.ts`
- MODIFIED docs `docs/infrastructure/7-event-dedup.md`, `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/project-rules/backend-database.md`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-30 Rule 7 line, one sentence)
- MODIFIED `_bmad-output/implementation-artifacts/11-10-match-new-race-pack-posts-into-the-main-event-through-the-dedup-scoring.md`, `_bmad-output/implementation-artifacts/sprint-status.yaml` (this story's row only)
- Hand-off for the owner (not edited): PRD markers and `epics.md` for Story 11.10.

### Change Log

- 2026-12-16: Story 11.10 implemented: race-pack matching against main events, additive keep-primary write, `racePack` and `windowDays` decision-log fields, docs and diagram, tests; status `review`.


### Review Findings

Code review 2026-12-16 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; 3 of 3 layers returned). Diff: `claude/s-C4` against `origin/master`.

- [x] [Review][Decision] (owner 2026-12-16: keep as written, accepted consequence, no change) Search-order consequence for a repeat pickup of an already stored pickup.
- [x] [Review][Patch] The merged race-day row must not take the pickup's place or stage [apps/backend/src/lib/events/set-event-primary-post.ts]
- [x] [Review][Patch] Pickup stage handling for absent values [apps/backend/src/lib/events/set-event-primary-post.ts]
- [x] [Review][Patch] A stored main event with an empty core name must still be matchable; test added [apps/backend/src/lib/events/match-event-to-existing.ts]
- [x] [Review][Patch] Test gaps against Testing Requirements 3 and 4 filled [apps/backend/src/lib/events/match-event-to-existing.race-pack.test.ts]
- [x] [Review][Patch] The decision log gains `racePackLink`, documented in `7-event-dedup.md` [apps/backend/src/lib/ingestor/build-dedup-decision-log.ts]
- [x] [Review][Defer] Redelivery or Apply of an already linked pickup can insert a third event — same shape as every confident enrich today [apps/backend/src/lib/ingestor/write-ingestion-decision.ts] — deferred, pre-existing
- [x] [Review][Defer] `CANDIDATE_LIMIT` caps event-schedule rows, not events — the ordinary search has the same shape [apps/backend/src/lib/events/match-event-to-existing.ts] — deferred, pre-existing
- [x] [Review][Defer] `activityType` comparisons are exact-case [packages/domain/src/events/race-pack-match.ts] — deferred, pre-existing data contract

Dismissed as noise: 11 (the diagram update was in the commit, only outside the diff given to the reviewer; the rest are consequences the owner accepted at the gate or cosmetic).
