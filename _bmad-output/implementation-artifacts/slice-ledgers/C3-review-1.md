# Slice C3 review 1 (Story 11.13, PR 1 API)

Diff: `git diff origin/master...HEAD`, 56 files. Review mode full (story file as spec). Owner decisions of `decisions/s-C3.md` applied (one main row, NULL version not stale, D1 fallback, text[] columns, the 13 closed patches). Nothing here repeats what the per-story review closed. No code was changed.

Rules read: this session read `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported the same four files read.

## Patches

1. `_bmad-output/implementation-artifacts/11-13-derive-display-flags-and-the-highlight-on-every-write-path-expose-them-and-ratchet-them.md:359` (Dev Agent Record): says the refresh "writes only `schedules` and `events`, tables that role already writes". `docs/infrastructure/3-database.md:40` and Open item 8 say `dedup_review_apply` has no UPDATE on `schedules`. The Record contradicts the docs and the code; correct it.
2. Same story file, `:277-279`, `:241-246`, `:327` and the File List (`:381-394`): three Pre-Coding Approval Gate items and the reference checkboxes are still `[ ]`, Completion Status still says "gate pending, coding must not start" (the gate was approved 2026-12-12), and the File List omits `events-past-no-flagged-row.test.ts`, `merge-events-grants.test.ts`, `dedup-review-apply.test.ts`, `docs/infrastructure/3-database.md`, `backlog.yaml`, `deferred-work.md`. The Record must match the state.
3. `docs/infrastructure/2-backend.md` (whole file): CRLF to LF rewrite, so the diff shows 63 lines where `--ignore-space-at-eol` shows one added line. Restore the original line endings so blame and review stay readable.
4. `apps/backend/src/schema/events-graphql-display-fields.test.ts:76,91` (AC 17): the test titled "a list that does not request highlightItems issues no highlight read" never counts queries, and the "page of ten costs two queries" test calls `readHighlightItemsForEvents` directly. Nothing proves `Query.events`, `event` and `eventBySlug` skip the batched read when the field is not selected. Add a query-count test through the real resolvers.
5. `apps/backend/src/schema/events-display-flags.test.ts:178` (AC 16 and AC 3): the vendor-only case reads by slug and id only and names no moderator query; "still visible to moderators" is unproven. Add the moderator-query read AC 16 asks for.
6. `apps/backend/src/schema/events-display-flags.test.ts` and `apps/backend/src/lib/events/recompute-stale-highlights.test.ts` (AC 14 last sentence): no test shows that `buildActiveEventCondition` still counts an event whose only flagged row is a dummy date, or whose rows are all blocked, as active. Add it.
7. `apps/backend/src/schema/events-display-flags.test.ts:237` and `events-past-cutoff-timezone.test.ts` (AC 15, AC 16 (8)): no test puts a UTC-10 or UTC-12 zone on the coarse GiST bound with `hidePastEventsAfterDays` above 0 (only Jakarta and New York with 1; the N above 0 case is a SQL-shape unit test only). Add the far-west real-Postgres case AC 15 requires.
8. `packages/domain/src/events/compose-highlight.ts:210-220` and `compose-highlight.test.ts` (AC 7(b)): the 7-day window is tested over all named items together. Add the cases "three items in one week plus one item 20 days later" and "two speaker items within a week plus a far third", and confirm the code matches the AC reading ("such items" within 7 days).
9. `apps/backend/src/schema/schedule-write-paths-refresh.ratchet.test.ts` (allowlist entry `backfill-overnight-end-dates.ts`): the reason "flags do not read end dates of an event-stage row" is only half true. `DisplayFlagRow.endDate` is an input of competition rule 3 and the generated `display_end_date` column changes with the end date. Verify, then correct the reason (or call the refresh). The same item is already in `deferred-work.md` (code review of story-11-13); this patch is only the wrong written reason.
10. `apps/backend/src/lib/events/recompute-stale-highlights.test.ts` ("batch cap" test): `assert.ok(first <= 2)` and `afterFirst <= 2` also pass when nothing is refreshed, so the cap is not proven. Assert the exact count refreshed.
11. `_bmad-output/implementation-artifacts/11-13-...md` AC 17 and AC 18(d): the AC text still says the mappers map the new columns and that `graphql-mappers.ts` is on the allowlist; the dev dropped it (Record line 353). Amend the AC wording to what was built (no change of scope).

## Decisions needed

None.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 1 of C3 (story 11.13), 2026-12-13", registered as board row FIND-261213-ekm.

- `apps/backend/src/lib/events/recompute-stale-highlights.ts:41-74`: starvation. Pages restart at the lowest id each run; 20 or more permanently failing stale events exhaust `maxFailures` every tick and later stale events are never reached.
- `apps/backend/src/lib/events/refresh-event-derived-fields.ts:36`: `executor` accepts plain `db`, where the `FOR UPDATE` lock does not serialize main-row swaps.
- `compute-display-flags.ts` `compareRows` and `sortStoredSchedules` / `selectDisplaySchedule` are two comparators for the same order (agree only for UUIDs).
- `selectDisplaySchedule.ts` `flaggedMode`: `isDisplay: null` enters flagged mode and falls back to real dates, unlike the SQL.
- `build-reextraction-preview.ts` `previewDerivedFields`: a row with no start date previews as `isDisplay: false`, a state a stored row cannot have.
- Docs the owner still has to send (AD-58 rule 3 and test (2) wording, AD-58/AD-59 status, project-context line, backend-database rule, PRD markers, open-call item), and the merge order: the owner's `GRANT UPDATE ON schedules` for `dedup_review_apply` before PR 1 merges, otherwise an AI-reviewed merge that changes a flag rolls back intermittently (already routed to the owner, patch 2 of the story review).

## Dismissed

- `drizzle-where.ts` coarse bound can build an inverted `daterange` for a past `to` (Blind Hunter 1): already in `deferred-work.md` from the story review, and the existing `fromSql` has the same exposure. Not repeated.
- Highlight stale on fact writes without a schedule write; ratchets match by file, miss `schema.schedules`, `onConflictDoUpdate` and raw SQL; `highlightItems` empty on other roots and the windowed calendar path (Edge 2, 3, 4, Blind 3, 5, 6 regex part): already in the story review's deferred section (FIND-261213-cai).
- Performers and ticket prices read from all rows (Edge 6): not a bug; no owner decision contradicts it.
- Test fragility of `limit: 1000` shared database and the exact two-lock assertion (Blind 10): the first is already deferred, the second pins a real property of the merge.
- Slice ledger `C3.md` lists 58 files and `epics.md`, the spine and the reslicing plan (Acceptance 9): the pipeline's range includes the master merge; the diff against `origin/master` has 56 files and none of those three. Pipeline-written file, not edited.
- Docs absent from the diff (spine rewording and others, Acceptance last list): listed in the story's "Documents that need a change" by owner instruction; carried under Deferred.
- `parseAmount` decimals and `TRAILING_LABEL_RE` quadratic cost (Blind 12): affect only ranking and short titles.
- Row id padding past 9,999 rows in the preview (Blind 9): harmless in practice.

Result: patches
