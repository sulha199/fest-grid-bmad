# Slice review 2 of C20 (Stories 16.4, 16.5 part A, 16.7)

Diff: `git diff origin/master...HEAD` (77 files, +7695 / -849; code part 8295 lines read by the layers). Review mode: full (three story files, ledger, shared contracts, owner decisions extract `C20_review2.md`; it answered no question this review needed). The whole diff was reviewed again from scratch; `C20-review-1.md` was used only to check each of its five patches against the current code. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, each a separate subagent.

Rules read: this session read `project-context.md`, `backend-database.md`, `security.md`, `testing.md` and `frontend-ui.md` (lines 1-38 and 39-47 in full, and by grep the Accessibility section). Blind Hunter, Edge Case Hunter and Acceptance Auditor each report: `project-context.md`, `backend-database.md`, `security.md`, `testing.md`, `frontend-ui.md` (lines 47-60 only).

Review 1 patches, rechecked against the current code: patch 1 (longitude wrap) holds (`map.tsx` uses `lngLat.wrap()`, tested); patch 3 (retry after a failed preview) holds for a different point and still not for the same point twice (deferred); patch 4 (device row radius, click and Enter) holds; patch 5 (dialog output through the validator, slider range pinned) holds in `ScoutLocationDialog.contract.test.tsx`; patch 2 (stored radius) holds but went too far, see Patch 1 below.

## Patches

1. `packages/ui/src/features/scout/ScoutLocationDialog.tsx:297-312` (`storedIsUsable`), tests `ScoutLocationDialog.test.tsx:268-282`, `ScoutLocationDialog.contract.test.tsx:62`: review 1's fix requires a stored radius to be a multiple of 1000 before it is sent as stored. The owner decision (16.7 AC 5, 2026-12-26; contracts 8.4) says an untouched radius on the same place is sent as stored, not rounded to whole km, and contract 3.1, 16.4 AC 5 and `validateRadiusMeters` accept any integer 1000 to 50000. Failing input: stored `radiusMeters` 8400 (or 1500, or a saved place's 8500), nothing touched, Confirm: sends 8000 (2000, 9000). Fix: keep any integer inside 1000..50000 as stored; clamp only a non-integer, NaN or out-of-range value; correct the code comment and the test titles ("a whole-km radius"), and add a case for 8400 and 1500.
2. `apps/web/src/features/locations/use-place-picker.ts:209-219` (`onMapConfirm`), consumed by `location-form-dialog.tsx` and `ScoutLocationDialogConnected.tsx`: `onMapConfirm` always sets `openingCoordinates` to `null`, so confirming the map sheet without moving the marker runs a reverse-geocode preview and overwrites the stored address text (and drops `selectedDescription`). The old `location-form-dialog` kept the stored address when the point equalled the stored one. Failing input: edit a saved location, press "Pick on map", press Confirm at once: the address text changes. In the Scout dialog the stored label of a `PICKED_PLACE` is replaced the same way while `keepsStoredRadius` still passes on equal coordinates. Fix: when `sameCoordinates(point, openingCoordinates)`, keep `openingCoordinates` (and the address) and make no preview; add a test in `use-place-picker.test.tsx` and `older-dialogs-picker.test.tsx`.
3. `packages/ui/src/features/scout/ScoutLocationDialog.contract.test.tsx` and `apps/web/src/features/scout/ScoutLocationDialogConnected.tsx:~140-152`: the wrapper sets `pickedPlace = null` when `validateScoutFilterParts` returns `PLACE_INVALID` (review 1 patch 1, second half), but no test in `ScoutLocationDialogConnected*.test.tsx` drives it, although the contract test title says "the web wrapper keeps confirm disabled". When the guard fires, the user sees the reason "nothing picked" although they picked a place (16.7 AC 9 gives a refused point no wording of its own). Fix: add a wrapper test that picks a point the validator refuses (for example a mocked map confirm with longitude 190) and asserts confirm stays disabled; give the reason its own text in `en.json` and `id.json` or say in AC 9's record that "nothing picked" is intended; correct the contract test title.
4. `apps/web/src/features/locations/use-place-picker.ts` (preview effect and `isPreviewLoading`, `isLoading || (isError && isFetching)`): a query paused by react-query's online mode (`fetchStatus: 'paused'`, offline) is neither loading nor error nor success, so the effect sets neither address nor coordinates fallback. Failing input: go offline, confirm a map point: the field keeps "Resolving address..." as its value, `preview.status` reads "resolved", the two older dialogs enable Save, and the user cannot tell the text is not an address. Fix: treat a paused or pending, not-fetching preview as the failure branch (coordinates fallback), or set `networkMode: 'always'` on the preview and autocomplete queries; add a test with the query client offline.

## Decisions needed

None. The owner's extract `C20_review2.md` lists no decision that a finding here needs, and Patch 1 restores a recorded owner decision (16.7 AC 5, 2026-12-26) instead of changing a contract name, shape or limit.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 2 of C20 (stories 16.4, 16.5 part A and 16.7) (2026-12-26)", registered as backlog row `FIND-261226-t71` (one row, internal, effort s; nothing is user-visible today; `backlog-check.py --only 17` clean).

- `build-scout-condition.ts` `resolvePoint`: a saved-location point is not range-checked (device point already in review 1's row); NaN or latitude 100 compiles.
- `packages/graphql-select/drizzle-where.ts` `withinRadius`: bounding box does not wrap at the antimeridian (pre-existing).
- A keyword with `\` (ILIKE escape) matches the wrong text; same fix as the open `%` and `_` item.
- `scout-list-key.ts`: keyword case and leading `#` change the key.
- `use-place-picker.ts`: failed preview not retried for the same point applied twice.
- `ScoutLocationDialogConnected.tsx`: saved locations `ready` from a stale cache during refetch.
- `ScoutLocationDialog.tsx`: `retrySeenBusyRef` not reset on `choose` or unmount; `<h3>` inside a radiogroup.
- `LocationPickerField.tsx`: always-mounted `role="status"` regions in both older dialogs, check their screen-reader suites.
- `feature-interests.test.ts` concurrency case on a single connection.
- Legal: part B carries `feature_interests`; re-check at 16.6 and 16.9.
- 16.8 must force a re-pick for a null saved-location id.
- No test runs `buildScoutCondition` through the backend's real reader.

## Dismissed

- `validateScoutFilterParts` not checking `time`, `types`, `categories` (Blind 1, Edge E4): already in review 1's deferral row `FIND-261226-gas`, belongs to the GraphQL boundary of 16.6.
- Legal docs not touched (Blind 3): not a defect. `feature_interests` text is deferred to part B by owner decision (16.5 AC 6); the Scout picker's Geoapify use is covered by `privacy.en.md` line 54 (Acceptance Auditor checked the text); `lastUpdated` is already 2026-12-26.
- Device-row radius click against Enter (Blind 4, Edge): holds, one path (`untouchedKm`), tested.
- Map view centre unwrapped (Blind, Edge): moves the view only, never reaches a stored point.
- Concurrency test, `max: 1`, "resolvingAddress" lowercase (Blind 6, 10): already in the 16.5 and review 1 deferrals.
- `compile` reports `DEVICE_POSITION_MISSING` before `NOTHING_TO_MATCH` (Blind 7): pinned on purpose by a test.
- Autocomplete error shown as "no results" (Edge note): already in the 16.7 deferrals.
- Contract 11 ownership of `map.tsx` and `LocationPickerField` edits, the ratchet allowlist edit of 16.4: small, disclosed in the story files.
- Architecture diagram and overview: no service, queue, Lambda, scraper or library added.

Note (root, 2026-12-27): the owner had all 4 patches fixed in one fix session (commit 93f5690) with no further review. `Result:` was changed from `patches` to `clean` on that decision; the fixes were not reviewed.

Result: clean
