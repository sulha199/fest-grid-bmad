---
title: 'Complete the ports and separate shared helpers from decision modules'
type: 'refactor'
created: '2026-12-31'
status: 'in-progress'
baseline_commit: '7f5e0fe'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The ports from `spec-extraction-dedup-ports.md` are not yet enough for an implementation outside the process: pair decisions are asked one by one, the user-turn text of the extraction requests is still built in the pipeline, event group planning has no port, and several domain files mix decision code with helpers that the rest of the app needs.

**Approach:** Batch the dedup port, move the user-turn text behind the extraction port, add an event group port, and split the shared domain files so that decision modules hold nothing the rest of the app imports.

## Boundaries & Constraints

**Always:** Behaviour is unchanged: every model request is byte for byte the same, every tier, group plan and log line stays the same, the same database statements run. `packages/domain` keeps 100% coverage.

**Ask First:** Any change to a prompt, schema, threshold, window or query.

**Never:** No network call, no new dependency, no new switch, no file leaves the repository. Candidate queries stay in the callers. No `Promise.all` of database work.

</frozen-after-approval>

## Code Map

- `apps/backend/src/lib/ports/{extraction,dedup}.ts` -- the existing ports.
- `apps/backend/src/lib/ai-processor/build-gemini-request.ts` -- builds the caption text with the account name line.
- `apps/backend/src/lib/ai-processor/post-extraction-call.ts` -- builds the S, X and tier user text and the location block.
- `apps/backend/src/lib/events/{match-event-to-existing,scan-stub-repeats,drain-match-backlog}.ts` -- ask the dedup port per pair.
- `apps/backend/src/lib/event-groups/detect-event-groups.ts` -- calls `buildSeriesKey` and `planGroupAssignment`; runs under the group write lock.
- `packages/domain/src/events/{match-scoring,month-placeholder-match,event-group-detectors}.ts` -- mix decisions with helpers and query constants.

## Tasks & Acceptance

**Execution:**
- [x] `apps/backend/src/lib/ai-processor/post-extraction-call.test.ts`, `build-gemini-request.test.ts` -- first, pin the exact user text of the main, S (with and without stored prices), X and tier requests on the current code.
- [x] `ports/extraction.ts` -- `mainUserText({ accountName, caption })`; `postCallRequest` takes the caption, event names, stored prices and location items and also returns `contents`.
- [x] `ports/dedup.ts` and its callers -- `decidePairs`, `decideMonthPlaceholders`, `decideStubRepeats` over arrays, one call per loop.
- [x] `ports/event-groups.ts` -- `seriesKeys(names)` and `planGroup(event, candidates, instants)`; `detect-event-groups.ts` uses it.
- [x] `packages/domain/src/events/match-signals.ts` -- link, day-difference and month-only helpers and the two date windows, moved out of `match-scoring.ts` and `month-placeholder-match.ts`.
- [x] `packages/domain/src/events/event-group-config.ts` -- query constants, caps, sources, switch parsing, name and review helpers, moved out of `event-group-detectors.ts`.
- [x] `packages/domain/src/events/` -- move the types that callers outside the ports use into `match-types.ts` and `event-group-types.ts`; the barrel export stays complete.
- [x] `ports/ports-single-import.ratchet.test.ts` -- cover the group planner and series key; add that no module outside the decision set and its ports imports a decision module's values.
- [x] `_bmad-output/project-rules/backend-database.md` -- name the third port and the split.

**Acceptance Criteria:**
- Given the characterization tests written before the change, when the change is in, then they pass unedited.
- Given the existing matching, grouping and domain tests, when the suites run, then they pass with only import paths and `await`s changed.
- Given a new pipeline import of a decision function, when tests run, then a ratchet fails.
- Given lint, build and the full test suite, then all pass and domain coverage stays 100%.

## Design Notes

Types stay importable from `@festgrid/domain/events`, so consumers outside the decision set need no path change. `race-pack-match.ts` is used by the candidate queries throughout and stays as it is.

Legal docs: no change (no new data, vendor or behaviour).

- The main request's user text was already pinned by `build-gemini-request.request-lock.test.ts` and `build-gemini-request.test.ts`; the new characterization test is `post-extraction-call.user-text.test.ts` (S, X, tier).
- The import rule between domain modules has its own ratchet, `decision-modules.ratchet.test.ts`; the backend ratchet reads its module list from there.
- `extraction-accuracy-eval.yml` also triggers on `ports/extraction.ts`, where the user text now is.
- For a later out-of-process implementation: it must check that each batch has one answer per input and fail otherwise (the port comment says so; the in-process `map` cannot fall short).

## Spec Change Log

- 2026-12-31 review (two layers, no behaviour change found): ratchets widened to every import form, the barrels and unscanned export forms; `match-signals.ts` added to the race window guard; module notes moved back to the modules they describe; one stale file name in a comment.

## Verification

**Commands:**
- `pnpm lint` and `pnpm build` -- zero errors.
- `pnpm test` -- all pass; domain coverage 100%.

## Suggested Review Order

**Ports**

- Start here: the batched contract, one answer per input at its index.
  [`dedup.ts:41`](../../apps/backend/src/lib/ports/dedup.ts#L41)

- Rule M: all pairs in one call, then only the weak-name ones again.
  [`match-event-to-existing.ts:354`](../../apps/backend/src/lib/events/match-event-to-existing.ts#L354)

- Clue re-ask keeps candidate order.
  [`match-event-to-existing.ts:559`](../../apps/backend/src/lib/events/match-event-to-existing.ts#L559)

- Exclusions filtered first, then one call.
  [`scan-stub-repeats.ts:138`](../../apps/backend/src/lib/events/scan-stub-repeats.ts#L138)

- User text of the main request.
  [`extraction.ts:64`](../../apps/backend/src/lib/ports/extraction.ts#L64)

- S, X and tier contents, byte for byte.
  [`extraction.ts:69`](../../apps/backend/src/lib/ports/extraction.ts#L69)

- The new group port.
  [`event-groups.ts:25`](../../apps/backend/src/lib/ports/event-groups.ts#L25)

- Series keys derived only for rows without one.
  [`detect-event-groups.ts:108`](../../apps/backend/src/lib/event-groups/detect-event-groups.ts#L108)

**Domain split**

- Helpers the rest of the app needs.
  [`match-signals.ts:15`](../../packages/domain/src/events/match-signals.ts#L15)

- Query constants and caller-side rules.
  [`event-group-config.ts:6`](../../packages/domain/src/events/event-group-config.ts#L6)

- Types only, plus the tier merge condition list.
  [`match-types.ts:4`](../../packages/domain/src/events/match-types.ts#L4)

**Guards**

- What no other module may import.
  [`decision-modules.ratchet.test.ts:17`](../../packages/domain/src/events/decision-modules.ratchet.test.ts#L17)

- Forbidden names are read from the sources.
  [`ports-single-import.ratchet.test.ts:27`](../../apps/backend/src/lib/ports/ports-single-import.ratchet.test.ts#L27)

- Characterization of the request text, written before the change.
  [`post-extraction-call.user-text.test.ts:40`](../../apps/backend/src/lib/ai-processor/post-extraction-call.user-text.test.ts#L40)
