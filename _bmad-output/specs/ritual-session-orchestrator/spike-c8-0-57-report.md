# Spike report: slice C8 (Story 0.57) through the root pipeline

Date: 2026-12-06. Branch of the run: `claude/spike-c8-0-57` (local, never pushed; holds the story code and the pipeline commits). This report is on `claude/bold-knuth-y9wy55`.

## What ran

`run-pipeline.ts --slice C8` (batch `spike-c8-0-57`, config `all-claude-medium`, no `--push`) on Story 0.57 "Pass a trusted client IP to the API and add a per-IP fixed-window rate limit".

| Step | Result |
|---|---|
| slice guard (`resolve-slice`, manifest hash) | passed, no `HOLD` |
| create (`bmad-create-story`) | done; 331-line story file, 1 relayed question (key of the IP hash) |
| Pre-Coding Approval Gate | relayed to the owner, approved (not delegated) |
| dev (`bmad-dev-story`) | done; commit `5e3f91b` plus the pipeline commit `17129d6` |
| review (`bmad-code-review`) | done: 0 open decisions, 8 patches, 1 deferred (`FIND-261206-5pp`), 19 dismissed; 1 relayed question (2 parts) |
| follow-up of the 8 patches | **not built**: the pipeline stopped with `STOP: review ... left action items open (status in-progress, expected done)` |
| lint and build, end-of-slice review | **not reached** |

The owner chose to end the spike here. The 8 patches are open on the spike branch, which was left as is (the story is not "done" and its code is not fit to merge).

## Measurements (`usage-summary.ts`)

| Item | Cost (USD) | Notes |
|---|---|---|
| create | 2.72 | cache write 462k, cache read 3.65M, output 49k; one cold-cache resume after 1506 min idle |
| dev | 1.81 | cache read 6.18M, output 52k |
| review | 0.77 | cache read 1.03M, output 6k; one cold-cache resume after 170 min idle |
| children total | **5.30** | 3 sessions, 11.76M tokens (Story 11.3 as run: 13.3M tokens, $4.15, for create+gate+dev+review) |
| deciders | 0.35 | 2 calls, 0.31M tokens (`decider-review-question-*`) |
| orchestrator | n/a | see below |

The orchestrator line of `usage-summary.ts` (69.36M tokens, ratio 5.90) is the **whole** root session, which also built and reviewed the guard, ledger and slice-review code and ran the earlier 12.8 attempt. It cannot be compared with the 1.9 ratio of Story 11.3 and says nothing about the cost of driving one slice. A fair figure needs a run in a fresh root session; this spike does not give one.

Child cost is in line with the baseline (the create step is the most expensive, as before). The two decider calls cost 0.35 USD, 6.6% of the children.

## Operations

- The pipeline was launched 6 times (5 archived logs plus the final one): 3 ended by the 5-hour usage limit (the first was misread as "exited 1", see finding 1), 2 killed by container restarts (after the gate approval and after the review answer), the last by the review stop.
- Relayed to the owner: 3 requests (1 create question, the gate, 1 two-part review question). Decided by the deciders without the owner: 1 (`DELEGATED`, the patch items). Escalated to the owner by the decider: the review question, because no recorded decision covered it.
- Consult with the owner's local session: **none**. No step needed anything created on the owner's machine (the owner steps of 0.57 are for after the real merge), so the non-read-only request with its popup was **not tested** by this run. It stays in spec section 8.
- Cold-cache resumes: 2 (see the notes above). Each rewrites the whole context; long idle waits for the owner are the cost driver, not the model.

## Findings

1. **Usage-limit text was not recognised.** Real message: "You've hit your 5-hour limit · resets ...". The stop said "exited 1". Fixed (`cd40401`, `findUsageLimit`).
2. **A resume after a failed child re-read the failed log.** `finishedLog` accepted any exit code, so a resume after a usage limit attached to the failed run and failed again. Fixed (`be08e15`, `exitedLog` / `finishedLog`, test added).
3. **The follow-up step is the missing piece.** A normal review of a real story found 8 patches, so "stop on action items" ends nearly every story. Building `followup` (spec 11.1) is the next work; it needs a real `bmad-quick-dev` spec file for the `Files to change` parser.
4. **The review and the decider worked as designed.** The reviewer found two real spec problems (a client-controlled `x-forwarded-for` fallback; one Vercel secret for two stages) that the story's own gate had missed; both went to the owner, who chose the recommended options.
5. **Build artefact in the worktree.** `apps/web/tsconfig.tsbuildinfo` is modified by the pipeline's build and is never committed; harmless, but it makes the stop hook report "uncommitted changes" for the whole run.
6. `ritual-root` SKILL step 1 lacked `--cwd <repo root>` (`resolve-slice` failed with ENOENT from `mailbox-runner/`). Fixed with this report.

## What this spike does not show

Lint and build in the pipeline on a real diff; the end-of-slice review and its ledger entry on a real slice; the follow-up round; the consult round trip and the popup for a write; a merge. The slice guard, hold and resume paths were exercised only by the happy path plus restarts.

## Open owner questions (from earlier)

Refuse a slice whose stories are all already `done`? Should `note` be part of the slice hash? Should 12.1a and 12.4a be added to the registry?

## Addendum 2026-12-06: the follow-up round on the same story

After the report above, `followup` and `review2` were built (spec section 7, step 5) and the spike branch was resumed.

| Step | Result |
|---|---|
| followup (`bmad-dev-story`, label `0.57/followup`) | all 8 round-1 patches fixed and ticked; the child committed its own work (`96b1ab6`), so the pipeline had nothing left to commit; tests passed; cost 0.87 USD |
| review2 (`bmad-code-review`, label `0.57/bmad-code-review-2`) | confirmed the 8 fixes, then left **6 new patch items**; cost 0.15 USD (plus one decider call, 0.18) |
| result | `STOP: review of Story 0.57 ... still has open items after its follow-up round`: the one-round rule worked as designed; no third round ran |

Totals now: 5 child sessions, 15.58M tokens, **6.98 USD** (the first report: 5.30 USD); deciders: 3 calls, 0.53 USD.

Findings of the run:

1. **The round works mechanically.** The restart paths were exercised twice (a worker restart and a relaunch with the first review already committed); the state mapping sent the story to `followup`, not back to dev.
2. **A resume over a review whose work was committed by hand reads "changed nothing".** Here the cause was a manual commit of the review's output on the spike branch; the state was fixed by hand (`review` added to `done`). Not a pipeline defect, but a resume after someone else committed the child's work needs that step.
3. **The follow-up child commits its own work** (as the dev child does). The pipeline commit then says "nothing to commit"; harmless.
4. **A second review keeps finding things.** Its 6 items include one the owner decided (an unset web secret: log in the web route), one that is a consequence of a round-1 patch (the owner's own choice to drop `x-forwarded-for` left the story text stale), and four that are new (header trimming, header validation, a Vercel-only guard, test gaps). With one round, a story with a wide review ends here for the owner more often than not; whether to allow a second follow-up for round-2 patches that touch no acceptance criterion is the owner's call.
5. **Cost of the round:** about 1.2 USD for the follow-up, the second review and its decider, on top of 5.30 USD for the first pass: 24% more for this story.

Still open: lint and build, the end-of-slice review and its ledger entry (not reached), the consult round trip.

## Addendum 2, 2026-12-11: the extra round (`--extra-followup`) and the third review

The owner approved one extra round for Story 0.57 (flag `--extra-followup 0.57`). It ran `followup-2` and `bmad-code-review-3`.

| Round | Review | Open patch items | Child cost (USD) |
|---|---|---|---|
| 1 | `bmad-code-review` | 8 | 1.43 (+0.87 follow-up) |
| 2 | `bmad-code-review-2` | 6 | 0.15 (+1.27 follow-up-2) |
| 3 | `bmad-code-review-3` | 4 | 2.33 |

Result: `STOP: review ... still has open items after its extra follow-up round; there is no further round, the owner decides`. The story stays `review`, not `done`; the four open items are in its "Review Findings (round 3)".

Totals: 7 child sessions, 25.50M tokens, **10.57 USD**; deciders 3 calls, 0.53 USD. For comparison, Story 11.3 as run (create, gate, dev, review): 13.3M tokens, 4.15 USD.

Findings:

1. **The review rounds do not converge on their own.** 8, 6, then 4 items; every round re-checked the earlier fixes and found them fixed, and still found new items. Of the four in round 3, one is a real defect (a new handler test leaves a row in `alert_email_rate_limits`, which fails the backend row-count ratchet), one is a validation mismatch (an IPv6 zone id), and two are text drift: the story and the walkthrough still contradict code and the owner's own answers after each fix round. Text drift is created by the fix rounds themselves. A follow-up child should be told to update the story text and the docs it touches in the same pass, and a reviewer to raise text that contradicts the code only once per story.
2. **The third review is the most expensive child after create** (2.33 USD, 4.2M cache-read tokens): it reads the whole story diff each time.
3. **Engine defect found and fixed:** a child that commits its own work (dev, follow-up) moves HEAD; if the test check then failed, the resume compared the new HEAD with itself and read "changed nothing". The step's starting HEAD is now saved in the state (`current.headBefore`), with a test and a mutation check.
4. **The test baseline needed two hand-added entries.** Two backend scraper tests fail when the shared database holds no never-scraped profile (they ignore the 1 h margin of `resolveScrapeDueCutoff`); the same code is on master. They are listed with a note in `test-baseline.json` and the bug is backlog row `FIND-261211-f4o`.
5. **Operational slips of this session (mine, no harm done):** the pipeline was launched while a merge into the spike branch was still conflicted (git refused the commit, the pipeline stopped itself); the branch was switched once while the pipeline ran (tree was clean, switched back). The rule: never merge into or check out another branch on the tree of a running pipeline; use a scratch `git worktree` for work-branch commits.
6. **Still not reached on a real story:** lint and build in the pipeline, the ledger entry, the end-of-slice review (they run after the story is `done`), and the consult round trip with the owner's local session.

Recommendation for the next run: keep one automatic round plus the owner-approved extra round; add the "same pass" instruction above; and exercise lint/build and the slice review either by finishing Story 0.57 by hand (four small items, `bmad-quick-dev`) or on a smaller story.
