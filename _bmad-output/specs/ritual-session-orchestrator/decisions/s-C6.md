# Decisions for batch s-C6 (slice C6, Story 12.6)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else.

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

## Story 12.6 (Open a sheet for several registration options and show the tiers and the "from" price beside the buttons)

- Process tier Full (GraphQL); cloud. It absorbed Story 12.7. (epics.md "Story 12.6"; owner, slice prompt 2026-12-23)
- Three parts, one story, one status row, each part its own pull request opened after the previous one is merged. The status stays `in-progress` until every part is merged; never `done`. (owner, slice prompt 2026-12-23)
- Part A (web): the sheet of options. With two or more options the call to action reads "Pilih pendaftaran (N)" and opens the sheet (bar, side card, the event popup's bar); one option keeps today's Register. Rows: label, destination host (always), shortener caution, low-confidence mark with the link to the original post, closed state (dimmed, never hidden), a loading skeleton of the same size; every action is a plain anchor to `/go/{id}` (never an organizer address, AD-57). This lifts the owner's 2026-12-23 rule of Story 12.5a that only the primary option is shown. (owner, slice prompt 2026-12-23)
- Part B (API, then web): the tiers (`EventTier`) and `fromPrice` on `Event` through the AD-17 field map (not in the GraphQL schema today; the column `events.event_tiers` exists); `VENDOR` and `SPONSOR` tiers show only on the detail page, never beside the public buttons and never in `fromPrice`; a tier without a price shows its label only; buttons carry no price; `ticketPrice` stays as today; `coreEventName` is never exposed. Two pull requests: API first; web only after the API's `deploy-infrastructure` job is green; `check:graphql-skew` passes with no new exception; the web never queries a field the API does not serve yet. (owner, slice prompt 2026-12-23; epics.md "Story 12.7")
- Part C (web): retheme of the contact sheet and the message preview (Story 12.10's tile and `RegistrationContactPreviewDialog` take the look of frames `sheet-phone-contacts` and `sheet-phone-message-preview`): masked numbers, "Kontak 2/3", the trust line, placeholders visible. No behaviour change: the preview still ends in the plain `/go/{id}` anchor, never `wa.me`. (owner, slice prompt 2026-12-23)
- The sheet header and the message preview header are yellow `#ffde59`. (owner, 2026-12-23)
- Reuse: `pickPrimaryRegistrationOption` (`packages/domain`), `destination-caution.ts` and `DestinationCaution.tsx`, `RegistrationStatusBlock` and `registration-window-state.ts`, `RegistrationContacts.tsx` and `use-registration-contact-options.ts`, `RegistrationContactPreviewDialog`, `EventActionPanel` (`bar` variant, also the popup's footer, and `aside`). Files that read `registrationOptions` or the descriptor type go into `ALLOWED_READERS` of `apps/backend/src/schema/registration-options.read.ratchet.test.ts`. (owner, slice prompt 2026-12-23)
- Parity: register the frames as entries (`parity:new`, one family at a time), run `scope:classify` before editing each file (tier 3 or 4: stop and ask the owner), ledger entries `accepted` only with a cited rule or owner decision, never widen a tolerance or drop an anchor, never register a draft entry that is red by design. (owner, slice prompt 2026-12-23)
- Decided by the owner AT THE PRE-CODING APPROVAL GATE, each as its own question, never by a child or the decider. The story file lists them as open: (1) desktop: the 480 px centred dialog (`sheet-desktop-dialog`) or the 420 px right drawer (`sheet-desktop-drawer`); (2) tablet 768 to 1023 px (no frame; `sheet-tablet-options` is the source's own responsive rule); (3) the "from" price rule: does a closed or free option count; (4) the side card: keep "Kontak" and "Ingatkan" as drawn, or map to the three short labelled buttons of Story 12.5; (5) the opacity-faded texts and the dimmed closed row (`opacity-55`, `opacity-80/85/90`): token pairs or `accepted` ledger entries; (6) the bar's label "Pilih pendaftaran (N)" and the closed-option wording. (owner, slice prompt 2026-12-23)
Status after dev: in-progress
Status after review: in-progress

(The two status lines restate the owner's rule that the story stays `in-progress` until every part is merged; owner, slice prompt 2026-12-23.)

- This run implements Part A only. The story file holds the tasks of all parts, grouped in the delivery order; the dev of this run does Part A, leaves the tasks of Parts C and B unchecked, and leaves the status `in-progress`; the code review is of the Part A diff. (owner, slice prompt 2026-12-23 and the answers below)

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.6 rows: the frame shows price, eligibility, deadline chips and a closed state per option, but `registration_options` holds no price, eligibility or deadline and the API serves label, destination host and kind, masked phone and low_confidence only. What should the rows show?
- Answer: Served data only (Recommended): label, host, shortener caution, low-confidence mark; the deadline chip and the closed state come from the EVENT's registration window (the same on every row). NO per-row price or eligibility chips; the difference from the frames is an accepted parity ledger entry citing this answer. Per-option price, eligibility and deadline go to the backlog (handoff D3 slice 3). This replaces the price and eligibility words of the row criterion in "Story 12.6". (owner, popup of the root session, 2026-12-23)

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.6 delivery order of the three parts.
- Answer: A, C, B (Recommended): (1) the sheet of options, web; (2) the contact sheet and message preview retheme, web; (3) the tiers API; (4) the tiers web, after `deploy-infrastructure` is green. Until (4) the sheet and side card have no "Mulai dari" line; that difference is recorded as an open parity entry. (owner, popup of the root session, 2026-12-23)

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.6 Part A, the sheet's closed state. The decisions file says a closed option is "dimmed, never hidden" and that closed comes from the EVENT's registration window (the same on every row). The frame replaces the row's Register button with a dead "Ditutup" block, but Story 12.5a kept an owner deviation (2026-12-04): the single Register button stays when the registration has closed, because the web's window is only a guess (it cannot read the registration audience). If the window says closed, all rows of the sheet are closed together. What should a closed row do? | Choice | Row when the event's window is closed | Effect | | --- | --- | --- | | A (recommended) | dimmed, a text "Pendaftaran ditutup" / "Registration closed", the /go/{id} link is KEPT | consistent with 12.5a (Register stays); a wrong guess never blocks a real registration | | B | dimmed, the link is REPLACED by the dead "Ditutup" block as in the frame | matches the frame; if the window guess is wrong, the visitor cannot register | "Closed" means: the event has registration rows (not a vendor call), none is running now, and all have ended; no registration rows means "unknown", not closed.
- Answer: A: keep the link (Recommended): closed rows are dimmed, say the closed text and stay a plain /go/{id} anchor (same rule as the single Register button of Story 12.5a); the difference from the frame is an accepted parity entry citing this answer. The exact wording stays open for the Pre-Coding Approval Gate (item 6). (owner, popup of the root session, 2026-12-23)
- Request: 4bcb02ec-6d25-4a21-8ebf-32f2cbba3427

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.6 Pre-Coding Approval Gate item 1: desktop layout (from 1024 px), 480 px centred dialog or 420 px right drawer (frames `sheet-desktop-dialog`, `sheet-desktop-drawer`)?
- Answer: 480 px dialog (Recommended). Only the dialog is built. (owner, popup of the root session, 2026-12-23)

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.6 Pre-Coding Approval Gate item 2: tablet 768 to 1023 px (no frame): bottom sheet at `max-w-lg` (`sheet-tablet-options`) or the centred dialog from 768 px?
- Answer: Bottom sheet (Recommended): as in `sheet-tablet-options`; the dialog starts at 1024 px. (owner, popup of the root session, 2026-12-23)

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Pre-Coding Approval Gate item 3: the rule for "Mulai dari Rp X" (Part B). Recorded before: the lowest positive `PUBLIC` amount (architecture spine tier rule; epics.md tier story). Public with ended tiers skipped, public counting all, or also count student, child, group and member prices?
- Answer: Also count students etc.: the lowest positive price among every tier except `VENDOR` and `SPONSOR`, skipping tiers whose `endDate` has passed (a tier with no end date counts); free never sets it. The owner was told this changes the recorded `PUBLIC`-only rule for the shown price. (owner, popup of the root session, 2026-12-24)
- Note of the root session, not an owner decision: `computeFromPrice` (`packages/domain`) is also used by `tier-merge.ts` (extraction merging, out of scope), so Part B should add the display rule without changing that behaviour, and amend the architecture spine wording for the shown `fromPrice`.

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Pre-Coding Approval Gate item 4: the desktop side card's buttons: Story 12.5's "Favorit", "Kalender", "Bagikan", or "Kontak" and "Ingatkan" as drawn?
- Answer: Keep Story 12.5's three (Recommended). The difference from the frame is recorded in the parity ledger. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Pre-Coding Approval Gate item 5: the opacity-faded texts and the dimmed closed row (`opacity-55`, `opacity-80/85/90`): token pairs, or fade as drawn?
- Answer: Token colours (Recommended): the dimmed look is built from token pairs; shade differences are accepted ledger entries. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Pre-Coding Approval Gate item 6: the wording (button "Pilih pendaftaran (N)" / "Choose registration (N)", title "Pilih pendaftaran" / "Choose registration", row button "Daftar" / "Register", open chip "s.d. {date}" or "Terbuka" / "until {date}" or "Open", closed chip "Ditutup" / "Closed", closed text "Pendaftaran ditutup" / "Registration closed", fallback title "Pilihan {n}" / "Option {n}")?
- Answer: Different button on closed rows: the table as written, but a CLOSED row's button reads "Tetap buka tautan" / "Open link anyway" instead of "Daftar" / "Register". (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Pre-Coding Approval Gate for Story 12.6, approval to start dev of Part A (scope web only; the six answers above; story defaults: N counts `LINK` options only, no host or caution line on the bar and side card when N >= 2, decorative drag handle; tests and CI on an early draft pull request; only the owner merges)?
- Answer: Approve
- Request: gate-12.6-1798058764535-1
- Pre-Coding Approval Gate: APPROVED for Story 12.6 Part A; recorded in the story file. (owner, popup of the root session, 2026-12-24: "Approve")

### Relayed answer 2026-12-24 (owner)

- Question: HOLD in the pipeline: Story 11.30's row went `backlog` to `in-progress` (commit `8c63be11` on master, another session's claim in slice C10, brought in by the required master merge; this slice did not edit it). May the run resume with `--accept-held 11.30`?
- Answer: Accept 11.30 (Recommended). (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Part A: six parity differences were left open (no rule picks a side): 1 "Daftar" button padding; 2 low-confidence note (built: one plain line; frame `sheet-phone-states`: a dashed box, the note left and the post link right); 3 side card padding 16 against 20 px; 4 side card status caption weight and tracking; 5 bar button shadow 4 against 2 px; 6 arrow on the popup bar's button. What should happen?
- Answer: Match #2 only (Recommended): draw the low-confidence note of a sheet row as the frame's dashed box; keep 1, 3, 4, 5 and 6 as built and turn their ledger entries into `accepted`, citing this answer. (owner, popup of the root session, 2026-12-24)
- To do in the follow-up round of the Part A code review (or a separate pass if that round does not run): make the change for 2 in code with its test, run `scope:classify` first, update the parity entries and ledger (2 fixed; 1, 3 to 6 accepted), and the story file's notes.

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Part A code review is done: 0 decision-needed, 15 patch, 6 defer, 14 dismissed. The findings are in the story file under 'Review Findings'. The 6 deferrals are logged in deferred-work.md and as backlog row FIND-261224-c2x. Medium patches: (1) the overlay's stopped pointerdown may stop an outside click from closing the sheet; (2) the focus-return fallback uses a global querySelector for the trigger and h1; (3) the new colour pairs are missing from token-contrast.test.ts; (4) a long unbroken option title overflows the sheet; (5) there is no unhappy-path test; (6) the owner-decided parity follow-up ('match #2 only': dashed low-confidence box, ledger entries 1, 3 to 6 set to accepted) is not done. The other 9 are low: nameless button when the label is missing, whitespace-only label, safe-area inset, keydown/click bubbling, dead selectRegisterPrimary, real-sleep tests, keyboard-test order assertion, AC 5 wording and small cleanups, harness poll bound and e2e mock matching. No post URLs are involved. How should the 15 patches be handled? The story stays in-progress either way.
- Answer: Apply every patch (Recommended): fix all 15 now, including the owner-decided parity follow-up (scope:classify first). Defer and decision items are untouched. Story status stays in-progress. (owner, popup of the root session, 2026-12-24: "Apply all 15")
- Request: d0514edd-25e6-41f2-8c80-5d15abd78b11

### Relayed answer 2026-12-24 (owner)

- Question: Slice review of C6 (Story 12.6 Part A), 6 patches, already applied by the script's one fix round: keep them?
- Answer: Keep all 6 (Recommended). (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: PR #423 conflicts with master (slice C10, Story 11.30, merged first): `backlog.yaml` and `deferred-work.md` both added entries at the same spot (`sprint-status.yaml` follows the standing rule). May both sides be kept?
- Answer: Keep both sides (Recommended). (owner, popup of the root session, 2026-12-24)
