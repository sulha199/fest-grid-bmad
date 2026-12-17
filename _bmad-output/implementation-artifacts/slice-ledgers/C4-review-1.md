# Slice C4 review 1

Scope: `git diff origin/master...HEAD`, Story 11.10 only (the only story of this run; Story 11.14 is untouched by the owner's order). Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents). The decisions extract `C4_review1.md` was read and applied.

Rules read: this session read `_bmad-output/project-context.md` and `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported reading all four.

Cross-story note: the slice holds one story, so there is no second story to contradict. The cross-surface checks were: `MatchSignals` gained two required fields (`racePackLink`, `windowDays`), and no non-test constructor other than `scoreCandidates` exists (the drain and the review export call `decideMatchTier` directly). The shared windows (`DATE_WINDOW_DAYS`) are unchanged. All 15 ACs are met in code (Acceptance Auditor).

## Patches

1. `apps/backend/src/lib/ingestor/build-dedup-decision-log.ts:36` (and `docs/infrastructure/7-event-dedup.md`): the comment and the doc say `racePackLink` means "the write was the additive keep-primary link ... false for any other decision". The code sets `signals.racePackLink === true` for every match, so a queued `mid` pickup logs `racePackLink: true` with no link written, and `build-dedup-decision-log.test.ts` pins a `mid` row with `true`. Fix: log `racePackLink` only when `tier === 'high'` (and fix the test), or reword the comment and the doc to "the candidate is a main event". A Logs Insights query that counts links would otherwise over-count.
2. `apps/backend/src/lib/events/set-event-primary-post.test.ts` and `match-event-to-existing.race-pack.test.ts` (the `racePackLink` tests): no test shows `unionRegistrationOptions` still runs under `racePackLink` (the `(!additive || racePackLink)` branch in `set-event-primary-post.ts`, about line 626). The owner's answer of 2026-12-16 requires it. A change back to the stub-repeat skip would pass the suite. Add a case: a pickup with a registration option linked to a main event; assert the option lands on the main event.
3. `apps/backend/src/lib/events/match-event-to-existing.race-pack.test.ts`: review patch 4 lists "pickup-through-ordinary-fallback `racePackLink` true with `windowDays` 2", but only test (g) reaches the fallback, and it asserts `racePackLink` false (the candidate is a pickup). No test reaches a main event through the ordinary fallback (core name differs, raw names match) and asserts `racePackLink` true and `windowDays` 2, which is AC 7's "standard-path high against a main event" and `markRacePackLink: racePackNew`. Add it.
4. `packages/domain/src/events/race-pack-match.ts:RACE_PACK_ACTIVITY_TYPE` and `race-pack-match.test.ts` ("the pickup literal has one source"): the constant is `ACTIVITY_TYPES[1]` (an index; a reorder of the list flips it silently), `'NONE'` is hardcoded in `isRacePackMainCandidate`, and `compute-display-flags.ts` keeps its own literal copy, so the mechanism exists more than once. The test asserts `=== ACTIVITY_TYPES[1]`, which is a tautology. Fix: look the value up by name (or name it in `extraction-facts.ts`), export `NONE` the same way, import both in `compute-display-flags.ts`, and assert against the member name.
5. `packages/domain/src/events/race-pack-match.test.ts` (the test "no pickup reaches the mid-to-high promotion", gaps `[1,2,5,7]`): it skips gap 0, the only gap where the promotion applies, and the table test asserts `scoredTier`, which ignores promotion. The claim "never reached by a pickup" is therefore untested. Add gap 0 (a same-day pickup whose names are auto-linkable) and assert what `decideMatchTier` returns, then fix the comment to match.
6. Doc sync (AC 15, backend-database rule "any change to the dedup flow must update the diagram ... and its status section"):
   - `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`: the new text section says "It is not drawn in the picture"; the SVG flow was not changed, "Where to look" does not name `findRacePackMatch` or the new log fields, and the status entry omits the same-date pickup rule and the `preparation` stage rule. Add the race-pack search to the picture (or state the owner accepted text only; that is the owner's call, see Decision 2).
   - `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-30 Rule 7): "Race-pack matcher BUILT" sits inside the bullet headed "Planned amendment ... NOT YET BUILT". Fix the heading, and add the `preparation` stage rule and `windowDays` in the log.
   - `docs/infrastructure/7-event-dedup.md` (about the high-tier table): it says a `high` needs "organizer plus shared link, or plus same venue". The domain test table shows organizer plus link is `mid` from 2 days on; only all three signals reach `high` there, and without a venue match the best score is about 0.725, under the 0.75 threshold. Correct the sentence.
   - `_bmad-output/project-rules/backend-database.md`: add the log fields `racePack`, `racePackLink`, `windowDays` to the race-pack sentence.

## Decisions needed

1. `apps/backend/src/lib/events/set-event-primary-post.ts` (`RACE_PACK_NEVER_WRITTEN_FIELDS`, `mergeSchedules` matched branch): a pickup linked to its main event still fills empty main-event fields other than `activityType`, `coreEventName` and `location`: `isFree` (a "free pickup" sets the race free, since `isUnfilledValue` treats null as unfilled), `participationMode`, `registrationAudience`, `prizes`, `inclusions`, `promos`, `organizerName`, `description`. On a same-date schedule match it also fills `eventStartTime`, `eventEndTime`, `eventEndDate`, `ticketPrice`, `title` and `performers`, so the bib-pickup hours can become the race start time when the race row has none. The owner approved the never-written list as written at gate item 2 (three fields) and the review-1 patch widened only the place fields, so widening it further is a change to an approved decision. Options: (a) keep as approved; (b) add `isFree`, `participationMode`, `registrationAudience` to the event-level list and, on a same-date match, the time and price fields to the schedule-level list. Reported by all three layers (Acceptance Auditor 6, Blind Hunter 3, Edge Case Hunter 2 and 3).
2. `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`: does the owner accept a text-only update of the dedup diagram for this story, or must the SVG flow gain the race-pack search node (Patch 6 assumes the node is added)?

## Deferred

Written to `deferred-work.md` under "Deferred from: slice review of C4 (Story 11.10) (2026-12-17)" and registered on the backlog as FIND-261217-shl (4 findings):

- `apps/backend/src/lib/extraction/apply-post-reextraction.ts:~248`: the re-extract Apply path calls `enrichAndPromoteEvent` without `racePackLink` and logs no `racePack`, so re-applying a pickup post that reuses its stored event gets the ordinary write.
- `apps/backend/src/lib/events/set-event-primary-post.ts` (`mergeSchedules`): pickup schedules inserted as non-main rows bypass correction protection; a pickup schedule a moderator removed returns with the next pickup post.
- `apps/backend/src/lib/events/match-event-to-existing.ts`: a main post that arrives after its pickup is matched on the ordinary path (2-day window, standard overwrite write); a `high` there writes main-event fields onto a row typed as a pickup. Accepted at gate item 5; no test covers the reversed order.
- `apps/backend/src/lib/events/race-pack-window-isolation.ratchet.test.ts`: the isolation ratchet is a source-string grep; it does not prove the drain or the AI reviewer never pass a pickup through `findMatchingEvent`.

The three deferrals of the per-story review (redelivery of a linked pickup, `CANDIDATE_LIMIT` over joined schedule rows, exact-case `activityType`) stay on FIND-261216-cji and are not repeated.

## Dismissed

- `match-event-to-existing.ts:127-130` (a race-pack `mid` ends the search, hiding an ordinary `high` against a stored pickup; Blind Hunter 1, Edge Case Hunter 5): owner decided on 2026-12-16 "keep as written, accepted consequence" and the story's review record says so.
- Most pickups end `mid`, and the additive write rarely runs (Edge Case Hunter 1): gate item 5(a), accepted by the owner; weights and thresholds are spine-fixed.
- The drain and the AI reviewer's floor do not know the race window, and a moderator's accept of a `mid` pickup goes through the ordinary `mergeEvents` (Blind Hunter 5, Edge Case Hunter 7): gate item 5(c) and AC 8 (the accept path is unchanged by design).
- `(!additive || racePackLink)` lets a stub-and-pickup combination union registration options (Blind Hunter 4): the owner's answer of 2026-12-16 says a race-pack link still unions them.
- `windowDays` in the log is 7 for a pickup with no match, though the ordinary fallback ran with 2 (Blind Hunter 8, Edge Case Hunter 8): the doc states it; the field is documented as the window of the winning search.
- `MatchSignals` required fields break other constructors (Blind Hunter 9): checked, `scoreCandidates` is the only non-test constructor.
- Index-shape test checks SQL text, not the plan; `as never` casts; `sql.raw(String(windowDays))` (Blind Hunter 12, 13): the value is a constant, all user values are bound, and the test pins the shape the GIN indexes need; no defect.
- `findRacePackMatch` is exported with pre-validated inputs (Blind Hunter 13): exported on purpose for Story 11.11 and 11.15, and it re-checks the empty name and dates itself.
- Null-date early return and sibling guard in both searches (Edge Case Hunter 9): verified, no defect.
- Story file says `done` with Task 7 unticked (Acceptance Auditor): follows the owner's instruction of 2026-12-17.

Result: decisions-needed
