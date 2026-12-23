# Decisions for slice C4 (batch s-C4)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Scope is slice C4: Story 11.10 is done and merged (PR #347) and is skipped. The work is **Story 11.14, "Redesign the grid card (card part only)"**, process tier Light (escalates to Full on a GraphQL schema change, a database write or auth), where: cloud. (owner, standing delegation 2026-12-23; `epic-11-12-execution-slices.md`, row C4)
- Never merge the code pull request and never pass `--merge`. The status pull request (story file and `in-progress` row only) is merged by the script itself once its required checks are green. Never set a story to `done`: the owner decides. (owner, standing rules; `CLAUDE.md` section 6)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Local Postgres from `scripts/cloud-db-setup.sh` only. (owner, standing rule)
- Browser proof comes from CI only. If `parity:report` or the visual-audit specs cannot run in the sandbox, say so; the root opens an early draft pull request so CI runs them and the CI result is the proof. A violation found by a first real axe, e2e or parity run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline. Manual visual checks (320 to 1280 px) stay "NOT done" unless someone really ran them. (owner, 2026-12-23)
- The repository is public: no real captions, post URLs, account or event names or phone numbers in any committed file, PR text or decisions file. Fictional fixtures only. Stage named files only, never a directory. (owner, 2026-12-23; `CLAUDE.md` section 5)
- UI rules: token colours only (no `slate-400` text, no opacity-faded muted text, no white on `emerald-600`); the card link and the favorite button are never nested; text sizes follow the grid card's size classes (`EVENT_CARD_META_TEXT_SIZE_CLASS` and its siblings, owner decision 2026-12-21, `frontend-ui.md`); EN + ID copy in the same change (locale parity test is a ratchet); no new colour pair without `token-contrast.test.ts`. (owner, 2026-12-23)
- No GraphQL schema change is expected (stage, `display_is_dummy` and the display dates are already exposed by Story 11.13). If the card needs a new field, stop and ask the owner: the story escalates to Full. (owner, 2026-12-23)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux run: compare with `mailbox-runner/test-baseline.json`. (owner, 2026-12-23)
- Run `scope:classify` (`packages/visual-audit`) on each file before editing it. Tier 3 or 4: stop and ask the owner. The label is a new state of an existing component. (owner, 2026-12-23)
- Merge `origin/master` (merge, never rebase) into the branch before every push. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. A conflict in `en.json` or `id.json`: keep both sides' keys in file order, then run the locale parity test. (owner, 2026-12-23)
- Out of scope, never touch: Story 12.5a and slice C6c (bar and event page), Stories 12.4a and 12.6 (slice C6, registration sheet and its frames), Stories 11.27, 11.28, 11.29 (slices L8, C9, L9), the detail page (Story 11.25, done: only touch if a test shows it broke), the filter and drawer, any API or database change, `design-artifacts/` prototype files, local slices L1, L2b, L7, L9. (owner, 2026-12-23)
- The Pre-Coding Approval Gate is NOT delegated: the owner answers it. (owner, 2026-12-23)
- After each review round the root asks the owner about open patches and records the answer here. (owner, 2026-12-23)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 11.14: Redesign the grid card (card part only)" including its **Sync 2026-12-23** paragraph (the acceptance criteria are the contract; the superseded ones are not built), "Story 11.13", "Story 11.25"
- `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md`, "Planned: grid card redesign", its Sync note and decision 5 ("Dummy-date label")
- `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`, Accessibility Floor, "Planned: Epic 11 and Epic 12 surfaces" (A-1 to A-10)
- `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/` (approved card prototype, owner choice 2026-12-20; no frame shows a flagged-date state); `prototypes/registration-cta/event-card/grid-card-owner-layout.html` is NOT authoritative for colour or markup (A-8)
- `_bmad-output/project-context.md`, "Planned changes in flight: Epic 11 and Epic 12"; `_bmad-output/project-rules/frontend-ui.md` (neobrutalism tokens, the grid card bullet); `_bmad-output/project-rules/testing.md`
- `.claude/skills/prototype-parity/` and `packages/visual-audit` (`parity:report`, `scope:classify`)
- `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md`, finding G1-1 (the GraphQL fields: already exposed by Story 11.13; `coreEventName` is never exposed)

## Story 11.14 (Redesign the grid card (card part only))

- **What is left** (the rest of the old criteria is built by PR #367 or superseded, epics.md Sync 2026-12-23): the **short dummy-date label by stage** on the grid card, with EN and ID copy and the locale parity ratchet. Never build: date box, TILL tag, footer left or right slot, green performers area. (owner, 2026-12-23)
- **When it shows:** the card's date comes from a flagged row (`display_is_dummy`, stage neither `event` nor `other`, read in `apps/web/src/features/events/mapper.ts`, derived by `packages/domain/src/events/compute-display-flags.ts`) and only while the event has not started; once started the card shows its normal date line. A competition `submission` row keeps its real dates. (owner, 2026-12-23; `EVENT-CARD-DESIGN.md` decision 5)
- **Placement (confirmed by the owner 2026-12-23):** the label replaces the date part of the mono line on the right of the info row ("Daftar s/d 6 Nov • 2,4 km"), cut by CSS like that line today; the status pill and the repeat badge do not change place; the date is not repeated beside it; the label comes before the distance so the ellipsis takes the distance first.
- **Accepted, do not redesign for it:** on narrow phones the distance may be cut (390 px / 175 px card: every label whole; 360 px / 160 px: the longest labels lose 4 to 10 px of the distance; 320 px / 140 px: distance cut after the label). The label itself is never cut at 175 px. (owner, 2026-12-23)
- **Verification** (no prototype frame shows the state, the placement above is the contract): (1) an a11y case (axe, keyboard, screen reader suites; `apps/web/e2e/a11y-baseline.json` stays empty), (2) a browser check in `packages/visual-audit` rendering the flagged state in cards of 140, 160 and 175 px asserting: no horizontal overflow of the card, label complete at 175 px, label before the distance, only the distance cut by the ellipsis, (3) a grid-card parity ledger entry marked as a live-only state (`accepted`, citing this owner decision), never a widened tolerance. (owner, 2026-12-23)
- After each finished visible element, screenshots go to the owner (the label in a 2-column card at 390, 360 and 320 px, light and dark, fictional data). (owner, 2026-12-23)

### Relayed answer 2026-12-23 (owner, popup of the root session `root C4 2026-12-23`)

- Question: Story 11.14: what should the status pill say while the card shows a dummy-date label? (Finding: the pill is computed from the same flagged row, its display date and start time, so it counts down to e.g. the registration closing day and reads as the event date.)
- Answer: Always "Akan datang" / "Upcoming" while the label shows, no countdown. No new copy, no new colour pair.
- Request: askuser-root-1

### Relayed answer 2026-12-23 (owner, popup of the root session `root C4 2026-12-23`)

- Question: Story 11.14: the label shows only while the event has not started; for a flagged card the real event date is unknown, so what counts as "started"?
- Answer: Until the flagged row's last day is over (venue time zone). The label and the "Akan datang" pill stay through the whole last day, e.g. "Daftar s/d 6 Nov" is still shown on 6 Nov; a submission label is shown through the submission window. After that the card shows its normal date line and normal status pill.
- Request: askuser-root-2

### Relayed answer 2026-12-23 (owner, popups of the root session `root C4 2026-12-23`)

- Question: Story 11.14: which English text should the card use for the dummy-date labels, and in which date format?
- Answer: Short wording, date in the card's own English format ("Nov 6"). English: registration "Reg. by Nov 6", announcement "Notice Oct 17", preparation "Pickup Nov 13", submission "Due Nov 12". Indonesian unchanged: "Daftar s/d 6 Nov", "Pengumuman 17 Okt", "Ambil kit 13 Nov", "Submit s/d 12 Nov". This replaces the English strings of `EVENT-CARD-DESIGN.md` decision 5 (including the earlier "Register by"); update that section with the new strings in this story (the card changes through that file, AC 3).
- Request: askuser-root-3 and askuser-root-4

### Gate approval 2026-12-23

- Pre-Coding Approval Gate: approved by the owner on 2026-12-23.

### Relayed answer 2026-12-23 (owner)

- Question: Story 11.14, Task 3.1: `scope:classify` rates `packages/ui/src/features/events/EventListView.tsx` as tier 3 (shared primitive: 6 consumers, exactly at the threshold of 6). Your rule says to stop and ask at tier 3. The planned edit has no visual effect of its own: it adds one derived prop (`dummyDate`, from `getDummyDateLabelParts(displaySchedule)`) in `derivedProps`, plus a test. `EventCard.tsx` and `EventCard.types.ts` are tier 2 and fine. May I make this one edit to `EventListView.tsx`?
- Answer: Yes, edit it (Recommended): only the one derived dummyDate prop and a test in EventListView.tsx, no layout, class or other behaviour change
- Request: d009825d-f018-4d7c-8ff5-14028e2358b7

### Relayed answer 2026-12-23 (delegate: root session, from a recorded source)

- Question: Story 11.14 code review, finding 1 (placement): the date line with the label wraps under the status pill; accept that, or change the layout so it sits to the right of the pill?
- Answer: Accept the wrapped placement. No layout change on the card. The owner's clip measurement was taken on the line in its own row under the pill. Not asked to the owner again.
- Source: _bmad-output/planning-artifacts/epics.md "Story 11.14", Sync 2026-12-23, "Checked on the live card 2026-12-23": "the line sits on its own row under the pill"
- Request: 26b0eac2-fe20-444c-b252-c01045be80c2#1

### Relayed answer 2026-12-23 (owner, popups of the root session `root C4 2026-12-23`)

- Question: Story 11.14 code review, finding 2: the card picks its display row by the UTC day while the label ends by the venue day, so after the venue day ends (east of UTC) the flagged date shows as a plain date until the UTC day ends. Fix in this story or defer?
- Answer: Fix in the card now. The card re-picks the flagged row by the venue day. The server list sort stays on UTC and `selectDisplaySchedule`'s shared rule is not changed, so card and sort may disagree near midnight (accepted).
- Also (tier 3): yes, `packages/ui/src/features/events/EventListView.tsx` may be changed once more for this fix: only the row choice for flagged rows, with tests. No layout or class change.
- Request: 26b0eac2-fe20-444c-b252-c01045be80c2#2

### Relayed answer 2026-12-23 (owner)

- Question: Story 11.14 code review: 9 patch findings are open (the two decisions are settled: wrapped placement accepted; row choice by venue day fixed in this story). The patches are: (1) pill override test is vacuous, (2) fake clock reset into afterEach, (3) real-calendar-day validation in the domain label and formatDummyDay, (4) lastDay before the printed day returns null, (5) KEY_BY_STAGE hasOwn, (6) stronger browser-proof assertions, (7) story ticks made honest, (8) the 'pins to timeline' test made real, (9) venue-day re-pick of the flagged row in EventListView.tsx. How should I handle them?
- Answer: Apply every patch (Recommended): fix all nine now, with tests; no change to selectDisplaySchedule, the backend or any layout/class. Findings stay written in the story file.
- Request: 68f0c0d9-d44e-430b-bfc0-be818b7589dc

### Relayed answer 2026-12-23 (owner, popup of the root session `root C4 2026-12-23`)

- Question: may the root set Story 11.14 to `done` so the pipeline can finish? (Review patches applied, CI green on c644215c; visual-audit specs sandbox only; manual checks not done.)
- Answer: "Set done, finish". The root sets `done` for Story 11.14 only, in the story file and its `sprint-status.yaml` row. This replaces "never set a story to `done`" for this story only. Merging the code pull request stays with the owner.
- Request: askuser-root-done

### Relayed answer 2026-12-23 (owner, popup of the root session `root C4 2026-12-23`)

- Question: Story 11.14: the end-of-slice review 1 left 4 patches and no decisions (venue-day row choice can return no row; crash on an invalid current time; three a11y tests cannot fail on the "Upcoming" pill; stale text in epics.md, EVENT-CARD-DESIGN.md and a ticked parent task). The script's fix round had already started. Keep all four?
- Answer: Keep all four.
- Request: askuser-root-slice1

### Relayed answer 2026-12-23 (owner, popup of the root session `root C4 2026-12-23`)

- Question: the pipeline held the slice review fix round: the Story 12.4a row in `sprint-status.yaml` changed "backlog" to "in-progress" (another session's claim on master, brought in by the root's own master merge). Resume with `--accept-held 12.4a`?
- Answer: "Accept the row". The row stays as on master; this slice did not edit it.
- Request: askuser-root-held-12.4a

### Relayed answer 2026-12-23 (owner, popup of the root session `root C4 2026-12-23`)

- Question: the pipeline stopped with "the fix round changed nothing", because the four patches were already in the root's work-in-progress commit 31a6159f. May the root mark the fix step done in the pipeline's local state file so the second review runs? (Patches in place; domain, ui and web tests pass in the sandbox; CI green on the branch head; browser specs not rerun since the fix.)
- Answer: "Mark done, review 2". The root edits `mailbox/pipeline/s-C4.json` (not committed). If review 2 finds more, there is no third round.
- Request: askuser-root-fix-done

### Relayed answer 2026-12-23 (owner, popup of the root session `root C4 2026-12-23`)

- Question: slice review 2 left 6 patches and the script has no third round (`slice-ledgers/C4-review-2.md`): home page distance row uses the UTC rule; no card test with `lastDay` after `day`; a11y pill checks that cannot fail; story file contradictions; an overpromising code comment; stale sentences in `EVENT-CARD-DESIGN.md`. All source files are tier 1 by `scope:classify`.
- Answer: "Fix all six". A fix child applies them outside the pipeline; the root runs tests, pushes and checks CI. No third review.
- Request: askuser-root-slice2

### Closing record 2026-12-23 (root session, Story 11.14)

- Story 11.14 is `done` (owner). Code pull request #412, not merged; status pull request #404, merged by the script.
- Review rounds: story review (9 patches, applied), slice review 1 (4 patches, applied), slice review 2 (6 patches, applied by a fix child outside the pipeline, not re-reviewed).
- CI is green on 8c5ca8cb. No workflow runs the `visual-audit` browser specs or `parity:report`. Sandbox, same commit: the flagged-state checks at 140, 160 and 175 px pass; the two grid card parity tests fail on 7 icon box differences (the icon font host is blocked).
- Manual visual checks 320 to 1280 px: NOT done.
- Deferred: FIND-261223-53x, FIND-261223-b26, FIND-261223-6wu.
- Parity ledger: `event-card-grid:prototype-parity-mobile-2col-dummy-date:390x300`, three accepted live-only rows, no widened tolerance.

### Owner answer 2026-12-23 (typed in the root session, after the final report)

- Question: should the browser checks that CI never runs (`visual-audit` specs, `parity:report`) get a backlog item?
- Answer: "Accept sandbox runs". The sandbox runs are accepted as the browser proof for Story 11.14; no backlog item. The manual width checks 320 to 1280 px stay NOT done.

### Owner instruction 2026-12-23 (typed in the root session): resolve the conflict, watch PR #412 and merge it

- Instruction: "koreksi conflict lalu awasi PR dan merge".
- This replaces "never merge the code pull request" for PR #412 only. The root resolves the conflict with master, waits for the required checks, and merges. `--merge` of the pipeline is not used.
- Conflict resolved: `backlog.yaml`, both sides' rows kept.

## Story 11.10 (Match new race-pack posts into the main event through the dedup scoring)

### Batch rules of the 2026-12-16 run (Story 11.10 only; they do not apply to Story 11.14)

- Scope is Story 11.10 only (`--slice C4 --stories 11.10`). Story 11.14 is in slice C4 but waits for the owner to approve the updated grid card prototype: do not create, edit, estimate or touch it, in any file (its `sprint-status.yaml` row, its story file, the card code). A change that needs the card is escalated, not done. (owner, 2026-12-16, slice prompt)
- Parallel work: slice C6a (branch `claude/p-12-5`, Story 12.5) runs in the cloud and L6 (Story 12.1b) runs locally. Do not change their `sprint-status.yaml` rows or stories, nor their rows in `epic-11-12-execution-slices.md`. Shared files that can conflict: `sprint-status.yaml`, `epics.md`, `prd.md`, `festgrid-architecture-spine.md`, `packages/domain/src/events/index.ts` (barrel: on a conflict keep BOTH sides' exports), `packages/domain/src/public-api.test.ts`, `docs/badges/domain-coverage.json` (regenerate with `pnpm coverage:badge` only if coverage moves, after merging master). Keep edits to those files minimal; merge `origin/master` before every push. (owner, 2026-12-16, slice prompt)
- Never merge by hand; a merge to master deploys production. The owner merges every pull request. Open the pull request, do not merge it. (owner, 2026-12-16, slice prompt; standing rule from slice C2)
- No production database, no AWS, no writer credential, no real captions, no paid scrape, no Gemini run. (CLAUDE.md, slice rules in `epic-11-12-execution-slices.md`)
- The repository is public: no real post URLs, captions, account or event names, post ids, keys, tokens or database URLs in any committed file or PR text. Fictional fixtures only. Phone numbers are personal data. Stage named files only. (CLAUDE.md section 5)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master: compare against `mailbox-runner/test-baseline.json` or a baseline taken on a clean `origin/master`; do not claim green without it. (slice C4a decisions, carried)
- Cloud setup: `scripts/cloud-db-setup.sh` and `npm install` in `mailbox-runner/` before the first check. Config preset `all-claude-medium`. (owner, 2026-12-16, slice prompt)
- One branch `claude/s-C4`; merge `origin/master` before every push; open a pull request when done; never merge it. If the diff changes the dedup or AI-processor path, say in the PR body that merging deploys production. (owner, 2026-12-16, slice prompt)
- Decisions that are not the root's to make go to the owner; no citable source means ask. (owner, 2026-12-16, slice prompt)

Shared references of that run:

- `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, row C4 and the manifest
- `_bmad-output/planning-artifacts/epics.md`, "Story 11.10: Match new race-pack posts into the main event through the dedup scoring"
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`, "Story 11.10, Story 11.2" (11.10 depends on 11.4 only; a race-pack event merged into its main event joins no Event Group)
- `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md`, "AC-4, 11.3 (new columns) and 11.10 (race-pack matching)"
- `_bmad-output/project-context.md`, "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)"
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: grep for the dedup scoring (AD-30 Rule 7 area), race pack, `coreEventName`, `activityType`; read only those sections
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-30 (dedup scoring, Rule 7), AD-58, AD-60, AD-61 via `scripts/md-outline.py find`
- `_bmad-output/implementation-artifacts/11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet.md` and the Story 11.3 and 11.5 story files, "Dev Agent Record" (where `coreEventName` and `activityType` are written)

### Story decisions of the 2026-12-16 run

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

### Closing record 2026-12-17 (root session)

- Story 11.10 finished; PR #347 opened, not merged (the owner merges; merging deploys production). Slice review 1: patches (6 patches, 2 owner decisions answered, 4 findings deferred as FIND-261217-shl); single-story slice, so no second review and the fix round was not re-reviewed.
- Checks: lint and build passed (pipeline); domain tests passed; backend tests 4 failures, all in `test-baseline.json` (no new failure).
- Not done by the root: the early `in-progress` status pull request (CLAUDE.md section 6), because the pipeline ran without `--push`. Story 11.10 was set `done` by hand on the owner's instruction of 2026-12-17.
- Story 11.14 untouched; rows of slices C6a and L6 untouched. Status cell of row C4 updated: 11.10 done, 11.14 waits for the prototype.
- Usage (`usage-summary.ts`): children 5 sessions, 32.02M tokens, US$10.22; deciders 3 calls, US$0.57; orchestrator about US$10.46 (estimate); all-in about US$21.25; overhead / children by cost 1.08. Lines changed: source 1,203 (code 354, tests 849), docs 646. Lines per US$: children 117.7, all-in 56.6.
