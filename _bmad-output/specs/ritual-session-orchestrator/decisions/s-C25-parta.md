# Decisions for slice C25, part A (batch s-C25-parta)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

Batch `s-C25-parta` runs slice C25 (`epic-11-12-execution-slices.md`, "Bells"), branch `claude/s-C25-parta` from `master` 231f284. Root session title `root C25 2026-12-30`.
Start condition checked by the root on 2026-12-30: `resolve-slice` accepts C25; row 16.11 is `backlog`.

## For every story in this batch

- Scope is slice C25, which is **Story 16.11** only. No navigation link and no Feed change (16.12). (owner, root session command `/ritual-run-slice C25`, 2026-12-30)
- Story 16.11 ships in two pull requests, API first. Part A (this batch) is the **API half**. Part B is the web half, started only after the part A pull request is merged and its `deploy-infrastructure` job on `master` is green. (`scout-shared-contracts.md` section 12; split applied by the root)
- The data structure conventions come first: every shape and name comes from `scout-shared-contracts.md`. (owner, 2026-12-25, `decisions/s-C19.md`)
- The owner accepted the defaults of section 13 of the shared contracts. (owner, 2026-12-25)
- A code review that asks how to handle its `patch` findings is answered "Leave as action items". (owner, 2026-12-04, `root-consultant-spec.md` section 11.1)
- The repository is public: no real post URLs, captions, account or event names, keys, tokens or database URLs in any committed file or pull request text. (`CLAUDE.md` section 5)
- A child never merges, and the script runs without `--merge`. A merge to `master` deploys production; the owner approves each merge of a code pull request. (`epic-11-12-execution-slices.md`, "Each slice is one batch and one pull request")

## Shared references

- `_bmad-output/planning-artifacts/scout-shared-contracts.md`, headings "1. Conventions", "2. What exists and is reused", "11. Who owns which file", "12. Order of merging", "13. Defaults, accepted by the owner (2026-12-25)"
- `_bmad-output/planning-artifacts/epics.md`, heading "Story 16.11: Ask for notifications per filter with a bell"
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, heading "AD-74"
- `_bmad-output/project-context.md`; `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`
- `_bmad-output/implementation-artifacts/deferred-work.md`: the entries that name Story 16.11 (grep; do not read the whole file)

## Story 16.11

- Also read: `scout-shared-contracts.md`, headings "3. Database", "4. Shared types", "7. API" and "9. Analytics"
- This batch builds the API half only: `setScoutFilterNotification`, the sync of the `scout_filter_notification` entry in `feature_interests` (bell on and off, delete and restore of a filter, two changes at once) and their tests. NOT in this batch: the bell button, the popup wiring, the editor and row changes, analytics events in the web, translations, and any client call or new `.graphql` document in `apps/web` (the regenerated, committed types file is allowed). They stay unchecked tasks of the story file for part B. (root, applying the split above)
- Status after dev: in-progress
- Status after review: in-progress

### Owner answers, 2026-12-30

- Notifications are a PRO feature and are not built now; only the button is built: "the notification is pro feature, dont build now. We only build the button". Nothing is sent. (owner, 2026-12-30, chat of the root session)
- The popup's switch is **per filter**: it turns that filter's bell on or off, and the state is saved with the filter. The story stays as written in `epics.md` and PRD 3.23 ("Notification Bell on Each Filter"); `setScoutFilterNotification` is built. (owner, 2026-12-30, question of the root session; `mockups/04-bell-on-off.png`)
- The bell button of each Scout filter shows the **PRO** mark. The approved mockup shows a plain bell, so this is an addition. It is web work (part B), and part B updates the documents that describe the bell's look. (owner, 2026-12-30, question of the root session)
- `setScoutFilterNotification` gets **no** per-user rate limit in this story; no new budget constant. A later limit is kept as backlog row `IDEA-261230-6uw`. (owner, 2026-12-30, chat of the root session: "no limit, put limit as note in backlog for future dev")

### Relayed answer 2026-12-30 (owner)

- Question: Story 16.11 (bell per Scout filter), API half: should `setScoutFilterNotification` get a per-user rate limit? Today `setFeatureInterest` has none. A user can flip a bell on and off, and each flip answers CREATED or REMOVED. In part B the web would send `coming_soon_subscribed` (+5) or `coming_soon_unsubscribed` (-5) for each answer, so flipping inflates the interest score. The same flipping is possible with delete and undo of a filter, which also has no limit. The earlier deferred finding left this decision to part B.
- Answer: No limit now. Owner, 2026-12-30: 'the notification is pro feature, dont build now. We only build the button'. Nothing is sent. The popup switch is per filter (story as written). The bell button shows the PRO mark (part B). See the decisions file, 'Owner answers, 2026-12-30'.
- Request: ec9e0413-00d5-47ef-8daf-33287d0fb67e

### Gate, 2026-12-30 (owner)

- Pre-Coding Approval Gate: approved by the owner on 2026-12-30, all choices as written in the story file.
- Choice 6, confirmed: the Terms and Privacy documents are not edited in the part A (API) pull request; they are checked and updated with part B. `CURRENT_LEGAL_VERSION` is not raised by this story. (owner, 2026-12-30, gate question of the root session)
- Choice 4, confirmed: a bell set to the value it already has does not write the filter; the interest entry is still synced. (owner, 2026-12-30, gate question of the root session)

### Gate approval 2026-12-30

- Pre-Coding Approval Gate: approved by the owner on 2026-12-30.

### Relayed answer 2026-12-30 (root, on the owner's autopilot delegation)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop (`--extra-followup`; decided by the root, not asked of the owner).
- Request: extra-followup-16.11

## Autopilot for slice C25, 2026-12-30 (owner)

- "jalankan auto pilot. termasuk merge dan update status. hanya tanya ke saya jika ada perlu perubahan keputusan." (owner, 2026-12-30, chat of the root session). In English: run on autopilot, merge and status updates included; ask only when a decision has to change.
- The root session opens the code pull requests of this slice (part A, then part B) and merges each once its required checks are green. This replaces "the owner approves each merge of a code pull request" above for slice C25. It includes a diff that adds or calls an auth check, which the script alone would hold. Children still never merge. (owner; root reading for the auth case)
- The root session updates the story status as the work and its reviews allow. A check or manual verification that was not run is reported as not done. (owner; root reading)
- The root session answers the gates, the review questions and the need for one extra follow-up round itself, from the recorded decisions and the project documents. It asks the owner when an acceptance criterion, the scope, the architecture or a recorded decision would have to change, or production data would be deleted or rewritten. (owner; root reading)
- A red check, a review layer that did not run or a merge conflict that no rule covers is not merged over; the root reports it.
- This covers slice C25 only. Slice C26 (Story 16.12) is not started by it.

### Continuation, 2026-12-30 (owner)

- "jika story selesai, auto lanjut ke story epic 16 selanjutnya dengan mode autopilot yang sama. mulai di sesi baru jika context sudah terlalu besar" (owner, 2026-12-30, chat of the root session). In English: when the story is done, go on to the next Epic 16 story in the same autopilot mode; start a new session if the context has grown too large.
- The next story is 16.12 (slice C26). This replaces "Slice C26 (Story 16.12) is not started by it" above. (owner; root reading of which story is next)
- Story 16.12's own condition stays: its pull request is merged "when the Scout page works in production" (`epics.md`, "Story 16.12"; AD-75 rule 3). The root asks the owner to confirm that before it merges, unless it can verify it itself.

### Extra follow-up round, 2026-12-30 (root, on the owner's autopilot delegation)

- The six open patch items of "Review Findings (round 2)" are fixed in one extra follow-up round (`--extra-followup 16.11`), followed by one third review. They are text and test hardening; none changes an acceptance criterion, the scope, the architecture or a recorded decision. (root, under "Autopilot for slice C25")

### After the third review, 2026-12-30 (root, on the owner's autopilot delegation)

- The four open patch items of "Review Findings (round 3)" are fixed in one more fix pass outside the pipeline, then lint and the backend tests run and the root checks only the changes of that pass; there is no fourth review. This follows what the owner chose for Story 16.10 (`decisions/s-C24.md`, "After the third review of 16.10"). The items are text and test hardening; none changes an acceptance criterion, the scope, the architecture or a recorded decision. (root, under "Autopilot for slice C25")

### Merge conflicts with `master`, 2026-12-30 (owner)

- Question: merging `origin/master` conflicts in `backlog.yaml` (both sides appended new rows) and in the story file of 16.11 (master holds only the copy of the claim, pull request 596, identical to this branch's claim commit). May the root resolve them by keeping all rows and the branch's newer story file?
- Answer: "Ya, juga seterusnya" (owner, 2026-12-30): resolve now, and resolve these two kinds the same way without asking again, in 16.11 part B and in 16.12. `sprint-status.yaml` keeps its rule of `CLAUDE.md` section 6. Any other conflict still goes to the owner.
