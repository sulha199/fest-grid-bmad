# Slice review C17, round 2

Scope: `git diff origin/master...HEAD`, Stories 15.8, 15.9 and 15.10 (API parts), reviewed whole and from scratch. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, each a separate subagent. Owner decisions applied from `context/C17_review2.md` (it asks nothing new; "Leave as action items"); nothing asked. Round 1 patches (2-backend.md statement list, contracts 4.5 rows) are in the diff and correct.

Rules read: this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter, Acceptance Auditor: all four of the same files (each reported the line).

## Patches

1. `apps/backend/src/schema/next-discovery-batch.test.ts` (around line 79; the only coordinates sent are invalid pairs). Story 15.9 AC 2 step 7 and AC 15 say the location is used for this call and never logged, but no test sends valid `latitude`/`longitude`. If `next-discovery-batch.ts:93` (`browserLocation: location`) were dropped, no test would fail. Add a test: valid coordinates change the ranking (or reach the ranking seam) and no coordinate appears in the `discovery_next_batch` log line.
2. `apps/backend/src/schema/not-interested.test.ts` (AC 5 block, around lines 196-233; `totalCount` is asserted only at line 213-215 for `personalized: false`). Story 15.8 AC 5 says for a first call from the stored bucket (`source: OWN`) "`totalCount` does not count it". The `OWN` case asserts absence from `items` and `discovery.ids` only. Add the `totalCount` assertion for the `OWN` call (before and after the mark, and after Undo).

## Decisions needed

None.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review of C17, round 2 (2026-12-27)"; backlog row `FIND-261227-ung` (check 17 clean).

1. `next-discovery-batch.ts:67` against `user-discovery-state.ts` budget. Batches share the on-demand budget (6 a day, no exemption skips the cap) and spend a slot also on `[]` and on failure, so six batches or retries starve the inline build, the refresh and the build after a reset or after switching personalization on. Extends the 15.9 "second batch refused" entry.
2. `record-discovery-read.ts:~55-72`. Every signed-in continuation rewrites the whole `discovered_ids` array (up to 2,000 uuids) even when nothing is new; the settings-read half was deferred in round 1, the row-write half is new. Measure.
3. `record-discovery-read.ts:55`. The control arm and date continuations also record `discovered_ids`; the next build demotes events seen only there. Documented as deliberate; revisit if the control arm is used to measure.
4. `resolvers.ts:~1577` / `not-interested-writers.ts:133`. `setNotInterested(true)` answers `false` and stores nothing for a soft-deleted merge loser while reads resolve it to its winner; the web batch must treat `false` as "not stored".

## Dismissed

- Reset against an in-flight read or build (Blind 1, Edge 1, Edge 2, Blind 9; Auditor 6, 10): already deferred as `FIND-261226-da0` (round 2 of 15.10 names the bucket write too) and `FIND-261227-p1c`.
- Two settings field-to-column maps (Blind 5, Auditor 7), raw-`Tx` deleters exported from the barrel (Auditor 8), cross-story test gaps (Blind 9, Auditor 5), mark in flight during a reset: all in `FIND-261227-p1c` since round 1.
- Off keeps `discovered_ids`, marks and history, so turning on reuses them (Blind 3, 4; Edge 3): by design, 15.10 AC 2; only reset clears them. Reset deleting marks while history stays (Blind 3): FR153 and 15.10 AC 5.
- Batch spends a slot first and checks the switch before the claim (Blind 7, Edge 6a): nothing is stored, by design.
- A batch for one list can return an id that sits in the stored list of another list (Edge 6b): each list is ranked on its own; the client sends `excludeIds`.
- Second batch refused within a visit against contract 4.2 "twice" (Auditor 9): acknowledged in the 15.9 file and deferred; owner decision on budgets is open there.
- Request-clock skew (Edge 2): deferred in 15.10 rounds 1 and 2.
- Auditor 2 (the `ON CONFLICT` race cannot happen on one connection; the test says so) and Auditor 4 (favorites, calendar and History named in AC text, not in the test list): story-internal wording, no code risk.
- Auditor 12 (unticked DoD boxes in the 15.10 file) and Auditor 13 / Edge 3 (legal docs): each story records `Legal docs: no change` with the reason (writes sit behind the server switch, off by default; privacy text belongs to `s-C17-web`). The web batch must re-check CLAUDE.md section 8 against its own diff before the switch goes on; not an API-batch defect.
- Auth, lock order, statement concurrency, transactions, idempotency, per-user isolation, contract shapes, generated types, no real URLs or names in committed files: checked by the three layers, no defect.

Result: patches

## Patches applied (2026-12-27)

Patches 1 and 2 added as tests only (`next-discovery-batch.test.ts`, `not-interested.test.ts`); both files pass with `NODE_ENV=test`, patch 1 fails when `browserLocation` is dropped; no product code changed.
