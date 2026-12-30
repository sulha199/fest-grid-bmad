# Story 13.1: Add event groups with detectors behind switches and moderator review actions

## Story Details

- Epic: 13 (Event Groups)
- Story ID: 13.1
- Story key: `13-1-add-event-groups-with-detectors-behind-switches-and-moderator-review-actions`
- Status: in-progress (part A built, round 3 follow-up done and ready for the third review; the story stays `in-progress` until part B, owner 2026-12-29)
- Process tier: Full
- Slice: E13 (batch `s-E13`), the first story of the epic
- **Two pull requests, API first** (owner, 2026-12-29). **Part A** (this batch): tables, the single writer, the detectors with their switches off, the moderator mutations and reads, the group review queue and the moderator skill. **Part B** (a second batch and pull request, started only after part A is merged and its `deploy-infrastructure` job is green): the web moderator screen. Part B's tasks are written below so the story is complete, but **nothing marked Part B is built in the part A batch**; the only web file part A touches is the regenerated, committed GraphQL types file.
- Depends on: AD-63 (written, measured 2026-12-28); Stories 11.11 and 11.15 (core names filled for active events, done). The duplicate sweep does **not** gate this story (AD-63 Q8: it gates Story 13.3 only).
- Backlog: IDEA-261019-hnl and IDEA-261019-1pm are named by the epic, but neither row is on master's `backlog.yaml` (they were on the PR 87 branch). This story matches no row on the board.

## Story

As a visitor,
I want related events linked as a series, a programme or an activity group,
so that I see what belongs together.

(Part A is invisible to a visitor: it builds the data, the detectors and the moderator tools. The visible effects are Stories 13.2 and 13.4.)

## Acceptance Criteria

Source: `epics.md` "Story 13.1" (its five criteria), AD-63 (all 14 rules; measured 2026-12-28), `epic-13-readiness.md` "AC corrections", and the owner's decisions of 2026-12-29 (decisions file `decisions/s-E13.md`, "Story 13.1" and "For every story in this batch"). The Small local pre-step of the epic's first criterion **is done** (`_bmad-output/poc/event-groups/findings.md`, step 10, owner-approved 2026-12-28): the constants below come from AD-63 and are not measured again.

**Part A (this batch)**

1. **Tables and columns.** Given the migration, then `event_groups` exists (`id`, `name`, `kind` `SERIES | PROGRAMME | ACTIVITY`, `anchor_event_id`, `window_start_date`, `window_end_date`, `confidence`, `source`, `status` `ACTIVE | DISSOLVED`, `reviewed_at`, `reviewed_by_user_id`, timestamps), `events` has `group_id` (nullable FK, at most one group per event), `series_key` and `group_detection_state` (columns in "Table definitions" below), `event_merges` has `loser_prior_group_id`, `event_groups` enables row level security in the same migration, and `apps/backend/src/db/row-level-security.test.ts` passes. The ACTIVITY anchor is **not** a member (its `group_id` is not set by being the anchor).
2. **One writer.** Every write of `event_groups` and of `events.group_id` goes through one module, `apps/backend/src/lib/event-groups/event-group-writer.ts`. Creation and attach are serialised by one transaction-scoped advisory lock (key in "Writer, lock and cap"). A ratchet test fails when any other non-test file under `apps/backend/src` writes either (the merge path calls the writer's two named helpers, AC 9).
3. **Switches, all off.** Four detectors each have their own switch, read in one place (`apps/backend/src/env.ts`): `EVENT_GROUP_DETECTOR_ACTIVITY`, `EVENT_GROUP_DETECTOR_PROGRAMME_TITLE`, `EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT`, `EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT`. The value is **the instant the detector was switched on** (an ISO 8601 UTC instant). Unset, empty or unparsable means off; a valid instant means on **from that instant**. Tests assert the default (all four off) and that an invalid value is off.
4. **Only new events become members.** When a detector is on, an event can become a member only when its `created_at` is at or after that detector's instant (owner, 2026-12-29: "Hanya event baru"). The anchor of an ACTIVITY group may be older. Older events wait for the Story 13.3 backfill.
5. **Detectors** (pure code, no model call, AD-63 Rules 2 to 4; constants "measured 2026-12-28"). In this fixed order, the first that applies wins and a detector never moves an event later: (a) ACTIVITY: the event's `activity_type` is not `NONE` and a same-account, non-stub, active main event (`activity_type` `NONE` or null) with a containment-linked series key has the event's dates within **28 days before the main event's first day up to its last day**; the nearest first day wins; the main event is `anchor_event_id`. (b) PROGRAMME, only by the title pattern: two or more events of one account whose titles have the form "Umbrella – Activity" (a dash with spaces around it; an umbrella of two words or more), the same umbrella, dates overlapping and places that do not differ; the group name is the umbrella text. (c) SERIES, same account: series keys equal (source `SERIES_EXACT`) or containment-linked (every word of the shorter key, two or more words, is in the longer key; source `SERIES_CONTAINMENT`), places differ or dates differ (an event with the same title, date and place is a possible duplicate and is not grouped). (d) SERIES, across accounts: `pg_trgm` `similarity` of the two series keys at least **0.80**, or at least **0.75** when the organizers are the same (every word of one `events.organizer_name` is in the other, or the letters are the same); containment alone does **not** link across accounts; places differ; dates overlap or are within **30** days; source `SERIES_CROSS_ACCOUNT`. Every other event is not grouped.
6. **Series roll.** A new occurrence joins an open (`ACTIVE`) series when its first date is within **120 days** (one account) or **30 days** (across accounts) of the series' latest date; otherwise it opens a new series. A group of one kind never absorbs another group (groups never merge); an event whose best link is a member of a PROGRAMME or ACTIVITY group is not grouped (one group per event).
7. **Who joins.** Same country only: the main schedule's `location_details.countryCode` must be present and `location_resolution` must be neither `online` nor `account_default`, for the event and (ACTIVITY) its main event, and the two country codes must be equal; otherwise no group. A stub (`detail_level = 'stub'`), and an event with no `day`-precision schedule row, neither creates nor joins a group; a stub that a later post promotes is evaluated then. Location is never inherited from a group.
8. **Safety net.** A daily cap of **20** groups created per UTC day bounds creation (attaching to an existing group is not capped; an event stopped by the cap is left unevaluated and logs `event_group_cap_reached`). Every group applies at once: nothing in ingestion, matching or display waits for a moderator; a failure in group detection never fails or rolls back ingestion (it runs after the ingestion transaction commits, errors are caught and logged).
9. **Merge interaction (AD-63 Rule 9).** Groups never merge. `mergeEvents` keeps the survivor's `group_id`, journals a loser's membership in `event_merges.loser_prior_group_id` and clears the loser's `group_id`; `undoEventMerge` restores it only when that group is still `ACTIVE`. A merge never moves an event between groups. Automatic merging never merges two events that are members of the same active group: the stored-pair evaluation (`evaluateStoredPair`, used by the backlog drain, the AI review export and its floor) answers `low` for such a pair; a moderator's own merge in the app stays allowed. A group whose anchor was merged away or deleted is left as it is (Story 13.2 fails open on a non-active anchor).
10. **Moderator review actions** (AD-63 Rule 10): `detachEventFromGroup`, `renameEventGroup`, `changeEventGroupKind` (SERIES and PROGRAMME only, see "Decisions"), `dissolveEventGroup` (restores every member: `group_id` to NULL, `status` `DISSOLVED`, nothing deleted), and `markEventGroupReviewed`. A detach that leaves a SERIES or PROGRAMME with fewer than two active members, or an ACTIVITY group with no active member, dissolves the group in the same transaction. A detached event, and every member of an explicitly dissolved group, is never put back by a detector (`group_detection_state = 'DETACHED'`); when a detach leaves too few members and the group dissolves by itself, only the detached event is marked `DETACHED` and the member left (which no moderator judged) stays `EVALUATED`, so a later group may take it (owner, 2026-12-29, extra follow-up round); a later new event may open a fresh group (owner, 2026-12-29). Each action is a reversal, never a gate on display; each is moderator-only (AD-7).
11. **Moderator reads.** `Query.moderatorEventGroups(first, after, needsReview)` and `Query.moderatorEventGroup(id)`, moderator-only, return the `EventGroup` type (fields in "API surface"); the members of a page of groups are read in one batched query (never a query per row). No GraphQL field carries the core name, the activity type or the series key (AD-63 Rule 8); the Story 11.13 exposure ratchet is extended to the series-key column and the new column name.
12. **Group review queue (AD-63 Q3, owner 2026-12-27).** The nightly list of newly created cross-account groups and the less-certain notice are **a queue of the moderator skills** (the `moderation-bridge` pattern), not a mail: a new queue `event-groups` lists the `ACTIVE`, not yet reviewed groups whose source is `SERIES_CROSS_ACCOUNT` or `SERIES_CONTAINMENT`. Actions: `keep`, `detach` (with a member id the export listed), `dissolve`, `to-series`, `to-programme`, and `rename` (with the id of a member the export listed; the server sets the name to that member's stored core name; free text cannot travel through a public input, owner 2026-12-29). Every action goes through the same mutations as the web, as the invoking moderator. A moderator skill `moderator-group-review` is added and the shared `moderation-bridge` skill, workflow input list and docs name the queue.
13. **Names kept apart (AD-63 Rule 14).** `EventGroup` is not `RelatedEventGroup` / `relatedEventGroups`; the group kind `ACTIVITY` is not `EventType.ACTIVITY` nor `events.activity_type`. No new name reuses either.
14. **Documentation and switches wired.** The four variables are passed by `ci.yml`'s `Deploy CDK Stack (Prod)` step and set on the Ingestor and API Lambdas only (stack test), listed in `SETUP_WALKTHROUGH.md` (switch table); `docs/infrastructure/3-database.md` (tables, RLS list), `docs/infrastructure/8-moderation-bridge.md` (queue table, the two owner-run grants) and `docs/infrastructure/architecture-diagram.md` (bridge queue list) are updated; the dedup flow diagram `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html` gets the same-group rule; AD-63's status line in the spine names part A as built.
15. **Generated types.** `pnpm codegen` is run and both committed outputs (`apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts`) are regenerated; nothing else under `apps/web` or `packages/ui` changes in part A. GraphQL changes follow the deploy order: the API ships first.

**Part B (a later batch, after part A is merged and its `deploy-infrastructure` job is green; not built in this batch)**

16. A new tab **Event groups** in the existing Moderator Tools shell lists groups (name, kind, member count, source, a "waiting for review" mark) and opens a detail view with the members (event name, date, place, link to the event page) and the four actions plus "mark reviewed": detach one member, rename (free text, 1 to 120 characters), change kind (SERIES or PROGRAMME), dissolve (with a confirmation). EN and ID copy, the analytics events and the accessibility cases below. It is built from existing primitives (Gate 2: no gap).

## Tasks / Subtasks

**Part A**

- [x] **Task 1: Pure logic in `packages/domain` (AC 3, 5, 6, 7, 10, 12)**
  - [x] 1.1 `buildSeriesKey(name)`: lower case, accents and punctuation removed, the year and episode or edition numbers removed, a Roman numeral and a number word (English `one`..`ten`, Indonesian `satu`..`sepuluh`) equal to its digit, a hyphen between a letter and a digit joined (`x-99` equals `x99`, also a digit then a letter); the **venue name stays**; "ke-N" and a year after a hyphen are handled as the POC did. 100% unit tested with fictional names (`packages/domain/src/events/series-key.ts`).
  - [x] 1.2 `seriesKeysLink(a, b)` (`equal | contained | none`, containment as a **set of words**, the shorter key at least two words) and `organizersMatch(a, b)`.
  - [x] 1.3 `parseUmbrellaTitle(title)` (the "Umbrella – Activity" form, umbrella of two or more words, returns the part before the dash).
  - [x] 1.4 `isSettledCountry({ locationResolution, countryCode })`, `activityWindowContains(...)` (28 days before the first day to the last day), `seriesRollGapDays(sameAccount)` (120 / 30), `parseDetectorSwitch(value)` (the instant or null).
  - [x] 1.5 `planGroupAssignment(event, candidates, options)`: a **pure** function returning `none | attach | create` with kind, source, confidence, name and window, implementing the fixed order of AC 5 and the rules of AC 6 and 7, so the SQL code only fetches candidates. Closed lists as constants: `EVENT_GROUP_KINDS`, `EVENT_GROUP_SOURCES` (`SERIES_EXACT`, `SERIES_CONTAINMENT`, `SERIES_CROSS_ACCOUNT`, `PROGRAMME_TITLE`, `ACTIVITY_TYPE`; plain text in the database so Story 13.3 can add `SPLIT` without a migration), `groupNeedsReview(source)`.
  - [x] 1.6 Export through `packages/domain/src/events/index.ts` (the `@festgrid/domain/events` subpath exists; no new subpath). Keep `pnpm --filter @festgrid/domain test` at 100% (c8) and regenerate `docs/badges/domain-coverage.json`.
- [x] **Task 2: Schema and migration (AC 1, 9)**
  - [x] 2.1 Add the tables and columns to `packages/database/schema.ts`; generate **one** migration with `pnpm run generate` (never hand-set `when`); hand-edit it for `ENABLE ROW LEVEL SECURITY` on `event_groups` and for the partial indexes drizzle-kit drops (`CREATE INDEX ... WHERE`), as 0116 and 0117 did.
  - [x] 2.2 `getTablesInDeleteOrder` (`packages/database/delete-order.ts`): handle the foreign-key cycle (`events.group_id` and `event_groups.anchor_event_id`) by skipping the named `event_groups.anchor_event_id` edge (the `ON DELETE SET NULL` side), as it skips the `events` self-reference; test it.
  - [x] 2.3 `event_merges.loser_prior_group_id` (uuid, nullable, **no** foreign key: ids only, like the other journal columns).
- [x] **Task 3: Switches and wiring (AC 3, 14)**
  - [x] 3.1 Four functions in `apps/backend/src/env.ts` over `parseDetectorSwitch`; `apps/infrastructure/lib/festgrid-backend-stack.ts` sets them (default `''`) on the Ingestor and API Lambdas only; stack test; `ci.yml` passes `vars.<NAME>`; `SETUP_WALKTHROUGH.md` switch table (these are repository variables whose value is the instant).
- [x] **Task 4: The group writer (AC 2, 8, 10)** (`apps/backend/src/lib/event-groups/event-group-writer.ts`)
  - [x] 4.1 `createGroupWithMembers`, `attachMember`, `detachMember` (with the auto-dissolve rule), `renameGroup`, `changeGroupKind`, `dissolveGroup`, `markGroupReviewed`, plus the two merge helpers `releaseMembershipForMerge(executor, loserId)` and `restoreMembershipAfterUndo(executor, eventId, priorGroupId)`; each takes the caller's executor (never opens its own transaction), takes the advisory lock where it creates or attaches, and recomputes `window_start_date` / `window_end_date` from the members' `day`-precision rows.
  - [x] 4.2 The ratchet test (only this file writes `event_groups` or `events.group_id`), a switch-default test and a "dissolve restores every member" test.
- [x] **Task 5: Detection orchestration (AC 4 to 8)**
  - [x] 5.1 `apps/backend/src/lib/event-groups/detect-event-groups.ts`: `detectGroupsForEvent(eventId)`: reads the event, checks eligibility (full detail, `created_at` at or after the switch instant, day-precision dates, settled country, not already evaluated), computes and stores `series_key`, fetches candidates by detector (bounded queries, trigram index, at most 3 queries in flight), calls `planGroupAssignment`, applies the plan through the writer, sets `group_detection_state = 'EVALUATED'`, logs one JSON line (ids, codes and counts only, never a name).
  - [x] 5.2 Call it from `processIngestionJob` after the transaction commits, for an inserted event and for the event a `high` match enriched (a promoted stub), inside the existing try/catch pattern; **not** from the moderator re-extract Apply (it creates stubs only, which never group; record this in the Dev Agent Record).
- [x] **Task 6: Merge and dedup interaction (AC 9)**
  - [x] 6.1 `merge-events.ts` (journal and clear, through the writer helper), `undoEventMerge` (restore), `evaluateStoredPair` same-group guard; update the dedup flow diagram and its status section; `merge-events-grants.test.ts` still passes (the merge writes no new table).
- [x] **Task 7: GraphQL (AC 10, 11, 13, 15)**
  - [x] 7.1 `apps/backend/src/schema/event-groups.graphql` and the resolvers (`requireModerator(context)` as the first top-level statement); `auth-surface.ratchet.test.ts` and `event-matching-inputs-not-exposed.ratchet.test.ts` (add `series_key`, `seriesKey`, `group_detection_state` to the pattern) pass; a shared read function `readEventGroupsForReview` (used by the resolver and by the queue, never a second copy); `pnpm codegen`; commit both generated files.
- [x] **Task 8: Review queue and moderator skill (AC 12)**
  - [x] 8.1 `apps/backend/src/lib/moderation-bridge/contract.ts` (queue name, actions, the two id keys), `queues.ts` (lister), `apply.ts` (mutation branches), `.github/workflows/moderation-bridge.yml` (`queue` options), `.claude/skills/moderator-group-review/SKILL.md`, `.claude/skills/moderation-bridge/SKILL.md`, `docs/infrastructure/8-moderation-bridge.md`.
- [x] **Task 9: Tests and close (all ACs)** per "Testing Requirements"; the legal-documents check (CLAUDE.md section 8) and the owner-run grants recorded in the Completion Notes.

**Part B (second batch; not built in part A)**

- [ ] **Task 10: Moderator tab (AC 16)** in `apps/web/src/app/[locale]/moderator/tools/`: `event-groups-content.tsx`, `event-groups-hooks.ts`, `event-groups.graphql`, a members-list file, the tab in `moderator-tools-content.tsx`; reuse `TabbedShell`, `ConfirmActionDialog`, `Button`, `Badge`, `StatusBadge` (`pendingReview`), `PaginationControls`, `useRequireModerator`; no new `packages/ui` component (Gate 2).
- [ ] **Task 11: Part B copy, analytics, accessibility and tests** (below).

## Dev Notes

### Planned-changes block and read-before-edit list

Epic 13 is in the planned-changes area of `_bmad-output/project-context.md` ("Epic 13 has its own rules in AD-63"). Read before editing: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md` (and `frontend-ui.md` for part B); AD-63 (`festgrid-architecture-spine.md`, all 14 rules), AD-60 Rule 5 (core name display), AD-7, AD-54, AD-30 Rules 7 and 9; `docs/infrastructure/8-moderation-bridge.md`, `3-database.md`; `epic-13-readiness.md` (Gate 1 and Gate 3 carried below); `_bmad-output/poc/event-groups/findings.md` (numbers only). Part A touches `apps/backend`, `packages/database`, `packages/domain`, `apps/infrastructure`, `.claude/skills` and docs, so the backend, security and testing area files are all mandatory.

### Current code state, what this story changes, what must be preserved

| File (UPDATE) | Today | This story | Preserve |
|---|---|---|---|
| `packages/database/schema.ts` | `events` has `core_event_name`, `activity_type`, `detail_level`, `merged_into_event_id`, `notified_at`; `event_merges` journals ids only; `event_groups` does not exist | the table, three `events` columns, one `event_merges` column | the journal-with-empty-default pattern (`repointedRegistrationOptionIds`); soft delete on `events` |
| `packages/database/delete-order.ts` | topological sort over the FK graph; skips only a table's self-reference; **throws on a cycle** | skip the `event_groups.anchor_event_id` edge | the cycle error for any other cycle |
| `apps/backend/src/lib/ingestor/process-ingestion-job.ts` | transaction (idempotency lookup, `evaluateIngestionMatch`, `writeIngestionDecision`), then the log line, then an awaited `notifyNewEvent` in a try/catch | after the commit, call `detectGroupsForEvent` for the inserted or enriched event, in its own try/catch | the notification order and the rule that a failure never fails the SQS record |
| `apps/backend/src/lib/ingestor/write-ingestion-decision.ts` | shared with the moderator re-extract Apply; inserts events, schedules, queues `mid` suggestions | **unchanged** (detection runs after the commit, in the caller) | `events.postId` write ratchet; `refreshEventDerivedFields` after the schedule insert |
| `apps/backend/src/lib/events/merge-events.ts` | 12 steps: favorites, schedules, calendar, reports, event posts, registration options, aliases, `notified_at`, soft-delete the loser, journal row | between step 9 and 10: journal and clear the loser's `group_id` through the writer helper; `undoEventMerge` restores | every existing journal column; the `dedup_review_apply` grant list (no new table is written by `mergeEvents`) |
| `apps/backend/src/lib/events/drain-match-backlog.ts` (`evaluateStoredPair`, line 117) | the one stored-pair tier derivation used by the drain, the AI export and the floor | a same-active-group pair returns `low` | `dedup-tier-single-derivation.ratchet.test.ts` (no other file derives a tier) |
| `apps/backend/src/env.ts` | switches are functions (`isDedupCoreNameClueOn`, `getDedupMonthPlaceholderMode`) read only here | four new functions | "read in one place" |
| `apps/backend/src/lib/moderation-bridge/{contract,queues,apply}.ts`, `moderation-bridge.yml` | five queues; `parseDecisions` allows only `id`, `evidenceHash`, `action`, plus `accountType` or `fromScheduleId` | a sixth queue and two id keys | the closed action list, evidence hash, per-run cap, sealed log, `moderation-environment.test.ts` secret pins |
| `apps/backend/src/schema/resolvers.ts` (5,900 lines) | inline resolvers; `requireModerator` first | the new roots and mutations (put the bodies in `lib/event-groups/`, keep the resolver lines thin) | `auth-surface.ratchet.test.ts` statement shape |

### Series key, detectors and constants (AD-63 Rules 2 to 4, measured 2026-12-28)

- **Key input** is `COALESCE(NULLIF(core_event_name, ''), event_name)`. Stored names of older events come from the Story 11.11 code rule (about 73% right), so a few group names will need a rename.
- **Constants:** series gap 120 days (one account) and 30 days (across accounts); cross-account similarity 0.80, or 0.75 with the same organizer; ACTIVITY window 28 days before the main event's first day to its last day; daily cap 20; containment needs two or more words in the shorter key. These are AD-63's values; do not re-measure and do not change without the owner.
- **Hard cases the POC found (all become unit tests with fictional names):** a promo of one brand at several venues is one series; a same venue, same title, different tenant is **not**; "one" equals "1"; a hyphen between a letter and a digit is joined; two events of one account with the same date and place whose names merely differ are possible duplicates, not a programme; a post that holds a schedule of separate events does not make a programme (coming from one post is never a programme rule); a month placeholder is a stub and never groups; the series roll, the containment window and the ACTIVITY window read `day` rows only (prefer rows of stage `event`; fall back to all `day` rows).
- **`confidence`** (double precision): `1.0` for `SERIES_EXACT`, `PROGRAMME_TITLE` and `ACTIVITY_TYPE`; the `pg_trgm` score for `SERIES_CROSS_ACCOUNT`; `0.5` for `SERIES_CONTAINMENT` (`[ASSUMPTION]`: it only orders the review queue; no rule reads it).
- **Group name** is the stored `core_event_name` as written (never the series key); a PROGRAMME from the title pattern takes the umbrella text; a moderator can rename (AD-63 Q7).
- **Not in this story:** the POC measuring scripts (`event-group-series-key.ts` and the other `measure-event-group-*.ts`) live only on the owner's local branch `claude/e13-poc`, **not on master**. Write the functions from this text and AD-63; do not wait for them.

### Table definitions

`event_groups`: `id uuid pk default random`; `name text not null`; `kind` pg enum `event_group_kind`; `anchor_event_id uuid null references events(id) on delete set null` (required for ACTIVITY, enforced in the writer, not a CHECK); `window_start_date date null`, `window_end_date date null` (as `schedules.event_start_date`: `date('...')`); `confidence double precision not null`; `source text not null` (closed list in the domain); `status` pg enum `event_group_status` default `ACTIVE`; `reviewed_at timestamptz null`; `reviewed_by_user_id uuid null references users(id)`; `...timestamps`. Indexes: `anchor_event_id`; a partial index for the queue `(created_at) WHERE status = 'ACTIVE' AND reviewed_at IS NULL` (hand-written in the migration: drizzle-kit drops the `WHERE`).

`events`: `group_id uuid null references event_groups(id) on delete set null`; `series_key text null`; `group_detection_state text null` (`EVALUATED | DETACHED`, closed list in the domain, no CHECK). Indexes (hand-written, partial): `idx_events_group_id ... WHERE group_id IS NOT NULL`; a GIN trigram index on `series_key` `... WHERE deleted_at IS NULL AND series_key IS NOT NULL` (the form of `idx_events_core_event_name_trgm`, migration 0106; `pg_trgm` is already installed). No backfill: all three columns start null.

### Writer, lock and cap

- **Lock:** one transaction-scoped advisory lock, `pg_advisory_xact_lock(hashtextextended('event_groups.write', 0))`, taken by every create and attach, held to the end of the caller's transaction. It works through the transaction pooler (port 6543). Volume is at most about 13 new groups a day, so one global key is simpler and safe; do not invent per-key locks.
- **Daily cap:** count `event_groups` rows with `created_at` on the current UTC day and `source` in the detector sources; refuse a create at 20. The count and the insert run under the lock.
- **Transaction:** the writer never opens its own transaction (the `DbExecutor` composition pattern of `mergeEvents`). `detectGroupsForEvent` opens one short transaction of its own after ingestion has committed.
- **Detach / dissolve** set `group_detection_state = 'DETACHED'` on the detached event (detach) or on every member (explicit dissolve) so no detector recruits them again; the members an automatic dissolve after a detach releases stay `EVALUATED` (owner, 2026-12-29). A group dissolved this way is never reopened; a later new event with the same key may open a new group (owner, 2026-12-29).
- **Anchor:** the anchor of an ACTIVITY group keeps its own `group_id` (it may be in a series or a programme). A merged-away or deleted anchor leaves `anchor_event_id` in place.

### API surface (GraphQL, moderator only)

`enum EventGroupKind { SERIES PROGRAMME ACTIVITY }`, `enum EventGroupStatus { ACTIVE DISSOLVED }`, `enum EventGroupSource { SERIES_EXACT SERIES_CONTAINMENT SERIES_CROSS_ACCOUNT PROGRAMME_TITLE ACTIVITY_TYPE }`. `type EventGroup { id name kind status source confidence windowStartDate windowEndDate needsReview reviewedAt createdAt anchorEvent: Event members: [Event!]! memberCount: Int! }` (the existing `Event` type for both; **no** field named `coreEventName`, `activityType`, `seriesKey` or `groupId` in this file). Roots: `moderatorEventGroups(first: Int, after: String, needsReview: Boolean): EventGroupConnection!`, `moderatorEventGroup(id: ID!): EventGroup`. Mutations: `detachEventFromGroup(eventId: ID!): EventGroup!`, `renameEventGroup(id: ID!, name: String!): EventGroup!` (trimmed, 1 to 120 characters), `changeEventGroupKind(id: ID!, kind: EventGroupKind!): EventGroup!`, `dissolveEventGroup(id: ID!): EventGroup!`, `markEventGroupReviewed(id: ID!): EventGroup!`. Errors: `NOT_FOUND`, `BAD_USER_INPUT` (a kind change to or from ACTIVITY, an empty name), `FORBIDDEN` for a non-moderator. `Event.group` is **not** added here (Story 13.4). `Query.moderatorPendingItemCount` is not changed.

### Group review queue and moderator skill (the moderation bridge)

- **Queue name `event-groups`** (never `groups`, to keep clear of `relatedEventGroups`). Lister in `queues.ts` reads through `readEventGroupsForReview` (one shared function with the resolver), at most 50 items, members capped at 20 per item.
- **Evidence** (sealed; deterministic, no "now"): group id, kind, source, confidence, window dates, creation date, the anchor and each member as `{ id, eventName, storedCoreName, firstDate, lastDate, placeText, sameAccount (boolean), organizerName }`. **No account username or id, no caption, no email** (the repo is public; the evidence is sealed but the rule holds). Group names and event names are event text: never in an error message, a log line, a decision, an issue body or a test snapshot.
- **Allowed actions** per item: `keep` (calls `markEventGroupReviewed`), `dissolve`, `detach` (needs `memberEventId`, an id the item lists), `to-series` / `to-programme` (the other of the two), `rename` (needs `nameFromEventId`, a member id the item lists; the apply sets the name to that member's stored core name, passed to `renameEventGroup`). Every action also counts as a review.
- **Decision keys:** `parseDecisions` today rejects any key but `id`, `evidenceHash`, `action`, `accountType`, `fromScheduleId`. Add `memberEventId` and `nameFromEventId` (both uuid-checked, both required only for their action). Pattern: `fromScheduleId` (the decision names an id the export listed; apply verifies it against the rebuilt item).
- **Apply** adds an explicit `if (queue === 'event-groups')` branch **before** the fall-through payload delete (`apply.ts`); mutations run in-process as the invoking moderator.
- **Workflow:** add `event-groups` to the `queue` options of `.github/workflows/moderation-bridge.yml` (a manual copy no test checks). No new job and no new secret (`moderation-environment.test.ts` pins that).
- **Skill** `moderator-group-review` (model: `moderator-payload-review`, 13 lines): read `moderation-bridge/SKILL.md` first; `keep` a correct group; `dissolve` a group of unrelated events (a promo of different brands, one venue with different tenants, a registration date stored as an event date); `detach` one wrong member; `rename` when a member's core name reads better; escalate with a reason code only (`no-fitting-action`, `harm-risk` is not expected). Never guess on thin evidence. The scheduled daily run is configured outside the repo (as for the other moderator skills).
- **Owner-run grants (production, after the migration; not covered by any test):** `GRANT SELECT ON event_groups TO moderation_read;` and `GRANT SELECT, UPDATE ON event_groups TO moderation_write;` (`moderation_write` already has `SELECT` and `UPDATE` on `events` and `SELECT` on `schedules`). Add both lines to the SQL block of `docs/infrastructure/8-moderation-bridge.md` in this story; list them in the Completion Notes as an **owner step before the first queue run**. A missing grant shows as `failed:INTERNAL` on apply, not on export: run validate then apply once on a real item.
- **Merge path roles:** `mergeEvents` runs in production as `dedup_review_apply`. The writer's `releaseMembershipForMerge` only runs `UPDATE events SET group_id = NULL WHERE id = <loser>`, which the role can do (it has `UPDATE` on `events`); it writes no `event_groups` row. Do not add a group-count or auto-dissolve write to the merge path (a group left with one active member after a merge is accepted and shown by Story 13.4 as before).

### Architecture & UX Gate Findings

- **Epic sweep reused.** `epic-readiness/epic-13-readiness.md` is `swept: true` (Gate 1 and Gate 3 run for the whole epic). Its findings for this story are applied: G1-3 (the carrier of the nightly list: now the moderator-skill queue, owner Q3), G1-4 (mutations and reads named above), G1-5 (RLS, journal column, FK cycle and delete order), G3-3 (the normaliser is owned here), G3-4 (also check the detectors on stored code-rule names: done by the POC, step 6). The Gate 1 rule that subscription or extraction logic follows the three-queue architecture holds: detection is a short step in the Ingestor Lambda after its own transaction, no new queue, Lambda or schedule.
- **Lightweight guard (is anything new that the sweep did not see?).** Yes, two things, both inside the sweep's own scope and neither a new service: (1) the group review queue is a sixth queue of the existing moderation bridge (the sweep named it as a carrier question only); (2) the bookkeeping columns `series_key` and `group_detection_state`. No new external service, data entity outside `event_groups`, or infrastructure dependency, so Gate 1 and Gate 3 were **not** re-run.
- **Gate 2 (UI complexity and reusability), run fresh by a UX subagent on part B: NO GAP.** Part B is one moderator tab built from existing primitives (`TabbedShell`, `ConfirmActionDialog`, `Button`, `Badge`, `StatusBadge` `pendingReview`, `PaginationControls`, `useRequireModerator`). A kind badge is a one-line `Badge`; the member list has one consumer and stays local to the tools folder (like `link-block-entry.tsx`); the rename input and kind selector are plain elements (as in `link-block-add-form.tsx`). No `packages/ui` component, no separate UX story: the moderator tabs follow `EXPERIENCE.md` "Account Settings & Moderator Tools Shells" and the `DESIGN.md` button tokens. The consumer UI (series card, "part of" label, group page) is Story 13.4.
- **New prerequisite stories:** none. No `sprint-status.yaml` or `epics.md` addition.
- **Author's defaults where the spec is silent** (recorded here so the reviewer can overrule; none changes AD-63): (a) fixed detector order ACTIVITY, PROGRAMME, SERIES same account, SERIES across accounts; (b) an ACTIVITY anchor must be the **same account** and settled in the **same country** as the member (the POC measured same-account pairs only; a cross-account activity link only labels in the PRD); (c) `changeEventGroupKind` refuses a change to or from ACTIVITY (it needs an anchor, which is not a member): the moderator dissolves instead; (d) a detach that leaves fewer than two members dissolves the group; (e) a group review queue holds `SERIES_CROSS_ACCOUNT` and `SERIES_CONTAINMENT` groups (the less certain ones: of the single-account series the owner labelled, only 4 of 8 were right); (f) the cap stops creation only, never attaching.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: new columns and one new table; no existing type is incompatible. Two cross-layer points to keep aligned: `events.group_id` (`uuid`) and `event_groups.anchor_event_id` (`uuid`) form a foreign-key **cycle**; `window_*_date` are `date` columns (a `YYYY-MM-DD` string in TypeScript and GraphQL, as `schedules.event_start_date`).
- Impacted fields/contracts: `events.group_id`, `events.series_key`, `events.group_detection_state`, `event_groups.*`, `event_merges.loser_prior_group_id`; GraphQL `EventGroup` and its enums; the bridge `ModerationDecision` keys.
- Required DB migration changes: one drizzle-kit generated SQL migration (the next free number, about `0119`): two pg enums (`event_group_kind`, `event_group_status`), `event_groups` with `ENABLE ROW LEVEL SECURITY` (server-only, no policy, as `outbound_link_blocks`), the three `events` columns, the journal column (`uuid`, nullable), the partial and trigram indexes written by hand; no backfill; `events` rows start with all three columns null. Checked into `packages/database/migrations` with its journal entry; **Drizzle-kit generated, never hand-numbered** (AD-3); the journal `when` must be strictly increasing (`migrations-journal-order.ratchet.test.ts`).
- Required TypeScript type changes: `EventGroupKind`, `EventGroupSource`, `EventGroupDetectionState` constants and types in `packages/domain`; Drizzle types follow the schema; regenerated `resolvers-types.ts` and `graphql.ts`; a mapper for `EventGroup` in `lib/graphql-mappers.ts` and `codegen.ts`.
- Backward compatibility and rollout notes: purely additive; every detector ships off, so after deploy nothing is written to `event_groups` until the owner sets a switch to an instant. Web deploys before the API (2.5 to 3 minutes): the API ships first (this is why part B is a later pull request). Production grants for the two bridge roles are an owner step (above).
- Verification checks: the row-level-security test; `getTablesInDeleteOrder` test with the cycle; a migration test that applies on a fresh database; the exposure ratchet (no GraphQL type names the series key); resolvers-types and graphql.ts regenerated and consistent (`codegen-consistency.test.ts`).

### State management and async loaders

Part A has no UI and no client state. Part B (for the Dev Notes of that batch): list and detail data are **Server State (React Query)** through generated hooks wrapped like `duplicate-events-hooks.ts`; the selected group and page are **URL State (nuqs)** (the tab itself already is, in `moderator-tools-content.tsx`); no **Client Global State (zustand)**. Loaders: **Non-Blocking** (skeleton for the list and detail first load, as the other tabs; localized pending state on a row) for reads; **Blocking** (`BlockingLoader`, a full-screen overlay) for the four mutations, as `duplicate-events-content.tsx` does for merge.

### Package boundaries

- `packages/domain` (`src/events/`): pure functions only, no React, no `drizzle-orm`, no Node-only module. `pg_trgm` similarity is a **database** function: the domain function takes the score as an input; the SQL lives in `apps/backend`. This is why the cross-account detector is split into a pure planner (domain) and candidate queries (backend).
- `apps/backend`: the writer, detection, read functions, resolvers, bridge queue. `ajv` only in the backend if a payload needs a schema (none is expected); no `zod`.
- `apps/web` and `packages/ui` (part B only): react-query and nuqs stay in `apps/web`; no `packages/ui` addition; no file there names `coreEventName`, `activityType` or the series key.
- Reusable mechanism check: the planner, normaliser and detector switch parser are reusable by Stories 13.2 to 13.5 and are placed in `packages/domain`, as the persistent rules require; nothing here needs a new `packages/ui` component.

### Previous story intelligence

No earlier Epic 13 story. Relevant precedents: **Story 15.2** (a table-only migration with RLS, switch wiring through `ci.yml`, the stack test and `SETUP_WALKTHROUGH.md`; its file is the best model for AC 1, 3 and 14); **Stories 11.30 and 11.35** (a switch read in `env.ts` only, shadow before act, a single derivation function pinned by a ratchet); **Story 12.1** (a journal column with an empty default and the `merge-events-grants.test.ts` rule); **Story 0.55 / 12.1b** (data-script harness; not used here, Story 13.3 uses it). Review lessons that apply: keep the ratchet regexes honest (a negative control per rule), and never add a "second copy" of a decision function.

### Git intelligence

Recent work in the touched areas: the moderation bridge was made a queue family (commits `cceb49c4`, `cde73fb2`, `07d8a402`, `7d532e31`), the reports queue gained a skip rule, and Story 17.3 added per-user budgets and the framing header. The latest migrations are `0116` to `0118`. Follow the file layout of those commits (queue code in `lib/moderation-bridge/`, docs in `docs/infrastructure/8-moderation-bridge.md`).

### Latest technical information

No library is added and no external API is called. `pg_trgm` (already installed since migration 0106) provides `similarity()` and the `gin_trgm_ops` operator class; the `%` operator uses the session's `pg_trgm.similarity_threshold`, so for the 0.80 and 0.75 tests compare `similarity(a, b) >= $1` explicitly after a `%`-prefiltered candidate query (bare indexed columns left of `%`, as `core-name-condition.ts` does). The transaction pooler supports `pg_advisory_xact_lock`; session-level advisory locks must **not** be used (port 6543, `prepare: false`).

### Project Structure Notes

- New: `packages/domain/src/events/{series-key,event-group-detectors}.ts` (+ tests); `apps/backend/src/lib/event-groups/{event-group-writer,detect-event-groups,read-event-groups}.ts` (+ tests and the ratchet); `apps/backend/src/schema/event-groups.graphql`; `.claude/skills/moderator-group-review/SKILL.md`; one migration.
- Variance: groups are an entity-specific mechanism, so they sit in `packages/domain/src/events/` (the existing `/events` subpath) rather than a new generic folder. The generic "similarity score to decision" idea is not a cross-entity mechanism.

### References

- `_bmad-output/planning-artifacts/epics.md` "Epic 13", "Story 13.1"; `festgrid-architecture-spine.md` AD-63, AD-60 Rule 5, AD-30 Rules 7, 9, 10, AD-7, AD-54; `epic-readiness/epic-13-readiness.md`; `_bmad-output/poc/event-groups/findings.md`; PRD Sections 3.20, 3.9.3 and 4.24.
- `docs/infrastructure/8-moderation-bridge.md`, `3-database.md`, `7-event-dedup.md`; `apps/backend/src/lib/moderation-bridge/*`; `.claude/skills/moderation-bridge/SKILL.md`, `moderator-payload-review/SKILL.md`.
- Decisions: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-E13.md` (the two-part split, "only new events", "web and skill"), and the owner's answers of 2026-12-29 recorded in "Decisions" below.

### Decisions (owner, 2026-12-29)

- Moderators act on groups in the web **and** through the skill; only events created after a detector's switch-on instant become members; two pull requests, API first (decisions file).
- A skill rename picks one of the member names the export lists (free text stays web-only, because the bridge refuses free text on a public input).
- A dissolved group stays closed; a later new event may open a fresh group; a dissolved group's key is not blocked.
- A detector's switch is an environment variable holding the instant it was switched on (the same pattern as the other switches; changing it is a deploy).

### Open question for the gate (not a decision)

**Answered (owner, 2026-12-29):** the story stays `in-progress` after the dev and the review of part A; `done` travels with part B. The text below is the question as asked.

The story ships in two pull requests, but the pipeline expects `review` after dev and `done` after review. Whether Story 13.1 stays `in-progress` after the review of part A (and moves to `done` with part B) is the owner's call, per `pipeline-design.md` "Status rule for a multi-part story". **Recommendation:** keep it `in-progress` after part A's review and move it to `done` only with part B's pull request, so the board never shows the story finished while the web screen is missing. Do not set `done` in the part A batch.

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (and `frontend-ui.md` for part B)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine: AD-63 (all rules), AD-60 Rule 5, AD-30 Rules 7, 9, 10, AD-7, AD-54, AD-3 (Drizzle-kit migrations), AD-8 (soft delete)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `8-moderation-bridge.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

- **Domain (new):** `packages/domain/src/events/series-key.ts`, `event-group-detectors.ts` and their `*.test.ts`; export from `events/index.ts`; `docs/badges/domain-coverage.json` regenerated.
- **Database:** `packages/database/schema.ts`; one generated migration plus `meta/_journal.json` and snapshot; `packages/database/delete-order.ts` (+ test).
- **Backend (new):** `apps/backend/src/lib/event-groups/event-group-writer.ts`, `detect-event-groups.ts`, `read-event-groups.ts`, tests, and `event-group-writer.ratchet.test.ts`; `apps/backend/src/schema/event-groups.graphql` and its test.
- **Backend (update):** `env.ts` (+ `env.test.ts`), `lib/ingestor/process-ingestion-job.ts` (+ test), `lib/events/merge-events.ts` (+ tests), `lib/events/drain-match-backlog.ts`, `schema/resolvers.ts`, `lib/graphql-mappers.ts`, `codegen.ts`, `schema/event-matching-inputs-not-exposed.ratchet.test.ts`, `lib/moderation-bridge/{contract,queues,apply}.ts` and `moderation-bridge.test.ts`, `apps/backend/src/generated/resolvers-types.ts`.
- **Web (generated only):** `apps/web/src/generated/graphql.ts`.
- **Infrastructure and CI:** `apps/infrastructure/lib/festgrid-backend-stack.ts` (+ its test), `.github/workflows/ci.yml`, `.github/workflows/moderation-bridge.yml`.
- **Skills and docs:** `.claude/skills/moderator-group-review/SKILL.md`, `.claude/skills/moderation-bridge/SKILL.md`; `SETUP_WALKTHROUGH.md`; `docs/infrastructure/3-database.md`, `8-moderation-bridge.md`, `architecture-diagram.md`; `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`; the AD-63 status line in the spine.
- **Part B (later):** under `apps/web/src/app/[locale]/moderator/tools/` (`event-groups-content.tsx` and test, `event-groups-hooks.ts`, `event-groups.graphql`, a members-list file, `moderator-tools-content.tsx`), `apps/web/locales/en.json` and `id.json`.

### Rule Mapping

| Decision | Rule |
|---|---|
| One writer, one lock, a ratchet | AD-63 Rule 5; "one decision function" ratchet pattern (AD-30 Rule 7) |
| Detectors and constants in domain, pure | AD-63 Rule 3; `project-context` Code Organization (pure, no DB in `packages/domain`); `testing.md` 100% coverage |
| Switch read in `env.ts` only, default off | AD-63 Rule 5; precedent `DEDUP_CORE_NAME_CLUE` |
| Detection after commit, never fails ingestion | `process-ingestion-job.ts` notify precedent (FIND-061) |
| Drizzle-kit migration, RLS, partial indexes by hand | AD-3; migration journal rule; 0116 and 0117 precedents |
| Moderator fields: `requireModerator` first | AD-7; `auth-surface.ratchet.test.ts` |
| No core name or series key in GraphQL or UI | AD-63 Rule 8, AD-60 Rule 5, Story 11.13 ratchet |
| Batched member read, no per-row query | `backend-database.md` ("one connection per Lambda", `Query.events` cost rule) |
| Bridge queue: closed actions, hash, sealed evidence, ids only | `8-moderation-bridge.md`; public-repo rule (CLAUDE.md section 5) |
| Merge journal and undo | AD-63 Rule 9; AD-30 Rule 9; Story 12.1 precedent |
| Docs and diagrams in the same change | CLAUDE.md section 4; dedup flow diagram rule |
| Legal documents check at the end | CLAUDE.md section 8 |

### Verification Plan

- `pnpm --filter @festgrid/domain test` (100%), `pnpm --filter backend test` (row-count ratchet: every test deletes the `event_groups` and event rows it makes), `pnpm --filter @festgrid/database test`, `pnpm --filter @festgrid/infrastructure test`, `pnpm codegen` with a clean diff, lint and type checks for every touched package, `pnpm --filter web build` (the shared-types and generated file change).
- Local Postgres from `scripts/cloud-db-setup.sh` only. No production database, no AWS, no paid scrape, no Gemini run.
- Run the bridge queue's validate then apply against fictional rows in the DB test of `moderation-bridge.test.ts`.

## Pre-Coding Approval Gate

- [x] Scope confirmation (part A only in this batch; part B later)
- [x] Architecture and boundary confirmation
- [x] Testing plan confirmation
- [x] Explicit human approval state: approved by the owner on 2026-12-29 ("Setujui"), scope, architecture and testing plan as written, including the author's defaults (decisions file `s-E13`, Story 13.1)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (epic sweep reused; Gate 2 fresh: no gap; no new prerequisite story)

## Testing Requirements

**Unit (`packages/domain`, 100%):** `buildSeriesKey` (lower case, accents, punctuation, year and edition removal, Roman numeral and number word to digit in both languages, hyphen join in both directions, venue name kept, empty and one-word names); `seriesKeysLink` (equal, contained, shorter key of one word is never contained, word-set not order); `parseUmbrellaTitle` (en dash, hyphen with spaces, one-word umbrella refused, no dash); `isSettledCountry` (every `location_resolution` value); the ACTIVITY window edges (28 days before, the last day, the day after); the series roll edges (120 and 30 days, exactly on and one day over); `parseDetectorSwitch` (valid instant, empty, garbage, a date without time); `planGroupAssignment` for each detector, the fixed order, a candidate that is a member of another kind (no group), same title/date/place (not grouped), cross-account containment without similarity (not linked), 0.80 and 0.75-with-organizer boundaries, stub and unsettled country (no group).

**Integration (`apps/backend`, node `--test`, local Postgres):** the migration applies and the three `events` columns start null; RLS test; writer: create, attach, detach (with auto-dissolve), rename, change kind (and the refusals to or from ACTIVITY), dissolve (restores **every** member), mark reviewed; the lock (two concurrent creates give one group); the daily cap (21st creation refused, an attach still allowed); detection: all four switches off writes nothing, a switch on writes only for events created at or after its instant, an older anchor still works, a stub is skipped and grouped after promotion, a detached event is never recruited again, a failure in detection does not fail `processIngestionJob`; merge: loser membership journaled and cleared, survivor keeps its group, undo restores only into an active group; `evaluateStoredPair` same-group pair is `low`; GraphQL: each root and mutation is moderator-only (and `FORBIDDEN` for a user), `moderatorEventGroups` reads members in one batched query (use `enableQueryDebug` and `getExecutedQueryCount`), no field carries the core name or series key; the writer ratchet and the exposure ratchet each have a negative control; the delete-order helper with the cycle; the bridge: `parseDecisions` accepts the two new keys only with their actions and refuses unknown keys, export, validate and apply for every action, `stale-evidence` after a change, an id not listed in the item is refused, `action-not-allowed`; the infrastructure stack test (the four variables on the Ingestor and API Lambdas only, default `''`).

**Unhappy paths (Definition of Done b):** an invalid switch value, a cap hit, a unique/lock conflict, a rename of a dissolved group, a detach of an event that is in no group, a stale evidence hash.

**E2E:** none in part A (no UI). Part B: a Playwright check is not required; component tests with Vitest and `msw` as for the other moderator tabs.

**Part B tests (later batch):** list and detail render, each action calls its mutation and shows the result, the dissolve confirmation, empty and error states, EN and ID keys present, accessibility cases (axe, keyboard, screen reader) for the new controls under `packages/ui/src/a11y/` conventions, analytics events fired with the payloads below.

## Deliverables Checklist

- [x] Part A: domain functions with 100% coverage and the regenerated badge file
- [x] Part A: migration, schema, delete-order fix, RLS
- [x] Part A: the writer, detection, merge and dedup interaction
- [x] Part A: GraphQL types, moderator roots and mutations, regenerated types in both apps
- [x] Part A: bridge queue `event-groups`, the `moderator-group-review` skill, the workflow option, docs
- [x] Part A: switches wired (stack, `ci.yml`, `SETUP_WALKTHROUGH.md`), all off
- [x] Part A: owner-run grants written in the doc and in the Completion Notes
- [ ] Part B (later): the moderator tab, copy, analytics, accessibility cases, tests

### Part B reference lists (for the later batch)

- **Analytics (AD-5, PostHog, payload ids and codes only, never a name; model `duplicate-events-content.tsx`):** `moderator_event_group_detached` `{ groupId, eventId, groupDissolved }`; `moderator_event_group_renamed` `{ groupId }`; `moderator_event_group_kind_changed` `{ groupId, fromKind, toKind }`; `moderator_event_group_dissolved` `{ groupId, memberCount }`; `moderator_event_group_reviewed` `{ groupId }`.
- **Locale keys (next-intl, AD-6, `apps/web/locales/en.json` and `id.json`, under the existing moderator tools namespace next to `duplicateEventsTabLabel`):** `eventGroupsTabLabel`, `eventGroupsEmpty`, `eventGroupsKindSeries`, `eventGroupsKindProgramme`, `eventGroupsKindActivity`, `eventGroupsSource{SeriesExact,SeriesContainment,SeriesCrossAccount,ProgrammeTitle,ActivityType}`, `eventGroupsWaitingForReview`, `eventGroupsMemberCount`, `eventGroupsAnchor`, `eventGroupsDetach`, `eventGroupsRename`, `eventGroupsRenameLabel`, `eventGroupsChangeKind`, `eventGroupsDissolve`, `eventGroupsDissolveConfirmTitle`, `eventGroupsDissolveConfirmBody`, `eventGroupsMarkReviewed`, `eventGroupsErrorGeneric`. Both locales carry every key.

## Out of Scope

- The visible effects of groups: hiding logistics activities (Story 13.2, behind its own switch and blind check), the series card, the "(N locations)" label, the group page and the "part of" label (Story 13.4), notifications per group (Story 13.5), splitting and backfilling existing events (Story 13.3, which waits for the duplicate sweep). No `Event.group` field here.
- A ranked list for Discovery; a way for a moderator to **create** a group by hand ("reserved, not built"); a stored override of the hiding (a moderator undoes it by detaching).
- A web change of any kind in part A except the regenerated types file; a `packages/ui` component (none is needed even in part B).
- Re-measuring the AD-63 constants, a model call, a place normaliser or gazetteer (AD-63 Q9), a change to the core name extraction, a blocking list for dissolved groups.
- A stored per-group series key for Discovery collapse (Story 13.4 decides that column).

## Definition of Done

- [x] AC satisfaction (part A: AC 1 to 15)
- [x] Required tests passing, except the environment-bound infrastructure stack suite: domain at 100%, backend (including the row-count ratchet) and database pass. In `apps/infrastructure`, run directly with `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`, two tests fail (`provisions correct resources`, `the job engine wiring`: they need production variables this cloud session does not hold), and the same two fail with `festgrid-backend-stack.ts` and its test taken from `origin/master` in the same directory and with the same variable; run through `pnpm test` at the root (turbo), 46 infrastructure tests fail. The root-level 46 were not compared with master like for like (see the Debug Log).
- [x] Lint and type checks passing for touched packages
- [x] Legal documents checked against the CLAUDE.md section 8 triggers (expected: `Legal docs: no change`, since the tables hold events and moderator decisions only, and no user data, vendor, cookie, retention or notification is added; record it in the Completion Notes, and re-check if anything above changes)
- [x] Owner-run production grants listed in the Completion Notes
- [ ] Accessibility (part B only, when the screen is built): each new or changed control has a case in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), uses `IconButton` / `ToggleIconButton` for any icon-only control, and meets `frontend-ui.md` "Accessibility" rules 1 to 8

## Completion Status

- [x] Story file created, status `ready-for-dev`; Ultimate context engine analysis completed - comprehensive developer guide created.
- [x] Part A built (2026-12-29); review round 1 and round 2 patches fixed (extra follow-up round done, awaiting the third review and the owner's merge decision)
- [ ] Part B built (later batch)

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5

### Debug Log References

- Detection reads `schedules.location_details` for the country code. Production holds it as a jsonb STRING (BUG-063 double encoding), so the SQL unwraps it; a first test run found `unsettled-country` for every fixture until it did.
- Candidates stored before the detectors existed have no `series_key` (no backfill): the candidate mapper derives it in code with `buildSeriesKey`, so an older ACTIVITY anchor still links.
- Final backend run (first dev pass): 4779 passed, 56 failed. Two failures were mine (the fixture file wrote `events.postId` and `schedules` outside the allowed helpers; fixed, both ratchets pass). The rest were in code this story does not touch and depend on this cloud session (scraper target and backoff tests, geolocation, saved-location and user-location resolvers: no geocoder key); the later full runs below no longer show them.
- Full-suite run: the only failures were the `explicit any` ratchet (two `any` in the new mapper type, fixed) and 46 `apps/infrastructure` stack tests that fail in this cloud session because production variables (`SUPABASE_URL`, `FIREBASE_*`, `SES_*`) are not set; `provisions correct resources` fails the same way on a clean checkout. The new switch test for the four variables passes.

- Follow-up round (review of part A): full backend, domain and database suites pass; the only failures of the full run are the 46 infrastructure stack tests. On a clean `origin/master` checkout (a detached git worktree with the shared `node_modules`, removed afterwards) the same infrastructure suite fails 54 of 74 in this session, so the failures are environment-bound and existed before this story. Caveat: the two runs are not identical (the checkout has no untracked local files, and one rerun on the branch directly gave 2 failures of 75), so this shows the suite is red on master here, not which exact 46 tests. Lint and build pass unfiltered.

- Extra follow-up round (round 3, 2026-12-29), infrastructure comparison done like for like: in `apps/infrastructure`, `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt pnpm test` gives 2 failures of 75 on this branch (`provisions correct resources`, `the job engine wiring (Story 10.1a)`). With only `festgrid-backend-stack.ts` and `festgrid-backend-stack.test.ts` taken from `origin/master` (same directory, same variable) the same two fail, plus one flaky bundle-size test (3 of 75). The earlier "54 of 74 on master, 46 on the branch" came from different checkouts (a detached worktree without the other packages' build output) and from the turbo run, which does not pass the CA variable; it is dropped as evidence. Root `pnpm test` (turbo) still shows only these infrastructure failures (46), none in domain, backend, database or web. Lint and build pass unfiltered.

### Implementation Plan

Pure planner in `packages/domain` (`planGroupAssignment`, fixed order ACTIVITY, PROGRAMME, SERIES same account, SERIES across accounts); SQL candidate fetch, the one writer with one advisory lock, and detection in `apps/backend/src/lib/event-groups/`; detection runs after the ingestion commit in `processIngestionJob` and swallows its own errors. Not called from the moderator re-extract Apply (it creates stubs only, which never group). The group review queue is a sixth bridge queue reading through the same `readEventGroupsForReview` as the resolvers.

### Completion Notes List

- Part A built; part B (web tab, Tasks 10 and 11, AC 16) is not built, as scoped. Per the owner's status rule the story stays `in-progress` (no `review`, no `done`).
- Owner decisions applied: skill rename picks a listed member's stored core name; a later new event may open a fresh group after a dissolve; each switch is an environment variable holding the instant it was switched on; only events created at or after that instant become members (an ACTIVITY anchor may be older).
- Choices the story left open: every moderator action (detach, rename, change kind, dissolve) also stamps `reviewed_at` and `reviewed_by_user_id`, so it counts as a review in the web as in the queue; an event with no sibling yet is marked `EVALUATED` (a later event can still join it); a stub or an event stopped by the daily cap is left unevaluated; `evaluateStoredPair` answers `low` when both events have an equal non-null `group_id` (set only for ACTIVE groups, so no `event_groups` read and no grant for `dedup_review_apply`).
- A merge-time move of an anchor-less ACTIVITY activity event is not handled: an older main event created after its activity events is not pulled in (backfill, Story 13.3).
- Tests: domain 100% (c8) with `series-key` and detector tests; database (cycle sort, schema shape); backend integration (writer, lock, cap, detection, merge and undo, same-group pair, GraphQL, bridge queue, ratchets with negative controls); infrastructure switch test. `pnpm codegen` run for both apps. Lint and build pass unfiltered. The processIngestionJob hook is covered by the `detectGroupsAfterIngestion` failure test, not by a separate end-to-end ingestion test.
- Verification Plan commands: domain test (100%), backend test, database test, lint, build, codegen run; infrastructure test run (only environment-bound failures, above).
- Legal docs: no change (tables hold events and moderator decisions only; no user data, vendor, cookie, retention or notification added).
- **Owner steps before the first `event-groups` queue run (production, after migration 0120):** `GRANT SELECT ON event_groups TO moderation_read;` and `GRANT SELECT, UPDATE ON event_groups TO moderation_write;`, then run `validate` and `apply` once on a real item. Also set the four `EVENT_GROUP_DETECTOR_*` repository variables to an ISO instant only when a detector is to go on.

- **Review follow-up round (2026-12-29), one extra round, all 8 patches fixed:** (1) the moderator actions share one lock and an `ACTIVE` guard; (2) creation re-checks under the lock; (3) evidence flags truncation; (4) one name rule (`normalizeEventGroupName`, domain); (5) empty id list; (6) domain constants in SQL; (7) Definition of Done wording; (8) housekeeping.
- **Same cause, other places fixed:** the `ACTIVE` guard and the lock were also added to `dissolveGroup`'s UPDATE and to `detachMember`'s review stamp; an empty `memberEventIds` is refused in `createGroupWithMembers` (same empty-`inArray` cause as patch 5); the day windows 28, 120 and 30 in the detector SQL (same hard-coded-constant cause as patch 6); `needsReview=false` in `read-event-groups.ts` now uses `notInArray` over the same domain list; `apply.ts` and `queues.ts` share the name rule (same cause as patch 4).
- **Tests that fail without the fix:** writer (rename, kind and review waiting for a concurrent dissolve, on a second connection because the app `db` is one connection; the creation re-check and the second ACTIVITY group), bridge (truncation flag, rename offer, empty id list), a source-scan ratchet for the constants, domain (name rule, source list). All were run against the pre-fix sources and failed there.
- Legal docs: no change.
- Status: the story stays `in-progress` after this round (owner rule of 2026-12-29: `done` travels with part B); the sprint-status row is not moved to `review`.

- **Extra follow-up round (round 3, 2026-12-29), all 8 round 2 patches fixed; the `[Review][Defer]` and dismissed items were not touched.**
- **Same cause, other places fixed:** (1) the `no place on both sides` guard also in the cross-account SERIES detector (same cause as the same-account patch); (2) the lock-first rule also in `undoEventMerge` (not only detection), and the lock helper is now one exported function (`takeEventGroupWriteLock`) instead of a private copy; (3) the truncated-item rule withholds all four judging actions, not only `keep` (`to-series`, `to-programme` and `rename` also stamp the group as reviewed); (4) the contradicting-text sweep: besides the four places named, the Dev Notes line on detach and dissolve and the AD-63 status line; (5) the dates in the Change Log, the diagram lede, the spine heading and status.
- **Tests that fail without the fix:** detection with a blank core name (domain and backend), the group-lock-first race (a sibling grouped by a lock holder while detection waits), the lock-order deadlock for detection and for undo (each run against the pre-fix source and failed there), the truncated-item action list, the auto-dissolve states (remaining member `EVALUATED` and regrouped), the missing-place guard (both detectors), the roll edge cases, the single-letter numerals. The tests use `test-support/held-transaction.ts` (a second connection holds the lock, because the app `db` is one connection).
- **No test for one line:** the `members-unavailable` branch of `detect-event-groups.ts` (now: leave the event unevaluated). It cannot be reached while detection holds the group lock from the start; the writer's re-check that produces the answer is tested directly.
- **Owner decisions applied:** AC 10 wording for the auto-dissolve (owner, 2026-12-29, "Boleh lagi"); Roman numerals mapped and the roll measured from the latest date, not narrowed (decisions file, extra follow-up round). `SET LOCAL lock_timeout = '10s'` in detection is a safety bound, not a behaviour change: a timeout error is caught by the hook and leaves the event unevaluated.
- Legal docs: no change (no personal data, vendor, cookie, retention or notification touched).
- Status: the story stays `in-progress` (owner rule of 2026-12-29: `done` travels with part B, and the decisions file sets "Status after dev: in-progress"); the sprint-status row is not moved to `review`.

### File List

- `.claude/skills/moderation-bridge/SKILL.md`
- `.github/workflows/ci.yml`
- `.github/workflows/moderation-bridge.yml`
- `SETUP_WALKTHROUGH.md`
- `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`
- `apps/backend/codegen.ts`
- `apps/backend/src/env.test.ts`
- `apps/backend/src/env.ts`
- `apps/backend/src/generated/resolvers-types.ts`
- `apps/backend/src/lib/events/drain-match-backlog.ts`
- `apps/backend/src/lib/events/merge-events.ts`
- `apps/backend/src/lib/graphql-mappers.ts`
- `apps/backend/src/lib/ingestor/process-ingestion-job.ts`
- `apps/backend/src/lib/moderation-bridge/apply.ts`
- `apps/backend/src/lib/moderation-bridge/contract.ts`
- `apps/backend/src/lib/moderation-bridge/queues.ts`
- `apps/backend/src/schema/event-matching-inputs-not-exposed.ratchet.test.ts`
- `apps/backend/src/schema/resolvers.ts`
- `apps/infrastructure/lib/festgrid-backend-stack.test.ts`
- `apps/infrastructure/lib/festgrid-backend-stack.ts`
- `apps/web/src/generated/graphql.ts`
- `docs/infrastructure/3-database.md`
- `docs/infrastructure/8-moderation-bridge.md`
- `docs/infrastructure/architecture-diagram.md`
- `packages/database/delete-order.test.ts`
- `packages/database/delete-order.ts`
- `packages/database/migrations/meta/_journal.json`
- `packages/database/schema.ts`
- `packages/domain/src/events/index.ts`
- `.claude/skills/moderator-group-review/`
- `apps/backend/src/lib/event-groups/`
- `apps/backend/src/lib/events/merge-events.groups.test.ts`
- `apps/backend/src/lib/moderation-bridge/moderation-bridge.event-groups.test.ts`
- `apps/backend/src/lib/test-support/event-group-fixtures.ts`
- `apps/backend/src/schema/event-groups.graphql`
- `apps/backend/src/schema/event-groups.test.ts`
- `packages/database/event-groups.schema.test.ts`
- `packages/database/migrations/0120_event_groups.sql`
- `packages/database/migrations/meta/0120_snapshot.json`
- `packages/domain/src/events/event-group-detectors.test.ts`
- `packages/domain/src/events/event-group-detectors.ts`
- `packages/domain/src/events/series-key.test.ts`
- `packages/domain/src/events/series-key.ts`
- Follow-up round also touched: `apps/backend/src/lib/event-groups/*` (writer, detector, read, tests, ratchet), `apps/backend/src/lib/moderation-bridge/{apply,queues}.ts` and the event-groups bridge test, `apps/backend/src/env.ts` and `env.test.ts`, `packages/domain/src/events/event-group-detectors{,.test}.ts`, `.claude/skills/moderator-group-review/SKILL.md`, `docs/infrastructure/8-moderation-bridge.md`, the architecture spine (AD-63 heading)
- Round 3 also touched: `apps/backend/src/lib/event-groups/{detect-event-groups,event-group-writer}{,.test}.ts`, `apps/backend/src/lib/events/merge-events{,.groups.test}.ts`, `apps/backend/src/lib/moderation-bridge/{queues,moderation-bridge.event-groups.test}.ts`, `apps/backend/src/moderation-bridge.ts`, `apps/backend/src/lib/test-support/held-transaction.ts` (new), `apps/infrastructure/lib/festgrid-backend-stack.ts` (comments), `SETUP_WALKTHROUGH.md`, `packages/domain/src/events/{event-group-detectors,series-key}{,.test}.ts`, `.claude/skills/moderator-group-review/SKILL.md`, `docs/infrastructure/8-moderation-bridge.md`, `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`
- `apps/backend/src/lib/event-groups/` (new: `event-group-writer.ts`, `event-group-writer.test.ts`, `event-group-writer.ratchet.test.ts`, `detect-event-groups.ts`, `detect-event-groups.test.ts`, `event-fact-sql.ts`, `read-event-groups.ts`)
- `_bmad-output/implementation-artifacts/13-1-add-event-groups-with-detectors-behind-switches-and-moderator-review-actions.md`

### Review Findings

Code review of part A (2026-12-29), three layers (Blind Hunter, Edge Case Hunter, Acceptance Auditor), each read the four rule files.

- [x] [Review][Patch] `renameGroup`, `changeGroupKind` and `markGroupReviewed` take no write lock and their UPDATE has no `status = 'ACTIVE'` guard, so a concurrent dissolve is followed by a rename or review of a DISSOLVED group [apps/backend/src/lib/event-groups/event-group-writer.ts:236] — fixed: all three take the write lock, and every moderator UPDATE (also detach's review stamp and the dissolve) has `status = 'ACTIVE'`; test holds a dissolve open on a second connection
- [x] [Review][Patch] `createGroupWithMembers` does not re-check the plan under the lock: the group can be created without the event that triggered it, two concurrent activities of one main event can create two ACTIVE ACTIVITY groups for one anchor, and the loser event is marked evaluated with no group [apps/backend/src/lib/event-groups/event-group-writer.ts:109] — fixed: `requiredMemberId` (the triggering event must still be free) and an ACTIVE ACTIVITY group for the anchor is looked up under the lock (`activity-group-exists`, the detector attaches to it); empty member list refused
- [x] [Review][Patch] The `event-groups` evidence caps members at 20 with no truncation flag, so a wrong member past 20 can never be detached; add a flag or withhold detach and rename for such a group [apps/backend/src/lib/moderation-bridge/queues.ts] — fixed: evidence carries `membersTruncated`; the skill never `keep`s a truncated group (escalates)
- [x] [Review][Patch] The bridge offers `rename` for a member whose stored core name is over 120 characters or blank, and the mutation then fails with BAD_USER_INPUT; offer it only for a name `cleanName` accepts [apps/backend/src/lib/moderation-bridge/apply.ts] — fixed: offered and accepted only when `normalizeEventGroupName` (domain, the writer's rule) accepts the stored core name
- [x] [Review][Patch] `readEventGroups` with `ids: []` passes an empty array to `inArray`; return an empty page first [apps/backend/src/lib/event-groups/read-event-groups.ts] — fixed: empty page first
- [x] [Review][Patch] The detector's SQL hard-codes `>= 0.75` instead of importing the domain constant, and the `needsReview=false` SQL repeats the review-source list; read both from the domain constants [apps/backend/src/lib/event-groups/detect-event-groups.ts] — fixed: domain constants for the similarity floor and the day windows; `EVENT_GROUP_REVIEW_SOURCES` for both review-source lists; source-scan ratchet added
- [x] [Review][Patch] The Definition of Done ticks "Required tests passing" while the Debug Log records 56 failures (46 in `apps/infrastructure`) not shown to be unrelated; confirm on a clean `origin/master` or untick [story file, Dev Agent Record] — fixed: see the Debug Log; the tick now names the infrastructure failures as environment-bound
- [x] [Review][Patch] Housekeeping: unused export `isAnyEventGroupDetectorOn` in `env.ts`; the AD-63 heading still says "PLANNED ... NOT YET BUILT" — fixed: export and its test lines removed; AD-63 heading says part A is built
- [x] [Review][Defer] A group stays ACTIVE with a dead anchor, a stale window or one member after a merge or a soft delete outside the merge path [apps/backend/src/lib/event-groups/event-group-writer.ts:289] — deferred, accepted by the story (the merge role has no write on `event_groups`); repair belongs to Story 13.3 or part B
- [x] [Review][Defer] An event past the daily cap, or with no day row or unsettled country, is marked or left unevaluated and nothing retries it [apps/backend/src/lib/event-groups/detect-event-groups.ts] — deferred, retry belongs to the Story 13.3 backfill
- [x] [Review][Defer] An event that attaches to an existing group never raises its review state [apps/backend/src/lib/event-groups/event-group-writer.ts:153] — deferred, product call for part B

Dismissed as noise or by design: 12 (among them the "promoted stub is never evaluated" claim, which is wrong: the enrich path returns `inserted: true` with the enriched event; the legal-docs and `ON DELETE` remarks on `reviewed_by_user_id`, which matches the other moderator columns; migration lock remarks; the status-row travel remark, which is the pipeline's job).

### Review Findings (round 2)

Code review of part A, round 2 and last (2026-12-29), whole diff `27daddc..HEAD`, three layers (Blind Hunter, Edge Case Hunter, Acceptance Auditor). Rules read: this session and all three layers read `backend-database.md`, `security.md` and `testing.md` (each layer reported it). No decision for the owner: the owner's answers (a dissolved group stays closed, a later new event may open a fresh group; only new events; the story stays `in-progress`) already cover the questions that came up. All patches are left as action items (answer "Leave as action items"). Round 1's eight patches were checked in code: 1, 4, 5, 6, 8 are really fixed; 2, 3 and 7 are only partly fixed (see the first findings below).

- [x] [Review][Patch] A blank or whitespace `core_event_name` makes detection throw and the event is never grouped: the series key uses `core_event_name?.trim() || event_name`, but `groupName` uses `coreEventName ?? eventName`, so `''` gives an empty group name, `cleanName` throws `EventGroupInvalidInputError`, the `series_key` UPDATE rolls back, `group_detection_state` stays null and `detectGroupsAfterIngestion` swallows the error [packages/domain/src/events/event-group-detectors.ts:196, apps/backend/src/lib/event-groups/detect-event-groups.ts:214] — use the same `trim() ||` fallback in `groupName`; test with a blank core name — fixed: `groupName` uses the same `trim() ||` fallback as the series key; domain test (blank and empty core name) and backend detection test
- [x] [Review][Patch] Round 1 patch 2 is only partly fixed: when `createGroupWithMembers` answers `members-unavailable` for a SERIES or PROGRAMME (a concurrent detection already grouped the triggering event or a candidate), the detector only calls `markEventEvaluated`, so the event stays ungrouped and nothing retries it (the ACTIVITY case re-attaches through `activity-group-exists`) [apps/backend/src/lib/event-groups/detect-event-groups.ts, the `members-unavailable` branch] — re-plan once (re-read candidates) instead of marking evaluated, or leave the event unevaluated; test with two concurrent siblings — fixed: detection now takes the group lock before it reads candidates, so a concurrent sibling is visible and joined (test: a group formed by a lock holder while detection waits); a `members-unavailable` answer no longer marks the event evaluated (it stays unevaluated; no test reaches that branch while the lock is held, see Completion Notes)
- [x] [Review][Patch] Lock-order inversion between detection and the writer: `detectGroupsForEvent` runs `UPDATE events SET series_key` (row lock on the event) before the writer takes the advisory lock, while a transaction that holds the advisory lock can update that same event row (attach it as a member); `undoEventMerge` likewise row-locks the loser and then calls `restoreMembershipAfterUndo`, which takes the advisory lock. Two events of one post detected at once can deadlock; Postgres aborts one transaction and its event stays unevaluated [detect-event-groups.ts:214, event-group-writer.ts (`takeGroupWriteLock`, `restoreMembershipAfterUndo`), merge-events.ts undo] — take the lock first in `detectGroupsForEvent` (and in undo before its UPDATE), or write `series_key` only inside the writer after the lock; consider `SET LOCAL lock_timeout` so a stuck lock cannot hold the Ingestor until its timeout — fixed: `detectGroupsForEvent` takes the lock first (exported `takeEventGroupWriteLock`, `SET LOCAL lock_timeout = '10s'`), `undoEventMerge` takes it before the loser's UPDATE; deadlock tests for both (each fails without the fix)
- [x] [Review][Patch] The rule "never `keep` a truncated group" lives only in skill text: `listEventGroups` still offers `keep` (and `dissolve`, `to-*`) when `membersTruncated` is true and the apply accepts it, so a session that ignores the sentence marks a group with unseen members past 20 as reviewed. The closed action list is the bridge's safety bound (round 1 patch 3 asked to withhold actions or flag; the flag was chosen, the bound was not applied) [apps/backend/src/lib/moderation-bridge/queues.ts, apply.ts] — drop `keep` from the allowed actions of a truncated item (and refuse it in apply); update the skill and `8-moderation-bridge.md` to say the server withholds it — fixed: the server withholds `keep`, `to-series`, `to-programme` and `rename` for a truncated item (only `detach` and `dissolve` remain); `apply` skips them as `action-not-allowed`; skill and bridge doc updated; bridge test
- [x] [Review][Patch] Detaching the one wrong member of a two-member group dissolves the group (AC 10) and `dissolveInPlace` then marks the innocent remaining member `DETACHED` for good, although no moderator judged that event; AC 10 names "a detached or dissolved member", but for an automatic dissolve after a detach the remaining member should stay `EVALUATED` so a later sibling can regroup it [apps/backend/src/lib/event-groups/event-group-writer.ts:209-210 and the detach path at :234] — in the auto-dissolve path of `detachMember` mark only the detached event `DETACHED`; test that the remaining member can join a later group — fixed: an automatic dissolve after a detach marks only the detached event `DETACHED`; AC 10 and the Dev Notes reworded (owner, 2026-12-29); writer and detection tests (the remaining member regroups)
- [x] [Review][Patch] Same-title, same-date duplicates with no place are grouped: `venueTextsSamePlace(null, null)` is false, so the guard "same title, date and place is a possible duplicate, not a series" (AC 5c) never fires when both places are missing [packages/domain/src/events/event-group-detectors.ts (same-account SERIES, `samePlace`/dates-differ check)] — treat a missing place on both sides as "cannot tell" and do not link events whose dates also do not differ — fixed: no place on both sides and equal dates is not linked (same-account SERIES, and the same cause in cross-account SERIES); domain tests
- [x] [Review][Patch] The series roll is measured against the group's whole window, not the series' latest date (AC 6: "within 120 days (or 30) of the series' latest date"): `linkGap` uses `dateRangeGapDays` against `windowStartDate..windowEndDate`, so an event inside or before a long window has gap 0 and attaches where the AC opens a new series [packages/domain/src/events/event-group-detectors.ts:309-313] — measure from the window end (latest date); add the edge tests (an event before the window start, an event inside a window longer than 120 days) — fixed: the roll is measured from the window end (the series' latest date), both directions; domain edge tests (before the window, inside a window longer than 120 days, 120 and 121 days after)
- [x] [Review][Patch] The Roman numerals `i`, `v` and `x` are not mapped to a digit (`ROMAN_NUMERALS` starts at `ii`), so "Run X" and "Run 10" do not link; Task 1.1 and AD-63 Rule 3 say "a Roman numeral equal to its digit". The reason ("Project X") is only a code comment [packages/domain/src/events/series-key.ts:45-54] — either map them or record the narrowing in the story Decisions, AD-63 and the Completion Notes; do not leave the spec saying something the code does not do — fixed: `i`, `v` and `x` are mapped (`Run X` equals `Run 10`), as Task 1.1 and AD-63 Rule 3 say; test
- [x] [Review][Patch] Text that contradicts the code, ONE finding listing every place: (a) the stack comments (twice) and `SETUP_WALKTHROUGH.md` say the API Lambda "reads them for the moderator tools" / "Read by the Ingestor and API Lambdas", but the only reader of the instants is `detectGroupsForEvent`, which runs in the Ingestor; AC 14 still wants the variable on both Lambdas, so fix the stated reason or the wiring [apps/infrastructure/lib/festgrid-backend-stack.ts:466 and :745, SETUP_WALKTHROUGH.md:153]; (b) the doc comment listing the queues omits `event-groups` [apps/backend/src/moderation-bridge.ts:10]; (c) the dedup flow diagram got only a status bullet and a date, with no drawing or tier-outcome line for the same-group `low` rule, which the backend rule requires for any change to tier outcomes [_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html]; (d) the dates disagree: the diagram lede and the AD-63 heading say 2026-12-30, the follow-up round and the Change Log order put 12-30 before 12-29 [story Change Log, diagram, spine] — fixed: (a) stack comments and `SETUP_WALKTHROUGH.md` now say only detection in the Ingestor reads the instants and the API carries them for Stories 13.2 and 13.4; (b) queue list in `moderation-bridge.ts`; (c) a drawing and tier-outcome line for the same-group `low` rule in the dedup flow diagram; (d) 2026-12-29 everywhere (diagram, AD-63 heading and status, Change Log)
- [x] [Review][Patch] Round 1 patch 7 is only partly fixed in the story file: "Required tests passing" is still ticked while the record shows 46 failing infrastructure tests, the master comparison is not like for like (54 of 74 on master, 46 on the branch, 2 of 75 on a rerun) and the first Debug Log entry still says the failures were not run on a clean checkout while the follow-up entry says they were [story Definition of Done and Debug Log, "Final backend run" bullet and "Follow-up round" bullet] — untick or word the tick as "passing except the environment-bound infrastructure suite, not shown identical on master", and remove the contradicted sentence — fixed: the Definition of Done tick is worded as passing except the environment-bound infrastructure suite, and the contradicted Debug Log sentence is removed; the infrastructure comparison with master was redone like for like (Debug Log)
- [ ] [Review][Defer] A merge leaves a merged-away or soft-deleted ACTIVITY anchor in `anchor_event_id`; the winner has no group, so a new activity of the winner opens a second ACTIVITY group, and a SERIES left with one member and a stale window stays ACTIVE (also the stale window is used by `linkGap` for later events) [event-group-writer.ts `releaseMembershipForMerge`, merge-events.ts] — deferred: AC 9 accepts "a group whose anchor was merged away is left as it is" and the merge role has no write on `event_groups`; the anchor case is not recorded in the story, add it to the Story 13.3 repair list
- [ ] [Review][Defer] Events skipped as unsettled, capped, or with no day row are never retried; the daily cap counts dissolved groups too and raises no alert beyond the log line; activity-typed events whose main event arrives later are marked `EVALUATED` with `no-main-event` and are lost unless the Story 13.3 backfill resets the state; the cross-account SQL sees only events that have a stored `series_key`, so it links only events evaluated after the first switch (the comment at `toFacts` implies a fallback that cannot trigger on that path); `series_key` is written once and is not refreshed when a name changes or the window when a schedule changes [detect-event-groups.ts] — deferred to Story 13.3 (backfill), the same call as round 1
- [ ] [Review][Defer] The same-group guard in `evaluateStoredPair` leaves an already pending `mid` suggestion for two group siblings in the moderator dedup queue (it is neither rejected nor expired) [apps/backend/src/lib/events/drain-match-backlog.ts] — deferred, low; a moderator can close it
- [ ] [Review][Defer] The `needsReview` list uses an offset cursor, so each reviewed group shifts the page and the next page skips unreviewed groups [apps/backend/src/schema/resolvers.ts `moderatorEventGroups`] — deferred to part B (the web screen is its only consumer; the skill reads one page of at most 50)
- [ ] [Review][Defer] Small cases: a non-breaking space around the dash (JS `\s` matches it, Postgres `\s` does not) hides a PROGRAMME peer; edition markers `5th`, `#5`, `ke 5` and `2026/27` are not stripped; the evidence carries `organizerName` (extracted text, which can be a brand or handle; check it never carries a handle) and `sameAccount` relative to the first member; an invalid-JSON `location_details` string aborts the evidence read of the whole page; the ingestion hook is awaited before `notifyNewEvent` with no lock timeout; migration 0119's three `ADD COLUMN` have no `IF NOT EXISTS`; a moderator's `reviewed_by_user_id` blocks that user's row deletion (matches other moderator columns); the ratchet is a regex scan of common write shapes [various] — deferred, all low, off by default

Dismissed as noise or by design: 6 (among them: recreating an ACTIVITY group for an anchor after a dissolve, which the owner's answer of 2026-12-29 allows; the `detach` mutation naming the event's current group, which the evidence hash and the listed member id bound; the "not run end to end" remark on the ingestion hook, already recorded; the `moderatorEventGroup` error text; the unchecked non-null assertion in `apply.ts`, safe because of the `member-not-found` check; the export-grant wording in `8-moderation-bridge.md`, which is the general sentence of the bridge doc).

### Change Log

- 2026-12-29: Story 13.1 part A built: tables and migration 0119, one group writer, four detectors behind instant-valued switches (all off), moderator mutations and reads, `event-groups` bridge queue and `moderator-group-review` skill, merge and dedup interaction, docs and regenerated GraphQL types.
- 2026-12-29: Story file reconciled with code and owner decisions (status stays `in-progress`).
- 2026-12-29: Addressed code review findings - 8 items resolved (follow-up round; status stays `in-progress` by the owner's rule).
- 2026-12-29: Addressed code review findings (round 2) - 8 patch items resolved in the extra follow-up round (blank core name, lock order and creation race, truncated-group actions, auto-dissolve states, missing place, series roll from the latest date, single-letter numerals, text and dates); AC 10 reworded for the auto-dissolve (owner).
- 2026-12-30: merged `master`; the migration was regenerated as `0120_event_groups.sql` because `master` took 0119 (`0119_discovery_shared_bucket`). The SQL is unchanged.
