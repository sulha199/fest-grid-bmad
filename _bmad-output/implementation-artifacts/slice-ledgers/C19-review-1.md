# Slice C19 review, round 1 (Stories 16.1 and 16.2)

Diff: `git diff origin/master...HEAD`, 45 files (code, tests and docs of both stories, migration 0115, the six web pages, the ratchet). Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, each a separate subagent. Decisions applied from `C19_review1.md`: none was needed; nothing in it covers a finding below. Nothing needed to be asked.

Rules read: this session read `project-context.md` (core and index), `backend-database.md`, `security.md`, `testing.md` and `frontend-ui.md` in full. Blind Hunter read `backend-database.md`, `security.md`, `testing.md`; its `frontend-ui.md` read failed on size and was not retried, so that layer did not check the frontend rules. Edge Case Hunter and Acceptance Auditor read `backend-database.md`, `security.md`, `testing.md`; likewise no `frontend-ui.md`. The frontend rules were checked only by this session when triaging (`frontend-ui.md` Time-zone paragraph, card rules): no violation found.

Already closed by per-story review and not repeated: rescue sort `localeCompare`, card midnight rollover, missing `datePrecision`, time `24:00:00`, soft-deleted saved location.

## Patches

1. `_bmad-output/project-rules/backend-database.md:23` (the `Query.events` rule): still says "the default order is a date, which hundreds of events share". Since Story 16.2 the default key is one timestamp (viewer day, then start time) before `events.id`. The sentence describes the old key; the File Change Plan of 16.2 lists the rule files as updated and this one was missed. Fix the sentence only (the rule "a new sort key goes before `events.id`" stays).
2. `_bmad-output/implementation-artifacts/16-2-sort-events-by-start-time-inside-a-day.md:8` against `:320` and `:405`: the header and `sprint-status.yaml` say `done`, Completion Status and the last Change Log line say `review`, and the round 2 root fixes and the move to `done` are not in the Change Log. Add the Change Log line and make the Completion Status match.
3. `_bmad-output/implementation-artifacts/16-2-sort-events-by-start-time-inside-a-day.md:367` against `16-1-...md:308`: the two stories of one slice, run in one sandbox, give different accounts of the same failing suites. 16.2 says the full backend run fails only in `[infrastructure]` (missing prod deploy variables, 2 alone and 37 in the full run, "none elsewhere"); 16.1 says the 37 CDK failures are "Failed to bundle asset" (proxy blocks the `sharp` download) and lists 53 backend failures (scraper batch targeting, geolocation), 45 of them never run on a baseline, with the DoD box "Required tests passing" ticked. One account is wrong. Re-run `pnpm --filter backend test` once and correct both Completion Notes with the real cause and count.
4. `apps/backend/src/lib/events/event-sort-order.parity.test.ts:94-117` (AC 3, AC 4, AD-70 rule 3): the parity test compares the SQL order with `resolveEventSortDay` only. The card is chosen through `selectCardDisplaySchedule`, which keeps its own label-row correction. No test runs the card chooser against the SQL order on the shared fixtures, so "the date on a card is the date the list is sorted by" is unproven for the rescue path. Add the card chooser to the parity fixtures (the registration-label fixture of round 1 is the place). This also covers the deferred rescue sort once it moves to `scheduleSortKey`.
5. `apps/backend/src/schema/events-default-order-start-time.test.ts` and `event-sort-order.parity.test.ts` (AC 1): the `HH:MM` against `HH:MM:SS` fixtures insert into a Postgres `time` column, which stores both the same, so they do not exercise the text-shape equality; only the domain unit tests do. The Completion Note cites them as real-database order cases. Correct the note, or add a case that the database cannot normalise (for example `select`ing the stored text through the domain), and add one `Query.discovery` read with start times (AC 1 names Discovery; only `Query.events` and the fragment are tested).
6. `_bmad-output/implementation-artifacts/slice-ledgers/C19.md`, Story 16.2 entry: the range `d93d6b1b7..7aa940d0f` includes a master merge, so "Added" and "Changed" list files 16.2 did not touch (the `15-5` and `15-11` story files, legal pages, `CLAUDE.md`, `project-context.md`, the `16-1` story file) and the count of 74 files against about 29 real ones. "Shared surfaces touched" omits `packages/ui/src/features/events/EventListView.tsx` and `.types.ts`, which contract 11 assigns to 16.2 and then 16.10. Correct the ledger entry (pipeline-written file; fix the range to exclude the merge).

## Decisions needed

None.

## Deferred

All written to `deferred-work.md`, section "Deferred from: code review of slice C19 (2026-12-25)", and registered on the backlog as `FIND-261225-j3f` (one row, internal impact).

1. `packages/database/migrations/0115_good_masked_marvel.sql:69-70`: `scout_filters` indexes are both partial; no index serves the `users` cascade for soft-deleted rows, the 16.6 "highest position + 1, deleted rows counted" read, or `ON DELETE SET NULL` on `saved_location_id` (no index). Copied from contract 3.1, so a change is a new migration. Found by two reviewers.
2. `packages/database/migrations/0115_good_masked_marvel.sql` (`scout_filters_not_empty_check`, `scout_filters_keyword_check`): an array of only NULL and a whitespace-only keyword count as a filled filter. The 16.5/16.6 writer must reject both and test it.
3. Same file (`scout_filters_location_check`): `SAVED_LOCATION` with a NULL `saved_location_id` is valid on INSERT. 16.6 must refuse it on create.
4. `apps/backend/src/lib/discovery/load-candidates.ts:85`: Discovery's candidate loader keeps the old order, a third mechanism beside the SQL key and `scheduleSortKey`; no test pins it. Small effect today (reads the date only).
5. `packages/domain/src/events/selectDisplaySchedule.ts` (invalid `viewerTimezone` counts the UTC day) against `resolveViewerTimezone` in `resolvers.ts` (stored zone, browser zone, default): card and list can count different days for a direct API caller.
6. `apps/backend/src/schema/resolvers.ts` (`Query.events` OFFSET paging, `today` recomputed per request): a viewer's midnight between two pages can repeat or skip a card.
7. `packages/ui/src/features/events/EventListView.types.ts`: `viewerTimezone` is optional and falls back to the UTC day; the ratchet scans only `apps/web/src`. Make it required or widen the ratchet when the next consumer (Scout results, 16.10) arrives.
8. Parity fixture gaps (`24:00:00`, `23:59:60`, real time equal to a marker, several main rows or tied stamps, rows without `isDisplay`, the end-date fallback `display_end_date` null with `event_end_date` set).

## Dismissed

1. Blind Hunter F1 (`select-card-display-schedule.ts:55-60`, rescue sort with `localeCompare`): already deferred in round 1 (`FIND-261225-odh`); AC 4 says to keep that logic. The missing parity coverage is Patch 4.
2. Blind Hunter F5 (migration constraints inside `CREATE TABLE IF NOT EXISTS`, `DO $$` blocks): the repo's hand-edited migrations (0114, 0112, 0060) use the same pattern; the table is new and the test database is fresh.
3. Blind Hunter F6 (zone may be provisional on first render): the six pages pass the same `timezone` they send to their query (Acceptance Auditor checked each); a settled-zone flash is a pre-existing property of `useViewerTimezoneState`, not added by C19.
4. Blind Hunter F8 and test cleanup order (`t.after` registered after the insert loop): costs at most one run; the next run clears by name prefix.
5. Blind Hunter F9 (legal documents): both stories record `Legal docs: no change` (16-1 `:325`, 16-2 `:367`); the new tables hold no data until 16.5 and 16.6, which update the legal files when data is first stored.
6. Edge Case 4 (no unique key on `(user_id, position)`, no cap): stated in the migration comment as on purpose; the 16.6 lock and AD-73 cap are the control.
7. Edge Case 6 (venue wall clock compared across zones): AD-70 defines the key as venue wall clock with the viewer's day. Recorded in the Deferred section only as a known limit.
8. Edge Case 10 (`timetz` strings): the column is `time` today; latent only.
9. Edge Case 12 (named imports from shared-types in `schema.ts`): the same line already imports type-only names (`LocationDetails`, `ScheduleStage`) the same way; the 16.1 notes record the web build.
10. Acceptance Auditor 5 (EXPLAIN raw output in gitignored `private/16-2/`): the repo is public and the privacy rule keeps raw output out of it; the ratios and plan shape are in the story's Completion Notes, within the 20% gate.
11. Acceptance Auditor 8, AD-70 header still "[PLANNED ... NOT YET BUILT]": day labels (16.9/16.10) are not built, so the header is still true for the amendment as a whole.

Result: patches
