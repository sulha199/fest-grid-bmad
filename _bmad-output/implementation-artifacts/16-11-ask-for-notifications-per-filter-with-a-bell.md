# Story 16.11: Ask for notifications per filter with a bell

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.11
- Story key: `16-11-ask-for-notifications-per-filter-with-a-bell`
- Status: in-progress (part A developed 2026-12-30, follow-up round after review and the extra follow-up round after the second review done 2026-12-30; part B not started; the story stays `in-progress` until part B is done)
- Process tier: Full (database write, GraphQL schema)
- Slice: C25, **two pull requests, API first** (`scout-shared-contracts.md` 12; epics, "For every story"). **Part A** (batch `s-C25-parta`, this batch) is the **API half**: `setScoutFilterNotification`, the sync of the `scout_filter_notification` entry, their tests. **Part B** is the web half (button, popup wiring, editor and row changes, analytics, translations, the web `.graphql` document), started only after the part A pull request is merged and its `deploy-infrastructure` job on `master` is green. Part B's tasks stay **unchecked** in this file until part B runs. (Source: `decisions/s-C25-parta.md`.)
- Status after part A dev: `in-progress`. Status after part A review: `in-progress` (the story is not `review` until part B is done). (Source: `decisions/s-C25-parta.md`, "Story 16.11".)
- Depends on: 16.5 (done: `feature_interests`, `setFeatureInterestRow`, the `ComingSoon` wrapper with its `interest` source, `FeatureInterestChange` in the schema), 16.6 (done: `scout.graphql`, `scout-filter-store.ts`, the marked place in `changeScoutFilterDeletion`), 16.10 (done: `ScoutFilterRow`, the page). Part B also needs 16.8 (done: `ScoutFilterEditor`, `ScoutFilterEditorConnected`).
- Used by: 16.12 (navigation; the Scout page must work in production first).
- Owner answers recorded for this story (2026-12-30, `decisions/s-C25-parta.md`, "Owner answers"): notifications are a PRO feature and **nothing is built except the button**; the popup's switch is **per filter**; the bell button shows the **PRO mark** (part B); `setScoutFilterNotification` gets **no** per-user rate limit and no new budget constant.

## Story

As a Scout user,
I want a bell on each filter,
so that I can say which filters I want to hear about.

## Acceptance Criteria

Source: `epics.md`, "Story 16.11" (its four ACs, kept in meaning and split between the halves); `scout-shared-contracts.md` 3.1, 3.2, 4.2, 7 (7.1, 7.2), 8.4, 9, 10, 11, 12, 13; AD-74 (rules 3 to 5) and AD-73 rule 7; PRD 3.23 (FR164, FR165), 4.25, 4.26. Where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request.

### Part A: the API (this batch)

A1. **Schema.** `apps/backend/src/schema/scout.graphql` gains, in `extend type Mutation`, exactly `setScoutFilterNotification(id: ID!, requested: Boolean!): ScoutFilterChange!` (contracts 7.1; no other type changes). The header comment and the comment on `ScoutFilterChange.interestChange` say the bell is built by Story 16.11. No argument names a user. `pnpm --filter backend codegen` and `pnpm --filter web codegen` are run and the two generated files are committed as generated (`apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts`); **no `.graphql` document and no client call is added in `apps/web`** (the document is part B).
A2. **Own filters only, `requireAuth` first.** The resolver starts with `requireAuth(context)` (the auth-surface ratchet passes with **no change** to its lists; nothing is added to `PUBLIC_ROOT_FIELDS` or `OPTIONAL_AUTH_ROOT_FIELDS`). The user id comes only from the session. A filter id that is not a UUID, does not exist, belongs to another user or is **deleted** gives the same `NOT_FOUND` (contracts 7.1) and writes nothing, not even to `feature_interests`. A test with two users proves neither can switch the other's bell.
A3. **The bell write.** `setScoutFilterNotification({ userId, id, requested })` in `scout-filter-store.ts` runs in **one transaction that starts with `lockUserRow`** (a missing user row is `ScoutFilterUserGoneError`, answered `UNAUTHENTICATED` as for the other writers), statements one after another (never `Promise.all`). It reads the caller's **active** filter, sets `notification_requested = requested` **only when the value differs** (and then sets `updated_at` itself; an equal value writes no row, so `updatedAt` stays), then calls `syncScoutNotificationInterest(tx, userId)` (A4), and returns the filter (with the same "is the saved location still active" join the other writers use, so `locationPreferenceId` is `null` when the location is gone) and the `interestChange`. The sync runs **also when the value did not change**: it makes the entry equal the truth, whatever it was.
A4. **The entry follows the bells.** `apps/backend/src/lib/scout/sync-notification-interest.ts` exports `syncScoutNotificationInterest(tx, userId): Promise<FeatureInterestChange>` (contracts 7.2). In **one statement** it reads whether the user has **at least one active filter (`activeOnly(scoutFilters)`) with `notification_requested = true`**, then writes through the existing single writer `setFeatureInterestRow(tx, { userId, featureId: 'scout_filter_notification', interested })` and returns its result unchanged: `CREATED` when the entry was made, `REMOVED` when it was removed, `UNCHANGED` otherwise. It never inserts or deletes in `feature_interests` itself. It is called **only** inside a transaction that already holds `lockUserRow` for that user, and its comment says so.
A5. **Delete and restore call the sync.** `changeScoutFilterDeletion` (the place its comment marks) calls the sync inside its transaction **after** the `UPDATE` and returns its result as `interestChange` for both `DELETE` and `RESTORE`; the `as FeatureInterestChange` cast and the "until Story 16.11" comment go. The cap refusal on restore (`SCOUT_FILTER_CAP_REACHED`) and every other refusal roll the transaction back, so the entry is unchanged. `createScoutFilter` (bell false) and `updateScoutFilter` (never touches the bell) **do not** call the sync.
A6. **The entry exists exactly while it should (AD-74 rule 5), proved by tests.** A user has the entry `scout_filter_notification` **if and only if** they have an active filter with its bell on, after every one of: first bell on (`CREATED`); a second bell on (`UNCHANGED`, one row); one of two bells off (`UNCHANGED`, row stays); the last bell off (`REMOVED`, no row); a bell set to the value it already has (`UNCHANGED`, no row change, `updatedAt` unchanged); delete of the only filter with a bell on (`REMOVED`); its restore (`CREATED`, with the bell value it had); delete of a filter whose bell is off while another bell is on (`UNCHANGED`); delete of one of two bell-on filters (`UNCHANGED`) and then of the last (`REMOVED`); a restore refused at the cap (entry unchanged); a bell on a **deleted** filter (`NOT_FOUND`, entry unchanged); an `updateScoutFilter` of a bell-on filter (bell and entry kept). Every assertion reads the table, not only the answer. The entry of one user is never touched by another's request.
A7. **Two changes at once, proved on a real database with several connections** (the pattern of `scout-filter-store.test.ts`: a second client passed as `database`, because the app's `db` is `max: 1`): two bell-ons of two filters of one user at the same moment give exactly one `CREATED` and one `UNCHANGED` and one row; two bell-offs of the last two bells give one `UNCHANGED`, one `REMOVED` and no row; a bell-off of the last bell racing the **delete** of the same filter, and a delete racing a restore of another filter, never leave the entry and the bells disagreeing (run the pair several times; after each, the table equals the rule of A6 and the results are one of the allowed pairs). The lock is what makes this true; the test must fail if `lockUserRow` is removed from the bell write (check once by hand, state it in the Completion Notes).
A8. **The general mutation still refuses the bell id.** `setFeatureInterest` with `scout_filter_notification` (true and false) still gives `BAD_USER_INPUT` and writes nothing (its existing test stays green); the bell's id is written **only** by the sync.
A9. **A ratchet makes "the only writer" true (answers the 16.5 deferred finding).** A source-scan test (the pattern of the other `*.ratchet.test.ts` files in `apps/backend/src`) fails when a non-test file under `apps/backend/src` other than `lib/feature-interests/feature-interest-store.ts` inserts into, updates or deletes from `featureInterests`; and when any non-test file other than `lib/scout/sync-notification-interest.ts` passes the bell id to `setFeatureInterestRow`. The test lists what it scanned (a count of files above a floor, so an empty scan cannot pass) and has one negative case on a made-up source string.
A10. **Errors and no leakage.** The error table of contracts 7.1 applies: `UNAUTHENTICATED`, `NOT_FOUND`, plus the database-error answer already used by `toScoutFilterGraphQLError` (a fixed sentence, SQLSTATE only in the log). Every message is a **fixed sentence**; no message and no log line holds a part of a filter, a place, a coordinate, an id with a user id, or the bell value. A test searches the refusal messages and the captured console output of a failing request for the keyword, label and coordinates sent when the filter was made.
A11. **No limit, nothing sent, nothing else changes.** No per-user rate limit and no budget constant (owner, 2026-12-30). No notification, email or push is sent or queued: the bell only records a request. No migration (contracts 3: a story that thinks it must stops and asks), no change to `packages/database`, `packages/domain`, `packages/shared-types`, `packages/ui`, `apps/web/src` (apart from the regenerated `apps/web/src/generated/graphql.ts`), locale files, `apps/web/content/legal/`, `apps/infrastructure`, `.github/workflows` or `epics.md`. `git diff --stat origin/master` lists only the files of the File List.
A12. **Documents say what is built.** `scout-shared-contracts.md` 7.1 (the sentence "Until 16.11 `interestChange` is `UNCHANGED`: no bell can be on" becomes the shipped rule) and 7.2 (the two function lines marked built); `docs/infrastructure/2-backend.md` (the "Scout filters API (Story 16.6)" section gets a short own part "Scout bell (Story 16.11)" and its stale sentence "`interestChange` is `UNCHANGED` until Story 16.11" is corrected; the "Feature interests API" refusal line already names 16.11); `docs/infrastructure/3-database.md` (`feature_interests`: written by `setFeatureInterestRow`, for `scout_filter_notification` only through `syncScoutNotificationInterest`; the bell column `notification_requested` is written by `setScoutFilterNotification`). `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` are **unchanged** (no service, queue, Lambda, scraper, database, host or library is added); say so in the Completion Notes.

### Part B: the web half (a later batch; every task unchecked here)

B1. **The bell opens the popup for this filter.** A filter row and the open editor of a **saved** filter show a bell (a new filter has none, contracts 13 item 4). It opens `<ComingSoon featureId="scout_filter_notification">` (Story 16.5) with `interest = { interested, status, set }` built **for that filter**: `interested` is that filter's `notificationRequested`, `set(next)` calls `setScoutFilterNotification(id, next)` and returns its `interestChange`. The switch never flips before the answer; a failed save keeps the previous state and says so (the wrapper's `error`). Surface is `scout_filter_row` from a row and `scout_filter_editor` from the editor. **Nothing is sent to anyone** (PRO feature, not built; owner 2026-12-30).
B2. **The button.** `ScoutBellButton` (new, `packages/ui/src/features/scout/ScoutBellButton.tsx` with `.types.ts`, exported from the index; contracts 8.4 `ScoutBellProps { requested, name, waitingText, onPress }`, labels as props, no data access, no analytics). On and off differ in **shape and fill, not only colour**: off is an outline bell on a white tile, on is an ink tile with a solid yellow bell that rings; the ringing stops under `prefers-reduced-motion`; the on state also shows the line `waitingText` ("Notifikasi menunggu fitur" / its English text) under the filter summary, tied to the button with `aria-describedby`. **It shows the PRO mark** (owner addition 2026-12-30; the approved mockup `04-bell-on-off.png` shows a plain bell, so this is a recorded deviation: the story's Completion Notes and the UX document note it). The accessible name is **one fixed phrase** that includes the filter's number and the PRO fact (for example "Notifications for filter 2, PRO"), is the same in both states (state is `aria-pressed = requested`), and is not read twice (the visual mark is hidden from assistive tech or is the name). The target is at least 44 by 44 px.
B3. **Row and editor.** `ScoutFilterRow` and `ScoutFilterEditor` gain the optional `bell?: ScoutBellProps` (contracts 8.4). In the row the bell is a **sibling** of the edit button, never inside it: two separate controls, tab order edit then bell, pressing the bell does not open the editor; at 360 px the bell and PRO mark do not shrink the summary or the edit target. In the editor the bell sits in the header, only when `bell` is given. After the popup closes by switch, Escape, backdrop or close button, **focus returns to the bell of the same filter**, also after a delete and its undo (the row is drawn again).
B4. **Analytics follows the stored entry, once.** `coming_soon_subscribed` and `coming_soon_unsubscribed` are sent by the wrapper only when the mutation answers `CREATED` or `REMOVED` (contracts 9, `trackComingSoonChange`): the first bell on sends one `subscribed`, a second bell sends none, the last bell off sends one `unsubscribed`. A **delete or a restore of a filter** (from the row's flow, the editor's Delete and its Undo, and the delete-only row) sends the same event only when `deleteScoutFilter` answers `REMOVED` or `CREATED`, once per entry, surface `scout_filter_row`; a repeated or failed request sends nothing. Properties are exactly `{ featureId, surface, interestScore }` and nothing about a filter or a place (AD-73 rule 10).
B5. **State and loaders.** Server state in React Query: the bell answer updates the `['scout-filters']` cache in place (the filter's `notificationRequested`) and the `['feature-interests']` entry; the popup's open state is local component state; no URL state and no zustand. The loader is **Non-Blocking**: the switch's own `saving` status is the indicator, as the wrapper already does; the page does not overlay.
B6. **Translations** exist in `en.json` and `id.json` under `ScoutPage` with the same keys: `bellName` (with `{number}`), `bellPro`, `bellWaiting`, `bellOnHint` only if the design needs it, plus any popup title and description the wrapper takes (`ComingSoon.features.scout_filter_notification.title` and `.description` already exist from 16.5: reuse, do not copy). The Indonesian waiting line is exactly "Notifikasi menunggu fitur". A translations test pins both locales.
B7. **Privacy and accessibility.** The bell carries `ph-no-capture` with the rest of the row; WCAG 2.2 AA with the three suites (the responsive-overflow test, the a11y spec and the visual audit include the row with an off and an on bell, the editor header, and forced-colors for the on state; yellow on ink and the PRO mark meet contrast).
B8. **Documents of the bell's look and the legal check.** Part B updates the documents that describe the bell's look (UX `EXPERIENCE.md` "Bell states", the PRD wording of 3.23 FR164 where it says a plain bell) for the PRO mark, and runs the legal check of `CLAUDE.md` section 8 against its own diff (the privacy text must say what is built: a bell per filter that records the request; nothing is sent).

## Tasks / Subtasks

### Part A (this batch)

- [x] **Task 1: Start from a current master** (A11)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). Read `apps/backend/src/schema/resolvers.ts` around `Mutation:` and the Scout and feature-interest resolvers, `scout-filter-store.ts`, `feature-interest-store.ts`, `assert-settable-feature-id.ts` and `scout.test.ts` before editing. `resolvers.ts` is shared: add only your own lines (contracts 11).
  - [x] Note the baseline of `pnpm --filter backend test` for the files you touch (known unrelated failures: record which, do not fix them).
- [x] **Task 2: The schema** (A1)
  - [x] Add the mutation and update the comments in `scout.graphql`; run both codegens (no diff on a second run). `schema-consistency` and `codegen-consistency` pass.
- [x] **Task 3: The sync** (A3, A4)
  - [x] `lib/scout/sync-notification-interest.ts`: one `EXISTS` statement over `activeOnly(scoutFilters)` and `notification_requested`, then `setFeatureInterestRow(tx, ...)`. Export the feature id constant once, typed `ComingSoonFeatureId` (no third literal copy: `assert-settable-feature-id.ts` keeps its own private one; a test pins that both are `'scout_filter_notification'`).
- [x] **Task 4: The store** (A3, A5)
  - [x] `setScoutFilterNotification` in `scout-filter-store.ts` (lock, read active owned filter with the location join, conditional update, sync, return). `changeScoutFilterDeletion` calls the sync after its `UPDATE`. Update the file's header comment ("the bell column is Story 16.11's, through this file") to say it is built.
- [x] **Task 5: The resolver** (A2, A10)
  - [x] `Mutation.setScoutFilterNotification` beside the other Scout mutations: `requireAuth` first, store call inside the existing `try`/`toScoutFilterGraphQLError`, return `{ filter: scoutFilterRowToGraphQL(...), interestChange }`. No new error mapper is needed; if the generic database-error sentence says "could not be saved" it already fits.
- [x] **Task 6: The ratchet** (A9)
  - [x] The single-writer source-scan test. Also remove the "deferred to 16.11" row's reason in `deferred-work.md` only as the dev workflow directs (mark the 16.5 finding answered here).
- [x] **Task 7: Tests** (A2, A6 to A8, A10; see "Testing Requirements")
  - [x] Update `scout.test.ts`: the test "the bell mutation is not here" becomes "the bell mutation exists and takes no user argument" and the `interestChange: 'UNCHANGED'` assertions of delete and restore keep their meaning only where no bell is on (add the bell-on cases). New `lib/scout/sync-notification-interest.test.ts`, bell cases in `scout-filter-store.test.ts` (or a new `scout-bell.test.ts`), the race tests, and the ratchet. Tests delete the users they create (`feature_interests` and `scout_filters` go by `ON DELETE CASCADE`) so the row-count ratchet stays green.
- [x] **Task 8: Documents** (A12)
  - [x] Contracts 7.1 and 7.2, `2-backend.md`, `3-database.md` as in A12. `Legal docs: no change in the API pull request` in the Completion Notes (see "Legal documents").
- [x] **Task 9: Verify** (A1 to A12)
  - [x] From the repository root: both codegens leave no diff on a second run; `pnpm --filter backend test` for the new files, then as a whole (record failures that are not yours); the row-count ratchet on the new test files (`npx tsx scripts/run-tests-with-row-count-ratchet.ts <file>` from `apps/backend`, seeded database, `GEOAPIFY_API_KEY=test-geoapify-key`); `pnpm --filter backend lint` (includes `lint:invariants`) and `build`; `pnpm --filter web build` (the generated file is type-checked there). `git diff --stat origin/master` lists only this story's files.

### Part B (a later batch; leave unchecked in part A)

- [ ] **Task 10: Start from a current master, after part A is merged and its `deploy-infrastructure` job on `master` is green** (B1)
- [ ] **Task 11: Contracts and UX documents first** (B2, B8): `scout-shared-contracts.md` 8.4 (the `bell` props are in; record the PRO mark and any prop it needs, e.g. a `proLabel`), 10 (`ScoutPage.bell*` keys), and the UX/PRD wording of the bell for the PRO mark.
- [ ] **Task 12: `ScoutBellButton`** (B2): component, types, labels, tests (states, `aria-pressed`, fixed name, reduced motion, 44 px, `ph-no-capture`), index export. Built and tested first, on its own commit.
- [ ] **Task 13: Row and editor** (B3): the `bell` prop on `ScoutFilterRow` and `ScoutFilterEditor`; tests for DOM order, separate controls, no editor opening from the bell, header placement and absence for a new filter.
- [ ] **Task 14: Document and wiring** (B1, B4, B5): `setScoutFilterNotification` in `features/scout/scout-filters.graphql` (the file's header already says so) with `ScoutFilterFields` and `interestChange`; a hook that holds the popup state and builds the per-filter `interest` source; the page and `ScoutFilterEditorConnected` mount it; delete, restore and unreadable-row delete call `trackComingSoonChange` per `interestChange`; focus return; cache updates.
- [ ] **Task 15: Translations and accessibility** (B6, B7): both locale files, the translations test, the responsive-overflow, a11y and visual-audit entries.
- [ ] **Task 16: Browser test and legal check** (B7, B8): one scenario: bell on from a row, popup switch on, row shows on state; delete and undo keep the bell value; sign-out and the legal check of section 8.
- [ ] **Task 17: Verify** (B1 to B8): web build, lint, the three suites, the translations test.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md`, `_bmad-output/project-rules/backend-database.md`, `security.md` and `testing.md` (`apps/backend`, `packages/database`). `apps/backend/CLAUDE.md` says the same. Part B also reads `frontend-ui.md` and the UX document `planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` ("Bell states") and `mockups/04-bell-on-off.png`.
- The Epic 11 and 12 block of `project-context.md` is **not** in play: the story touches none of extraction, schedules, `Query.events`, the event card, registration, outbound links or geocoding. `resolvers.ts` is shared: add one resolver and nothing else.
- PRD: 3.23 (FR164, FR165), 4.25, 4.26. Spine: AD-74 (rules 3 to 5), AD-73 rule 7 (the lock), AD-8 rule 4 and its recorded departure, AD-7. Contracts: 7, 8.4, 9, 10, 11, 12, 13.
- Decisions: owner, 2026-12-30 (see Story Details): the bell is a button only, the switch is per filter, the PRO mark, no rate limit. From `decisions/s-C25-parta.md`: scope is slice C25 / Story 16.11 only; no navigation link and no Feed change (16.12); API first; every shape and name from `scout-shared-contracts.md`; the defaults of contracts 13 accepted; a review that asks how to handle `patch` findings is answered "Leave as action items"; the repository is public (no real post URLs, captions, account or event names, keys or database URLs in any committed file or pull request text); a child never merges.

### Current code state, what this story changes, what must be preserved

- `apps/backend/src/lib/scout/scout-filter-store.ts` (UPDATE; read in full). Today: `listScoutFilters`, `createScoutFilter`, `updateScoutFilter`, `changeScoutFilterDeletion` (all with an optional `database` argument for races), typed errors (`ScoutFilterNotFoundError`, `ScoutFilterStateTransitionError`, `ScoutFilterUserGoneError`, ...), the UUID check before any statement, `lockUserRow` imported from `../subscriptions/subscription-cap.js`. **State before this story** (now changed, see Completion Notes): `changeScoutFilterDeletion` ended with a comment "Story 16.11 calls `syncScoutNotificationInterest(tx, userId)` HERE" and returned `interestChange: 'UNCHANGED' as FeatureInterestChange`. **What the story changed:** one new function, one call and the removal of the cast and comment. **Preserved:** the lock first, the cap before the `UPDATE` on restore, the state predicates in the `UPDATE`, the order of statements, the UUID check, the fixed-sentence errors.
- `apps/backend/src/lib/feature-interests/feature-interest-store.ts` (READ ONLY): `setFeatureInterestRow(executor, { userId, featureId, interested })` is one atomic statement (`INSERT ... ON CONFLICT DO NOTHING RETURNING` or `DELETE ... RETURNING`), takes `db` or a transaction, does not check the id. **Do not change it** and do not add a second writer.
- `apps/backend/src/lib/feature-interests/assert-settable-feature-id.ts` (READ ONLY): refuses unknown ids and the bell id with fixed sentences; holds a private `BELL_FEATURE_ID`. The 16.5 review dismissed the local constant; leave it.
- `apps/backend/src/schema/resolvers.ts` (UPDATE, shared): the Scout mutations (`createScoutFilter`, `updateScoutFilter`, `deleteScoutFilter`) and `setFeatureInterest`; `toScoutFilterGraphQLError` maps the typed errors. **Change:** one resolver beside `deleteScoutFilter`. **Preserve:** every other resolver and the ratchets' lists.
- `apps/backend/src/schema/scout.graphql` (UPDATE): header says "`setScoutFilterNotification` (the bell) is Story 16.11's and is not here"; `ScoutFilterChange.interestChange` comment. **Change:** add the mutation, fix the comments. **Preserve:** every type and field.
- `apps/backend/src/schema/scout.test.ts` (UPDATE): holds the test "schema: no argument names a user, and the bell mutation is not here" (its list of four field names) and the `interestChange: 'UNCHANGED'` assertions. These **must change on purpose**, not be worked around.
- `packages/database/schema.ts` `scoutFilters.notificationRequested` and `featureInterests` (READ ONLY; migration A, Story 16.1): `notification_requested boolean not null default false`; `feature_interests (user_id, feature_id)` primary key, hard delete, RLS on with no policy. **No migration.**
- `packages/shared-types/src/coming-soon.ts` (READ ONLY): `COMING_SOON_FEATURES` includes `scout_filter_notification`; `FeatureInterestChange`.
- Generated files `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (UPDATE by codegen only).
- Part B read-and-change list (for the part B session): `packages/ui/src/features/scout/ScoutFilterRow.tsx` and `.types.ts`, `ScoutFilterEditor.tsx` and `.types.ts` (each gains `bell?`; contracts 8.4 has commented placeholders), `apps/web/src/features/scout/scout-filter-rows.tsx`, `ScoutFilterEditorConnected.tsx` (its delete and undo send **no** analytics today, contracts 9, "As built by 16.8"), `use-delete-unreadable-filter.ts`, `use-scout-filters.ts`, `scout-filters.graphql`, `apps/web/src/features/coming-soon/ComingSoon.tsx`, `use-feature-interest.ts` (`FeatureInterestSource`) and `coming-soon-analytics.ts` (`trackComingSoonChange`, written for this story's delete and restore), and the page under `apps/web/src/app/[locale]/scout/`.

### The bell write and the sync, step by step

1. `setScoutFilterNotification`: UUID check (not a UUID gives `ScoutFilterNotFoundError` before any statement) -> `database.transaction` -> `lockUserRow` (null: `ScoutFilterUserGoneError`) -> `SELECT` the filter with the `LEFT JOIN` on the user's active location, `WHERE id = ? AND user_id = ? AND deleted_at IS NULL` (none: `ScoutFilterNotFoundError`) -> if `row.notificationRequested !== requested`, `UPDATE ... SET notification_requested, updated_at = now WHERE id = ? AND user_id = ? AND deleted_at IS NULL RETURNING *` (no row back: the daily sweep or a delete took it: `ScoutFilterNotFoundError`) -> `syncScoutNotificationInterest(tx, userId)` -> return.
2. `syncScoutNotificationInterest`: `SELECT EXISTS (SELECT 1 FROM scout_filters WHERE user_id = ? AND deleted_at IS NULL AND notification_requested)` expressed with `activeOnly(scoutFilters)` (a hand-written `isNull(deletedAt)` fails `lint:invariants`) -> **shape guard:** unless the read is one row whose `interested` is a boolean it throws `ScoutNotificationSyncError` (fixed text; the resolver answers "Scout filter could not be saved" and logs `bell sync failed`), so a changed driver shape can never read as "no bell" and remove a valid entry -> `setFeatureInterestRow(tx, ...)`. Two statements in series, inside the caller's transaction.
3. Why the lock is enough: `lockUserRow` is `FOR NO KEY UPDATE` on the user row, so two requests of one user queue; the second starts its statements after the first commits and (READ COMMITTED) sees its writes. The key-share lock that the `feature_interests` foreign-key insert takes on `users` does not conflict with it, so the write inside the transaction does not block itself. A request for **another** user never waits.
4. Delete and restore: the sync comes **after** the `UPDATE` in the same transaction, so a refusal (cap, state, not found) rolls everything back and leaves the entry as it was. A restore returns `CREATED` when the restored filter's bell is on and no other bell is on; a delete returns `REMOVED` when the deleted filter held the last bell.
5. The daily sweep hard-deletes only filters that are already deleted, which never count as bells, so it needs no sync.
6. A filter row can hold `notification_requested = true` and be deleted: the value is kept so an undo restores the bell (contracts 3.1). It does not count while deleted.
7. Account deletion removes both tables' rows by cascade.

### Deferred findings this story answers (grep of `deferred-work.md`, entries that name Story 16.11)

| Finding | Answer here |
|---|---|
| 16.5: `setFeatureInterestRow` is documented as the only writer of `feature_interests`, but no ratchet enforces it; add one when Story 16.11 adds its caller | A9, Task 6: the source-scan ratchet. |
| 16.5: `setFeatureInterest` has no per-user throttle; each toggle returns `CREATED` or `REMOVED`, so the score events of part B can be inflated by toggling | Owner, 2026-12-30: no limit, nothing is sent (the feature is PRO and not built). A11 says so; the finding is recorded as **accepted for the API**. Part B does not add a throttle either unless the owner asks. |

Mark both as answered in `deferred-work.md` as the dev workflow directs (do not rewrite the file).

### Architecture & UX Gate Findings

- **Source of Gates 1 and 3:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25), so they were not re-run. It lists **G1-2** (the web deploys minutes before the API: two pull requests, API first, 16.11 named) and **G1-3** (`ScoutFilterChange`, the departure from AD-8 rule 4, already built by 16.6). It lists no prerequisite story for 16.11.
- **Lightweight guard (anything the sweep did not anticipate?):** the API half adds one mutation and one helper over two existing tables and an existing writer; no external service, queue, Lambda, schedule, library, table, column or environment variable. It uses no queue of the three-queue pipeline and no AI Gateway adapter. It sends nothing. **No gap found.**
- **Gate 2 (UI complexity and reusability), run 2026-12-30 with Freya's lens by a subagent on the web half (the bell button, the `bell` prop of row and editor, the popup wiring, the delete and restore analytics, translations): `GATE 2: NO GAP`.** One small stateless presentational button with two states, used only inside two existing components that each gain one optional prop; the popup, the wrapper and the soft-delete hook already exist, so no new complex hook or util. It stays one story; part B builds and tests the button first. The four UI risks it named are pinned in B2 and B3: nested interactive controls (the bell is a sibling of the edit button, tab order, 44 px target, 360 px width); focus return and popup state (focus to the same filter's bell on every way of closing and after delete and undo, `aria-pressed` changes only when the answer arrives, a failed save keeps the old state); the accessible name and the PRO mark (one fixed name with the number and PRO, not changing with state, not read twice); reduced motion and non-colour cues (`aria-describedby` on the waiting line, contrast, forced colours). The PRO mark is the owner's addition to the approved mockup.
- **No new prerequisite story key was added to `sprint-status.yaml` or `epics.md`.**
- **Infrastructure shard check** (`docs/infrastructure/index.md`): `2-backend.md` and `3-database.md` get their lines (Task 8); `architecture-diagram.md` and `high-level-overview.md` unchanged. **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched.
- **Merge order:** part A first; part B waits for part A's merge and a green `deploy-infrastructure` job on `master` (a push to `master` deploys the web minutes before the API, G1-2). Story 16.12 (navigation) waits for both.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration.** Alignment points the code keeps:

| Thing | Database | TypeScript | GraphQL |
|---|---|---|---|
| the bell | `scout_filters.notification_requested` `boolean` not null default `false` | `ScoutFilter.notificationRequested: boolean` (shared-types 4.1) | `ScoutFilter.notificationRequested: Boolean!`; argument `requested: Boolean!` |
| the entry | `feature_interests (user_id uuid, feature_id text 1..64, created_at)`; id `scout_filter_notification` | `ComingSoonFeatureId`, `FeatureInterestChange` (`CREATED`, `REMOVED`, `UNCHANGED`) | `FeatureInterestChange` enum (16.5), `ScoutFilterChange { filter, interestChange }` |
| the mutation | | `setScoutFilterNotification({ userId, id, requested })` | `setScoutFilterNotification(id: ID!, requested: Boolean!): ScoutFilterChange!` |
| web enums | | the web codegen makes `FeatureInterestChange` a TypeScript enum, not assignable to the shared union: part B maps with the existing `toChange` in `use-feature-interest.ts` | |

- **Required DB migration changes:** none. **Required TypeScript changes:** the sync, the store function, the resolver, the regenerated types. **Backward compatibility and rollout:** purely additive; an old client never calls the new field. Existing rows all have the bell off, so the entry is absent for everyone and stays consistent with the rule at deploy; no backfill is needed (and the sync is self-correcting on the first bell call anyway).
- **Verification checks:** the real-database tests of A6 and A7 read the two tables; `codegen-consistency` and `schema-consistency`; the unchanged `row-level-security.test.ts` (both tables already hold a row).

### State management and async loaders

- **Part A:** none (no web code).
- **Part B:** Server State (React Query): `['scout-filters']` and `['feature-interests']`; Client Global State: none; URL State: none (`/scout` has no query parameter, contracts 8.3). Popup open state is local. **Loader category: Non-Blocking** (the popup's switch shows `saving`; no overlay), unlike the editor's Save and Delete, which keep the Blocking loader.

### Analytics (AD-5), translations (AD-6)

- **Part A:** none; no analytics event, no locale key, no UI string. Error messages are fixed English sentences for developers; the web maps `extensions.code`.
- **Part B, events (all sent by the existing wrapper and `trackComingSoonChange`, never by the button):** `coming_soon_opened { featureId: 'scout_filter_notification', surface, interestScore: 1 }` once per opening; `coming_soon_subscribed { featureId, surface, interestScore: 5 }` when the answer is `CREATED`; `coming_soon_unsubscribed { featureId, surface, interestScore: -5 }` when the answer is `REMOVED`, **from the bell, and from a delete or restore of a filter**. `surface` is `scout_filter_row` (row, and delete and restore) or `scout_filter_editor` (the bell in the editor header). Exactly three properties; no filter content, place, position or id.
- **Part B, locale keys (`en` and `id`, same keys):** `ScoutPage.bellName` (with `{number}`), `ScoutPage.bellPro`, `ScoutPage.bellWaiting` ("Notifikasi menunggu fitur" in `id`); the popup texts are `ComingSoon.features.scout_filter_notification.title` and `.description` from 16.5 (reuse).

### Legal documents (`CLAUDE.md` section 8)

- **Triggers that may apply:** a new use of existing user data (a bell per filter, stored with the filter) and a feature the documents do not mention by name. Today's privacy text already says "When you ask to be told when an announced feature is ready, we store which feature it is and when you asked" and describes Scout filters; it does not mention a bell.
- **Part A:** the change is reachable only by a client that calls the API directly (no screen has a bell), so, as for 16.5 and 16.6 (owner answers of 2026-12-26 and 2026-12-29), the documents change with the web half. **Choice for the owner to approve at the gate (item 6 below).** The Completion Notes of part A say `Legal docs: no change in the API pull request`; `CURRENT_LEGAL_VERSION` is not raised by this story.
- **Part B:** Task 16 checks the diff against the triggers and updates `apps/web/content/legal/{terms,privacy}.{en,id}.md` (both languages, the same sections, `lastUpdated` in all four files) if the bell makes them wrong. Describe only what is built: a bell per filter that records the request; nothing is sent; no notification feature exists.
- **Residual window:** between part A's deploy and part B's, the bell can be written only by a direct API call. Mention it in the Completion Notes.

### Package boundaries

- **Reusable function or mechanism:** the sync is database-coupled (Drizzle, `tx`), so it lives in `apps/backend/src/lib/scout/`, **not** `packages/domain` (DB/ORM code does not belong there). No `packages/domain` change, so no 100% coverage task; tests use `node:test` in `apps/backend`.
- **Reusable UI component (part B):** `ScoutBellButton` is a presentational component: it is created in **`packages/ui`** (`src/features/scout/`), with labels as props, no data access and no analytics (AD-33; contracts 8.4).
- **Dependency rules:** react-query, nuqs, zustand, zod, Playwright, Firebase JS stay in `apps/web` only (part B uses React Query only); `ajv` is not needed. No new package.
- **Schema changes:** none, so the "Drizzle-kit generated migration" rule does not apply; if a migration seems needed, stop and ask.
- **Query DSL rule (AD-1, AD-2):** no event collection is retrieved; no endpoint is added beyond the one mutation of contracts 7.1.
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched.

### Previous story intelligence

- **Story 16.6 part A (done, same files):** copy its test harness (`scout.test.ts`: yoga with a mocked `context.user`, real database, `enableQueryDebug`/`getExecutedQueryCount`; `scout-filter-store.test.ts`: a second `postgres` client with `max: 12` passed as `database`, because `db` is `max: 1`). Its review habit: findings were missing negative tests and one-sided comparisons; assert both directions (a refusal writes nothing **and** a row count proves it; an unknown id and a foreign id answer the same).
- **Story 16.5 part A (done):** `setFeatureInterestRow` and the refusal of the bell id; the part B wrapper takes an `interest` source for this story's switch. The review of 16.5 deferred the writer ratchet to here.
- **Story 16.10 (done, and its reviews):** `ScoutFilterRow` was built with a `// bell?` comment as the placeholder; the row is one `<li>` with the edit button and (for the unreadable variant) a delete button, so the bell is a third control beside them; focus handling after delete and undo exists in the page (`focus-after-close.ts`) and must not break.
- **Story 16.8 (done):** the editor's Delete and Undo send no analytics (contracts 9); part B adds them with the bell.

### Git intelligence

`origin/master` was at the merge of PR 595 (Story 16.10's follow-up) when this story was created; the working branch is `claude/s-C25-parta` (its head is the decisions commit). Recent commits are Story 16.10 rounds (scroll hold, card line, running events) and `s-E13`; none touches `scout-filter-store.ts`, `feature-interest-store.ts` or the Scout resolvers. Merge `origin/master` first (Task 1).

### Latest technical information

No new library or version. Drizzle: `db.transaction(async (tx) => ...)`; `lockUserRow(tx, userId)` is `.for('no key update')`; the `EXISTS` read ships as `tx.execute(sql\`select exists (...) as interested\`)` with `activeOnly(scoutFilters)` inside (a `tx.select({ found: sql ... })` with no `from` returned no row with this driver, see the Implementation Plan); `postgres.js` returns `boolean` as a JS boolean. A race test needs **two or more connections** (open a second `postgres()` client with `max` above 1 and pass its Drizzle handle as `database`).

### Project Structure Notes

- New: `apps/backend/src/lib/scout/sync-notification-interest.ts` and `.test.ts`; the writer ratchet test (beside the other ratchets, e.g. `apps/backend/src/lib/feature-interests/feature-interest-writers.ratchet.test.ts`). Names are kebab-case (contracts 1). Part B: `packages/ui/src/features/scout/ScoutBellButton.tsx` (+ `.types.ts`, test).
- Updated: `scout-filter-store.ts` (+ its tests), `schema/scout.graphql`, `schema/resolvers.ts`, `schema/scout.test.ts`, the two generated files, `scout-shared-contracts.md`, `docs/infrastructure/2-backend.md` and `3-database.md`, `deferred-work.md` (answers).
- Conflicts or variances: contracts 7.2 names `setScoutFilterNotification({ userId, id, requested })` in `lib/scout/`; this story puts it in `scout-filter-store.ts` (the only writer of `scout_filters`, whose header comment says the bell column goes through it) and the sync in its own file as the contract says.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.11"; "Story 16.5", "16.6", "16.10", "16.12"]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 3 (3.1, 3.2), 4.2, 7 (7.1, 7.2), 8.4, 9, 10, 11, 12, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-74 (rules 3 to 5), AD-73 (rule 7), AD-8, AD-7]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-2, G1-3]
- [Source: PRD `prd.md`, 3.23 (FR164, FR165), 4.25, 4.26]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md`, "Bell states"; `mockups/04-bell-on-off.png`]
- [Source: `_bmad-output/project-context.md`; `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `apps/backend/src/lib/scout/scout-filter-store.ts`; `apps/backend/src/lib/feature-interests/`; `apps/backend/src/lib/subscriptions/subscription-cap.ts`; `apps/backend/src/schema/scout.test.ts`; `apps/backend/src/schema/auth-surface.ratchet.test.ts`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` (entries naming Story 16.11)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C25-parta.md` (owner answers of 2026-12-30)]
- [Source: `_bmad-output/implementation-artifacts/16-5-show-one-coming-soon-popup-and-record-interest.md`, `16-6-save-scout-filters-for-the-account.md`, `16-8-create-and-edit-a-filter.md`, `16-10-show-the-scout-page.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/backend-database.md`, `security.md`, `testing.md` (part B adds `frontend-ui.md`)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-74 rules 3 to 5, AD-73 rule 7, AD-8, AD-7; AD-3 (no schema change)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 3, 4.2, 7, 8.4, 9, 10, 11, 12, 13
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `architecture-diagram.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

Part A:
- `apps/backend/src/schema/scout.graphql` (one mutation, comments)
- `apps/backend/src/lib/scout/sync-notification-interest.ts` and its test (new)
- `apps/backend/src/lib/scout/scout-filter-store.ts` (`setScoutFilterNotification`; the sync call in `changeScoutFilterDeletion`) and its tests
- `apps/backend/src/schema/resolvers.ts` (one resolver)
- `apps/backend/src/schema/scout.test.ts` (updated assertions, bell cases)
- the writer ratchet test (new)
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (codegen)
- `_bmad-output/planning-artifacts/scout-shared-contracts.md` (7.1, 7.2; 7.1 error table also in the extra round); `docs/infrastructure/2-backend.md`, `3-database.md`; `deferred-work.md` (answers)
- Not touched: `packages/database` (no migration), `packages/domain`, `packages/shared-types`, `packages/ui`, `apps/web/src` apart from the generated file, `apps/web/locales`, `apps/web/content/legal`, `apps/infrastructure`, `.github/workflows`, `epics.md`.

Part B (for the later batch): `packages/ui/src/features/scout/ScoutBellButton.tsx` and types, `ScoutFilterRow`, `ScoutFilterEditor` (+ types, tests, index); `apps/web/src/features/scout/scout-filters.graphql`, a bell hook, `scout-filter-rows.tsx`, `ScoutFilterEditorConnected.tsx`, `use-delete-unreadable-filter.ts`, the page; `apps/web/locales/en.json` and `id.json`; the browser specs; the UX and PRD wording; the legal files if the check says so.

### Rule Mapping

- AD-74 rule 5 (the entry exists exactly while an active filter has its bell on; every write that can change it sets it in its own transaction under the user lock and returns the result of rule 3) -> A3 to A7.
- AD-74 rule 3 (tracking follows the stored entry; `UNCHANGED` sends nothing) -> A4, A5; B4.
- AD-74 rule 4 and the "general mutation refuses this id" clause -> A8, A9.
- AD-73 rule 7 (`lockUserRow`, statements in series) -> A3, A7; AD-73 rule 8 (`requireAuth` first, only the session's user id) -> A2; AD-73 rule 10 (no filter content in logs or analytics) -> A10, B4.
- AD-7 (auth surface) -> A1, A2. AD-8 rule 4 departure (`ScoutFilterChange`) is already built.
- Contracts 7.1, 7.2, 8.4, 9, 10, 11 -> the names and shapes above; contracts 13 item 4 (no bell until saved) -> B1, B3.
- Backend rule "one connection, never four queries in flight" -> every write path is a single transaction of statements one after another.
- Soft-delete convention (`activeOnly`) -> A4.
- Persistent rules: reusable UI in `packages/ui` (B2); the sync is DB-coupled and stays in `apps/backend`; no external service so no `SETUP_WALKTHROUGH.md`; analytics events listed (B4); locale keys listed (B6); state and loader categories stated; no schema change; docs updated (A12).

### Verification Plan

- From the repository root: both codegens twice (no diff the second time); `pnpm --filter backend test` for the new and changed files, then as a whole (record failures that are not yours); the row-count ratchet on the new test files; `pnpm --filter backend lint` (with `lint:invariants`) and `build`; `pnpm --filter web build`.
- Runtime proof: the race tests of A7 on a real Postgres with several connections; the invariant "entry iff an active bell" checked against the tables after every step of A6.
- Boundary proof: `git diff --stat origin/master` lists only the files of the File List.
- Part B (later): web build, lint, the three suites, the translations test, one browser scenario.

## Pre-Coding Approval Gate

State: **approved by the owner on 2026-12-30**, all choices as written (source: `decisions/s-C25-parta.md`, "Gate, 2026-12-30" and "Gate approval 2026-12-30"). Choice 6 and choice 4 were confirmed by name.

- [x] Scope confirmation: part A only, A1 to A12 (schema, `setScoutFilterNotification`, the sync, the delete and restore call, the writer ratchet, tests, contracts and infrastructure documents, regenerated types). No migration, no web code apart from the regenerated types file, no `packages/*` change, no legal change. Part B (B1 to B8) stays unchecked.
- [x] Architecture and boundary confirmation: names and shapes exactly as contracts 7.1 and 7.2; the bell write in `scout-filter-store.ts` (the one writer of `scout_filters`), the sync in `lib/scout/sync-notification-interest.ts`, the one writer of `feature_interests` untouched; every bell, delete and restore write under `lockUserRow`.
- [x] Testing plan confirmation: the invariant checks of A6, the real-database races of A7 with several connections, the refusal and leakage tests, the writer ratchet, the updated `scout.test.ts`, the unchanged auth-surface and row-level-security tests.
- [x] Choices that go beyond the epic's wording, each with its source (for the human to approve):
  1. **No per-user rate limit and no new budget constant.** Source: owner, 2026-12-30 (answers in `decisions/s-C25-parta.md`: "the notification is pro feature, dont build now. We only build the button").
  2. **The switch is per filter** (state saved with the filter, entry shared across bells). Source: owner, 2026-12-30; epics 16.11 AC 1; PRD 3.23 FR164.
  3. **The bell button shows the PRO mark** (part B; a deviation from the approved mockup). Source: owner, 2026-12-30.
  4. **A bell set to the value it already has writes no row and does not change `updatedAt`, but the sync still runs** (it makes the entry equal the truth). Source: a mechanical choice of this story; consistent with the "no request on an unchanged edit" rule of 16.8.
  5. **The bell write takes the user lock; `updateScoutFilter` stays lock-free and never touches the bell.** Source: contracts 7.2 ("Create, restore, delete and the bell run in one transaction that starts with `lockUserRow`") and 7.1.
  6. **Legal documents change with part B, not part A; `CURRENT_LEGAL_VERSION` is not raised by this story.** Source: the owner's answers of 2026-12-26 (16.5) and 2026-12-29 (16.6, 16.8) for the same situation; confirmed by the owner for 16.11 on 2026-12-30 (gate question of the root session).
  7. **The single-writer ratchet is added here** (answers the 16.5 deferred finding). Source: `deferred-work.md`.
  8. **The sync's feature id constant is exported once from the new file; `assert-settable-feature-id.ts` keeps its own private copy**, pinned equal by a test. Source: the 16.5 review dismissed the local constant.
- [x] Explicit approval state: **approved (owner, 2026-12-30)**
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-16-readiness.md`, swept) lists no prerequisite for 16.11 beyond the done stories (16.5, 16.6, 16.10); Gate 2 ran on the web half: no gap. Confirm only that no gap was found.

## Testing Requirements

- [x] Backend tests, real database (the testing trophy; the 100% rule is for `packages/domain` only, and this story changes none):
  - **Sync** (`sync-notification-interest.test.ts`): no active bell gives no entry; one active bell gives `CREATED` once then `UNCHANGED`; a deleted filter's bell does not count; a user with the entry and no active bell gets `REMOVED`; another user's bells and entry are untouched; the feature id equals the one `assertSettableFeatureId` refuses.
  - **Resolver and store** (yoga with a mocked `context.user`, the pattern of `scout.test.ts`): signed out gives `UNAUTHENTICATED` and writes nothing; bell on and off round trip with `notificationRequested` and `interestChange` as in A6; `updatedAt` changes on a real change and not on an equal value; position, keyword and the other parts are never touched; a non-UUID id, an unknown id, another user's id and a deleted filter's id give the same `NOT_FOUND` and write nothing (row count of both tables unchanged); the filter comes back with `locationPreferenceId: null` when its saved location is gone; a moderator's bell works the same.
  - **Entry invariants** (A6): the full sequence listed there, each step asserting the table; delete and restore return `REMOVED`/`CREATED`/`UNCHANGED` as listed; a refused restore at the cap leaves the entry and the filter unchanged; `updateScoutFilter` keeps bell and entry.
  - **Races** (A7): several connections, pairs run in a loop, final state checked against the rule; the allowed result pairs are listed in the test; one manual run without the lock shows the test can fail (record it in the Completion Notes).
  - **Refusals and leakage** (A10): messages and captured console output hold no keyword, label or coordinate; the four-field schema introspection no longer says the bell is absent: it lists five Scout fields and no argument names a user.
  - **Query counts** (`enableQueryDebug`, `getExecutedQueryCount`): the bell write runs a fixed small number of statements in series (assert the count, never parallel).
  - **Writer ratchet** (A9): passes on the repository, fails on a made-up offending source, and the scanned-file count is above its floor.
  - Unchanged and green: `auth-surface.ratchet.test.ts` (no allow-list edit), `row-level-security.test.ts`, `schema-consistency`, `codegen-consistency`, `migrations-journal-order.ratchet.test.ts`, `feature-interests.test.ts` (the bell id still refused), the existing Scout store and sweep tests, `lint:invariants`, the row-count ratchet (tests delete the users they create).
  - **Time in tests:** never assert `created_at`/`updated_at` to a value; assert "changed" or "equal to the previous value".
- [x] E2E (Playwright): none in part A (no screen). Part B: one scenario (B7, Task 16) stays for part B.
- [ ] Part B tests (later): `ScoutBellButton` states, name, `aria-pressed`, reduced motion, size; row and editor DOM order, separate controls, no editor opening; the hook (per-filter `interest`, no flip before the answer, failed save keeps the old state); analytics: exactly one event per entry change, none for `UNCHANGED`, none for a failed request, exactly three properties; translations in both locales; focus return; the responsive-overflow, a11y and visual-audit entries.

## Deliverables Checklist

- [x] Part A: the schema change, the sync, the store function, the resolver, the writer ratchet, the tests, regenerated types, contracts and infrastructure documents
- [x] `pnpm --filter backend lint`, `build` and the named tests pass; the row-count ratchet is green for the new files; codegen leaves no diff; `pnpm --filter web build` passes
- [x] Completion Notes (part A) record: the pre-coding choices as approved, the commands run with results (failures that are not this story's named), `Legal docs: no change in the API pull request` with the reason, that `CURRENT_LEGAL_VERSION` was not raised, that `architecture-diagram.md` and `high-level-overview.md` needed none, that no E2E applies yet, the manual run that shows the race test fails without the lock, the residual window, and which deferred findings were answered
- [ ] Part B deliverables stay unchecked until part B: `ScoutBellButton`, row and editor props, document, wiring, analytics, translations, accessibility entries, browser scenario, the legal check, the UX and PRD wording

## Out of Scope

- Sending any notification, email or push; a notification feature of any kind (PRO, not built; owner 2026-12-30). A per-user rate limit or budget for the bell (owner 2026-12-30).
- The navigation link to `/scout` and the Feed change: Story 16.12.
- In part A: every file of `apps/web` except the regenerated types file; the bell button, the popup wiring, the editor and row changes, the analytics events of the web, translations, any client call or new `.graphql` document in `apps/web` (all of it is part B, unchecked above); the legal documents.
- A change to `setFeatureInterest`, `setFeatureInterestRow` or `assertSettableFeatureId`; a migration, a new index or column; a change to `packages/domain`, `packages/shared-types` or `packages/ui` in part A; reordering filters; the cap rules.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction: A1 to A12 for part A (B1 to B8 stay for part B)
- [x] Required tests passing (sync, store, resolver, invariants, races, leakage, ratchet)
- [x] Lint and type checks passing for the touched packages (`backend`, and the type-check of `web` through its build)
- [x] Accessibility: not applicable to part A (no UI); part B meets B2, B3 and B7
- [x] Legal docs: checked against `CLAUDE.md` section 8; part A `Legal docs: no change in the API pull request` (confirmed by the owner, choice 6, 2026-12-30); part B runs the check on its own diff
- [x] Architecture diagram: unchanged (no service, queue, Lambda, scraper, database, host or major library added); `high-level-overview.md` unchanged
- [x] Status handling: after part A dev and its review the story file and `sprint-status.yaml` stay `in-progress`; it moves to `review` only when part B is done (part A dev: `in-progress` kept)

## Completion Status

- [x] Part A implementation complete (status stays `in-progress`).
- [ ] Part B implementation complete (status `review`).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story`, 2026-12-30, batch `s-C25-parta`.

### Implementation Plan

- Schema and codegen first, then the sync, then the store function and the change to `changeScoutFilterDeletion`, then the resolver, the tests (invariants, then races), the ratchet, then documents. Done in that order.
- The sync reads with `tx.execute(sql`select exists (...)`)` (one statement, `activeOnly(scoutFilters)` inside, so `lint:invariants` passes). A first draft used `tx.select({ ... })` with no `from`; it returned no iterable row with this driver, so it was replaced before any test relied on it.
- `setScoutFilterNotification` lives in `scout-filter-store.ts` (the one writer of `scout_filters`), the sync in its own file, as the story's "Conflicts or variances" says.

### Debug Log References

- Baseline: `pnpm --filter backend test` files touched (`scout.test.ts`, `scout-filter-store.test.ts`) were green before the change.
- After the sync call was added, two assertions of `scout.test.ts` changed on purpose: the query counts of delete (5 to 7) and restore (6 to 8), each now carrying the sync's two statements (the `EXISTS` read and the entry write); and the restore test, whose bell was set straight in the table, now sees `UNCHANGED` on delete and `CREATED` on restore with one entry.
- Manual lock check (A7, round one; since the extra round the race test itself fails without the lock): `lockUserRow` was removed from `setScoutFilterNotification` for three runs of `scout-bell-race.test.ts`; each run failed 2 of 6 tests (4 pass, 2 fail). The lock was restored (the file diff shows it) and the six pass.

### Completion Notes List

- **Pre-coding choices as approved** by the owner on 2026-12-30 (all eight choices as written; choices 4 and 6 confirmed by name): no rate limit and no budget constant; per-filter switch; PRO mark (part B); equal bell value writes no row but the sync still runs; the bell write takes the user lock; legal documents with part B; single-writer ratchet here; the feature id constant exported once from the sync file, with `assert-settable-feature-id.ts` keeping its private copy (a test pins both to `'scout_filter_notification'`).
- **Implemented (part A, A1 to A12):** `setScoutFilterNotification(id, requested): ScoutFilterChange!` in `scout.graphql` (comments updated) and one resolver beside `deleteScoutFilter` (`requireAuth` first, existing `try` / `toScoutFilterGraphQLError`); `setScoutFilterNotification` in `scout-filter-store.ts`; `lib/scout/sync-notification-interest.ts`; `changeScoutFilterDeletion` calls the sync after its `UPDATE` (the cast and the "until 16.11" comment are gone; `createScoutFilter` and `updateScoutFilter` do not call it); the writer ratchet; both generated files regenerated by codegen. **Where code and AC text differ, recorded (no AC meaning changed):** A4 says the sync "returns its result unchanged"; it also **throws `ScoutNotificationSyncError`** when its read is not one row with a boolean (added in the first follow-up round; the bell write then rolls back and the answer is the generic database-error sentence, which A10 and contracts 7.1 list). A7's "check once by hand" for the lock is now an automated check (extra follow-up round: the race test fails when `lockUserRow` is removed from a writer). A9's source scan has more clauses than the AC names (table alias, bell id constant, aliased import, callers of the sync; extra follow-up round).
- **Tests added or changed:** `schema/scout-bell.test.ts` (11 subtests after the extra round, 10 before it: signed out, the A6 sequence with table reads after every step, refused restore at the cap, bell on a deleted filter, `updateScoutFilter` keeps bell and entry, A2 same `NOT_FOUND` for four kinds of id and two users, location gone and moderator, A8, query counts, A10 leakage, A10 failures inside the transaction, user row gone); `lib/scout/sync-notification-interest.test.ts` (6 subtests, the shape test included); `lib/scout/scout-bell-race.test.ts` (8 subtests after the extra round, 6 before it; several connections, six rounds per pair, one start gate, overlap asserted, forced orders behind a held lock); `lib/feature-interests/feature-interest-writers.ratchet.test.ts` (5 after the extra round, 3 before it: root and floor, writers, bell id, sync callers, negative cases); `schema/scout.test.ts` updated (five fields, `setScoutFilterNotification` takes `id` and `requested` only, signed-out case, restore and query-count assertions).
- **Commands run and results:** `pnpm --filter backend codegen` and `pnpm --filter web codegen`, a second run leaves no diff (checked by checksum). The row-count ratchet (`run-tests-with-row-count-ratchet.ts`, `GEOAPIFY_API_KEY=test-geoapify-key`) on each new file and on `scout.test.ts`: all pass, no extra rows. `run-check.ts --kind test` (unfiltered): **47 failures, all in `apps/infrastructure` (CDK stack tests)**, none in `apps/backend`, `packages/*` or `apps/web`; they are not this story's (it touches nothing under `apps/infrastructure`): run alone, `invariant-sweep.test.ts` passes, and the full infrastructure run gives 79 pass and 2 fail (`FestgridBackendStack provisions correct resources`, and `the job engine wiring` with "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, SES_FROM_EMAIL_ADDRESS"), so they depend on deploy variables this environment does not have. `run-check.ts --kind lint` (`pnpm lint`, includes `lint:invariants`): 8 of 8 tasks passed. `run-check.ts --kind build` (`pnpm build`, includes `web` build, which type-checks the generated file): 8 of 8 passed. `scripts/sprint-status-comment-check.py`: clean.
- **`git diff --stat origin/master`:** besides this story's files it lists `backlog.yaml`, `sprint-status.yaml` and the decisions file `decisions/s-C25-parta.md`, which the pipeline wrote (status row, the backlog row `IDEA-261230-6uw`, the decisions); they are not part of the implementation.
- **`Legal docs: no change in the API pull request`.** Reason: the bell is reachable only by a direct API call until part B (no screen), so the Terms and Privacy documents change with part B (owner, choice 6, 2026-12-30). `CURRENT_LEGAL_VERSION` was not raised.
- **Architecture diagram:** `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` are unchanged: no service, queue, Lambda, scraper, database, host or major library was added. No cloud or external service setup, so `SETUP_WALKTHROUGH.md` is untouched.
- **No E2E applies yet** (no screen); part B owns the browser scenario.
- **Residual window:** between part A's deploy and part B's, the bell can be written only by a direct API call; nothing is sent in any case.
- **Deferred findings answered:** the 16.5 writer-ratchet finding (answered by `feature-interest-writers.ratchet.test.ts`) and the 16.5 per-user throttle finding (accepted for the API, owner 2026-12-30, backlog `IDEA-261230-6uw`); both are marked in `deferred-work.md`.
- **Follow-up round (2026-12-30), 4 review patches:** (1) `3-database.md` and `2-backend.md` stale sentences fixed; (2) `syncScoutNotificationInterest` throws a fixed-message error unless the read is one row with a boolean; (3) A6 refused-restore test keeps another bell on (entry 1 across the refusal) and checks a second refusal with entry 0; (4) A10 test now stubs a driver failure whose text holds the secrets, asserts the fixed answer, the SQLSTATE-only log line, and searches the bell value in messages and output. Tests that fail without the fix: the sync shape test (new, in `sync-notification-interest.test.ts`) and the A6 and A10 tests. Other instances searched: `delete-expired-scout-filters.ts` is the only other raw `execute` read; it uses `rows.length`, no coercion, so no change. `Legal docs: no change`.
- **Extra follow-up round (2026-12-30, owner-approved, after review round 2), 6 patches, all fixed.** (1) Text that contradicted the code: future-tense wording in `feature-interest-store.ts` (two comments), `assert-settable-feature-id.ts` and the title of a store test now says what is built; this file's Dev Notes ("Current code state" marked as the state before the story, the sync step with its shape guard, the `EXISTS` read as shipped) and Completion Notes (the A4 throw, the test counts, recorded above) corrected; contracts 7.1 error table lists the database-error answer for the bell. (2) Ratchet widened: schema-qualified and quoted raw SQL, any non-store use of the `featureInterests` object other than a `.from()` or join read (an alias), `setFeatureInterestRow as`, any file but the sync naming `SCOUT_NOTIFICATION_FEATURE_ID`, comments stripped before matching, the scanned root asserted by path and by known files, one negative case each. (3) Race tests: one start gate, overlap asserted each round, result spread printed, `lock_timeout` on the race client, `DATABASE_URL` asserted; added restore vs bell-on, restore vs bell-off, two deletes of one filter; a held user lock forces both orders of each pair and shows every writer waits for it. (4) A10: a test makes a statement inside the transaction fail (the `EXISTS` read, the entry write, the shape guard) and asserts the fixed answer, no leakage, a log line that names its cause and the rolled-back bell value; the sync throws a typed `ScoutNotificationSyncError`, which the resolver logs as `bell sync failed`. (5) `scout.test.ts` restore and update tests drive the bell through `setScoutFilterNotification` (no hand-written bell). (6) The ratchet pins the sync's callers to `scout-filter-store.ts` (exactly two call sites), with the comment kept.
- **Same cause, other places fixed in that round:** the test helper `clear` of `scout.test.ts` and `scout-bell.test.ts` deleted filters and left a stale entry (a state no bell explains): it now removes the entry too; the update test of `scout.test.ts` also set a bell straight in the table (now through the API, and it checks the entry); the future-tense mention in `assert-settable-feature-id.ts`; the by-hand lock check of A7 is automated (the Debug Log line is the old, round-one check). The docs `2-backend.md` (error type, ratchet clauses, race tests) follow.
- **Tests that fail without each fix:** (1) text only, no test possible; the ratchet and contracts have no executable form of it. (2) the negative cases of the ratchet (one per hole) and the sync-caller rule. (3) the forced-order rounds: removing `lockUserRow` from the bell write or from `changeScoutFilterDeletion` turned five of the race subtests red (run by hand during this round and restored). (4) the new A10 in-transaction test (the third case needs `ScoutNotificationSyncError`'s log line). (5) the restore test now fails unless the API made the entry; (6) the ratchet's caller test.
- **Commands run (extra round):** `scout-bell.test.ts`, `scout.test.ts`, `sync-notification-interest.test.ts`, `scout-bell-race.test.ts`, the ratchet: green; the row-count ratchet on each of the five touched or new test files: exit 0, no extra rows. `run-check.ts --kind lint` (8 of 8) and `--kind build` (8 of 8) pass; `--kind test` (unfiltered) gives the same 47 failures as round one, all in `apps/infrastructure` (CDK stack tests that need deploy variables this environment lacks), none in `apps/backend`, `packages/*` or `apps/web`. `scripts/sprint-status-comment-check.py`: clean. No codegen was needed (no schema change). `Legal docs: no change` (no data, vendor, cookie or retention change). `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` unchanged.
- **Status:** the story and its `sprint-status.yaml` row stay `in-progress` (owner decision: not `review` until part B). Part B tasks 10 to 17 stay unchecked.

### File List

- `apps/backend/src/schema/scout.graphql` (modified)
- `apps/backend/src/schema/resolvers.ts` (modified: one resolver, two imports, one log line for the sync's failure)
- `apps/backend/src/lib/feature-interests/feature-interest-store.ts`, `assert-settable-feature-id.ts`, `feature-interest-store.test.ts` (comments and a test title only, extra round)
- `apps/backend/src/lib/scout/scout-filter-store.ts` (modified)
- `apps/backend/src/lib/scout/sync-notification-interest.ts` (new)
- `apps/backend/src/lib/scout/sync-notification-interest.test.ts` (new)
- `apps/backend/src/lib/scout/scout-bell-race.test.ts` (new)
- `apps/backend/src/lib/feature-interests/feature-interest-writers.ratchet.test.ts` (new)
- `apps/backend/src/schema/scout-bell.test.ts` (new)
- `apps/backend/src/schema/scout.test.ts` (modified)
- `apps/backend/src/generated/resolvers-types.ts` (regenerated)
- `apps/web/src/generated/graphql.ts` (regenerated)
- `_bmad-output/planning-artifacts/scout-shared-contracts.md` (7.1, 7.2)
- `docs/infrastructure/2-backend.md`, `docs/infrastructure/3-database.md` (also touched in both follow-up rounds)
- `_bmad-output/implementation-artifacts/deferred-work.md` (two findings marked answered)
- `_bmad-output/implementation-artifacts/16-11-ask-for-notifications-per-filter-with-a-bell.md` (this file)

## Change Log

- 2026-12-30: Part A (API half) of Story 16.11 implemented: `setScoutFilterNotification`, `syncScoutNotificationInterest`, the sync call in delete and restore, the single-writer ratchet, tests (including races on several connections), regenerated types, contracts and infrastructure documents. Status stays `in-progress` until part B.
- 2026-12-30: Follow-up round after the code review of part A: 4 patch items resolved (stale doc sentences, the sync throws on an unexpected result shape, A6 refused-restore test and A10 database-error test strengthened).
- 2026-12-30: Extra follow-up round after the second review: 6 patch items resolved (text that contradicted the code, ratchet holes, race tests with a start gate and forced orders, A10 failure inside the transaction with a typed sync error, a restore test that drove an unreachable state, the sync's callers pinned). Status stays `in-progress` (owner decision: not `review` until part B).

### Review Findings

Code review of part A (commit range `153e494..4b9505c`), 2026-12-30. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran). Owner's answer for `patch` findings: leave as action items (`decisions/s-C25-parta.md`).

- [x] [Review][Patch] Stale sentence in the database shard: "the bell column joins it in Story 16.11" and "Written by Stories 16.5 and 16.6" contradict the new bell lines; also `2-backend.md` says Story 16.11 "calls it" in the future tense [docs/infrastructure/3-database.md:116, docs/infrastructure/2-backend.md:177] (fixed in the follow-up round: both sentences now say what is built; the same pattern was searched in `docs/` and `apps/backend/src`, no other future-tense mention of 16.11)
- [x] [Review][Patch] The sync turns an unexpected driver result shape into `interested = false` and would silently remove a valid entry; throw when no row comes back instead [apps/backend/src/lib/scout/sync-notification-interest.ts:21-24] (fixed: throws unless the read is one row with a boolean; test with six wrong shapes)
- [x] [Review][Patch] A6 "restore refused at the cap" cannot tell a rollback from a sync never reached (entry is 0 before and after); keep another bell on or the entry at 1 across the refused restore [apps/backend/src/schema/scout-bell.test.ts] (fixed: another bell keeps the entry at 1, then a second refused restore with the entry at 0)
- [x] [Review][Patch] A10 test does not cover the database-error answer path nor search the bell value in messages and console output [apps/backend/src/schema/scout-bell.test.ts] (fixed: a stubbed driver failure carrying the secrets, the fixed answer and the SQLSTATE-only log are asserted, the bell value is searched too)

### Review Findings (round 2)

Code review of the whole part A diff (`34d752d..HEAD`), 2026-12-30, round 2 (the last). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran). Rules read: this session and all three layers read `backend-database.md`, `security.md` and `testing.md`. Owner's answer for `patch` findings: leave as action items. No decision for the owner was found. The four round-1 patches were checked and are fixed where they named (both doc sentences, the sync shape guard, the A6 refused-restore test, the A10 database-error test); the one stale sentence below is a place the round-1 search missed.

- [x] [Review][Patch] Text that contradicts the code: one finding, every place. (1) `apps/backend/src/lib/feature-interests/feature-interest-store.ts:7` ("Story 16.11 calls the writer inside its own transaction") and `:14` ("Story 16.11 calls this function with it") read as planned, and the story's own round-1 fix said no future-tense mention was left in `apps/backend/src`; same wording in the test title `feature-interest-store.test.ts:88` ("Story 16.11 writes it"), which can stay. (2) This file, Dev Notes "Current code state" says `changeScoutFilterDeletion` "ends with a comment ... returns `'UNCHANGED' as FeatureInterestChange`" and "Changes" reads as a plan: mark it as the state before the story. (3) This file, "Latest technical information" suggests `tx.select({ found: sql ... })`, which the Implementation Plan says returned no row; the shipped read is `tx.execute(sql ...)`. (4) This file, Dev Notes step 2 of "The bell write and the sync" omits the boolean-shape guard that the sync now has. (5) Completion Notes "No AC differs from the code": A4 says the sync returns the writer's result unchanged and does not mention its throw on a wrong shape; say so. (6) Completion Notes test counts: `scout-bell.test.ts` has 10 subtests (notes say 11) and `sync-notification-interest.test.ts` has 6 plus the shape test already counted (check the count of 6 against the file). (7) `scout-shared-contracts.md` 7.1 error table does not list the database-error answer ("Scout filter could not be saved", also used for the sync's shape failure) for the bell, although A10 promises it. (fixed in the extra round: all seven places, plus the same wording in `assert-settable-feature-id.ts`)
- [x] [Review][Patch] The writer ratchet (A9) has holes both clauses of the spec name: raw SQL with a schema-qualified or quoted table (`public.feature_interests`, `"public"."feature_interests"`), a table passed through an alias (`const t = featureInterests; db.insert(t)`), an aliased import of `setFeatureInterestRow`, and the bell id passed through a variable (`const featureId = SCOUT_NOTIFICATION_FEATURE_ID`) all pass. Widen `RAW_WRITE` to an optional schema prefix and quotes, flag any non-store file that imports `featureInterests` outside a `.from()` read, flag `setFeatureInterestRow as`, flag any non-sync file that imports `SCOUT_NOTIFICATION_FEATURE_ID`, and add one negative case for each. Also have the test print or assert the scanned root so a wrong-but-large root cannot pass the floor of 300 [apps/backend/src/lib/feature-interests/feature-interest-writers.ratchet.test.ts:15-45] (fixed: every hole closed, one negative case each, the root asserted)
- [x] [Review][Patch] The race tests (A7) accept either allowed ordering and never prove that both orderings happen or that the two calls really overlap (no shared start gate); the "fails without the lock" proof is a hand check in prose. Start both calls from one gate promise so they overlap, and count in the test that over the rounds the pair was not always resolved the same way, or at least record the gate; a restore racing a bell-on or bell-off of another filter and two deletes of one filter (one `INVALID_STATE_TRANSITION`) are cheap added rounds. Add `lock_timeout` on the race client so a stuck lock fails fast, and assert `DATABASE_URL` is set [apps/backend/src/lib/scout/scout-bell-race.test.ts:19-113] (fixed: one gate, overlap asserted, both orders forced behind a held lock, three more pairs, `lock_timeout`, `DATABASE_URL` asserted)
- [x] [Review][Patch] The A10 database-error test stubs `db.transaction` before any statement, so a driver error raised inside the sync (the `EXISTS` read or the entry write) is not tested, and the sync's own "no boolean row" throw has no resolver-level test and a log line that does not say it came from the sync. Add one test that makes a statement inside the transaction fail (or the shape guard throw) and asserts the fixed answer, no leakage and the rolled-back bell value [apps/backend/src/schema/scout-bell.test.ts; apps/backend/src/lib/scout/sync-notification-interest.ts:25-27] (fixed: three in-transaction faults, typed `ScoutNotificationSyncError`, log line names the sync)
- [x] [Review][Patch] The test in `scout.test.ts` ("restore returns ...") sets `notification_requested` straight in the table and pins `UNCHANGED` on delete for a state the API cannot reach (a bell on with no entry). Reword it so it says it covers a hand-written row, or drive the bell through `setScoutFilterNotification` so the test keeps its meaning [apps/backend/src/schema/scout.test.ts] (fixed: the bell is driven through `setScoutFilterNotification`)
- [x] [Review][Patch] Defence in depth, small: `syncScoutNotificationInterest` relies only on a comment for "the caller holds `lockUserRow`". Cheapest guard that fits the one-writer rule: keep the comment and pin it with the ratchet (a non-test file other than `scout-filter-store.ts` that calls `syncScoutNotificationInterest` fails the scan, so the lock rule has exactly the two known callers) [apps/backend/src/lib/scout/sync-notification-interest.ts:12-14; the ratchet file] (fixed: the ratchet pins the callers; comment kept)
- [x] [Review][Dismiss] No per-user rate limit or `takeUserBudget` on `setScoutFilterNotification` (Blind Hunter, Edge Case Hunter): decided by the owner on 2026-12-30 for this mutation by name ("no limit, put limit as note in backlog for future dev"; A11; backlog `IDEA-261230-6uw`). Not raised again.
- [x] [Review][Dismiss] Legal documents not changed in the part A pull request (Blind Hunter): owner's choice 6, confirmed 2026-12-30; part B checks and updates them.
- [x] [Review][Dismiss] The sync runs on every delete and restore and on an equal bell value (Blind Hunter): A3 and A5 require it ("it makes the entry equal the truth"); owner's choice 4. The cost is two statements, pinned by the query-count test.
- [x] [Review][Dismiss] `setScoutFilterNotification` repeats the filter-plus-location select of the other writers; the update does not re-check the bell value; scan root limited to `apps/backend/src`: a style choice or covered by the user lock, no wrong behaviour today. The ratchet finding above names the scan root only as a check on the floor.
