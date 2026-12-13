---
name: ritual-pipeline
description: 'Run stories through create, gate, dev and review with the pipeline script, so this session only writes the decisions file, starts it, relays questions and reports. Use when the user says "/ritual-pipeline 11.4", "run the pipeline for story X", "pipeline this batch" or "resume the pipeline".'
---

# Ritual pipeline

The script `mailbox-runner/src/run-pipeline.ts` (in `_bmad-output/specs/ritual-session-orchestrator/`) sequences the children. This session only starts it, waits and relays. Design: `pipeline-design.md` beside it. One-off dispatches stay with `ritual-orchestrator`.

## Standing delegation (approved by the owner, 2026-12-01)

The owner calling this skill authorizes, for the stories named and nothing else:
- the gate and review questions are answered by the decider child when it cites a file and heading that settle the point; each answer lands in the decisions file as `delegate`;
- commits and pushes on `claude/<batch>`, and, with `--merge`, a pull request with auto-merge when every step finished, no review item is open and every delegated answer is recorded.

Always escalated to the owner, never decided here: a change to an acceptance criterion, scope or architecture; deleting or rewriting production data; a decision with no citable source; a review layer that did not run. A diff touching `packages/database/migrations/`, `apps/infrastructure/`, `.github/workflows/`, auth code, the pipeline's own guards (`.claude/`, `_bmad/`, `_bmad-output/specs/ritual-session-orchestrator/`), or any added or removed line that calls an authentication or role check, is never auto-merged (the script holds it). Never merge by hand, never edit the script's guards, never call `EnterWorktree`. If the permission layer refuses the launch with `--merge`, ask the owner for one line ("merge allowed for <batch>") and retry.

## Steps

1. **Parameters, one question at most:** stories (with titles, from `sprint-status.yaml` and the epics), batch name (default `p-<first story>`), config preset: `all-claude-medium` by default (every ritual runs on it; the script uses it when `--config` is left out). Never pick a haiku preset (`*-low`): haiku cannot run in "auto" permission mode, so every command of the child waits for the owner. Another preset only when the owner names it. Stay on `claude/<batch>` (create it from `master` first; never run on `master`).
2. **Decisions file:** write `decisions/<batch>.md` from `decisions-template.md` with only what the owner already decided here (sections `For every story in this batch`, `Shared references` as path plus heading, `Story <id>`; a story's first line may be `Also read: Story <id>`). Commit and push it.
3. **Setup (cloud):** `npm install` in `mailbox-runner/`. The script runs `scripts/cloud-db-setup.sh` once before the first dev.
4. **Start,** from `mailbox-runner/`: `npx tsx src/launch-detached.ts --mailbox ../mailbox --label pipeline/<batch> -- npx tsx src/run-pipeline.ts --batch <batch> --stories <ids> --cwd <repo root> --config all-claude-medium --decisions _bmad-output/specs/ritual-session-orchestrator/decisions/<batch>.md --push`. With a slice (`ritual-run-slice`), pass `--slice <id>` instead of `--stories`; after a `HOLD:` line, `--accept-held <ids>` only on the owner's word. Add `--merge` only when the owner's call says to merge. Add `--resume` after a restart or usage limit. Tests use `mailbox-runner/test-baseline.json` (failures on a clean `master`) when it exists: only new failures count.
5. **Wait:** run `npx tsx src/wait-for-signal.ts --mailbox ../mailbox --label pipeline/<batch> --max-wait-s 3300` as a **background** Bash command (`run_in_background: true`, `timeout` 3600000). You are woken when it returns, with one turn per signal instead of one per 9.5 minutes (every turn carries the whole context). Act on what it printed, then start it again. A foreground call is capped at about 9.5 minutes (`--max-wait-s 570`); use it only for a short wait. Do not poll, do not read child logs. `[wait-for-signal] gone` comes with a `cause:` line (container restart or crash): start the pipeline again with `--resume`.
6. **On each line:**
   - `QUESTION <id> [label]: ...`: read `../mailbox/pending/<id>.json`, put the question to the owner with its story title, write `../mailbox/answers/<id>.json` (`{"requestId","answers":{<question>:<answer>},"answeredAt"}`; a gate answer is `Approve`, `Stop` or the change text). The script writes the answer back to the decisions file. After a restart the script moves the dead child's old questions to `../mailbox/resolved/` and reuses an answer already given to the same question (`REUSED` line), so a `QUESTION` line is a new question; answer it once.
   - `DELEGATED ...`, `STEP ...`, `CHECK ...`: no reply; one short line to the owner at most. A review that leaves patch items is followed by one automatic follow-up round (`STEP ... review (N patch item(s) left for the follow-up round)`, then `followup`, then `review2`); no reply is needed for it. If `review2` still leaves patches the pipeline stops with `resume with --extra-followup <story>`: put the open items to the owner, and only on their word resume with `--extra-followup <story>` (one more round, then a third review; never add the flag yourself).
   - `STOP: <reason>`: stop and report the reason with the story ID and title. Do not retry or guess.
   - `HOLD: ...`: tell the owner what must be merged by hand.
   - `MERGE: auto-merge enabled`: start `watch-deploy.ts` as in the line printed, wait on it the same way, report `DEPLOY` and `STOP` lines.
   - `DONE`: go to step 7.
7. **Report, briefly:** per story (ID and title) the outcome, the counts of relayed questions, delegated answers, escalations, resumes and stop-hook interruptions, delegated decisions with their sources, the `ANSWERS` list for the owner to promote to a permanent home, and `npx tsx src/usage-summary.ts --mailbox ../mailbox --batch <batch> --cwd <repo root>` (adds lines per M tokens and per US$). Copy the usage output into the closing commit message; `mailbox/` is lost with the container.
