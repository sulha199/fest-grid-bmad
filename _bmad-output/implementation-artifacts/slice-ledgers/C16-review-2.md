# Slice C16 review 2 (Stories 15.6 and 15.11)

Diff: `git diff origin/master...HEAD` (40 files, +2548/-119). Mode: full (both story files as spec). Reviewed from scratch; review 1's four patches were re-checked and are fixed, not regressed (both build lines go through `logAnonymousBuild` with `builtBy`; the cross-story tests exist; AC 11 of 15.6 is amended; one shared `loadAndBuildAnonymousLists`, no second loader seam).
Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, all three ran as subagents.
Rules read: this session read `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported reading the same four files.
Decisions extract (`C16_review2.md`) applied: patches are left as action items; apply-every-patch is for the fixing session, not this reviewer. Nothing it does not cover is open.

## Patches

1. `_bmad-output/implementation-artifacts/15-6-give-signed-out-visitors-a-shared-fresh-order.md:113`, `:221`, `:322` and `docs/infrastructure/2-backend.md:66` — still say the write wins "only over an older `generated_at`" / `WHERE discovery_buckets.generated_at < EXCLUDED.generated_at`. The code (`anonymous-bucket-store.ts:105-107`) also wins over an earlier `for_day` or a different `algo_version`, and AC 11 of the same story already says so. Make the Dev Notes "The write" paragraph, the AD-64 rule 4 trace line and the doc sentence match the code. Why: review 1 patch 3 fixed AC 11 only; the spec and the infrastructure doc disagree with the code in three more places, and the doc is the one an operator reads.

## Decisions needed

None.

## Deferred

Registered in `deferred-work.md` ("Deferred from: slice review 2 of C16 (stories 15.6 and 15.11) (2026-12-25)") and on the backlog as `FIND-261225-zby`:

- `notifier.ts:19-24` (the `deps` third parameter): the Node runtime passes the callback as third argument to an async handler, so in production `deps` was a function and the old `deps.sendQuotaWarningEmails()` would have thrown. The new `{ ...defaultDeps, ...deps }` spreads it as nothing, so the two existing daily sweeps may start to really run after this merge. Read only, not verified: check the Notifier log before merge.
- `daily-rebuild.ts:35-46` vs shared contracts 2.7: the anonymous step drops the candidates it loaded, so Story 15.12 must reload or change the step.
- `daily-rebuild-gate.ts:44-56` vs 15.11 AC 6b: queue-depth errors log `discovery_rebuild_gate_queue_unreadable`, not `discovery_rebuild_tick_failed` (AC 4(d) wins; AC text is the owner's to amend).
- `daily-rebuild.ts:64-71`: a throw after a successful write marks the row still due (false alarm at the last tick).
- Test gaps: 15.6 AC 3 example 11 not asserted and accumulation tested for `ANYTIME` only; a dead stub in `read-buckets.test.ts`; a trivial lease assertion; queue-depth seam teardown sets `NaN`.
- Ratchet gaps: `indexOf` -1 slice, `dailyRunAt)` shape, `read-pipeline.ts` unscanned, a `return;` in a catch accepted (joins the 15.6 "ratchet regex weakness" item).
- `loadDiscoveryCandidates({ ids })` and `writeAnonymousBucket` do not validate UUIDs (comma-joined text).

Already deferred by earlier reviews and not repeated: alarm blind to a killed or missing last tick and no deadline after the 30 s guard, `lastTick` without upper bound, gate held by unrelated rows and the unindexed `posts` scan, no lease on the daily build and overlapping ticks, `algo_version` `<>` flip-flop (owner's call), the daily write that loses the guard leaves `daily_run_at` unset, the signed-out `ids` label `ANONYMOUS`, public read amplification without backoff, comma-joined uuid text, blanket test `DELETE`, `{ ...defaultDeps, ...deps }` with an explicit `undefined`, exported test seams (existing pattern).

## Dismissed

- Blind Hunter 3, `daily-rebuild-gate.ts`: "depth 0 may miss in-flight messages". `getQueueDepth` (`poll-and-drain-queue.ts:57-71`) sums every depth attribute (visible, delayed, in flight) and returns `NaN` when one is unreadable.
- Blind Hunter 9, `load-candidates.ts`: unparenthesised `AND` after `pipelineWhere`. `buildPipelineConditions` builds `where` with drizzle `and(...)` (`read-pipeline.ts:114`), which is parenthesised.
- Blind Hunter 7 and Acceptance Auditor note: five test files share the one anonymous row. The backend runner passes `--test-concurrency=1` (`run-tests-with-row-count-ratchet.ts:91`), so they do not race.
- Blind Hunter 4 and Edge Case Hunter 3: no Lambda-level retry runs a tick twice only if the handler returns; the timeout case is already deferred (alarm blind to a killed tick, no lease on the daily build). No new facts.
- Blind Hunter 11: the read returns `generatedAt: now` when its write lost the guard. Intended by the story ("serves the lists it built").
- Blind Hunter 14 and 16: test seams in the production barrel follow the existing `setAnonymousBucketQueryForTest` pattern; the unindexed count is accepted in the code comment and already deferred.
- Edge Case Hunter 8: a manual invoke outside 04:30-05:55 UTC; already deferred (`lastTick` unbounded, early manual build). Between 17:00 and 04:30 UTC the inline build followed by the daily rebuild is the documented accumulation.
- Acceptance Auditor 3, 9, 10: overlap of read and tick builds (deferred), the old "at most 3" bound replaced by the real bounds in `anonymous-discovery.test.ts` (coverage exists), `readClock` and `lastTick` locals (intended by AC 8, deferred).
- Review 1 items "Failed tick reports `state: 'RAN'`" and the Notifier bundle size: unchanged, still dismissed.

## Closed by the root (2026-12-25)

Patch 1 applied by the root (docs and story text only), on the owner's answer to apply every patch of this slice (`decisions/s-C16.md`). No third review.

Result: clean
