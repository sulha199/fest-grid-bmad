# Epic 11 and 12: execution slices (cloud and local)

Backlog `CC-261124-vjh`. Written 2026-11-29. Stories and dependencies: `epics.md`; readiness corrections: `epic-readiness/epic-11-readiness.md` (carry them into each `bmad-create-story`).

## Rule

- **Cloud:** the story can be written and verified with the repository, a local Postgres and the test suites alone.
- **Local:** the story needs production data, AWS, the writer credential, a Gemini replay on real posts, or files that exist only on the owner's machine (owner rule 2026-11-29).

## Order

Each slice is one batch and one pull request. A slice starts only when the slices it names are merged into `master`. Every merge to `master` deploys production, so the owner approves each merge.

| Slice | Where | Stories, in order | Needs |
|---|---|---|---|
| C1 Stop new wrong pins | cloud | 11.9, 11.19, 0.55 | nothing |
| C2 Foundations | cloud | 11.1, 11.3, 11.5, 11.22 | nothing (11.3 ships a production migration) |
| L1 Pin repair | local | 11.20, 11.16, 11.21 | C1 |
| L2 Replay gate | local | 11.2 | C2 |
| L3 Extraction changes | local | 11.4, 11.6, 11.8 (each through the gate) | L2 |
| C3 Display dates and highlight | cloud | 11.13, 11.7, 11.12, 11.18z | C1, L3 |
| C4 Race pack and card | cloud | 11.10, 11.14 | C3 |
| L4 Backfill | local | 11.11, 11.15 | C4, L1 |
| C5 Registration data and links | cloud | Epic 12 readiness check, then 12.1, 12.3, 12.4 | nothing (independent of Epic 11) |
| C6 Action bar and phones | cloud | 12.5, 12.6, 12.8, 12.9, 12.10, 12.11z | C5 |
| C7 Prices | cloud | 12.7 | C6, L3 |
| L5 QR decoding | local | 12.2 | all other Epic 12 stories, L2, memory gate |

Notes:
- C1, C2 and C5 do not depend on each other. Run them one at a time anyway: they share `sprint-status.yaml` and `epics.md`.
- **11.14 precondition:** the grid card prototype is updated to the current colour tokens and approved by the owner before `bmad-create-story 11.14`.
- Stories that add a sweep step or a library (11.7, 11.12, 12.9, 12.2) update `docs/infrastructure/` in the same change.
- 12.4 derives link ids with a keyed hash. Its secret is a CDK-created placeholder like the existing seven (owner decision, 2026-12-02): no local step and nobody creates it by hand first.
- 11.5 and 11.7 port POC rules. The hand-labelled sets are not in the repository, so cloud tests use made-up fixtures. A re-check on the real labels is a local step in L2.

## Running a cloud slice

Not yet verified in a cloud session: that `ritual-orchestrator` can start child sessions there, and that `scripts/cloud-db-setup.sh` brings up a database the backend tests pass on. **Run C1 with story 11.9 alone first.**

- The default `ritual-config.json` sends `bmad-dev-story` and `bmad-quick-dev` to cline with Vertex. In the cloud use `--config all-claude-medium` (`claude-sonnet-5-5` for story work and coding, `claude-opus-5-5` for planning skills).
- Run `scripts/cloud-db-setup.sh` before the first check, and `npm install` in `mailbox-runner/`.
- One story in flight at a time: `bmad-create-story`, then `bmad-dev-story`, then `bmad-code-review`.
- Work on one branch per slice, merge `origin/master` before every push, open a pull request, never merge it.
- No production database, no AWS, no writer credential, no real captions or names in files.

Starter prompt for a slice:

> Run the ritual orchestrator for slice C1 of `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`. Read that file, `CLAUDE.md` and `project-context.md` first. For each story run create-story, dev-story and code-review in order, using an all-Claude preset. Ask me when a story needs a decision. Work on branch `claude/slice-c1`, open a pull request when the slice is done, and do not merge it.
