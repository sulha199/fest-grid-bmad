---
backlog_id: FIND-261213-k3v
title: "Pipeline stops after dev and after review when a status rule keeps a multi-part story in-progress"
captured: 2026-12-13
---

# FIND-261213-k3v: Pipeline stops after dev and after review when a status rule keeps a multi-part story in-progress

## Capture

The ritual pipeline (`specs/ritual-session-orchestrator/mailbox-runner/src/pipeline-core.ts`) accepts one status per step: `EXPECTED_STATUS` (line 39) says dev must leave `review` and review must leave `done`. `statusOk` (line 352) adds one exception, the follow-up round. A story that ships in several pull requests and carries an owner status rule that keeps it `in-progress` until the last part fits neither value, so the script stops although the work is finished.

Seen on slice C3, Story 11.13 (derive display flags and the highlight on every write path, expose them, and ratchet them), two pull requests (API, then web), rule recorded in `decisions/s-C3.md` on the precedent of Story 12.4 part B (`decisions/p-12-4-partb.md`):

1. After dev of PR 1 the child left the story `in-progress` (Task 10.2 and Task 11 wait for the owner). Stop at `pipeline-core.ts:417`: "after dev ... the status is in-progress, expected review". `--resume` reuses a child that exited 0, so the same stop came back until the root edited the story file and its `sprint-status.yaml` row to `review` by hand.
2. After the code review the rule puts the story back to `in-progress`. Stop at `pipeline-core.ts:416`: "review left action items open (status in-progress, expected done)", with no `[Review][Patch]` or `[Review][Decision]` item open. The script ends before the ledger entry, the lint and build run, and the end-of-slice review; `--resume` reuses the finished review child.

PR 2 of the same story had the rule "`done` after review" and ran to its end with no stop, so the cause is the status check, not the story.

## Cost

The root session ran the rest by hand with the pipeline's own functions: `ledgerEntry`/`addLedgerEntry` (`slice-ledger.ts`), `run-check.ts --kind lint` and `--kind build`, then `dispatch-ritual.ts` with the prompts of `sliceReviewPrompt` and `sliceFixPrompt` (`slice-review.ts`). That is root-session tokens and an owner decision per slice, and a step done by hand can be skipped or done differently from the script.

## Fix (done 2026-12-13: the first option)

The decisions file declares the status with a line `Status after dev: in-progress` or `Status after review: in-progress`; see `pipeline-design.md`, "Status rule for a multi-part story". The options as first written:

A review is complete when no `[Review][Patch]` or `[Review][Decision]` item is open. `StoryInfo` already carries `openPatches` and `openDecisions` (`pipeline-core.ts:47-49`), and the follow-up round already reads them. Options for whoever picks this up:

- Let the decisions file declare the status a story takes after dev and after review, and accept that status in `statusOk` for that story only.
- Or, for a story the decisions file marks as multi-part, judge the review by the open-item counts and not by the status.

Either way the script then goes on to the ledger entry, lint and build, and the end-of-slice review. Tests in `pipeline-core.test.ts`: a story left `in-progress` after review with no open item continues; the same story with one open item still stops; a story with no declared rule keeps today's strict check.
