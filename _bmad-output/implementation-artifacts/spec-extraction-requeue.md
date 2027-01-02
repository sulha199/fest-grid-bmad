---
title: 'Requeue stranded posts, truthful quota email, retries for a truncated answer, daily Claude re-read'
type: 'bugfix'
created: '2026-12-28'
status: 'done'
review_loop_iteration: 0
baseline_commit: '9d70ebac6beb79c0ef346c2cfa97e764ec128013'
context:
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** (1) A post whose one auto-enqueue did not happen, or that gave up on a transient failure, is never picked up again (493 unextracted posts in prod, none with a retry due). (2) The warning email counts every unextracted post older than 3 days and says "quota exhausted". (3) A first Gemini answer cut off at the token limit ends the post: the log says `split_window`, nothing runs it. In production 14 of 16 such answers were the model repeating one value (`BUG-261224-tqr`); 2 were long lists.

**Approach:** (1) A requeue step in the AI Lambda's 5-minute tick, after the resume pass. (2) Count only posts held by a missing key or a key limit, inside the same window, and say only that. (3) Retry a cut-off first answer with the same request; if it is cut again, once more with a larger `maxOutputTokens`; then give up.

**Added by the owner at approval (2026-12-28):** (4) a post still cut off after the retries, and (5) a post with more events than the per-post limit, are forwarded to a queue that the Claude re-extract skill works through once a day, from a Claude account of the owner's choice.

## Boundaries & Constraints

**Always:**
- A post whose image links are dead (`postImagesNeedRefresh`) is never enqueued by the requeue: it is recorded as given up with `image_expired` and goes to the Claude queue (owner, 2026-12-28, after review).
- Requeue only posts with `created_at` in the last `EXTRACTION_REQUEUE_WINDOW_DAYS` (14), not extracted, no cursor, no retry scheduled, no live claim, at least 10 minutes old, with a usable key among active subscribers. Newest first, `EXTRACTION_REQUEUE_BATCH_LIMIT` (5; 0 = off) per tick, through the atomic claim of `enqueuePostForProcessing`. Keyless posts are filtered in SQL, so they never use up the limit.
- A post that gave up with `rate_limited`, `quota_exhausted_daily`, `unavailable` or `timeout` is requeued at most once per 24 h, with its ledger reset. `truncated`, `blocked`, `bad_request` and every other reason are never requeued.
- The requeue pauses 04:00-05:30 UTC so it cannot hold the daily discovery rebuild gate.
- One summary log line per tick, counts only.
- Email: a post counts when it is 3 to 14 days old, not extracted, no cursor, and either its reason is `rate_limited`, `quota_exhausted_daily` or `invalid_credential`, or no usable key exists for it and its reason is empty, `unavailable` or `timeout`. The text claims neither "quota exhausted" nor "daily".
- The first request and the first retry stay byte-identical (8192 cap). The cap rises to `GEMINI_TRUNCATION_RETRY_MAX_OUTPUT_TOKENS` (32768; the model's documented limit is 65,536, thinking tokens included) only when the recorded reason is `truncated` and the post has at least 2 attempts. A cut-off on that large request gives up.

- The Claude queue is computed from stored data (no migration): posts inside the same 14-day window, no chain in flight, not yet re-read by Claude, and either given up with `truncated` or `image_expired`, or extracted while the model counted more events (`min_event_count`) than the limit (`MAX_EXTRACTED_EVENTS_PER_POST`) and more than were kept.
- A Claude re-read leaves one `extraction_audit_logs` row with model `claude-reread`; that row takes the post out of the queue. A stranded post is then marked extracted (a curator account's caption is removed, as after any extraction).
- The daily run applies a clean preview (valid, no orphans) without asking; anything else it skips with a marker and reports.

**Ask First:** a database migration (none is planned); any change to the extraction prompt or schema.

**Never:** touch older posts from the requeue; AWS or prod access; paid Gemini calls; change the daily gate's SQL, the stepped path or the prompt; write the routine account's e-mail address in the repo; post URLs, captions, account names, e-mail addresses or AWS account ids in the repo.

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
| Claude queue, stuck | Given up `truncated`, 2 days old | Listed; after apply: events written, post extracted, not listed again | N/A |
| Claude queue, over limit | Extracted 10, model counted 30 | Listed; after apply not listed again | N/A |
| Claude queue, excluded | Older than 14 days, chain in flight, all events kept, other give-up reason | Not listed | N/A |
| Dead image links | Stranded, cover or slide link expired | Not enqueued; recorded `image_expired`, listed for Claude; does not use up the batch | N/A |
| Nothing to extract | Claude reads no event / cannot read the slides | Marker written; `no_events` also marks a stranded post extracted | `unreadable` leaves it unextracted |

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
- [x] `apps/backend/src/lib/posts/post-has-usable-key.ts` -- one SQL condition for "active subscriber with a valid Gemini key" (query builder, AD-31 ratchet), with a test that it agrees with `hasAvailableApiKeyForPost`
- [x] `apps/backend/src/lib/posts/requeue-stranded-extractions.ts` -- the requeue step and its log line
- [x] `apps/backend/src/lib/posts/enqueue-post-for-processing.ts` -- optional guard so the claim re-checks "still stranded" atomically
- [x] `apps/backend/src/lambdas/ai-processor.ts` -- run it after the resume pass; long-poll hint when it enqueued
- [x] `apps/backend/src/lib/notifications/get-users-with-stale-queued-posts.ts`, `send-quota-warning-emails.ts` -- new rule
- [x] `packages/domain/src/email/templates.ts`, `types.ts` -- truthful text (English is the only language of this template), `windowDays`
- [x] `packages/domain/src/retry/decide-retry.ts` -- `truncated` on the first-request path becomes `retry_later` until the large-cap request has been used
- [x] `apps/backend/src/lib/ai-processor/process-ai-job.ts` -- choose the cap from the ledger, give up on a cut-off large request, log the real decision and the cap used
- [x] `apps/backend/src/env.ts`, `apps/infrastructure/lib/festgrid-backend-stack.ts` (AI processor; window also on Notifier), `.github/workflows/ci.yml`, `turbo.json` -- the three variables
- [x] tests next to each file, on local Postgres with made-up data
- [x] `apps/backend/src/lib/moderation-bridge/reextract/` -- `pending.ts` (the queue), export by `pending: N`, marker and `no_events`/`unreadable` outcomes on apply
- [x] `.claude/skills/moderator-reextract-event/` -- `--pending`, the daily queue mode; `moderation-bridge` skill and `moderation-bridge.yml` follow
- [x] `apps/web/content/legal/` -- the Claude sentence also covers events our processing could not complete; `lastUpdated` only, no new legal version
- [x] `_bmad-output/implementation-artifacts/findings-truncated-extraction-2026-12-28.md` -- the test findings (numbers only)
- [x] `docs/infrastructure/2-backend.md`, `9-reextract-bridge.md` -- describe it all
- [x] `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` -- dated AD-52 amendment
- [x] `_bmad-output/implementation-artifacts/backlog.yaml` -- add the production evidence to the `BUG-261224-tqr` note

**Acceptance Criteria:**
- Given the tick runs twice, then no post is enqueued twice.
- Given a post older than the window, then neither the requeue nor the email includes it.
- Given the change, then the request-lock and fingerprint ratchets pass unchanged.
- Legal docs: privacy text clarified (same vendor, same data, same purpose); legal version unchanged.
- Given a post Claude has re-read, then the queue never lists it again.

## Spec Change Log

- 2026-12-28, review (Blind Hunter and Edge Case Hunter, reproduced on local Postgres): a requeued post with a dead image link was read from its caption only, marked extracted and, for a curator account, lost its caption. The owner chose: such posts go to the Claude queue. Frozen block amended with that decision. Kept: the requeue's selection, claim and ledger rules.
- 2026-12-28, review patches (no change of intent): the re-read marker is written last in one transaction and never while a job holds the post; the daily run writes nothing for a post it could not read completely; `--exclude` so a broken post cannot block the queue.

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

Legal docs: privacy text updated in both languages (Claude also reads posts processing could not complete, with original images); `lastUpdated` only, no new legal version.

## Suggested Review Order

**Requeue of stranded posts**

- Entry point: one SQL predicate says what nothing will come back to.
  [`requeue-stranded-extractions.ts:76`](../../apps/backend/src/lib/posts/requeue-stranded-extractions.ts#L76)

- Dead image links are set aside, never read from the caption alone.
  [`requeue-stranded-extractions.ts:104`](../../apps/backend/src/lib/posts/requeue-stranded-extractions.ts#L104)

- Key rule in SQL, so keyless posts never fill the batch.
  [`post-has-usable-key.ts:11`](../../apps/backend/src/lib/posts/post-has-usable-key.ts#L11)

- Tick wiring: after the resume pass, failures contained.
  [`ai-processor.ts:118`](../../apps/backend/src/lambdas/ai-processor.ts#L118)

- The claim re-checks the predicate atomically.
  [`enqueue-post-for-processing.ts:58`](../../apps/backend/src/lib/posts/enqueue-post-for-processing.ts#L58)

**Cut-off answer**

- The rung is read from the ledger, no new column.
  [`extraction-retry.ts:20`](../../packages/domain/src/posts/extraction-retry.ts#L20)

- Rerun until the large cap has been spent, then give up.
  [`decide-retry.ts:131`](../../packages/domain/src/retry/decide-retry.ts#L131)

- Cap chosen before the call from the ledger.
  [`process-ai-job.ts:226`](../../apps/backend/src/lib/ai-processor/process-ai-job.ts#L226)

**Warning email**

- Counts only what a key or a key limit holds.
  [`get-users-with-stale-queued-posts.ts:10`](../../apps/backend/src/lib/notifications/get-users-with-stale-queued-posts.ts#L10)

- Text claims nothing about a daily quota.
  [`templates.ts:5`](../../packages/domain/src/email/templates.ts#L5)

**Claude re-read queue**

- Computed from stored data; a marker row ends it.
  [`pending.ts:33`](../../apps/backend/src/lib/moderation-bridge/reextract/pending.ts#L33)

- One transaction, marker last, never while a job holds the post.
  [`pending.ts:103`](../../apps/backend/src/lib/moderation-bridge/reextract/pending.ts#L103)

- A broken post cannot stop the queue.
  [`queue.ts:28`](../../apps/backend/src/lib/moderation-bridge/reextract/queue.ts#L28)

- Rules of the unattended run: write nothing on a partial read.
  [`SKILL.md:79`](../../.claude/skills/moderator-reextract-event/SKILL.md#L79)

**Peripherals**

- New values and their bounds.
  [`env.ts:550`](../../apps/backend/src/env.ts#L550)

- Deployed defaults.
  [`festgrid-backend-stack.ts:703`](../../apps/infrastructure/lib/festgrid-backend-stack.ts#L703)

- AD-52 amendment.
  [`festgrid-architecture-spine.md:3762`](../planning-artifacts/festgrid-architecture-spine.md#L3762)

- Requeue cases, including the window and the dead links.
  [`requeue-stranded-extractions.test.ts:18`](../../apps/backend/src/lib/posts/requeue-stranded-extractions.test.ts#L18)
