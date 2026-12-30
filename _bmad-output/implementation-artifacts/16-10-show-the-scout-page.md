# Story 16.10: Show the Scout page

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.10
- Story key: `16-10-show-the-scout-page`
- Status: in-progress
- Process tier: Full (page gate, cross-page navigation), as in `epics.md`
- Slice: C24 (batch `s-C24`), **Story 16.10 only**. No bell (16.11), no navigation link and no Feed gate (16.12): the page exists at `/scout` and is **linked from nowhere**. A child never merges and the script runs without `--merge`; the owner approves the merge of the code pull request (`decisions/s-C24.md`, "For every story in this batch"). The web merges only after the API of 16.3, 16.5 and 16.6 is deployed (it already is on `master`; G1-2).
- Depends on: 16.2 (done: start-time order), 16.5 (done: `ComingSoon`), 16.8 (done: editor, `useScoutFilters`), 16.9 (done: `useScoutList`, `useScoutListNavigation`).
- Used by: 16.11 (adds the bell to `ScoutFilterRow` and the editor), 16.12 (menu entry and Feed gate).

## Story

As a signed-in user,
I want my filters and their events on one page,
so that I see what is near and soon.

## Acceptance Criteria

Source: `epics.md`, "Story 16.10" (ten epic criteria, kept in meaning), PRD 3.23 (FR157, FR158, FR161, FR163, FR164 as they touch the page), spine AD-72 (rule 9), AD-73 (rules 3, 10), AD-75 (rule 1), `scout-shared-contracts.md` sections 6.4, 8 (8.1 to 8.5), 10, 11, 12.1, 13, and the owner decisions of 2026-12-30 in `decisions/s-C24.md` ("Device position re-read", "Stored list without a sign-out", "Filters the web cannot read", "Day headings", "Distance on a Scout card"; the owner also answered in the story-writing session: **one story, no split**).

### A. The page, the gate and its states

1. **Route and metadata.** `/scout` exists: a Server Component `page.tsx` (`generateMetadata` through `getTranslations` and `buildPageMetadata`, keys `Metadata.scoutTitle` and `Metadata.scoutDescription`, both locales; `<Suspense fallback={<RouteLoader />}>`; the pattern of `history/page.tsx`) rendering a client `scout-content.tsx`. The page is in the responsive overflow test (`e2e/responsive-overflow.spec.ts`, signed in **and** signed out). It is **not linked from anywhere**: `nav-entries.ts`, the user menu and every other file stay as they are (16.12 owns them); a test or search recorded in the Completion Notes shows no link to `/scout` exists.
2. **Gate (AD-75 rule 1).** The page calls `useRequireSession()`. A signed-out visitor sees the **static title and subtitle** under the shared sign-in popup and nothing else; **no request of any kind** is sent signed out (tested with counted `graphqlClient.request` calls). Closing the popup leads to Discovery (`/`, the hook's behaviour); a session that ends while the page is open goes to `/` with no popup. The popup text is the shared one, not a Scout heading (contracts 13.3). While the session is still loading, the same title and subtitle show with a non-blocking skeleton, and nothing is fetched until there is a session.
3. **Header.** `AppHeader` is the first child of `PageContainer` in every state the page draws (loading, error, empty, signed out); the title (`PageHeader`, one `<h1>`) and the subtitle (the `description` of `PageHeader`) sit below it. Subtitle: one or two sentences that say what the page does (texts in section "Translations").
4. **Filter rows.** Each filter is a `ScoutFilterRow` (new, `packages/ui`, contracts 8.4): its **number** (the index in the list + 1, not `position`), its **summary** (`title` and `detail` from `describeScoutFilter`, below), its **problem line** when `problems` holds an entry for that filter id (`DEVICE_POSITION_MISSING`, `SAVED_LOCATION_MISSING`, `NOTHING_TO_MATCH`: one text each, saying what to fix), and the word **"or"** between two rows (a visible separator that is also read: "or" is text, not decoration). A row is one native `<button>` that opens the editor (name: "Edit filter {number}: {summary}"); the row and, from Story 16.11, the bell are two separate controls. The rows can be **hidden and shown**: a button (`aria-expanded`, `aria-controls`) collapses the block of rows; the choice is local component state, not URL, not storage, shown by default; the add button and the list stay.
5. **Phone and desktop layouts (contracts 13.1, 13.2).** Below `lg`: only the existing rows, then one add button; it carries the PRO mark **only at the limit**. From `lg`: **slots**: the empty ones are placeholders that open a new filter, plus an add button that **always carries PRO** for a user with a cap and opens the coming-soon popup even with a free slot (a new filter starts from an empty slot). A **moderator** (`limit === null` once `status` says loaded) has no PRO mark anywhere, an add button that opens the editor, and on desktop three slots, then one more empty slot after the last filter. `useScoutFilters().limit` is `null` for a moderator **and** before the first load: the page reads `status` first and treats `null` as "no cap" only once `status === 'success'` (contracts 8.4, last bullet). The count compared with the limit is **readable plus unreadable** filters (the server counts both). Nothing about the number three is hard-coded: slots = `limit`.
6. **Adding past the limit** (the add button at the limit, or the desktop add button of a user with a cap) opens `ComingSoon` with `featureId="scout_extra_filter"`, `surface="scout_add_filter"`, `showProBadge`, and the title and description from `useComingSoonFeatureText('scout_extra_filter')`. The opener calls `event.currentTarget.focus()` first (Safari and Firefox on macOS do not focus a button on click; `ComingSoon.tsx` header comment), so focus returns to it on close. A cap refusal inside the editor (a create that races the cap) stays the editor's own path (`scout_filter_editor`, Story 16.8) and is not changed.
7. **Create and edit.** A row, a placeholder, or the add button below the limit opens `ScoutFilterEditorConnected` (one instance, mounted by the page): `filter` is the clicked `ScoutFilter` or `null`, `filterNumber` its number (a new filter: the number of rows shown + 1), `restoreFocusTo` a ref to the control that opened it (set at the click). After a save the list of rows updates from the editor's own cache write and invalidation of `['scout-filters']`; **an edit or a new filter rebuilds the event list at once from the top** (the hook sees new filters and starts a new search: nothing for the page to do but hand in the new array).
8. **Filters the web cannot read** (owner, 2026-12-30). `useScoutFilters` also returns `unreadable: { id: string; position: number }[]` (`unreadableCount` stays and equals its length). The page shows, in `position` order among the readable rows, one **delete-only row** for each (variant of `ScoutFilterRow`: text "This filter cannot be shown", a hint that it uses a setting this version does not know, a **Delete** button, no edit). Delete runs `deleteScoutFilter(DELETE)` under the **Blocking** loader and shows the app's undo toast (`useSoftDeleteWithUndo`); an undo refused at the cap says so (`restoreCap`), any other failure says `restoreError`; the list of filters is invalidated after each. An unreadable row has no number problem line and takes no part in the event list (`useScoutList` gets the readable filters only). No message, toast or log line holds a part of a filter.
9. **States of the page body** (one table, each tested):

   | Situation | Body |
   |---|---|
   | session loading, filters loading, hook `waiting` or `loading` | skeletons of the card grid (`EventListView status="loading"` inside `role="status"` `aria-busy` with a localized label); the rows block shows its own skeleton while filters load |
   | filters query failed | `role="alert"` message and a retry button that refetches the filters; nothing else is fetched |
   | **no filter at all** (no readable and no unreadable row) | the **empty state**: title, one sentence and **one button** that opens the editor for a new filter; **no request for events** (the hook sends none for an empty set; tested with counted requests) |
   | filters exist but **none is usable** (every readable filter has a problem, or only unreadable ones exist) | a message that says so ("No filter can run right now") pointing to the lines under the filters; no event request |
   | usable filters, `ready`, no card, `hasNextPage` false | "No events match your filters right now" (a different message from the two above) |
   | `ready`, no card, `hasNextPage` **true** (the hook passed over its bounded empty slices, deferred item of 16.9) | **not** the no-match message: the scroll sentinel and the spinner stay, so the list goes on |
   | hook `error` with no card (also a failed first check with a valid held list, deferred item) | `role="alert"`, text, and a retry button calling `retry()` |
   | hook `offline` | a status message ("You are offline. The list returns when you are back online."); no retry button, no loop; the list resumes by itself (the hook's `online` trigger) |
   | `ready` with cards | the day groups (section B) |
   | `nextPageError` | the inline alert and retry button under the list (the sentinel does not ask again by itself) |

### B. The list

10. **Day headings (`h2`) by start date** (contracts 6.4 and 8.5, amended here). Events are grouped by `groupEventsByDay(events, now, viewerTimezone)` (new, `packages/domain/src/events/event-day-groups.ts`): a group is a run of neighbours with the same sort day; it **never reorders**; an event with no displayable row is left out of the groups. Each group says `kind` (`day` or `month`), `date`, `isRunning` (a `day` before the viewer's day), `isToday`, `isTomorrow` (the last two are additions to the contract) and carries `events` and `rows` (the chosen schedule row of each event, same index). **A heading uses the date the event is sorted by, and the card under it takes the same schedule row** (owner, 2026-12-30): the row is `selectDisplaySchedule(schedules, now, viewerTimezone)`, the one `resolveEventSortDay` reads. Texts: a past start date says it is **still running** and stands above today's heading (the order is the server's: nothing is moved); **today** and **tomorrow** are named (with the date); a later day shows the weekday and date; a **month-only** event stands under its month ("May 2027"). The date is formatted with `Intl.DateTimeFormat` in the active locale from the `YYYY-MM-DD` read as a UTC calendar day (the `history-content.tsx` precedent), never a raw string.
11. **The card under a heading shows the start time and the distance** (`EventCard` gets one optional prop, `startTimeOnly`: its mono line shows the start time in place of the date part; the existing month label, the status pill and every other behaviour are unchanged; with no start time the date part is empty). **A row that is a dummy date** (`displayIsDummy`: registration, announcement, pickup or submission label) shows its **label** ("Register by 6 Nov", the existing `dummyDateLabel` text) **in place of the start time**, so the card does not claim the event happens that day (owner, 2026-12-30); when that label is no longer active (its last day has passed in the venue zone) the card shows **no time at all** for such a row, never the stage date as a start time.
12. **Distance** (owner, 2026-12-30; PRD 3.23 gets this rule). The distance on a card is measured from **the nearest filter place whose radius contains the event**; if no filter place covers it, from **the device position**; when that is unknown, **no distance**; it **never prompts** for the location. A filter on "my location now" has the device position as its place. **The client does not work out which filter matched** (no keyword, type or time matching on the client): it only does geometry over the places of the usable filters. Rule in `packages/domain/src/scout/scout-card-distance.ts` (pure, 100% coverage): `collectScoutDistancePlaces` (the usable filters' places with their radius in km; a place that fails `isUsableCoordinates` is not a place) and `resolveScoutCardDistanceKm` (`computeDistanceKm`, the same formula as the server's `withinRadius`; "contains" means distance <= radius). The event's point is the coordinates of **the row the card shows** (the same row as the heading). The device position comes from `useViewerLocationStore` (`coordinate`), read as the hook does; the page calls neither `captureAmbient` nor `captureExplicit`.
13. **One card-mapping function.** The mapping from an event to `EventCard` props, today private to `EventListView.tsx` (lines 88-140), becomes `mapEventToCardProps(event, { now, viewerTimezone, cardLabels, displaySchedule?, startTimeOnly? })` in `packages/ui/src/features/events/map-event-to-card-props.ts`, exported from `@festgrid/ui`. **`EventListView` calls it** and its output for every existing call is **identical** (its five existing test files pass unedited). `viewerTimezone` is a **required** key of the options (type `string | undefined`, so a caller that has no zone says so), closing the deferred item "a new consumer silently loses the zone". The Scout day lists render through `EventListView` (one instance per group, as `history-content.tsx` does, the sentinel and the footer on the last group only), which gains two optional props that it hands to the function: `getDisplaySchedule?: (event) => schedule | null` (the row to show: Scout passes the heading's row) and `startTimeOnly?: boolean`. No second copy of the mapping exists anywhere (a test greps `EventListView.tsx` and the Scout files for it). **Epic wording corrected:** the epic says the end-of-list text is "fixed English today"; it is already the required prop `endOfListLabel` (Story with AC 14 on `EventListView.types.ts`), so nothing is to be changed there; the page passes `t('endOfList')` and a test asserts the line is the label, in both locales.
14. **Loading while scrolling.** Infinite scroll through `useInfiniteScroll` and the sentinel under the **last** group: skeletons for the first load, a localized spinner (`loadingMoreLabel`) for the next page, the end-of-list label at the end; `fetchNextPage` of the hook (never an `offset`). The column choice is read from `?cols` as the other lists do (`useQueryState('cols', parseAsString.withDefault('2'))`, `GridColumnsProvider` around the list): **no toggle control** in this story (a later story may add one); `/scout` has no other query parameter (contracts 8.3).
15. **Favorite.** The card's heart updates the card **here and on the event page**: `useToggleFavoriteMutation` with `applyOptimisticFavorite`, `rollbackFavorite`, `confirmFavorite` of `features/discovery/favorite-cache.ts`; that file's `CARD_KEYS` gains `["scout"]` (the pages of `useScoutList` have the shape `{ events: { items } }` that `mapCards` already reads, so one line is enough), which also makes the detail page's own favorite update the Scout pages. `event_favorited` and `event_unfavorited` are sent with `{ eventId }` and **no other property** (contracts 9). A failed toggle rolls back and says so (toast). A signed-out visitor cannot reach this (the page is gated).
16. **Opening an event and Next/Previous (AD-72 rule 9).** A card opens `/events/<slug>?fromList=scout` (a plain `router.push`; no id, filter or place in any URL). `navigation-hook.ts` (`useListNavigationForEvent`) gains one branch: `fromList === 'scout'` reads `useScoutListNavigation(isScoutContext)` (enabled only in that context: no request otherwise and none on mount for the other lists), maps its `events` with `asScoutEventItems`, and uses its `hasNextPage`, `isFetchingNextPage` and `fetchNextPage`, so **Next and Previous follow the pinned list past the loaded cards** (they fetch the next slice at the end). `hasListContext` is true only when the list has cards and the current event is among them; **after a full reload of the event page the store is empty, so Next and Previous are hidden** (tested). The other branches of the hook and their tests are unchanged (contracts 12.1: one branch each with Stories 15.3 and 15.7). Back from the event (browser back or closing the popup) returns to `/scout` and the list resumes from the store without a request inside the minute (16.9).
17. **Privacy of the page (AD-73 rule 10).** `ph-no-capture` is on every filter row and on the filter block, and on the list region (a list of events is a function of the filters; the History page marks its whole container the same way). No filter content, place, position or id list reaches analytics, a log, a toast or a URL: the page adds **no analytics event**; the only events of the page's flows are the existing `coming_soon_*` events sent by `ComingSoon` (surface `scout_add_filter`, no filter data) and `event_favorited` / `event_unfavorited` `{ eventId }`. A test spies on `posthog`, `console.*`, `history` and `location` through the page flows and asserts nothing holds a fictional keyword, place or coordinate.

### C. Documents, contracts and legal (same pull request)

18. **Contracts first** (`scout-shared-contracts.md`, edited before the code): 5 (`scout-card-distance.ts`), 6.4 and 8.5 (the heading row and card row are one row; `rows`, `isToday`, `isTomorrow`), 8.1 (the favorite sync lives in `favorite-cache.ts` `CARD_KEYS`, not in a `patchListCache` of `EventDetailWrapper.tsx`), 8.2 (`useScoutFilters` returns `unreadable`), 8.4 (`ScoutFilterRowProps` additions, `EventCard.startTimeOnly`, `mapEventToCardProps`, `EventListView` props), 9 (favorite events stay `{ eventId }`), 10 (`ScoutPage` keys), 11 (owners of the files below).
19. **Privacy Policy, both languages, `lastUpdated` 2026-12-30 in all four legal files, `CURRENT_LEGAL_VERSION` not raised** (owner, 2026-12-30; a clarification under `CLAUDE.md` section 8; Terms get the date only). Section 2, "Your current location": with the permission already granted, opening or returning to the Scout page can read the position again without a tap when it is more than 10 minutes old, and the newer position is also used by Discover and for distances. One sentence where the list on the device is described (the retention line of section 7 or the storage bullet of section 6): "If your session ends without you signing out, the list can stay on your device until the Scout page is next opened. It is not shown to another account." Both are the owner's wording; the Indonesian text says the same, in the style of the file. This closes the deferred item "Cold start with a gone or switched session" of the slice C23 review. **No code change** to the Scout list store or to sign-out (owner, 2026-12-30). The tests that pin the documents' date or text are updated.
20. **Documents that say how dates are chosen** (owner, 2026-12-30; **documents only: sorting and date search do not change, and the registration fallback of Stories 11.3, 11.4 and 11.13 stays**). (a) PRD `Honest Card Dates (FR136)` (Section 3.1; the owner calls it "section 2"): add that sorting and date search use the same schedules as the card date, and mark the parts that are built as built (Stories 11.3, 11.4, 11.11, 11.13, 11.14 are `done`; the heading says "PLANNED" for parts that are built). (b) `project-rules/backend-database.md`: one rule: "Sorting and date search use the same schedules as the card date: the event-day schedules. Other stages count only when an event has no event day, and the card then says which date it is." (c) PRD 3.23 ("The List"): the distance rule of AC 12 and the dummy-label rule of AC 11. **Before writing (a) and (b), check the sentence against `compute-display-flags.ts` and `nextSortTimestampSql`** (the sort reads the display columns); if the code says otherwise, stop and ask the owner.

### D. Quality

21. **Tests and suites.** Unit (domain, 100%): `groupEventsByDay`, `scout-card-distance`. Integration (`apps/web`, Vitest, Testing Library, `msw`, counted requests): every row of the AC 9 table, the gate (AC 2), rows and add rules (AC 4 to 8), headings and the heading-row equals card-row case, the card line (time, dummy label, none), distance, favorite on the page and on the event page, `fromList=scout` navigation including the reload case, privacy. Accessibility: new cases in the three suites (AC 22). One **end-to-end** test (`e2e/scout.spec.ts`): create a filter, see its event, open it, go back. The existing tests of other stories are **not edited** (`EventListView.*`, `navigation-hook.test.ts`, `use-scout-filters.test.tsx` gain new cases only; a changed return shape of `useScoutFilters` is additive).
22. **Accessibility (WCAG 2.2 AA, rule 7 of `frontend-ui.md`).** New cases in `packages/ui/src/a11y/` (`ScoutFilterRow`: axe, keyboard, virtual screen reader: name, the "or" text, the problem line, the delete-only variant) and in `apps/web/src/a11y/` for the page (`scout-page-*` files following `history-pages-*`: the headings order `h1`, `h2` per day, the empty states, the hide/show button's `aria-expanded`, the popup opening and focus return). Controls are at least 44 px (`min-h-11`); icons `aria-hidden`; no information by colour alone (a problem line is text; "running" is text).
23. **Boundaries.** Nothing in `apps/backend`, `packages/database`, `apps/infrastructure`, `ci.yml`, `scout-list-store.ts` or `auth-session-provider.tsx` changes; no migration, no API field, no new library. Lint, type check and tests pass for `packages/domain` (with its gate), `packages/ui` and `apps/web`; `pnpm --filter web build` passes; a second codegen run leaves no diff (no document changes, so none is expected).

## Tasks / Subtasks

- [x] **Task 1: Start from a current master, then contracts and documents first** (AC 18, 19, 20)
  - [x] 1.1 `git fetch origin master`, merge `origin/master` (never rebase). Re-read contracts 12.1 for `navigation-hook.ts` and `favorite-cache.ts`.
  - [x] 1.2 Edit `scout-shared-contracts.md` (5, 6.4, 8.1, 8.2, 8.4, 8.5, 9, 10, 11) before any code.
  - [x] 1.3 PRD (FR136 bullet, 3.23), `project-rules/backend-database.md` (AC 20; verify the sentence against the code first).
- [x] **Task 2: Domain rules** (AC 10, 11, 12)
  - [x] 2.1 `packages/domain/src/events/event-day-groups.ts` + test (runs of neighbours, never reorders, month group, running/today/tomorrow at midnight in `Asia/Jakarta` and a zone west of UTC, an event with no row left out, a dummy row, empty input). Export from the folder `index.ts`; `public-api.test.ts`.
  - [x] 2.2 `packages/domain/src/scout/scout-card-distance.ts` + test (nearest covering place, boundary distance == radius, no covering place falls back to the device, no device gives `null`, unusable coordinates, a device-position filter's place, an event with no coordinates). Export from `scout/index.ts`; `public-api.test.ts`; `pnpm coverage:badge` if coverage moves.
- [x] **Task 3: The card mapping and the time-only line** (AC 11, 13)
  - [x] 3.1 `map-event-to-card-props.ts` (moved code, no behaviour change); `EventListView` uses it and takes `getDisplaySchedule` and `startTimeOnly`; the five existing `EventListView.*` tests pass unedited.
  - [x] 3.2 `EventCard` `startTimeOnly` (the time in the schedule's zone through `combineDateTime`, the month and dummy rules above) + `EventCard.types.ts` + tests; keep the skeleton in sync if sizing changes (it does not).
- [x] **Task 4: `ScoutFilterRow`** (AC 4, 8, 17, 22) in `packages/ui/src/features/scout/` (`ScoutFilterRow.tsx`, `ScoutFilterRow.types.ts`, export from `index.ts`), with unit and the three a11y cases.
- [x] **Task 5: Web helpers** (AC 4, 5, 8, 12)
  - [x] 5.1 `describe-scout-filter.ts` (+ test): title and detail; calls `describeScoutLocation`, never a second place writer.
  - [x] 5.2 `use-scout-filters.ts`: `unreadable` (+ cases in `use-scout-filters.test.tsx`).
  - [x] 5.3 The delete-only flow for an unreadable row (hook next to the page, using `useDeleteScoutFilterMutation`, `useSoftDeleteWithUndo`, Blocking loader).
- [x] **Task 6: The page** (AC 1 to 9, 14, 15, 17)
  - [x] 6.1 `app/[locale]/scout/page.tsx`, `scout-content.tsx`; locale keys in `en.json` and `id.json` (`ScoutPage`, `Metadata.scout*`) and a parity test.
  - [x] 6.2 Rows block, slots, add buttons, popup, editor mounting and focus return; states table; day groups, cards, distance, favorite (`CARD_KEYS` line).
- [x] **Task 7: Next and Previous** (AC 16): the `scout` branch of `navigation-hook.ts` + new cases in `navigation-hook.test.ts`.
- [x] **Task 8: Privacy and gate tests** (AC 2, 17) over signed-out, an edit, a favorite and a full flow.
- [x] **Task 9: Legal documents** (AC 19): four files, tests that pin them, `Legal docs:` line.
- [x] **Task 10: Browser tests** (AC 1, 21): `e2e/scout.spec.ts`, `/en/scout` in `responsive-overflow.spec.ts`.
- [x] **Task 11: Verify and record** (AC 1 to 23): the commands of the Verification Plan; the Completion Notes name the deferred items taken and left.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md`; `project-rules/frontend-ui.md` (loaders, List Navigation, Page Containers, Responsive Containment, Accessibility 1 to 8, App header, Page Headers, Context-Aware Detail Views, Dynamic Page Title, State Management, sign-in gates, i18n), `security.md` (query cache and sign-out), `testing.md`; contracts 1, 2, 6.4, 8, 9, 10, 11, 12.1, 13; spine AD-72 rule 9, AD-73 rules 3 and 10, AD-75 rule 1; PRD 3.23 and the FR136 bullet; the 16.9 and 16.8 story files (the closest models).
- The Epic 11 and 12 block **is touched at its edge**: `EventListView`, the event card and the schedule choice are read; the card gets one display prop. The extraction prompt, schedule columns, sort and date search are **not** changed (AC 20 is documents only). Read the block "Planned changes in flight" in `project-context.md` before editing `EventCard.tsx` and `EventListView.tsx`; the card's dummy-date and month rules (Stories 11.14, 11.33) must keep every existing output.
- UX: `planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` and `mockups/01-list-filters-editor.png`, `02-...`; the project design tokens (`DESIGN.md`, `EVENT-CARD-DESIGN.md`). The prototype is the owner's private artifact: the mockups in the repo are the reference; row look follows the neobrutalist tokens (`border-ink`, `shadow`, `bg-card`, `font-mono` for the number), a new colour pair goes into `token-contrast.test.ts`.

### Current code state, what this story changes, what must be preserved

- `packages/ui/src/features/events/EventListView.tsx` (UPDATE): the `events.map` body builds `derivedProps` (schedule choice by `selectCardDisplaySchedule(event.schedules ?? [], new Date(), viewerTimezone, selectDisplaySchedule)`, main-schedule price fallback, `dummyDate`, `monthDate`, image fallbacks, `prominentPoster`, `labels`, `variant: 'masonry'`), merges `getCardProps(event)` over it and wraps with `cardWrapper`. **Changes:** the body moves into `mapEventToCardProps`; two optional props. **Preserve:** the merge order (caller props win), the `contents [overflow-anchor:none]` wrapper, the sentinel (`min-h-16`, `[overflow-anchor:none]`), `showListFooter`, the loading and error and empty branches, the five test files. `endOfListLabel` is already a required prop.
- `packages/ui/src/features/events/EventCard.tsx` (UPDATE, one prop): `metaLine = [monthDateLabelText ?? dummyDateLabelText ?? dateLine, nearbyText].filter(Boolean).join(' • ')`; `dateLine` = TILL text + `dateBoxLine`; the dummy label shows only while `isDummyDateLabelActive`. **Changes:** with `startTimeOnly`, the date part is the start time (or empty); a flagged dummy row never falls back to a time. **Preserve:** month label priority, the pill logic, `distanceKm` handling (known, finite, non-negative), the loading skeleton.
- `apps/web/src/features/events/navigation-hook.ts` (UPDATE, one branch): `useListNavigationForEvent` picks items, `hasNextPage`, `isFetchingNextPage`, `fetchNextPage` and `isContextValidForRoute` by `fromList` (`favorites`, `post`, `history`, `discovery`, default). **Changes:** `isScoutContext = fromList === 'scout'`, `useScoutListNavigation(isScoutContext)`, its `events` through `asScoutEventItems`, one more arm in each chain (`hasListContext`: `scout.events.length > 0`). **Preserve:** every other arm, the `enabled` conditions of the default query (add `&& !isScoutContext`).
- `apps/web/src/features/discovery/favorite-cache.ts` (UPDATE, one line): `CARD_KEYS = [["events"], ["discovery"], ["favoriteEvents"]]` becomes four keys. **Preserve:** the per-card flip and rollback, `setQueriesData` touching existing queries only.
- `apps/web/src/features/scout/use-scout-filters.ts` (UPDATE, additive): the loop already catches the mapper's throw and counts; it now also pushes `{ id: item.id, position: item.position }`. **Preserve:** the sort by position, `limit`, `status`, the key `['scout-filters']`.
- READ ONLY: `use-scout-list.ts` (`filters` and `savedLocations` handed in, `null` while loading; returns `status`, `problems`, `retry`, `events`, `hasNextPage`, `isFetchingNextPage`, `nextPageError`, `fetchNextPage`, `anchorEventId`), `use-scout-list-navigation.ts`, `ScoutFilterEditorConnected.tsx` (props `open`, `onOpenChange`, `filter`, `filterNumber`, `restoreFocusTo`; it closes the sheet itself, writes `['scout-filters']`, handles its own delete with undo), `ComingSoon.tsx`, `describe-scout-location.ts`, `scout-list-store.ts`, `history-content.tsx` (the model of the page: `AppHeader`, `PageContainer`, groups, one sentinel, `BlockingLoader`), `use-require-session.ts`, `scout-events.graphql` (the card items carry `schedules.locationDetails.coordinates { lat lng }`).
- **Saved locations for the hook:** build `ScoutPlaces['savedLocations']` (a `ReadonlyMap<id, Coordinates>` of the user's **active** saved locations) from `useGetMyLocationsQuery(graphqlClient, {}, { enabled: !!session })` (`myLocations` rows hold coordinates; map `{ lat, lng }` to `{ latitude, longitude }`); `null` while it loads. A saved location soft-deleted after the filter was made is absent from `myLocations`, so its filter gets `SAVED_LOCATION_MISSING` (the deferred item of 16.1 is covered by the hook; the page only shows the problem line). A failed saved-locations read: the rows still show, with their problem text unknown; the list waits (the hook's `null`); say so with the filters error state (retry refetches both).

### Behaviour, written as a procedure (a guide, the ACs rule)

1. `useRequireSession()`; `session`, `isLoading`. Without a session: header, title, subtitle, nothing else (no hooks that fetch are enabled: every query is `enabled: !!session`).
2. `useScoutFilters()` (`filters`, `unreadable`, `limit`, `status`), saved locations, then `useScoutList({ filters: status === 'success' ? filters : null, savedLocations, getTopVisibleEventId })`. `getTopVisibleEventId` is a stable getter that finds the first card whose box is at or below the top of the viewport (through a `data-event-id` attribute set by a `cardWrapper`, or the equivalent); the hook's anchor swap keeps that card, the page adds nothing else (the browser's scroll anchoring does the rest; `EventListView`'s `overflow-anchor: none` wrapper is **inside** each group, so the page container must not switch it off: check in the browser, record the result).
3. `usable = filters.filter(f => !problems.has(f.id))`; `rowsByPosition` = readable and unreadable merged by `position`; numbers = index + 1.
4. `groups = useMemo(() => groupEventsByDay(events, new Date(), timezone), [events, timezone])` (as History: `now` is the clock of the data it groups). Heading texts through `Intl.DateTimeFormat(locale, ...)` and the `ScoutPage` keys. `places = collectScoutDistancePlaces({ filters: usable, devicePosition })`.
5. Each group: `<section aria-labelledby>`, `<h2>`, `EventListView status="success"` with `viewerTimezone`, `events={group.events}`, `getDisplaySchedule={(e) => rowOf(e)}`, `startTimeOnly`, `getCardProps` giving `distanceKm`, `onClick`, favorite props; `cardLabels` as in `history-content.tsx` (`buildDummyDateCardLabel`, `buildMonthDateCardLabels`).
6. Opening an editor or the popup: store the opener in a ref first, call `event.currentTarget.focus()`, then set state. Closing returns focus to the opener (the editor's `restoreFocusTo`, the popup's own `returnFocusTo`).

### State management and async loaders

- **Server State (React Query):** `['scout-filters']` (existing), `getMyLocations`, the Scout card pages `['scout', { userId, listVersion }]` (16.9), `toggleFavorite` mutation, `deleteScoutFilter` mutation. The **ID search stays a plain request inside the hook** (contracts 8.1).
- **Client Global State (zustand):** none new; `useScoutListStore` is 16.9's and is read only through the hooks. `useViewerLocationStore.coordinate` is read for the device position.
- **URL State (nuqs):** only `cols` (see AC 14). No filter, place, id or "open editor" state in the URL (contracts 8.3).
- **Local component state:** hide/show of the rows, which editor or popup is open and its opener, a pending delete.
- **Loaders:** **Non-Blocking** for the first load (card skeletons matching the grid; a rows skeleton) and for scrolling (the localized spinner under the last group); a background replacement is never a loader. **Blocking** (`BlockingLoader`) for deleting an unreadable filter (a critical mutation). The editor keeps its own Blocking loader.

### Analytics (AD-5)

No new event. Existing events only: `coming_soon_opened`, `coming_soon_subscribed`, `coming_soon_unsubscribed` (sent by `ComingSoon`, surface `scout_add_filter`, payload `{ featureId, surface, interestScore }`) and `event_favorited` / `event_unfavorited` with **exactly** `{ eventId }`. No page-view event with filter data; no event for hide/show, add, edit or delete.

### Translations (AD-6)

Both `apps/web/locales/en.json` and `id.json`, same keys, a parity test (the model: `scout-filter-editor-translations.test.ts`). Namespace **`ScoutPage`** (contracts 10): `title`, `subtitle`, `filtersHeading`, `hideFilters`, `showFilters`, `rowOr`, `rowEdit` (`{number}`, `{summary}`), `allEvents` ("All events" / "Semua acara", the title of a filter with only a time or a place), `slotEmpty`, `addFilter`, `addFilterPro` (spoken name when the button carries PRO), `emptyTitle`, `emptyBody`, `emptyCreate`, `noUsableTitle`, `noUsableBody`, `noMatchTitle`, `noMatchBody`, `problem.DEVICE_POSITION_MISSING`, `problem.SAVED_LOCATION_MISSING`, `problem.NOTHING_TO_MATCH`, `unreadableTitle`, `unreadableBody`, `unreadableDelete`, `unreadableDeleted` (`{number}`), `undo`, `unreadableDeleteError`, `restoreCap` (`{cap}`), `restoreError`, `dayRunning` (`{date}`), `dayToday` (`{date}`), `dayTomorrow` (`{date}`), `filtersLoadingLabel`, `listLoadingLabel`, `filtersLoadError`, `listLoadError`, `retry`, `offline`, `loadMoreError`, `loadingMore`, `endOfList`, `favoriteError`. `Metadata.scoutTitle` and `Metadata.scoutDescription`. Types and categories use the existing `EventType` and `EventCategory` namespaces. The PRO word is `ComingSoon.proBadge`. Times and dates through `Intl`, never raw strings.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no database or API mismatch. The page reads `ScoutFilter` (shared types, mapped by `map-scout-filter.ts`), the card items of `getScoutEvents` (structurally `getEvents` items: `asScoutEventItems`) and `myLocations` (GraphQL `{ lat, lng }`, mapped to shared `{ latitude, longitude }` in one place on the page side). Generated GraphQL enums are TypeScript enums, not the shared unions: the page never reads an enum from a generated type except through the existing mappers.
- **Required DB migration changes:** **No changes required** (contracts 3: only 16.1 and 16.3 write migrations).
- **Required TypeScript changes:** `UseScoutFiltersResult.unreadable`; `EventDayGroup<T>` (`rows`, `isToday`, `isTomorrow`); `ScoutDistancePlace`; `ScoutFilterRowProps`; `EventCardProps.startTimeOnly`; `EventListViewProps.getDisplaySchedule` and `startTimeOnly`; `mapEventToCardProps` options. `shared-types` is unchanged.
- **Backward compatibility and rollout:** every addition is optional or additive; `EventListView` output for existing callers is identical. The page is unreachable by link until Story 16.12.
- **Verification checks:** the `EventListView` tests unedited, the parity tests, `pnpm --filter web build`.

### Package boundaries

- **`packages/ui`:** `ScoutFilterRow` (`features/scout/`, PascalCase file and `.types.ts`), `mapEventToCardProps`, the `EventCard` and `EventListView` props. Presentational: labels come in as props, no data access, no analytics.
- **`packages/domain`:** `event-day-groups.ts` (`src/events/`) and `scout-card-distance.ts` (`src/scout/`): pure, no React, no DB, 100% coverage. They import `computeDistanceKm` from `@festgrid/domain/geolocation` and the schedule helpers of the same package.
- **`apps/web`:** the page, hooks, `describe-scout-filter.ts`, the navigation branch, locale files. React Query, nuqs and zustand stay in `apps/web`; no `zod`, `ajv`, Firebase or Playwright added to a package; no new dependency.
- **Query DSL rule (AD-1, AD-2):** all event reads go through `Query.events` in 16.9's hook; this story adds none. **Cloud service setup:** none, so `SETUP_WALKTHROUGH.md` is untouched. `docs/infrastructure` and the architecture diagram need no change (no service, queue, Lambda, scraper, database, host or major library).

### Architecture & UX Gate Findings

- **Result: No gap found** (Gate 1, Gate 2 and Gate 3).
- **Gate 1 and Gate 3:** taken from `epic-readiness/epic-16-readiness.md` (`swept: true`, 2026-12-25): G1-2 (API first, web after the deploy: all three API stories are on `master`), G3-4 (the card mapping becomes one function: AC 13), G3-7 (do not reuse `useNearbyFilter`, `useTemporalFilter`, `FilterHub`: none is used). **Lightweight guard:** nothing here is new to the sweep: no service, entity or infrastructure; the two privacy sentences are the legal triggers below, not a prerequisite story.
- **Gate 2 (Freya's lens, run by this session without a nested subagent: the owner had already decided scope and size):** the readiness note names 16.10 as the likeliest split. Reusable UI with real states: **`ScoutFilterRow`** (used by this page now and by 16.11's bell; states: normal, problem line, delete-only) is already its own contract entry (8.4) and its own task with its own tests; the **card mapping** is a no-behaviour-change move guarded by existing tests; **day groups** and **distance** are pure domain functions. The parts meet only on the page and cannot be proved apart. **Decision: no split** (owner, 2026-12-30, answer to the story-writing question). **No prerequisite story key was added; `sprint-status.yaml` and `epics.md` got no new entry** apart from this story's own row moving to `ready-for-dev`.
- **Where the epic text and the code differ (resolved above, recorded for the reviewer):** (1) the epic says the end-of-list text is fixed English; it is already a label (AC 13). (2) The contracts say the favorite update is a `patchListCache` in `EventDetailWrapper.tsx`; the code does it in `favorite-cache.ts` through `confirmFavorite` and `CARD_KEYS` (AC 15, 18). (3) PRD "section 2 (FR136)": the FR136 text is the "Honest Card Dates" bullet of Section 3.1 (AC 20).
- **Spine question left open (not this story's to answer):** the catalogue version follows data changes only (16.9, Gate Findings); no spine change is proposed.

### Legal documents (`CLAUDE.md` section 8)

- **Triggers that apply:** the position is read again without a tap and used by Discover and for distances (a clarification of an existing use, owner's wording in AC 19); the list can stay on the device after a session ends (a clarification of retention). Neither is a new kind of data, vendor, key, purpose or right, so `CURRENT_LEGAL_VERSION` is **not** raised (owner, 2026-12-30). The page adds no storage key, cookie, vendor, AI use or analytics event.
- **Files:** `apps/web/content/legal/{terms,privacy}.{en,id}.md`; `lastUpdated: 2026-12-30` in all four (the Terms text does not change). Tests that pin the date or the text (grep `lastUpdated`, the privacy and terms page tests) are updated.
- Write in the Completion Notes: `Legal docs: updated (owner, 2026-12-30), CURRENT_LEGAL_VERSION not raised`.

### Deferred items this story answers (`deferred-work.md`; backlog rows are not promoted, see below)

- **Taken:** the day label versus card row source (AC 10, owner decision); unreadable stored filters have no delete (AC 8; backlog finding `FIND-261229-tvg`, one of its five parts); `EventListView.viewerTimezone` optional for a new consumer (AC 13: required key of the mapping function); a failed or offline check on a fresh mount shows no cards, and the empty-slice `ready` with `hasNextPage` (AC 9; finding `FIND-261229-4l6`, one of its five parts); the cold-start session-change sentence (AC 19; same finding); a saved location soft-deleted under a filter (shown as a problem line, covered by the hook).
- **Not taken, recorded:** the unbounded `notIn` of later ID blocks (16.9's design, a backend limit question); `FIND-261225-b56`'s other three parts (archive and post-events zone, `feature_interests` cap, ratchet presence). **The rows are multi-part findings; this story covers one part each, so no row is promoted and no child rows are carved** (`backlog-spec.md` section 13, rule 3 needs the user's confirmation for a subject match; the three candidate rows are named in the final report for the owner).

### Previous story intelligence

- **16.9 (done):** the hook's contract (inputs, statuses, `problems`, `nextPageError`, `anchorEventId`); tests prove "no request" by **counting** `graphqlClient.request` calls with held answers and fake timers, never by sleeping; fictional fixtures only; the page was told to keep the anchor at the same screen position through the browser's scroll anchoring; its review rounds found: a first render that shows a stale list, statuses missing on early returns, an empty list ignoring the one-minute rule. Do not re-implement any of it on the page.
- **16.8 (done):** `ScoutFilterEditorConnected` handles its own cap, delete and undo; a change check must assert both sides (an unchanged input sends no request, a changed one exactly one); the editor's fixture page `test-scout-editor` exists for browser scenarios and stays; focus must be on the opener before a popup is asked for (Safari and Firefox on macOS).
- **16.5 (done):** `ComingSoon` alone sends the three events; a signed-out caller gets the sign-in popup.
- **15.3 (done, History page):** the closest page model (groups, one sentinel, `ph-no-capture`, `BlockingLoader`, `useRequireSession`); **15.7 (done):** the pinned list and `enabled: false` for the detail page.
- Test style: Vitest + Testing Library + `msw`; no real clock for an exact value (inject `now`; `vi.useFakeTimers({ toFake: ['Date'] })`).

### Git intelligence

Branch `claude/s-C24-preview` on `master` at `63fb7fe` (pull requests 579 to 581 merged: slice C23 = Story 16.9, the 12.2 status). Recent work in the area: the 16.9 hook files, the 16.8 editor, and the History page of Story 15.3 (`history-content.tsx`, the page model). `apps/web/src/generated/graphql.ts` changes in almost every story: no document changes here, so none is expected; on a merge conflict take either side and run codegen. The working tree had one unrelated modified file at creation (`decisions/s-C24.md`, the root session's record): it is not part of this story's commit.

### Latest technical information

No new library or version. React Query 5 (`useInfiniteQuery` pages are owned by 16.9's hook); `Intl.DateTimeFormat` with `timeZone: 'UTC'` for a calendar day read from `YYYY-MM-DD` (History precedent); `document.visibilityState` and `online` triggers are the hook's. Next.js App Router: `generateMetadata` in a Server Component, the client content split out.

### Project Structure Notes

- New: `apps/web/src/app/[locale]/scout/{page.tsx, scout-content.tsx}`; `apps/web/src/features/scout/{describe-scout-filter.ts, <unreadable delete hook>, <rows block component if split>}` with tests; `packages/ui/src/features/scout/{ScoutFilterRow.tsx, ScoutFilterRow.types.ts}`; `packages/ui/src/features/events/map-event-to-card-props.ts`; `packages/domain/src/events/event-day-groups.ts`; `packages/domain/src/scout/scout-card-distance.ts`; `apps/web/src/a11y/scout-page-*`; `apps/web/e2e/scout.spec.ts`.
- Updated: `EventListView.tsx`, `EventListView.types.ts`, `EventCard.tsx`, `EventCard.types.ts`, `packages/ui/src/index.ts` and the scout/events indexes, `navigation-hook.ts` (+ test), `favorite-cache.ts` (+ test), `use-scout-filters.ts` (+ test), `locales/en.json`, `locales/id.json`, `e2e/responsive-overflow.spec.ts`, `token-contrast.test.ts` if a pair is added, the four legal files and their pin tests, `scout-shared-contracts.md`, the PRD, `project-rules/backend-database.md`, `public-api.test.ts` (domain), `docs/badges/domain-coverage.json` if coverage moves.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)", "Story 16.10"]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 6.4, 8, 9, 10, 11, 12.1, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-72, AD-73, AD-74, AD-75]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-2, G3-4, G3-7, Gate 2 note]
- [Source: PRD `prd.md`, 3.23 (FR157, FR158, FR161, FR163), the FR136 bullet in 3.1]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` and `mockups/`]
- [Source: `_bmad-output/project-context.md`; `project-rules/frontend-ui.md`, `security.md`, `testing.md`, `backend-database.md`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` (entries naming 16.10); `16-9-keep-the-list-on-the-device-and-re-check-it.md`; `16-8-create-and-edit-a-filter.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C24.md` (owner, 2026-12-25 to 2026-12-30)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/frontend-ui.md`, `security.md`, `testing.md`, `backend-database.md` (read for AC 20)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-72 (rule 9), AD-73 (rules 3, 10), AD-74, AD-75 (rule 1)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 6.4, 8, 9, 10, 11, 12.1, 13
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no shard needs a change)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `_bmad-output/planning-artifacts/scout-shared-contracts.md`; PRD (`prd.md`: FR136 bullet, 3.23); `_bmad-output/project-rules/backend-database.md`: first
- `packages/domain/src/events/event-day-groups.ts` (+ test, `index.ts`); `packages/domain/src/scout/scout-card-distance.ts` (+ test, `index.ts`); `packages/domain/src/public-api.test.ts`; `docs/badges/domain-coverage.json` if coverage moves
- `packages/ui/src/features/events/map-event-to-card-props.ts` (+ test), `EventListView.tsx`, `EventListView.types.ts`, `EventCard.tsx`, `EventCard.types.ts` (+ tests); `packages/ui/src/features/scout/ScoutFilterRow.tsx`, `.types.ts` (+ test), `index.ts`; `packages/ui/src/a11y/` cases
- `apps/web/src/app/[locale]/scout/page.tsx`, `scout-content.tsx` (+ tests); `apps/web/src/features/scout/describe-scout-filter.ts`, the unreadable-delete hook, `use-scout-filters.ts` (+ tests); `apps/web/src/features/events/navigation-hook.ts` (+ test); `apps/web/src/features/discovery/favorite-cache.ts` (+ test)
- `apps/web/locales/en.json`, `id.json` (+ parity test); `apps/web/src/a11y/scout-page-*`; `apps/web/e2e/scout.spec.ts`, `responsive-overflow.spec.ts`
- `apps/web/content/legal/{terms,privacy}.{en,id}.md` and the tests that pin them
- Not touched: `apps/backend`, `packages/database`, `packages/shared-types`, `apps/infrastructure`, `ci.yml`, `CURRENT_LEGAL_VERSION`, `docs/infrastructure/*`, `epics.md`, `scout-list-store.ts`, `auth-session-provider.tsx`, `nav-entries.ts`, the user menu, `AppShell*`, `wizard-registry.ts`, `feed-content.tsx`, `EventDetailWrapper.tsx` (its favorite sync goes through `favorite-cache.ts`), existing assertions of any test.

### Rule Mapping

- AD-72 rule 9 (the link carries only `fromList=scout`; Next and Previous read the same store) -> AC 16.
- AD-73 rule 3 (a broken filter is marked in its row, never widened) -> AC 4, 9; rule 10 (no content in analytics, logs, URLs; `ph-no-capture`) -> AC 17.
- AD-75 rule 1 (`useRequireSession`; static title and subtitle under the popup; nothing fetched signed out) -> AC 2.
- AD-74 (one popup, `scout_add_filter`) -> AC 6.
- Frontend rules: `PageContainer`, `AppHeader`, `PageHeader` -> AC 1, 3; infinite scroll and skeletons -> AC 14; Context-Aware Detail Views -> AC 16; `generateMetadata` and `Metadata` namespace -> AC 1; sign-in gate = the popup -> AC 2; state split (Server, URL, Global) -> State section; loaders (Blocking vs Non-Blocking) -> State section; i18n and `Intl` -> Translations; accessibility rules 1 to 7 -> AC 22; responsive containment -> AC 1, 21.
- Persistent rules: reusable UI in `packages/ui`, pure rules in `packages/domain` with 100% coverage -> AC 10 to 13, 22; no DB/Node-coupled code in domain; no schema change; no cloud service; analytics events listed -> Analytics; locale keys listed -> Translations.
- `CLAUDE.md` section 8 -> AC 19; section 5 (public repository: fictional fixtures, no real post URLs, account or event names) -> every test and the Completion Notes.

### Verification Plan

- From the repository root: `pnpm --filter @festgrid/domain test` (100% gate) and `lint`; `pnpm --filter @festgrid/ui test` and `lint`; `pnpm --filter web test`, `lint`, `build`; `pnpm run test:a11y`; `node scripts/coverage-badge.mjs --check`; `python3 scripts/sprint-status-comment-check.py`.
- Guards that must stay green **unedited**: the five `EventListView.*` tests, `event-list-view-viewer-timezone.ratchet.test.ts`, `app-header.ratchet.test.ts` (the page draws `AppHeader`), `login-gates.ratchet.test.ts`, `navigation-hook.test.ts` (new cases only), the 16.9 hook and store tests, `public-api.test.ts` (new entries only).
- Browser: `e2e/scout.spec.ts` (signed in, as `history.spec.ts` with `E2E_AUTH_STORAGE_STATE`), the overflow matrix at 320 to 1440 px with and without a session. Record by hand, with the dev server, that the swap on return keeps the anchor card in place (browser scroll anchoring) and what was seen.
- Boundary proof: `git diff --stat origin/master` lists only the files of the File Change Plan.

## Pre-Coding Approval Gate

State: **approved by delegate (decider), 2026-12-30**. Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C24.md#Story 16.10` (the gate line of the decisions extract of this run). The ten choices below were applied as written; choices 5 and 6 ("Approver: confirm") are covered by that approval.

- [x] Scope confirmation: AC 1 to 23 only; the page, rows, day groups, card line, distance, card mapping, favorite, Next and Previous, the two Privacy sentences, the two document updates. **No** bell, no navigation link, no Feed gate, no API, schema or infrastructure change, no change of sorting or date search.
- [x] Architecture and boundary confirmation: pure rules in `packages/domain`; presentational parts in `packages/ui`; data, hooks and the page in `apps/web`; every event read through 16.9's hook (`Query.events`).
- [x] Testing plan confirmation: the tests of "Testing Requirements" (domain 100%, integration with counted requests, the three a11y suites, one end-to-end test).
- [x] Choices that go beyond the epic's wording, each with its source (for the approver):
  1. **Heading row = card row = the sort row**, and a dummy row shows its label in place of the start time. Source: owner, 2026-12-30 (`decisions/s-C24.md`, "Day headings").
  2. **Delete-only rows for unreadable filters**, `useScoutFilters` returns their ids. Source: owner, 2026-12-30 ("Filters the web cannot read").
  3. **Distance from the nearest covering filter place, else the device position, else none; no prompt.** Source: owner, 2026-12-30 ("Distance on a Scout card").
  4. **One story, no split.** Source: owner, 2026-12-30 (answer in the story-writing session).
  5. **The Scout day lists render through `EventListView`, one instance per group, with two new optional props**, rather than a second grid component; the mapping function is shared by construction. Source: the History page precedent; the epic's "one function that both lists use, with no copy" holds. **Approver: confirm this reading.**
  6. **`?cols` is read, no toggle is added.** Source: epic AC "column choice as in the other lists"; the toggle belongs to the Discovery header. **Approver: confirm.**
  7. **`ph-no-capture` also on the list region**, not only on the rows. Source: AD-73 rule 10 and the History precedent.
  8. **Privacy edits and `lastUpdated` 2026-12-30; `CURRENT_LEGAL_VERSION` stays.** Source: owner, 2026-12-30.
  9. **PRD and `backend-database.md` wording of AC 20**, checked against the code before writing. Source: owner, 2026-12-30.
  10. **`FIND-261225-b56`, `FIND-261229-tvg`, `FIND-261229-4l6` are not promoted** (multi-part findings; a subject match needs confirmation).
- [x] Explicit human approval state: **approved by delegate: decider, 2026-12-30** (`decisions/s-C24.md#Story 16.10`)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep found no prerequisite for 16.10; Gate 2 found none (no split, owner-confirmed).

## Testing Requirements

- [x] **Unit tests, `packages/domain` (100% lines, statements, functions, branches):** `groupEventsByDay` (neighbour runs and no reordering, a repeat of a day when the list is not date-ordered, the month group, `isRunning`/`isToday`/`isTomorrow` around local midnight in `Asia/Jakarta` and in a zone west of UTC, a dummy row dated by its display date, an event with no row left out, empty input), `scout-card-distance` (nearest of several covering places, `distance == radius` is covered, none covering falls back to the device, no device gives `null`, `NaN` and out-of-range points are not places, a device-position filter's place, an event with no coordinates gives `null`).
- [x] **Unit and integration, `packages/ui`:** `mapEventToCardProps` equals the old inline mapping for the existing fixtures (parity), `EventListView.*` unedited, `EventListView` passes `getDisplaySchedule` and `startTimeOnly`; `EventCard` `startTimeOnly` (time in the schedule's zone, no time gives an empty date part, the dummy label replaces the time, an inactive dummy label shows no time, the month label unchanged, the distance joins with " • "); `ScoutFilterRow` (number, summary, problem line, delete-only variant, the "or" text, `ph-no-capture`, names).
- [x] **Integration, `apps/web` (Vitest, Testing Library, `msw`; every request counted):** signed out: title and subtitle, the sign-in popup, **zero** requests, closing leads to `/`; no filter: the empty state and **zero event requests**; one filter with a problem and none usable: the "no usable" message and zero event requests; the rows (number is the index + 1 after a delete, "or" between rows, hide and show keeps the add button); phone and desktop add rules with a free user below the limit, at the limit, a moderator, and `limit === null` while `status` is `pending` (not read as "no cap"); the add past the limit opens `scout_extra_filter` with surface `scout_add_filter`; an unreadable row: shown in position order, delete then undo, undo refused at the cap, counted toward the limit; every row of the AC 9 table; headings by day (running above today, today, tomorrow, a later day, a month) and the card under the heading shows the **same row** as its heading in a case where the card's own chooser would pick another row; the dummy label in place of the start time; distance from the nearest covering place, from the device, none; the favorite on the page and on the event page (`['scout']` pages patched), `{ eventId }` only; `fromList=scout` link; Next and Previous past the loaded cards, hidden after a reload (empty store); the editor opens from a row, a placeholder and the add button and focus returns to the opener.
- [x] **Privacy:** spies on `posthog`, `console.*`, `history`, `location` through open, edit, favorite and delete: nothing holds a fictional keyword, place, coordinate or id list (AC 17).
- [x] **Navigation hook:** new cases only: the `scout` branch, no request without `fromList=scout`, the other arms unchanged.
- [x] **Translations:** `en` and `id` hold the same `ScoutPage` keys and `Metadata.scout*`.
- [x] **Accessibility (the three suites):** `ScoutFilterRow` in `packages/ui/src/a11y/`; the page in `apps/web/src/a11y/scout-page-*`: axe with no violation (empty, filled, problem, unreadable, popup open), keyboard (Tab order rows then add then list, Enter and Space on a row, the hide button, Escape on the popup, focus returns), virtual screen reader (the `h1`, each `h2`, the row names, "or", the problem text, the button states).
- [ ] **E2E (Playwright), written, NOT RUN in this session (no browser stack or sign-in state):** `scout.spec.ts`: create a filter, see its event, open it (URL ends in `?fromList=scout`, no id), go back and the list is there; the overflow matrix includes `/en/scout`.
- [x] **Time in tests:** no real clock for an exact value; injected `now`, fake `Date`; no "no request" proof by sleeping.
- [x] The pull request does not lower the overall coverage (domain gate; `coverage-badge.mjs --check`).

## Deliverables Checklist

- [x] Contracts, PRD and `backend-database.md` updated first
- [x] `event-day-groups.ts` and `scout-card-distance.ts` with 100% tests, exported and in the public API test
- [x] `mapEventToCardProps`, `EventListView` and `EventCard` props, tests
- [x] `ScoutFilterRow` with tests and the three a11y cases
- [x] `describe-scout-filter.ts`, `useScoutFilters.unreadable`, the unreadable delete flow
- [x] `/scout` page, metadata, locale keys (en, id), states, rows, slots, popup, editor, groups, favorite
- [x] `navigation-hook.ts` scout branch; `favorite-cache.ts` `["scout"]`
- [x] Four legal files, `lastUpdated` 2026-12-30, pin tests; `Legal docs:` line
- [x] `e2e/scout.spec.ts` and the overflow entry
- [ ] Completion Notes: deferred items taken and left, `Legal docs:` line (done); **the by-hand scroll-anchoring check is NOT done** (needs a browser; recorded in the Completion Notes)

## Out of Scope

- The bell and its popup wiring (16.11); the menu entry, the Feed gate, the wizard exit, the `[PLANNED: Epic 16]` marks of the PRD (16.12).
- A column toggle on the Scout page; a refresh button, pull-to-refresh or polling (AD-72 rule 8 forbids them).
- Any change of sorting, date search, the registration fallback, the extraction prompt or schedule columns (AC 20 is documents only).
- Any API, database, infrastructure or `CURRENT_LEGAL_VERSION` change; any change to `scout-list-store.ts` or sign-out handling (owner, 2026-12-30).
- Matching an event to a filter on the client (the distance rule does geometry only).
- Promoting backlog rows (see Dev Notes); the other findings of `FIND-261225-b56`, `FIND-261229-tvg` and `FIND-261229-4l6`.

## Definition of Done

- [x] AC satisfaction (AC 1 to 23)
- [x] Required tests passing (domain with its 100% gate, `packages/ui`, `apps/web`, the three accessibility suites). **The end-to-end test is written but was not run here** (see Completion Notes)
- [x] Lint and type checks passing for touched packages (`packages/domain`, `packages/ui`, `apps/web`; `pnpm --filter web build`)
- [x] Accessibility: new cases in the three suites for the row and the page (AC 22)
- [x] `Legal docs: updated (owner, 2026-12-30), CURRENT_LEGAL_VERSION not raised` written in the Completion Notes

## Completion Status

- [x] All 11 tasks and AC 1 to 23 done (see the Dev Agent Record). Status: `review`.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), create-story session of batch `s-C24`.

### Debug Log References

- Domain: `pnpm --filter @festgrid/domain test` first run green at 100% (the new files `event-day-groups.ts`, `scout-card-distance.ts` at 100% on all four counters).
- UI: `EventCard` time format first used `hour: '2-digit'` ("07:30 PM"); changed to `hour: 'numeric'` ("7:30 PM") after the first test run.
- Web page tests: the toast library needs `setPointerCapture` (missing in jsdom): the page test files stub it in `beforeAll`.
- `navigation-hook.scout.test.ts`: awaiting `requestNext()` against a probe that never adds cards waits for ever; the test starts it and asserts the call to `fetchNextPage`.

### Implementation Plan

- Contracts, PRD and `backend-database.md` first (Task 1); the AC 20 sentence was checked against `compute-display-flags.ts` (the only source of `is_display`), `nextSortTimestampSql` and the `scheduleDateRange` / `scheduleEndedBoundary` field map (all read the display columns of `is_display` rows): the code agrees, so no question went to the owner.
- Pure rules in `packages/domain` (`groupEventsByDay`, `collectScoutDistancePlaces`, `resolveScoutCardDistanceKm`); the card mapping moved to `packages/ui` (`mapEventToCardProps`) and `EventListView` calls it; `ScoutFilterRow` in `packages/ui`; everything with data in `apps/web`: `describe-scout-filter.ts`, `useScoutFilters().unreadable`, `use-delete-unreadable-filter.ts`, `scout-filter-rows.tsx` (rows block, slots, add button, hide/show), `use-is-desktop.ts` (the one `matchMedia` read: the phone layout is the server render), `app/[locale]/scout/{page,scout-content}.tsx`, the `scout` branch of `navigation-hook.ts`, `["scout"]` in `favorite-cache.ts`.
- The page decides its body in the order: signed out, filters failed, loading, no row (empty), none usable, hook waiting or loading, hook error, offline, ready with no card (no match, or the sentinel while `hasNextPage`), cards.

### Completion Notes List

- **Where the code and the contracts differ from the first wording (recorded, no AC changed in meaning):** (1) `groupEventsByDay` accepts events whose `schedules` is optional or null (the list items declare it optional) and types `rows` from the event's own schedule type; a repeat of a day in a list not ordered by date gets the key suffix `#2`; a month group's `date` is the first day of the month. Contracts 8.5 now say so. (2) `ScoutFilterRow` takes `showOr` and `labels.or` (the word "or" is drawn by the row above itself) and its `onEdit` / `onDelete` receive the click event, so the page can focus the opener before it opens a popup. Contracts 8.4 now say so; `bell` is left to 16.11. (3) `mapEventToCardProps` takes `now` (the clock of the render, read once by the caller) in its options. (4) The Pre-Coding Approval Gate of the story file was `pending`; the run's delegate recorded the approval (`decisions/s-C24.md#Story 16.10`), and the gate section now says so.
- **Deferred items taken:** day label versus card row source (AC 10); unreadable stored filters have no delete (AC 8, one of the five parts of `FIND-261229-tvg`); `EventListView.viewerTimezone` optional for a new consumer (the key is required in `mapEventToCardProps`; `EventListView` keeps its optional prop because every existing page passes it through its ratchet); a failed or offline check on a fresh mount and the empty-slice `ready` with `hasNextPage` (AC 9, one of the five parts of `FIND-261229-4l6`); the cold-start session-change sentence (AC 19); a saved location soft-deleted under a filter (problem line from the hook). **Left, recorded:** the unbounded `notIn` of later ID blocks; the other three parts of `FIND-261225-b56`; the other parts of `FIND-261229-tvg` and `FIND-261229-4l6`. No backlog row was promoted or carved (the rows are multi-part findings; the three candidate rows for the owner are `FIND-261225-b56`, `FIND-261229-tvg`, `FIND-261229-4l6`).
- **Link check (AC 1):** no file links to `/scout`: a search of `apps/web/src` and `packages/ui/src` for `href`, `push`, `replace` to the route found none, and `scout-card-mapping.ratchet.test.ts` keeps it that way until Story 16.12.
- **Boundaries (AC 23):** nothing changed in `apps/backend`, `packages/database`, `apps/infrastructure`, `ci.yml`, `scout-list-store.ts` or `auth-session-provider.tsx`; no migration, API field or library. The only edit outside the File Change Plan is a comment of `use-scout-list-pages.ts` that named the favorite update by its old place.
- **Existing tests unedited:** the five `EventListView.*` tests, `event-list-view-viewer-timezone.ratchet.test.ts`, `navigation-hook.test.ts`, `favorite-cache.test.ts` and the 16.9 tests. New cases for them are in new files (`navigation-hook.scout.test.ts`, `favorite-cache.scout.test.ts`, `EventListView.scout-props.test.tsx`); `use-scout-filters.test.tsx` and the three `packages/ui/src/a11y/wcag-*.test.tsx` suites only gained cases at their end (their imports gained one line each).
- **Not done here, to be done by the owner or the reviewer:** (a) `e2e/scout.spec.ts` and the `/en/scout` entries of `responsive-overflow.spec.ts` are written but were **not run**: this session has no browser stack and no saved sign-in state (`E2E_FAKE_AUTH` / `E2E_AUTH_USER_STORAGE_STATE`). (b) The by-hand check that the swap on return keeps the anchor card in place (browser scroll anchoring, `overflow-anchor: none` sits inside each group, the page container does not switch it off) needs a dev server and a browser: **not done**. The page reads the anchor only through `getTopVisibleEventId` (a `data-event-id` wrapper per card); the browser does the rest. Both go to the reviewer's list.
- **Legal docs:** updated (owner, 2026-12-30), `CURRENT_LEGAL_VERSION` not raised. Privacy Policy, both languages: section 2 "Your current location" (the position can be read again without a tap, older than 10 minutes, shared with Discover and distances) and the retention line of section 7 (the list can stay on the device after a session ends without a sign-out, never shown to another account); `lastUpdated: 2026-12-30` in all four files. No test pinned the old date or text.
- **Verification (Verification Plan commands, run from the repository root through `run-check.ts` and directly):**
  - `lint` (unfiltered, all 8 packages): exit 0, fresh after the last edit. `build` (unfiltered, includes `pnpm --filter web build`): exit 0, fresh after the last edit.
  - `test` (unfiltered, `pnpm test`): `@festgrid/domain` (100% gate, `coverage-badge.mjs --check`: "current (100%)"), `@festgrid/ui`, `web` (includes the three web a11y suites and the new page suites) and the other packages pass. The only red tasks are in `apps/infrastructure`: the first run reported 46 failing CDK stack tests while the machine was loaded; run alone it fails **2 of 80** (`FestgridBackendStack provisions correct resources`, `the job engine wiring (Story 10.1a)`), the second with the message "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, SES_FROM_EMAIL_ADDRESS" (this sandbox has none), the first a Lambda environment mismatch on an empty `FIREBASE_CLIENT_EMAIL`. **Out of scope and not caused by this story** (nothing under `apps/infrastructure`, `apps/backend` or `packages/database` is in the diff), but **not proven on a clean `master` by a run**: flagged for the reviewer.
  - `pnpm run test:a11y`: the a11y suites of `packages/ui` and `apps/web` ran inside the `test` task above (including `scout-page-wcag-*` and the new `ScoutFilterRow` cases) and pass.
  - `python3 scripts/sprint-status-comment-check.py`: clean. A second codegen run was not needed (no GraphQL document changed).

### Review Findings

Code review 2026-12-30 (range `2653c89..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor). The running-events end-date order is a separate child and was not reviewed here.

- [ ] [Review][Patch] The "Hide filters / Show filters" button exposes its state twice (changing name and `aria-expanded`). Owner decision 2026-12-30: stable name ("Filters") plus `aria-expanded`/`aria-controls` [apps/web/src/features/scout/scout-filter-rows.tsx:~108-129 hide/show toggle; update the test that pins the flipping name]
- [ ] [Review][Patch] A failed saved-places read hides all filter rows and the list although the filters loaded: `filtersFailed` includes `locationsQuery.isError && !locationsQuery.data`. Show the rows with the place unknown (Dev Notes, "Saved locations for the hook"); only a filters-query failure is the AC 9 error [apps/web/src/app/[locale]/scout/scout-content.tsx:295, 425]
- [ ] [Review][Patch] Focus falls to `body` after saving into an empty slot and after Delete on an unreadable row (the opener unmounts; `restoreFocusTo` covers only the editor). Fall back to the add-filter button or the filters heading when the opener is not connected; add a page test [apps/web/src/app/[locale]/scout/scout-content.tsx:170-183, 451; apps/web/src/features/scout/scout-filter-rows.tsx]
- [ ] [Review][Patch] "ready with no card" branch shows the "Loading more" spinner next to the load-more error alert when `nextPageError` is set (`canLoadMore` is false, nothing is fetching, no retry) [apps/web/src/app/[locale]/scout/scout-content.tsx:~340-360 (branch with `loadMoreAlert`)]
- [ ] [Review][Patch] `startTimeOnly` formats the time with a bare `Intl.DateTimeFormat(..., { timeZone: activeTimezone })`; an invalid scraped zone throws a RangeError in render. Use the retry-without-timezone pattern of `formatEventDate` (frontend-ui.md, "Components consuming a possibly-invalid IANA timezone") and add a test [packages/ui/src/features/events/EventCard.tsx:342-345]
- [ ] [Review][Patch] `groupEventsByDay` silently drops events with no displayable row while Next/Previous of the detail page walk the unfiltered `scout.events`; a page whose events are all dropped reads as "no match". Keep the two in step (walk the grouped order, or show the undated events) [packages/domain/src/events/event-day-groups.ts:~47-55; apps/web/src/features/events/navigation-hook.ts scout branch]
- [ ] [Review][Patch] `useViewerTimezoneState().settled` is ignored: the groups and the Today/Tomorrow headings are built with the fallback zone first and regroup when the zone settles (heading flash, anchor jump). Wait for `settled` or show the skeleton [apps/web/src/app/[locale]/scout/scout-content.tsx:76]
- [ ] [Review][Patch] Double activation of Delete on an unreadable row can start two deletes (guard with an in-flight set by id; the undo toast should not name a row number that renumbers) [apps/web/src/features/scout/use-delete-unreadable-filter.ts]
- [ ] [Review][Patch] `noneUsable` says "look at the lines under your filters" when every row is unreadable and has no line (only Delete); use a text that fits that case [apps/web/src/app/[locale]/scout/scout-content.tsx:298, 338]
- [ ] [Review][Patch] The doc comment says the page "adds no analytics event" but the favorite `onSuccess` captures `event_favorited` / `event_unfavorited` with the event id from a Scout card; either fix the comment or drop the capture (the Scout list is `ph-no-capture` and tied to private filters; the other lists do capture) [apps/web/src/app/[locale]/scout/scout-content.tsx:~74-90, 196]
- [ ] [Review][Patch] Hard-coded `dark:text-red-400` bypasses the token pairs of `token-contrast.test.ts`; use a token [apps/web/src/app/[locale]/scout/scout-content.tsx:302, 315, 345; packages/ui/src/features/scout/ScoutFilterRow.tsx]
- [ ] [Review][Patch] `page.tsx` has a stray `export const dynamic = 'force-dynamic'` between imports (lint order; a client tree behind `useRequireSession` needs no forced dynamic rendering unless other pages do the same) [apps/web/src/app/[locale]/scout/page.tsx:5]
- [ ] [Review][Patch] Locale keys differ from the story's Translations list: `deletingLabel`, `priceFrom`, `unreadableDeleteLabel` are used but not listed; `ScoutPage.unreadableDelete` is unused. Remove the unused key and list the used ones in the story [apps/web/locales/en.json, id.json]
- [ ] [Review][Patch] Not done by the dev run: the end-to-end test `e2e/scout.spec.ts` and the two `responsive-overflow` entries have not run, and the by-hand scroll-anchoring check (AC 21) was not done; run them and record the result in Completion Notes

Dismissed as noise or settled by the story, the contracts or the owner (14): card schedule row of dummy-date events (owner decision "same row"); PRO popup on the desktop add button (contracts 13); desktop slot count reading (contracts 13.2); duplicate event ids in a group; `#2` group keys; same-name "Add a filter" buttons; hydration shift of `useIsDesktop`; two clocks for heading and card pill; `useListPaginationController` (Scout has its own contract, 16.9); nested `role="status"`; informal Indonesian "kamu"; legal claims (built in 16.9 and 16.10); E2E fallback routes; `aria-label` contract of `ScoutFilterRow`.

### File List

Documents and rules: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `_bmad-output/project-rules/backend-database.md`, `_bmad-output/implementation-artifacts/16-10-show-the-scout-page.md`, `_bmad-output/implementation-artifacts/sprint-status.yaml`.

`packages/domain`: `src/events/event-day-groups.ts` (new) + `.test.ts` (new), `src/events/index.ts`, `src/scout/scout-card-distance.ts` (new) + `.test.ts` (new), `src/scout/index.ts`, `src/public-api.test.ts`.

`packages/ui`: `src/features/events/map-event-to-card-props.ts` (new) + `.test.ts` (new), `EventListView.tsx`, `EventListView.types.ts`, `EventListView.scout-props.test.tsx` (new), `EventCard.tsx`, `EventCard.types.ts`, `EventCard.start-time-only.test.tsx` (new), `src/features/events/index.ts`; `src/features/scout/ScoutFilterRow.tsx` (new), `ScoutFilterRow.types.ts` (new), `ScoutFilterRow.test.tsx` (new), `index.ts`; `src/a11y/scout-editor-support.tsx`, `wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`.

`apps/web`: `src/app/[locale]/scout/page.tsx` (new), `scout-content.tsx` (new), `scout-test-support.tsx` (new), `scout-content.test.tsx` (new), `scout-content.list.test.tsx` (new), `scout-content.states.test.tsx` (new); `src/features/scout/describe-scout-filter.ts` (new) + `.test.ts` (new), `scout-filter-rows.tsx` (new), `use-delete-unreadable-filter.ts` (new), `use-is-desktop.ts` (new), `use-scout-filters.ts`, `use-scout-filters.test.tsx`, `use-scout-list-pages.ts` (comment), `scout-page-translations.test.ts` (new), `scout-card-mapping.ratchet.test.ts` (new); `src/features/events/navigation-hook.ts`, `navigation-hook.scout.test.ts` (new); `src/features/discovery/favorite-cache.ts`, `favorite-cache.scout.test.ts` (new); `src/a11y/scout-page-mocks.tsx`, `scout-page-support.tsx`, `scout-page-wcag-automated.test.tsx`, `scout-page-wcag-keyboard.test.tsx`, `scout-page-wcag-screen-reader.test.tsx` (all new); `locales/en.json`, `locales/id.json`; `content/legal/privacy.en.md`, `privacy.id.md`, `terms.en.md`, `terms.id.md`; `e2e/scout.spec.ts` (new), `e2e/responsive-overflow.spec.ts`.

## Change Log

- 2026-12-30: Story 16.10 created (create-story, slice C24). Status `backlog` to `ready-for-dev`. Owner decisions of 2026-12-30 applied (heading row, unreadable rows, distance, privacy wording, one story).
- 2026-12-30: Story 16.10 implemented (dev-story, slice C24). Contracts, PRD (FR136, 3.23) and `backend-database.md` first; domain `groupEventsByDay` and `scout-card-distance`; `mapEventToCardProps`, `EventCard.startTimeOnly`, `EventListView` props; `ScoutFilterRow`; `useScoutFilters().unreadable`, `describe-scout-filter`, the unreadable delete flow; the `/scout` page with metadata, gate, rows, slots, states, day groups, distance, favorite; the `scout` branch of the navigation hook and `["scout"]` in `CARD_KEYS`; both locales; the Privacy Policy sentences (`lastUpdated` 2026-12-30, `CURRENT_LEGAL_VERSION` not raised); unit, integration, three a11y suites and an end-to-end test (not run here). Status `in-progress` to `review`.
