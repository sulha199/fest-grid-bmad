# Story 15.10: Control personalization in Settings

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.10
- Story key: `15-10-control-personalization-in-settings`
- Status: in-progress
- Process tier: Full
- Slice: C17 (wave 3). **Two pull requests.** The API part (AC 1 to 14, Tasks 1 to 9) is built in batch `s-C17-api`, the first pull request of the slice. The web part (AC 15 to 21, Tasks 10 to 14) is batch `s-C17-web`, a second pull request that starts only after the API pull request is merged and its `deploy-infrastructure` job is green (AD-69 rule 5: the API is deployed before the web). The web tasks stay unchecked in the API batch. After dev and after review the status is `in-progress` (decisions file), not `review`.
- Depends on: 15.5 (done: `lockUserDiscoveryState`, `claimOnDemandBuild`, `writeUserBucket`, `readDiscoverySettings`, `isPersonalizationOnFor`), 15.3 (done: `markDiscoveryInputsChanged`, the Privacy settings page `/settings/privacy`, the keep switch), 15.8 (in progress, API part built on this branch: `event_not_interested` and its one writer file), 15.9 (in progress, API part built on this branch: the discovered record in `record-discovery-read.ts`). The web part also depends on 15.7 (backlog: the pinned list store `discovery-list-store.ts` with `clear()`, the `personalizationAvailable` field in the web settings documents).
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md`, sections "For every story in this batch" and "Story 15.10" (tracked source; the batch's disposable extract is not cited)
- Shared contracts: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.3 to 2.6, 3, 4.2 to 4.5, 5 and 6. This story may add to a shape there; it may not rename, retype or duplicate one. When that file and the spine disagree, the spine wins. This story adds one sentence to section 2.6 (AC 5).

## Story

As a user,
I want to turn personalization off or reset it,
so that I decide what is used.

## Acceptance Criteria

Source: `epics.md`, "Story 15.10" (two criteria, split here into the API part AC 1 to 14 and the web part AC 15 to 21), AD-64 rule 4, AD-66 rules 1 and 6, AD-67 rule 7, AD-68 rules 1 and 2, AD-69 rules 1 and 3, PRD 3.21 "Controls and Data" (FR153) and "Discovered and Not Interested" (FR152), contracts 2.5, 3, 4.3, 4.4, 4.5, UX `EXPERIENCE.md` (Settings, Reset, Privacy text). AC 2 to 14 spell out what those rules already require, so that the contract is complete and testable.

### API part (batch `s-C17-api`)

1. **The field and the mutation in GraphQL (contracts section 3).** `user-settings.graphql`: `personalizationEnabled: Boolean!` on `UserSettings` and `personalizationEnabled: Boolean` on `UpdateUserSettingsInput` (the same two places as `keepViewHistory`; `personalizationAvailable` stays read-only and is **not** added to the input). `discovery.graphql`: `resetPersonalization: Boolean!` in a new `extend type Mutation` block at the end of the file (after the one of `nextDiscoveryBatch`), with a comment naming the story, AD-68 rule 2 and what it deletes. Names and types exactly as in contracts section 3. `mySettings` and `updateUserSettings` return the stored value (the column default is `true`; a user with no row gets the row created by `getOrCreateUserSettings`, as today). `personalizationEnabled: null` in the input means "no change", as for `keepViewHistory`.
2. **Turning personalization off or on, one transaction (AD-68 rule 2; epic AC 1; contracts 2.5).** When `updateUserSettings` carries a non-null `personalizationEnabled`, the resolver (still `requireAuth` first, user id from the context only, `hidePastEventsAfterDays` validated first) hands the whole update to one function in `lib/discovery`, `personalization-controls.ts`, which runs **in one `db.transaction`, every statement on `tx`** (the API's `db` is one connection: a read through `db` inside an open transaction waits for it forever):
   1. `lockUserDiscoveryState(tx, userId)` first (the one lock that serializes this, the bucket writer and the reset: AD-64 rule 4 "Off and reset take the same lock");
   2. read the stored value with `readDiscoverySettings(userId, tx)`;
   3. update `user_settings` with the fields the caller sent (`hidePastEventsAfterDays`, `pushNotificationsEnabled`, `keepViewHistory`, `personalizationEnabled`, `updated_at`) and read the row back;
   4. when the new value is `false`: delete the user's `discovery_buckets` row (`deleteUserBucket(tx, userId)` in `user-bucket-store.ts`, AC 4), **whether or not the value changed** (idempotent: a repeated "off" leaves no bucket);
   5. when the value **changed** (on to off, or off to on): `markDiscoveryInputsChanged(tx, userId, now)` (epic AC 1: "the settings writer sets `inputs_changed_at`"; contracts 2.5 lists "personalization switch and reset (15.10)"). A repeat of the same value sets nothing.
   `now` is `resolveRequestNow(context)`, never `new Date()` inside the function. A call **without** `personalizationEnabled` keeps the existing path of the resolver unchanged (no transaction, no new statement, no lock): `keepViewHistory`, `hidePastEventsAfterDays` and `pushNotificationsEnabled` still never set `inputs_changed_at` and never delete a bucket (contracts 2.5). The return value is the same `UserSettings` shape as today.
3. **What a user with the switch off or on sees afterwards (AD-65 rule 7; contracts 4.5), proven end to end.** After "off": the bucket row is gone, `Query.discovery` answers `source: DATE` with no ids (signed in), `refreshDiscoveryBucket` and `nextDiscoveryBatch` answer as "not available" (no build, empty), a build that was already running is **not written** (`writeUserBucket` returns `REVOKED` because it rechecks the setting under the same lock: already built in Story 15.5; this story proves it with a test). After "on" again: no bucket row exists, the next first read builds inline, and because `inputs_changed_at` is later than the last on-demand claim the build **skips the 30 minutes** (never the daily cap; AD-66 rule 6), as the rule says for "a change of settings". Not interested marks, `discovered_ids`, history, favorites and the calendar are **not touched** by off or on (only reset deletes marks and the record).
4. **`deleteUserBucket(tx, userId)` in `user-bucket-store.ts`.** The bucket writer file already owns every `discovery_buckets` write (`user-bucket.ratchet.test.ts` lists it); the delete goes there, takes a `Tx`, deletes the row of that user only (the anonymous row has `user_id` null and is never matched) and returns nothing. No other file deletes from `discovery_buckets`. It is exported from `index.ts` (appended at the end, contracts 5).
5. **The reset (AD-68 rule 2; FR153; epic AC 2).** `Mutation.resetPersonalization: Boolean!`: the resolver calls `requireAuth(context)` as its **first top-level statement** (the auth ratchet reads it there; no `PUBLIC_ROOT_FIELDS` entry), takes the user id from the context only, and hands over to `resetPersonalization({ userId, now })` in `personalization-controls.ts`. One `db.transaction`, every statement on `tx`, in this order:
   1. `lockUserDiscoveryState(tx, userId)` (inserts the row when missing, then `FOR UPDATE`);
   2. `deleteUserBucket(tx, userId)`;
   3. `deleteAllNotInterested(tx, userId)` in `not-interested-writers.ts` (the file whose header said "Story 15.10's reset adds its delete here", now "deletes through it"; it takes a `Tx`; the file still names no state table or column);
   4. `resetDiscoveryState(tx, userId, now)` in `user-discovery-state.ts` (the one writer of that table): one `UPDATE` that sets `reset_at` to `now` (never backwards: `GREATEST` with a stored later value), `discovered_ids` to the empty array, `inputs_changed_at` to `now` (never backwards, as `markDiscoveryInputsChanged`) and `updated_at`.
   It returns `true`. It leaves **history** (`event_views`), favorites, calendar additions, saved locations, `open_days`, `last_opened_at`, the on-demand budget columns (`last_on_demand_build_at`, `on_demand_day`, `on_demand_count`), the daily-failure columns, the user's settings (the switch keeps its value) and the anonymous bucket untouched. It is idempotent (a second call changes only the times). It works **whatever the server switch and the user's setting say** (a deletion the user asks for is never refused; contracts 4.5 lists no restriction for it). A reset spends no on-demand slot. After a reset, the next first read builds inline (no row) and skips the 30 minutes (`inputs_changed_at` is later than the last claim), never the daily cap.
   The text of contracts **2.6** gets one added sentence: the discovered write compares `reset_at` (AC 6). The text of 2.5 needs no change (`reset_at` and `discovered_ids` already name this story as their writer or clearer).
6. **The discovered write respects the reset (owner answer, relayed 2026-12-26; closes the deferred-work entry of Story 15.9).** In `record-discovery-read.ts` the single discovered upsert gets one more condition **in the same statement**: its `DO UPDATE` runs only when `user_discovery_state.reset_at IS NULL OR user_discovery_state.reset_at <= <the read's now>`. A read whose `now` is **before** the stored `reset_at` writes nothing (the same rule as the bucket writer, AD-64 rule 4: "`reset_at` is not later than `generated_at`"); a read that started at or after the reset writes as before. No extra statement, no lock, no change of the statement count, and the open-days part is unchanged. The insert branch (no row yet) needs no guard: a reset always leaves a row. The write still never fails the list and the ratchet of Story 15.9 (`record-discovery-read.ts` never names `inputs_changed_at`, `discovery_buckets` or `on_demand_`) stays green; the file may name `reset_at`. A test pins both sides (read at T, reset at T plus 1 s: nothing written; read at T plus 1 s: written).
7. **Auth, input and the server switch (AD-7; security.md; contracts 4.5).** Both the mutation and the changed settings path require a session: signed out gives `UNAUTHENTICATED` and **zero** statements. The settings write is accepted **with the server switch off** (the controls are hidden then, but a stored value and an opt-out must always be writable; nothing is built or deleted beyond rule 2 and nothing reads the switch here). `resetPersonalization` takes no argument, so there is no input to check. Neither function reads `process.env`; the switch is read only in `env.ts` (the switch ratchet stays green).
8. **Order of failures and atomicity.** `hidePastEventsAfterDays` is validated before any statement (as today, `BAD_REQUEST`). In the transaction of AC 2 and AC 5 any failure rolls everything back: no half state where the setting is off but the bucket remains, or the marks are deleted but `reset_at` is not set. A test forces the last statement of each transaction to fail through a seam in the repo's setter convention (`setPersonalizationFailureForTest(step | null)`, or the equivalent the dev chooses that keeps production code free of test branches except the one seam) and asserts nothing changed.
9. **Concurrency with a build (AD-64 rule 4).** A build that read its inputs before the reset or before the switch went off and writes after is `REVOKED` and writes no row (`writeUserBucket`, Story 15.5, unchanged); a test runs the two orders (build then reset, reset then a build with `generatedAt` before `reset_at`) through `writeUserBucket` and asserts no row remains, and that a build whose `generatedAt` is **at or after** `reset_at` is written.
10. **Statement counts (backend-database.md "One connection per Lambda").** Counted with `enableQueryDebug` / `getExecutedQueryCount`, the numbers written in the tests with the list: `updateUserSettings` **without** `personalizationEnabled` is **unchanged** (the existing path; a test pins the count before and after the change); with it, one transaction (about seven statements: the settings row creation, the lock insert and select, the settings read, the update, the bucket delete, the mark; the dev measures and writes the real number); `resetPersonalization` about six (lock insert and select, bucket delete, marks delete, state update). Nothing runs in parallel on `db` or `tx` (`Promise.all` is forbidden in `lib/discovery` by the ratchet).
11. **Ratchets (AD-69 rule 5).** A new source-scan test `lib/discovery/personalization-controls.ratchet.test.ts`, in the style of `not-interested.ratchet.test.ts` (comments stripped, a negative control per rule), pins: `personalization-controls.ts` writes no table itself (no `INSERT INTO`, `UPDATE`, `DELETE FROM`, `.insert(`, `.update(`, `.delete(` of `discovery_buckets`, `user_discovery_state`, `event_not_interested`, which go through their writer files; the `user_settings` update is the one allowed write), opens one `db.transaction` per function, calls `lockUserDiscoveryState` before any other statement in it, never reads `process.env`, has no `Promise.all`; the resolvers `Mutation.resetPersonalization` and the settings branch call `requireAuth` first and hand over to the function with no raw statement. The existing `user-bucket.ratchet.test.ts` (bucket and state writers), `not-interested.ratchet.test.ts`, the auth, switch and read-pipeline ratchets, `row-level-security.test.ts` stay green **with no edit** (the writers named there are the files this story extends). Logs: one line per call, `discovery_personalization_changed` (`action`: `OFF`, `ON`, `UNCHANGED`) and `discovery_personalization_reset`, with `durationMs`, **no user id, no event id, no count of marks or ids** (a count of a user's marks is a profile signal; only the fact and the duration).
12. **Account rules.** No change to account deletion: the tables already cascade (`discovery_buckets`, `user_discovery_state`, `event_not_interested` have `ON DELETE CASCADE`, migration 0114; soft delete keeps them unused, FR153).
13. **No migration; GraphQL addition only; generated types; docs; legal check.** No change in `packages/database` (`user_settings.personalization_enabled` and `user_discovery_state.reset_at`, `discovered_ids`, `inputs_changed_at` exist since migration 0114; contracts 1: "A story that thinks it does stops and asks"), nothing under `packages/domain`, no change to `Query.events`. Run `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` (never merged by hand: on a conflict take either side and run codegen again). **No new `.graphql` document in `apps/web`** (decisions file). `codegen-consistency.test.ts` and `schema-consistency.test.ts` are green. `docs/infrastructure/2-backend.md` gets a section "Personalization switch and reset (Story 15.10)"; `architecture-diagram.md` and `high-level-overview.md` are **not** changed (no service, queue, Lambda, schedule, database, hosting provider or library is added): say so in the Completion Notes. `deferred-work.md` gets the "Deferred items" below and a line that records the entry this story closes (the reset race of Story 15.9). Legal documents (`CLAUDE.md` section 8): the API part adds no new kind of data (the column, the record and the marks exist since Stories 15.2, 15.8 and 15.9), a delete path and a setting that nobody can reach until the web part and the server switch (off by default, on only after the counsel review), and the owner-approved privacy text is the web batch's (decisions file: "the legal and privacy text are batch `s-C17-web`"), so the expected result for this batch is **`Legal docs: no change`** with that reason in the Completion Notes; the dev checks the triggers against the real diff and, if one applies, updates the four files instead.
14. **Row hygiene in tests (testing.md "Backend Tests Must Not Leave Rows").** Every test that creates a user, a `user_settings` row (any authenticated `mySettings` or `updateUserSettings` creates one), a state row, a bucket, a mark or an event removes what it made (`lib/test-support/user-settings-cleanup.ts`, snapshot-then-delete-created-since); `pnpm --filter backend test` runs through the row-count ratchet.

### Web part (batch `s-C17-web`, started after the API pull request is merged and deployed)

15. **The panel (epic AC 1 and 2; UX "Settings"; contracts 4.3).** `apps/web/src/app/[locale]/settings/privacy/personalization-panel.tsx`, the **first child** of `PrivacyContent` (Story 15.3 left that place), shown **only when `mySettings.personalizationAvailable` is true** (a signed-in user; the page and the history panel stay for everyone; with the switch off the panel is not in the DOM). It holds the switch "Personalisasi" (on by default, reads `personalizationEnabled`, no `Switch` of its own: the shared `@/components/ui/switch`), a short text of what is used (AC 18), and the button "Atur ulang personalisasi". Turning the switch **off** saves at once (no confirmation: it is reversible and deletes only the bucket), turning it on saves at once. The title of the page follows contracts section 7 (owner): "Privasi" while `personalizationAvailable` is false, "Privasi dan personalisasi" once true (the page's title key and its test change here).
16. **The documents.** The two existing documents of `apps/web/src/features/settings/` gain the field: `queries.graphql` (`getMySettings`: `personalizationAvailable` if Story 15.7 has not added it, and `personalizationEnabled`), `mutations.graphql` (`updateUserSettings`: `personalizationEnabled` in the selection; the input already takes the variable). A new document `reset-personalization.graphql` holds `mutation resetPersonalization { resetPersonalization }`. A hook `use-personalization-controls.ts` (beside the history hook) exposes `useSetPersonalizationEnabled` and `useResetPersonalization` (React Query mutations over the generated hooks), and after a successful switch **off**, a successful switch **on** and a successful reset it does, in this order: `clear()` of the pinned discovery list store (Story 15.7, contracts 4.2: "15.10 off and reset"), invalidation of the `['discovery']` queries (never `['events']`), and `queryClient.setQueryData` or invalidation of `getMySettings`. It never puts an id in a URL, an analytics property or a log.
17. **Reset: confirmation, then toast (UX "Reset").** The button opens the existing `ConfirmActionDialog` of `@festgrid/ui` (`packages/ui/src/core/confirm-action-dialog.tsx`: title, description, `confirmVariant: 'destructive'`; no new dialog component), whose description says what is deleted (the order, the "not interested" choices, the discovered record) and what stays (favorites, calendar, history). Confirm runs the mutation and, on success, shows the toast "Personalisasi diatur ulang" (`[ASSUMPTION]` in the UX file, not yet owner-confirmed: the dev records it as assumed in the Completion Notes). Cancel and Escape change nothing; the focus returns to the button. A failure keeps the page as it was and shows an error toast; the switch and the button show no half state.
18. **Text and translations (AD-6, contracts 4.3).** Namespace `PersonalizationSettings`, owner Story 15.10, in `apps/web/locales/en.json` and `id.json` (every key in both). Keys and the start texts (Indonesian is the language of the product; the paragraph of "what is used" is the owner-approved text of `EXPERIENCE.md` and is **not** reworded):
    - `pageTitle`: "Privasi dan personalisasi" / "Privacy and personalization";
    - `panelTitle`: "Personalisasi" / "Personalization";
    - `switchLabel`: "Personalisasi urutan Temukan" / "Personalize the Discover order";
    - `switchHelp`: "Saat dimatikan, daftar Temukan memakai urutan tanggal dan daftar Anda yang tersimpan dihapus." / "When off, the Discover list uses date order and your stored list is deleted.";
    - `usedText`: the owner-approved paragraph, "urutan Temukan memakai favorit, kalender, acara yang Anda baca, acara yang Anda tandai tidak tertarik, dan lokasi tersimpan. Kami tidak memakai akun yang Anda ikuti dan tidak menebak agama atau kesehatan Anda. Anda bisa mematikan atau mengatur ulang kapan saja." / "the Discovery order uses your favorites, calendar, events you read, events you marked not interested and saved locations. We do not use the accounts you follow and do not guess your religion or health. You can turn it off or reset it at any time.";
    - `resetButton`: "Atur ulang personalisasi" / "Reset personalization";
    - `resetDialogTitle`: "Atur ulang personalisasi?" / "Reset personalization?";
    - `resetDialogBody`: "Ini menghapus daftar Temukan Anda, pilihan \"tidak tertarik\" dan catatan acara yang sudah ditemukan. Favorit, kalender, dan riwayat dilihat tidak dihapus." / "This deletes your Discover list, your \"not interested\" choices and the record of discovered events. Favorites, calendar and viewing history are kept.";
    - `resetConfirm`: "Atur ulang" / "Reset"; `resetCancel`: "Batal" / "Cancel";
    - `resetDone`: "Personalisasi diatur ulang" / "Personalization was reset";
    - `resetError`, `saveError`: "Gagal menyimpan. Coba lagi." / "Could not save. Try again.".
    The dev confirms the final wording against `EXPERIENCE.md` and the existing `PrivacySettings` tone; any text the owner has not approved is recorded as assumed. `en.json` and `id.json` key parity is checked by the locale test that exists for the other namespaces.
19. **Analytics (AD-5; contracts 4.4).** One event: **`personalization_turned_off`**, **no properties** (not the user id, not a list, not a count), captured once, after the save of the switch to `false` succeeds, through `capturePostHogEvent` of `@festgrid/analytics` (features never call the PostHog SDK directly). No event for turning on, for reset or for a failed save. It ships in the same release as the personalized list (AD-69 rule 3). The panel and the page already carry `ph-no-capture` where the page of Story 15.3 put it; the dev checks that the new panel is inside it.
20. **Loader category and state.** The switch is **Non-Blocking**: a localized saving state (the switch is disabled while saving, focus restored to it afterwards, as the keep switch of Story 15.3 does), no overlay. The reset is **Blocking** (a destructive action with a visible result): the `BlockingLoader` full-screen overlay from `@festgrid/ui` while the mutation runs, as the "clear history" action does. State: the stored value is **Server State** (React Query, `getMySettings`); the pinned list is **Client Global State** (zustand, cleared by `clear()`); **URL State:** none (no id in any URL).
21. **Tests and states (frontend-ui.md; the three a11y suites).** Component tests with `msw`: the panel is absent while `personalizationAvailable` is false and present when true; the switch sends `personalizationEnabled` and shows the saved value; off captures `personalization_turned_off` once with no properties; on and a failed save capture nothing; the reset dialog opens, cancel changes nothing, confirm calls the mutation, shows the toast and clears the pinned store and the `['discovery']` queries; a failure shows the error toast and keeps the page; the title changes with `personalizationAvailable`. `en.json` and `id.json` hold every key. WCAG 2.2 AA: the switch has a name and a description, the dialog traps focus and returns it, the saving state is announced politely; a new case in each of the three suites under `packages/ui/src/a11y/` **only if** a component is added to `packages/ui` (none is planned: `ConfirmActionDialog` exists), otherwise `pnpm run test:a11y` is run to prove nothing broke. The Playwright flow of the privacy page is skipped when the auth storage state is unset, like the other Epic 15 specs. **Legal documents** (`CLAUDE.md` section 8) are checked against the web diff: the page text now says what personalization uses and a switch and a reset exist, so the web batch decides, from the diff and the then-current state of the four files in `apps/web/content/legal/`, whether `{terms,privacy}.{en,id}.md` must say what is built (Personalization Data, FR149 and FR153; `lastUpdated` in all four) or record `Legal docs: no change` with the reason; it never describes a control the app does not offer.

## Tasks / Subtasks

### API part (batch `s-C17-api`)

- [x] Task 1: Start state (AC: #13)
  - [x] 1.1 `git fetch origin master`; merge `origin/master` (merge, never rebase). Read again each file listed under "Current code state" before editing it (Stories 15.8 and 15.9 edited `resolvers.ts`, `discovery.graphql` and `index.ts` on this branch).
  - [x] 1.2 Read `discovery-shared-contracts.md` sections 2.5, 2.6, 3, 4.5 and 5 and the `deferred-work.md` entry of Story 15.9 that names this story.
- [x] Task 2: The writers this story extends (AC: #4, #5, #6)
  - [x] 2.1 `lib/discovery/user-bucket-store.ts`: `deleteUserBucket(tx, userId)`.
  - [x] 2.2 `lib/discovery/not-interested-writers.ts`: `deleteAllNotInterested(tx, userId)`.
  - [x] 2.3 `lib/discovery/user-discovery-state.ts`: `resetDiscoveryState(tx, userId, now)`.
  - [x] 2.4 `lib/discovery/record-discovery-read.ts`: the `reset_at` condition on the discovered upsert (AC 6); the open-days part and the log stay as they are.
- [x] Task 3: The two controls (AC: #2, #3, #5, #7, #8, #11)
  - [x] 3.1 `lib/discovery/personalization-controls.ts`: `updateSettingsWithPersonalization({ userId, now, fields })` and `resetPersonalization({ userId, now })`, one transaction each, lock first, the log lines, the failure seam; `lib/discovery/index.ts`: append the exports at the end (contracts 5).
- [x] Task 4: The schema and the resolvers (AC: #1, #2, #5)
  - [x] 4.1 `schema/user-settings.graphql`: the field and the input field. `schema/discovery.graphql`: `resetPersonalization` in a new `extend type Mutation` block.
  - [x] 4.2 `schema/resolvers.ts`: in `updateUserSettings` a branch for a non-null `personalizationEnabled` that hands over to the function (the existing path stays for every other call); `Mutation.resetPersonalization` after `nextDiscoveryBatch` (`requireAuth` first); the import added to the existing `lib/discovery` import list. No other edit of this file.
- [x] Task 5: Generated types (AC: #13)
  - [x] 5.1 `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit the two generated files; no `.graphql` document in `apps/web`.
- [x] Task 6: Tests (AC: #1 to #10, #14), see "Testing Requirements"
  - [x] 6.1 `schema/personalization-controls.test.ts` (the Yoga harness of `discovery-refresh.test.ts` and `not-interested.test.ts`): the field and the input, off and on, the reset, what stays, atomicity, auth, the switch off, statement counts.
  - [x] 6.2 `lib/discovery/record-discovery-read.test.ts`: the `reset_at` guard on both sides; `lib/discovery/user-bucket-store.test.ts`: `deleteUserBucket`, the `REVOKED` orders of AC 9.
  - [x] 6.3 `lib/discovery/personalization-controls.ratchet.test.ts` with its negative controls (AC 11).
  - [x] 6.4 Clean up every row a test made (AC 14).
- [x] Task 7: Docs and contracts text (AC: #5, #13)
  - [x] 7.1 `docs/infrastructure/2-backend.md`: section "Personalization switch and reset (Story 15.10)".
  - [x] 7.2 `discovery-shared-contracts.md` section 2.6 (one sentence); `deferred-work.md` lines.
- [x] Task 8: Verify (AC: all API)
  - [x] 8.1 `pnpm --filter backend test` (through the row-count ratchet), `tsc` and lint with `lint:invariants` of `apps/backend`, both codegens clean (no diff on a second run), `pnpm --filter web exec tsc --noEmit` (the generated file compiles; no web source change).
- [x] Task 9: Runtime check on the local database (AC: #3, #5; done by the real-database integration test `personalization-controls.test.ts`, which is the local database): build a bucket, turn personalization off through the mutation (the row is gone, `Query.discovery` is `DATE`), on (no row, a first read builds inline within a 30-minute window because of the exemption), mark an event, read cards, reset (marks and `discovered_ids` empty, `reset_at` set, history rows still there).

### Web part (batch `s-C17-web`; do not start in `s-C17-api`)

- [ ] Task 10: Start state of the web batch (AC: #15 to #21)
  - [ ] 10.1 Confirm the API pull request is merged and its `deploy-infrastructure` job is green; read the built Story 15.3 page (`privacy-content.tsx`, its test, `keep-history-off-dialog.tsx`, `use-keep-view-history.ts`), the built Story 15.7 store (`clear()`) and `getMySettings` document, and re-read `frontend-ui.md` in full.
  - [ ] 10.2 Run Gate 2 with the persona subagent against the built code before coding (see "Architecture & UX Gate Findings").
- [ ] Task 11: Documents and hooks (AC: #16)
  - [ ] 11.1 The two settings documents, `reset-personalization.graphql`, `use-personalization-controls.ts`; `pnpm --filter web codegen`.
- [ ] Task 12: The panel and the page (AC: #15, #17, #20)
  - [ ] 12.1 `personalization-panel.tsx`, the page title, the reset with `ConfirmActionDialog` and `BlockingLoader`.
- [ ] Task 13: Translations and analytics (AC: #18, #19)
  - [ ] 13.1 `PersonalizationSettings` in `en.json` and `id.json`; `personalization_turned_off` through `capturePostHogEvent`.
- [ ] Task 14: Tests and verify (AC: #21), see "Testing Requirements"; the legal-trigger check against the web diff; `pnpm --filter web build`, `pnpm run test:a11y`.

## Dev Notes

### Planned-changes block and read-before-edit list

- Epics 11 and 12 block of `project-context.md`: this story touches none of extraction, schedules, the list query (`Query.events`), the event card, registration, outbound links or geocoding.
- Read before editing (API batch): `apps/backend/src/lib/discovery/user-discovery-state.ts` (in full: `markDiscoveryInputsChanged`, `lockUserDiscoveryState`, `claimOnDemandBuild`), `user-bucket-store.ts` (`writeUserBucket`: the lock order and the `REVOKED` rules), `not-interested-writers.ts`, `record-discovery-read.ts` and its test, `personalization-access.ts`, `index.ts`, `lib/user-settings/read-discovery-settings.ts`, `get-or-create-user-settings.ts` and `new-user-settings-values.ts`, `schema/user-settings.graphql`, `schema/discovery.graphql`, `schema/resolvers.ts` (`updateUserSettings` around line 1481, `setNotInterested` and `nextDiscoveryBatch` around lines 1549 to 1577, `UserSettings.personalizationAvailable` around line 5257, the `lib/discovery` import list near line 79), `schema/discovery-refresh.test.ts`, `schema/not-interested.test.ts` and `schema/view-history.test.ts` (the harnesses; the second shows how a settings write is tested), `lib/test-support/user-settings-cleanup.ts` and `discovery-fixtures.ts`, the three ratchets named in AC 11.

### Current code state, what this story changes, what must be preserved

- **`schema/resolvers.ts`, `Mutation.updateUserSettings`.** Today: `requireAuth`, `validateHidePastEventsAfterDays`, `getOrCreateUserSettings`, one `db.update(userSettings).set(updateData).returning()`, no transaction; `keepViewHistory` is written there and "deletes nothing and does not set `inputs_changed_at`". `UserSettings.personalizationAvailable` is a field resolver reading the switch. `mySettings` returns the row from `getOrCreateUserSettings`, so a new column in the type needs no resolver change. **This story changes:** a branch for a non-null `personalizationEnabled`, and adds the new mutation. **Preserve:** the call without the field (its statements and the validation), the error mapping, the return shape.
- **`lib/discovery/user-discovery-state.ts`.** `markDiscoveryInputsChanged(executor, userId, at)` is an upsert that keeps a later stored value; `lockUserDiscoveryState(tx, userId)` inserts the row if missing and locks it `FOR UPDATE`; `claimOnDemandBuild` is one atomic statement. **This story adds** `resetDiscoveryState` (a state writer: allowed by the ratchet because this file is on its list). **Preserve:** everything else.
- **`lib/discovery/user-bucket-store.ts`.** `writeUserBucket` locks the state row, then rechecks the switch, the user's setting (read on `tx`) and `reset_at` against `generatedAt`; it is why an off or a reset during a build writes nothing. **This story adds** `deleteUserBucket` only.
- **`lib/discovery/not-interested-writers.ts`.** The one writer of `event_not_interested`; it must not name a state table or column (the ratchet). **This story adds** `deleteAllNotInterested(tx, userId)`: one `DELETE ... WHERE user_id`.
- **`lib/discovery/record-discovery-read.ts`.** The open-days part and the discovered upsert (Story 15.9). **This story adds** the `reset_at` condition (AC 6). File ownership: contracts section 5 gives `user-discovery-state.ts` and `record-discovery-read.ts` to C17.
- **`packages/database/schema.ts`.** `userSettings.personalizationEnabled boolean notNull default true`; `userDiscoveryState` with `resetAt`, `inputsChangedAt`, `discoveredIds` (CHECK 2,000). **Not edited.**
- **Web (for the web batch).** `settings/privacy/privacy-content.tsx` holds the history panel and a comment that this story adds the first child; `keep-history-off-dialog.tsx` is the Story 15.3 pattern (settings-local); `@festgrid/ui` already has `ConfirmActionDialog` and `BlockingLoader`.

### Contract details the epic leaves open (decided here from AD-64 rule 4, AD-66 rules 1 and 6, AD-68 rule 2, contracts 2.5 and 4.5; the decider checks them in the gate)

- **`inputs_changed_at` on a change only.** A repeat of the same value sets no mark: the mark makes the stored bucket stale and the next build skips the 30 minutes, so a no-op write must not cause either. Off deletes the bucket every time (idempotent).
- **On is a mark and no build.** Turning personalization on builds nothing: the next first read builds inline under the exemption. The alternative, building in the settings call, would put a build inside a settings request.
- **The settings write is accepted with the server switch off,** and the reset always works. A user who opted out, or asks for deletion, while the switch is off (or later turned off by the owner) must not be refused; the controls are hidden by the web, and no build or ranking happens with the switch off.
- **Reset sets `reset_at` and `inputs_changed_at` to the same `now`.** `reset_at` revokes builds that read their inputs earlier (AD-64 rule 4); `inputs_changed_at` makes the next build exempt from the 30 minutes (AD-66 rule 6: "a reset ... exempt"). The reset does not spend a budget slot and does not touch the budget columns.
- **Reset leaves the setting alone.** A user who has personalization off and resets keeps it off.
- **The discovered write is guarded by `reset_at` in the same statement** (owner answer, relayed 2026-12-26: "Guard the write by reset_at"), not by a lock: a lock on every read would put a transaction on the highest-traffic path. The comparison uses the read's `now` (the request clock, as the reset's `reset_at` does); clock skew between two Lambdas can at worst skip a write of at most 50 ids, which is harmless (they are re-added by the next read).
- **No counts in logs.** The number of a user's marks or discovered ids is not logged; only the action and the duration.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run; the report lists **no prerequisite story for 15.10**, and its wave 3 note is followed (this story edits `user-discovery-state.ts`, `record-discovery-read.ts` and `resolvers.ts`, which contracts section 5 gives to C17; C18 only imports).
- **Lightweight guard (is anything here outside the sweep?):** no external service, queue, Lambda, schedule, library, table, column, migration or infrastructure is added. Everything runs in the API Lambda on the one `db` connection, in two short transactions. The three-queue and AI Gateway rule is not touched. The one point that goes beyond the epic's wording and a source rule is the `reset_at` guard on the discovered write, decided by the owner (relayed 2026-12-26). **Result: no gap found.**
- **Gate 2 (UI complexity and reusability):** for the **API part** not applicable. For the **web part** assessed in this session without a subagent call, on purpose, as for Story 15.9: it depends on the pinned store of Story 15.7 (`clear()`), which does not exist yet, so a persona subagent would judge a store that is only specified. Scope: one panel (a switch, a paragraph, a button) on an existing page and one confirmation, **no reusable component**: the confirmation is the existing `ConfirmActionDialog` (`packages/ui/src/core`), the switch is the shared `Switch`, the loader is the existing `BlockingLoader`; the panel and its hook are page-specific and stay in `apps/web` (React Query and zustand state: state-management isolation). **Task 10.2 runs Gate 2 with the persona subagent against the built Story 15.3 page and Story 15.7 store before the web batch writes code**, with `DESIGN.md` and the Settings, State Patterns and Privacy text excerpts of `EXPERIENCE.md` in the prompt. If it finds a split, the web batch stops and reports; this story added no `sprint-status.yaml` or `epics.md` entry.
- **Infrastructure shard check** (`docs/infrastructure/2-backend.md`): no queue or Lambda change; memory and timeout of the API Lambda unchanged; both transactions are a handful of single-row statements.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **no mismatch, no migration.** `user_settings.personalization_enabled` is `boolean NOT NULL DEFAULT true`, the GraphQL field is `Boolean!` (output) and `Boolean` (input, null means no change), the TypeScript row type is `boolean`. `user_discovery_state.reset_at` and `inputs_changed_at` are `timestamptz` null, `discovered_ids` is `uuid[] NOT NULL DEFAULT '{}'`; raw SQL returns `timestamptz` as a driver string, so the code that reads them converts (as `lockUserDiscoveryState` does) and the writes pass ISO strings with `::timestamptz` and `now` from `resolveRequestNow(context)`, never `now()` in SQL (testing.md "Time in Tests").
- Impacted contracts and the alignment to keep:
  - `resetDiscoveryState` writes `discovered_ids = '{}'::uuid[]` (never NULL: the column is NOT NULL and readers do `?? []`), and `reset_at`/`inputs_changed_at` with `GREATEST` so a stored later value is kept.
  - The generated types: `UserSettings.personalizationEnabled: boolean`, `UpdateUserSettingsInput.personalizationEnabled?: boolean | null`, `Mutation.resetPersonalization: boolean`; the web file `graphql.ts` takes the same.
  - `DISCOVERY_SETTINGS_DEFAULTS.personalizationEnabled` is `true` and mirrors the column default (a test of Story 15.2 pins it); a user with no row reads `true` through `readDiscoverySettings` and through `getOrCreateUserSettings`.
- Required DB migration changes: **No changes required.**
- Required TypeScript changes: the new functions and their exports; the resolver branch and the new resolver; both generated files. Nothing under `packages/domain` or `packages/shared-types`.
- Backward compatibility and rollout: additive. The API is deployed before the web (AD-69 rule 5): no web code sends `personalizationEnabled` or calls the mutation until the web batch. An old client that omits the field is unaffected. With the server switch off (the default) nothing is built; the new write paths only delete rows.
- Verification checks: the tests below on the real test database; both codegens clean; `codegen-consistency.test.ts` and `schema-consistency.test.ts` green.

### State management and async loaders

- State management: **API part: none.** Web part: see AC 20 (Server State for the stored value; Client Global State for the pinned list cleared by `clear()`; URL State none).
- Async process: the switch is **Non-Blocking** (localized saving state), the reset is **Blocking** (`BlockingLoader`, full-screen, for a destructive action), see AC 20.

### Package boundaries

API part: `apps/backend` only (and the generated types file of `apps/web`). zod only in `apps/web`, AJV only in `apps/backend`: no schema library is added. `firebase-admin` is not touched. `packages/domain` and `packages/database` are not edited: the DB-coupled functions stay in `apps/backend/src/lib/discovery`, not in `packages/domain` (they are Drizzle and SQL). No reusable UI component, so nothing in `packages/ui`; no cloud or external service, so `SETUP_WALKTHROUGH.md` is not touched. Web part: React Query, zustand and the hook stay in `apps/web`; the dialog and the loader are reused from `@festgrid/ui`.

### Previous story intelligence

- **Story 15.3 (done):** `markDiscoveryInputsChanged` and its rules (never from `keepViewHistory`), `clearViewHistory` (a transaction with the mark; the model for the reset transaction), the Privacy settings page and its comment that this story adds `personalization-panel.tsx` as the first child, the keep switch pattern (disabled while saving, focus restored), `KeepHistoryOffDialog`, the `PrivacySettings` namespace.
- **Story 15.5 (done):** `lockUserDiscoveryState`, `writeUserBucket` and its `REVOKED` rules, `claimOnDemandBuild` and its exemption, `readDiscoverySettings(userId, tx)`, the Yoga harness with a pinned `context.now`, the row-count ratchet and `user-settings-cleanup.ts`. One connection per Lambda: nothing in flight beside a transaction.
- **Story 15.8 (in progress, API part built on this branch):** `not-interested-writers.ts` with its comment about the reset's delete (future tense when written, built by this story), `not-interested.ratchet.test.ts` (the model for the new ratchet), the `extend type Mutation` blocks at the end of `discovery.graphql`.
- **Story 15.9 (in progress, API part built on this branch):** `record-discovery-read.ts` with the discovered upsert, whose entry in `deferred-work.md` ("a read that finishes just before `resetPersonalization` ... decide with 15.10") this story closes with AC 6; the new `extend type Mutation` block of `nextDiscoveryBatch` (this story's block comes after it); the review lessons: a test that cannot fail is a finding, counts are written with the reason, every settings or record error is caught and never fails the list.
- **Deferred items that name this story, and what is done with each** (`deferred-work.md`): "a read that finishes just before `resetPersonalization` ... can write its cards into `discovered_ids` just after the reset cleared it": **done here** (AC 6, owner answer). Entries about the build inputs having no cap and `events.created_at` having no index are measure-on-production items of Story 15.5 and are not touched.

### Git intelligence

Latest commits on this branch: `826b188` (Story 15.9 pipeline ledger), `42a2c5f`, `57e6d2e`, `8bd0a22` (Story 15.9 review rounds), `156810f` (held rows accepted). The discovery folder was built by Stories 15.3 to 15.6, 15.8, 15.9 and 15.11 on 2026-12-24 to 2026-12-26 and reviewed several times. Commit style: `feat(discovery): Story 15.10, <short description>`; fixes `fix(15.10): ...`; pipeline commits `pipeline(s-C17-api): ...`.

### Latest technical information

No new library or version. The transaction pooler runs `prepare: false`: statements in a transaction go through `tx.execute(sql\`...\`)` or the Drizzle builder on `tx` with every value as a parameter and a cast (`${userId}::uuid`, `${iso}::timestamptz`). `db.transaction` on the one-connection client holds that connection until it ends, so any read through `db` inside it hangs: every read in the two transactions uses `tx` (`readDiscoverySettings(userId, tx)` takes the executor for this reason). `UPDATE ... SET x = GREATEST(x, $1)` keeps a later stored time and treats NULL as "take the new one" only through `COALESCE`, so the SQL is `GREATEST(COALESCE(reset_at, $1), $1)`. Web (for the web batch): the React Query, zustand, next-intl and sonner versions are the ones pinned in `apps/web/package.json`.

### Web notes (for batch `s-C17-web`)

- The shared contracts own the names: `clear()` of `discovery-list-store.ts` (contracts 4.2: "sign-in, sign-out; 15.10 off and reset"), the `PersonalizationSettings` namespace and the event `personalization_turned_off` (contracts 4.3 and 4.4), the page title rule (contracts section 7).
- The panel must not read `personalizationAvailable` through a second query: it uses the same `getMySettings` data as the history panel; Story 15.3's file "never reads `personalizationAvailable`", so the panel (and only the title) is where it is first read.
- The toast "Personalisasi diatur ulang" is an `[ASSUMPTION]` of the UX file; the dev notes it as assumed.
- If Story 15.7 is not built (no pinned store to clear), the web batch must not start.

### Project Structure Notes

- API batch, new: `apps/backend/src/lib/discovery/personalization-controls.ts`, `personalization-controls.ratchet.test.ts`, `apps/backend/src/schema/personalization-controls.test.ts`. Modified: `lib/discovery/user-discovery-state.ts`, `user-bucket-store.ts`, `not-interested-writers.ts`, `record-discovery-read.ts` (and its test), `user-bucket-store.test.ts`, `index.ts`, `schema/user-settings.graphql`, `schema/discovery.graphql`, `schema/resolvers.ts`, `docs/infrastructure/2-backend.md`, `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (section 2.6), `_bmad-output/implementation-artifacts/deferred-work.md`, the two generated files.
- Web batch, new: `apps/web/src/app/[locale]/settings/privacy/personalization-panel.tsx` (and its test), `apps/web/src/features/settings/reset-personalization.graphql`, `apps/web/src/features/settings/use-personalization-controls.ts`. Modified: `privacy-content.tsx` (first child, title), `apps/web/src/features/settings/queries.graphql` and `mutations.graphql`, `apps/web/locales/en.json` and `id.json`, possibly `apps/web/content/legal/*` (AC 21).
- Conflicts or variances: the epic says "Settings"; the Sync note of 2026-12-26 and contracts 4.3 say the Privacy settings page `/settings/privacy`, not Account Settings (moderators only): this story follows them. The persistent rule that an event collection goes through the AD-1 DSL is not touched: nothing here returns events.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.10"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rules 1 and 4; AD-65 rules 4 and 7; AD-66 rules 1, 6 and 7; AD-67 rule 7; AD-68 rules 1, 2 and 6; AD-69 rules 1, 3 and 5]
- [Source: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 1, 2.5, 2.6, 3, 4.2 to 4.5, 5, 6.3 and 7]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`]
- [Source: PRD `prd.md`, 3.21 "Discovered and Not Interested" (FR152) and "Controls and Data" (FR153), Section 5 "Personalization Data" (FR149, FR153)]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-24/EXPERIENCE.md`, Settings, State Patterns (Reset, Server switch off), Privacy text]
- [Source: `_bmad-output/implementation-artifacts/15-3-record-viewed-events-and-show-them-on-a-history-page.md`, `15-5-build-and-refresh-a-personal-bucket-within-limits.md`, `15-8-dismiss-events-with-not-interested.md`, `15-9-move-discovered-events-down-and-add-the-next-batch.md`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` ("Deferred from: Story 15.9")]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`; for the web batch also `frontend-ui.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md`, sections "For every story in this batch", "Shared references", "Story 15.10"; owner answer relayed 2026-12-26: guard the discovered write by `reset_at`]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, the auth ratchet and `requireAuth` first, no id in a log, the row-count ratchet, time in tests); for the web batch also `frontend-ui.md` (read in full at its start)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64 to AD-69 (AD-1/AD-2: no event collection query is added; AD-3: no schema change; AD-5: one analytics event in the web batch; AD-6: locale keys in the web batch; AD-7: the user id from the context only, `requireAuth` on the mutation)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`
- [x] `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (file owners, signatures, merge notes)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/lib/discovery/personalization-controls.ts` (new): `updateSettingsWithPersonalization`, `resetPersonalization`, the log lines, the failure seam.
- `apps/backend/src/lib/discovery/user-discovery-state.ts`: `resetDiscoveryState(tx, userId, now)`.
- `apps/backend/src/lib/discovery/user-bucket-store.ts`: `deleteUserBucket(tx, userId)`.
- `apps/backend/src/lib/discovery/not-interested-writers.ts`: `deleteAllNotInterested(tx, userId)`.
- `apps/backend/src/lib/discovery/record-discovery-read.ts`: the `reset_at` condition on the discovered upsert.
- `apps/backend/src/lib/discovery/index.ts`: export lines appended at the end.
- `apps/backend/src/schema/user-settings.graphql`, `discovery.graphql`: the field, the input field, the mutation.
- `apps/backend/src/schema/resolvers.ts`: import, the `personalizationEnabled` branch of `updateUserSettings`, `Mutation.resetPersonalization` (after `nextDiscoveryBatch`).
- Tests: `schema/personalization-controls.test.ts` (new), `lib/discovery/personalization-controls.ratchet.test.ts` (new), `lib/discovery/record-discovery-read.test.ts`, `lib/discovery/user-bucket-store.test.ts` (edited).
- `docs/infrastructure/2-backend.md`, `discovery-shared-contracts.md` (2.6), `_bmad-output/implementation-artifacts/deferred-work.md`.
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (regenerated).
- Not edited, on purpose: `build-user-bucket.ts`, `rebuild-user-bucket.ts`, `read-own-bucket.ts`, `read-pipeline.ts`, `load-candidates.ts`, `next-discovery-batch.ts`, `packages/database`, `packages/domain`, `Query.events`.
- Web batch: see "Project Structure Notes".

### Rule Mapping

- AD-68 rule 2 (the settings mutation turning personalization off deletes the bucket in the same transaction; `resetPersonalization` sets `reset_at`, deletes the bucket, the discovered record and the Not-interested rows, history stays) -> AC 2, AC 5.
- AD-64 rule 4 ("Off and reset take the same lock"; a write wins only when personalization is on and `reset_at` is not later than `generated_at`) -> AC 2, AC 5, AC 9; and the guard of the discovered write -> AC 6.
- AD-66 rules 1 and 6 (`inputs_changed_at` set by the settings and reset writers; a change of settings and a reset skip the 30 minutes, not the daily cap) -> AC 2, AC 3, AC 5.
- AD-65 rule 7, AD-69 rule 1 and contracts 4.5 (personalization off: `DATE`, no build; a user's own opt-out works whatever the switch says) -> AC 3, AC 7.
- FR153 (switch in Settings, reset deletes bucket, marks and discovered record, keeps favorites and calendar; account deletion follows the account's rule) -> AC 5, AC 12.
- AD-7 / security.md "Every GraphQL Query/Mutation must authorize up front" -> AC 5, AC 7, AC 11.
- backend-database.md "One connection per Lambda" -> AC 2, AC 5, AC 10. testing.md "Backend Tests Must Not Leave Rows", "Time in Tests" -> AC 14, Testing Requirements.
- AD-5, AD-6, AD-69 rule 3 (one event without properties, locale keys in both languages) -> AC 18, AC 19 (web).
- Persistent rules: reusable UI in `packages/ui` (none new: `ConfirmActionDialog` exists); reusable pure logic in `packages/domain` (none: the functions are DB-coupled and stay in `apps/backend`); no cloud or external service (no `SETUP_WALKTHROUGH.md` change); schema change: none (no Drizzle-kit migration); state categorized and loader categorized (above).

### Verification Plan

- `pnpm --filter backend test` (the whole suite through the row-count ratchet), including the new `personalization-controls.test.ts` and `personalization-controls.ratchet.test.ts`; `discovery.test.ts`, `discovery-refresh.test.ts`, `next-discovery-batch.test.ts`, `not-interested.test.ts`, `view-history.test.ts`, `user-locations.test.ts`, the auth, switch and read-pipeline ratchets, `user-bucket.ratchet.test.ts`, `not-interested.ratchet.test.ts`, `row-level-security.test.ts`, `codegen-consistency.test.ts` and `schema-consistency.test.ts` stay green with no edit.
- `pnpm --filter backend exec tsc --noEmit`, `pnpm --filter backend lint` (includes `lint:invariants`), `pnpm --filter backend codegen`, `pnpm --filter web codegen` clean (no diff after a second run), `pnpm --filter web exec tsc --noEmit`.
- Runtime check on the local database: Task 9.
- Web batch: `pnpm --filter web build`, the panel and hook tests, `pnpm run test:a11y`, the privacy page flow.

## Pre-Coding Approval Gate

- [x] Scope confirmation: the API batch builds AC 1 to 14 only; the web tasks stay unchecked; no web change except the regenerated types file; `resolvers.ts` gets the `personalizationEnabled` branch and the new mutation only.
- [x] Architecture and boundary confirmation: no migration, nothing in `packages/domain`; writes go through the three writer files the ratchets already name (`user-bucket-store.ts`, `not-interested-writers.ts`, `user-discovery-state.ts`) and one new orchestrating file with the lock first; the points beyond the epic wording (the mark only on a change, the settings write and the reset accepted with the server switch off, reset leaves the setting and the budget alone, the `reset_at` guard on the discovered write, no counts in logs) are accepted.
- [x] Testing plan confirmation: the Yoga harness on the real database, off and on with the bucket, the mark rule, the reset with what stays, atomicity through the seam, the `REVOKED` orders, the `reset_at` guard on both sides, the statement counts, the ratchet with negative controls, row-count cleanup.
- [x] Explicit human approval state: **approved by the owner on 2026-12-26** (decisions file, with the four points: `inputs_changed_at` only when the value changes; the settings write and the reset work with the server switch off; a reset leaves the setting and the budget columns alone; logs hold no counts). Already decided by the owner and **not** to be asked again: the guard of the discovered write by `reset_at` (answer relayed 2026-12-26); the API/web split, "no web change except the regenerated types file" and the in-progress status after dev and review (decisions file). Not decided by the owner, for the gate to confirm: the points listed under "Architecture and boundary confirmation".
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gates 1 and 3 from the swept readiness report (no prerequisite); Gate 2 for the web part is Task 10.2 (deferred to the web batch, with the reason above).

## Testing Requirements

- [x] Integration tests (`apps/backend/src/schema/personalization-controls.test.ts`, the Yoga harness, real test database, far-future fixtures with a name prefix, `context.now` pinned, `NODE_ENV=test`):
  - schema: `mySettings.personalizationEnabled` is `true` for a new user; `updateUserSettings(input: { personalizationEnabled: false })` returns `false`; `null` leaves it; `personalizationAvailable` is still rejected in the input;
  - off: the bucket row is deleted in the same call; `inputs_changed_at` is set to `now`; `Query.discovery` answers `DATE` with no ids; `refreshDiscoveryBucket` and `nextDiscoveryBatch` give the "not available" answers with no build; marks, `discovered_ids`, history, favorites, calendar are unchanged; a repeated "off" deletes nothing more and does **not** move `inputs_changed_at`;
  - on again: no bucket row; `inputs_changed_at` is set; the next first read builds inline **within 30 minutes of the previous claim** (the exemption) and a sixth claim of the day is still refused (the daily cap stands);
  - a call **without** the field: `keepViewHistory`, `hidePastEventsAfterDays`, `pushNotificationsEnabled` change nothing in `discovery_buckets` or `inputs_changed_at`, and its statement count equals the count before this story;
  - reset: marks of the user deleted, marks of another user kept, `discovered_ids` empty, `reset_at` and `inputs_changed_at` set to `now`, bucket deleted, `event_views`, favorites, calendar additions, `open_days`, the three budget columns and the setting unchanged, the anonymous bucket unchanged; a second call changes only the times; reset works with the switch off and with the user's setting off; the next first read builds inline within the 30 minutes (exemption) and not beyond the daily cap; no budget slot is spent by the reset itself;
  - the `reset_at` guard (AC 6): a read at T and a reset at T plus 1 s: `discovered_ids` stays empty; a read at T plus 1 s: written; a user with no `reset_at`: written; the open-days part is unaffected;
  - concurrency (AC 9): `writeUserBucket` after an off, after a reset with an earlier `generatedAt` (`REVOKED`, no row), and with `generatedAt` at `reset_at` (written);
  - atomicity (AC 8): the seam fails the last statement of each transaction and nothing changed (setting, bucket, marks, record, times); a `hidePastEventsAfterDays` validation error with `personalizationEnabled: false` changes nothing;
  - auth and unhappy path (testing.md DoD b): signed out is `UNAUTHENTICATED` for both with zero statements; the validation error above; the seam; no GraphQL error and no change with the switch off;
  - queries (AC 10): the statement counts, listed in the test with the reason.
- [x] Unit/integration tests of the writers: `deleteUserBucket` (own row only, anonymous row kept, no row is fine), `deleteAllNotInterested` (own marks only), `resetDiscoveryState` (never moves a stored later time backwards, empty array not NULL) in the existing test files of their modules or the new test file.
- [x] Ratchet test with negative controls (AC 11); the existing ratchets and `row-level-security.test.ts` unchanged and green.
- [ ] Unit test: none (no code in `packages/domain`).
- [ ] E2E and component tests (the web batch, AC 21): **none in the API batch** (no web change).

## Deliverables Checklist

- [x] `personalization-controls.ts`, the three writer additions, the `reset_at` guard, the resolvers, the SDL and the export lines (API batch)
- [x] The tests and the ratchet of AC 1 to 11 (API batch)
- [x] Regenerated `resolvers-types.ts` and `graphql.ts`, committed (API batch)
- [x] `2-backend.md` section, the contracts sentence (2.6), `deferred-work.md` lines (API batch)
- [ ] The panel, the hooks, the documents, the translations, the analytics event, the page title and the web tests (web batch)

## Out of Scope

- Everything under `apps/web` (the panel, the page title, the hooks, the documents, the translations, the analytics event, the privacy and legal text): batch `s-C17-web` (AC 15 to 21), after Story 15.7 and the merge of this API pull request.
- The server switch itself, the counsel review and turning the switch on (the owner, AD-69 rule 1).
- A change to the ranking, `DISCOVERY_ALGO_VERSION`, `packages/domain/src/discovery`, `build-user-bucket.ts`, `read-own-bucket.ts`, `read-pipeline.ts`, `Query.events` or any migration.
- A change to the on-demand budget (30 minutes, 6 per day) or a build inside the settings call.
- Deleting history, favorites, the calendar, saved locations or the anonymous bucket by the reset; clearing history is Story 15.3.
- Account deletion changes (the tables already cascade).
- A cap on `event_not_interested` (a deferred item of Story 15.8).
- No gate found a blocking gap, so there is no prerequisite story key.

### Deferred items (the dev adds these lines to `deferred-work.md` under "Deferred from: Story 15.10")

- `resetPersonalization` and the personalization switch use the request clock for `reset_at` and `inputs_changed_at`; two API Lambdas with a skew can order a reset and a build wrongly by that skew (a build read just after the reset may be revoked, or a read just before it may write at most 50 ids). Not measured; acceptable at the expected skew of milliseconds.
- Turning personalization on builds nothing; the first read after it builds inline (one on-demand slot). If production figures show many users flipping the switch, decide whether the settings call should warm the bucket.
- A reset does not clear `user_discovery_state.open_days`, `last_opened_at` or the daily-failure columns (they are not personal signals of ranking, and the daily run reads them); decide with the counsel review whether FR153's "discovered record" wording must also cover them.

And, closed by this story: the discovered write now compares `reset_at` (Story 15.9's deferred entry "a read that finishes just before `resetPersonalization`").

## Definition of Done

- [x] AC satisfaction: AC 1 to 14 in the API batch (done); AC 15 to 21 in the web batch (open, `s-C17-web`)
- [x] Required tests passing (caveat: the full `run-check --kind test` shows 41 failures, all in `apps/infrastructure` (CDK stack tests), none in code this story changed; see Follow-up Round Notes. Backend and domain tests pass)
- [x] Lint and type checks passing for touched packages
- [ ] Accessibility (web batch: `pnpm run test:a11y`; a case in the three suites only if a component is added to `packages/ui`)
- [x] Legal documents: `Legal docs: no change` (reason in AC 13) recorded in the Completion Notes of the API batch; the web batch decides from its diff (AC 21)
- [ ] A pull request that touches the generated files has merged `origin/master` first (done by the pipeline when the run ends) (merge, never rebase); the status after dev and after review is `in-progress` (decisions file)

## Completion Status

- [x] API part (AC 1 to 14, Tasks 1 to 9) implemented and verified in batch `s-C17-api`. Status stays `in-progress` after dev and after review (decisions file): the web part (AC 15 to 21, Tasks 10 to 14, batch `s-C17-web`) waits for the API pull request to merge and deploy, and for Story 15.7.

Ultimate context engine analysis completed - comprehensive developer guide created

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`): story creation 2026-12-26; API part dev (`bmad-dev-story`) 2026-12-26.

### Debug Log References

- The first run of `personalization-controls.test.ts` failed on the statement counts (expected 7 and 6, measured 9 and 7: the debug counter counts BEGIN and COMMIT). The failed assertion skipped `clearAll`, which made three later cases fail by leftover state; the counts were pinned to the measured numbers with the reason and the cleanup now runs before the count assertion.

### Completion Notes List

- API part (AC 1 to 14, Tasks 1 to 9) built in batch `s-C17-api`; the web tasks (10 to 14, AC 15 to 21) stay unchecked for `s-C17-web`. Status stays `in-progress` (decisions file).
- **Built:** `deleteUserBucket` (`user-bucket-store.ts`), `deleteAllNotInterested` (`not-interested-writers.ts`), `resetDiscoveryState` (`user-discovery-state.ts`), the `reset_at` condition on the discovered upsert (`record-discovery-read.ts`, same statement, owner answer 2026-12-26), `personalization-controls.ts` (`updateSettingsWithPersonalization`, `resetPersonalization`, the failure seam `setPersonalizationFailureForTest('SETTINGS_AFTER_MARK' | 'RESET_AFTER_STATE')`), the SDL (`personalizationEnabled` on the type and the input, `resetPersonalization` in a new `extend type Mutation`), the resolver branch and `Mutation.resetPersonalization`, exports appended to `index.ts`, both generated files regenerated (backend and web codegen; no `.graphql` document in `apps/web`).
- **Decisions applied:** `inputs_changed_at` only when the value changes; off deletes the bucket every time; on builds nothing; settings write and reset work with the server switch off; reset leaves the setting and the budget columns alone; logs hold the action and the duration only. In the settings function the stored `updated_at` is the request `now` (the old path still uses `new Date()`, unchanged on purpose).
- **Statement counts (AC 10), measured with the debug counter, which counts BEGIN and COMMIT:** settings call with the field 9 (getOrCreate, BEGIN, lock insert, lock select, settings read, update, bucket delete, mark, COMMIT); reset 7; settings call without the field 2 (unchanged: getOrCreate and update). The AC text said "about seven" and "about six" and asked the dev to write the measured number: these are those numbers, no AC meaning changed.
- **Tests:** `schema/personalization-controls.test.ts` (16 cases after the follow-up round: schema, off, repeated off and on, the 30-minute exemption and the daily cap, unchanged path and count, validation order, both atomicity cases through the seam plus the unchanged path, a missing settings row, a real first read after on and after a reset, reset with what stays and idempotence and never backwards, REVOKED orders, signed out, switch off), `record-discovery-read.test.ts` (the `reset_at` guard on both sides and with no row), `user-bucket-store.test.ts` (`deleteUserBucket`, the REVOKED orders of AC 9), `personalization-controls.ratchet.test.ts` (with negative controls). Every test removes its rows. Task 9 (runtime check) is covered by that integration test on the local database; no separate manual run.
- **Verification Plan commands run:** `run-check --kind test` (full backend and workspace), `--kind lint` (includes `lint:invariants`) and `--kind build` unfiltered; `pnpm --filter backend exec tsc --noEmit` clean; both codegens run (second run adds no diff); `pnpm --filter web exec tsc --noEmit` shows only errors that already exist in e2e and test files untouched by this story, none in `src/generated`.
- **Docs:** `docs/infrastructure/2-backend.md` section added; contracts 2.6 sentence added; `deferred-work.md` has the three deferred items and the closing line. `architecture-diagram.md` and `high-level-overview.md` are **not** changed: no service, queue, Lambda, scraper, database, hosting provider or library is added.
- **Legal docs: no change.** The API part adds no new kind of data (the column, the record and the marks exist since Stories 15.2, 15.8 and 15.9), only a delete path and a setting nobody can reach until the web part and the server switch (off by default); the owner-approved privacy text belongs to batch `s-C17-web`.

### Follow-up Round Notes (2026-12-26)

- **Class search:** the fail-open slice pattern (`indexOf` result used without a check) was searched in all four ratchets of the diff: the other `indexOf`/`slice` uses either have their own failing check beside them (`personalization-controls.ratchet.test.ts` line with `db.transaction(`, covered by the exactly-one-transaction problem) or read a start that is verified before (`resolverBody`). The `.returning()` destructure appears once in the story's non-test diff (the one fixed). Test fixtures: `clearAll` also removes the favorites and calendar additions the new cases create.
- **Environment:** the full `run-check --kind test` shows 41 failures, all in `apps/infrastructure` (the CDK stack tests; they import nothing this story changed and no backend or domain test fails); lint and build pass. Not caused by this round.
- **Status:** the args ask for `review`, the decisions file says status after dev and after review is `in-progress` (web part open): the decisions file is applied, the status stays `in-progress`.
- **Legal docs: no change** (test and guard changes only).

### Follow-up Round Notes (2026-12-27, the one extra round)

- **Class search:** (1) fail-open ratchet checks: the other ratchets of the diff (`not-interested.ratchet.test.ts`, `next-discovery-batch.ratchet.test.ts`, `resetResolverProblems`) check a statement by position or by whole-body regex already; `resetResolverProblems` was checked for the "only inside a sub-range" pattern and scans the whole resolver body. The lock-first rule covers `resetPersonalization` with the same new code. (2) Stale text: searched `Decide with 15.10`, `reset adds`, `switch and reset` in `docs`, `_bmad-output` and `apps/backend/src`; the extra instances fixed beyond the five listed are the header comment of `not-interested-writers.ts`, the header comment of `user-discovery-state.ts`, and the two quotes inside this story (Tasks list and Previous story intelligence).
- **Tests that fail without the fix:** the ratchet cases (read before lock; raw statement before and after the call; missing null check; no block) fail on the old code by construction; the cap test fails if the cap clause is removed from `claimOnDemandBuild` (checked by hand). The text fixes have no test: they are prose.
- **Verification:** the full `run-check --kind test --filter backend` hit its 20-minute limit in this environment (killed, no summary), so the two changed files were run directly with `NODE_ENV=test GEOAPIFY_API_KEY=test-geoapify-key`: `personalization-controls.test.ts` 16/16 and the ratchet 3/3 pass. Mutation check by hand: with the cap clause removed from `claimOnDemandBuild`, the renamed cap test (and four others) fail; the file was restored. `run-check --kind lint` and `--kind build` (unfiltered) pass. The 41 `apps/infrastructure` failures of the previous round were not re-run.
- **Status:** the args ask for `review`, the decisions file says status after dev and after review is `in-progress` (web part open): the decisions file is applied, the status stays `in-progress`.
- **Legal docs: no change** (test and text changes only).

### File List

- `apps/backend/src/lib/discovery/personalization-controls.ts` (new)
- `apps/backend/src/lib/discovery/personalization-controls.ratchet.test.ts` (new)
- `apps/backend/src/schema/personalization-controls.test.ts` (new)
- `apps/backend/src/lib/discovery/user-discovery-state.ts`
- `apps/backend/src/lib/discovery/user-bucket-store.ts`
- `apps/backend/src/lib/discovery/not-interested-writers.ts`
- `apps/backend/src/lib/discovery/record-discovery-read.ts`
- `apps/backend/src/lib/discovery/record-discovery-read.test.ts`
- `apps/backend/src/lib/discovery/user-bucket-store.test.ts`
- `apps/backend/src/lib/discovery/index.ts`
- `apps/backend/src/schema/user-settings.graphql`
- `apps/backend/src/schema/discovery.graphql`
- `apps/backend/src/schema/resolvers.ts`
- `apps/backend/src/generated/resolvers-types.ts`
- `apps/web/src/generated/graphql.ts`
- `docs/infrastructure/2-backend.md`
- `_bmad-output/implementation-artifacts/15-9-move-discovered-events-down-and-add-the-next-batch.md` (one line: entry closed by 15.10)
- `_bmad-output/planning-artifacts/discovery-shared-contracts.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`
- `_bmad-output/implementation-artifacts/15-10-control-personalization-in-settings.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status unchanged, `in-progress`)

### Review Findings

Code review of the API part (commit `aac247f`, 2026-12-26). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran). The three reviewers each reported reading the four rule files. No `decision-needed`, no `defer`. The owner's gate points and the `reset_at` guard are implemented as decided; the findings below are a ratchet that can fail open, one missing guard and test coverage that falls short of what the AC text asks for.

- [x] [Review][Patch] The ratchet `settingsBranchProblems` can pass silently: `body.indexOf('}),', branch) + 3` becomes 2 when no `}),` follows, so the sliced text is empty and the raw-statement check stops guarding the branch; it also never checks that the branch hands over (AC 11). Fail with a problem when the end is not found, add a negative control [apps/backend/src/lib/discovery/personalization-controls.ratchet.test.ts:121] — fixed: the end of the branch is now found by balancing the parentheses of the call (the real resolver's call ends `});`, so the old `}),` search had never found its end and the check had guarded nothing); no end found is a problem; negative controls for the unclosed call and for no hand over (`personalization-controls.ratchet.test.ts`)
- [x] [Review][Patch] `updateSettingsWithPersonalization` has no guard for an empty `.returning()`: `row` is undefined and the resolver then throws a TypeError on `row.createdAt` after the transaction has committed. Throw inside the transaction when there is no row, so nothing is half done [apps/backend/src/lib/discovery/personalization-controls.ts:215] — fixed: throws inside the transaction when `.returning()` gives no row; test calls the function for a user with no settings row and asserts the rejection, the bucket kept and no mark (fails without the fix)
- [x] [Review][Patch] "Stays untouched" is not asserted for the anonymous bucket, favorites and calendar (AC 3, AC 5, Testing Requirements): the reset test counts another user's bucket row only before the call and creates no `user_id` NULL row; the off and reset tests check `event_views` only. Assert the anonymous row (NULL user id), a favorite and a calendar addition after the off call and after the reset [apps/backend/src/schema/personalization-controls.test.ts] — fixed: `ensureAnonymous`, `seedKept` and `assertKept` in `personalization-controls.test.ts` assert the anonymous bucket (NULL user id, id, lists and `updated_at` unchanged), a favorite and a calendar addition after off and after the reset
- [x] [Review][Patch] "The next first read builds inline and skips the 30 minutes" (AC 3, AC 5, Task 9) is proven only through `claimOnDemandBuild`; no case runs `Query.discovery` after turning on or after a reset, and after a reset only the daily cap is asserted. Add a real first read after each, asserting the inline build and the skipped interval [apps/backend/src/schema/personalization-controls.test.ts] — fixed: a case with the real own-bucket reader runs `Query.discovery` after turning on and after a reset (inline build, `built_by` INLINE, 30 minutes skipped) and with the daily cap reached after a reset (serves DATE, no build)
- [x] [Review][Patch] Smaller test gaps against the AC text: `inputs_changed_at` "never backwards" is not asserted (only `reset_at` is); AC 9 "build, then reset" is covered only by the bucket-deleted assertion, not by a `writeUserBucket` followed by a reset; the failure seam runs only on the changed-to-off path, not on the unchanged path (AC 8) [apps/backend/src/schema/personalization-controls.test.ts, apps/backend/src/lib/discovery/user-bucket-store.test.ts] — fixed: `inputs_changed_at` never backwards, build (`writeUserBucket` WRITTEN) then reset, and the failure seam on the unchanged path (off to off with a stray bucket), all in `personalization-controls.test.ts`

Dismissed as noise or handled elsewhere (not written as items): the clock-skew and "read begins after the reset's `now`" worries about the `reset_at` guard (the owner chose the guard by `reset_at` against the read's `now`; a read that began after the reset is meant to write, and `resolveRequestNow` uses a pinned time only in tests); the lock-order deadlock guess (the same lock, taken first, as the bucket writer, and each transaction uses `tx` only); the exact statement counts 9 and 7 (the AC asks for the measured number); the failure seam and the barrel exports (the same pattern as the other writers in this directory); the legal-docs worry (`Legal docs: no change` with its reason is in the Completion Notes); validation order (`hidePastEventsAfterDays` is validated before the new branch); the rate limit, the `console.log` on failure and the `process.env` handling in tests.

### Review Findings (round 2)

Code review of the whole API diff (`3afed66..HEAD`, 2026-12-26), the last round. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran; each reported reading the four rule files). The five round-1 items are really fixed in the code and tests, except that the ratchet fix still guards less than its tick says (first two items below). No `decision-needed`: the clock-based guards are the owner's choice (2026-12-26). Patches are left as action items (decisions file).

- [x] [Review][Patch] The ratchet's "lock first" check does not see a read that comes before the lock: `controlsProblems` counts only `await name(tx…` or `await tx.` as a statement, so `await readDiscoverySettings(userId, tx)` placed before `lockUserDiscoveryState` still passes (confirmed by reading the regex). The only negative control reorders `resetPersonalization`; none covers `updateSettingsWithPersonalization` (AC 11, AC 2 step 1) [apps/backend/src/lib/discovery/personalization-controls.ratchet.test.ts:44] — Fixed (round 3 follow-up): The ratchet's lock-first rule now takes the first statement of the transaction callback and requires `await lockUserDiscoveryState(tx, userId);` there, so a read before the lock is caught in both functions; new negative control reorders `updateSettingsWithPersonalization` (read before lock).
- [x] [Review][Patch] `settingsBranchProblems` checks for a raw statement only inside the parentheses of the `updateSettingsWithPersonalization(...)` call, so a `db.delete(...)` or `sql` placed in the same `if` block before or after the call is not seen; it also never checks the non-null condition around the branch. The `raw` negative control passes only because it hides `db.update` inside the arguments (AC 11) [apps/backend/src/lib/discovery/personalization-controls.ratchet.test.ts:88] — Fixed (round 3 follow-up): `settingsBranchProblems` now checks the whole `if` block around the call (brace-balanced) for a raw statement before, after or inside the call, and that its condition is the non-null check of `input.personalizationEnabled`; no block found is a problem. Negative controls: raw before, raw after, raw in the arguments, no null check, no guard, no block.
- [x] [Review][Patch] The test "on again ... but never the daily cap" cannot fail for the cap: the claim after the reset is at `NOW + 2000`, the earlier claim at `NOW + 1000` and the reset's `inputs_changed_at` is `NOW`, so the 30-minute rule alone returns `false` (confirmed by reading it). The cap after turning on is not asserted anywhere; after a reset it is proven only by the first-read case. Put the post-reset and post-on claims at least 30 minutes after the previous claim with `inputs_changed_at` later than it, then assert the cap (AC 3, AC 5, Testing Requirements) [apps/backend/src/schema/personalization-controls.test.ts:199] — Fixed (round 3 follow-up): The cap test (renamed 'on again and after a reset ...') now uses claims 30 minutes or more after the previous claim with `inputs_changed_at` later than it, so only the cap can refuse: after turning on and after a reset; it also asserts the exemption (a claim 20 minutes after the last one is allowed) and that the reset leaves `on_demand_count` alone.
- [x] [Review][Patch] Text that is stale or contradicts the code, one finding, every place: (1) `deferred-work.md` line 1681 and `15-9-move-discovered-events-down-and-add-the-next-batch.md` line 323 still read as an open question ("no lock or `reset_at` comparison ... Decide with 15.10") although AC 6 built the guard: mark both "closed by Story 15.10" at the entry itself, not only in the closing line at the end of the 15.10 section; (2) `docs/infrastructure/2-backend.md` line 108 says "Story 15.10's reset adds its delete there" in the future tense, while `deleteAllNotInterested` is built there; (3) `discovery-shared-contracts.md` line 126 says the "personalization switch and reset" set `inputs_changed_at`, without "the switch only when the value changes" (the owner-approved gate point, AC 2 step 5); (4) the Definition of Done ticks "Required tests passing" while the Follow-up Round Notes record 41 failures in `apps/infrastructure`: add the caveat to the tick. — Fixed (round 3 follow-up): Stale text fixed in every place found: `deferred-work.md` entry and the 15.9 story line now say closed by Story 15.10; `2-backend.md` line 108, the header comment of `not-interested-writers.ts` and 15.10's own two quotes of it now speak in the past tense; `discovery-shared-contracts.md` line 126 and the header comment of `user-discovery-state.ts` say the switch sets `inputs_changed_at` only when its value changes; the Definition of Done tick carries the `apps/infrastructure` caveat.

Deferred (pre-existing or beyond the AD-64 rule 4 wording; in `deferred-work.md` under "Deferred from: code review of story-15-10-control-personalization-in-settings, round 2 (2026-12-26)", backlog row `FIND-261226-da0`):

- [x] [Review][Defer] The guards compare request-start clocks, taken before the transaction waits for the lock; a read or build that starts between the reset's `now` and its commit, or on a faster Lambda clock, can refill the cleared record [apps/backend/src/lib/discovery/record-discovery-read.ts:70, user-discovery-state.ts:36] — deferred, owner chose the `reset_at` guard against the request clock
- [x] [Review][Defer] A build that began before an off and writes after an on again is not revoked; a read that passed its check can add up to 50 discovered ids just after an off [apps/backend/src/lib/discovery/personalization-controls.ts:41] — deferred, narrow races beyond AD-64 rule 4's wording
- [x] [Review][Defer] `resetDiscoveryState` is a bare `UPDATE` that relies on the caller's lock having inserted the row [apps/backend/src/lib/discovery/user-discovery-state.ts:36] — deferred, the only caller takes the lock first

Dismissed as noise or handled (not written as items): the `null` handling of `hidePastEventsAfterDays` differing between the two settings paths (the old path's `null` is the pre-existing quirk, the new path is the safer one); the failure seam exported from the barrel (the repo's setter convention, AC 8 allows one seam); the statement counts including BEGIN and COMMIT (the AC asks for the measured number); the absolute count 2 of the unchanged path (it is the old path's two statements); a plain `Error` for a missing settings row (reachable only by a deletion between two calls; the rollback is right); the rate-limit worry; the legal-docs worry (`Legal docs: no change` with its reason is in the Completion Notes, the owner assigns the text to batch `s-C17-web`, and the server switch is off by default).

### Change Log

- 2026-12-27: Extra follow-up round after review round 2: 4 patch items fixed and ticked (ratchet lock-first and settings-branch checks, cap test, stale text in 7 places). Status stays `in-progress` (decisions file).
- 2026-12-26: Code review round 2 (last): 0 decision-needed, 4 patch (left as action items), 3 defer (backlog `FIND-261226-da0`). Status stays `in-progress` (decisions file).

- 2026-12-26: Follow-up round after the code review: 5 patch items fixed and ticked (ratchet end of the settings branch, no-row guard, untouched-data assertions, real first reads, smaller test gaps). Status stays `in-progress` (decisions file: the web part is open).
- 2026-12-26: Code review of the API part: 0 decision-needed, 5 patch (left as action items, owner rule 2026-12-04), 0 defer. Status stays `in-progress` (decisions file).
- 2026-12-26: Story 15.10 created (ready-for-dev) in batch `s-C17-api`. The owner's relayed answer of 2026-12-26 (guard the discovered write by `reset_at`) is applied in AC 6.
- 2026-12-26: API part (AC 1 to 14, Tasks 1 to 9) implemented and verified in batch `s-C17-api`; status stays `in-progress` (decisions file). Web part open for `s-C17-web`.
