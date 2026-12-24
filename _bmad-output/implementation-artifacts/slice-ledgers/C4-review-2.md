# Slice C4 review 2

Scope: `git diff origin/master...HEAD` (42 files, Story 11.14 only; Story 11.10 was merged in PR #347 and is not in the diff, so its shared surface is the domain barrel `packages/domain/src/events/index.ts`, where 11.14 adds two `export *` lines with no name collision). Reviewed from scratch; `C4-review-1.md` was not trusted. The decisions extract `C4_review2.md` was read: it answers none of the items below and records no approval that covers them. Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, each a separate subagent.

Rules read: this session read `_bmad-output/project-context.md`, `project-rules/frontend-ui.md` (all) and `project-rules/testing.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor each report all three. Browser proof (AC 4, 7, 8) was not run here; CI is the proof by the owner's rule.

Cross-story: no contradiction with 11.10. The one cross-surface defect is inside 11.14 itself: a second place that picks the displayed row was left on the old rule (Patch 1).

## Patches

1. `apps/web/src/app/[locale]/home-content.tsx:399`: `getCardProps` still picks the row with `selectDisplaySchedule` (UTC day) to compute `distanceKm`, while `EventListView.tsx:88` now picks the displayed row with `selectCardDisplaySchedule` (venue day). Near the venue midnight the label, date and pill come from one row and the distance after the bullet from another row's coordinates. Fix: choose the row with `selectCardDisplaySchedule(event.schedules ?? [], new Date(), timezone)` (`timezone` from `useViewerTimezoneState`, already in scope at line 83) or the same helper the list uses, and add a test with a boundary pair. Only non-test caller of `selectDisplaySchedule` besides the backend. (Blind Hunter 1, Edge Case Hunter 1, Acceptance Auditor 1.)
2. `packages/ui/src/features/events/EventCard.test.tsx` (flagged-card cases): every card, a11y, list and browser test uses `dummyDate.day === dummyDate.lastDay`. A regression that passes `dummyDate.day` to `isDummyDateLabelActive` in `EventCard.tsx` still passes all of them, though AC 2 says a multi-day `announcement` or `preparation` row prints its start but stays through its last day. Add a card test with `lastDay` after `day`: label still shown on a day between them, gone after `lastDay`. (Acceptance Auditor 2.)
3. `packages/ui/src/a11y/wcag-screen-reader.test.tsx:~155-159` and `apps/web/src/a11y/wcag-automated.test.tsx:~391-394`: `expect(log.some(p => p.includes('Dec'))).toBe(false)` can fail only when `Date.now()+3d` falls in December, and the `weekday` string is built with `en-US` even in the `id` run, so `not.toHaveTextContent(weekday)` can never fail there. Use a fixed `now`/start (Time in Tests rule) and assert the exact countdown text absent in each locale. The keyboard case (`wcag-keyboard.test.tsx`, start 2026-08-15, already past) never checks the pill: give it a future flagged start or drop the pill claim. (Blind Hunter 9, Acceptance Auditor 3.)
4. Story file `_bmad-output/implementation-artifacts/11-14-redesign-the-grid-card-card-part-only.md` contradicts itself and the code: (a) the Debug Log/Task 6 say the visual-audit specs "ran in real Chrome, all three pass" while the review note says the rewritten assertions were typechecked and NOT run; keep only what was observed; (b) "Completion Status" says `review`/"Not `done`" while Status, the Change Log and the sprint row say `done` (the owner set it, `s-C4.md`); (c) the Task 8 note says screenshots were "sent to the owner in chat", the Task 8 line says NOT done; (d) the File List omits `select-card-display-schedule.ts` and its test, `EventScheduleTimeline.test.tsx`, `EventListView.display-schedule.test.tsx`, `epics.md`, `backlog.yaml`, `deferred-work.md`; (e) AC 1 and AC 4 deviations (the extra `?? eventStartDate` fallback; the label wrapping below the pill, not "on the right") are only in the Dev Agent Record, add them to the AC text or a Deviations line; (f) the line "Rules read: ... Edge Case Hunter read only lines 1-45" is review bookkeeping and belongs in chat, remove it. Do not tick any box that was not run. (Blind Hunter 2, 3, 4, 15; Acceptance Auditor 6.)
5. `packages/domain/src/events/dummy-date-label.ts:8-10` (and the title of its pinning test): the comment promises the card and the detail page "never disagree", but `getDummyDateLabelParts` returns `null` for an inverted window and an unknown stage where `EventScheduleTimeline.dummyDay` still prints a day (already in `deferred-work.md`, FIND-261223-b26). Say "use the same day rule for a valid window of a known stage" and rename the test; do not promise more than one fixture pins. (Blind Hunter 5, Acceptance Auditor 7.)
6. `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md` (the section the diff edits): still says "tokens below describe today's shipped card until Story 11.14 ships" (~28-30) and "only when Story 11.14 ships; until then the tokens above stay authoritative" (~606-610), and the banner "NOT YET BUILT, except the label" sits over a section headed "Planned"; one bullet says a competition `submission` row "keeps its real dates (the label shows 'Due {end of the window}', the card's date is unchanged)", which is self-contradictory (a row that keeps its real dates is not flagged and gets no label). Correct these in the file the story already edits. (Blind Hunter 13, Acceptance Auditor 8.)

## Decisions needed

None. The decisions extract covers none of the findings and no finding contradicts an approved decision. The pill saying "Upcoming" while the event itself is running is the owner's answer (AC 3), so it is not reopened.

## Deferred

Written to `deferred-work.md` under "Deferred from: slice review 2 of C4 (Story 11.14) (2026-12-23)" and registered as FIND-261223-6wu (5 findings, one row; `backlog-check` check 17 clean, no failure names the row):

- Flagged-row choices at the edges: an over flagged row with only ended rows left flips the card to an ended row; the rescue branch can put a venue-active flagged row ahead of a running real event; a single-day row with no `displayEndDate` keeps its label to the real event's end (the AC's own fallback). Product questions on top of the owner's pill answer.
- Per-render cost: `localDay`/`Intl.DateTimeFormat` rebuilt per row, and a new `labels` closure per render at six sites.
- The new visual-audit entry has `rules: []` and a conditional "only the distance is cut" check with no canary; unrun until CI.
- Stale "planned" text outside the diff (`EXPERIENCE.md`, PRD FR136 copy, `epics.md`, `docs/infrastructure/3-database.md`): the owner's documents, synced by the next `bmad-ux` or PRD run.

Already deferred by round 1 and left there (FIND-261223-b26 and FIND-261223-53x): two clock reads and two zone sources, day rule and stage list written more than once, no wiring ratchet for the six pages, the `select` test seam, sandbox-pinned ledger widths, `en-CA` reliance, `visual-audit` importing `apps/web` source.

## Dismissed

- Pill says "Upcoming" while the event runs (Edge Case Hunter 9): AC 3 and the owner's answer.
- Copy "Notice Oct 17", "Due Nov 12", "Pickup Nov 13", "Reg. by" is ambiguous (Blind Hunter 12): the copy table is the owner's (2026-12-23); the label sits in a card line with the title beside it.
- Empty string from `dummyDateLabel` kept by `??` (Edge Case Hunter 8): the one resolver returns `null` or a non-empty template text; a caller bug, not reachable.
- `en-CA` format dependency and year-0000 strings (Edge Case Hunter 6, Blind Hunter 16): already FIND-261223-53x; ICU in Node 18+ and current browsers give `YYYY-MM-DD`.
- Rescue ignores flagged mode (Edge Case Hunter 5): `isDisplay !== false` is the same rule the row filter uses for a flagged row; a mixed payload without `isDisplay` has no flagged row to rescue.
- Story `done` with Task 8, 9.1 and the CI E2E line open (Blind Hunter 2, Acceptance Auditor 6): the owner set `done` (`s-C4.md`); only the contradictions in Patch 4 are corrected, no box is ticked for the owner.
- `frontend-ui.md` "one `now` for label and pill" overstates (Blind Hunter 6): true inside the card, which is what the text says; the list/card clock gap is FIND-261223-b26.
- `visual-audit` entries bundle both locale files for unrelated states (Blind Hunter 11): part of the existing deferral on the app-source import; the bundle is a test fixture, not shipped.

Result: patches
