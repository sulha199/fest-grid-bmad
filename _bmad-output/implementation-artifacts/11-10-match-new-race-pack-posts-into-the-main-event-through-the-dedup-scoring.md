---
baseline_commit: f1100eafa76858fe9aa8fa51061de88b06fe717d
---

# Story 11.10: Match new race-pack posts into the main event through the dedup scoring

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.10 (sprint-status key `11-10-match-new-race-pack-posts-into-the-main-event-through-the-dedup-scoring`)
- **Status:** done
- **Process tier:** Full. **Where:** cloud (slice C4, branch `claude/s-C4`; this story only). **Depends on:** Story 11.4 (done: it writes `core_event_name` and `activity_type`; 11.3 added the columns and the trigram index; 11.5 is done).
- **Created:** 2026-12-16 (bmad-create-story, `claude-sonnet-5-5`). Decisions file (tracked source): `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md` (sections "For every story in this batch" and "Story 11.10"). **One owner answer taken while creating this story** (popup, 2026-12-16): a `high` race-pack match is an **additive merge that keeps the main event's primary post** (see Dev Notes, "Owner answer recorded at story creation").
- **Source documents:** `epics.md` "Story 11.10"; `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.10, Story 11.2" (11.10 depends on 11.4 only; a race-pack event merged into its main event joins no Event Group); `sprint-change-proposal-2026-11-24-registration-extraction.md` (11.10 block, revision 2); `epic-readiness/epic-11-readiness.md` ("AC-4, 11.3 (new columns) and 11.10 (race-pack matching)"); spine AD-30 Rule 7 (planned amendment, line 2118), AD-60 rule 5, AD-58, AD-61; PRD `coreEventName` and `activityType` (Section 4, "PLANNED (Stories 11.4, 11.10)") and Event Groups Section 3.20; Story 11.4 file (acceptance criteria 10 and 14); `backend-database.md` "Event dedup entry points".
- **Delivery (owner, standing rules):** one pull request on branch `claude/s-C4`, merged by the owner, never by hand. **The diff changes the dedup path (ingestion matcher and the enrich write), so merging deploys production: say so in the PR body.** Merge `origin/master` before every push. Story 11.14 is in this slice but waits for the owner's card prototype: **do not create, edit, estimate or touch it** (its `sprint-status.yaml` row, its story file, the card code). Do not change the rows or stories of slice C6a (Story 12.5) or L6 (Story 12.1b). Status in `sprint-status.yaml` is never set to `done` by an agent; the owner decides.

## Story

**As a** visitor,
**I want** a race-pack pickup post to join its main race event,
**So that** the list does not show the pickup as a separate event.

## Acceptance Criteria

**The search**

1. **A race-pack event is searched first, against main events only.** When a new event has `activityType = 'RACE_PACK_COLLECTION'` (`isRacePackEvent`, `packages/domain`), `findMatchingEvent` first runs a **race-pack candidate search** and scores the candidates with the existing `decideMatchTier` (AD-30 Rule 7; weights, thresholds, promotion rules and the tier-rank pick are unchanged and spine-fixed). It is never an exact key. A **main-event candidate** is a stored event, not deleted, not merged, not linked to the new item's own post, whose `activity_type` is `NULL` or `'NONE'` (`isRacePackMainCandidate`). An event with any other activity type (including another pickup) is not a candidate of this search.
2. **The name input is the core name.** The new event's name input is its `coreEventName` (trimmed; when it is null or empty, its raw `eventName`: the matcher still runs). A candidate's name is its `core_event_name`, and **when that is null its raw `event_name`** (stored main events without a core name are matched on their raw name until Stories 11.11 and 11.15 fill it). The trigram similarity that feeds `decideMatchTier` is `similarity(COALESCE(core_event_name, event_name), <input>)`, the floor `NAME_SIMILARITY_FLOOR` (0.3) still applies, and the existing mid-to-high name rule `areNamesAutoLinkable` keeps reading the two raw `eventName` strings as today (it needs a same-day pair, which a pickup never is: stated in Dev Notes).
3. **The candidate query can use the existing indexes.** The WHERE clause carries the bare indexed expressions: `events.core_event_name % :input` OR (`events.core_event_name IS NULL` AND `events.event_name % :input`), with `activeOnly(events)` (`deleted_at IS NULL`, the predicate of both partial indexes). No function is wrapped around either column in the WHERE (no `COALESCE`, `lower`, `unaccent`: the similarity filter and the `ORDER BY` may use `COALESCE`, the `%` leg may not). **No migration**: `idx_events_core_event_name_trgm` exists (migration 0106, Story 11.3) next to `idx_events_event_name_trgm` (0065). The story states this in Dev Notes and proves the shape with a test (Testing Requirements 6).
4. **A wider date window for race-pack candidates only.** The race-pack search admits a candidate with a schedule start date within `RACE_PACK_DATE_WINDOW_DAYS` of one of the new event's dates (a new constant in `packages/domain`; **proposed value 7, gate item 1: the owner approves the value**). `DATE_WINDOW_DAYS = 2`, `SHARED_LINK_DATE_WINDOW_DAYS = 90`, `MID_PROMOTION_MAX_DAY_DIFF = 0` and the weights are **not changed**; `drain-match-backlog.ts` and the AI reviewer's floor keep reading the old constants (a test pins that the constant is 2 and that no drain file references the race-pack window). The shared-link admission path (±90 days, capped at `mid` outside its window) stays as it is and is part of this search. The race window is passed as the `windowDays` of `decideMatchTier` for these pairs, so a `high` inside it is not demoted by `capTierWhenOutsideDateWindow`.
5. **The gap is measured and a value proposed (AC of the epic).** On fictional fixtures only (no production data, no real caption: the real gaps live in the gitignored `private/` folders and in production, which this cloud story must not read), the dev records in the Dev Agent Record: (a) the table of tier outcome by day gap and by signal combination (the scoring part is pre-computed in Dev Notes "Measured scoring") produced by a pure test over `decideMatchTier`, and (b) the number of main events admitted by windows 2, 3, 5, 7, 10 and 14 for a fictional weekly series (the false-candidate cost of widening). The value proposed (7) and its reasoning are written there for the owner. The real gap distribution is **not** claimed from fixtures: the story says so and names the local read-only check (Dev Notes, "Real gaps").
6. **Fallback to today's search.** When the race-pack search finds no candidate, or only `low` candidates, the existing search runs unchanged (for example a repeat of the same pickup by another account matches the first pickup through the normal path). A race-pack event with no main event is inserted exactly as before: shown as it is, with the dummy date and label that Story 11.13's `computeDisplayFlags` rule 4 already gives it (end of registration, else the pickup date).

**The merge**

7. **High tier merges additively and keeps the main event's primary post (owner answer).** When the tier acted on is `high` and the new event is a race-pack event and the candidate is a main-event candidate (`signals.racePackLink = true`, set on the race-pack search **and** on the fallback search, so a standard-path `high` against a main event also takes this write), `writeIngestionDecision` calls `enrichAndPromoteEvent` with a new option `racePackLink: true`, which means: (a) additive (fill empty fields only; never overwrite; never delete a schedule), (b) **never promote the new post to primary** (no `setEventPrimaryPost`, no re-slug, no alias; the post is only linked in `event_posts`), (c) the pickup's own schedule rows are added to the main event as non-main schedules (the existing insert branch of `mergeSchedules`), (d) **these fields are never written onto the main event even when it is empty there: `activityType`, `coreEventName`, `location` and its keywords** (a pickup's place is not the race's place and its type must not turn a main event into a pickup; gate item 2). The main event's race-day schedule, name, slug, primary post, `activityType` and `coreEventName` are unchanged after the merge, and the display date is still the race day (`refreshEventDerivedFields` runs as today).
8. **Mid tier queues a suggestion, as today.** A `mid` race-pack match inserts the pickup as its own event and one `event_match_candidates` row (the existing branch); the moderator's accept (`resolveSuggestedMatch` to `mergeEvents`, winner = the main event) is unchanged. A `low` match inserts a plain event. Weights and thresholds being fixed, **most pickups two or more days before the race land in `mid`**: `high` needs a shared link or the same venue as well (Dev Notes, "Measured scoring"). This is a stated consequence, not a defect.
9. **No Event Group.** A race-pack event merged into its main event joins no Event Group (Epic 13): this story writes nothing about groups.
10. **The decision log.** The `event_dedup_decision` line gains two fields, `racePack: boolean` and `windowDays: number` (the window the decision used: 2 for a normal event, the race window for a race-pack search), ids and numbers only, no name. `docs/infrastructure/7-event-dedup.md` documents them and a Logs Insights query by `racePack`.

**Never displayed, never changed**

11. **`coreEventName` is never displayed.** The existing ratchet `event-matching-inputs-not-exposed.ratchet.test.ts` (no `.graphql` type, no `apps/web` or `packages/ui` source names `coreEventName`, `core_event_name`, `activityType`, `registrationAudience`, `participationMode`) stays green and unedited, and one new test proves the evidence the AI reviewer reads does not carry them either (`dedup-review-evidence.ts` and `dedup-review-export.ts` name none of them; adding a field would change `evidenceHash`).
12. **Frozen artefacts do not move; no new model call.** No prompt text, response schema, model ID, `maxOutputTokens` or fingerprint changes; the fingerprint ratchet, the request lock and the single-place ratchet stay green. A post costs the same number of requests as before. If the matcher needs anything from the model that is not already returned: **STOP and ask the owner.**
13. **No database, GraphQL or auth change.** No migration, no column, no index, no GraphQL type or field, no resolver, no auth path, no production data write. The only writes are the ones ingestion already makes. Anything that turns out to need one of these is raised at the gate, not built.
14. **One decision, shared by every caller.** The moderator re-extract preview and Apply reach the matcher through `evaluateIngestionMatch` and `writeIngestionDecision` (AD-40), so they get race-pack matching without code of their own; no second matcher and no second tier decision are written (`backend-database.md`, "Event dedup entry points").
15. **Docs and diagram, same change.** `docs/infrastructure/7-event-dedup.md` and `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html` (flow and the status section at its foot) are updated for the race-pack search (rule of `backend-database.md`: any change to the candidate query or tier outcomes updates the diagram in the same change). `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` are **not** touched (no service, queue, Lambda, scraper, database, host or library is added: CLAUDE.md section 4).

## Tasks / Subtasks

- [x] **Task 1: Preflight (AC 12, 13)**
  - [x] 1.1 Branch `claude/s-C4` (exists); main checkout, never a worktree; merge `origin/master` before every push. Cloud setup: `scripts/cloud-db-setup.sh` and `npm install` in `mailbox-runner/` before the first check; config preset `all-claude-medium`.
  - [x] 1.2 Read the area rules (`backend-database.md`, `security.md`, `testing.md`), the Story 11.4 file "Dev Agent Record" and the files in "Current state of the files this story changes".
  - [x] 1.3 Take a **baseline on a clean `origin/master`** (rebuild `packages/domain` and `packages/database` dist first; backend tests through `run-check.ts`, not raw pnpm). Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master: compare against `mailbox-runner/test-baseline.json` or this baseline; never claim green without it.
  - [x] 1.4 Do not start Task 2 until the Pre-Coding Approval Gate is approved (window value, exclusion list, eligibility list). (Approved by the owner 2026-12-16, recorded in the decisions file.)
- [x] **Task 2: Domain, the race-pack helpers (AC 1, 2, 4, 5)**
  - [x] 2.1 New `packages/domain/src/events/race-pack-match.ts` (events-specific, pure, dependency-free; imports only other domain modules): `RACE_PACK_ACTIVITY_TYPE`, `RACE_PACK_DATE_WINDOW_DAYS`, `isRacePackEvent(activityType)`, `isRacePackMainCandidate(activityType)`, `selectRacePackNameInput({ coreEventName, eventName })`, `RACE_PACK_NEVER_WRITTEN_FIELDS` (AC 7d). Reuse `ACTIVITY_TYPES` from `extraction-facts.ts` (the closed list of 8); do not copy the literal a third time (`compute-display-flags.ts` has a private one: export and reuse it from here, or leave that file alone and add a test that the two strings are equal).
  - [x] 2.2 Export from `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports); `public-api.test.ts` loads it. 100% unit tests (Testing Requirements 1). Regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` only if coverage moves, after merging master.
- [x] **Task 3: Backend, the candidate search (AC 1 to 4, 6)**
  - [x] 3.1 In `match-event-to-existing.ts` add the race-pack search as a separate exported function (for example `findRacePackMatch`) beside `findMatchingEvent`, which calls it first for a race-pack event and falls through to the existing body unchanged. Extract the per-candidate scoring loop into one local function both searches use; never copy it. `CANDIDATE_LIMIT`, `NAME_SIMILARITY_FLOOR`, the same-post sibling guard (`NOT EXISTS ... event_posts`), the oldest-first tie-break and the shared-link admission are reused as they are.
  - [x] 3.2 The name condition is one exported builder (`buildRacePackNameCondition(input)`) so the test of AC 3 reads the same SQL the query runs. Candidate eligibility: `(events.activity_type IS NULL OR events.activity_type = 'NONE')`. The date condition uses `RACE_PACK_DATE_WINDOW_DAYS` (a `sql.raw(String(...))` of a trusted constant, as the existing code does for `DATE_WINDOW_DAYS`).
  - [x] 3.3 `MatchSignals` gains `racePackLink: boolean` and `windowDays: number`; `decideMatchTier` receives the race window as `windowDays` for race-pack search pairs only. **Never edit `DATE_WINDOW_DAYS`, the weights or the thresholds.** `drain-match-backlog.ts` and `dedup-review-apply.ts` are not edited.
  - [x] 3.4 `evaluateIngestionMatch` needs no change (it passes `event` with `activityType` and `coreEventName` from `buildEventInsertValues`); confirm it, and that a message without them (a pre-11.4 queued message) takes today's path.
- [x] **Task 4: Backend, the additive write (AC 7, 8)**
  - [x] 4.1 `set-event-primary-post.ts`: `EnrichOptions.racePackLink?: boolean`. In `enrichAndPromoteEvent`: `additive = options.additive || options.racePackLink`; `shouldPromote = false` when `racePackLink` (skip `shouldNewPostBecomePrimary`); skip `RACE_PACK_NEVER_WRITTEN_FIELDS` in the field loop and the `location` keywords patch; keep the `event_posts` insert of the else-branch. Everything else (protected fields, `mergeSchedules` additive branch, `refreshEventDerivedFields`) is reused. `becameOrganizerAuthored` is then false: no notification (a pickup is not a new event).
  - [x] 4.2 `write-ingestion-decision.ts`: pass `racePackLink: match.signals.racePackLink` next to `additive: match.signals.stubRepeat`. The `mid` and `low` branches are untouched.
  - [x] 4.3 `build-dedup-decision-log.ts` and its test: the two new fields (AC 10); the `new` (no match) log carries `racePack` of the new event and the window it searched with.
- [x] **Task 5: Tests (AC 1 to 11, 14)** see Testing Requirements; every DB row a test creates is deleted by the test (row-count ratchet).
- [x] **Task 6: Docs and diagram (AC 15)**
  - [x] 6.1 `docs/infrastructure/7-event-dedup.md`: the candidate section (race-pack search, core name, the window, eligibility), the merge section (additive, primary kept), the log fields and a Logs Insights query with placeholders.
  - [x] 6.2 `event-dedup-flow.html`: the race-pack branch and the status section at its foot. `backend-database.md`: one sentence in "Event dedup entry points" naming `racePackLink`, `RACE_PACK_DATE_WINDOW_DAYS` and the rule that the shared windows are untouched. Spine AD-30 Rule 7 planned-amendment line 2118: mark the race-pack matcher BUILT (one sentence; the spine is a shared file, keep the edit minimal). PRD markers and `epics.md` are left to the owner (hand-off list in the Dev Agent Record).
- [ ] **Task 7: Verify and deliver (AC 12, 13)** Verification Plan; PR body: production deploys because the dedup path changed; Story 11.14 untouched; nothing turned on; the owner merges.

## Dev Notes

### Architecture and technical constraints

- **Where the logic lives (`project-context.md`, Code Organization).** The pure helpers and the constant go to `packages/domain/src/events/race-pack-match.ts` (events-specific: not the generic `query/` folder; no `drizzle-orm`, no Node-only module, no React: the matcher SQL and the write stay in `apps/backend`, like `findMatchingEvent`). The reusable mechanism rule: the helpers are used by this matcher and, later, by Story 11.11's and 11.15's race-pack step (it "reads the 11.10 matcher"): they must be exported, not private to the backend file.
- **Event dedup (AD-30 Rule 7; `backend-database.md`).** Extend `findMatchingEvent`, `decideMatchTier` and `event_match_candidates`; do not re-implement. Thresholds and weights are spine-fixed. The tier decision is the pure `decideMatchTier`; ingestion and the drain both call it, so never re-derive a tier elsewhere. Venue text is compared only through the existing helpers. **Two traps carried:** (1) a registration-deadline post and the race-day post sit weeks apart: the shared-link admission (±90 days, capped at `mid`) stays; (2) `events.links` is a jsonb *string*: raw SQL over it unwraps with `#>> '{}'` (the existing query already does; do not touch it).
- **Frozen prompts (AD-61, AD-60 rule 5).** `coreEventName` and `activityType` are written by Story 11.4 from the post-extraction call and are matching inputs only. Nothing here edits a prompt, schema or fingerprint.
- **Pipeline (Gate 1 rule).** The matcher runs inside the existing DataIngestionQueue consumer (`processIngestionJob`); no new queue, Lambda or adapter. No GraphQL operation is added (the single-query-DSL rule is not triggered: this story retrieves no event collection for a client).
- **Database (AD-3).** No schema change, so no migration. The rule "schema changes ship as Drizzle-kit generated SQL migration files" is not triggered; if the dev finds a schema change is needed, **stop and raise it at the gate**.
- **State management and loaders:** none (backend only; no Server State, URL State or Client Global State; no async UI, so no Blocking or Non-Blocking loader). **Analytics (AD-5):** none, no PostHog event. **i18n (AD-6):** none, no locale keys. **Reusable UI:** none, nothing goes to `packages/ui`. **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched. **Package boundaries:** no new dependency; no `zod` in the backend, no `ajv` in the domain.

### Owner answer recorded at story creation (2026-12-16)

The decisions file does not say how a `high` race-pack match writes. At creation the owner chose **"Additive, keep primary"** (popup). Reason it matters, read in the code: the default `high` write (`enrichAndPromoteEvent`, non-additive) overwrites the main event's fields with the pickup's, can make the pickup post the primary post and re-slug the event, and **deletes every main-event schedule the new post does not repeat** (`mergeSchedules`, the final `delete`), which would delete the race-day schedule. The other options (the standard write; capping every pickup at `mid`) were declined. The story narrows "additive" with the exclusion list of AC 7(d) so that an empty `location`, `activityType` or `coreEventName` on the main event is not filled with the pickup's values: **that narrowing is gate item 2**, for the owner to confirm.

### Measured scoring (pre-computed from `computeMatchScore`, so the dev can check the test against it)

Weights: organizer 0.40, shared link 0.20, date+name 0.25 (the average of name similarity and `1 - minDayDiff/2`, clamped), venue 0.15. Thresholds: high 0.75, mid 0.45. Name similarity 1.0 (core names equal). Date proximity is 1, 0.5 and 0 at a gap of 0, 1 and 2 or more days, so **the window changes admission only: no tier changes beyond 2 days.**

| Signals | gap 0 | gap 1 | gap 2 to window |
|---|---|---|---|
| organizer only | 0.650 mid | 0.588 mid | 0.525 mid |
| organizer + link | 0.850 high | 0.788 high | 0.725 mid |
| organizer + venue | 0.800 high | 0.738 mid | 0.675 mid |
| organizer + link + venue | 1.000 high | 0.938 high | 0.875 high |
| link + venue (other account) | 0.600 mid | 0.538 mid | 0.475 mid |
| link only, or venue only, or nothing | low (one cell, see correction below) | low | low (0.325, 0.275, 0.125) |

**Correction found by the dev's test (2026-12-16):** "link only" at gap 0 scores 0.20 + 0.25 × 1.0 = 0.45, which is `mid`, not `low` (the cell above was wrong; weights untouched). It never applies to a pickup, which is not same-day. "venue only" at gap 0 is 0.40 (low) and "nothing" 0.25 (low), as written.

Consequences: a pickup posted by the organizer's own account, 2 or more days before the race, is a `mid` suggestion unless it shares a link **and** the venue (a pickup place is usually not the race place). A pickup from a different account with no shared link or venue is `low` and is not even queued. `areNamesAutoLinkable` and the mid-to-high promotion need `minDayDiff <= 0` (`MID_PROMOTION_MAX_DAY_DIFF`), so a pickup never takes that route. The dev's test reproduces this table exactly; if it differs, the test or the table is wrong, not the weights.

### Real gaps (not measured here)

Real pickup-to-race gaps exist only in production and in gitignored `private/` files. This story does not read them. The proposal of 7 days rests on a stated assumption (a pickup is usually 1 to 3 days before the race, up to about a week for large events), **not on a measurement**. A read-only count of the day gaps of the stored race-pack events that have a main event (counts only, no name, no URL) is a local step: offer it to the owner at the gate, and Story 11.11's dry run (slice L4, local) is where it would run. The window is one constant, so changing it later is a one-line change plus the fixture table.

### Current state of the files this story changes (read at story creation, against `f1100eaf`)

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/events/match-event-to-existing.ts` (311 lines) | `findMatchingEvent`: `events.event_name % :name`, similarity floor 0.3, `activeOnly`, `merged_into_event_id IS NULL`, ±`DATE_WINDOW_DAYS` OR the shared-link ±90 admission, same-post sibling guard, ORDER BY similarity DESC, `created_at`, `id`, LIMIT 20; per candidate it loads the row and schedules, resolves the organizer match, `hasSharedEventLink`, `minScheduleDayDifference`, `decideMatchTier`; picks the best by tier rank then score; `export { DATE_WINDOW_DAYS }` | A race-pack search beside it (core name input, `COALESCE` similarity, eligibility, wider window), the scoring loop shared, `MatchSignals.racePackLink` and `windowDays` | The ordinary search, constants and ORDER BY untouched; the `#>> '{}'` unwrap; the re-export used by `drain-match-backlog.ts` |
| `packages/domain/src/events/match-scoring.ts` (673 lines) | `DATE_WINDOW_DAYS = 2`, `SHARED_LINK_DATE_WINDOW_DAYS = 90`, `MID_PROMOTION_MAX_DAY_DIFF = 0`, weights, thresholds, `decideMatchTier(windowDays)`, `capTierWhenOutsideDateWindow` | Nothing (the new constant lives in the new file) | Everything; its tests |
| `apps/backend/src/lib/events/set-event-primary-post.ts` | `enrichAndPromoteEvent`: `additive` (stub repeat) fills empty fields, keeps schedules; non-additive overwrites and prunes; `shouldNewPostBecomePrimary` may promote and re-slug; `ENRICHABLE_EVENT_FIELDS` includes `activityType`, `coreEventName`, `location`; `mergeSchedules` inserts an unmatched new row as non-main | `EnrichOptions.racePackLink` (additive, no promotion, never-written fields) | The default and the `additive` behaviour for every other caller (`apply-post-reextraction.ts:248` calls it too); protected fields (moderator corrections) |
| `apps/backend/src/lib/ingestor/write-ingestion-decision.ts` | `high`: `enrichAndPromoteEvent(..., { additive: stubRepeat, registrationOptions })`; `mid`: insert and one `event_match_candidates` row; `low`/none: insert | One more option on the `high` call | The insert, `refreshEventDerivedFields`, the `mid` queue write, the schedule-count logs |
| `apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts` | One place for the stub rule, the organizer discount and the match call; shared with the moderator preview | Nothing expected (see Task 3.4) | The single decision point |
| `apps/backend/src/lib/ingestor/build-dedup-decision-log.ts` | One `event_dedup_decision` line, ids and numbers only | Two fields | No name, caption, handle or account id |
| `apps/backend/src/lib/events/drain-match-backlog.ts`, `packages/domain/src/events/dedup-review-apply.ts` | Re-evaluate pending pairs with `DATE_WINDOW_DAYS` and raw names; the AI reviewer's floor uses 0 days (90 with a shared link) | **Not edited** (see "Known interplay") | Their constants and tests |

### Known interplay (stated, not fixed here)

- A pending race-pack suggestion re-evaluated by the backlog drain uses the 2-day window and raw names, so the drain never auto-merges it (it stays `mid`); and the AI reviewer's floor refuses a pair more than 0 days apart without a shared link, so it escalates it to a moderator. This is the safe direction (a moderator decides) and is left as it is; teaching them the race window is a later decision, not part of this story.
- **A main-event post that arrives after its pickup** (the pickup was stored first as its own event) is not matched by this story: the AC covers "new race-pack posts". The stored race-pack events are handled by Story 11.11's race-pack step (active ones) through this matcher. Raised at the gate (item 5) in case the owner wants a follow-up row.
- **Reconciled with the owner's relayed answer of 2026-12-16 (decisions file):** the race-pack link **does** union the pickup's registration options and tiers through the existing Story 12.1 path (`unionRegistrationOptions`, skipped when an applied correction named `links`); this replaces the earlier wording of this bullet, which copied the stub-repeat rule. `events.links` itself is left alone (additive fill only).
- **Stage of the pickup's added date (found in the code, same intent as the owner's answer):** with the stage switch off (its default, `STAGE_WRITES_ENABLED`) a message carries no stage and a new schedule row would default to `event`, so `computeDisplayFlags` would make the earlier pickup date the main row and the display date. In `mergeSchedules`, a row added by a race-pack link whose stage is absent or `event` is therefore inserted as `preparation` with source `default`, so the race day stays the main schedule (AC 7). A stage the model gave (`preparation`, `registration`, ...) is kept.

### Trap: an EXPLAIN on the small local table proves nothing about the indexes

Checked at story creation on the local database (12 events): even `WHERE deleted_at IS NULL AND core_event_name % 'x'` is planned with an unrelated partial index (`event_post_id_idx`) and a filter, with `enable_seqscan` and `enable_indexscan` off. So a test that asserts "the plan uses `idx_events_core_event_name_trgm`" would fail or flake for the wrong reason. The CI proof of AC 3 is structural: (1) the SQL built by `buildRacePackNameCondition` contains `"core_event_name" % $` and `"event_name" % $` with the bare column on the left and no function around it; (2) `pg_indexes` shows both indexes as `gin (... gin_trgm_ops) WHERE (deleted_at IS NULL)`, the predicate `activeOnly(events)` emits. Optional evidence (Dev Agent Record, not a gate): on a database loaded with `seed:volume`, `apps/backend/src/explain-events-queries.ts` style `EXPLAIN (ANALYZE, BUFFERS)` of the candidate statement; clean up with `seed:volume:clean`. The 0106 migration header already records the same expression-index limits of drizzle-kit 0.21, so the indexes are not in `schema.ts`: do not "fix" that here.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch. `events.core_event_name` and `events.activity_type` are `text` and nullable (schema.ts lines 537 to 538); the domain `ActivityType` is a closed union of 8 strings with no database CHECK (Story 11.4), and the message carries `coreEventName?: string` and `activityType?: ActivityType`. The helpers take `string | null | undefined` and compare as strings, so a stored value outside the union (none exists; the writer normalizes to null) is treated as "not a main candidate".
- **Impacted fields and contracts:** `MatchSignals` (backend interface, two fields), `EnrichOptions` (one option), `DedupDecisionLog` (two fields, the shape the CloudWatch Logs Insights queries read: additive, existing queries keep working). No GraphQL, API or queue payload changes. `ExtractedEventMessage` already carries both inputs.
- **Required DB migration changes:** No changes required: `idx_events_core_event_name_trgm` (migration 0106, partial `WHERE deleted_at IS NULL`, `gin_trgm_ops`) and `idx_events_event_name_trgm` (0065) exist (verified on the local database at story creation). No backfill (Stories 11.11 and 11.15 fill `core_event_name`).
- **Required TypeScript type changes:** the two interfaces above and the new domain exports; `EventInsertValues` is unchanged.
- **Backward compatibility and rollout:** an old queued message with no `activityType` is not a race-pack event and takes the ordinary search. Existing stored events with a null core name are matched on the raw name (AC 2). The new log fields are additive. Deploy is the normal merge deploy; nothing is switched on or off, and there is no flag: **the race-pack search is live for new posts once merged**, which is why the PR body says production deploys.
- **Verification checks:** the structural SQL test and the `pg_indexes` test (AC 3); the integration tests of Testing Requirements; `tsc` of `packages/domain` and `apps/backend`.

### Architecture & UX Gate Findings

- **Epic-wide sweep:** `epic-readiness/epic-11-readiness.md` has `swept: true` (2026-11-27). Gate 1 and Gate 3 are cited from it, not re-run. Its findings for this story, re-checked in the code on 2026-12-16: the 11.3 migration adds the GIN trigram index on `core_event_name` (confirmed: 0106) and the candidate search uses trigram `%` on `idx_events_event_name_trgm` (confirmed); the wider race-pack window must not change `DATE_WINDOW_DAYS = 2`, which `drain-match-backlog.ts` also reads (confirmed: `drain-match-backlog.ts` line 89, `match-event-to-existing.ts` lines 6 to 30). Its order finding (no story depends on a later one) holds: 11.10 depends on 11.4 only (done).
- **Gate 1 (architecture), lightweight guard, no new gap:** the matcher stays in the existing ingestion consumer; no frontend access to a database or domain package, no new API surface, no new infra. **The guard found one thing the sweep did not anticipate and it is inside this story's own write path, not a missing layer:** the `high` write of an ingested event is destructive for a main event (it prunes schedules and may re-slug), which a race-pack merge must not use. It is handled in scope by AC 7 (owner answer), so it needs no prerequisite story and no new service, entity or dependency.
- **Gate 2 (UI complexity and reusability), run for this story (persona Freya, one-shot subagent, 2026-12-16):** **No gap found.** No component, hook or util for the web is built, nothing in `apps/web` or `packages/ui` changes, the list shows one event instead of two and a `mid` suggestion uses the existing moderator screen unchanged. `DESIGN.md` and `EXPERIENCE.md` were not loaded because no UI is in scope.
- **Gate 3 (foundational dependency):** from the sweep, no gap. The dependencies this story needs exist: the columns and the index (11.3), the writer of the two inputs (11.4), `computeDisplayFlags` rule 4 for the lone pickup (11.13), the active-event selector is not needed. Result: **no prerequisite story was added to `sprint-status.yaml` or `epics.md`.**

### Previous story intelligence

- **Story 11.4 (done):** `core_event_name`, `activity_type`, `registration_audience`, `participation_mode` are written from the post-extraction call, regardless of the stage switch; an unknown value is stored as null, never guessed; they are enrichable like other event fields on a high-confidence match (new non-null value replaces unless a correction named the field; additive only fills): this is why AC 7(d) must exclude `activityType` and `coreEventName` explicitly. Dev note 14: the four inputs appear in no `.graphql` type, `packages/ui` or `apps/web` source; the ratchet is green and the moderator preview carries them as raw JSON only. Lone surrogates: model text reaches `text` columns through `stripLoneSurrogates`/`cutText`; the matcher's `%` and `similarity()` over a `text` column are safe, but any new raw cast `(col #>> '{}')::jsonb` over a model-written jsonb value is not (the dedup query already does it for `events.links`: do not add another).
- **Story 11.13 (done):** `computeDisplayFlags` rule 4 (a race pack with no main event shows the registration rows, else the pickup (`preparation`) rows as its dummy date) and the ratchet `event-matching-inputs-not-exposed.ratchet.test.ts`; `refreshEventDerivedFields` runs on insert and on enrich.
- **Story 11.23 (done, slice C4a):** the shape of a Full story in this slice; one new domain file plus the backend step; the switch pattern is not used here (no switch: AC 13).
- **Story 3.6v / AD-30 Rule 7 history:** the candidate cap, the sibling guard, the name floor and the date-window cap were each added after a prod finding; keep them.

### Git intelligence

Recent commits on the slice (`git log`): `9f68eda docs(decisions): slice C4, Story 11.10 only`; `397c670` and `c7da50f` slice-status merges; `b39e38d` marks slice C4a done (Story 11.23, PR 335); `04afcc2` merges PR #313 (slice C6a). Patterns to follow: one domain file with a 100% test and a barrel export, a thin backend change, decision-log fields documented in `7-event-dedup.md`, pull request opened and never merged by the agent.

### Latest technical information

No library is added or upgraded. PostgreSQL `pg_trgm`: the `%` operator uses `pg_trgm.similarity_threshold` (default 0.3); the code does not rely on it (explicit `similarity() > 0.3`), and neither must the new query. GIN trigram indexes serve `%` and `similarity()`-style operators on the indexed expression only, which is why the WHERE leg keeps the bare columns (AC 3). Supabase keeps `pg_trgm` in the `extensions` schema (the 0106 migration sets the search path for that reason); the query uses the operator, not a schema-qualified function.

### Project Structure Notes

- New: `packages/domain/src/events/race-pack-match.ts` and its test; backend tests beside the files they cover (`match-event-to-existing.race-pack.test.ts`, the existing `set-event-primary-post.test.ts` and `build-dedup-decision-log.test.ts` extended). No new top-level folder. No variance from the unified structure.
- `packages/domain` only gets the pure part; the Drizzle query and the write stay in `apps/backend` (no DB or ORM module leaks into the domain).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.10"]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.10, Story 11.2", table row 11.10]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` 11.10 block, revision 2 matching rule]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` "AC-4, 11.3 (new columns) and 11.10 (race-pack matching)"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-30 (Rule 7 planned amendment, line 2118), AD-60 rule 5 (lines 4058 to 4074), AD-61, AD-58]
- [Source: `_bmad-output/project-rules/backend-database.md` "Event dedup entry points"; `testing.md`; `security.md`]
- [Source: `_bmad-output/implementation-artifacts/11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet.md` dev notes 10 and 14, Dev Agent Record]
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
- EDIT `apps/backend/src/lib/events/match-event-to-existing.ts` (race-pack search, shared scoring loop, two signal fields).
- EDIT `apps/backend/src/lib/events/set-event-primary-post.ts` (`racePackLink`), `apps/backend/src/lib/ingestor/write-ingestion-decision.ts` (pass it), `apps/backend/src/lib/ingestor/build-dedup-decision-log.ts` (two fields).
- NEW tests: `apps/backend/src/lib/events/match-event-to-existing.race-pack.test.ts`; EDIT `set-event-primary-post.test.ts`, `build-dedup-decision-log.test.ts`; one ratchet-style test file for the drain constants and the evidence (name it by the rule it pins, for example `race-pack-window-isolation.ratchet.test.ts`). `event-matching-inputs-not-exposed.ratchet.test.ts` is NOT edited.
- EDIT docs: `docs/infrastructure/7-event-dedup.md`, `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/project-rules/backend-database.md` (one sentence), spine AD-30 Rule 7 line (one sentence).
- NOT touched: `match-scoring.ts` constants, `drain-match-backlog.ts`, `dedup-review-apply.ts`, any prompt or schema, `packages/database`, any GraphQL file, `apps/web`, `packages/ui`, `apps/infrastructure`, Story 11.14, the rows of C6a and L6.

**Rule Mapping**

| Story decision | Rule |
|---|---|
| Pure helpers in `packages/domain/src/events/` with 100% tests, no DB import | `project-context.md` Code Organization; `testing.md` Unit Test Requirement |
| Query and write in `apps/backend`, one scoring function reused | `backend-database.md` "Event dedup entry points" (extend, never re-implement; tier only through `decideMatchTier`) |
| Bare indexed expressions in the `%` leg; no migration | `backend-database.md` Database Indexing; AD-3 (not triggered) |
| Shared `DATE_WINDOW_DAYS` untouched; race window separate | Readiness finding AC-4; `match-scoring.ts` shared with the drain and the AI floor |
| Additive write, primary kept | Owner answer 2026-12-16; AD-30 Rule 7 (stub-repeat additive precedent); AD-30 Rule 9 (moderator edits preserved) |
| `coreEventName` never displayed | AD-60 rule 5; ratchet of Story 11.13 |
| Log fields ids and numbers only | `backend-database.md` (decision log, public repo); `security.md` |
| Diagram, runbook and rule sentence in the same change | `backend-database.md` ("any change to the dedup flow must update that diagram") |
| No real posts, names, URLs, captions in any file or the PR text | CLAUDE.md section 5; decisions file |
| Check tooling | `run-check.ts` and `run-act-with-checks.ts`, not raw pnpm; baseline from a clean master |

**Verification Plan**

- Rebuild `packages/domain` and `packages/database` dist, then run through `run-check.ts`: domain tests with the 100% gate (`pnpm --filter @festgrid/domain test` equivalent), backend tests (the new files, then the whole backend run with the row-count ratchet), `tsc` and lint of the touched packages, and the web build is not needed (no web or shared-types change).
- Compare the whole backend run with the baseline (two known failures); no new red.
- Run `node scripts/coverage-badge.mjs --check`; regenerate only if coverage moved.
- Re-run the existing ratchets by name (matching inputs not exposed, fingerprint, request lock, single place, `suggested-match-resolve-ratchet`, `events-postid-write-ratchet`).
- Open the PR (body per Delivery); do not merge.

## Pre-Coding Approval Gate

State: **approved** by the owner on 2026-12-16 (decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md`, "Gate answers 2026-12-16"). Items 1 to 5 are recorded there: window 7; exclusion list kept as written (no test of filling a core name: Story 11.4 and the backfills are the writers); items 3 to 5 as written.

- [x] Scope confirmation: the 15 acceptance criteria; Out of Scope (Story 11.14, Stories 11.11 and 11.15, any production write, any weight or threshold change, the drain and the AI floor).
- [x] Architecture and boundary confirmation: pure helpers in `packages/domain/src/events/`; query and write in `apps/backend`; no migration, GraphQL, auth or infrastructure change; no prerequisite story needed (Gates 1 to 3: no gap; the destructive-write finding is handled inside the story).
- [x] Gate 1/2/3 prerequisites: **no gap found**, so no prerequisite story exists; nothing to complete or to accept.
- [x] Testing plan confirmation: Testing Requirements (including the measured table and the weekly-series fixture).
- [x] Owner answer already recorded (2026-12-16, popup at story creation): `high` race-pack match is additive and keeps the main event's primary post.
- [x] **Gate item 1 (decisions file, open question 1): the wider window.** Proposed `RACE_PACK_DATE_WINDOW_DAYS = 7`, symmetric (±7 days), for race-pack candidates only. Reasoning and its limits: "Measured scoring" and "Real gaps" (assumption, not measured on real data; the real gap count is a local step). Approve 7, give another value, or ask for the local count first. The measurement table of AC 5 is produced after approval and recorded in the Dev Agent Record.
- [x] **Gate item 2: the exclusion list of the additive merge** (narrows the owner's answer): `activityType`, `coreEventName`, `location` and its keywords are never written onto the main event, even when empty there. Confirm, or name fields to add or remove.
- [x] **Gate item 3: which stored events are main-event candidates:** `activity_type` null or `'NONE'` only (so a `SIDE_ACTIVITY`, `OTHER` or another pickup is not a target). Confirm, or widen.
- [x] **Gate item 4: search order:** race-pack search first, ordinary search as the fallback, and `racePackLink` set on both when the candidate is a main event. Confirm.
- [x] **Gate item 5: stated consequences and gaps:** (a) most pickups 2 or more days before the race are `mid` suggestions (weights are fixed); (b) a main post that arrives after its pickup is not matched by this story; (c) the drain and the AI reviewer's floor do not know the race window. Accept, or ask for a follow-up row.
- [x] **Any change to an acceptance criterion, scope or architecture, any database write, GraphQL schema change or auth change** is the owner's: none is proposed here.
- [x] Explicit human approval state: **APPROVED** (owner, 2026-12-16).

## Testing Requirements

1. **Domain (`race-pack-match.test.ts`, 100% lines, branches, functions, statements).** `isRacePackEvent` (the exact value, another activity type, null, undefined, lower-case string); `isRacePackMainCandidate` (null, `NONE`, each of the 7 other values false, an unknown string false); `selectRacePackNameInput` (core name trimmed; empty or whitespace core falls back to the raw name; both empty gives an empty input); `RACE_PACK_DATE_WINDOW_DAYS` equals the approved value and `DATE_WINDOW_DAYS` still equals 2; `RACE_PACK_NEVER_WRITTEN_FIELDS` lists exactly the approved fields; the activity-type literal equals `ACTIVITY_TYPES[1]` and the one in `compute-display-flags.ts` (one source).
2. **Measured scoring (pure, domain).** A table-driven test over `decideMatchTier` for the signal rows and the gaps 0, 1, 2, 3, 5, 7, 8 of "Measured scoring" (name similarity 1.0 and 0.8, a venue stated on both sides, windowDays 2 and the race window), asserting the tiers of the table, the `capTierWhenOutsideDateWindow` behaviour (a `high` at 5 days is `high` with the race window and `mid` with 2), and that no pickup reaches the mid-to-high promotion. Its output is the table the dev pastes into the Dev Agent Record, with the weekly-series count of AC 5(b) (a fictional series "Sunday Run Series" with one event a week: how many neighbours windows 2, 3, 5, 7, 10 and 14 admit).
3. **Backend integration (`match-event-to-existing.race-pack.test.ts`, local Postgres, fictional names such as "Alpha Run", fictional accounts, fixed dates; every row created is deleted in `t.after`).** (a) A pickup (core name "Alpha Run", activity `RACE_PACK_COLLECTION`) 5 days before a stored main event with `core_event_name = 'Alpha Run'` and the same account: admitted, tier `mid`, `racePackLink`, `windowDays` = the race window. (b) The same with a stored main event whose core name is null and whose raw name is similar: admitted on the raw name. (c) A main event with a different core name but a similar raw name is matched on the core name only when the core is set (COALESCE), proving "without a core name" is the only raw-name case. (d) Boundary: exactly the window days apart is admitted, one more day is not (and a non-race-pack event 3 days apart is NOT admitted: the shared window still 2). (e) A candidate that is itself a `RACE_PACK_COLLECTION` event, or `SIDE_ACTIVITY`, is not a candidate of the race-pack search. (f) The same-post sibling guard, the `deleted_at` and merged exclusions and the candidate limit hold for the race-pack search. (g) No main event: the fallback search runs and a repeat pickup by another account matches the first pickup through the ordinary path; a lone pickup is inserted as before. (h) A shared-link candidate outside the window is capped at `mid` as before.
4. **The merge (integration, through `writeIngestionDecision` or `processIngestionJob`).** A `high` pair (same account, shared link, same venue, fictional): the main event keeps its race-day schedule, name, slug, primary post, `activityType`, `coreEventName` and `location`; a new non-main schedule row exists with the pickup's date; the pickup post is linked in `event_posts`; no `event_slug_aliases` row; the display date of the event is still the race day; no new event row; `shouldNotify` false. Also: a main event with an empty `location`, `activityType` and `coreEventName` stays empty after the merge (exclusion list); a field filled on the main event is not overwritten; a moderator-protected field is respected; a stub-repeat link and a default non-race-pack `high` write behave exactly as before (existing tests in `set-event-primary-post.test.ts` stay green and unedited). A `mid` pair queues one `event_match_candidates` row and inserts the pickup as its own event.
5. **Decision log.** `build-dedup-decision-log.test.ts`: a race-pack match and a no-match race-pack event carry `racePack` and `windowDays`; an ordinary event logs `racePack: false`, `windowDays: 2`; no name, caption, handle or account id appears.
6. **Index shape (AC 3).** The SQL of `buildRacePackNameCondition` (Drizzle `.toSQL()` or the rendered fragment) contains the bare `"core_event_name" % ` and `"event_name" % ` and no `coalesce(` or `lower(` in the `%` legs; `pg_indexes` rows for both index names have `gin_trgm_ops` and `WHERE (deleted_at IS NULL)`. **Do not assert on an EXPLAIN plan on the small local table** (see the trap in Dev Notes).
7. **Isolation and exposure ratchets.** A test that `DATE_WINDOW_DAYS === 2`, that `drain-match-backlog.ts`, `dedup-review-apply.ts` and `match-scoring.ts` do not reference `RACE_PACK_DATE_WINDOW_DAYS`, and that `dedup-review-evidence.ts` and `dedup-review-export.ts` name none of `coreEventName`, `core_event_name`, `activityType`; the existing matching-inputs ratchet stays green and unedited.
8. **Shared path.** One test that `evaluateIngestionMatch` with `matchWithoutSourcePost` (the moderator preview) returns the race-pack match without writing (AD-40), and one that a message without `activityType` takes the ordinary search.
9. **Row-count ratchet.** The backend run through `run-tests-with-row-count-ratchet.ts` leaves no extra row (accounts, posts, events, schedules, event_posts, event_match_candidates, aliases all removed by the test). Fixed clocks: no assertion depends on the real clock (`testing.md`, "Time in Tests"); dates are fixed strings.
10. **E2E:** none (no user flow or UI changes); the testing-trophy integration tests above are the primary proof, with the "unhappy path" covered by (3d), (3e), (3g) and the exclusion-list case of (4).

## Deliverables Checklist

- [x] `race-pack-match.ts` and its 100% test, exported through the `events` barrel
- [x] The race-pack search in `match-event-to-existing.ts` with the shared scoring loop
- [x] `racePackLink` in `enrichAndPromoteEvent` and in `writeIngestionDecision`
- [x] The two decision-log fields and their test
- [x] The measured table and the weekly-series count in the Dev Agent Record, the proposed window value for the owner
- [x] The integration, index-shape and isolation tests above
- [x] `7-event-dedup.md`, `event-dedup-flow.html` (flow and status), one sentence each in `backend-database.md` and the spine AD-30 Rule 7 line
- [ ] Pull request opened on `claude/s-C4` (production deploys; Story 11.14 untouched), not merged

## Out of Scope

- **Story 11.14** (the grid card; waits for the owner's prototype): no file of it, no sprint-status row, no card code.
- **Stories 11.11 and 11.15** (backfill, local): their race-pack step reads this matcher later; this story writes no production data and runs no script.
- **Event Groups** (Epic 13): a merged pickup joins no group; nothing about groups is written.
- **Changing weights, thresholds, `DATE_WINDOW_DAYS`, `SHARED_LINK_DATE_WINDOW_DAYS` or `MID_PROMOTION_MAX_DAY_DIFF`**; teaching the backlog drain or the AI reviewer's floor the race window; matching a main post that arrives after its pickup (gate item 5).
- Any prompt, schema, fingerprint, model or `maxOutputTokens` change; any new Gemini call; any GraphQL, auth, migration or infrastructure change.
- Showing the core name anywhere; a moderator screen for race-pack suggestions (the existing one is used).

## Definition of Done

- [x] AC satisfaction (all 15), with the owner's approved window value and gate answers recorded
- [x] Required tests passing: domain 100% gate, backend tests against the baseline (no new failure; the two known failures named), row-count ratchet clean, the named ratchets green and unedited
- [x] Lint and type checks passing for the touched packages (`packages/domain`, `apps/backend`)
- [x] Docs, diagram and the two one-line rule edits done in the same change
- [ ] PR opened with the production-deploy note; not merged; no file of Story 11.14, C6a or L6 touched; no real post URL, caption, name, id, key or database URL in any committed file or in the PR text

## Completion Status

- [x] Implemented and verified 2026-12-16 (`claude-sonnet-5-5`, bmad-dev-story): status `review`. Pre-Coding Approval Gate approved by the owner (window 7; exclusion list as written; items 3 to 5 as written). Open: the pull request (Task 7 and the last Deliverables/DoD lines stay unticked until it is opened; the owner merges it, production deploys because the dedup path changed).

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (bmad-dev-story, cloud, branch `claude/s-C4`).

### Implementation Plan

- Domain: `race-pack-match.ts` (constants, `isRacePackEvent`, `isRacePackMainCandidate`, `selectRacePackNameInput`, `RACE_PACK_NEVER_WRITTEN_FIELDS`), exported through the `events` barrel; the literal comes from `ACTIVITY_TYPES[1]` (one source; a test reads `compute-display-flags.ts` to prove its private copy is the same string).
- Backend matcher: `findMatchingEvent` keeps its ordinary SQL; the date/link admission, the same-post guard, the organizer-handle lookup and the per-candidate scoring loop became shared local functions used by both searches (no copy). `findRacePackMatch` (exported) and `buildRacePackNameCondition` (exported, the SQL the index-shape test reads) are new. A race-pack result ends the search only when it is `mid` or `high`; `low` or none falls through to the ordinary search. `racePackLink` is set on both searches when the candidate is a main event.
- Write: `EnrichOptions.racePackLink` in `enrichAndPromoteEvent` (additive, `shouldPromote = false` without the ordering, `RACE_PACK_NEVER_WRITTEN_FIELDS` and the location keywords skipped, registration options still unioned); `mergeSchedules` inserts a pickup date with stage `preparation` (source `default`) when none or `event` came with it. `writeIngestionDecision` passes `racePackLink`; `buildDedupDecisionLog` gains `racePack` and `windowDays`.
- No change to `match-scoring.ts`, `drain-match-backlog.ts`, `dedup-review-apply.ts`, any prompt, schema, GraphQL, migration or infrastructure file.

### Debug Log References

- Backend `tsc` caught a `MatchSignals` fixture missing the two new fields (fixed in `build-dedup-decision-log.test.ts`). `pnpm build` caught `import.meta` in the new ratchet test (backend builds as CommonJS): it now resolves paths from `process.cwd()` like `suggested-match-resolve-ratchet.test.ts`.
- Test (c) first admitted a match through the ordinary fallback at a 2-day gap: the fixture gap was moved to 7 days, which only the race window admits.

### Completion Notes List

- **Measured table (AC 5a), pure test over `decideMatchTier`, name similarity 1.0, scored tier by day gap:** organizer only: mid, mid, mid (0, 1, 2 to 7 days). Organizer + link: high, high, mid. Organizer + venue: high, mid, mid. Organizer + link + venue: high, high, high. Link + venue (other account): mid, mid, mid. Link only: mid at gap 0 (0.45), low from gap 1. Venue only and nothing: low. A `high` at 5 days stays `high` with the race window and is `mid` with 2. No pickup reaches the mid-to-high promotion. **One cell of the story's pre-computed table was wrong** (link only, gap 0); recorded in Dev Notes, weights untouched.
- **False-candidate cost (AC 5b), fictional weekly series (one event every 7 days, pickup 1 day before one of them): neighbours admitted by window 2, 3, 5, 7, 10, 14 days = 1, 1, 1, 2, 3, 4.** Window 7 adds one wrong-week neighbour (a score-0 date term, so it can only be `low` or `mid` through the organizer plus a very similar name, and the series' own next/previous event shares the core name). **Proposed value 7 (approved by the owner at the gate).** Real pickup-to-race gaps are NOT measured here (no production data read); the local read-only count belongs to Story 11.11's dry run (slice L4).
- **Pickups that score mid (decisions-file request):** by the table, a pickup 2 or more days before the race, no shared link and no shared venue, scores 0.525 with the organizer's account (mid) and is low from another account with no link or venue; so most such pickups are `mid` suggestions for a moderator. The count on real data is not measured (no production access).
- **Default-mode behaviour verified in the code before fixing the design (relayed answer asked for it):** `enrichAndPromoteEvent` non-additive overwrites fields, runs `shouldNewPostBecomePrimary` (may promote and re-slug) and `mergeSchedules` deletes every schedule the new post does not repeat; the new option avoids all three.
- **Owner-decision conflict resolved toward the decisions file:** the story's Known-interplay bullet said registration options are not unioned on an additive link; the relayed owner answer says they are. Implemented as the answer; the bullet is corrected in Dev Notes.
- **Stage of the pickup date (needs the owner's eye):** with the stage switch off a pickup's added date would have become the main schedule; the code stores it as `preparation` (source `default`). This follows the owner's stated intent (race day stays main) but is a small rule the story did not spell out; AC 7 and the AC text are unchanged.
- Tests added: domain `race-pack-match.test.ts` (10 tests, 100% gate green, badge unchanged); backend `match-event-to-existing.race-pack.test.ts` (13 subtests: a to h, index shape and `pg_indexes`, the high merge through `evaluateIngestionMatch` and `writeIngestionDecision`, the mid queue, the preview and the message without `activityType`), two `racePackLink` cases in `set-event-primary-post.test.ts`, the race-pack case in `build-dedup-decision-log.test.ts`, `race-pack-window-isolation.ratchet.test.ts` (3). `event-matching-inputs-not-exposed.ratchet.test.ts` is unedited and green.
- **Verification run (2026-12-16):** `run-check --kind lint`: all 8 tasks pass. `run-check --kind build` (unfiltered): all 8 pass. Domain tests with the 100% gate pass; `node scripts/coverage-badge.mjs --check`: current (100%). Backend, full run through `run-tests-with-row-count-ratchet.ts` (run-check's own 20-minute cap killed the backend task, so the direct command ran): 3542 tests, 3504 pass, 4 skipped, 34 fail, **all 34 in the scraper area** (`scraper lambda daily-batch branch` x4, `trigger-brightdata-for-target`, `get-scrape-targets batch targeting tests`, `scrape backoff (IDEA-105)`, `returns CAPACITY_EXHAUSTED...`); the baseline names four of these; for the rest I stashed my change and ran `get-scrape-targets.test.ts` and `scrape-backoff.test.ts` on the clean tree: the same failures (13). No dedup, ingestion, matcher, enrich or ratchet test fails. The row-count ratchet reports only 34 swept `profile_lookup_attempts` audit rows (the harness' own sweep). The `infrastructure` workspace (CDK stack tests) shows 2 failures standalone (a missing prod env var and a template mismatch) and more under the parallel `pnpm test`; they are not in the baseline but the change touches no infrastructure file or env variable, and the individual file I ran passes; flagged for the owner.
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

- 2026-12-16: Story 11.10 implemented: race-pack search first against main events (core name, window 7), additive keep-primary `high` write, `racePack` and `windowDays` decision-log fields, docs and diagram, tests; status `review`.


### Review Findings

Code review 2026-12-16 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; 3 of 3 layers returned). Diff: `claude/s-C4` against `origin/master`.

- [x] [Review][Decision] (owner 2026-12-16: keep as written, accepted consequence, no change) A race-pack `mid` against a main event ends the search, so an ordinary-search `high` (a repeat pickup of an already stored pickup, same day and venue) is never reached and the new pickup is inserted as a third event — AC 6 says only `low` falls through, so the code matches the story; the choice is whether `mid` should also fall through and the better tier win (blind+edge+auditor).
- [x] [Review][Patch] `mergeSchedules` matched branch (pickup date equals an existing schedule date, gap 0) fills the race-day row's `location`, coordinates and may patch its `stage` via `resolveStagePatch`; with `racePackLink` skip location, coordinates, keywords and stage patches in that branch [apps/backend/src/lib/events/set-event-primary-post.ts:425-447]
- [x] [Review][Patch] `pickupStage` rewrites only `undefined` or `event`; a `null` or other stage on a pickup row is stored as is — treat `null` as absent too [apps/backend/src/lib/events/set-event-primary-post.ts:397-400]
- [x] [Review][Patch] A stored main event whose `core_event_name` is `''` is never matched (`IS NULL` leg false, similarity 0): make the raw-name leg `(core IS NULL OR core = '')` on bare columns and add a test [apps/backend/src/lib/events/match-event-to-existing.ts:209-211]
- [x] [Review][Patch] Test gaps against Testing Requirements 3(f) and 4: no `merged_into_event_id` exclusion case, no `CANDIDATE_LIMIT` case for the race-pack search, no assertion of the event's display date after `refreshEventDerivedFields`, no same-date pickup case, no pickup-through-ordinary-fallback case (`racePackLink` true with `windowDays` 2) [apps/backend/src/lib/events/match-event-to-existing.race-pack.test.ts]
- [x] [Review][Patch] The decision log cannot tell a `racePackLink` write from a plain match, and a no-match pickup logs `windowDays: 7` though the fallback ran with 2: add `racePackLink` to the line and document both in `7-event-dedup.md` [apps/backend/src/lib/ingestor/build-dedup-decision-log.ts:44-95]
- [x] [Review][Defer] Redelivery or Apply of an already linked pickup finds no `events` row and `buildSameSourcePostGuard` excludes the main event, so a third event can be inserted — same shape as every `high` enrich today [apps/backend/src/lib/ingestor/write-ingestion-decision.ts:109] — deferred, pre-existing
- [x] [Review][Defer] The candidate query joins `schedules`, so `CANDIDATE_LIMIT` (20) caps event-schedule rows, not events; the 7-day window makes multi-schedule events crowd it — the ordinary search has the same shape [apps/backend/src/lib/events/match-event-to-existing.ts:179-196] — deferred, pre-existing
- [x] [Review][Defer] `activityType` comparisons are exact-case (`NONE`, `RACE_PACK_COLLECTION`); an empty or differently cased stored value is never a pickup target [packages/domain/src/events/race-pack-match.ts] — deferred, pre-existing data contract

Dismissed as noise: 11 (the Blind Hunter claim that the dedup-flow diagram update is missing was a false alarm: the diagram is in the commit, only outside the diff given to it; the union of a pickup's registration options is the owner's answer of 2026-12-16; `registrationAudience` and `participationMode` filling stays inside the owner's exclusion list as written; the `mid`-pickup duplicate card and the 0.3 trigram recall limit are consequences the owner accepted at the gate; substring-scan ratchet, regex-read domain test, `ACTIVITY_TYPES[1]` position, hard-coded gap table and redundant condition are cosmetic).
