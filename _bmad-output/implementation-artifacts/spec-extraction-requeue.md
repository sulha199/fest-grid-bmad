---
title: 'Requeue stranded posts, truthful quota email, two retries for a truncated first answer'
type: 'bugfix'
created: '2026-12-28'
status: 'draft'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** (1) A post whose one auto-enqueue did not happen, or that gave up on a transient failure, is never picked up again (493 unextracted posts in prod, none with a retry due). (2) The warning email counts every unextracted post older than 3 days and says "quota exhausted". (3) A first Gemini answer cut off at the token limit ends the post: the log says `split_window`, nothing runs it. In production 14 of 16 such answers were the model repeating one value (`BUG-261224-tqr`); 2 were long lists.

**Approach:** (1) A requeue step in the AI Lambda's 5-minute tick, after the resume pass. (2) Count only posts held by a missing key or a key limit, inside the same window, and say only that. (3) Retry a cut-off first answer with the same request; if it is cut again, once more with a larger `maxOutputTokens`; then give up.

## Boundaries & Constraints

**Always:**
- Requeue only posts with `created_at` in the last `EXTRACTION_REQUEUE_WINDOW_DAYS` (14), not extracted, no cursor, no retry scheduled, no live claim, at least 10 minutes old, with a usable key among active subscribers. Newest first, `EXTRACTION_REQUEUE_BATCH_LIMIT` (5; 0 = off) per tick, through the atomic claim of `enqueuePostForProcessing`. Keyless posts are filtered in SQL, so they never use up the limit.
- A post that gave up with `rate_limited`, `quota_exhausted_daily`, `unavailable` or `timeout` is requeued at most once per 24 h, with its ledger reset. `truncated`, `blocked`, `bad_request` and every other reason are never requeued.
- The requeue pauses 04:00-05:30 UTC so it cannot hold the daily discovery rebuild gate.
- One summary log line per tick, counts only.
- Email: a post counts when it is 3 to 14 days old, not extracted, no cursor, and either its reason is `rate_limited`, `quota_exhausted_daily` or `invalid_credential`, or no usable key exists for it and its reason is empty, `unavailable` or `timeout`. The text claims neither "quota exhausted" nor "daily".
- The first request and the first retry stay byte-identical (8192 cap). The cap rises to `GEMINI_TRUNCATION_RETRY_MAX_OUTPUT_TOKENS` (32768; the model's documented limit is 65,536, thinking tokens included) only when the recorded reason is `truncated` and the post has at least 2 attempts. A cut-off on that large request gives up.

**Ask First:** a database migration (none is planned); any change to the extraction prompt or schema.

**Never:** touch older posts from the requeue; AWS or prod access; paid Gemini calls; change the daily gate's SQL, the stepped path or the prompt; post URLs, captions, account names, e-mail addresses or AWS account ids in the repo.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Never enqueued | 1 day old, no claim, no reason, key available | Enqueued once; a second tick does nothing | N/A |
| Window edge | Just inside / just outside 14 days | Enqueued / untouched | N/A |
| Keyless head | 6 newest posts have no key, older one has | The older one is enqueued | N/A |
| Over the limit | 8 eligible posts, limit 5 | 5 newest enqueued | N/A |
| Gave up, transient | First failure 25 h / 23 h ago | Ledger reset and enqueued / untouched | N/A |
| Gave up, terminal | `truncated`, `blocked`, `bad_request` | Untouched | N/A |
| Send fails | Queue send throws | Claim released | Recorded `unavailable`; the resume pass retries with backoff |
| Truncated first answer | `MAX_TOKENS`, 0 earlier attempts | Reason `truncated`, retry due in 5 min | N/A |
| First truncated retry | Reason `truncated`, 1 attempt | Same request (8192); cut again: retry due in 15 min | N/A |
| Second truncated retry | Reason `truncated`, 2 attempts | Large cap; on success the normal path | Cut off again: given up |

</frozen-after-approval>

## Code Map

- `apps/backend/src/lib/posts/resume-due-extractions.ts` -- existing pass; pattern to follow
- `apps/backend/src/lib/posts/enqueue-post-for-processing.ts` -- atomic claim
- `apps/backend/src/lib/posts/has-available-api-key-for-account.ts` -- key rule the SQL condition must equal
- `apps/backend/src/lambdas/ai-processor.ts` -- tick
- `apps/backend/src/lib/notifications/get-users-with-stale-queued-posts.ts`, `send-quota-warning-emails.ts` -- email
- `apps/backend/src/lib/ai-processor/process-ai-job.ts` -- unusable-response branch
- `packages/domain/src/retry/decide-retry.ts`, `posts/extraction-retry.ts`, `email/` -- pure rules and text
- `apps/backend/src/lib/discovery/daily-rebuild.ts` -- gate timing

## Tasks & Acceptance

**Execution:**
- [ ] `apps/backend/src/lib/posts/post-has-usable-key.ts` -- one SQL condition for "active subscriber with a valid Gemini key" (query builder, AD-31 ratchet), with a test that it agrees with `hasAvailableApiKeyForPost`
- [ ] `apps/backend/src/lib/posts/requeue-stranded-extractions.ts` -- the requeue step and its log line
- [ ] `apps/backend/src/lib/posts/enqueue-post-for-processing.ts` -- optional guard so the claim re-checks "still stranded" atomically
- [ ] `apps/backend/src/lambdas/ai-processor.ts` -- run it after the resume pass; long-poll hint when it enqueued
- [ ] `apps/backend/src/lib/notifications/get-users-with-stale-queued-posts.ts`, `send-quota-warning-emails.ts` -- new rule
- [ ] `packages/domain/src/email/templates.ts`, `types.ts` -- truthful text (English is the only language of this template), `windowDays`
- [ ] `packages/domain/src/retry/decide-retry.ts` -- `truncated` on the first-request path becomes `retry_later` until the large-cap request has been used
- [ ] `apps/backend/src/lib/ai-processor/process-ai-job.ts` -- choose the cap from the ledger, give up on a cut-off large request, log the real decision and the cap used
- [ ] `apps/backend/src/env.ts`, `apps/infrastructure/lib/festgrid-backend-stack.ts` (AI processor; window also on Notifier), `.github/workflows/ci.yml`, `turbo.json` -- the three variables
- [ ] tests next to each file, on local Postgres with made-up data
- [ ] `docs/infrastructure/2-backend.md` -- describe all three
- [ ] `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` -- dated AD-52 amendment
- [ ] `_bmad-output/implementation-artifacts/backlog.yaml` -- add the production evidence to the `BUG-261224-tqr` note

**Acceptance Criteria:**
- Given the tick runs twice, then no post is enqueued twice.
- Given a post older than the window, then neither the requeue nor the email includes it.
- Given the change, then the request-lock and fingerprint ratchets pass unchanged.
- Legal docs: no change (same processing, same vendor, same e-mail type).

## Design Notes

No migration: the 24 h rule reads `extraction_first_failure_at`, which the reset clears and the next failure sets again. A requeued post then follows the normal AD-52 retries (up to 5 attempts within 24 h).

Truncation evidence (production logs, 50 days, plus 18 local calls): 14 of 16 cut-off answers were loops, 2 long lists. The one production-equivalent post was not cut in 4 of 4 reruns at 8192; at 32768 it looped once in 3 (32,751 tokens, 50 s). A larger cap alone does not fix a loop; a rerun usually does (small sample). The ladder 8192, 8192, 32768 covers both cases without a repetition detector, for one extra call on a long list. The root fix needs the replay gate and stays in `BUG-261224-tqr`.

No chain (stepped extraction): it does not address loops, could not be tested, and a chain started from a cut-off first answer would skip thumbnail, image rehost and title.

The rung is read from `extraction_attempts` and `extraction_failure_reason` (no migration). An earlier failure of another kind counts as an attempt, so such a post can reach the large cap one step sooner.

The retries go through the ledger and the resume pass, not inline, so one job still makes one main call. Code keeps at most 25 events per request (`PER_CALL_EVENT_CAP`); the existing `truncating to the configured cap of 25` log line shows when this happens.

## Verification

**Commands:**
- `pnpm lint` -- expected: no errors
- `pnpm build` -- expected: success
- `pnpm test` -- expected: all pass, domain coverage 100%
