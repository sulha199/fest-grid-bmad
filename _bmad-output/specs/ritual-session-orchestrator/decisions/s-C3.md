# Decisions for slice C3 (Story 11.13)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge by hand; a merge to master deploys production. (owner, 2026-11-30, standing rule from slice C2)
- No production database, no AWS, no writer credential, no Gemini calls on real posts. (owner, 2026-11-30)
- No real captions, names or phone numbers in any file. Stage named files only. (owner, 2026-11-30)

## Shared references

- `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, row C3 and Notes
- `_bmad-output/planning-artifacts/epics.md`, Story 11.13 (absorbs 11.7 and 11.18z)

## Story 11.13 (Derive display flags and the highlight on every write path, expose them, and ratchet them)

- Ships as two pull requests: API first, then web after deploy-infrastructure is green. (slice manifest, C3 note)
- Updates `docs/infrastructure/` in the same change (execution-slices Notes).

### Relayed answer 2026-12-12 (owner)

- Question: Story 11.13, what does `is_main_schedule` mean once `computeDisplayFlags` is its only writer? Today a unique partial index (`idx_schedules_one_main_per_event`, Story 0.36) allows only ONE main row per event, `buildEventInsertValues` forces exactly one, and the UI uses the flag for bold text and the `selectDisplaySchedule` fallback. AD-58 Rule 3 and test (2) say 'several main schedules stay flagged'. `is_display` is the separate flag the display columns read.
- Answer: One derived main row (Recommended). Refinement: the one main row is the counting row with the EARLIEST real start date, ties by schedule id (not nearest to now). All counting rows keep is_display = true. List order and overlap read is_display, never is_main_schedule. Reword AD-58 rule 3 sentence and test (2) to "several flagged (is_display) rows, one main row"; list the rewording in the story docs changes. (owner, delegated to the supervising session, 2026-12-12)
- Request: 17cd9821-a5b9-471b-8505-c753ecc67bc3#1

### Relayed answer 2026-12-12 (owner)

- Question: Story 11.13, the highlight composer needs a prize kind (MONEY, ITEM, SCHOLARSHIP, DOORPRIZE, CERTIFICATE) and a promo kind (PERCENT_OFF, BUY_GET, ...) to rank candidates, as the POC does. But the Story 11.3 columns `events.prizes`, `promos`, `inclusions` are plain `text[]` (your decision 2026-11-30), so the kind is not stored. How does the composer get the kind?
- Answer: Neither option as written: 11.13 does NOT change the columns. events.prizes and events.promos stay text[] in this slice; Story 11.4 migration (local, later) converts them to jsonb with the event_tiers rename. events.inclusions stays text[]. Composer works on typed facts defined in packages/domain: PrizeFact {kind: MONEY|ITEM|SCHOLARSHIP|DOORPRIZE|CERTIFICATE|OTHER, value: string, isTotal?: boolean}; PromoFact {kind: PERCENT_OFF|AMOUNT_OFF|BUY_GET|FREE_ITEM|BUNDLE|CASHBACK|OTHER, value: string, conditions?: string}. 100% unit tested with fixtures building typed facts directly. The reader of a stored row accepts NULL and empty array as none and does not depend on the jsonb shape; until 11.4 ships, the highlight is built from performers and ticket price. Add a test that a NULL prizes and promos row composes without error. No jsonb read in SQL in this slice (later raw SQL must unwrap with #>> '{}' first). Dev Agent Record notes that 11.4 migration also converts prizes and promos to jsonb; do not edit 11.4 block or the spine, the owner sends that docs change. (owner chose jsonb in 11.4, 2026-12-12)
- Request: 17cd9821-a5b9-471b-8505-c753ecc67bc3#2

### Relayed answer 2026-12-12 (owner)

- Question: Story 11.13, the highlight recompute step in the 5-minute sweep rewrites active events whose `highlight_rules_version` is older than the code's. Today every row has a NULL version and no highlight. Does NULL count as 'older'?
- Answer: No, NULL is not older (Recommended). The sweep touches only rows that already have a version; first fill stays in Story 11.11. Add a test: an active event with NULL highlight_rules_version is left unchanged by the sweep. (Story 11.11 ACs, Story 11.7 recompute AC; delegated)
- Request: 17cd9821-a5b9-471b-8505-c753ecc67bc3#3

### Relayed answer 2026-12-12 (owner)

- Question: Story 11.13, C6 rules 3 and 5 overlap for an event with NO event-day row and NO competition submission row, but with a registration row plus another non-counting row (for example registration plus announcement, not a competition). Rule 3 says the registration end is the dummy date; rule 5 (your 2026-11-26 option A) says every non-counting row is flagged and the event leaves the list after its last phase. Which wins?
- Answer: Rule 3 only for competitions (Recommended), with the PRD wording: rule 3 applies to a competition or an open call for participants (PRD FR136 item 3, not a call for tenants/vendors/sponsors, item 7); every other event follows rule 5 (FR136 item 5, test 6). If stored data has no signal identifying an open call for participants, do not invent one: treat it as rule 5 and record open call detection as an open item in decisions/s-C3.md. (delegated)
- Request: 17cd9821-a5b9-471b-8505-c753ecc67bc3#4

### Relayed answer 2026-12-12 (the owner)

- Question: Pre-Coding Approval Gate: change requested
- Answer: Change request (two gate items answered by the owner personally in a popup in the supervising session 6810b4, relayed by that session): (1) Labels: tier list = `Pilihan` (confirmed); programme items = `Program`, NOT `Acara` (the card itself is already an acara). The two constants are `Pilihan` and `Program`; the item reads `Program (<n>): <name>, ...`. Update AC 7, the Dev Notes wording item, the tests and the Open items list to the new word. (2) Index accepted: the partial GiST index on schedules is built non-concurrently inside the normal migration and runs on production when PR 1 merges (basis: migration 0106 built schedule_display_date_idx and a trigram GIN index the same way; no migration has used CREATE INDEX CONCURRENTLY; production size of schedules not measured). Keep the local timing in the Dev Agent Record. This accepts the migration note only; merging PR 1 still needs the owners separate approval at merge time. Record both answers in the story file as: chosen by the owner in a popup, relayed by 6810b4. Then present the gate again.
- Request: gate-11.13-5

### Gate approval 2026-12-12

- Pre-Coding Approval Gate: approved by the owner on 2026-12-12.

### Relayed answer 2026-12-13 (owner)

- Question: Story 11.13, dev of PR 1 (API) is built and verified, but the child left the story `in-progress` because Task 10.2 (draft PR 1) and Task 11 (web, PR 2) wait for the owner; the pipeline stopped with "after dev ... the status is in-progress, expected review". Does the status rule of Story 12.4 part B apply to Story 11.13?
- Answer: Yes. Status rule for Story 11.13 (owner, 2026-12-13): the dev child sets the story file and `sprint-status.yaml` to `review` for PR 1 (API); Task 10.2 and Task 11 (PR 2, web) stay unchecked; no pull request is opened until the owner says so; after the code review both go back to `in-progress` because PR 2 remains; never set `done` before PR 2 is finished and merged. No change to an AC, to scope or to architecture. Precedent: `decisions/p-12-4-partb.md`, "Status rule for Story 12.4" (owner, 2026-12-03). No recorded source says the 12.4 rule covers 11.13, so the supervising session took it to the owner, who chose it in a popup in that session. Both merges (PR 1 and PR 2) stay with the owner. (owner, relayed by 6810b4, 2026-12-13)
- Request: relay-2026-12-13-status-rule
- Applied by the root session (2026-12-13): the first `--resume` after this answer took the finished dev child's result (a child that ended with exit code 0 is reused) and stopped again with "status is in-progress, expected review", so no dev child could apply the rule. The root set the story file `Status:` line and the `sprint-status.yaml` row of Story 11.13 to `review` by hand, added a Change Log line to the story file, and nothing else. This is the state the rule prescribes, not a new decision.

### Relayed answer 2026-12-13 (owner), code review finding D1

- Question: Story 11.13 code review, finding D1. An event with no `is_display` row (vendor-only registration, or every row blocked) makes `Event.isPastEvent` (`NOT EXISTS (... is_display ...)`) return true, and `Event.isExpiredForCurrentUser` reads the same way. The default list hides such events by design, but the detail page, favorites and notifications would call a still-upcoming vendor-only event 'ended'. What should the two flags return?
- Answer: Option 3, fall back to all rows (owner, in a popup and a reply "3" in the supervising session 6810b4, 2026-12-13; no recorded source, the decider found none). Reason of the owner: every event has an end date; "not past" would throw it away so the flag could never become past, and "past" shows an upcoming vendor-only event as ended. Behaviour: (1) an event with an `is_display` row is unchanged (past is computed from the flagged rows only, as AC 14(d)); (2) an event with no `is_display` row computes `isPastEvent` and `isExpiredForCurrentUser` from the dates of ALL its rows, as before Story 11.13: before the last row ends it is not past, after it ends (BUG-096 cutoff and `hidePastEventsAfterDays`, through `past-cutoff-sql.ts`, which stays the single definition) it is past; (3) the default list keeps hiding events with no flagged row (unchanged, its tests stay); (4) add tests for both flags in this case: before, during and after the end date, and the all-rows-blocked case; (5) record the reading of AC 14(d) in the story: the two flags are the complement of the list filter for an event that has a flagged row; an event with no flagged row uses the fallback (owner decision, 2026-12-13). No change to another AC, to scope or to architecture.
- Request: 6f5de4cb-8cf9-4801-ac17-e00294a4f580

### Relayed answer 2026-12-13 (owner), the 13 review patches

- Question: Story 11.13 code review is complete (1 decision resolved as patch D1, 13 patch findings, 9 deferred, about 8 dismissed). How should the 13 patches be handled?
- Answer: Option 2, Apply every patch (owner, in a popup in the supervising session 6810b4, 2026-12-13; no recorded source for Story 11.13, the decider found none; the owner gave the same answer for Stories 12.1a, 12.3, 12.4, 12.4 part B, 0.56 and 11.22, but chose it for 11.13 itself). Fix all 13 now, including patch 1 (D1, fallback to all rows, as in the owner's answer above). The pipeline runs its one automatic follow-up round (dev, then a second review). Patch 9 (test baseline): prove the baseline by running the tests on master and report the result as it is. Patch 2 (UPDATE on `schedules` for the role `dedup_review_apply`): do the grant documentation and the test; if the fix turns out to need a grant migration or a production grant change, do NOT do it, report it separately to the supervising session (the owner decides); no write to the production database. Story status follows the 11.13 status rule above (`review` for PR 1, back to `in-progress` after the review, never `done` before PR 2). Deferred items (`deferred-work.md` and FIND-261213-cai) stay as they are. No pull request is opened and nothing is merged without the owner. No change to an AC, to scope or to architecture.
- Request: d34cc23a-d1d1-446c-8429-5e4eb5b3f2e3

### Owner decisions in the root session, 2026-12-13

- End-of-slice review patch 11 (AC wording): the owner chose "use the new wording" for AC 17 (the new columns need no change in the mappers; `graphql-mappers.ts` names no display column, so it was not edited) and AC 18(d) (the read-only allowlist of Story 11.3 lists `resolvers.ts`; `graphql-mappers.ts` is not on it, a stale entry would fail the test). Text only, no code, no change of scope or architecture. (owner, typed in the root session, 2026-12-13)
- Remaining steps of slice C3 run outside the script (owner, typed in the root session, 2026-12-13): the pipeline stops after the review because the owner's status rule keeps the story `in-progress`. The root appended the ledger entry, ran lint and build, ran the end-of-slice review and its one fix round with the pipeline's own prompts. Pull request 1 (API) is opened and set to merge when its checks are green, at the owner's request ("buka PR dan merge ketika hijau"). The owner-run `GRANT UPDATE ON schedules` for `dedup_review_apply` (docs/infrastructure/3-database.md) is still the owner's to run before the merge deploys.

### Context for the cloud run, 2026-12-12

Combined from the owner's prompt for this cloud session and the run rules of `ritual-run-slice` (owner, 2026-12-12).

- State: Story 11.13 create and the Pre-Coding Approval Gate are done (gate approved by the owner on 2026-12-12, see above). The local run stopped at the dev step with `spawn pnpm ENOENT` (Windows), so the slice continues in this cloud session on `claude/s-C3` (with `origin/master` merged in).
- Run rules: the pipeline is started with `--slice C3 --resume` and without `--merge`. Never merge by hand; opening a pull request only when the owner asks. A start without `--resume` over saved state is refused; after a restart or usage limit start again with `--resume`.
- Delivery: the slice ships as two pull requests, API first, then web after deploy-infrastructure is green (slice manifest, C3 note). Merging either one needs the owner's separate approval at merge time.
- Delegation of answers: the owner delegated the answers to relayed questions of this batch to the supervising session `session_017bH8XCcFVxpNHMtJXvEv9q` (named "Gerbang RC8 dan PR 87", short id 6810b4). Send a question to it with SendMessage; it answers from recorded sources and takes anything without a source to the owner. It never approves a Pre-Coding Approval Gate and never approves a merge: those stay with the owner. A question without a recorded source goes to the owner through the supervising session; every answer is written here before it is acted on. (owner, 2026-12-12)
- Open item: "open call detection" (see the answer to rules 3 and 5 above): stored data has no signal that identifies an open call for participants, so such events follow rule 5 until the owner decides a detection source. Record it in the Dev Agent Record and the story's open items; do not invent a signal.

### Gate approval 2026-12-12

- Pre-Coding Approval Gate: approved by delegate: decider on 2026-12-12. Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C3.md#Gate approval 2026-12-12

### Relayed answer 2026-12-13 (owner), the 4 review patches of PR 2 (web)

- Question: Story 11.13 PR 2 (web) code review is complete (0 decision-needed, 4 patches, 5 deferred in FIND-261213-tww, 10 dismissed). The 4 patches: (1) test fixtures use uppercase stage values with `as never` where the enum is lowercase; (2) `EventListView` uses `||` for the display start date but `??` for the end (the calendar uses `??` for both); (3) add a list test that an all-`event`, all-flagged payload with display dates equal to the real dates renders as before (AD-58 Rule 4); (4) the ratchet header comment still says the web PR 'adds' the two documents. How should they be handled?
- Answer: Apply every patch (owner, typed in the root session, 2026-12-13; the decider found no recorded source for PR 2, the answer of the PR 1 review does not cover it). Fix all 4 now, no per-finding confirmation; the deferred items are not touched; the pipeline runs its one follow-up round (dev, then a second review). No change to an AC, to scope or to architecture.
- Request: 8a47f11b-213d-4997-912b-5431a6449194

### Part 2 (web, PR 2): handoff to a fresh root context, 2026-12-13

Written by the root session before a `/clear` (owner, typed in the root session, 2026-12-13: save the context, clear, then start PR 2). A restarted root reads this section with the rest of the file.

- **State.** PR 1 (API) is merged: PR 322, commit `c2664523`; `Database Migrations` and `Deploy Infrastructure to AWS` are green. Story 11.13 stays `in-progress`. Open: Task 11 (web, PR 2, AC 20, "Part 6" of the story). The owner gave the go on 2026-12-13 ("mulai pekerjaan") after PR 1's deploy was green; that is the condition Task 11 names.
- **Scope of PR 2.** AC 20 only: the web documents request the new fields (`Schedule.stage`, `isDisplay`, `displayStartDate`, `displayEndDate`, `displayIsDummy`; `Event.highlight` and `highlightItems` in the event-detail document only), `apps/web/src/generated/graphql.ts` is regenerated (PR 1 left it out on purpose), `packages/ui` types gain the optional fields, the list and weekly calendar drop `isDisplay === false` rows and bucket by `displayStartDate`, the re-extract preview component shows `highlight`, `highlightItems`, `isDisplay`. No visual redesign, no new component or label. Read before coding: the story's "Part 6", "Task 11", the Dev Notes lines on PR 2, `_bmad-output/project-rules/frontend-ui.md` and `testing.md`, `project-context.md`. Task 10.2 was done another way: PR 1 was opened as ready (not draft) and merged on the owner's request; tick it with that note.
- **Branch and batch.** Work on `claude/s-C3` (fast-forwarded to master `c2664523`, nothing else pushed). Start a NEW batch `s-C3-web` with `--slice C3`; the saved state of batch `s-C3` ended after review and is stale: do not `--resume` it (it reuses the finished review and stops again). The decisions file stays this one (`--decisions` is independent of the batch name).
- **Commands**, from `mailbox-runner/` (the real mailbox is `../mailbox`; pending questions are in `../mailbox/pending`, answers go to `../mailbox/answers`): `npx tsx src/launch-detached.ts --mailbox ../mailbox --label pipeline/s-C3-web -- npx tsx src/run-pipeline.ts --batch s-C3-web --slice C3 --cwd <repo root> --config all-claude-medium --decisions _bmad-output/specs/ritual-session-orchestrator/decisions/s-C3.md --push`, then `npx tsx src/wait-for-signal.ts --mailbox ../mailbox --label pipeline/s-C3-web --max-wait-s 3300` in the background.
- **Rules that still hold.** Never merge by hand, never `EnterWorktree`. Open PR 2 only when the owner asks; merge it only when the owner asks. For PR 1 the owner asked "buka PR dan merge ketika hijau": auto-merge is disabled in this repository (HTTP 422), so the root waited for the required checks (Continuous Integration, End-to-End Tests, Backlog IDs) and merged with `gh api -X PUT repos/sulha199/fest-grid-bmad/pulls/<n>/merge -f merge_method=merge -f sha=<head>`, then ran `watch-deploy.ts`. Questions go to the supervising session `session_017bH8XCcFVxpNHMtJXvEv9q` with `mcp__claude-code-remote__send_message` (SendMessage returns 401; the owner allowed the route once); it never approves a gate or a merge.
- **Status rule for PR 2 (owner, typed in the root session, 2026-12-13, answer "done after review").** The dev child sets the story file and `sprint-status.yaml` to `review` when PR 2 is built (the pipeline needs it). After the code review, with no `[Review][Patch]` or `[Review][Decision]` item open, the story becomes `done`: PR 2 is the last part of Story 11.13. This replaces "never `done` before PR 2" of the 11.13 status rule for PR 2 only; the merge of PR 2 stays the owner's own command, and the pipeline runs to its end (ledger, lint and build, end-of-slice review).
- **Pipeline gap seen on PR 1 (not fixed; backlog row FIND-261213-k3v, "Pipeline stops after dev and after review when a status rule keeps a multi-part story in-progress").** With a status rule that keeps the story `in-progress` after review, `run-pipeline.ts` stops ("review left action items open ... expected done") before the ledger entry, lint and build, and the end-of-slice review, and `--resume` reuses the finished child. The root ran those steps by hand with the pipeline's own functions: `ledgerEntry`/`addLedgerEntry` (`slice-ledger.ts`, range from the saved `heads.start`), `run-check.ts --kind lint` and `--kind build` unfiltered, then `dispatch-ritual.ts` with the prompts of `sliceReviewPrompt` and `sliceFixPrompt` (`slice-review.ts`; skills `bmad-code-review` and `bmad-quick-dev`; labels `C3/review1` and `C3/fix`; a one-story slice ends after the fix round). If the same happens, do the same and commit each phase alone.
- **Owner's to do, still open.** `GRANT UPDATE ON schedules` for `dedup_review_apply` in production (`docs/infrastructure/3-database.md`), not seen done; the documents listed in the story's "Documents that need a change" (AD-58 rule 3 wording and test (2), spine status, PRD markers, Story 11.4 block); the item "open call detection" above.
- **Container notes.** `/mailbox/` (the pipeline's launch logs at the repo root) is excluded locally through `.git/info/exclude`; never stage `mailbox/`. A full `pnpm build` regenerates `apps/web/src/generated/graphql.ts`; that file belongs to PR 2 and is committed there.
