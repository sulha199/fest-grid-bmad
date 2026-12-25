---
epic: 16
swept: true
date: 2026-12-25
stories_covered: ["16.1", "16.2", "16.3", "16.4", "16.5", "16.6", "16.7", "16.8", "16.9", "16.10", "16.11", "16.12"]
---

# Epic 16 readiness (Gate 1 and Gate 3)

One pass in the persona of Winston (architect), done by the readiness session itself: its task ruled out a nested sub-agent. Inputs: `epics.md` Epic 16 (written in the same session), `scout-shared-contracts.md`, spine AD-70 to AD-75, PRD 3.23, 4.25, 4.26 and 8.7, the approved prototype, the project rules, and the code (read only). The contract SQL ran on a scratch Postgres 16; no application code was run and nothing was checked against production.

**Result: no gap without an owning story.** Two stories of the list exist because of these gates: **16.1** (shared data, Gate 3) and **16.7** (shared place picker, split off the editor). Every other finding is an acceptance criterion below. No Epic 0 story and no lettered story is needed.

## Gate 1: Architecture / Infrastructure Completeness

No story bypasses the API: filters, interest and the version go through new GraphQL fields, both list reads through `Query.events`, address search and point preview through the existing `addressAutocomplete` and `previewLocation`. No new service, queue, Lambda, schedule or library.

| # | Finding | Stories | Outcome |
| --- | --- | --- | --- |
| G1-1 | The cap must be configurable, but the deploy job passes environment variables by hand; the existing subscription cap is not passed at all. | 16.6 | AC: CDK default 3 and the repository variable in `ci.yml` |
| G1-2 | A push to `master` deploys the web minutes before the API (comment in `packages/shared-types/src/index.ts`), while AD-75 rule 4 wants the API first. | 16.5, 16.11; and 16.8, 16.9 after 16.6, 16.3 | Epic rule: two pull requests, API first |
| G1-3 | AD-74 rule 5 wants the result of the interest entry from delete and restore; AD-8 rule 4 wants those mutations to return the resource itself. | 16.6, 16.11 | Payload type `ScoutFilterChange` (contracts 7.1); the spine should name the exception |
| G1-4 | The new triggers write a row for every test that writes an event, so the backend row-count ratchet would fail in CI. | 16.3 | AC: the harness folds the table before each snapshot |
| G1-5 | AD-71 rule 5's test ("a column that is not in this list") cannot run over the whole field map: it also reads columns Scout never uses (price, venue type, description, subscription). | 16.3, 16.4 | Test limited to `SCOUT_CONDITION_FIELDS`, the default visibility and the order |
| G1-6 | `contains` does not escape `%` and `_`: a filter with the keyword `%` would match every event, which AD-73 forbids in spirit. | 16.4 | A keyword needs a letter or digit |

## Gate 3: Foundational / Cross-Cutting Dependency Completeness

| # | Finding | Stories | Outcome |
| --- | --- | --- | --- |
| G3-1 | Three tables and their types are used by up to nine stories, some in parallel. | all | Story 16.1 first; contracts 3 and 4. The trigger migration stays in 16.3: it touches the hot write path and can then be reverted alone |
| G3-2 | The popup belongs in `packages/ui/src/core`, but the only `Switch` lives in `apps/web`. | 16.5 | AC: move it, re-export from the old path |
| G3-3 | Address search, preview and map state are copied in two web dialogs; Scout would add a third copy. | 16.7 | AC: one hook, taken from the saved-location form; both dialogs use it |
| G3-4 | The mapping from an event to a card is private to `EventListView`, and a list with day headings needs it too. | 16.10 | AC: one function for both |
| G3-5 | The `notEnded` leaf is written twice inside `buildTemporalCondition` and not exported. | 16.4 | AC: `buildNotEndedCondition` |
| G3-6 | The cards call `selectCardDisplaySchedule`, not `selectDisplaySchedule` as AD-70 says, and get no viewer zone (no page sets the scoped one). | 16.2 | AC: zone passed by every page |
| G3-7 | `useNearbyFilter` and `useTemporalFilter` look reusable but write to the URL and send filter contents to analytics. | 16.7, 16.8, 16.10 | Contracts 2: do not reuse |

Already present: GraphQL scaffold and codegen, i18n, analytics package, row level security test, `lockUserRow`, `ResponsiveSheet`, the sign-in and moderator gates, `useViewerLocation`, both sweeps, undo for soft deletes.

**Used beyond this epic:** `ComingSoonDialog` and `feature_interests` (paused AI filter, subscription cap, later Pro features); the catalogue version (any list that wants to cache; Stories 13.2 and 13.4 must raise it); the start-time order (every list).

## Gate 2 note (not run)

Left to `bmad-create-story`. Most likely to be split there: 16.10 (page, rows, day headings, Next and Previous).

## Parallel work

Waves are in `epics.md`, file owners and the merge order in contracts 11 and 12. Two rules prevent the likely conflicts: only 16.1 and 16.3 write migrations, in that order; 16.9 takes the filters as an argument, so it does not wait for 16.6.

**Epic 15:** contracts 12.1. Two hard waits: 16.3 and 16.6 start after the API pull request of Story 15.3 (it changes `Query.events` and the daily sweep). Best order: 16.2 before 15.7.

The slices file (`epic-11-12-execution-slices.md`) has no Epic 16 slice. The slice pipeline needs one before it can run these stories.

## New prerequisite stories

None beyond the list. `sprint-status.yaml` has a `backlog` row for each of the 12 stories.

## AC corrections

None needed after the fact: the findings were written into the stories directly.

## For the owner or the architect

**Answered 2026-12-25:** the owner accepted all defaults of contracts 13 (point 4). On point 5 the owner set the rule that only a place picked by hand is stored, never the current position (PRD FR159, AD-73 rule 9, Story 16.7). Points 1 to 3 are applied in the spine. No privacy-text story was added.

1. AD-8: name `scout_filters` delete and restore as an exception to "return the resource itself" (G1-3).
2. AD-70 rule 3: name `selectCardDisplaySchedule` (G3-6). AD-71 rule 5: narrow the test (G1-5).
3. AD-73 rule 3 assumes a saved location is sent by id. The contracts send its coordinates: list and card read then always use the same point, and one deleted location cannot fail the query. If the owner prefers the id, only section 6.1 changes.
4. The defaults in contracts 13 (add button on desktop, moderators, sign-in text, bell of a new filter).
5. Scout stores places picked by the user. No story writes a privacy text for that; Story 15.3 creates the in-app privacy tab. Should it mention Scout?
