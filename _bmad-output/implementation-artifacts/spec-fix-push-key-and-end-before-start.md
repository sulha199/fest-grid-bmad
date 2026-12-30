---
title: 'Fix push notifications (Firebase key) and posts lost to an end date before the start'
type: 'bugfix'
created: '2026-12-30'
status: 'done'
baseline_commit: '7aaffe3e3'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** (1) No push notification can be sent in production: the Firebase private key is stored as its base64 body only (no BEGIN/END lines, literal `\n`), and `env.ts` never turns the literal `\n` into newlines. (2) A schedule whose end date is before its start date (mostly a December to January range with the year not moved on) hits the `daterange` index, so the whole post fails to ingest and its queue message expires after a day.

**Approach:** Normalise the key in code (newlines and missing PEM lines), and repair an impossible end date in code before it is used or stored. Record the launch-check findings on the backlog.

## Boundaries & Constraints

**Always:**
- End date before start: take the first date with the end's month and day on or after the start; keep it only if it is at most 183 days after the start, else store no end date. A post is never lost for this.
- The repair also applies to a message already queued, so a redrive of the dead-letter queue works.
- The key value is never printed or logged.

**Ask First:** redriving the dead-letter queue, changing any AWS secret or setting, deploying or merging.

**Never:** no change to an extraction prompt or response schema; no change to the start date; no migration; no new alarm, budget or SES change (backlog only).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Year not moved on | start 2026-12-25, end 2026-01-03 | end 2027-01-03 | N/A |
| Wrong end year | start 2026-12-18, end 2023-12-23 | end 2026-12-23 | N/A |
| Too far after repair | start 2026-07-01, end 2026-06-01 | no end date | N/A |
| Impossible repaired day | end 29 Feb in a non-leap year | no end date | N/A |
| Valid, empty or unparseable | end on or after start, absent, or not `YYYY-MM-DD` | unchanged | N/A |
| Key: full PEM with literal `\n` | as in the service account JSON | usable key | N/A |
| Key: base64 body only | literal `\n`, no BEGIN/END | BEGIN/END added, usable key | N/A |
| Key: already a real PEM | real newlines | unchanged | N/A |

</frozen-after-approval>

## Code Map

- `apps/backend/src/env.ts` (~433) -- reads `FIREBASE_PRIVATE_KEY`; its replace matches a double backslash only.
- `apps/backend/src/lib/firebase-admin.ts` -- `cert()` consumer.
- `packages/domain/src/events/build-event-insert-values.ts` -- the one builder of schedule rows (ingestion, re-extract apply, queued messages).
- `packages/domain/src/events/apply-month-precision.ts` -- the existing pass over parsed events; its callers are the places the repair joins.
- `apps/backend/src/lib/ai-processor/{process-ai-job,process-extraction-step,generate-reextraction-preview}.ts`, `apps/backend/src/lib/moderation-bridge/reextract/run.ts` -- those callers. A wrong end date there also marks the thumbnail as no longer relevant.

## Tasks & Acceptance

**Execution:**
- [x] `apps/backend/src/lib/notifications/normalize-private-key.ts` (+ test) -- new pure function; the test proves `cert()` accepts each key row of the matrix with a generated throwaway key.
- [x] `apps/backend/src/env.ts` -- use it.
- [x] `packages/domain/src/events/repair-schedule-end-date.ts` (+ test, export) -- one-date repair and a pass over parsed events with counts; 100% coverage.
- [x] `packages/domain/src/events/build-event-insert-values.ts` (+ test) -- repair before the overnight rule.
- [x] the four callers -- run the pass before `applyMonthPrecision`; `processAiJob` logs counts only.
- [x] `_bmad-output/implementation-artifacts/backlog.yaml` -- rows for both bugs, dead-letter retention with no alarm, SES sandbox; notes on `FIND-103` and `FIND-261229-tpc`. No post URL.

**Acceptance Criteria:**
- Given the production key value, when it passes through the function, then `cert()` accepts it (checked locally, nothing printed).
- Given an extracted event with an end date before its start, when it is ingested on a local database, then the post yields its event and no `daterange` error.

## Verification

**Commands (from `mailbox-runner/`, with the repo root of the worktree):**
- `npx tsx src/run-check.ts --kind lint` / `build` / `test` -- expected: pass.

## Design Notes

183 days covers a season-long exhibition across New Year and rejects a pair swapped by a few weeks or months (it lands nearly a year later); a swap of half a year or more passes. If the start year itself is wrong, the event keeps a wrong year, but the post is no longer lost.

Legal docs: no change (push notifications are already described; no new data or vendor).

## Completion Notes

- Merged (PR #586) and deployed on 2026-12-30, after the owner rotated the Firebase key. The three lost posts were restored: one redriven from the dead-letter queue (3 events, end year repaired on ingestion), two re-extracted (1 event each). No real push has been confirmed yet.
- Verified: build and lint pass; domain 3302 tests at 100% coverage; 182 affected backend tests pass; the production key value is accepted by `cert()` through the new function (nothing printed).
- Full backend run on Windows: 17 failures in file-scanning, workflow-text and byte-lock tests that touch no file of this change, and one row-count line (`scraper_provider_usage`) on a fresh local database. CI decides.
- Not verified: a delivered push (needs the deploy).
- Review: month rows are now repaired after the month rule, not before; queue retention stays 1 day (Story 12.8 privacy decision).
- Legal docs: no change.

## Suggested Review Order

**End date before the start**

- The whole rule: move the end forward, or drop it after 183 days.
  [`repair-schedule-end-date.ts:28`](../../packages/domain/src/events/repair-schedule-end-date.ts#L28)

- Last guard before the insert; covers messages already queued.
  [`build-event-insert-values.ts:87`](../../packages/domain/src/events/build-event-insert-values.ts#L87)

- After the month rule, so the thumbnail check reads the repaired day.
  [`process-ai-job.ts:386`](../../apps/backend/src/lib/ai-processor/process-ai-job.ts#L386)

- Same order on the stepped path.
  [`process-extraction-step.ts:203`](../../apps/backend/src/lib/ai-processor/process-extraction-step.ts#L203)

- Same order in the re-extract preview.
  [`generate-reextraction-preview.ts:46`](../../apps/backend/src/lib/ai-processor/generate-reextraction-preview.ts#L46)

- Same order in the moderation bridge.
  [`run.ts:89`](../../apps/backend/src/lib/moderation-bridge/reextract/run.ts#L89)

**Push key**

- Unfolds the line breaks and adds the missing PEM lines.
  [`normalize-private-key.ts:12`](../../apps/backend/src/lib/notifications/normalize-private-key.ts#L12)

- Replaces a replace that never matched.
  [`env.ts:434`](../../apps/backend/src/env.ts#L434)

**Tests**

- The post is ingested with the repaired end date.
  [`process-ingestion-job.test.ts:575`](../../apps/backend/src/lib/ingestor/process-ingestion-job.test.ts#L575)
