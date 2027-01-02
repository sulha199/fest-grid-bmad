# Decisions for batch s-C6-partc (slice C6, Story 12.6 Part C; Part B is a later batch)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else. Continues `decisions/s-C6.md` (Part A: pull request #423, merged 2026-12-24 as `1542d22e`),
whose answers about the sheet shell, tokens and wording stay in force.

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

## Story 12.6 (Open a sheet for several registration options and show the tiers and the "from" price beside the buttons), part C

Status after dev: in-progress
Status after review: in-progress

- Scope of this batch: Part C only (web): the contact tile and `RegistrationContactPreviewDialog` of Story 12.10 take the look of frames `sheet-phone-contacts`, `sheet-desktop-contacts`, `sheet-phone-message-preview`, `sheet-desktop-message-preview` and their dark twins. No behaviour change unless an answer below says so: the number is still requested only by a press, kept only in the tile's state, shown only in `RevealedNumberBlock`; the preview still ends in the plain `/go/{id}` anchor, never `wa.me`. (owner, slice prompt 2026-12-23; epics.md "Story 12.6")
- Part B (tiers API, then web) is not part of this batch. (owner, order A, C, B)

### Relayed answer 2026-12-24 (owner)

- Instruction: "merge PR" for pull request #423 (Part A); the root merged it at `f980946f`, all checks green. (owner, chat, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: The owner wrote "ensure story is done as well" with Parts C and B not built. Finish C and B then set `done`, set `done` now and move them out, or set `done` now and drop them?
- Answer: Finish C and B, then done: the story is set to `done` after the last part is merged; each code pull request is merged by the owner or on the owner's word. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Part C gate item 1: where do the contacts appear: restyle today's "Contact the organizer" section, or a button there that opens a sheet?
- Answer: Button opens a sheet (Recommended): a "Kontak (N)" button in the section opens the contact rows in a sheet on Part A's shared shell, as drawn. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Part C gate item 2: row names: as drawn, or today's role words plus "Utama"?
- Answer: As drawn (Recommended): "Pendaftaran via WhatsApp" marked "Utama", then "Kontak 2", "Kontak 3"; a phone-only first row reads "Pendaftaran via telepon". "Utama" goes to a registration contact first, WhatsApp before phone. A phone-only row gets no WhatsApp button. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Part C gate item 3: the trust line (the number row is deleted 1 day after the event, Story 12.8; the post text is blanked after 30 days, Story 12.8a)?
- Answer: At most 30 days (Recommended): "Nomor dari postingan publik penyelenggara. Dihapus dari FestDaily paling lambat 30 hari setelah acara." (and the EN equivalent). (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Pre-Coding Approval Gate for Story 12.6 Part C (web only; "Kontak (N)" button opening a sheet; rows as drawn; preview still ends in `/go/{id}`; number only on press; trust line "at most 30 days"; unit, accessibility and parity tests with CI on an early draft pull request; only the owner merges)?
- Answer: Approve
- Pre-Coding Approval Gate: APPROVED for Story 12.6 Part C; recorded in the story file. (owner, popup of the root session, 2026-12-24: "Approve")

### Relayed answer 2026-12-24 (owner)

- Question: Story 12.6 Part C code review, decision 1 of 1: the second action of a contact row (e.g. the 'Show number' / 'Copy' text button in RegistrationContactTile.tsx line 143) sets `text-xs` (12 px) on top of the shared ACTION class `text-[13px]`; the class merge keeps 12 px, so the 13 px is dead and the parity ledger may assume 13 px. Which size should the second action have?
- Answer: Keep 12 px (Recommended): the second action stays 12 px as built and as in the frame; remove the dead 13 px override. (owner, popup of the root session, 2026-12-24)
- Request: f90c514f-1ecd-49c3-821b-91ca3898b170#1

### Relayed answer 2026-12-24 (owner)

- Question: After that: 7 patch findings (sheet reopens by itself after empty-then-refill; late UNAVAILABLE after close is dropped; preview close-button focus counts as free; one weakened focus test; harness global querySelector; ledger reason mix-ups and dead keys; token-contrast labels) are written in the story file under 'Review Findings (Part C)'. How should they be handled? (4 deferred, 14 dismissed.)
- Answer: Apply every patch (owner, popup of the root session, 2026-12-24). Story status stays in-progress.
- Request: f90c514f-1ecd-49c3-821b-91ca3898b170#2

## Task scope of this run

- This run implements Part C only (Tasks C1 to C3 and the "Part C gate" block of the story file). Leave the Part B tasks unchecked and the status `in-progress`. The parity entries and screenshots of the contact sheet and message preview are part of this run (Task C1, AC 12, 13): use the `prototype-parity` skill; a registered entry is never red; `parity:report` ends with no unrecorded difference for every registration-sheet entry, Part A's included. Screenshots of the built app go to the session scratchpad `/tmp/claude-0/s/065528010540/scratchpad/shots-c/`, never committed. (owner, slice prompt 2026-12-23)

### Relayed answer 2026-12-24 (owner)

- Question: Part C code review, decision: the second action of a contact row is 12 px (a dead 13 px class under it). Keep 12 px or make it 13 px?
- Answer: Keep 12 px (Recommended); remove the dead 13 px. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Part C code review, round 1: 7 patches (4 deferred, 14 dismissed). Apply, leave, or walk through?
- Answer: Apply every patch. Story status stays `in-progress`. (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: Slice review of C6 (Part C): the 12 px of the second action also applies to the full-width "Tampilkan nomor" of a phone-only row. 13 px like the WhatsApp main button, or 12 px everywhere?
- Answer: 13 px (Recommended): a phone-only main button and the preview dialog's reveal button take 13 px; 12 px stays only for the second action beside a primary; a phone-only parity fixture is added. (owner, popup of the root session, 2026-12-24)

## Story C6

### Relayed answer 2026-12-24 (owner)

- Question: Slice C6 review (Story 12.6, Part C contact sheet). In `RegistrationContactTile.tsx` the 12 px size you chose on 2026-12-24 ("keep 12 px for the second action of a contact row") is applied to every 'Show number' button, including the main action of a row that is phone-only. That row's full-width primary button then reads 12 px next to a 13 px WhatsApp primary in the same sheet. No parity fixture covers it because every fixture row is WhatsApp. Which size should the phone-only primary 'Show number' have?
- Answer: 13 px like WhatsApp primary (Recommended): 12 px stays only for the second action beside a primary; a phone-only main row and the preview dialog's reveal button take 13 px; add a phone-only parity fixture. (owner, popup of the root session, 2026-12-24)
- Request: bc1563d3-408a-4a0c-88fb-5a5d84edbe26

### Relayed answer 2026-12-24 (owner)

- Question: Slice review of C6 (Part C): 8 patches, applied by the script's one fix round: keep them?
- Answer: Keep all 8 (Recommended). (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: PR #429 conflicts with master in `backlog.yaml` only (both sides added rows: ours two Part C review rows, master two rows from #393). Keep all four?
- Answer: Keep all four (Recommended). (owner, popup of the root session, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Instruction: "merge PR when CI is green", then "saya serahkan merge PR ke kamu" (the root session merges the code pull requests of this slice once CI is green; the Part B web pull request only after the API deploy is green). (owner, chat, 2026-12-24)

### Relayed answer 2026-12-24 (owner)

- Question: PR #429 conflicts with master again in `deferred-work.md` only (both sides added entries). Keep both sides, and for later conflicts too?
- Answer: Yes, and from now on: for added-lines conflicts in `backlog.yaml` and `deferred-work.md`, keep both sides without asking. (owner, popup of the root session, 2026-12-24)
