# Decisions for slice C20, part B (batch s-C20-partb)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C20-partb` runs the rest of slice C20 (`epic-11-12-execution-slices.md`), branch `claude/s-C20-partb` from `master` 455282f. Part A is `decisions/s-C20-parta.md`.

## For every story in this batch

- Scope is slice C20. Stories 16.4 and 16.7 are `done`; only **part B of Story 16.5** (the web half) is left. (owner, root session, "Start part B")
- Part A is merged (pull request 506, f364eb4) and its `deploy-infrastructure` job on `master` is green. (root, checked 2026-12-27)
- The data structure conventions come first: every shape and name comes from `scout-shared-contracts.md`. (owner, 2026-12-25, `decisions/s-C19.md`)
- The owner accepted the defaults of section 13 of the shared contracts. (owner, 2026-12-25)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- The root accepts a held row without asking only when that row is identical to `origin/master`. (owner, 2026-12-26, for slice C20)

## Shared references

- `_bmad-output/planning-artifacts/scout-shared-contracts.md`, headings "1. Conventions", "2. What exists and is reused", "11. Who owns which file", "12. Order of merging", "13. Defaults, accepted by the owner (2026-12-25)"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings "AD-70" to "AD-74"
- `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/testing.md`; `_bmad-output/project-rules/frontend-ui.md`

## Story 16.5

- Also read: `scout-shared-contracts.md`, headings "4. Shared types", "7. API", "8. Web", "9. Analytics" and "10. Translations"
- This batch builds part B: Tasks 7 to 12, AC 6 to 10. The story goes to `review` after dev and `done` after review. (story file, "Slice")
- No `-preview` branch: no page mounts the popup yet. (story file, Task 12)
- `feature_interests` gets no database cap and no sweep. (owner, 2026-12-26, `decisions/s-C20-parta.md`)
- The Terms and Privacy documents change **now, in part B**, as the story's Dev Notes "Legal documents" says. The owner was told that no page opens the popup until a later story (16.8 or after), so the switch is not on screen when this merges, and chose to change the documents now anyway. Do not ask about this again. (owner, 2026-12-27, question of the root session)

### HOLD after dev, 2026-12-27 (root, from the recorded owner rule of 2026-12-26)

- Rows 1.5, 1.6, 11.38, 15.7 and 16.3 of `sprint-status.yaml` are accepted: each is identical to `origin/master` (checked by the root) and arrived with the dev step's merge of `master`. Resume with `--accept-held 1.5,1.6,11.38,15.7,16.3`.

### Relayed answer 2026-12-27 (owner)

- Question: Story 16.5 part B review (diff origin/master...HEAD, popup + web wrapper). Decision needed: when the read of myFeatureInterests fails, today the popup shows 'Could not save' before any tap, leaves the switch enabled showing Off (value unknown), and a tap writes a one-item list into the cache. What should happen?
- Answer: Disable + load error text
- Request: 4a66516b-402e-4556-aeb2-316311b55c09#1

### Relayed answer 2026-12-27 (root, from the recorded owner rule of 2026-12-04)

- Question: 10 patch findings are written to the story file (focus lost while saving, dark-theme error colour, 44 px Close, max-height/scroll, opener focus return, sign-out raising the login popup, cancelQueries before setQueryData, stale save after sign-out, a11y lint scope, weak tests). How should I handle them?
- Answer: Leave as action items
- Request: 4a66516b-402e-4556-aeb2-316311b55c09#2
- Source: _bmad-output/specs/ritual-session-orchestrator/root-consultant-spec.md#11.1 Follow-up round (the reviewer never applies patches)

### Story 16.5 after the second review 2026-12-27 (owner)

- Fix every open patch of "Review Findings (round 2)" (5 lines: the four code and test items and the story-text item) in one fix session, with **no further story review**, then mark Story 16.5 `done` in the story file and `sprint-status.yaml`. The end-of-slice review and CI check the result. (owner, question of the root session)

### End-of-slice review 2 of C20 (part B), 2026-12-27 (owner)

- Fix both patches of `slice-ledgers/C20-review-2.md` in one fix session, with **no further review**; then the pipeline finishes part B. (owner, question of the root session)

### Final merge of `origin/master` for part B, 2026-12-27 (owner)

- Resolve by keeping both sides: `backlog.yaml` and `deferred-work.md` keep every new entry; `sprint-status.yaml` takes the later `last_updated`. (owner, question of the root session)


## Run closed, 2026-12-27 (root)
- Pipeline reached DONE: Story 16.5 `done`; slice C20 is complete on the branch. Lint and build pass on the tree merged with `master`. Tests on that merged tree were not run locally.
- Not reviewed: the slice review 2 fixes (2eb2966). The last story fix session (9ab4e69) had no story review but is inside the diff both slice reviews read.
- The usage figures in the closing commit message cover the whole root session: children and deciders include part A (`mailbox/` is shared by both batches). Only the line counts are part B alone.
- Open manual checks: no page mounts the popup yet, so it has not been seen in a browser; its tests are the check.
- For Story 16.8 (first caller): the deferred items in `FIND-261227-ui5`, `FIND-261227-3na` and `FIND-261227-2zz`, among them the privacy retention wording.
- Usage: see the message of the commit that added this section.
