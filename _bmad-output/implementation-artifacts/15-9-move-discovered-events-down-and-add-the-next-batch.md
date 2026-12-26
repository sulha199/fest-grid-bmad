# Story 15.9: Move discovered events down and add the next batch

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.9
- Story key: `15-9-move-discovered-events-down-and-add-the-next-batch`
- Status: in-progress
- Process tier: Full
- Slice: C17 (wave 3). **Two pull requests.** The API part (AC 1 to 16, Tasks 1 to 9) is built in batch `s-C17-api`, the first pull request of the slice. The web part (AC 17 to 22, Tasks 10 to 13) is batch `s-C17-web`, a second pull request that starts only after the API pull request is merged and its `deploy-infrastructure` job is green (AD-69 rule 5: the API is deployed before the web). The web tasks stay unchecked in the API batch. After dev and after review the status is `in-progress` (decisions file), not `review`.
- Depends on: 15.5 (done: `claimOnDemandBuild`, `loadUserBuildInputs`, `recordDiscoveryRead`, `isPersonalizationOnFor`, `assertViewerInputs`), 15.4 (done: the read pipeline), 15.2 (done: `user_discovery_state.discovered_ids`), 15.1 (done: `buildBucket`, `selectDemotedIds`), 15.8 (in progress, API part built on this branch: the same `extend type Mutation` block of `discovery.graphql`). The web part also depends on 15.7 (backlog: the pinned list store, `useDiscoveryListMode`, `personalizationAvailable` in the web documents).
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md`, sections "For every story in this batch" and "Story 15.9" (tracked source; the batch's disposable extract is not cited)
- Shared contracts: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.3 to 2.6, 3, 4.2, 4.5, 5 and 6. This story may add to a shape there; it may not rename, retype or duplicate one. When that file and the spine disagree, the spine wins. **This story edits the text of sections 2.3 and 2.6 of that file** (AC 13), as the owner decided on 2026-12-26.

## Story

As a signed-in user,
I want new events as I keep scrolling,
so that the list does not feel small.

## Acceptance Criteria

Source: `epics.md`, "Story 15.9" (two criteria, split here into the API part AC 1 to 16 and the web part AC 17 to 22), AD-64 rule 6, AD-65 rule 3, AD-66 rules 6 to 8, AD-69 rules 1 and 4, PRD 3.21 "The Bucket" (FR148), "Refresh" (FR151), "Discovered and Not Interested" (FR152), "Controls and Data" (FR153). AC 2 to 16 spell out what those rules and `discovery-shared-contracts.md` already require, so that the contract is complete and testable.

### API part (batch `s-C17-api`)

1. **`Mutation.nextDiscoveryBatch(list: DiscoveryList!, timezone: String, excludeIds: [ID!], latitude: Float, longitude: Float): [ID!]!` (AD-66 rule 8; contracts section 3).** Added to `discovery.graphql` in a new `extend type Mutation` block at the end of the file (after the one of `setNotInterested`), with the name and signature exactly as in contracts section 3. The resolver in `resolvers.ts` calls `requireAuth(context)` as its **first top-level statement** (the auth ratchet reads it there; no `PUBLIC_ROOT_FIELDS` entry), takes the user id from the context only, and hands over to one function in `lib/discovery` (AC 2). Checks, all before any database read, with the codes and message style of `Query.discovery`: `excludeIds` holds at most `DISCOVERY_EXCLUDE_IDS_MAX` (1,000) ids and every one matches `UUID_PATTERN` (else `BAD_USER_INPUT`); `assertViewerInputs({ timezone, latitude, longitude })`. The ids are lower-cased and de-duplicated before they are handed over.
2. **One function, `lib/discovery/next-discovery-batch.ts`: `nextDiscoveryBatch({ userId, list, now, requestedTimezone, excludeIds, location }): Promise<string[]>`.** It never throws after its first statement; a failure answers `[]` (AC 6). Statements run **one after another** in this order (backend-database.md "One connection per Lambda"; `Promise.all` is forbidden in `lib/discovery` by the ratchet):
   1. the access check `isPersonalizationOnFor(userId)` (switch first, no statement when it is off; AC 3);
   2. `lookupViewerTimezone({ userId, requested })`;
   3. the budget claim `claimOnDemandBuild({ userId, now, exemption: 'NONE' })` (AC 4);
   4. `loadDiscoveryCandidates({ userId, now, timezone, list })`: only the requested list, with the user id, so the caller's Not interested and reported events and everything the pipeline hides are already out;
   5. when `excludeIds` is not empty, `survivingIds(excludeIds, buildPipelineConditions({ userId, now, timezone, list }))`: the winners (merge chain) of the excluded ids that can still be shown; the excluded set is `excludeIds` plus these;
   6. `loadUserBuildInputs({ userId, now })` (contracts 2.4: "also used by 15.9 (inputs)");
   7. `buildBucket({ mode: 'USER', candidates, ... })` from `@festgrid/domain/discovery`, with **only the requested list's slot filled**, with the candidates **after** removing the excluded set and the ids in `inputs.notInterested` (as `buildUserLists` does), `userSeed: userId`, `browserLocation: location`, `timeZone: timezone`. The result is the requested list's ids, **at most `DEFAULT_DISCOVERY_CONFIG.maxNewIdsPerList` (200)**, in the ranked order. The exclusion happens **before** ranking, so ids beyond the first 200 candidates can enter (AD-64 rule 6: "so undiscovered events from beyond the first 200 enter the bucket"); a batch taken from the top 200 and filtered afterwards would come back empty.
   The function reads no stored bucket and imports nothing from `read-own-bucket.ts`. It adds nothing under `packages/domain`.
3. **Not available: an empty list, no build (contracts 4.5; AD-69 rule 1).** With the server switch off (default) or the user's `personalization_enabled` off, the answer is `[]`, `claimOnDemandBuild` is not called, nothing is loaded; with the switch off no statement runs at all. A signed-out caller is `UNAUTHENTICATED` (AC 1).
4. **The budget (AD-66 rule 6 and rule 8, PRD FR151).** The batch takes one slot of the same budget as the inline build and the refresh: **30 minutes and 6 per Asia/Jakarta day**, claimed atomically with `exemption: 'NONE'` (contracts 2.5: "15.9 passes `NONE`"; no day-change or input-change exemption). When `claimOnDemandBuild` returns `false` the answer is `[]` and one line `discovery_next_batch` with `outcome: 'REFUSED'` is logged. The slot is spent also when the answer is empty or the work fails (as for a build). **Consequence, kept as the spine says it:** a batch asked within 30 minutes of any other on-demand claim of the user (the inline build when the app opened, a refresh, a first batch) is refused, so the second batch of a visit is refused in practice; the client then continues in date order (AC 18). No change to `ON_DEMAND_MIN_INTERVAL_MINUTES` or `ON_DEMAND_DAILY_CAP`. A test pins a refusal at 29 minutes, an answer at 31 minutes, and the sixth and seventh call of one day.
5. **Returned, not stored; the stored bucket stays as it is (AD-66 rule 8).** The function writes no `discovery_buckets` row, no `discovered_ids`, no `inputs_changed_at`, no `open_days`; the only change in `user_discovery_state` is the budget claim (`last_on_demand_build_at`, `on_demand_day`, `on_demand_count`, `updated_at`). A stored row that was not stale before the call is **not stale after it** (`isRowStale` / a first read says `stale: false`), and its `generated_at` and ids are unchanged. A test compares the two tables before and after.
6. **A failure is an empty list, never an error (AD-66 rule 2 spirit).** After the validation of AC 1, any error (a loader, an input read, the ranking) is caught inside the function: answer `[]`, log `discovery_next_batch` with `outcome: 'FAILED'`, `message: error.name`, `durationMs`. No id, coordinate, category or list content is logged. The slot stays spent. A test seam in the repo's setter convention, `setBatchCandidatesLoaderForTest(fn | null)`, proves it.
7. **What the answer holds (AD-64 rules 1, 5, 6, 8; FR152; "nothing repeats").** Every id: is a visible event of the requested list's window for the caller (the pipeline ran in the loader: not deleted, not hidden, not ended, the time window of `TODAY` and `NEXT_7_DAYS` in the viewer's zone, reported events out); is a merge **winner**; is **not** in `excludeIds`, not a merge winner of one of them, and not a Not interested event of the caller (a mark on a merge loser excludes its winner, as in every read); appears once. The order is the ranking of `buildBucket` for the user's inputs with **undiscovered events before discovered ones** (the demotion of AD-64 rule 6, with the exceptions of FR152: starts within 3 days, opened, favorited, added to the calendar). A batch for `TODAY` holds no event outside today; for `NEXT_7_DAYS` none outside the window. Tests: each of these, a merge pair, a mark on a loser, a month-only event (never "starting soon", AD-64 rule 9), and the account cap and religion and holiday cap as `buildBucket` gives them.
8. **When it is used up, it is empty, and the server does not count visits.** With fewer than 200 candidates left the answer is shorter; with none, `[]` (the client treats a refused, an empty and an unavailable answer alike). The server holds no per-visit counter: "at most 2 per visit" is the client's rule (AC 18); the server bound is AC 4.
9. **Discovered record, written inside `recordDiscoveryRead` (AD-66 rule 7, epic AC 1, contracts 2.6).** For a signed-in caller of `Query.discovery` with the server switch on and the user's personalization on (`personalizationOn` of AC 13), **every call kind** (first, `ids`, continuation) and also a `personalized: false` call, the ids of the **returned cards** (`page.items`, in the order shown) are added to `user_discovery_state.discovered_ids` in **one statement** (an upsert: a missing row is inserted). The value is distinct, **oldest first**, **the newest 2,000 kept**; **an id returned again moves to the newest end** (so the cap keeps the ids shown last); the trim and the de-duplication happen in the same statement (the CHECK of migration 0114 rejects an over-long array with 23514 and does not trim; deferred-work "Stories 15.5 and 15.9"). No NULL and no duplicate is ever written (a NULL breaks `ids.join(',')` into `::uuid[]` in readers). The statement changes `discovered_ids` and `updated_at` only (and inserts the row when missing): never `inputs_changed_at`, `open_days`, `last_opened_at`, the on-demand columns or a bucket, so a read never makes a bucket stale and never touches the budget. With no returned card, no statement. **Not recorded:** `Query.events` cards (no change to that query), the list `discovery.ids` that comes with a first answer, anything for a signed-out caller, a call with the switch off or personalization off. A failure is logged by error name (`discovery_record_read_failed`, with a `part`) and never fails the list; a failure of the open-days part does not skip the discovered part, and the reverse.
10. **`open_days` is unchanged (AD-67 rule 7).** The open-days upsert of Story 15.5 keeps its statement and its rules (first calls only, once per viewer day, the 7-day window). `recordDiscoveryRead` therefore runs **at most two statements**: open days (first calls) and discovered (every call with returned cards). They are separate on purpose (the proven open-days SQL is not rewritten). Existing tests of `record-discovery-read.test.ts` stay and are adapted only for the new `personalizationOn` argument.
11. **The next build ranks discovered events below undiscovered ones (epic AC 1; AD-64 rules 2 and 6; FR152).** No change to `build-user-bucket.ts` or `packages/domain` is needed: `loadUserBuildInputs` already reads `discovered_ids` (resolved to merge winners) and `buildUserLists` passes them to `buildBucket` and `selectDemotedIds`. This story **proves it end to end** with a test through the real chain: read cards through `Query.discovery` (recorded), run `refreshDiscoveryBucket` or `rebuildUserBucket`, and see that the discovered ids sit below every undiscovered candidate of the list, **except** an event that starts within 3 days and one the user opened, favorited or added to the calendar; and that a reset-free second build keeps them at the bottom. If the test shows a gap, the dev stops and reports it; it does not edit `build-user-bucket.ts` or `packages/domain/src/discovery`.
12. **The signed-in `ids` label (contracts 2.3; closes the deferred-work entry "a call with `ids` answers `source: OWN` ...").** In `read-pipeline.ts`, the label of a signed-in call with `ids` is `DATE` when `personalized` is `false`, **or the server switch is off, or the user's setting is off**; otherwise `OWN`. The access check runs **on every call** of a signed-in caller (AC 13 makes it once per call). The signed-out label stays as Story 15.6 made it (`ANONYMOUS`, or `DATE` with `personalized: false`). A test covers: signed in, personalization on; the user's setting off; the switch off; `personalized: false`.
13. **One settings read per call; the contract text is updated (owner, 2026-12-26).** `readDiscoveryPage` decides "is personalization on for this caller" **at most once per call**, lazily, through `isPersonalizationOnFor(userId)` (switch first, then `readDiscoverySettings`; no statement when the switch is off or the caller is signed out), and uses the answer for `resolveStoredBucket` (it no longer reads the setting itself) and for the `ids` label. `DiscoveryPage` gets one added field, `personalizationOn: boolean` (false for a signed-out caller); `Query.discovery` passes it as **one added property** in the same `recordDiscoveryRead` call, `personalizationOn: page.personalizationOn`; `recordDiscoveryRead` takes `personalizationOn: boolean` (required), returns without a statement when it is false, and **no longer calls `isPersonalizationOnFor`**. The field is not part of the GraphQL schema. `isPersonalizationOnFor` stays exported (refresh and the batch call it). In the same story the text of `discovery-shared-contracts.md` changes: **2.6** (the sentence "the resolver line does not change" becomes "the resolver passes `personalizationOn` from the page; one added property"), the signature of `recordDiscoveryRead` there, and **2.3** (the table row for the signed-in `ids` label and a row for `personalizationOn` and the single access check, owner 15.9). `read-pipeline.ts` is edited **only** for this and AC 12 (contracts 2.3: "anything else: nobody"); the step order and the `buildPipelineConditions` contract stay (`discovery-read-pipeline.ratchet.test.ts` stays green with no edit).
14. **Query counts (backend-database.md "One connection per Lambda"; `schema/discovery.test.ts` "query counts").** Statements are counted with `enableQueryDebug` / `getExecutedQueryCount`. Expected ceilings after this story, to be re-measured and written in the test with the reason: first OWN call **9** (unchanged: the second settings read goes, the discovered write comes), the event-card selection **12** (unchanged), a `personalized: false` first call **6** (was 5: the access read and the discovered write, no longer behind the first-call-only check), an `ids` call **5** (was 4), signed out **3** (unchanged). The batch itself is measured in its own test (about a dozen statements; the number is written in the test, with the list). If a measured number is above its ceiling the dev lowers the work, not the assertion; if it is only the new write, the ceiling is raised with the reason in the comment, as Story 15.5 did.
15. **Ratchets and logs (AD-69 rules 4 and 5).** A new source-scan test `lib/discovery/next-discovery-batch.ratchet.test.ts`, in the style of `user-bucket.ratchet.test.ts` (comments stripped, a negative control for each rule), pins: `next-discovery-batch.ts` writes no table (`INSERT INTO`, `UPDATE`, `DELETE FROM`, `.insert(`, `.update(`, `.delete(`), never calls `writeUserBucket`, `markDiscoveryInputsChanged` or `lockUserDiscoveryState`, calls `claimOnDemandBuild` with `exemption: 'NONE'`, never reads `process.env`, has no `Promise.all`; the resolver `Mutation.nextDiscoveryBatch` calls `requireAuth` and `nextDiscoveryBatch` and runs no raw statement; `record-discovery-read.ts` writes `discovered_ids` and never names `inputs_changed_at`, `discovery_buckets` or `on_demand_`. The existing `user-bucket.ratchet.test.ts` (state writers: `record-discovery-read.ts` is already on its list), the auth, switch and read-pipeline ratchets stay green with no edit. Logs: one line `discovery_next_batch` per call after the access check (`outcome`: `OK`, `EMPTY`, `REFUSED`, `FAILED`; `list`; counts `candidates` and `returned`; `durationMs` and the parts), with no id, coordinate or category. The time of one batch on the local 3,000-event catalogue is measured by one added step of `apps/backend/scripts/measure-discovery-build.ts` and written in the Completion Notes (no gate: AD-69 rule 4 names reads and builds).
16. **No migration; GraphQL addition only; generated types; docs; legal check.** No change in `packages/database` (migration 0114 holds `discovered_ids` and its CHECKs; contracts 1: "A story that thinks it does stops and asks"), nothing under `packages/domain`, no change to `Query.events`. Run `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` (never merged by hand: on a conflict take either side and run codegen again). **No new `.graphql` document in `apps/web`.** `codegen-consistency.test.ts` and `schema-consistency.test.ts` are green. `docs/infrastructure/2-backend.md` gets a section "Next batch and the discovered record (Story 15.9)"; `architecture-diagram.md` and `high-level-overview.md` are **not** changed (no service, queue, Lambda, schedule, database, hosting provider or library is added): say so in the Completion Notes. `deferred-work.md` gets the lines of "Deferred items" below and a line that records the two entries this story closes. Legal documents (`CLAUDE.md` section 8): the column exists since Story 15.2, the record is written only with the server switch on (off by default, on only after the counsel review) and the owner-approved privacy text for personalization is Story 15.10's, so the expected result is **`Legal docs: no change`** with that reason in the Completion Notes; the dev checks the triggers against the real diff and, if one applies (for example a recorded value that leaves the server), updates the four files instead.

### Web part (batch `s-C17-web`, started after the API pull request is merged and deployed)

17. **The trigger (epic AC 2; AD-66 rule 8; contracts 4.2).** On the default Discovery list and its time filter only (`useDiscoveryListMode().isDiscoveryList` of Story 15.7), for a signed-in user while `personalizationAvailable` is true and personalization is on, when **about 20 bucket cards remain** (`entries.length - requestedCount` of the pinned list is 20 or less) and the continuation has not started, the page calls `nextDiscoveryBatch(list, timezone, excludeIds, latitude, longitude)` **once** for that crossing. `excludeIds` is the pinned `entries` ids (at most 1,000, contracts 4.2; more than that is cut at the end before sending); the location only when already granted (as Story 15.7); the list is the one shown.
18. **At most twice per visit; refused, empty or failed are alike (contracts section 3, 4.2).** `nextBatchCalls` of the pinned list (0 to 2) counts every call, whatever the answer; at 2 no call is made. A refused, empty, failed or unavailable answer (`[]`, a network error, a `FORBIDDEN`-like failure) appends nothing, shows **no toast and no error**, is not retried in this visit, and the list continues in date order (the continuation starts with `excludeIds` frozen as in contracts 4.2). A batch answer is appended with `appendBatch(list, ids)` (the entries are cut at 1,000; a cut event comes back in the date continuation), with source `OWN` for those entries (contracts 4.2: "`OWN` for a batch"). Nothing already shown moves; nothing repeats (the ids are not in `excludeIds`).
19. **Cards of a batch are fetched like any bucket cards.** They are loaded in slices of 10 by `ids` calls of `Query.discovery` (with `limit` always sent, contracts 4.1), which is the moment the server records them as discovered (AC 9); the client sends no seen list and keeps none (AD-66 rule 7). A batch costs nothing on the cards' keys: they sit under `['discovery', { viewer, list, day, timezone }]`.
20. **Loader category.** **Non-Blocking:** no overlay, no skeleton, no spinner of its own; the existing infinite-scroll spinner is the only sign. State: the mutation is **Server State** (React Query mutation, no cached query holds a batch), the appended ids and `nextBatchCalls` are **Client Global State** (the zustand store `src/lib/state/discovery-list-store.ts`, in memory only), **URL State:** none (no id in any URL).
21. **Analytics, locale and privacy.** **No PostHog event** is added (AD-69 rule 3 lists none); impressions of batch cards carry `source: OWN` through `selectCardContext` as Story 15.7 built it; no id in any analytics property, URL or log. **No new locale key** (the feature has no text: AD-6 needs no `en.json`/`id.json` entry); the dev confirms this at the web batch and, if a text appears, lists its keys in both languages.
22. **Tests and states.** Store tests (`appendBatch` cuts at 1,000; `nextBatchCalls` stops at 2; a refused answer still counts), a hook test with `msw` (the call is sent once per crossing with `excludeIds` of the entries only; empty and failed answers change nothing and show nothing; a signed-out user, a search or filter list, the switch off and personalization off send nothing), and the Playwright flow of the Discovery page skipped when the auth storage state is unset, like the other Epic 15 specs.

## Tasks / Subtasks

### API part (batch `s-C17-api`)

- [x] Task 1: Start state (AC: #13, #16)
  - [x] 1.1 `git fetch origin master`; merge `origin/master` (merge, never rebase). Read again each file listed under "Current code state" before editing it.
  - [x] 1.2 Read `discovery-shared-contracts.md` sections 2.3 to 2.6, 3, 4.2 and 4.5 and the `deferred-work.md` entries that name this story (listed under "Previous story intelligence").
- [x] Task 2: One access check per read, the `ids` label (AC: #12, #13)
  - [x] 2.1 `lib/discovery/read-pipeline.ts`: a lazy, once-per-call `personalizationOn()` over `isPersonalizationOnFor`; `resolveStoredBucket` and the `ids` label use it; `DiscoveryPage.personalizationOn`; nothing else in the file changes.
- [x] Task 3: The discovered record (AC: #9, #10, #13)
  - [x] 3.1 `lib/discovery/record-discovery-read.ts`: the required `personalizationOn` argument; the open-days part as it is (first calls only); the new discovered upsert for every call kind with returned cards (distinct, oldest first, moved to the newest end when repeated, newest 2,000, one statement); each part in its own `try`.
  - [x] 3.2 `schema/resolvers.ts`: add `personalizationOn: page.personalizationOn` to the one `recordDiscoveryRead` call in `Query.discovery`.
- [x] Task 4: The batch function (AC: #2 to #8)
  - [x] 4.1 `lib/discovery/next-discovery-batch.ts` with the order of statements of AC 2, `setBatchCandidatesLoaderForTest`, and the log line; `lib/discovery/index.ts`: append `export { nextDiscoveryBatch, setBatchCandidatesLoaderForTest } from './next-discovery-batch.js';` at the end of the file (contracts 5).
- [x] Task 5: The schema and the resolver (AC: #1)
  - [x] 5.1 `schema/discovery.graphql`: `nextDiscoveryBatch` under a new `extend type Mutation` block with a comment naming the story, AD-66 rule 8 and the empty-answer rule.
  - [x] 5.2 `schema/resolvers.ts`: `Mutation.nextDiscoveryBatch` after `setNotInterested` (`requireAuth` first, the checks, lower-case and de-duplicate, call the function with `resolveRequestNow(context)`); add the import to the existing `lib/discovery` import list. No other edit of this file besides 3.2.
- [x] Task 6: Generated types (AC: #16)
  - [x] 6.1 `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit the two generated files; no `.graphql` document in `apps/web`.
- [x] Task 7: Tests (AC: #1 to #15), see "Testing Requirements"
  - [x] 7.1 `schema/next-discovery-batch.test.ts` (the Yoga harness of `discovery-refresh.test.ts`): the mutation, the budget, the content of the answer, nothing stored, the failure seam, the query count.
  - [x] 7.2 `lib/discovery/record-discovery-read.test.ts` and `schema/discovery.test.ts`: the discovered record (every call kind, the 2,000 trim, repeat to the end, not recorded cases), the `ids` label, the new ceilings, the end-to-end ranking proof of AC 11.
  - [x] 7.3 `lib/discovery/next-discovery-batch.ratchet.test.ts` with its negative controls (AC 15).
  - [x] 7.4 Clean up every row a test made (users, `user_settings` through `lib/test-support/user-settings-cleanup.ts`, buckets, state rows, events): the row-count ratchet fails the run otherwise.
- [x] Task 8: Docs, contracts text, measurement (AC: #13, #15, #16)
  - [x] 8.1 `docs/infrastructure/2-backend.md`: section "Next batch and the discovered record (Story 15.9)".
  - [x] 8.2 `discovery-shared-contracts.md` sections 2.3 and 2.6 (AC 13); `deferred-work.md` lines.
  - [x] 8.3 `apps/backend/scripts/measure-discovery-build.ts`: one added step that runs the batch once and prints its duration; record the figure in the Completion Notes.
- [x] Task 9: Verify (AC: all API)
  - [x] 9.1 `pnpm --filter backend test` (through the row-count ratchet), `tsc` and lint with `lint:invariants` of `apps/backend`, both codegens clean (no diff on a second run), `pnpm --filter web exec tsc --noEmit` (the generated file compiles; no web source change).

### Review Findings

Code review of the API part (commit `5e26b8d`, 2026-12-26; the 4 patches fixed in the follow-up round of the same day): 0 decision-needed, 4 patch, 0 defer, 11 dismissed. Patches left as action items for the author lane (decisions file: "Leave as action items").

- [x] [Review][Patch] A failed settings read now fails the whole list: `readDiscoveryPage` awaits `personalizationOn()` unguarded (the final `await` after `hydrate`, and the signed-in `ids` label). A continuation, `ids` or `personalized: false` call made no settings read before, so a settings error (pooler, timeout) could never fail it; AC 9 says a record problem never fails the list. Catch the error there, treat it as `false` (label `DATE`, nothing recorded), log the error name only, and add a test that makes the settings read throw. Note the cached promise: with `??=` a rejected promise is re-thrown by every later `await`, so catch inside the `personalizationOn` closure. [apps/backend/src/lib/discovery/read-pipeline.ts:208] — fixed 2026-12-26: the catch is inside the cached promise of `personalizationOn()`; log `discovery_personalization_check_failed` (error name only); test in `discovery-record.test.ts`.
- [x] [Review][Patch] No test that an empty answer spends the slot (AC 4, Testing Requirements "budget"): only the failing-loader, 29/31-minute and 6th/7th-call cases exist. Add the case where the load returns no candidates (or all are excluded) and `last_on_demand_build_at` and the daily count still moved. [apps/backend/src/schema/next-discovery-batch.test.ts] — fixed 2026-12-26: a test for the empty answer (loader returning nothing, and every candidate excluded).
- [x] [Review][Patch] Vacuous or mislabeled assertions: (a) the discovered-ranking test skips its ranking assertions when `ex.length > 1000` and `assert.ok(answer.length >= 5 || ex.length > 1000)` passes with no check, so assert `ex.length <= 1000` as a precondition instead; (b) the "discovered below undiscovered, except within 3 days or favorited" test checks only `indexOf(soon) >= 0 && indexOf(liked) >= 0` and never compares them with the undiscovered event, so the exemptions are not asserted; (c) the test titled "a first OWN call stays within 9 statements, an ids call within 5" measures only the `ids` call; (d) the signed-out call at the end of "every call kind records" has no assertion although it claims to write nothing. [apps/backend/src/schema/next-discovery-batch.test.ts:196, apps/backend/src/schema/discovery-record.test.ts:91] — fixed 2026-12-26: (a) precondition assert, exact-set assert; (b) exempt events compared with the demoted ones; (c) title now says it measures the `ids` call (the first OWN call, 9, is pinned in `discovery.test.ts`); (d) signed-out call asserts no state row is written.
- [x] [Review][Patch] Missing test cases of the story's own lists: AC 5 "the next first read says `stale: false`" after a batch; AC 7 the account cap and the religion and holiday caps as `buildBucket` gives them, and the calendar-added and opened exceptions; AC 11 "a second build keeps discovered events at the bottom" through the real read, record and rebuild chain. [apps/backend/src/schema/next-discovery-batch.test.ts, apps/backend/src/schema/discovery-record.test.ts] — fixed 2026-12-26: `stale: false` after a batch; account cap, religion and holiday cap, calendar-added and opened exceptions; second build through the real chain.

Dismissed (11): the legal documents (AC 16 and the decisions file give `Legal docs: no change` while the switch is off, the privacy text is Story 15.10's); the order of the `ids` label operands (the access check must run on every signed-in call by the owner's decision, and the answer is cached); a repeated id moving to the newest end, the empty batch spending a slot and the exclusion before ranking (owner decisions of 2026-12-26); UUID validation of returned ids (they come from the database); the exclusion after the candidate load (the loader has no limit); the winner of an excluded loser outside the window (the winner is then checked on its own conditions); retries without an idempotency key (the budget is the design); two non-atomic statements (owner decision); ratchet regex brittleness and the `location` 0/0 case (no consequence at a real call site); the changed contract text (AC 13, owner decision).

### Web part (batch `s-C17-web`; do not start in `s-C17-api`)

- [ ] Task 10: Start state of the web batch (AC: #17 to #22)
  - [ ] 10.1 Confirm the API pull request is merged and its `deploy-infrastructure` job is green; read the built Story 15.7 and Story 15.8 web code (`discovery-list-store.ts`, `useDiscoveryListMode`, the `getMySettings` document with `personalizationAvailable`, the infinite-scroll hook of the Discovery page) and re-read `frontend-ui.md` in full.
  - [ ] 10.2 Run Gate 2 against the built 15.7 code before coding (see "Architecture & UX Gate Findings").
- [ ] Task 11: Store and hook (AC: #17 to #20)
  - [ ] 11.1 `apps/web/src/features/discovery/next-discovery-batch.graphql` and a hook (React Query mutation; the threshold of about 20 remaining entries; once per crossing; `nextBatchCalls`); `appendBatch` and `nextBatchCalls` in `src/lib/state/discovery-list-store.ts` as in contracts 4.2.
- [ ] Task 12: Wire it into the list (AC: #17, #18, #19, #21)
  - [ ] 12.1 The Discovery page continues in date order when the batch is refused, empty, failed or used up; the sources of batch entries are `OWN`.
- [ ] Task 13: Tests and verify (AC: #22), see "Testing Requirements"; legal-trigger check against the web diff (`CLAUDE.md` section 8); `pnpm --filter web build`, `pnpm run test:a11y` (no new control, so no new case; run to prove nothing broke).

## Dev Notes

### Planned-changes block and read-before-edit list

- Epics 11 and 12 block of `project-context.md`: this story touches none of extraction, schedules, the list query (`Query.events`), the event card, registration, outbound links or geocoding. `Query.discovery` reuses the list query's date condition through `buildPipelineConditions`; it is not edited here.
- Read before editing (API batch): `apps/backend/src/lib/discovery/read-pipeline.ts` (in full), `record-discovery-read.ts` and its test, `build-user-bucket.ts` (`loadUserBuildInputs`, `buildUserLists`: the pattern of the batch), `rebuild-user-bucket.ts` (the claim, the loader seam, the log line), `user-discovery-state.ts` (`claimOnDemandBuild`), `load-candidates.ts`, `personalization-access.ts`, `discovery-request.ts`, `refresh-discovery-bucket.ts`, `index.ts`, `schema/discovery.graphql`, `schema/resolvers.ts` (the `discovery` resolver around line 4453, `refreshDiscoveryBucket` and `setNotInterested` around line 1543, the constants at lines 110 to 112), `schema/discovery-refresh.test.ts` and `schema/discovery.test.ts` (the harnesses and the query-count test), `lib/test-support/discovery-fixtures.ts`, `packages/domain/src/discovery/build-bucket.ts`, `signals.ts` and `config.ts` (read only).

### Current code state, what this story changes, what must be preserved

- **`lib/discovery/read-pipeline.ts`.** `readDiscoveryPage` runs the one pipeline. `resolveStoredBucket` returns `null` for `personalized: false`, serves the anonymous bucket to a signed-out caller, returns `null` when the switch is off, then calls `readDiscoverySettings` and `readOwnBucket`. The `ids` branch labels a signed-in call `OWN` when `personalized` is not false and the **switch** is on (it never reads the user's setting: the open deferred-work entry). `DiscoveryPage` is `{ items, hasMore, totalCount, discovery }`. **This story changes:** the lazy once-per-call `personalizationOn()`, `resolveStoredBucket` using it, the `ids` label, and `DiscoveryPage.personalizationOn`. **Preserve:** the step order, `buildPipelineConditions`, `survivingIds`, the date page, the fallback to `DATE` when no stored id survives, the `stale` flag, the anonymous reorder, the `discovery_read` log line. Contracts 2.3 gives the file to nobody else in wave 3.
- **`lib/discovery/record-discovery-read.ts`.** Today: returns unless `callKind === 'first'`; reads the setting through `isPersonalizationOnFor`; one open-days upsert with a `WHERE NOT (day = ANY(open_days))` guard; a `catch` that logs `discovery_record_read_failed` with the error name. `returnedIds` is accepted and unused. **This story changes:** the argument `personalizationOn`, the second part (discovered), the `catch` per part. **Preserve:** the open-days SQL and its rules (7-day window, once a day, `last_opened_at` written only with a new day).
- **`schema/resolvers.ts`, `Query.discovery`.** After `readDiscoveryPage`, a signed-in caller gets one awaited `recordDiscoveryRead({ userId, now, timezone, callKind, returnedIds: page.items.map(...) })`. **This story adds one property** (`personalizationOn`) to that call and the new mutation; **preserve** every other resolver; `resolvers.ts` is C17's alone in wave 3 (contracts 5), C18 does not edit it. `refreshDiscoveryBucket` shows the order auth, `assertViewerInputs`, `lookupViewerTimezone`, the function; `setNotInterested` (Story 15.8) is the other new-mutation pattern.
- **`lib/discovery/build-user-bucket.ts` (read only).** `loadUserBuildInputs` returns `signals`, `notInterested` (resolved to winners), `discoveredIds` (resolved to winners; an id with no live winner is dropped), `openedIds`, `areas`; `buildUserLists` drops Not interested candidates, calls `buildBucket` (mode `USER`), reads the previous lists, `accumulateBucket`. The batch reuses the first function and `buildBucket` but **not** `buildUserLists` (no previous list, no accumulation, one list).
- **`lib/discovery/user-discovery-state.ts` (read only).** `claimOnDemandBuild` is one atomic statement: the Asia/Jakarta day count below 6 and the last claim 30 minutes ago or more (`exemption: 'ALLOWED'` may skip the 30 minutes for a day change or changed inputs; `'NONE'` never). It writes `last_on_demand_build_at`, `on_demand_day`, `on_demand_count`, `updated_at`; `isStale` and `isRowStale` do not read `last_on_demand_build_at`, so a claim never makes a row stale.
- **`lib/discovery/load-candidates.ts` (read only).** `loadDiscoveryCandidates({ userId, now, timezone, list })` is one statement with the pipeline's conditions; `ANYTIME` is the 60-day window, the other lists use their own date condition; no row cap (a deferred entry of C14). `DiscoveryCandidateRow` has the fields of `DiscoveryCandidate`.
- **`packages/domain/src/discovery` (read only).** `buildBucket` returns three lists of at most `maxNewIdsPerList` (200) ids, places discovered (demoted) ids after undiscovered ones (`selectDemotedIds`, exceptions of FR152), applies the caps. `DEFAULT_DISCOVERY_CONFIG` holds 200 and 600.
- **`packages/database/schema.ts`, `userDiscoveryState`.** `discovered_ids uuid[] not null default '{}'` with `CHECK (cardinality(discovered_ids) <= 2000)`, RLS on (migration 0114). **Not edited.**
- **Web (for the web batch).** The pinned store, `useDiscoveryListMode` and the Discovery page are Story 15.7's and do not exist yet; the web batch reads them first.

### Contract details the epic leaves open (decided here from AD-64, AD-65, AD-66, contracts 2.3 to 2.6 and 4.5; the decider checks them in the gate)

- **Which ids are "discovered":** the ids of `page.items` (the cards returned), not `discovery.ids` (FR152: "neither does the list of ids that comes with the first answer"). Merge winners, as the cards are.
- **A repeated id moves to the newest end** of `discovered_ids`, so the 2,000 kept are the ones shown last. (The epic says "newest 2,000"; with "first seen" the cap could drop an id the user saw today. The cost is one `max(ordinality)` in the statement.)
- **Two statements, not one,** in `recordDiscoveryRead`: the open-days SQL is proven and has its own guard; only first calls run it; the discovered write runs on every call kind. A first OWN call stays at 9 statements because the duplicate settings read goes.
- **Exclusion before ranking, winners through `survivingIds`:** the pinned ids are the ones the server gave (winners), but a merge during the visit can make a pinned id a loser; `survivingIds(excludeIds, conditions)` returns the winners of the excluded ids that can still show, so the winner is not offered a second time. `survivingIds` is exported and `read-pipeline.ts` gets no extra export.
- **One list is built, not three:** only the requested list's candidates are loaded and ranked (the other two slots are `[]`), which keeps the batch well under the build's cost.
- **The slot is spent by an empty answer too,** as for a build that fails; a batch is a build the user waits for in FR151's words ("next batches and rebuilds the user waits for included").
- **The answer is ranked, not stored, and carries no `generatedAt`, `source` or `stale`:** the client appends ids (`source: OWN`, contracts 4.2) and the stored bucket is judged stale only by the rules of AD-66 rule 1.
- **`personalizationOn` means switch on and the user's setting on, nothing else:** a `personalized: false` call has it true and is recorded (contracts 2.6, AD-66 rule 7), while its `ids` label is `DATE`.
- **The browser location** of the batch is used for that call's ranking only, never stored, never logged (as the build).

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run; the report lists **no prerequisite story for 15.9**, and its wave 3 note (C17 and C18 share `resolvers.ts` and `lib/discovery`; C18 does not edit `resolvers.ts`) is followed: this story edits `read-pipeline.ts` and `record-discovery-read.ts`, which C18 only imports.
- **Lightweight guard (is anything here outside the sweep?):** no external service, queue, Lambda, schedule, library, table, column, migration or infrastructure is added. The batch runs inside the API Lambda on the one `db` connection, within the existing on-demand budget (6 per user per day, so AWS use stays inside the free quota the epic names). The three-queue and AI Gateway rule is not touched (no extraction or subscription logic). Points that go beyond the epic's wording and are recorded above: the ranked-after-exclusion order, `survivingIds` for the excluded winners, the repeated id moving to the end, two statements in the record, and the contract text edit that the owner ordered. **Result: no gap found.**
- **Gate 2 (UI complexity and reusability):** for the **API part** not applicable (no UI, no component, no hook, no locale key). For the **web part** it was assessed in this session without a subagent call, on purpose: the UI scope is a threshold effect, one mutation hook and two actions on the store of Story 15.7, which does not exist yet, so a persona subagent would judge a store that is only specified. No component is added; the reusable mechanism, if any, is the scroll threshold, which stays in `apps/web` because it holds React Query and zustand state (state-management isolation). **Task 10.2 runs Gate 2 with the persona subagent against the built Story 15.7 before the web batch writes code**, with `DESIGN.md` and the relevant `EXPERIENCE.md` excerpt in the prompt. If it finds a split, the web batch stops and reports; this story added no `sprint-status.yaml` or `epics.md` entry.
- **Infrastructure shard check** (`docs/infrastructure/2-backend.md`): no queue or Lambda change; memory and timeout of the API Lambda are unchanged; the batch is bounded by the budget.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **no mismatch, no migration.** `user_discovery_state.discovered_ids` is `uuid[] NOT NULL DEFAULT '{}'` with `CHECK (cardinality(discovered_ids) <= 2000)` (migration 0114). The mutation's `excludeIds: [ID!]` are strings checked with `UUID_PATTERN` (at most 1,000), lower-cased, and cast with `string_to_array(csv, ',')::uuid[]` (the pooler runs `prepare: false`; the ids contain no comma); the return `[ID!]!` is `string[]`; `list` is the existing enum `DiscoveryList` (`DiscoveryListName`).
- Impacted contracts and the alignment to keep:
  - `discovered_ids`: distinct, no NULL, at most 2,000, oldest first; the writer trims and de-duplicates in the same statement (deferred-work "Stories 15.5 and 15.9"; the CHECK rejects, it does not trim). The reader `loadUserBuildInputs` selects `to_json(discovered_ids)` and resolves the ids to winners; an array that held a NULL would break `ids.join(',')`.
  - `DiscoveryPage.personalizationOn: boolean` and `recordDiscoveryRead({ personalizationOn })` are internal TypeScript types; the GraphQL `EventConnection` is unchanged.
  - `now` comes from `resolveRequestNow(context)`; the written time columns are `updated_at` (and `created_at` on insert) from that `now`, never `now()` in SQL, so a test pins them (testing.md "Time in Tests").
- Required DB migration changes: **No changes required.**
- Required TypeScript changes: the new function and its export; the resolver; both generated files; `DiscoveryPage` and the `recordDiscoveryRead` argument. Nothing under `packages/domain` or `packages/shared-types`.
- Backward compatibility and rollout: additive. The API is deployed before the web (AD-69 rule 5): no web code calls the mutation until the web batch. With the switch off (the default) nothing is recorded and the batch answers `[]`. Rows already holding `discovered_ids` (tests only, today) are read as before.
- Verification checks: the tests below on the real test database; both codegens clean; `codegen-consistency.test.ts` and `schema-consistency.test.ts` green.

### State management and async loaders

- State management: **API part: none.** Web part: see AC 20 (Server State for the mutation; Client Global State for the appended ids and `nextBatchCalls` in the zustand store, in memory only; URL State none).
- Async process: the batch is **Non-Blocking** (no overlay, no skeleton; the existing infinite-scroll spinner only). It is not a critical mutation.

### Package boundaries

API part: `apps/backend` only (and the generated types file of `apps/web`). zod only in `apps/web`, AJV only in `apps/backend`: no schema library is added. `firebase-admin` is not touched. `packages/domain` and `packages/database` are not edited: the ranking already lives in `@festgrid/domain/discovery` (Story 15.1) and the batch is its caller; the DB-coupled function (`nextDiscoveryBatch`) stays in `apps/backend/src/lib/discovery`, not in `packages/domain`. No reusable UI component, so nothing in `packages/ui`; no cloud or external service, so `SETUP_WALKTHROUGH.md` is not touched. Web part: React Query, zustand and the hook stay in `apps/web`.

### Previous story intelligence

- **Story 15.5 (done):** the pattern of everything here: `rebuildUserBucket` (claim, loader seam `setUserCandidatesLoaderForTest`, one log line, error name only, `FAILED` never throws), `claimOnDemandBuild`, `loadUserBuildInputs`, the Yoga test harness with a pinned `context.now` (`FIXTURE_NOW`), `DiscoveryFixtures`, the query-count test and its ceilings (6 to 9, 9 to 12 raised for the record), the row-count ratchet and `user-settings-cleanup.ts`. One connection per Lambda: never four statements in flight.
- **Story 15.8 (in progress, API part built on this branch):** the new `extend type Mutation` block at the end of `discovery.graphql`, the resolver after `refreshDiscoveryBucket`, the `index.ts` export line appended, `not-interested.ratchet.test.ts` (a model for the new ratchet), and `resolvers.ts`/`index.ts` already edited on this branch (read them again after the merge). A mark never touches `user_discovery_state`.
- **Story 15.4 (done):** one pipeline; a stored row whose ids all drop out serves `DATE` and keeps `stale`; `discovery.test.ts` holds the harness, the label tests for `ids`, and the query-count test that this story edits.
- **Story 15.6 (done):** the signed-out `ids` label (`ANONYMOUS`); `anonymous-discovery.test.ts` pins the signed-out counts.
- **Story 15.1 (done):** `selectDemotedIds` and the FR152 exceptions are in `@festgrid/domain/discovery`; nothing to add.
- **Deferred items that name this story, and what is done with each** (`deferred-work.md`):
  - "Stories 15.5 and 15.9: the array CHECKs ... reject an over-long write (23514) instead of trimming ... Writers must de-duplicate and trim in the same statement": **done here** (AC 9).
  - "Stories 15.5 and 15.9: `ids.join(',')` into `::uuid[]` fails on a NULL element ... a writer must never store one. The cap 600 lives in the migration CHECKs, `DISCOVERY_STORED_LIST_MAX` and the `.slice`, with no test that ties them together": the NULL part **done here** (AC 9); the cap-tie test is a bucket concern (600), **not** this story's: it stays open.
  - "Stories 15.5, 15.9 and 15.11: `on_demand_count` ... only constrained to `>= 0`": this story only calls `claimOnDemandBuild`, which already restarts the count on a new day; nothing to change.
  - "`recordDiscoveryRead` repeats the user-settings read of the same request ... fold into the settings read in Story 15.9": **done here** (AC 13, owner decision 2026-12-26).
  - "Stories 15.7, 15.12: a call with `ids` answers `source: OWN` for any signed-in caller with the switch on ... without reading `personalizationEnabled`": **settled here** (AC 12; decisions file and contracts 2.3). The signed-out half of the entry was closed by Story 15.6.
  - "Build inputs ... and the three candidate loads have no cap" and "`events.created_at` has no index": measure-on-production items of Story 15.5; the batch adds one more candidate load of one list; recorded again in "Deferred items".

### Git intelligence

Latest commits on this branch: `2003f07`, `300538b`, `a7281f4`, `6e890ee` (Story 15.8 API part: `setNotInterested`, one writer, tests, docs), `d9e1d69` (the 15.8 early checkpoint). The discovery folder was built by Stories 15.3 to 15.6, 15.8 and 15.11 on 2026-12-24 to 2026-12-26 and reviewed several times. Commit style: `feat(discovery): Story 15.9, <short description>`; fixes `fix(15.9): ...`; pipeline commits `pipeline(s-C17-api): ...`.

### Latest technical information

No new library or version. The transaction pooler runs `prepare: false`: a raw statement passes every id as one text parameter and casts it (`string_to_array(${csv}, ',')::uuid[]`), with the user id as `::uuid`. For the discovered statement, `unnest(existing || incoming) WITH ORDINALITY` with `max(ordinality)` per id, ordered by it, limited to 2,000 and re-ordered ascending gives "distinct, oldest first, repeat moves to the end, newest 2,000" in one `INSERT ... ON CONFLICT (user_id) DO UPDATE`; the incoming ids are de-duplicated in code too (the insert branch has no `existing`). `ON CONFLICT DO UPDATE` always writes a new row version; that is intended here (the value changes on every call with a card). Web (for the web batch): the zustand and React Query versions are the ones pinned in `apps/web/package.json`.

### Web notes (for batch `s-C17-web`)

- The shared contracts own the names: `appendBatch(list, ids)` and `nextBatchCalls` (0 to 2) on the pinned list, `entries` cut at 1,000, `excludeIds` is `entries` only and frozen when the continuation starts, `hasMore` comes from continuation answers only (contracts 4.2).
- "About 20 remain" is read from the pinned list (`entries.length - requestedCount`), not from the DOM, so the call does not depend on the scroll position; the value 20 is one constant in the hook, an untested start value (PRD says "about 20").
- If Story 15.7 is not built, the web batch must not start.

### Project Structure Notes

- API batch, new: `apps/backend/src/lib/discovery/next-discovery-batch.ts`, `next-discovery-batch.ratchet.test.ts`, `apps/backend/src/schema/next-discovery-batch.test.ts`. Modified: `lib/discovery/read-pipeline.ts`, `lib/discovery/record-discovery-read.ts` (and its test), `lib/discovery/index.ts`, `schema/discovery.graphql`, `schema/resolvers.ts`, `schema/discovery.test.ts`, `apps/backend/scripts/measure-discovery-build.ts`, `docs/infrastructure/2-backend.md`, `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (sections 2.3 and 2.6), `_bmad-output/implementation-artifacts/deferred-work.md`, the two generated files.
- Web batch, new: `apps/web/src/features/discovery/next-discovery-batch.graphql`, a hook beside it, its tests. Modified: `apps/web/src/lib/state/discovery-list-store.ts` (Story 15.7's file) and the Discovery page's list component.
- Conflicts or variances: the epic says "the next batch of up to 200 ... at most twice per visit, inside the 30-minute and daily limits" and the spine says the same; the **consequence** (the second batch is refused within 30 minutes) is recorded in AC 4 and the deferred items, not changed. The contracts text "the resolver line does not change" is changed by the owner's decision of 2026-12-26 (AC 13). The persistent rule that an event collection goes through the AD-1 DSL is not touched: the mutation returns ids, not an event collection, and `Query.discovery` stays the documented exception of AD-65 rule 1.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.9"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rules 1, 2, 5, 6, 8 and 9; AD-65 rules 1 to 3 and 7; AD-66 rules 1, 2, 6, 7 and 8; AD-67 rule 7; AD-69 rules 1, 4 and 5]
- [Source: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 1, 2.3 to 2.6, 3, 4.2, 4.5, 5, 6.3]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`]
- [Source: PRD `prd.md`, 3.21 "The Bucket" (FR148), "Refresh" (FR151), "Discovered and Not Interested" (FR152), "Controls and Data" (FR153)]
- [Source: `_bmad-output/implementation-artifacts/15-4-read-discovery-through-the-discovery-query.md`, `15-5-build-and-refresh-a-personal-bucket-within-limits.md`, `15-8-dismiss-events-with-not-interested.md`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` (the entries listed under "Previous story intelligence")]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md`, sections "For every story in this batch", "Shared references", "Story 15.9", including the relayed answer of 2026-12-26 (fold the settings read by passing the result)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, the auth ratchet and `requireAuth` first, no id in a log, the row-count ratchet, time in tests); for the web batch also `frontend-ui.md` (read in full at its start)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64 to AD-69 (AD-1/AD-2: no event collection query is added; AD-3: no schema change; AD-5: no analytics event; AD-6: no locale key; AD-7: the user id from the context only, `requireAuth` on the mutation)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`
- [x] `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (file owners, signatures, merge notes)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/lib/discovery/next-discovery-batch.ts` (new): `nextDiscoveryBatch({ userId, list, now, requestedTimezone, excludeIds, location })`, `setBatchCandidatesLoaderForTest`, the log line.
- `apps/backend/src/lib/discovery/read-pipeline.ts`: the once-per-call access check, `DiscoveryPage.personalizationOn`, the signed-in `ids` label.
- `apps/backend/src/lib/discovery/record-discovery-read.ts`: `personalizationOn` argument, the discovered upsert, a `try` per part.
- `apps/backend/src/lib/discovery/index.ts`: one export line appended.
- `apps/backend/src/schema/discovery.graphql`: the mutation (a new `extend type Mutation` block at the end).
- `apps/backend/src/schema/resolvers.ts`: import, `Mutation.nextDiscoveryBatch` (after `setNotInterested`), `personalizationOn: page.personalizationOn` in the one `recordDiscoveryRead` call.
- Tests: `schema/next-discovery-batch.test.ts` (new), `lib/discovery/next-discovery-batch.ratchet.test.ts` (new), `lib/discovery/record-discovery-read.test.ts`, `schema/discovery.test.ts` (edited).
- `apps/backend/scripts/measure-discovery-build.ts`: one added step.
- `docs/infrastructure/2-backend.md`, `discovery-shared-contracts.md` (2.3, 2.6), `_bmad-output/implementation-artifacts/deferred-work.md`.
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (regenerated).
- Not edited, on purpose: `build-user-bucket.ts`, `rebuild-user-bucket.ts`, `read-own-bucket.ts`, `user-discovery-state.ts`, `load-candidates.ts` (contracts section 5), `packages/database`, `packages/domain`, `Query.events`.
- Web batch: see "Project Structure Notes".

### Rule Mapping

- AD-66 rule 8 (next batch: up to 200 further ids ranked by `buildBucket`, excluding the pinned ones, returned and not stored, at most 2 per visit, under the limits of rule 6, empty when refused) -> AC 1 to 8, AC 17, AC 18.
- AD-66 rule 6 and FR151 (one budget for the inline build, the mutation and the batches; 30 minutes and 6 per day; `NONE`) -> AC 4.
- AD-66 rule 7, AD-64 rule 6 and FR152 (the discovered record: newest 2,000, returned cards only, `Query.events` not counted, only reset clears it) -> AC 9, AC 11.
- AD-64 rule 1 (every read and the batch drop the caller's marks; the pipeline) and AD-65 rule 3 (continuation after the bucket) -> AC 2, AC 7.
- AD-69 rule 1 and contracts 4.5 (switch off or setting off: no build, empty answer; `DATE`) -> AC 3, AC 12.
- AD-69 rules 4 and 5 (durations measured, ratchets) -> AC 14, AC 15.
- Contracts 2.3 and 2.6 and the owner's decisions of 2026-12-26 (the `ids` label, the fold) -> AC 12, AC 13.
- AD-7 / security.md "Every GraphQL Query/Mutation must authorize up front" -> AC 1, AC 15.
- backend-database.md "One connection per Lambda" -> AC 2, AC 14. testing.md "Backend Tests Must Not Leave Rows", "Time in Tests" -> Task 7.4, Testing Requirements.
- Persistent rules: reusable UI in `packages/ui` (none); reusable pure logic in `packages/domain` (none added: the ranking exists); no cloud or external service (no `SETUP_WALKTHROUGH.md` change); schema change: none (no Drizzle-kit migration); analytics: none (AC 21); i18n: no key (AC 21); state categorized and loader categorized (above).

### Verification Plan

- `pnpm --filter backend test` (the whole suite through the row-count ratchet), including the new `next-discovery-batch.test.ts` and `next-discovery-batch.ratchet.test.ts`; `discovery.test.ts`, `discovery-refresh.test.ts`, `anonymous-discovery.test.ts`, `not-interested.test.ts`, the auth, switch and read-pipeline ratchets, `row-level-security.test.ts`, `codegen-consistency.test.ts` and `schema-consistency.test.ts` stay green (the first only with the new ceilings and `ids` label cases).
- `pnpm --filter backend exec tsc --noEmit`, `pnpm --filter backend lint` (includes `lint:invariants`), `pnpm --filter backend codegen`, `pnpm --filter web codegen` clean (no diff after a second run), `pnpm --filter web exec tsc --noEmit`.
- Runtime check on the local database: read cards of a list through `Query.discovery` (the discovered record fills), call `nextDiscoveryBatch` with the pinned ids as `excludeIds` (a disjoint, ranked answer; the second call within 30 minutes is empty), rebuild, and read the list (the discovered cards are below the new ones); `measure-discovery-build.ts` prints the batch time.
- Web batch: `pnpm --filter web build`, the store and hook tests, `pnpm run test:a11y`, the Discovery page flow.

## Pre-Coding Approval Gate

- [x] Scope confirmation: the API batch builds AC 1 to 16 only; the web tasks stay unchecked; no web change except the regenerated types file; the edits of `read-pipeline.ts` are limited to AC 12 and AC 13.
- [x] Architecture and boundary confirmation: no migration, nothing in `packages/domain`; one new function in `lib/discovery`; the batch returns ids and stores nothing; the points beyond the epic wording (exclusion before ranking, `survivingIds` for the excluded winners, a repeated id moves to the end of `discovered_ids`, two statements in `recordDiscoveryRead`, the second batch refused within 30 minutes as the spine says) are accepted.
- [x] Testing plan confirmation: the Yoga harness on the real database, the budget at 29 and 31 minutes, the content of the answer, nothing stored, the failure seam, the discovered record and its 2,000 trim, the end-to-end ranking proof, the label cases, the query counts, the ratchet with negative controls, row-count cleanup.
- [x] Explicit human approval state: **approved by delegate: decider on 2026-12-26** (decisions file `s-C17-api.md#Story 15.9`; the owner confirmed the gate points the same day). Already decided by the owner and **not** to be asked again: the fold of the settings read by passing the result, and the contract text edit that goes with it (2026-12-26, relayed answer in the decisions file); the `ids` label `DATE` when personalization is off, with the access check on every call (contracts 2.3, named in the decisions file). Not decided by the owner, for the gate to confirm: the points listed under "Architecture and boundary confirmation".
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gates 1 and 3 from the swept readiness report (no prerequisite); Gate 2 for the web part is Task 10.2 (deferred to the web batch, with the reason above).

## Testing Requirements

- [x] Integration tests (`apps/backend/src/schema/next-discovery-batch.test.ts, the Yoga harness, real test database, far-future fixtures with a name prefix, `context.now` pinned):
  - mutation: signed out is `UNAUTHENTICATED`; more than 1,000 `excludeIds`, a malformed id, a bad zone, one coordinate alone, latitude 91 and longitude -181 are `BAD_USER_INPUT` **with zero statements**; upper-case ids are lower-cased and de-duplicated;
  - not available: the switch off (zero statements, `[]`, no slot spent) and the user's setting off (`[]`, no slot spent);
  - budget: a first call answers and spends a slot; a second at 29 minutes is `[]` and logs `REFUSED`; one at 31 minutes answers; the sixth call of an Asia/Jakarta day answers and the seventh is `[]`; a new day restarts; an inline build or refresh 10 minutes earlier makes the batch `[]` (the consequence of AC 4); an empty answer spends the slot;
  - content (AC 7): disjoint from `excludeIds` and their merge winners; no duplicate; none Not interested (also by a mark on a merge loser); none deleted, hidden or ended; `TODAY` and `NEXT_7_DAYS` inside their window; at most 200 with 250 fixtures, the next call (after the clock moves 31 minutes) returns events **beyond** the first 200 when the first 200 are excluded; discovered events after undiscovered ones except an event starting within 3 days and one the user favorited; a month-only event never first for "starting soon";
  - stored state (AC 5): `discovery_buckets` (the row, its `generated_at`, its ids) and `user_discovery_state` (every column except the four budget columns) are identical before and after; the stored row's `stale` is still `false` on the next first read;
  - failure (AC 6): the loader seam throws, the answer is `[]` with no GraphQL error, the slot stays spent, and the log line holds the error name only (no id);
  - unhappy path (testing.md DoD b): the validation errors, `UNAUTHENTICATED`, the refused slot, the failure seam;
  - queries (AC 14): the number of statements of one batch, counted and listed in the test; none of them in parallel.
- [x] Integration tests of the discovered record (`record-discovery-read.test.ts`, `schema/discovery.test.ts`): a first call, an `ids` call, a continuation and a `personalized: false` call each add their cards, in shown order; a repeated id moves to the end; 2,100 ids over several calls leave exactly the newest 2,000, distinct, oldest first, with no CHECK error; a call with no card writes nothing; `Query.events`, a signed-out call, the switch off and the user's setting off write nothing; `inputs_changed_at`, `open_days`, the on-demand columns and the bucket are unchanged by the discovered write; a failure of the open-days part (a forced error) does not skip the discovered part and the list is still served; the end-to-end proof of AC 11 (read, rebuild, order, with the FR152 exceptions).
- [x] Label and access tests (`schema/discovery.test.ts`): the signed-in `ids` label for personalization on, the user's setting off, the switch off and `personalized: false`; exactly one settings read per call (`getExecutedQueryCount` against the ceilings of AC 14).
- [x] Ratchet test with negative controls (AC 15); the existing ratchets and `row-level-security.test.ts` unchanged and green.
- [x] Unit test: none (no code in `packages/domain`).
- [x] E2E tests (the web batch's Playwright flow, store and hook tests stay open for `s-C17-web`): **none in the API batch** (no web change). Web batch: see AC 22.

## Deliverables Checklist

- [x] `next-discovery-batch.ts`, the resolver, the SDL and the export line (API batch)
- [x] The discovered record, the single access check, the `ids` label (API batch)
- [x] The tests and the ratchet of AC 1 to 15 (API batch)
- [x] Regenerated `resolvers-types.ts` and `graphql.ts`, committed (API batch)
- [x] `2-backend.md` section, the contracts text (2.3, 2.6), `deferred-work.md` lines, the measurement step (API batch)
- [ ] The threshold hook, the store actions `appendBatch` and `nextBatchCalls`, the wiring into the Discovery list and the web tests (web batch)

## Out of Scope

- The client batch calls, the pinned store, the Discovery page and everything else under `apps/web`: batch `s-C17-web` (AC 17 to 22) and Story 15.7. Pull-to-refresh, the flag and impressions: Story 15.7. "Not interested": Story 15.8. The personalization switch, `resetPersonalization` (which clears `discovered_ids` through a function of its own) and the Settings page: Story 15.10. The rebuild of frequent users and the merged list: Story 15.12.
- A change to the ranking, `DISCOVERY_ALGO_VERSION`, the demotion rules or `packages/domain/src/discovery`; an edit of `build-user-bucket.ts`, `read-own-bucket.ts`, `load-candidates.ts`, `Query.events` or any migration.
- A change to the budget (30 minutes, 6 per day), an exemption for batches, a separate budget for batches, or a server-side count of visits.
- Storing a batch, a `generatedAt` or `stale` on its answer, or making the stored bucket stale by a batch.
- Recording cards of `Query.events`, the ids list of a first answer, or anything for a signed-out visitor; a seen list sent by the client.
- A cap on `discovered_ids` other than the newest 2,000; a per-day or per-visit decay of the record.
- The tie test for the 600 cap (a bucket concern, still open in `deferred-work.md`).
- No gate found a blocking gap, so there is no prerequisite story key.

### Deferred items (the dev adds these lines to `deferred-work.md` under "Deferred from: Story 15.9")

- The second batch of a visit is refused in practice: AD-66 rule 6 puts batches under the 30-minute rule, and the inline build, a refresh or a first batch has just claimed a slot. Decide from production figures whether batches need their own interval or budget (`exemption`, or a separate counter).
- A read that finishes just before `resetPersonalization` (Story 15.10) can write its cards into `discovered_ids` just after the reset cleared it; at most 50 ids, no lock or `reset_at` comparison on the discovered write. Decide with 15.10 whether the write must compare `reset_at` with the read's `now`.
- `nextDiscoveryBatch` loads one more full candidate list and all build inputs (about a dozen statements) with no row cap, like the build; measure on production with the other 15.5 items.
- `recordDiscoveryRead` runs two statements on a first call (open days, discovered); one combined upsert would save one statement if the count matters.

## Definition of Done

- [ ] AC satisfaction: AC 1 to 16 in the API batch; AC 17 to 22 in the web batch (open, `s-C17-web`)
- [x] Required tests passing
- [x] Lint and type checks passing for touched packages
- [ ] Accessibility (web batch: the story adds no control, so no new case in the three suites under `packages/ui/src/a11y/`; `pnpm run test:a11y` is run to prove nothing broke)
- [x] Legal documents: `Legal docs: no change` (reason in AC 16) recorded in the Completion Notes of each batch, or the four files updated when a diff meets a trigger
- [x] A pull request that touches the generated files has merged `origin/master` first (merge, never rebase); the status after dev and after review is `in-progress` (decisions file)

## Completion Status

- [x] API part (AC 1 to 16, Tasks 1 to 9) implemented and verified in batch `s-C17-api`. Status stays `in-progress` after dev and after review (decisions file): the web part (AC 17 to 22, Tasks 10 to 13, batch `s-C17-web`) waits for the API pull request to merge and deploy, and for Story 15.7.

Ultimate context engine analysis completed - comprehensive developer guide created

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`): story creation 2026-12-26.

### Debug Log References

- A combined `node --test` run of several discovery test files runs them in parallel on one database and fails the `totalCount` and ceiling checks; run them with `--test-concurrency=1` (the repo runner does).
- `resolveTodayISO` never throws for a bad zone, so the failing-open-days test forces the first `db.execute` to reject instead.

### Completion Notes List

- API part (AC 1 to 16) built in batch `s-C17-api`; the web part (AC 17 to 22, Tasks 10 to 13) is left unchecked for `s-C17-web`. Status stays `in-progress` after dev (decisions file).
- `read-pipeline.ts`: a lazy once-per-call `personalizationOn()` over `isPersonalizationOnFor` serves `resolveStoredBucket`, the signed-in `ids` label (`OWN` only with switch and setting on and `personalized` not false, else `DATE`) and `DiscoveryPage.personalizationOn`. A continuation call now also makes the one access read (so the record knows the answer); the three older ceilings moved as AC 14 planned: `personalized: false` first call 6, `ids` 5; first OWN call 9 and the card selection 12 are unchanged and pass.
- `record-discovery-read.ts`: takes `personalizationOn`, two parts each in its own `try` (open days, first calls only, SQL unchanged; discovered, every call kind with cards). The discovered upsert is one statement: distinct, oldest first, repeat moves to the newest end, newest 2,000 kept, no NULL.
- `next-discovery-batch.ts`: statements in the order of AC 2 (access, timezone, claim `NONE`, candidates of the one list, `survivingIds` of the excluded, inputs, `buildBucket` with the excluded and Not interested removed before ranking). Measured at 10 statements for a user with no input ids (11 with winners). It returns `[]` for not available, refused, used up and failed; logs `discovery_next_batch`.
- `Mutation.nextDiscoveryBatch` added with `requireAuth` first; both codegens run, generated files committed; no `.graphql` document in `apps/web`.
- Tests: `next-discovery-batch.test.ts` (11 cases: auth, validation with zero statements, off states, budget 29/31 minutes and 6/7 per day, shared slot, content incl. beyond-200, merge winners and a mark on a loser, windows, discovered below undiscovered with the 3-day and favorite exceptions and a month-only event, nothing stored, failure seam, 10 statements), `discovery-record.test.ts` (label cases, every call kind, not-recorded cases, ids-call ceiling, end-to-end ranking of AC 11 through `refreshDiscoveryBucket`), `record-discovery-read.test.ts` (new record cases, the 2,100-id trim, a failing open-days part), `next-discovery-batch.ratchet.test.ts` with negative controls. `discovery.test.ts` ceilings and one assertion of `discovery-refresh.test.ts` (an ids call and a continuation now write `discovered_ids` but never the viewer day or a claim) adapted.
- Contract text: `discovery-shared-contracts.md` 2.3 (new row) and 2.6 (signature, resolver passes `personalizationOn`) updated as the owner decided on 2026-12-26. `docs/infrastructure/2-backend.md` has the new section; `deferred-work.md` has the "Deferred from: Story 15.9" lines and a line that records the two entries this story closes. `architecture-diagram.md` and `high-level-overview.md` are not changed: no service, queue, Lambda, schedule, database, hosting provider or library is added.
- Legal docs: no change. The column exists since Story 15.2, the record is written only with the server switch on (off by default) and the privacy text for personalization is Story 15.10's; no value leaves the server.
- Measured on the local 3,000-event catalogue (`measure-discovery-build.ts`): one next batch 113.6 ms (200 ids returned); the build 225.7 ms (no gate for the batch).
- Verification Plan run: `run-check` lint passes and build passes (unfiltered, exit 0); backend tests pass (the new and adapted suites run with `--test-concurrency=1` as the runner does). The full `pnpm test` shows only `apps/infrastructure` CDK failures: the same 2 tests fail on the untouched baseline (`provisions correct resources`, `the job engine wiring (Story 10.1a)`), so they are not from this story; a first full run showed 41 infrastructure failures under load that did not repeat when the package ran alone. The web `tsc --noEmit` of the regenerated types file is covered by the build.
- No code change in `build-user-bucket.ts`, `packages/domain` or `packages/database`; the end-to-end proof of AC 11 showed no gap.

- Follow-up round (2026-12-26), 4 review patches fixed:
  - ✅ Resolved review finding [Patch]: a failed settings read failed the whole list. `personalizationOn()` in `read-pipeline.ts` now catches inside the cached promise (answer `false`, error name logged as `discovery_personalization_check_failed`). Same class searched: the other callers of `isPersonalizationOnFor` are `nextDiscoveryBatch` (already inside its `try`, answers `[]`) and `refreshDiscoveryBucket` (not in this story's diff, not changed). Test that fails without the fix: `discovery-record.test.ts` "a failed settings read never fails the list" (ids, continuation and first call; confirmed red with the catch removed).
  - ✅ Resolved [Patch]: the empty answer spends the slot: new test in `next-discovery-batch.test.ts` (loader returns nothing; and every candidate excluded). It adds coverage for an already-correct behaviour, so no red-without-fix is possible (the fix is the test itself).
  - ✅ Resolved [Patch]: vacuous assertions fixed in the same pass for the whole class (assertions that could pass without checking): the ranking test asserts the precondition and the exact answered set; the exemptions are compared with the demoted events; the statement-count test is titled for what it measures; the signed-out call asserts no state row. Other instances found in the story's tests: none beyond these four.
  - ✅ Resolved [Patch]: missing cases added: `stale: false` after a batch, account cap and religion/holiday cap (checked on every window of 10 cards of the raw answer; the five events of one account would lead by date alone), calendar-added and opened exceptions, and a second build after 31 minutes. The test cases are new coverage of existing behaviour (no red-without-fix possible).
  - Observation for AC 11: the second build accumulates over the previous list (`accumulateBucket`, AD-65), so an event read after the first build (`c`) keeps the place the accumulation gives it; the events discovered before the first build stay below the undiscovered ones in both builds. This matches AC 11 ("a reset-free second build keeps them at the bottom"); no gap in `buildBucket`.
  - Tests of these files need `NODE_ENV=test` (the runner sets it) so `context.now` is honoured.
  - Docs: `2-backend.md` section and `discovery-shared-contracts.md` 2.3 row mention the caught settings error. Legal docs: no change (no new data, vendor or retention; reason as in AC 16).

### File List

- `apps/backend/src/lib/discovery/next-discovery-batch.ts` (new)
- `apps/backend/src/lib/discovery/next-discovery-batch.ratchet.test.ts` (new)
- `apps/backend/src/lib/discovery/read-pipeline.ts`
- `apps/backend/src/lib/discovery/record-discovery-read.ts`
- `apps/backend/src/lib/discovery/record-discovery-read.test.ts`
- `apps/backend/src/lib/discovery/index.ts`
- `apps/backend/src/schema/discovery.graphql`
- `apps/backend/src/schema/resolvers.ts`
- `apps/backend/src/schema/next-discovery-batch.test.ts` (new)
- `apps/backend/src/schema/discovery-record.test.ts` (new)
- `apps/backend/src/schema/discovery.test.ts`
- `apps/backend/src/schema/discovery-refresh.test.ts`
- `apps/backend/scripts/measure-discovery-build.ts`
- `apps/backend/src/generated/resolvers-types.ts`
- `apps/web/src/generated/graphql.ts`
- `docs/infrastructure/2-backend.md`
- `_bmad-output/planning-artifacts/discovery-shared-contracts.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`
- `_bmad-output/implementation-artifacts/15-9-move-discovered-events-down-and-add-the-next-batch.md`

### Change Log

- 2026-12-26: Story 15.9 created (ready-for-dev) in batch `s-C17-api`. The owner's relayed answer of 2026-12-26 (fold the settings read by passing the result) is applied in AC 13.
- 2026-12-26: API part of Story 15.9 implemented (batch `s-C17-api`): `nextDiscoveryBatch`, the discovered record inside `recordDiscoveryRead`, one access check per read and the signed-in `ids` label, tests, docs, contract text 2.3 and 2.6. Status stays `in-progress`; the web part waits for `s-C17-web`.
- 2026-12-26: Addressed code review findings - 4 items resolved: guarded settings read in `readDiscoveryPage`, and tests for the empty answer, the exemptions and caps, `stale: false` after a batch and the second build. Status stays `in-progress` (decisions file: status after dev and after review is `in-progress`; the web part waits for `s-C17-web`).
