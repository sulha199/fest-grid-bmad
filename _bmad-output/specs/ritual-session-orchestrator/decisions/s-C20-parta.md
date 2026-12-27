# Decisions for slice C20, part A (batch s-C20-parta)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C20-parta` runs slice C20 (`epic-11-12-execution-slices.md`, Epic 16 wave 2), branch `claude/s-C20-parta-preview` from `master` 6afd8b4. Root session title `root C20 2026-12-26`.

## For every story in this batch

- Scope is slice C20: **Story 16.4**, **Story 16.5** and **Story 16.7**. (owner, 2026-12-26, root session command)
- Slice C20 ships in two pull requests, API first. Part A (this batch) is Story 16.4, the **API half** of Story 16.5 and all of Story 16.7 (web only, no new API field). Part B is the web half of Story 16.5, started only after the part A pull request is merged and its `deploy-infrastructure` job is green. (`scout-shared-contracts.md` section 12 and slice note "API before web"; split applied by the root)
- The data structure conventions come first: every shape and name comes from `scout-shared-contracts.md`. (owner, 2026-12-25, `decisions/s-C19.md`)
- The owner accepted the defaults of section 13 of the shared contracts. (owner, 2026-12-25)
- Only a place the user picks by hand is stored, never the current position. (owner, 2026-12-25)
- An account is not a part of a Scout filter. (owner, 2026-12-25)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)

## Shared references

- `_bmad-output/planning-artifacts/scout-shared-contracts.md`, headings "1. Conventions", "2. What exists and is reused", "11. Who owns which file", "12. Order of merging", "13. Defaults, accepted by the owner (2026-12-25)"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings "AD-70" to "AD-74"
- `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/testing.md`

## Story 16.4

- Also read: `scout-shared-contracts.md`, headings "4. Shared types", "5. Domain" and "6. Query condition"

### Gate approval 2026-12-26

- Pre-Coding Approval Gate: approved by the owner on 2026-12-26.

### Relayed answer 2026-12-26 (root, from the recorded owner rule of 2026-12-04)

- Question: Code review of Story 16.4 (domain package, range e5fddcc..1cf382b) is complete: 0 decision-needed, 2 patch, 3 deferred (FIND-261226-yux), 9 dismissed. The 2 patches are test-only: (1) `public-api.test.ts` should assert the barrel re-exports all 9 constants, not 2; (2) `scout-list-key.test.ts` needs an equal-is-not-moved case at the 500 m floor. How should I handle them?
- Answer: Leave as action items
- Source: _bmad-output/specs/ritual-session-orchestrator/root-consultant-spec.md#11.1 Follow-up round (the reviewer never applies patches)
- Request: 99a27009-3386-4864-8464-03838ddd29dd

### After the second review 2026-12-26 (owner)

- The root fixes the one text item of "Review Findings (round 2)", marks Story 16.4 `done`, and resumes with Story 16.5. No third review. (owner, 2026-12-26, question of the root session)

## Story 16.5

- Also read: `scout-shared-contracts.md`, headings "3. Database", "4. Shared types", "7. API", "8. Web", "9. Analytics" and "10. Translations"
- This batch builds the API half only: `myFeatureInterests`, `setFeatureInterest` and their store and tests. NOT in this batch: `ComingSoonDialog`, the web wrapper and its analytics events, the `Switch` move, translations and any client call or new `.graphql` document in `apps/web` (the regenerated, committed types file is allowed). They stay unchecked tasks of the story file for part B. (root, applying the split above)
- Status after dev: in-progress
- Status after review: in-progress

### Gate questions 2026-12-26 (owner)

- `feature_interests` gets no database cap and no sweep; an entry is kept until the user switches it off or the account is deleted (choice 9 of the gate, answer to the part of `FIND-261225-b56` about this table). The gate is approved. (owner, 2026-12-26, question of the root session)
- The Terms and Privacy documents change in **part B**, in the same pull request as the switch, not in part A. Part A edits no file under `apps/web/content/legal/`. (owner, 2026-12-26, question of the root session)

### Gate approval 2026-12-26

- Pre-Coding Approval Gate: approved by delegate: decider on 2026-12-26. Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md#Story 16.5

## Story 16.7

- Also read: `scout-shared-contracts.md`, headings "2. What exists and is reused", "4. Shared types", "8. Web" and "10. Translations"

### Story creation question 2026-12-26 (owner)

- The shared hook (address search, point preview, map state) and the `showCurrentLocation` prop stay **inside Story 16.7**, as its acceptance criteria are written; no new Story 16.7a. The hook extraction is the first task, committed on its own, guarded by the existing tests of the two dialogs with no assertion edits. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (owner)

- Question: Story 16.7 as written in epics.md includes extracting one shared hook (address search, preview, map state) from the two existing dialogs `location-form-dialog.tsx` and `set-default-location-dialog.tsx`, plus `map-picker-sheet.tsx`, with both dialogs behaving as before. Gate 2 says that refactor of two shipped dialogs should be its own prerequisite story (for example 16.7a: hook, the two refactored dialogs, and the `showCurrentLocation` prop on `LocationPickerField`), with 16.7 keeping only the new Scout dialog. The epic readiness report already made 16.7 a split off the editor for this same reason (finding G3-3), and slice C20 lists only 16.4, 16.5 and 16.7. What should I do?
- Answer: Keep it in 16.7 (Recommended)
- Request: 753bb8b6-e047-495b-8950-3349a193b590

### Preview quirk of the set-default dialog 2026-12-26 (owner)

- Fix it in a separate step: first extract the hook with the quirk kept (commit 1, pure refactor), then fix the preview of `set-default-location-dialog.tsx` after "Use my current location" in a second commit of Story 16.7, with a test. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (owner)

- Question: Story 16.7 merges the address-search/preview/map code that `location-form-dialog.tsx` and `set-default-location-dialog.tsx` each hold a copy of into one hook, and both dialogs must behave as before. The two copies differ in one place that looks like a bug. In `set-default-location-dialog.tsx` the point preview stays disabled (`isInitializing` is true) until the user confirms a point on the map. After tapping "Use my current location" there, the address field therefore stays on "resolving address..." and never shows the real address (the saved-location form does show it). No existing test pins this. What should the shared hook do?
- Answer: Fix it, in a separate step
- Request: 27807ea2-9017-4ed3-8b43-f072ed16e188

### Gate approval 2026-12-26

- Pre-Coding Approval Gate: approved by delegate: decider on 2026-12-26. Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md#Story 16.7

### Merge of `origin/master` during Story 16.7, 2026-12-26 (owner)

- Resolve as described: `sprint-status.yaml` by the rule "later time, higher status per row"; the Story 16.5 story file keeps our branch's version (master holds only an older checkpoint of it); `backlog.yaml` and `deferred-work.md` keep both sides' additions. Then continue Story 16.7. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (owner)

- Question: Task 1 of Story 16.7 merges origin/master (3e2ba58, PR 491) into claude/s-C20-parta-preview. The merge conflicts in 4 files: sprint-status.yaml (two spots, the rule "later time, higher status" resolves it: it keeps our 16.4 `done`), plus three that no rule covers: 16-5-show-one-coming-soon-popup-and-record-interest.md (7 blocks; our side holds the 16.5 part A dev record, master a different version), backlog.yaml (2 blocks) and deferred-work.md (1 block, both sides add text). CLAUDE.md section 6 says any other conflict stops the run and goes to you. I aborted the merge; the tree is clean. How should I proceed?
- Answer: Resolve all by keeping both
- Request: 96f2ab4a-d7d8-4c90-9ff7-b643e9cab114

### HOLD 2026-12-26: rows of Stories 15.3 and 15.8 (owner)

- Accepted: resume with `--accept-held 15.3,15.8`. Both rows are identical to `origin/master` and arrived with the approved merge; this slice did not edit them. (owner, 2026-12-26, question of the root session)
- For the rest of slice C20 the root also accepts a held row without asking, only when that row is identical to `origin/master`. (owner, 2026-12-26, question of the root session)

### Story 16.7 review decisions 2026-12-26 (owner)

- Radius: keep the stored radius when the user did not touch the slider and kept the same place; the slider still shows the rounded km. (owner, 2026-12-26, question of the root session)
- Arrow keys: arrowing onto "My location now" may select the row but must not ask for the device position; the position is requested only on click, Space or Enter on that row. Update the test that pins the old behaviour. (owner, 2026-12-26, question of the root session)

### Story 16.7 review patches 2026-12-26 (root, from the recorded owner rule of 2026-12-04)

- Leave the patches as action items; the follow-up step fixes them. (`root-consultant-spec.md` section 11.1)

### Relayed answer 2026-12-26 (owner)

- Question: Story 16.7 review, decision 1 of 2 (Scout location dialog, ScoutLocationDialog.tsx): a saved radius is rounded to whole km and clamped to 1-50 km. If the user does not touch the slider, an old radius of 500 m is confirmed as 1000 m, and 80000 m as 50000 m. What should confirm do?
- Answer: Keep stored radius if untouched (Recommended)
- Request: 391645f9-e273-4b2c-8b53-4db6d936f1b2#1

### Relayed answer 2026-12-26 (owner)

- Question: Story 16.7 review, decision 2 of 2 (ScoutLocationDialog.tsx RadioGroup): pressing an arrow key onto the row "My location now" selects it, so merely arrowing past it asks the browser for the device position (prompt, and the position is written to the viewer-location store). A test pins this as 'asks once per choosing, by keyboard'. What should happen?
- Answer: Ask only on activation (Recommended)
- Request: 391645f9-e273-4b2c-8b53-4db6d936f1b2#2

### Relayed answer 2026-12-26 (owner)

- Question: Story 16.7 review: the review wrote 1 decision pair above plus 13 patch findings to the story file (field stuck on 'Resolving address...', 'No addresses found' dropdown on open, '' location id, wrong 'answer is not kept' comment, refetch flicker, white-on-coral close hover, duplicate retry names, dead key mapHint, contracts 8.4, commit-1 not pure, map sheet focus restore, weak tests, overclaimed DoD). How do you want the patches handled?
- Answer: Leave as action items
- Request: 391645f9-e273-4b2c-8b53-4db6d936f1b2#3

### Story 16.7 second review decision 2026-12-26 (owner)

- "My location now" not yet asked for: keep "Use this place" disabled, with a short hint, until the position was requested by click, Space, Enter or retry. A filter that already uses the device position (the dialog opens on that row and the row is not re-chosen) can still be confirmed as it is. This adds one disabled reason to AC 9 and one text key to both locales. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (owner)

- Question: Story 16.7 review round 2, ScoutLocationDialog (packages/ui/src/features/scout/ScoutLocationDialog.tsx). By your round-1 decision, arrowing onto "My location now" selects the row but does not ask the browser for the device position. The device status then stays 'ready', so "Use this place" is enabled. Confirming returns { kind: 'CURRENT_POSITION', radiusMeters } although the position was never requested and no permission prompt was shown. What should the dialog do in that state?
- Answer: Disable until asked (Recommended)
- Request: b2cc1e98-6dd5-4594-a4de-d97763b52984

### Story 16.7 after the second review 2026-12-26 (owner)

- One more follow-up round for the 16 open items of "Review Findings (round 2)", then a third review (`--extra-followup 16.7`). If items remain, the owner is asked again. (owner, 2026-12-26, question of the root session)

### Relayed answer 2026-12-26 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-16.7

### Story 16.7 after the third review 2026-12-26 (owner)

- Fix all 9 open items of "Review Findings (round 3)" in one fix session, with **no further review**, then mark Story 16.7 `done` in the story file and `sprint-status.yaml`. The end-of-slice review and CI check the result. (owner, 2026-12-26, question of the root session)

### End-of-slice review 2 of C20, 2026-12-27 (owner)

- Fix all 4 patches of `slice-ledgers/C20-review-2.md` in one fix session, with **no further review**; then the pipeline finishes part A. (owner, question of the root session)

### Final merge of `origin/master` for part A, 2026-12-27 (owner)

- Resolve by keeping both sides: `backlog.yaml` and `deferred-work.md` keep every new entry; `sprint-status.yaml` takes the later `last_updated`. (owner, question of the root session)


## Run closed, 2026-12-27 (root)
- Pipeline reached DONE: 16.4 done, 16.5 in-progress (web half is part B), 16.7 done.
- Merged tree (4c90d44): lint and build pass; backlog ID check (17) clean. `pnpm test`: 12 of 13 tasks pass; `backend#test` has 22 failures of 4485 in location tests, which log `GEOAPIFY_API_KEY is not configured` (no key in this container), plus one leftover-row ratchet. Not run in CI yet.
- Not reviewed: the last 16.7 fix session (7497eda) and the slice review 2 fixes (93f5690).
- Open manual checks for 16.7: mockup by eye; AC 15 (320 px, 200% zoom, on-screen keyboard).
- Usage: see the message of the commit that added this section.
