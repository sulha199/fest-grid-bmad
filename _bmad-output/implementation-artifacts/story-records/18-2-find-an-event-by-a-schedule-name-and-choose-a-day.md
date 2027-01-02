# Story 18.2: record (debug log, decisions, open items)

Read only when you need detail the story file leaves out.

## Decisions taken while coding

- **Shared date module.** `buildNotEndedCondition`, `resolveTodayISO`, `resolveZonedNowISO` and the UTC date formatter moved to `packages/domain/src/events/zoned-date.ts` (decision 6). `resolveZonedNowISO` moved too, because `buildNotEndedCondition` calls it. `buildEventsQueryCondition.ts` re-exports the three public names, so no import path changed. `header-time.ts` builds the Today condition itself (the same `and[overlaps, notEnded]`), so it never imports the list builder back. The no-bypass ratchet (`filter-consumer-no-bypass.ratchet.test.ts`) matches identifiers in comments too: comments in the new modules avoid the leaf-builder names.
- **Weekend.** `buildThisWeekendCondition` lives in `header-time.ts` (exported); `scout-time-window.ts` imports it. Scout's time-window tests pass unedited (run before the keyword change took effect in tests).
- **Account builder.** `buildAccountEventsQueryCondition` has two branches (expression, plain), not three; both forward `headerTime`.
- **Keyword.** `buildSearchCondition` now calls `buildKeywordCondition`. The one difference kept on purpose: none, both trim and both handle `#`.
- **Rules version.** `origin/master` held `EVENT_SEARCH_RULES_VERSION = 1` when checked (2027-01-02), so it is now 2. Stories 13.2 and 13.4 (backlog) must add 1 to whatever master holds when they merge.
- **Date control.** A pressed Date chip with no day chosen is a local "pending" state (the chip reads checked, the input is open, nothing is committed). A committed value from outside ends it. The input is rendered after the radiogroup, never focused.
- **URL validity before the zone is known.** `resolveTemporalUrlValue(raw, todayISO, settled)`: while `settled` is false a well-formed date is kept as it is (the list is not fetched with a wrong day because the lists already wait for the zone); any other unknown value and `NEXT_7_DAYS` are dropped at once.
- **Discovery mode.** `resolveDiscoveryListMode` takes `todayISO` and `settled` and reads the value the same way as the hook. A Tomorrow, Weekend or date choice gives `isDiscoveryList: false` and list `ANYTIME`.
- **Placeholder.** The owner chose "all four lists" (relayed answer 2027-01-02): Discovery, Account, Feed and Favorites all read "Search events, schedules, places…" / "Cari acara, jadwal, tempat…".
- **Panel prop.** `EventDiscoveryPanel` gained the optional `temporalTodayISO` (from the hook) so the date input's `min` is the viewer's today, not the browser's.

## Not run in this environment (no browser)

`npx playwright install chromium` fails here (download blocked), so these were written but NOT run:

- `apps/web/e2e/search.spec.ts` (schedule name, performer of a non-main schedule, placeholder in both locales), `apps/web/e2e/time-choices.spec.ts` (new), `apps/web/e2e/a11y.spec.ts` (five choices, Date input).
- The manual check at 320 px and 200% text zoom, and the preview deploy URL.
- `pnpm --filter @festgrid/visual-audit test:manifests` (parity). The manifest props were updated (five labels, `temporalTodayISO`, the category-active frame now sets `TODAY` so chip 2 is checked as the prototype's segment 2 is). The `acceptedDeviations` ledgers for `time-segment-*` and `time-group` still hold the old three-segment measurements: five chips against three differ in box width, x, border and radius, and each difference must be measured and pinned (`live` / `reference`, citing AC 6) by a run with a browser (`parity:report`). Never widen a tolerance or delete an anchor.

## Verification commands run

See the story's Completion Notes.

## Code review 2027-01-02 (commit 8950c3c): dismissed items

Dismissed as noise, by design or out of scope (each read against the code):
- Deploy gap between API and web with no rules token: accepted by the owner, 2026-12-31 ("Terima celahnya"); the 18.1 deploy check is already a merge condition in the story.
- Scout rules-version bump has no invalidation test; `packages/ui` imports the `@festgrid/domain/events` barrel (other ui files do too); duplicated `TemporalFilterValue` union; `toISODate` twice; AND of `headerTime` with `temporalFilter`: no defect at a real call site (pages pass only `headerTime`).
- A date equal to today reads the filtered list, not the Today bucket: by design (decision 3, "a date never reads a bucket").
- `%`, `_`, lone `#`, repeated whitespace in the keyword: out of scope (18.1, "Escaping % and _") or unchanged behaviour.
- Midnight rollover and hydration at the day boundary, unsettled-zone edge cases in `useViewerToday`: theoretical; the settled guard covers the realistic case.
- Cleared date field snaps back to the chosen day: Chrome reports `''` for a half-edited field, so clearing on `''` would break segment editing.
- Past-date notice is sr-only: AC 13 asks for a polite live-region message.
- `buildHeaderTimeCondition` does not re-validate a date string: the type and `parseHeaderTime` are the boundary.
- e2e seed date `2027-11-16` in `search.spec.ts` will age out after that date: note for a later clean-up, not a defect now.

## Open gates (decision, see Review Findings)

Parity ledger pins, e2e runs, the 320 px and 200% zoom check, the preview URL, and a test that dropping an invalid `?temporal=` moves neither focus nor scroll (not listed as open before this review).
