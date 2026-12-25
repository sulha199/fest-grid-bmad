# Review 2 of slice C15 (Stories 15.3 API part and 15.5)

Diff: `git diff origin/master...HEAD` (56 files, +4183/-161), reviewed from scratch. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran, none read `C15-review-1.md`). Rules read: by me, `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; by each of the three layers, the same four files (each reported `Rules read:` with all four). Owner decisions of `C15_review2.md`: none answers a finding; none contradicts one. I also re-read `read-own-bucket.ts` and `refresh-discovery-bucket.ts` and confirm the round-1 patch 1 (a `REVOKED` build answers `DATE` on both paths) is in place. Round-1 patches 2 (legal line) and 3 (cross-story test) are in the story files and in `view-history.test.ts`.

## Patches

None.

## Decisions needed

None.

## Deferred

Written to `_bmad-output/implementation-artifacts/deferred-work.md`, section "Deferred from: code review round 2 of slice C15 (2026-12-25)", backlog row `FIND-261225-pl0`.

- `event-view-writers.ts:25-26` - `recordEventView(loserId, 0)` after a merge writes nothing (the loser is soft-deleted), while 15.3 AC 3 says "a merged event is recorded under the id that was opened"; the test covers only "recorded live, merged later". The web batch decides which id the client sends, or the writer resolves the winner.
- `build-user-bucket.ts:106-109` - Not interested marks are kept per mark, not per merge winner, so a marked loser and a marked winner count twice towards "3 marks in 7 days" (`packages/domain` `signals.ts`).
- `delete-expired-event-views.ts` - expiry does not mark the inputs changed; `record-discovery-read.ts` derives `open_days` from the client's `timezone` and writes it whatever `keepViewHistory` says.
- `resolvers.ts:3778-3790` - `Query.events(history: true)` checks its arguments before `requireAuth` (pinned by a test, allowed by the auth ratchet because the field is optional-auth).
- `refresh-discovery-bucket.ts`, `read-own-bucket.ts`, `read-view-history.ts`, `build-user-bucket.ts`, `read-pipeline.ts` - one refresh with three `bucket` aliases repeats the row read and staleness check (statement cost above the table in `2-backend.md`); three merge-winner walks share only `MERGE_CHAIN_DEPTH_CAP`.
- Wording: 15.5 AC 18 ("no change to `Query.events`") and Task 8.2 ("diagram files unchanged") are true for 15.5's own diff only; 15.3 changes both in the same pull request. No recorded green full backend run for the final HEAD (CI runs it).

## Dismissed

- Legal docs: 15.3's line defers the four files to the web batch (Blind 1, Auditor 2 and 3) - the web batch is the pull request that makes the feature reachable by a user, and the story records that it must update the files for view history, 90-day retention and clear history. No UI calls `recordEventView` before it; the new rows are a timestamp and ids of the caller's own opens. Not a decision: the root `CLAUDE.md` section 8 trigger is the change that makes the text wrong, and that change is the web one.
- `markDiscoveryInputsChanged` writes a `user_discovery_state` row whatever the switch says, and a rename sets the 30-minute exemption (Blind 3 and 12, Edge 7) - contract 2.5 says it upserts; `writeUserBucket` checks the switch before any bucket write. The row holds timestamps only and cascades with the user.
- The "inputs changed" mark and `generated_at` use the request start, so a change committed during a build looks fresh (Edge 1 and 2) - already deferred in 15.5 round 2 (`FIND-261225-tk5`).
- `dayChanged` from the client timezone (Auditor 8) - already deferred in 15.5 round 2.
- No budget on the 90-day delete loop (Blind 10, Edge 3) - already deferred in the 15.3 review; the loop is restartable.
- No per-user budget on `recordEventView`, `refreshDiscoveryBucket` throwing on a database error, `totalCount: 0`, no `event_views` writer ratchet (Blind 4, 5, 13, Edge 8) - already in `FIND-261225-3ol`.
- Keep-switch check and write are two statements (Edge 5), `hasMore: false` after a page of vanished rows (Edge 10) - a narrow client race and a documented, tested behaviour.
- Test seams as module state (Blind 17), the weakened `durableImageUrl` assertion and the extra `codegen.ts` line (Auditor 7) - already deferred in 15.5; the seams take `null` to reset, the row-count ratchet runs in CI.
- `recordEventView` returns `true` on a repeat open, `claimOnDemandBuild` spends a slot on a failed build, two `Query.events` contracts (Blind 6, 9, 11) - by design (AD-68, AD-66 rule 5: a failed build spends the slot); no failing case.
- Cross-story seams (cutoff `>=` read against `<` delete, REVOKED paths, lock order, single connection, `requireAuth` first on all four new fields): checked by Edge Case Hunter and found consistent; `view-history.test.ts` has the case that joins the two stories.

Result: clean
