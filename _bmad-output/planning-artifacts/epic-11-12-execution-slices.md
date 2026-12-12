# Epic 11 and 12: execution slices (cloud and local)

Backlog `CC-261124-vjh`. Written 2026-11-29. Stories and dependencies: `epics.md`; readiness corrections: `epic-readiness/epic-11-readiness.md` (carry them into each `bmad-create-story`).

## Rule

- **Cloud:** the story can be written and verified with the repository, a local Postgres and the test suites alone.
- **Local:** the story needs production data, AWS, the writer credential, a Gemini replay on real posts, or files that exist only on the owner's machine (owner rule 2026-11-29).

## Order

Each slice is one batch and one pull request. A slice starts only when the slices it names are merged into `master`. Every merge to `master` deploys production, so the owner approves each merge.

**Resliced 2026-12-12** (`sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`, Part D). Done before the reslice: C1 (11.9, 11.19, 0.55), C2 (11.1, 11.3, 11.5, 11.22), C5 (12.1, 12.1a, 12.3, 12.4). The old slices L1 to L5 and C3 to C7 are replaced by the table below.

| Slice | Where | Stories, in order | Needs |
|---|---|---|---|
| C6a Action bar | cloud | 12.5 (finish, draft PR #313), then 12.5a (12.5b done in PR #313) | 12.5a needs L6 (12.1b) |
| L6 Registration backfill | local | 12.1b | nothing |
| L3 Extraction v2 | local | 11.4 | nothing (runs in parallel with C3) |
| C3 Derivations | cloud | 11.13 (two PRs: API, then web) | nothing (runs in parallel with L3) |
| C3b Detail body | cloud | 11.25 | C6a, C3 |
| C4a Tier merge shadow | cloud | 11.23 | L3 |
| L4 Backfill | local | 11.11, then 11.15 | L3, C3 |
| C4 Card and race pack | cloud | 11.14, 11.10 | C3 (11.14), L3 (11.10) |
| L1 Pin repair | local | 11.16 | nothing; owner go-ahead per apply |
| C6 Registration rest | cloud | 12.4a, 12.6, 12.8, 12.10 | C6a; 12.6 needs 12.5a and L3; 0.57 is done (PR #318), so 12.10 is not blocked by it |
| L2 Gate and QR | local | 11.2, then 12.2 | before any new prompt change; memory gate |
| L7 Shadow decision | local | 11.24 | C4a plus a sample of 10 would-merge decisions |
| E13 Event Groups | cloud and local | 13.1 to 13.5 (`epics.md` Epic 13) | L4, duplicate sweep, AD-63, readiness check |

Notes:
- C1, C2 and C5 do not depend on each other. Run them one at a time anyway: they share `sprint-status.yaml` and `epics.md`.
- **Process tiers** (owner P1): every story carries Full, Light or Small in `epics.md`; Light or Small escalates to Full on a database write, a GraphQL schema change or auth.
- **11.14 precondition:** the grid card prototype is updated to the current colour tokens and approved by the owner before `bmad-create-story 11.14`.
- Stories that add a sweep step or a library (11.13, 11.11, 12.8, 12.2) update `docs/infrastructure/` in the same change.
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
