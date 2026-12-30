---
title: 'Delete raw collection copies after 30 days'
type: 'feature'
created: '2026-12-30'
status: 'done'
baseline_commit: 'ed5ab449e1d86f154528ec711f46eeb4a2c94e78'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Two copies of post content have no deletion period: `scraper_actor_runs.raw_output` (FIND-261227-emq) and `unprocessed_scraper_payloads` (BUG-261220-zhp, although `UNPROCESSED_PAYLOAD_RETENTION_DAYS` is configured). The 30-day caption rule therefore does not take effect on them, and PP 33/2026 sanctions apply from 2027-01-16.

**Approach:** A step of the daily Notifier sweep sets `raw_output` to null 30 days after the run was created and hard-deletes failed payloads 30 days after they were created (owner, 2026-12-30). The Privacy Policy says so, and the legal version is raised to 2.

## Boundaries & Constraints

**Always:** the run row stays (status, counts, cost, errors); each statement is batched; logs carry counts only, never a caption, id or handle; the step fails the Lambda run without stopping the other steps.

**Ask First:** another retention period; clearing posts, images or server logs (other findings of BUG-261225-kcu).

**Never:** no schema migration; no change to the post-caption rule; no run of anything against production.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior |
|----------|--------------|---------------------------|
| Old run | created more than 30 days ago, has output | `raw_output` null; other columns unchanged |
| Young run | created 29 days ago | unchanged |
| Old payload | created more than N days ago, active or soft-deleted | row deleted |
| Young payload | younger than N days | unchanged |
| Backlog larger than a batch | many old rows | all handled in one tick, batch by batch |
| Run cleared, then replayed | `raw_output` null | `replayActorRun` asks the vendor, as for any run without output |

</frozen-after-approval>

## Code Map

- `apps/backend/src/lambdas/notifier.ts` / `.test.ts` -- the daily sweep steps
- `apps/backend/src/lib/discovery/delete-expired-event-views.ts` -- the batched-delete pattern
- `apps/backend/src/env.ts` -- `unprocessedPayloadRetentionDays` (read by no code until now)
- `apps/backend/src/lib/extraction/stored-vendor-post.ts`, `lib/scraper/replay-actor-run.ts` -- readers of `raw_output`, both already handle null
- `apps/web/content/legal/*.md`, `packages/domain/src/consent/legal-version.ts`

## Tasks & Acceptance

**Execution:**
- [x] `lib/scraper/delete-expired-collection-copies.ts` + test
- [x] `notifier.ts` + test stubs -- the new last step
- [x] `env.ts`, `festgrid-backend-stack.ts` -- numeric period, passed to the Notifier
- [x] Privacy Policy (EN and ID), `lastUpdated` in the four files, `CURRENT_LEGAL_VERSION` 2
- [x] Architecture spine AD-8 -- record the exception

**Acceptance Criteria:**
- Given rows older and younger than the period, when the daily sweep runs, then only the older ones are cleared or deleted.
- Given the published Privacy Policy, then it names the 30-day period for both copies and no longer says they have none.

## Spec Change Log

- 2026-12-30: the owner chose 30 days in chat, knowing that the legal version is raised and every user is asked to accept again.

## Verification

**Commands:**
- the new test file and `notifier.test.ts`; `pnpm lint`, `pnpm build`; CI runs the whole suite

**Results (2026-12-30):** lint and build pass; domain, web (3020) and database (76) tests pass; 53 backend tests of the touched files pass. The whole backend and the infrastructure suites are left to CI. Reviewed by the author only, not by the review subagents. Nothing was run against production.

**Before merging:** the first daily sweep after the deploy clears every raw run output older than 30 days and deletes every older failed payload. Only the database backups (30 days) keep them. The raised legal version shows the consent screen to every signed-in user again.
