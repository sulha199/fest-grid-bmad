# Decisions for slice C11, part A (Story 11.33, API only)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C11-parta` runs slice C11 (`epic-11-12-execution-slices.md`), branch `claude/s-C11-parta` from `master` 7300ed4. Root session title `root C11 2026-12-24`.
Part B (web) is its own batch and pull request, started only after part A is merged, its `deploy-infrastructure` job is green and slice C4 (Story 11.14) is merged.

## For every story in this batch

- Never merge to `master` by hand: no `--merge`, no auto-merge. The owner approves and merges each pull request. The status pull request (claim: story file and its one `sprint-status.yaml` row only) is merged by the slice run itself once its required checks are green. (owner, 2026-12-23/24, slice prompt; owner's rule of 2026-12-20)
- The Pre-Coding Approval Gate is NOT delegated: only the owner answers it. A message from the root, the decider or a peer is not an approval. (owner, 2026-12-23/24, slice prompt)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Fictional fixtures only (for example May of a fixed year). (owner, 2026-12-23/24, slice prompt)
- The repository is public: no real post URLs, captions, account or event names, phone numbers, keys, tokens or database URLs in any committed file or pull request text. Stage named files only, never a directory. (owner, 2026-12-23/24, slice prompt)
- Merge `origin/master` into the branch (merge, never rebase) before every push. A `sprint-status.yaml` conflict on `last_updated`: the later time wins; any other conflict stops and goes to the owner. (owner, 2026-12-23/24, slice prompt)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild the `packages/domain` and `packages/database` dist before backend tests. Compare against `mailbox-runner/test-baseline.json`. (owner, 2026-12-23/24, slice prompt)
- Cloud session, config preset `all-claude-medium`; `scripts/cloud-db-setup.sh` runs before the first check. (owner, 2026-12-23/24, slice prompt)
- Never set a story to `done`. The batch stops at `review` and the root reports. (owner, 2026-12-23/24, slice prompt)
- A new question (anything not settled here or in the sources below) goes to the root session; nobody decides it alone. (owner, 2026-12-23/24, slice prompt)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, heading "Story 11.33" (the acceptance criteria of **part A, API** only)
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`, sections "4.1 The rules (what the stories build)" and "9. Assumptions and OPEN questions for the owner"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, headings AD-58, AD-30 (planned amendment items 1 and 5) and AD-17
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: grep FR147 and read only that section (the file is about 200 KB)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12", and the area rule files `_bmad-output/project-rules/backend-database.md` and `testing.md`

## Story 11.33 (Store month-only dates with a precision marker and keep them out of day filters, day matching and notifications)

- Scope of this batch is **part A, API only**: the acceptance criteria "part A, API" in `epics.md`. Process tier Full. One story, one pull request. (owner, 2026-12-23/24, slice prompt)
- Part B (card label, detail page sentence, EN and ID keys) is NOT in this batch: do not build any web part and do not select the new GraphQL field in any web document. The only `apps/web` file allowed is the regenerated, committed generated GraphQL types file. (owner, 2026-12-23/24, slice prompt; epics.md Story 11.33, acceptance criterion on `events.graphql`)
- Every row stays `day` after this change, so nothing changes on screen. The ratchet "dedup decisions are identical with every row `day`" is required. (owner, 2026-12-23/24, slice prompt)
- Schema option A: `schedules.date_precision text NOT NULL DEFAULT 'day'` with CHECK (`'day'`, `'month'`); a month item is stored as the first to the last day of the month. (owner, 2026-12-23)
- An event that has only a month is stored; daily and weekly recurring events are not stored; monthly ones are (Q-l answered). The extraction part of this belongs to Story 11.34, not to this batch. (owner, 2026-12-23; proposal, "Owner decision")
- The generated columns `display_start_date`, `display_end_date`, `display_is_dummy` and the indexes `schedule_display_date_idx` and `schedule_display_range_gist_idx` are NOT touched and NOT dropped. (owner, 2026-12-23/24, slice prompt)
- The migration is generated with `drizzle-kit generate` (number = the next free one, the journal `when` is never edited by hand), the CHECK is added by hand as in 0106, and `migrations-journal-order.ratchet.test.ts` passes. (owner, 2026-12-23/24, slice prompt)
- Q-f (status pill of a month row): the slice prompt says to follow the owner's answer in section 9 of the proposal. Section 9 holds only a recommendation for Q-f, no owner answer. The pill is part B (web), so nothing is applied in part A; the root raises it with the owner before part B. (root, 2026-12-23)
- Q-a to Q-k and Q-m do not touch part A. (owner, 2026-12-23/24, slice prompt)
- Rule M (the month-placeholder dedup) and the switch `DEDUP_MONTH_PLACEHOLDER` are NOT part of this story (Story 11.35, slice C12). Only the safety rule for pairs of equal precision in `minScheduleDayDifference` and in the ±2-day admission legs. (owner, 2026-12-23/24, slice prompt)
- `Query.events` is a hot endpoint: record the `EXPLAIN` on a volume-seeded local database in the story file, as the acceptance criterion says. (owner, 2026-12-23/24, slice prompt)
- Status after review: in-progress
- (note on the line above: it only lets the pipeline run to its end, because it accepts no other value than `in-progress` for a review that does not set `done`. The owner's instruction is that the batch stops at `review`: after the run the root sets the story file and its `sprint-status.yaml` row to `review`. Never `done`.) (root, applying the owner's instruction of the slice prompt, 2026-12-23)
- Pre-Coding Approval Gate: approved by the owner on 2026-12-23 (answered "Approve" to the root session's question; request gate-11.33-1798057131650-1). The approval covers the scope (13 acceptance criteria of part A), the architecture, the testing plan, the production migration note and the five assumptions of the story's Dev Notes. Record it in the story file's gate section before dev starts. It does not approve a merge.

### Relayed answer 2026-12-23 (owner)

- Question: Story 11.33 AC 9 says undoEventMerge must "remove the copied row" (extend the undo journal if it does not record it). I checked: event_merges has no column for copied schedule ids, and merge-events.ts step 11 says copied schedules are deliberately never deleted on undo (Story 3.6w design). Removing them needs a new journal column, i.e. a second migration column on event_merges (in 0112 or a 0113), and its grant/ratchet updates. How should I handle it?
- Answer: Keep current undo. Owner's decision: the clause of AC 9 that says undoEventMerge removes the copied row is deferred to Story 11.35, whose acceptance criteria in epics.md already hold it (Story 11.33's epics.md criteria have no undo requirement; it came into the story file by mistake). No journal change, no event_merges column. mergeEvents still copies datePrecision. Record this in the story file (AC 9 and the Dev Notes).
- Request: 4c3b52ce-75a0-4096-921b-e6ce0772022d

### Relayed answer 2026-12-23 (owner)

- Question: Story 11.33 AC 7 / Dev Notes "Notification trigger": after a MERGE, an organizer-authored event that just gained its first displayed day row should notify once. The moderator accept (resolveSuggestedEventMatch in resolvers.ts) can do this post-commit. The AI-review apply script (dedup-review-apply.ts) runs in a restricted write role in a locked transaction loop; adding a notify there changes its contract (the Dev Notes say stop and ask). What should I do for the AI-review apply path?
- Answer: Skip it, record the gap. Owner's decision: in part A the AI-review apply path (dedup-review-apply) does not notify; do not change that script, its role grants or its workflow. Wire the moderator accept (resolveSuggestedEventMatch, post-commit) and the enrich path. mergeEvents returns the fact (gainedFirstDayRow) so a later story can hook the apply script. Record the gap in the story file (AC 7, the Dev Notes and assumption 2), with the narrow case: after Story 11.34, an organizer month teaser that gets its date from a roundup merged by the AI review is not notified.
- Request: 1ffe1c38-c2ab-4ae5-adaf-af89597042e2

### Relayed answer 2026-12-24 (owner)

- Question: the code review of Story 11.33 reported 10 findings in its final message but wrote none to the story file, so the pipeline stopped ("changed nothing"). How are the findings handled?
- Answer: "Catat lalu perbaiki" (record, then fix). The review writes its findings into the story file's Review Findings section as `[Review][Patch]`, `[Review][Decision]` or `[Review][Defer]` items; then one follow-up fix round (findings 1 and 2, the missing tests, the corrections of the dev record, and every other finding that proves true); then a second review. An unverified finding is verified first and dismissed with its reason if it does not hold. Finding 6 (precision in the AI-review evidence) belongs to Story 11.35. Finding 10 is not a problem: the edits of this decisions file are the root's and the pipeline's record of the owner's answers.
- Request: askuser-root-review-findings

### Owner instruction 2026-12-24 (typed in the root session)

- "Claude merge PR 419". The root merged the status pull request 419 (story file and one `sprint-status.yaml` row) with a merge commit after its two required checks were green; only the non-required Vercel status had failed ("Deployment rate limited"). This covers pull request 419 only; the code pull request is merged by the owner.

### Relayed answer 2026-12-24 (owner)

- Question: a later post that enriches an event deletes a stored schedule row it does not mention; this now applies to `month` rows too, and a post that names only a month can delete a confirmed day row. Which rule?
- Answer: "Lindungi tanggal pasti" (protect the confirmed date). A post that names only a month never deletes a stored `day` row. A post with a `day` row may still replace a stored `month` row it does not mention, as day rows are replaced today.
- Request: askuser-root-enrich-month-rows

### Relayed answer 2026-12-24 (owner)

- Question: merging `master` into the batch branch conflicts on the story file of 11.33 (added on both sides; `master` holds the copy of pull request 419, byte-identical to an earlier commit of this branch). May the branch version be kept?
- Answer: "Pakai versi branch". Keep the branch version of the story file; `sprint-status.yaml` is resolved by the usual rule (later `last_updated`, higher status per row). This covers this conflict only.
- Request: askuser-root-story-file-conflict

### Relayed answer 2026-12-24 (owner)

- Question: the second review of Story 11.33 found 5 new patch items (a `month` row can keep a time after a correction; the weekly calendar fetch can return a `month` row beside a day row; the `'month'` write ratchet can pass without scanning; some AC 4 exclusion tests have no positive control; the documents say more than the code, above all the dedup identity ratchet freezes only the date distance function). One more fix round needs the owner's word. What happens?
- Answer: "Perbaiki semua 5" (fix all five). One extra follow-up round (`--extra-followup 11.33`), the dedup ratchet strengthened so that it pins the tier and the stub-repeat decisions as the owner asked, then a third review. After that the pull request is opened.
- Request: askuser-root-extra-followup

### Relayed answer 2026-12-24 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-11.33

### Relayed answer 2026-12-24 (delegate: decider)

- Question: Story 11.33, third review. Before this story, an enrich that made an event organizer-authored always notified (writeIngestionDecision: shouldNotify = becameOrganizerAuthored). The round-1 fix made that path also refuse a stub (detail_level = 'stub'), an event with notified_at set, and a non-organizer primary post. Enrich never clears detail_level, so a roundup stub later taken over by an organizer post (the Story 3.6v flow) used to notify and now never does, even though every row is `day`. This contradicts 'every row stays day, nothing changes on screen' and no owner answer covers it. Which rule?
- Answer: Restore old rule (Recommended)
- Source: _bmad-output/specs/ritual-session-orchestrator/decisions/s-C11-parta.md#Story 11.33 (Store month-only dates with a precision marker and keep them out of day filters, day matching and notifications)
- Request: 4289fe63-69a9-4542-ac8b-d7c273d57da2

### Relayed answer 2026-12-24 (owner)

- Question: the third and last review of Story 11.33 left 4 patch items (the enrich-path notification changed with every row `day`; the dedup diagram and doc do not say "same precision"; some document sentences say more than the code; the failing scraper tests were never measured on a clean `master`). The decider had answered "Restore old rule" for the first one. How does the batch end?
- Answer: "Pulihkan, lalu PR" (restore, then the pull request). The owner confirms the restore: the `becameOrganizerAuthored` notification trigger behaves as before this story (still not for a month-only event); the stub, `notified_at` and organizer-authored checks apply only to the new month-origin trigger. Fix the documents, measure the failing scraper tests on a clean `master`, run lint, build and tests, then open the pull request. No fourth review and no end-of-slice review; the pull request text says so.
- Request: askuser-root-final-patches

### Root question 2026-12-24 (owner), PR 426 merge conflicts

- Question: `master` moved while PR 426 was open and conflicted in `backlog.yaml` and `deferred-work.md` (both sides appended entries). Merge and keep both sides?
- Answer: "Gabung, juga berikutnya" (merge, and the next times too). Scope: PR 426, append-only conflicts in those two files are resolved by keeping both sides without asking; a conflict in code is still asked. The owner approved the first such merge (with `write-ingestion-decision.ts`) earlier the same day.
