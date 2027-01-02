# Slice review 1 of C18 (Story 15.12)

Diff: `git diff origin/master...HEAD` (16 files, +1555/-23; code in `apps/backend/src/lib/discovery`, docs in `docs/infrastructure/2-backend.md`). The slice has one story, so the cross-story checks reduce to: the shared surfaces `daily-rebuild.ts` (15.11 code, edited by 15.12), `read-own-bucket.ts` (15.5 code) and the two query-count ceilings in `discovery.test.ts`.

Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran. Rules read: this session read `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; each of the three reviewers reported reading the same four files. The Acceptance Auditor found no violation of AC 1 to 13 and no contradiction with the owner decisions in `C18_review1.md`.

## Patches

1. `apps/backend/src/lib/discovery/merge-own-with-anonymous.ts:1054` (after `readAnonymousRow`): the merge never compares the anonymous row's `forDay` with the viewer's today (`resolveTodayISO(now, timezone)`). The daily run builds the anonymous row at about 04:30 to 05:55 UTC (11:30 to 12:55 in Jakarta), so from midnight in Jakarta until then the anonymous row's `forDay` is yesterday's. A user row built before that run is merged with yesterday's lists. For `TODAY` and `NEXT_7_DAYS` the anonymous ids are yesterday's windows, filtered by today's date condition, so the result can be empty or lack today's events, and because step 2 now ends the read, the day-change build of step 3 (FR151, "a day change builds Today and Next 7 days before they are shown") never runs. The test "AC 9 ... also after a day change" pins this as correct, but it seeds the anonymous row of the day before. The anonymous reader itself (`read-anonymous-bucket.ts:28`) refuses a row with `forDay < today`, so the merge serves a staler anonymous list than a signed-out user gets. Fix: return `null` from `mergeOwnWithAnonymous` when `anonymousRow.forDay < resolveTodayISO(now, timezone)` (at least for `TODAY` and `NEXT_7_DAYS`), so steps 3 and 4 run, and change that test to expect the build; add a case for it. Not verified by running (read only); the reasoning rests on the code above.
2. `apps/backend/src/lib/discovery/merge-own-with-anonymous.ts:1083-1088`: when `survivingIds` leaves both sides empty the function returns `{ ids: [], source: 'MERGED', stale: true }`, which `readOwnBucket` treats as a result (`if (merged) return merged`) and so skips steps 3 and 4. Return `null` when `ids.length === 0`, so the own row or a build serves the user. Same fix location as 1; with 1 in place the case is rarer but still possible (all events ended or hidden on both sides).

## Decisions needed

None. Items that look like contradictions were answered by the story file or the decisions extract (see Dismissed).

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 1 of C18 (story 15.12) (2026-12-26)", and registered as `FIND-261226-0zg` in `backlog.yaml` (check 17 clean):

- `daily-user-rebuild.ts:613-614`: the SQL zone rule (`pg_timezone_names`, case-sensitive) and `resolveViewerTimezone` (Intl) can disagree for an unusual stored zone, so the selecting day and the `forDay` differ. Rare.
- `daily-user-rebuild.ts:725`: the 30 s guard bounds the start of a build or load, not its end.
- `merge-own-with-anonymous.ts:1049-1054`: two statements for the anonymous row, no consistency check. Harmless.
- `daily-user-rebuild.test.ts:454, 486, 522, 544` and `merge-own-with-anonymous.test.ts`: tests delete the singleton anonymous row, update `daily_run_at` of rows beyond their own fixtures and assert global counts; fine while the backend tests run in series.
- `2-backend.md`, table "Recorded Lambda GB-seconds": header says "Notifier GB-seconds" but `gbSeconds` covers the user step only.
- `daily-user-rebuild.ts:735-737`: a `SUPERSEDED` user is rebuilt on every tick of the day (accepted by the story, no per-day limit).

## Dismissed

- Edge Case 11 / Blind "alarm cannot see a selection throw": `daily-rebuild.ts:85-98` sets `stillDue = true` in the `catch`, and the last tick emits the metric when `stillDue || usersLeft > 0`. Covered by a test.
- Blind "statement budgets raised 9 to 10 and 12 to 13, an unconditional secondary query on the hot read": allowed by Story 15.12 AC 12 and AC 9 (the check runs on every first read, a null ends it), recorded in the story and in `2-backend.md`; the cost is already in the deferred entry of the story (`FIND-261226-jlq`).
- Blind and Edge "refresh gap, merged read repeats its cost with `stale: true` and no rebuild": owner answer 2026-12-26 ("disclose, do not edit `isRowStale`"), documented by a test and in `deferred-work.md` (`FIND-261226-jlq`).
- Blind "count once per key retries a failing zone's load every tick": owner answer 2026-12-26 (AC 3 and AC 4 wording).
- Blind "`browserLocation: null` and `userId: null` in the daily build": AC 3 and AC 4 say exactly this.
- Edge "a `REVOKED` user is re-selected on every tick": `REVOKED` means personalization off (already excluded by the selection) or a reset later than the clock read, a window of seconds; the next tick builds the user.
- Edge 7 (`selectDemotedIds` with a discovered id that has no candidate row): the function is outside this diff and AC 8 describes this same input; not shown to be wrong.
- Edge 4 (`recordDailyRunFailure` returns 1 on a missing row): the write inserts the row, so the count is true; the error path counts the user as left.
- Blind "AC 10 (c) test is a tautology at 500 and its negative controls test a copy": that is the AC's own design (the guard bites only when someone raises the cap); the cwd convention matches the other discovery tests.
- Blind "barrel exports with no outside consumer" and "circular import": AC and Dev Notes (Task 3.3 and the cycle note) name both; constants are read only in function bodies.
- Blind "no recorded Legal docs line": the story file records the check (Verification checklist line and Completion Notes "Legal docs"); this slice reads and rebuilds the same lists from the same data and adds no new data, vendor, cookie or notification.
- Blind "doc claims the alarm also fires on `usersLeft > 0` but no emit code changed": the emit line already reads `usersLeft` (Story 15.11 built it); the doc sentence is accurate.
- Acceptance notes 1 to 4 (no `parts` field, guard once per user, `loadUserBuildInputs` on every merge, circular import): not violations of the AC text.

Result: patches
