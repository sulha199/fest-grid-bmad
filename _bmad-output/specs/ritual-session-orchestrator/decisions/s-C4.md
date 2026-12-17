# Decisions for slice C4, Story 11.10 only (batch s-C4)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Scope is Story 11.10 only (`--slice C4 --stories 11.10`). Story 11.14 is in slice C4 but waits for the owner to approve the updated grid card prototype: do not create, edit, estimate or touch it, in any file (its `sprint-status.yaml` row, its story file, the card code). A change that needs the card is escalated, not done. (owner, 2026-12-16, slice prompt)
- Parallel work: slice C6a (branch `claude/p-12-5`, Story 12.5) runs in the cloud and L6 (Story 12.1b) runs locally. Do not change their `sprint-status.yaml` rows or stories, nor their rows in `epic-11-12-execution-slices.md`. Shared files that can conflict: `sprint-status.yaml`, `epics.md`, `prd.md`, `festgrid-architecture-spine.md`, `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports), `packages/domain/src/public-api.test.ts`, `docs/badges/domain-coverage.json` (regenerate with `pnpm coverage:badge` only if coverage moves, after merging master). Keep edits to those files minimal; merge `origin/master` before every push. (owner, 2026-12-16, slice prompt)
- Never merge by hand; a merge to master deploys production. The owner merges every pull request. Open the pull request, do not merge it. (owner, 2026-12-16, slice prompt; standing rule from slice C2)
- No production database, no AWS, no writer credential, no real captions, no paid scrape, no Gemini run. (CLAUDE.md, slice rules in `epic-11-12-execution-slices.md`)
- The repository is public: no real post URLs, captions, account or event names, post ids, keys, tokens or database URLs in any committed file or PR text. Fictional fixtures only. Phone numbers are personal data. Stage named files only. (CLAUDE.md section 5)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master: compare against `mailbox-runner/test-baseline.json` or a baseline taken on a clean `origin/master`; do not claim green without it. (slice C4a decisions, carried)
- Cloud setup: `scripts/cloud-db-setup.sh` and `npm install` in `mailbox-runner/` before the first check. Config preset `all-claude-medium`. (owner, 2026-12-16, slice prompt)
- One branch `claude/s-C4`; merge `origin/master` before every push; open a pull request when done; never merge it. If the diff changes the dedup or AI-processor path, say in the PR body that merging deploys production. (owner, 2026-12-16, slice prompt)
- Decisions that are not the root's to make go to the owner; no citable source means ask. (owner, 2026-12-16, slice prompt)

## Shared references

- `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, row C4 and the manifest
- `_bmad-output/planning-artifacts/epics.md`, "Story 11.10: Match new race-pack posts into the main event through the dedup scoring"
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`, "Story 11.10, Story 11.2" (11.10 depends on 11.4 only; a race-pack event merged into its main event joins no Event Group)
- `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md`, "AC-4, 11.3 (new columns) and 11.10 (race-pack matching)"
- `_bmad-output/project-context.md`, "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)"
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: grep for the dedup scoring (AD-30 Rule 7 area), race pack, `coreEventName`, `activityType`; read only those sections
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-30 (dedup scoring, Rule 7), AD-58, AD-60, AD-61 via `scripts/md-outline.py find`
- `_bmad-output/implementation-artifacts/11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet.md` and the Story 11.3 and 11.5 story files, "Dev Agent Record" (where `coreEventName` and `activityType` are written)

## Story 11.10 (Match new race-pack posts into the main event through the dedup scoring)

- Process tier Full, where cloud, depends on Story 11.4 only (done). A race-pack event merged into its main event joins no Event Group (Epic 13). (epics.md Story 11.10, reslice proposal 2026-12-12)
- Corrections from the Epic 11 readiness sweep, to carry into `bmad-create-story` (the code facts date from 2026-11-27: re-check each one in the code before writing the story): (epic-11-readiness.md, AC-4)
  - The 11.3 migration adds a GIN trigram index on `core_event_name`. The dedup candidate search uses trigram `%` (`match-event-to-existing.ts`, index `idx_events_event_name_trgm`, migration 0065). The story states whether the candidate search for race-pack posts reads `core_event_name` through that index or the raw name, and what the index needs.
  - A wider race-pack window must not change the shared `DATE_WINDOW_DAYS = 2` (`match-scoring.ts`, also read by `drain-match-backlog.ts`). The wider window is a separate, race-pack-only constant or parameter.
- Stored main events without a core name are matched on their raw name until Stories 11.11 and 11.15 fill it (epics.md AC). `coreEventName` is never displayed: add the test that no UI or GraphQL list field exposes it. (epics.md Story 11.10)
- Frozen prompts, schemas, fingerprints and `maxOutputTokens` do not change; no new Gemini call. If the matcher needs anything from the model that is not already returned: STOP and ask the owner. (project-context.md, AD-61)
- Out of scope: Story 11.14 (this slice, waiting), Stories 11.11 and 11.15 (backfill, local; their race-pack step reads the 11.10 matcher), any production data write. (execution-slices manifest)

### Open questions for the Pre-Coding Approval Gate (NOT decided: a child must not apply these; the root session never answers them, only the owner does)

1. The wider race-pack window: the story measures the gap between pickup and race on the fictional or committed fixtures and proposes a value. The value is the owner's to approve at the gate.
2. Any change to an acceptance criterion, scope or architecture, any database write, GraphQL schema change or auth change.

### Relayed answer 2026-12-16 (owner delegated the question to session "Epic 11-12 execution slices status")

- Question: Story 11.10, how should a race-pack pickup post merge into its main event on a HIGH tier match? (default `enrichAndPromoteEvent` mode overwrites fields, can promote the pickup post to primary and delete schedules the pickup does not repeat)
- Answer: Additive, keep primary. A high match fills only empty fields of the main event, adds the pickup date as a non-main schedule (stage: the pickup or preparation stage from 11.4, so `computeDisplayFlags` keeps the race day as the main schedule), never deletes a schedule, never makes the pickup post primary or changes the slug. A new no-promotion option on `enrichAndPromoteEvent`; it still unions registration options and tiers through the existing Story 12.1 path (`registration-options.ts`) and skips fields touched by an applied moderator correction. No AC change.
- Sources: `festgrid-architecture-spine.md` AD-30, "Planned amendment, CC-261124-vjh", Rule 9 (union registration options and tiers, never overwrite moderator edits, rerun `computeDisplayFlags` and the composer) and the accept path (ACCEPT runs `mergeEvents()` with the existing candidate as winner); `epics.md` Story 11.10 and the Note about line 3786; `event-registration-cta-handoff-2026-11-20.md` line 406 (the merge is meant to keep the race day); `epic-11-readiness.md` AC-4 (`DATE_WINDOW_DAYS = 2` unchanged, weights and thresholds unchanged).
- Also: measure in the story how many pickups score mid (about 0.53 for a pickup 2 or more days before the race, no shared link or venue) and report the number; a wider window for race-pack candidates only, only if the measurement shows it is needed (the value is a gate item). The answering session did not read `set-event-primary-post.ts`: the child verifies the default mode's behavior in the code before fixing the design.
- Request: 725c5586-675a-4ceb-8de2-2b499b82ac93

### Gate answers 2026-12-16 (owner, typed in the root session)

- Gate item 1: `RACE_PACK_DATE_WINDOW_DAYS = 7` (days each way, race-pack candidates only). Approved by the owner ("item 1: 7 day"). It is an assumption, not measured on real data; the real pickup-to-race gaps are read later in a local step (Story 11.11 dry run, slice L4).
- Gate item 2: keep the exclusion list as written. `activityType`, `coreEventName`, `location` and its keywords are never written onto the main event, even when empty there ("pilih B"). Reason given by the owner: extraction (Story 11.4) writes `coreEventName` and `activityType` for new events and the backfills (11.11, 11.15) fill old ones, so Story 11.10 is not a third writer; the matcher falls back to the raw `event_name` for a main event without a core name. No test is added for filling a core name.
- Gate items 3 to 5 (candidates with `activity_type` null or `NONE` only; race-pack search first, ordinary search as fallback, `racePackLink` set on both; consequences accepted: most pickups 2 or more days before the race stay `mid`, a main post that arrives after its pickup is not matched here, the drain and the AI reviewer do not know the race window): approved as written in the story, no change requested.
- Pre-Coding Approval Gate: approved by the owner on 2026-12-16 ("pilih B, lanjutkan gate"). Request: gate-11.10-1797441311197-1 (the pipeline restarted after a container restart, so the answer is given to the resumed run's new request).

### Relayed answer 2026-12-16 (delegate: decider)

- Question: Story 11.10 code review, 1 decision-needed finding (5 patches and 3 deferrals are already written to the story file). Today a race-pack search that finds only a `mid` main event ends the search, so a repeat pickup (same day, same venue as a stored pickup) that would score `high` in the ordinary search is not linked and is inserted as a third event. This matches AC 6 as written (only `low` falls through). What should the matcher do?
- Answer: Keep as written (Recommended)
- Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md#Story 11.10 (Match new race-pack posts into the main event through the dedup scoring)
- Request: bd56f0e1-a073-4fdb-9450-e4d8872d8251

### Relayed answer 2026-12-16 (owner)

- Question: Story 11.10 review: how should the 5 patch findings be handled? (1) mergeSchedules matched branch: with racePackLink skip location, coordinates, keywords and stage patches on a same-date pickup; (2) pickupStage: also rewrite a null stage; (3) empty-string core_event_name: raw-name leg on `core IS NULL OR core = ''`; (4) test gaps: merged exclusion, CANDIDATE_LIMIT, display date, same-date pickup, ordinary-fallback racePackLink; (5) add racePackLink to the decision log and document it.
- Answer: Apply every patch
- Request: 5ecf5000-eb7c-4070-8f80-3505b12c8ba9

### Owner instruction 2026-12-17 (typed in the root session): set Story 11.10 to done

- Question: the review of Story 11.10 left no open item (5 patches applied, 3 deferrals logged), but the pipeline stopped because the status was still `review` and it expects `done`. May the root set `done`?
- Answer: "you set story as done" (owner). The root set `done` for Story 11.10 only, in the story file and its `sprint-status.yaml` row, by hand. The owner can set it back. This does not change the rule for other stories; merging the pull request stays with the owner.

### Relayed answers 2026-12-17 (owner, chosen in a popup in the root session): slice review 1 of C4, `slice-ledgers/C4-review-1.md`

- Decision 1 (never-written fields of the additive race-pack merge): "Add event and time fields". In addition to `activityType`, `coreEventName`, `location` and its keywords (gate item 2), a race-pack link never writes `isFree`, `participationMode` and `registrationAudience` onto the main event, and on a same-date schedule match never writes `eventStartTime`, `eventEndTime`, `eventEndDate`, `ticketPrice`, `title` and `performers`. The other empty fields (`prizes`, `inclusions`, `promos`, `organizerName`, `description`) are still filled. This widens the list the owner approved at gate item 2; the owner chose it here. Tests for each added field.
- Decision 2 (dedup diagram): "Add the node". `event-dedup-flow.html` gets the race-pack search node in the SVG flow, "Where to look" names `findRacePackMatch` and the new log fields (`racePack`, `racePackLink`, `windowDays`), and the status entry covers the same-date pickup rule and the `preparation` stage rule.
- The review's six patches are applied in the fix round. Result line of `C4-review-1.md` changed from `decisions-needed` to `patches` by the root, per the owner's answers.

## Closing record 2026-12-17 (root session)

- Story 11.10 finished; PR #347 opened, not merged (the owner merges; merging deploys production). Slice review 1: patches (6 patches, 2 owner decisions answered, 4 findings deferred as FIND-261217-shl); single-story slice, so no second review and the fix round was not re-reviewed.
- Checks: lint and build passed (pipeline); domain tests passed; backend tests 4 failures, all in `test-baseline.json` (no new failure).
- Not done by the root: the early `in-progress` status pull request (CLAUDE.md section 6), because the pipeline ran without `--push`. Story 11.10 was set `done` by hand on the owner's instruction of 2026-12-17.
- Story 11.14 untouched; rows of slices C6a and L6 untouched. Status cell of row C4 updated: 11.10 done, 11.14 waits for the prototype.
- Usage (`usage-summary.ts`): children 5 sessions, 32.02M tokens, US$10.22; deciders 3 calls, US$0.57; orchestrator about US$10.46 (estimate); all-in about US$21.25; overhead / children by cost 1.08. Lines changed: source 1,203 (code 354, tests 849), docs 646. Lines per US$: children 117.7, all-in 56.6.
