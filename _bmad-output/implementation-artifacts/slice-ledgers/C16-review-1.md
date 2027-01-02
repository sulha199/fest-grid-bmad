# Slice C16 review 1 (Stories 15.6 and 15.11)

Diff: `git diff origin/master...HEAD` (39 files). Mode: full (both story files as spec). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, all three ran.
Rules read: this session read `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Each of the three reviewers reported reading the same four files.
Decisions extract (`C16_review1.md`) applied: patches are left as action items (this run is a reviewer); no open decision it does not cover.

## Patches

1. `apps/backend/src/lib/discovery/read-anonymous-bucket.ts:35-41` — the `discovery_anonymous_build` line of the read build has no `builtBy`; the daily line (`daily-rebuild.ts:60-67`) has `builtBy: 'DAILY'`. Add `builtBy: 'INLINE'`. Why: Story 15.11 AC 7 says the daily line carries the same fields as the read build "so the 2 s budget of AD-69 rule 4 is compared on one line name"; with one field set missing the two builds cannot be told apart in Logs Insights. Add a test that pins both field sets to the same keys.
2. `apps/backend/src/lib/discovery/daily-rebuild.test.ts` and `read-anonymous-bucket.test.ts` — no test crosses the two stories. Add (a) a row written by the tick (`built_by: 'DAILY'`, `daily_run_at` set) read through the real `readAnonymousBucket`: served with no claim and no build; (b) a read-build after the Jakarta day change followed by a tick: the row is due again (`daily_run_at` null or before 04:30), the tick rebuilds it and sets `daily_run_at`; (c) 15.11 AC 6c for the `for_day` and `algo_version` branches of the write guard, not only the `generated_at` case. Why: the 15.6 tests stub nothing of the tick and the 15.11 tick tests stub the loader and the gate, so the one interaction of the two stories (inline row, then daily row on the same partial-index row) is covered by neither.
3. `_bmad-output/implementation-artifacts/15-6-give-signed-out-visitors-a-shared-fresh-order.md` AC 11 — amend the text: the write guard also wins over an earlier `for_day` or a different `algo_version` (`anonymous-bucket-store.ts:105-107`), as Story 15.11 already states. Why: spec and code disagree; the `<>` versus `<` on `algo_version` stays the owner's call, already in deferred-work from the 15.6 review.
4. `apps/backend/src/lib/discovery/daily-rebuild.ts:41-69` and `read-anonymous-bucket.ts:31-41` — the load, build, write, log sequence is written twice with two test seams (`setAnonymousCandidatesLoaderForTest`, `setDailyCandidatesLoaderForTest`). Move it into one function in `build-anonymous-bucket.ts` (taking `builtBy`, `generatedAt`, `dailyRunAt?`) that both call. Why: 15.6 AC 10 asks that the build and write be reusable "so Story 15.11 does not write a second build"; the orchestration (the loader arguments, the `forDay` rule, the log fields) must now change in two places, which is how patch 1 drifted.

## Decisions needed

None.

## Deferred

Registered in `deferred-work.md` ("Deferred from: code review of slice C16 (2026-12-25)") and on the backlog as `FIND-261225-hxe`:

- `anonymous-bucket-store.ts:105` with `daily-rebuild.ts:53`: a daily write that loses to a newer inline `generated_at` leaves `daily_run_at` unset (self-heals on the next tick; a false alarm only at the last tick).
- `daily-rebuild-gate.ts:24-27`: the gate reads the latest batch row since UTC midnight, so a manual or earlier row can pass it, and a batch that crashes before completing holds ticks to 05:30.
- `daily-rebuild.ts:41-52`: no time re-check between load and write.
- `anonymous-bucket-store.ts:78`, `:101`: comma-joined uuid text; the partial index not modelled in `schema.ts`.
- `read-pipeline.ts` signed-out `ids` path: one extra candidate load per first call, test bound `<=`.
- Blanket `DELETE FROM discovery_buckets WHERE user_id IS NULL` in five test files (testing.md asks snapshot-then-delete-created).
- `notifier.ts` `undefined` dep override; Notifier `memorySize: 1024` and the scraper cron in every stage; `readClock` widens the contract 2.7 signature.

Already deferred by per-story review and not repeated: build budget of the read path, `algo_version` flip-flop, ratchet regex weakness, 32 red scraper tests, alarm blind to a killed tick, last-tick bound, gate held by unrelated rows, posts scan without index, no build lease.

## Dismissed

- `read-anonymous-bucket.ts:29` (Blind and Edge hunters): a lost claim can serve the epoch placeholder row (`for_day` 1970, empty ids). By design: `claimAnonymousBuild` documents that an empty list is served by the pipeline as `DATE`.
- `read-pipeline.ts` label `ANONYMOUS` on a signed-out `ids` call: already disclosed and deferred in the 15.4 and 15.6 sections of `deferred-work.md` (Stories 15.7, 15.12).
- `daily-rebuild.ts:84` `lastTick` has no upper bound: already deferred by the 15.11 review.
- Failed tick reports `state: 'RAN'` (Acceptance Auditor): the `discovery_rebuild_tick_failed` line and the alarm carry it; Story 15.12 decides whether the result type needs a failed value. No change now.
- Importing `daily-rebuild.js` drags the read path into the Notifier bundle: follows from 15.6 AC 3 and the passing `notifier.test.ts` module-graph test; memory is the start value of 1024 MB. No change now.
- Docs wording "at most one build per lease" (`2-backend.md`): true for read-claimed builds, which is what the sentence is about; the tick's missing lease is already deferred.

Result: patches
