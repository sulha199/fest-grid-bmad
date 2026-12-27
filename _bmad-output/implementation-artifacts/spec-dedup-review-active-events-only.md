---
title: 'Dedup review scans and merges active pairs only'
type: 'feature'
created: '2026-12-27'
status: 'done'
baseline_commit: '49f0d41b1625cfe4693aa8dee1f943d072f43ad7'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The AI dedup review export drops only pairs whose event was deleted or merged, so the reviewer spends its run on finished events (9 of 10 pairs on 2026-12-27) and may merge them.

**Approach:** A pair whose two events are both over is left out of the export and refused by the apply bridge, using the existing expiry definition of "over".

## Boundaries & Constraints

**Always:** "Over" means the last day any schedule covers (end date, else start date) is strictly before the run's UTC date; an event with no schedule is never over. One SQL definition serves export and apply, and a test pins it against `getSuggestionExpiryReason`. The filter is in the query, so finished rows never use up the scan cap. Tests inject the date.

**Ask First:** Any write to `event_match_candidates` (expiring rows), a new workflow input, or a change to the floor, caps or evidence hash.

**Never:** No change to ingestion matching, the drain, the moderator screen or the `evidenceHash` contents. No auto-expiry from the review. No GitHub issue or comment as part of this change.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Both over | both last days before today | not exported, counted in `finishedPendingCount`; a decision for it is skipped `both-over` | No merge, no reject |
| One over | one last day before today, other today or later | exported and decided as today | N/A |
| Ends today | last day equals today | not over | N/A |
| No schedule | one event has none | not over | N/A |
| All finished | nothing active left | empty `pairs`, no scan-limit alarm, not `blocked` | N/A |
| Sent skip id is finished | escalated pair now over | counted once, in `skippedCount` only | N/A |

</frozen-after-approval>

## Code Map

- `apps/backend/src/lib/events/dedup-review-export.ts` -- `buildDedupReviewExport`: `scanScope` query, counts, oldest ages.
- `apps/backend/src/lib/events/dedup-review-apply.ts` -- `lookupFreshPair`, used by both the plain and the under-lock decision.
- `packages/domain/src/events/dedup-review-evidence.ts` -- export report type.
- `packages/domain/src/events/dedup-review-apply.ts` -- `DedupReviewSkipReason`, `DedupReviewFreshLookup`; the judge already returns a non-pair `kind` as the reason.
- `.github/workflows/dedup-review-export.yml` -- job summary lines.
- `.claude/skills/moderator-dedup-review/{dedup_report.py,test_dedup_report.py,SKILL.md}` -- report validation, accounting, alerts, `blocked`, reason codes.
- `apps/backend/src/lib/events/expire-match-suggestions.ts` -- the existing "over" query to match.

## Tasks & Acceptance

**Execution:**
- [x] `apps/backend/src/lib/events/match-suggestion-both-over.ts` -- new SQL condition for "both events over" on a candidate row -- one definition.
- [x] `apps/backend/src/lib/events/dedup-review-export.ts` -- exclude such rows from the scan and from `oldestUnskippedPendingAt`; report `finishedPendingCount` (pending, not sent, both over) and `finishedSkippedCount` (the sent ones that are over, so the reader does not call a finished queue `blocked`); optional `today`.
- [x] `apps/backend/src/lib/events/dedup-review-apply.ts` -- `lookupFreshPair` returns `both-over` after the stale check; optional `today` on the input.
- [x] `packages/domain/src/events/{dedup-review-evidence.ts,dedup-review-apply.ts}` -- new field and reason code.
- [x] `apps/backend/src/lib/events/dedup-review-{export,apply}.test.ts` -- matrix cases; fixed `today` in existing tests; SQL and domain agreement.
- [x] `.github/workflows/dedup-review-export.yml` -- summary line for the finished count.
- [x] `.claude/skills/moderator-dedup-review/dedup_report.py` and its test -- require the field, fix the accounting and the null rule, print it, know `both-over`, not `blocked` when only finished rows remain.
- [x] `.claude/skills/moderator-dedup-review/SKILL.md` -- describe the active-only scan, the `both-over` result and the report line.
- [x] `docs/infrastructure/7-event-dedup.md`, AD-45 in the spine (dated amendment), `project-rules/backend-database.md`, `diagrams/event-dedup-flow.html` -- record the rule.
- [x] `_bmad-output/implementation-artifacts/{deferred-work.md,backlog.yaml}` -- finished pairs stay pending and nothing schedules the expiry script.

**Acceptance Criteria:**
- Given a queue whose oldest rows are finished pairs, when the export runs, then it returns the oldest active pairs and the finished ones appear only as a count.
- Given a pair that became finished after its export, when `validate` or `apply` runs, then its result is `skipped` with `both-over` and both events are unchanged.
- Given the new report, when the reader checks it, then the counts add up and a log without the new field is refused.

## Spec Change Log

## Verification

**Commands:**
- `pnpm --filter @festgrid/domain test` -- passes at 100% coverage.
- `pnpm --filter backend exec tsx scripts/run-tests-with-row-count-ratchet.ts <the three dedup-review test files>` -- passes, no rows left.
- `python3 -I .claude/skills/moderator-dedup-review/test_dedup_report.py` -- passes.
- `pnpm --filter backend lint` -- passes.

Legal docs: no change.

## Suggested Review Order

**The rule**

- One SQL definition of "both events are over"; start here.
  [`match-suggestion-both-over.ts:19`](../../apps/backend/src/lib/events/match-suggestion-both-over.ts#L19)

**Export (scan)**

- Finished rows leave the scan query, so they use no scan cap.
  [`dedup-review-export.ts:290`](../../apps/backend/src/lib/events/dedup-review-export.ts#L290)

- Two counts keep a finished queue from reading as blocked.
  [`dedup-review-export.ts:274`](../../apps/backend/src/lib/events/dedup-review-export.ts#L274)

**Apply (merge)**

- Refused after the stale check, before the floor, for every action.
  [`dedup-review-apply.ts:135`](../../apps/backend/src/lib/events/dedup-review-apply.ts#L135)

- The new reason in the domain union.
  [`dedup-review-apply.ts:230`](../../packages/domain/src/events/dedup-review-apply.ts#L230)

**Skill**

- What the reviewer is told about active pairs.
  [`SKILL.md:10`](../../.claude/skills/moderator-dedup-review/SKILL.md#L10)

- When an empty export still counts as blocked.
  [`dedup_report.py:638`](../../.claude/skills/moderator-dedup-review/dedup_report.py#L638)

- The accounting the reader now enforces.
  [`dedup_report.py:530`](../../.claude/skills/moderator-dedup-review/dedup_report.py#L530)

**Record and tests**

- Dated amendment of the design rule.
  [`festgrid-architecture-spine.md:3257`](../planning-artifacts/festgrid-architecture-spine.md#L3257)

- Export matrix cases and SQL against the domain rule.
  [`dedup-review-export.test.ts:522`](../../apps/backend/src/lib/events/dedup-review-export.test.ts#L522)

- Every action refused, nothing changes.
  [`dedup-review-apply.test.ts:861`](../../apps/backend/src/lib/events/dedup-review-apply.test.ts#L861)

- Reader: finished pairs are counted and are no block.
  [`test_dedup_report.py:698`](../../.claude/skills/moderator-dedup-review/test_dedup_report.py#L698)
