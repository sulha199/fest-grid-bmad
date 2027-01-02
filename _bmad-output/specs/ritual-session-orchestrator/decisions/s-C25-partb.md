# Decisions for slice C25, part B (batch s-C25-partb)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C25-partb` runs slice C25 (`epic-11-12-execution-slices.md`, "Bells"), branch
`claude/s-C25-partb-preview` from `master` 0e74d11. Root session title `root C25 partb 2026-12-30`.
Start condition checked on 2026-12-30: part A is merged (pull request 601) and Database Migrations and
Deploy Infrastructure to AWS were green on `master`.

The owner's instructions of slice C25 are recorded verbatim in `decisions/s-C25-parta.md`. What
applies here is repeated below.

## For every story in this batch

- Scope is slice C25, which is **Story 16.11** only. No navigation link and no Feed change (16.12). (owner, root session command `/ritual-run-slice C25`, 2026-12-30)
- This batch builds **part B, the web half** of Story 16.11: tasks 10 to 17 of the story file and acceptance criteria B1 to B8. Part A is merged and is not built again. (`scout-shared-contracts.md` section 12; split applied by the root of part A)
- The data structure conventions come first: every shape and name comes from `scout-shared-contracts.md`. (owner, 2026-12-25, `decisions/s-C19.md`)
- The owner accepted the defaults of section 13 of the shared contracts. (owner, 2026-12-25)
- A code review that asks how to handle its `patch` findings is answered "Leave as action items". (owner, 2026-12-04, `root-consultant-spec.md` section 11.1)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- A child never merges, and the script runs without `--merge`. (`epic-11-12-execution-slices.md`)

## Shared references

- `_bmad-output/planning-artifacts/scout-shared-contracts.md`, headings "1. Conventions", "8. Components and props", "9. Analytics", "10. Translations", "11. Who owns which file", "13. Defaults, accepted by the owner (2026-12-25)"
- `_bmad-output/planning-artifacts/epics.md`, heading "Story 16.11: Ask for notifications per filter with a bell"
- `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md`, heading "Bell states"; `mockups/04-bell-on-off.png` beside it
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/frontend-ui.md`, `testing.md`, `security.md`

## Story 16.11

- Also read: `decisions/s-C25-parta.md`, heading "Owner answers, 2026-12-30"
- Notifications are a PRO feature and are not built now; only the button is built: "the notification is pro feature, dont build now. We only build the button". Nothing is sent. (owner, 2026-12-30)
- The popup's switch is **per filter**: it turns that filter's bell on or off, and the state is saved with the filter. (owner, 2026-12-30)
- The bell button of each Scout filter shows the **PRO** mark. The approved mockup shows a plain bell, so this is an addition; part B updates the documents that describe the bell's look. (owner, 2026-12-30)
- No per-user rate limit and no throttle. (owner, 2026-12-30)
- Part B checks and updates the Terms of Service and Privacy Policy (`CLAUDE.md` section 8). `CURRENT_LEGAL_VERSION` is not raised by this story. (owner, 2026-12-30, gate question of part A)
- Status after dev: review (part B completes the story). (root; `CLAUDE.md` section 6)

### Relayed answer 2026-12-31 (root, on the owner's autopilot delegation)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).
- Request: extra-followup-16.11

### Relayed answer 2026-12-31 (root, on the owner's autopilot delegation)

- Question: Story 16.11, acceptance criterion B3, review round 3 (the last). B3 says that after a filter is deleted and then undone, focus goes back to that filter's bell. The code does not do this. The deleted row and its bell leave the page before focus is handed back, and Undo does not move focus. The test only checks that focus is not on the page body. Since round 2 the story has recorded this as a deviation, but B3 itself is unchanged and no owner decision covers it. Which way should it go?
- Answer: Fix the code to meet B3. Decided by the root under the owner's autopilot delegation (not asked of the owner): B3 is not changed. Record this as an open patch action item; do not fix it in this review and do not mark it dismissed. The root fixes the open items in one fix pass outside the pipeline after this review, with no fourth review (as in part A).
- Request: 71d1fbef-d78e-4844-b67b-c5f04fe49f83

## Autopilot for slice C25, 2026-12-30 (owner)

- "jalankan auto pilot. termasuk merge dan update status. hanya tanya ke saya jika ada perlu perubahan keputusan." (owner, 2026-12-30). Run on autopilot, merge and status updates included; ask only when a decision has to change.
- The root session opens the code pull request of part B and merges it once its required checks are green, including a diff the script alone would hold for an auth check. Children still never merge. (owner; root reading)
- The root session answers the gates, the review questions and the need for one extra follow-up round itself, from the recorded decisions and the project documents. It asks the owner when an acceptance criterion, the scope, the architecture or a recorded decision would have to change, or production data would be deleted or rewritten. (owner; root reading)
- A red check, a review layer that did not run or a merge conflict that no rule covers is not merged over; the root reports it. A check or manual verification that was not run is reported as not done.
- When the story is done the root goes on to Story 16.12 (slice C26) in the same mode, in a new session if the context has grown too large. Its pull request is merged "when the Scout page works in production": the root asks the owner to confirm that first, unless it can verify it itself. (owner, 2026-12-30)
- Merge conflicts with `master` in `backlog.yaml` (keep all rows) and in the story file of 16.11 (keep the branch's newer file) are resolved without asking. (owner, 2026-12-30: "Ya, juga seterusnya")

### Extra follow-up round, 2026-12-31 (root, on the owner's autopilot delegation)

- The open patch items of "Review Findings (round 2)" of part B are fixed in one extra follow-up round (`--extra-followup 16.11`), followed by one third review. They are text, small robustness and test hardening; none changes an acceptance criterion, the scope, the architecture or a recorded decision. The missing visual audit of B7 stays recorded as not done. (root, under "Autopilot for slice C25")
