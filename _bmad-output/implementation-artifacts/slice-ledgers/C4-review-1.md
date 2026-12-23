# Slice C4 review 1

Scope: `git diff origin/master...HEAD` (40 files). Story 11.10 merged earlier (PR #347) and is not in this diff, so this is the cross-story review of Story 11.14 against the shared surfaces 11.10 left (`packages/domain/src/events/index.ts`, activity types, the `preparation` stage). The decisions extract `C4_review1.md` was read; it answers none of the items below. Reviewers: Blind Hunter, Edge Case Hunter and Acceptance Auditor, each a separate subagent. This file replaces an earlier `C4-review-1.md` (the 11.10 round, still in git history), which was deleted in the working tree before this run.

Rules read: this session read `_bmad-output/project-context.md`, `project-rules/frontend-ui.md` (page 1, lines 1-44, which holds the grid card, timeline and event-page-body rules; I did not read the remaining pages) and `project-rules/testing.md`. Acceptance Auditor: project-context, frontend-ui (all), testing. Blind Hunter: project-context, testing, frontend-ui lines 14-43 only. Edge Case Hunter: project-context and testing; it did **not** read `frontend-ui.md` (read failed on size, not retried), so that layer has no UI-rule check.

Cross-story: no contradiction with 11.10. 11.14 adds two `export *` lines to the domain barrel with no name collision; no backend, GraphQL or database file is touched; a race-pack-only event's `preparation` row gets "Pickup {date}" through Rule 4 of `compute-display-flags`, which fits 11.10's pickup rows; an event with an `event` row never displays the `preparation` row. Browser proof (AC 4, 7, 8) was not run here; CI is the proof.

## Patches

1. `packages/domain/src/events/select-card-display-schedule.ts:36-43`: the skip loop returns `null` instead of the chosen row when the rows left after skipping an over label row are all `isDisplay:false`. `rest.length === 0` does not catch it: `select(rest)` returns `null` in flagged mode, and `if (!pick) return pick` returns it. Fix: return `firstPick` when `select(pool)` is `null` (same as the `rest.length === 0` branch). Failing input (confirmed against `selectDisplaySchedule`: flagged mode, no considered row gives `null`): `[registration row, isDisplay true, 2026-11-01..2026-11-06, Asia/Jakarta resolved, hidden row isDisplay false]` at `2026-11-06T20:00Z`. A real event has one display row plus hidden rows, so the card loses its schedule (empty `startDate`) on the last evening in an east-of-UTC venue. Add that test, and one for "flagged row over, only ended rows left" (today the card shows a past real date; state in the test name that it is intended). Reported by Blind Hunter 4 and Edge Case Hunter 1 and 5, Acceptance Auditor 4.
2. `packages/domain/src/events/select-card-display-schedule.ts:34,46`: `now.toISOString()` throws `RangeError` for an invalid `Date`, while `isDummyDateLabelActive` and `selectDisplaySchedule` treat an invalid instant as "no label". Guard it the same way (and cover it; domain coverage is 100%).
3. `packages/ui/src/a11y/wcag-screen-reader.test.tsx:155-159` (and the matching cases in `packages/ui/src/a11y/wcag-automated.test.tsx` and `apps/web/src/a11y/wcag-automated.test.tsx`): the flagged-card cases use `startDate="2999-12-25"`, so a normal pill also says "Upcoming" and `includes('Upcoming')` can never fail; the pill override is unproven in the suites AC 6 names (review patch 3 fixed this only in `EventCard.test.tsx`). Use a start a few days out and assert the countdown text is absent.
4. Stale text: `_bmad-output/planning-artifacts/epics.md`, "Story 11.14", Sync 2026-12-23, still says the label "shows only while the event has not started" and lists the pill question as "Open at creation" (superseded by the owner's answers askuser-root-1 and askuser-root-2); `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md:728` still says "Nothing in this section exists in the code today" above the now-built label bullet; the story file ticks parent Task 9 while 9.1 is `[ ]`. Correct all three (the epics.md edit is a sync of an owner decision already recorded, not a new decision).

## Decisions needed

None. The decisions extract covers nothing here, and no finding contradicts an approved decision.

## Deferred

Written to `deferred-work.md` under "Deferred from: slice review of C4 (Story 11.14) (2026-12-23)" and registered as FIND-261223-b26 (5 findings, one row):

- Two clock reads (list and card) and two zone sources (`resolveScheduleTimezone`/viewer in the list, `timezone` prop first in the card) can pick one row and judge another near the venue midnight (`EventListView.tsx:88`, `EventCard.tsx:218`). Blind Hunter 3, Edge Case Hunter 3 and 4, Acceptance Auditor 3 and 5. No current caller passes `timezone`; the per-story deferral FIND-261223-53x already names the zone fallback, the clock read is new.
- The day rule is built twice (domain `getDummyDateLabelParts` and `EventScheduleTimeline.dummyDay`) and the stage list three times (`LABEL_STAGES`, the timeline's `isDummyRow`, `KEY_BY_STAGE`); they differ for an inverted window and an unknown stage; one test pins one fixture.
- No ratchet checks that each of the six list pages passes `dummyDateLabel`.
- `select` parameter of `selectCardDisplaySchedule` is a test seam in a production signature.
- `EventListView.display-fields.test.tsx` fixture does not follow the stored column rule of migration 0106.

## Dismissed

- Pill says "Upcoming" while the event itself is running (Blind Hunter 8): AC 3 and the owner's answer fix the pill to "Upcoming" for a flagged row.
- Backend sort stays on the UTC day while the card follows the venue day (Blind Hunter 7): documented in the function header and the story; the backend sort is out of scope.
- Label has no year (Edge Case Hunter 6): the row's last day is by construction within days of `now`; an ambiguous year needs a stale row, which the label hides after its last day.
- Label wording ("Notice", "Pickup", "Submit s/d", "Ambil kit"; Blind Hunter 10): the copy table is the owner's (2026-12-23).
- `formatDummyDay` against the timeline's `formatDisplayDay`, `localDay` relying on `en-CA`, six copies of the one-line resolver wiring, redundant `?.` (Blind Hunter 9, 11, 12): different formats on purpose; `en-CA` reliance is already in FIND-261223-53x; the rest is style.
- Weak assertion of the invalid-zone fallback in `dummy-date-label.test.ts` (Blind Hunter 13): the sentinel dates are safe under the Time in Tests rule and the branch is covered.
- AC 4, 7, 8 not run in a browser, sandbox-pinned ledger widths (Acceptance Auditor): CI is the proof by the owner's rule; the widths are FIND-261223-53x.
- Story file `done` with Task 8.1 unticked (Acceptance Auditor 8): the owner set `done` (`s-C4.md`); only the Task 9 parent tick is a patch (Patch 4).

Result: patches
