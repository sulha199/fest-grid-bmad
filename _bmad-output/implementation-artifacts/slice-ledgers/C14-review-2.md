# Slice review 2 of C14 (Stories 15.2 and 15.4)

Diff: `git diff origin/master...HEAD` (50 files, about 3,150 lines without the 0113 snapshot, the generated types and `_bmad-output`), from scratch after the fix round (`f204a69`). Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents). Rules read (this session): `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Each of the three reviewers reported the same four files as read. Owner decisions applied from `mailbox/context/C14_review2.md`: nothing under `packages/domain/src/discovery` belongs to this batch (the diff touches none); no decision in it covers a finding below. Nothing was run; the review reads code and diff.

The three patches of review 1 are fixed and the fixes are right: `resolveStoredBucket` now decides `personalized === false`, then the signed-out branch (not under the switch), then the switch and the settings (`read-pipeline.ts:168-182`, test `discovery.test.ts:287`); the card selection runs through the pipeline against `Query.events` (`:216`); the signed-in parity case with a stored timezone and a reported event is covered in all five sources (`:251`). Every AC of 15.2 (1 to 9) and 15.4 (1 to 12) is met except the label point in Deferred 1. Migration, `schema.ts`, snapshot, journal `when` (above 0112), RLS test, the switch on exactly two Lambdas and the one settings reader agree across the two stories.

## Patches

1. `apps/backend/src/env.ts:357`: the comment of `isDiscoveryPersonalizationOn` says "No code reads it yet: Stories 15.4, 15.5, 15.11 and 15.12 import this one function." Story 15.4 reads it in `read-pipeline.ts` (`resolveStoredBucket`, the `ids` branch) and `resolvers.ts` (`personalizationAvailable`). Why it matters: a stale comment on the one switch reader tells the next author the function has no caller. Fix: say that 15.4 reads it and that 15.5, 15.11 and 15.12 will import it too.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md` under "Deferred from: slice review 2 of C14 (stories 15.2 and 15.4) (2026-12-25)" and registered as `FIND-261225-7z7` (one row, `impact: internal`, `effort: s`; check 17 clean):
- `read-pipeline.ts:226`: a call with `ids` answers `source: OWN` for a signed-in caller with the switch on and `personalized` not false, without reading `personalizationEnabled`; AC 3 of 15.4 and AD-65 rule 7 say personalization off gives `DATE`. A signed-out `ids` call always says `DATE`, also for ids that came from the anonymous bucket. Disclosed in the story's Query plan and closed by per-story review, but the AC text was not amended and 15.7 and 15.12 read `source`. Decide the label before they ship.
- `discovery-switch-single-read.ratchet.test.ts:17`: the `SWITCH_READ` regex misses a destructured read, and `stripComments` drops text after a `//` inside a string; the negative controls cover neither.

## Dismissed

- `read-pipeline.ts` first `OWN` call: `hasMore` false, `totalCount` counts the whole window (and is 0 on `ids` and continuation), `ids` ignores `limit` and `offset`: AC 4 and AC 5, closed by per-story review and review 1.
- `read-pipeline.ts:173,236`, `readDiscoverySettings`, `readAnonymousBucket` and `survivingIds` outside the try/catch; `stale` always false, `for_day` unread: the spec guards the bucket read only; 15.5 wires staleness. Closed.
- `read-pipeline.ts:120`, NULL element in a stored `uuid[]`; `load-candidates.ts:55`, no row cap, month rows not candidates of a bounded window, dead code until 15.5: already in the review 1 deferral (`FIND-261225-ov0`); `loadDiscoveryCandidates` having no caller is the story's own design (15.5 uses it).
- `UUID_PATTERN` twice, two merge-chain CTEs, duplicated `productionFiles` / `stripComments` helpers in the two ratchets, `DiscoveryCandidateRow` hand copy of an unmerged type: already deferred (cleanup) or stated in the story; no behavioural effect.
- `discovery-read-pipeline.ratchet.test.ts:55-72` presence-only order of the merge and duplicate steps and of `conditions.where` in `loadDatePage`: already deferred in review 1.
- `read-anonymous-bucket.ts` test seam (`setAnonymousBucketQueryForTest`, inner `queryAnonymousBucket`): 15.6 replaces the inner function and keeps the seam; the ordering test through the fake reader is enough for the branch order.
- `0113_tricky_umar.sql` `ADD COLUMN` without `IF NOT EXISTS`: drizzle runs a migration once in one transaction (dismissed in review 1).
- `env.ts` accepts only the exact string `true`: same rule as `DEDUP_CORE_NAME_CLUE`, documented in `SETUP_WALKTHROUGH.md`.
- `discovery.test.ts` "no writes" counts rows only and the query counts are upper bounds: stated design of the test (review 1).
- `Query.discovery` in `PUBLIC_ROOT_FIELDS`: carries a reason and a source (AD-65 rule 7), the resolver uses the silent probe, takes no `userId`, rejects every bad limit before a read; closed in the 15.4 review.
- Signed-in parity covers TODAY and NEXT_7_DAYS without Not interested marks or a month-only case: the Not interested step has its own tests; the window rule is the shared `buildEventsQueryCondition`.

## Closed by the root (2026-12-25)

Patch 1 is fixed in the merge of `origin/master` (commit `62f9f66`), on the owner's answer (`decisions/s-C14.md`, "Root session, after the run"). No third review; build, lint and all tests passed locally and in CI on that commit.

Result: clean
