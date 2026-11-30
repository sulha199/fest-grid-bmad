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
