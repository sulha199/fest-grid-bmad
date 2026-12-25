# Story 15.3: Record viewed events and show them on a History page

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.3
- Story key: `15-3-record-viewed-events-and-show-them-on-a-history-page`
- Status: in-progress (API batch `s-C15-api` built 2026-12-25; the web tasks W1 to W5 stay open for `s-C15-web`)
- Process tier: Full
- Slice: C15 (wave 2, lane A), **two pull requests**: batch `s-C15-api` (this one: the API part, built first) and batch `s-C15-web` (the web part, started only after the API pull request is merged and its `deploy-infrastructure` job is green; spine AD-69 rule 5). The story stays `in-progress` after the API batch (dev and review), because the web tasks stay unchecked until `s-C15-web`.
- Depends on: 15.2 (done: tables, `readDiscoverySettings`, the two `user_settings` columns, `idx_event_views_*` indexes), 15.4 (done: the shared list module `lib/events/event-list-conditions.ts` and `MERGE_CHAIN_DEPTH_CAP` and the pipeline in `lib/discovery/read-pipeline.ts`); UX (`ux-designs/ux-festgrid-2026-12-24/`, approved 2026-12-24). The web batch also waits for the web pull request of Story 12.6 (it edits the event page; the board does not check this).
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C15-api.md`, section "Story 15.3" (tracked source)
- Shared contracts: `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (pull request 468, 2026-12-25), sections 2.5, 2.7, 3, 4.3, 5 and 6.3. This story may add to a shape there; it may not rename, retype or duplicate one. When that file and the spine disagree, the spine wins. This file was aligned with it on 2026-12-25 (change request of the root session, not an owner approval).

## Story

As a signed-in user,
I want to see the events I opened,
so that I can find one again.

## Acceptance Criteria

Source: `epics.md`, "Story 15.3" (its four criteria are AC 1 to 4 and 9 to 12 below, split by half), AD-68 rules 1 to 4 and 8, AD-67 rules 6 and 7, AD-66 rule 1, AD-69 rule 5, PRD 3.22 (FR156). **Batch scope:** AC 1 to 8 are the API batch `s-C15-api`; AC 9 to 14 are the web batch `s-C15-web` and stay unchecked here. No web change in the API batch except the regenerated, committed GraphQL types file; no new `.graphql` document in `apps/web`.

### API part (batch `s-C15-api`)

1. **`recordEventView` at level 0.** `Mutation.recordEventView(eventId: ID!, level: Int!): Boolean!` requires auth (`requireAuth` as a top-level statement; the user id comes only from the context, AD-68 rule 1, AD-7). With `keep_view_history` on, level 0 stores **one row per (user, event)**: it inserts, or on a repeat opening sets `last_viewed_at` to the request's `now` and leaves `read_level` as it is (the level reached is kept, PRD FR156 "deleted 90 days after the event was last opened, with its read level"). It returns `true` when a row was written. An event id that does not exist or is soft-deleted writes nothing and returns `false`, with no error (no foreign-key error leaks).
2. **Levels 1 and 2.** Level 1 (5 seconds reached) and level 2 (10 seconds reached) only raise `read_level` (`GREATEST`) of an **existing** row and never touch `last_viewed_at`. If the row is gone (cleared, expired), nothing is written and the answer is `false`. A level outside `0..2` or a malformed `eventId` is `BAD_USER_INPUT`, checked before any database read. The client sends level 0 on open plus at most one further call (AD-68 rule 3); the server does not count calls (the one unique row bounds the data).
3. **Keep switch and signed-out.** With `keep_view_history` off (`readDiscoverySettings`, one `SELECT`, never creating a row; a user with no `user_settings` row reads true), `recordEventView` writes nothing and returns `false`. A signed-out caller gets `UNAUTHENTICATED` (the client sends nothing when signed out, AC 13). Recording **does not depend on the server switch** (AD-68 rule 9, AD-69 rule 1) and does not call `isDiscoveryPersonalizationOn`. A merged event is recorded under the id that was opened (AD-68 rule 5: merge moves no rows; reads resolve `merged_into_event_id`).
4. **History read.** `Query.events(history: true, historyCursor: String, limit)` (AD-68 rule 4; `history` is an explicit argument, not a DSL field; the SDL is `history: Boolean, historyCursor: String`, contracts section 3):
   - requires auth (`UNAUTHENTICATED` otherwise; `Query.events` stays declared in `OPTIONAL_AUTH_ROOT_FIELDS` because this branch calls `requireAuth`);
   - lists only `event_views` rows of the **last 90 days** by `last_viewed_at` against the request `now` (readers filter by age too, AD-67 rule 6);
   - keeps **ended events**; leaves out **deleted** events (`deleted_at` set), hidden ones, and **events the caller reported** (settled: `epics.md` Story 4.3c "Extend default event-visibility rules to exclude self-reported events from list views" and PRD 3.9.2 "The reporting user will immediately no longer see the event");
   - shows **a merged pair once**: every viewed id is resolved to its winner (chain, depth capped at `MERGE_CHAIN_DEPTH_CAP`), grouped by winner, shown at the **later** view; a winner that is deleted leaves the pair out. The chain walk is written in this story's own statement, because `read-pipeline.ts` is not edited by this story (contracts section 2.3: "anything else: nobody");
   - orders by `last_viewed_at DESC, event_id` (the id of the shown event, the unique tail), pages with `historyCursor`, **a string** of the form `<lastViewedAt>|<eventId>` that the client builds from the last item it holds (that item's `lastViewedAt` and `id`; it goes in the request variables, never in a URL), `limit` default as `Query.events` and at most 50 (above 50 is `BAD_USER_INPUT`), `hasMore` from a `limit + 1` read; no `offset`;
   - every item returns `lastViewedAt` (`Event.lastViewedAt: String`, ISO 8601 UTC, a plain value attached to the row, **not** a field resolver; `null` on every other query);
   - a Not interested mark does **not** hide a viewed event (history is the user's own record); `totalCount` is `0` (no count statement);
   - the rows are the same `Event` rows as the list (same select, schedules batch and highlight attach), so `EventCard` renders them as today.
5. **History argument rules.** `history: true` with any of `query`, `filter`, `expression`, `perDayLimit`, `includeSoftDeleted`, `includeMyArchived` or a non-zero `offset`, and a `historyCursor` without `history: true`, are `BAD_USER_INPUT`, checked before any database read. A malformed cursor (not exactly `<ISO 8601 UTC time>|<UUID>`) is `BAD_USER_INPUT`. `history` false or absent leaves `Query.events` exactly as it is: every existing `events-*.test.ts` passes unchanged and the SQL of the list does not change.
6. **The keep switch API field.** `UserSettings.keepViewHistory: Boolean!` and `UpdateUserSettingsInput.keepViewHistory: Boolean` through the existing `mySettings` and `updateUserSettings` (no new mutation). Default true, also with no row (the 15.2 column default and `DISCOVERY_SETTINGS_DEFAULTS`). Turning it off deletes nothing and records nothing new; deleting is the separate call of AC 7 (the web asks "Also delete the saved history?" and calls the switch first, then clear, so nothing is recorded in between). A change of the switch alone does **not** set `inputs_changed_at` (settled: contracts section 2.5, "Not by `keepViewHistory`, a favorite, a calendar addition, a read or Not interested").
7. **Clear all.** `Mutation.clearViewHistory: Boolean!` (requires auth, `requireAuth` in `resolvers.ts`, then a hand-over to a function in `lib/discovery`, contracts section 3) deletes **every** `event_views` row of the caller and, **in the same transaction**, calls `markDiscoveryInputsChanged(tx, userId, now)` (contracts section 2.5), which upserts the `user_discovery_state` row and sets `inputs_changed_at` to the request `now` (AD-67 rule 7: a missing row is inserted; AD-66 rule 1), so a later reader sees it after the bucket's `generated_at`. It works with the switch off (the off notice keeps "Clear all", PRD FR156), is idempotent (an empty history still sets the mark) and returns `true`. Favorites, calendar, Not interested and the bucket are untouched. This story **creates** `apps/backend/src/lib/discovery/user-discovery-state.ts` with `markDiscoveryInputsChanged(executor: Db | Tx, userId: string, at: Date): Promise<void>` (exactly that name and signature; the file is the only writer of `user_discovery_state`, contracts section 2.5), which Stories 15.5 (saved-location writers) and 15.10 (settings and reset) call; `lockUserDiscoveryState` and `claimOnDemandBuild` are added by 15.5, not here.
8. **90-day delete, independent of the server switch.** The existing daily Notifier sweep (`apps/backend/src/lambdas/notifier.ts`) gets one more step, `deleteExpiredEventViews({ now })`, as the **last key of `deps`** and a **last `try` block** after the existing ones (contracts section 2.7: Story 15.11 adds its branch before the sweeps and its entry as the first key, so the two edits do not touch), that deletes `event_views` rows with `last_viewed_at` older than 90 days (the `idx_event_views_last_viewed_at` index, batches so one run is bounded), logs the count only (no ids), and **does not read `DISCOVERY_PERSONALIZATION_ENABLED`** (AD-67 rule 6, AD-68 rule 9). A failure marks the run failed like the other sweeps and does not stop them.

### Web part (batch `s-C15-web`; unchecked in the API batch)

9. **History page.** A page `History` reached from the user menu ("Riwayat dilihat" / "Viewed history"), signed-in only, lists the last 90 days through `Query.events(history: true)` with the cursor, latest first, grouped by day ("Hari ini", "Minggu ini", then by date; the pure grouping function is a task of this story in `packages/domain`, Gate 2 decision below), infinite scroll with skeleton loading, ended events marked "Sudah selesai", empty and error states with retry as the UX table says. The page carries `ph-no-capture` (AD-68 rule 8). Next and Previous on the detail page use the order **frozen for the visit** (`fromList=history`), and **no event id appears in any URL**.
10. **Keep switch and the off notice.** Settings holds the "Keep viewing history" switch (on by default, API field of AC 6); turning it off asks "Matikan dan hapus", "Matikan, simpan riwayat" or "Batal" (the question "Also delete the saved history?"; Cancel leaves it on). With entries kept, the History page shows the off notice above the list and keeps "Hapus semua"; with nothing kept it shows the explanation and "Nyalakan riwayat". "Hapus semua" asks for confirmation and calls `clearViewHistory`.
11. **Privacy text.** The new Settings tab `privacy` (`?tab=privacy`, page part `apps/web/src/app/[locale]/settings/account/privacy-content.tsx`, created by this story with the history panel and the history text; Story 15.10 adds `personalization-panel.tsx` as its first child) carries the **owner-approved** text of `EXPERIENCE.md` ("Riwayat dilihat" paragraph; the "Personalisasi" paragraph belongs to Story 15.10), in English and Indonesian, in the same release as AC 1 to 8 reach users (it ships with the page, not before the API). The tab is named **"Privasi" ("Privacy")** while `personalizationAvailable` is false; it becomes "Privasi dan personalisasi" only once it is true, which is Story 15.10's switch of the label (owner decision 2026-12-25, contracts section 7 item 4; this story never reads `personalizationAvailable`, so it ships "Privasi" / "Privacy").
12. **Recording from the detail page.** The detail page calls `recordEventView` level 0 on open (any route: a list, Next or Previous, a direct link) and at most one further call: level 2 at 10 foreground seconds, or level 1 when the user leaves after at least 5 foreground seconds (only the level is sent, never the duration).
13. **Signed-out visitors record nothing**: no call is made, no History entry in the user menu, no Settings tab. With the keep switch off the client still opens a page without a call (the server also refuses, AC 3).
14. **Accessibility and i18n:** WCAG 2.2 AA with the three suites; every string exists in `en` and `id`; dialog traps focus and returns it; motion is `motion-safe`; both locale files pass `locales.test.ts`.

## Tasks / Subtasks

### API batch `s-C15-api`

- [x] Task 1: Schema and generated types (AC: #1, #2, #4, #5, #6, #7)
  - [x] 1.1 SDL exactly as contracts section 3: `apps/backend/src/schema/events.graphql`: `Query.events(..., history: Boolean, historyCursor: String)` and `Event.lastViewedAt: String`; a **new** `apps/backend/src/schema/view-history.graphql` with `extend type Mutation { recordEventView(eventId: ID!, level: Int!): Boolean!  clearViewHistory: Boolean! }`; `user-settings.graphql`: `UserSettings.keepViewHistory: Boolean!`, `UpdateUserSettingsInput.keepViewHistory: Boolean` (no `personalizationEnabled`: Story 15.10)
  - [x] 1.2 `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` (the only web file of this batch)
- [x] Task 2: The writers and the 90-day delete (AC: #1, #2, #3, #7, #8)
  - [x] 2.1 New files in `apps/backend/src/lib/discovery/` (the resolvers hand over to a function in `lib/discovery` or `lib/user-settings`, contracts section 3; new files do not collide with the parallel slices, and `index.ts` gets this story's export lines appended at the end, section 5): `event-view-writers.ts` with `recordEventView({ userId, eventId, level, now })` (one statement: `INSERT ... SELECT ... FROM events WHERE id = $1 AND deleted_at IS NULL ON CONFLICT (user_id, event_id) DO UPDATE SET last_viewed_at = excluded.last_viewed_at, updated_at = ...` for level 0; `UPDATE ... SET read_level = GREATEST(read_level, $level) WHERE user_id AND event_id AND read_level < $level AND last_viewed_at >= cutoff` for levels 1 and 2, review round 2026-12-25) and `clearViewHistory({ userId, now })` (one transaction: delete the rows, then `markDiscoveryInputsChanged(tx, userId, now)`)
  - [x] 2.2 `apps/backend/src/lib/discovery/user-discovery-state.ts` (created here): `markDiscoveryInputsChanged(executor: Db | Tx, userId: string, at: Date): Promise<void>`, one upsert (`INSERT ... ON CONFLICT (user_id) DO UPDATE SET inputs_changed_at = ...`, keeping a later stored value); the file is the only writer of `user_discovery_state` (contracts section 2.5: two named exceptions, none of them in this story); no other function in it yet
  - [x] 2.3 `delete-expired-event-views.ts`: `deleteExpiredEventViews({ now })`, batches of a few thousand rows by the `last_viewed_at` index until a batch is short, one named constant `EVENT_VIEW_RETENTION_DAYS = 90` in this folder, read by both the sweep and the history reader (not in `packages/shared-types`: only the backend uses it)
  - [x] 2.4 `notifier.ts`: the step as the **last key of `deps`** and a **last `try` block**, after the existing ones, like them (contracts section 2.7; Story 15.11 puts its branch before the sweeps and its key first); `notifier.test.ts` extended
- [x] Task 3: The history read (AC: #4, #5)
  - [x] 3.1 `apps/backend/src/lib/discovery/read-view-history.ts`: `readViewHistoryPage({ userId, now, limit, cursor, items })` runs **two statements in series** (never concurrent, `backend-database.md`): (a) the page: the caller's `event_views` of the last 90 days, each id resolved to its winner by a recursive walk written in this file with the exported `MERGE_CHAIN_DEPTH_CAP` (the 15.4 `winnersOfIdsSql` is private and `read-pipeline.ts` is **not** edited here: contracts section 2.3 allows only 15.5, 15.6 and 15.9 to edit it; a grouped-by-winner walk with `max(last_viewed_at)` is a different statement from the ordinal-keeping one anyway), grouped by winner with `max(last_viewed_at)`, winner not deleted and not reported by the caller, ordered `max DESC, winner id`, keyset after the cursor, `LIMIT limit + 1`; (b) the items: the shared row projection of `lib/events/event-list-conditions.ts` with `WHERE events.id IN (page ids) AND` not soft-deleted (`activeOnly`), put back in page order, then the schedules batch and highlight attach as the list does; attach `lastViewedAt` in the hydrate step
  - [x] 3.2 `resolvers.ts`: `Query.events` validates the history arguments first (AC 5), calls `requireAuth`, and returns `readViewHistoryPage` before any list code runs; the list path is not edited otherwise
  - [x] 3.3 `recordEventView`, `clearViewHistory` resolvers, and `keepViewHistory` in `updateUserSettings` (one `if (input.keepViewHistory !== undefined)` line, no new `any`)
- [x] Task 4: Tests (AC: #1 to #8), see "Testing Requirements"
- [x] Task 5: Docs (AC: #8)
  - [x] 5.1 `docs/infrastructure/2-backend.md`: a short section "View history (Story 15.3)": the two mutations, the read branch, the Notifier's 90-day step (independent of the server switch)
  - [x] 5.2 `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md`: add the Notifier's new step (the 90-day delete of view history) to the Notifier node and text, in this change (done in `architecture-diagram.md`; `high-level-overview.md` has no Notifier node or text, so nothing was added there, see Completion Notes) (contracts section 5: "C15 (the sweep step)"). No service, queue, Lambda, schedule, scraper, database or library is added, so nothing else changes there. Story 15.5 does not edit these two files
- [x] Task 6: Verify: `pnpm --filter backend test` through the row-count ratchet, `tsc` and lint (with `lint:invariants`) of `apps/backend`, `pnpm --filter web build` (the generated web file changed)

### Web batch `s-C15-web` (stays unchecked until that batch; **not built in `s-C15-api`**)

- [ ] Task W1: `packages/domain`: the pure day-grouping function (items with `lastViewedAt`, a now and a time zone in; ordered buckets "today", "this week", then per date out; 100% unit tests with the local-day boundary and the week rule). Labels stay in the locale files (AC: #9)
- [ ] Task W2: History page, its infinite query with the cursor (the `historyCursor` string built from the last item), skeleton, empty, error and off-notice states, `ph-no-capture`, the frozen order for Next and Previous (`fromList=history`: this story adds that branch to `navigation-hook.ts`, contracts section 4.2), the user-menu entry (AC: #9, #10, #13)
- [ ] Task W3: Settings: the keep switch, the three-button dialog, "Hapus semua" with confirmation, the new tab `privacy` named "Privasi" / "Privacy" (`privacy-content.tsx`, with the history panel and the history paragraph), and the `getMySettings` / `updateUserSettings` documents with `keepViewHistory` (this story creates them, contracts section 4.3; 15.7 and 15.10 extend them) (AC: #10, #11)
- [ ] Task W4: The recording hook on the detail page (level 0 on open, one further call at 10 s or on leaving after 5 s), nothing when signed out or the switch is off (AC: #12, #13)
- [ ] Task W5: Locale keys in `en.json` and `id.json`, accessibility and the three suites, tests (integration for the page and hook; one E2E for the critical flow open an event, see it in History, clear all) (AC: #14)

### Review Findings

Code review of the API batch (`de0d86c..14841e0`), three layers (Blind Hunter, Edge Case Hunter, Acceptance Auditor). No decision-needed, no high or medium finding. Web tasks stay unchecked for batch `s-C15-web`.

- [x] [Review][Patch] The 90-day delete re-checks only `id IN (...)`: a row re-viewed after the inner SELECT is deleted anyway. Repeat `last_viewed_at < cutoff` in the outer DELETE [apps/backend/src/lib/discovery/delete-expired-event-views.ts:20] — Fixed: the outer DELETE repeats the cutoff. No test can interleave a re-view between the inner SELECT and the outer DELETE in one statement, so none fails without it (see Dev Agent Record).
- [x] [Review][Patch] `batchSize <= 0` never leaves the delete loop (`0 < 0` is false). Clamp to at least 1 or break on an empty batch [apps/backend/src/lib/discovery/delete-expired-event-views.ts:25] — Fixed: `Math.max(1, Math.floor(batchSize))`; test with 0, -3 and 0.5 (hangs without the fix).
- [x] [Review][Patch] The `history: true` + `expression` test case ends in `.catch(() => undefined)`, so it asserts nothing; use a valid `FilterNodeInput` and drop the catch. Also add the `history` + `query` combination AC 5 lists [apps/backend/src/schema/view-history.test.ts] — Fixed: valid `expression` input, catch removed, `history` + `query` case added.
- [x] [Review][Patch] No test makes `clearViewHistory` fail after the delete and checks the rows survive (only `markDiscoveryInputsChanged` in a caller transaction is tested) [apps/backend/src/schema/view-history.test.ts] — Fixed: new test with an invalid `now` that makes the mark throw after the delete; the rows survive (the code was already atomic, so the test passes without a source change).
- [x] [Review][Patch] Level 1 and 2 update sets `updated_at` and returns true even when `GREATEST` changes nothing; add `AND read_level < level` (and `last_viewed_at >= cutoff`) to the WHERE [apps/backend/src/lib/discovery/event-view-writers.ts:30] — Fixed: `AND read_level < level AND last_viewed_at >= cutoff`; test for a not-higher level and an expired row.
- [x] [Review][Patch] The hydrate select (b) does not filter `deleted_at`, and a page can come back shorter than `limit` with `hasMore` true after a delete or merge between the two statements; add `isNull(events.deletedAt)` and derive the cursor from the page entries [apps/backend/src/lib/discovery/read-view-history.ts:77] — Fixed: `activeOnly(events)` (lint rule AD-8 rule 2, not a hand-written `isNull`) in the hydrate select; `hasMore` stays from the page statement and the cursor is built by the client from the last item it holds, so a dropped entry cannot move it past a row; test soft-deletes an event between the two statements.
- [x] [Review][Patch] `delete-expired-event-views.test.ts` asserts exact `{ deleted: 3 }` / `{ deleted: 2 }` over the whole table; assert on the test user's own rows [apps/backend/src/lib/discovery/delete-expired-event-views.test.ts:156] — Fixed: counts are lower bounds, the assertions are on the user's own rows.
- [x] [Review][Defer] No per-user row cap or bound on the `viewed` CTE of the History read (bounded by live events today) [apps/backend/src/lib/discovery/read-view-history.ts:47] — deferred, not caused by a defect in this change
- [x] [Review][Defer] The delete loop has no wall-clock budget; a very large first backlog could time out the Notifier (idempotent, the next daily run continues; the table is new, so the backlog starts empty) [apps/backend/src/lib/discovery/delete-expired-event-views.ts:18] — deferred

Dismissed (11): `totalCount` 0 (contract: no count statement); keep switch off still shows old history (by design, AD-68); `GREATEST` on a repeat level-0 view and the default `limit` of 50 (equivalent, harmless); level 1/2 before level 0 is a no-op (client order, documented); clear-versus-record race (accepted); merge-winner keyset jump (inherent to a keyset on a mutable key); Task 5.2 `high-level-overview.md` (no Notifier node there, the Completion Notes say so); `resolveRequestNow` (honours the pinned `now` only when `NODE_ENV` is `test`); Notifier `now` not injectable (the test pins what matters); unverifiable Completion Notes claims; cursor shapes (no gap found).

### Review Findings (round 2)

Code review of the whole story diff (`de0d86c..HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor), last round. 0 decision-needed, 5 patch, 0 defer, 9 dismissed. No high finding. AC 1 to 8 are met in code. The 7 round-1 patches are really fixed in code (checked in the source, not from the ticks): (1) the outer DELETE repeats the cutoff (not testable, as the story says); (2) the batch size is clamped (tested); (3) the swallowing `.catch` is gone and the `history` + `query` case is added (tested); (4) the clear rollback test exists (test-only); (5) level 1/2 `UPDATE` needs `read_level < level AND last_viewed_at >= cutoff` (tested); (6) the hydrate select uses `activeOnly(events)` (tested); (7) the delete test asserts on its own rows. Rules read: this session `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported the same four files. Left as action items (reviewer applies nothing).

- [ ] [Review][Patch] A level 0 repeat opening revives an expired row and keeps its old `read_level`. The level 1/2 branch treats `last_viewed_at < cutoff` as "row expired", the level 0 branch does not. Input: a row at 95 days with `read_level` 2 (the daily delete has not run, or failed), then `recordEventView(E, 0)`: `last_viewed_at` moves to now and the stale level 2 stays, where a first opening would be 0. Fix: in `DO UPDATE`, set `read_level` to 0 when the stored `last_viewed_at` is older than the cutoff; add a test [apps/backend/src/lib/discovery/event-view-writers.ts, level 0 statement] (Blind Hunter, Edge Case Hunter)
- [ ] [Review][Patch] Level 1 and 2 on a soft-deleted event with an existing row return `true` and raise `read_level`: the `UPDATE` has no `events` join or `deleted_at` check, only level 0 filters deleted events. This contradicts the SDL comment ("false for an unknown or deleted event") and AC 1. Fix: join `events` with `deleted_at IS NULL` in the level 1/2 `UPDATE` (or say in the text that it is not filtered, and drop the claim); add the test the level-0 deleted case already has [apps/backend/src/lib/discovery/event-view-writers.ts, level 1/2 statement; apps/backend/src/schema/view-history.test.ts near the deleted-event case] (Edge Case Hunter)
- [ ] [Review][Patch] A page whose every entry is dropped by the hydrate select (all soft-deleted or merged between statement (a) and (b)) returns `items: []` with `hasMore: true`. The client builds its cursor from the last item it holds, so it has none and cannot continue. Round-1 patch 6 left this case open. Fix: when `items` ends empty, return `hasMore: false` (or re-run the page once), and test it with the same between-statements delete as the round-1 test, over a full page [apps/backend/src/lib/discovery/read-view-history.ts, end of `readViewHistoryPage`] (Blind Hunter, Edge Case Hunter, Acceptance Auditor)
- [ ] [Review][Patch] Text that contradicts the code or the batch rules, ONE finding listing every place (update each in the story file and the schema comment; no code change):
  - (a) AC 1 and Task 2.1 say level 0 sets `last_viewed_at` to the request `now` / `= excluded.last_viewed_at`; the code uses `GREATEST(event_views.last_viewed_at, excluded.last_viewed_at)`, so a repeat with an earlier `now` does not move it back. Say "moves it up to `now`".
  - (b) AC 2, Pre-Coding gate item 7, "Query plan" and the comment in `apps/backend/src/schema/view-history.graphql` list `false` only for a missing or gone row, unknown or deleted event, or the switch off; the code also answers `false` when the level is not higher and when the row is older than 90 days. The Completion Notes carry this clarification, the AC does not. (`2-backend.md` and the writer docstring are correct.)
  - (c) Task 5.2, the "Current code state" table row for `architecture-diagram.md, high-level-overview.md`, "Project Structure Notes" (Modified list) and the "File Change Plan" say `high-level-overview.md` is modified or gets the Notifier line; it was not changed (it has no Notifier text, the Completion Notes say so), and the ticked Deliverables line "the Notifier line added to `architecture-diagram.md` and `high-level-overview.md`" says both.
  - (d) AC 8, the `EVENT_VIEW_DELETE_BATCH_SIZE` docstring and the Dev Notes choice 8 say batches keep the run "bounded"; the loop runs until a short batch, so one run's total work is not bounded (the deferred item "no wall-clock budget" says so). Say "each statement is bounded".
  - (e) The File List omits `backlog.yaml`, `deferred-work.md` and `decisions/s-C15-api.md`, which the batch changed, and "Project Structure Notes" New list omits `event-view-retention.ts`.
  - (f) The Pre-Coding Approval Gate state line says approved, but its scope, architecture, testing, choices and prerequisites boxes are still `[ ]`; tick them or word the state line to match.
  - (g) AC 4 says `limit` has the "default as `Query.events`"; `Query.events` defaults to 20 (`qLimit = limit ?? 20`) and the history branch defaults to 50 (`DISCOVERY_PAGE_LIMIT_MAX`, the same as `Query.discovery`, gate item 4 cites AD-65 rule 1). The round-1 dismissal called these "equivalent"; they are not. Pick one: if 50 is intended (the gate source says so) the AC text changes to "default 50"; if the AC is right the code changes to 20. The gate item already settles 50, so the wording fix is the expected choice; the owner decides only if they want 20.
  (Blind Hunter on docs, Acceptance Auditor)
- [ ] [Review][Patch] Test gaps that let a wrong flip pass: (1) the cursor tie branch is never exercised with a tied row left for the next page (paging test uses `limit: 2` over exactly two tied rows; add `limit: 1`); (2) no test pins `GREATEST` on a level 0 repeat with an earlier `now`; (3) no test at exactly `now - 90 days` (read `>=`, delete `<`) in `view-history.test.ts` and `delete-expired-event-views.test.ts`; (4) no microsecond-precision `last_viewed_at` row, so dropping `date_trunc('milliseconds')` passes; (5) no signed-out `history: true` call with invalid arguments (it answers `BAD_USER_INPUT`, by the comment's design); (6) AC 3 "a merged event is recorded under the id that was opened" has no test [apps/backend/src/schema/view-history.test.ts, apps/backend/src/lib/discovery/delete-expired-event-views.test.ts] (Edge Case Hunter, Acceptance Auditor)

Dismissed (9): argument validation before `requireAuth` in the history branch (documented in the code comment, `Query.events` is optional-auth and the ratchet allows it; no data leaks); the reported-event exclusion matches the winner id only, so a viewed loser the caller reported can show its winner (the list path has the same rule in `event-list-conditions.ts`, consistent, and the PRD says "the event"); the keep-switch read and the write are two statements, so a call in flight while the user turns the switch off can write one row (accepted race, same as clear versus record in round 1; the user can clear); `recordEventView` lets any signed-in user write a row for any live id, and answers `true`/`false` (event ids are public, one row per pair, the 90-day delete trims it); the Notifier now throws after all steps when the delete fails, which can re-run the two older sweeps on an async retry (the rule existed before; those sweeps have their own cooldowns); the delete test removes rows before year 2001 across the shared table (no test seeds such rows; the assertions on the kept rows are real); `2-backend.md` says "at most four statements" without naming that hydrate adds them (the count includes them, matches the code); the delete loop has no wall-clock budget and the viewed CTE has no cap (already deferred in round 1, not re-raised); the exact-multiple final empty batch in the delete test (the code handles it).

## Dev Notes

### Planned-changes block and read-before-edit list

- Read the block "Planned changes in flight: Epic 11 and Epic 12" in `_bmad-output/project-context.md`. This story touches **the list query (`Query.events`)** (one early branch, the list path is untouched) and, in the web batch, the event detail page; no extraction, schedule column, registration, outbound link or geocoding code changes. Epic 11 and 12 stories edit `resolvers.ts` at the same time: read the file on `origin/master` immediately before editing, and merge `origin/master` before any push (`CLAUDE.md` section 6).
- Area rules read at creation: `project-context.md`, `project-rules/backend-database.md` (one connection per Lambda; `Query.events` highest traffic and unique `ORDER BY` tail; optimized select), `security.md` (every root field authorizes up front or is declared), `testing.md` (row-count ratchet, time in tests). The web batch also reads `frontend-ui.md` and `security.md` (auth and user data). Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md` (RLS section).

### Current code state, what this story changes, what must be preserved

| File | Today | This story | Must be preserved |
| --- | --- | --- | --- |
| `packages/database/schema.ts` (`eventViews`, `userDiscoveryState`, l. 971 to 1006) | Tables, `UNIQUE (user_id, event_id)`, indexes `idx_event_views_user_history`, `idx_event_views_last_viewed_at`, `idx_event_views_event_id`, `inputs_changed_at` column; RLS on, no policy | **No change, no migration** | the row-level security (server-only tables); both FKs `ON DELETE CASCADE` |
| `apps/backend/src/lib/user-settings/read-discovery-settings.ts` | `readDiscoverySettings(userId)`: two flags, never creates a row | first caller for `keepViewHistory` | unchanged; the flag is read only through it |
| `apps/backend/src/schema/resolvers.ts` `updateUserSettings` (l. 1453) | updates `hidePastEventsAfterDays`, `pushNotificationsEnabled`; calls `getOrCreateUserSettings` first | one more field, `keepViewHistory` | the validation and the return shape; no new `any` (`explicit-any.ratchet.test.ts`) |
| `resolvers.ts` `Query.events` (l. 3724) | the list resolver; silent auth probe, settings, `now`, zone, DSL, order, count | an early `history` branch (arguments, `requireAuth`, `readViewHistoryPage`) | **every output of the list**; the unique `events.id` tail; no new unconditional query for the list |
| `apps/backend/src/lib/discovery/read-pipeline.ts` | the winner step (`winnersOfIdsSql`) is private to the file; `MERGE_CHAIN_DEPTH_CAP` is exported | **not edited by this story** (contracts section 2.3: "anything else: nobody"); the history statement imports the exported cap and writes its own grouped walk | the file stays as it is; 15.5, 15.6 and 15.9 edit only their own lines of it |
| `apps/backend/src/lib/discovery/user-discovery-state.ts` | does not exist | **created here** with `markDiscoveryInputsChanged(executor, userId, at)` | 15.5 adds `lockUserDiscoveryState` and `claimOnDemandBuild` to it, 15.10 calls it; keep the exact name and signature of contracts section 2.5 |
| `apps/backend/src/lib/discovery/index.ts` | exports of 15.4 | this story appends its export lines at the end | other stories append theirs; a conflict here is resolved by keeping both sides (contracts table 6.3) |
| `apps/backend/src/lib/events/event-list-conditions.ts` | shared field map, projection, date order | read only (the history items use the projection and field map) | unchanged |
| `apps/backend/src/lambdas/notifier.ts` | two sweeps, each in its own `try/catch`, `deps` injection | a third, `deleteExpiredEventViews`, as the **last key of `deps`** and a **last `try` block** (contracts section 2.7) | the failure rule (throw after all steps ran); Story 15.11 adds a `discovery-rebuild` branch before the sweeps and its own key as the first key: do not touch their place; a conflict here resolves as "the branch first, then all sweeps" (table 6.3) |
| `docs/infrastructure/architecture-diagram.md`, `high-level-overview.md` | the Notifier node reads "quota-warning emails" | the Notifier line also names the 90-day view-history delete | nothing else in them (contracts section 5: C15 owns the sweep step, C16 the schedule and memory) |
| `apps/backend/src/schema/auth-surface.ratchet.test.ts` | `Query.events` is `OPTIONAL_AUTH_ROOT_FIELDS` | the two new mutations call `requireAuth` at the top (no list entry); the ratchet must stay green | both lists stay honest |
| `apps/backend/src/schema/user-settings.graphql` | `UserSettings` (with `personalizationAvailable` from 15.4) | `keepViewHistory` on the type and the input | `personalizationAvailable` stays out of the input |

### Decisions the epic leaves open (decided here; the decider checks them in the gate)

- **The cursor is a String** (`historyCursor: String`, contracts section 3). Its content is the one thing the contracts leave open: AD-68 rule 4 says "each item returns `lastViewedAt`" and the cursor is "a `historyCursor` argument", and no connection field is added for a next cursor, so the client builds it from the last item it holds as `<lastViewedAt>|<eventId>` (the two values it already has). The server parses it strictly. The write path stores `last_viewed_at` from the request `now` (millisecond precision, test-pinnable through `context.now`), so the ISO string a client holds equals the stored value; compare and order on `date_trunc('milliseconds', ...)` so a value written elsewhere with microseconds cannot skip a row.
- **Level 0 on a repeat opening keeps `read_level`** (it only moves `last_viewed_at` up); the level is the best reached, never lowered.
- **A merged pair** is grouped by winner **in the page statement**, so the cursor, `limit + 1` and the order see one row per shown event.
- **No `timezone` or `users.timezone` read** on the history branch (no date logic): a call costs at most four statements (page, items, schedules batch, highlight), the schedules and highlight ones only when requested.
- **Logs:** nothing is logged per call. The 90-day step logs the `deleted` count and its duration only; no event id, user id or id list in any log line, error message or analytics property (AD-65 rule 4, FR153). A test captures `console.log` and asserts it.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run. It lists no finding for Story 15.3 and no new prerequisite story. Its slice notes apply: C15 merges first; the Notifier's daily sweep that this story edits is not touched by the Story 15.11 branch.
- **Gate 2 (UI complexity and reusability)** was run on the web half through a subagent (persona Freya), with the EXPERIENCE.md excerpts passed in. Result: **one possible gap**, the pure function that groups history items by day ("Hari ini", "Minggu ini", then by date). The other items are **no gap**: the off notice (one inline banner, a boolean), the "Hapus semua" confirmation (`ConfirmActionDialog` in `packages/ui/src/core/confirm-action-dialog.tsx` fits), the three-button dialog (a Settings-local dialog on the `dialog.tsx` primitive; an optional second action on `ConfirmActionDialog` is a small in-story extension, not a prerequisite, one use so not generalised), the view-time hook (feature-specific; reuse `usePageVisible` of `apps/web/src/features/jobs/use-page-visible.ts`, keep the hook in `apps/web/src/features/events/`), the history list (reuses `useInfiniteScroll`, `EventCard`, the skeleton and the `favorites-content.tsx` page pattern) and the privacy tab (static text, tab registration only).
- **Decision on the day-grouping function (root session, 2026-12-25, not an owner answer):** keep it in this story, no prerequisite story. Source: `story-split-gate.md`, "Gate 2 - UI Complexity & Reusability": a split is triggered by a util that multiple components depend on, and this one has one user. It is Task W1 of the web batch, placed in `packages/domain` (pure, no React) with 100% unit tests. No `epics.md` or `sprint-status.yaml` change.
- **Shared contracts (2026-12-25):** `_bmad-output/planning-artifacts/discovery-shared-contracts.md` fixes the names this story must keep: `markDiscoveryInputsChanged(executor, userId, at)` in `lib/discovery/user-discovery-state.ts` (created here), the SDL of section 3 (`historyCursor: String`, a new `view-history.graphql`), the Notifier entry as the last `deps` key and last `try` block (2.7), the web names of 4.3 (tab `privacy`, namespaces `HistoryPage` and `PrivacySettings`), and the file ownership of section 5 (`read-pipeline.ts` is closed to this story). It adds no prerequisite story.
- **Lightweight guard (is anything here outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library, table or migration. Beyond the epic's wording and inside this story: the argument shape of the cursor, the keep-the-level rule, the reported-event exclusion, a history-only chain walk that duplicates the idea (not the code) of the 15.4 winner step because `read-pipeline.ts` is closed to this story, the cursor string format, and the argument-conflict rules of AC 5. They are listed in the Pre-Coding Approval Gate. Result: **no gap beyond the Gate 2 note above; no `sprint-status.yaml` entry and no `epics.md` section added.**
- Infrastructure shard check (`docs/infrastructure/2-backend.md`, `3-database.md`): no queue or Lambda change; the three-queue and AI Gateway rule is not touched; the history read runs in the API Lambda on the one `db` connection, the delete in the existing Notifier Lambda.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **no migration**. `event_views` (`last_viewed_at timestamptz`, `read_level smallint` with CHECK 0..2, unique `(user_id, event_id)`), its indexes and `user_settings.keep_view_history` exist since Story 15.2; `user_discovery_state.inputs_changed_at` exists.
- Contracts and alignment:
  - `timestamptz last_viewed_at` is a `Date` in Drizzle and an ISO 8601 UTC string in GraphQL (`Event.lastViewedAt: String`; `historyCursor: String` carries the same value); the cursor is parsed with a strict ISO check and compared at millisecond precision.
  - `read_level smallint` is a `number` in Drizzle; the mutation takes `Int!` and validates `0..2` before the database (the CHECK is the backstop, never the validator).
  - `keep_view_history boolean` to `UserSettings.keepViewHistory: Boolean!` (not null in the column, so never null in the type); `UpdateUserSettingsInput.keepViewHistory: Boolean` optional.
  - `Event.lastViewedAt` is nullable (only the history branch sets it); web generated types change by codegen only.
- Required TypeScript changes: the generated backend and web types; the new input type; the writers' types. No change in `packages/shared-types` or `packages/domain` in the API batch.
- Backward compatibility and rollout: purely additive; a merge to `master` deploys the API (and the Notifier step, which starts deleting rows older than 90 days: there are none before the first recording). Old web code ignores the new fields and mutations (AD-69 rule 5: the API before the web). The History page and the recording call ship in the web batch; until then nothing calls `recordEventView`.
- Verification: the tests below on the real test database; `codegen-consistency.test.ts` and `schema-consistency.test.ts`; the query counts of "Query plan".

### Query plan (one connection per Lambda; counted by a test)

- `recordEventView` level 0: `readDiscoverySettings` (1 `SELECT`) + one `INSERT ... SELECT ... ON CONFLICT` = 2 statements; levels 1 and 2: the settings read + one `UPDATE` = 2 (the switch is checked for every level: with it off the row of an earlier opening is not touched either, AC 3).
- `clearViewHistory`: one transaction, 2 statements (the delete, then the upsert of `markDiscoveryInputsChanged`).
- History page: at most 4 statements, in series (page, items, schedules batch when requested, highlight when requested). No settings read, no timezone read, no count.
- The 90-day delete: one `DELETE` per batch, in series.

### State management and async loaders (web batch)

- **Server State (React Query):** the history infinite query (cursor from the last item), the `recordEventView` mutation (fire and forget, errors swallowed, never a toast), the `updateUserSettings` and `clearViewHistory` mutations; every query that needs a user is `enabled: !!session`.
- **URL State (nuqs):** none for the list. The detail page carries only `fromList=history`; **no event id in any URL**.
- **Client Global State (zustand):** one small store for the order frozen for the visit (the ids of the History list as shown, used by Next and Previous), keyed by user id, cleared on sign-out; it is not the Discovery pin store of Story 15.7 (`src/lib/state/discovery-list-store.ts`, contracts section 4.2), which this story neither creates nor edits.
- **Loaders:** Non-Blocking for the History load (skeleton cards) and for infinite scroll (a localized spinner); Blocking for "Hapus semua" and "Matikan dan hapus" (critical mutations, full-screen overlay as the UI invariants say).
- **Analytics (AD-5):** no event is added. The History page carries `ph-no-capture` and no id, list or interest is sent to PostHog (AD-68 rule 8, FR156).

### Locale keys (web batch, `apps/web/locales/en.json` and `id.json`; key names are the proposal, the web batch finalises them; Indonesian wording where the UX gives it is quoted, the rest is `[ASSUMPTION]` for the owner's tone)

Namespaces of this story, per contracts section 4.3 (one owner each): `HistoryPage` and `PrivacySettings`, plus the key `AccountSettings.privacyTabLabel`. Not this story's: `DiscoveryRefresh` (15.7), `NotInterested` (15.8), `PersonalizationSettings` (15.10).

- `HistoryPage`: `title` ("Viewed history" / "Riwayat dilihat"), `menuLabel` (the user-menu entry, same text; kept in this namespace so no existing namespace is edited), `groupToday` ("Today" / "Hari ini"), `groupThisWeek` ("This week" / "Minggu ini"), `ended` ("Ended" / "Sudah selesai"), `clearAll` ("Clear all" / "Hapus semua"), `clearConfirmTitle`, `clearConfirmBody`, `clearConfirmAction`, `cleared` (toast), `empty` ("Events you open will appear here" / "Acara yang Anda buka akan muncul di sini"), `offNoticeTitle`, `offNoticeBody`, `turnOn` ("Turn on history" / "Nyalakan riwayat"), `offEmpty`, `loadError`, `retry`, `loadingMore`.
- `PrivacySettings`: `historyPanelTitle`, `keepHistoryLabel` ("Keep viewing history"), `keepHistoryHelp`, `historyLink`, `turnOffDialogTitle` ("Also delete the saved history?"), `turnOffAndDelete` ("Turn off and delete" / "Matikan dan hapus"), `turnOffKeep` ("Turn off, keep history" / "Matikan, simpan riwayat"), `turnOffCancel` ("Cancel" / "Batal"), `historyText` (the owner-approved paragraph of `EXPERIENCE.md`, copied unchanged, English and Indonesian).
- `AccountSettings.privacyTabLabel`: "Privacy" / "Privasi" (the owner's decision of 2026-12-25: this name while `personalizationAvailable` is false; Story 15.10 makes it "Privasi dan personalisasi" once true).

### Package boundaries

- **API batch:** everything is DB-coupled (Drizzle, the one `db`), so it lives in `apps/backend/src/lib/discovery/` (new files only) and the resolvers, **not** in `packages/domain` (project-context Code Organization). No `packages/ui`, no zod (ajv is not needed: the limits are checked in the resolver), no react-query, no Firebase. `@festgrid/graphql-select` is used as it is.
- **Web batch:** state management (react-query, nuqs, zustand) only in `apps/web`; the pure day-grouping function in `packages/domain` (100% coverage; labels in the locale files); no zod in a shared package; the view-time hook in `apps/web/src/features/events/`. Reusable UI: nothing new in `packages/ui` unless the optional second action of `ConfirmActionDialog` is chosen. No external or cloud service is set up, so `SETUP_WALKTHROUGH.md` is not touched.

### Previous story intelligence

- Story 15.2 (done): the tables, `readDiscoverySettings` (no row means both true, never creates a row), the migration and the missing-index fix. Rebuild `@festgrid/database` (`pnpm --filter @festgrid/database build`) before backend tests see the tables (done by the session start hook). The retention delete and the History reader were deferred to this story on purpose; the `(last_viewed_at)` index exists so the delete never scans.
- Story 15.4 (done): the shared module `lib/events/event-list-conditions.ts`, the winner statement and the Not interested set in `lib/discovery/read-pipeline.ts`, `bucket-types.ts`, the query-count tests (`enableQueryDebug`, `getExecutedQueryCount`), the `discovery.test.ts` harness (real Yoga, far-future fixture dates), `schedule-display-columns-write-ratchet.test.ts` allowlist for read-only files that name display columns (a new file that reads them is added there), and the lesson that a test acting as a seeded user must clean up `user_settings` (`lib/test-support/user-settings-cleanup.ts`). Review findings worth repeating here: run counts in series (no `Promise.all` of four), cover a merge chain over the cap, and keep a comment honest about the ratchet list it names.
- The closest finished work to copy from: `event-merges.test.ts` (query counting), `discovery.test.ts`, `load-candidates.test.ts`.

### Git intelligence

Latest commits on this branch: `228ce1c` (decisions for the API batch of slice C15), `302fc74`, `b0a2522` and `49e89d1` (slice C14: tables, switch, `Query.discovery`, Stories 15.2 and 15.4). `origin/master` has moved since (Story 15.6 is `in-progress` there, edited `resolvers.ts` and `lib/discovery` possibly): fetch and merge it before the first push. Where a conflict in an `_bmad-output` file is only each side adding its own block, keep both and report it (decisions file); any other conflict goes to the owner.

### Latest technical information

No new library or version. Drizzle ORM and the `postgres` client are the pinned versions; the transaction pooler uses `prepare: false`. A recursive CTE and `date_trunc('milliseconds', ...)` are plain PostgreSQL; the winner step already exists as raw `sql` from Story 15.4.

### Project Structure Notes

- New (API batch): `apps/backend/src/lib/discovery/{event-view-writers,user-discovery-state,read-view-history,delete-expired-event-views}.ts` (+ tests; `index.ts` gets export lines appended), `apps/backend/src/schema/view-history.graphql`, `apps/backend/src/schema/view-history.test.ts`.
- Modified (API batch): `apps/backend/src/schema/resolvers.ts`, `events.graphql`, `user-settings.graphql`, `apps/backend/src/lib/discovery/index.ts` (export lines appended), `apps/backend/src/lambdas/notifier.ts` and its test, `schedule-display-columns-write-ratchet.test.ts` (only if the new reader names display columns), the two generated files, `docs/infrastructure/2-backend.md`, `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` (the Notifier's sweep step).
- Web batch (listed for completeness): `apps/web/src/app/[locale]/history/` (new page), the Settings tab and panels, `apps/web/src/features/events/` (the recording hook), `packages/domain/src/` (the day grouping), `apps/web/locales/{en,id}.json`. Use a `-preview` working branch for the web batch (`CLAUDE.md` section 7).
- Conflicts or variances: none found.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.3"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rule 1 (history is not a signal source here), AD-66 rule 1 (`inputs_changed_at`), AD-67 rules 6 and 7, AD-68 rules 1 to 6, 8 and 9, AD-69 rules 1 and 5]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md` (swept; no finding for 15.3)]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-24/EXPERIENCE.md` (History, Settings, state table, privacy text)]
- [Source: PRD `prd.md`, 3.22 (FR156), 3.21 FR149 and FR153 (history reads count as signals; owner-only data), Section 5 "Personalization Data"]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, slice C15 (two pull requests; wave 2 overlaps)]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/implementation-artifacts/15-2-add-the-discovery-tables-settings-and-the-server-switch.md`, `15-4-read-discovery-through-the-discovery-query.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C15-api.md`, "For every story in this batch" and "Story 15.3"]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (and `frontend-ui.md` for the web batch): one connection per Lambda, unique order tail, AD-7 authorization, row-count ratchet
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64, AD-66, AD-67, AD-68, AD-69 (AD-1/AD-2: the history read is an argument of `Query.events`, as AD-68 rule 4 says; AD-8: history tables are deleted, not soft-deleted)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

API batch:
- `apps/backend/src/lib/discovery/` (new files): `event-view-writers.ts`, `user-discovery-state.ts`, `read-view-history.ts`, `delete-expired-event-views.ts`, their tests, and the export lines appended to `index.ts`.
- `apps/backend/src/schema/resolvers.ts`: the `history` branch of `Query.events`; `recordEventView`, `clearViewHistory`; `keepViewHistory` in `updateUserSettings`.
- `apps/backend/src/schema/events.graphql`, a new `view-history.graphql`, `user-settings.graphql`; generated `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts`.
- `apps/backend/src/lib/discovery/read-pipeline.ts`: **not edited** (contracts section 2.3).
- `apps/backend/src/lambdas/notifier.ts` and `notifier.test.ts`.
- `docs/infrastructure/2-backend.md`.
- Not touched: `packages/database` (no migration), `packages/domain`, `packages/shared-types`, `packages/ui`, `apps/web` code, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`, `lib/discovery/read-pipeline.ts`. (`architecture-diagram.md` and `high-level-overview.md` get the Notifier's sweep step only.)

Web batch: see "Project Structure Notes".

### Rule Mapping

- AD-68 rule 1 (`requireAuth`, user id from the context) and `security.md` -> AC 1, 2, 7; no user id argument anywhere.
- AD-68 rule 3 (level 0 inserts and sets `last_viewed_at`; 1 and 2 update upwards and write nothing if the row is gone; off writes nothing) -> AC 1 to 3.
- AD-68 rule 4 (`history: true`, auth, ended kept, deleted and hidden out, order, merged pair once at the later view, 90 days, cursor, `lastViewedAt` per item) -> AC 4, 5.
- AD-68 rule 5 (merge moves no rows) -> AC 3 and the winner grouping of AC 4.
- AD-68 rule 6 (deleted, not soft-deleted) -> AC 7, 8.
- AD-67 rules 6 and 7 (90-day delete in the existing daily sweep, any switch state; a missing `user_discovery_state` row is inserted before it is touched) -> AC 7, 8.
- AD-66 rule 1 (`inputs_changed_at` set by the clear-history writer) -> AC 7.
- AD-68 rule 9 and AD-69 rule 1 (history does not depend on the server switch) -> AC 3, 8.
- AD-68 rule 8 (`ph-no-capture`) -> AC 9 (web).
- `backend-database.md` "one connection per Lambda": statements in series, counted by a test. "`Query.events` is the highest-traffic endpoint": the history branch returns before any list code, adds no unconditional query and no per-row field resolver (`lastViewedAt` is an attached value).
- Persistent rule "event collection through the AD-1 DSL against the single query endpoint": the history read is an argument of `Query.events` (AD-68 rule 4), no new single-purpose query; the conditions of the page statement are SQL over the user's own rows, not a DSL field.
- Persistent rule "schema changes ship as Drizzle-kit migrations": not applicable, no schema change (see Data Type Compatibility).
- `testing.md` row-count ratchet and time in tests -> every test cleans `event_views`, `user_discovery_state` and `user_settings` rows it caused; `now` is pinned through `context.now` and a `now` argument.

### Verification Plan

- `pnpm --filter @festgrid/database build`, then `pnpm --filter backend test` through `scripts/run-tests-with-row-count-ratchet.ts`; `tsc` and lint (with `lint:invariants`) of `apps/backend`; `pnpm --filter web build` (the generated web file changed). A web build and the three accessibility suites belong to the web batch.
- **Regression of the list (AC 5):** the whole `events-*.test.ts` family, `resolvers.test.ts`, `events-default-order-tiebreak.test.ts`, `discovery.test.ts`, `auth-surface.ratchet.test.ts`, `explicit-any.ratchet.test.ts`, `codegen-consistency.test.ts`, `schema-consistency.test.ts` unchanged and green.
- **Recording (real test database, real Yoga harness):** level 0 inserts one row and a repeat moves `last_viewed_at` (pinned `now`) and keeps a raised `read_level`; levels 1 and 2 raise, never lower, never touch `last_viewed_at`; level 1 or 2 with no row writes nothing and returns false; an unknown id and a soft-deleted event write nothing and return false, no error; the keep switch off writes nothing for any level; a user with no `user_settings` row still records and no row is created; a signed-out call is `UNAUTHENTICATED`; level 3, level -1 and a malformed id are `BAD_USER_INPUT` with no query executed; the server switch off does not stop recording.
- **History read:** order latest first with the id tail on equal times; the 90-day edge (an entry at 89 days 23 h is in, at 90 days 1 h out); an ended event is in; a deleted event is out; an event the caller reported is out; another user's views never appear; a merged pair appears once at the later view, a loser of a loser and a chain over the cap behave as in 15.4, a deleted winner leaves the pair out; a Not interested event stays in history; paging with the cursor over more than one page with two entries sharing a time, no row repeated or skipped, `hasMore` true then false; `limit` 51 and each forbidden argument combination and a malformed cursor are `BAD_USER_INPUT` with no query executed; signed-out is `UNAUTHENTICATED`; `lastViewedAt` is an ISO UTC string on every item and `null` on a normal list item; query count at most 4 and series; `totalCount` is 0 and no count statement runs; no write (row counts equal over a read).
- **Switch and clear:** `keepViewHistory` default true with no row, round trip through `updateUserSettings` and `mySettings`, an input without it leaves it; `clearViewHistory` deletes only the caller's rows, sets `inputs_changed_at` (a user with no state row gets one), works with the switch off, is idempotent, leaves favorites, calendar and Not interested rows; a failure inside the transaction leaves both unchanged; changing the switch alone does not set `inputs_changed_at`.
- **Sweep:** `deleteExpiredEventViews` deletes rows older than 90 days at a pinned `now` and keeps the rest, across more than one batch; it never reads the server switch (a ratchet or a test with the variable unset and set); `notifier.test.ts`: the third step runs after a failure of another step and a failure of it makes the run fail after all steps ran.
- **Logs:** a captured `console.log` over a call and a sweep holds no event id, user id or id list.
- **Ratchet:** `discovery-switch-single-read.ratchet.test.ts` stays green (nothing in the new files reads the switch).
- After the merge (owner step, not this story): the API deploys; nothing to switch on; nothing calls `recordEventView` until the web batch ships.

## Pre-Coding Approval Gate

State: **approved by the delegate decider on 2026-12-25** (source: `decisions/s-C15-api.md#Story 15.3`; recorded in the batch decisions extract, "Gate approval 2026-12-25"). Original text: pending approval. Per the batch decision (`decisions/s-C15-api.md`, "For every story in this batch"), the decider approves an item only when a cited file and heading settle it; an item without such a source, and any change to an acceptance criterion, scope or architecture, goes to the owner.

- [ ] Scope confirmation: the API batch builds AC 1 to 8 only (`recordEventView`, `Query.events(history: true)` with its cursor, the API field of the keep switch, clear all with `inputs_changed_at`, the 90-day delete in the daily Notifier sweep); the History page, the user-menu entry, the Settings switch, the off notice, the privacy text and any client call stay unchecked tasks for `s-C15-web`; no migration; no web change except the regenerated types file; no new `.graphql` document in `apps/web`; status after dev and after review stays `in-progress`. Source: `decisions/s-C15-api.md`, "For every story in this batch" and "Story 15.3".
- [ ] Architecture and boundary confirmation: history is an argument of `Query.events` (AD-68 rule 4); writers and reader live in new files of `apps/backend/src/lib/discovery/` (mutations hand over to a function there, contracts section 3), none in `packages/domain`; `read-pipeline.ts` is not edited and the history statement imports only `MERGE_CHAIN_DEPTH_CAP` from it; the Notifier step is independent of the server switch (AD-67 rule 6, AD-68 rule 9).
- [ ] Testing plan confirmation: the cases of the Verification Plan, the row-count ratchet kept clean, the query counts pinned.
- [ ] Choices that go beyond the epic's wording, each with the source that supports it; the decider approves or sends to the owner:
  1. **`historyCursor` is a String** (contracts section 3), whose content is `<lastViewedAt>|<eventId>`, built by the client from the last item it holds, millisecond precision written by the server. The type is settled by `discovery-shared-contracts.md` section 3 (change request of the root session, 2026-12-25); only the string format is this story's choice. Source for the format: AD-68 rule 4 ("the cursor is a `historyCursor` argument and each item returns `lastViewedAt`").
  2. **Level 0 on a repeat opening keeps `read_level`.** Source: AD-68 rule 3 ("only level 0 inserts and sets `last_viewed_at`; levels 1 and 2 update `read_level` upwards"), PRD 3.22 ("deleted 90 days after the event was last opened, with its read level").
  3. **Events the caller reported are left out of History. Settled** (change request of the root session, 2026-12-25, not an owner approval). Sources: `epics.md` "Story 4.3c: Extend default event-visibility rules to exclude self-reported events from list views", and PRD section 3.9.2 "User Reporting and Event Moderation" ("The reporting user will immediately no longer see the event").
  4. **Argument conflicts are `BAD_USER_INPUT`** (`history` with a query, filter, expression, `perDayLimit`, `includeSoftDeleted`, `includeMyArchived` or an offset; a cursor without `history`), `limit` at most 50, `totalCount` 0. Source: AD-68 rule 4 ("explicit `history: true` argument, not a DSL field"), AD-65 rule 1 (the same limit as `Query.discovery`).
  5. **A change of the keep switch alone does not set `inputs_changed_at`; clearing does. Settled** (change request of the root session, 2026-12-25, not an owner approval). Sources: `discovery-shared-contracts.md` section 2.5 ("`inputs_changed_at` is set by: saved locations (15.5), clear history (15.3), personalization switch and reset (15.10). Not by `keepViewHistory`, a favorite, a calendar addition, a read or Not interested"), `epics.md` Story 15.3 ("clearing sets `inputs_changed_at`"). The spine's AD-66 rule 1 says "settings" without naming this switch; the contract reads it as personalization only.
  6. **New files in `apps/backend/src/lib/discovery/`, `user-discovery-state.ts` created here with `markDiscoveryInputsChanged(executor, userId, at)`, `read-pipeline.ts` left alone, a history-only chain walk.** Source: `discovery-shared-contracts.md` sections 2.3, 2.5, 3 (last bullet) and 5; AD-68 ("one writer module").
  7. **`recordEventView` and the history read ignore the server switch; `recordEventView` returns `false`, not an error, for an unknown or deleted event, a missing row at level 1 or 2, or the switch off.** Source: AD-68 rules 3 and 9, AD-69 rule 1.
  8. **The retention delete runs in batches** and logs only a count. Source: AD-67 rule 6, `backend-database.md` (one connection, bounded work).
- [x] Explicit approval state: **approved by delegate: decider on 2026-12-25**, source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C15-api.md#Story 15.3`
- [ ] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep found no prerequisite story for 15.3; Gate 2 found the day-grouping function and the root session kept it in this story (2026-12-25, `story-split-gate.md`); confirm only that no other gap was found.

## Testing Requirements

- [x] Integration tests (API batch): `recordEventView`, the history read, `keepViewHistory`, `clearViewHistory`, query counts, no writes on a read, authorization, logs (`apps/backend/src/schema/view-history.test.ts`); the writers and the reader (`lib/discovery/*.test.ts` beside each new file); the 90-day delete and the Notifier step. Unhappy paths: each rejected input, a missing row at level 1, a transaction failure in clear, a failing sweep step.
- [x] Ratchet tests: `auth-surface.ratchet.test.ts` stays green with the two new mutations; `discovery-switch-single-read.ratchet.test.ts` stays green; `explicit-any.ratchet.test.ts` does not rise.
- [x] Regression: the existing `events-*.test.ts` family, `resolvers.test.ts`, `events-default-order-tiebreak.test.ts`, `discovery.test.ts`, `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged and green.
- [x] Row-count ratchet: `pnpm --filter backend test` leaves no row; the tests delete the `event_views`, `user_discovery_state`, `user_settings`, event and schedule fixtures they insert.
- [ ] Web batch (unchecked here): integration tests for the History page, the settings dialog and the recording hook; unit tests for the day grouping in `packages/domain` at 100%; the three accessibility suites; one E2E for the critical flow (open an event, see it in History, clear all).
- [x] E2E in the API batch: none; no user flow exists until the web batch (`testing.md`: "E2E for critical user flows only"). State this in the Completion Notes.

## Deliverables Checklist

- [x] The two mutations, the `history` branch of `Query.events`, `Event.lastViewedAt`, `keepViewHistory`, regenerated types
- [x] The new files of `lib/discovery/` with their tests, `markDiscoveryInputsChanged`, and the Notifier's last step
- [x] `docs/infrastructure/2-backend.md` updated
- [x] Completion Notes record: the pre-coding choices as approved, the touched existing tests (if any), the query counts, and the Notifier line added to `architecture-diagram.md` and `high-level-overview.md`
- [ ] Web batch deliverables (History page, Settings, privacy text, recording hook, locale keys): **not in `s-C15-api`**

## Out of Scope

- In the API batch: the History page, the user-menu entry, the Settings switch and tab, the off notice, the privacy text, the recording hook and any client call (Tasks W1 to W5, batch `s-C15-web`).
- Using view history as a ranking signal: Stories 15.1 and 15.5 (the reads count as interest signals there; this story only stores them).
- "Not interested" writers: Story 15.8. Reset and the personalization switch (and their `inputs_changed_at` writes): Story 15.10. Saved-location writers' `inputs_changed_at` and `open_days`: Story 15.5.
- `lockUserDiscoveryState` and `claimOnDemandBuild` in `user-discovery-state.ts`: Story 15.5. `personalizationEnabled` in the settings types, the label "Privasi dan personalisasi" and the personalization panel: Story 15.10. `useDiscoveryListMode`, the Discovery pin store and `getDiscovery`: Story 15.7.
- Account deletion handling beyond the cascade: AD-68 rule 6 needs no code (the cascade removes rows on a hard delete; a soft-deleted account keeps them unused).
- Throttling of `recordEventView` beyond the one-row-per-pair bound.
- The day-grouping function is **not** a separate story (root decision above); it is Task W1.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 8 in the API batch; AC 9 to 14 in the web batch)
- [x] Required tests passing (backend with the row-count ratchet, the ratchets, the unchanged list tests)
- [x] Lint and type checks passing for `apps/backend` (including `lint:invariants`), and `pnpm --filter web build` passing
- [x] Accessibility: not applicable in the API batch (no UI change); required in the web batch (WCAG 2.2 AA, three suites)
- [x] `Query.events` list results unchanged (the regression family is green without edits to its expectations)
- [x] Status after the API batch: `in-progress` (web tasks open)

## Completion Status

- [x] Story file created 2026-12-25. Pre-Coding Approval Gate approved 2026-12-25 (delegate decider). API batch `s-C15-api` implemented 2026-12-25; status stays `in-progress` because the web tasks W1 to W5 (AC 9 to 14) are open for batch `s-C15-web` (owner decision: status after dev and after review is `in-progress`).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-25).

### Implementation Plan

- SDL as contracts section 3: `history`/`historyCursor` on `Query.events`, `Event.lastViewedAt`, `UserSettings.keepViewHistory` and the input field, the two mutations in the new `view-history.graphql`; both generated files regenerated.
- Writers in `lib/discovery/event-view-writers.ts`: level 0 is one `INSERT ... SELECT ... FROM events WHERE deleted_at IS NULL ON CONFLICT DO UPDATE` (last_viewed_at only moves up, `read_level` kept); levels 1 and 2 one `UPDATE ... GREATEST` that matches only a row below the level and inside the 90 days (a no-op writes nothing and answers `false`). `clearViewHistory` is one transaction: delete, then `markDiscoveryInputsChanged(tx, ...)` from the new `user-discovery-state.ts`.
- Reader `read-view-history.ts`: statement (a) a recursive walk (own copy, `MERGE_CHAIN_DEPTH_CAP` imported) grouped by winner with the later view, deleted and reported winners out, keyset on millisecond-truncated `viewed_at DESC, id`; statement (b) the list's projection in page order, `lastViewedAt` attached as a plain value, then the resolver's schedules and highlight hydration. `read-pipeline.ts` is not edited.
- Resolver: an early `history` branch in `Query.events` (arguments checked, then `requireAuth`, then return); `recordEventView` (validation, `readDiscoverySettings`, writer); `clearViewHistory`; one `keepViewHistory` line in `updateUserSettings`.
- Notifier: `deleteExpiredEventViews({ now })` as the last `deps` key and a last `try` block; batches of 5,000 (clamped to at least 1) by `last_viewed_at`, the cutoff repeated in the outer `DELETE`, count-only log line, no read of the server switch.

### Debug Log References

- First test run: two assertions were mine (the merged winner at 2 h sorts before the chain winner at 3 h; a leftover `user_discovery_state` row from the clear test); fixed in the test, no code change. `highlight` is a scalar in the schema (query fixed).
- `apps/infrastructure` tests fail in this sandbox before and independent of this change (see Completion Notes).

### Completion Notes List

- **Follow-up round 2026-12-25 (7 review patches, all ticked in "Review Findings"):** ✅ Resolved review findings [Low]: (1) outer DELETE repeats `last_viewed_at < cutoff`; (2) `batchSize` clamped to at least 1; (3) valid `expression` input without the swallowing catch, plus the `history` + `query` case; (4) `clearViewHistory` rollback test; (5) level 1/2 `UPDATE` needs `read_level < level` and `last_viewed_at >= cutoff`; (6) hydrate select filters soft-deleted events (`activeOnly`); (7) delete test asserts on the user's own rows.
  - **Same pattern searched in the whole story diff:** swallowed `.catch(() => undefined)` in tests (one instance, fixed); batch loops (one, fixed); other `deleted_at` filters in the history read (statement (a) already filters, only (b) lacked it); other UPDATEs that report success without a change (level 0 repeat keeps its documented behaviour: it always moves `last_viewed_at`/`updated_at` and returns `true`); exact-count assertions over a shared table (only the delete test; `view-history.test.ts` filters on its own `mine` ids). No further instance found, so no other place changed.
  - **Tests that fail without the fix:** (2) the batch-size 0/-3/0.5 test never ends on the old code; (5) the not-higher level and expired-row test; (6) the soft-delete-between-statements test (queues the update on the one connection from the `select` hook); (3) now asserts for real (`BAD_USER_INPUT` before any query). **No failing-first test is possible for (1)**: the re-view must land between the inner SELECT and the outer DELETE of one SQL statement, which a test cannot interleave. **(4) and (7) are test-only patches**: the code was already atomic and the old assertions were only fragile, so those tests pass on the old code too.
  - **AC 2 note (not an AC change):** a level 1 or 2 call that does not raise the level, or that meets an expired row, now answers `false` (before it answered `true`); AC 2 already says nothing is written and the answer is `false` when the row is gone, and says nothing about a no-op.
  - **Status:** kept `in-progress`, not `review`: the batch decision file (`s-C15-api.md`, Story 15.3) says status after dev and after review is `in-progress` because the web tasks W1 to W5 are open. The task text asked for `review`; the recorded owner decision was followed and the difference is reported.
  - **Checks:** `lint` and `build` pass (unfiltered); the unfiltered `run-check` test pass listed no failure outside `apps/infrastructure` (a later backend-only rerun hit the 20-minute tool timeout on slow network-bound profile-scraper tests in this sandbox, no failure seen); the five files this round touches or guards (`view-history.test.ts`, `delete-expired-event-views.test.ts`, `notifier.test.ts`, `auth-surface.ratchet.test.ts`, `explicit-any.ratchet.test.ts`) pass 76 of 76 with the row-count ratchet on the final code; the 37 `apps/infrastructure` failures are the same CDK asset-bundling/stale-expectation ones recorded below, in a package this round does not touch.

- **Pre-coding choices as approved (gate of 2026-12-25):** cursor string `<lastViewedAt>|<eventId>` at millisecond precision; level 0 on a repeat keeps `read_level`; reported events out of History; argument conflicts and limit above 50 are `BAD_USER_INPUT`; `keepViewHistory` alone sets no `inputs_changed_at`; new files in `lib/discovery/`, `read-pipeline.ts` untouched; recording and history ignore the server switch; the delete runs in batches and logs a count only.
- **AC 1 to 8 are implemented and tested** (`schema/view-history.test.ts`, `lib/discovery/delete-expired-event-views.test.ts`, `lambdas/notifier.test.ts`). AC 9 to 14 are the web batch and stay open (Tasks W1 to W5 unchecked).
- **Query counts (pinned by tests):** `recordEventView` 2 statements at every level (settings read + one write); `clearViewHistory` one transaction of 2; the History page at most 4 in series (measured with schedules and highlight requested), no count and no settings or timezone read; the 90-day delete one `DELETE` per batch.
- **Existing tests touched:** `lambdas/notifier.test.ts` (the handler now needs a third dep, so each existing call passes `deleteExpiredEventViews`, plus two new cases for order and failure). No expectation of any `events-*.test.ts`, `discovery.test.ts` or ratchet test was edited; all are green.
- **Docs:** `docs/infrastructure/2-backend.md` has the new section "View history (Story 15.3)"; `architecture-diagram.md` names the Notifier's 90-day delete in the node and the text. `high-level-overview.md` has no Notifier node or sentence (the diagram file itself says the overview omits the Notifier), so Task 5.2's overview half had nothing to change; no service, queue, Lambda or library was added.
- **E2E:** none in the API batch; no user flow exists until the web batch (`testing.md`).
- **Verification Plan run (unfiltered, via `run-check.ts`):** `lint` passed (8 of 8, includes `lint:invariants`); `build` passed (8 of 8, includes `pnpm --filter web build` with the regenerated web types); `test`: backend (with the row-count ratchet), web and every other package passed; **the only failures are 37 tests in `apps/infrastructure`** (`festgrid-backend-stack.test.ts`, `invariant-sweep.test.ts`), a package this story does not touch. Run alone they fail on stale expectations and missing prod env variables (for example `Expected 12 but received "12"`, a Lambda timeout `Expected 300 but received 28`, `Missing required environment variables for prod deploy`), none of which this change can influence. Flagged to the owner as pre-existing/out of scope.
- **Not committed to the sprint file:** status stays `in-progress` after dev, as the batch decision says; no `review` move.

### File List

New:
- `apps/backend/src/schema/view-history.graphql`
- `apps/backend/src/schema/view-history.test.ts`
- `apps/backend/src/lib/discovery/event-view-writers.ts`
- `apps/backend/src/lib/discovery/user-discovery-state.ts`
- `apps/backend/src/lib/discovery/read-view-history.ts`
- `apps/backend/src/lib/discovery/delete-expired-event-views.ts`
- `apps/backend/src/lib/discovery/delete-expired-event-views.test.ts`
- `apps/backend/src/lib/discovery/event-view-retention.ts`

Modified:
- `apps/backend/src/lib/discovery/read-view-history.ts` and `event-view-writers.ts` (new files above, changed again in the follow-up round; the two test files and `docs/infrastructure/2-backend.md` too)
- `apps/backend/src/schema/resolvers.ts`
- `apps/backend/src/schema/events.graphql`
- `apps/backend/src/schema/user-settings.graphql`
- `apps/backend/src/lib/discovery/index.ts`
- `apps/backend/src/lambdas/notifier.ts`
- `apps/backend/src/lambdas/notifier.test.ts`
- `apps/backend/src/generated/resolvers-types.ts`
- `apps/web/src/generated/graphql.ts`
- `docs/infrastructure/2-backend.md`
- `docs/infrastructure/architecture-diagram.md`
- `_bmad-output/implementation-artifacts/15-3-record-viewed-events-and-show-them-on-a-history-page.md`

## Change Log

- 2026-12-25: Story 15.3 created (ready-for-dev), for the API batch `s-C15-api` (AC 1 to 8) and the web batch `s-C15-web` (AC 9 to 14). Gate 2 gap (day-grouping function) kept in the story by the root session.
- 2026-12-25: Aligned with `discovery-shared-contracts.md` (pull request 468) on the root session's change request (not an owner approval): `historyCursor` is a String (`<lastViewedAt>|<eventId>`); the two mutations go in a new `view-history.graphql`; new files live in `lib/discovery/` with `user-discovery-state.ts` and `markDiscoveryInputsChanged(executor, userId, at)` created here; `read-pipeline.ts` is not edited (history has its own chain walk); the 90-day delete is the last `deps` key and last `try` block of the Notifier; the diagram and overview get the sweep step; web names follow section 4.3 and the tab is "Privasi" / "Privacy" until `personalizationAvailable` is true; gate items 3 and 5 settled with their sources.
- 2026-12-25: API batch `s-C15-api` implemented (AC 1 to 8, Tasks 1 to 6): `recordEventView`, `Query.events(history: true)` with `lastViewedAt` and the string cursor, `keepViewHistory`, `clearViewHistory` with `markDiscoveryInputsChanged`, the 90-day delete as the last Notifier step, docs, regenerated types. Status stays `in-progress` (web tasks W1 to W5 open for `s-C15-web`). Gate recorded as approved by the delegate decider.
- 2026-12-25: Follow-up round after the code review: the 7 `[Review][Patch]` items resolved (7 items; delete cutoff repeated in the outer DELETE and batch size clamped, level 1/2 update only when it raises the level inside the 90 days, hydrate select skips soft-deleted events, tests for argument conflicts, atomic clear, own-row delete assertions). Status stays `in-progress` (web tasks W1 to W5 open; batch decision "status after dev and after review: in-progress").
