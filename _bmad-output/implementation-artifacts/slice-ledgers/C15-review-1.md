# Review 1 of slice C15 (Stories 15.3 API part and 15.5)

Diff: `git diff origin/master...HEAD` (55 files, +4063/-161). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran; each read the three backend rule files). Rules read by me: project-context.md, backend-database.md, security.md, testing.md. No owner decision of `C15_review1.md` was needed; none contradicts a finding.

## Patches

1. `apps/backend/src/lib/discovery/read-own-bucket.ts:54-58` and `apps/backend/src/lib/discovery/refresh-discovery-bucket.ts:39` - after a day change, a rebuild that returns `REVOKED` (personalization went off, or `reset_at` later than the build) falls through and serves the old stored row (the comment says so). Contracts 2.4 and 15.5 AC 6 say a revoked build answers `DATE`. The "no row" path at line 46 already does it right, so the two paths disagree. Fix: on `REVOKED` return `null` here, and have `refreshDiscoveryBucket` mark the handle `available: false` (so `DiscoveryRefresh.bucket` answers `DATE`). Add one test for each path.
2. `_bmad-output/implementation-artifacts/15-3-record-viewed-events-and-show-them-on-a-history-page.md` (Completion Notes) - no "Legal docs" line (CLAUDE.md section 8); 15.5 has one. This API part ships recording of viewed events, the 90-day delete and clear history, while nothing in the web calls them yet. Fix: add the line saying the check is made, that no legal file changes in this API pull request because no user can reach the feature before the web batch, and that the web batch (`s-C15-web`) must update the four files (view history, retention of 90 days, clear history). Do not leave it unrecorded.
3. `apps/backend/src/schema/view-history.test.ts` and `apps/backend/src/lib/discovery/build-user-bucket.test.ts` (new test) - no test crosses the two stories: `build-user-bucket.test.ts` seeds `event_views` by hand and `view-history.test.ts` never builds a bucket. Add one integration case: `recordEventView` at levels 0, 1 and 2, then `loadUserBuildInputs` reads the same rows (opened ids and signals); `clearViewHistory` then a build reads none and marks the bucket stale; a row at 89 and one at 91 days agree between the History read and the build inputs (one shared cutoff).

## Decisions needed

None.

## Deferred

Written to `_bmad-output/implementation-artifacts/deferred-work.md`, section "Deferred from: code review of slice C15 (2026-12-25)", backlog row `FIND-261225-3ol`.

- `event-view-writers.ts:51`, `build-user-bucket.ts` - clear history, and `keepViewHistory` turned off, leave the stored bucket, `discovered_ids` and older view rows feeding ranking until the next refresh or expiry. By design of AD-66 rule 1 (the client asks for the refresh), but the privacy reading belongs to the web batch with the legal text.
- `read-view-history.ts`, `resolvers.ts` - `totalCount: 0` on the History connection; `Event.lastViewedAt` set by mutating the row after the select, asserted only on `events`.
- `resolvers.ts` `recordEventView` - no per-user budget; `false` stands for six reasons.
- `refresh-discovery-bucket.ts:35-36` - a throw of `readUserBucketRow` or `isRowStale` fails the mutation raw, the read path serves `DATE`.
- `user-discovery-state.ts:70` - `rows[0]` not checked; the 90-day cutoff and UUID regexes repeated in several files.
- Test hygiene: a 2036 event in `read-own-bucket.test.ts`, the `storedRowOnly` seam in `discovery.test.ts`, no single-writer ratchet over the three writers of `event_views`.

## Dismissed

- `inputs_changed_at` (request start) against `generated_at`: a location change or clear history committed during a build looks fresh (Edge 1, Blind, Auditor) - already deferred in 15.5 round 2 (`FIND-261225-tk5`).
- `dayChanged` from the client's `timezone` argument (Edge 2) - already deferred in 15.5 round 2.
- No time budget on the inline build; unbounded input loaders; `isRowStale` scans `events.created_at` unindexed; ingestion keeps rows stale (Edge 3, 4, Blind) - already deferred (15.5 round 1 section: measure on prod; the switch is off by default).
- The 90-day delete loop without a budget (Edge 8, Blind) - already deferred in 15.3 review.
- Raised statement ceilings, loosened `durableImageUrl` assertion, `generatedAt` as request start, the AC 14 literal key check (Auditor, Blind) - already deferred in 15.5 rounds 1 and 2.
- State rows created while personalization is off by the location writers and clear history (Edge 6) - contract 2.5 says `markDiscoveryInputsChanged` upserts the row; `writeUserBucket` checks the switch first at line 112.
- `record-discovery-read` overwriting `last_opened_at` for a day older than the window (Edge 10), `load-candidates` ids unvalidated (Edge 11), clock skew of `reset_at` (Edge 14) - callers validate, the window cannot be reached by a real request, skew of seconds only widens a window already deferred.
- Three merge-winner chains (Blind) - the contracts require separate chains with different rules.
- Cleanup of tests relying on cascades (Blind) - the row-count ratchet runs in CI and would fail; no failure seen.
- Cross-story contradictions: none found. `event_views` retention, `markDiscoveryInputsChanged` callers, merge chain cap, `read-pipeline.ts` shared lines and the single-connection rule agree between the two stories.

Result: patches
