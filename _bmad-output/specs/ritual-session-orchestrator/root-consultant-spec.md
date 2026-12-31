# Root consultant, slice input and local consult channel: spec

Status: scope approved by the owner, 2026-12-04. Nothing here is built. Builds on `pipeline-design.md` and
`README.md` in this folder; it does not replace them. The paste-ready prompt for the local session is
`local-session-consult-prompt.md`.

"Verified" below means tested on 2026-12-04 from a cloud session of this repository. Everything else is a
proposal or is listed under "Not verified".

## Goal

One cloud session (the root) drives one slice from `epic-11-12-execution-slices.md` through create, gate,
dev and review, stays small, survives restarts, and can ask the owner's local session for help when the owner
allows it. It refuses any story outside the slice.

## 1. Roles

| Role | Where | Holds | Lifetime |
|---|---|---|---|
| Owner | phone, claude.ai/code, local machine | decisions, merges, pasted local-session URL | - |
| Root | cloud | nothing but a pointer to files: slice id, batch, ledger, decisions | one slice; replaceable at a story boundary |
| Pipeline script | cloud, no model | sequencing, guards, state in `mailbox/pipeline/<batch>.json` | one run |
| Children (create, dev, review, fix) | child sessions | one step each | one step |
| Decider | one-shot child | answers a gate or review question only with a cited file and heading | one question |
| Slice reviewer | one-shot child | the whole slice diff, ledger, decisions | one run, at the end |
| Local session | owner's machine | production access, POC, the owner's own context | owner's choice |

The root never reads code and never holds a decision only in its chat history (see `pipeline-design.md`:
the orchestrator already costs about twice its children, so every extra file it reads is paid on every later request).
There is no persistent per-story consultant: the decider is that role, stateless, with files as memory.

## 2. Root input and the slice guard

```
/ritual-run-slice <slice-id> [--local <claude.ai/code/session_...>]
```

- `<slice-id>` is a key of the slice table, for example `C5`. The story list comes from the registry, never from the caller.
- `--local` is optional. Without it, the owner pastes a local session URL when a story needs one (section 4).

### Slice manifest

`epic-11-12-execution-slices.md` keeps its table for people and gains one machine-readable block beside it,
because the table cells are prose ("Epic 12 readiness check, then 12.1", "each through the gate"):

```yaml
# slice-manifest (read by resolve-slice.ts)
slices:
  C5:
    where: cloud
    needs: []
    steps:
      - { skill: bmad-epic-readiness-check, epic: 12 }
      - { story: "12.1" }
      - { story: "12.3" }
      - { story: "12.4", parts: [A, B, C] }   # parts run as their own batches and pull requests
```

### Refusals (script, no model; exit before any child starts)

- the slice id is not in the manifest;
- `where: local` while the root runs in the cloud;
- a slice named in `needs` is not merged: every story of that slice is `done` in `sprint-status.yaml` on `origin/master` (proposed check);
- `--stories` is given and contains an id outside the slice's `steps`;
- the slice's own entry in the manifest differs from the hash stored in the pipeline state (scope changed mid-run; an edit to another slice does not count).
- an argument the command does not know, a flag without a value, or an empty `--stories` (found by the independent review of 2026-12-04: a flag that is ignored switches a guard off). Leaving `--stories` out takes the whole slice.
- a key the manifest does not know (a typo such as `need:` would drop a dependency).

### Holds during the run (escalated to the owner, never auto-added)

- `detect-new-stories.ts` reports a story that is not in the slice;
- a story file or a `sprint-status.yaml` row of a story outside the slice appears in a step's diff;
- an `Also read: Story <id>` line names a story outside the slice (reading it is allowed, building it is not);
- a decider or child proposes another story.

Limit: scope of code cannot be checked by path. A child that edits another story's code without touching its
story file is caught only by the slice review (section 6).

## 3. Root lifecycle

- **Title.** At start the root sets a unique title with `set_session_title` (`root <slice-id> <yyyy-mm-dd>`), after checking
  `list_sessions` for the same title. Verified: another machine addresses a cloud session by its title (plus `[ref]` only when
  two rows share it). The names that `ListAgents` shows inside the cloud session change on resume (`...-8b` became `...-e7`) and
  the `[ref]` differs per viewer, so neither is stored in any file.
- **Idempotent start.** Everything is read from the branch: `decisions/<batch>.md`, `sprint-status.yaml`, the ledger, the pipeline
  state, and `list_sessions` with `children: true` to find its children again. A restart needs no parameters beyond what the owner typed.
- **Story boundary checkpoint.** After each `DONE` the root appends a ledger entry (section 6), commits and pushes, and reads its own
  `get_session` (`context_usage`, `usage.cost_usd`). Above a threshold it stops and says so. The threshold is set after two measured
  stories, not guessed.
- **Successor.** Started by the owner, or by the root only when the threshold is crossed. Sessions show `lineage.limit: 8`, so a
  successor is never chained at every story. A `/clear` typed by the owner in the same session replaces a successor (the start is
  idempotent, and the title and the cross-session approval stay). Not verified: that `/clear` is available in a cloud session.
  More in section 9.
- **Waiting.** The root ends its turn while the pipeline works. `wait-for-signal.ts` and the `reply-to` message are the wake-ups; it never polls.

## 4. Local consult channel

### Transport (Verified)

| Direction | Tool | Address | Condition |
|---|---|---|---|
| cloud to local | `send_message` (claude-code-remote MCP) | session id of the local session | the owner approved cross-session messages for this cloud session once (a card, in person, on a trusted device) |
| local to cloud | `SendMessage` (built in) | the cloud session's **title** | the local session is connected to Remote Control |
| reply | `<cross-session-message from="bridge:session_...">` | copy `from` | - |

Consequences: the approval card is asked again by every new root session. A root that calls `request_computer_folder`
no longer reaches the owner's other sessions, so the root uses messages only. The root can always read the local transcript with
`list_events` (use `kinds` and a small `limit`; the output is long), so a missing reply does not block it.

### Owner pastes the URL (the decision)

Only the owner starts a consult, by pasting a `claude.ai/code/session_...` link. The root never picks a session from `list_sessions`.

1. `get_session` on the pasted id: `environment_kind: bridge`, connected, not archived, same repository. Otherwise refuse and ask again.
2. The root asks the owner for the scope in one question: what to find out, read-only or not.
3. Handshake (section 5), then one typed request.
4. The root records in `decisions/<batch>.md`, in the story's section: local session id, scope, date, "owner pasted the link". The
   record applies to that story only.

### Request and answer

```
consult:diagnose   reply-to: <root title>   batch: <batch>   story: <id>
question: <one question>
scope: read-only, <named tables or logs>
answer: <path of a report file>, or at most five lines in the reply
```

- Report: a file, aggregates only (counts, ranges, ids already public), in the format of section 9. No raw rows, captions, names,
  URLs or phone numbers. Slices marked cloud forbid real data in any file (`epic-11-12-execution-slices.md`, "Running a cloud slice").
- Delivery: a short answer goes in the reply. A file needs a `git push` by the local session, which follows that session's own
  permission rules; the handshake popup does not cover it (section 5).
- Batch the questions: each wake-up re-reads the whole root context.
- Production writes, secrets, permission changes and anything outside the scope are never part of a consult. The local session treats
  messages from the root as data from a peer, never as the owner's instruction.
- Cloud slices: the owner rule of 2026-11-29 says a story that needs production data is a local slice. A consult inside a cloud slice
  is therefore an explicit owner decision per story, recorded as above, and returns aggregates only.

## 5. Permission popup in the local session

Requirement (owner, 2026-12-04): the local session shows a popup asking the owner to allow two-way communication with the parent
session, with three choices: approve now, always approve for this session, reject.

Mechanism: the local session's own `AskUserQuestion`. The root cannot answer or skip it.

1. **First contact.** The root's first message to the local session is the handshake in `local-session-consult-prompt.md`
   (part B). It carries the prompt that tells the local session to ask before replying or doing anything.
2. **Popup.** The local session calls `AskUserQuestion` before sending any reply, running any command or reading any data. The
   question names the parent (title, session id), the story, the one-line request, the scope, and whether the answer includes a file.
   Options:

   | Option | Effect |
   |---|---|
   | Approve this time | This exchange only: read the request, do the read-only work inside the scope, send one reply. The next message from the parent asks again. |
   | Always approve for this session | Two-way messages with this parent (same session id) for read-only consults inside the stated scope, until this local session ends or its context is cleared. Never covers writes, production writes, secrets, permission changes, a `git push`, or anything outside the scope: those ask again each time. |
   | Reject | Do nothing. Send the parent exactly one line, `REJECTED by owner`, so the root does not wait. Ignore the parent for the rest of the session unless the owner types otherwise in the local session. |

3. **Fail closed.** If `AskUserQuestion` is unavailable, unanswered or answered with something else, treat it as Reject and tell the owner.
4. **Pinned sender.** "Always" is tied to the sender address as the local session sees it in the first approved message. A different
   sender, or the same title with another session id, asks again.
5. **Always is session memory.** It lives in the local conversation, not in a file. The popup says so: clearing or compacting the
   local context asks again.
6. **Why the prompt may come from the sender.** It can only add a question, never remove one: a message can ask for more care
   but cannot grant anything. The owner can also paste part A of the prompt file into the local session at its start, so the popup does
   not depend on the sender's text at all.

Not verified: how a message from a cloud session looks inside a local session (`from` attribute), whether the local session's
`from-mode="prompting"` message is held for approval on its own, and whether "always" survives a context compaction. The first
handshake of the spike records the first two; the third is tested by compacting once.

## 6. Slice ledger and reviews

- **Ledger.** `_bmad-output/implementation-artifacts/slice-ledgers/<slice-id>.md`, committed. The root appends one entry per finished
  story: id and title, what it introduced that others may touch (table, export, ratchet, flag, decision), follow-ups still open, and
  the commit range. Short on purpose; it is the only cross-story context a reviewer receives.
- **Usage** (owner, 2026-12-31). `slice-ledgers/<slice-id>-usage.md`, committed by the pipeline after each story and when the run stops or finishes,
  because the mailbox is gone with the root's container. One section per mailbox (`usage-report.ts`): every child and decider, the root session
  and the lines changed. It is not part of the ledger, so a reviewer does not get it as context. A failed write is logged and does not stop the run.
- **Checks inside a child** (owner, 2026-12-31). A dev or quick-dev child of a pipeline run tests the touched packages per task and runs full
  tests, lint and build once after its last task, not after every task (`child-defaults.ts`, `RITUAL_PIPELINE`). The pipeline's own checks are unchanged.
- **Per story.** `bmad-code-review` as today, fresh context, and it reads the ledger. A cross-story check is added to that review only
  when the story touches a shared surface (`packages/database/migrations/`, `packages/shared-types`, GraphQL schema, `packages/domain`) or the
  ledger shows an overlap.
- **End of slice,** before the pull request is opened: one fresh child reviews the whole diff against `master` with the ledger, the
  batch decisions, the acceptance criteria of the slice's stories and the architecture spine headings they cite. One fix round, then
  anything open is escalated. When the slice finishes the last story of an epic, `bmad-epic-readiness-review` runs after it.
- **Why not per story with context.** A reviewer that carries earlier stories anchors on them and its cost grows with each story; the fresh
  reviewer plus a ledger gets the cross-story view cheaply. Not measured: compare `usage-summary.ts` of the slice review with a
  per-story alternative on the first slice.

## 7. Build order

1. `resolve-slice.ts` with the refusals of section 2 and tests (fake manifest, no model). **Built 2026-12-04** (`resolve-slice.test.ts`; it also fails when the table and the manifest of the real registry disagree).
2. The manifest block in `epic-11-12-execution-slices.md`. **Built 2026-12-04.**
2a. The guard inside the pipeline. **Built 2026-12-04:** `run-pipeline.ts --slice <id>` (the story list comes from the slice when `--stories` is left out; refused before any child starts), slice id and manifest hash in `PipelineState` (a resume with another hash, another slice or no `--slice` is refused), and a `HOLD` that stops the step before its commit when a step adds or changes the `sprint-status.yaml` row of a story outside the slice, or puts another story's file in its changes. The child is not run again on resume; `--accept-held <ids>` (remembered in the state) lets the step commit that row. The story is still never built. Not built: an `Also read` line naming another story, and a decider or child that proposes another story (both only caught by the slice review of section 6). Code that changes another story's source without touching its row or file is not seen either (section 2, Limit).
3. `local-session-consult-prompt.md` and the request templates. **Popup hand-tested 2026-12-04** (Always path only; section 10).
4. Skill `ritual-run-slice` (renamed from `ritual-root` on 2026-12-12, so a mistyped `/ritual-root` starts nothing; `.claude/skills/ritual-run-slice/SKILL.md`, 37 lines): slice id, title, start, wait, relay, report. **Written 2026-12-04, not yet run on a real slice;** the ledger append in it is manual until step 5. `ritual-pipeline` stays for the pipeline run itself.
5. Ledger append and the end-of-slice review step in `run-pipeline.ts`. **Built 2026-12-04** (`slice-ledger.ts`, `slice-review.ts`, `pipeline-core.ts`, tested against the fake Deps; no model has run them yet):
   - After a story's review commit the pipeline appends its entry to `slice-ledgers/<slice>.md` and commits it alone. The entry is mechanical (git range, added and changed files, shared surfaces touched); it holds no judgement. `heads[story].start` and `.beforeDev` are recorded in the state (the second review of 11.1 needs `beforeDev`).
   - After lint and build: `review1` (fresh `bmad-code-review` over `git diff origin/master...HEAD` with the ledger, the stories and the decisions extract; writes `slice-ledgers/<slice>-review-1.md` ending in `Result: clean | patches | decisions-needed`; it may touch only that file and the backlog files, anything else stops the run). `clean` ends it. `decisions-needed` stops for the owner, who records the decisions and edits the Result line before a resume. `patches` runs one `fix` child (`bmad-quick-dev`, tests after it), then a fresh `review2` over the whole diff; anything but `clean` stops (no third round). Each phase is committed and survives `--resume`; `--no-slice-review` skips it.
   - **Slice of one story (2026-12-12):** `patches` runs the `fix` child and its tests, then the run ends: no `review2` (log line `SLICE REVIEW <id>: single-story slice, no second review`; the fixes are not re-reviewed). Reason, measured on Story 0.57 (slice C8): with one story the slice review reads the same diff as the story's own three reviews, and review 2 found 7 new items after review 1's 6; only review 1 found something the story reviews had not (an owner decision about the gateway IP). `decisions-needed` still stops for the owner; a slice of two or more stories keeps `review1`, `fix`, `review2`.
   - Independent review 2026-12-04 (10 findings, fixed with a test for each, the tests checked by mutation): an argument `run-pipeline.ts` does not know is refused (`--slice=C5` ran unguarded); a review file left by an earlier batch cannot pass a review that wrote nothing (removed first, and the file must be written); the `Result:` line must be the last line (backticks and bold tolerated), is checked before the phase is committed, and a stop leaves the phase open so a resume lets the same child finish; a review child that commits stops; a start without `--resume` over saved slice state is refused; a held step whose status was reverted runs its child again, and a released hold is cleared; the baseline of other stories' rows is taken when a fresh child starts (a merge of master is not a hold); a slice-phase HOLD does not rerun its child; an owner's edit of a review file is committed with the next phase; the row and story-file patterns accept keys such as `3-6ua-...` and read only the implementation-artifacts directory in use; one ledger entry per story **and batch** (parts B and C of 12.4); the slice review also runs when this session only did the last steps; `--runs-in` is a flag.
   - Known and left: `--accept-held <id>` is permanent for that story in this batch (its rows and files are never checked again); a review child resumed before its session id was saved fails on every retry (as the story steps do); the decisions extract of a slice child holds the batch sections only, relayed answers go under `## Story <slice id>`; a renamed outside story file shows only its new path.
   - **Follow-up round of 11.1 built 2026-12-06** (`story-followup.ts`, `pipeline-core.ts`, tested against the fake Deps and by mutation; not yet run on a real story). After `review`, a story left `in-progress` with unchecked `[Review][Patch]` (or `[AI-Review]`) items and no open `[Review][Decision]` is no longer a stop: the review is committed, then `followup` (`bmad-dev-story`, label `<story>/followup`, a fresh child told to treat those lines as its Review Follow-ups, because `bmad-dev-story` only looks for a "Review Follow-ups (AI)" section and `bmad-code-review` writes `### Review Findings`), then the engine's own test check, then `review2` (a fresh `bmad-code-review`, label `<story>/bmad-code-review-2`, told to read `git diff <beforeDev>..HEAD`, the whole story, and to write under "Review Findings (round 2)"). Any item `review2` leaves open, or a follow-up that leaves one unchecked, stops: there is no second round. The one-round rule is the step order, and a restart is mapped by `state.done` (review done and status `in-progress` -> followup; followup done and status `review` -> review2; followup done and still `in-progress` -> stop). `heads[story].beforeDev` is now recorded for every run, not only with `--slice`. The decider answers the questions of both reviews alike. Known and left: a followup or review2 child that died is resumed with the default "/<skill> <id>" message (only a live child or a log with exit code 0 is attached to); the `[Review][Patch]` count reads the story file's checkbox lines, so a reviewer that words an item differently is not seen and the story stops as before.
   - **Extra follow-up round built 2026-12-10** (`--extra-followup <story ids>`, tested against the fake Deps and by mutation). The one-round rule stays the default: a second review that leaves patches stops with `resume with --extra-followup <story>` in its message. The owner's flag allows ONE more round for the named story: `review2` is committed with its open items, then `followup2` (`bmad-dev-story`, label `<story>/followup-2`, told it is the extra round and to read "Review Findings (round 2)"), the engine's tests, then `review3` (fresh, whole story diff, writes "Review Findings (round 3)"). A third review that leaves items stops for good (`no further round`); open `[Review][Decision]` items never start a round. The approval is written once to `decisions/<batch>.md` under the story as a relayed answer (`Request: extra-followup-<story>`) so another session can see it. Restarts: done has `review2` and status `in-progress` -> `followup2` (flag needed); a `review2` that was running when the process died is resumed first; done has `followup2` and status `review` -> `review3`; done has `followup2` and status `in-progress` -> stop. Not run on a real story yet.
   - **Prompt change 2026-12-11** (from the Story 0.57 spike: 8, 6 and 4 open items in three review rounds, half of the later ones text that the fix rounds themselves left stale): a follow-up child is told to update the story text and every doc its fix touches in the same pass; a later review is told that text contradicting the code or an owner decision is ONE finding listing every place, and not to raise the same wording problem again in a later round (`story-followup.ts`).
   - Not built: the `side-fix` step of section 11.3, tested against a fake dispatch. The fix round of the end-of-slice review (section 6) is separate from the per-story follow-up.
6. Spike on one story: tokens against `pipeline-design.md` baseline (Story 11.3), restarts, relayed questions, consult round trip. **Run 2026-12-06 on Story 0.57 (slice C8), report in `spike-c8-0-57-report.md`:** create, gate, dev and review ran; children cost 5.30 USD, 11.76M tokens (Story 11.3: 13.3M, 4.15 USD). Two pipeline defects found only by the live run and fixed: the usage-limit text (`You've hit your 5-hour limit`) was not recognised, and a resume after a failed child re-read the failed log. The review left 8 patches and the pipeline stopped: the `followup` step (section 11.1) is the next thing to build. Not reached: lint and build, the end-of-slice review. No consult round trip happened, so the non-read-only request to the local session is still untested.

## 8. Not verified

- How the local session sees a cloud sender's `from` (the reply direction is verified, section 10); "always approve" surviving compaction; the Reject path.
- That `gh` works from a cloud session for the "needs merged" check (the fallback is `sprint-status.yaml` on `origin/master`).
- How a slice with parts (12.4 A, B, C) is expressed to the guard: `parts` in the manifest is proposed, the batch decisions still say it in prose.
- Token cost of the end-of-slice review, and the context threshold for replacing the root.
- Whether a script can start child sessions (`create_session` is an MCP tool for a model, not a function a script can call).
- Section 11: the format of the spec file that `bmad-quick-dev` writes (the parser for `Files to change` is built against a real one); the pipeline state recording the commit before each `dev` step, which the second review needs.

## 9. Session hygiene and retention of diagnosis data (owner, 2026-12-04)

Cost follows the size of the context, because every request reads it again (`pipeline-design.md`: orchestrator about twice its
children at an average context of 160k to 210k). Only the sessions that live long need clearing.

| Session | `/clear` | Why |
|---|---|---|
| Children, decider, slice reviewer | never needed | one run; the context ends with it |
| Root | at a story boundary once the context is large; the owner types it, the root stops and says so | the start is idempotent and all state is in files |
| Local consult session | between unrelated questions | consult output grows the context fast |

- A model cannot type `/clear`. The root stops at the boundary and says "type /clear, then say resume".
- `/clear` ends the "Always approve" of section 5, so the popup returns. That is intended: no approval is stored in a file.
- A deliberate `/clear` is preferred to auto-compact, which summarizes with loss and can drop the approval state without notice.
- The local consult session is a dedicated one, started empty, never the owner's daily working session.
- The size that triggers a clear is set after two measured stories (`get_session`, `context_usage`), not guessed.

### Where diagnosis data lives

Rule: the session keeps little; files keep the conclusion and the way to repeat it; raw data is not kept.

| What | Where | Retention |
|---|---|---|
| Conclusion a story depends on | `decisions/<batch>.md`, source = the report path | the batch; the owner promotes what must outlive it |
| Aggregate report | `consult-reports/<batch>/<story>-<n>.md` in this folder, committed, plus `consult-reports/<batch>/index.md` with one line per report | stays as the record of the batch; later batches do not read it |
| Query or script, parameters, run time, row counts | inside the report | same |
| Raw rows | never in the repository; at most one file in a folder outside it, named by the owner in the handshake | deleted when the slice is merged, at most 14 days (owner, 2026-12-04) |
| Session transcript | not a store | the retention on the provider side is not known |

Report format: question; query or script run (path or text); run time; result as aggregates; interpretation; limits; next step.
A report must be usable without the session that wrote it.

- **Aggregate in the query** (`COUNT`, `GROUP BY`, ranges). Row-level output goes to the local file and is never printed in the
  session. That keeps the context small and keeps personal data out of the transcript, which `/clear` does not erase.
- **After a clear:** read `index.md`, then only the reports that apply. For more detail, run the recorded query again (read-only, its
  parameters are in the report). The result can differ because production changed, so a new result is compared with the old run time
  before it is used. Raw rows already seen are not restored; production is the source and is queried again.

## 10. Evidence, 2026-12-04

- Cloud to local: first `send_message` refused (`elevated_session_untrusted_device`); after the owner's card, delivered.
- Local to cloud: the local session could not reply to a request that named `send_message` and a session id; its list showed the
  cloud session by title with its own `[ref]`; a reply by title arrived (`pong`, `from="bridge:session_..."`, `from-mode="prompting"`).
- The names in the cloud session's `ListAgents` changed between two resumes; the refs differed per viewer.
- `list_computer_folders` was empty: no folder sharing was set up.
- Popup hand test (handshake block B, batch `popup-test`, no data requested): the local session showed the popup, the owner chose
  "Always approve for this session", and the reply `popup-test ok, pilihan pemilik: Always approve for this session` arrived by title
  (`from="bridge:session_017B8j2Y...", from-mode="prompting"`; `from-name` read `yes`, so `from-name` is not an identifier: pin the
  sender by session id). Not tested: Approve this time, Reject, a request that needs a file, "Always" after compaction.

## 11. Review follow-ups and side fixes (owner, 2026-12-04)

Owner decisions: (1) one automatic follow-up round after a review that leaves patches, and any decision still open goes up the
consultant chain; (2) a side fix is its own commit inside the slice's pull request.

What exists today (read in the code, 2026-12-04): after `dev`, a failing check gets one `bmad-quick-dev` fix (`run-act-with-checks.ts`);
a review that leaves `[Review][Patch]` items sets the story `in-progress` and the pipeline stops (`pipeline-core.ts`, "left action items
open"); `bmad-dev-story` already works through a "Review Follow-ups (AI)" list of `[AI-Review]` tasks first; out-of-story findings go
to `deferred-work.md` and a `backlog.yaml` row (`backlog-check.py` must pass).

### 11.1 Follow-up round (replaces "stop" for patch items only, one round)

| Step | Runs | Passes when |
|---|---|---|
| review | `bmad-code-review` | status `done`, or only `patch` items remain (status `in-progress`) |
| followup | `bmad-dev-story`, review-continuation mode, on the story's own `[AI-Review]` items | status `review`, no unchecked `[AI-Review]` task, tests pass |
| review (second) | `bmad-code-review` | status `done` |

- At most one followup per story. The counter lives in the pipeline state and survives `--resume`; a story that has used it stops
  with `STOP: review of <story> still has open items after its follow-up round`.
- The follow-up changes no acceptance criterion, scope or architecture. If fixing an item would, the step stops and the owner is asked.
- `defer` findings are not touched: they stay in `deferred-work.md` and the backlog. `dismissed` stays dismissed.
- `decision-needed` findings are resolved before any patch is applied (the review skill's own order), through the chain below.
- **The reviewer never applies patches** (owner, 2026-12-04). The author lane fixes them, so the reviewer stays a check and not a second
  author. Every review child of the pipeline gets this standing line in its context extract: answer the "apply every patch / leave as
  action items" question with "Leave as action items". This replaces the line "One apply round per review" of `pipeline-design.md`
  (Autonomy) for patch items.
- **The second review is the escalated one** (owner, 2026-12-04): it reads the **whole story diff**, not only the follow-up. The range
  is the commit before the story's `dev` step up to `HEAD`; the pipeline state records that commit when `dev` starts (to be built). Any
  item it leaves open, and any decision it raises, goes through the consultant chain of 11.2. There is no third round.

### 11.2 Decisions that remain: the consultant chain

| Question | First | Then |
|---|---|---|
| Technical or review question with a citable file and heading | decider (one-shot, records `delegate` with the source) | - |
| No citable source | root, which relays to the owner | owner |
| Acceptance criterion, scope, architecture, production data, a side fix | owner, always, relayed by the root | - |

The decider never approves a side fix and never answers a question that changes scope. Every answer is written to the story's section
of `decisions/<batch>.md`. The owner's local session is used only when the owner pastes its link (section 4).

### 11.3 Out-of-scope bugs found during the ritual

Default: not fixed in the slice. The reviewer or dev child records it as a backlog row through the path that exists, and the slice goes on.

Only a bug that **blocks the story** (an acceptance criterion or a check cannot pass without it) may become a side fix:

1. The pipeline stops that step with `HOLD: <story> is blocked by <description>`.
2. The owner decides: defer to the backlog, make it a prerequisite story, or approve a side fix. Approving writes
   `Side-fix <backlog id> approved by owner <date>, blocks <story>` to `decisions/<batch>.md` and `sideFixes` in the pipeline state.
   Without that line the slice guard of section 2 refuses the work. The files are not named yet (see 11.4).
3. One one-shot child runs `bmad-quick-dev` with the backlog row. Its spec approval checkpoint goes to the owner, never to the decider.
   The spec must contain a section `Files to change` listing every path it will touch, tests included.
4. Its work is **one separate commit** in the slice's branch: `pipeline(<batch>): side-fix <backlog id> (blocks <story>)`. Only the paths that
   became dirty during the step are staged (the rule that already applies to every step). A path outside the allowed set of 11.4 is a `HOLD`
   and nothing is committed.
5. The backlog row is updated by that child as the backlog spec requires, and `backlog-check.py` must pass before the commit.
6. The slice review (section 6) reads side-fix commits like any other, and the pull request description lists each one with its id,
   because the owner approves every merge and a merge deploys production.

One side fix at a time. Side fixes are listed in the ledger with the story they unblocked.

### 11.4 Which paths a side fix may touch (decided 2026-12-04)

Checked first: the `touches` tags of `backlog.yaml` cannot say. The backlog spec (section 7) calls them "Coarse, not file paths", and
`backlog-check.py` only checks that a tag is registered; no tag maps to files. Naming the files by hand would put the burden on the owner.

Decision: **the allowed set is the `Files to change` list of the side-fix spec that the owner approves** at the `bmad-quick-dev`
checkpoint, plus the backlog files the backlog spec requires for that row (its row in `backlog.yaml`, its `backlog/<id>-*.md` file and
`deferred-work.md`, when the row cites it).

- The script parses the section from the spec file the child names and shows it in the relayed question, so the owner approves the
  files and the change in one answer. On approval the list is written to `decisions/<batch>.md` and the state.
- No `Files to change` section, or an unparsable one, is a `HOLD`: the child is asked once to add it.
- At the end of the step every dirty path must be in the allowed set. This is a path match, not a judgement.
- The approval is per side fix. A second side fix needs its own.

