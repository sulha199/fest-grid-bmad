---
title: 'Ports for the extraction request and the dedup decisions'
type: 'refactor'
created: '2026-12-31'
status: 'done'
baseline_commit: 'aaf95d7'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The production prompts and the dedup decision functions are imported directly where the pipeline uses them, so an implementation cannot be replaced without editing the pipeline.

**Approach:** Add two ports in `apps/backend/src/lib/ports/` (extraction request, dedup decisions: event pairs and the within-post tier merge) with in-process implementations, route production callers through them, and pin that with a ratchet test. Data in, data out, and async, so a later implementation can live behind a network call.

## Boundaries & Constraints

**Always:** Behaviour is unchanged: the built Gemini requests stay byte for byte, fingerprints do not move, every tier and log line stays the same. Existing request-lock, fingerprint and single-derivation ratchets keep their purpose.

**Ask First:** Any change to a prompt, schema, threshold, window or candidate query; any change to `packages/domain` behaviour.

**Never:** No file moves out of the repository, no network call, no new dependency, no new switch. Candidate queries and their constants, signal helpers, event-group detectors, the dedup review floor and the rest of the domain post-processing stay as they are. No `Promise.all` of database work is introduced.

</frozen-after-approval>

## Code Map

- `apps/backend/src/lib/ai-processor/build-gemini-request.ts` -- defaults to `PRODUCTION_EXTRACTION_VARIANT`; the `options.variant` override (gate candidates) stays.
- `apps/backend/src/lib/ai-processor/post-extraction-call.ts` -- imports the three post-call prompts, schema builders and output caps.
- `apps/backend/src/lib/events/match-event-to-existing.ts` -- calls `decideMatchTierWithCoreName` (in `redecide`, sync, and `evaluateCandidates`), `decideMonthPlaceholderMatch`, `pickMonthPlaceholderCandidate`.
- `apps/backend/src/lib/events/drain-match-backlog.ts` -- `evaluateStoredPair` calls both pair decisions.
- `apps/backend/src/lib/events/scan-stub-repeats.ts` -- calls `evaluateStubRepeat`.
- `apps/backend/src/lib/ai-processor/tier-merge-step.ts` -- calls `decideTierMerge` / `applyTierMerge`; used by `process-ai-job.ts` and `build-reextraction-preview.ts`.
- `apps/backend/src/lib/events/month-rule-single-derivation.ratchet.test.ts` -- names the two allowed callers.

## Tasks & Acceptance

**Execution:**
- [x] `apps/backend/src/lib/ports/extraction.ts` -- `ExtractionPort` with `mainRequestParts(context, limits)` and `postCallRequest({ call, locationItems, eventNames })`, both returning `{ systemInstruction, responseSchema, maxOutputTokens }`; in-process `extractionPort`.
- [x] `apps/backend/src/lib/ai-processor/build-gemini-request.ts`, `post-extraction-call.ts` -- use the port.
- [x] `apps/backend/src/lib/ports/dedup.ts` -- `DedupPort` with `decidePair`, `decideMonthPlaceholder`, `pickMonthCandidate`, `decideStubRepeat`, `mergePostTiers`; in-process `dedupPort` over the domain functions.
- [x] `apps/backend/src/lib/events/{match-event-to-existing,drain-match-backlog,scan-stub-repeats}.ts` -- await the port.
- [x] `apps/backend/src/lib/ai-processor/tier-merge-step.ts` and its two callers -- use `mergePostTiers`; the step and the preview count become async.
- [x] `apps/backend/src/lib/ports/ports-single-import.ratchet.test.ts` -- no production pipeline file reaches the prompts or decision functions except through a port; offline tooling (eval, replay gate, fingerprint check, variant checks) is a named allow-list; with negative controls.
- [x] `month-rule-single-derivation.ratchet.test.ts` -- the one allowed deriver becomes `lib/ports/dedup.ts`; the two callers of the port method stay pinned.
- [x] `apps/backend/src/lib/ports/extraction.test.ts` -- pin the port's answers to the production prompts, schemas and caps.
- [x] `_bmad-output/project-rules/backend-database.md` -- one bullet naming the two ports.

**Acceptance Criteria:**
- Given the production configuration, when a request is built for the main, S, X and tier calls, then the request-lock and fingerprint ratchet tests pass without any fixture or recorded hash change.
- Given the existing dedup tests, when the suite runs, then they pass without changed expectations.
- Given a new pipeline file that imports the production variant or calls a decision function directly, when tests run, then the new ratchet fails.
- Given lint, build and the full test suite, then all pass.

## Design Notes

The port for the main call returns request parts, not the `ExtractionVariant`, because a variant holds functions and could not cross a network boundary. Images are still fetched and blurred by the builder.

The dedup port is per pair and is called inside the ingestion transaction, once per candidate. An implementation behind a network call should first batch these calls; that is not done here.

The user-turn text around the caption and the reading of the answer stay with the callers. The eval's `paths` filter is unchanged: the eval measures the production variant directly, and the new port test ties the port to it.

Legal docs: no change (no new data, vendor or behaviour).

## Verification

**Commands:**
- `pnpm lint` and `pnpm build` -- zero errors.
- `pnpm test` -- all pass, row-count ratchet included.

## Suggested Review Order

**The two ports**

- The only path to the production prompts, schemas and output caps.
  [`extraction.ts`](../../apps/backend/src/lib/ports/extraction.ts#L1)

- Pair decisions, rule M, stub repeat and the within-post tier merge.
  [`dedup.ts`](../../apps/backend/src/lib/ports/dedup.ts#L1)

**Callers**

- Matching awaits the port; rule M sends ids, dates and decisions.
  [`match-event-to-existing.ts`](../../apps/backend/src/lib/events/match-event-to-existing.ts#L1)

- The tier merge step is now async.
  [`tier-merge-step.ts`](../../apps/backend/src/lib/ai-processor/tier-merge-step.ts#L1)

**Guards**

- No pipeline file may bypass the ports.
  [`ports-single-import.ratchet.test.ts`](../../apps/backend/src/lib/ports/ports-single-import.ratchet.test.ts#L1)

- The port's answers equal the production prompts and schemas.
  [`extraction.test.ts`](../../apps/backend/src/lib/ports/extraction.test.ts#L1)
