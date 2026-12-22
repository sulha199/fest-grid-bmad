# Slice review 1 of C6d (Story 12.8a)

Diff: `git diff origin/master...HEAD` (20 files, +660/-61). Mode: full (story file as spec). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, all three with the four rule files read (project-context.md, backend-database.md, security.md, testing.md). Decisions file C6d_review1.md read: it answers nothing that is open here.
Single-story slice: no cross-story contradiction exists; the only shared surface is `retention-sql.ts`, whose old builder keeps its SQL and params (pinned).

## Patches

1. `apps/backend/src/lib/posts/blank-expired-post-captions.test.ts:30-36` (and the boundary test) — every boundary case runs with no resolved timezone, so the cutoff is only proven for the UTC fallback. Add a case with a schedule that has `timezone` set and `timezone_status` resolved (for example an `Asia/Jakarta` event on the cutoff day: kept; one day earlier: blanked). Why: Task 3.1 asks for "the schedule's own zone"; a blank cannot be undone, so the resolved-zone view must be pinned once, with a fixed `now`.
2. `apps/backend/src/lib/posts/blank-expired-post-captions.ratchet.test.ts:34-37` — the write scan `\.update\(\s*posts\s*\)\s*\.set\(\s*\{[^}]*\bcontent\s*:\s*null\b` stops at the first `}`, so `.set({ x: { ... }, content: null })`, `.set(variable)` and raw `UPDATE posts SET content = NULL` pass unseen. Widen it (also scan for `UPDATE posts` raw SQL and any `.update(posts).set(` whose argument is not an object literal, each needing an allow-list entry), and add a recognise/ignore case per shape in the third test. Why: the comment promises "only in the files listed"; the guard is weaker than that.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md` ("Deferred from: slice code review of C6d (Story 12.8a) (2026-12-22)") and registered as backlog row `FIND-261222-gfo`:
- `packages/graphql-select/retention-sql.ts` (new caption builder): the safe reading of "may be blanked" is split over two exported builders and each caller must remember the second (has-schedule); consider one exported builder.
- `blank-expired-post-captions.ts:50-66`: a schedule or an `event_posts` row (merge, enrich, Apply) committed after the statement snapshot is not seen; irreversible; owner to confirm the accepted window.
- Posts kept by a stuck `extraction_cursor`, `is_extracted = false` or no link are not counted anywhere (silent retention gap).
- `project-rules/backend-database.md`: text still names `buildEventWithinRetentionCondition` as the one definition and omits the caption sweep (owner's call).

## Dismissed

- Unlinked posts never blanked, open-ended/recurring schedule rule, steady-state cost / no index (Blind, Edge 1): already deferred by the per-story review (`FIND-261222-qf4`).
- `blank-expired-post-captions.ts:62-66` `IN (SELECT ... LIMIT FOR UPDATE SKIP LOCKED)` may re-run (Blind): a `LIMIT` subquery is not flattened and is evaluated once; the overlapping-sweeps test was added by the per-story review. Not repeated.
- Loop ends when a batch removes nothing although more are eligible (Blind): locked rows are skipped by the select, so the next candidates are other rows; a full reject needs a race and the next tick continues.
- Concurrent re-extract job reads the caption (Edge 2): the job holds its own caption on the job when it is missing and the blank only happens 30 days after the last event; practical window nil.
- Step runner try/catch unconfirmed (Edge 6): each step has its own try/catch (`run-job-engine-sweep.ts:93-108`) and the test for it exists.
- `maxPerStatement`/`maxBatches` not validated (Edge 5): test-only options.
- Unresolved-timezone drift of up to a day (Edge 7): covered by the 30-day margin; its test is Patch 1.
- Race-test attribution, `second.end()` not in `finally`, log-test fragility (Blind): the per-story review already patched this test; cosmetic.
- Status `done` against the story's own "never `done`" lines, and the Change Log not naming it (Auditor, Blind): the tracked decisions file `decisions/s-C6d.md` line 52 records it (owner, popup of the root session, 2026-12-22: "Set it to done"; the extract I was given predates that line), and commit `e5b01b1` carries it. The story's "never `done`" checklist text is stale, not a defect.
- Ledger says "GraphQL schema" shared surface (Auditor): generated from a test file path, no schema file changed; harmless.
- PRD section 5 "Data Minimization" bullet not edited (Auditor): that bullet is about jobs and says "a job keeps no post caption"; the blank is stated in FR133 and the Scraped-Content line.
- `project-context.md` not updated (Blind): the story says the owner prunes it.
- Trailing blank line in the new file: cosmetic.

Result: patches
