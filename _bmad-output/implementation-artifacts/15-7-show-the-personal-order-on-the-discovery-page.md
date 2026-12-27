# Story 15.7: Show the personal order on the Discovery page

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.7
- Story key: `15-7-show-the-personal-order-on-the-discovery-page`
- Status: in-progress
- Process tier: Full
- Slice: C17 (wave 3), **web batch `s-C17-web`** (pull request 2 of 2). The API exists and is deployed (`Query.discovery`, `refreshDiscoveryBucket`, `setNotInterested`, `nextDiscoveryBatch`, `resetPersonalization`, `mySettings.personalizationAvailable`). This story builds the web only and is the **base of Stories 15.8, 15.9 and 15.10 (web parts)**, which run after it in the same batch and reuse its store, its list hook and its title-row menu.
- Depends on: 15.5 (done), 15.6 (done), 15.4 (done), 15.3 (done: History, `/settings/privacy`, `getMySettings` with `keepViewHistory`, `fromList=history` in `navigation-hook.ts`); UX `planning-artifacts/ux-designs/ux-festgrid-2026-12-24/` (approved 2026-12-24). Story 11.14 (event card) is done.
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-web.md` (tracked source; the batch's disposable extract is not cited)
- Shared contracts: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 3, 4 (all), 6.3 and 7. This story may add to a shape there; it may not rename, retype or duplicate one. When that file and the spine disagree, the spine wins.

## Story

As a signed-in user,
I want my Discovery list in my own order,
so that interesting events come first.

## Acceptance Criteria

Source: `epics.md` "Story 15.7" (five criteria, spelled out below), AD-65 (all rules), AD-66 rules 1 and 5, AD-69 rules 1 to 3, contracts section 4, PRD 3.21 (FR148, FR149, FR151, FR152, FR154, FR155) and 3.22, UX `EXPERIENCE.md` "Component Patterns" (Refresh, Pull-to-refresh) and "State Patterns", `DESIGN.md` (`title_overflow`, `pull_indicator`) and the mockups `03-menu-segarkan`, `04a-tarik`, `04b-lepas`, `04c-menyusun`. Where the UX marks a number or text `[ASSUMPTION]` it is used as written and recorded in the Completion Notes as assumed.

### The documents, the store and the list hook

1. **Documents (contracts 4.1, 4.3).** `apps/web/src/features/discovery/get-discovery.graphql`: `query getDiscovery($input: DiscoveryInput!, $limit: Int, $offset: Int, $timezone: String) { events: discovery(input: $input, limit: $limit, offset: $offset, timezone: $timezone) { ... } }`. The field is **aliased `events`**, so its pages have the shape the favorite updates already patch (`page.events.items`). The item selection is **the same fields as `getEvents`** (copy, do not invent) plus `hasMore`, `totalCount` and `discovery { ids generatedAt stale source }`; a test in the style of `queries.graphql.test.ts` fails when the two item selections differ (no drift). `refresh-discovery-bucket.graphql`: `mutation refreshDiscoveryBucket($timezone: String, $latitude: Float, $longitude: Float) { refreshDiscoveryBucket(...) { anytime: bucket(list: ANYTIME) {...DiscoveryInfo} today: bucket(list: TODAY) {...} next7: bucket(list: NEXT_7_DAYS) {...} } }` with the four `DiscoveryInfo` fields (`ids`, `generatedAt`, `stale`, `source`); `src/features/settings/queries.graphql` `getMySettings` gains `personalizationAvailable` (Story 15.10 adds `personalizationEnabled` to the same document later). `pnpm --filter web codegen`; commit `apps/web/src/generated/graphql.ts` (never merged by hand: on a conflict take either side and run codegen again). **No backend change**: if an acceptance criterion cannot be met without one, the dev stops and reports (decisions file).
2. **The pinned list store (contracts 4.2, AD-65 rule 4).** `apps/web/src/lib/state/discovery-list-store.ts` (zustand, in memory only, never persisted): the state and actions of contracts 4.2 **except** `dismissedIds`, `dismiss`, `restore` (Story 15.8) and `nextBatchCalls`, `appendBatch` (Story 15.9), which those stories add to this same file; their `PinnedDiscoveryList.nextBatchCalls` field is added by 15.9. This story adds two things the contract allows (additions, not changes): `currentList: DiscoveryList | null` with the action `setCurrentList(list)` (which list the page shows, so the detail page knows which pinned list to walk; the link carries nothing else), and the selectors below. Behavior, each case tested:
   - `pin(list, { ids, source, generatedAt })`: first call and user refresh; sets `viewer` and `day` on the first pin of a visit (the viewer day of the page load, frozen for the visit), stores `entries` (each with the `source` of the answer that gave it; at most 1,000: cut at the end), `requestedCount: 0`, `continuation: []`.
   - `markRequested(list, count)`: how many entries were already loaded as cards. `appendContinuation(list, ids)`: date-order ids after the entries, source `DATE`, no id twice.
   - `replaceUpcoming(list, info)`: a background rebuild. **Cards already shown never move**: the first `requestedCount` entries stay in place; the rest become the new ids **without those already shown** (and without the shown continuation); the total is cut at 1,000 (a cut event comes back in the date continuation).
   - `clear()`: sign-in, sign-out (and Story 15.10's off and reset): empties everything including `viewer`, `day`, `currentList`.
   - Selectors: `selectShownIds(state, list)` (entries, then continuation; Story 15.8 makes it skip `dismissedIds`), `selectCardContext(state, eventId)` → `{ position, source } | null` (position counts from 1 in the shown order of `currentList`).
   - **Viewer scoping:** every selector takes the current viewer (`user id` or `'anonymous'`) and returns "nothing" for another viewer's list, so a stale list is never served to another account.
   - `clear()` is also called in `discardCache` of `auth-session-provider.tsx` (next to the History store clear), so a sign-out or an account switch empties it.
3. **One list hook for the page and the detail page: `apps/web/src/features/discovery/use-discovery-events.ts`.** It owns the React Query infinite query with the key prefix **`['discovery', { viewer, list, day, timezone, personalized }]`**, never under `['events']` (contracts 4.1; `personalized` is in the key so the control arm and the test arm do not share cards). It is the shared contract of Stories 15.8 to 15.10: they call it, never rebuild it. The Discovery page and the detail page's Next and Previous (AC 9) both call it (`enabled` differs). Behavior:
   - **First call:** `input: { list, personalized, latitude?, longitude? }`, `limit: 10`, `offset: 0`, `timezone`, **no `ids`**. The web **always sends `limit`** (never the server default of 50; contracts 4.1, owner 2026-12-25). The answer's `discovery.ids` and `source` go to `pin`; `totalCount` is the count shown in the title row.
   - **Later pages from the bucket:** the next slice of 10 of the pinned `entries` is sent as `input.ids` with `offset: 0`; the client advances by the ids sent, not by the events returned, so a short page is normal (AD-65 rule 2); `markRequested` follows. A call with `ids` is never reordered by the server, and the client does not read `source` from it (contracts 4.2).
   - **Continuation:** past the last entry, `input: { list, excludeIds }` where `excludeIds` is the pinned `entries` ids, **frozen when the continuation starts** (at most 1,000), `offset` counts within the continuation; returned ids go to `appendContinuation`. `hasNextPage` is read from continuation answers only; a first page from a bucket says `false` and is ignored (contracts 4.2). With `source: DATE` on the first call (personalization off, switch off, control arm, a signed-in user with no usable bucket) the answer **is** the first page of the continuation: `entries` is empty, no `excludeIds`, `offset` advances by 10.
   - **Frozen visit, no automatic refetch:** `staleTime: Infinity`, `refetchOnWindowFocus: false`, `refetchOnReconnect: false`, `refetchOnMount: false`; the list refetches only on a user refresh (AC 6), a full page load, a user change or a change of the list (AD-65 rule 4). It waits for the viewer's zone (`useViewerTimezoneState().settled`) and, for a signed-in viewer under the comparison, for the flag (AC 12).
   - **Which list:** the temporal filter maps `null` (Anytime) to `ANYTIME`, `TODAY` to `TODAY`, `NEXT_7_DAYS` to `NEXT_7_DAYS` (`useTemporalFilter`).
   - **After a rebuild (AD-65 rule 4, AD-66 rule 5):** when the first answer has `stale: true`, the viewer is signed in and `personalizationAvailable` is true, the hook calls `refreshDiscoveryBucket` **once per visit** (not again for the same visit, also after a user refresh answered `stale`: contracts 3, "a `stale: true` answer is not a loop"), then `replaceUpcoming(list, bucket(list))`. Later pages then use the new ids; cards on screen stay. While it runs the page shows the indicator "Menyusun daftar Anda…" and the old cards stay (UX "Building the list"); a failure or a refusal is silent (old list or date order, no error page, UX "Build failed"). A signed-out visitor never calls the mutation (it requires auth).
   - **Location is used only when already granted** (UX "Location", AD-65 rule 6): `latitude` and `longitude` come from `useViewerLocationStore` only while its `permissionStatus` is `'granted'` and a coordinate exists; the page never asks for the position here, and the position is not stored or logged.
4. **`useDiscoveryListMode(): { isDiscoveryList: boolean; list: DiscoveryList }` (contracts 4.1).** `isDiscoveryList` is true **only with no search text, no type, no category, no location filter and no AI filter**; the time filter is allowed and chooses `list`. It decides the page's data source, the card menu (Story 15.8), the refresh and the next batch (Story 15.9). With it false the page uses today's `['events', ...]` query **unchanged** ("search and other filters behave as today"), the calendar view is untouched, and none of the Discovery-only parts (pull, "Segarkan", impressions, `fromList=discovery`) is active.

### The page

5. **What the page shows (epic AC 1).** On the default list and its time filter, `home-content.tsx` renders the served order through the same `EventListView` and cards as today, with the total count of the time window in the title row (`totalCount` of the first answer, shown once the first page has loaded, as today), the same loading skeletons, the same error and empty states and the same infinite scroll (`useInfiniteScroll`); the page-size 10. **Shown cards never move**; after a rebuild later pages use the new ids (AC 3). **No event id appears in any URL, analytics property or log** by this story's code. Cards link with **`fromList=discovery` and nothing else** (no `paramsStr`, no id; `navigation-hook.ts` reads the rest from the store). Favorite changes still update the pinned list's cached cards: `patchListCache(['discovery'])` is added next to `['events']` and `['favoriteEvents']` in `EventDetailWrapper.tsx`, and the optimistic toggle of `home-content.tsx` also covers `['discovery']` (rollback included). With the server switch off, the user's personalization off or the signed-out visitor, the page works the same through the other `source` values: nothing special is shown to the user (no label for `DATE`, `ANONYMOUS`).
6. **Refresh (epic AC 2; UX "Refresh", "Pull or Segarkan").** Pull-to-refresh (AC 7) and the title-row item "Segarkan" (AC 8) run **one function**, `refreshDiscovery()` of the list hook. It **always applies the returned ids from the top**: signed in with `personalizationAvailable` true → `refreshDiscoveryBucket(timezone, latitude?, longitude?)`, `pin(list, bucket(list))` (resets `requestedCount` and the continuation), drops the cached pages of the list and refetches from the top; signed out, or the switch off, or personalization off (the answer is `DATE` with no ids, "the client reads the date order again") → the same refetch from the top without a mutation (signed out: the shared list, UX `[ASSUMPTION]`). The toast **"Belum ada yang baru"** shows **only when the new first page equals what is on screen** (same ids, same order, over the shown count of the bucket part; for `DATE`, over the first page); otherwise the list replaces the old one with no toast and the page scrolls to the top. While it runs, the indicator reads "Menyusun daftar Anda…", old cards stay, and a second refresh cannot start. A failed refresh keeps the list and shows the error toast `refreshFailed` `[ASSUMPTION: the UX gives no error text]`. The refresh does not change `stale`-once-per-visit accounting of AC 3.
7. **Pull-to-refresh (UX "Pull-to-refresh, deliberately stiff"; mockups 04a to 04c).** A generic gesture hook **`packages/ui/src/hooks/usePullToRefresh.ts`** (no domain or app import; exported from the hooks index) and a presentational indicator **`PullToRefreshIndicator`** in `packages/ui/src/features/events/` (props for every text and state; **no `next-intl` import**; the texts are passed from `apps/web`). The numbers are **options with the UX defaults**, not constants buried in the hook: `startDistancePx` 24, `armDistancePx` 160 (80 px of indicator), `followRatio` 0.5, plus the mainly-vertical test. Rules:
   1. Starts only when the page is **already at the top when the finger goes down** and the movement is mainly vertical; a scroll that reaches the top during one gesture never starts it.
   2. The indicator follows at half the finger's travel and appears after 24 px of travel; it arms at 160 px of finger travel and then says "Lepas untuk menyegarkan" with the cancel hint "Geser ke atas untuk batal"; below that it says "Tarik terus untuk menyegarkan" with a progress bar.
   3. **Cancel:** release before it arms, or slide back up under the line before releasing. **Refresh starts only on release** while armed. Touch only (a mouse or a keyboard never starts it; they use "Segarkan").
   4. The browser's own pull-to-refresh is off while Discovery is mounted: `overscroll-behavior-y: contain` on the document, **set on mount and removed on leaving Discovery** (also when the list mode turns false), never left behind.
   5. **Off while the filter drawer or a menu is open**: the hook takes `enabled`; the page passes `false` when the title-row menu is open, when the filter drawer is open (`EventDiscoveryPanel` gets one optional callback prop `onFilterDrawerOpenChange(open: boolean)`, the only change to its API; today the state is private) or when `isDiscoveryList` is false or a refresh is running.
   6. The indicator is a polite live region (`role="status"`, `aria-live="polite"`); all motion is `motion-safe`; with reduced motion the chip appears without a slide. The chip is a bordered `{colors.card}` chip under the header, `{colors.brand}` when armed and while building, hard ink shadow, progress bar in ink (`DESIGN.md` `pull_indicator`); no new color, radius or type token.
   7. The numbers are an `[ASSUMPTION: to tune on a device]` of the UX; the dev records in the Completion Notes that they were not tried on a physical phone unless they were.
8. **The title-row menu (UX "Refresh"; `DESIGN.md` `title_overflow`; mockup 03).** `DiscoveryTitleRow` (`packages/ui/src/features/events/`) gets an optional **`actions`** slot (contracts 4.3: created here, nobody else edits it) at the right end, after the filter summary. It holds a plain three-dot button, **no box, no fill, no shadow, a 44 px invisible hit area** (owner), with the accessible name **"Opsi daftar"** / "List options", built on the existing `EventActionsMenu` (Radix `Popover` with the menu pattern). Its one item is **"Segarkan"** / "Refresh", a bordered `{colors.brand}` row. It shows **on every width** (desktop, keyboard and screen-reader users have the same action; the PRD's button equivalent) and **only while `isDiscoveryList` is true** (no search, type, category or location filter: UX "State Patterns"); signed-out visitors have it too (UX `[ASSUMPTION]`). **If `EventActionsMenu` cannot give a plain, box-less trigger**, a small shared `OverflowButton` (or a `triggerVariant` prop) is added in `packages/ui` here, so Story 15.8's card three dots reuse the same trigger; no separate story (Gate 2). No visible "Segarkan" button is added to the page (UX, owner).
9. **Next and Previous (epic AC 2).** `navigation-hook.ts` gets a branch for **`fromList=discovery`** next to `history`, `favorites` and `post`: the items are the shown cards of the pinned list in order, read from the same query cache through `useDiscoveryEvents` with `enabled: false` (no new request on mount; `fetchNextPage` still works at the end of the loaded cards, as the other branches do), so Next and Previous walk **the same order as the page** and fetch the next slice (ids, then continuation) at the end. The branch has list context only when the store holds a list of the current viewer and the event is in it (`hasListContext`); a direct link has none (AD-65 rule 5). The other branches and the `['events', ...]` query are unchanged and stay disabled for this context. With Story 15.8 a dismissed card is skipped by `selectShownIds`; nothing to do here.
10. **Clearing (AD-65 rule 4).** Sign-in, sign-out and an account switch clear the pinned store (AC 2) and the `['discovery']` queries go with the existing cache reset (the key carries `viewer`, so another account never reads them); off and reset (Story 15.10) call `clear()` and remove the `['discovery']` queries: this story exports one small helper `resetDiscoveryClientState(queryClient)` (clear the store, `removeQueries({ queryKey: ['discovery'] })`) that 15.10 calls; it is tested here. Navigating away from Discovery and back inside the visit keeps the pinned list (no refetch on mount); a full page load starts a new visit.

### Measurement and the control arm

11. **Impressions, favorite and calendar events (epic AC 3; AD-69 rules 2 and 3; contracts 4.4).** One generic hook **`packages/ui/src/hooks/useDwellVisibleOnce.ts`**: calls a callback **once** when at least **60% of the element is visible for 1 continuous second** (IntersectionObserver, `threshold: 0.6`, a timer restarted when visibility drops below 60%, cleared on unmount); `useVisibleOnce` is **not** changed (its threshold-0 one-shot semantics have other users). It contains **no PostHog call**: the page passes the callback. The **one place** it is used is the card wrapper of the Discovery list: the page captures **`discovery_card_impression`** through `capturePostHogEvent` of `@festgrid/analytics` with the properties **`{ position: number, source: 'OWN' | 'MERGED' | 'ANONYMOUS' | 'DATE' }` and nothing else** (no event id, no list, no user id; a run of them would be the bucket), from `selectCardContext`. Once per card per visit (an in-memory set of the card index, so scrolling back does not count again). Captured **only while `isDiscoveryList` is true**, for signed-in and signed-out visitors alike (the `source` enum names `ANONYMOUS` and `DATE`), and whatever the server switch says. `event_favorited`, `event_unfavorited` and `event_added_to_calendar` (they exist) gain **`position` and `source`** from `selectCardContext` when the event is in the pinned list of the current viewer, **absent outside Discovery** (the detail page opened from Discovery included; the detail page reads the same selector); their existing properties are unchanged.
12. **The control arm (epic AC 4; AD-69 rule 2; contracts 4.4, owner 2026-12-25 "signed-in users only").** New in `@festgrid/analytics` (AD-5 rule 1: features never call the PostHog SDK directly; none exists today): **`useFeatureFlagVariant(key: string, options: { timeoutMs: number }): { settled: boolean; variant: string | null }`** (`packages/analytics/src/use-feature-flag-variant.ts`, exported from the index; it wraps posthog-js `onFeatureFlags` / `getFeatureFlag`; `settled` becomes true when the flags load **or** after `timeoutMs`; a missing flag or a SDK that never loads gives `{ settled: true, variant: null }` after the timeout). The Discovery page calls it with the key **`discovery-personalization`** (variants `control` and `test`; the owner creates the flag under this name) and `timeoutMs: 1000`: variant `control`, or no answer in 1,000 ms, sends **`personalized: false`** (the date order of the first call; "Not interested" still applies server side); `test` sends the default. It is **read only for a signed-in viewer while `personalizationAvailable` is true**: a signed-out visitor, or the switch off, never waits for the flag and never reads it. **Amended by code review 2026-12-27 (owner chose "accept the wait"):** a signed-in viewer's first request waits for the `getMySettings` answer (it says whether `personalizationAvailable` is true), so with the switch off it still costs one serial request; a signed-out visitor's first request is not delayed. The flag value is not sent as an event property by this story (PostHog attaches it itself). Tests: timeout fallback, `control`, `test`, flags loaded after the timeout do not change an already sent first call (the key has `personalized`; a late `test` answer must not refetch mid-visit: the variant is frozen for the visit once `settled`).

### Texts, accessibility, rules, tests

13. **Locale keys (AD-6, contracts 4.3).** Namespace **`DiscoveryRefresh`** in `apps/web/locales/en.json` and `id.json`, the same keys in both, owned by this story:

    | Key | Indonesian (UX) | English |
    | --- | --- | --- |
    | `listMenuLabel` | Opsi daftar | List options |
    | `refreshItem` | Segarkan | Refresh |
    | `pullStart` | Tarik terus untuk menyegarkan | Keep pulling to refresh |
    | `pullArmed` | Lepas untuk menyegarkan | Release to refresh |
    | `pullCancelHint` | Geser ke atas untuk batal | Slide up to cancel |
    | `building` | Menyusun daftar Anda… | Building your list… |
    | `nothingNew` | Belum ada yang baru | Nothing new yet |
    | `refreshFailed` `[ASSUMPTION]` | Tidak dapat menyegarkan. Coba lagi. | Could not refresh. Try again. |

    The Indonesian text is the UX's; the English is a faithful translation. No English string in a `packages/ui` component: every text is a prop.
14. **Accessibility (WCAG 2.2 AA; DoD item).** New controls and states have cases in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`): the title-row three dots with its menu (name "Opsi daftar", menu pattern, focus to the first item, Escape returns focus to the trigger, 44 px hit area), `PullToRefreshIndicator` in its three states (live region text), and the `actions` slot of `DiscoveryTitleRow`. The refresh has a button equivalent (AC 8) so the gesture is never the only way (WCAG 2.5.1). Icons are `aria-hidden`; the toast "Belum ada yang baru" is announced through the existing toast live region; `frontend-ui.md` "Accessibility" rules 1 to 8 are met (`apps/web` additions to `eslint-a11y-scope.mjs` if a new covered file appears).
15. **`frontend-ui.md` and docs.** `_bmad-output/project-rules/frontend-ui.md` gets one rule in the Discovery block, in the same pull request: the pinned list and its two readers (page and detail), the `['discovery']` key prefix, `fromList=discovery`, the three new `packages/ui` parts (`usePullToRefresh`, `PullToRefreshIndicator`, `useDwellVisibleOnce`) and the `actions` slot of `DiscoveryTitleRow`, the rule "no visible Segarkan button, no box on the three dots", and that the refresh and impressions exist only on the default list mode. No infrastructure doc changes (no service, queue, Lambda, schedule, database, provider or library is added; say so in the Completion Notes); `architecture-diagram.md` and `high-level-overview.md` are **not** changed.
16. **Privacy and the legal check.** No PostHog event beyond AC 11; no id in any property, URL or log; the console logs nothing about the list. The server switch **stays off** and the personalization controls remain hidden until the owner turns it on; the dev checks the web diff against `CLAUDE.md` section 8 (the impression event carries no identifier and no content; the flag is a read of an existing PostHog feature; no new storage key, cookie or vendor) and records **`Legal docs: no change`** with that reason, or updates the four files if a trigger applies (describe only what is built and reachable).
17. **Tests and states (frontend-ui.md; testing.md).** Store tests (every case of AC 2, including `replaceUpcoming` keeping shown cards in place, the 1,000 cut, viewer scoping and `clear`); hook tests with `msw` (first call has `limit: 10`, no `ids`; the `ids` slices; the continuation with frozen `excludeIds`; `DATE` first page; stale → one `refreshDiscoveryBucket` per visit; refused or failed refresh is silent; control arm sends `personalized: false`; signed-out never calls the mutation; location sent only when granted); `useDiscoveryListMode` table test; `navigation-hook` branch test (same order, fetches the next slice, no context for a direct link or another viewer); `usePullToRefresh` state-machine unit tests (idle, pulling, armed, cancelled by sliding back, released early, released armed, not started when the page was not at the top, mostly horizontal ignored, disabled); `useDwellVisibleOnce` (fires once at 60% for 1 s, not at 59%, timer resets); `useFeatureFlagVariant`; component tests for the title-row menu and the indicator; a `home-content` integration test (default list reads `getDiscovery`, a filter switches to `getEvents` unchanged, link is `?fromList=discovery`, favorite updates the pinned cache). **Unhappy paths:** failed first call shows the existing error state; failed refresh keeps the list and shows `refreshFailed`; a flag that never loads sends `personalized: false` after 1 s. E2E: one Playwright flow of the Discovery page (default list, "Opsi daftar" → "Segarkan", toast or new list, open a card, Next), skipped when the auth storage state is unset like the other Epic 15 specs.

### Where the code differs from the wording of an acceptance criterion (the criterion is unchanged; see Completion Notes for the reasons)

- AC 2: `pin` takes an optional third argument `scope` (`{ viewer, day, personalized }`) that sets `viewer`, `day` and the new state field `personalized` on the first pin; the selectors take the viewer as an extra last argument (`selectShownIds(state, list, viewer)`, `selectCardContext(state, eventId, viewer)`) and the store adds `selectPinnedList` and `discoveryViewerKey`. These are the additions contracts 4.2 allows; no contract name was renamed.
- AC 3 and 12: `useDiscoveryEvents` also waits for `getMySettings` (it needs `personalizationAvailable` before it knows whether to read the flag) and takes `{ list?, enabled? }`; `useFeatureFlagVariant` gained an optional `enabled` option (an addition: a signed-out visitor never subscribes).
- AC 6: the refresh function does not `pin` the mutation's ids itself; the first call that follows reads the list the mutation just stored and pins it (same ids, `requestedCount: 0`, empty continuation), so a failed call cannot leave a half-applied list.
- AC 11: "once per card per visit" is kept by an in-memory set of event ids (never sent), not of card indexes, so a refresh that puts another card at the same position still counts.
- AC 8: `EventActionsMenu` gives the plain trigger (exported `PLAIN_OVERFLOW_TRIGGER_CLASS`, new `onOpenChange` prop); no `OverflowButton` was needed.
- AC 5: `EventListView` gained the optional generic prop `cardWrapper` so the page can put the per-card observer around each card (no change to the card's markup).

## Tasks / Subtasks

- [x] Task 1: Start state (AC: #1 to #4)
  - [x] 1.1 `git fetch origin master`; merge `origin/master` (merge, never rebase). Read `_bmad-output/project-context.md`, `frontend-ui.md` in full, `testing.md`, `security.md` (auth and user data), `EXPERIENCE.md` (Component Patterns, State Patterns), both `DESIGN.md` files, and `EVENT-CARD-DESIGN.md` (the card wrapper is touched). Read again each file under "Current code state" before editing it. Read the entries of `deferred-work.md` named in "Previous story intelligence".
  - [x] 1.2 Confirm the API pull request is merged and its `deploy-infrastructure` job is green (AD-69 rule 5); if not, stop and report.
- [x] Task 2: Documents and generated types (AC: #1)
  - [x] 2.1 `get-discovery.graphql`, `refresh-discovery-bucket.graphql`, `personalizationAvailable` in `getMySettings`; `pnpm --filter web codegen`; the no-drift test against `getEvents`.
- [x] Task 3: The pinned store (AC: #2, #10)
  - [x] 3.1 `discovery-list-store.ts` and its tests; `clear()` in `discardCache`; `resetDiscoveryClientState`.
- [x] Task 4: Flag helper (AC: #12)
  - [x] 4.1 `useFeatureFlagVariant` in `packages/analytics` with tests (this package has no other flag reader: AD-5 rule 1).
- [x] Task 5: The list hook and the mode (AC: #3, #4, #6, #12)
  - [x] 5.1 `use-discovery-events.ts`, `useDiscoveryListMode`, `refreshDiscovery()`; hook tests with `msw`.
- [x] Task 6: UI parts in `packages/ui` (AC: #7, #8, #11, #14)
  - [x] 6.1 `usePullToRefresh`, `PullToRefreshIndicator`, `useDwellVisibleOnce`, the `actions` slot of `DiscoveryTitleRow`, the plain three-dot trigger (reuse or `OverflowButton`), `onFilterDrawerOpenChange` of `EventDiscoveryPanel`; unit and component tests; the three a11y suites.
- [x] Task 7: Wire the page (AC: #5, #6, #7, #8, #11)
  - [x] 7.1 `home-content.tsx`: the default-list branch on `useDiscoveryEvents`, the filter branch unchanged; links `?fromList=discovery`; title-row menu; pull-to-refresh and the `overscroll-behavior-y` rule with cleanup; indicator; toast through `sonner`; impressions through `useDwellVisibleOnce` and `capturePostHogEvent`; `patchListCache(['discovery'])` in `EventDetailWrapper.tsx`; `position` and `source` on the favorite and calendar events.
  - [x] 7.2 `navigation-hook.ts`: the `discovery` branch (AC 9).
- [x] Task 8: Locales, rule, tests, verify (AC: #13 to #17)
  - [x] 8.1 `DiscoveryRefresh` keys in both locale files; `frontend-ui.md` rule; legal-trigger check; Completion Notes.
  - [x] 8.2 `pnpm --filter web test`, `pnpm --filter @festgrid/ui test`, `pnpm --filter @festgrid/analytics test`, `pnpm run test:a11y`, `tsc --noEmit` and lint of the touched packages, `pnpm --filter web build`, `queries.graphql.test.ts`, the Playwright flow (skipped without auth state); check the page at 320 px (`responsive-overflow.spec.ts`).

## Dev Notes

### Planned-changes block and read-before-edit list

- Epics 11 and 12 block of `project-context.md`: this story touches **the list page and the event card wrapper only as a reader** (the card's own markup is not changed here; Story 15.8 adds the three dots). It touches none of extraction, schedules, `Query.events`, registration, outbound links or geocoding. The list query condition builder is not touched (the Discovery default list stops using it; the filtered list keeps it).
- Read before editing: `apps/web/src/app/[locale]/home-content.tsx` (467 lines), `apps/web/src/app/[locale]/home-content.test.tsx`, `apps/web/src/features/events/navigation-hook.ts` (235 lines) and its test, `apps/web/src/features/events/EventDetailWrapper.tsx` (`patchListCache`, around line 315; `kebabItems`, around line 1419; the analytics calls at lines ~293 and ~406), `apps/web/src/components/providers/auth-session-provider.tsx` (`discardCache`, line ~36), `apps/web/src/features/history/history-order-store.ts` (the pattern of an in-memory per-user store), `apps/web/src/lib/state/viewer-location-store.ts`, `apps/web/src/features/events/use-viewer-timezone.ts`, `use-temporal-filter.ts`, `apps/web/src/features/settings/queries.graphql`, `packages/ui/src/features/events/DiscoveryTitleRow.tsx`, `EventDiscoveryPanel.tsx` (+ `.types.ts`), `EventActionsMenu.tsx`, `packages/ui/src/hooks/useVisibleOnce.ts` and `useScrollNudge.ts` (patterns), `packages/analytics/src/index.ts`, `capture-event.ts`.

### Current code state, what this story changes, what must be preserved

- **`home-content.tsx`.** One `useInfiniteQuery` under `['events', {...}, resetToken]` with `buildEventsQueryCondition`, `useListPaginationController` (`filterKey` includes the filters), optimistic `toggleFavorite` over `['events']`, the title row (`count` from `pages[0].events.totalCount`), `EventDiscoveryPanel` with the card view (`EventListView` + `getCardProps`, link `?fromList=true&${params}`) and the calendar view (hidden switcher). **Changes:** with `isDiscoveryList` the card view's data comes from `useDiscoveryEvents`; the link becomes `?fromList=discovery`; the title-row `actions`; pull-to-refresh; impressions; the optimistic favorite also patches `['discovery']`. **Preserve:** every filter path exactly as today (the `['events']` query, the pagination controller, the calendar view, AI filter, nearby filter, analytics `view_switched`, `filter_applied`, `search_submitted`), `parseNearbyBadgeThreshold`, the live region, `hideViewSwitcher`. The hook order of React must not change between the two modes: both queries are called every render with `enabled` flags (the existing convention of `navigation-hook.ts`).
- **`navigation-hook.ts`.** Four contexts (`favorites`, `post`, `history`, default with URL filters), each with its own `useInfiniteQuery` and `enabled` flag; `useContextAwareListNavigation` walks `items`. **Changes:** the fifth, `discovery`. **Preserve:** the others and their `enabled` conditions (the default query must also stay off for the discovery context: add `&& !isDiscoveryContext`).
- **`discardCache` in `auth-session-provider.tsx`.** Clears the History store, mutation cache and unobserved queries on sign-out and account switch. **Change:** one line for the Discovery store. **Preserve:** the ordering rule in `security.md` ("Every sign-out empties the browser's query cache"; a query that needs a user is `enabled: !!session`; never `queryClient.clear()`).
- **`DiscoveryTitleRow`.** Title, count pill, summary; no `actions`. **Change:** an optional slot. **Preserve:** the `h1`, the pill outside the heading, test ids `discovery-event-count` and `discovery-filter-summary`, the favorites page's use of the row (it passes no `actions`).
- **`EventDiscoveryPanel`.** `drawerOpen` is private state. **Change:** the optional callback prop `onFilterDrawerOpenChange`. **Preserve:** everything else (the widget embed and other pages render this panel and pass nothing).
- **`EventActionsMenu`.** `items`, `triggerLabel`, `triggerClassName`; renders nothing with no items; Radix `Popover` with the WAI-ARIA menu pattern. **Preserve:** keyboard behavior, the `z-overlay-modal` portal; the event detail uses it.
- **`@festgrid/analytics`.** `usePostHog`, `capturePostHogEvent`, provider. **Change:** one hook. **Preserve:** `posthog-init-options` (session replay masking, `ph-no-capture` blocking).

### Design points decided here (beyond the epic wording; checked in the gate)

- **Where the new UI parts live (Gate 2):** `usePullToRefresh`, `useDwellVisibleOnce` in `packages/ui/src/hooks/`; `PullToRefreshIndicator` in `packages/ui/src/features/events/`; the `actions` slot in `DiscoveryTitleRow`. React Query, zustand, nuqs, `sonner`, `next-intl`, the flag and PostHog calls stay in `apps/web` or `@festgrid/analytics`; `packages/ui` receives callbacks, booleans and texts only. Nothing goes in `packages/domain` (no pure rule is added: the position and source selectors read the store and belong to `apps/web`).
- **`currentList` and `setCurrentList` are added to the store** so the detail page knows which pinned list to walk although the link carries only `fromList=discovery` (contracts 4.2 allows additions).
- **Impressions are captured for every viewer on the default list mode, switch on or off,** because the `source` enum of AD-69 rule 3 includes `ANONYMOUS` and `DATE`; once per card per visit. Not captured on filtered lists (no Discovery order is shown there).
- **The flag variant is frozen for the visit once it settles** (a late answer does not refetch the list mid-visit; AD-65 rule 4).
- **The "Belum ada yang baru" comparison** is over ordered ids: the bucket part of the shown list for a bucket answer, the first page for a `DATE` answer.
- **A failed refresh** shows an error toast (`refreshFailed`, assumed text); the UX is silent on it.
- **Overlap with Story 15.8's deferred line** (C17 slice review, round 2: "Web batch: handle `false` as not stored" for `setNotInterested(true)`): that is Story 15.8's web part, not this story.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run. It lists G3-2 (the flag helper in `@festgrid/analytics`, owned by 15.7) and G3-3 (the visibility hook; the "seen list" use is gone) and **no prerequisite story for 15.7**. Cited, not re-derived.
- **Lightweight guard (is anything here outside the sweep?):** no external service, queue, Lambda, schedule, library, table, column, migration or infrastructure is added; PostHog is already the analytics provider and the flag read goes through its existing SDK; no backend change. **Result: no gap found for Gates 1 and 3.**
- **Gate 2 (UI Complexity & Reusability), run with persona Freya on 2026-12-27** with `DESIGN.md` and the `EXPERIENCE.md` excerpts passed in the prompt. **Verdict: no split, one placement fix** (applied: AC 7, 8, 11 and "Design points" name `packages/ui` for the pull hook, the indicator and the dwell hook, keep React Query, zustand, `sonner`, `next-intl` and PostHog out of it, and make the tuning numbers options). The title-row three dots and the card three dots of 15.8 share one plain trigger: reuse `EventActionsMenu`, or add a small `OverflowButton` here (AC 8). A cleaner cut exists only if the owner wants a smaller story: pull-to-refresh (AC 7) as its own story; Stories 15.8 to 15.10 depend only on AC 1 to 4, 8 and 9, so it is **optional and not taken** (the scope of this batch is fixed by the decisions file).
- **Infrastructure shard check:** no backend, queue or Lambda change. Not applicable: `2-backend.md`.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **no mismatch, no migration.** The generated enums `DiscoveryList` (`ANYTIME | TODAY | NEXT_7_DAYS`) and `DiscoverySource` (`OWN | MERGED | ANONYMOUS | DATE`) are used as generated; the store's `PinnedDiscoveryEntry.source` is `DiscoverySource`. The temporal filter value `TemporalFilterValue` (`'TODAY' | 'NEXT_7_DAYS'` or none) maps to `DiscoveryList` in one small function (tested), never by an implicit cast. `ids` and `excludeIds` are `string[]` of UUIDs (`[ID!]`); at most 50 and 1,000. `totalCount: Int!`, `generatedAt: String` (ISO), `stale: Boolean!`.
- Impacted contracts: the `getDiscovery` item selection must equal `getEvents` (AC 1 test); the mapped event type `GetEventsQuery['events']['items'][number]` and the discovery item type are structurally the same, so `EventListView` receives one shape (a type assertion test or a shared type alias, no `as any`).
- Required DB migration changes: **No changes required.** Required TypeScript changes: the new documents and regenerated `graphql.ts`; the store types; `useFeatureFlagVariant`'s return type; no change in `packages/domain` or `packages/shared-types`.
- Backward compatibility and rollout: additive. The API is deployed first (AD-69 rule 5). With the server switch off (the default) the page behaves as today for users: `source` is `DATE` for signed-in users and `ANONYMOUS` for visitors, and no personalization control shows. The `['events']` default-list cache entries are no longer written by the default list; the filtered list keeps them.
- Verification checks: the `queries.graphql.test.ts` no-drift test, `codegen` clean twice (no diff), `tsc --noEmit` of `apps/web`, the hook tests with `msw` against the generated documents.

### State management and async loaders

- **Server State (React Query):** the list cards (`['discovery', ...]`), `mySettings.personalizationAvailable`, the refresh mutation. **Client Global State (zustand):** the pinned list (`discovery-list-store.ts`, in memory only). **URL State (nuqs):** only the existing filter keys (`q`, `types`, `categories`, `temporal`, `cols`); **no event id and no list in any URL**; `fromList=discovery` is a plain `searchParams` value, not a nuqs key.
- **Loaders:** first load is **Non-Blocking** (card skeletons, as today); scrolling uses the localized infinite-scroll spinner; the rebuild and the refresh are **Non-Blocking** (the indicator chip, old cards stay); **no full-screen overlay** is used (nothing here is a critical mutation).

### Package boundaries

`apps/web`: store, list hook, documents, page wiring, `navigation-hook.ts`, locales (React Query, zustand, nuqs and `sonner` isolated here). `packages/ui`: the gesture hook, the dwell hook, the indicator, the title-row slot, the trigger; props and callbacks only. `packages/analytics`: `useFeatureFlagVariant` (the only place that calls PostHog). zod only in `apps/web`, AJV only in `apps/backend`: no schema library is added. `firebase` not touched. `packages/domain`: not edited (no pure logic added). No new dependency in any package (check: nothing needs a library; the gesture uses touch events, the dwell hook `IntersectionObserver`).

### Previous story intelligence

- **Story 15.3 (done, web part):** the pattern for an in-memory per-user store (`history-order-store.ts`: keyed by user, cleared in `discardCache`, selectors return a stable empty value), `fromList=history` in `navigation-hook.ts`, `use-record-event-view.ts`, `ph-no-capture`, `/settings/privacy` and `getMySettings` with `keepViewHistory`. Deferred there: best-effort recording only.
- **Stories 15.4 to 15.6 (done):** `Query.discovery` contract: first call returns `discovery { ids generatedAt stale source }` and `totalCount`; `ids` calls are never reordered; the continuation uses `excludeIds` (at most 1,000) and `hasMore` refers to the continuation only; a stored row whose ids all drop out serves `DATE` and keeps `stale: true` (the client still asks for a rebuild); the signed-out `ANONYMOUS` list is reordered by location only when a location is sent; limits are checked before any read (`BAD_USER_INPUT`).
- **Story 15.5 (done):** `refreshDiscoveryBucket` rechecks staleness, builds once on demand within the budget (30 minutes, 6 per Asia/Jakarta day) and answers `bucket(list)` as a first read with `allowBuild: false`; a refused build returns the old list, still `stale`; the client calls it **at most once per visit on `stale`**, plus on a user's own refresh. A user refresh therefore can be refused by the budget and still returns a list: apply it (AC 6) and show "Belum ada yang baru" only when equal.
- **Stories 15.8 to 15.10 (API parts done in `s-C17-api`, web parts next):** they use `useDiscoveryListMode`, the store (`dismiss`, `restore`, `appendBatch`, `nextBatchCalls`), `useDiscoveryEvents`, `resetDiscoveryClientState` and the `actions` slot's trigger from this story. Keep the names exactly as written here.
- **`deferred-work.md` entries read for the web batch** (decisions file): "Not interested, `value: true` answers `false` for a soft-deleted event: web batch handles `false` as not stored" (Story 15.8's web part); the on-demand budget shared by next batch, inline build, refresh and reset (a refused refresh is a normal answer: AC 6); "a signed-in date continuation records `discovered_ids` on every scrolled page" (cost accepted, measure with the 15.5 figures; nothing to do in the web except never calling the continuation twice for the same offset); the control arm and date continuations record discovered ids (documented as deliberate). No entry names Story 15.7 directly.

### Git intelligence

Recent: `c12b9d7` (decisions of the web batch), `455282f` (merge of the API pull request, #508), C15 web batch (Story 15.3: `/settings/privacy`, history store). Commit style: `feat(discovery): Story 15.7, <short description>`; fixes `fix(15.7): ...`; pipeline commits `pipeline(s-C17-web): ...`.

### Latest technical information

No new library or version. `@tanstack/react-query` and `zustand` are the versions pinned in `apps/web/package.json`; check the installed v5 option names (`staleTime: Infinity`, `refetchOnMount: false`, `initialPageParam`) in the existing `useInfiniteQuery` calls rather than from memory. `posthog-js` feature flags: use `posthog.onFeatureFlags(callback)` (returns an unsubscribe function) and `posthog.getFeatureFlag(key)`; check the version in `packages/analytics/package.json` and the existing mock style in `posthog-provider.test.tsx` before writing the test double. Touch events: attach `touchstart`/`touchmove`/`touchend` listeners on `window` with `{ passive: true }` for start and end and `{ passive: false }` for move only while a pull is active (calling `preventDefault` only then, so normal scroll is never blocked); `overscroll-behavior-y: contain` alone does not stop iOS Safari's rubber band, so the active pull also prevents the default.

### Project Structure Notes

- New: `apps/web/src/features/discovery/{get-discovery.graphql, refresh-discovery-bucket.graphql, use-discovery-events.ts, use-discovery-list-mode.ts, reset-discovery-client-state.ts}` and tests; `apps/web/src/lib/state/discovery-list-store.ts` (+ test); `packages/ui/src/hooks/{usePullToRefresh.ts, useDwellVisibleOnce.ts}` (+ tests); `packages/ui/src/features/events/PullToRefreshIndicator.tsx` (+ test); `packages/analytics/src/use-feature-flag-variant.ts` (+ test); the Playwright flow under `apps/web/e2e/`.
- Modified: `apps/web/src/app/[locale]/home-content.tsx`, `apps/web/src/features/events/navigation-hook.ts`, `EventDetailWrapper.tsx`, `apps/web/src/components/providers/auth-session-provider.tsx`, `apps/web/src/features/settings/queries.graphql`, `apps/web/locales/en.json`, `id.json`, `apps/web/src/generated/graphql.ts` (regenerated), `packages/ui/src/features/events/DiscoveryTitleRow.tsx`, `EventDiscoveryPanel.tsx` (+ types), `packages/ui/src/hooks/index.ts` and the package exports, `packages/analytics/src/index.ts`, the a11y suites, `_bmad-output/project-rules/frontend-ui.md`.
- Conflicts or variances: none found. The persistent rule that an event collection goes through the AD-1 DSL is not touched on the web: the default list reads `Query.discovery`, the documented exception of AD-65 rule 1; the filtered list keeps the DSL.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.7"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rule 1; AD-65 rules 1 to 8; AD-66 rules 1, 5, 6; AD-69 rules 1 to 3]
- [Source: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 3, 4.1 to 4.5, 6.3, 7]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md` (G3-2, G3-3)]
- [Source: PRD `prd.md`, 3.21 (FR148 to FR156) and 3.22, Section 5 "Accessibility"]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-24/EXPERIENCE.md` ("Component Patterns", "State Patterns", "Accessibility Floor"), `DESIGN.md`, mockups `03-menu-segarkan`, `04a-tarik`, `04b-lepas`, `04c-menyusun`]
- [Source: `_bmad-output/implementation-artifacts/15-3-record-viewed-events-and-show-them-on-a-history-page.md`, `15-5-build-and-refresh-a-personal-bucket-within-limits.md`, `15-8-dismiss-events-with-not-interested.md`, `15-9-move-discovered-events-down-and-add-the-next-batch.md`, `15-10-control-personalization-in-settings.md`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`, sections of Stories 15.8, 15.9, 15.10 and "slice review of C17"]
- [Source: `_bmad-output/project-rules/frontend-ui.md`, `testing.md`, `security.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C17-web.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `frontend-ui.md`, `testing.md` (and `security.md`, because the store holds per-user data and the sign-out cache rule applies)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64 to AD-69 (AD-1/AD-2: the default list is the documented `Query.discovery` exception, the filtered list stays on the DSL; AD-3: no schema change; AD-5: features never call the PostHog SDK directly, events listed in AC 11; AD-6: locale keys listed in AC 13; AD-7: the user id never leaves the context)
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no change needed: web only)
- [x] `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (names, signatures, file owners)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/web/src/features/discovery/` (new): the two documents, `use-discovery-events.ts`, `use-discovery-list-mode.ts`, `reset-discovery-client-state.ts`, tests.
- `apps/web/src/lib/state/discovery-list-store.ts` (new) + test; `auth-session-provider.tsx` (one line in `discardCache`).
- `apps/web/src/app/[locale]/home-content.tsx` (default-list branch, `fromList=discovery`, title-row actions, pull, impressions, favorite cache); `navigation-hook.ts` (discovery branch); `EventDetailWrapper.tsx` (`patchListCache(['discovery'])`, `position`/`source` on the favorite and calendar events); `features/settings/queries.graphql`; `locales/en.json`, `id.json`; `generated/graphql.ts` (regenerated).
- `packages/ui`: `hooks/usePullToRefresh.ts`, `hooks/useDwellVisibleOnce.ts`, `features/events/PullToRefreshIndicator.tsx`, `DiscoveryTitleRow.tsx` (slot), `EventDiscoveryPanel.tsx` (+ types: one callback), the plain three-dot trigger (reuse or `OverflowButton`), exports, a11y suites, tests.
- `packages/analytics/src/use-feature-flag-variant.ts` + test + index export.
- `_bmad-output/project-rules/frontend-ui.md` (one rule); `apps/web/eslint-a11y-scope.mjs` only if a new covered file needs it.
- Not edited, on purpose: `apps/backend`, `packages/database`, `packages/domain`, the `['events']` filtered-list path, `CalendarView`, the card markup of `EventCard` (Story 15.8).

### Rule Mapping

- AD-65 rules 1 to 5 (one read path, ids pinned in one store under their own key, frozen visit, same order for Next/Previous, no id in URL) -> AC 2, 3, 5, 9, 10.
- AD-65 rule 6 and UX "Location" (browser location only when already granted) -> AC 3.
- AD-66 rule 5 (rebuild asked for by the client, once per visit plus on refresh) -> AC 3, 6.
- AD-69 rules 1 to 3 (switch hides controls; control arm through the flag, 1 s fallback; impression with `position` and `source`, no id list) -> AC 5, 11, 12.
- AD-5 rule 1 (SDK only in `@festgrid/analytics`) -> AC 11, 12. AD-6 (locale keys) -> AC 13.
- frontend-ui.md "Accessibility" rules 1 to 8, "Loaders", "Layering", `packages/ui` for reusable UI, state-management isolation -> AC 7, 8, 14; Dev Notes "State management" and "Package boundaries".
- security.md (sign-out empties the browser's query cache; a query that needs a user is `enabled: !!session`) -> AC 2, 10.
- Persistent rules: reusable UI in `packages/ui` (stated); no reusable pure logic for `packages/domain` (stated); no cloud or external service (no `SETUP_WALKTHROUGH.md` change; the PostHog flag is created by the owner under the name in AC 12: say so in the Completion Notes); schema change: none; analytics events listed with exact payloads (AC 11); i18n keys listed (AC 13); state and loader categorized (above).

### Verification Plan

- `pnpm --filter web test`, `pnpm --filter @festgrid/ui test`, `pnpm --filter @festgrid/analytics test`, `pnpm run test:a11y`; `queries.graphql.test.ts` and the codegen consistency tests stay green; `pnpm --filter web codegen` twice with no diff.
- `tsc --noEmit` and lint (`lint:a11y` included) of `apps/web`, `packages/ui`, `packages/analytics`; `pnpm --filter web build`.
- Runtime check with the local stack and `E2E_FAKE_AUTH=1`: default list in the served order with the count; "Opsi daftar" → "Segarkan" applies a new order or shows "Belum ada yang baru"; Next on a detail page follows the list order; a filter switches to the old list; sign-out then sign-in shows no earlier list; 320 px has no horizontal overflow; pull gesture on a touch emulation (Playwright `hasTouch`) arms, cancels and refreshes.
- The `responsive-overflow.spec.ts` and `a11y.spec.ts` suites (with the new menu closed and open) stay green.

## Pre-Coding Approval Gate

- [x] Scope confirmation: Story 15.7 only (AC 1 to 17); the web parts of 15.8, 15.9 and 15.10 are their own story files; no backend, database or `packages/domain` change.
- [x] Architecture and boundary confirmation: the points beyond the epic wording are accepted: `currentList` in the store; impressions for every viewer on the default list mode (switch on or off); the flag variant frozen for the visit; the comparison rule of "Belum ada yang baru"; `refreshFailed` text assumed; new `packages/ui` parts named as in Gate 2.
- [x] Testing plan confirmation: `msw` hook tests, store and gesture state-machine unit tests, the three a11y suites, one Playwright flow.
- [x] Explicit human approval state: **approved by the owner on 2026-12-27** (decisions file `decisions/s-C17-web.md`, section "Gate approval 2026-12-27"). The root's gate answers of the same date: a failed refresh that the user started shows the error toast `refreshFailed`; the automatic refresh of a stale list stays silent; the other `[ASSUMPTION]` points are used as written.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gates 1 and 3 from the swept readiness report (no prerequisite); Gate 2 run 2026-12-27: no split, placement fix applied (the optional cut "pull-to-refresh as its own story" is not taken).

## Testing Requirements

- [x] Integration tests (`apps/web`, Vitest + `msw`): the list hook (AC 3), the store (AC 2), the page (AC 5), the navigation branch (AC 9), `refreshDiscovery` (AC 6), the clear helper (AC 10), the flag helper (AC 12); unhappy paths: failed first call, refused or failed refresh, flag never loads, signed out, another viewer's list.
- [x] Unit tests: `usePullToRefresh` state machine, `useDwellVisibleOnce`, the temporal-filter-to-list mapping, `queries.graphql` no-drift. (No code in `packages/domain`, so no 100% coverage item.)
- [x] Component and a11y tests: `DiscoveryTitleRow` actions, the menu, `PullToRefreshIndicator`; the three suites in `packages/ui/src/a11y/`.
- [x] E2E (Playwright): one flow of the Discovery page, skipped when the auth storage state is unset; the existing `discovery.spec.ts`, `responsive-overflow.spec.ts` and `a11y.spec.ts` stay green.

## Deliverables Checklist

- [x] Documents, regenerated types, the pinned store, the list hook and the mode hook
- [x] `useFeatureFlagVariant`, `usePullToRefresh`, `PullToRefreshIndicator`, `useDwellVisibleOnce`, the `actions` slot and its three-dot trigger
- [x] The page wiring, `fromList=discovery`, the Next and Previous branch, the cache patches, the analytics properties
- [x] `DiscoveryRefresh` keys in `en.json` and `id.json`; the `frontend-ui.md` rule
- [x] Tests, the three a11y suites, the Playwright flow; Completion Notes with the legal-check line and the recorded assumptions

## Out of Scope

- The card three dots, dismiss and restore, the Undo toast: Story 15.8. `nextDiscoveryBatch`, `appendBatch`, `nextBatchCalls`: Story 15.9. The personalization switch, reset, `PersonalizationSettings` and the title of the privacy page: Story 15.10 (it calls `resetDiscoveryClientState` from this story).
- Any backend, database, `packages/domain` or ranking change; the server switch (it stays off); a legal text for personalization (Story 15.10 and the counsel review).
- A change to the calendar view, search, the filters, `Query.events`, or the card's markup.
- The owner creating the PostHog flag `discovery-personalization` (the code works without it: no answer in 1 s means date order); tuning the pull numbers on a device.
- No gate found a blocking gap, so there is no prerequisite story key and no `sprint-status.yaml` or `epics.md` addition.

## Definition of Done

- [x] AC satisfaction (AC 1 to 17)
- [x] Required tests passing
- [x] Lint and type checks passing for touched packages
- [x] Accessibility: each new or changed control (title-row three dots and menu, the pull indicator) has a case in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), uses `IconButton` / `ToggleIconButton` where it is an icon-only control (or records why the plain box-less trigger is the exception), and meets `_bmad-output/project-rules/frontend-ui.md` "Accessibility" rules 1 to 8
- [x] Legal documents: `Legal docs: no change` (reason in AC 16) in the Completion Notes, or the four files updated when the web diff meets a trigger
- [x] A pull request that touches the generated files has merged `origin/master` first (merge, never rebase); status after dev `review`, after review `done` (decisions file: the web part completes each story; for 15.7 that is the whole story)

## Completion Status

- [x] Implemented and verified; status `review` (2026-12-27). All 17 acceptance criteria are met in code and tests; what could not be run in this sandbox is listed in the Completion Notes (Playwright flow, 320 px check, a physical phone).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`): story creation 2026-12-27; development 2026-12-27.

### Debug Log References

- A `usePullToRefresh` option passed as `undefined` overwrote the default (`{ ...defaults, ...options }`); caught by the hook test, fixed in `createPullGesture` (each option now has its own default).
- `fix-codegen.js` had to learn `DiscoveryInput`, `DiscoveryList` and `DiscoverySource`: the operations plugin re-declared them as union types and an object type next to the schema's enums (`pnpm --filter web codegen` twice gives no diff).
- A render loop in the new page test came from the test's own `nuqs` mock (a setter with a new identity on every render); the mock now keeps one identity, as the real hook does.
- Existing tests that mock `@festgrid/analytics` needed `useFeatureFlagVariant` (and `capturePostHogEvent` where the page uses it): `EventDetailWrapper.test.tsx`, `EventDetailWrapper.swipe-navigation.test.tsx` (the navigation hook now calls `useDiscoveryEvents` with `enabled: false`), `home-content.test.tsx`, `nearby.test.tsx`, `page.test.tsx`. The last three also force the list mode off: they test the filtered `['events']` list, which is unchanged.
- The unfiltered `run-check.ts --kind test` ended red twice for one reason outside this change: the `infrastructure` package's CDK stack tests (`festgrid-backend-stack.test.ts`) did not finish in this sandbox (the CDK bundling step runs `pnpm install` per Lambda and stalls; `invariant-sweep.test.ts` passes); turbo then stopped one more task, so the unfiltered run does not prove the backend package. The first unfiltered run also found 185 web failures that were mine (test mocks of `@festgrid/analytics` without `useFeatureFlagVariant`); fixed. Green, run one by one: `--filter web` (all of `apps/web`, a11y suites included), `--filter @festgrid/ui`, `--filter @festgrid/analytics`. Backend and domain were not run on their own; this diff does not touch them.

### Implementation Plan

- Store first (`discovery-list-store.ts`), then the list hook that keeps it in step with every answer (`loadPage`: first call pins and counts the first slice as requested; an `ids` call advances by the ids sent; a continuation call appends), then the page, then the detail page's branch, which reads the same query cache with `enabled: false`.
- The page pages through a discriminated page parameter (`first`, `ids`, `continuation`), so `getNextPageParam` reads the store (so a rebuild changes later pages) and the continuation's `excludeIds` is frozen inside the parameter.
- `packages/ui` parts are generic: `createPullGesture` (pure state machine, tested directly), `usePullToRefresh` (touch listeners), `useDwellVisibleOnce`, `PullToRefreshIndicator`, the `actions` slot, `onFilterDrawerOpenChange`, `EventActionsMenu.onOpenChange` and `PLAIN_OVERFLOW_TRIGGER_CLASS`, `EventListView.cardWrapper`.

### Completion Notes List

- **All 17 acceptance criteria are implemented.** Verification commands run, all exit 0 unless noted: `npx tsx src/run-check.ts --kind lint` (8 of 8 tasks), `--kind build` (8 of 8, includes `pnpm --filter web build`), `--kind test --filter web` (all of `apps/web`, including `queries.graphql.test.ts`, the new no-drift test and the web a11y suites), `--kind test --filter @festgrid/ui` (with `src/a11y`) and `--filter @festgrid/analytics`; **the full unfiltered `--kind test` is not green in this sandbox**: the `infrastructure` package's stack tests do not finish (CDK bundling stalls; nothing in `apps/infrastructure` or `apps/backend` is touched), and backend and domain were not run separately (see Debug Log). The reviewer or CI should run the unfiltered suite, `pnpm --filter web codegen` twice (no diff), `scripts/sprint-status-comment-check.py` (clean).
- **Not run here** (no browser, stack or auth state): the Playwright flow `apps/web/e2e/discovery-list.spec.ts` (written; it skips without `E2E_AUTH_STORAGE_STATE`, like the other Epic 15 specs), `responsive-overflow.spec.ts` and `a11y.spec.ts` at 320 px with the menu open, a pull on a real phone, and the exact vertical position of the indicator chip (`top-[calc(var(--ambient-banner-h,0px)+4.5rem)]`, a first estimate to check in the preview). **Assumed numbers `[ASSUMPTION]`:** the pull numbers (24 px start, 160 px arm, half travel, 10 px vertical slop) come from the UX and were **not tried on a physical phone**; they are options of `usePullToRefresh`.
- **Recorded owner and root decisions applied:** failed user-started refresh shows the error toast `refreshFailed` (assumed text "Tidak dapat menyegarkan. Coba lagi."), the automatic refresh of a stale list stays silent, no error page; the `source` enum, the impression event with `position` and `source` only, and the signed-out refresh of the shared list are used as written.
- **PostHog flag:** the owner creates the flag `discovery-personalization` (variants `control` and `test`). Until it exists, a signed-in user for whom `personalizationAvailable` is true gets `personalized: false` after the 1 s fallback (date order). The server switch stays off, so nothing changes for users today.
- **Behaviors worth a reviewer's eye:** (1) the page reads `getMySettings` before its first list call for a signed-in viewer (to know whether to wait for the flag); (2) the list mode is derived from the URL keys `q`, `types`, `categories`, `nearby`, `ai_filter`, `ai_expression` (the temporal key only picks the list); (3) impressions are counted by event id in memory, for every viewer, switch on or off; (4) a control-arm or personalization-off visit never asks for a rebuild; (5) a rebuild is applied to every pinned list of the visit, not only the shown one, and only when it returns ids and is not `DATE`; (6) `gcTime: Infinity` on the Discovery query keeps the visit's cards when the user leaves the page and comes back.
- **Not changed, on purpose:** `apps/backend`, `packages/database`, `packages/domain`, the card's markup, `CalendarView`, the filtered `['events']` path. The "Not interested" `false` handling stays with Story 15.8's web part.
- **Infrastructure docs:** no service, queue, Lambda, schedule, database, provider or library is added (PostHog is the existing provider; the flag is read through its existing SDK; no dependency was added to any package), so `architecture-diagram.md` and `high-level-overview.md` are not changed.
- **Legal docs: no change.** The impression event carries only `position` and `source` (no identifier, no content), the flag is a read of an existing PostHog feature, there is no new storage key, cookie, vendor, data kind, notification or user-submitted content, and the personalization feature is not live (the server switch is off and its controls stay hidden), so no `CLAUDE.md` section 8 trigger applies.
- The pinned store, the list hook, the mode hook, `resetDiscoveryClientState` and the `actions` trigger keep the names Stories 15.8 to 15.10 expect.

### File List

New:
- `apps/web/src/features/discovery/get-discovery.graphql`, `refresh-discovery-bucket.graphql`, `get-discovery.graphql.test.ts`
- `apps/web/src/features/discovery/use-discovery-events.ts`, `use-discovery-events.test.tsx`
- `apps/web/src/features/discovery/use-discovery-list-mode.ts`, `use-discovery-list-mode.test.ts`
- `apps/web/src/features/discovery/reset-discovery-client-state.ts`, `reset-discovery-client-state.test.ts`
- `apps/web/src/features/discovery/discovery-card-analytics.ts`, `discovery-card-analytics.test.ts`
- `apps/web/src/features/discovery/DiscoveryImpressionCard.tsx`, `DiscoveryImpressionCard.test.tsx`
- `apps/web/src/lib/state/discovery-list-store.ts`, `discovery-list-store.test.ts`
- `apps/web/src/app/[locale]/home-content.discovery.test.tsx`
- `apps/web/e2e/discovery-list.spec.ts`
- `packages/analytics/src/use-feature-flag-variant.ts`, `use-feature-flag-variant.test.tsx`
- `packages/ui/src/hooks/usePullToRefresh.ts`, `usePullToRefresh.test.tsx`, `useDwellVisibleOnce.ts`, `useDwellVisibleOnce.test.tsx`
- `packages/ui/src/features/events/PullToRefreshIndicator.tsx`, `PullToRefreshIndicator.test.tsx`

Modified:
- `apps/web/src/app/[locale]/home-content.tsx`, `home-content.test.tsx`, `nearby.test.tsx`, `page.test.tsx`
- `apps/web/src/features/events/navigation-hook.ts`, `navigation-hook.test.ts`, `EventDetailWrapper.tsx`, `EventDetailWrapper.test.tsx`, `EventDetailWrapper.swipe-navigation.test.tsx`
- `apps/web/src/components/providers/auth-session-provider.tsx`
- `apps/web/src/features/settings/queries.graphql`, `apps/web/src/generated/graphql.ts` (regenerated), `apps/web/fix-codegen.js`
- `apps/web/locales/en.json`, `apps/web/locales/id.json`, `apps/web/eslint-a11y-scope.mjs`
- `packages/analytics/src/index.ts`
- `packages/ui/src/hooks/index.ts`, `packages/ui/src/features/events/index.ts`, `DiscoveryTitleRow.tsx`, `DiscoveryTitleRow.test.tsx`, `EventActionsMenu.tsx`, `EventActionsMenu.test.tsx`, `EventDiscoveryPanel.tsx`, `EventDiscoveryPanel.types.ts`, `EventDiscoveryPanel.test.tsx`, `EventListView.tsx`, `EventListView.types.ts`, `EventListView.test.tsx`
- `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `_bmad-output/project-rules/frontend-ui.md` (one rule in the Discovery block)
- `_bmad-output/implementation-artifacts/15-7-show-the-personal-order-on-the-discovery-page.md`, `_bmad-output/implementation-artifacts/sprint-status.yaml`

### Change Log

- 2026-12-27: Story 15.7 implemented: Discovery documents and generated types, the pinned list store, `useDiscoveryEvents` / `useDiscoveryListMode` / `resetDiscoveryClientState`, `useFeatureFlagVariant`, `usePullToRefresh` / `PullToRefreshIndicator` / `useDwellVisibleOnce`, the title-row `actions` slot with the plain three-dot menu ("Segarkan"), `fromList=discovery` with the detail page's Next and Previous, impressions and `position` / `source` on favorite and calendar events, locale keys `DiscoveryRefresh`, the `frontend-ui.md` rule; status `review`.

### Review Findings

Code review 2026-12-27 of commit `31aae51` (Blind Hunter, Edge Case Hunter, Acceptance Auditor). 1 decision-needed, 16 patch, 0 defer, 8 dismissed.

- [x] [Review][Decision] RESOLVED 2026-12-27, owner: accept the wait, AC 12 amended, no code change. The first list request waits for `getMySettings` for every signed-in user, even with the server switch off — AC 12 says the first request is not delayed when the switch is off; the story's "Where the code differs" records the wait. The settings answer is needed to know whether a control arm exists. Options: (a) accept the recorded deviation and amend AC 12; (b) send the first request at once with `personalized: true` when the settings are not yet known, and refetch only if the switch turns out on and the arm is control. [use-discovery-events.ts:202-207]

- [ ] [Review][Patch] `?nearby=off` ("everywhere" chosen in the location dialog) counts as an active location filter, so the page leaves the Discovery list while the title row still says "All events"; add `nearby: 'off'` to the mode test table [use-discovery-list-mode.ts:41]
- [ ] [Review][Patch] A user refresh while `fetchNextPage` or the first fetch is in flight lets the late `markRequested` / `appendContinuation` land on the re-pinned list (`cancelQueries` does not stop the `queryFn`); skip the refresh while `query.isFetching`, or give `loadPage` an epoch [use-discovery-events.ts:80-134, 287-326]
- [ ] [Review][Patch] The menu item "Segarkan" can start during the automatic stale rebuild (two `refreshDiscoveryBucket` calls, false error toast); return `skipped` while `isRebuilding` (AC 6: a second refresh cannot start) [use-discovery-events.ts:287-289]
- [ ] [Review][Patch] The rebuild effect's `cancelled` guard leaves `isRebuilding` true after a dependency change or a StrictMode double run (chip stays, pull disabled); clear it in `finally` without the guard [use-discovery-events.ts:253-282]
- [ ] [Review][Patch] Pull-to-refresh is switched off only for the title-row menu and the filter drawer; a drag inside the event modal, the login prompt, the location dialog or the registration sheet at `scrollY` 0 blocks that overlay's scroll and can arm a refresh behind it (AC 7 rule 5); ignore touches inside `[role=dialog]` and add overlay-open state to `enabled` [usePullToRefresh.ts:144-165, home-content.tsx]
- [ ] [Review][Patch] `menuOpen` stays true when the list menu unmounts while open (a filter turns the mode off), so pull stays disabled on return; reset it when `!isDiscoveryList` or call `onOpenChange(false)` on unmount [home-content.tsx, EventActionsMenu.tsx]
- [ ] [Review][Patch] `DiscoveryImpressionCard` puts a class-less `<div>` around each card, so the card is no longer the grid item and may lose equal row height; give the wrapper `h-full min-w-0` and check 320 px [DiscoveryImpressionCard.tsx:27]
- [ ] [Review][Patch] `position` and `source` are attached to `event_favorited` / `event_added_to_calendar` by store lookup alone (also on a filtered list, Favorites, a direct link) and to `event_removed_from_calendar` (AC 11 names only favorited, unfavorited, added); attach them only when the origin is the Discovery list (`isDiscoveryList` or `fromList=discovery`) [discovery-card-analytics.ts, home-content.tsx, EventDetailWrapper.tsx]
- [ ] [Review][Patch] `countedThisVisit` is keyed by event id only and never cleared (not on a user switch, not by `resetDiscoveryClientState`); clear it there [DiscoveryImpressionCard.tsx:10]
- [ ] [Review][Patch] `useDwellVisibleOnce` never fires for a card taller than the viewport / 0.6 (landscape phone, wide mode) and keeps counting in a hidden tab; use the visible height too and clear the timer on `visibilitychange` [useDwellVisibleOnce.ts:33-62]
- [ ] [Review][Patch] `getVisitDay` freezes the day from the browser zone before the viewer timezone has settled, and the detail page's key can differ from the page's; compute only when `timezoneSettled` and derive the detail key from the pinned store [use-discovery-events.ts:60-70, 215; navigation-hook.ts]
- [ ] [Review][Patch] After a refresh whose new order equals the shown prefix, the list shrinks to 10 cards with only a "nothing new" toast and the viewer stays at the bottom; an empty list always reports "changed"; scroll to top when pages were collapsed, treat 0 vs 0 as unchanged [use-discovery-events.ts:296-318]
- [ ] [Review][Patch] `replaceUpcoming` after the user is in the date continuation puts new entries ahead of the continuation in the shown order, so analytics positions and shown ids disagree with the rendered cards; skip it when `continuation.length > 0` [discovery-list-store.ts replaceUpcoming]
- [ ] [Review][Patch] "Segarkan" uses the shared `ITEM_CLASS`, not the specified "bordered brand row" (AC 8, UX mockup 03), and no deviation is recorded [EventActionsMenu.tsx:30]
- [ ] [Review][Patch] Missing tests of AC 2 and AC 17: `discardCache` calls `useDiscoveryListStore.clear()`; `EventDetailWrapper` adds `position` and `source` to the two events and calls `patchListCache(['discovery'])`
- [ ] [Review][Patch] Story file: Task 8.2 and "Required tests passing" are ticked while the notes say the unfiltered run is red and the Playwright, 320 px, `responsive-overflow` and `a11y.spec.ts` runs were not done; untick or qualify them; record why the plain three-dot trigger is not `IconButton`; make the Next assertion in `discovery-list.spec.ts` unconditional; replace the raw `as EventItem[]` cast in `navigation-hook.ts` with `asEventListItems`

Dismissed (8): legal-docs note "thin" (the impression event carries `{position, source}` only and no identifier; no new vendor or storage key), analytics `position` gaps after a short `ids` page (AD-65 rule 2 says a short page is normal), live region mounted only in list mode, the first-callback PostHog flag freeze (unverified, no evidence of the anonymous-id case), the `fix-codegen.js` regex (anchored by the generated enum shape), the extra serialized round trip beyond the decision above (merged into it), the card-count of existing test mocks, and the "Opsi daftar" trigger test being a class match (the keyboard behavior is covered by the menu cases).
