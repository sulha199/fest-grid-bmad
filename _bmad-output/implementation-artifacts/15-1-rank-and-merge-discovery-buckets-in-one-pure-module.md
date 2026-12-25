# Story 15.1: Rank and merge Discovery buckets in one pure module

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.1
- Story key: `15-1-rank-and-merge-discovery-buckets-in-one-pure-module`
- Status: done
- Process tier: Light (epics.md, Epic 15 "Order")
- Depends on: none. Built in parallel with Story 15.4 (slice C14); the two meet only through the `DiscoveryCandidate` type (AC 6).
- Slice: C13 (one story, one pull request)

## Story

As a developer of the API and the daily run,
I want one ranking module,
so that every bucket is built the same way.

## Acceptance Criteria

Numbers below are for the tasks. AC 1, 3, 4, 5 and 6 are the five bullets of `epics.md` "Story 15.1" (split for testing); AC 2 is the owner's answer to the one conflict found at story creation (2026-12-24, relayed through the root session); AC 7 to 9 follow from AD-64 rule 3, the domain rules in `project-context.md` and `testing.md`.

1. **Build.** Given candidates, signals, the current time and a `config`, `buildBucket` returns the Anytime, Today and Next 7 days lists (at most 200 new ids each per build) by the rules of AD-64 rules 3 to 8, following the worked examples the owner approved (`_bmad-output/planning-artifacts/discovery-ranking-examples-2026-12-24.md`), which the tests reproduce (examples 1 to 6, 9 and 10 here; 7, 8 and 11 under AC 5).
2. **Two modes (owner answer, 2026-12-24).** `buildBucket` takes a `mode`: `USER` or `ANONYMOUS`. No document is amended.
    - `USER` with at least one *counting* signal (see Dev Notes "Counting signal"): the slot mix of AD-64 rule 8, `M M S M N M S M X M`.
    - `USER` with no counting signal follows **example 9 exactly**: events in a saved area (or within 30 km of the browser location) by start date, then the rest by start date; no slot mix, no exploration.
    - `ANONYMOUS`: signals, areas and the browser location are ignored. The 10-card mix of PRD FR154: 2 starting-soon slots and 1 newly-posted slot, the other 7 slots by date, exploration off. The slot order is the approved one with `M` and `X` replaced by `D` (date): `D D S D N D S D D D`, so the `S` and `N` positions are the approved ones.
3. **Month-only dates (AD-64 rule 9, FR147).** A candidate with `datePrecision: 'month'` is never "starting soon" and never counts as "starting within 3 days"; it is not moved by the 3-day rule; in any date tie-break it comes after the day-precision events of the same date, and in `orderByProximity` after the day-precision events of the same ISO week. Tested with example 10 (stored as 1 May, evaluated on 28 April).
4. **Shares, caps, scores.** In every 10 cards the shares are 6 match, 2 starting soon, 1 newly posted, 1 exploration; at most 2 of one account in any 10 consecutive cards and 20 in a list; at most 20% religion or holiday (at most 2 of any 10 consecutive cards); religion-only and holiday-only events add no interest; scores 5, 2, 1 with each signal event counted once at its highest score; a read does not count once the event is Not interested; 3 marks of one category in 7 days halve that category's points for 2 weeks, restored by a favorite or a calendar addition; discovered events rank below every undiscovered candidate except the PRD FR152 cases (starts within 3 days on a day-precision date; opened, favorited or added to the calendar); with no signal the order is area and date, then date.
5. **The other four functions.** `mergeBuckets` (4 old, 6 anonymous in every 10, at most 600, no repeats), `accumulateBucket` (AD-64 rule 2: anonymous puts new ids on top of the earlier list; a user's takes 7 new and 3 old undiscovered in every 10, discovered ones last; at most 600), `orderByProximity` and `isStale` are pure. Caps give way only when no other event can take the place (AD-64 rule 8). Tests reproduce examples 7, 8 and 11. 100% coverage (lines, statements, functions and branches) with fictional fixtures.
6. **Export and the candidate type.** The module is exported as `@festgrid/domain/discovery`, and `DiscoveryCandidate` has exactly these fields, so that the loader of Story 15.4 fits it without mapping: `id`, `categories`, `types`, `accountId` (the primary post's account, or null), `postedAt` (the post's full ISO 8601 time in UTC, or null), `startDate` (`yyyy-mm-dd`, the display start date the list sorts by, or null: such a candidate is never "starting soon" and sorts last by date), `datePrecision` (`'day' | 'month'`) and `venues` (`{ latitude, longitude }[]`, only venues with both numbers). `categories` and `types` are `string[]`, empty and never null. No field is added or renamed.
7. **One config, one version.** Every share, cap, score, window and slot order lives in one exported `DEFAULT_DISCOVERY_CONFIG`; no number is written inside a function body. `DISCOVERY_ALGO_VERSION` is exported, and a golden-output test fails when the order of a fixed fixture changes, with a failure message that says "bump `DISCOVERY_ALGO_VERSION` and update the golden" (AD-64 rule 3).
8. **Pure and deterministic.** No React, no database or ORM import, no Node-only import (`fs`, `crypto`, `dotenv`, ...), no `Date.now()` or `new Date()` without an argument, no randomness: the same input gives the same output. Exploration is ordered by a seeded hash (user seed, viewer day, event id), not `Math.random`.
9. **Housekeeping.** `packages/domain/package.json` `exports` has `./discovery`; the README domain-coverage badge file `docs/badges/domain-coverage.json` is regenerated and committed if coverage moves; the module is not re-exported from the root barrel `packages/domain/src/index.ts` (see Dev Notes).

## Tasks / Subtasks

- [x] Task 1: Types, config, version (AC: 6, 7, 8)
  - [x] 1.1 `packages/domain/src/discovery/types.ts`: `DiscoveryCandidate` (exact, AC 6) and the input/output types in Dev Notes "Recommended shapes"
  - [x] 1.2 `config.ts`: `DiscoveryConfig`, `DEFAULT_DISCOVERY_CONFIG` (table in Dev Notes), `DISCOVERY_ALGO_VERSION = 1`
  - [x] 1.3 `index.ts` barrel; `./discovery` entry in `packages/domain/package.json` `exports` (same shape as `./jobs`)
- [x] Task 2: Shared helpers (AC: 1, 3, 4, 8)
  - [x] 2.1 Date helpers on `yyyy-mm-dd` (days between, ISO week key, Monday start), the viewer day through the existing `resolveTodayISO(now, timeZone)`; do not write a second day function
  - [x] 2.2 Seeded order (32-bit FNV-1a over `seed|day|id`, ties by id)
  - [x] 2.3 Signal scoring: one score per event at its highest points; drop reads of Not-interested events; neutral-category rule; lowered categories (Dev Notes "Lowered category")
  - [x] 2.4 Distance via `computeDistanceKm` (AD-22), area test
  - [x] 2.5 `selectDemotedIds` (discovered ids minus the FR152 exemptions)
- [x] Task 3: `buildBucket` (AC: 1, 2, 3, 4)
  - [x] 3.1 Group ordering (match, starting soon, newly posted, exploration, date) pre-sorted once per list
  - [x] 3.2 Slot filler with the fallback chain own group, match group, date; caps with "give way only when nothing else can take the slot"
  - [x] 3.3 Undiscovered pool first, then discovered pool; at most 200 ids per list; `USER` / `ANONYMOUS` / no-signal paths
- [x] Task 4: `mergeBuckets` and `accumulateBucket` (AC: 5)
- [x] Task 5: `orderByProximity` and `isStale` (AC: 3, 5)
- [x] Task 6: Tests, 100% coverage (AC: 1 to 8)
  - [x] 6.1 Fictional fixtures in `packages/domain/src/discovery/__tests__/fixtures.ts` (excluded from coverage by `.c8rc.json`)
  - [x] 6.2 One test file per function; worked examples 1 to 11 each with its own named test
  - [x] 6.3 Invariant tests over generated lists: no 10 consecutive cards break a cap unless the test sets up a case where nothing else is left; no id twice; at most 200 / 600; same input twice gives the same output
  - [x] 6.4 Golden-output test (AC 7)
  - [x] 6.5 `pnpm --filter @festgrid/domain test` (c8 gate), `pnpm --filter @festgrid/domain build`, `pnpm --filter @festgrid/domain lint`
- [x] Task 7: Housekeeping (AC: 9)
  - [x] 7.1 `pnpm coverage:badge`; commit `docs/badges/domain-coverage.json` if it changed
  - [x] 7.2 Search the repo for any list of domain sub-paths other than `package.json` `exports` (a bundler or test alias) and add `./discovery` there if one exists

### Review Findings

Code review 2026-12-24 (Blind Hunter, Edge Case Hunter, Acceptance Auditor). Decisions answered by the owner in this run; 0 high findings.

- [x] [Review][Decision] Caps vs demotion: kept as built. Discovered ranks below every undiscovered, even when that breaks a cap (AD-64 rule 6); reading recorded here and pinned by a test (owner, 2026-12-24, review question).
- [x] [Review][Decision] Opened events: an `openedIds` input exempts any open from demotion, as FR152 says; a later story supplies it from the caller (owner, 2026-12-24, review question).
- [x] [Review][Patch] `openedIds` added to `BuildBucketInput` and used in `buildBucket` (ignored for ANONYMOUS) [packages/domain/src/discovery/build-bucket.ts, types.ts]
- [x] [Review][Patch] ANONYMOUS ignores `discoveredIds` (FR152, AC 2) [build-bucket.ts]
- [x] [Review][Patch] `isStale` returns stale for an unparseable `generatedAt` or an invalid `now`; an unparseable `postedAt` sorts as null [is-stale.ts, build-bucket.ts]
- [x] [Review][Patch] `DEFAULT_DISCOVERY_CONFIG` deep-frozen [config.ts, config.test.ts]
- [x] [Review][Defer] Config validation, boundary-test reach, golden-test reach, `pickAllowed` worst case, read-of-refused exemption, FNV UTF-16 and `|` separator [packages/domain/src/discovery] — deferred, see `deferred-work.md` "Deferred from: code review of story-15.1 (2026-12-24)", row `FIND-261224-h6a`

Dismissed (10): accumulate/merge carry no caps (ids only, by design); newly-posted group not time-bounded (story pins it); duplicate Not-interested rows (one row per event from the loader); `builtBy DAILY` always stale (AD-66); unknown signal kind; unused `DiscoveryList` type; float offsets in `signals.test.ts`; owner-answer date wording; missing `public-api` and badge changes (gate and `coverage-badge --check` pass); `restore` signal for a refused event.

## Dev Notes

### Where the code goes

- All new code is in `packages/domain/src/discovery/` (AD-64 "Binds": `packages/domain/src/discovery`). This is the reusable mechanism the project rule asks for in `packages/domain`: pure, framework-free, no DB or Node-only dependency. Nothing in `apps/backend` or `apps/web` changes in this story.
- Allowed imports: `@festgrid/shared-types` (the `EventCategory` values `HOLIDAY` and `RELIGION_AND_SPIRITUALITY`, as strings), `../geolocation/computeDistanceKm.js` (AD-22: the one distance formula; do not copy it), `../events/buildEventsQueryCondition.js` for `resolveTodayISO`. Import the files, not the barrels, so the module does not pull the whole `events` barrel.
- Do **not** add `export * from "./discovery/index.js"` to `packages/domain/src/index.ts`: the root barrel has no discovery names to share, and the sub-path is the contract (`@festgrid/domain/discovery`, Story 15.4 and later stories import that path). The package uses `module: NodeNext`: relative imports end in `.js`.
- Tests are `*.test.ts` run by `c8 tsx --test`; `packages/domain/.c8rc.json` demands 100% lines, statements, functions and branches with `all: true`. Never exclude a production file. A provably unreachable branch is deleted or narrowed by type; if it must stay, `/* c8 ignore next */` **with a comment saying why** (`testing.md`).
- `src/public-api.test.ts` loads every `index.ts` barrel, so the new barrel is covered by it.

### Recommended shapes

The five function names and `DiscoveryCandidate` are fixed by the epic. The rest is this story's design; keep the names unless a reason is written in the Dev Agent Record. Times are ISO 8601 UTC strings (like `postedAt`), `now` is a `Date`, ids are strings.

```ts
export type DiscoveryList = 'ANYTIME' | 'TODAY' | 'NEXT_7_DAYS';
export interface DiscoveryLists<T> { anytime: T; today: T; next7: T }   // columns anytime_ids, today_ids, next7_ids
export type DiscoveryBuildMode = 'USER' | 'ANONYMOUS';

export interface DiscoverySignal {                 // one row per favorite, calendar addition, or read of level 1 or 2
  eventId: string; categories: string[]; types: string[];
  kind: 'FAVORITE' | 'CALENDAR' | 'READ_10S' | 'READ_5S';
  at: string;                                      // when it happened (restores a lowered category)
}
export interface DiscoveryNotInterested { eventId: string; categories: string[]; markedAt: string }
export interface DiscoveryArea { latitude: number; longitude: number; radiusKm: number }  // a saved location

export interface BuildBucketInput {
  mode: DiscoveryBuildMode;
  candidates: DiscoveryLists<DiscoveryCandidate[]>;  // see "Candidates per list" below
  signals: DiscoverySignal[];
  notInterested: DiscoveryNotInterested[];
  discoveredIds: readonly string[];
  areas: DiscoveryArea[];
  browserLocation?: { latitude: number; longitude: number } | null;
  userSeed: string;                                // user id; 'anonymous' for the anonymous bucket
  now: Date; timeZone: string;                     // viewer zone, already resolved by resolveViewerTimezone
  config?: DiscoveryConfig;                        // default DEFAULT_DISCOVERY_CONFIG
}
export function buildBucket(input: BuildBucketInput): DiscoveryLists<string[]>;
```

`mergeBuckets({ own, anonymous, demotedIds?, config? }): string[]`; `accumulateBucket({ mode, previous, today, demotedIds?, config? }): string[]`; `orderByProximity({ items: DiscoveryCandidate[], location, config? }): string[]`; `isStale({ row: { generatedAt, forDay, builtBy, algoVersion }, now, timeZone, latestActiveEventCreatedAt, inputsChangedAt, currentAlgoVersion?, config? }): boolean`; `selectDemotedIds({ discoveredIds, candidates, signalEventIds, today, config? }): Set<string>`.

### Candidates per list (a pinned decision)

The module writes **no time filter**: AD-64 rule 9 says `TODAY` and `NEXT_7_DAYS` reuse the list query's existing date condition, and a candidate carries only its start date (a multi-day event that began yesterday is still in Today). So the caller (the loader of Stories 15.4 and 15.5) hands over one candidate array per list, already visible, already in the list's window (and, for Anytime, within 60 days). `buildBucket` ranks each array independently with the same signals. The next batch of Story 15.9 calls it with the pinned ids removed from the arrays and empty arrays for the lists it does not need. Record this in the Dev Agent Record so Story 15.5 reads it.

### Counting signal (a pinned reading)

"No personal signal" (AC 2) means no *counting* signal: after dropping reads of Not-interested events, and signal events whose categories are only `RELIGION_AND_SPIRITUALITY` / `HOLIDAY` (they add no interest, types included), no signal event is left. A user whose only calendar entry is a religion-only event is therefore on the example 9 path, in an area, by date.

### The ranking, rule by rule (AD-64 rules 5 to 9; examples in the examples file)

- **Interest** of a candidate: the sum, over signal events (each once, at its highest points: favorite and calendar 5, read of 10 s 2, read of 5 s 1) that share at least one non-neutral category or one type with the candidate, of the signal's points. Points are halved when the signal event shares a **lowered** category with the candidate (example 5: A and C are 2.5 + 1 = 3.5, B stays 2). A neutral category of the candidate never matches; its types do match when the signal event has a non-neutral category. Do not special-case `OTHER` or `ACTIVITY`: the spec does not.
- **In area:** any venue within a saved area's radius, or within 30 km of the browser location (`computeDistanceKm`, AD-22). No venue means not in area.
- **Match group:** interest above 0 or in area. Order: (interest and area), then interest only, then area only; inside each by interest descending, start date, id (example 1: A, B, D, C, E, G; F is not in the group).
- **Starting soon (S):** day-precision, `0 <= days from the viewer's day to startDate <= 7`; ordered by start date, id. **Newly posted (N):** by `postedAt` descending (null last), id. **Exploration (X):** candidates with interest 0, ordered by the seeded hash. **Date (D):** by start date, id; for the `USER` no-signal path in-area events come first.
- **Date tie-break everywhere:** start date ascending, null last; on the same date day-precision before month-precision; then id.
- **Slot filling:** an event is used once, by the first slot that takes it. A slot whose group is empty falls to the match group, then to the next by date. A candidate that would break a cap is skipped while another can take the slot; when none can, the caps give way (never a short list). Caps are checked as an invariant over **10 consecutive cards** (the new card plus the last 9 placed): account at most 2 (a null `accountId` has no cap), religion or holiday (any candidate that has either category) at most 2, plus 20 per account in the list. Example 3 words this as "fewer than 2 in the last 10 cards"; the invariant above is the PRD wording (at most 2 of any 10 cards) and gives the same result for the example's sequence.
- **Discovered:** the pool is split into undiscovered (including the exempt: `selectDemotedIds` leaves out events that start within 3 days on a day-precision date, or are in the signal events) and discovered. Fill the 200 from the undiscovered pool first; only when it runs out, fill from the discovered pool by the same rules (example 6: A, 12 days away and never opened, goes below every undiscovered candidate; F, 2 days away, does not move).
- **Lowered category:** per non-neutral category, the marks (an event with two categories counts for both) after the latest favorite or calendar addition in that category (that addition restores at once and resets the count). The category is lowered at `now` when three marks fall within 7 days and the mark that completes the latest such triple is less than 14 days old. Neutral categories are never lowered. **This reading of "within 7 days / 2 weeks / resets the count" is this story's interpretation of FR152; pin it with boundary tests (exactly 7 days, exactly 14 days, an addition between marks) and say so in the Dev Agent Record.**
- **"Within 7 / 3 days":** inclusive (`days <= N`), `days` counted on calendar dates in the viewer's zone; an event that already started (`days < 0`) is not starting soon. The spec gives no boundary; keep the numbers in the config and test both sides of each boundary.

### The other functions

- **`mergeBuckets`** (AD-64 rule 3, FR151): slot order `O N O N N O N O N N` (O own, N anonymous). A repeat is skipped and the same source gives its next id; an empty side is filled by the other; demoted ids (discovered, supplied by the caller) go after all others; cut at 600. Example 7. It does no visibility work: the read pipeline (Story 15.4, AD-64 rule 1) filters.
- **`accumulateBucket`** (AD-64 rule 2): `ANONYMOUS`: today's ids that `previous` does not hold, in today's order, then `previous` in its order, cut at 600. `USER`: both sides without demoted ids, interleaved in the slot order `N N O N N O N N O N` (N today's, O previous), a repeat once, an empty side filled by the other, then the demoted ids at the bottom with the same interleave, cut at 600 (example 11, including its "F was discovered" variant: `E G M H I B J K N L F`). `previous` is already filtered by the caller (visible, in the window, not Not interested); the module cannot know. Only a reset starts a list over, and that is the caller's delete.
- **`orderByProximity`** (AD-65 rule 6, example 8): sort key (ISO week of `startDate`, Monday first; null last), then month-precision after day-precision, then not within 30 km of the location (any venue), then original position. The week is computed from the date-only string, so the viewer's zone does not enter. Test a week that crosses a year boundary (for example 2026-12-28 is in ISO week 53).
- **`isStale`** (AD-66 rule 1): true when older than 6 hours; `forDay` differs from `resolveTodayISO(now, timeZone)` (the day, never the zone name); `latestActiveEventCreatedAt` is after `generatedAt`; `inputsChangedAt` is after `generatedAt`; `algoVersion` differs from the current one; or `builtBy` is `DAILY`. Test each reason alone and "nothing true" (false), plus null inputs.

### Config (`DEFAULT_DISCOVERY_CONFIG`)

Every value is an untested start value (epic: "every number is an untested start value"). Names are recommendations.

| Key | Value | Source |
| --- | --- | --- |
| `maxNewIdsPerList` / `maxListSize` | 200 / 600 | AC 1, AD-64 |
| `slotsBuild` | `M M S M N M S M X M` | AD-64 rule 8 |
| `slotsNoSignalUser` | `D` x 10 (in-area first) | example 9 |
| `slotsAnonymous` | `D D S D N D S D D D` | owner answer, AC 2 |
| `slotsMerge` / `slotsAccumulateUser` | `O N O N N O N O N N` / `N N O N N O N N O N` | AD-64 rules 2, 8 |
| `points` | favorite 5, calendar 5, read 10 s 2, read 5 s 1 | FR149 |
| `startingSoonDays` / `imminentDays` | 7 / 3 | AD-64 rule 8; FR152 |
| `accountCapPer10` / `accountCapPerList` / `neutralCapPer10` | 2 / 20 / 2 | AD-64 rules 6, 8 |
| `neutralCategories` | `HOLIDAY`, `RELIGION_AND_SPIRITUALITY` | AD-64 rule 5 |
| `lowering` | 3 marks, 7 days, 14 days, factor 0.5 | FR152 |
| `areaNearKm` | 30 | AD-64 rule 8, AD-65 rule 6 |
| `staleAfterHours` | 6 | AD-66 rule 1 |

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3:** taken from `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md` (`swept: true`, 2026-12-24): no gap for this story; its AC corrections (export path, exact `DiscoveryCandidate` fields) are already in `epics.md`. The lightweight guard found nothing the sweep did not anticipate: no new service, table, queue or infrastructure dependency; the module is pure.
- **Gate 2:** not applicable. The story has no UI, no component, no hook and no UX artifact; the Gate 2 trigger heuristics do not apply, so no persona subagent was run.
- **New prerequisite stories:** none. `sprint-status.yaml` and `epics.md` get no new key or section from this story.
- **One conflict found and answered by the owner (2026-12-24):** the 15.1 AC and example 9 ("no signal gives area and date order") against PRD FR154 (anonymous: "starting soon, newly posted, then date"). Answer: two modes (AC 2). Nothing amended.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch. The story defines types only; it touches no table, API field or generated type.
- Impacted fields/contracts: `DiscoveryCandidate` (the loader of Story 15.4 returns the same fields, `datePrecision` is `'day' | 'month'` as in `schedules.date_precision` and the list query); the three output lists map to `discovery_buckets.anytime_ids`, `today_ids`, `next7_ids` (`uuid[]`, Story 15.2); `DISCOVERY_ALGO_VERSION` is stored in `discovery_buckets.algo_version` (Story 15.2 picks the column type; an integer matches the number constant here).
- Required DB migration changes: No changes required (Story 15.2 owns the tables).
- Required TypeScript type changes: new types in `packages/domain/src/discovery/types.ts` only. Ids are plain strings here (UUIDs at runtime); categories and types are `string[]`, not the `EventCategory` enum, so the loader needs no mapping.
- Backward compatibility and rollout notes: new sub-path, nothing imports it yet; a later change that alters order bumps `DISCOVERY_ALGO_VERSION` (AC 7), which makes every stored bucket stale (AD-66 rule 1).
- Verification checks: type check of `@festgrid/domain` (`tsc`); Story 15.4's loader return type is assignable to `DiscoveryCandidate` (its own test, not here).

### Project Structure Notes

- Sub-folder by domain area, as `project-context.md` requires; `discovery` is a named area bound by AD-64, so it is not under `query/`.
- The state-management and loader questions do not arise: no state, no async work, no UI (Server State, URL State and Client Global State: none; blocking and non-blocking loaders: none).
- No analytics event, no locale key, no cloud or external service: nothing for PostHog, next-intl or `SETUP_WALKTHROUGH.md`.
- `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md`: no change (no service, queue, Lambda, scraper, database or major library).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Story 15.1: Rank and merge Discovery buckets in one pure module"; Epic 15 header]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 to AD-69 (rules 2, 3, 5 to 9 here; AD-65 rule 6 and AD-66 rule 1 for `orderByProximity` and `isStale`); AD-22 (distance)]
- [Source: `_bmad-output/planning-artifacts/discovery-ranking-examples-2026-12-24.md`, examples 1 to 11 (owner approved)]
- [Source: PRD `prd.md` section 3.21 (FR148 to FR155; FR149 signals, FR150 composition, FR152 discovered and Not interested, FR154 anonymous), section 3.1 (FR147), section 4.4 `date_precision`]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`]
- [Source: `_bmad-output/planning-artifacts/discovery-bucket-plan-2026-12-23.md` section 0 (decisions), for background only; its sections 2.2 to 2.5 are superseded by the spine]
- [Source: `_bmad-output/project-context.md` "Code Organization (Domain vs UI)"; `_bmad-output/project-rules/testing.md` "Unit Test Requirement", "Time in Tests"]
- [Source: decisions of slice C13, `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C13.md`]

### Review decisions (2026-12-24)

- Caps give way inside the undiscovered pool before the discovered pool is tried: a discovered card never takes a slot from an undiscovered one, even if that undiscovered card breaks an account or religion/holiday cap (AD-64 rule 6 over rule 8). Test: "a discovered event ranks below every undiscovered one even when that breaks a cap".
- `openedIds` (optional, any open length) exempts from demotion like a signal event; the caller supplies it from the history (FR156).

## Global Rules References

- [x] project-context.md (core; `packages/domain` is covered by the core file only)
- [x] story-content-structure.md
- [x] architecture spine (AD-64 to AD-69, AD-22)
- [x] infrastructure docs (index read; no infrastructure touched)

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - New: `packages/domain/src/discovery/` with `index.ts`, `types.ts`, `config.ts`, `dates.ts`, `seeded-order.ts`, `signals.ts` (scoring, lowering, demoted ids), `build-bucket.ts`, `merge-buckets.ts`, `accumulate-bucket.ts`, `order-by-proximity.ts`, `is-stale.ts`, one `*.test.ts` per file, and `__tests__/fixtures.ts`. Exact file split may differ if the code is clearer; every production file is imported by a test (`all: true`).
  - Edited: `packages/domain/package.json` (`exports["./discovery"]`), `docs/badges/domain-coverage.json` (only if the badge generator changes it).
  - Not touched: `packages/domain/src/index.ts`, `apps/backend`, `apps/web`, `packages/database`, `.github/workflows`, `docs/infrastructure/*`.
- **Rule Mapping:**
  - Pure logic with 100% unit tests in `packages/domain` -> `project-context.md` Code Organization, `testing.md` Unit Test Requirement.
  - No DB, ORM, Node-only or React import -> the second CRITICAL RESTRICTION of Code Organization; allowed imports are listed in Dev Notes.
  - One config and a version bump on a changed order -> AD-64 rule 3.
  - One distance formula -> AD-22. One viewer-day function -> `resolveTodayISO`, `resolveViewerTimezone` (AD-66 rule 1).
  - No time filter written -> AD-64 rule 9. No visibility decision -> AD-64 rule 1.
  - Fixed clock in tests -> `testing.md` "Time in Tests".
  - Fictional fixtures only; no real account, event or post names or URLs in the repo (project privacy rule; Epic 15 examples use invented names).
- **Verification Plan:**
  - `pnpm --filter @festgrid/domain test` (c8, 100% gate), `pnpm --filter @festgrid/domain build`, `pnpm --filter @festgrid/domain lint`.
  - A tests-only grep that `packages/domain/src/discovery` imports nothing outside the allowed list (an import-boundary test in the module is welcome but not required).
  - `node scripts/coverage-badge.mjs --check` after regenerating the badge.
  - Runtime check: none (no endpoint). Optional: a throwaway script that builds a bucket from 5,000 synthetic candidates to confirm it is near-instant (groups pre-sorted once, no per-slot re-sort); do not commit a wall-clock assertion.

## Pre-Coding Approval Gate

State: **approved by the owner on 2026-12-24** (recorded in the decisions of slice C13, `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C13.md`, section "Gate approval 2026-12-24"; the pipeline commit `325a5b2` carries the approval). The owner had delegated the gate for slices C13 and C15; the approval itself is the owner's.

- [x] Scope confirmation (the five functions, the type, the export; nothing in the API, database or web)
- [x] Architecture and boundary confirmation (`packages/domain` only; allowed imports; no root-barrel export)
- [x] Testing plan confirmation (unit tests with the c8 100% gate; examples 1 to 11 as named tests; golden test)
- [x] Explicit human approval state (Default: pending approval)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (none needed: `epic-15-readiness.md`)
- [x] Pinned readings accepted: candidates per list, counting signal, inclusive day boundaries, lowered-category timing (Dev Notes)

## Testing Requirements

- [x] Unit tests (the only tier for `packages/domain`): see Task 6; worked examples 1 to 11 each as a named test; boundary tests for 7 days, 3 days, 14 days, 6 hours, 600, 200; invariant tests; determinism test; golden test
- [x] Integration tests: not applicable (no endpoint, no database)
- [x] E2E tests: not applicable (no UI)
- Unhappy-path coverage: empty candidate arrays, empty signals, all candidates discovered, fewer candidates than slots, only one account left (caps give way), null `startDate`, null `postedAt`, null `accountId`, a venue-less candidate, invalid `timeZone` handled by `resolveTodayISO` (it falls back to UTC; test that `isStale` and `buildBucket` do not throw)

## Deliverables Checklist

- [x] `@festgrid/domain/discovery` with `buildBucket`, `mergeBuckets`, `accumulateBucket`, `orderByProximity`, `isStale` (and `selectDemotedIds`), the types and `DEFAULT_DISCOVERY_CONFIG`, `DISCOVERY_ALGO_VERSION`
- [x] Tests reproducing the owner's worked examples 1 to 11
- [x] `exports["./discovery"]` in `packages/domain/package.json`
- [x] Coverage badge file current
- [x] Dev Agent Record: the pinned readings, the final type names, and the "candidates per list" note for Story 15.5

## Out of Scope

- Tables, settings and the server switch (Story 15.2); the candidate loader, the shared visibility module and `Query.discovery` (15.4); building and refreshing buckets, wiring `isStale` (15.5); the anonymous read and its `orderByProximity` call (15.6); the Discovery page, impressions, the analytics flag helper, the 60% visibility hook (15.7); "Not interested", next batches, Settings, the daily run (15.8 to 15.12).
- Any time-window filter, visibility rule, merge-winner resolution or "Not interested" removal: the read pipeline does them (AD-64 rule 1).
- Any change to `DiscoveryCandidate` fields: they are fixed with Story 15.4.
- A re-export from the root barrel of `@festgrid/domain`.
- No prerequisite story was found (Gate 1, 2, 3).

## Definition of Done

- [x] AC satisfaction (AC 1 to 9)
- [x] Required tests passing (`pnpm --filter @festgrid/domain test`, 100% gate green)
- [x] Lint and type checks passing for touched packages (`@festgrid/domain` lint and build)
- [x] Accessibility: not applicable (no UI)

## Completion Status

- [x] Implemented and verified; status `review` (2026-12-24). Awaiting code review.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), dev-story run of batch s-C13, 2026-12-24.

### Debug Log References

- `pnpm --filter @festgrid/domain test`: 2,962 tests, 0 failures, c8 gate 100% lines, statements, functions and branches (`src/discovery` 100% on all four).
- One branch needed a real hash collision to cover: the exploration tie-break by id. Two ids found by brute force (`c611589` and `c1080306`, seed `user-1`, day `2026-12-24`) have the same 32-bit hash; the test pins both and asserts the collision first.
- A boundary test (`boundary.test.ts`) flagged a comment that named `Math.random`; the comment was reworded, not the check loosened.

### Implementation Plan

- One folder, `packages/domain/src/discovery/`: `types.ts`, `config.ts`, `dates.ts`, `seeded-order.ts`, `signals.ts` (interest, lowered categories, area, `selectDemotedIds`), `build-bucket.ts`, `merge-buckets.ts` (also the shared `interleave`), `accumulate-bucket.ts`, `order-by-proximity.ts`, `is-stale.ts`, `index.ts`.
- `buildBucket` picks one of three paths from `mode` and the counting signals: `SIGNAL` (`slotsBuild`), `NO_SIGNAL` (`slotsNoSignalUser`, example 9) and `ANONYMOUS` (`slotsAnonymous`). Every group (match, starting soon, newly posted, exploration, date) is sorted once per list; a slot walks its chain (own group, match group, date) with a cursor, so a list costs one sort per group plus a short scan per slot.
- The undiscovered pool fills first, the discovered pool after it, in one list with one cap window and one slot counter.

### Completion Notes List

**Owner decision applied (AC 2).** Two modes, no document amended: owner answer relayed 2026-12-25 by the delegate session `session_017B8j2WgPkQCfdtaNHFnTyg`, which asked the owner (request `e7fb8e81-82dd-4ddb-ab34-afebb8033301`); recorded in `decisions/s-C13.md`, section "Story 15.1". `USER` with a counting signal uses the mix of AD-64 rule 8; `USER` with none follows example 9; `ANONYMOUS` uses the FR154 mix `D D S D N D S D D D`.

**Pinned readings (Dev Notes), as built and tested:**

- *Candidates per list:* `buildBucket` writes no time filter. The caller (the loader of Stories 15.4 and 15.5) hands over one candidate array per list, already visible, already inside the list's window (Anytime within 60 days). Each array is ranked on its own with the same signals. **For Story 15.5:** Story 15.9's next batch calls it with the pinned ids removed from the arrays and empty arrays for the lists it does not need. `buildBucket` returns at most 200 ids per list; `accumulateBucket` and `mergeBuckets` cut at 600.
- *Counting signal:* a signal event counts when it has at least one non-neutral category (so a religion-only or holiday-only event, and an event with no category, add nothing, its types included) and it is not a read of a Not-interested event. No counting signal means the example 9 path. A favorite of a Not-interested event still counts.
- *Inclusive day boundaries:* starting soon is `0 <= days <= 7`, "within 3 days" is `0 <= days <= 3`, both on day-precision dates and in the viewer's day (`resolveTodayISO`). Both sides of 7 and 3 are tested, and yesterday.
- *Lowered category (this story's reading of FR152):* per non-neutral category, the marks strictly after the latest favorite or calendar addition in that category; `marks` consecutive marks within `windowDays` (inclusive, exactly 7 days counts) lower it while the mark that completes the latest such group is less than `durationDays` old (exactly 14 days old is over). An addition at the same instant as a mark restores. Tested at exactly 7 days, just over 7, 13.99 and 14 days, an addition between the marks, an older group, two categories on one event, and neutral categories.

**Where the code differs from the Dev Notes' recommended names or shapes (AC text unchanged):**

- Config keys: `accountCapPerWindow` and `neutralCapPerWindow` (not `...Per10`), plus `capWindowCards` (10); `points` is keyed by signal kind (`FAVORITE`, `CALENDAR`, `READ_10S`, `READ_5S`); `lowering` is `{ marks, windowDays, durationDays, factor }`. Every number is in `DEFAULT_DISCOVERY_CONFIG`; the only literals in function bodies are unit conversions (`MS_PER_DAY`, `MS_PER_HOUR`, days per week) and the FNV-1a constants, named at module level, plus index arithmetic.
- `config` is a field of `BuildBucketInput` (as the shapes sketch showed); `orderByProximity` accepts `location: null` (then only the week and precision order, then the original position); `selectDemotedIds` takes `signalEventIds` as any iterable.
- The three caps apply on every path, example 9's path and the anonymous path included (AC 4 says "in every 10 cards"; AD-64 rule 6: caps apply at build time). `accumulateBucket` ignores `demotedIds` in `ANONYMOUS` mode. `buildBucket` in `ANONYMOUS` mode still honours `discoveredIds` if the caller passes some.
- The newly-posted group holds every candidate, ordered by `postedAt` descending with a null last, as the Dev Notes say, so an N slot never falls through while any candidate is left.
- `src/discovery/index.ts` exports the types, `DEFAULT_DISCOVERY_CONFIG`, `DISCOVERY_ALGO_VERSION` and the five functions plus `selectDemotedIds`; the date, hash and interest helpers stay internal. The root barrel is untouched.

**Tests (all in `packages/domain/src/discovery/`):** one file per production file; ranking examples 1 to 6, 9, 10 in `build-bucket.test.ts`, 7 in `merge-buckets.test.ts`, 8 in `order-by-proximity.test.ts`, 11 in `accumulate-bucket.test.ts`; boundary tests for 7 and 3 days, 14 days, 6 hours, 600, 200, 20 per account; generated-list invariants (caps, no repeat, 200, determinism); `golden.test.ts` with the failure message "bump `DISCOVERY_ALGO_VERSION` and update the golden"; `boundary.test.ts` (import allow-list, no clock, no randomness). Fixtures are fictional (`__tests__/fixtures.ts`, `__tests__/golden.ts`).

**Verification Plan commands, run by me:** `pnpm --filter @festgrid/domain test` (exit 0, gate 100%), `pnpm --filter @festgrid/domain build` (exit 0), `pnpm --filter @festgrid/domain lint` (exit 0, zero warnings); `node scripts/coverage-badge.mjs --check` after `pnpm coverage:badge` ("Coverage badge is current (100%)", file unchanged). Import-boundary grep: covered by `boundary.test.ts`. Workflow checks at the repo root through `run-check.ts`: `--kind lint` all 8 tasks passed; `--kind build` all 8 tasks passed; `--kind test` ran every package: `@festgrid/domain`, `web`, backend and the others passed; 35 tests of `apps/infrastructure` (`FestgridBackendStack ...`, the CDK Lambda-bundle assertions) fail with "Template has 8 resources with type AWS::Lambda::Function, but none match as expected". **Pre-existing and out of scope:** the same test (`provisions correct resources`) fails the same way on a clean tree with this story's changes stashed (the sandbox bundling step ignores the `sharp` build script), and nothing imports `@festgrid/domain/discovery` yet. Flagged to the owner, not fixed here.

### File List

- `packages/domain/package.json` (modified: `exports["./discovery"]`)
- `packages/domain/src/discovery/index.ts`
- `packages/domain/src/discovery/types.ts`
- `packages/domain/src/discovery/config.ts`
- `packages/domain/src/discovery/dates.ts`
- `packages/domain/src/discovery/seeded-order.ts`
- `packages/domain/src/discovery/signals.ts`
- `packages/domain/src/discovery/build-bucket.ts`
- `packages/domain/src/discovery/merge-buckets.ts`
- `packages/domain/src/discovery/accumulate-bucket.ts`
- `packages/domain/src/discovery/order-by-proximity.ts`
- `packages/domain/src/discovery/is-stale.ts`
- `packages/domain/src/discovery/dates.test.ts`
- `packages/domain/src/discovery/seeded-order.test.ts`
- `packages/domain/src/discovery/signals.test.ts`
- `packages/domain/src/discovery/build-bucket.test.ts`
- `packages/domain/src/discovery/merge-buckets.test.ts`
- `packages/domain/src/discovery/accumulate-bucket.test.ts`
- `packages/domain/src/discovery/order-by-proximity.test.ts`
- `packages/domain/src/discovery/is-stale.test.ts`
- `packages/domain/src/discovery/golden.test.ts`
- `packages/domain/src/discovery/boundary.test.ts`
- `packages/domain/src/discovery/__tests__/fixtures.ts`
- `packages/domain/src/discovery/__tests__/golden.ts`
- `_bmad-output/implementation-artifacts/15-1-rank-and-merge-discovery-buckets-in-one-pure-module.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (row of this story: `review`)

Not changed: `docs/badges/domain-coverage.json` (coverage stayed 100%, the generator wrote the same file), `packages/domain/src/index.ts`, `apps/*`, `packages/database`, infrastructure docs.

## Change Log

- 2026-12-24: Implemented Story 15.1: the pure Discovery ranking module `@festgrid/domain/discovery` (`buildBucket` with the `USER`, no-signal and `ANONYMOUS` paths, `mergeBuckets`, `accumulateBucket`, `orderByProximity`, `isStale`, `selectDemotedIds`), `DEFAULT_DISCOVERY_CONFIG`, `DISCOVERY_ALGO_VERSION = 1`, golden-output test, 100% unit coverage; `exports["./discovery"]` in `packages/domain/package.json`. Status `review`.
