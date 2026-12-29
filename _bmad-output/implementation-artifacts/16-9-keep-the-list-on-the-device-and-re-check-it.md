# Story 16.9: Keep the list on the device and re-check it

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.9
- Story key: `16-9-keep-the-list-on-the-device-and-re-check-it`
- Status: review
- Process tier: Full (personal data on the device, sign-out), as in `epics.md`
- Slice: C23 (batch `s-C23`), **Story 16.9 only**. No Scout page, no navigation and no entry point: the page is Story 16.10 (slice C24). A child never merges and the script runs without `--merge`; the owner approves the merge of the code pull request (`decisions/s-C23.md`, "For every story in this batch"). The web merges only after the API deploy of Story 16.3 is green (it already is on `master`; G1-2).
- Depends on: 16.3 (done: `EventConnection.catalogueVersion`), 16.4 (done: `@festgrid/domain/scout`). The hook gets the filters handed in, so it does **not** wait for 16.6 or 16.8.
- Used by: 16.10 (the page calls `useScoutList`; `navigation-hook.ts` calls `useScoutListNavigation`; `EventDetailWrapper.tsx` adds the prefix `['scout']` to its favorite patch).

## Story

As a Scout user,
I want the page to open at once and still be right,
so that I do not wait for the same search every time.

## Acceptance Criteria

Source: `epics.md`, "Story 16.9" (six epic criteria, kept in meaning: AC 1 to 4, 6 to 11 and 15 carry them; the rest spell out what the epic leaves to the developer); `scout-shared-contracts.md` sections 5, 6.3, 8.1, 8.2, 11, 12.1; spine AD-72 rules 1 to 9, AD-73 rules 1, 3, 10, AD-71 rule 3 and 7.

### A. Requests (what is sent, and how often)

1. **A valid entry costs one request.** Given a valid entry on this device, when `useScoutList` opens with settled inputs, exactly one request is sent: a **card read** of the first slice (`getScoutEvents`, `limit 20`, `query: and [ { id in <first 20 ids> }, C ]`), and **no ID search** (tested with counted requests, not by waiting). That one read is both the draw and the check of rule 6 (AC 8). With a valid in-memory list that was checked less than a minute ago (the user came back from a detail page), **no** request is sent.
2. **Without an entry:** one **ID search** (`getScoutEventIds`, `limit 1000`, `query: C`, only `items { id }`, `hasMore`, `catalogueVersion`), then card reads of **20 ids** each, every one with the same condition `C` **worked out for the moment of that read** (`buildScoutCondition` with a fresh `now`), never a condition frozen at the search.
3. **After 1,000 ids** the next block is the same ID search with `and [ { id notIn <every id held> }, C ]`, `limit 1000`; ids of later blocks join the held list (`appendIds`). **No request ever has an `offset`** (the documents have no `$offset` variable; a test walks a list of 2,300 ids and asserts that no request variable named `offset` exists). The client advances by **ids sent**, not by cards returned: a card read that returns fewer than 20 cards (an event dropped out) never makes it ask the same ids again.
4. **The card read of a slice is `id in` the slice AND `C`.** The answer is put in the order of the ids; an id that comes back with no card (hidden, deleted, reported, ended or no longer matching) leaves **no card** and no placeholder. `events` therefore holds only what a card read returned.
5. **Documents** (`apps/web/src/features/scout/scout-events.graphql`, contracts 8.1): `getScoutEventIds($limit: Int, $query: EventQueryConditionInput, $timezone: String)` selects `events { items { id } hasMore catalogueVersion }`; `getScoutEvents` has the same variables and selects the item fields of `getEvents` plus `hasMore` and `catalogueVersion`, **no `totalCount`**, **no `offset` variable**. **`getScoutEvents` selects the item fields of `getEvents`, pinned by a test** that compares `print(items)` of the two documents (the pattern of `get-discovery.graphql.test.ts`), and a second assertion that neither document declares `$offset` or selects `totalCount`. Generated types come from codegen (`pnpm --filter web codegen`, no hand-merged generated file); a second codegen run leaves no diff.

### B. The entry on the device

6. **What is stored** (contracts 8.2): one entry in `localStorage` under the key **`festdaily_scout_list`**, with exactly the fields `v: 1`, `userId`, `filtersHash`, `day`, `catalogueVersion`, `ids` (the first block only, at most 1,000) and `hasMore`. `filtersHash` is the SHA-256 hex of `buildScoutListKey(...)` (`crypto.subtle`); the key text itself, a filter, a place, a coordinate, a radius, a keyword or a card never reaches storage (a test serializes the stored value and asserts none of those fictional values occurs in it).
7. **When it is written.** Only when: the list is not empty, `catalogueVersion` is not `null`, **no taking-part filter uses the device position** (a usable filter whose location kind is `CURRENT_POSITION`), and `crypto.subtle` and storage work. Otherwise the list lives in memory only, **without an error, a throw or a console line**. In the same moment the write is refused, any older stored entry is removed (so an old list can never come back). An empty result is not cached. **Blocked storage** (`getItem` or `setItem` throws, quota, private mode) falls back to memory, tested with a throwing `Storage`.
8. **When it is dropped** (the entry is removed from storage and from memory, and the open continues as "no entry"): another account (`userId` differs), other filter contents (a different hash: including a saved location that was **edited** in its coordinates or radius, because the key holds the point), a new viewer day (`day` differs from `resolveTodayISO(now, timezone)`), a sign-out in this tab or in another one (AC 17), a stored value that does not parse (not JSON, `v` not 1, wrong types, more than 1,000 ids, an id that is not a string: treated as no entry), and a **device that moved** more than AD-72 rule 5 allows (AC 9). A match on `userId`, hash and day with a changed `catalogueVersion` is **not** a drop: it is the check of AC 10.
9. **Device position and moving.** `hasDeviceMoved` judges the memory list: the store keeps `devicePosition` (the position the list was built with; memory only, never written). A list built with a device position is checked against the current position at every check; when `hasDeviceMoved` says moved, the list is rebuilt as "no entry" (a new ID search). **Only the usable filters are handed to `hasDeviceMoved`** (the deferred question of Story 16.4's review: a broken filter with a small radius must not cause a needless search). Every position used (the device position and every saved-location point) first passes `isUsableCoordinates` (finite, latitude -90 to 90, longitude -180 to 180); one that does not pass counts as **missing** (`DEVICE_POSITION_MISSING` or `SAVED_LOCATION_MISSING`), never reaches `buildScoutCondition` as `NaN`, and never reaches a request. A valid stored entry can exist only without a device-position filter (AC 7), so on open `hasDeviceMoved` matters for a memory list only.

### C. Checks (AD-72 rules 6 to 8)

10. **When a check happens:** on **open** (the hook mounts with settled inputs), on **return** (`document` becomes visible again) and on **`online`**, **at most once a minute** (`SCOUT_CHECK_MIN_INTERVAL_MS`, measured from the last successful check; a failed check does not stamp the time, so the next trigger retries), **always as part of a card read**: a valid list never costs a search. No polling, no timer, no refresh button, no pull-to-refresh. A browser reload is an open. A check whose `catalogueVersion` is `null` counts as **a different version** (the contract: `null` means rebuild; the version stored is that of the first ID search of a list only).
11. **Another version on open:** the card read is not drawn; a new ID search runs first, then the cards of the new list are read and drawn. The user never sees a card of the old list in that case (status stays `loading`).
12. **Another version on return:** a new ID search runs **in the background**, the old cards stay on screen, and the list is replaced when the new one is ready (AC 13). **At most one ID search per open or return**, also when every answer afterwards carries yet another version (a running extraction batch cannot make a loop).
13. **Replacement keeps the topmost visible card in place** (owner answer, 2026-12-29: anchor input, load down to it). `useScoutList` takes an **optional** `getTopVisibleEventId?: () => string | null` (a contract addition, section 8.2; a getter, so the page does not re-render the hook as it scrolls). When a background search finishes, the hook picks the **anchor**: the topmost visible card if its id is in the new ids, else the first later card of the old list that is, else none (index 0). It then **loads the new list's card slices from the top down to the slice that holds the anchor** (at most ceil(1000 / 20) = 50 reads, usually 1 or 2; the future query key is warmed with `queryClient.fetchInfiniteQuery({ pages })` **before** `replace` runs), and only then calls `replace`, so the swap is one render: new order from the top, the anchor card present, nothing blank in between. If the anchor's card is itself dropped by its card read, the next present card is the anchor. The page (16.10) keeps the anchor at the same screen position with the browser's scroll anchoring; 16.9 supplies the cards and the id of the anchor (`ScoutListPages` gains `anchorEventId: string | null`, set for the render of the swap and cleared at the next change). A sign-out, a newer replacement or an unmount during the loading stops it without writing (a generation counter, as `visitGeneration` in the Discovery store).
14. **While scrolling the list is pinned.** A card read for a later slice that reports another version only calls `markReplaceOnReturn()`; **no card moves, repeats or is skipped**, no search starts, and the flag is used by the next return, which then goes straight to the ID search. Tested by scrolling through three slices while every answer carries a new version: zero ID searches, the cards equal the cards of the first pass.
15. **No longer matching:** an event that no longer matches drops out of its card read (AC 4). A **failed check** (network error, a GraphQL error) keeps the cards **and** the entry and does not drop or re-stamp anything; the next trigger retries. With **no card to show** (first open, or after a replacement that failed) the status is `error` and `retry()` runs a new open (it ignores the one-minute limit). **Offline** (`navigator.onLine === false` or a fetch that fails while offline): status `offline`, no retry loop; the list resumes on the `online` event.

### D. Waiting for the position

16. **A filter that waits for the device position waits**: status `waiting` while a filter that is otherwise usable has `CURRENT_POSITION`, there is no usable position yet and the browser permission is not `denied` or `unsupported`. The wait ends at the hook's own limit, **`SCOUT_POSITION_WAIT_MS = 5000`** (a start value, untested; a constant in `use-scout-list.ts`), after which the filter **counts as a problem** (`DEVICE_POSITION_MISSING` in `problems`) and the other filters list normally. `permission === 'denied'` is a problem at once, with no wait. **A position older than 10 minutes** (`SCOUT_POSITION_MAX_AGE_MS`, from `capturedAt` of `useViewerLocationStore`) is asked again with `captureExplicit()` **only when the permission is already `granted`** (so it never prompts); a failed refresh keeps the old position; this happens at open, return and `online`, as part of a check, never by a timer. Both rules are pure functions in `packages/domain` (AC 20), so they are tested without a browser.

### E. Sign-out, storage owner, privacy

17. **Sign-out.** `discardCache` in `apps/web/src/components/providers/auth-session-provider.tsx` calls `useScoutListStore.getState().clear()` (memory **and** `localStorage`) beside the Discovery and History clears. `discardCache` is the one place both the `SIGNED_OUT` branch (this tab, the automatic one on `UNAUTHENTICATED`, and a sign-out in **another tab**, which Supabase delivers as a `SIGNED_OUT` event here) and the different-account branch end, so one line covers "sign-out in this or another tab" and "another account". Tested through the provider with a stored entry. The edit to the provider is that one import and one line (contracts 12.1: "one line each" with Stories 15.3, 15.7 and 16.10).
18. **Privacy (AD-73 rule 10).** The hook and the store send **no analytics event** and write **no log line** holding a filter, a place, a position, a keyword or an id list; **no URL** carries any (the hook never touches the URL; `/scout` has none). The React Query key is `['scout', { userId, listVersion }]` and holds no filter. No `ph-no-capture` is needed (no DOM). A test spies on `posthog`/analytics capture, `console.*`, `history` and `location` during a full open, return and replacement, and asserts nothing was called with a fictional keyword, coordinate or id.
19. **Legal documents change in this pull request** (owner, 2026-12-29, answer of the root session; `CLAUDE.md` section 8): `apps/web/content/legal/{terms,privacy}.{en,id}.md`, all four files get a new `lastUpdated` (the date of the change), the same sections in both languages, describing only what is built; **`CURRENT_LEGAL_VERSION` is not raised**. See "Legal documents" in Dev Notes for the exact lines. The tests that pin the documents' date or text are updated.

### F. Domain, contracts and quality

20. **Pure rules live in `packages/domain/src/scout`** (new file `scout-list-policy.ts`, exported from `index.ts` and `public-api.test.ts`, **100% coverage**, no React, no browser, no database): `isUsableCoordinates`, `evaluateScoutEntry` (`'VALID' | 'OTHER_ACCOUNT' | 'OTHER_FILTERS' | 'OTHER_DAY'`, in that priority), `canCheckScoutList` (the one-minute rule), `shouldRefreshDevicePosition` (older than `SCOUT_POSITION_MAX_AGE_MS` **and** permission granted), `isScoutPositionWaitOver`. Names may be adjusted by the developer; the rules may not move into the hook.
21. **Contracts first, in the same pull request.** `scout-shared-contracts.md` is edited before the code: 5 (the new domain file), 8.2 (`getTopVisibleEventId`, `anchorEventId`, the `catalogueVersion` client contract: `null` = rebuild, first search's version only, a reading `null` never equals; `SCOUT_POSITION_WAIT_MS`), 11 (the new files and their owner). The deferred-work entries this story answers are marked in the Completion Notes (Dev Notes, "Deferred items").
22. **`useScoutListNavigation(enabled)`** (contracts 8.2) reads the same store and the same cache key. With `enabled: false` it sends **no request on mount**; its `fetchNextPage` reads the next slice from `request` alone (no filters argument, no page). With an empty store (a full reload of a detail page) or another user it returns `events: []`, `hasNextPage: false`. It is not wired into `navigation-hook.ts` here (16.10 owns that file).
23. **Boundary and quality.** Nothing in `apps/backend`, `packages/database`, `apps/infrastructure` or `ci.yml` changes. No page, route, link, translation key or analytics event is added. Existing assertions of other tests are not edited (the Discovery store, `use-discovery-events`, the history store). Lint, type check and tests pass for `packages/domain` (with its coverage gate) and `apps/web`.

## Tasks / Subtasks

- [x] **Task 1: Start from a current master and fix the contracts** (AC 21)
  - [x] 1.1 `git fetch origin master`, merge `origin/master` (never rebase). Re-read the Epic 15 rows of contracts 12.1 for `auth-session-provider.tsx`.
  - [x] 1.2 Edit `scout-shared-contracts.md` (5, 8.2, 11) as in AC 21 before any code.
- [x] **Task 2: Domain rules** (AC 9, 10, 16, 20)
  - [x] 2.1 `packages/domain/src/scout/scout-list-policy.ts` and its test (every branch, boundaries: exactly 60,000 ms, exactly 600,000 ms, `NaN`, `Infinity`, latitude 90.0001, equal day, priority of the four entry results). Export from `index.ts`; add to `public-api.test.ts`; `pnpm coverage:badge` if coverage moves.
- [x] **Task 3: Documents and pin test** (AC 4, 5)
  - [x] 3.1 `scout-events.graphql`, run codegen, `scout-events.graphql.test.ts` (same item fields as `getEvents`, no `$offset`, no `totalCount`).
- [x] **Task 4: The store and the entry** (AC 6, 7, 8, 17)
  - [x] 4.1 `apps/web/src/lib/state/scout-list-store.ts` (zustand, interface-driven, state and actions of contracts 8.2) with the entry reader (`parseScoutListEntry`, untrusted JSON), writer and remover, and `hashScoutListKey` (`crypto.subtle`, hex). Storage access in `try/catch`; no throw, no log.
  - [x] 4.2 Tests: parse (valid, each invalid shape), write rules (AC 7 matrix), blocked storage, `crypto.subtle` missing, `clear()` empties both, the stored value holds only the section 8.2 fields.
  - [x] 4.3 One line in `discardCache` of `auth-session-provider.tsx` and a provider test.
- [x] **Task 5: The reads** (AC 2 to 5, 14, 22)
  - [x] 5.1 `scout-list-requests.ts`: `readScoutIdBlock({ request, heldIds, now })` and `readScoutCardPage({ request, ids, from, now })` (graphql client, condition built at `now`, `id notIn` only for a block after the first, never `offset`). The one place that builds the two wrappers of contracts 6.3.
  - [x] 5.2 Tests with `msw`: the exact variables of each read; the same `C` shape for every slice; the 2,300-id walk; no `offset`.
- [x] **Task 6: `useScoutList`** (AC 1 to 4, 6 to 16, 18)
  - [x] 6.1 Inputs: session, `useViewerTimezoneState()` (wait for `settled`), `useViewerLocation()` / `useViewerLocationStore`, the handed-in filters and saved locations (`null` = loading). Compute `problems` with `findScoutFilterProblem`, the usable set, the list key, the hash, the viewer day.
  - [x] 6.2 Open, return (`visibilitychange`), `online`; the check procedure of Dev Notes; ID search guard per open/return; replacement with anchor loading; `markReplaceOnReturn`; statuses; `retry()`.
  - [x] 6.3 Tests (Testing Requirements): every AC of sections A to D with `msw`, counted requests, injected clock and fake timers (no sleeping).
- [x] **Task 7: `useScoutListNavigation`** (AC 22) and its tests.
- [x] **Task 8: Privacy test** (AC 18) over a full open, return, replacement and sign-out.
- [x] **Task 9: Legal documents** (AC 19): four files, `lastUpdated`, tests that pin them, `Legal docs:` line in the Completion Notes.
- [x] **Task 10: Verify and record** (AC 1 to 23): the commands of the Verification Plan; the Completion Notes name the deferred items taken and left.

### Review Findings

Code review of the branch diff `origin/master...HEAD` (2026-12-29): Blind Hunter, Edge Case Hunter and Acceptance Auditor. The Acceptance Auditor found all 23 ACs met and the legal documents right (terms need no change; `lastUpdated` is already 2026-12-29 on `master`; `CURRENT_LEGAL_VERSION` not raised). The patch findings are left as action items (owner rule, `decisions/s-C23.md`).

- [x] [Review][Patch] (medium) The first render shows the held cards before the key is known: `shown` is seeded from the store and the cache alone, so after an edit of the filters (or a new day, or a moved position) a return within a minute draws the old list until the hash, the position wait (up to 5 s) and the open check have run [apps/web/src/features/scout/use-scout-list.ts:183] — Fixed: the first render seeds `shown` only through `isHeldScoutListCurrent` (key hash from the tab's hash memo `peekScoutListHash`, viewer day, moved device), so edited filters, a new day or a moved device draw nothing until the check ran.
- [x] [Review][Patch] (low) `run` has no `catch`: a throw in `doCheck` outside `rebuild`'s `try` (`derive`, `resolveTodayISO`, the entry read) is an unhandled rejection and the status stays `loading`; `rebuild` also returns with no status when `readScoutIdBlock` gives `null` or a card read gives `null` in the anchor loop. A read or position refresh that never settles keeps `running.current` true, so later return/online checks are dropped. Catch in `run` and call `fail()`; give a silent return a status [apps/web/src/features/scout/use-scout-list.ts:214] — Fixed: `run` catches a throw and gives the check up after `SCOUT_CHECK_TIMEOUT_MS` (the stuck check is stopped by an epoch bump, so `running` is released); no ID block and an unreadable slice in `rebuild` now end as `ready`/empty and `fail()`.
- [x] [Review][Patch] (low) AC 16 / AC 10: the position refresh (`captureExplicit`) runs before the one-minute early return, so a return or `online` trigger inside the minute can still call the geolocation API. Move the refresh after that rule [apps/web/src/features/scout/use-scout-list.ts:240] — Fixed: a pre-check before the position refresh shows a still-current list checked less than a minute ago without any request or position call.
- [x] [Review][Patch] (low) The position wait ends only if `isScoutPositionWaitOver` is true when the timer fires; if the clock moved back the wait never ends and a device-position filter stays in `waiting`. Re-arm for the remaining time, or end the wait unconditionally [apps/web/src/features/scout/use-scout-list.ts:155] — Fixed: the wait timer ends the wait unconditionally, its delay clamped to `SCOUT_POSITION_WAIT_MS` so a clock moved back cannot stretch it.
- [x] [Review][Patch] (low) `loadScoutPage`: a block that adds no id but says `hasMore: true`, or a whole slice with no card left (ended meanwhile), returns no new card while `hasNextPage` stays true, so an infinite-scroll sentinel already in view does not fire again and the list stalls. Pass `hasMore && added > 0` to `appendIds` and read on to the next slice (bounded) when a slice is empty [apps/web/src/features/scout/use-scout-list-pages.ts:46] — Fixed: `appendIds` stores `hasMore` only if an id was added; `loadScoutPage` passes over empty slices (at most 5) and the page carries `nextFrom`.
- [x] [Review][Patch] (low) `pickAnchor` and `derive` are pure rules kept in `apps/web`; the project rule moves business logic to `packages/domain` with full unit tests (`derive` also asks `findScoutFilterProblem` with a fake position at 0,0). Move them next to the other five rules of `scout-list-policy.ts` [apps/web/src/features/scout/use-scout-list.ts:60] — Fixed: `deriveScoutListInputs`, `pickScoutAnchor` and the new `isHeldScoutListCurrent` are in `packages/domain/src/scout/scout-list-policy.ts` with unit tests (100%).
- [x] [Review][Patch] (low) AC 18: the privacy test signs out with `useScoutListStore.getState().clear()`, not through `discardCache`, so it proves the store but not the provider path end to end (the provider test covers AC 17 only). Drive the sign-out through the provider in that test [apps/web/src/features/scout/use-scout-list.privacy.test.tsx] — Fixed: the privacy test mounts the real `AuthSessionProvider` on the hook's query client and signs out through its `SIGNED_OUT` branch.

Notes (no action): the Completion Notes list 46 failures in the full test run (45 `apps/infrastructure`, 1 web timing test that passes alone); they were not re-run on a clean `master` here, so "pre-existing" is the developer's claim. `scout-events.graphql` has a run of spaces between `locationKeywords` and `types`, copied from `queries.graphql`; harmless.

### Review Findings (round 2)

Code review of the whole story diff `d013491e..HEAD` (2026-12-29, last round: there is no third round): Blind Hunter, Edge Case Hunter and Acceptance Auditor. All 7 round-1 patches were checked in the code and are fixed (first render through `isHeldScoutListCurrent`, `run` with `settleWithin`, the one-minute pre-check before the position refresh, the unconditional wait timer, `nextFrom` and empty-slice passing, the three rules in `packages/domain`, the privacy test through the real provider). The 23 ACs are met in code apart from the points below. The legal documents carry the same three edits in both languages; Terms unchanged, `lastUpdated` 2026-12-29, `CURRENT_LEGAL_VERSION` not raised. No question for the owner: nothing here changes an AC, the scope or the architecture. The patch findings are left as action items (owner rule, `decisions/s-C23.md`). Rules read: this session read `project-context.md`, `frontend-ui.md`, `security.md`, `testing.md`; Blind Hunter and Edge Case Hunter report the same four (Edge Case Hunter read `frontend-ui.md` lines 1-35 and 75-90 only); the Acceptance Auditor read `frontend-ui.md` lines 1-35 only (this session read the rest).

- [ ] [Review][Patch] (medium) An empty list skips the one-minute rule: the pre-check needs `held.ids.length > 0` and the validity test `state.ids.length > 0`, so after a search that finds nothing (`replace` with `ids: []`, nothing stored) every `visibilitychange` or `online` clears the store and sends a full ID search, with no `canCheckScoutList` limit (AC 10: at most once a minute, measured from the last successful check). A user with a narrow filter who switches tabs often sends one search per return. Let an empty list that is still this list (key, day, account) and was checked less than a minute ago show as it is, with no request; the empty result stays off the device (AC 7) [apps/web/src/features/scout/use-scout-list.ts:222-226, 371-373]
- [ ] [Review][Patch] (medium) The swap can show an empty list while later ids have cards: `rebuild` reads only the first slice when there is no anchor (every open, and a return with no anchor: the loop breaks at `anchorId === null`), so if the first 20 ids all dropped out (ended or hidden between search and read) the list is `ready` with no card, no scroll sentinel exists, and the ids after the first slice are never read. Round-1 patch 5 fixed this only in `loadScoutPage`. Pass over empty slices in `rebuild` too (the same bounded rule, or reuse `loadScoutPage`'s loop) and carry `nextFrom` on the seeded page [apps/web/src/features/scout/use-scout-list.ts:296-307, 318]
- [ ] [Review][Patch] (low) AC 19 / `CLAUDE.md` section 8: the Privacy bullet on the device storage lists "the ids, a fingerprint of the filters, the day and a version number", but the stored entry also holds `userId` (the account identifier). Name it in both languages (same sentence in `privacy.en.md` and `privacy.id.md`); `lastUpdated` is already 2026-12-29; a clarification only, so `CURRENT_LEGAL_VERSION` stays [apps/web/content/legal/privacy.en.md, privacy.id.md, section 6; entry shape `apps/web/src/lib/state/scout-list-store.ts:15-26`]
- [ ] [Review][Patch] (low) `canCheckScoutList` computes `now - lastCheckedAt`; with the device clock moved back after a check the value is negative, so the list counts as "checked less than a minute ago" until the clock catches up (hours or days): no check, no replacement. Treat `now < lastCheckedAt` as checkable (a test at the boundary `now = lastCheckedAt - 1`) [packages/domain/src/scout/scout-list-policy.ts:48-51]
- [ ] [Review][Patch] (low) The 30 s give-up (`SCOUT_CHECK_TIMEOUT_MS`) covers a whole `rebuild`: one ID search plus up to 50 sequential slice reads when the anchor is deep (AC 13). On a slow network a deep anchor times out every time, the replacement never swaps in, and with cards on screen no error shows (the old list stays on every return). Give the anchor loading its own bound below the check limit (fall back to `anchorId = null`, the top of the new list) or cap its reads by elapsed time [apps/web/src/features/scout/use-scout-list.ts:296-316, 453]
- [ ] [Review][Patch] (low) AC 8: an unparseable stored value is not removed on open: `readScoutListEntry` returns `null` for it, and only a non-`null` entry that is not `VALID` reaches `removeScoutListEntry()`. The value stays until a later write or remove. The test "treats a stored value that does not parse as no entry" asserts only that one ID search ran. Remove the value when the read finds something that does not parse, and assert the removal [apps/web/src/features/scout/use-scout-list.ts:349-367; apps/web/src/lib/state/scout-list-store.ts:113-119; use-scout-list.test.tsx:271]
- [ ] [Review][Patch] (low) Edited filters while a check is running: `run` returns before its `epoch` bump when `ready` is false (for a moment the hash is unknown, or a new device-position filter starts the 5 s wait), so the old check is not stopped, finishes and draws the old filters' cards as `ready`; and an open queued behind a check that hangs hides the cards (`setShown(false)` in the effect) while the status stays `ready` with `events: []` for up to 30 s (an empty-state flash for 16.10). Bump `epoch` and set `loading` together with `setShown(false)` when `openKey` changes, whatever `ready` says [apps/web/src/features/scout/use-scout-list.ts:441-446, 477-483]
- [ ] [Review][Patch] (low) `doCheck` returns without a status when the position refresh changed which filters take part (`fresh.usable.length !== inputs.usable.length`) and the render that should follow has the same `openKey`: status stays `loading` until the 30 s give-up. Re-queue an open, or end with `error`/`ready` as the other exits do [apps/web/src/features/scout/use-scout-list.ts:263]
- [ ] [Review][Patch] (low) AC 18 test: in the first privacy test `FILTERS` holds a `CURRENT_POSITION` filter, so nothing is ever written to `localStorage` and `getItem(SCOUT_LIST_STORAGE_KEY)` being `null` after the sign-out proves nothing; the second test writes an entry but does not sign out. Make one test write an entry (no device-position filter), sign out through the provider, and assert the storage is empty [apps/web/src/features/scout/use-scout-list.privacy.test.tsx]
- [ ] [Review][Patch] (low) Text that contradicts the code (one finding, every place): (a) AC 13 (story line 44) and "Latest technical information" (line 201) say the future key is warmed with `fetchInfiniteQuery({ pages })`; the code uses `queryClient.setQueryData` (`use-scout-list.ts:324`), admitted only in the "Variances" bullet. (b) Dev Notes procedure step 6 (line 133) says `getNextPageParam = from + 20` and the block read "inside `queryFn`"; the code uses `last.nextFrom ?? lastParam + 20` and the block read plus the empty-slice passing are in `loadScoutPage`; contracts 8.1's pages row does not mention `nextFrom` either. (c) AC 16 and AC 20 list `isScoutPositionWaitOver` as a rule the hook applies; the hook no longer calls it (an exported, tested rule only). (d) AC 10, AC 15 and the procedure do not mention `SCOUT_CHECK_TIMEOUT_MS`, the hash memo (`peekScoutListHash`) or `isHeldScoutListCurrent`; the State Management bullet (line 139) lists no hash memo. (e) "Five pure rules" (AC 20 line 60, Package boundaries line 162, Testing Requirements line 288, Completion Notes line 344, first Change Log entry) while `packages/domain` exports eight (contracts 5 lists eight). (f) Stale counts in the first-round Completion Notes (lines 345-346: "49 hook tests", "3,263+") against the follow-up (3,276 domain tests, 10 more hook tests). Correct every place in one edit

Considered and not raised: the ID block sending every held id in `id notIn` (the design of AD-72 rule 2 and contracts 8.1; the backend limits are not changed by this story); one `festdaily_scout_list` key for all tabs and accounts, and an entry that stays on disk when a session expires with the tab closed (contracts 8.2 and the documents' "removed when you sign out" cover the sign-out path; the entry holds ids and a hash, is dropped at the next open of another account or day); `loadScoutPage` passing over at most 5 empty slices (a bound by design); `setAnchorEventId(null)` at the start of each check (the spec clears the anchor "at the next change"); `retry()` hiding the cards when no check can run (status is `waiting` then); the raw key text standing in for the hash in memory when `crypto.subtle` is missing (decided in the Pre-Coding Approval Gate item 7; never stored or logged); the duplicated item selection in `scout-events.graphql` (pinned by the test, AC 5); a plain SHA-256 fingerprint without a salt (contracts 8.2 names SHA-256). Nothing is deferred, so `deferred-work.md` and `backlog.yaml` are not touched.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md`; `project-rules/frontend-ui.md` (State Management Architecture, the loader rules, "Every sign-in gate", the Discovery pinned list rule as a model, i18n), `security.md` ("Every sign-out empties the browser's query cache": a query that needs a user is `enabled: !!session`), `testing.md` (domain 100% coverage, time in tests, testing trophy); contracts 1, 2, 5, 6.3, 8.1, 8.2, 11, 12.1, 13; spine AD-72 (all rules), AD-73 rules 1, 3, 10, AD-71 rules 3 and 7.
- The Epic 11 and 12 block **is touched only at its edge**: `Query.events` is read, never changed; the event card, schedules, registration and geocoding are not edited. `getScoutEvents` selects the item fields of `getEvents`, so a later change of the card fields in `getEvents` fails the pin test and is carried over on purpose.
- PRD: Section 3.23 (FR161, FR163, FR164 only as they touch the list), 4.25. Spine: AD-72. UX: none (no screen). Decisions: `decisions/s-C23.md` (scope 16.9 only; contracts first; defaults of section 13; only a hand-picked place is stored; an account is not a filter part; the repository is public, fictional fixtures only; `patch` findings of a review: "Leave as action items"; a child never merges; legal documents change here, `CURRENT_LEGAL_VERSION` stays).

### Current code state, what this story changes, what must be preserved

- `apps/web/src/components/providers/auth-session-provider.tsx` (UPDATE, one line): `discardCache(queryClient)` cancels queries, resets the consent gate, clears `useHistoryOrderStore` and `useDiscoveryListStore`, clears the mutation cache and removes unobserved queries; it runs in the `SIGNED_OUT` branch and in `forgetOtherAccount`. **Changes:** `useScoutListStore.getState().clear()` beside the other clears (before `cancelQueries` effects are irrelevant: it is synchronous). **Preserve:** the order, `setDropEpoch`, the PostHog reset in the `SIGNED_OUT` branch only, the rule "never `queryClient.clear()`".
- `apps/web/src/lib/state/viewer-location-store.ts` (READ ONLY): `coordinate`, `capturedAt`, `permissionStatus` (`granted | denied | prompt | unsupported`), `permissionStatusResolved`; memory only by rule ("the position is never written to storage"). `setPermissionStatus('denied')` clears the coordinate.
- `apps/web/src/lib/hooks/useViewerLocation.ts` (READ ONLY): `coordinate`, `permissionStatus`, `captureAmbient()` (returns the cached coordinate; captures silently only when granted), `captureExplicit()` (always `getCurrentPosition`, writes the store; **never prompts when the permission is already granted**). A module-level guard runs the permission query once. Use `captureExplicit` only for the stale-position refresh of AC 16, and only when `permissionStatus === 'granted'`.
- `apps/web/src/lib/state/discovery-list-store.ts` and `features/discovery/use-discovery-events.ts` (READ ONLY, the model): zustand store with interface-driven state and actions, a generation counter for requests that outlive a visit, query keys that carry the viewer, `staleTime: Infinity`, no refetch on focus, reconnect or mount, and an `asEventListItems` compile-time equality helper. Scout stays **a second store** (contracts 12.1): one pins a personal order in memory, the other keeps a catalogue list on the device. Do not import from it.
- `apps/web/src/features/events/use-viewer-timezone.ts` (READ ONLY): `useViewerTimezoneState()` gives `{ timezone, settled }`; wait for `settled` (a first request with the browser zone, repeated with the stored one, would double-send). `resolveTodayISO(now, timezone)` is the viewer day (never `toISOString().slice(0, 10)`).
- `apps/web/src/features/events/queries.graphql` (READ ONLY): `getEvents` has `$limit, $offset, $query, $timezone` and the item fields; the Scout document copies the item selection (a pin test compares).
- `apps/web/src/features/scout/use-scout-filters.ts`, `map-scout-filter.ts` (READ ONLY): `ScoutFilter[]` in `position` order; 16.10 hands them in. Saved locations: `ScoutPlaces['savedLocations']` is a `ReadonlyMap<id, Coordinates>` of the user's **active** saved locations (16.10 builds it from `getMyLocations`).
- `packages/domain/src/scout/` (UPDATE: add `scout-list-policy.ts`; READ the rest): `buildScoutCondition`, `findScoutFilterProblem`, `buildScoutListKey` (never holds the device position; holds the symbolic `time`, so **its key alone does not change across local midnight**: the entry's `day` does), `hasDeviceMoved` (counts the radius of every `CURRENT_POSITION` filter it is given: hand it usable filters only), constants in `config.ts` (`SCOUT_ID_BLOCK_SIZE`, `SCOUT_CARD_PAGE_SIZE`, `SCOUT_CHECK_MIN_INTERVAL_MS`, `SCOUT_POSITION_MAX_AGE_MS`, `SCOUT_MOVE_*`). **Preserve** every existing export and test.
- `Query.events` (READ ONLY, backend): `limit` is capped at 1,000; `id` is in the field map, so `id in` and `id notIn` work (an empty `in` list is `false`, an empty `notIn` list is `true`); the default order is date, start time, id (Story 16.2); `catalogueVersion` is read only when selected, in its own statement before the search, `null` on a failed read.

### Behaviour, written as a procedure (a guide, the ACs rule)

**Inputs settled** = a session, a `settled` timezone, filters and saved locations loaded (not `null`), and the position question answered (AC 16). Until then status `waiting`.

1. `places = { devicePosition: usable ? position : null, savedLocations: only usable points }`. `problems` = `findScoutFilterProblem` per filter id. `condition = buildScoutCondition(...)`. If it is `null`: status `ready`, `events: []`, **no request**, no entry written, any held list cleared from view.
2. `hash = sha256(buildScoutListKey({ filters, places, timezone }))`; `day = resolveTodayISO(now, timezone)`.
3. **Open:** read the entry when the memory store is empty (never at module load: SSR). `evaluateScoutEntry` → anything but `VALID` removes the entry. Memory list valid? (same user, hash, day, not moved). Valid and checked < 1 minute ago: show it, no request. Valid otherwise: **one card read of the first slice** that is also the check (AC 1). Not valid or none: ID search → `replace` → first card read.
4. **Check result:** same version → `markChecked(now)`, draw. Different or `null` version → open: ID search first, draw after (AC 11); return: background search (AC 12, 13). A flag from scrolling (`replaceOnReturn`) at a return skips the card read and goes straight to the search.
5. **Replace:** `replace({ userId, filtersHash, day, catalogueVersion, ids, hasMore, devicePosition, request })` bumps `listVersion`, sets `request = { filters, places, timezone }` (memory only), then writes or removes the entry by AC 7. `lastCheckedAt` is set by the search's success.
6. **Pages:** `useInfiniteQuery` on `['scout', { userId, listVersion }]`, `pageParam` = index into `ids`; `getNextPageParam` = `from + 20` while `< ids.length`, else a **block read** when `hasMore` (inside `queryFn`: it first appends the next ids, then reads their first slice); `staleTime: Infinity`, `retry: false`, no refetch on focus, reconnect or mount (the checks are ours), `enabled` only with a session and a settled list. Cache pages have the shape `{ events: { items } }` so the favorite updates (`patchListCache` in `EventDetailWrapper.tsx`, Story 16.10) need only the prefix `['scout']`.
7. **Statuses:** `waiting` (inputs not settled or position wait), `loading` (a read is running and nothing can be shown), `ready` (cards, or none because nothing matches), `error` (no card to show, a read failed; `retry()`), `offline` (see AC 15). `problems` is always filled (an empty map when there are none).

### State management and async loaders

- **Server State (React Query):** the card pages under `['scout', { userId, listVersion }]`. The **ID search is a plain request**, not a cached query (contracts 8.1).
- **Client Global State (zustand):** `useScoutListStore` (contracts 8.2) holds the ids, version, hash, day, `request`, `lastCheckedAt`, `replaceOnReturn`, `devicePosition`; it is the one reader and writer of `localStorage`. **URL State (nuqs): none** (contracts 8.3: `/scout` has no query parameter; the detail link carries only `fromList=scout`).
- **Loaders:** this story draws nothing. It reports `loading` and `isFetchingNextPage` for **Non-Blocking** loaders: Story 16.10 shows skeletons for the first load and a localized spinner for the next page. A background replacement is **never** a loader (the old cards stay). No Blocking loader exists in this story.
- The hook is not mounted by any page yet: it is proved by hook tests, not by a screen.

### Analytics (AD-5)

**None.** No event name, no payload. AD-73 rule 10 forbids filter content, places, positions and id lists in analytics, logs and URLs (AC 18; a test watches).

### Translations (AD-6)

**No locale key.** No user-facing text is rendered. The error and empty states are texts of Story 16.10, which reads `status` and `problems`. `next-intl` is not imported by the new files.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no database or API mismatch. The generated GraphQL `EventType`/`EventCategory`/`ScoutTimeWindow` enums are TypeScript enums, not the shared unions; 16.9 never reads a filter from GraphQL (16.10 hands in `ScoutFilter` from `useScoutFilters()`, mapped by `map-scout-filter.ts`), so no second mapper is needed. The card read's items are structurally the `getEvents` items (a compile-time `asScoutEventItems` helper in the model of `asEventListItems`: no cast).
- **Impacted fields/contracts:** `EventConnection.catalogueVersion: String` (nullable; `null` = rebuild), `EventConnection.hasMore: Boolean!`, `Query.events(limit, query, timezone)`; the `QueryCondition` DSL values `id in`, `id notIn` (array of uuid strings), `Coordinates` `{ latitude, longitude }` (shared types) versus GraphQL `{ lat, lng }` (not used: the position is inside the `query` JSON as `{ latitude, longitude, radiusKm }`).
- **Required DB migration changes:** **No changes required** (contracts 3: only 16.1 and 16.3 write migrations; a story that thinks it must stops and asks).
- **Required TypeScript type changes:** new `ScoutListEntry` and the store types (web, contracts 8.2), `ScoutEventItem`, `ScoutListPages` (+ `anchorEventId`), `ScoutListStatus`; domain: the types of the five pure functions. `shared-types` is not changed.
- **Backward compatibility and rollout:** the entry has `v: 1`; any other value is "no entry". A later change of the stored shape raises `v`. The web calls only fields that exist since 16.3 (deployed). A browser with an entry written by this story and a later release that changes `EVENT_SEARCH_RULES_VERSION` sees another version and rebuilds (AC 10).
- **Verification checks:** the pin test of the documents, the store parse tests, `pnpm --filter web build` (type-checks the generated file), a second codegen run with no diff.

### Package boundaries

- **Reusable function or mechanism:** the five pure rules go to `packages/domain/src/scout` (portable: no DB, no Node-only module, no React) with **100% coverage**. The `crypto.subtle` hash, `localStorage`, zustand and React Query are browser or `apps/web` things and stay in `apps/web`. No UI component is created, so nothing goes to `packages/ui`.
- **Dependency rules:** react-query, zustand only in `apps/web`; no `zod`, `ajv`, Firebase or Playwright added; no new dependency (`crypto.subtle` is a platform API).
- **Query DSL rule (AD-1, AD-2):** both reads go through the single event query endpoint `Query.events` with the Scout condition (AD-72 rule 1); no new endpoint.
- **Cloud service setup:** none, so `SETUP_WALKTHROUGH.md` is untouched. **Schema changes:** none. The architecture diagram and `docs/infrastructure` need no change (no service, queue, Lambda, scraper, database, host or major library).

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3:** taken from `epic-readiness/epic-16-readiness.md` (`swept: true`, 2026-12-25): G1-2 (API first, web after the deploy: 16.3 is on `master`), G1-6 (a keyword needs a letter or digit, done in 16.4), G3-1 (shared types and tables exist since 16.1). **Lightweight guard:** nothing in this scope was missed by the sweep: no new external service, data entity or infrastructure; the browser storage key is covered by the legal triggers below, not by a prerequisite story.
- **Gate 2 (Freya's lens, run by this session without a nested subagent because the scope holds no UI component, control, popup or reusable hook for the UI package): no split.** The two hooks and the store are one mechanism that cannot be proved apart (the navigation hook reads what the page hook writes); they have no visual surface. **No prerequisite story key was added; `sprint-status.yaml` and `epics.md` got no new entry** apart from this story's own row moving to `ready-for-dev`.
- **Spine question left open (not this story's to answer):** the catalogue version follows data changes, not the passing of time. A list held across midnight is dropped by the entry's `day`; within a day, `notEnded` and the other time rules are re-evaluated by **every card read** (`C` is worked out for now), so a passed event drops out of its slice without a new version. An event that **starts matching** only because time passed (a "This weekend" window that opens on Saturday) enters the list at the next ID search, which a viewer-day change triggers. No spine change is proposed.

### Legal documents (`CLAUDE.md` section 8)

- **Trigger that applies:** a new browser-storage key (`festdaily_scout_list`) holding data derived from a user's filters, and the device position sent on a list read (deferred-work entry for Story 16.9). No page calls the hook until 16.10, but the owner decided on 2026-12-29 that the documents change **here**.
- **Owner's answers (2026-12-29):** all four files change in this pull request; all four get a new `lastUpdated`; **`CURRENT_LEGAL_VERSION` is not raised** (`packages/domain/src/consent/legal-version.ts` is not edited).
- **Privacy (both languages, the same sections, section numbers unchanged):** section 6 "Cookies and storage on your device": add a bullet, in the words "Local storage for your Scout list: the ids of the events that match your filters, a fingerprint of the filters (not the filters themselves), the day and a version number. It holds no filter text and no place, it is removed when you sign out, and it is not kept at all while a filter uses your current location." Section 2 "Your current location": add that the position is also sent to our server, and not saved, when your Scout list is read and a filter uses "my location now". Section 7 "How long": no server-side change (a line is added only if the developer judges the "removed when you sign out / kept for one day at most" text belongs there). Describe only what is built: not the Scout page, not a menu entry, not the bell.
- **Terms (both languages):** no change expected (nothing a user may do changed). The `lastUpdated` of the Terms files still changes, because the owner ordered all four.
- **Tests that pin the text or the date** (for example `apps/web/src/app/[locale]/privacy/page.test.tsx`; grep `lastUpdated` and the Terms page test) are updated.
- Write in the Completion Notes: `Legal docs: updated (owner, 2026-12-29), CURRENT_LEGAL_VERSION not raised`.

### Deferred items this story answers (`deferred-work.md`, the entries that name 16.9)

- **Taken:** `hasDeviceMoved` counts filters `buildScoutCondition` leaves out (AC 9: hand it usable filters); `buildScoutListKey` does not change across local midnight (AC 8: `day` decides); `buildScoutCondition` uses `devicePosition` as given, and `resolvePoint` does not range-check a saved-location point (AC 9: `isUsableCoordinates` on both, a failure is "missing"); the client contract of `catalogueVersion` (AC 10 and contracts 8.2); the catalogue version following data only (Architecture & UX Gate Findings above); the legal re-check (AC 19).
- **Not taken, recorded:** "equivalent filter sets give different keys (duplicates, keyword case)": a different key only causes a rebuild, never a wrong list, so no change to `buildScoutListKey` (the owner of that file is 16.4); `evaluateScoutFilterCap` edges (16.6); the day label versus card row source (`resolveEventSortDay` vs `selectCardDisplaySchedule`): the day label is Story 16.10's, which must pick one source of the row and says so in its story; this story renders no label.

### Previous story intelligence

- **16.8 (done, same epic)** is the closest model for structure and for what its rounds found: a change check must assert **both sides** (an unchanged input sends no request, a changed one sends exactly one); status regions that must exist before their text changes (not relevant here); tests that prove "no request" by sleeping are forbidden (use counted requests, held answers and fake timers); fixtures use fictional names and made-up coordinates only; the owner ordered no further story review for 16.8, the end-of-slice review checks.
- **16.3 (done):** `catalogueVersion` is requested only when selected; `null` on a failed read; `Query.discovery` and the history branch return `null` (never queried here); the 5-minute sweep folds the rows, so the version is a sum string compared only for equality.
- **16.4 (done):** the pure builder and key; reviews raised the device-position and range issues now taken here.
- **15.7 (done, Epic 15):** the Discovery list store and hook are the reference for a pinned list, a generation counter, a frozen visit and `enabled: false` for the detail page; Scout copies the pattern, not the code, and does not import it.
- Test style: Vitest + Testing Library + `msw`; no real clock for an exact value (inject `now`; `vi.useFakeTimers` for the minute and the position wait).

### Git intelligence

At creation the branch is `claude/s-C23` at the decisions commit `0404b6c` on top of `master` (pull requests 565 and 566 merged). Recent work in the same area: the Story 16.8 rounds (`e1044e7`, `52082d4`, `de2bb2c`) and the Story 15.7 hook (`use-discovery-events.ts`). `apps/web/src/generated/graphql.ts` changes in almost every story: on a merge conflict take either side and run codegen. The working tree had one unrelated modified file at creation (`decisions/s-C23.md`, the root session's record): it is not part of this story's commit.

### Latest technical information

No new library or version. React Query 5 (`^5.101.4`): `queryClient.fetchInfiniteQuery({ queryKey, queryFn, initialPageParam, getNextPageParam, pages })` fetches the first `pages` pages into the cache, so the future key can be warmed before `replace` (verify the option set against the installed version before relying on it). `crypto.subtle.digest('SHA-256', …)` exists only in secure contexts: `localhost` and HTTPS count, plain HTTP does not (AC 7 falls back to memory; in memory the key text itself stands in for the hash and is never written or logged). `document.visibilityState` and the `visibilitychange` event are the "return" signal; `window` `online`/`offline` events are the connectivity signal.

### Project Structure Notes

- New (`apps/web`): `src/lib/state/scout-list-store.ts`, `src/features/scout/{scout-events.graphql, use-scout-list.ts, use-scout-list-navigation.ts, scout-list-requests.ts}` with tests. New (`packages/domain`): `src/scout/scout-list-policy.ts` + test.
- Updated: `packages/domain/src/scout/index.ts`, `src/public-api.test.ts`; `apps/web/src/components/providers/auth-session-provider.tsx` (+ its test); `apps/web/src/generated/graphql.ts` (codegen); the four legal files and the tests that pin them; `scout-shared-contracts.md` (5, 8.2, 11); `deferred-work.md` only if the developer finds a new open point.
- Variances recorded at implementation (2026-12-29): (1) a new non-test file `apps/web/src/features/scout/use-scout-list-pages.ts` holds the card-page query both hooks share (`useScoutListPages`, `scoutListQueryKey`, `ScoutListPages`), and a test-support file `scout-list-test-harness.tsx` holds the fake catalogue server of the hook tests; neither is in the File Change Plan. (2) AC 13 says the future key is warmed with `fetchInfiniteQuery({ pages })`; the hook reads the slices itself with plain requests and seeds the future key with `queryClient.setQueryData({ pages, pageParams })` **before** `replace` runs: the same one-render swap, and the page reader of the store need not be parameterised for a list that is not in the store yet. (3) A check on return that finds the same version writes the fresh first slice into page 0 of the cached pages (the "draw" of AC 1), so a card that dropped out leaves at that moment.
- Variances: contracts 8.2 lists no anchor input and no `anchorEventId`; AC 13 adds both (owner answer, 2026-12-29). Contracts 11 gives `packages/domain/src/scout/` to 16.4 with "later stories only add": this story adds one file.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)", "Story 16.9", "Story 16.10"]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 5, 6.3, 8.1, 8.2, 11, 12.1, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-71, AD-72, AD-73]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-2, G1-6, G3-1]
- [Source: PRD `prd.md`, 3.23 (FR161, FR163), 4.25]
- [Source: `_bmad-output/project-context.md`; `project-rules/frontend-ui.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` (entries naming Story 16.9); `16-8-create-and-edit-a-filter.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C23.md` (owner, 2026-12-25 to 2026-12-29); owner answer of 2026-12-29 on the anchor (AskUserQuestion in the create-story session)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/frontend-ui.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-72 (rules 1 to 9), AD-73 (rules 1, 3, 10), AD-71 (rules 3, 7)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 5, 6.3, 8.1, 8.2, 11, 12.1, 13
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no shard needs a change)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `_bmad-output/planning-artifacts/scout-shared-contracts.md` (5, 8.2, 11), first
- `packages/domain/src/scout/scout-list-policy.ts`, `scout-list-policy.test.ts` (new); `index.ts`; `packages/domain/src/public-api.test.ts`; `docs/badges/domain-coverage.json` if coverage moves
- `apps/web/src/features/scout/scout-events.graphql`, `scout-events.graphql.test.ts`, `scout-list-requests.ts`, `use-scout-list.ts`, `use-scout-list-navigation.ts` (each with its test); `apps/web/src/generated/graphql.ts` (codegen)
- `apps/web/src/lib/state/scout-list-store.ts` (+ test)
- `apps/web/src/components/providers/auth-session-provider.tsx` (+ test)
- `apps/web/content/legal/{terms,privacy}.{en,id}.md` and the tests that pin them
- Not touched: `apps/backend`, `packages/database`, `packages/shared-types`, `packages/ui`, `apps/infrastructure`, `ci.yml`, `CURRENT_LEGAL_VERSION`, `docs/infrastructure/*`, `epics.md`, `navigation-hook.ts`, `EventDetailWrapper.tsx`, `EventListView.tsx`, locale files, the Discovery store and hook, existing assertions of any test.

### Rule Mapping

- AD-72 rule 1 and 2 (two reads of `Query.events`, `id notIn`, no offset) -> AC 2 to 5.
- AD-72 rule 4 (local entry, memory only for the device position, blocked storage) -> AC 6, 7, 9.
- AD-72 rule 5 (dropped on account, hash, day, sign-out, move; position older than 10 minutes) -> AC 8, 9, 16, 17.
- AD-72 rules 6 to 8 (when it is checked, pinned while scrolling, no refresh button, failed check keeps state) -> AC 10 to 15.
- AD-73 rule 10 (no content in analytics, logs, URLs) -> AC 6, 18; AD-73 rule 3 (a position still being captured is waited for) -> AC 16.
- AD-71 rule 7 (null version is never a miss) -> AC 10.
- Frontend rules: state management (React Query server state, zustand client state, no URL state) -> State section; "Every sign-out empties the browser's query cache" -> AC 17 and `enabled: !!session`; loaders (non-blocking only, reported not drawn) -> State section; i18n (none needed) -> Translations.
- Persistent rules: pure reusable rules in `packages/domain` with 100% coverage -> AC 20; no DB/Node-coupled code in domain (the hash and storage stay in `apps/web`); no schema change; no locale key; no analytics event; no cloud service.

### Verification Plan

- From the repository root: `pnpm --filter @festgrid/domain test` (100% coverage gate) and `lint`; `pnpm --filter web test`, `lint`, `build`; `pnpm --filter web codegen` leaves no diff on a second run; `node scripts/coverage-badge.mjs --check`.
- Guards that must stay green **unedited**: `public-api.test.ts` (one new entry), the Discovery store and hook tests, `auth-session-provider` tests (new case only), `queries.graphql.test.ts`, the legal page tests (date and text updated on purpose).
- Boundary proof: `git diff --stat origin/master` lists only the files of the File Change Plan.
- Recorded manual check: none needed (no screen); the hook is proved by its tests. A browser run is Story 16.10's end-to-end test.

## Pre-Coding Approval Gate

State: **approved** by delegate: decider, 2026-12-29 (source: `decisions/s-C23.md`, "Keeping the top card in place, 2026-12-29 (owner)"; pipeline commit `aafc578`).

- [x] Scope confirmation: AC 1 to 23 only; domain rules, documents, store, reads, two hooks, the sign-out line, legal documents, contracts. **No** page, no navigation, no entry point, no UI, no API or schema change.
- [x] Architecture and boundary confirmation: pure rules in `packages/domain`; hash, storage, zustand, React Query and hooks in `apps/web`; no `packages/ui` change; both reads through `Query.events`.
- [x] Testing plan confirmation: the tests of "Testing Requirements" (integration with `msw` and counted requests; domain unit tests at 100%).
- [x] Choices that go beyond the epic's wording, each with its source (for the approver):
  1. **Anchor input and `anchorEventId`**, loading card slices from the top down to the anchor before the swap. Source: owner answer, 2026-12-29 (AskUserQuestion), AD-72 rule 6; a contracts 8.2 addition.
  2. **`hasDeviceMoved` receives usable filters only.** Source: the deferred entry of Story 16.4's review ("Story 16.9 decides").
  3. **A position or saved-location point that is not finite or not in range counts as missing.** Source: deferred entries of reviews 1 and 2 of Story 16.4.
  4. **`SCOUT_POSITION_WAIT_MS = 5000`** as "the hook's own time limit" (an untested start value). Source: epic AC ("up to the hook's own time limit").
  5. **A `null` `catalogueVersion` counts as another version; the version kept is the first search's.** Source: deferred entry on the client contract of `catalogueVersion`; AD-71 rule 7.
  6. **A failed check does not stamp `lastCheckedAt`**, so the next trigger retries. Source: AD-72 rule 8 ("the next trigger retries").
  7. **Without `crypto.subtle` the key text itself stands in for the hash in memory** (never written or logged). Source: contracts 8.2 ("otherwise memory only, without an error").
  8. **Five pure rules go to `packages/domain`** (one new file in a folder owned by 16.4). Source: persistent rule on reusable mechanisms; contracts 11 ("later stories only add").
  9. **Legal documents change here, `CURRENT_LEGAL_VERSION` stays 1.** Source: owner, 2026-12-29 (`decisions/s-C23.md`).
  10. **Not taken:** the day label versus card row source (Story 16.10); key equivalence of duplicates and keyword case (rebuild only).
- [x] Explicit human approval state: **approved** (delegate: decider, 2026-12-29)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep found no prerequisite for 16.9; Gate 2 found none (no UI, no split).

## Testing Requirements

- [x] **Integration tests (`apps/web`, Vitest + Testing Library + `msw`; every request counted and its variables recorded):** valid entry opens with exactly one card read and no ID search (AC 1); no entry: one ID search then 20-id card reads with a `C` rebuilt for each read's `now` (AC 2); 2,300-id walk with `id notIn` for later blocks and no `offset` variable anywhere (AC 3); a card read returning fewer cards than ids leaves no placeholder and advances by ids (AC 3, 4); entry dropped for another account, edited saved location (coordinates and radius), a new viewer day (also across midnight in `Asia/Jakarta` and a zone west of UTC), a corrupt value, and a moved device (a long and a short move, with a small-radius **broken** filter that must not count) (AC 8, 9); nothing written for a device-position filter, empty result, null version (AC 7); blocked `Storage` and missing `crypto.subtle` (AC 6, 7); stored value contains only the eight section-8.2 fields and none of the fictional keyword, place, coordinates or ids of other blocks (AC 6).
- [x] **Checks:** at most once a minute with an injected clock (59,999 ms no request, 60,000 ms one); open, `visibilitychange` and `online`; open with another version draws no old card and searches first (AC 11); return with another version searches in the background, keeps the old cards, replaces with the anchor loaded (anchor present, anchor dropped, anchor not in the new list, anchor deep in the list: counted reads, swap in one render) (AC 12, 13); at most one ID search per return when every answer has a new version (AC 12); scrolling through three slices with new versions: zero searches, no card moved, repeated or skipped, flag used at the next return (AC 14); failed check keeps cards and entry and retries on the next trigger; no cards: `error` and `retry()`; offline then `online` resumes (AC 15); a `null` version counts as different.
- [x] **Position:** waits up to the limit then a problem; denied is a problem at once; stale position refreshed only when granted, never prompts when `prompt`; failed refresh keeps the old position; `NaN` and out-of-range positions and saved points are missing and never reach a request (AC 9, 16).
- [x] **`useScoutListNavigation`:** no request on mount; `fetchNextPage` reads the next slice from `request` alone; empty store or other user gives nothing (AC 22).
- [x] **Sign-out:** `discardCache` clears the store and storage, both for the `SIGNED_OUT` branch and a different account (AC 17).
- [x] **Privacy:** spies on analytics, `console`, `history` and `location` during open, return, replacement and sign-out: nothing holds a fictional keyword, coordinate or id (AC 18).
- [x] **Unit tests, `packages/domain` (100% lines, statements, functions, branches):** the five pure rules, including boundaries and the priority order of the entry result (AC 20).
- [x] **Document pin:** `getScoutEvents` selects the item fields of `getEvents`; no `$offset`, no `totalCount` (AC 5).
- [x] **Legal:** the tests that pin the documents' date or text pass with the new files (AC 19).
- [x] **E2E (Playwright):** none for this story: no page exists. The golden path (open from a stored entry, create a filter, see its event, open it, go back) is the end-to-end test of Story 16.10. The unhappy paths (failed check, offline, blocked storage, another version) are the integration tests above.
- [x] **Time in tests:** no real clock for an exact value; fake timers and an injected `now`; no "no request" proof by sleeping (held answers and counted calls).
- [x] The pull request does not lower the overall coverage (domain gate enforced; `node scripts/coverage-badge.mjs --check`).

## Deliverables Checklist

- [x] Contracts 5, 8.2, 11 updated first
- [x] `scout-list-policy.ts` with a 100% test, exported and in the public API test
- [x] `scout-events.graphql`, codegen, the pin test
- [x] `scout-list-store.ts` (state, actions, entry reader and writer, hash) with tests
- [x] `scout-list-requests.ts`, `useScoutList`, `useScoutListNavigation` with tests
- [x] The sign-out line in `auth-session-provider.tsx` and its test
- [x] Privacy test (AC 18)
- [x] The four legal documents, four `lastUpdated`, `CURRENT_LEGAL_VERSION` untouched, the tests that pin them
- [x] Completion Notes: deferred items taken and left, `Legal docs:` line

## Out of Scope

- The Scout page, its rows, empty states, error text, day headings, the `h2` groups, the card-mapping function and its end-of-list label, the favorite update of `['scout']` in `EventDetailWrapper.tsx`, the `fromList=scout` branch of `navigation-hook.ts`, the add-filter button and the popup wiring: **Story 16.10** (slice C24).
- Keeping the anchor card at the same **screen** position (browser scroll anchoring, `overflow-anchor`, the card's `data-` hook): the page of 16.10. 16.9 supplies the cards and `anchorEventId`.
- The day label versus card row source (`resolveEventSortDay` vs `selectCardDisplaySchedule`): 16.10.
- The bell, notifications, `scout_filter_notification`: 16.11. Navigation, the menu entry, the Feed gate: 16.12.
- Any API, database, infrastructure or `CURRENT_LEGAL_VERSION` change. Any change to `buildScoutListKey` (equivalent filter sets), `evaluateScoutFilterCap` (16.6) or the spine.
- Sending a Scout list read to analytics, a refresh button, pull-to-refresh, polling (AD-72 rule 8 forbids them).

## Definition of Done

- [x] AC satisfaction (AC 1 to 23)
- [x] Required tests passing (domain with its 100% gate, `apps/web` integration tests)
- [x] Lint and type checks passing for touched packages (`packages/domain`, `apps/web`; `pnpm --filter web build`)
- [x] Accessibility: **not applicable**: the story touches no navbar, event list or event detail and adds no control or popup (the three suites under `packages/ui/src/a11y/` get no case)
- [x] `Legal docs: updated (owner, 2026-12-29), CURRENT_LEGAL_VERSION not raised` written in the Completion Notes

## Completion Status

- [x] Implemented; all tasks done; the Verification Plan commands were run and exit clean (see Completion Notes). Status: `review`.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), create-story session of batch `s-C23`.

### Debug Log References

- Hook tests first failed because React Query tells React about a finished page on a zero-delay timer (one macrotask is flushed after `fetchNextPage`, nothing is slept) and because `@testing-library/react` does not clean up without globals (a hook left mounted kept answering the next test's `visibilitychange`): both fixed in the tests (`more()` helper, `cleanup()` in `afterEach`), not in the hook.
- `pnpm --filter web codegen` run twice: the second run leaves `apps/web/src/generated/graphql.ts` byte-identical.
- `npx tsc --noEmit -p apps/web` reports errors in files this story did not touch (`e2e/*`, `src/a11y/*`, `feed-content.test.tsx`, `post-events-content.test.tsx`); none in the new files. They are pre-existing and out of scope; `pnpm build` and `pnpm lint` are clean.

### Completion Notes List

- **Implemented (all 23 ACs):** domain rules (`scout-list-policy.ts`: `isUsableCoordinates`, `evaluateScoutEntry`, `canCheckScoutList`, `shouldRefreshDevicePosition`, `isScoutPositionWaitOver`, 100% coverage, exported and in `public-api.test.ts`); documents `getScoutEventIds` / `getScoutEvents` with the pin test; `scout-list-store.ts` (zustand store, entry reader / writer / remover, `hashScoutListKey`); `scout-list-requests.ts` (the one place that builds `id notIn` / `id in` around `C`, never an `offset`); `useScoutList` (open, return, `online`, the one-minute rule, background replacement with the anchor, pinned list while scrolling, waiting for the position, statuses, `retry()`); `useScoutListNavigation`; the one line in `discardCache`; contracts 5, 8.2 and 11 edited first.
- **Test counts:** domain 3,263+ tests, `scout-list-policy.ts` 100% (`node scripts/coverage-badge.mjs --check`: current); web: 35 store tests, 10 request tests, 4 document pins, 49 hook tests (A to D, including the new-day replacement on return), 3 navigation tests, 2 privacy tests, 3 provider sign-out tests. Every "no request" is proved by counting `graphqlClient.request` calls, the "one render" swap by the recorded renders, time by an injected `Date` (`vi.useFakeTimers({ toFake: ['Date'] })`).
- **Verification Plan commands run:** `pnpm --filter @festgrid/domain test` (3,263+ tests, 100% gate, passes) and `lint`; web `lint` and `build` through `run-check.ts --kind lint|build` (unfiltered, run fresh right before `review`): both exit 0; `run-check.ts --kind test` (full, unfiltered): `domain`, `web` (except one test, below), `ui`, `backend` pass; `pnpm --filter web codegen` twice with no diff; `node scripts/coverage-badge.mjs --check` current; `python3 scripts/sprint-status-comment-check.py` clean. **Not clean, flagged to the owner, not caused by this story:** (1) the full run listed 46 failures: 45 in `apps/infrastructure` (a package this story does not touch; run alone, `pnpm --filter infrastructure test` gives 72 of 74 passing, the two failures being "provisions correct resources" and "the job engine wiring (Story 10.1a)", with `Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, ...` and a Lambda template mismatch: an environment of this sandbox, not code of this story); (2) one web test, `home-content.discovery.test.tsx` "Segarkan while a refresh runs says so through the toast" (12.6 s under the full parallel load), passes when run alone. The infrastructure tests were not run on a clean `master` to prove they fail there too.
- **Wait for the device position (AC 16), corrected in the follow-up round:** the end of the 5-second wait (`SCOUT_POSITION_WAIT_MS`, a start value) is now tested in the hook through its captured timer (also with the clock moved back); the hook's timer ends the wait unconditionally. `isScoutPositionWaitOver` stays exported and tested in the domain (AC 20 lists it) but the hook no longer calls it.
- **Legal docs: updated (owner, 2026-12-29), CURRENT_LEGAL_VERSION not raised.** Privacy (both languages): section 2 "Your current location" (the position is also sent, not saved, when the Scout list is read), section 6 (the new local-storage bullet for `festdaily_scout_list`), section 7 (one line on how the list is replaced, dropped and removed). Terms: no text change. `lastUpdated` is 2026-12-29 in all four files; that is already the date of this change (another change set it earlier the same day), so no file needed a new value.
- **Deferred items (`deferred-work.md`) taken:** `hasDeviceMoved` counts filters `buildScoutCondition` leaves out (the hook hands it usable filters only); `buildScoutListKey` does not change across local midnight (the entry's `day` decides); a device position or saved-location point is not range-checked (`isUsableCoordinates` on both, a failure is "missing"); the client contract of `catalogueVersion` (`null` = rebuild, first search's version only; contracts 8.2); the catalogue version following data only (Architecture & UX Gate Findings); the legal re-check (AC 19). **Left, recorded in Dev Notes:** key equivalence of duplicates and keyword case; `evaluateScoutFilterCap` edges (16.6); the day label versus card row source (Story 16.10).
- **Behaviour worth knowing for the reviewer and for 16.10:** the page query is created with `enabled: false` in `useScoutList` (it seeds its own cache, so mounting never double-sends); `useScoutListNavigation(true)` may read page 0 itself when the store has a list but the cache lost it. A background replacement on return keeps the old memory list until the swap (a valid-list check failing for another day or a moved device removes only the stored entry); on open the old list is cleared first. A later ID block or card read with another version only flags `replaceOnReturn`.
- **Patch-style review findings policy:** a code review's `patch` findings are answered "Leave as action items" (owner, 2026-12-04); the 7 of the review of 2026-12-29 were done in the one follow-up round (below).

### Follow-up round (2026-12-29): 7 review patches, all fixed

- ✅ Resolved review finding [medium]: first render drew a held list before the key was known. ✅ [low] `run` without a catch, silent returns, a check that never settles. ✅ [low] position refresh before the one-minute rule. ✅ [low] position wait never ending with a clock moved back. ✅ [low] `loadScoutPage` stall. ✅ [low] `pickAnchor`/`derive` in `apps/web`. ✅ [low] privacy test signed out through the store.
- **Same cause, other places fixed:** (1) the first-render rule and the check's validity test were two copies of "account, filters, day, device moved"; both now call `isHeldScoutListCurrent` (the check's step 2 used the old inline copy). (2) Every other exit of `doCheck`/`rebuild` that returned with no status was reviewed: the `null` ID block and the `null` first slice (in `rebuild`) now end as `ready`/empty and `fail()`. (3) `appendIds` is the one place that owns "no id added means no more", so `useScoutListNavigation` (same pages) gets it too. (4) The hash memo is emptied in `clear()` (a key text holds places), so sign-out and an account switch leave no key text behind. (5) `getNextPageParam` uses `nextFrom`, so the navigation hook walks the same pages.
- **Tests that fail without the fix (checked by running them against the code of the review):** 10 new hook tests in `use-scout-list.test.tsx` section F (edited filters, new day, moved device on the first render; a throw outside the search; a `null` ID block; a card read that never answers, with and without a card shown; a stale position inside the minute; the clock-back wait; a slice with no card left), the store tests for `appendIds` and the hash memo, and 13 domain tests for the three moved or new rules. The privacy test now fails if the `useScoutListStore.getState().clear()` line of `discardCache` is removed (checked).
- **Verification (run fresh, unfiltered):** `pnpm --filter @festgrid/domain test` 3,276 pass, 100% gate, `coverage-badge.mjs --check` current; web scout, store and provider tests 347+ pass; `run-check.ts --kind test`: the same 46 failures as in the first round (45 `apps/infrastructure`, environment of this sandbox; 1 web load-timing test "Segarkan"), none in Scout code; `--kind lint` and `--kind build` exit 0; `sprint-status-comment-check.py` clean.
- **Legal docs: no change** in this round (no new data, vendor, storage key or retention; the hash memo is memory only).

### File List

- `_bmad-output/planning-artifacts/scout-shared-contracts.md` (modified: 5, 8.2, 11)
- `_bmad-output/implementation-artifacts/16-9-keep-the-list-on-the-device-and-re-check-it.md` (this story file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (modified: status row)
- `packages/domain/src/scout/scout-list-policy.ts` (new; follow-up: + `deriveScoutListInputs`, `pickScoutAnchor`, `isHeldScoutListCurrent`), `scout-list-policy.test.ts` (new), `index.ts` (modified)
- `packages/domain/src/public-api.test.ts` (modified: one new entry; follow-up: three more)
- `apps/web/src/features/scout/scout-events.graphql` (new), `scout-events.graphql.test.ts` (new)
- `apps/web/src/features/scout/scout-list-requests.ts` (new), `scout-list-requests.test.ts` (new)
- `apps/web/src/features/scout/use-scout-list.ts` (new), `use-scout-list.test.tsx` (new; follow-up: section F), `use-scout-list.privacy.test.tsx` (new; follow-up: sign-out through the real provider)
- `apps/web/src/features/scout/use-scout-list-pages.ts` (new; follow-up: empty slices passed over, `nextFrom`)
- `apps/web/src/features/scout/use-scout-list-navigation.ts` (new), `use-scout-list-navigation.test.tsx` (new)
- `apps/web/src/features/scout/scout-list-test-harness.tsx` (new, test support)
- `apps/web/src/lib/state/scout-list-store.ts` (new; follow-up: hash memo, `appendIds`), `scout-list-store.test.ts` (new)
- `apps/web/src/components/providers/auth-session-provider.tsx` (modified: one import, one line), `auth-session-provider.signout.test.tsx` (modified: new cases only)
- `apps/web/src/generated/graphql.ts` (codegen)
- `apps/web/content/legal/privacy.en.md`, `privacy.id.md` (modified); `terms.en.md`, `terms.id.md` (unchanged: `lastUpdated` already 2026-12-29)

## Change Log

- 2026-12-29: Story 16.9 implemented. Contracts first (5, 8.2, 11), then the five domain rules, the two documents with their pin test, the Scout list store and its entry on the device, the two reads, `useScoutList` and `useScoutListNavigation`, the sign-out line, the privacy test and the Privacy Policy text in both languages. Status `ready-for-dev` to `in-progress` to `review`.
- 2026-12-29: Addressed code review findings - 7 items resolved (follow-up round). Pure rules moved to the domain, first render checked against key, day and device, failed or stuck checks end with a status, the position refresh waits for the one-minute rule, the position wait always ends, empty slices are passed over. Contracts 5 and 8.2 updated. Status `in-progress` to `review`.
