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
| C8 Trusted client IP and per-IP limit | cloud | 0.57 | nothing (Story 12.10 uses it) |
| L5 QR decoding | local | 12.2 | all other Epic 12 stories, L2, memory gate |

Notes:
- C1, C2 and C5 do not depend on each other. Run them one at a time anyway: they share `sprint-status.yaml` and `epics.md`.
- **11.14 precondition:** the grid card prototype is updated to the current colour tokens and approved by the owner before `bmad-create-story 11.14`.
- Stories that add a sweep step or a library (11.7, 11.12, 12.9, 12.2) update `docs/infrastructure/` in the same change.
- 12.4 derives link ids with a keyed hash. Its secret is a CDK-created placeholder like the existing seven (owner decision, 2026-12-02): no local step and nobody creates it by hand first.
- 11.5 and 11.7 port POC rules. The hand-labelled sets are not in the repository, so cloud tests use made-up fixtures. A re-check on the real labels is a local step in L2.

## Slice manifest (read by a program)

The table above is for people. This block is what `mailbox-runner/src/resolve-slice.ts` reads before a root session starts a slice: it
refuses a slice that does not exist, one that runs in the other place, a story outside the slice, and a slice whose `needs` are not
`done` on `origin/master`. Quote every story id (`"11.10"`, not `11.10`: yaml reads the second as 11.1). A test fails when this block and
the table disagree, so change both in the same edit.

```yaml
# slice-manifest
slices:
  C1:
    where: cloud
    needs: []
    steps:
      - { story: "11.9" }
      - { story: "11.19" }
      - { story: "0.55" }
  C2:
    where: cloud
    needs: []
    steps:
      - { story: "11.1" }
      - { story: "11.3" }
      - { story: "11.5" }
      - { story: "11.22" }
  L1:
    where: local
    needs: [C1]
    steps:
      - { story: "11.20" }
      - { story: "11.16" }
      - { story: "11.21" }
  L2:
    where: local
    needs: [C2]
    steps:
      - { story: "11.2" }
  L3:
    where: local
    needs: [L2]
    note: each story goes through the replay gate of Story 11.2
    steps:
      - { story: "11.4" }
      - { story: "11.6" }
      - { story: "11.8" }
  C3:
    where: cloud
    needs: [C1, L3]
    steps:
      - { story: "11.13" }
      - { story: "11.7" }
      - { story: "11.12" }
      - { story: "11.18z" }
  C4:
    where: cloud
    needs: [C3]
    note: the grid card prototype is updated and approved by the owner before bmad-create-story 11.14
    steps:
      - { story: "11.10" }
      - { story: "11.14" }
  L4:
    where: local
    needs: [C4, L1]
    steps:
      - { story: "11.11" }
      - { story: "11.15" }
  C5:
    where: cloud
    needs: []
    note: Story 12.4 runs as three batches and pull requests (parts A, B and C); each batch names its part in its decisions file
    steps:
      - { skill: bmad-epic-readiness-check, epic: 12 }
      - { story: "12.1" }
      - { story: "12.3" }
      - { story: "12.4", parts: [A, B, C] }
  C6:
    where: cloud
    needs: [C5]
    steps:
      - { story: "12.5" }
      - { story: "12.6" }
      - { story: "12.8" }
      - { story: "12.9" }
      - { story: "12.10" }
      - { story: "12.11z" }
  C7:
    where: cloud
    needs: [C6, L3]
    steps:
      - { story: "12.7" }
  C8:
    where: cloud
    needs: []
    note: added 2026-12-05 by the owner as the first run of the root pipeline (spike); 0.57 is a prerequisite of 12.10, the proxy secret is a made-up dev value in the spike
    steps:
      - { story: "0.57" }
  L5:
    where: local
    needs: [C5, C6, C7, L2]
    note: the table says all other Epic 12 stories, L2 and the memory gate; needs lists the slices that cover those stories, and the memory gate is checked by the owner
    steps:
      - { story: "12.2" }
```

## Running a cloud slice

Not yet verified in a cloud session: that `ritual-orchestrator` can start child sessions there, and that `scripts/cloud-db-setup.sh` brings up a database the backend tests pass on. **Run C1 with story 11.9 alone first.**

- The default `ritual-config.json` sends `bmad-dev-story` and `bmad-quick-dev` to cline with Vertex. In the cloud use `--config all-claude-medium` (`claude-sonnet-5-5` for story work and coding, `claude-opus-5-5` for planning skills).
- Run `scripts/cloud-db-setup.sh` before the first check, and `npm install` in `mailbox-runner/`.
- One story in flight at a time: `bmad-create-story`, then `bmad-dev-story`, then `bmad-code-review`.
- Work on one branch per slice, merge `origin/master` before every push, open a pull request, never merge it.
- No production database, no AWS, no writer credential, no real captions or names in files.

Starter prompt for a slice:

> Run the ritual orchestrator for slice C1 of `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`. Read that file, `CLAUDE.md` and `project-context.md` first. For each story run create-story, dev-story and code-review in order, using an all-Claude preset. Ask me when a story needs a decision. Work on branch `claude/slice-c1`, open a pull request when the slice is done, and do not merge it.
