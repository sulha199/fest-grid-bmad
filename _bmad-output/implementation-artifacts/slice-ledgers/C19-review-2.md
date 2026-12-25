# Slice C19 review, round 2 (Stories 16.1 and 16.2)

Diff: `git diff origin/master...HEAD`, 47 files (migration 0115 snapshot excluded from the reviewers' read). Reviewed from scratch by Blind Hunter, Edge Case Hunter and Acceptance Auditor, each a separate subagent; `C19-review-1.md` was not given to them. Decisions applied from `C19_review2.md`: none was needed (it states scope, the contracts defaults and the status accepts; nothing in it covers a finding below). Nothing was asked.

Rules read: this session read `project-context.md`, `backend-database.md`, `security.md`, `testing.md` and `frontend-ui.md` in full. Blind Hunter and Edge Case Hunter read `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; their `frontend-ui.md` read failed on size and was not retried, so those two layers did not check the frontend rules. Acceptance Auditor read the same four plus lines 47-60 of `frontend-ui.md` (the Accessibility rule) by shell; the diff has no markup change, only the `viewerTimezone` prop, so no a11y case applies. This session checked the frontend rules (time-zone paragraph, card rules) when triaging: no violation.

Round 1 patches checked as applied: `backend-database.md:23` sentence, the 16.2 status text, the ledger entry, the card chooser in the parity test (`event-sort-order.parity.test.ts:115-135`).

## Patches

None.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md`, section "Deferred from: code review of slice C19, round 2 (2026-12-25)", registered on the backlog as `FIND-261225-b56` (one row, internal impact).

1. `apps/web/src/app/[locale]/archive/archive-content.tsx:70` and `.../posts/[platformSlug]/[postType]/[platformPostId]/events/post-events-content.tsx:83`: they use `useViewerTimezone()` and do not wait for `settled`. A signed-in viewer whose stored zone differs from the browser zone gets one request and render in the browser zone, then a refetch when `me` resolves. The zone is in the query key, so list and cards stay consistent; the cost is one extra request and a flash.
2. `packages/database/migrations/0115_good_masked_marvel.sql` (`feature_interests`): no row cap per user and no retention; the closed list is in code. Decide with the writer story.
3. `packages/domain/src/events/event-sort-day.ts:29` against `select-card-display-schedule.ts:41-58`: contract 6.4 says a Scout day label and its card use the same row, but the label calls `selectDisplaySchedule` and the card `selectCardDisplaySchedule` (label-row rescue and skip). For a rescued or skipped label row they can differ. Stories 16.9 and 16.10 must pick one source of the row.
4. `apps/web/src/event-list-view-viewer-timezone.ratchet.test.ts:40`: checks that `viewerTimezone` is passed, not its value.

Already deferred in round 1 and found again (not re-registered): `scout_filters` indexes and `saved_location_id` without an index; whitespace-only keyword and NULL-only arrays passing the CHECKs; `SAVED_LOCATION` with a NULL id on INSERT; no unique `(user_id, position)`; Discovery loader `load-candidates.ts:85` keeping the old order (also a month-row against untimed-row tie on the month's last day); rescued label row sort on `startOf` (`FIND-261225-odh`); invalid-zone fallback difference; OFFSET paging across the viewer's midnight; optional `viewerTimezone`; parity fixture gaps (`23:59:60`, `timetz`).

## Dismissed

1. Blind Hunter 1 (legal documents not updated): both stories record `Legal docs: no change` (`16-1:325`, `16-2:367`); the tables hold no data until Stories 16.5 and 16.6, which update the legal files when data is first stored. Same as round 1.
2. Blind Hunter 7 and Auditor 2 (card shows another row than the sort for an over-label row): documented, accepted spec behaviour (AC 4 keeps the label-row correction); the stronger wording is covered by deferred item 3.
3. Blind Hunter 8 and Auditor 5 (client and server zone fallbacks differ): the pages send the same `timezone` they render with, and the query carries it as an argument; the six pages gate the same value. Only the two pages in deferred item 1 lack the settled gate.
4. Blind Hunter 9 (shared-types type-only cycle `scout.ts` to `index`): type-only imports are erased; the same pattern exists in `schema.ts` and the 16.1 notes record the web build.
5. Blind Hunter 11 (`10:00:00+07`, `23:59:60`): the column is `time`, not `timetz`; round 1 dismissed `timetz` and deferred the `23:59:60` fixture.
6. Edge Case 6 (the ORDER BY no longer a prefix of the event schedule expression index): the story records the EXPLAIN ratios and plan shape within the 20% gate (round 1, Acceptance Auditor 5); raw output stays in the gitignored `private/16-2/`.
7. Auditor 3 (parity test never runs the card chooser): stale; it does since the round 1 fix (`event-sort-order.parity.test.ts:115-135`).
8. Blind Hunter 10, Edge Case 3 (no unique key on position, no cap): stated in the migration comment as on purpose; the 16.6 lock and AD-73 cap are the control.
9. Auditor 1 (second row-choice ordering in the Discovery loader): AC 2 keeps the loader on purpose; already deferred in round 1.

Result: clean
