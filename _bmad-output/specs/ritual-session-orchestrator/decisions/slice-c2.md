# Decisions for slice C2 (Story 11.1)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

## For every story in this batch

- Never merge; the owner approves every merge (a merge to master deploys production). (owner, 2026-11-30)
- Production behaviour of extraction must not change in 11.1. (owner, 2026-11-30)
- No production database, no AWS, no writer credential, no Gemini calls on real posts. (owner, 2026-11-30)
- No real captions, names or phone numbers in any file. Stage named files only. (owner, 2026-11-30)

## Story 11.1 (Add a prompt seam to the extraction request builder)

- A variant is passed as an option on the builder: `variant?` on BuildGeminiExtractionRequestOptions, a plain object {id, buildSystemInstruction, buildResponseSchema, maxOutputTokens?}; the production variant is one exported constant and the default. (owner, 2026-11-30)
- A variant supplies its own response validation (its own AJV schema); the gate scores each arm with that arm's validator. (owner, 2026-11-30)
- The schema-size check measures and reports (measureGeminiSchemaComplexity, delta against production, flag "size not proven by a live call"), never fails; a test pins only the production figure. No ceiling is invented. (owner, 2026-11-30)
- Design decisions D4 to D7 of the story file are approved as written. (owner, 2026-11-30)
- Addition to AC 9: `.github/workflows/extraction-accuracy-eval.yml` is changed in this story. Add `apps/backend/src/lib/ai-processor/*extraction-variant*.ts` to its `paths` list, and add a ratchet test that fails when a file holding the production prompt or schema is not covered by that workflow's `paths` list (with a negative control). Without it, a prompt change in a later story does not trigger the eval. (owner, 2026-11-30)
- Pre-Coding Approval Gate: approved by the owner in the orchestrator session on 2026-11-30, with the addition above and D4 to D7 as written.

## Story 11.5 (Port title rule v2 with its three fixes to the domain package)

Answered by the owner in the orchestrator session on 2026-11-30 (the owner confirmed drafted answers from their local session as their own). Not a Pre-Coding Approval Gate approval: the gate is still to be asked.

- Input: `classifyStage({title, startDate, endDate})`. The date fields are required but nullable. "One date" means startDate exists and endDate is null or the same day. Fix 1 applies only to ticket-sale wording (presale, early bird, ticket sale, "penjualan tiket"); a one-date competition registration stays registration. (owner, 2026-11-30)
- "collection": remove it from the preparation word list, but "race collection", "kit collection", "jersey collection", "bib collection", race pack, rpc and "pengambilan" stay preparation. Decide from the title only, not from the event types. (owner, 2026-11-30)
- Fix 3: a title that has an announcement word AND one of presentasi/presentation, "penyerahan hadiah", "pembagian hadiah", awarding, awards, penganugerahan is event. An announcement word alone stays announcement. (owner, 2026-11-30)
- Stage type: a `ScheduleStage` union of all six values (event, registration, submission, announcement, preparation, other) in packages/shared-types, to be reused by Story 11.3. (owner, 2026-11-30)
- Pre-Coding Approval Gate: approved by the owner in the orchestrator session on 2026-11-30, with two changes below. Scope (10 ACs), architecture, testing plan and choices M1 to M7 are approved as written in the story file. (owner, 2026-11-30)
- Change to fix 2 (changes D2): the pickup phrases that stay preparation are `\b(race|kit|jersey|bib(\s+number)?|ticket|tiket|wristband)[\s-]+collection\b` (ticket, tiket, wristband and "bib number" added). Add fixtures "Wristband Collection", "Ticket Collection" and "Bib Number Collection" (all preparation). (owner, 2026-11-30)
- Change to fix 3 (changes D3): the bare word "awards" is removed from the companion list and replaced by `awards? (night|ceremony)`. "awarding" and "penganugerahan" stay. So "Pengumuman Pemenang XYZ Awards" and "Awards Announcement" stay `announcement`; "Announcement & Awards Night" and "Awards Ceremony Announcement" are `event`. The story file's AC 6, D3, the rule table, the fixture table (the "Awards Announcement" row is now announcement) and the Dev Notes must be updated to match before coding. (owner, 2026-11-30)
- Code review of 11.5: the owner chose to apply the patch: add a leading `\b` before `presentasi|presentation` in the fix 3 companion regex (so "representation" / "representasi" do not count; "presentations" still does, M7), with one negative test, then run the domain tests, tsc and lint, and set the story to done. (owner, 2026-11-30)

## Story 11.5, after the external review of PR #285 (owner decisions, 2026-11-30)

- DECISION 1 (changes fix 1, D1 and AC 4): `classifyStage(row)` stays per row with the same input, and no longer applies fix 1: a ticket-sale row stays `registration`. A new pure function in the same file, `classifyEventStages(rows)`, takes all rows of ONE event and returns the stages in the same order: classify each row with `classifyStage`; then, only if NO row of the event came out `event`, turn into `event` every `registration` row that has ticket-sale wording, no registration-process word and one date (the existing conditions, unchanged). Exported from the events index. Do not move this into `computeDisplayFlags` (a flagged `registration` row is a dummy date under AD-58 and would label a real event day as a registration deadline). Reason: on 4 of 10 affected production events the same event has a later event-day row. (owner, 2026-11-30)
- Tests for decision 1: sole ticket row with one date -> event; ticket row plus a later event row -> stays registration; ticket row plus only preparation/announcement rows -> event; two ticket rows and no event row -> both event; range or no date -> registration; ticket row with a registration word -> registration; empty input; order preserved. (owner, 2026-11-30)
- DECISION 2 (changes fix 2): add `\bcollection\s+schedule\b` to the preparation list (a race-pack pickup row the port missed). Invented fixture titles only; "Summer Collection Launch" and "Collection Day" stay `event`. (owner, 2026-11-30)
- Bookkeeping: append the 5 `[Review][Defer]` findings to `implementation-artifacts/deferred-work.md` under "## Deferred from: code review (<date>)" naming the story file, add the `backlog.yaml` row(s) that cite that section (step 4 of bmad-code-review; ids from `scripts/backlog-new-id.py`; run `scripts/backlog-check.py`, check 14 and `--only 17`); adjust the deferred text that mentions fix 1. Correct the story's hand-off text: the private sample does have dates; the owner's local re-check is done before this change (v2 254/260, port without dates 252/260). (owner, 2026-11-30)
- Planning text, wording only, no other edits, no correct-course run: epics.md Story 11.5 fix (1) (event day only when the event has no other `event` row); Story 11.11 (stage the rows per event with `classifyEventStages`, not row by row; a row that already has stage `event` from another source also blocks the promotion); Story 11.13 (rule 6 is resolved when the stage is written; `computeDisplayFlags` does not promote rows; open: an `event` row added later, by merge or correction, does not undo an earlier promotion); PRD FR136 rule (6) and any AD-58 line that states the rule; the Story 11.5 file (AC 4, rule table, fixtures, Dev Notes). Record as an OPEN QUESTION, not decided: with several ticket rows and no event row, all become `event` and the nearest date is shown. (owner, 2026-11-30)
- Checks and finish: domain tests (100% coverage on classify-stage.ts), tsc, lint; no full three-layer review. The repo is public: no real titles, event names or captions anywhere. Commit named files only, push to claude/slice-c2 (merge origin/master first), reply to the two inline review comments with the commit hash, update the PR body, do not merge and do not mark the PR ready. (owner, 2026-11-30)

## Story 11.3 (Add stage, display flag, display dates, fact, highlight, core-name and tier columns)

Owner instructions of 2026-11-30, given when the batch was started. They are not a Pre-Coding Approval Gate approval: the gate is still to be asked.

- Stop after 11.3: run bmad-create-story, then the Pre-Coding Approval Gate (ask the owner), then bmad-dev-story, then bmad-code-review. (owner, 2026-11-30)
- packages/database uses drizzle-orm 0.30.10, which has no generated-column builder: the three display columns and the partial index are hand-written SQL. Do not upgrade drizzle without asking the owner. (owner, 2026-11-30)
- Reuse the `ScheduleStage` type that Story 11.5 added to packages/shared-types; do not declare a second one. (owner, 2026-11-30)
- AC-4 of this story is the GIN trigram index on events.core_event_name, like idx_events_event_name_trgm (migration 0065). The DATE_WINDOW_DAYS half of AC-4 belongs to Story 11.10. (owner, 2026-11-30)
- Out of scope: GraphQL fields (readiness G1-1 gives them to 11.13, 11.7 and 12.7), moving readers to the display columns (11.13), writing stage (11.4), computeDisplayFlags (11.13), the backfill (11.11), the highlight composer (11.7), the price-tier domain schema (11.8). (owner, 2026-11-30)
- This story ships a production migration. Run it on the local database only: no production database, no AWS, no writer credential. (owner, 2026-11-30)
- Edit what the story needs: its code and tests, the story file, sprint-status.yaml, the bookkeeping files the review workflow names, epics.md where the story says so, and the AD-58 Status line of the architecture spine (Task 6b of the story). Do not edit the project-wide guidance and rules documents of the repository (the files that tell agents how to work in it): if one of them needs a change, say so in the story's hand-off text instead. (owner, 2026-11-30; corrected 2026-11-30, the first wording was wider than the owner's)
- NOT decided, ask the owner at the Pre-Coding Approval Gate, with your recommendation for each: (a) the SQL type, nullability and default of prizes, promos, inclusions, is_free, highlight_rules_version, core_event_name and activity_type, and whether stage and stage_source are a Postgres enum or text (planning fixes only highlight: text with no length limit, and price_tiers: jsonb); (b) how the Drizzle schema represents the generated columns so that no write path can send them; (c) which fixtures the generated-column test covers: a row with stage `event` (display dates equal the real dates) and a flagged row with stage `registration` (start = end of the window, dummy), or only one of them. (owner, 2026-11-30)

### Story 11.3: owner answers to questions (a), (b) and (c), 2026-11-30

Answers to the questions bmad-create-story relayed. They are not the Pre-Coding Approval Gate approval: the gate is still to be asked once the story file exists.

- (a) part 1: `schedules.stage` and `schedules.stage_source` are `text` with a CHECK on the closed list, typed in code by the existing `ScheduleStage` and a new `ScheduleStageSource`; a test pins the CHECK list to the types. (owner, 2026-11-30)
- (a) part 2: the new `events` columns are nullable with no default: `text[]` for prizes, promos and inclusions; `boolean` is_free (NULL = the post did not say); `integer` highlight_rules_version; `text` core_event_name and activity_type (not a Postgres enum); `jsonb` price_tiers; `text` highlight. (owner, 2026-11-30)
- (b) Option A: the three display columns are declared as plain columns on `schedules` in schema.ts. The story includes the source-scan ratchet that fails when a write path names them, and schema.ts carries a comment that the three columns are GENERATED by the hand-edited migration, so nobody "fixes" the SQL from the declaration. (owner, 2026-11-30)
- (c) Both fixtures. Fixture 1 is a registration window (by title and dates, default stage) run through Query.events, as the epic's AC says. Fixture 2 sets `stage` by UPDATE in test setup and proves registration (with and without an end date), submission, announcement, preparation and other; it also asserts that a row with is_display = false has display_start_date and display_end_date NULL and display_is_dummy false. (owner, 2026-11-30)

### Story 11.3: gate round 1 (owner, 2026-11-30). The gate is NOT approved yet.

- Pre-Coding Approval Gate for 11.3: not approved. Do not start bmad-dev-story until the owner reviews the story file from the repository and approves it in a second round. (owner, 2026-11-30)
- Stage carry-over owner: Story 11.4 (merge-events.ts, mergeSchedules in set-event-primary-post.ts, the correction path; never overwrite a moderator-set stage; with a merge test). One line was added to Story 11.4's AC in epics.md. (owner, 2026-11-30)
- Production migration notes accepted as written (full `schedules` rewrite under a lock, not CONCURRENTLY, single migration). (owner, 2026-11-30)

### Story 11.3: gate round 2 (owner, 2026-11-30)

- Pre-Coding Approval Gate for 11.3: approved by the owner in the orchestrator session on 2026-11-30, with three changes below. Scope (10 ACs), architecture and testing plan are approved as written in the story file. (owner, 2026-11-30)
- Change 1: the production lock statement was wrong for `events`. `ALTER TABLE events ADD COLUMN` takes ACCESS EXCLUSIVE on `events`, and the migrator runs the whole migration in one transaction, so the lock is held until commit, including the `schedules` rewrite. Reads and writes of BOTH `events` and `schedules` wait for the whole migration. Dev Notes, the hand-off and the PR text say so. The single migration is still accepted. (owner, 2026-11-30)
- Change 2: the display-column ratchet (AC 6, Task 4.2) fails only for a file that writes `schedules` and names a display column; read-only files go in an explicit allowlist, empty today, with a comment that 11.13 adds its reader files there. (owner, 2026-11-30)
- Change 3: the AD-58 Status line of the architecture spine is updated in this story, as 11.5 did (Task 6b). (owner, 2026-11-30)

### Story 11.3: code review answers (owner, 2026-11-30)

- Finding 1 (ratchet gaps): do NOT widen the detector to every write shape. It is a second guard: Postgres refuses any write to a generated column, and with the allowlist empty the name check already fails any scanned file that names one. Do two cheap fixes, each with a negative control: also scan .mts/.cts/.js/.mjs/.cjs, and skip only packages/database/migrations instead of every folder named migrations (keep skipping node_modules, dist and generated). State the limit in the test header and in AC 6 / Task 4.2 of the story: the write check only sees insert(schedules)/update(schedules) with the column named inside .values()/.set(). One line was added to Story 11.13's AC in epics.md (resolvers.ts both reads and writes schedules, so allowlisting it leaves its writes covered only by that limited check and by Postgres). (owner, 2026-11-30)
- Finding 2 (global counts): patch now, without a created_at cutoff or an id snapshot: delete the two whole-table count assertions (the "changed" count on schedules and the "nonNull" count on events) and keep the assertions on the suite's own rows and on information_schema. They are not evidence for existing rows: CI migrates first and seeds afterwards, so no row there predates 0106. AC 1 and AC 4 for existing rows rest on the column definitions the suite already checks (NOT NULL with a default; nullable with no default), which Postgres applies to existing rows. Rename the two subtests to match, say this in the story file, and add no deferred-work entry or backlog row. (owner, 2026-11-30)
