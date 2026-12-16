# Slice C4a review 1

Diff: `git diff origin/master...HEAD` (22 files; one story, 11.23). Ledger and owner decisions read (`C4a_review1.md`: no open question it left unanswered).
Rules read in this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`.
The review was done by one reviewer pass over the full diff (no reviewer subagents were launched; none of the three layers ran). Per-story review already closed the findings in the story file's Review Findings, so they are not repeated.

## Patches

None.

## Decisions needed

None.

## Deferred

1. `packages/domain/src/events/tier-merge.ts:307` (`applyTierMerge`): the merged event is `{...base, eventName: umbrella, schedules, eventTiers}` with `base` the first non-vendor member. Facts the post-extraction call set per member (`coreEventName`, `activityType`, `isFree`) stay those of one variant while the name becomes the umbrella, so with the switch on the highlight core name could name a single tier. Why deferred: shadow mode (`TIER_MERGE_ENABLED` off) discards the merged result, so nothing is wrong today. It must be decided (keep, drop or recompute) before Story 11.24 turns the merge on. Written to `deferred-work.md` ("Deferred from: slice review of C4a (Story 11.23) (2026-12-16)") and registered as backlog row `FIND-261216-px5`.

## Dismissed

- `apps/backend/src/lib/ai-processor/process-ai-job.ts:488`: the pre-merge `extractedEventCount` is used for the audit row, `posts.extracted_event_count` and the `minEventCount` warning. Consistent across all three uses, and the missing test is already deferred (`FIND-261216-vpd`).
- `tier-merge-step.ts` log line: counts and condition names only, no caption, account or event name. This matches the AC 9 log contract and the privacy rule.
- Cross-story checks (shared `packages/domain/src/events/index.ts` barrel, `STAGE_WRITES_ENABLED` pattern copied in `env.ts`, the stack and `ci.yml`): one story in the slice, so there is no contradiction or duplicated mechanism. The barrel adds one export line, which is minimal for the PR #313 conflict note.
- Redelivery after a partial enqueue and the `splitUmbrella` limits: already deferred by per-story review (`FIND-261216-vpd`).

Result: clean
