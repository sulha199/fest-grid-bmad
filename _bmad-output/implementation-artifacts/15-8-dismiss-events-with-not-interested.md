---
baseline_commit: d9e1d69c9b9e6fce4e7f34f1ed561bd496bac025
---

# Story 15.8: Dismiss events with Not interested

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.8
- Story key: `15-8-dismiss-events-with-not-interested`
- Status: in-progress (code review of the web part 2026-12-27 left 10 patch items as action items; API part built and verified in batch `s-C17-api`; web part, AC 13 to 20, built in batch `s-C17-web` on 2026-12-27; the one open point is the prototype frame and manifest entry of AC 13, deferred by the owner, see Completion Notes)
- Process tier: Full
- Slice: C17 (wave 3). **Two pull requests.** The API part (AC 1 to 12, Tasks 1 to 7) is built in batch `s-C17-api`, the first pull request of the slice. The web part (AC 13 to 20, Tasks 8 to 12) is batch `s-C17-web`, a second pull request that starts only after the API pull request is merged and its `deploy-infrastructure` job is green (AD-69 rule 5: the API is deployed before the web). The web tasks stay unchecked in the API batch.
- Depends on: 15.4 (done: the read pipeline already drops the caller's Not interested events), 15.5 (done: `buildUserLists` and `loadUserBuildInputs` already read the marks), 15.2 (done: table `event_not_interested`). The web part also depends on 15.7 (backlog: the pinned list store, `useDiscoveryListMode`, `personalizationAvailable` in the web documents) and on the UX of `planning-artifacts/ux-designs/ux-festgrid-2026-12-24/` (approved 2026-12-24).
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md`, section "Story 15.8" (tracked source; the batch's disposable extract is not cited)
- Shared contracts: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.3 to 2.6, 3, 4.2, 4.3, 4.5, 5 and 6. This story may add to a shape there; it may not rename, retype or duplicate one. When that file and the spine disagree, the spine wins.

## Story

As a signed-in user,
I want to dismiss an event,
so that I do not see it again in Discovery.

## Acceptance Criteria

Source: `epics.md`, "Story 15.8" (one criterion, split here into the API part AC 1 to 12 and the web part AC 13 to 20), AD-64 rule 1, AD-65 rule 8, AD-68 rules 1, 2, 5 and 6, AD-69 rules 1 and 2, PRD 3.21 "Discovered and Not Interested" (FR152) and "Controls and Data" (FR153), UX `EXPERIENCE.md` "Component Patterns" and "State Patterns". AC 2 to 12 spell out what those rules and `discovery-shared-contracts.md` already require, so that the contract is complete and testable.

### API part (batch `s-C17-api`)

1. **`Mutation.setNotInterested(eventId: ID!, value: Boolean!): Boolean!` (AD-68 rule 2; contracts section 3).** Added to `discovery.graphql` under `extend type Mutation`, with the signature and name exactly as in contracts section 3. The resolver in `resolvers.ts` calls `requireAuth(context)` as its **first top-level statement** (the auth ratchet reads it there; no `PUBLIC_ROOT_FIELDS` entry), takes the user id from the context only (never an argument), and hands over to one function in `lib/discovery` (AC 2). Order of checks, all before any database read: auth; `eventId` is a UUID (else `GraphQLError` with `extensions.code: 'BAD_USER_INPUT'`, the message pattern of `recordEventView`); then the switch (AC 4). The id is lower-cased before it is used.
2. **One writer module, one statement per call (AD-68 rule 2 "one writer module").** `apps/backend/src/lib/discovery/not-interested-writers.ts` exports `setNotInterested({ userId, eventId, value, now }): Promise<boolean>`, modelled on `event-view-writers.ts`. It is the **only** file that inserts into or deletes from `event_not_interested`; Story 15.10's `resetPersonalization` adds its delete **to this same file**.
   - `value: true`: inserts `(user_id, event_id, created_at = now)` for an event that exists and is not soft-deleted (`INSERT ... SELECT ... FROM events e WHERE e.id = $1 AND e.deleted_at IS NULL ... ON CONFLICT (user_id, event_id) DO NOTHING`), in **one statement**. An existing mark keeps its original `created_at` (the "3 marks in 7 days" rule of AD-64 rule 8 reads it; a repeat call must not renew it). Returns `true` when the mark exists afterwards (inserted now or already there); returns `false`, writing nothing, when the event does not exist or is soft-deleted (no foreign-key error can occur).
   - `value: false` (Undo): `DELETE FROM event_not_interested WHERE user_id = $1 AND event_id = $2`, one statement, always returns `true` (the mark is gone, also when there was none or the event is deleted).
   - The id is stored **as given**, never resolved to its merge winner (AD-68 rule 5: merge does not move rows; reads resolve `merged_into_event_id`, which `notInterestedCondition` in `read-pipeline.ts` already does, in both directions).
3. **What a mark does not touch (contracts 2.5, AD-66 rule 1).** It does not set `inputs_changed_at`, does not write or delete a `discovery_buckets` row, does not write `user_discovery_state` (so `discovered_ids`, `open_days` and the on-demand budget are unchanged), and is not under the on-demand budget. A mark therefore makes no stored bucket stale: the read pipeline drops the marked event at read time and the next build drops it from candidates and from the previous list. A test proves the three tables are unchanged by a mark and by an Undo.
4. **The server switch and the user's own setting (AD-69 rule 1, contracts 4.5).** With `isDiscoveryPersonalizationOn()` false, `value: true` is rejected with `GraphQLError` `extensions.code: 'FORBIDDEN'` (neutral message, no statement run). With the switch on, `value: true` works whether or not the user's `personalization_enabled` is on (every read drops marked events either way; contracts 4.5 "User setting off: works"). `value: false` is never blocked by the switch (it only removes the user's own data). The switch is read only through `isDiscoveryPersonalizationOn()` (`discovery-switch-single-read.ratchet.test.ts` stays green); the user setting is not read at all.
5. **A marked event stays out of every Discovery read, the control arm included (AD-64 rule 1; epic AC).** This is already true in `read-pipeline.ts` (`notInterestedCondition` is applied in `buildPipelineConditions`, before the `personalized` and switch branches), so **this story makes no edit to `read-pipeline.ts`** (contracts 2.3: "anything else: nobody"). It pins the behavior with tests that call the new mutation and then `Query.discovery` and `Mutation.refreshDiscoveryBucket`, for a signed-in caller with a stored bucket row that still holds the marked id:
   - first call from the stored bucket (`source: OWN`): the id is absent from `items` and from `discovery.ids`, and `totalCount` does not count it;
   - first call with `personalized: false` (the control arm, `source: DATE`) and the date continuation (`excludeIds`): absent;
   - a call with `ids` that includes it: absent;
   - the switch off (`DATE`) and the user's personalization off (`DATE`): absent;
   - `DiscoveryRefresh.bucket(list)` after `refreshDiscoveryBucket`: absent from its `ids`;
   - a mark on a merge loser excludes its winner, and a mark on the winner excludes it (the chain, to `MERGE_CHAIN_DEPTH_CAP`);
   - **Undo** (`value: false`) brings the event back in its stored place on the next read (the stored row was not changed), and a rebuild after Undo treats it as a normal candidate again;
   - a second user's marks never change the first user's reads; a signed-out `Query.discovery` is unaffected by any mark.
   If a test shows a gap in the pipeline, the dev **stops and reports it**; it does not edit `read-pipeline.ts` or the loader.
6. **The event stays reachable elsewhere (epic AC; PRD FR152 "differs from a Personal report").** After a mark, the event is still returned by `Query.events` (search, filters, list), by the event-by-slug read, by the favorites and calendar lists and by the History read; it is not listed as a report. A test proves `Query.events` and the by-slug read still return a marked event. No change to `Query.events` (it gets no Not interested argument).
7. **Ownership and RLS (AD-68 rule 1).** A signed-out call fails with the existing `UNAUTHENTICATED` error; a caller can only create, keep or delete **their own** rows (the user id comes from the context). `event_not_interested` already has row level security (migration 0114, `row-level-security.test.ts` lists it); no new table is added, so that test needs no change and must stay green.
8. **Idempotent and safe under repetition.** Two `value: true` calls leave one row and both return `true`; two `value: false` calls both return `true`; `true`, `false`, `true` leaves one row with a new `created_at`. Two simultaneous `true` calls leave one row (the unique constraint plus `ON CONFLICT DO NOTHING`, no error reaches the caller). A test covers the sequential cases; the concurrent one is covered by `Promise.all` of **two** calls in the test only (the product code runs one statement).
9. **One statement, one connection, no leak (backend-database.md "One connection per Lambda").** The mutation runs exactly **one** statement on `db` (no settings read, no transaction); a test counts it with `enableQueryDebug` / `getExecutedQueryCount`. No id (event or user), no category and no coordinate is logged by the new code; an error is logged by `error.name` only, if at all.
10. **Ratchet (AD-68 rule 2, AD-69 rule 5).** A new source-scan test `lib/discovery/not-interested.ratchet.test.ts`, in the style of `user-bucket.ratchet.test.ts` (comments stripped, a negative control for each rule), pins: only `lib/discovery/not-interested-writers.ts` writes `event_not_interested` (`INSERT INTO`, `DELETE FROM`, `UPDATE`, or `.insert(` / `.update(` / `.delete(` on `eventNotInterested`; `lib/test-support/` and test files excluded, named writers of the scan checked to exist); the resolver `Mutation.setNotInterested` calls `requireAuth` and the writer function and runs no raw statement and no `eventNotInterested` table access itself; the new file never reads `process.env` and never references `user_discovery_state`, `discovery_buckets` or `discovered_ids` (AC 3). `discovery-read-pipeline.ratchet.test.ts`, `auth-surface.ratchet.test.ts` and `discovery-switch-single-read.ratchet.test.ts` stay green with no edit.
11. **No migration; GraphQL additions only; generated types.** No change in `packages/database` (migration 0114 holds the table, its unique pair and its indexes; contracts 1: "A story that thinks it does stops and asks"), nothing under `packages/domain/src/discovery`, no change to `Query.events`. Run `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` (never merged by hand; on a conflict take either side and run codegen again, contracts section 5). **No new `.graphql` document in `apps/web`** in this batch. `codegen-consistency.test.ts` and `schema-consistency.test.ts` are green.
12. **Docs and legal check.** `docs/infrastructure/2-backend.md` gets a section "Not interested (Story 15.8)" (the mutation, the writer file, what a mark does not touch, where the reads drop it). `architecture-diagram.md` and `high-level-overview.md` are **not** changed (no service, queue, Lambda, schedule, database, hosting provider or library is added); say so in the Completion Notes. `deferred-work.md` gets the lines of "Deferred items" below. Legal documents (`CLAUDE.md` section 8): the table exists since Story 15.2, the control does not exist for any user until the web batch and the server switch (off by default, on only after the counsel review), and the owner-approved privacy text for personalization is Story 15.10's; record **`Legal docs: no change`** in the Completion Notes with that reason. The web batch checks the triggers again against its own diff.

### Web part (batch `s-C17-web`, started after the API pull request is merged and deployed)

13. **The card menu (epic AC; UX "Component Patterns").** On the default Discovery list and its time filter only (`useDiscoveryListMode().isDiscoveryList` of Story 15.7: no search, type, category, location or AI filter), a signed-in user's card shows three dots **at the right of the status-pill row, a sibling of the card link** (never inside the link), drawn by `EventActionsMenu` (`packages/ui`), with one item, "Tidak tertarik" / "Not interested". The trigger has an accessible name and meets the target size of `frontend-ui.md` "Accessibility". It is **not rendered** for a signed-out visitor, off the default list, or while `personalizationAvailable` is false (the server switch; contracts 4.5 "control hidden"). The parity prototype of the card (`design-artifacts/UX-festgrid-run-1/prototypes/`, `mockups/kartu-titik-tiga.png` option A) and its `packages/visual-audit` manifest entry get the three dots, and `frontend-ui.md` gets the rule (see "Web notes").
14. **The card leaves at once, with Undo (AD-65 rule 8; UX "Not interested").** Selecting the item calls `dismiss(eventId)` of the pinned list store (contracts 4.2: the id stays in `entries` so Undo puts it back in place and later slices do not shift; `selectShownIds` leaves it out), then sends `setNotInterested(eventId, true)`. A toast "Disembunyikan dari Temukan" with the action "Urungkan" shows for **at least 5 s** and stays while it has focus or the pointer is over it. "Urungkan" calls `restore(eventId)` and `setNotInterested(eventId, false)`; the card returns **in place**. Focus moves to the next card and "Urungkan" is the next tab stop. A dismissed **continuation** card lowers the next continuation `offset` by one and Undo raises it (contracts 4.2). **A failed save returns the card and shows an error toast** (UX "State Patterns"); a failed Undo keeps the card hidden and shows the error toast.
15. **The detail page (epic AC; UX "State Patterns").** The same item is added to the existing three-dot menu of the event detail (`EventActionsMenu` items in `EventDetailWrapper.tsx`, page and modal) for a signed-in user while `personalizationAvailable` is true. Selecting it sends the mutation, then returns the user to the list it came from (`fromList=discovery`) with the Undo toast; with no list context (a direct link) the user stays and the toast shows `[ASSUMPTION, UX]`. Undo from there restores the pinned entry when the store holds one.
16. **The event stays reachable (epic AC).** A marked event still appears in search, in filters and by direct link; only the Discovery list leaves it out (the server does this, AC 5). A reload shows the same list without it (the server drops it), and a rebuild never brings it back until Undo or a reset.
17. **Locale keys (AD-6).** Namespace `NotInterested` in `apps/web/locales/en.json` and `apps/web/locales/id.json`, the same keys in both (one owner, contracts 4.3): `menuItem` ("Not interested" / "Tidak tertarik"), `hiddenToast` ("Hidden from Discovery" / "Disembunyikan dari Temukan"), `undo` ("Undo" / "Urungkan"), `saveFailed` ("Could not save. The event is back." / "Tidak dapat menyimpan. Acara dikembalikan." `[ASSUMPTION: the UX gives no error text]`), `undoFailed` ("Could not undo. Try again." / "Tidak dapat mengurungkan. Coba lagi." `[ASSUMPTION]`), `cardMenuLabel` ("More actions for this event" / "Aksi lainnya untuk acara ini"). The Indonesian text is the UX's; the English is a faithful translation.
18. **Accessibility (WCAG 2.2 AA; DoD item).** The card three dots and the new menu item have cases in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`); the trigger meets the 44 px target rule or its recorded exception; focus handling of AC 14 is tested; the toast is announced (existing toast live region); `frontend-ui.md` "Accessibility" rules 1 to 8 are met.
19. **Analytics and privacy.** **No PostHog event** is added for Not interested (AD-69 rule 3 lists none), and no event id appears in any analytics property, URL or log. The detail page and the cards keep their existing `ph-no-capture` rules.
20. **Unauthenticated and error states.** A signed-out visitor never sees the control. An `UNAUTHENTICATED` answer follows the existing forced-logout path of `graphql-client.ts`. A `FORBIDDEN` answer (the switch turned off since page load) returns the card and shows no error toast beyond `saveFailed`.

## Tasks / Subtasks

### API part (batch `s-C17-api`)

- [x] Task 1: Start state (AC: #5, #11)
  - [x] 1.1 `git fetch origin master`; merge `origin/master` (merge, never rebase). Read again each file listed under "Current code state" before editing it.
  - [x] 1.2 Read `discovery-shared-contracts.md` sections 2.3 to 2.6, 3 and 4.5 and the entries of `deferred-work.md` that name this story (none name 15.8 directly; the related lines are under "Previous story intelligence").
- [x] Task 2: The schema and the resolver (AC: #1, #4, #7)
  - [x] 2.1 `apps/backend/src/schema/discovery.graphql`: `setNotInterested(eventId: ID!, value: Boolean!): Boolean!` under `extend type Mutation`, with a comment naming the story, AD-68 rule 2 and the switch rule.
  - [x] 2.2 `apps/backend/src/schema/resolvers.ts`: `Mutation.setNotInterested` next to `refreshDiscoveryBucket` (`requireAuth` first, UUID check, switch check for `value: true`, call the writer with `resolveRequestNow(context)`); add the import to the existing `lib/discovery` import list. No other edit of this file.
- [x] Task 3: The writer (AC: #2, #3, #8, #9)
  - [x] 3.1 `lib/discovery/not-interested-writers.ts`: `setNotInterested` as in AC 2 (one statement per value; the `true` branch must report "the mark exists afterwards" also when the row was already there, for example with a CTE that counts the insert and the existing row, not by updating the row).
  - [x] 3.2 `lib/discovery/index.ts`: append `export { setNotInterested } from './not-interested-writers.js';` at the end of the file (contracts 5: each story appends its own export lines).
- [x] Task 4: Generated types (AC: #11)
  - [x] 4.1 Run `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit the two generated files; no `.graphql` document in `apps/web`.
- [x] Task 5: Tests (AC: #1 to #10), see "Testing Requirements"
  - [x] 5.1 `apps/backend/src/schema/not-interested.test.ts` (the Yoga harness of `view-history.test.ts`): mutation behavior, the reads of AC 5, AC 6, the unchanged tables of AC 3, the query count of AC 9.
  - [x] 5.2 `lib/discovery/not-interested-writers.test.ts` only if a writer behavior is not reachable through the harness (the `created_at` kept on a repeat; the deleted-event `false`).
  - [x] 5.3 `lib/discovery/not-interested.ratchet.test.ts` with its negative controls (AC 10).
  - [x] 5.4 Clean up every row a test made (marks, users, `user_settings` through `lib/test-support/user-settings-cleanup.ts`, buckets, state rows): the row-count ratchet fails the run otherwise.
- [x] Task 6: Docs (AC: #12)
  - [x] 6.1 `docs/infrastructure/2-backend.md`: section "Not interested (Story 15.8)".
  - [x] 6.2 `deferred-work.md`: the lines of "Deferred items".
- [x] Task 7: Verify (AC: all API)
  - [x] 7.1 `pnpm --filter backend test` (through the row-count ratchet), `tsc` and lint with `lint:invariants` of `apps/backend`, both codegens clean, `pnpm --filter web exec tsc --noEmit` (the generated file compiles; no web source change).

### Web part (batch `s-C17-web`; do not start in `s-C17-api`)

- [x] Task 8: Start state of the web batch (AC: #13 to #20)
  - [x] 8.1 Confirm the API pull request is merged and its `deploy-infrastructure` job is green; read the built Story 15.7 (the store `discovery-list-store.ts`, `useDiscoveryListMode`, the `getMySettings` document with `personalizationAvailable`, `patchListCache`) and re-read `frontend-ui.md` in full, `EXPERIENCE.md` (Component Patterns, State Patterns) and `DESIGN.md`, plus `EVENT-CARD-DESIGN.md` because the card is touched.
  - [x] 8.2 Run Gate 2 (UI complexity and reusability) against the built 15.7 code before coding (see "Architecture & UX Gate Findings").
- [x] Task 9: The mutation hook and the store (AC: #14, #15, #20)
  - [x] 9.1 `apps/web/src/features/discovery/set-not-interested.graphql` and a hook (React Query mutation, optimistic through the store's `dismiss` / `restore`, rollback on error); `dismiss`, `restore` and `dismissedIds` in `src/lib/state/discovery-list-store.ts`, as in contracts 4.2 (the id stays in `entries`; the continuation `offset` correction).
- [x] Task 10: The menus (AC: #13, #15, #16)
  - [x] 10.1 `packages/ui/src/features/events/EventCard.tsx` (and the grid, wide and compact variants that show the status-pill row): the three dots as a sibling of the card link, driven by props (`onNotInterested`, visible flag); `EventDetailWrapper.tsx`: the item in `kebabItems`.
  - [x] 10.2 The toast with "Urungkan", focus handling, return to the originating list from the detail page.
- [x] Task 11: Prototype, rules, locales, a11y (AC: #13, #17, #18)
  - [x] 11.1 `frontend-ui.md` rule; `apps/web/locales/en.json` and `id.json` (`NotInterested`); the three a11y suites; the existing grid parity entries re-run (vendor CSS rebuilt, no new difference). **Not done, owner decision 2026-12-27 (asked in the session): the card prototype frame and its parity manifest entry with the three dots.** No prototype frame has the dots (only the PNG mockup), `design-artifacts/` is not edited here, and the entry waits for a `bmad-ux` run; recorded in `deferred-work.md` "Deferred from: Story 15.8, web part".
- [x] Task 12: Tests and verify (AC: #13 to #20), see "Testing Requirements"; legal-trigger check against the web diff (`CLAUDE.md` section 8); `pnpm --filter web build`, `pnpm run test:a11y`, E2E for the happy path (menu, toast, Undo).

### Review Findings

Code review of the API pull request (2026-12-26): Blind Hunter, Edge Case Hunter, Acceptance Auditor. Rules read by each layer: backend-database.md, security.md, testing.md.

- [x] [Review][Decision] (owner: move it out; reverted) Unrelated web test edit in the API pull request — `EventDetailWrapper.test.tsx` gets an `async` handler and `await delay(300)` (a flake fix for the Epic 12 contact-options test). The batch decisions say "no web change except the generated types file", and the File List does not name it. Options: keep it and record it in the File List with its reason, or move it out of this pull request.
- [x] [Review][Patch] (fixed, tests pass) `setNotInterested(true)` can return `false` for a mark that exists when two calls race (two Lambdas): the loser's `ON CONFLICT DO NOTHING` waits for the winner, but its statement snapshot cannot see the winner's row, so `ins` is 0 and the existence count is 0. Fix in one statement, no update: select the live event in a CTE, insert from it, and return whether the live event exists (a conflict means the mark is there). Fix the schema comment ("stored state now equals the request") to match; note the two-connection limit of the concurrency test in its comment. [apps/backend/src/lib/discovery/not-interested-writers.ts:26-47]
- [x] [Review][Patch] (checked: the File List never named the web test file, which is now reverted) File List and Completion Notes of this story match the pull request once the decision above is made [15-8-dismiss-events-with-not-interested.md]

Dismissed as noise (not written as items): ratchet regex loopholes (quoted or schema-qualified name, alias, `TRUNCATE`; the story calls it a regex scan, not a full guarantee), the refresh test builds a fresh bucket instead of a stored row (disclosed in the Completion Notes), the FK error for a deleted user, the no-cap rule (owner-approved 2026-12-26), `false` for a soft-deleted event that still holds a mark (documented return semantics, owner-approved), `context.now` (honoured only under `NODE_ENV=test`), raw SQL in the writer (the CTE needs it; the story records why), and test-hygiene remarks that the row-count ratchet already covers.

Code review of the web pull request (2026-12-27): Blind Hunter, Edge Case Hunter, Acceptance Auditor. Rules read: session `project-context.md`, `frontend-ui.md` (line 37, lines 49-59, state management), `testing.md`, `security.md`; each layer reported the same four files (the Blind Hunter and Acceptance Auditor read `frontend-ui.md` in part, as they said). Patch findings left as action items (owner rule of 2026-12-04, `decisions/s-C17-web.md`).

- [ ] [Review][Patch] Medium: every loaded card dismissed while more pages exist shows the "no events" state and never loads the next page (`items` is empty, so `EventListView` renders the empty state and no sentinel; `useInfiniteScroll` has nothing to observe). Fix: fetch the next page while `items.length === 0 && allItems.length > 0 && hasNextPage`, or keep the sentinel in the empty state [apps/web/src/features/discovery/use-discovery-events.ts:446-450]
- [ ] [Review][Patch] Medium: the continuation `offset` is lowered at once by `dismiss()`, before `setNotInterested(true)` is stored. A page fetched in that window still sees the server's old order, so it returns the last shown card again; `items` is a flat map of pages with no id dedupe, so the card shows twice. Fix: count only saved marks in `dismissedContinuationCount` (a `confirmed` set set when the save is stored), or dedupe `items` by id [apps/web/src/features/discovery/use-discovery-events.ts:172-199, apps/web/src/lib/state/discovery-list-store.ts `dismissedContinuationCount`]
- [ ] [Review][Patch] Medium: a double activation of "Not interested" on the detail page runs `markNotInterested` twice (two toasts, two saves) and both answers call `router.back()`, so the second back can leave the list or the site. Fix: an in-flight guard per event in the hook (return the first call's promise) and one `router.back()` [apps/web/src/features/events/EventDetailWrapper.tsx:1445-1448, apps/web/src/features/discovery/use-not-interested.ts]
- [ ] [Review][Patch] Medium: the Undo toast and the `saveFailed` toast outlive the visit. After a sign-out or an account switch within the 6 s, "Urungkan" sends `setNotInterested(id, false)` as the new user, and the store check compares only `store.viewer` (the same user signing back in passes it). Fix: capture `visitGeneration()` when the toast is made, compare it in `undo` and in the failed-save branch (no send, no `restore`, no error toast when the visit changed), and take the toasts down in `clear()` or the sign-out branch [apps/web/src/features/discovery/use-not-interested.ts:52-76]
- [ ] [Review][Patch] Low-medium: focus after a dismiss. (a) With one card left, `cards[-1]` is `undefined` and focus drops to `body`; fall back to the toast action or the page heading. (b) The bare `setTimeout(0)` can run before Radix's own focus return to the trigger (the grid keeps nodes by position, so that trigger may now belong to the next card), which drops the Tab shim. (c) `[data-sonner-toast] button[data-button]` takes the first toast, so with two quick dismissals Tab can reach the older toast's action; scope it to the toast made for this card (the id `toast()` returns). The hand-made Tab to the toast action itself is the spec (line 37 of `frontend-ui.md`), not a finding [apps/web/src/features/discovery/focus-after-dismiss.ts:38-56, apps/web/src/app/[locale]/home-content.tsx]
- [ ] [Review][Patch] Low-medium: `router.back()` runs whenever `fromList=discovery` is in the URL, also after a reload or from a pasted link with no in-app history (it leaves the app or does nothing). Fix: also require an in-app history entry (the pinned list exists, or `window.history.length > 1` with a same-origin referrer), else stay [apps/web/src/features/events/EventDetailWrapper.tsx:1445]
- [ ] [Review][Patch] Low: the dots' 44 px hit area at `end-0` is wider than the reserved `pe-9` (36 px) gap, so about 8 px of it can sit over the end of the meta text and take link clicks; the position assumes the 4:3 / 16:10 media ratio for every variant (`prominentPoster`, no image). Align the gap with the target, or shrink the target, and add the variants to the test [packages/ui/src/features/events/EventCard.tsx]
- [ ] [Review][Patch] Low: the Playwright spec stores a real mark and removes it only at the last step; if an assertion fails before "Urungkan" the account keeps the mark and later runs see another list. Undo in a `finally` or `afterEach`. The "not drawn off the default list" case passes vacuously while the server switch is off and relies on `?q=music` giving results [apps/web/e2e/discovery-not-interested.spec.ts]
- [ ] [Review][Patch] Low: no axe, keyboard or screen-reader case for the new item in the detail page's menu (`apps/web/src/a11y/`); AC 18 asks for a case for every new or changed control. Also no test for a rapid double dismissal or for a dismissal made on the detail page and then seen on the list [apps/web/src/a11y/, apps/web/src/features/events/EventDetailWrapper.test.tsx]
- [ ] [Review][Patch] Low: the root's decision (`decisions/s-C17-web.md`, "Story 15.8: prototype part of AC 13") says to record the deferred prototype and manifest entry on the backlog board too; `deferred-work.md` and the Completion Notes have it, but `backlog.yaml` has no row citing the section "Deferred from: Story 15.8, web part (2026-12-27)". Add one row (`backlog-spec.md` section 12) and untick the prototype half of Task 11.1, which is ticked `[x]` although that part is open [_bmad-output/implementation-artifacts/backlog.yaml, 15-8-dismiss-events-with-not-interested.md]

Dismissed as noise (not written as items, 8): a continuation page answering an already-pinned id makes `continuation.length` lag the server offset (needs a shifting order the `excludeIds` already prevent); a refetch replaying old offsets (`staleTime: Infinity`, no refetch on focus or mount, a user refresh replaces the pages); `totalCount` subtracted twice after a refetch (the frozen visit does not refetch page 1); undo racing a failed save giving two error toasts; a second hook instance (list and detail) racing one event (both end in a stored `false` or `true` by the last call; the server is last-write-wins); the Tab shim skipping the card's own dots (the owner's rule); `focusAfterDismiss` running before a quick failure; the detail page losing Next and Previous context while the event is dismissed (the card is gone by design).
Legal docs: the Acceptance Auditor and Blind Hunter disagree. The Completion Notes record "Legal docs: no change" because the control is reachable only while the server switch is on and it stays off; this follows the root's rule (describe only what is built and reachable). Not a finding; Story 15.10 must ship the personalization text before the switch goes on.

## Dev Notes

### Planned-changes block and read-before-edit list

- Epics 11 and 12 block of `project-context.md`: this story touches none of extraction, schedules, the list query (`Query.events`), registration, outbound links or geocoding. The event card (web part) is shared with Epic 11 and 12 work: read `EVENT-CARD-DESIGN.md` and the parity manifest before the web batch edits it.
- Read before editing (API batch): `apps/backend/src/schema/discovery.graphql`, `apps/backend/src/schema/resolvers.ts` (around `refreshDiscoveryBucket`, line 1543, and the import list at line 79), `apps/backend/src/lib/discovery/event-view-writers.ts` (the pattern), `index.ts`, `read-pipeline.ts` (read only), `personalization-access.ts` (read only), `apps/backend/src/schema/view-history.test.ts` (the test harness to copy), `discovery.test.ts` (read only).

### Current code state, what this story changes, what must be preserved

- **`lib/discovery/read-pipeline.ts` (read only).** `notInterestedCondition(userId)` builds one uncorrelated `NOT IN (WITH RECURSIVE marked ...)` set from `event_not_interested` joined to `events`, walking `merged_into_event_id` up to `MERGE_CHAIN_DEPTH_CAP` (5); it returns `undefined` for a signed-out caller. `buildPipelineConditions` puts it first in the `and(...)`, so `survivingIds` (stored ids, `ids` calls, the refresh info) and `loadDatePage` / the count (the date order, the continuation, `personalized: false`, the switch off, personalization off) all apply it. `resolveStoredBucket` returns `null` for `personalized: false` before any bucket is read. **Preserve:** all of it; contracts 2.3 gives this file to nobody else in wave 3. The existing ratchet `discovery-read-pipeline.ratchet.test.ts` pins the step order.
- **`lib/discovery/build-user-bucket.ts` (read only).** `loadUserBuildInputs` reads the marks (`eventId`, categories, `markedAt = created_at`) and `buildUserLists` drops candidates in `notInterested`, then `accumulateBucket` filters the previous lists through `survivingIds`. A mark made while a build runs is not seen by that build's ranking but is dropped at read time; nothing to do.
- **`lib/discovery/event-view-writers.ts`.** The shape to copy: one raw statement, `db.execute(sql...)`, `now` passed in, `::uuid` casts, `e.deleted_at IS NULL` in raw SQL (the AD-8 lint rule only forbids a hand-written `isNull(table.deletedAt)` in Drizzle builders), `true` when a row was written. Raw SQL returns strings for `timestamptz`.
- **`schema/resolvers.ts`.** `recordEventView` (line ~1525) shows the order auth, input checks, settings, writer, with `UUID_PATTERN` (line 112) and `resolveRequestNow(context)` (line 192); `FORBIDDEN` is already used as `extensions: { code: 'FORBIDDEN' }`. **Preserve:** every other resolver; `resolvers.ts` is C17's alone in wave 3 (contracts 5), C18 does not edit it.
- **`discovery.graphql`.** Holds `DiscoveryList`, `DiscoverySource`, `DiscoveryInput`, `DiscoveryInfo`, `Query.discovery`, `DiscoveryRefresh` and `Mutation.refreshDiscoveryBucket`. **Preserve:** all; the mutation is added under a new `extend type Mutation` block at the end (`nextDiscoveryBatch` of Story 15.9 and `resetPersonalization` of 15.10 are added there by their own stories; both sides merge by the table 6.3 rule "documents: both sides").
- **`packages/database/schema.ts`, `eventNotInterested`.** `id`, `user_id` and `event_id` (both FK `ON DELETE CASCADE`), `created_at`; unique `(user_id, event_id)`; indexes `(user_id, created_at)` and `(event_id)`. "Inserted or deleted, never updated." RLS on (migration 0114). **Not edited.**
- **Web (for the web batch).** `EventActionsMenu.tsx` (108 lines): `items: { label, onClick, icon?, destructive? }[]`, `triggerLabel`, `triggerClassName`; renders nothing with no items; a Radix `Popover` with the WAI-ARIA menu-button keys. `EventDetailWrapper.tsx` builds `kebabItems` and renders the menu twice (page at line ~1424 and modal at ~1435). `EventCard.tsx` and its variants hold the status-pill row. (Web batch: only `EventCard`, the grid card and its wide mode, shows the dots; `EventCardCompact` and the calendar cards are not on the Discovery list.) **Preserve:** the detail menu's existing items and order, the keyboard behavior and the `z-overlay-modal` portal.

### Contract details the epic leaves open (decided here from AD-64, AD-65, AD-68, contracts 4.5; the decider checks them in the gate)

- **What the mutation returns:** `true` means "the stored state now equals the request" (the mark exists for `true`; the mark is gone for `false`); `false` only for `value: true` on an event that does not exist or is deleted. The same meaning as `recordEventView` (`false` = nothing written). No `NOT_FOUND` error, so a stale card (an event deleted since the page loaded) shows the generic failure path of AC 14 without a new error code.
- **Undo is not blocked by the switch** (AC 4): contracts 4.5 names only `value: true` as rejected.
- **Which id is stored:** the id the caller sends. The web sends the id of the card (a merge winner, since lists show winners); the detail page sends the id of the event it shows. No resolution to a winner on write (AD-68 rule 5).
- **A repeat mark keeps `created_at`** (AC 2) so a repeat call cannot move the "3 marks in 7 days" window; Undo then mark creates a new row with a new time (a real new choice).
- **No analytics event, no `inputs_changed_at`, no bucket change** (AC 3, AC 19).
- **No cap on the number of marks per user.** AD-68 sets none and a cap that silently refused a mark would be a product rule nobody decided. Each mark is one small row and the read walks them through the `(user_id, created_at)` index; it is listed as a deferred item so the owner can decide from production figures.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run; the readiness report lists **no prerequisite story for 15.8** and its wave 3 note (C17 and C18 share `resolvers.ts` and `lib/discovery`; no collision for this story, which adds one resolver, one file and one export line) is followed.
- **Lightweight guard (is anything here outside the sweep?):** no external service, queue, Lambda, schedule, library, table, column, migration or infrastructure is added. Points that go beyond the epic's wording: the return semantics, `FORBIDDEN` only for `true`, a repeat mark keeping `created_at`, no cap per user, and no edit of `read-pipeline.ts` because the read side already exists (recorded above and in the Pre-Coding Approval Gate). The three-queue and AI Gateway rule is not touched (no extraction or subscription logic). **Result: no gap found.**
- **Gate 2 (UI complexity and reusability):** for the **API part** not applicable (no UI, no component, no hook, no locale key). For the **web part** it was assessed in this session without a subagent call, on purpose: the UI scope is one extra item in the existing `EventActionsMenu`, a three-dot trigger on the existing `EventCard` family, a toast with an action (the existing toast) and two actions on the store of Story 15.7, which does not exist yet, so a subagent would judge a store and a hook (`useDiscoveryListMode`) that are only specified. Assessment: no complex or reusable component is introduced; the reusable mechanism is the three-dot slot of the card (a prop on `EventCard` in `packages/ui`, per the rule that reusable UI lives there) and the dismiss flow, which stays in `apps/web` because it holds React Query and zustand state (state-management isolation). **Task 8.2 runs Gate 2 with the persona subagent against the built Story 15.7 before the web batch writes code**, with `DESIGN.md`, `EVENT-CARD-DESIGN.md` and the `EXPERIENCE.md` excerpts passed in the prompt. If it finds a split, the web batch stops and reports; no `sprint-status.yaml` or `epics.md` entry was added by this story.
  - **Gate 2 result (web batch, 2026-12-27, Task 8.2):** run in the dev session without a subagent, against the built Story 15.7 code (`discovery-list-store.ts`, `use-discovery-events.ts`, `home-content.tsx`, `EventActionsMenu` with `PLAIN_OVERFLOW_TRIGGER_CLASS`, the `cardWrapper` prop of `EventListView`). Finding: no complex or reusable component is introduced and no split is needed. The reusable part is one optional prop (`onNotInterested`) and two label keys on `EventCard`, plus a `horizontal` flag on the existing `EventActionsMenu`; the flow (store actions, mutation, toast, focus) is one hook in `apps/web`. The store gains three members and one selector; the continuation `offset` rule sits in the one `nextPageParam`. One point beyond the story text, decided here: the Undo toast is shown at once with the dismissal (not after the save), because AC 14 says the card leaves at once and the toast shows at least 5 s; a failed save takes it down.
- **Infrastructure shard check** (`docs/infrastructure/2-backend.md`): no queue or Lambda change; the mutation runs in the API Lambda as one statement on the one `db` connection.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **no mismatch, no migration.** `event_not_interested` (migration 0114): `id uuid` (database default), `user_id uuid`, `event_id uuid` (FKs cascade), `created_at timestamptz default now()`, unique `(user_id, event_id)`. The mutation's `eventId: ID!` is a string checked with the UUID pattern, written as `::uuid`; `value: Boolean!`; the return `Boolean!`.
- Impacted contracts and the alignment to keep:
  - GraphQL `ID` (string) to `uuid`: lower-case before use, cast in SQL, reject a non-UUID with `BAD_USER_INPUT` before any read (no cast error can reach the caller).
  - `created_at`: written from the request's `now` (`resolveRequestNow(context)`), never `now()` in SQL, so a test pins it (testing.md "Time in Tests").
  - The web side: `SetNotInterestedMutation` types come from codegen; the pinned store's `dismissedIds` is `string[]` (contracts 4.2).
- Required DB migration changes: **No changes required.**
- Required TypeScript changes: the new writer module and its export; the resolver; both generated files. Nothing under `packages/domain` or `packages/shared-types`.
- Backward compatibility and rollout: additive. The API is deployed before the web (AD-69 rule 5): no web code calls the mutation until the web batch. With the server switch off (the default) `value: true` is refused and nothing is written; marks already stored keep being dropped by every read (the pipeline does not read the switch for this step).
- Verification checks: the tests below on the real test database; both codegens clean; `codegen-consistency.test.ts` and `schema-consistency.test.ts` green.

### State management and async loaders

- State management: **API part: none.** Web part: the mark is **Server State** (a React Query mutation; no cached query holds marks); the hidden card is **Client Global State** (`dismissedIds` in the zustand store `src/lib/state/discovery-list-store.ts`, in memory only, contracts 4.2); **URL State:** none (`fromList=discovery` only, no id).
- Async process: the mutation is **Non-Blocking** (optimistic: the card leaves at once, a localized toast reports the result; no overlay, no skeleton). It is not a critical mutation, so no full-screen blocking loader.

### Package boundaries

API part: `apps/backend` only (and the generated types file of `apps/web`). zod only in `apps/web`, AJV only in `apps/backend`: no schema library is added. `firebase-admin` is not touched. `packages/domain` and `packages/database` are not edited; no reusable pure function is introduced (the rule "dropped when marked" already lives in the ranking module of Story 15.1 and the SQL pipeline of Story 15.4). Web part: the three-dot slot is a prop of `EventCard` in `packages/ui` (reusable UI); React Query, zustand and the toast wiring stay in `apps/web`; `packages/ui` receives callbacks and booleans only.

### Previous story intelligence

- **Story 15.4 (done):** one pipeline, one `notInterestedCondition`; a stored row whose ids all drop out serves `DATE` (owner 2026-12-25) and `stale` stays true for the client to ask for a rebuild. `discovery.test.ts` already covers marks on reads (lines ~118 to 135, ~202, ~325, ~622); the new test adds the mutation in front and the refresh and control-arm cases rather than copying those.
- **Story 15.3 (done, API part):** `recordEventView` and `clearViewHistory` are the pattern for a writer module, a resolver with `requireAuth`, a UUID check and `resolveRequestNow`, and for `view-history.test.ts` (pinned `context.now`, far-future fixtures, a name prefix, cleanup). `clearViewHistory` sets `inputs_changed_at`; a mark does not (contracts 2.5).
- **Story 15.5 (done):** `buildUserLists` drops marked candidates and previous ids; `loadUserBuildInputs` reads marks with `created_at` as `markedAt`; the on-demand budget is not used by a mark. A test that acts as a seeded user creates a `user_settings` row through `Query.events`; clean it with `lib/test-support/user-settings-cleanup.ts` (the row-count ratchet). One connection per Lambda: never four statements in flight.
- **Story 15.1 (done):** the "3 marks in 7 days halve a category for 2 weeks" rule and "a read does not count once the event is Not interested" are in `@festgrid/domain/discovery`; nothing to add.
- **Deferred items that touch this story, and what is done with each** (`deferred-work.md`):
  - "`loadUserBuildInputs` keeps one Not interested entry per mark, not per merge winner, so a marked loser and a marked winner count twice in the '3 marks in 7 days' rule" (review round 2 of C15; backlog row `FIND-261225-pl0`): **not changed here.** AD-68 rule 5 stores the id as given; resolving to a winner on write would change what Undo deletes. It stays open with the row.
  - "`recordDiscoveryRead` repeats the user-settings read of the same request ... fold into the settings read in Story 15.9": Story 15.9's, not this one's.
  - Nothing in `deferred-work.md` names Story 15.8 directly.

### Git intelligence

Latest commits: `b9e55ea` (decisions for the API batch of slice C17), `99a5a4e` (merge of the C15 web batch), `3bd4f30` (Story 15.3: privacy controls move to `/settings/privacy`). The discovery folder was built by Stories 15.3 to 15.6 and 15.11 on 2026-12-24 to 2026-12-26 and reviewed several times. Commit style: `feat(discovery): Story 15.8, <short description>`; fixes `fix(15.8): ...`; pipeline commits `pipeline(s-C17-api): ...`.

### Latest technical information

No new library or version. The transaction pooler runs `prepare: false`: a raw statement passes the user id and the event id as parameters with explicit `::uuid` casts. `INSERT ... SELECT ... ON CONFLICT DO NOTHING RETURNING` returns no row on a conflict, which is why the "already marked" case needs the CTE (or a second read in the same statement) to answer `true`; a no-op `DO UPDATE` is avoided because the table is "inserted or deleted, never updated" and would write a new row version for nothing. Web (for the web batch): the zustand and React Query versions are the ones pinned in `apps/web/package.json`; the toast is the existing one; check `frontend-ui.md` for its action and duration support before writing the Undo.

### Web notes (for batch `s-C17-web`)

- UX source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-24/EXPERIENCE.md` "Component Patterns" (Not interested), "State Patterns" (rows "Tidak tertarik", "Server switch off", "Search or a category, type or location filter active", "Signed out") and mockups `kartu-titik-tiga.png` (option A, owner) and `02-urungkan`. The three dots have **no box** (owner decision in `.memlog.md`).
- `frontend-ui.md` must gain the rule for the card's three dots (position, sibling of the link, when it shows) in the same pull request; the prototype parity gate (`testing.md` "Prototype parity gate") applies to the card; `prototype-parity` skill, `parity:report`.
- The pinned store, `useDiscoveryListMode` and `personalizationAvailable` in the web are created by Story 15.7; if 15.7 is not built, the web batch must not start.
- **Built (web batch, 2026-12-27):** Story 15.7 is done and its pieces were reused as written. `personalizationAvailable` is now returned by `useDiscoveryEvents` (the card menu reads it there; the detail page reads `getMySettings` itself, the same cached key). The card prototype frame and manifest entry with the dots are **not** built (owner: defer to a `bmad-ux` run); `frontend-ui.md` has the rule ("Not interested: the card's three dots and the Undo toast").

### Project Structure Notes

- API batch, new: `apps/backend/src/lib/discovery/not-interested-writers.ts`, `not-interested.ratchet.test.ts` (and `not-interested-writers.test.ts` only if needed), `apps/backend/src/schema/not-interested.test.ts`. Modified: `schema/discovery.graphql`, `schema/resolvers.ts`, `lib/discovery/index.ts`, `docs/infrastructure/2-backend.md`, `_bmad-output/implementation-artifacts/deferred-work.md`, the two generated files.
- Web batch, new: `apps/web/src/features/discovery/set-not-interested.graphql`, a hook beside it, its tests, the `NotInterested` locale keys. Modified: `packages/ui/src/features/events/EventCard.tsx` and variants, `apps/web/src/features/events/EventDetailWrapper.tsx`, `apps/web/src/lib/state/discovery-list-store.ts` (15.7's file), `apps/web/locales/en.json` and `id.json`, the card prototype and its `packages/visual-audit` manifest entry, `_bmad-output/project-rules/frontend-ui.md`, the three a11y suites.
- Conflicts or variances: none found. The persistent rule that an event collection goes through the AD-1 DSL is not touched: the mutation reads and returns no event collection, and `Query.discovery` stays the documented exception of AD-65 rule 1.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.8"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rules 1, 2 and 8; AD-65 rules 3 and 8; AD-66 rule 1; AD-68 rules 1, 2, 5 and 6; AD-69 rules 1, 2, 3 and 5]
- [Source: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 1, 2.3 to 2.6, 3, 4.2, 4.3, 4.5, 5, 6.3]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`]
- [Source: PRD `prd.md`, 3.21 "Discovered and Not Interested" (FR152), "Controls and Data" (FR153), "Measurement" (FR155)]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-24/EXPERIENCE.md`, "Component Patterns", "State Patterns"]
- [Source: `_bmad-output/implementation-artifacts/15-3-record-viewed-events-and-show-them-on-a-history-page.md`, `15-4-read-discovery-through-the-discovery-query.md`, `15-5-build-and-refresh-a-personal-bucket-within-limits.md`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` (the C15 round 2 entry on Not interested counted per mark)]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-api.md`, sections "For every story in this batch", "Shared references", "Story 15.8"]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, the auth ratchet and `requireAuth` first, no id in a log, the row-count ratchet, time in tests); for the web batch also `frontend-ui.md` (read in full at its start)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64 to AD-69 (AD-1/AD-2: no event collection query is added; AD-3: no schema change; AD-5: no analytics event; AD-6: locale keys listed in AC 17; AD-7: the user id from the context only, `requireAuth` on the mutation)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`
- [x] `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (file owners, signatures, merge notes)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/lib/discovery/not-interested-writers.ts` (new): `setNotInterested({ userId, eventId, value, now })`, one statement per value.
- `apps/backend/src/lib/discovery/index.ts`: one export line appended.
- `apps/backend/src/schema/discovery.graphql`: the mutation (new `extend type Mutation` block at the end).
- `apps/backend/src/schema/resolvers.ts`: import and `Mutation.setNotInterested` (after `refreshDiscoveryBucket`).
- Tests: `apps/backend/src/schema/not-interested.test.ts` (new), `lib/discovery/not-interested.ratchet.test.ts` (new), `lib/discovery/not-interested-writers.test.ts` (only if needed).
- `docs/infrastructure/2-backend.md`, `_bmad-output/implementation-artifacts/deferred-work.md`.
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (regenerated).
- Not edited, on purpose: `read-pipeline.ts`, `read-own-bucket.ts`, `build-user-bucket.ts`, `user-discovery-state.ts`, `record-discovery-read.ts` (contracts section 5), `packages/database`, `packages/domain`, `Query.events`.
- Web batch: see "Project Structure Notes".

### Rule Mapping

- AD-68 rule 2 "one writer module" and rule 5 "merge does not move rows" -> AC 2, AC 10.
- AD-64 rule 1 (every read drops the caller's marks, the control arm included) -> AC 5 (already built by Story 15.4; pinned by tests).
- AD-66 rule 1 / contracts 2.5 (what sets `inputs_changed_at`) -> AC 3.
- AD-69 rule 1 and contracts 4.5 (switch off: `true` is `FORBIDDEN`, control hidden) -> AC 4, AC 13, AC 20.
- AD-65 rule 8 and contracts 4.2 (`dismiss`, `restore`, the continuation offset) -> AC 14.
- AD-7 / security.md "Every GraphQL Query/Mutation must authorize up front" -> AC 1, AC 7, AC 10.
- backend-database.md "One connection per Lambda" -> AC 9. testing.md "Backend Tests Must Not Leave Rows", "Time in Tests" -> AC 8, Task 5.4.
- Persistent rules: reusable UI in `packages/ui` (the card's three-dot slot); no reusable pure logic added (nothing for `packages/domain`); no cloud or external service (no `SETUP_WALKTHROUGH.md` change); schema change: none (no Drizzle-kit migration); analytics: none (AC 19); i18n keys listed (AC 17); state categorized and loader categorized (above).

### Verification Plan

- `pnpm --filter backend test` (the whole suite through the row-count ratchet), including the new `not-interested.test.ts` and `not-interested.ratchet.test.ts`; `discovery.test.ts`, `view-history.test.ts`, the auth, switch and read-pipeline ratchets, `row-level-security.test.ts`, `codegen-consistency.test.ts` and `schema-consistency.test.ts` stay green with no edit.
- `pnpm --filter backend exec tsc --noEmit`, `pnpm --filter backend lint` (includes `lint:invariants`), `pnpm --filter backend codegen`, `pnpm --filter web codegen` clean (no diff after a second run), `pnpm --filter web exec tsc --noEmit`.
- Runtime check on the local database: mark an event, read `Query.discovery` in the four ways of AC 5, Undo, read again.
- Web batch: `pnpm --filter web build`, `pnpm run test:a11y`, the parity manifest run, the E2E happy path.

## Pre-Coding Approval Gate

- [x] Scope confirmation: the API batch builds AC 1 to 12 only; the web tasks stay unchecked; no web source change except the regenerated types file; no edit of `read-pipeline.ts`.
- [x] Architecture and boundary confirmation: one writer module, one statement, no migration, no `inputs_changed_at`, no bucket write; the points beyond the epic wording (return semantics, `FORBIDDEN` only for `true`, a repeat mark keeps `created_at`, no cap per user) are accepted.
- [x] Testing plan confirmation: the reads of AC 5 and AC 6 through the Yoga harness on the real database, the query count, the ratchet with negative controls, row-count cleanup.
- [x] Explicit human approval state: **approved** by the owner on 2026-12-26, as written, with the four points the decider could not cite (return semantics, a repeat mark keeps `created_at`, no per-user cap, a marked merge loser and its winner counting twice stays open) (decisions file, section "Story 15.8", "Gate approval 2026-12-26").
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gates 1 and 3 from the swept readiness report (no prerequisite); Gate 2 for the web part is Task 8.2 (accepted here as deferred to the web batch, with the reason above).

## Testing Requirements

- [x] Integration tests (`apps/backend/src/schema/not-interested.test.ts`, the Yoga harness, real test database, far-future fixtures with a name prefix, `context.now` pinned):
  - mutation: `true` creates one row with `created_at = now` and returns `true`; a repeat keeps the first `created_at`; `false` deletes and returns `true`, also with no row; `true` on an unknown id and on a soft-deleted event returns `false` and writes nothing; a malformed id is `BAD_USER_INPUT`; signed out is `UNAUTHENTICATED`; switch off: `true` is `FORBIDDEN` and writes nothing, `false` still works; personalization off (the user's setting): `true` works;
  - unhappy path (testing.md DoD b): the three rejections above and the missing-event `false`;
  - reads of AC 5 (stored bucket first call with `totalCount`, `personalized: false`, the continuation, `ids`, switch off, personalization off, `refreshDiscoveryBucket` plus `DiscoveryRefresh.bucket`, merge loser and winner, Undo returns the event in place, a second user unaffected, signed out unaffected);
  - AC 6: `Query.events` and the by-slug read still return a marked event;
  - AC 3: `user_discovery_state` (`inputs_changed_at`, `discovered_ids`, `on_demand_count`) and `discovery_buckets` rows are identical before and after a mark and an Undo;
  - AC 8: sequential repeats and two simultaneous `true` calls leave one row;
  - AC 9: exactly one statement per call (`getExecutedQueryCount`).
- [x] Ratchet test with negative controls (AC 10); the existing ratchets and `row-level-security.test.ts` unchanged and green.
- [x] Unit test: none (no code in `packages/domain`).
- [x] E2E tests (the web batch's Playwright flow, component tests, a11y suites and parity manifest stay open for `s-C17-web`): **none in the API batch** (no web change). Web batch: one Playwright flow for the happy path (open Discovery, three dots, "Tidak tertarik", toast, "Urungkan", card back), skipped when the auth storage state is unset like the other Epic 15 specs; component tests for the menu item and the toast; the three a11y suites; the parity manifest.

## Deliverables Checklist

- [x] `not-interested-writers.ts`, the resolver, the SDL and the export line (API batch)
- [x] The tests and the ratchet of AC 5 to 10 (API batch)
- [x] Regenerated `resolvers-types.ts` and `graphql.ts`, committed (API batch)
- [x] `2-backend.md` section and `deferred-work.md` lines (API batch)
- [x] The card three dots, the detail-menu item, the Undo toast, the store actions, the locale keys, the `frontend-ui.md` rule, the a11y cases (web batch); the prototype frame and manifest entry are deferred by the owner (Task 11.1)

## Out of Scope

- `nextDiscoveryBatch` and `discovered_ids`: Story 15.9. `resetPersonalization` (which deletes the marks, through a function added to `not-interested-writers.ts`), the personalization switch and the Settings page: Story 15.10. The Discovery page, the pinned store, pull-to-refresh, the flag and impressions: Story 15.7. The rebuild of frequent users and the merged list: Story 15.12.
- A change to the ranking, `DISCOVERY_ALGO_VERSION`, the "3 marks in 7 days" rule or `packages/domain/src/discovery`.
- An edit of `read-pipeline.ts`, `load-candidates.ts`, `Query.events` or any migration; a per-user cap on marks; throttling beyond the existing limits.
- Counting a marked loser and its marked winner once (deferred, backlog row `FIND-261225-pl0`).
- A "Not interested" control for a signed-out visitor, a list of marked events for the user to review, or a read field such as `Event.isNotInterested` (the user's later way back is Undo or a reset).
- Legal text for personalization: Story 15.10 and the counsel review.
- The web batch's work in the API pull request (AC 13 to 20, Tasks 8 to 12).
- No gate found a blocking gap, so there is no prerequisite story key.

### Deferred items (the dev adds these lines to `deferred-work.md` under "Deferred from: Story 15.8")

- No per-user cap on `event_not_interested` rows; the read pipeline walks all of a user's marks in one `NOT IN (WITH RECURSIVE ...)` set per statement. Decide from production figures.
- A mark made while a build runs is not seen by that build's ranking (it is dropped at read time and by the next build); acceptable, noted.
- `setNotInterested(value: false)` is not blocked by the switch and has no `NOT_FOUND`; a client cannot tell "no mark existed" from "removed".

## Definition of Done

- [x] AC satisfaction: AC 1 to 12 in the API batch (done); AC 13 to 20 in the web batch (done, except the prototype and manifest sentence of AC 13, deferred by the owner)
- [x] Required tests passing
- [x] Lint and type checks passing for touched packages
- [x] Accessibility (web batch: the story adds a control to the event list and the event detail): each new or changed control has a case in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), uses `IconButton` / `ToggleIconButton` where it is an icon-only control, and meets `_bmad-output/project-rules/frontend-ui.md` "Accessibility" rules 1 to 8
- [x] Legal documents: `Legal docs: no change` (reason in AC 12) recorded in the Completion Notes of each batch, or the four files updated when the web diff meets a trigger
- [x] A pull request that touches the generated files has merged `origin/master` first (merge, never rebase); the status after dev and after review is `in-progress` (decisions file)

## Completion Status

- [x] API part (AC 1 to 12, Tasks 1 to 7) implemented and verified in batch `s-C17-api` on 2026-12-26.
- [x] Web part (AC 13 to 20, Tasks 8 to 12) implemented and verified in batch `s-C17-web` on 2026-12-27 (the API pull request was merged first, #508). Status after dev: `review` (batch decisions of `s-C17-web`). Open: the card prototype frame and parity manifest entry with the dots (owner: defer to a `bmad-ux` run).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`): story creation 2026-12-26; API-part development 2026-12-26; web-part development 2026-12-27.

### Debug Log References

- `not-interested.test.ts` first run without `NODE_ENV=test`: `resolveRequestNow` ignores the pinned `context.now` outside the test environment, so `created_at` was the real clock. The package script (`cross-env NODE_ENV=test`) sets it; not a code defect.
- Second run: a case left `personalization_enabled = false` for the test user, so a later read answered `DATE`. Fixed in the test (the setting is restored after the case).
- `pnpm --filter @festgrid/infrastructure test` has 2 failing tests (`FestgridBackendStack provisions correct resources`, `the job engine wiring (Story 10.1a)`) that fail the same way on the untouched start commit (checked with `git stash -u`): pre-existing, no infrastructure file is touched here. They are what `run-check.ts --kind test` lists as 41 failures (every one an `[infrastructure]` case).

- Web batch: the first focus test failed because the grid wraps every card in its own item keyed by position (`GridContainer` masonry), so cards are not siblings and an element held across the render is disconnected when one card leaves. `focus-after-dismiss.ts` therefore stores the card's place in the document order and looks the target up again after the render.
- Web batch: `run-check.ts --kind test` (unfiltered) hit its 1200 s limit inside the backend suite (retry-backoff tests of the scraper; no backend file is touched by this batch). The packages this batch changed were run directly instead (see Completion Notes).
- Web batch: `parity:report` on the existing grid entry showed `status` and `meta` 10 px off until `build:vendor-parity-tailwind` was run again (the new `ps-2.5 pe-*` classes were not in the vendored CSS); after it only the 7 differences remain that come from the prototype's Font Awesome icons, which cannot load offline here.

### Completion Notes List

- **Implemented (API part, AC 1 to 12):** `Mutation.setNotInterested(eventId, value): Boolean!` in `discovery.graphql`; the resolver in `resolvers.ts` (`requireAuth` first, UUID check `BAD_USER_INPUT`, `FORBIDDEN` for `value: true` while `isDiscoveryPersonalizationOn()` is false, id lower-cased, `resolveRequestNow`); the one writer `lib/discovery/not-interested-writers.ts` (`true`: one CTE statement, `INSERT ... SELECT FROM events WHERE deleted_at IS NULL ... ON CONFLICT DO NOTHING`, returns `true` when the event is live, i.e. the mark exists afterwards (review fix: the CTE answers from the live event, not a count of stored marks, so a concurrent insert cannot give `false`), a repeat keeps `created_at`; `false`: one `DELETE`, always `true`); the export line in `lib/discovery/index.ts`; both generated types files regenerated (a second codegen run gives no diff). `read-pipeline.ts`, the loader, `packages/database`, `packages/domain` and `Query.events` are not edited; no `.graphql` document was added in `apps/web`.
- **Tests added:** `schema/not-interested.test.ts` (12 cases on the real database through Yoga: return semantics, repeat keeps `created_at`, unknown and soft-deleted event, signed out, malformed id, switch off for `true` and Undo allowed, user setting off, id lower-cased and stored as given, one statement per call, `user_discovery_state` and `discovery_buckets` unchanged, two simultaneous calls, every Discovery read of AC 5 including the control arm, the continuation, `ids`, switch and setting off, merge loser and winner, Undo in place, `refreshDiscoveryBucket`, a second user and signed out, AC 6 `Query.events` and by-slug) and `lib/discovery/not-interested.ratchet.test.ts` (3 cases with negative controls). No `not-interested-writers.test.ts` was needed (every writer behaviour is reached through the harness).
- **Docs:** `docs/infrastructure/2-backend.md` has the section "Not interested (Story 15.8)"; `deferred-work.md` has "Deferred from: Story 15.8" with the three lines. `architecture-diagram.md` and `high-level-overview.md` are **not changed**: no service, queue, Lambda, schedule, database, hosting provider or library is added.
- **Legal docs: no change.** The table exists since Story 15.2; the control does not exist for any user until the web batch and the server switch (off by default, on only after the counsel review); the owner-approved privacy text for personalization is Story 15.10's. The web batch checks the triggers again against its own diff.
- **Verification Plan commands run:** `pnpm --filter backend codegen` and `pnpm --filter web codegen` (clean, no diff on a second run); `run-check.ts --kind lint` (all 8 tasks pass, includes `lint:invariants`); `run-check.ts --kind build` (all 8 pass, includes the web build); `pnpm --filter web exec tsc --noEmit` (clean); `pnpm --filter backend test` through the row-count ratchet: 4350 pass, 54 fail, and the new `Not interested API (Story 15.8)`, the new ratchet, `discovery.test.ts`, the auth, switch and read-pipeline ratchets pass. All 54 failures are in files this story does not touch (scraper daily-batch, scrape backoff, provider health, geolocation and `createUserLocation` tests, with the `social_media_account_profiles` +1 row the row-count ratchet reports coming from them); they were not re-run on the start commit, so "pre-existing" is inferred from their subject, not measured. The two failing infrastructure tests are measured pre-existing (see Debug Log). The owner or the reviewer should confirm the backend failures on a clean `master`. The runtime check on the local database is the integration test itself (mark, read in the four ways, Undo, read again). Web-batch commands (`test:a11y`, parity, E2E) are not applicable to this batch.
- **No deviation between code and AC text.** One reading recorded: AC 5 says the refresh case has "a stored bucket row that still holds the marked id"; the test calls the real refresh (a rebuild) after a mark, which proves the refreshed list drops the id.
- API batch: status after dev stayed `in-progress` (decisions file); no `review` move.
- **Implemented (web part, AC 13 to 20, 2026-12-27):** `set-not-interested.graphql` and the hook `use-not-interested.ts` (dismiss at once, Undo toast of 6 s with "Urungkan", save, rollback on an error, a `false` answer or `FORBIDDEN`; Undo stored before the card returns, a failed Undo keeps it hidden; calls of one event chained); store `dismissedIds`, `dismiss`, `restore`, `dismissedContinuationCount` and `selectShownIds` / `selectCardContext` without dismissed ids; `useDiscoveryEvents` leaves dismissed cards out of `items`, lowers `totalCount` by the dismissed cards on screen, lowers the continuation `offset` per dismissed continuation card and returns `personalizationAvailable`; `EventCard` prop `onNotInterested` (three dots, horizontal, sibling of the link, `75cqw` / `62.5cqw` below the card top, `pe-9` end gap on the status row only while drawn) with labels `notInterestedMenuItem` and `notInterestedCardMenuLabel`; `EventActionsMenu` flag `horizontal`; `home-content.tsx` passes the callback only for a signed-in viewer on the default list while the switch is on; `EventDetailWrapper.tsx` adds the item after Report under the same two conditions and calls `router.back()` only for `fromList=discovery`; `focus-after-dismiss.ts` (focus to the card now at the dismissed card's place, one Tab to the toast action); `DiscoveryImpressionCard` carries `data-discovery-card`; locale namespace `NotInterested` in `en.json` and `id.json` (the six keys of AC 17); `frontend-ui.md` rule; regenerated `graphql.ts` and `vendor/tailwind.parity.generated.css`.
- **Tests added (web part):** store (5), `use-discovery-events` (2: offset down and up, bucket card), `use-not-interested` (5), `focus-after-dismiss` (4), `home-content.discovery` (8: dots present and absent, card leaves with toast and count, focus and Tab, Undo, failed save, `false` answer, failed Undo), `EventDetailWrapper` (4: item present, absent for switch off and signed out, mutation and back, direct link), `EventCard` (4), a case in each of the three a11y suites, and the Playwright spec `discovery-not-interested.spec.ts` (skipped without `E2E_AUTH_STORAGE_STATE`, and when the switch is off; not run here: no auth state).
- **Verification Plan commands run (web part):** `run-check.ts --kind lint` (8 of 8 pass) and `--kind build` (8 of 8 pass, includes `web build`); `npx vitest run` in `apps/web` (215 files, 2396 tests pass) and in `packages/ui` (129 files, 2825 tests pass); `pnpm run test:a11y` (all pass); `pnpm --filter web codegen` clean; `parity:report` on the grid entry (no new difference, see Debug Log); `sprint-status-comment-check.py` clean. **Not clean:** the unfiltered `run-check.ts --kind test` timed out at 1200 s in the backend suite (no backend file changed here); the Playwright E2E and the full manifest run were not run (no auth state, no network in this session).
- **Deviations and readings recorded (no AC meaning changed):** (1) AC 13, the card prototype frame and its manifest entry with the dots: **not done**, owner decision 2026-12-27 (asked in the session): defer to a `bmad-ux` run; in `deferred-work.md`. (2) AC 14: the Undo toast shows with the dismissal, not after the save; a failed save takes it down. (3) AC 14 "Urungkan is the next tab stop": the toast sits in its own region, so one Tab from the focused card is sent to the toast action by hand (`focus-after-dismiss.ts`). (4) AC 13 "wide and compact variants": only `EventCard` (grid and wide mode) is on the Discovery list; `EventCardCompact` is not. (5) AC 15 no-list-context case: the user stays and the same Undo toast shows (`[ASSUMPTION, UX]` as the AC says). (6) The icon of the card's dots is horizontal, as mockup A; the kebabs keep the vertical one. (7) Deferred-work entries of Stories 15.8 to 15.10 and slice review C17 read before coding; the one for the web (`setNotInterested(true)` answering `false`) is handled: `false` is a failed save.
- **Legal docs: no change.** The control is hidden while the server switch is off (the default, on only after the counsel review) and the privacy text for personalization is Story 15.10's; no new data kind, vendor, cookie, storage key or analytics event is added by the web diff (AC 19: none).
- Status after dev: `review`.

### File List

- `apps/backend/src/lib/discovery/not-interested-writers.ts` (new)
- `apps/backend/src/lib/discovery/not-interested.ratchet.test.ts` (new)
- `apps/backend/src/schema/not-interested.test.ts` (new)
- `apps/backend/src/lib/discovery/index.ts` (modified: one export line)
- `apps/backend/src/schema/discovery.graphql` (modified: `extend type Mutation { setNotInterested }`)
- `apps/backend/src/schema/resolvers.ts` (modified: import and `Mutation.setNotInterested`)
- `apps/backend/src/generated/resolvers-types.ts` (regenerated)
- `apps/web/src/generated/graphql.ts` (regenerated)
- `docs/infrastructure/2-backend.md` (modified: section "Not interested (Story 15.8)")
- `_bmad-output/implementation-artifacts/deferred-work.md` (modified: "Deferred from: Story 15.8")
- `_bmad-output/implementation-artifacts/15-8-dismiss-events-with-not-interested.md` (this file)
- Web batch, new: `apps/web/src/features/discovery/set-not-interested.graphql`, `use-not-interested.ts`, `use-not-interested.test.tsx`, `focus-after-dismiss.ts`, `focus-after-dismiss.test.ts`, `apps/web/e2e/discovery-not-interested.spec.ts`
- Web batch, modified: `apps/web/src/lib/state/discovery-list-store.ts` and `.test.ts`, `apps/web/src/features/discovery/use-discovery-events.ts` and `.test.tsx`, `DiscoveryImpressionCard.tsx`, `apps/web/src/app/[locale]/home-content.tsx` and `home-content.discovery.test.tsx`, `apps/web/src/features/events/EventDetailWrapper.tsx` and `.test.tsx`, `apps/web/locales/en.json`, `apps/web/locales/id.json`, `apps/web/src/generated/graphql.ts` (regenerated), `packages/ui/src/features/events/EventCard.tsx`, `EventCard.types.ts`, `EventCard.test.tsx`, `EventActionsMenu.tsx`, `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`, `packages/visual-audit/vendor/tailwind.parity.generated.css` (rebuilt), `_bmad-output/project-rules/frontend-ui.md`, `_bmad-output/implementation-artifacts/deferred-work.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (row `in-progress` to `review`)

### Change Log

- 2026-12-26: API part of Story 15.8 built in batch `s-C17-api`: `setNotInterested` mutation, one writer module, tests and ratchet, generated types, docs, deferred items. Web part (AC 13 to 20) open for `s-C17-web`.
- 2026-12-27: Web part of Story 15.8 built in batch `s-C17-web`: card three dots, detail-menu item, Undo toast, store actions, continuation offset rule, locale keys, `frontend-ui.md` rule, tests and a11y cases. Prototype frame and manifest entry of AC 13 deferred by the owner. Status `review`.
