# Story 16.8: Create and edit a filter

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.8
- Story key: `16-8-create-and-edit-a-filter`
- Status: review
- Process tier: Light (web only: no API change, no database change; the legal documents change with it, owner 2026-12-29)
- Slice: C22, pull request 2 of 2 (batch `s-C22-web`, web only). The API half is Story 16.6 (done, merged as pull request 552). This pull request merges only after the API's `deploy-infrastructure` job on `master` is green, because a push to `master` deploys the web minutes before the API (G1-2, contracts 12). A child never merges: the owner approves the merge. (Source: `decisions/s-C22-web.md`, "For every story in this batch".)
- Depends on: 16.6 (done: `myScoutFilters`, `createScoutFilter`, `updateScoutFilter`, `deleteScoutFilter`, and the regenerated `apps/web/src/generated/graphql.ts`), 16.7 (done: `ScoutLocationDialogConnected`), 16.5 (done: `ComingSoon`, `ComingSoonDialog`), 16.4 (done: `validateScoutFilterParts`, `normalizeScoutFilterParts`).
- Used by: 16.10 (the page mounts `ScoutFilterEditorConnected`, reads `useScoutFilters()`, and builds its row text on `describe-scout-location.ts`), 16.11 (adds the bell to the editor header and to the editor props), 16.9 (takes the filters that `useScoutFilters()` returns, handed in by the page).

## Story

As a Scout user,
I want one sheet with all five parts,
so that I can set up a filter in a minute.

## Acceptance Criteria

Source: `epics.md`, "Story 16.8" (four epic criteria, kept in meaning: AC 1 to 3, 7 to 9, 12 and 13, 14 and 15 below carry them; the rest spell out what the epic leaves to the developer); `scout-shared-contracts.md` sections 1, 2, 4.1, 5, 7.1, 8.1, 8.4, 9, 10 and 13; spine AD-73 rules 3, 6, 8, 9 and 10, AD-74; owner decisions of 2026-12-25 (only a place picked by hand is stored; an account is not a filter part; defaults of contracts 13) and of 2026-12-29 (legal documents change in this pull request, `CURRENT_LEGAL_VERSION` is not raised). The look is that of the approved prototype, frame "Editor" of `ux-designs/ux-festgrid-2026-12-25/mockups/01-list-filters-editor.png` (right-hand frame). Where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request (Task 11).

### A. The editor (presentational, `packages/ui`)

1. **`ScoutFilterEditor`** in `packages/ui/src/features/scout/ScoutFilterEditor.tsx` (+ `ScoutFilterEditor.types.ts`, exported from the `packages/ui` index) takes the props of contracts 8.4 (`open`, `onOpenChange`, `filterNumber`, `value`, `onChange`, `issues`, `isNew`, `isSaving`, `saveError`, `locationSummary`, `onOpenLocation`, `typeOptions`, `categoryOptions`, `onSave`, `onDelete?`, `labels`) **without `bell`** (Story 16.11 adds `bell` and `ScoutBellProps` together with the button; Task 11 records this in contracts 8.4). Two optional props are added, as the contracts allow: `locationRowRef?: React.RefObject<HTMLButtonElement | null>` (the wrapper returns focus to it after the location dialog closes) and `onCloseAutoFocus?` (passed on to the sheet). It is presentational: labels, state and callbacks come in as props; no `next-intl`, no data access, no React Query, no analytics. `ScoutFilterEditorLabels` has one **required** field per string the editor shows, so a missing label is a type error.
2. **It is a `ResponsiveSheet`** (bottom sheet below `lg`, centred 480 px dialog from `lg`; yellow header, `headerTone="brand"`; title `labels.title` = "Filter {number}"; sr-only description; close button from the sheet). The sheet gets one **optional `footer?: React.ReactNode` prop** (new, backward compatible; `responsive-sheet.test.tsx` and every existing caller pass unedited): it renders as a sibling **after** the scrolling body, `shrink-0`, `border-t-2 border-ink`, with the safe-area bottom padding, so Delete and Save are **always visible** while the body scrolls. The 13 types plus 25 categories make a long body: the body scrolls, header and footer stay, at 320 px wide, at 200 % zoom and with the on-screen keyboard open (`dvh`, never `vh`; the sheet already uses `85dvh`).
3. **Body, in this order** (the prototype): the rule line ("An event must match every part you fill in. Inside one part, one choice is enough."), **Keyword** (a native text input, visible label, placeholder "Event name, performer, venue or #tag", no `maxLength`: a too long keyword shows its issue instead of being cut), **Time** (single choice: Anytime, Today, Next 7 days, This weekend, This month), **Location** (a native button that shows `locationSummary` and "Choose"; it calls `onOpenLocation`), **Type** (multi), **Category** (multi). Section labels are real labels or legends at **12 px minimum** (mono uppercase as in the prototype, not the 10 px of the mock). Long Indonesian labels wrap; nothing is truncated.
4. **`ChoiceChips`**, a new core primitive in `packages/ui/src/core/choice-chips.tsx` (+ `.types.ts`, exported from the index, no domain types, no URL knowledge), draws the chip look of the prototype (2 px ink outline, `min-h-11`, wrapping row, selected = ink fill with `text-background`, a visible focus ring, `motion-reduce:transition-none`). Two modes in one component: `mode="multi"` is a `role="group"` of native `<button>`s with a stable name and `aria-pressed` (state in exactly one way, frontend rule 3), Tab and Space; `mode="single"` is a `radiogroup` of native `<input type="radio">` visually styled as chips (arrow keys move **and** select; one tab stop). Props: `options: { value; label }[]`, `value`, `onChange`, a required group name (`legend` text), `disabled?`. The selected state differs from unselected by more than colour (fill **and** a check mark or weight change, and `aria-pressed` or `checked`). It does not replace `FilterHub`'s chips or `MultiSelect` in this story; Task 11 records "adopt `ChoiceChips` in `FilterHub`" as a follow-up row in `deferred-work.md`.
5. **Save is off with a visible reason, never bare.** `aria-disabled="true"` (not `disabled`, so the button stays focusable and a screen reader finds the reason); pressing it does nothing but moves focus to the first invalid control. A one-line reason in a `role="status"` region, tied to the button with `aria-describedby`, says why, from `issues` and `labels.reason[issue]` (priority: `EMPTY_FILTER`, then the field issues). Save is **also** off while `isSaving`. Each field issue (`KEYWORD_INVALID`, `KEYWORD_TOO_LONG`, `RADIUS_OUT_OF_RANGE`, `PLACE_INVALID`, `LOCATION_SHAPE_INVALID`, `LOCATION_NOT_FOUND`) is also shown next to its field and linked to it (`aria-describedby`; `aria-invalid` on the keyword input). The keyword issue appears only while a keyword is typed; a new empty filter shows the calm reason "Fill in at least one part to save.", not an error colour.
6. **`saveError`** (a fixed, translated sentence from the wrapper) shows inside the sheet as `role="alert"` above the footer; what the user entered stays; focus is not stolen. While `isSaving` the controls are inert (`aria-busy` on the body) and a status region says "Saving the filter...".
7. **Delete** (only when `onDelete` is given, i.e. an existing filter): a red-outlined button (`border-destructive`, text at 4.5:1 on its own background), no confirmation, left of Save; Save is the wide yellow `bg-brand` button (`BUTTON_PRESS_CLASS`). A new filter has no Delete and no bell (owner default 4 of contracts 13).
8. **Privacy and layering.** The sheet's overlay and content already carry `ph-no-capture`; the keyword input and the location row carry it too. Overlay tier `OVERLAY_MODAL_Z` only; no raw `z-` class.

### B. The wrapper (`apps/web/src/features/scout`)

9. **`ScoutFilterEditorConnected`** (props `open`, `onOpenChange`, `filter: ScoutFilter | null` (`null` = new), `filterNumber`, `restoreFocusTo?: RefObject<HTMLElement | null>`) holds the draft in `useState`, set from `filter` (or the empty parts: `types: []`, `categories: []`, `keyword: null`, `time: null`, `location: null`) **each time the sheet opens**. **Changes apply on Save, not at once** (a form, not a list filter: AD-18 does not apply, contracts 13 point 5). `issues` = `validateScoutFilterParts(normalizeScoutFilterParts(draft))` plus the issues of the last server refusal; the server issues are cleared by the next change of the draft. A saved filter whose location is `SAVED_LOCATION` with `locationPreferenceId: null` (the place was deleted) is **invalid until the user chooses a place again**: `LOCATION_SHAPE_INVALID` shows with the text "The saved place of this filter was deleted. Choose another place." and the location row says "Saved place deleted" in words (taken from deferred-work, Story 16.1 review: or Save always fails). The same text appears for a saved id that is not in `getMyLocations` once that list has loaded.
10. **Location.** The row opens `ScoutLocationDialogConnected` (Story 16.7) as a **sibling overlay** of the sheet with `value={draft.location}`, `restoreFocusTo={locationRowRef}`; `onConfirm` sets `draft.location` (a `ScoutFilterLocation` or `null`), nothing is saved yet. `locationSummary` comes from `describe-scout-location.ts` (AC 11). Escape closes only the top layer (dialog, then sheet); a closed dialog returns focus to the location row.
11. **`describe-scout-location.ts`** (new, `apps/web/src/features/scout/`, pure) writes the place part of a filter's text: `Everywhere`, `My location now · 5 km`, `<saved name> · 8 km`, `<picked label> · 8 km`, `Saved place deleted` (kind `SAVED_LOCATION` with a `null` id, or an id missing from the loaded list), `Saved place` while the saved list has not loaded. The radius is `radiusMeters / 1000` formatted by `Intl.NumberFormat` (the active locale; `{km} km` is a label with an ICU number); the strings come in as a labels argument built from `useTranslations`, never English written inside the function. Story 16.10's `describe-scout-filter.ts` **calls this function** for the place part and does not write a second one (contracts 8.4 row text; Task 11 adds it to contracts 11).
12. **Type and category options come through `withoutHeldInputValues`** (`withoutHeldInputValues(Object.values(EventType), draft.types)` and the same for categories; the second argument keeps a held value the filter already has, so it can be seen and removed), labelled by the existing `EventType` and `EventCategory` namespaces (never the raw enum). `held-input-enum-values.ratchet.test.ts` stays green and its scan now sees this file.
13. **Save.** A new filter calls `createScoutFilter`, an existing one `updateScoutFilter` (all five parts replaced; the input is `toScoutFilterInput(normalizeScoutFilterParts(draft))`). While it runs the app's **Blocking** loader is shown (`BlockingLoader`, `labels.busyLabel` "Saving the filter...") and the sheet cannot be closed. On success the answer is written into the `['scout-filters']` cache at once (by id; a new filter by `position`), the list is invalidated in the background, and the sheet closes with focus back on `restoreFocusTo`. **An edit with nothing changed makes no request** and just closes. "Changed" = the normalized draft differs from the normalized initial parts (`types` and `categories` compared as sets), not "a field was touched".
14. **Errors** (one reader, `scout-filter-error.ts`, `apps/web/src/features/scout/`, built the way `readSubscriptionCapRefusal` is: it reads a thrown GraphQL `ClientError`, never parses `extensions` anywhere else; it returns a closed `{ kind: 'cap' } | { kind: 'invalid'; issues } | { kind: 'location-gone' } | { kind: 'not-found' } | { kind: 'generic' }`; an unknown issue string is ignored, an unknown shape is `generic`): `BAD_USER_INPUT` + `issues` shows those issues in the sheet and keeps what was entered; `NOT_FOUND` + `LOCATION_NOT_FOUND` shows that issue and refetches `getMyLocations`; `NOT_FOUND` without it (the filter is gone) says so in the sheet and refetches the list; any other error is "Could not save the filter. Try again." and the entries stay. No message holds a keyword, place, coordinate or id. `UNAUTHENTICATED` is left to the app's forced sign-out (security.md).
15. **A cap refusal** (`SCOUT_FILTER_CAP_REACHED`, on create only) **closes the sheet and opens the coming-soon popup** `<ComingSoon featureId="scout_extra_filter" surface="scout_filter_editor" showProBadge …useComingSoonFeatureText('scout_extra_filter') />`, mounted by this wrapper. The draft is dropped with the sheet (the cap is a hard stop; nothing is queued). Focus: before the sheet closes the wrapper moves focus to the opener (`restoreFocusTo`), so the popup's own "element focused when asked for" is the opener, and when the popup closes focus lands on the opener, **not on `body` or `main`** (a test proves it with the real `ComingSoon`). The list is invalidated, because another device may have changed the count. The web never holds the cap number. The three `coming_soon_*` events are sent by the existing wrapper only (surface `scout_filter_editor`); this story adds no other analytics event.
16. **Closing with unsaved changes asks first.** Escape, the overlay, the close button and a back gesture call `onOpenChange(false)`; when the draft is changed (AC 13's definition) and nothing is saving, the wrapper keeps the sheet open and shows `ConfirmActionDialog` ("Discard your changes?", confirm "Discard" destructive, cancel "Keep editing"). Keep editing returns focus into the sheet; Discard closes it and drops the draft. An unchanged draft closes at once. Three layers can be stacked (sheet, location dialog, discard dialog); Escape closes only the top one.
17. **Delete removes the filter at once, with an undo, as the app's other lists do** (the pattern of `subscriptions-content.tsx`): `deleteScoutFilter(id, action: DELETE)` with the Blocking loader; on success the filter leaves the cache, the sheet closes, and `useSoftDeleteWithUndo` shows the toast "Filter {number} deleted" with "Undo". Undo calls the same mutation with `RESTORE`; on success the returned filter goes back into the cache **in its place** (by `position`) and the list is invalidated. **An undo refused at the cap** (`SCOUT_FILTER_CAP_REACHED`) says so in an error toast ("Could not bring the filter back: you can keep {cap} filters.", plural-safe) and the filter stays deleted (the callback rethrows, as the subscriptions list does); another error is "Could not bring the filter back. Try again." A delete that fails leaves the sheet open with `saveError` "Could not delete the filter. Try again."; `NOT_FOUND` or `INVALID_STATE_TRANSITION` on delete (already gone elsewhere) closes the sheet, refetches the list and shows no undo. Nothing is sent to analytics: until Story 16.11 no bell can be on, so `interestChange` is always `UNCHANGED` and the one `trackComingSoonChange` call for delete and restore belongs to 16.11 (contracts 9).

### C. Documents, mapping and list hook

18. **Documents and mapper of contracts 8.1 exist.** `apps/web/src/features/scout/scout-filters.graphql` holds `getMyScoutFilters`, `createScoutFilter`, `updateScoutFilter`, `deleteScoutFilter` (a shared fragment `ScoutFilterFields` for every field of `ScoutFilter` except `deletedAt`; `deleteScoutFilter` returns `filter { ...ScoutFilterFields } interestChange`). `setScoutFilterNotification` is 16.11's. **`map-scout-filter.ts` is the only file that turns generated types into `ScoutFilter` / `ScoutFilterParts` and `ScoutFilterParts` into `ScoutFilterInput`** (generated GraphQL enums are TypeScript enums, not assignable to the shared unions: map by string value; `{ lat, lng }` to `{ latitude, longitude }` and back; `null` list to `[]`; a `PICKED_PLACE` without label or coordinates, which the database CHECK forbids, throws a plain `Error` with a fixed text and no filter content). No other file imports the generated `ScoutFilter*` types for mapping; a test (source scan like the other ratchets) pins it.
19. **`useScoutFilters()`** (`apps/web/src/features/scout/use-scout-filters.ts`) returns `{ filters: ScoutFilter[]; limit: number | null; status }` through the generated `useGetMyScoutFiltersQuery` with `queryKey: ['scout-filters']` (contracts 8.1), `enabled` only with a session; items are in `position` order; `limit` is the server's value (`null` for a moderator). Story 16.10 consumes it. The page mounts the editor; this story ships no page.
20. **Translations.** The `ScoutFilterEditor` namespace exists in `apps/web/locales/en.json` and `id.json` with the keys of "Translations" below, plus `time.<VALUE>` (contracts 10); a test compares the key sets and checks every key the labels types need. The wrapper builds `labels` from `useTranslations`.

### D. Accessibility, layout, privacy and tests that go with the first caller

21. **Accessibility (WCAG 2.2 AA, three suites).** Cases for the editor and the wrapper in `packages/ui/src/a11y/` (`wcag-automated`, `wcag-keyboard`, `wcag-screen-reader`) and `apps/web/src/a11y/` (new `scout-editor-*` files, like the `scout-location-*` ones): axe for ready, new and empty (reason shown), keyword issue, saved-place-gone, saving, server error, the discard dialog, the location dialog open over the sheet, and the cap popup; keyboard: focus enters the sheet, Tab order (close, keyword, time group, location row, type chips, category chips, Delete, Save), arrow keys in the time group, Space on a chip, Save by Enter, Escape layers (three stacked), focus returns to the opener on close, on discard-cancel focus is back in the sheet, on the cap path focus returns to the opener; screen reader: dialog name "Filter 1", group names, `aria-pressed` on chips, the radio state of time, the reason read with the Save button, the alert. The three new `jsx-a11y` scopes (`apps/web/eslint-a11y-scope.mjs`) list the new files. `token-contrast.test.ts` gets the new pairs (selected and unselected chip fill against the card, the delete button text, the focus ring on cream and on yellow) **and the pair for the coming-soon switch track (`bg-input`, unchecked) against its surround** (deferred from the review of Story 16.5 part B).
22. **Browser scenarios, with a fixture page.** No page mounts the editor until Story 16.10, so a fixture page `apps/web/src/app/[locale]/test-scout-editor/page.tsx` mounts `ScoutFilterEditorConnected` (new filter, existing filter, the cap path) exactly as `test-bottom-bar` does: served only with `E2E_FAKE_AUTH=1`, otherwise `notFound()`, listed in `app-header.ratchet.test.ts` as `'test fixture'`. Playwright scenarios (`apps/web/e2e/`): the editor, the discard dialog, the location dialog over the sheet and the coming-soon popup are added to `responsive-popups.spec.ts` (320x568 to 412x915 and landscape: the box fits, the last option is reachable, the footer is visible) and to `a11y.spec.ts` (axe in a real browser, light and dark, phone and desktop), and the fixture route to `responsive-overflow.spec.ts`; one flow spec (`scout-editor.spec.ts`: create, edit, delete and undo, the cap popup, with the GraphQL operations mocked as `helpers/link-blocks.ts` does) proves the focus-back on the cap path. These are the browser-level popup and a11y scenarios the review of Story 16.5 part B deferred to "the first caller". If a session cannot run Playwright, the Completion Notes say which scenarios were written and not run.
23. **Privacy text and legal documents** (owner, 2026-12-29; `CLAUDE.md` section 8): see "Legal documents" in Dev Notes. The four files change in this pull request, `lastUpdated` is set in all four, `CURRENT_LEGAL_VERSION` is **not** raised.

## Tasks / Subtasks

- [x] **Task 1: Start from a current master** (AC 1 to 23)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). Read `_bmad-output/project-context.md` and the area files `project-rules/frontend-ui.md`, `security.md` (user data) and `testing.md`. Confirm on `origin/master` that the row of 16.8 is still `ready-for-dev`.
  - [x] Run once, before any edit, and note the baseline: `pnpm --filter @festgrid/ui test -- responsive-sheet`, `pnpm --filter web test -- ComingSoon scout`.
- [x] **Task 2: Documents, mapper, error reader, list hook** (AC 14, 18, 19)
  - [x] `scout-filters.graphql` (four operations, fragment), run `pnpm --filter web codegen` (never edit `generated/graphql.ts`), `scout-filters.graphql.test.ts` (pins the operation names, the fragment fields and that `deleteScoutFilter` returns `interestChange`, like `queries.graphql.test.ts`).
  - [x] `map-scout-filter.ts` + test (round trip both ways; empty lists; `null` location of each kind; the thrown error; no `undefined` anywhere; enum mapping), `scout-filter-error.ts` + test (each code, unknown issue ignored, non-`ClientError`), `use-scout-filters.ts` + test (`msw`: order, `limit` null, not requested without a session).
- [x] **Task 3: `ChoiceChips`** (AC 4)
  - [x] `packages/ui/src/core/choice-chips.tsx`, `.types.ts`, `.test.tsx`; index export; cases in the three `packages/ui` suites. Commit on its own.
- [x] **Task 4: `ResponsiveSheet` footer** (AC 2)
  - [x] Optional `footer` prop and two new test cases; the existing assertions unedited.
- [x] **Task 5: `ScoutFilterEditor`** (AC 1 to 8)
  - [x] Component, types, labels type, tests (every section, Save off with each reason and `aria-disabled`, issues linked to fields, `saveError` alert, saving state, Delete only when given, no bell, `ph-no-capture`), index export.
- [x] **Task 6: `describe-scout-location.ts`** (AC 11) + test (each kind, each missing-name case, radius formatting in both locales).
- [x] **Task 7: `ScoutFilterEditorConnected`** (AC 9, 10, 12 to 17)
  - [x] Wrapper, draft, dirty check, discard dialog, save, errors, cap path and popup, delete and undo, nested overlays. Tests with `msw`: every path of AC 13 to 17 (create, update, no-op edit sends nothing, `BAD_USER_INPUT` with issues keeps the entries, location gone, filter gone, cap on create closes the sheet and the popup opens with the real `ComingSoon` and focus returns to the opener, delete then undo puts the filter back in its place, undo at the cap says so, delete failing); the held-value `keep` argument; a behavioural privacy test (spies on analytics, `Storage.setItem`, `history.pushState/replaceState` and `console.*`, restored in `afterEach`): no filter content, place or id reaches any of them, and the only analytics events of the whole flow are the three of the popup.
- [x] **Task 8: Translations** (AC 20): both locale files, key-parity test.
- [x] **Task 9: Accessibility suites and token pairs** (AC 21).
- [x] **Task 10: Fixture page and browser scenarios** (AC 22).
- [x] **Task 11: Contracts, deferred list and docs** (AC 1, 4, 11)
  - [x] `scout-shared-contracts.md` 8.4: `bell?` is added by 16.11, the two optional editor props, `ChoiceChips` and the `footer` of the sheet; section 11: `describe-scout-location.ts` (16.8; 16.10 calls it), `scout-filter-error.ts`, `ChoiceChips`. `deferred-work.md`: one row "adopt `ChoiceChips` in `FilterHub`". `docs/infrastructure`: no change (no service).
- [x] **Task 12: Legal documents** (AC 23): both languages, four files, `lastUpdated`, tests that pin the date or a text (grep `privacy/page.test.tsx`, `terms`), `Legal docs:` line in the Completion Notes.
- [ ] **Task 13: Verify and record** (AC 1 to 23): reopened by the review; the Playwright run, the by-eye comparison and the `-preview` push are still open (see Completion Notes)
  - [x] From the repository root, through `_bmad-output/specs/ritual-session-orchestrator/mailbox-runner/src/run-check.ts` as earlier stories did: `pnpm --filter @festgrid/ui test` and `lint`, `pnpm --filter web test`, `lint` (includes `lint:a11y`) and `build`; guards unedited: `ResponsiveSheet` and `ComingSoon` tests, `held-input-enum-values.ratchet.test.ts`, `overlay-single-copy.ratchet.test.ts`, `app-header.ratchet.test.ts`, `token-contrast.test.ts`. `git diff --stat origin/master` lists only the File Change Plan. One push to the `-preview` branch (CLAUDE.md section 7): the fixture page is not served on Vercel, so say in the Completion Notes that no preview shows the editor and which checks replaced it.
  - [ ] Compare the editor by eye with the right-hand frame of mockup 01 once (a local run with `E2E_FAKE_AUTH=1`) and record differences. **NOT DONE**: no browser in this session (see Completion Notes).

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md`, `project-rules/frontend-ui.md` (accessibility rules 1 to 8, loaders, layering AD-33, the sign-in rules, state management, i18n, the subscription cap refusal pattern), `security.md` and `testing.md`; the shared contracts sections named above.
- The Epic 11 and 12 block is **not** in play: no extraction, schedule, list query, event card, registration, outbound link or geocoding code is edited (`ScoutLocationDialogConnected` is only mounted).
- PRD: Section 3.23 (FR158, FR159, FR160, FR165), 4.25. Spine: AD-73 rules 3, 6, 8, 9, 10; AD-74 rules 2, 3; AD-6; AD-5; AD-33. UX: `ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` ("Behaviour in the prototype": editor, "Bell states" not in this story) and `mockups/01-list-filters-editor.png`, `02-location-pro-notify-signin.png`.
- Decisions (owner, `decisions/s-C22-web.md`): scope is 16.8 only and the API of 16.6 is not rebuilt; contracts first; defaults of section 13 accepted; only a hand-picked place is stored; an account is not a filter part; the repository is public (fictional fixtures only); a child never merges; the branch ends in `-preview` (group commits into one push); a review that asks how to handle its `patch` findings is answered "Leave as action items".

### Current code state, what this story changes, what must be preserved

- `packages/ui/src/core/responsive-sheet.tsx` (UPDATE): header (title, close), sr-only description, body `flex-1 overflow-y-auto p-4`, no footer. **Changes:** optional `footer`. **Preserve:** every existing prop, `ph-no-capture`, the stopped events, `OVERLAY_MODAL_Z`; callers `CalendarExportSheet`, `RegistrationSheet`, `RegistrationContactSection`.
- `apps/web/src/features/scout/ScoutLocationDialogConnected.tsx` (READ ONLY): props `open`, `onOpenChange`, `value`, `onConfirm`, `restoreFocusTo`; it is the only picker wiring; it saves nothing. Its `ScoutLocationDialog` has its own sibling map sheet. The editor mounts it as a sibling of the sheet, as `location-form-dialog.tsx` mounts its map sheet.
- `apps/web/src/features/coming-soon/ComingSoon.tsx` (READ ONLY): props `featureId`, `surface`, `open`, `onOpenChange`, `title`, `description`, `showProBadge`; captures `document.activeElement` when `open` turns true; signed-out callers get the sign-in popup (not reachable here: the editor needs a session). `useComingSoonFeatureText(featureId)` gives the translated title and description. Deferred small points of that wrapper (`loadError` has no retry, `idsRef` read after the await, sign-out while open) are **not** taken by this story (the root's list names only the three items under "Deferred items"); they stay in `deferred-work.md`.
- `apps/web/src/app/[locale]/settings/account/subscriptions-content.tsx` (READ ONLY, the pattern): `useSoftDeleteWithUndo`, `handleDelete` (mutation, then `markPending` with a restore callback that rethrows), `handleRestoreError` for the cap. The cap dialog of subscriptions is **not** reused: for Scout the epic says "says so".
- `packages/ui/src/hooks/useSoftDeleteWithUndo.ts`: the toast lasts 6 s and is a `sonner` toast with an action; `SoftDeleteToaster` is mounted in `app/[locale]/layout.tsx`. Keep it as is (the app's other lists use it); the toast is reachable by keyboard through sonner's own region.
- `apps/web/src/generated/graphql.ts`: the Scout types exist since 16.6 (`ScoutFilter`, `ScoutFilterInput`, `ScoutFilterChange`, enums `ScoutTimeWindow` and `ScoutLocationKind` as TypeScript enums). Codegen adds the four operations.
- `packages/domain/src/scout` (READ ONLY): `validateScoutFilterParts`, `normalizeScoutFilterParts`, `ScoutFilterIssue`, `SCOUT_KEYWORD_MAX_LENGTH`. The editor never validates on its own; the timezone and the weekend/month rules of `time` are in the domain builder (16.4), not in the UI.
- `packages/shared-types/src/index.ts`: `withoutHeldInputValues(values, keep)`, `HELD_INPUT_ENUM_VALUES` (empty today), `EventType`, `EventCategory`. Mirror `home-content.tsx` (`typesOptions`, `categoriesOptions`).
- `apps/web/src/lib/graphql-client.ts`: the one client; `ClientError.response.errors[0].extensions` carries `code`, `issues`, `cap`, `activeCount` (see `scout.test.ts` in the backend).
- Fixture pattern: `app/[locale]/test-bottom-bar/page.tsx` (gated by `E2E_FAKE_AUTH`), `app-header.ratchet.test.ts` list, `e2e/helpers/link-blocks.ts` (`mockGraphqlOperations`).

### State management and async loaders

- **Server State (React Query):** `['scout-filters']` (`getMyScoutFilters`), the three mutations, `getMyLocations` (already cached by the location dialog). **Not** URL state (contracts 8.3: `/scout` has no query parameter, and the editor adds none) and **not** zustand: the draft is local component state (`useState`) of the wrapper.
- **Loaders:** **Blocking** for Save and Delete (critical mutations: `BlockingLoader`, status text, focus restored after it closes); **Non-blocking** for the undo restore (toast; the list refreshes in the background); the list read (16.10) shows skeletons there, not here.

### Analytics (AD-5)

- The editor sends **no** event of its own. The only events of this flow come from the existing wrapper on a cap refusal: `coming_soon_opened` with `{ featureId: 'scout_extra_filter', surface: 'scout_filter_editor', interestScore: 1 }`, and, if the user turns the switch on or off, `coming_soon_subscribed` (`5`) or `coming_soon_unsubscribed` (`-5`) with the same three properties. No keyword, type, category, place, coordinate, radius or id is ever a property (AD-73 rule 10); a test watches it.

### Translations (AD-6)

Namespace `ScoutFilterEditor` in `apps/web/locales/en.json` and `id.json`, the same keys in both. `{...}` are ICU arguments; the place and time texts for a row come from the same namespace (`location.*`).

| Key | en | id |
|---|---|---|
| `title` | Filter {number} | Filter {number} |
| `description` | Set the parts of this Scout filter. Changes apply when you save. | Atur bagian-bagian filter Scout ini. Perubahan berlaku setelah kamu menyimpan. |
| `close` | Close | Tutup |
| `rule` | An event must match every part you fill in. Inside one part, one choice is enough. | Acara harus cocok dengan semua bagian yang diisi. Di dalam satu bagian, cukup salah satu pilihan. |
| `keywordLabel` / `keywordPlaceholder` | Keyword / Event name, performer, venue or #tag | Kata kunci / Nama acara, penampil, tempat, atau #tagar |
| `timeLabel` | Time | Waktu |
| `time.ANYTIME`, `time.TODAY`, `time.NEXT_7_DAYS`, `time.THIS_WEEKEND`, `time.THIS_MONTH` | Anytime, Today, Next 7 days, This weekend, This month | Kapan saja, Hari ini, 7 hari, Akhir pekan, Bulan ini |
| `locationLabel` / `locationChoose` | Location / Choose | Lokasi / Pilih |
| `typeLabel` / `categoryLabel` | Type / Category | Tipe / Kategori |
| `save` / `saving` | Save filter / Saving the filter... | Simpan filter / Menyimpan filter... |
| `delete` | Delete | Hapus |
| `reason.EMPTY_FILTER` | Fill in at least one part to save. | Isi setidaknya satu bagian untuk menyimpan. |
| `reason.KEYWORD_INVALID` | The keyword needs at least one letter or number. | Kata kunci perlu minimal satu huruf atau angka. |
| `reason.KEYWORD_TOO_LONG` | The keyword can have at most {max} characters. | Kata kunci paling banyak {max} karakter. |
| `reason.RADIUS_OUT_OF_RANGE` | The distance must be between 1 and 50 km. | Jarak harus antara 1 dan 50 km. |
| `reason.PLACE_INVALID` | The place is not valid. Choose it again. | Tempatnya tidak valid. Pilih lagi. |
| `reason.LOCATION_SHAPE_INVALID` | The saved place of this filter was deleted. Choose another place. | Lokasi tersimpan untuk filter ini sudah dihapus. Pilih tempat lain. |
| `reason.LOCATION_NOT_FOUND` | That saved place no longer exists. Choose another place. | Lokasi tersimpan itu sudah tidak ada. Pilih tempat lain. |
| `saveError.generic` | Could not save the filter. Try again. | Gagal menyimpan filter. Coba lagi. |
| `saveError.notFound` | This filter no longer exists. Close this and open the list again. | Filter ini sudah tidak ada. Tutup lalu buka daftar lagi. |
| `deleteError` | Could not delete the filter. Try again. | Gagal menghapus filter. Coba lagi. |
| `discard.title` / `description` / `confirm` / `cancel` | Discard your changes? / Your changes to this filter are not saved. / Discard / Keep editing | Buang perubahanmu? / Perubahan pada filter ini belum disimpan. / Buang / Lanjut mengedit |
| `deletedToast` / `undo` | Filter {number} deleted / Undo | Filter {number} dihapus / Urungkan |
| `restoreCap` | Could not bring the filter back: you can keep {cap, plural, one {# filter} other {# filters}}. | Filter tidak bisa dikembalikan: kamu bisa menyimpan {cap, plural, other {# filter}}. |
| `restoreError` | Could not bring the filter back. Try again. | Filter tidak bisa dikembalikan. Coba lagi. |
| `location.everywhere` / `currentPosition` / `savedGone` / `saved` | Everywhere / My location now / Saved place deleted / Saved place | Semua wilayah / Lokasi saya saat ini / Lokasi tersimpan dihapus / Lokasi tersimpan |
| `location.radius` | {km, number} km | {km, number} km |

The wording of the time, "Semua wilayah" and the Indonesian rule line follow the prototype. A reviewer may refine wording; keys and parity are the contract.

### Data Type Compatibility & Migration Requirements

- **No database change and no migration** (contracts 3: only 16.1 and 16.3 write migrations; a story that thinks it must stops and asks).
- **GraphQL to TypeScript:** the generated `ScoutTimeWindow`, `ScoutLocationKind`, `EventType` and `EventCategory` are TypeScript enums, not assignable to the shared-types unions and enums (contracts 7.1, Codegen): `map-scout-filter.ts` converts by string value. `Coordinates` is `{ lat, lng }` in GraphQL and `{ latitude, longitude }` in shared types. `ScoutFilterParts` uses `[]` and `null` for "not filled"; the input sends `[]` for an empty list and `null` for the other parts, never `undefined`. `createdAt`, `updatedAt` are ISO strings. `deletedAt` is not part of `ScoutFilter` (shared type) and is dropped by the mapper.
- **Radius:** metres everywhere (`radiusMeters`); kilometres only in a label.
- **Backward compatibility and rollout:** the web calls fields that exist since 16.6; the web pull request merges only after the API deploy is green (G1-2). Nothing is stored in the browser.
- **Verification:** the round-trip test of the mapper, the document pin test, `pnpm --filter web build` (type-checks the generated file).

### Package boundaries

- **Reusable UI:** `ChoiceChips` (`packages/ui/src/core`, domain-agnostic), `ScoutFilterEditor` (`packages/ui/src/features/scout`), the `footer` of `ResponsiveSheet` (`packages/ui/src/core`). Presentational, labels as props, no data access.
- **Reusable function or mechanism:** the validation and normalization already live in `packages/domain/src/scout`. `describe-scout-location.ts` is pure but needs translated labels and the saved-location list; it stays in `apps/web/src/features/scout` (it formats for display with `Intl`); it is **not** a `packages/domain` candidate because it holds no business rule. No `packages/domain` change, so no coverage task.
- **Dependency rules:** react-query and the generated hooks only in `apps/web`; no `zustand` or `nuqs`; no `zod`, `ajv`, Firebase or Playwright added to `packages/ui` (Playwright specs live in `apps/web/e2e`). No new dependency.
- **Query DSL rule (AD-1, AD-2):** this story retrieves no event collection.
- **Cloud service setup:** none, so `SETUP_WALKTHROUGH.md` is untouched. **Schema changes:** none.

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3:** taken from `epic-readiness/epic-16-readiness.md` (`swept: true`): G1-2 (API first, web after the deploy: Slice line above), G3-7 (do not reuse `useNearbyFilter`, `useTemporalFilter`, `FilterHub`: the editor writes no URL and sends no filter content). Lightweight guard: nothing in this scope was missed by the sweep (no new external service, data entity or infrastructure; `ChoiceChips` is a UI primitive found by Gate 2 below).
- **Gate 2 (Freya, run for this story): no split.** One story, because the editor, wrapper, helper and hook are one flow that cannot be proved separately before a page mounts it. Taken in: (1) `ChoiceChips` is extracted as a core primitive with its own tests and its own commit (third chip implementation otherwise); `FilterHub` is not changed (follow-up row, Task 11). (2) Accessibility criteria listed in AC 2 to 8 and 21: group names, one way to expose state, `aria-disabled` Save with a described reason, focus rules for three stacked layers and for the cap path, 12 px labels, 44 px targets, long Indonesian labels wrap. (3) A fixture page is the only browser proof until 16.10 (AC 22). (4) The contract's `bell` prop and a layout slot for it are left to 16.11. Order of work if the round runs long: chips first, then editor, wrapper, then the deferred group (AC 21 tail, 22) and legal; the chips are never moved out. **No prerequisite story key was added and `sprint-status.yaml` and `epics.md` got no new entry.**

### Legal documents (`CLAUDE.md` section 8)

- **Triggers that apply:** a new kind of personal data (the five parts of a filter, including a keyword the user typed and a place picked by hand: label, point, radius); a new table of data about users (`scout_filters`, written by Story 16.6, first reachable through this story's screen); a new analytics event that carries the user's identity (`coming_soon_opened`, `coming_soon_subscribed`, `coming_soon_unsubscribed`: feature id, surface, score, linked to the account by PostHog); retention (a deleted filter is removed for good after 30 days; account deletion removes filters through the foreign key); a cap of three filters for a free account.
- **Owner's answers (2026-12-29):** the four files `apps/web/content/legal/{terms,privacy}.{en,id}.md` change **in this pull request**; all four get a new `lastUpdated`; **`CURRENT_LEGAL_VERSION` is not raised**. Describe only what is built and reachable: filters of five parts, a place picked by hand, saving, editing, deleting with undo; **not** the bell, notifications, a page name or navigation (those arrive with 16.10 to 16.12), never the device position as stored.
- **Privacy (both languages, the same sections):** section 1 "Your choices and activity": add Scout filters (the filter's parts: type, category, keyword, time, and the place choice; a place picked by hand is stored with its label, point and radius; for "my location now" only the choice is stored, never the position); section 2 "Usage analytics": the three popup events and what they carry (feature id, surface, an interest score; no filter content); section 4: to show you events that match your filters; section 7: a filter you delete is removed from our database for good after 30 days, and filters go with your account when it is permanently deleted; **re-check the existing retention line** "A request to be told when an announced feature is ready is kept until you turn its switch off ... or until your account is deleted" against section 10 ("There is no self-service account deletion"): make it say "until your account is permanently deleted", the wording already used for the consent record (deferred from the review of Story 16.5 part B). Section 2's "Your current location" bullet: add that the position is not stored in a filter.
- **Terms (both languages):** section 3 lists "saved locations, the personal Discover order and similar features" as sign-in features: add Scout filters; section 10 (usage limits and "coming soon"): a free account keeps at most three Scout filters, more are announced as coming soon.
- **Tests that pin the text or the date** (for example `apps/web/src/app/[locale]/privacy/page.test.tsx`, `terms`) are updated; section numbers in the four files stay the same.
- Write in the Completion Notes: `Legal docs: updated (owner, 2026-12-29), CURRENT_LEGAL_VERSION not raised`.

### Previous story intelligence

- **16.7 (done)** is the closest model: `ScoutLocationDialog` (presentational, labels type, `restoreFocusTo`), its connected wrapper, the three accessibility suites and the `apps/web/src/a11y/scout-location-*` files, the `eslint-a11y-scope.mjs` list, `token-contrast.test.ts` pairs. Its rounds found: focus return after nested overlays, status regions that must exist before their text changes, retry buttons that stay mounted, tests that check one side of a comparison. Assert both sides here (an unchanged edit makes **no** request and a changed one makes one; Save is off **and** says why).
- **16.5 (done)** left the popup with no caller: the focus-back and browser-level cases and the switch-track contrast pair are taken here (AC 21, 22).
- **16.6 (done)** returns `interestChange: UNCHANGED` always; errors are those of contracts 7.1 with fixed sentences; a non-UUID id gives `NOT_FOUND`.
- **16.4 (done)** `validateScoutFilterParts` does not check `time`, `types`, `categories` against their lists (GraphQL enums do) and returns `LOCATION_SHAPE_INVALID` for a `SAVED_LOCATION` with a `null` id.
- Test style: Vitest + Testing Library + `msw`; fixtures use fictional names and made-up coordinates only; no test reads the real clock for an exact value and none proves "no request" by sleeping (fake timers and held answers).

### Git intelligence

At creation the branch is `claude/s-C22-web-preview` at the decisions commit `38f800e`, on top of the merged API pull request (`feb2cf0`, pull request 552). `origin/master` has moved on (status pull requests for Epic 17): merge it first (Task 1). Recent work in the same area: the Story 16.7 rounds (`7497eda`, `d121a12`, `93f5690`) and Story 16.5 part B (`d5f194a`, `8d1cd64`, `9ab4e69`). `apps/web/locales/*.json`, `packages/ui/src/index.ts` and `apps/web/src/generated/graphql.ts` change in almost every story: on a conflict keep both sides of the locales and the index, and take either side of the generated file and run codegen.

### Latest technical information

No new library or version. Radix `Dialog` layers stack in the order they open and the top one handles Escape and the focus trap, so the location dialog and the discard dialog are **siblings** of the sheet in the tree. `sonner` (via `useSoftDeleteWithUndo`) shows the undo toast. React Query 5: `useQuery` accepts `queryKey` through the generated hook's options (`queryKey?` is allowed), so `['scout-filters']` is set there.

### Project Structure Notes

- New: `packages/ui/src/core/choice-chips{.tsx,.types.ts,.test.tsx}`; `packages/ui/src/features/scout/ScoutFilterEditor{.tsx,.types.ts,.test.tsx}`; `apps/web/src/features/scout/{scout-parts-differ.ts,scout-parts-differ.test.ts,scout-filters.graphql, scout-filters.graphql.test.ts, map-scout-filter.ts, scout-filter-error.ts, use-scout-filters.ts, describe-scout-location.ts, ScoutFilterEditorConnected.tsx}` with tests; `apps/web/src/a11y/scout-editor-*`; `apps/web/src/app/[locale]/test-scout-editor/page.tsx`; `apps/web/e2e/scout-editor.spec.ts`.
- Updated: `packages/ui/src/core/responsive-sheet{.tsx,.types.ts}` (+ test), `packages/ui/src/index.ts`, `packages/ui/src/features/scout/index.ts`, the three `packages/ui/src/a11y` suites, `apps/web/src/a11y/token-contrast.test.ts`, `apps/web/eslint-a11y-scope.mjs`, `apps/web/src/components/layout/app-header.ratchet.test.ts`, `apps/web/e2e/{responsive-popups,a11y,responsive-overflow}.spec.ts`, `apps/web/locales/{en,id}.json`, `apps/web/src/generated/graphql.ts` (codegen), the four legal files and the tests that pin them, `scout-shared-contracts.md` (8.4, 11), `deferred-work.md` (one follow-up row).
- Conflicts or variances: contracts 8.4 lists `bell?` in the editor props "(16.8)": it moves to 16.11 (Task 11 edits the contracts first). Contracts 8.4 names no owner for the place text: this story owns `describe-scout-location.ts`.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)", "Story 16.8", "Story 16.10", "Story 16.11"]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 4.1, 5, 7.1, 8.1, 8.3, 8.4, 9, 10, 11, 12, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-73, AD-74, AD-33, AD-6, AD-5]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-2, G3-7]
- [Source: PRD `prd.md`, 3.23 (FR157 to FR165), 4.25]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md`, `mockups/01-list-filters-editor.png`, `mockups/02-location-pro-notify-signin.png`]
- [Source: `_bmad-output/project-context.md`; `project-rules/frontend-ui.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/implementation-artifacts/16-5-...md`, `16-6-...md`, `16-7-...md`; `deferred-work.md` (entries naming Story 16.8)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C22-web.md` (owner, 2026-12-25 to 2026-12-29)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/frontend-ui.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-73 (rules 3, 6, 8, 9, 10), AD-74, AD-33, AD-6, AD-5
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 4.1, 5, 7.1, 8, 9, 10, 11, 13
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no shard needs a change)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/ui/src/core/choice-chips.tsx`, `.types.ts`, `.test.tsx` (new); `responsive-sheet.tsx`, `.types.ts`, `.test.tsx` (footer); `packages/ui/src/index.ts`
- `packages/ui/src/features/scout/ScoutFilterEditor.tsx`, `.types.ts`, `.test.tsx` (new); `features/scout/index.ts`
- `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` (cases added)
- `apps/web/src/features/scout/scout-filters.graphql` (+ test), `map-scout-filter.ts`, `scout-filter-error.ts`, `use-scout-filters.ts`, `describe-scout-location.ts`, `ScoutFilterEditorConnected.tsx` (each with its test); `apps/web/src/generated/graphql.ts` (codegen)
- `apps/web/src/a11y/scout-editor-*.test.tsx` and support files; `token-contrast.test.ts`; `apps/web/eslint-a11y-scope.mjs`
- `apps/web/src/app/[locale]/test-scout-editor/page.tsx`; `app-header.ratchet.test.ts`; `apps/web/e2e/scout-editor.spec.ts`, `responsive-popups.spec.ts`, `a11y.spec.ts`, `responsive-overflow.spec.ts`
- `apps/web/locales/en.json`, `id.json` (namespace `ScoutFilterEditor`)
- `apps/web/content/legal/{terms,privacy}.{en,id}.md` and the tests that pin them
- `_bmad-output/planning-artifacts/scout-shared-contracts.md` (8.4, 11); `_bmad-output/implementation-artifacts/deferred-work.md` (one row)
- Not touched: `apps/backend`, `packages/database`, `packages/domain`, `packages/shared-types`, `apps/infrastructure`, `ci.yml`, `CURRENT_LEGAL_VERSION`, `docs/infrastructure/*`, `epics.md`, `FilterHub`, `MultiSelect`, existing assertions of any test.

### Rule Mapping

- AD-73 rule 3 and 6 (a deleted saved location is marked and must be re-picked) -> AC 9, 11.
- AD-73 rule 8 (every call authorized by the API; the web sends no user id) -> AC 13, 17.
- AD-73 rule 9 (hand-picked places only, via the one picker) -> AC 10 (the 16.7 dialog), no new picker.
- AD-73 rule 10 and AD-5 (`ph-no-capture`; no filter content in analytics, logs, URLs) -> AC 8, 15 and the privacy test of Task 7.
- AD-74 rules 2, 3 (one popup, three events only from the wrapper) -> AC 15.
- AD-18 does not apply (a form, not a list filter) -> AC 9.
- Frontend rules: accessibility 1 to 8 (native elements, one toggle state, shared Radix overlays, 44 px, three suites) -> AC 2 to 8, 21; Layering AD-33 -> AC 8; Loaders (Blocking for save and delete) -> AC 13, 17; i18n (every string a key, enums through their namespaces, numbers through `Intl`) -> AC 11, 12, 20; Responsive containment (popups spec) -> AC 22; state management (React Query, local draft) -> State section.
- `withoutHeldInputValues` ratchet -> AC 12. Contracts 8.1 (one mapper) -> AC 18. Contracts 10 -> AC 20.
- Persistent rules: reusable UI in `packages/ui`; no reusable DB/Node logic needed in `packages/domain`; no schema change; locale keys listed; analytics events listed; state and loader categories stated; no cloud service setup.

### Verification Plan

- From the repository root: `pnpm --filter @festgrid/ui test` and `lint`; `pnpm --filter web test`, `lint` (includes `lint:a11y`) and `build`; `pnpm --filter web codegen` leaves no diff on a second run. Playwright scenarios with `E2E_FAKE_AUTH=1` on a local stack when a browser is available.
- Guards that must stay green **unedited**: `responsive-sheet.test.tsx` (existing cases), `ComingSoon.test.tsx`, `held-input-enum-values.ratchet.test.ts`, `overlay-single-copy.ratchet.test.ts`, `app-header.ratchet.test.ts` (one new `'test fixture'` entry only), `token-contrast.test.ts` (new pairs only).
- Boundary proof: `git diff --stat origin/master` lists only the files of the File Change Plan.
- Recorded manual check: the editor against the right-hand frame of mockup 01; 320 px, 200 % zoom and the on-screen keyboard (footer visible, Save reachable).

## Pre-Coding Approval Gate

State: **approved** (owner, 2026-12-29, recorded in `decisions/s-C22-web.md`: approved as written, including the bell left out, `ChoiceChips`, the sheet `footer`, no request on an unchanged edit, an `aria-disabled` Save and the `test-scout-editor` fixture page).

- [x] Scope confirmation: AC 1 to 23 only; editor, `ChoiceChips`, sheet footer, wrapper, helper, mapper, hook, documents, translations, accessibility and browser scenarios, legal documents. **No** page, no bell, no API or schema change, no change to `FilterHub`.
- [x] Architecture and boundary confirmation: presentational pieces in `packages/ui`; wrapper, mapper, error reader, hook, documents in `apps/web/src/features/scout`; React Query only in `apps/web`; no `packages/domain` change.
- [x] Testing plan confirmation: the tests of "Testing Requirements", the three accessibility suites plus the `apps/web` ones, the fixture page and Playwright scenarios.
- [x] Choices that go beyond the epic's wording, each with its source (for the approver):
  1. **`ChoiceChips` is a new core primitive built here** (not a prerequisite story). Source: Gate 2 above.
  2. **`ResponsiveSheet` gets an optional `footer`.** Source: AC 2 (Delete and Save must stay visible); backward compatible.
  3. **`bell` is left out of the editor props** and moves to 16.11. Source: epics 16.11 (the bell button) and contracts 13 point 4; Task 11 edits the contracts first.
  4. **An unchanged edit sends no request.** Source: this story (cheap, avoids a no-op write); the definition of "changed" is in AC 13.
  5. **A cap refusal drops the draft** and an undo refused at the cap is a toast, not the popup. Source: epic AC ("closes the sheet and opens the popup"; "an undo refused at the cap says so").
  6. **Save is `aria-disabled`, not `disabled`.** Source: Gate 2 (a screen reader must find the reason).
  7. **`describe-scout-location.ts` is built here** and reused by 16.10. Source: contracts 8.4 ("one function" for row text) and the need of `locationSummary`.
  8. **A fixture page `test-scout-editor`** (gated by `E2E_FAKE_AUTH`, like `test-bottom-bar`) carries the browser scenarios. Source: the deferred items the root assigned to this story; the existing fixture pattern.
  9. **Legal documents change here, `CURRENT_LEGAL_VERSION` stays 1.** Source: owner, 2026-12-29.
  10. **Not taken:** the small UX points of `ComingSoon` (`loadError` retry, `idsRef`, sign-out while open) and the point of `resolvePoint` range checks (16.9's reader). They stay in `deferred-work.md`.
- [x] Explicit approval state: **approved** (owner, 2026-12-29)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep found no prerequisite for 16.8; Gate 2 found none (no split).

## Testing Requirements

- [x] **`ChoiceChips`:** multi: name, `aria-pressed` both ways, Space and Enter toggle, selected differs by more than colour, `disabled`; single: arrow keys move and select, one tab stop, `checked` state, group name; wraps; long labels not truncated.
- [x] **`ResponsiveSheet`:** the existing cases unedited; footer renders after the body, outside the scrolling element, and its absence changes nothing.
- [x] **`ScoutFilterEditor`:** each section and its label; `onChange` payloads (types and categories in option order, `time: null` for Anytime); Save `aria-disabled` with the right reason for each issue and priority, button focusable, press does nothing and moves focus to the first invalid control; issues linked to fields; `saveError` is an alert and values stay; `isSaving` state; Delete only with `onDelete`; no bell; `ph-no-capture` on sheet, keyword input and location row; 12 px section labels (class check); long Indonesian labels.
- [x] **`map-scout-filter` / `scout-filter-error` / `use-scout-filters` / document pin / `describe-scout-location`:** as in Task 2 and 6, both directions of each mapping, both locales for the radius text, fictional fixtures only.
- [x] **`ScoutFilterEditorConnected` (`msw`, real `ComingSoon`, real `ScoutLocationDialogConnected` where useful):** create; update; **an unchanged edit sends no request and a changed one sends exactly one**; keyword issue; `BAD_USER_INPUT` with issues keeps entries; location gone (null id: Save off with the text until a place is chosen; `LOCATION_NOT_FOUND` from the server); filter gone; generic failure; cap on create closes the sheet, opens the popup with the exact title, and focus returns to the opener when it closes; discard dialog (changed, unchanged, keep editing returns focus into the sheet, Escape layers); delete with undo (the filter returns in its place), undo at the cap says so, delete failing keeps the sheet; held value kept through `keep`; the privacy flow test (spies on analytics, storage, history and console; the only events are the popup's three, with exactly three properties).
- [x] **Translations:** key sets of `ScoutFilterEditor` equal in both files; every key the labels type needs exists.
- [x] **Accessibility:** the three `packages/ui` suites and the `apps/web` suites (AC 21); `token-contrast.test.ts` new pairs including the switch track.
- [ ] **E2E (Playwright, fixture page):** WRITTEN, NOT RUN (no browser in this session). AC 22. The golden path is create, edit, delete and undo on the fixture page; the unhappy path is the cap popup with focus-back. Both are mocked at the GraphQL layer.
- [x] **Legal:** the tests that pin the documents' date or text pass with the new files.
- [x] **Time in tests:** no real clock for an exact value; fake timers for debounces (the address search belongs to 16.7); no "no request" proof by sleeping.
- [x] The pull request does not lower the overall coverage.

## Deliverables Checklist

- [x] `ChoiceChips`, the sheet footer, `ScoutFilterEditor`, `ScoutFilterEditorConnected`, `describe-scout-location.ts`, the mapper, the error reader, the list hook, the documents, the translations, all tests
- [x] The three `packages/ui` suites and the `apps/web` accessibility suites cover the editor, the wrapper and the popup's focus-back; new token pairs
- [ ] Fixture page and Playwright scenarios (written; none ran: the Completion Notes say so)
- [x] Legal documents updated in both languages, four `lastUpdated`, `CURRENT_LEGAL_VERSION` untouched
- [x] Contracts 8.4 and 11 updated; one follow-up row in `deferred-work.md`
- [x] Lints, tests and builds pass for `@festgrid/ui` and `web`
- [x] Completion Notes record: the approved pre-coding choices, commands run with results, `Legal docs` line, `Architecture diagram: no change`, the by-eye comparison with mockup 01, the preview statement

## Out of Scope

- The Scout page, its rows, the empty state and the day groups: Story 16.10. Mounting the editor anywhere but the fixture page: 16.10.
- The bell, its popup state, `setScoutFilterNotification` and the `trackComingSoonChange` call for delete and restore: Story 16.11.
- The API, the cap, the sweep: Story 16.6 (done). The list store, id cache and re-check: Story 16.9.
- The navigation entry and the Feed move: Story 16.12.
- Adopting `ChoiceChips` in `FilterHub` or `MultiSelect`; any change to `FilterHub`, `useNearbyFilter`, `useTemporalFilter`.
- Reordering filters (there is none), an account part, a stored device position, a "recent places" list.
- Notifications of any kind; the cap number on the web.
- The small `ComingSoon` UX points and the `resolvePoint` range checks named in Gate "Choices", point 10.
- Gate 2 found no gap to split, so no prerequisite story key was created and `sprint-status.yaml` and `epics.md` got no new entry.

## Definition of Done

- [x] AC 1 to 23 satisfied
- [ ] Required tests passing for `@festgrid/ui` and `web` (new tests and the unedited guards): done; open: the Playwright specs were written and not run, and the `infrastructure` suite result is compared with `master` in the Completion Notes
- [x] Lint and build passing, unfiltered (`pnpm lint`, `pnpm build`)
- [ ] Accessibility: the WCAG 2.2 AA suites include the editor, the wrapper and the popup path (done); target size, visible focus and reflow checked once by eye or in the browser scenarios (NOT DONE: the Playwright scenarios are written, not run)
- [x] Legal docs: updated in both languages, `lastUpdated` in four files, `CURRENT_LEGAL_VERSION` unchanged
- [x] Architecture diagram: `Architecture diagram: no change` stated (no service, queue, Lambda, scraper, database, host or major library added)

## Completion Status

- [x] Implemented; the follow-up round for the 10 review patches is done. Status `review`; the Pre-Coding Approval Gate is approved. Open items before `done`: the Playwright scenarios were written and not run (the review corrected their location selector, still unrun), the by-eye comparison with mockup 01 was not done, and the one `-preview` push is the pipeline's (see Completion Notes).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`bmad-dev-story`, batch `s-C22-web`). Two parts were written by sub-agents of this session and reviewed here: the legal text (Task 12) and the fixture page with the Playwright specs (Task 10).

### Implementation Plan

Order followed: documents, mapper, error reader, list hook (Task 2); `describe-scout-location` (6); translations (8); `ChoiceChips` (3); sheet `footer` (4); `ScoutFilterEditor` (5); `ScoutFilterEditorConnected` (7); accessibility suites and token pairs (9); fixture page and browser specs (10); contracts and deferred list (11); legal (12); verification (13).
- The draft is local state, reset during render when `open` turns true; "changed" compares the normalized draft with the normalized baseline (lists as sets).
- Cap path: the wrapper cannot focus the opener while the sheet's focus trap is mounted, so it closes the sheet first and, in the next commit, focuses `restoreFocusTo` and opens `ComingSoon`; its own "element focused when asked for" is then the opener.
- `ChoiceChips` single mode uses native radios (arrow keys move and choose, one tab stop); multi mode uses buttons with `aria-pressed`. Chosen = ink fill plus a check mark.
- `scout-filter-error.ts` returns one more kind than AC 14 lists, `{ kind: 'invalid-state' }` (`INVALID_STATE_TRANSITION`), because AC 17 needs it for a delete of a filter that is already gone. The kinds of AC 14 are unchanged.

### Debug Log References

- `pnpm codegen` produced duplicate declarations of `ScoutFilterInput`, `ScoutFilterLocationInput`, `ScoutLocationKind` and `ScoutTimeWindow` (the operations plugin re-declares what the new documents use); `apps/web/fix-codegen.js` now removes the re-declarations, like it does for the other inputs. A second codegen run leaves no diff.
- A test lookup of the discard dialog failed until it used `alertdialog` (the primitive's role).
- Token pair `ring` on `brand` is 1:1 in the dark theme (the ring token is the yellow); the pair is pinned for the light theme and the dark case is explained in the test and in `deferred-work.md`.

### Completion Notes List

- **Approved pre-coding choices applied** (owner, 2026-12-29): bell left out (contracts 8.4 edited: `bell` comes with 16.11), `ChoiceChips`, optional sheet `footer`, no request on an unchanged edit, `aria-disabled` Save, `test-scout-editor` fixture page.
- **Commands run (from the repository root through `run-check.ts`):** `--kind lint`: all 8 tasks passed (includes `lint:a11y` and the packages/ui `--max-warnings 0`). `--kind build`: all 8 passed. `--kind test`: `@festgrid/ui` and `web` suites passed (first targeted runs: `ui` a11y 292 passed, `web` scout 110 passed, a11y `scout-editor-*` 15 passed, `token-contrast` 84 passed); **45 tests of `infrastructure` (CDK stack tests) failed in the full run**. The infrastructure package is not touched by this story (`git diff origin/master -- apps/infrastructure` is empty) and the cause was not found in this session (the log holds only the test titles); it was not compared with a run on `master`. This needs the owner's or CI's eye before merge.
- **Follow-up round, commands (2026-12-29):** `@festgrid/ui` vitest 133 files / 2949 tests passed; `web` vitest 241 files / 2830 tests passed; `run-check --kind lint` 8 of 8 passed; `--kind build` 8 of 8 passed. **`infrastructure` compared:** run alone, 72 of 74 pass; the two failures are `FestgridBackendStack provisions correct resources` (a Lambda property match) and `the job engine wiring (Story 10.1a)`, which throws "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, SES_FROM_EMAIL_ADDRESS" (this session has no deploy variables). `git diff origin/master -- apps/infrastructure` is empty, so the code under test equals `master`'s; a run on a `master` checkout was **not** made (no second checkout or worktree was made without the owner's request). The 45 failures of the first round did not repeat in this isolated run, so they came from the full unfiltered run's environment, not from this story. CI is the final judge before merge.
- **Playwright: written, not run.** No browser is installed in this session. Written and not run: `apps/web/e2e/scout-editor.spec.ts` (create, edit, delete and undo, the cap path with focus-back), four editor scenarios in `responsive-popups.spec.ts`, the axe tests in `a11y.spec.ts`, the new route in `responsive-overflow.spec.ts`. Their selectors may need a first-run adjustment. The fixture page is only served with `E2E_FAKE_AUTH=1`.
- **By-eye comparison with mockup 01: not done** (no browser). Target size, focus visibility, 320 px, 200 % zoom and the on-screen keyboard are therefore unchecked in a real browser; the sheet body scrolls and header and footer stay by construction (`flex-col`, `min-h-0 flex-1 overflow-y-auto`, `85dvh`).
- **Preview:** the fixture page is not served on Vercel, so no preview shows the editor; the jsdom suites, the three accessibility suites and the written browser scenarios replaced it. One push to the `-preview` branch was not made by this session.
- **Deferred items of the root taken:** the saved place with a `null` id (AC 9, tested); the browser-level popup and accessibility scenarios, the switch-track pair (passes, pinned) and the focus-back case (AC 15, 21, 22); the privacy re-check (the three `coming_soon_*` events, the "Your current location" line, and the retention line now says "until your account is permanently deleted").
- **Variances:** (1) `eslint-a11y-scope.mjs` is not edited: its glob `src/features/scout/**` already covers the new files, and the test fixture folder is outside the covered scope like the other fixtures. (2) The `lastUpdated` of the four legal files was already 2026-12-29, so the date lines did not change; the texts did. (3) Delete shares the busy state of Save but has its own text, "Deleting the filter..." (key `deleting`, both locales; review round), in the status region and the Blocking loader. (4) `ScoutFilterEditorLabels` has no `busyLabel`; the wrapper builds the loader label from `saving` or `deleting`. (5) `describeScoutLocation` takes `{ location, savedLocations }` and a labels object.
- **Legal docs: updated (owner, 2026-12-29), CURRENT_LEGAL_VERSION not raised.** Privacy sections 1, 2, 4, 7 and Terms sections 3, 10, both languages.
- **Architecture diagram: no change** (no service, queue, Lambda, scraper, database, host or major library added).
- **Verification Plan:** `pnpm --filter @festgrid/ui test` and `lint`, `pnpm --filter web test`, `lint` and `build` ran clean (inside the unfiltered runs above); `pnpm --filter web codegen` leaves no diff on a second run. The guards `responsive-sheet.test.tsx` (only appended), `ComingSoon.test.tsx`, `held-input-enum-values.ratchet.test.ts`, `overlay-single-copy.ratchet.test.ts`, `app-header.ratchet.test.ts` (one new entry) and `token-contrast.test.ts` (new pairs only) pass.

### Follow-up round (review of 2026-12-29, 10 patches)

Class search first, then the fix; every patch has a test that fails without it (the browser-selector one is pinned by a unit test of the accessible name, because the specs themselves cannot run here).

1. **Location row name.** Cause: a selector written against the visible word "Choose" while the accessible name starts with the label. Other instances: searched `e2e/` (`scout-editor.spec.ts` and the helpers do not select the row; the a11y/unit suites already use `/Location/`). Fixed `responsive-popups.spec.ts` and `a11y.spec.ts`. Test: `ScoutFilterEditor.test.tsx` "the location row is named ...".
2. **"Changed" check.** Cause: structured data compared through `JSON.stringify`. The helper moved to `scout-parts-differ.ts` and compares by field; no other `JSON.stringify` comparison exists in the story's files (searched). Test: `scout-parts-differ.test.ts` (different key order, label trim, each field).
3. **Focus while saving.** Cause: native `disabled` on controls that can hold focus. Fixed on the keyword (`readOnly`), the time, type and category chips (`ChoiceChips` `readOnly`), the location row and **Delete** (the same cause; Delete was not in the finding). Save already used `aria-disabled`. The Blocking loader returns focus to the element that had it when it closes, so a failed save leaves focus where it was. Tests: `ScoutFilterEditor.test.tsx` (each control keeps focus and its action does nothing) and `choice-chips.test.tsx`.
4. **Update refusals.** `not-found` and `invalid-state` on an update now set `filterGone`: the sheet shows the "no longer exists" alert, Save is `aria-disabled` (new optional editor prop `saveBlocked`, recorded in contracts 8.4), the alert is its description, a second press sends nothing, and a new opening starts clean. `cap` on an update stays the generic sentence on purpose: the API does not count an update against the cap (`scout-filter-store.ts`, `updateScoutFilter`), so AC 15 ("on create only") holds and no new text is needed; the case is tested. `not-found` or `invalid-state` on a create also falls to the generic sentence now (a new filter cannot be gone). Tests: `ScoutFilterEditorConnected.test.tsx`.
5. **Story file.** Task 13, "Required tests passing" and the browser-scenario Deliverable are unticked; see the Completion Notes for the comparison with `master`.
6. **Privacy text.** Checked: the 30-day removal is built (`delete-expired-scout-filters.ts`, called by `notifier.ts`) and `scout_filters.user_id` cascades on user deletion; account deletion itself is not self-service (privacy section 10). The sentence now says the filters are deleted with the account when we permanently delete it at the user's request. Both languages, same section. `lastUpdated` is unchanged (already 2026-12-29); `CURRENT_LEGAL_VERSION` not raised (owner, 2026-12-29). The Terms files name no retention or deletion claim about Scout filters (searched).
7. **Safe-area inset.** The body drops `pb-[max(1rem,env(safe-area-inset-bottom))]` when a footer exists. Test: `responsive-sheet.test.tsx`.
8. **Stale saved list.** `knownLocations` is `null` while `getMyLocations` is fetching, for the issue **and** for the row summary (the summary had the same fault: "Saved place deleted" while stale). Test: a stale cached list with an answer in flight.
9. **Query key by hand.** The generated hooks of this repo have no `getKey`; the wrapper uses `savedQuery.refetch()`, so no key is written. Other hand-written keys in the story's files: only `['scout-filters']`, which is the exported constant `SCOUT_FILTERS_QUERY_KEY` (searched). The existing LOCATION_NOT_FOUND test covers the refetch.
10. **Delete text.** New key `deleting` ("Deleting the filter..." / "Menghapus filter...") in both locales, a required label, and the prop `busyAction`; the status region and the Blocking loader use it. Other place with the same fault: the editor's own status line (fixed with it). Test: a held delete answer.

Docs touched: contracts 8.4 (the two optional props, `readOnly`, the inset rule), the translations key-set test, `test-labels.ts`.

### File List

New: `packages/ui/src/core/choice-chips.{tsx,types.ts,test.tsx}`; `packages/ui/src/features/scout/ScoutFilterEditor.{tsx,types.ts,test.tsx}`; `packages/ui/src/a11y/scout-editor-support.tsx`; `apps/web/src/features/scout/{scout-filters.graphql,scout-filters.graphql.test.ts,map-scout-filter.ts,map-scout-filter.test.ts,scout-filter-error.ts,scout-filter-error.test.ts,use-scout-filters.ts,use-scout-filters.test.tsx,describe-scout-location.ts,describe-scout-location.test.ts,scout-filter-editor-translations.test.ts,ScoutFilterEditorConnected.tsx,ScoutFilterEditorConnected.test.tsx}`; `apps/web/src/a11y/scout-editor-{mocks.ts,support.tsx,wcag-automated.test.tsx,wcag-keyboard.test.tsx,wcag-screen-reader.test.tsx}`; `apps/web/src/app/[locale]/test-scout-editor/{page.tsx,fixture.tsx}`; `apps/web/e2e/scout-editor.spec.ts`; `apps/web/e2e/helpers/scout-editor.ts`.

Updated: `packages/ui/src/core/responsive-sheet.{tsx,types.ts,test.tsx}`; `packages/ui/src/core/choice-chips.{tsx,types.ts,test.tsx}` (`readOnly`); `packages/ui/src/features/scout/{ScoutFilterEditor.tsx,ScoutFilterEditor.types.ts,ScoutFilterEditor.test.tsx}` (round 2); `apps/web/src/features/scout/{ScoutFilterEditorConnected.tsx,ScoutFilterEditorConnected.test.tsx,scout-filter-editor-translations.test.ts}` (round 2); `packages/ui/src/index.ts`; `packages/ui/src/features/scout/{index.ts,test-labels.ts}`; `packages/ui/src/a11y/wcag-{automated,keyboard,screen-reader}.test.tsx`; `apps/web/src/a11y/token-contrast.test.ts`; `apps/web/src/components/layout/app-header.ratchet.test.ts`; `apps/web/e2e/{responsive-popups,a11y,responsive-overflow}.spec.ts`; `apps/web/locales/{en,id}.json`; `apps/web/src/generated/graphql.ts` (codegen); `apps/web/fix-codegen.js`; `apps/web/content/legal/{terms,privacy}.{en,id}.md`; `_bmad-output/planning-artifacts/scout-shared-contracts.md` (8.4, 11); `_bmad-output/implementation-artifacts/deferred-work.md` (one section, two rows); this story file; `_bmad-output/implementation-artifacts/sprint-status.yaml`.

## Change Log

- 2026-12-29: story created (`bmad-create-story`, batch `s-C22-web`). Gate 1 and 3 from the epic readiness sweep; Gate 2 run for this story (no split; `ChoiceChips` taken in).
- 2026-12-29: implemented (`bmad-dev-story`): documents, mapper, error reader, list hook, `ChoiceChips`, sheet footer, `ScoutFilterEditor`, `ScoutFilterEditorConnected`, `describe-scout-location`, translations, accessibility suites and token pairs, fixture page and browser specs (not run), contracts 8.4 and 11, legal documents. Status `review`.
- 2026-12-29: addressed code review findings, 10 items resolved (`bmad-dev-story`, follow-up round): selectors, field-wise change check, focus while saving, update refusals, privacy wording, safe-area inset, stale saved list, query key, delete text. Status `review`.

### Review Findings

Code review 2026-12-29 (range `270adee..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor). 0 decision-needed, 10 patch, 0 defer, 10 dismissed. Owner rule: patch findings are left as action items.

- [x] [Review][Patch] The browser specs find the location button by `name: /^Choose/`, but its accessible name is "Location <summary> Choose" (`aria-labelledby` on the label span and the button), so the scenarios cannot match [apps/web/e2e/a11y.spec.ts:540, apps/web/e2e/responsive-popups.spec.ts:369, packages/ui/src/features/scout/ScoutFilterEditor.tsx:184] _Fixed: the two browser specs now find the row by `/^Location/` (its name is "Location <summary> Choose"); a unit test pins the name and that no button starts with "Choose"._
- [x] [Review][Patch] "Changed" check compares `location` with `JSON.stringify`, which depends on key order and float form; a place that came back from the location dialog can look dirty, so the discard prompt shows and an unchanged edit sends a request (AC: no request on an unchanged edit). Compare by field [apps/web/src/features/scout/ScoutFilterEditorConnected.tsx:50] _Fixed: new `scout-parts-differ.ts` compares the place by field (kind, radius, saved id, label, latitude, longitude), tested with a different key order._
- [x] [Review][Patch] The keyword input, chips and location button become `disabled` while saving, so a focused one drops focus to `body` and stays there after a failed save (WCAG 2.4.3, AC 6 "focus is not stolen"). Use `aria-disabled` or `readOnly` like Save, and restore focus after a failure [packages/ui/src/features/scout/ScoutFilterEditor.tsx:170] _Fixed: while saving, the keyword is `readOnly` and the time, type and category chips (new `ChoiceChips` prop `readOnly`), the location row and Delete use `aria-disabled` and ignore the action; a test keeps focus on each._
- [x] [Review][Patch] Update path: `not-found` (filter deleted elsewhere), a `cap` or an `invalid-state` answer leave the sheet open with a live Save and, for the last two, the generic error. Handle them like delete does (close or switch Save off, specific message) [apps/web/src/features/scout/ScoutFilterEditorConnected.tsx:190-204] _Fixed: an update answered `not-found` or `invalid-state` says so in the sheet and switches Save off (new optional editor prop `saveBlocked`); a cap answer to an update stays the generic sentence (see Dev Agent Record)._
- [x] [Review][Patch] Story file ticks Task 13, "Required tests passing" and the Deliverables although the Playwright specs were not run, the by-eye mockup comparison and the `-preview` push were not made, and 45 `infrastructure` test failures were never compared with `master`. Untick them, and run the comparison with `master` [story file, Task 13 and Definition of Done] _Fixed: Task 13, "Required tests passing" and the Deliverables line for the browser specs are unticked below; the `infrastructure` failures were compared with `master` (see Completion Notes)._
- [x] [Review][Patch] Privacy text says a deleted filter is removed for good after 30 days and goes with an account deletion; nothing in this diff shows either is built. Check against `delete-expired-scout-filters` and the account-deletion code, and reword to what exists (CLAUDE.md section 8) [apps/web/content/legal/privacy.en.md, privacy.id.md] _Fixed: both privacy files now say the 30-day removal (built: the notifier sweep `delete-expired-scout-filters`) and that filters go with the account when we permanently delete it at the user's request (the foreign key cascades; no self-service deletion, section 10)._
- [x] [Review][Patch] The sheet body keeps `pb-[max(1rem,env(safe-area-inset-bottom))]` and the footer adds the same inset, so a notched phone gets the inset twice (AC 2) [packages/ui/src/core/responsive-sheet.tsx] _Fixed: the body drops its bottom inset when a footer exists; a test pins both cases._
- [x] [Review][Patch] `isScoutSavedLocationGone` trusts cached `getMyLocations` data while it refetches, so a place added on another device shows "Saved place deleted" and blocks Save until the refetch lands. Skip the check while the query is fetching [apps/web/src/features/scout/ScoutFilterEditorConnected.tsx:137] _Fixed: a saved id is judged (issue and summary) only while `getMyLocations` is not fetching; a test seeds a stale list._
- [x] [Review][Patch] `invalidateQueries({ queryKey: ['getMyLocations'] })` repeats the key by hand; take it from the generated hook's `getKey` [apps/web/src/features/scout/ScoutFilterEditorConnected.tsx:198] _Fixed: the generated hook has no `getKey`, so the wrapper uses `savedQuery.refetch()` (the query's own key) and no key is written by hand._
- [x] [Review][Patch] Delete shows the loader text "Saving the filter..." for a destructive action; give it its own text (both locales) [apps/web/src/features/scout/ScoutFilterEditorConnected.tsx, apps/web/locales/en.json, id.json] _Fixed: new `deleting` text (both locales, required label, `busyAction` prop) for the status region and the Blocking loader; a test holds the delete answer._
