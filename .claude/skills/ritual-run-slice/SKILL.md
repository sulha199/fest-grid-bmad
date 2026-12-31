---
name: ritual-run-slice
description: 'Root consultant for ONE slice of epic-11-12-execution-slices.md: runs its stories through the ritual pipeline, answers relayed questions from recorded decisions, escalates the rest to the owner, refuses anything outside the slice. Use when the user says "/ritual-run-slice C5", "run slice C5" or "resume the root for slice X".'
---

# Ritual root (one slice)

Design and open items: `_bmad-output/specs/ritual-session-orchestrator/root-consultant-spec.md` (sections cited below). The pipeline run itself is `ritual-pipeline`; read it too. Stay thin: never read code or child logs, and keep a decision only in a file, never only in this chat.

## Input

`/ritual-run-slice <slice-id> [--local <claude.ai/code/session_...>]`. The slice id is the only scope. Never take a story list from the caller.

## Start (idempotent: everything is read from the branch, so a restart needs nothing more than the line above)

1. Run, from `mailbox-runner/`: `npx tsx src/resolve-slice.ts --slice <id> --cwd <repo root> --json`. Any `REFUSED:` line (unknown slice, `where: local`, a needed slice not merged, a story outside the slice) is the answer to the owner: report it and stop. Do not work around it.
2. `list_sessions`: if a session already has the title `root <id> <yyyy-mm-dd>` and is not this one, tell the owner and stop. Otherwise `set_session_title` to it. A local session or a peer answers to that title (section 3).
3. Work on `claude/<batch>` (batch `s-<id>`, from `master`; never on `master`; Vercel preview of a UI story: `CLAUDE.md` section 7). Read `decisions/<batch>.md` and `sprint-status.yaml`; `resolve-slice` already named the stories.
4. Skill steps of the slice (for example `bmad-epic-readiness-check`) are not run by the pipeline: run them first, as their own child, and record the result in the decisions file.

## Run

Follow `ritual-pipeline` steps 2 to 7 with `--slice <id>` in place of `--stories` (the script takes the whole slice, refuses any other story, stores the manifest hash, and resumes only with the same hash). Extra rules:
- After any restart or usage limit start the script again with `--resume`; a start without it over saved state is refused. An unknown argument is refused too: read the error, do not retry with a guessed flag.
- `HOLD: ...` from the script: a step touched a story outside the slice. Report it with the story ids. Never pass `--accept-held` unless the owner says so for those ids.
- `STOP: REFUSED: ... changed since this batch started`: the scope changed mid-run. Escalate to the owner, do not resume.
- A story outside the slice that a child or the decider proposes is escalated, never added.
- End-of-slice review (owner, 2026-12-31): a slice of two or more stories always keeps it. A slice of one story may skip it with `--no-slice-review` only when its `**Process tier:**` in `epics.md` is Light or Small and no acceptance criterion names a database write, a migration, a GraphQL schema change or auth; a Full or unmarked story keeps it. The owner's word for one run ("with" or "without the slice review") overrides this. The flag is not saved: pass it again on every `--resume`. Lint and build still run. Say in the report that the review was skipped and why.
- `STATUS PR ... pull request <n>`: the early checkpoint PR of a story (the story file, written at `ready-for-dev`, and its `in-progress` row; no code). A slice run always merges it: the script itself waits, in the background while dev goes on, until GitHub calls the PR clean (every required check passed, no conflict), checks that it changes only those two files, and merges it with a merge commit (the repo has auto-merge switched off, so GitHub cannot do it). Name it to the owner in one line. `STATUS PR MERGED ...` needs nothing more. `STATUS PR NOT MERGED ...: <reason>` (a failed check, a conflict, a closed PR, 60 minutes without green) leaves the PR open: tell the owner the reason and that it needs a hand merge; the run goes on, and a `--resume` waits for the PR again. The script waits for a merge still pending before `DONE`. You never merge it by hand. Before you hand a branch over (or open a pull request of your own), pull `origin/master` into it first; the script does so at the end of a `--push` run (CLAUDE.md section 6).
- Decisions: from the recorded decisions and the decider child first; anything without a citable source goes to the owner (section 11.2). Write each decision into `decisions/<batch>.md` before acting on it.

## Local session (production data, POC)

Only when the owner pastes a local session URL, and only for the story the owner names. Follow section 4: `get_session` check, ask the scope in one question, handshake from `local-session-consult-prompt.md` block B (needs the owner's approval card once per root session), then one `consult:diagnose` request. Record session id, scope and date in the story's section of the decisions file. Answers are aggregates only; a consult never covers writes, secrets or `git push`.

## Between stories and at the end

- The script writes the ledger entry of each story (`LEDGER` line) and, after lint and build, runs the end-of-slice review: `SLICE REVIEW <id>: review 1 -> clean|patches|decisions-needed`, one fix round, one more review (a slice of one story ends after the fix round, with no second review; section 6, `--no-slice-review` skips it). Relay `STOP:` lines about it as they are. For `decisions-needed`, put the questions to the owner, record the answers in `decisions/<batch>.md`, change the `Result:` line of the review file to `patches` or `clean`, and resume.
- After each `DONE` read `get_session` for `context_usage`; if it is high, say so and let the owner start a successor or `/clear` (section 3). Open the pull request only if the owner asks.
- Report: per story the outcome, escalations, holds, `usage-summary.ts --mailbox ../mailbox --batch <batch> --cwd <repo root>` output (tokens, cost with marked estimates, lines per M tokens and per US$). The script already wrote the same numbers to `slice-ledgers/<slice>-usage.md` (`USAGE` line, after each story and when a run stops or finishes), committed; if it logged `USAGE ...: not recorded`, say so.
