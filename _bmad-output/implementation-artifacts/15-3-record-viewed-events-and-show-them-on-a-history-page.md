# Story 15.3: Record viewed events and show them on a History page

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.3
- Story key: `15-3-record-viewed-events-and-show-them-on-a-history-page`
- Status: ready-for-dev
- Process tier: Full
- Slice: C15 (wave 2, lane A), **two pull requests**: batch `s-C15-api` (this one: the API part, built first) and batch `s-C15-web` (the web part, started only after the API pull request is merged and its `deploy-infrastructure` job is green; spine AD-69 rule 5). The story stays `in-progress` after the API batch (dev and review), because the web tasks stay unchecked until `s-C15-web`.
- Depends on: 15.2 (done: tables, `readDiscoverySettings`, the two `user_settings` columns, `idx_event_views_*` indexes), 15.4 (done: the shared list module `lib/events/event-list-conditions.ts` and the winner-resolution statement in `lib/discovery/read-pipeline.ts`); UX (`ux-designs/ux-festgrid-2026-12-24/`, approved 2026-12-24). The web batch also waits for the web pull request of Story 12.6 (it edits the event page; the board does not check this).
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C15-api.md`, section "Story 15.3" (tracked source)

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
4. **History read.** `Query.events(history: true, historyCursor: HistoryCursorInput, limit)` (AD-68 rule 4; `history` is an explicit argument, not a DSL field):
   - requires auth (`UNAUTHENTICATED` otherwise; `Query.events` stays declared in `OPTIONAL_AUTH_ROOT_FIELDS` because this branch calls `requireAuth`);
   - lists only `event_views` rows of the **last 90 days** by `last_viewed_at` against the request `now` (readers filter by age too, AD-67 rule 6);
   - keeps **ended events**; leaves out **deleted** events (`deleted_at` set), hidden ones, and, as the default visibility does for the caller, events the caller reported (see Pre-Coding Approval Gate, item 3);
   - shows **a merged pair once**: every viewed id is resolved to its winner (chain, depth capped at 5, the winner step of the 15.4 pipeline, not a second copy), grouped by winner, shown at the **later** view; a winner that is deleted leaves the pair out;
   - orders by `last_viewed_at DESC, event_id` (the id of the shown event, the unique tail), pages with `historyCursor { lastViewedAt: String!, eventId: ID! }` taken from the last item the client holds (its `lastViewedAt` and `id`), `limit` default as `Query.events` and at most 50 (above 50 is `BAD_USER_INPUT`), `hasMore` from a `limit + 1` read; no `offset`;
   - every item returns `lastViewedAt` (`Event.lastViewedAt: String`, ISO 8601 UTC, a plain value attached to the row, **not** a field resolver; `null` on every other query);
   - a Not interested mark does **not** hide a viewed event (history is the user's own record); `totalCount` is `0` (no count statement);
   - the rows are the same `Event` rows as the list (same select, schedules batch and highlight attach), so `EventCard` renders them as today.
5. **History argument rules.** `history: true` with any of `query`, `filter`, `expression`, `perDayLimit`, `includeSoftDeleted`, `includeMyArchived` or a non-zero `offset`, and a `historyCursor` without `history: true`, are `BAD_USER_INPUT`, checked before any database read. A malformed cursor (not an ISO time, not a UUID) is `BAD_USER_INPUT`. `history` false or absent leaves `Query.events` exactly as it is: every existing `events-*.test.ts` passes unchanged and the SQL of the list does not change.
6. **The keep switch API field.** `UserSettings.keepViewHistory: Boolean!` and `UpdateUserSettingsInput.keepViewHistory: Boolean` through the existing `mySettings` and `updateUserSettings` (no new mutation). Default true, also with no row (the 15.2 column default and `DISCOVERY_SETTINGS_DEFAULTS`). Turning it off deletes nothing and records nothing new; deleting is the separate call of AC 7 (the web asks "Also delete the saved history?" and calls the switch first, then clear, so nothing is recorded in between). A change of the switch alone does **not** set `inputs_changed_at` (see Pre-Coding Approval Gate, item 5).
7. **Clear all.** `Mutation.clearViewHistory: Boolean!` (requires auth) deletes **every** `event_views` row of the caller and, **in the same transaction**, sets `user_discovery_state.inputs_changed_at` to the request `now` (inserting the `user_discovery_state` row first when missing, AD-67 rule 7, so a later reader sees `inputs_changed_at` after the bucket's `generated_at`; AD-66 rule 1). It works with the switch off (the off notice keeps "Clear all", PRD FR156), is idempotent (an empty history still sets the mark) and returns `true`. Favorites, calendar, Not interested and the bucket are untouched. The helper that writes `inputs_changed_at` (`markInputsChanged`, `lib/personal-data/user-discovery-state.ts`) is the one writer that Stories 15.5 and 15.10 reuse.
8. **90-day delete, independent of the server switch.** The existing daily Notifier sweep (`apps/backend/src/lambdas/notifier.ts`) gets one more step in its own `try/catch`, `deleteExpiredEventViews({ now })`, that deletes `event_views` rows with `last_viewed_at` older than 90 days (the `idx_event_views_last_viewed_at` index, batches so one run is bounded), logs the count only (no ids), and **does not read `DISCOVERY_PERSONALIZATION_ENABLED`** (AD-67 rule 6, AD-68 rule 9). A failure marks the run failed like the other sweeps and does not stop them.

### Web part (batch `s-C15-web`; unchecked in the API batch)

9. **History page.** A page `History` reached from the user menu ("Riwayat dilihat" / "Viewed history"), signed-in only, lists the last 90 days through `Query.events(history: true)` with the cursor, latest first, grouped by day ("Hari ini", "Minggu ini", then by date; the pure grouping function is a task of this story in `packages/domain`, Gate 2 decision below), infinite scroll with skeleton loading, ended events marked "Sudah selesai", empty and error states with retry as the UX table says. The page carries `ph-no-capture` (AD-68 rule 8). Next and Previous on the detail page use the order **frozen for the visit** (`fromList=history`), and **no event id appears in any URL**.
10. **Keep switch and the off notice.** Settings holds the "Keep viewing history" switch (on by default, API field of AC 6); turning it off asks "Matikan dan hapus", "Matikan, simpan riwayat" or "Batal" (the question "Also delete the saved history?"; Cancel leaves it on). With entries kept, the History page shows the off notice above the list and keeps "Hapus semua"; with nothing kept it shows the explanation and "Nyalakan riwayat". "Hapus semua" asks for confirmation and calls `clearViewHistory`.
11. **Privacy text.** The new Settings tab "Privasi dan personalisasi" carries the **owner-approved** text of `EXPERIENCE.md` ("Riwayat dilihat" paragraph; the "Personalisasi" paragraph belongs to Story 15.10), in English and Indonesian, in the same release as AC 1 to 8 reach users (it ships with the page, not before the API).
12. **Recording from the detail page.** The detail page calls `recordEventView` level 0 on open (any route: a list, Next or Previous, a direct link) and at most one further call: level 2 at 10 foreground seconds, or level 1 when the user leaves after at least 5 foreground seconds (only the level is sent, never the duration).
13. **Signed-out visitors record nothing**: no call is made, no History entry in the user menu, no Settings tab. With the keep switch off the client still opens a page without a call (the server also refuses, AC 3).
14. **Accessibility and i18n:** WCAG 2.2 AA with the three suites; every string exists in `en` and `id`; dialog traps focus and returns it; motion is `motion-safe`; both locale files pass `locales.test.ts`.

## Tasks / Subtasks

### API batch `s-C15-api`

- [ ] Task 1: Schema and generated types (AC: #1, #2, #4, #5, #6, #7)
  - [ ] 1.1 `apps/backend/src/schema/events.graphql`: `Query.events(..., history: Boolean, historyCursor: HistoryCursorInput)`, `input HistoryCursorInput { lastViewedAt: String!, eventId: ID! }`, `Event.lastViewedAt: String`; a new file `apps/backend/src/schema/event-views.graphql` (or additions to `favorites-and-calendar.graphql`) for `extend type Mutation { recordEventView(eventId: ID!, level: Int!): Boolean!  clearViewHistory: Boolean! }`; `user-settings.graphql`: `UserSettings.keepViewHistory: Boolean!`, `UpdateUserSettingsInput.keepViewHistory: Boolean`
  - [ ] 1.2 `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` (the only web file of this batch)
- [ ] Task 2: The writers and the 90-day delete (AC: #1, #2, #3, #7, #8)
  - [ ] 2.1 New folder `apps/backend/src/lib/personal-data/` (not `lib/discovery`: Story 15.5 and the later C16 edit that folder in parallel): `event-view-writers.ts` with `recordEventView({ userId, eventId, level, now })` (one statement: `INSERT ... SELECT ... FROM events WHERE id = $1 AND deleted_at IS NULL ON CONFLICT (user_id, event_id) DO UPDATE SET last_viewed_at = excluded.last_viewed_at, updated_at = ...` for level 0; `UPDATE ... SET read_level = GREATEST(read_level, $level) WHERE user_id AND event_id` for levels 1 and 2) and `clearViewHistory({ userId, now })` (one transaction: delete the rows, then `markInputsChanged`)
  - [ ] 2.2 `user-discovery-state.ts`: `ensureUserDiscoveryState(tx, userId)` (insert on conflict do nothing) and `markInputsChanged(tx, userId, now)` (sets `inputs_changed_at = GREATEST(existing, now)`); no other writer of the column exists yet
  - [ ] 2.3 `delete-expired-event-views.ts`: `deleteExpiredEventViews({ now })`, batches of a few thousand rows by the `last_viewed_at` index until a batch is short, one named constant `EVENT_VIEW_RETENTION_DAYS = 90` in this folder, read by both the sweep and the history reader (not in `packages/shared-types`: only the backend uses it)
  - [ ] 2.4 `notifier.ts`: the third step in its own `try/catch`, injected through `deps` like the two others; `notifier.test.ts` extended
- [ ] Task 3: The history read (AC: #4, #5)
  - [ ] 3.1 `apps/backend/src/lib/personal-data/read-view-history.ts`: `readViewHistoryPage({ userId, now, limit, cursor, items })` runs **two statements in series** (never concurrent, `backend-database.md`): (a) the page: the caller's `event_views` of the last 90 days, each id resolved to its winner by the 15.4 recursive statement (export the winner step from `lib/discovery/read-pipeline.ts` instead of copying it), grouped by winner with `max(last_viewed_at)`, winner not deleted and not reported by the caller, ordered `max DESC, winner id`, keyset after the cursor, `LIMIT limit + 1`; (b) the items: the shared row projection of `lib/events/event-list-conditions.ts` with `WHERE events.id IN (page ids)`, put back in page order, then the schedules batch and highlight attach as the list does; attach `lastViewedAt` in the hydrate step
  - [ ] 3.2 `resolvers.ts`: `Query.events` validates the history arguments first (AC 5), calls `requireAuth`, and returns `readViewHistoryPage` before any list code runs; the list path is not edited otherwise
  - [ ] 3.3 `recordEventView`, `clearViewHistory` resolvers, and `keepViewHistory` in `updateUserSettings` (one `if (input.keepViewHistory !== undefined)` line, no new `any`)
- [ ] Task 4: Tests (AC: #1 to #8), see "Testing Requirements"
- [ ] Task 5: Docs (AC: #8)
  - [ ] 5.1 `docs/infrastructure/2-backend.md`: a short section "View history (Story 15.3)": the two mutations, the read branch, the Notifier's 90-day step (independent of the server switch)
  - [ ] 5.2 `architecture-diagram.md` and `high-level-overview.md` are NOT changed: no service, queue, Lambda, schedule, scraper, database or library is added (the Notifier gets one step of its existing daily run). Say so in the Completion Notes
- [ ] Task 6: Verify: `pnpm --filter backend test` through the row-count ratchet, `tsc` and lint (with `lint:invariants`) of `apps/backend`, `pnpm --filter web build` (the generated web file changed)

### Web batch `s-C15-web` (stays unchecked until that batch; **not built in `s-C15-api`**)

- [ ] Task W1: `packages/domain`: the pure day-grouping function (items with `lastViewedAt`, a now and a time zone in; ordered buckets "today", "this week", then per date out; 100% unit tests with the local-day boundary and the week rule). Labels stay in the locale files (AC: #9)
- [ ] Task W2: History page, its infinite query with the cursor, skeleton, empty, error and off-notice states, `ph-no-capture`, the frozen order for Next and Previous (`fromList=history`), the user-menu entry (AC: #9, #10, #13)
- [ ] Task W3: Settings: the keep switch, the three-button dialog, "Hapus semua" with confirmation, the new tab "Privasi dan personalisasi" with the history paragraph (AC: #10, #11)
- [ ] Task W4: The recording hook on the detail page (level 0 on open, one further call at 10 s or on leaving after 5 s), nothing when signed out or the switch is off (AC: #12, #13)
- [ ] Task W5: Locale keys in `en.json` and `id.json`, accessibility and the three suites, tests (integration for the page and hook; one E2E for the critical flow open an event, see it in History, clear all) (AC: #14)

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
| `apps/backend/src/lib/discovery/read-pipeline.ts` | the winner statement is private to the file | export the winner step (a one-line export, no behaviour change) | 15.5 and 15.6 edit this folder in parallel: change only that export line |
| `apps/backend/src/lib/events/event-list-conditions.ts` | shared field map, projection, date order | read only (the history items use the projection and field map) | unchanged |
| `apps/backend/src/lambdas/notifier.ts` | two sweeps, each in its own `try/catch`, `deps` injection | a third, `deleteExpiredEventViews` | the failure rule (throw after all steps ran); Story 15.11 adds a `discovery-rebuild` branch that returns before the sweeps: do not touch its place |
| `apps/backend/src/schema/auth-surface.ratchet.test.ts` | `Query.events` is `OPTIONAL_AUTH_ROOT_FIELDS` | the two new mutations call `requireAuth` at the top (no list entry); the ratchet must stay green | both lists stay honest |
| `apps/backend/src/schema/user-settings.graphql` | `UserSettings` (with `personalizationAvailable` from 15.4) | `keepViewHistory` on the type and the input | `personalizationAvailable` stays out of the input |

### Decisions the epic leaves open (decided here; the decider checks them in the gate)

- **Argument shape of the cursor** is an input object `{ lastViewedAt, eventId }` because AD-68 rule 4 says "each item returns `lastViewedAt`" and the cursor is "a `historyCursor` argument": the client builds it from the last item it holds, so no encoded cursor and no new connection field. The write path stores `last_viewed_at` from the request `now` (millisecond precision, test-pinnable through `context.now`), so the ISO string a client holds equals the stored value; compare and order on `date_trunc('milliseconds', ...)` so a value written elsewhere with microseconds cannot skip a row.
- **Level 0 on a repeat opening keeps `read_level`** (it only moves `last_viewed_at` up); the level is the best reached, never lowered.
- **A merged pair** is grouped by winner **in the page statement**, so the cursor, `limit + 1` and the order see one row per shown event.
- **No `timezone` or `users.timezone` read** on the history branch (no date logic): a call costs at most four statements (page, items, schedules batch, highlight), the schedules and highlight ones only when requested.
- **Logs:** nothing is logged per call. The 90-day step logs the `deleted` count and its duration only; no event id, user id or id list in any log line, error message or analytics property (AD-65 rule 4, FR153). A test captures `console.log` and asserts it.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run. It lists no finding for Story 15.3 and no new prerequisite story. Its slice notes apply: C15 merges first; the Notifier's daily sweep that this story edits is not touched by the Story 15.11 branch.
- **Gate 2 (UI complexity and reusability)** was run on the web half through a subagent (persona Freya), with the EXPERIENCE.md excerpts passed in. Result: **one possible gap**, the pure function that groups history items by day ("Hari ini", "Minggu ini", then by date). The other items are **no gap**: the off notice (one inline banner, a boolean), the "Hapus semua" confirmation (`ConfirmActionDialog` in `packages/ui/src/core/confirm-action-dialog.tsx` fits), the three-button dialog (a Settings-local dialog on the `dialog.tsx` primitive; an optional second action on `ConfirmActionDialog` is a small in-story extension, not a prerequisite, one use so not generalised), the view-time hook (feature-specific; reuse `usePageVisible` of `apps/web/src/features/jobs/use-page-visible.ts`, keep the hook in `apps/web/src/features/events/`), the history list (reuses `useInfiniteScroll`, `EventCard`, the skeleton and the `favorites-content.tsx` page pattern) and the privacy tab (static text, tab registration only).
- **Decision on the day-grouping function (root session, 2026-12-25, not an owner answer):** keep it in this story, no prerequisite story. Source: `story-split-gate.md`, "Gate 2 - UI Complexity & Reusability": a split is triggered by a util that multiple components depend on, and this one has one user. It is Task W1 of the web batch, placed in `packages/domain` (pure, no React) with 100% unit tests. No `epics.md` or `sprint-status.yaml` change.
- **Lightweight guard (is anything here outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library, table or migration. Beyond the epic's wording and inside this story: the argument shape of the cursor, the keep-the-level rule, the reported-event exclusion, the `lib/personal-data` folder, the choice that a switch change alone does not set `inputs_changed_at`, and the argument-conflict rules of AC 5. They are listed in the Pre-Coding Approval Gate. Result: **no gap beyond the Gate 2 note above; no `sprint-status.yaml` entry and no `epics.md` section added.**
- Infrastructure shard check (`docs/infrastructure/2-backend.md`, `3-database.md`): no queue or Lambda change; the three-queue and AI Gateway rule is not touched; the history read runs in the API Lambda on the one `db` connection, the delete in the existing Notifier Lambda.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **no migration**. `event_views` (`last_viewed_at timestamptz`, `read_level smallint` with CHECK 0..2, unique `(user_id, event_id)`), its indexes and `user_settings.keep_view_history` exist since Story 15.2; `user_discovery_state.inputs_changed_at` exists.
- Contracts and alignment:
  - `timestamptz last_viewed_at` is a `Date` in Drizzle and an ISO 8601 UTC string in GraphQL (`Event.lastViewedAt: String`, `HistoryCursorInput.lastViewedAt: String!`); the cursor is parsed with a strict ISO check and compared at millisecond precision.
  - `read_level smallint` is a `number` in Drizzle; the mutation takes `Int!` and validates `0..2` before the database (the CHECK is the backstop, never the validator).
  - `keep_view_history boolean` to `UserSettings.keepViewHistory: Boolean!` (not null in the column, so never null in the type); `UpdateUserSettingsInput.keepViewHistory: Boolean` optional.
  - `Event.lastViewedAt` is nullable (only the history branch sets it); web generated types change by codegen only.
- Required TypeScript changes: the generated backend and web types; the new input type; the writers' types. No change in `packages/shared-types` or `packages/domain` in the API batch.
- Backward compatibility and rollout: purely additive; a merge to `master` deploys the API (and the Notifier step, which starts deleting rows older than 90 days: there are none before the first recording). Old web code ignores the new fields and mutations (AD-69 rule 5: the API before the web). The History page and the recording call ship in the web batch; until then nothing calls `recordEventView`.
- Verification: the tests below on the real test database; `codegen-consistency.test.ts` and `schema-consistency.test.ts`; the query counts of "Query plan".

### Query plan (one connection per Lambda; counted by a test)

- `recordEventView` level 0: `readDiscoverySettings` (1 `SELECT`) + one `INSERT ... SELECT ... ON CONFLICT` = 2 statements; levels 1 and 2: the settings read + one `UPDATE` = 2 (the switch is checked for every level: with it off the row of an earlier opening is not touched either, AC 3).
- `clearViewHistory`: one transaction, 3 statements (delete, ensure state row, mark).
- History page: at most 4 statements, in series (page, items, schedules batch when requested, highlight when requested). No settings read, no timezone read, no count.
- The 90-day delete: one `DELETE` per batch, in series.

### State management and async loaders (web batch)

- **Server State (React Query):** the history infinite query (cursor from the last item), the `recordEventView` mutation (fire and forget, errors swallowed, never a toast), the `updateUserSettings` and `clearViewHistory` mutations; every query that needs a user is `enabled: !!session`.
- **URL State (nuqs):** none for the list. The detail page carries only `fromList=history`; **no event id in any URL**.
- **Client Global State (zustand):** one small store for the order frozen for the visit (the ids of the History list as shown, used by Next and Previous), keyed by user id, cleared on sign-out; it is not the Discovery pin store of Story 15.7.
- **Loaders:** Non-Blocking for the History load (skeleton cards) and for infinite scroll (a localized spinner); Blocking for "Hapus semua" and "Matikan dan hapus" (critical mutations, full-screen overlay as the UI invariants say).
- **Analytics (AD-5):** no event is added. The History page carries `ph-no-capture` and no id, list or interest is sent to PostHog (AD-68 rule 8, FR156).

### Locale keys (web batch, `apps/web/locales/en.json` and `id.json`; names are the proposal, the web batch finalises them; Indonesian wording where the UX gives it is quoted, the rest is `[ASSUMPTION]` for the owner's tone)

- `UserMenu.history` ("Viewed history" / "Riwayat dilihat").
- `HistoryPage`: `title`, `groupToday` ("Today" / "Hari ini"), `groupThisWeek` ("This week" / "Minggu ini"), `ended` ("Ended" / "Sudah selesai"), `clearAll` ("Clear all" / "Hapus semua"), `clearConfirmTitle`, `clearConfirmBody`, `clearConfirmAction`, `cleared` (toast), `empty` ("Events you open will appear here" / "Acara yang Anda buka akan muncul di sini"), `offNoticeTitle`, `offNoticeBody`, `turnOn` ("Turn on history" / "Nyalakan riwayat"), `offEmpty`, `loadError`, `retry`, `loadingMore`.
- `AccountSettings` (history panel and tab): `historyPanelTitle`, `keepHistoryLabel` ("Keep viewing history"), `keepHistoryHelp`, `historyLink`, `turnOffDialogTitle` ("Also delete the saved history?"), `turnOffAndDelete` ("Turn off and delete" / "Matikan dan hapus"), `turnOffKeep` ("Turn off, keep history" / "Matikan, simpan riwayat"), `turnOffCancel` ("Cancel" / "Batal"), `privacyTabLabel` ("Privacy and personalization" / "Privasi dan personalisasi"), `privacyHistoryText` (the owner-approved paragraph of `EXPERIENCE.md`, copied unchanged).

### Package boundaries

- **API batch:** everything is DB-coupled (Drizzle, the one `db`), so it lives in `apps/backend/src/lib/personal-data/` and the resolvers, **not** in `packages/domain` (project-context Code Organization). No `packages/ui`, no zod (ajv is not needed: the limits are checked in the resolver), no react-query, no Firebase. `@festgrid/graphql-select` is used as it is.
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

- New (API batch): `apps/backend/src/lib/personal-data/{event-view-writers,user-discovery-state,read-view-history,delete-expired-event-views,index}.ts` (+ tests), `apps/backend/src/schema/event-views.graphql` (or additions), `apps/backend/src/schema/event-views.test.ts`.
- Modified (API batch): `apps/backend/src/schema/resolvers.ts`, `events.graphql`, `user-settings.graphql`, `apps/backend/src/lib/discovery/read-pipeline.ts` (one export), `apps/backend/src/lambdas/notifier.ts` and its test, `schedule-display-columns-write-ratchet.test.ts` (only if the new reader names display columns), the two generated files, `docs/infrastructure/2-backend.md`.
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

- [ ] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (and `frontend-ui.md` for the web batch): one connection per Lambda, unique order tail, AD-7 authorization, row-count ratchet
- [ ] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [ ] Architecture spine `festgrid-architecture-spine.md`: AD-64, AD-66, AD-67, AD-68, AD-69 (AD-1/AD-2: the history read is an argument of `Query.events`, as AD-68 rule 4 says; AD-8: history tables are deleted, not soft-deleted)
- [ ] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

API batch:
- `apps/backend/src/lib/personal-data/` (new): `event-view-writers.ts`, `user-discovery-state.ts`, `read-view-history.ts`, `delete-expired-event-views.ts`, `index.ts`, and tests.
- `apps/backend/src/schema/resolvers.ts`: the `history` branch of `Query.events`; `recordEventView`, `clearViewHistory`; `keepViewHistory` in `updateUserSettings`.
- `apps/backend/src/schema/events.graphql`, a new `event-views.graphql`, `user-settings.graphql`; generated `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts`.
- `apps/backend/src/lib/discovery/read-pipeline.ts`: one export of the winner step only.
- `apps/backend/src/lambdas/notifier.ts` and `notifier.test.ts`.
- `docs/infrastructure/2-backend.md`.
- Not touched: `packages/database` (no migration), `packages/domain`, `packages/shared-types`, `packages/ui`, `apps/web` code, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`, `architecture-diagram.md`.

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
- **Ratchet:** `discovery-switch-single-read.ratchet.test.ts` stays green (nothing in `lib/personal-data` reads the switch).
- After the merge (owner step, not this story): the API deploys; nothing to switch on; nothing calls `recordEventView` until the web batch ships.

## Pre-Coding Approval Gate

State: **pending approval**. Per the batch decision (`decisions/s-C15-api.md`, "For every story in this batch"), the decider approves an item only when a cited file and heading settle it; an item without such a source, and any change to an acceptance criterion, scope or architecture, goes to the owner.

- [ ] Scope confirmation: the API batch builds AC 1 to 8 only (`recordEventView`, `Query.events(history: true)` with its cursor, the API field of the keep switch, clear all with `inputs_changed_at`, the 90-day delete in the daily Notifier sweep); the History page, the user-menu entry, the Settings switch, the off notice, the privacy text and any client call stay unchecked tasks for `s-C15-web`; no migration; no web change except the regenerated types file; no new `.graphql` document in `apps/web`; status after dev and after review stays `in-progress`. Source: `decisions/s-C15-api.md`, "For every story in this batch" and "Story 15.3".
- [ ] Architecture and boundary confirmation: history is an argument of `Query.events` (AD-68 rule 4); writers and reader live in `apps/backend/src/lib/personal-data/`, none in `packages/domain`; the 15.4 winner step is reused, not copied; the Notifier step is independent of the server switch (AD-67 rule 6, AD-68 rule 9).
- [ ] Testing plan confirmation: the cases of the Verification Plan, the row-count ratchet kept clean, the query counts pinned.
- [ ] Choices that go beyond the epic's wording, each with the source that supports it; the decider approves or sends to the owner:
  1. **Cursor is an input object `{ lastViewedAt, eventId }`** built from the last item, with millisecond precision written by the server. Source: AD-68 rule 4 ("the cursor is a `historyCursor` argument and each item returns `lastViewedAt`").
  2. **Level 0 on a repeat opening keeps `read_level`.** Source: AD-68 rule 3 ("only level 0 inserts and sets `last_viewed_at`; levels 1 and 2 update `read_level` upwards"), PRD 3.22 ("deleted 90 days after the event was last opened, with its read level").
  3. **Events the caller reported are left out of History**, as the default visibility leaves them out of the list. Source: `epics.md` Story 15.3 ("deleted and hidden out") read with `buildDefaultEventVisibilityConditions` (`isReportedByCurrentUser`). If the decider cannot settle "hidden", this goes to the owner.
  4. **Argument conflicts are `BAD_USER_INPUT`** (`history` with a query, filter, expression, `perDayLimit`, `includeSoftDeleted`, `includeMyArchived` or an offset; a cursor without `history`), `limit` at most 50, `totalCount` 0. Source: AD-68 rule 4 ("explicit `history: true` argument, not a DSL field"), AD-65 rule 1 (the same limit as `Query.discovery`).
  5. **A change of the keep switch alone does not set `inputs_changed_at`; clearing does.** Source: `epics.md` Story 15.3 AC 3 ("clearing sets `inputs_changed_at`"), against AD-66 rule 1 ("set by the location, settings, reset and clear-history writers"); the entries kept after "turn off, keep" still count as signals, so the bucket's inputs did not change. If the decider reads "settings writer" as including this switch, this goes to the owner.
  6. **New folder `apps/backend/src/lib/personal-data/`** (not `lib/discovery`) and `markInputsChanged` as the one writer of `inputs_changed_at` that Stories 15.5 and 15.10 reuse. Source: AD-68 ("one writer module"), slice C15/C16 overlap note (`epic-11-12-execution-slices.md`).
  7. **`recordEventView` and the history read ignore the server switch; `recordEventView` returns `false`, not an error, for an unknown or deleted event, a missing row at level 1 or 2, or the switch off.** Source: AD-68 rules 3 and 9, AD-69 rule 1.
  8. **The retention delete runs in batches** and logs only a count. Source: AD-67 rule 6, `backend-database.md` (one connection, bounded work).
- [ ] Explicit approval state: **pending approval** (default for a new story; the decider records the approval here with its source before any code)
- [ ] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep found no prerequisite story for 15.3; Gate 2 found the day-grouping function and the root session kept it in this story (2026-12-25, `story-split-gate.md`); confirm only that no other gap was found.

## Testing Requirements

- [ ] Integration tests (API batch): `recordEventView`, the history read, `keepViewHistory`, `clearViewHistory`, query counts, no writes on a read, authorization, logs (`apps/backend/src/schema/event-views.test.ts`); the writers and the reader (`lib/personal-data/*.test.ts`); the 90-day delete and the Notifier step. Unhappy paths: each rejected input, a missing row at level 1, a transaction failure in clear, a failing sweep step.
- [ ] Ratchet tests: `auth-surface.ratchet.test.ts` stays green with the two new mutations; `discovery-switch-single-read.ratchet.test.ts` stays green; `explicit-any.ratchet.test.ts` does not rise.
- [ ] Regression: the existing `events-*.test.ts` family, `resolvers.test.ts`, `events-default-order-tiebreak.test.ts`, `discovery.test.ts`, `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged and green.
- [ ] Row-count ratchet: `pnpm --filter backend test` leaves no row; the tests delete the `event_views`, `user_discovery_state`, `user_settings`, event and schedule fixtures they insert.
- [ ] Web batch (unchecked here): integration tests for the History page, the settings dialog and the recording hook; unit tests for the day grouping in `packages/domain` at 100%; the three accessibility suites; one E2E for the critical flow (open an event, see it in History, clear all).
- [ ] E2E in the API batch: none; no user flow exists until the web batch (`testing.md`: "E2E for critical user flows only"). State this in the Completion Notes.

## Deliverables Checklist

- [ ] The two mutations, the `history` branch of `Query.events`, `Event.lastViewedAt`, `keepViewHistory`, regenerated types
- [ ] `lib/personal-data/` with its tests, and the Notifier's third step
- [ ] `docs/infrastructure/2-backend.md` updated
- [ ] Completion Notes record: the pre-coding choices as approved, the touched existing tests (if any), the query counts, and that the infrastructure diagram needed no change
- [ ] Web batch deliverables (History page, Settings, privacy text, recording hook, locale keys): **not in `s-C15-api`**

## Out of Scope

- In the API batch: the History page, the user-menu entry, the Settings switch and tab, the off notice, the privacy text, the recording hook and any client call (Tasks W1 to W5, batch `s-C15-web`).
- Using view history as a ranking signal: Stories 15.1 and 15.5 (the reads count as interest signals there; this story only stores them).
- "Not interested" writers: Story 15.8. Reset and the personalization switch (and their `inputs_changed_at` writes): Story 15.10. Saved-location writers' `inputs_changed_at` and `open_days`: Story 15.5.
- Account deletion handling beyond the cascade: AD-68 rule 6 needs no code (the cascade removes rows on a hard delete; a soft-deleted account keeps them unused).
- Throttling of `recordEventView` beyond the one-row-per-pair bound.
- The day-grouping function is **not** a separate story (root decision above); it is Task W1.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [ ] AC satisfaction (AC 1 to 8 in the API batch; AC 9 to 14 in the web batch)
- [ ] Required tests passing (backend with the row-count ratchet, the ratchets, the unchanged list tests)
- [ ] Lint and type checks passing for `apps/backend` (including `lint:invariants`), and `pnpm --filter web build` passing
- [ ] Accessibility: not applicable in the API batch (no UI change); required in the web batch (WCAG 2.2 AA, three suites)
- [ ] `Query.events` list results unchanged (the regression family is green without edits to its expectations)
- [ ] Status after the API batch: `in-progress` (web tasks open)

## Completion Status

- [ ] Story file created 2026-12-25; status `ready-for-dev`. The Pre-Coding Approval Gate is pending.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-25).

### Implementation Plan

(filled by the dev session)

### Debug Log References

### Completion Notes List

### File List

## Change Log

- 2026-12-25: Story 15.3 created (ready-for-dev), for the API batch `s-C15-api` (AC 1 to 8) and the web batch `s-C15-web` (AC 9 to 14). Gate 2 gap (day-grouping function) kept in the story by the root session.
