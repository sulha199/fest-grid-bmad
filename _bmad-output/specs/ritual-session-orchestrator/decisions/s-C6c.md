# Decisions for batch s-C6c (slice C6c, Story 12.5a: the Register call to action)

Handed to every child of the batch with `--decisions <this file>`. A child applies what is written
here without asking, and asks about everything else. All lines are from the owner's slice prompt of
2026-12-23 unless they say otherwise.

## For every story in this batch

- Base branch (updated 2026-12-23): the owner merged PR 367 (the neobrutalism prototype branch) into `master` (merge commit ca72bfc), after `claude/s-C6c` was created from its head 1f5a293; the branch `claude/eager-newton-5d9ld6` is gone. The code pull request now targets `master`, and the theme is on `master`. (verified on GitHub; replaces the owner's stacked-base line of the slice prompt, which had nothing left to stack on)
- A review of this story's code diffs against the story's own baseline commit or `origin/master` (which now holds the prototype). (follows from the merge of PR 367)
- Never merge any pull request: not this batch's code pull request, not the status pull request. The owner merges. (owner, 2026-12-23; the status pull request also by the owner's popup answer of 2026-12-23)
- Before every commit too, pull `master` first: `git fetch origin master`, then merge `origin/master` (never rebase), then commit. (owner, 2026-12-23: "pastikan pull master sebelum commit")
- Before every push merge `origin/master` into the branch (merge, never rebase); check that the merge succeeded. (owner, 2026-12-23; the second branch of that rule is gone with PR 367)
- The status checkpoints (story file at `ready-for-dev`, then the `in-progress` row) are built from a fresh `origin/master` in their own pull request with nothing else in it. (owner, 2026-12-23; CLAUDE.md section 6)
- The repository is public: no real post URLs, captions, account or event names, phone numbers, keys or tokens in any committed file or PR text. Fictional fixtures and prototypes only. (owner, standing rule)
- No production database, no AWS, no writer credential, no paid scrape, no Gemini run. (owner, standing rule)
- Web only: no GraphQL schema change, no database change. `pnpm --filter web run check:graphql-skew` passes with no new exception. If a schema change turns out to be needed, stop and escalate. (owner, 2026-12-23)
- Verification before each report: `packages/ui` and `apps/web` vitest and eslint; `apps/web` tsc (baseline 51 errors, no new one); `packages/visual-audit` lint and the manifests; then CI on the pushed commit. Never a loosened rule, tolerance, skip, retry or raised baseline to get green. Manual device checks and real-data checks stay "NOT done" unless someone really ran them. (owner, 2026-12-23)
- Story status: never set `done`; the owner decides. (owner, standing rule)
- Out of scope, never touch: Story 12.4a, Story 12.6 (the sheet), any local slice, extraction code. (slice manifest, slice C6c holds 12.5a only)

## Shared references

- `_bmad-output/planning-artifacts/epics.md`, "Story 12.5a: Read the registration options and show the Register call to action in the bar"
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` (registration and call to action parts) and `sprint-change-proposal-2026-12-17-registration-link-rule.md`
- `_bmad-output/planning-artifacts/event-registration-cta-handoff-2026-11-20.md` (the state table of the action bar)
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` and `epic-11-readiness.md` (carry their corrections)
- `_bmad-output/project-context.md`, block "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)", and `_bmad-output/project-rules/frontend-ui.md` (read the copy on this branch: it is newer than master's), `testing.md`, `security.md`
- `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/README.md`, frames `frames/detail-mobile.html` and `frames/detail-desktop.html`
- `packages/visual-audit/manifests/event-action-bar-neobrutalism-prototype-parity.ts` and `event-title-block-prototype-parity.ts`

## Story 12.5a

- Correction to the epic text: the event modal's footer is no longer the cream `footer` row. Since 2026-12-23 the modal uses the same bar as the phone (`EventActionPanel variant="bar"`, `className="lg:flex"` overriding its `lg:hidden`) at every width, and its header is the floating card (`EventPageHeader variant="modal"`, no Close button). So "bar, side card and modal footer" means: the bar (phone, and the modal at every width) and the side card (page, from `lg`). The `footer` variant is unused by the modal; do not build for it. See `frontend-ui.md`, bullet "The event modal is a flex column". (owner, 2026-12-23)
- The bar already supports `statusLine` (one row: status left, call to action right, 70 px). The prototype's small caption "STATUS PENDAFTARAN" above the status line, and the yellow chip "PENDAFTARAN DIBUKA" in the chip row of the title block, belong to this story. What the chip says is decided at story creation: ask the owner. (owner, 2026-12-23)
- Parity gate: use the `prototype-parity` skill. Target frames are `detail-mobile` and `detail-desktop`. Re-run the registered manifests the classifier lists; update the changed ledger entries (accepted or open, pinned to live and reference values); never widen a tolerance. (owner, 2026-12-23)
- Theme: tokens only (`bg-brand`, `bg-secondary`, `border-ink`, `shadow`, `BUTTON_PRESS_CLASS`, `z-chrome`), no hard-coded hex; text floor 11 px for badges and 12 px for other small text (A-9 and A-11 only where already recorded); dark mode (`.dark`) works. (owner, 2026-12-23)
- File ownership (the prototype session does not touch these; this batch owns them): `apps/web/src/features/events/EventDetailWrapper.tsx` and its test; `packages/ui/src/features/events/EventActionPanel.tsx`, `EventActionPanel.types.ts` and their tests; the title block (chip row) in `packages/ui/src/features/events/EventDetailView`; also `queries.graphql`, the registration hook, locales, `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts`, a11y suites. Changes to other files stay minimal and are named in the report. (owner, 2026-12-23)
- After each finished visible element: screenshots at 390, 768 and 1280 px, light and dark, page and modal, with fictional data. (owner, 2026-12-23)
- Pre-Coding Approval Gate: APPROVED by the owner personally (popup of the root session, 2026-12-23), with: (3) the bar growing from 70 px to about 76 px, about 92 px for a low-confidence option, is accepted (measure and record the real numbers; the skeleton stays 64 px); (4) the bar's left side is registration first, LIVE only as the fallback, confirmed by the owner; (7) one new named exemption in the outbound-link ratchet for the low-confidence link to the original post is approved, raising the pinned ceiling from 10 to 11; all other gate points as written in the story, except point 12: the code pull request targets `master`, because PR 367 is merged.
- Questions the pipeline relays are answered by the owner's prototype session, https://claude.ai/code/session_017bH8XBE4yGTQco7hh2CP5W, on the owner's delegation (owner, 2026-12-23: "Delegasi pertanyaan ke" that session). The root records each such answer with this provenance. Kept with the owner unless the owner says otherwise: the Pre-Coding Approval Gate, a change to an acceptance criterion, scope or architecture, any merge.

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a: what should the yellow registration chip in the title block's badge row say? Facts: the prototype chip reads "PENDAFTARAN DIBUKA" with a pulsing dot. The web now reads each schedule's stored `stage` (Story 11.4 and 11.25 are done), so a row with `stage = registration` and real dates gives a registration window. A row with a dummy date gives no window. The Register button itself does not depend on the window (owner deviation of 2026-12-04).
- Answer: Open only (Recommended) -- owner's own answer (2026-12-23, given in the prototype session chat, relayed to the root): the chip says only "Pendaftaran dibuka" (with the pulsing dot as the prototype), shown only while a registration-stage row with real dates is running now; otherwise no chip. No 'opens soon' or 'closed' state, and the chip never shows just because the Register button shows.
- Request: 65c36254-898e-4fd4-8264-7894833b9dbe#1

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a, action bar: the prototype bar shows a small caption "STATUS PENDAFTARAN" over a status line ("Terbuka s.d. 11 Nov") on the left, with the Register button on the right. Today the bar's status line is only the LIVE text ("Sedang berlangsung · s/d {date}"). When Register is the primary and the event is also LIVE, which status does the bar's left side show? (The caption is built at 12 px, not the prototype's 10 px, because of the text-size floor.)
- Answer: Registration first (Recommended) -- answered by the prototype session on the owner's delegation. The order 'registration first, LIVE as fallback' is that session's reading of the prototype frames, not a recorded owner decision: list it as an assumption in the Pre-Coding Approval Gate so the owner can reverse it.
- Request: 65c36254-898e-4fd4-8264-7894833b9dbe#2

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a: the epic text says Register stays on the bar even when registration has closed, because the web could not know the window. It can now (registration-stage rows). Should that change?
- Answer: Keep Register (Recommended) -- answered by the prototype session on the owner's delegation; source: epics.md Story 12.5a, owner deviation of 2026-12-04. Note in the story, as an open point for the owner, that the web can now read the stage, which weakens the reason for that deviation; build keeps Register.
- Request: 65c36254-898e-4fd4-8264-7894833b9dbe#3

Provenance of the three answers above: #1 is the owner's own decision (1A, answered in the prototype session's chat). #2 and #3 were answered by the prototype session on the owner's delegation, not by the owner personally; #2's order is that session's reading of the prototype and goes back to the owner at the Pre-Coding Approval Gate.

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a: an event can have two or more link options. The epic says the primary is chosen by a pure rule and the others go "in the bar's kebab until Story 12.6 adds the sheet", and "the kebab is not rendered with fewer than two items". But the bar has no kebab now: since Story 12.5 (layout fix L8) the "More actions" kebab (Correct data, Report) sits in the page header row and the modal header, at every width. Where do the other options go until Story 12.6?
- Answer: Primary only for now -- owner's own decision (2026-12-23, answered 'C' in the prototype session's chat; the root checked that transcript). Until Story 12.6 the bar and the side card show only the primary option; the other options are NOT rendered anywhere (no bar kebab, no header menu rows, no new button). This replaces the AC clause 'in the bar's kebab': record it in the story as the owner's decision and name it at the Pre-Coding Approval Gate (non-primary options appear only with 12.6). All options are still read and the primary is still chosen by the pure rule in packages/domain; an organizer with two or more links shows only one for now.
- Request: b616fc9d-d22f-4827-8195-964165eb8e4c#1

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a, host visibility: every registration action must show its destination host (trust line, AD-57), plus the caution text for a shortener or link hub, and the low-confidence mark with a link to the original post for an option read from an image. The prototype's one-row bar (status left, button right, 70 px) has no room for any of that, and the owner chose on 2026-12-21 to keep "Opens Google Maps" out of that row (it stays in the accessible name). For a Register link the host is the only hint where the tap leads. How should the phone bar and the modal bar show it?
- Answer: Host line in left block (Recommended) -- answered by the prototype session on the owner's delegation; sources: epics.md Story 12.5a AC (host visible next to every registration action, low-confidence mark with a link to the original post) and prototype-parity protocol.md 'Who wins' rows 2 and 5 (ledger entries 'accepted', citing the AC and AD-57, pinned to measured values; the 76/92 px figures are estimates, measure them). Conditions: the host, caution and mark text stays at least 12 px; no 44 px target shrinks (the 40 px Register button of the prototype bar is an existing ledger entry, do not widen it); record the skeleton-to-bar height difference in the story; state 'the bar grows from 70 px' as its own point of the Pre-Coding Approval Gate so the owner can reject it. The phone and the modal share one bar, so this is one design for both.
- Request: b616fc9d-d22f-4827-8195-964165eb8e4c#2

Provenance of the two answers to request b616fc9d: the first (4C, primary option only until Story 12.6) is the owner's own decision, given in the prototype session's chat, and it replaces the AC clause "in the bar's kebab". The second (5A, host line in the bar's left block) was answered by the prototype session on the owner's delegation; its bar height growth goes back to the owner at the Pre-Coding Approval Gate.

## Story 12.5a, code review 1 (owner's popup answers of 2026-12-23)

The review wrote 2 decision points and 6 patches into the story file under "Review Findings". The owner answered all of them; apply these without asking again.

- Bar height: shorten the layout toward the approved ~92 px (the post link on the mark's line, a shorter mark text), re-measure at 320 and 390 px and record the numbers in the story. The measured 114/130 px (low-confidence) and 96/144 px (caution) are not accepted. (owner)
- Pending skeleton: keep as built. The skeleton stays until the read settles or fails twice (up to about 16 s); record it as accepted. No cap, AC 1 unchanged. (owner)
- Patches: apply every one of the six now. The parity ledger and the real-app screenshots are applied only if a browser run works in this sandbox; otherwise leave them open, untick the boxes that claim them and say NOT done. (owner)

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a code review (diff origin/master...HEAD, 49 code files): first decision. The low-confidence Register bar measures 114 px at 390 px (130 px at 320 px) and the caution case 96 / 144 px. The Pre-Coding Approval Gate approved about 92 px for a low-confidence option. What now?
- Answer: Shorten layout (Recommended)
- Request: 504b50eb-668b-495a-8a77-f91435478422#1

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a code review, second decision. While the registration read is pending (up to ~16 s: 8 s timeout plus one retry) the bar's primary slot is a skeleton, so Directions and Add to Calendar are missing and a LIVE bar loses its status row. Keep that, or cap it?
- Answer: Keep as built
- Request: 504b50eb-668b-495a-8a77-f91435478422#2

### Relayed answer 2026-12-23 (owner)

- Question: Story 12.5a code review: 2 decision-needed (above), 6 patch findings written to the story file under 'Review Findings' (chip is coral not yellow; no parity ledger entries for the Register state; no real-app screenshots or Playwright cases though Task 8.3 is ticked; 44 px target of the 'View original post' link; REGISTER with no registration data renders no primary; chip on an ended event), 0 deferred, 13 dismissed. How should the patches be handled?
- Answer: Apply every patch
- Request: 504b50eb-668b-495a-8a77-f91435478422#3

## Story 12.5a, after the real-app screenshots (owner's popup answers of 2026-12-23)

- The follow-up items (real-app screenshots, Playwright cases, parity entry) are done by the root session itself. (owner)
- Window rule: drop the `displayIsDummy` condition (the database sets it on every displayed registration row). AC 8 changed. (owner: "Perbaiki")
- Bar: option B, the host inside the button, in a small font, "misal 8px", with space between the two lines; the registration status is the chip's only. AC 6 changed. (owner)
- Merge conflicts with master (backlog.yaml; the title block and visual-audit package.json): resolve as unions. (owner: "Gabungkan")

## Close (owner, 2026-12-23)

- Story 12.5a is `done`; the root session merges PR 408 once its required checks are green. This replaces the earlier "never merge" and "never set done" lines, for this pull request and this story only. (owner, in chat: "set done dan merge sekarang")

