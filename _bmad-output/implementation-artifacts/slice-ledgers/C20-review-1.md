# Slice review 1 of C20 (Stories 16.4, 16.5 part A, 16.7)

Diff: `git diff origin/master...HEAD` (73 files, +7426 / -846). Review mode: full (three story files, the ledger, the shared contracts, the owner decisions extract `C20_review1.md`; it answered no question this review needed). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, each a separate subagent.

Rules read: this session read `project-context.md` and the four files in `project-rules/` (`backend-database.md`, `security.md`, `frontend-ui.md`, `testing.md`). Blind Hunter: the first four paths plus `frontend-ui.md` by grep only (lines 47 and 79). Acceptance Auditor: the first four plus `frontend-ui.md` by grep only. Edge Case Hunter: its report has no `Rules read:` line, so no rule check by that layer is claimed.

Already closed by per-story review and not repeated: the three deferral sections of 16.4, 16.5 and 16.7 in `deferred-work.md` (list key without a day, `hasDeviceMoved` over unusable filters, unescaped `%` and `_` in keywords, no single-writer ratchet, no throttle, `max: 1` serialising the race test, autocomplete failure shown as "no results").

## Patches

1. `packages/ui/src/core/map.tsx:93-94` (consumed by `apps/web/src/features/locations/place-picker-map-sheet.tsx:192`, `use-place-picker.ts`, `ScoutLocationDialog.tsx:306-307`): a map click passes `e.lngLat.lng` unwrapped. After panning across the antimeridian it can be beyond ±180. The dialog then offers "Use this place" and returns a `PICKED_PLACE` that `validateScoutFilterParts` (16.4) rejects with `PLACE_INVALID`, so the user meets the error only at Save in 16.6 or 16.8. The label helper also prints the out-of-range value. Why: 16.7 AC 11 says a picked place is never given without a usable point, and 16.4 is the only validation. Fix: wrap the longitude where the point is taken (`lngLat.wrap()`), and let the dialog keep its confirm disabled for a point `isPlaceValid` refuses.
2. `packages/ui/src/features/scout/ScoutLocationDialog.tsx:294-302`: `keepsStoredRadius` returns the stored `value.radiusMeters` unchanged while the slider shows `clampKm(...)`. A stored radius of 80000, 500 or 1500.5 shows 50, 1 or 2 km, and Confirm without touching the slider sends the raw value, which `isRadiusValid` rejects (`RADIUS_OUT_OF_RANGE`); a NaN radius sends `NaN`. Why: the dialog's own limit, not the contract's, decides what the user saw, and 16.4 AC 5 puts the range in one place. Fix: keep the stored radius only when it is already a whole-km value inside 1000 to 50000 metres, else send the clamped value.
3. `apps/web/src/features/locations/place-picker-map-sheet.tsx:198`: after a failed preview for suggestion X, `isSearchPreviewError` stays true in the query cache for that key. Picking X again sets `searchPlaceId` to X, the cached error is seen at once, the effect sets it back to `null`, and the retry never runs: the no-feedback no-op that the comment above the line says it prevents. Fix: act on `isError && !isFetching`, or clear the id with a per-pick token.
4. `packages/ui/src/features/scout/ScoutLocationDialog.tsx:233` against `:214`: on the device row, a click runs `choose` (which restores the stored radius, 8 km) and then `activateDevice`; Enter runs only `activateDevice`, which sets `DEFAULT_KM` (5 km) when the radius was not touched. Same filter, same steps, two radii depending on the input device. Fix: one path decides the radius, and `activateDevice` restores the stored radius when the row is the opening choice.
5. Missing cross-story test (16.7 output into the 16.4 validator): `packages/domain/src/scout/picked-place-label.ts` says "a label that passes here passes `validateScoutFilterParts`", but `picked-place-label.test.ts` never calls it, and no test feeds the `onConfirm` results of `ScoutLocationDialog` (`CURRENT_POSITION`, `SAVED_LOCATION`, `PICKED_PLACE`, whole-km radius, the "sent as stored" radius, label, `{latitude, longitude}`) through `validateScoutFilterParts`. Each side tests its own view; a drift in radius bounds, label cut or coordinate shape passes both suites and shows at 16.6 or 16.8. The slider's `MIN_KM = 1`, `MAX_KM = 50` (`ScoutLocationDialog.tsx:13-14`) are a second copy of the 1000 to 50000 range and `packages/ui` cannot import `packages/domain`: pin them by the same test (apps/web may import both). Add: one test that confirms through the dialog and the label helper and asserts `validateScoutFilterParts(...)` is `[]`, and one that pins the slider's range to `validateRadiusKm`.

## Decisions needed

None. The owner decisions extract named no approval or gate that a finding here needed, and no finding changes a contract name, shape or limit.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 1 of C20 (stories 16.4, 16.5 part A and 16.7) (2026-12-26)", and registered as backlog row `FIND-261226-gas` (one row, internal, effort s; nothing in it is user-visible today).

- `packages/domain/src/scout/scout-filter-input.ts:96-122`: `validateScoutFilterParts` does not check `time`, `types`, `categories` against the closed lists; `build-scout-condition.ts` `timezone` is never validated. Belongs to the GraphQL boundary of 16.6.
- `build-scout-condition.ts:~110`: a NaN or out-of-range `devicePosition` is used as given. 16.9 passes the position.
- `scout-list-key.ts`: equal filter sets give different keys; `scout-filter-cap.ts` takes a negative, fractional or infinite count and cap.
- `picked-place-label.ts:~20`: "NaN, NaN" label, ZWJ cut.
- Legal documents: the API writes `feature_interests` before part B updates the policy (owner decision in 16.5 AC 6); part B must carry it. Re-check at 16.6 when picked places are stored.
- `FORBIDDEN_LOCATION_FIELDS` against `scout_filters_location_check`: no comparing test.
- Second `ph-no-capture` wrapper in `ScoutLocationDialogConnected.tsx:212` over the one the dialog already sets (contract 8.4).
- Small items in the place picker and the Scout dialog: untrimmed autocomplete text, `enabled` in the text-reset effect, no retry after a failed preview, `typedText` never cleared, empty bordered box without a session, `permission-denied` string match, no retry without a session, unreachable `geoRequest` guard in both older dialogs, real-clock 450 ms waits, lowercase `resolvingAddress`.
- `setFeatureInterest`: last-write-wins by arrival, argument echoed instead of stored state, a deleted users row surfaces as a foreign-key error.

## Dismissed

- Keyword `%` and `_` wildcards (Blind 1, Edge 8) and the list key without a day (Blind 2, Edge 5) and `hasDeviceMoved` over unusable filters (Edge 7): already in the 16.4 deferrals, not repeated.
- Blind 13 and Acceptance 9 (feature-interest tests: `max: 1` serialises the race test, test title wording): already in the 16.5 deferrals.
- `assert-settable-feature-id.ts:19-22` two different refusal messages: the bell id is on the public list, nothing leaks.
- `ScoutLocationDialog.tsx` `value` constant shadowing the prop: style only, unused.
- Legal docs "no change" of 16.5 part A (owner decision, AC 6) and of 16.7 (the existing Geoapify lines cover a lookup before saving; only the reasoning in the story is incomplete, the conclusion holds).
- `scout-time-window.ts` week arithmetic next to `buildWeeklyCalendarQueryCondition.ts`: no shared helper shown to exist, not a defect.
- Edge 11 (first render shows `NO_PLACE` before the picker is seeded), Edge 17 (edit mode searches the stored text) and Blind 7: not shown by reading the code; recorded as "not measured" in the deferral instead.
- Blind 15 (`deviceAsked` set on opening a device filter): intentional per the code comment.

Result: patches
