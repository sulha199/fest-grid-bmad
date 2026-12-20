# Pipeline runner and decisions file: design

Status: approved by the owner for building, 2026-12-01. Nothing here is built.

## Goal

The supervising LLM session costs about twice its children (Story 11.3: about 25M tokens against 13M;
Story 11.5: 15.8M against 7.6M). Move the sequencing out of the LLM. The LLM then only writes the
decisions file, starts the pipeline, relays questions and reports the result.

Success test: on one story, the orchestrator uses fewer tokens than its children. No saving has been
measured yet.

## Part 1: `mailbox-runner/src/run-pipeline.ts`

Reuses `resolve-targets.ts`, `dispatch-ritual.ts`, `run-act-with-checks.ts`, `verify-story.ts`,
`launch-detached.ts`, `watch-log.ts`, `usage-summary.ts`. It makes no model call itself.

```
tsx src/launch-detached.ts --mailbox ../mailbox --label pipeline/<batch> -- \
  tsx src/run-pipeline.ts --batch <batch> --stories 11.4,11.7 --cwd <root> --config <preset> [--resume] [--push]
```

### Steps per story

| Step | Runs | Passes when |
|---|---|---|
| create | `bmad-create-story` | status `ready-for-dev`, story file exists |
| gate | no child; the script writes a mailbox question | approved. Skipped if the decisions file grants this story's gate |
| dev | `bmad-dev-story` with `--checks test` | status `review`, tests pass |
| review | `bmad-code-review` | status `done` |

- Gate answer "change this": resume the create session with that text, then ask again.
- A gate approval is kept in the pipeline state (`gateApproved`) as well as in the decisions file, so a resume in a new container does not ask again. The decisions file is committed with the gate step even when it was already dirty.
- A decisions file that says "Pre-Coding Approval Gate ... NOT delegated" keeps the decider away from that gate.
- After a restart (`--resume`): the dead child's pending questions go to `resolved/`, and an answer already given to the same question of the same child (same text and options) is written to the new request (`REUSED` line). An answer written to an old gate question that nobody read is used.
- An answer given to a question the dead child never read (it sits in `answers/` when the pipeline restarts) is put into the resumed child's prompt and written to the decisions file; a resumed session does not ask its open question again, so without this the answer would never reach it. A pid in a pid file counts only if that process started before the file was written (pids are handed out again after a restart).
- A resume after more than 55 minutes idle prints a `NOTE`: the prompt cache is cold. The tokens of a run killed without a `result` line are taken from its transcript into `usage.jsonl` (same session id, so a later complete record replaces it).
- A decider's source must be a file git tracks; the extract under `mailbox/context/` (gitignored) names the tracked decisions file to cite.
- The first step is chosen from `sprint-status.yaml`, so a story that is already `ready-for-dev` starts at the gate.
- With `--push`, the first dev step is preceded by the early `in-progress` checkpoint and its pull request (see "Status PRs and master sync").
- One story at a time. Lint and build run once after the last story, and before any merge.

### The script stops, and does not guess, when

- a child exits non-zero, or hits a usage limit (it prints the reset time);
- the status after a step is not the expected one (for review: action items left open);
- a step changed nothing (one automatic resume first);
- a check fails after the one `bmad-quick-dev` fix attempt.

### What wakes the LLM

The pipeline log carries only: a pending mailbox question, one line per finished step, `STOP: <reason>`
and the exit code. Child output stays in the child logs. The script watches `mailbox/pending/` itself.

### State and resume

`mailbox/pipeline/<batch>.json` records story, step and child label. `mailbox/` is gitignored and dies
with a cloud container, so it only serves the same session.

| What happened | How it resumes | What is lost |
|---|---|---|
| Child killed, same session (worker restart) | `--resume` continues that child with `--resume-label` | nothing |
| New session (container gone, or you start over) | check out the batch branch; the step comes from `sprint-status.yaml`, the committed story file and the decisions file | work of the unfinished step |
| Usage limit | the script stops and prints the reset time; say "resume" afterwards | as above |

The second row works only if every finished step is committed **and pushed**. A finished `review` and a
finished `dev` must be distinguishable from the repository alone, which the status values already do.
The gate approval is not a status, so the script writes it into the decisions file.

### Commits

Before each step the script records which paths are already dirty. After it, it stages by name only the
paths that became dirty during the step, and commits. It merges only as described under Autonomy. With `--push` it pushes after
each step, and only a non-`master` branch. In cloud, `--push` is required for resume in a new session.

### Status PRs and master sync

CLAUDE.md section 6 is the rule; this is how the script does it (`status-pr.ts`, `sync-master.ts`, the `claim` and `syncMaster` deps).

| When | What | Where it stops |
|---|---|---|
| After the gate, before the first `dev` of a story (only `--push`) | Reads the row on `origin/master`. If it is `in-progress`, `review` or `done` while this branch still has the story `ready-for-dev`, another session has it: `STOP: REFUSED: master already shows ...`. Otherwise sets the row to `in-progress` (`sprint-status-tool.py set --expect ready-for-dev --no-timestamp`), commits it on its own (`in-progress (early checkpoint)`), pushes, then opens the status PR. | the owner decides; resume after the row on master is `ready-for-dev` again |
| Opening the status PR | A throwaway worktree on a fresh `origin/master`, branch `claude/<batch>-status-<story>-in-progress`: the story file (from the batch commit) and the one row, nothing else. Skipped when master already shows `in-progress` or later (`no PR needed`) or an open PR for the branch exists (`already open`). The script does not wait for the merge before dev. In a slice run (`--slice`) it merges the PR itself once its checks are green, in the background (see below); otherwise it never merges it. | `STOP: the early in-progress checkpoint of ... failed` (push or `gh` error); `--resume` repeats it, idempotently |
| After lint, build and the slice review, before the run ends (only `--push`) | `git fetch origin master`, then merge `origin/master` into the batch branch (no rebase) and push the merge. Not before: a merge earlier in the run would put master's files into the ledger and into the second review's range. In `sprint-status.yaml` a conflict on `last_updated:` and on neighbouring rows is resolved by "later time, higher status per row"; any other conflict aborts the merge. | `STOP: REFUSED: master cannot be merged into ...`; merge by hand, then `--resume` |

- Status order is `backlog < ready-for-dev < in-progress < review < done`. `--no-timestamp` keeps the status PR and the batch commit from disagreeing on `last_updated:`, the line two branches always both change.
- Merge of the status PR (slice runs only, owner's rule of 2026-12-20; `status-pr-merge.ts`, the `mergeWhenGreen` dep): the repo still has "Allow auto-merge" switched off (`ccr/auto_merge` answers 422 "Auto merge is not allowed for this repository", seen 2026-12-20; see "Merge and deployment" below), so the script waits itself. The ruleset `protect-master` asks for the checks `Continuous Integration` and `End-to-End Tests` and no approval, which is what GitHub's `clean` means here. Right after the PR is opened or found the engine starts a background watcher and goes on with dev. The watcher reads the PR every 60 seconds (`STATUS_PR_POLL_MS`) and stops at the first of: GitHub says `clean` (every required check passed, no conflict, not a draft) and the PR changes only the story file and `sprint-status.yaml` (`foreignFiles`): `PUT .../pulls/<n>/merge` with `merge_method=merge` and `sha=<head it checked>`, so a push after the checks is refused; a check run that failed, was cancelled or timed out (named in the reason); a conflict; a closed PR; 60 minutes without green (`STATUS_PR_TIMEOUT_MS`); or three iterations in a row that threw (network, a refused merge call). A PR merged by somebody else counts as merged. The held-path and auth-call rules of `merge.ts` are not used: they guard code, and a story file named `...auth...` is not code. Lines: `STATUS PR MERGED ...`, or `STATUS PR NOT MERGED ...: <reason>; merge it by hand`. A failure never stops the run.
  - Before `DONE` the engine waits for the watchers still running (usually none: dev outlasts the checks); a run that stops does not wait, the process exits, and a `--resume` starts the watcher again for every saved PR number not marked `merged`.
  - No separate `ready-for-dev` PR is opened: the story file written at `ready-for-dev` travels in this one, with the row moved to `in-progress`.
- The in-progress move is also the claim: a second session that starts the same story after the status PR is merged stops at the first check. Before the PR is merged only the open PR shows it. Merge it promptly (a slice run's script does that when the checks are green).
- Not covered: a story whose `ready-for-dev` PR is wanted before the gate (the pipeline stops at the gate with the story file only on the batch branch). Not tried against GitHub: the PR creation, which goes through `gh api`, like `merge.ts`.

## Part 1b: running it in Claude Code on the web

Started from a phone: open a new cloud session on the repository and call the skill. Relayed questions
show up in that session and are answered there.

- Setup, done by the script: `npm install` in `mailbox-runner/`, `scripts/cloud-db-setup.sh` before the first `dev`.
- Branch `claude/<batch>` (cloud sessions push only `claude/*`). All-Claude config only.
- Check timeout: the backend suite alone took about 21 minutes in the sandbox, above the 1200 s default.
- Known sandbox failures: backend tests that also fail on a clean `master` (seen in Story 11.3) must not
  trigger the `bmad-quick-dev` fix. The script runs a baseline once, or checks only the touched packages.
- Waiting: instead of `Monitor` (30 minutes, then re-armed), one blocking `wait-for-signal.ts` call that
  returns on the next signal or after 9.5 minutes (`--max-wait-s`; run it as a background command with up to 55 minutes to cut the orchestrator's turns, each of which carries the whole context). The turn does not end while a child works, so the
  "uncommitted changes" stop hook does not fire. Not yet tried.
- A long wait for an answer can still end in a worker restart; `--resume` covers it.

Not proven until one story has run this way in a cloud session.

## Part 1c: skill

A new small skill, `ritual-pipeline` (target: under 60 lines): write the decisions file, start, wait,
relay, report. `ritual-orchestrator` (158 lines, loaded into the parent and re-read on every request)
stays for one-off dispatches and other skills.

## Token estimate (not measured)

| | Story 11.3 as run | Pipeline, estimate |
|---|---|---|
| Orchestrator | about 25M (118 requests, average context 211k) | 2M to 4M (about 30 to 45 requests, 50k to 90k each) |
| Children | about 13M | about 13M, unchanged |
| Total | about 38M | about 15M to 17M |

The estimate assumes a fresh session, about five relayed questions and no side work. Building the
pipeline costs tokens once and is not included.

## Part 2: decisions file

### Source: one file per batch, committed

`decisions/<batch>.md`, as today, with these sections:

```
## For every story in this batch
## Shared references        <- path + section heading, never a copy of the text
## Story <id>               <- optional first line: "Also read: Story <id>"
```

### Status rule for a multi-part story

A story that ships in several pull requests may carry an owner rule that keeps it `in-progress` until the last part. The
script expects `review` after dev and `done` after review, so it would stop (FIND-261213-k3v). The owner (or the root, from the
owner's answer) writes one line in the story's section of the decisions file, or in the batch section for every story:

```
- Status after review: in-progress
- Status after dev: in-progress
```

Only `in-progress` is read; any other value is ignored and the check stays strict. After a review the status is accepted only
when no `[Review][Patch]` or `[Review][Decision]` item is open (open patches still start the follow-up round, an open decision still
stops). A resume does not repeat the stop, and a story whose last finished step is a review under the rule counts as finished: the
ledger entry, lint, build and the end-of-slice review follow. Without the line the stop message names the line to add.

### Per child: a disposable extract

The script builds `mailbox/context/<label>.md` (gitignored) from: the batch section, the shared
references, this story's section and any section named by "Also read". That file is what `--decisions`
points to. A child no longer reads other stories' decisions (`slice-c2.md` is 15.8 KB today).

### Writing answers back

When a relayed question is answered, the script appends question, answer, date and who answered
(owner, or a named delegate) to that story's section of the source file. Nothing depends on the
orchestrator's chat history.

### Where each kind of information lives

| Information | Home | Lifetime |
|---|---|---|
| Project rule | `project-context.md`, `project-rules/` | permanent |
| Design or scope decision others depend on | epics, architecture spine, story file | permanent |
| Rule or answer for this batch only | batch section | the batch |
| Answer about one story | story section, and the story file | the batch / permanent |
| Per-child extract | `mailbox/context/` | one run |

At the end of a batch the script lists the answers it appended. The owner picks the ones that must
outlive the batch, and those are moved to a permanent home. The batch file stays as a record and later
batches do not read it. A decision needed by a second batch is a sign it should have been promoted.

Precedence: story section over batch section. A conflict with a permanent document is asked, not resolved.

## Build order

1. Fix `run-check.ts`: its timeout leaves the test process tree running.
2. Decisions extract and answer write-back, with tests.
3. `run-pipeline.ts`, tested against a fake dispatch (no model calls).
   Then the decider child, `wait-for-signal.ts`, auto-merge and `watch-deploy.ts`.
4. Update the `ritual-orchestrator` skill and its `.agents/` and `.cline/` copies.
5. Run one real story and compare `usage-summary.ts` with Story 11.3.

## Owner decisions (2026-12-01)

- The pipeline may commit and push its own `claude/*` branch after each step.
- Review that leaves action items: the pipeline stops. No automatic fix round by the script.
- More autonomy wanted: gate and review results are decided from the context files, and only a new
  decision is escalated. A finished story merges automatically.

## Autonomy (approved 2026-12-01)

### Who decides: a one-shot "decider" child, not the parent

For the gate and for review questions the script starts a child with a fresh context. It reads the
story, the decisions extract, the rules, the spine/epics/PRD sections, and the diff and code it needs. It
answers, or escalates to the owner through the parent. The parent stays small and only relays.

- It may answer only when it can cite the source that settles the point (file and heading). No citation
  means escalate. Answer and citation are written to the decisions file as `delegate`.
- It never edits files.
- One apply round per review. Items still open afterwards stop the pipeline. (For patch items this is superseded by `root-consultant-spec.md`, section 11: the review leaves patches as action items and a `followup` step fixes them, one round.)
- Estimate (not measured): 1M to 2M tokens per call, at most two or three calls per story.

**Follow-up prompt: fix the class, keep the story file consistent (added 2026-12-15).** On Story 11.4 three review rounds kept
finding the remainder of earlier fixes: a text cut (round 1) left lone surrogates reaching the database (rounds 2 and 3); a
one-file fix (round 1) left the same pattern in another file (round 2); patches without tests (round 1) were flagged for it
(round 2); and "the story file contradicts the code or an owner decision" appeared as a patch in all three rounds. A review costs
about US$5 whatever its patch count, so `followupPrompt` (rounds 1 and 2) now tells the child to search the story diff for the same
cause before editing, to add a test that fails without each fix, and to reconcile the story file; `devPrompt` adds the reconcile
line to `dev`. Review prompts, rounds and the one-automatic-round rule are unchanged. Not measured yet: rounds needed and patches
per round per severity on the next three stories.

Why not let the parent read code: every file it reads is re-read on all its later requests, which
brings back the cost this design removes. Smaller risks: it becomes a second author instead of a
check, and it may start fixing code outside the dev and review steps.

### Merge and deployment, no model involved

`master` has the ruleset `protect-master`: pull request required, and the checks
`Continuous Integration` and `End-to-End Tests` required, no approvals. The repository setting
"Allow auto-merge" is off (2026-12-01).

- The owner allows turning that setting on when the merge part is built. With it on, the script runs `gh pr merge --auto --merge`; GitHub merges when the checks
  pass, even if the cloud session is gone.
- Merge only if: every step finished, no open review item, every delegated answer recorded.
- Held for the owner: the diff touches `packages/database/migrations/`,
  `apps/infrastructure/`, `.github/workflows/`, or auth code. Path rule, no judgement.
- `watch-deploy.ts` (polls `gh run view`) reports the `db-migrate` and deploy jobs of the merge commit.
  On failure it stops and tells the owner. No automatic rollback: migrations are forward-only.
- Not verified: that `gh pr merge` and `gh run view` work from a cloud session.

### Delegation without retyping

The standing delegation is written into the committed `ritual-pipeline` skill (or a policy file it
reads), approved once by the owner. The owner's own call of the skill starts it, for example
`/ritual-pipeline 11.4`. Not verified: that the permission layer of a cloud session accepts a merge on
that basis. If it does not, one typed line per session is needed.

### Always escalated

A decision with no citable source, a change to an AC, scope or architecture, deleting or rewriting
production data, and any review layer that did not run or did not read its rules.

## Token baseline and how to measure

Total tokens = input + cache_write + cache_read + output, from `usage-summary.ts`. The raw lines are in
the `DONE:` commit messages on `master`.

| Story (before the pipeline) | Children | Orchestrator | Orchestrator ÷ children |
|---|---|---|---|
| 11.3 "Add stage, display flag, display dates, fact, highlight, core-name and tier columns" (`403aa01c`) | 13.3M, $4.15 | 25.0M, 118 requests, average context 211k | 1.9 |
| 11.5 "Port title rule v2 with its three fixes to the domain package", with its review follow-up (`1ab7dc43`) | 7.6M, $2.85 | 15.8M, 97 requests, average context 162k | 2.1 |
| 11.1 "Add a prompt seam to the extraction request builder" (`34702a77`) | 22.7M, $6.82 | not measured | - |

### Cost and output: lines per token and per US$

`usage-summary.ts --mailbox ../mailbox --batch <name> --cwd <repo root>` also reads the batch's commits (`git log --first-parent --no-merges`
from the HEAD saved when its first story started, or `--since <sha>`; `--per-commit` lists them) and prints lines changed
(added + deleted) with their ratios to the tokens and the cost: **lines per M tokens**, **lines per US$** and US$ per 1,000 lines,
for the children alone and all-in (children, deciders, orchestrator). Paths are sorted into four kinds (`commit-lines.ts`):
the headline counts **code + tests**; docs (`_bmad-output/`, `docs/`, markdown) and generated files (Drizzle snapshots, lockfiles,
build output) are shown and not counted, because on Story 11.13 5,781 of 9,576 lines were an automatic snapshot.

Costs that the SDK did not report are estimated and marked as estimates: a run with tokens and cost 0 (killed by a restart, or
errored) is priced at the batch's own US$ per token, and so is the orchestrator, whose transcript holds tokens only.
`overhead / children by cost` is printed next to the token ratio. Lines are not quality: read the ratio together with the review
rounds a story needed, and compare like with like (code with code).

The 11.1 commit prints a total of $10.43: it counts resumed sessions twice; $6.82 is right.

Rules for a comparison:

- Compare the ratio, not absolute figures: stories differ in size.
- **Overhead = orchestrator + every decider child.** Children = create, dev, review and fix children only.
  Target: overhead ÷ children below 1.
- Run the trial in a fresh session that does nothing else: the orchestrator figure covers the whole session.
- Report relayed questions, delegated answers, escalations, resumes and stop-hook interruptions with it.
- Children figures are a lower bound when a killed child was resumed.
- Review children now read the area rule files (about 8% more in one test), and the 11.3 orchestrator
  figure also includes the writing of a measurement report.
