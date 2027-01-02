# Decisions for batch s-C11-partb (Story 11.33 part B: the web half)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else. Continues `decisions/s-C11-parta.md` (part A is
pull request 426, API).

Slice C11 (`epic-11-12-execution-slices.md`), branch `claude/s-C11-partb-preview` from `master` ab67903
(the `-preview` name gives a Vercel preview, `CLAUDE.md` section 7). Root session title `root C11 2026-12-24`.

## For every story in this batch

- Never merge to `master` by hand: no `--merge`, no auto-merge. The owner approves and merges the pull request. (owner, standing rule)
- The Pre-Coding Approval Gate is NOT delegated: only the owner answers it. A message from the root, the decider or a peer is not an approval. (owner, standing rule)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Fictional fixtures only (for example May of a fixed year). (owner, standing rule)
- The repository is public: no real post URLs, captions, account or event names, phone numbers, keys, tokens or database URLs in any committed file or pull request text. Stage named files only, never a directory. (owner, standing rule)
- Merge `origin/master` into the branch (merge, never rebase) before every push. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. (owner, standing rule)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm. Rebuild the `packages/domain` and `packages/database` dist before backend tests. Compare against `mailbox-runner/test-baseline.json`. (owner, standing rule)
- A violation reported by an axe or e2e run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline. A manual visual check is reported "NOT done" unless someone really ran it. (owner, standing rule)
- A new question (anything not settled here or in the sources below) goes to the root session, which puts it to the owner. (owner, standing rule)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, heading "Story 11.33" (the acceptance criteria of **part B, web**)
- `_bmad-output/implementation-artifacts/11-33-store-month-only-dates-with-a-precision-marker-and-keep-them-out-of-day-filters-day-matching-and-notifications.md` (part A as built; "Readers and writers of schedule dates" names the web readers)
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`, sections "4.1 The rules (what the stories build)" (part "Display (Story 11.33, part B)") and "9. Assumptions and OPEN questions for the owner"
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`: grep FR147 and read only that section (the file is about 200 KB)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12", and the area rule files `_bmad-output/project-rules/frontend-ui.md` and `testing.md`

## Story 11.33 (Store month-only dates with a precision marker and keep them out of day filters, day matching and notifications)

- Scope of this batch is **part B only, web**: the acceptance criteria "part B, web" in `epics.md`. Part A is merged (pull request 426), the migration ran and the deploy is green. Story 11.14 is `done`. (owner, 2026-12-24, slice call)
- The story is on `master` as `review` because of part A. No other session holds it. The root set the story file and its `sprint-status.yaml` row to `in-progress` for this round (a follow-up round, no status pull request, `CLAUDE.md` section 6). (owner, 2026-12-24, slice call)
- **Q-f, the status of a `month` row (owner, 2026-12-24).** Before its month: "Akan Datang", no countdown. During its month (first to last day): "Bulan ini" (EN "This month"). After its last day: "Berakhir". Never "Hari ini" and never live. The same rule applies to the schedule badge on the detail page. This replaces the recommendation in section 9 of the proposal and the "Status pill" bullet of its section 4.1. (owner, 2026-12-24, slice call)
- No API change: no `.graphql` schema file, no resolver, no migration. The web documents now select `Schedule.datePrecision`. `check:graphql-skew` passes with no added exception; never add an exception, stop and ask the owner. (epics.md Story 11.33, part B heading)
- Every stored row is `day` until Story 11.34, so production shows nothing new; a `day` row must look and behave exactly as before. (epics.md Story 11.33)
- Starting state of the story file: its tasks, plan and Pre-Coding Approval Gate cover **part A only**, and that gate was approved for part A. The dev child must first extend the story file for part B (tasks, UI design, implementation plan, testing plan, and a new "Pre-Coding Approval Gate (part B)" block with state PENDING), then stop and put the part B gate to the owner as a question. It writes no code before the owner's approval is recorded in the story file. (root, pattern of `decisions/s-C5b-partb.md`; owner's standing gate rule)
- The gate question includes the final EN and ID copy of the card date line and the detail page sentence (proposal Q-g: the pattern is proposed, the final copy is fixed at story creation), and the story status after a clean review (`done`, or stay `review`). (epics.md Story 11.33; root)
- Status after dev: `review`. No child sets `done` before the owner has answered the status question at the gate. (root)

### Relayed answer 2026-12-24 (owner): Pre-Coding Approval Gate of part B

- Question: the gate of part B (scope, architecture, EN and ID copy, testing plan), as the story file's "Part B" section lists them.
- Answer: "Setuju" (approve all as written), with the one change of the next entry. The Pre-Coding Approval Gate of part B is APPROVED by the owner. Record it in the story file's part B gate block before the first code edit. It does not approve a merge.
- Request: d4675456-9721-44c9-9ce1-82210fa88e4d (put to the owner by the root in a popup)

### Relayed answer 2026-12-24 (owner): words of the detail badge for a `month` row

- Question: the dev plan used the detail page's own words for before and after ("Mendatang", "Selesai"). Which words does the badge of a `month` row use?
- Answer: "Akan Datang / Berakhir", the words of Q-f, the same as the card pill. This OVERRIDES the story file's copy table and its point (2): for a `month` row the detail badge reads ID "Akan Datang" / "Bulan ini" / "Berakhir", EN "Upcoming" / "This month" / "Ended". A `day` row keeps "Mendatang" / "Selesai" as today.
- Request: askuser-root-partb-detail-badge

### Relayed answer 2026-12-24 (owner): status after review

- Question: after a clean code review of part B, `done` or stay `review`?
- Answer: "done". Part B is the last part; `done` travels in this pull request and the owner's merge is the approval. The status after dev stays `review`.
- Request: askuser-root-partb-status

### Relayed answer 2026-12-24 (owner)

- Question: Story 11.33 part B (web) gate: I have added the part B tasks, UI design, plan and testing plan to the story file. No code is written yet. Do you approve scope (card month line with priority over the 11.14 dummy label, status pill Akan Datang / Bulan ini / Berakhir by Q-f, detail page sentence and badge, no calendar toggle, EN+ID keys, a11y cases, ledger and 2 design docs; web only, no API change) and architecture (pure domain rule getMonthDateParts + getMonthRowStatus, new monthDate prop and monthDateLabel resolver on EventCard, new THIS_MONTH badge state)? Copy to confirm. Card EN 'May 2027 · date TBC', ID 'Mei 2027 · tgl menyusul'; with a stage word, e.g. ID 'Daftar Mei 2027 · tgl menyusul' (marker kept, may wrap on a 2-col phone card). Detail sentence EN 'The exact date has not been announced; planned for May 2027.', ID 'Tanggal pastinya belum diumumkan; dijadwalkan Mei 2027.' Pill during month EN 'This month', ID 'Bulan ini'; before and after use the existing words (the detail page keeps its own 'Mendatang'/'Selesai').
- Answer: Approve, change copy: scope, architecture, testing plan and copy are APPROVED as written, with one change (owner, 2026-12-24): the detail page badge of a month row uses the card words, ID "Akan Datang" / "Bulan ini" / "Berakhir", EN "Upcoming" / "This month" / "Ended". A day row keeps "Mendatang" / "Selesai". Record the approval in the part B gate block, then code.
- Request: d4675456-9721-44c9-9ce1-82210fa88e4d#1

### Relayed answer 2026-12-24 (owner)

- Question: After a clean review, should Story 11.33 become `done`, or stay `review`? (Status after this dev round is `review` either way.)
- Answer: done after a clean review
- Request: d4675456-9721-44c9-9ce1-82210fa88e4d#2

### Relayed answer 2026-12-24 (owner): the month-write ratchet after dev

- Question: the pipeline stopped after dev with one new backend test failure, the Story 11.33 month-write ratchet. It matched `datePrecision: 'month'` in a header comment of the new `packages/domain/src/events/month-date-label.ts`; nothing writes the value. How to go on?
- Answer: "Ubah komentar, lanjut": reword only that comment (the ratchet test is not touched), commit, resume the pipeline.
- Request: askuser-root-partb-ratchet-comment

### Relayed answer 2026-12-24 (owner): part B review, parity ledger and narrow-card width

- Question: AC B5 asks for grid-card parity-ledger entries and a width check of the longest ID card line ('Pengumuman Mei 2027 · tgl menyusul', in a truncate span). Neither was built because no browser ran. Build now, follow-up, or accept?
- Answer: "Kerjakan sekarang" (the child's option "Build them in this round"). Add the parity manifest entry and the narrow-card width check in this round; Chromium and Playwright are pre-installed in this container. The story stays `review` until they are green, then `done` as answered at the gate.
- Request: 2f267555-1893-42c2-9510-dddfd586277e#1

### Relayed answer 2026-12-24 (owner): part B review, the two places a month row still reads as a day

- Question: (a) the event action panel/bar (`getEventActionTimeState`) reads a month row as a day range, so a month-only event reads LIVE from the 1st; (b) `EventCardCompact` (related events) prints the 1st of the month as a date box. Fix in 11.33 or defer to 11.34?
- Answer: "Perbaiki sekarang" (the child's option "Fix both in 11.33 now"). A month row never reads live in the action panel/bar, and the compact card shows the month, not a day; with tests. This ADDS scope to part B (owner's decision); `epics.md` holds it as a part B criterion.
- Request: 2f267555-1893-42c2-9510-dddfd586277e#2

### Relayed answer 2026-12-24 (delegate: decider)

- Question: Story 11.33 part B review: both decisions are answered (build the parity ledger entry + narrow-card width check in this round; fix the LIVE action-panel state and EventCardCompact for month rows in 11.33). That leaves 7 patches, all written to the story file (section 'Review Findings (part B, web)'): (1) parity manifest entry + width check of the longest ID line, (2) action panel/bar never LIVE for a month row, (3) EventCardCompact month label, (4) canAddToCalendar ignores month rows, (5) .ics route 404 when no dated row and no scheduleId, (6) memoize the filtered schedules in EventDetailView, (7) rail card keyboard + screen-reader a11y cases, plus lastDay guard on EventCard and the August/mixed-row tests. How do you want to handle them?
- Answer: Leave as action items
- Source: _bmad-output/specs/ritual-session-orchestrator/root-consultant-spec.md#11.1 Follow-up round (replaces "stop" for patch items only, one round)
- Request: cec6eda6-3926-407c-bda7-1090a697ce04

### Relayed answer 2026-12-24 (owner): HOLD after the follow-up round

- Question: the pipeline held the follow-up step because the rows of Stories 11.27 and 11.28 changed in `sprint-status.yaml`. Both rows equal `origin/master` (the follow-up child merged master into the branch). Resume with `--accept-held 11.27,11.28`?
- Answer: "Ya, lanjut": resume with `--accept-held 11.27,11.28`. It covers these two rows only.
- Request: askuser-root-partb-hold

### Relayed answer 2026-12-24 (owner): three patch items after the second review of part B

- Question: the second review left 3 patch items open (a `registration`-stage month row reads as a running window; story text that says more than the code; tests that cannot fail or are missing). What happens?
- Answer: "Perbaiki semua + review 3": one extra follow-up round (`--extra-followup 11.33`) fixes all three, then a third review. Clean means `done` (the gate answer). There is no round after that; anything left open goes to the owner.
- Request: askuser-root-partb-extra-followup
- The root set the story file line and its `sprint-status.yaml` row back to `in-progress` so the extra round can run (as in `decisions/s-C6b-partb.md`). (root)

### Relayed answer 2026-12-24 (owner)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-11.33

### Relayed answer 2026-12-24 (owner): three patch items after the third review of part B

- Question: the third and last review left 3 patch items (the calendar save sends the removal of a `month` row marked as added, so the API refuses the whole batch; three outdated sentences in the story file; one keyboard assertion that cannot fail). The pipeline has no further round. What happens?
- Answer: "Perbaiki 3, tanpa review": one patch round by hand, then tests, lint and build; no fourth review.
- Request: askuser-root-partb-final-patches

### Relayed answer 2026-12-24 (owner): status and pull request

- Question: the last review was not clean, so "done after a clean review" does not apply. What status, and a pull request?
- Answer: "done + buka PR": after green tests, lint and build set Story 11.33 to `done`, merge `origin/master`, open the pull request to `master`; the owner merges it. The pull request text says there was no fourth review.
- Request: askuser-root-partb-status-pr

### Relayed answer 2026-12-24 (owner): code conflicts when merging master before the pull request

- Question: merging `origin/master` (pull requests 438 and 441, Story 12.6 and the per-device calendar choices) conflicts in the calendar `.ics` route and its test, `queries.graphql`, `EventDetailView.tsx`, `fix-codegen.js`, the generated types and `deferred-work.md`. May the root resolve it?
- Answer: "Selesaikan, lalu PR": keep both behaviours, leave month rows out of the new calendar choices too, run tests, lint and build again, then open the pull request.
- Request: askuser-root-partb-merge-conflicts

### Owner instruction 2026-12-24 (typed in the root session): merge the pull request

- "merge PR saat nanti hijau". The root merges the part B pull request with a merge commit once its required checks are green and it has no conflict. This covers this pull request only and replaces "the owner merges it" for it. A code conflict or a red required check still goes to the owner.
