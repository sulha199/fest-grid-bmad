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
