# Decisions for batch s-C6-partb-web (slice C6, Story 12.6 Part B, pull request 2 of 2: web)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else. Continues `decisions/s-C6.md`, `s-C6-partc.md` and `s-C6-partb-api.md`
(the API half is pull request #438, merged 2026-12-24 as `61cb31b7`).

## For every story in this batch

- Never merge a code pull request; never pass `--merge`. A merge to master deploys production and the owner approves each one. Never set a story to `done`: the owner decides. (owner, standing rules; slice prompt 2026-12-23)
- Status pull request (story file and `in-progress` row only): the script of this slice run merges it itself when its required checks are green. (owner, slice prompt 2026-12-23; CLAUDE.md section 6)
- The Pre-Coding Approval Gate is the owner's: never answered by the root or the decider; the approval is recorded in the story file before dev starts. After each review round the root asks the owner about open patches and records the answer with its provenance. (owner, standing rules)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. Local Postgres from `scripts/cloud-db-setup.sh` only. (owner, standing rule)
- Browser proof comes from CI. If parity, e2e or a11y specs cannot run in the sandbox, open an early DRAFT pull request so CI runs them and treat the CI result as the proof. A violation from the first real axe, e2e or parity run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline. A failure that is red on `master` too is shown as in the comment on PR #400; a job gets one re-run at most. Manual device checks (320 to 1280 px) stay "NOT done" unless someone really ran them. (owner, slice prompt 2026-12-23)
- After each finished visible element the owner is shown screenshots (the sheet and its states, bar and side card; 390, 768 and 1280 px; light and dark; page and popup) next to the frame, with fictional data. (owner, slice prompt 2026-12-23)
- The repository is public: no real captions, post URLs, account or event names, hosts of organizers or phone numbers in any committed file, PR text or decisions file. Fictional fixtures only (the frames use `daftar.contoh.id`, `bit.ly` as a shortener example and masked numbers). Stage named files only, never a directory. (owner, standing rule)
- UI rules: token colours only (no `slate-400`, no white on `emerald-600`); touch targets 44 px (24 px minimum) and the text floors of `frontend-ui.md`; named z-index tiers only; Radix `Dialog`/`Sheet` for the overlays (focus trap, Escape, focus return, a title); EN + ID copy in the same change (locale parity ratchet); no new colour pair without `token-contrast.test.ts`; every changed control has a case in the axe, keyboard and screen-reader suites and `a11y-baseline.json` stays empty. (owner, slice prompt 2026-12-23)
- Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`). Rebuild `packages/domain` and `packages/database` dist before backend tests. Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux run: compare with `mailbox-runner/test-baseline.json`. (owner, slice prompt 2026-12-23)
- Merge `origin/master` (merge, never rebase) into the branch before every push. A `sprint-status.yaml` conflict on `last_updated` or neighbouring rows: later time, higher status per row; any other conflict goes to the owner. A conflict in `en.json` or `id.json`: keep both sides' keys in file order, then run the locale parity test. (owner, slice prompt 2026-12-23)
- Out of scope, never touch: Story 12.4a (done), Story 12.2 and the QR decoding, Stories 11.27, 11.28, 11.29 (taxonomy), extraction code, any API change other than Part B's tier and `fromPrice` fields, the `/go/` endpoint itself, `design-artifacts/` prototype files (the frames are the contract; a difference is recorded in the parity ledger or put to the owner, never "fixed" in the frame), local slices L2b, L7, L8, L9. (owner, slice prompt 2026-12-23)
- Questions to the owner go through the root session, one at a time, each with its own context and table. (owner, slice prompt 2026-12-23)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.6" (with the "Revision 2026-12-23" paragraph), "Story 12.7 (merged into Story 12.6)", "Story 12.5a", "Story 12.10", "Story 12.3a"
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md`
- `_bmad-output/planning-artifacts/event-registration-cta-handoff-2026-11-20.md` (the state table, the sheets, D3 and D5)
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (carry its corrections into the story)
- `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/README.md`, "Registration sheet" (frame list and eight differences) and the frames `frames/sheet-*.html` (the visual contract, never prose)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12", and `_bmad-output/project-rules/frontend-ui.md`, `testing.md`, `security.md` (outbound links, AD-57); `backend-database.md` for Part B (the AD-17 field map)
- Story 12.5a story file `_bmad-output/implementation-artifacts/12-5a-read-the-registration-options-and-show-the-register-call-to-action-in-the-bar.md` (decisions and open items)
- Skill `prototype-parity` and `packages/visual-audit`

## Story 12.6 (Open a sheet for several registration options and show the tiers and the "from" price beside the buttons), part B, web

Status after dev: in-progress
Status after review: in-progress

- This run implements Task B2 only (web). It starts only after the API's `deploy-infrastructure` job is green. `check:graphql-skew` passes with no new exception; the web queries only fields the API serves (`Event.eventTiers`, `Event.fromPrice`). (owner, slice prompt 2026-12-23; epics.md "Story 12.7")
- Already decided: "Mulai dari Rp X" in the sheet header and the side card, locale-formatted; buttons carry no price; `ticketPrice` stays as today; a tier without a price shows its label only; a low-confidence tier carries the mark; `VENDOR`/`SPONSOR` tiers show only on the detail page. The "from" value is the API's `fromPrice`; the web never recomputes it. (epics.md; owner, 2026-12-23/24)

### Relayed answer 2026-12-24 (owner)

- Question: Where is the tier list shown (no frame draws it)?
- Answer: A new "Harga" section on the event page and popup (Recommended); the sheet shows only "Mulai dari". (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Instruction (answer to the gate with mockups): the "Harga" section needs an expand/collapse mode, so a visitor who wants the schedule can scroll straight to it; inactive items at the bottom; when collapsed show 1.5 items, or a suggestion. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Collapsed state: A, two full rows and a "Lihat semua harga (N)" button, or B, 1.5 rows? For both: default collapsed; active prices sorted cheapest first; vendor/sponsor after them; ended tiers at the very bottom; with 2 tiers or fewer no button. Choosing approves the Part B web gate with that form (frames do not draw the section: follow the existing card patterns and token colours; "Mulai dari" also in the sheet header and side card; tests, accessibility, parity, CI, preview on `claude/s-C6-preview`; the root merges when CI is green, then the story is set to `done`).
- Answer: A: 2 rows (Recommended)
- Pre-Coding Approval Gate: APPROVED for Story 12.6 Part B (web); recorded in the story file. (owner, popup of the root session, 2026-12-24: "A: 2 baris")

### Root session decision under the owner's autopilot delegation, 2026-12-24 (NOT an owner answer)

- Question: Story 12.6 Part B web, review finding 1 of 3. The 'Harga' section decides which tiers are 'ended' using the VIEWER's time zone, while the API's `fromPrice` ("Mulai dari Rp X") skips ended tiers by the EVENT's zone. For a few hours a day the page can show 'Mulai dari' taken from a tier it draws struck as ended. Also, until the clock and zone settle after load, nothing counts as ended, so rows re-sort after first paint and can move in or out of the two collapsed rows. Which way?
- Answer: Event zone + hold until settled (Recommended). Decided by the root session under the owner's autopilot delegation of 2026-12-24, from the recorded rule that a tier ending today still counts in the EVENT's timezone (the Part B API gate the owner approved), so the section and fromPrice agree. Use the event's RESOLVED zone with the viewer zone as fallback.
- Request: 70a486d9-c317-44f6-bad9-2ffecc5a2840

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Part B web, review finding 2 of 3. The 'Lihat semua harga (N)' / 'Ringkas' toggle of the 'Harga' section has `aria-expanded` AND a name that changes with the state. frontend-ui.md Accessibility rule 3 says a toggle exposes its state in exactly one way (a screen reader says 'Ringkas, expanded'). The owner's gate asked for both the two words and `aria-expanded`. Which way?
- Answer: Neither: keep the owner's two words ("Lihat semua harga (N)" / "Ringkas") and REMOVE aria-expanded (keep aria-controls), so the state is exposed once, by the changing name, as frontend-ui.md Accessibility rule 3 allows. No exception is added to any rule. Decided by the root session under the owner's autopilot delegation of 2026-12-24 (NOT an owner answer): no rule is loosened and the owner's wording is unchanged; aria-expanded was a detail the root wrote into the gate block, not an owner choice.
- Request: 2e970122-889c-4168-983c-c5642efa82da

### Root session decision under the owner's autopilot delegation, 2026-12-24 (NOT an owner answer)

- Question: Story 12.6 Part B web, review finding 3 of 3. A tier whose stored price is 0 (a free tier) is drawn with a price chip 'Rp 0' and sorts first among active tiers. The story says free is shown by its label and the 'Mulai dari' line already ignores 0. Which way for a price of 0?
- Answer: Neither: a price of 0 is drawn as the chip "Gratis" (EN "Free", new locale keys), the chip frame `sheet-phone-options` already uses for a free entry; it keeps its place under "cheapest first" and still never sets "Mulai dari". No "Rp 0". Decided by the root session under the owner's autopilot delegation of 2026-12-24 (NOT an owner answer).
- Request: fb8a16a7-429a-4ab2-a602-35c81f9969db

### Root session decision under the owner's autopilot delegation, 2026-12-24 (NOT an owner answer)

- Question: Story 12.6 Part B web code review: 3 decisions are resolved (event zone and hold until settled; toggle without aria-expanded; price 0 as a 'Gratis'/'Free' chip) and become patches, so 13 patches are open (parity entries for 'Mulai dari', sheet/side-card a11y cases, popup and 320 px browser cases, group captions as separate items, stronger opacity test, stale text, test cleanup in afterEach, 12 px low-confidence mark, plus the 3 decisions). Findings are in the story file under 'Review Findings (Part B, Task B2, web)'. How should they be handled?
- Answer: Apply every patch (Recommended): all 13. Decided by the root session under the owner's autopilot delegation of 2026-12-24 (NOT an owner answer): the owner chose "apply all" at every earlier review round of this slice. Story status stays in-progress until the web pull request. Never loosen a test, rule or limit to do it.
- Request: 2d76c1a7-49b9-4f11-84ab-16bb1a2772a8

### Root session decision under the owner's autopilot delegation, 2026-12-24 (NOT an owner answer)

- Question: Story 12.6 Part B web, review round 2. The side card's 'Mulai dari Rp X' line differs from the frame in two ways: it is bold (700) where the frame is regular (400), and its line height is 16 px where the frame's is 18 px (the frame also fades it with opacity-80, which the rules forbid on text). These two parity-ledger entries are OPEN (one pair in the light ledger, one in the dark), so the open count went from 1 to 2 per theme instead of the entry closing as AC 16 says. No recorded decision names a winner. Which way? | Property | Live | Frame | | --- | --- | --- | | font-weight | 700 | 400 | | line-height | 16 px | 18 px |
- Answer: Match the frame (regular weight 400, 18 px line height; both open ledger entries then close), keeping the token text colour (no opacity). Decided by the root session under the owner's autopilot delegation of 2026-12-24 (NOT an owner answer), from the recorded rule that the frames are the visual contract (slice prompt; epics.md Story 12.6 Revision) and that a ledger entry is accepted only with a cited rule or owner decision: none asks for bold.
- Request: 5f0ed0cc-1029-463c-b699-24ae0ad5a41c

### Script record of the extra round, 2026-12-24 (NOT an owner answer)

- Question: The second review left patch items. Run one extra follow-up round?
- Answer: Yes, one extra follow-up round and a third review, then stop. The script's template says "owner"; the owner did NOT answer this: the root session ran `--extra-followup` under the autopilot delegation (see the root session decision above).
- Request: extra-followup-12.6

## The mockup the gate saw (a sketch, not a design contract)

- Section card titled with a "HARGA" badge and "Mulai dari Rp X"; each row: tier label (bold), its conditions below, price chip right; low-confidence mark "Dibaca dari gambar, mohon dicek" as a dashed chip; group "Untuk vendor & sponsor"; group "Sudah berakhir" with struck label and "BERAKHIR"; full-width 44 px toggle button ("Lihat semua harga (N)" / "Ringkas", `aria-expanded`). Placed between "Tentang Acara" and the schedule. Hidden rows are not focusable or read when collapsed.

### Relayed instruction 2026-12-24 (owner)

- "Pull master too, because the hashtag location has moved (so that this change is not reverted)." Pull request #430 (`cbafa861`) put the hashtags under the Sources header and the distance in every place pill; #432 opens the sign-in popup on every login gate. Keep all of it: the `sheet-*.html` frames and the gate mockup still draw hashtags under the title, which is the OLD position and is never restored; do not move or re-add them in `EventTitleBlock`, the detail view or any parity manifest. Merge `origin/master` before editing and before every push. (owner, chat, 2026-12-24)

### Relayed instruction 2026-12-24 (owner)

- "Run autopilot, I am going to sleep. Stop only if there is an important decision. When the work is finished, open the pull request and merge the pull request when it is green." (owner, chat, 2026-12-24)
- How the root session applies it (not an owner decision): review patches are all applied, as the owner chose at every earlier round; a routine question is answered from the recorded decisions and marked as decided by the root under this delegation. It STOPS and asks for: a change to an acceptance criterion, scope or architecture; anything touching data, migrations, infrastructure, auth or privacy; a merge conflict in a hand-written file; a red or newly flaky check that cannot be fixed without loosening a test, rule or limit. Story 12.6 is set to `done` in the web pull request (CLAUDE.md section 6), per the approved web gate.

### Root session decision under the owner's autopilot delegation, 2026-12-24

- HOLD after dev: rows of Stories 11.28 and 15.1 to 15.12 differ from the run's snapshot. Checked: this branch does not edit them; they arrived through the required merges of `origin/master`. Accepted with `--accept-held`, under the owner's rule of 2026-12-24 for rows that change because of other sessions on master (also 11.33 and 11.36, which moved on master since).

### Root session decision under the owner's autopilot delegation, 2026-12-24 (NOT an owner answer)

- Question: review finding 2 of the Part B web review: the price toggle has both a changing name and `aria-expanded` (frontend-ui.md Accessibility rule 3: one way).
- Decision: Neither: keep the owner's two words ("Lihat semua harga (N)" / "Ringkas") and REMOVE aria-expanded (keep aria-controls), so the state is exposed once, by the changing name, as frontend-ui.md Accessibility rule 3 allows. No exception is added to any rule. Decided by the root session under the owner's autopilot delegation of 2026-12-24 (NOT an owner answer): no rule is loosened and the owner's wording is unchanged; aria-expanded was a detail the root wrote into the gate block, not an owner choice.

### Root session decision under the owner's autopilot delegation, 2026-12-24 (NOT an owner answer)

- The second review of the Part B web diff left 4 patch items open (the "Mulai dari" line not yet matching the frame; no popup overflow case; stale story text; toggle and "from" line tests too loose). The root ran ONE extra follow-up round (`--extra-followup 12.6`). The ritual-pipeline skill normally needs the owner's word for this flag; the root judged it routine under "stop only if there is an important decision" (the alternative was to stop all work until the owner woke). Say so in the report.

### Root session decision under the owner's autopilot delegation, 2026-12-24 (NOT an owner answer)

- The third review left 3 patch items (stale wording against the gate; no wrapper test for the event-zone choice and the hold; the side card's "Mulai dari" position accepted in the ledger without a citable decision). The pipeline has no further round. The root ran ONE separate fix pass for these three (routine; no acceptance criterion, scope or architecture change: AC 16 is only marked as amended by the owner-approved gate). For the third item: the "Mulai dari" line follows the frame's order INSIDE the status block under the button (the frames are the visual contract; the button-above-status order stays as the owner decided on 2026-12-23), and the `accepted` position entries are removed or re-measured. No review runs after this pass: say so in the report.

### Relayed answer 2026-12-24 (owner)

- Question: Part B web is ready; merging master has three small conflicts (two import lines in `EventDetailView.tsx`, the generated `graphql.ts`, `last_updated`), already tried locally (build and UI and web tests pass, skew check passes). Commit the merge, open the pull request, merge when CI is green, then set Story 12.6 `done`?
- Answer: Lanjutkan (Recommended). (owner, popup of the root session, 2026-12-25 local; recorded 2026-12-24 UTC)
