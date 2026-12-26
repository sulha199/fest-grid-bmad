# Story 16.7: Choose where a filter looks

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.7
- Story key: `16-7-choose-where-a-filter-looks`
- Status: review
- Process tier: Light (web only, no new API field, no database change)
- Slice: C20 part A (batch `s-C20-parta`, third of three stories: 16.4, then the API half of 16.5, then this one). Web only: this story is **one** pull request with the rest of part A; it needs no deployed API of its own (it calls only `getMyLocations`, `addressAutocomplete` and `previewLocation`, which exist). (Source: `decisions/s-C20-parta.md`, "For every story in this batch" and "Story 16.7".)
- Depends on: 16.1 (done: `ScoutFilterLocation` and the other shared types exist in `packages/shared-types/src/scout.ts`). Waits for nothing else.
- Used by: 16.8 (the editor mounts `ScoutLocationDialogConnected` from its "Location" row and shows `locationSummary`), 16.10 (`describe-scout-filter.ts` reads the same `ScoutFilterLocation`).

## Story

As a Scout user,
I want to pick everywhere, my position, a saved location or any other place,
so that a filter covers the area I mean.

## Acceptance Criteria

Source: `epics.md`, "Story 16.7" (the six epic criteria, kept in meaning: they are AC 1 to 3, 7, 9 and 13 below, with AC 4 to 6, 8 and 10 to 12 spelling out what the epic leaves to the developer); `scout-shared-contracts.md` sections 2, 4.1, 8.4 and 10; AD-73 rules 9 and 10; owner decisions of 2026-12-25 (only a place picked by hand is stored) and 2026-12-26 (hook stays in this story; the preview fix is a separate step). Where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request. The dialog's behaviour is that of the approved prototype, frame "Pilih lokasi acara" (`ux-designs/ux-festgrid-2026-12-25/mockups/02-location-pro-notify-signin.png`, left frame).

### A. The shared hook (first task, committed on its own)

1. **One hook for address search, point preview and map state.** `apps/web/src/features/locations/use-place-picker.ts` holds what `location-form-dialog.tsx` and `set-default-location-dialog.tsx` each hold a copy of today: the address text, the debounced (300 ms, at least 3 characters) `addressAutocomplete` query, the chosen suggestion, the pending coordinates, the `previewLocation` query for a point (loading, error, resolved text), the geolocation error text, and the map view state (`center`, `zoom`, `marker`). `MapPickerSheet` (and its own in-sheet search and preview) moves from `settings/locations/map-picker-sheet.tsx` to `apps/web/src/features/locations/place-picker-map-sheet.tsx`, takes its state from the hook, and the old file is deleted; its two importers are updated. The background `previewLocation(placeId)` request that today is an inline query string inside both dialogs uses the generated `PreviewLocationDocument` and also reads `formattedAddress` and `placeName`, so the hook can hand a suggestion's coordinates **and** label to a caller. **Both dialogs use the hook and behave as before**: `location-form-dialog.test.tsx` and `set-default-location-dialog.test.tsx` pass **with no edit to any assertion** (a changed mock path or import line is allowed; a changed expectation is not). What stays in each dialog: the name field, the radius slider, the mutations, the analytics, the edit-mode pre-population, `isAddressUntouched`, the Save rules and the blocking loader. The `useViewerLocation()` call stays in the dialogs (the hook never reads the device position: AC 8).
2. **Commit 1 is a pure refactor, commit 2 is the fix (owner, 2026-12-26).** The two copies differ in one place: in `set-default-location-dialog.tsx` the point preview stays disabled (`isInitializing` is `true`) until the user confirms a point on the map, so after "Use my current location" the address field stays on "resolving address..." for ever (the saved-location form shows the real address). In **commit 1** the hook reproduces this with a temporary option (`previewGate: 'after-map-confirm'`, passed only by the set-default dialog, with a comment "removed in the next commit"). In **commit 2** the option is deleted and one rule holds for both dialogs: the preview runs for every picked point (current location, map confirm, a suggestion) **except the point the dialog opened with** (an edit keeps its stored address text). A test in a **new** file (`set-default-location-dialog.current-location.test.tsx`) pins it: after "Use my current location" the field shows the address of the `previewLocation` answer, and when the preview fails it shows the coordinates fallback. Completion Notes record this as the one visible change of the refactor. The commit messages say which commit is which.
3. **`LocationPickerField` gets `showCurrentLocation?: boolean`** (default `true`) in `packages/ui/src/features/locations/LocationPickerField.types.ts`. When `false` the "use my current location" button is not rendered (not hidden by CSS, not disabled) and `onUseCurrentLocation` becomes optional in the type only when `showCurrentLocation` is `false` (a discriminated props type, or the prop stays required and Scout passes a no-op: choose the first, so a caller cannot forget it). The saved-location form and the set-default dialog render exactly as before (`LocationPickerField.test.tsx` passes unedited; two new cases cover `false` and the default).

### B. The dialog

4. **`ScoutLocationDialog`** in `packages/ui/src/features/scout/ScoutLocationDialog.tsx` (+ `ScoutLocationDialog.types.ts`, exported from the `packages/ui` index) takes the props of contracts 8.4 and two optional additions that the contracts allow ("a story may add a field"): `onRetrySavedLocations?(): void` and `className?`. It is presentational: labels, state and callbacks come in as props; no data access, no `next-intl`, no analytics, no React Query. It is a Radix `Dialog` (the pattern of `LocationFilterDialog`: yellow title bar, ink border, `OVERLAY_MODAL_Z`, a `RadioGroup` of rows), titled with `labels.title` ("Choose event location"). **Rows, in this order:** "Everywhere" (hint "No distance limit"), "My location now" (hint "Uses your device position"), one row per saved location (name, hint = its radius), "Pick another place..." (hint "Search an address or pick on the map"). The selected row is the one that matches `value`: `null` is Everywhere, `CURRENT_POSITION` the device row, `SAVED_LOCATION` the row with that id, `PICKED_PLACE` the "another place" row (whose picker then shows `pickedPlace`).
5. **The result.** "Use this place" calls `onConfirm` exactly once with: `null` for Everywhere; `{ kind: 'CURRENT_POSITION', radiusMeters }`; `{ kind: 'SAVED_LOCATION', locationPreferenceId: <the row's id>, radiusMeters }`; `{ kind: 'PICKED_PLACE', label, coordinates, radiusMeters }` from `pickedPlace`. It never contains the device position (AC 8). `radiusMeters` is whole kilometres times 1,000. Cancel, Escape, a click on the overlay and the close button call `onOpenChange(false)` **without** `onConfirm`; they change nothing, **including a place half-picked in the picker or the map sheet**, which is dropped, so the next opening starts again from `value`. The dialog holds its draft (row, radius) in local state, set from `value` each time it opens.
6. **Radius.** A slider (a native `<input type="range">`, `min` 1, `max` 50, `step` 1, whole kilometres, as the existing `LocationFilterDialog`) is shown for every row except Everywhere. It has a visible label ("Radius"), its value as text ("8 km", mono, next to the label) and `aria-valuetext` of the same text; its touch height is at least 44 px. **Defaults:** opening with a `value` shows that radius (`radiusMeters / 1000`, rounded and clamped to 1 to 50); choosing a saved row sets that location's radius (clamped); any other row starts at 5 km (contracts 8.4). Once the user has moved the slider, the chosen number is **kept** when they switch rows (a later saved row does not overwrite a number the user set by hand; it is overwritten again only after Cancel and a new opening).
7. **My location now.** The row never asks the browser by itself. Choosing it (a tap or the keyboard) calls `onRequestDevicePosition()` once per choosing; opening the dialog with `value.kind === 'CURRENT_POSITION'` calls nothing. The dialog shows the state it is given in `devicePositionStatus`, in **text, not colour alone**, in a `role="status"` region under the row: `'ready'` nothing; `'capturing'` "Finding your position..." (the row has `aria-busy="true"`); `'denied'` a sentence that the position was refused and where to change it ("Allow location for this site in your browser settings, then try again.") with a retry button (`deviceRetry`, "Try finding my position again") that calls `onRequestDevicePosition()`; `'unavailable'` "Your device cannot give its position now." with the same button. A refusal **never changes the selected row**: the device row stays chosen, "Use this place" is disabled with its reason (AC 9), and the user can choose another row.
8. **Only a place picked by hand is stored (owner, 2026-12-25).** The dialog and its wrapper never put the device position in the result, in the picker, in the map marker or in the map centre: `showCurrentLocation={false}` on the picker (AC 3), a marker only from a suggestion or a tap on the map, and the hook is never given the device position. A test proves it: with a device position held in `useViewerLocationStore`, opening "another place" and the map shows no marker and the default centre, and choosing the device row then confirming gives `{ kind: 'CURRENT_POSITION', radiusMeters }` with no coordinates anywhere.
9. **Use this place is disabled with a visible reason, never bare.** The button is disabled, and a one-line reason (text, tied to the button with `aria-describedby`, in a `role="status"` region) says why, in this order of priority: nothing is chosen (`reasonNoChoice`, also while the saved row of `value` is gone, AC 10); the device position is being found (`reasonDeviceWaiting`); the device position was refused or is unavailable (`reasonDeviceFailed`); "another place" is chosen and nothing is picked (`reasonNoPlace`); the picked place's address is still resolving (`reasonResolving`). When none applies the button is enabled and the region is empty.

### C. The wrapper and the place

10. **Saved locations: loading, error, empty, gone.** `savedLocationsStatus`: `'loading'` shows a status line ("Loading saved places...", `aria-busy` on the group) and the three fixed rows stay usable; `'error'` shows "Your saved places could not be loaded." as `role="alert"` with a retry button (`savedRetry`, "Reload saved places"; `onRetrySavedLocations`, hidden when the prop is absent) and the fixed rows stay usable; `'ready'` with no saved location shows no saved rows and **no orphan heading**. A heading "Saved places" is rendered only when there is at least one saved row. Long names truncate visually (`truncate`) and the full name stays in the accessible name. **When `value` is `SAVED_LOCATION` and its id is `null` or not in the list (deleted, AD-73 rule 6), and the status is `'ready'`:** no row is selected, a note says "The saved place of this filter was deleted. Choose another place." (`savedMissing`), the slider is hidden and "Use this place" is disabled with `reasonNoChoice`. While the status is `'loading'` the saved row of `value` is held as selected, not dropped.
11. **Another place, by address search without the map, and by a point on the map** (`ScoutLocationDialogConnected` in `apps/web/src/features/scout/`, which wires the dialog and is the only caller of the hook for Scout). The picker (`placePicker`) is `LocationPickerField` with `showCurrentLocation={false}`, fed by the hook, plus the "Pick on map" button that opens `PlacePickerMapSheet` (the map panel). **Search path:** the user types, a suggestion is chosen, the hook asks `previewLocation(placeId)`; while it runs `pickedPlace` is `null` and the field says "resolving address..."; when it answers, `pickedPlace` is `{ label, coordinates }` and Use this place is enabled; **when it fails there are no coordinates**, `pickedPlace` stays `null`, the picker shows "That place could not be found. Try another, or pick it on the map." (`pickedFailed`) and the user is never given a place without a point. **Map path:** a confirmed point gives the coordinates at once; `previewLocation(lat, lng)` supplies the label; `pickedPlace` is `null` while it runs and, **when it fails, the label is the coordinates** (`"-6.2088, 106.8456"`, four decimals, no translation needed). Typing again drops `pickedPlace`. **Nothing is saved to "My locations":** no `createUserLocation`, `updateUserLocation` or any other mutation is called by this dialog (a test asserts that no non-query request is sent). The label is built by the pure helper of AC 12.
12. **One pure helper for the label** in `packages/domain/src/scout/picked-place-label.ts`, exported from `@festgrid/domain/scout` (`index.ts`, `public-api.test.ts`): `buildPickedPlaceLabel({ formattedAddress, placeName, coordinates }): string` returns the trimmed `formattedAddress`, else the trimmed `placeName`, else `` `${latitude.toFixed(4)}, ${longitude.toFixed(4)}` ``, cut to `SCOUT_PLACE_LABEL_MAX_LENGTH` (200) **code points** (an emoji is one; never cut inside a surrogate pair), never empty. 100% coverage (`packages/domain` rule), fictional fixtures. The wrapper is its only caller; the editor (16.8) and the server already validate the label with `validateScoutFilterParts`, so a label that passes here passes there.
13. **Privacy (AD-73 rules 9 and 10).** The dialog overlay and content, the picker and the map sheet carry `ph-no-capture` (the sheet takes a `className` prop that only the Scout wrapper passes, so the other dialogs render as before). **No analytics event is sent**: no file of this story imports `@festgrid/analytics`, `usePostHog` or `capturePostHogEvent` (a source-scan test of the new files). A place, label, coordinates, radius or the device position never reaches a URL (no `nuqs`, no `router`), `localStorage`, `sessionStorage`, a log line (`console.*` with a place) or the query cache under a new key. The device position the browser gives goes only through `useViewerLocation().captureExplicit`, which already writes the device-state store (allowed: device state, not user data); the wrapper does not keep a copy and does not pass it anywhere.

### D. Accessibility, layout, translations

14. **Keyboard and screen reader without the map.** The whole flow works by keyboard and address search alone; the map is an optional extra, reached by its own button, and the dialog says so ("The map is optional: you can search by address."). The rows are a Radix `RadioGroup` (one tab stop, arrow keys move the choice, the selected row has initial focus); each row's accessible name holds its hint (a saved row reads "Home, 5 km"); the dialog's name is its title; suggestions are keyboard selectable and a loading, empty or error state is announced (`role="status"`). **Nested overlays:** the map sheet opens **over** the dialog (a sibling of the dialog in the tree, the pattern of `location-form-dialog.tsx`, both at `OVERLAY_MODAL_Z`, the later one on top). Escape or Cancel inside the sheet closes **only the sheet**; the dialog stays open with its draft; focus returns to the "Pick on map" button, and when the dialog closes later, to the control that opened it (Radix focus return; 16.8's "Location" row). Tests cover each of these. The dialog and the wrapper are added to the three accessibility suites (`packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` for the dialog; the `apps/web/src/a11y` ones for the connected wrapper, as the other `apps/web` popups are) with a case for each state: ready, device capturing, denied, unavailable, saved loading, error, empty, saved-missing, picked place, disabled reason.
15. **Layout and motion.** Rows are at least 44 px tall (`min-h-11`); text is 12 px or more (the 11 px mono hint of `LocationFilterDialog` is allowed for the hint line only, as there); contrast uses the existing tokens (`bg-brand` with `text-brand-foreground`, ink text) and adds no colour pair (if one is added it goes into `apps/web/src/a11y/token-contrast.test.ts`). The dialog body scrolls (`max-h-[calc(100dvh-2rem)]`, `overflow-y-auto`) and the footer with Cancel and Use this place is **always visible** (a flex column: the scrolling region and the footer are siblings), at 320 px wide and at 200 % zoom, and while the on-screen keyboard is open during address search. Transitions are `motion-reduce:transition-none`. The suggestion list of `LocationPickerField` stays above the dialog (it already uses `OVERLAY_MODAL_Z`) and is not clipped by the scrolling region (checked in a test or, if jsdom cannot, named in the Completion Notes as a manual check).
16. **Translations.** The `ScoutLocation` namespace exists in `apps/web/locales/en.json` and `id.json` with the keys of "Translations" below; both files hold the same keys (a test compares the key sets). The dialog's strings come in as `labels`; the `ScoutLocationDialogLabels` type has one required field per key the dialog shows, so a missing label is a type error. Numbers (the radius) are formatted with `Intl.NumberFormat` through the active locale; the unit text comes from `radiusValue` with an ICU number.

## Tasks / Subtasks

- [x] **Task 1: Start from a current master** (AC 1 to 16)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). Read `_bmad-output/project-context.md` and the area files `project-rules/frontend-ui.md` and `testing.md` (and `security.md`: the code handles user data) before editing.
  - [x] Run `pnpm --filter web test -- location-form-dialog set-default-location-dialog` and `pnpm --filter @festgrid/ui test -- LocationPickerField` once before any edit and note the baseline (all green expected). These files are the guard of Tasks 2 and 3.
- [x] **Task 2: Extract the hook, a pure refactor, its own commit** (AC 1, 2)
  - [x] Create `apps/web/src/features/locations/use-place-picker.ts` and `place-picker-map-sheet.tsx` (moved from `settings/locations/map-picker-sheet.tsx`, deleted) and `use-place-picker.test.tsx` (the hook on its own with `msw`: debounce and the 3-character rule, a suggestion, a point preview loading / resolved / error, a typing reset, `reset(initial)`, the map view state, the edit rule "no preview for the point the dialog opened with"). Use the generated `useAddressAutocompleteQuery`, `usePreviewLocationQuery` and `PreviewLocationDocument` (keep the operation name `previewLocation`, the existing tests answer by name).
  - [x] Change `location-form-dialog.tsx` and `set-default-location-dialog.tsx` to use it; keep every behaviour listed in AC 1. The set-default dialog passes the temporary `previewGate: 'after-map-confirm'` so commit 1 changes nothing.
  - [x] Run the two existing dialog test files: green **without an assertion edit**. Commit: `refactor(16.7): one place-picker hook for the two location dialogs`.
- [x] **Task 3: The preview fix, its own commit** (AC 2)
  - [x] Delete `previewGate` and its branch; add `set-default-location-dialog.current-location.test.tsx` (resolved address after "Use my current location"; coordinates fallback when the preview fails; an edit still keeps its stored text until the point changes). Run both existing dialog tests again, unedited. Commit: `fix(16.7): show the resolved address after "Use my current location" in the default-location dialog`.
- [x] **Task 4: `showCurrentLocation`** (AC 3)
  - [x] Add the prop and its type (AC 3), two cases in `LocationPickerField.test.tsx` (new cases only), nothing else in the saved-location form.
- [x] **Task 5: The pure label helper** (AC 12)
  - [x] `packages/domain/src/scout/picked-place-label.ts` + test (address, place name, blank both, 200 and 201 code points, an emoji across the cut, negative and zero coordinates, rounding), export in `scout/index.ts`, `public-api.test.ts` case, `pnpm --filter @festgrid/domain test` (100%), regenerate the coverage badge if it moves, `pnpm --filter @festgrid/domain build`.
- [x] **Task 6: `ScoutLocationDialog`** (AC 4 to 10, 13 to 15)
  - [x] `packages/ui/src/features/scout/ScoutLocationDialog.tsx`, `.types.ts`, `.test.tsx`; export from the index; reuse `RadioGroup` (`core/ui/radio-group`), `OVERLAY_MODAL_Z`, `BUTTON_PRESS_CLASS` and the look of `LocationFilterDialog`. The draft state is local; it resets from `value` on every opening. Add the cases of AC 14 to the three accessibility suites.
- [x] **Task 7: The connected wrapper** (AC 7, 8, 10, 11, 13, 14)
  - [x] `apps/web/src/features/scout/ScoutLocationDialogConnected.tsx` (props `open`, `onOpenChange`, `value`, `onConfirm`): saved locations through the generated `useGetMyLocationsQuery` (`['getMyLocations']`, `enabled` only when the dialog is open **and** there is a session; map `id`, `name`, `radius` to `{ id, name, radiusMeters }`, status from `isLoading` / `isError`, retry = `refetch`); device position through `useViewerLocation()` (`captureExplicit` only inside `onRequestDevicePosition`; status `'ready'` at every opening, `'capturing'` while it runs, `'denied'` on `permission-denied`, `'unavailable'` on any other error or when `isAvailable` is `false`); the picker, map sheet and `pickedPlace` from the hook and `buildPickedPlaceLabel`; seeds the hook from `value` when it is `PICKED_PLACE` (text = label, coordinates = its point, marker on it). Add `ScoutLocationDialogConnected.test.tsx` (`msw`: every path of AC 7, 10, 11; the "no mutation" assertion; the "no analytics import / no storage write" source scan) and the accessibility cases.
- [x] **Task 8: Translations** (AC 16)
  - [x] `ScoutLocation` in `en.json` and `id.json` (see "Translations"), a key-parity test.
- [x] **Task 9: Verify and record** (AC 1 to 16)
  - [x] `pnpm --filter @festgrid/domain test`, `pnpm --filter @festgrid/ui test` and `lint`, `pnpm --filter web test`, `lint` and `build`; `overlay-single-copy.ratchet.test.ts` stays green; the existing tests of `LocationFilterDialog` and the two location dialogs are unedited. No `-preview` push is needed (CLAUDE.md section 7): no page mounts the dialog until Story 16.8, so there is nothing to look at on a Vercel preview; say so in the Completion Notes.
  - [ ] Check by eye, once, the dialog against the left frame of `mockups/02-location-pro-notify-signin.png` in a local run of a test page or the unit render (no prototype file is in the repository, so there is no parity manifest) and record any difference.
  - [x] Completion Notes: `Legal docs: no change` with the reason (Dev Notes, "Legal documents"); `Architecture diagram: no change`; the preview fix as the one visible change; the commands run with results (failures that are not this story's named).

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md`, `_bmad-output/project-rules/frontend-ui.md` (accessibility rules 1 to 8, loaders, layering AD-33, the sign-in rules, state management, i18n), `security.md` (user data) and `testing.md`; for the domain helper only `project-context.md` and `testing.md`.
- The Epic 11 and 12 block is **not** in play for the files this story edits, with one check: it names "location geocoding and default-location inheritance". The set-default dialog is a **location UI** that writes `setAccountDefaultLocation`; Task 2 and 3 change only its picker state and the preview call, never the mutation, the review flow (`asModeratorCorrection`) or the geocoder. Read the block in `project-context.md` once before Task 2 and stop and ask if a change reaches the mutation.
- PRD: Section 3.23 (FR159: "the location choice gains a 'pick a location' option"; FR164 is not this story), 4.25 (`ScoutFilter` location fields). Spine: AD-73 rules 3, 9 and 10, AD-33 (overlay tiers), AD-6 (i18n), AD-5 (analytics: none here). UX: `ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` ("Behaviour in the prototype": "Location popup: everywhere, device position, saved places, another location (address search or a point on the map), radius") and `mockups/02-location-pro-notify-signin.png`.
- Decisions (owner, `decisions/s-C20-parta.md`): the contracts' conventions come first; only a place picked by hand is stored, never the current position; an account is not part of a filter; the repository is public (fictional fixtures only, no real names, URLs or keys); the hook stays in this story and the preview fix is a separate commit (2026-12-26).

### Current code state, what this story changes, what must be preserved

- `apps/web/src/app/[locale]/settings/locations/location-form-dialog.tsx` (UPDATE, 478 lines): add / edit form for a saved location. Holds, in `useState`, the name, address text, selected place id and description, radius, dropdown flag, pending coordinates, map-open flag, geolocation error and `mapViewState`; runs `useAddressAutocompleteQuery` (enabled when open, 3+ characters, no selection, no pending point) and `usePreviewLocationQuery` (enabled for a pending point that differs from the edited location's); writes the text from the preview ("resolving address...", the address, or the coordinates fallback `addressPreviewErrorFallback`); `handleSelectSuggestion` fires an inline `previewLocation(placeId)` request to centre the map; `handleUseCurrentLocation` calls `captureGeo` (= `captureExplicit`) and maps `permission-denied`, `timeout`, `unavailable` to texts; `handleMapConfirm`; `isSaveDisabled` rules (name, radius 1 to 50, a place id or a point, address untouched in edit mode); create / update mutations, the `saved_location_added` event, toast, `getMyLocations` invalidation; renders `MapPickerSheet` as a **sibling** of the `Dialog`. **Changes:** the picker state and queries move into the hook. **Preserve:** every item named as staying in AC 1, the exports (`UserLocation`), the text keys of `SavedLocationsPage`.
- `apps/web/src/app/[locale]/settings/account/set-default-location-dialog.tsx` (UPDATE, 414 lines): the same copy with `isInitializing` (preview enabled only after `handleMapConfirm`, the quirk of AC 2), no name or radius, `initialLocation` with optional `coordinates`, `mode` set or edit, `asModeratorCorrection`, `onSaved`, PostHog events `subscription_default_location_set` / `_edited`, texts with `|| "fallback"` English defaults (keep them). **Changes:** as above, plus the fix. **Preserve:** the mutations, the toasts, the `getMySubscriptions` invalidation, the "edit without coordinates leaves the text only" rule (`initialLocation.coordinates` absent: `pendingCoords` and the map state stay unset and Save needs a fresh pick).
- `apps/web/src/app/[locale]/settings/locations/map-picker-sheet.tsx` (MOVE and DELETE, 140 lines): a bottom `Sheet` (`h-[90vh]`) around `LocationPickerMapPanel` with its own debounced autocomplete, a `previewLocation(placeId)` query that moves the marker and view, the dropdown flag, and a reset when it closes; the confirm calls `onConfirm(marker)` then `onClose()`. `NEXT_PUBLIC_GEOAPIFY_MAPS_API_KEY` is read here. **Preserve** all of that; the labels are `SavedLocationsPage` keys today, so the moved sheet takes its labels as a prop (`labels`) and the two old dialogs pass the same `SavedLocationsPage` strings.
- `packages/ui/src/features/locations/LocationPickerField.tsx` (UPDATE, 166 lines): address input (`id="location-address"`, `required`), two buttons "use my current location" (`id="use-current-location"`) and "pick on map", a suggestions dropdown at `OVERLAY_MODAL_Z`, `resolvedPreview` swaps the shown text, `error` shows `data-testid="geolocation-error"`. **Changes:** render the first button only when `showCurrentLocation !== false`. **Preserve:** ids, test ids, behaviour. Note for Scout: the input id is fixed (`location-address`), so only one picker may be mounted at a time; the Scout dialog is never open together with another picker.
- `packages/ui/src/features/locations/LocationPickerMapPanel.tsx` and `.types.ts` (READ ONLY): props `apiKey`, `center`, `zoom`, `marker`, `onMarkerChange`, `onViewStateChange`, in-panel search, `onConfirm`, `onCancel`, `isConfirmDisabled`, labels.
- `packages/ui/src/features/events/LocationFilterDialog.tsx` (READ ONLY, the look and pattern): Radix `Dialog` with `OVERLAY_MODAL_Z`, `RadioGroup` rows (`min-h-11`, chosen = `bg-brand`), the radius `<input type="range">`, footer buttons. Do **not** reuse it or its props (it writes the URL filter, which AD-73 rule 10 forbids for Scout; contracts 2: "Do not reuse `useNearbyFilter`, `useTemporalFilter` and `FilterHub`").
- `apps/web/src/lib/hooks/useViewerLocation.ts` (READ ONLY): `captureExplicit()` always calls the real `getCurrentPosition` and writes the coordinate to the device-state store; `isAvailable`, `isCapturing`; the error is the message `permission-denied`, `timeout`, `unavailable` (type `GeolocationCaptureError`). `useViewerLocation` also captures silently app-wide when the browser already granted permission: that is existing behaviour and is not a Scout dialog's doing.
- `apps/web/src/features/locations/queries.graphql` (READ ONLY): `getMyLocations` (`id`, `name`, `locationDetails.coordinates { lat lng }`, `radius` in metres), `addressAutocomplete`, `previewLocation(latitude, longitude, placeId)` (`formattedAddress`, `placeName`, `coordinates`, ...). **No new document and no schema change** in this story.
- `packages/shared-types/src/scout.ts` (READ ONLY, 16.1): `ScoutFilterLocation`, `ScoutLocationKind`. `packages/domain/src/scout/config.ts` (READ ONLY): `SCOUT_PLACE_LABEL_MAX_LENGTH` = 200. `packages/domain/src/scout/index.ts` (UPDATE: one export line; contracts 11: later stories only add).
- `apps/web/locales/en.json`, `id.json` (UPDATE: one new namespace; the other stories add theirs: merge conflicts are resolved by keeping both).

### The hook, in outline (a guide; the tests decide)

```ts
usePlacePicker({
  enabled: boolean,                       // open: gates the queries
  initial?: { text: string; coordinates?: Coordinates; placeId?: string | null },  // an edit or a seeded value
  labels: { resolving: string; previewFallback(c: Coordinates): string },
  previewGate?: 'after-map-confirm',      // TEMPORARY (commit 1 only, deleted in commit 2)
}): {
  text; suggestions; isSuggestionsLoading;
  selectedPlaceId; coordinates;            // the pending point (typed-over = null)
  suggestionPoint: { status: 'idle'|'loading'|'resolved'|'error'; coordinates?; formattedAddress?; placeName? };  // previewLocation(placeId)
  preview: { status: 'loading'|'resolved'|'error'; text } | null;                // previewLocation(point), the field's resolvedPreview
  geoError: string | null; setGeoError(text);
  onSearchInputChange(v); onSelectSuggestion(placeId, description);
  applyPoint(c: Coordinates);              // "current location" or a confirmed map point
  map: { isOpen; open(); close(); view: { center; zoom; marker }; onConfirm(c); ...sheet props };
  reset(initial?);                         // called on every opening
}
```

Rules the hook keeps from the two copies: the 300 ms debounce and the 3-character minimum; suggestions are queried only while nothing is chosen and no point is pending; typing clears the chosen place, the point and the geolocation error; a chosen suggestion centres the map on its point (fire-and-forget; a failure only `console.warn`s a fixed text, never the place); a confirmed or captured point sets the marker and keeps the zoom (default 15, 12 before any point); the default centre is the fixed `DEFAULT_CENTER` (central Jakarta, as the two dialogs). **It never receives or reads the device position.** The caller (a dialog) calls `captureExplicit` and passes the answer to `applyPoint`; the Scout wrapper does not call `applyPoint` from the device at all (AC 8).

### Dialog state, in outline

- Draft: `choice` (`'everywhere' | 'device' | 'saved:<id>' | 'picked'`), `radiusKm`, `radiusTouched`. Opening: derive from `value` (AC 4 to 6, 10). The footer reason (AC 9) is a pure function of `(choice, devicePositionStatus, savedLocationsStatus, pickedPlace, value)`: export it as a small internal function with a table test of every row of the priority list.
- The device row: on activating it (click, Space or Enter; **not** an arrow key, owner 2026-12-26) call `onRequestDevicePosition()` once per choosing; the status texts (capturing, refused, unavailable, saved loading) share one `role="status"` region that is always in the DOM before its text changes (an unmounted live region is not announced); the retry button sits outside it.
- `savedLocations` ids are the keys of the radio values; a saved row's accessible name is `${name}, ${radius}` through the label function (`labels.savedRowName(name, km)`), not a string built in the component.

### Decisions of the review round (owner, 2026-12-26; they refine AC 6 and AC 7, no AC meaning is changed)

- **Radius (AC 6):** the slider still shows the stored radius rounded to whole km and clamped to 1 to 50, but when the user did not touch the slider and the place is the same (the row the dialog opened on; for "another place" the same point), `onConfirm` carries the stored `radiusMeters` as it is (500 m stays 500 m, 80000 m stays 80000 m). Away and back to the opening row with the slider untouched also gives the stored value. A touched slider, or another row or place, gives whole km times 1,000 as before. Contracts 8.4 notes this.
- **Arrow keys (AC 7):** arrowing onto "My location now" selects the row but does not ask the browser (an arrow key only moves the choice; Radix clicks the row it arrows onto, which the dialog tells apart by the held arrow key). `onRequestDevicePosition()` is called on click, Space or Enter on that row, once per choosing; the retry button still calls it.
- **Device position store (AC 8, AC 13):** the wrapper keeps no copy of the position and passes it nowhere, but `useViewerLocation().captureExplicit` itself writes it to the device-state store (allowed by AC 13) and that request keeps running if the dialog closes meanwhile. The old comment "the answer is not kept" was wrong and is corrected.
- **Second visible change of commit 1:** an explicit re-pick (map confirm or applied point) of the point an edit opened with now runs the preview in the saved-location form too. AC 2's "one visible change" is the set-default fix; this one is recorded here and pinned by a test.

### Architecture & UX Gate Findings

- **Source of Gate 1 and Gate 3:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25): Gate 1 and Gate 3 were not re-run. This story is the answer to **G3-3** (address search, preview and map state are copied in two web dialogs; the hook is built once) and **G3-7** (`useNearbyFilter`, `useTemporalFilter` and `FilterHub` write to the URL and send filter contents to analytics: not reused, see Current code state). The readiness report lists no prerequisite story for 16.7.
- **Lightweight guard (anything outside the sweep?):** no external service, queue, Lambda, schedule, library, table, column, environment variable or infrastructure is added; no new GraphQL field or document; `@festgrid/domain` is already a dependency of `apps/web` and `packages/ui`. **No gap found.**
- **Gate 2 (UI complexity and reusability), run 2026-12-26** in Freya's lens against the draft scope: **one gap and one soft point.** *Gap:* the hook extraction and the refactor of two shipped dialogs would be safer as its own prerequisite story ("16.7a"). **Decided by the owner on 2026-12-26: it stays in this story** (the epic's criteria say so, the readiness report already made 16.7 a split off the editor, slice C20 lists three stories). The risk the gate named is handled inside the story instead: Task 2 and 3 are the **first** tasks, each its own commit, a pure refactor first, guarded by the existing tests of both dialogs with no assertion edit, so a reviewer or a revert can take them apart from the new dialog. *Soft point (no split):* the connected wrapper is thin glue and stays here: the privacy rules of AD-73 (the device position never stored, never a marker) are enforced there. The gate's nine accessibility and layout points are written into AC 5 to 10 and 14, 15 (nested overlays and focus, keyboard without the map, device-position states in text, radius semantics, disabled reasons, saved-location states, small screens, reduced motion, initial focus, `ph-no-capture`, no analytics).
- **A second finding the owner answered (2026-12-26):** the preview quirk of the set-default dialog (AC 2): fix it, in a separate step.
- **No new prerequisite story, no `sprint-status.yaml` entry beyond this story's own and no `epics.md` change** came out of the gates.
- **Infrastructure shard check** (`docs/infrastructure/index.md`): no backend compute, queue, EventBridge, API Gateway or database change; `1-frontend.md` needs no new section (no new library or hosting); `5-geolocation.md` is unchanged because the explicit capture path is the one it already describes. `architecture-diagram.md` and `high-level-overview.md` are unchanged. **Cloud or external service setup:** none (the map key `NEXT_PUBLIC_GEOAPIFY_MAPS_API_KEY` is read by the sheet today; `SETUP_WALKTHROUGH.md` is not touched).

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration, no GraphQL change.** The alignment points the code must keep:

| Thing | Source | TypeScript (`ScoutFilterLocation`) | Note |
|---|---|---|---|
| radius | `getMyLocations.radius` Int, **metres** (1,000 to 50,000) | `radiusMeters: number` | the dialog works in whole km and sends `km * 1000`; a saved radius is clamped to 1 to 50 km for the slider |
| coordinates | GraphQL `{ lat, lng }` | `Coordinates { latitude, longitude }` | mapped in the hook / wrapper, one place each side (contracts 1) |
| saved location id | `UserLocation.id` (uuid string) | `locationPreferenceId: string \| null` | `null` only when read from a stored filter whose row is gone; the dialog never writes `null` |
| picked label | `previewLocation.formattedAddress` / `placeName` | `label: string`, 1 to 200 code points | `buildPickedPlaceLabel`; matches `scout_filters_place_check` |
| device position | `useViewerLocation` | not part of any result | `CURRENT_POSITION` has `radiusMeters` only |

- **Required DB migration changes:** none. **Required TypeScript changes:** the new component, hook, wrapper and helper; `LocationPickerFieldProps` gains one optional prop. **Backward compatibility and rollout:** purely additive; the two shipped dialogs keep their behaviour except the one recorded fix; nothing mounts the new dialog until Story 16.8.
- **Verification checks:** the tests listed under "Testing Requirements"; the two existing dialog test files unedited; `pnpm --filter web build` (generated types and the moved sheet compile).

### State management and async loaders

- **State categories.** Saved locations and the two previews are **Server State (React Query)**: the existing `['getMyLocations']` key and the generated query hooks, `enabled` only with a session and an open dialog (a signed-out visitor never reaches this dialog, the page is gated by Story 16.10, but the query still must not fire without a token: see `security.md`, "Every sign-out empties the browser's query cache"). The draft (row, radius, picked place, map view, open flags) is **local component state** and is dropped on close. **No URL State (nuqs)** (AD-73 rule 10 forbids a place in the URL) and **no new Client Global State (zustand)**: the existing `useViewerLocationStore` is read only through `useViewerLocation()`.
- **Loader category: Non-Blocking.** The saved list shows a status line and keeps the fixed rows usable; the address preview shows "resolving address..." in the field and a reason under the button; the device position shows "Finding your position...". **No `BlockingLoader`**: the dialog saves nothing (the filter is saved by Story 16.8's editor, which owns that loader).

### Analytics (AD-5)

**None.** No event is added or sent (contracts 9: "Scout adds no other event and no property about a filter"; AD-73 rule 10). A test scans the new files for analytics imports (AC 13).

### Translations (AD-6)

Namespace `ScoutLocation` in `apps/web/locales/en.json` **and** `id.json`, the same keys (a parity test). Indonesian text for the rows comes from the approved mockup (left frame); the rest is written in the same register and checked by the owner's reviewer. `{count}` is an ICU number.

| Key | English | Indonesian |
|---|---|---|
| `title` | Choose event location | Pilih lokasi acara |
| `close` | Close | Tutup |
| `everywhereLabel` | Everywhere | Semua wilayah |
| `everywhereHint` | No distance limit | Tanpa batas jarak |
| `deviceLabel` | My location now | Lokasi saya saat ini |
| `deviceHint` | Uses your device position | Memakai posisi perangkat |
| `deviceCapturing` | Finding your position... | Mencari posisimu... |
| `deviceDenied` | Your position was refused. Allow location for this site in your browser settings, then try again. | Posisimu ditolak. Izinkan lokasi untuk situs ini di pengaturan browser, lalu coba lagi. |
| `deviceUnavailable` | Your device cannot give its position now. | Perangkatmu belum bisa memberi posisinya. |
| `deviceRetry` | Try finding my position again | Coba temukan posisi saya lagi |
| `savedHeading` | Saved places | Lokasi tersimpan |
| `savedRowName` | {name}, {count, number} km | {name}, {count, number} km |
| `savedRowHint` | Saved place · {count, number} km | Lokasi tersimpan · {count, number} km |
| `savedLoading` | Loading saved places... | Memuat lokasi tersimpan... |
| `savedError` | Your saved places could not be loaded. | Lokasi tersimpan belum bisa dimuat. |
| `savedRetry` | Reload saved places | Muat ulang tempat tersimpan |
| `savedMissing` | The saved place of this filter was deleted. Choose another place. | Lokasi tersimpan filter ini sudah dihapus. Pilih lokasi lain. |
| `pickedLabel` | Pick another place... | Pilih lokasi lain... |
| `pickedHint` | Search an address or pick on the map | Cari alamat atau pilih di peta |
| `pickedOptionalMap` | The map is optional: you can search by address. | Peta bersifat opsional: kamu bisa mencari lewat alamat. |
| `pickedFailed` | That place could not be found. Try another, or pick it on the map. | Tempat itu tidak ditemukan. Coba yang lain, atau pilih di peta. |
| `addressLabel` | Address | Alamat |
| `addressPlaceholder` | Search address or place name | Cari alamat atau nama tempat |
| `addressSearching` | Searching... | Mencari... |
| `addressNoResults` | No results found | Tidak ada hasil |
| `pickOnMapLabel` | Pick on map | Pilih di peta |
| `resolvingAddress` | resolving address... | mencari alamat... |
| `mapSheetTitle` | Select a place on the map | Pilih tempat di peta |
| `mapSearchPlaceholder` | Search address or place name | Cari alamat atau nama tempat |
| `mapSearchSearching` | Searching... | Mencari... |
| `mapSearchNoResults` | No results found | Tidak ada hasil |
| `mapErrorLabel` | The map could not be loaded. You can search by address instead. | Peta belum bisa dimuat. Kamu bisa mencari lewat alamat. |
| `mapCancelLabel` | Cancel | Batal |
| `mapConfirmLabel` | Use this point | Pakai titik ini |
| `radiusLabel` | Radius | Radius |
| `radiusValue` | {count, number} km | {count, number} km |
| `cancel` | Cancel | Batal |
| `confirm` | Use this place | Pakai lokasi ini |
| `reasonNoChoice` | Choose where the filter looks. | Pilih area yang dicari filter. |
| `reasonDeviceWaiting` | Waiting for your position. | Menunggu posisimu. |
| `reasonDeviceFailed` | Your position is not available. Choose another place. | Posisimu belum tersedia. Pilih lokasi lain. |
| `reasonNoPlace` | Search an address or pick a point on the map. | Cari alamat atau pilih titik di peta. |
| `reasonResolving` | Finding the address of this place. | Mencari alamat tempat ini. |

The component never builds these with string concatenation in a way that breaks Indonesian word order: each sentence is one key. Types and categories are not used here.

### Legal documents (`CLAUDE.md` section 8)

- **Check against the triggers:** this story stores nothing (the dialog returns a value to its caller; the draft is dropped on close), adds no vendor, SDK or model (the address search and preview already exist and already receive the typed address), no cookie, storage key or analytics event, no retention change, no sign-in method or notification type, and nothing goes live (no page mounts the dialog before Story 16.8; the stored place is written by Story 16.6).
- **Result: `Legal docs: no change`** (write exactly this in the Completion Notes). **For the reviewer:** the trigger "a new kind of personal data ... about people named or shown in posts / users" first applies when Story 16.6 stores a picked place in `scout_filters` (a place label and a point chosen by the user); the readiness report (point 5 of "For the owner or the architect") left open whether the in-app privacy tab of Story 15.3 mentions Scout. This story does not decide it.

### Package boundaries

- **Reusable component:** `ScoutLocationDialog` is created in **`packages/ui`** (`features/scout/`, presentational: labels, state and callbacks as props; no `next-intl`, no React Query, no analytics, no data access). The `LocationPickerField` change is in `packages/ui` too.
- **Reusable function or mechanism:** the label helper is pure, dependency-free and Scout-specific: **`packages/domain/src/scout/`** (AC 12), 100% covered, no React, no ORM, no Node-only import (frontend-safe). The hook is React and React Query and therefore **`apps/web/src/features/locations/`**, not `packages/domain` (state management stays in `apps/web`).
- **Dependency rules:** `@tanstack/react-query` and the generated GraphQL hooks only in `apps/web`; `packages/ui` gets no new dependency; no `zod`, `ajv`, Firebase, Playwright, `nuqs` or `zustand` is added or used by the new files (the store is read through the existing hook). No shared package mixes these domains.
- **Query DSL rule (AD-1, AD-2):** this story retrieves no event collection and adds no endpoint.
- **Schema changes:** none (so the "Drizzle-kit generated migration" rule does not apply; if a migration seems needed, stop and ask).

### Previous story intelligence

- **Story 16.1 (done)** put `ScoutFilterLocation` and the closed lists in `packages/shared-types`; import them, write no second shape. Its reviews found tests that check one side of a comparison: here assert both directions (a result **has** the radius **and** has no coordinates for `CURRENT_POSITION`; a refused position keeps the row **and** disables the button).
- **Story 16.4 (done)** built `validateScoutFilterParts` and `SCOUT_PLACE_LABEL_MAX_LENGTH` (200 code points): the label helper cuts at exactly that number, counted in code points as `scout-filter-input.ts` counts them (`countCodePoints`); use the same counting so a label the helper makes is never refused by the validator. It owns `packages/domain/src/scout/`; this story only adds one file and one export line.
- **Story 16.5 (part A done, part B later)** is the style reference for the dialog's pattern (`ConfirmActionDialog`, `OVERLAY_MODAL_Z`, focus capture and return) and for the "web wrapper alone talks to the network" split. Part B of 16.5 adds a `Switch` and `ComingSoonDialog` to `packages/ui` and the `packages/ui` index and the three accessibility suites; this story edits the same index and suites: add only your own lines and keep both sides on a merge conflict.
- **Test style:** web and `packages/ui` use Vitest with Testing Library and `msw`; `packages/domain` uses `tsx --test` with `c8` at 100%; fixtures use fictional names and made-up coordinates only (the shared `DEFAULT_CENTER` is a public city centre, not a person's place).

### Git intelligence

At creation the branch is `claude/s-C20-parta-preview`; its latest commits are the Story 16.5 part A dev, review and ledger commits (`7cd50af`, `d1e860c`, `cdb7496`), touching `apps/backend`, generated types and docs only, and Story 16.4's `packages/domain/src/scout`. `origin/master` has moved on (PR 490, `99a5a4e`): merge it first (Task 1). Nothing recent touches `apps/web/src/app/[locale]/settings/locations`, `settings/account/set-default-location-dialog.tsx` or `packages/ui/src/features/locations`, so the refactor starts from stable files. `apps/web/locales/*.json` and `packages/ui/src/index.ts` change in almost every story: expect a trivial conflict and keep both sides.

### Latest technical information

No new library or version. The dialog uses `@radix-ui/react-dialog` and the existing `RadioGroup` (`@radix-ui/react-radio-group`), both already dependencies of `packages/ui` (check `overlay-single-copy.ratchet.test.ts` stays green). Radix `Dialog` portals stack in the order they open, so a `Sheet` opened later renders above the dialog and Radix pauses the lower layer's focus trap and dismiss handling: this is why the sheet is a sibling, not a child, of the dialog (the same pattern `location-form-dialog.tsx` already uses, with its test at the line that expects the sheet title). A Radix `RadioGroup` fires `onValueChange` only when the value changes, so re-tapping the selected device row does not call `onRequestDevicePosition`; the "Try again" button covers a retry. `navigator.geolocation` errors map to the three messages the app already uses (`permission-denied`, `timeout`, `unavailable`).

### Project Structure Notes

- New: `apps/web/src/features/locations/{use-place-picker.ts, use-place-picker.test.tsx, place-picker-map-sheet.tsx}`; `apps/web/src/app/[locale]/settings/account/set-default-location-dialog.current-location.test.tsx`; `apps/web/src/features/scout/{ScoutLocationDialogConnected.tsx, ScoutLocationDialogConnected.test.tsx}`; `packages/ui/src/features/scout/{ScoutLocationDialog.tsx, ScoutLocationDialog.types.ts, ScoutLocationDialog.test.tsx, index.ts}`; `packages/domain/src/scout/{picked-place-label.ts, picked-place-label.test.ts}`.
- Updated: `location-form-dialog.tsx`, `set-default-location-dialog.tsx`, `LocationPickerField.tsx` and `.types.ts` (+ two new test cases), `packages/domain/src/scout/index.ts`, `packages/domain/src/public-api.test.ts`, `packages/ui/src/index.ts` (and `features/locations/index.ts` if the types are exported there), the three `packages/ui/src/a11y` suites, the `apps/web/src/a11y` suites, `en.json`, `id.json`, the domain coverage badge if it moves.
- Deleted: `apps/web/src/app/[locale]/settings/locations/map-picker-sheet.tsx`.
- Conflicts or variances: the contracts name `apps/web/src/features/scout` for Scout web code (8) and `packages/ui/src/features/scout/` for the dialog (8.4); both are used. The contracts' table of owners (11) lists no owner for `features/locations` files: this story owns the hook and the moved sheet; a later story that needs them only imports them. Contracts 8.4 says the picker is "wired by the web": that wiring is `ScoutLocationDialogConnected`, named here because 16.8 needs one component to mount.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.7"; "Story 16.8" (the caller)]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 4.1, 8.4, 10, 11, 12, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-73 (rules 3, 6, 9, 10), AD-33, AD-6, AD-5]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G3-3, G3-7]
- [Source: PRD `prd.md`, 3.23 (FR159), 4.25]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` and `mockups/02-location-pro-notify-signin.png`]
- [Source: `_bmad-output/project-context.md`; `_bmad-output/project-rules/frontend-ui.md`, `security.md`, `testing.md`]
- [Source: `apps/web/src/app/[locale]/settings/locations/location-form-dialog.tsx`, `map-picker-sheet.tsx`; `settings/account/set-default-location-dialog.tsx`; `packages/ui/src/features/locations/`; `packages/ui/src/features/events/LocationFilterDialog.tsx`; `apps/web/src/lib/hooks/useViewerLocation.ts`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md` (owner, 2026-12-25 and 2026-12-26)]
- [Source: `_bmad-output/implementation-artifacts/16-1-fix-the-scout-data-structure-tables-and-shared-types.md`, `16-4-turn-saved-filters-into-one-safe-condition.md`, `16-5-show-one-coming-soon-popup-and-record-interest.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/frontend-ui.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-73 (rules 3, 9, 10), AD-33, AD-6, AD-5 (no event), AD-3 (no schema change)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 4.1, 8.4, 10, 11, 12, 13
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no shard needs a change)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/web/src/features/locations/use-place-picker.ts`, `use-place-picker.test.tsx`, `place-picker-map-sheet.tsx` (new)
- `apps/web/src/app/[locale]/settings/locations/map-picker-sheet.tsx` (deleted); `location-form-dialog.tsx` (hook)
- `apps/web/src/app/[locale]/settings/account/set-default-location-dialog.tsx` (hook, then the fix) and `set-default-location-dialog.current-location.test.tsx` (new)
- `packages/ui/src/features/locations/LocationPickerField.tsx`, `.types.ts`, `LocationPickerField.test.tsx` (new cases only)
- `packages/domain/src/scout/picked-place-label.ts`, `picked-place-label.test.ts` (new); `scout/index.ts`; `src/public-api.test.ts`; `docs/badges/domain-coverage.json` if it moves
- `packages/ui/src/features/scout/ScoutLocationDialog.tsx`, `.types.ts`, `.test.tsx`, `index.ts` (new); `packages/ui/src/index.ts`; `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` (cases added)
- `apps/web/src/features/scout/ScoutLocationDialogConnected.tsx`, `.test.tsx` (new); `apps/web/src/a11y/*` suites (cases added)
- `apps/web/locales/en.json`, `id.json` (namespace `ScoutLocation`)
- Not touched: `apps/backend`, `packages/database`, `packages/shared-types`, `apps/infrastructure`, `ci.yml`, any `.graphql` file or the generated types, `apps/web/content/legal/*`, `docs/infrastructure/*`, `epics.md`, the contracts, the existing assertions of any test.

### Rule Mapping

- AD-73 rule 9 (places reuse the picker, map and `useViewerLocation`; only a hand-picked place is stored; no "use my current location" shortcut; no marker from the device) -> AC 3, 7, 8, 11.
- AD-73 rule 10 (`ph-no-capture`; no filter content, place, position or id list in analytics, logs or URLs) -> AC 13.
- AD-73 rule 3 and 6 (a deleted saved location leaves its filter in place, marked) -> AC 10 (the dialog's own handling of a gone row).
- Contracts 2 / G3-7 (do not reuse the URL-writing filter pieces) -> Current code state; AC 4.
- Contracts 8.4 (props, default radius 5 km, `showCurrentLocation`) -> AC 3, 4, 6.
- Contracts 10 (`ScoutLocation` namespace, both files) -> AC 16.
- G3-3 (one hook for the copied code) -> AC 1, 2.
- Frontend rules: accessibility rules 1 to 8 (native element first, names, one toggle state, shared Radix overlays, 44 px targets, the three suites) -> AC 7, 14, 15; Layering AD-33 (`OVERLAY_MODAL_Z`, no raw `z-` class) -> AC 4, 14; Loaders (Non-Blocking, no blocking overlay: nothing is saved) -> State section; i18n (every string a key, no raw enum or number) -> AC 16; state management (React Query in `apps/web` only, no URL, no new store) -> State section; neobrutalist tokens (no per-screen hex, `bg-brand`, `border-ink`) -> AC 15.
- Persistent rules: reusable UI in `packages/ui`; reusable pure function in `packages/domain`; no schema change; locale keys listed; no analytics event; state and loader categories stated; no cloud service setup.

### Verification Plan

- From the repository root: `pnpm --filter @festgrid/domain test` (100% coverage, then `pnpm coverage:badge` if needed) and `build`; `pnpm --filter @festgrid/ui test` and `lint`; `pnpm --filter web test`, `lint` and `build`.
- Guards that must stay green **unedited**: `location-form-dialog.test.tsx`, `set-default-location-dialog.test.tsx`, `LocationPickerField.test.tsx` (existing cases), `LocationFilterDialog.test.tsx`, `overlay-single-copy.ratchet.test.ts`, `apps/web/src/a11y/token-contrast.test.ts`, `responsive` and `eslint-a11y-scope` tests.
- Boundary proof: `git diff --stat origin/master` lists only the files of the File Change Plan; two refactor commits are separate (`git log --oneline` shows commit 1 and commit 2 apart).
- Manual or recorded check (named in the Completion Notes): the dialog against the left frame of mockup 02 (rows, yellow title bar, slider, the two footer buttons); the suggestion list not clipped inside the scrolling body; 320 px and 200 % zoom.

## Pre-Coding Approval Gate

State: **approved** by delegate: decider on 2026-12-26 (source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md`, "Story 16.7", "Gate approval 2026-12-26").

- [x] Scope confirmation: AC 1 to 16 only; the hook extraction (with its separate preview-fix commit), `showCurrentLocation`, the pure label helper, the presentational dialog, the connected wrapper, the translations and their tests; **no** mount on a page, no API or schema change, no analytics, no legal text.
- [x] Architecture and boundary confirmation: dialog and picker prop in `packages/ui`; hook, sheet, wrapper, queries in `apps/web`; label helper in `packages/domain/src/scout`; contracts 8.4 props kept (two optional additions); nothing stores a place or the device position.
- [x] Testing plan confirmation: the tests of "Testing Requirements", the two existing dialog test files unedited, the three accessibility suites.
- [x] Choices that go beyond the epic's wording, each with its source:
  1. **The hook stays in this story, as Task 2 and 3, each its own commit** (a pure refactor first, then the fix). Source: owner, 2026-12-26 (question of the root session).
  2. **The preview quirk of the set-default dialog is fixed, in the separate second commit.** Source: owner, 2026-12-26.
  3. **`onRetrySavedLocations?` and `className?` are added to the props of contracts 8.4.** Source: contracts opening paragraph ("a story may add a field or parameter to a shape"); Gate 2 (an error needs a retry).
  4. **`ScoutLocationDialogConnected` is built here**, so 16.8 mounts one component. Source: contracts 8.4 ("wired by the web"), Gate 2 soft point.
  5. **`pickedPlace` is `null` while the address resolves, and a search suggestion whose preview fails gives no place** (the map path falls back to coordinates). Source: epic AC 2 ("when that fails the coordinates are the label": only possible when a point exists).
  6. **A refused device position keeps the row selected and disables Use this place with a reason; "Try again" retries.** Source: epic AC 4; Gate 2 points 3 and 5.
  7. **The radius the user sets by hand is kept across rows; defaults per kind: saved location's radius, else 5 km.** Source: contracts 8.4; Gate 2 point 4.
  8. **A gone saved location leaves no row selected and a note.** Source: AD-73 rule 6 (the filter keeps its kind and matches nothing); Gate 2 point 6.
  9. **The label helper is in `packages/domain/src/scout/`**, which belongs to Story 16.4 ("later stories only add"). Source: contracts 11; the persistent rule that a reusable pure function goes to `packages/domain`.
  10. **No `-preview` branch and no parity manifest** (nothing mounts the dialog; no prototype file is in the repository). Source: `CLAUDE.md` section 7.
  11. **`Legal docs: no change`**, the trigger first applies in Story 16.6. Source: `CLAUDE.md` section 8.
- [x] Explicit approval state: approved (delegate: decider, 2026-12-26)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep found no prerequisite story for 16.7; Gate 2's one gap (a separate story for the hook) was **accepted by the owner as not split** on 2026-12-26.

## Testing Requirements

- [x] **Hook (`use-place-picker.test.tsx`, `msw`):** debounce 300 ms and the 3-character minimum (2 characters send nothing); a suggestion centres the map and exposes its point **and** label; a failed `previewLocation(placeId)` leaves `coordinates` `null` and the status `error`; a point preview loading, resolved and error text (coordinates fallback); typing clears the choice, the point and the error; `reset(initial)` for an edit and for a seeded value; the edit rule (no preview for the point the dialog opened with, a changed point previews); the map view keeps its zoom on confirm; **no import of the device position** (the hook's source has no `useViewerLocation`).
- [x] **Existing dialogs (unedited guards):** `location-form-dialog.test.tsx`, `set-default-location-dialog.test.tsx` green after commit 1 **and** after commit 2. **New** `set-default-location-dialog.current-location.test.tsx`: after "Use my current location" the field shows the resolved address; when the preview fails it shows the coordinates fallback; an edit with stored coordinates keeps its text until the point changes.
- [x] **`LocationPickerField`:** new cases: `showCurrentLocation={false}` renders no `use-current-location` button (queryByRole null, not just hidden); omitted and `true` render it as before.
- [x] **`buildPickedPlaceLabel` (`packages/domain`, 100%):** address wins; trimmed; blank address falls back to the place name; both blank falls back to `lat, lng` with four decimals (negative values, zero, rounding up); 200 code points kept whole, 201 cut to 200; an emoji (one code point, two UTF-16 units) at the cut is not split; the result is never empty.
- [x] **`ScoutLocationDialog` (Testing Library):** every row and its hint; the result for each of the four kinds, with `radiusMeters` in metres and **no coordinates for `CURRENT_POSITION` and `SAVED_LOCATION`**; Cancel, Escape, overlay click and the close button call `onOpenChange(false)` and never `onConfirm`; reopening starts again from `value` (a half-changed draft is gone); the radius defaults (value, saved row, 5), the kept hand-set number, clamping of 500 m and 80 km radii; `aria-valuetext`; no slider for Everywhere; the device row: no request on open with `CURRENT_POSITION`, one request per choosing, status texts, the retry button, the row stays selected on `denied`; the table of reasons (each priority, button enabled when none); saved states (loading keeps the three fixed rows, error with retry, empty without the heading, gone id with the note, loading holds the saved row of `value`); long name truncated with the full accessible name; `ph-no-capture` on overlay and content; `placePicker` is rendered inside "another place".
- [x] **`ScoutLocationDialogConnected` (`msw`, real hook):** the search path (typing, suggestion, `pickedPlace` null while resolving, then set, then Use this place confirms `PICKED_PLACE` with the label from the preview); a failed suggestion preview gives no place and the failure text; the map path (open the sheet, set a marker, confirm: label from the preview, and the coordinates label when the preview fails); **no "use my current location" button anywhere and no marker or centre from a held device position**; choosing the device row calls `captureExplicit` once (mocked `useViewerLocation`) and maps its errors to `'denied'` and `'unavailable'`; saved locations read through `getMyLocations` (not requested while closed); **no non-query request is sent** (no `createUserLocation`); Escape in the sheet closes only the sheet and the draft survives; focus returns to "Pick on map"; the source-scan tests (no analytics import, no `localStorage` or `sessionStorage`, no `nuqs` or router in the new files).
- [x] **Accessibility (the three suites):** axe on every state of AC 14; keyboard: arrow keys move the row, Tab order (rows, slider, picker, footer), Escape layers; screen reader: dialog name, row names with the radius, the status and alert regions exist before their text.
- [x] **Translations:** the key sets of `ScoutLocation` in `en.json` and `id.json` are equal and every key the labels type needs is present.
- [x] **E2E (Playwright):** none required: no page mounts the dialog yet; the first end-to-end path is Story 16.8 or 16.10. Say so in the Completion Notes.
- [x] **Time in tests:** no test reads the real clock for an exact value (the debounce tests use fake timers).
- [x] The pull request does not lower the overall coverage (the domain gate stays at 100%).

## Deliverables Checklist

- [x] Commit 1 (pure refactor) and commit 2 (preview fix) as two separate commits, with the existing dialog tests unedited
- [x] `showCurrentLocation`, the label helper, `ScoutLocationDialog`, `ScoutLocationDialogConnected`, the `ScoutLocation` translations and all tests
- [x] The three accessibility suites (and the `apps/web` ones) cover the dialog and the wrapper
- [x] `pnpm --filter @festgrid/domain test`, `pnpm --filter @festgrid/ui test`, `pnpm --filter web test`, lints and builds pass
- [ ] Completion Notes record: the pre-coding choices as approved, the commands run with results (failures that are not this story's named), `Legal docs: no change`, `Architecture diagram: no change`, the preview fix and the second visible change, that no `-preview` push and no E2E apply yet; **open: any difference found against the mockup** (the by-eye comparison has not been made)

## Out of Scope

- The filter editor, its "Location" row and the `locationSummary` text: Story 16.8. Mounting the dialog on any page: 16.8.
- Writing a filter, saving a place to the account, the cap and the server checks of a location: Story 16.6. Describing a filter's place in a row (`describe-scout-filter.ts`): 16.10.
- The list, the device-position freshness and the "device moved" rule: Story 16.9.
- Any change to the saved-location form's or the set-default dialog's text, layout or mutations (apart from the recorded preview fix); a rename of their translation keys.
- Moving the existing location filter of the discovery page (`LocationFilterDialog`) onto the new dialog; a second "pick a place" in the Discovery filter (a later story, if the owner wants it).
- Storing a place or a position anywhere (device, URL, analytics); remembering the last chosen place; a "recent places" list.
- A legal text for Scout places (Story 16.6 and the owner's open question 5 of the readiness report).
- Gate 2's one gap (the hook extraction as its own prerequisite story, suggested key `16.7a`) was **not split**: the owner decided on 2026-12-26 to keep it in this story. No prerequisite story key was created and no `sprint-status.yaml` or `epics.md` entry was added for it.

## Definition of Done

- [ ] AC 1 to 16 satisfied (AC 15's manual checks and Task 9's comparison with mockup 02 are still open: no browser in the sessions so far; a reviewer looks once)
- [x] Required tests passing (new tests and the unedited existing guards)
- [x] Lint and type checks passing for the touched packages (`@festgrid/domain`, `@festgrid/ui`, `web`)
- [x] Accessibility: the WCAG 2.2 AA suites include the dialog and the wrapper in every state of AC 14 (focus, names, live regions, target size, reduced motion)
- [x] Legal docs: checked against `CLAUDE.md` section 8; `Legal docs: no change` written in the Completion Notes
- [x] Architecture diagram: `Architecture diagram: no change` stated (no service, queue, Lambda, scraper, database, host or major library added)

## Completion Status

- [x] Implementation and the one review follow-up round complete. Status `review`; the Pre-Coding Approval Gate is approved. **Open for the reviewer:** Task 9's visual comparison with mockup 02 and AC 15's manual checks (320 px, 200 % zoom, on-screen keyboard, suggestion list not clipped); AC 1 to 16 and the Deliverables line about the mockup stay unticked until they are made.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), bmad-dev-story, 2026-12-26.

### Implementation Plan

- **Hook (`apps/web/src/features/locations/use-place-picker.ts`).** One `usePlacePicker({ enabled, labels })`: text, debounced (300 ms, 3+ characters) autocomplete, chosen suggestion, pending point, point preview (`usePreviewLocationQuery`, no retry), geolocation error text, map view and open flag. The background suggestion preview uses `PreviewLocationDocument` and returns `suggestionPoint` (`idle`, `loading`, `resolved`, `error`, with point, address and name); a newer action makes an older answer stale. `reset(initial)` is called by each dialog on opening; a point equal to `initial.coordinates` is not previewed and keeps the stored text, and any explicit pick (`applyPoint`, map confirm) clears that "opening point". The hook never reads the device position (a test scans its source).
- **Two commits.** Commit 1 (`fa6c0a3`) reproduced the set-default quirk with the temporary `previewGate: 'after-map-confirm'` option; the two dialog test files passed unedited. Commit 2 (`4aff7ec`) deleted the option and added `set-default-location-dialog.current-location.test.tsx`.
- **Map sheet.** `PlacePickerMapSheet` (moved with `git mv`) takes `labels`, `className` and `restoreFocusTo` (a ref to the control that gets focus back, set by the wrapper when it opens the sheet, before anything is disabled); its in-sheet search stays inside it (its map view, marker and confirm come from the hook through `picker.map.sheetProps`).
- **Dialog.** `ScoutLocationDialog` is a Radix Dialog; the draft (row, radius, "hand-set" flag) lives in a body component that is mounted only while the dialog is open, so every opening starts from `value`. The reason for the disabled button is the pure `getScoutLocationConfirmReason` (table test). Saved rows use positional DOM values (`saved-0`) because a screen reader speaks a radio's value; the draft keeps the id.
- **Wrapper.** `ScoutLocationDialogConnected` reads `getMyLocations` (`enabled: open && session`), asks the device only inside `onRequestDevicePosition` (the answer is dropped), builds `pickedPlace` and its status from the hook, and renders the map sheet as a sibling of the dialog. It resets the hook on every open and close.

### Review follow-up round (2026-12-26, `bmad-dev-story`, the one round)

The 15 `[Review][Patch]` items are done and ticked. Decisions applied from `16.7_followup.md` (owner, 2026-12-26): keep the stored radius when untouched and the place is the same; the device position is asked only on activation. Deferred and dismissed items were not touched.

**Other places fixed for the same cause (class, not instance):**
- Same cause as the "no answer leaves the text on resolving" patch: the map sheet's in-sheet suggestion preview kept `searchPlaceId` set when the answer had no point; it is now cleared on any answer (`place-picker-map-sheet.tsx`).
- Same cause as the `''` id patch: `choose()` no longer falls back to `''` for a saved row that left the list.
- Same cause as the white-on-coral / contrast patch: the chosen-row hint (muted grey on yellow, 1.5:1 in the dark theme) found by the new token pairs; the pairs of the dialog are in `token-contrast.test.ts`. `LocationFilterDialog` has the same `hover:text-white` on coral but is outside this story's diff (READ ONLY here) and is left to the owner.
- Same cause as the live-region patch: the device texts and the saved-loading text now share one persistent status region (two adjacent empty status regions also stopped the virtual screen reader loop, so they could not stay separate).
- Same cause as the dropdown patch: the suggestion list of `LocationPickerField` opens only for typed text, which also covers the stored-place edit of the two older dialogs (their unedited tests stay green).
- Same cause as the weak-test patch: sleeps and a `setTimeout` gate in the a11y support (the "slow" state is now released by the test), a "capturing" axe case that only existed in a title, the saved-gone and saved-error screen reader cases split to match their titles, the empty-state case now asserts the missing heading.

**Tests that fail without the fix** (run against the old dialog, field and hook: the dialog, field and hook cases failed there; the Connected cases were not run against old code): radius kept (dialog), arrow key does not ask (dialog, keyboard suite, Connected), `''` id (dialog), preview with no place / blank address (hook, fails on the old hook), refetch flicker (hook, fails on the old hook), seeded label with no dropdown (field + Connected), chosen-hint class and close hover class (dialog), distinct retry names and one status region (dialog), opener stays enabled (Connected), second visible change (hook, a pin: it passes on the old code by design), the privacy flow with analytics, storage, URL and console spies (Connected). **No test is possible** for the browser-only part of the focus patch (a disabled button losing focus: jsdom keeps focus on a disabled element); the test asserts the cause (the opener is not disabled and is the ref target).

**Commands of this round (repo root, through `run-check.ts`):** `--kind lint` all 8 tasks pass; `--kind build` all 8 tasks pass; `--kind test` unfiltered **timed out after 1200 s inside `backend:test`** (a database-bound package this round did not touch; no failure was printed), so the touched packages were run on their own: `--filter web`, `--filter @festgrid/ui`, `--filter @festgrid/domain` all pass (turbo replayed the results of the same run from its cache, inputs unchanged). `sprint-status-comment-check.py` is clean. The full unfiltered test run is therefore **not** green-confirmed; the reviewer or CI should run it.

### Debug Log References

- Merge of `origin/master` (Task 1): conflicts in `sprint-status.yaml` (rule: later time, higher status), `backlog.yaml` and `deferred-work.md` (both sides kept) and the 16.5 story file (the branch's version kept); owner answer "Resolve all by keeping both".
- The set-default fallback text showed the key path (`SubscriptionsPage.addressPreviewErrorFallback`): a bare `t()` of an ICU message with `{lat}`, `{lng}`. Fixed in commit 2 by passing the values.
- Radix `Dialog` without a Trigger does not return focus (it focuses its trigger ref, which is empty): the dialog and the sheet remember the opener themselves.
- First full `pnpm test` run: one failure, `EventDetailWrapper.test.tsx` "one request per event and locale is shared with the contact section"; it passes alone (182 tests) and the whole `web` package passed on a second run. A load-sensitive test of Story 11/12 code this story does not touch.

### Completion Notes List

- All 16 acceptance criteria are implemented; Tasks 1 to 9 are done except the by-eye comparison with mockup 02 (see below).
- **Pre-coding choices as approved** (gate approved by delegate: decider, 2026-12-26): hook stays in this story as two commits; preview quirk fixed in the second; `onRetrySavedLocations?` and `className?` added to the contract props; `ScoutLocationDialogConnected` built here; `Legal docs`, preview and diagram decisions below.
- **Additions beyond the written ACs, for the reviewer:** (1) a third optional prop `pickedPlaceStatus` (`'none' | 'resolving' | 'failed'`) on `ScoutLocationDialog`, because AC 9 and AC 11 need the dialog to tell "resolving" and "failed" from "nothing picked" while `pickedPlace` is `null`; contracts 8.4 allows added fields, but it is not in the contracts text. (2) `restoreFocusTo` on the map sheet (only the Scout wrapper passes it). (3) `previewFallback` of the set-default dialog now interpolates (see Debug Log). (4) Confirm calls `onConfirm` once and then `onOpenChange(false)` (the epic text does not say who closes the dialog). (5) After an explicit pick of the same point an edit opened with, the preview runs (it used to leave "resolving address..." for ever in the saved-location form): this is a **second visible change** of commit 1, which is therefore not a pure refactor in that one case (pinned by a test in `use-place-picker.test.tsx`; AC 2 names only one visible change, the code follows the rule "the preview runs for every picked point except the point the dialog opened with").
- **The one visible change of the refactor:** in the default-location dialog, after "Use my current location" the field now shows the resolved address (or the coordinates fallback if the preview fails) instead of "resolving address..." for ever. The saved-location form is unchanged.
- **Not done: the by-eye comparison of the dialog with the left frame of `mockups/02-location-pro-notify-signin.png`**, and the manual checks of AC 15 that jsdom cannot make: footer always visible at 320 px and 200 % zoom with the keyboard open, and the suggestion list not clipped by the scrolling body. No browser was available in this session. The structure (rows, yellow title bar, slider, two footer buttons) follows `LocationFilterDialog`; a reviewer should look once in a browser. No parity manifest exists (no prototype file).
- **No `-preview` push, no E2E:** no page mounts the dialog until Story 16.8, so there is nothing to look at on a Vercel preview and no end-to-end path yet.
- **Legal docs: no change.** The dialog stores nothing, adds no vendor, cookie, storage key, analytics event or retention change, and nothing goes live (the trigger first applies in Story 16.6).
- **Architecture diagram: no change.**
- **Commands run (repo root, through `run-check.ts`):** `--kind lint` all 8 tasks pass; `--kind build` all 8 tasks pass; `--kind test` unfiltered: 10 of 13 tasks passed on the first run and the one failure was the `EventDetailWrapper` test named above; `--kind test --filter web` then passed fully, `--filter @festgrid/ui` passed, `@festgrid/domain` passed with 100 % coverage (`node scripts/coverage-badge.mjs --check`: current). Guards unedited and green: `location-form-dialog.test.tsx`, `set-default-location-dialog.test.tsx`, `LocationPickerField.test.tsx` (existing cases), `LocationFilterDialog` tests, `overlay-single-copy.ratchet.test.ts`, `token-contrast.test.ts`. `sprint-status-comment-check.py` is clean.
- No PostHog or other analytics event, no `console.*` of a place, no storage or URL write in the new files (source-scan tests, and since the review round a behavioural flow test with spies on analytics, storage, history and console).
- **Review round:** Legal docs: no change (no trigger of CLAUDE.md section 8: nothing stored, no vendor, cookie or analytics event). Architecture diagram: no change. Second visible change of commit 1 named (see Dev Notes). The by-eye comparison with mockup 02 and the AC 15 manual checks are still open.

### File List

- `apps/web/src/features/locations/use-place-picker.ts` (new, review round: first-fetch loading, empty-answer fallback), `use-place-picker.test.tsx` (new, review round: three cases)
- `apps/web/src/features/locations/place-picker-map-sheet.tsx` (moved from `apps/web/src/app/[locale]/settings/locations/map-picker-sheet.tsx`, which is deleted)
- `apps/web/src/app/[locale]/settings/locations/location-form-dialog.tsx` (updated)
- `apps/web/src/app/[locale]/settings/account/set-default-location-dialog.tsx` (updated), `set-default-location-dialog.current-location.test.tsx` (new)
- `apps/web/src/features/scout/ScoutLocationDialogConnected.tsx` (new, review round: opener ref, comments), `ScoutLocationDialogConnected.test.tsx` (new, review round: stronger tests)
- `apps/web/src/a11y/token-contrast.test.ts` (review round: four pairs of the dialog)
- `apps/web/src/a11y/scout-location-mocks.ts`, `scout-location-support.tsx`, `scout-location-wcag-automated.test.tsx`, `scout-location-wcag-keyboard.test.tsx`, `scout-location-wcag-screen-reader.test.tsx` (new)
- `apps/web/locales/en.json`, `apps/web/locales/id.json` (namespace `ScoutLocation`)
- `packages/ui/src/features/scout/ScoutLocationDialog.tsx`, `ScoutLocationDialog.types.ts`, `ScoutLocationDialog.test.tsx`, `scout-location-confirm-reason.ts`, `test-labels.ts`, `index.ts` (new)
- `packages/ui/src/index.ts` (export of `features/scout`)
- `packages/ui/src/features/locations/LocationPickerField.tsx` (review round: list opens for typed text only), `LocationPickerField.types.ts`, `LocationPickerField.test.tsx` (two new cases, two more in the review round)
- `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` (cases added)
- `packages/domain/src/scout/picked-place-label.ts`, `picked-place-label.test.ts` (new); `packages/domain/src/scout/index.ts`, `packages/domain/src/public-api.test.ts` (updated)
- `_bmad-output/planning-artifacts/scout-shared-contracts.md` (8.4: the added props and the radius rule)
- `_bmad-output/implementation-artifacts/16-7-choose-where-a-filter-looks.md`, `sprint-status.yaml` (status); the merge also touched `16-5-...md`, `backlog.yaml`, `deferred-work.md`, `sprint-status.yaml` (conflict resolution only)

### Review Findings

Code review 2026-12-26 (range `caceac1..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor). Rules read: session read project-context, frontend-ui, testing, security. Blind Hunter and Acceptance Auditor reported all four; Edge Case Hunter reported frontend-ui lines 0-30 only (the Acceptance Auditor too, first 30 lines).

- [x] [Review][Patch] (owner decision 2026-12-26: keep the stored radius) Untouched radius is rounded and clamped to whole km on confirm (500 m becomes 1000 m, 80000 m becomes 50000 m); re-emit the original `radiusMeters` when the slider was not touched and the place is the same [packages/ui/src/features/scout/ScoutLocationDialog.tsx:25-33,170] — fixed: the stored `radiusMeters` is re-emitted while the slider is untouched and the place is the same (also after away-and-back); tests in `ScoutLocationDialog.test.tsx`.
- [x] [Review][Patch] (owner decision 2026-12-26: ask only on activation) Arrow-keying past "My location now" in the radio group calls `onRequestDevicePosition` (browser prompt, position written to the viewer store), and a test pins it — AC 7 says "on choosing"; accept, or ask only on activation (click, Space, Enter)? [packages/ui/src/features/scout/ScoutLocationDialog.tsx:156-166] — fixed: the device row asks on click, Space or Enter only; the old test is replaced; tests in the dialog, the keyboard suite and the Connected test.
- [x] [Review][Patch] Preview done with `previewLocation: null` and no error leaves the field on "Resolving address..." for good (and an empty `formattedAddress` blanks it); add the missing branch (fall back to the coordinates label) [apps/web/src/features/locations/use-place-picker.ts:98-107] — fixed: a null place or a blank address falls back to the coordinates text; hook tests.
- [x] [Review][Patch] Opening on a `PICKED_PLACE` value opens the "No addresses found" dropdown over the seeded label (autocomplete is off, `resolvedPreview` null, text 3+ characters); keep the dropdown closed for a seeded or picked point, add a Connected test with the real field [packages/ui/src/features/locations/LocationPickerField.tsx:46-58] — fixed: the field opens its list only for text the user typed; `LocationPickerField` and Connected tests.
- [x] [Review][Patch] `locationPreferenceId` can be emitted as `''` (null id while the list loads or fails); a saved value is confirmable while the list is unverified, but never emit `''` (keep the value's id or null) [packages/ui/src/features/scout/ScoutLocationDialog.tsx:126-147,170] — fixed: never `''` (null instead, and a saved row missing from the list cannot be chosen); dialog test.
- [x] [Review][Patch] Comment "The answer is not kept" is wrong: `captureExplicit` writes the position to the viewer-location store and keeps running after close; fix the comment (and tell AC 8's wording) [apps/web/src/features/scout/ScoutLocationDialogConnected.tsx:73-88] — fixed: both comments and Dev Notes corrected.
- [x] [Review][Patch] `isPreviewLoading` is `isFetching`, so a background refetch overwrites the text with "Resolving..." and disables "Use this place"; use the first-fetch state [apps/web/src/features/locations/use-place-picker.ts:98] — fixed: first-fetch `isLoading`; hook test with a delayed refetch.
- [x] [Review][Patch] Close button `hover:text-white` on coral (4.0:1, not allowed) and new pairs missing from `token-contrast.test.ts`; use the ink token pair and register the pairs [packages/ui/src/features/scout/ScoutLocationDialog.tsx] — fixed: `hover:text-secondary-foreground`; and a real contrast bug found by the new pairs: the chosen-row hint was muted grey on yellow (1.5:1 in dark), now `text-brand-foreground`; pairs registered in `token-contrast.test.ts`.
- [x] [Review][Patch] `deviceRetry` and `savedRetry` have the same text, so two identically named buttons can show together; the device/saved error `role="status"` nodes mount with their text; give distinct names and keep the live regions mounted [apps/web/locales/en.json, id.json; ScoutLocationDialog.tsx] — fixed: distinct names ("Try finding my position again", "Reload saved places"), one always-mounted status region for device and saved-loading texts.
- [x] [Review][Patch] Dead translation key `ScoutLocation.mapHint` (never read); drop it from both locales and the spec table [apps/web/locales/en.json, id.json] — fixed: `mapHint` removed from both locales and the spec table.
- [x] [Review][Patch] Contracts section 8.4 not updated for the props `onRetrySavedLocations`, `className`, `pickedPlaceStatus` (the story requires a shape change in the contracts in the same pull request) [_bmad-output/planning-artifacts/scout-shared-contracts.md] — fixed: the three props and the radius rule are in 8.4.
- [x] [Review][Patch] Commit 1 is not a pure refactor: an explicit re-pick of the opening point in the saved-location form now previews (it did not before); pin it with a test and name it in the Completion Notes as a second visible change [apps/web/src/features/locations/use-place-picker.ts] — fixed in the record: named as a second visible change (Dev Notes, Completion Notes) and pinned by a hook test.
- [x] [Review][Patch] Map sheet `restoreFocus` reads the opener after "Pick on map" is disabled, so browsers restore focus to body; the jsdom test cannot see it; read the opener before disabling [apps/web/src/features/locations/place-picker-map-sheet.tsx] — fixed: the wrapper reads the "Pick on map" button when the map opens (`restoreFocusTo`) and no longer disables it while the sheet is open; Connected test asserts it stays enabled.
- [x] [Review][Patch] Weak tests: `void rerender`, request counts asserted without waiting, source-regex privacy tests, "keyboard alone" test using `fireEvent.click`, titles that do not match assertions, fixed sleeps [apps/web/src/features/scout/ScoutLocationDialogConnected.test.tsx, apps/web/src/a11y/scout-location-wcag-*.test.tsx] — fixed: see the Dev Agent Record (no `void rerender`, no sleeps, cache-state assertions, behavioural privacy test, keyboard-only flow, titles matched).
- [x] [Review][Patch] Definition of Done and Deliverables are ticked while Task 9's by-eye check against mockup 02 and the AC 15 manual checks (320 px, 200% zoom, on-screen keyboard) are open; untick or mark them open [16-7-choose-where-a-filter-looks.md] — fixed: the two lines are unticked with the reason.
- [x] [Review][Defer] A failed autocomplete shows "No addresses found" (`isError` never read); a failed suggestion resolve has no retry [apps/web/src/features/locations/use-place-picker.ts:78-84,158-162] — deferred, the same behaviour existed in both dialogs
- [x] [Review][Defer] No keyboard and screen-reader cases for "saved place gone" and "disabled reason" in the `apps/web` Scout suites [apps/web/src/a11y/scout-location-wcag-*.test.tsx] — deferred, covered in `packages/ui` suites
- [x] [Review][Defer] `set-default-location-dialog.tsx` dead `|| "Resolving address..."` fallback; `LocationPickerField` hard-coded ids `location-address` and `pick-on-map` — deferred, pre-existing

## Change Log

- 2026-12-26: Story created (`bmad-create-story`, slice C20 part A). Epic readiness report used for Gate 1 and Gate 3; Gate 2 run (one gap: hook as its own story, decided by the owner to stay in 16.7; one soft point). Owner answers recorded: hook stays in this story; the set-default preview quirk is fixed in a separate commit.
- 2026-12-26: Implemented (`bmad-dev-story`): shared `usePlacePicker` hook and moved map sheet (commit `fa6c0a3`, pure refactor), the preview fix (commit `4aff7ec`), `showCurrentLocation`, `buildPickedPlaceLabel`, `ScoutLocationDialog`, `ScoutLocationDialogConnected`, `ScoutLocation` translations, accessibility suites. Status set to `review`. Open: the visual check against mockup 02.
- 2026-12-26: Review follow-up round (`bmad-dev-story`): 15 review patches resolved (stored radius kept, device row asks on activation only, null-answer and blank-address fallback, no refetch flicker, no dropdown over a seeded label, no empty location id, ink hover and chosen-row hint tokens, distinct retry names and one status region, `mapHint` dropped, contracts 8.4, second visible change named, map sheet focus return, stronger tests, DoD unticked where the manual checks are open). Status set to `review`.
