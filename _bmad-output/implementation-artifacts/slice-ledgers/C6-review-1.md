# Slice review 1 of C6 (Story 12.6, Part C diff `origin/master...HEAD`)

Mode: full (spec: the Story 12.6 file). Diff: 43 files, +1404 / -215. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (each read the three rule files: project-context, frontend-ui, testing). Only one story is in the slice, so cross-story checks reduce to: Part A surfaces used by Part C (`responsive-sheet.tsx`, one line changed) and the shared parity reasons file.

Owner answer applied (2026-12-24, popup of the root session): the phone-only primary and the preview dialog's reveal button take 13 px; 12 px stays for the second action beside a primary. Patch P1.

## Patches

- P1. `packages/ui/src/features/events/RegistrationContactTile.tsx:20,150`: `REVEAL_ACTION` (`text-xs`) is applied to every "Show number" button (origins `primary`, `secondary`, `dialog`). Make only origin `secondary` 12 px; origin `primary` (phone-only main row) and `dialog` use the 13 px of `ACTION`. Add a phone-only fixture row to `registration-contact-sheet-prototype-parity.ts` (and the preview entry for the dialog's reveal button) with its ledger entries. Why: the owner's 12 px decision covers the second action only; today the phone-only primary reads 12 px beside a 13 px WhatsApp primary, and no parity fixture sees it (all fixtures are WhatsApp).
- P2. `packages/ui/src/features/events/RegistrationContactPreviewDialog.tsx` (clearing of `data-dialog-initial-focus`, lines 43-86) and `RegistrationContactTile.tsx:114`: round-1 patch 3 required a test and none exists. Add the case: press Show number inside the preview, Tab to Close while the reveal is pending, assert focus does not move to the revealed block; and that a key or pointer press clears the marker. Why: the behaviour is unproven.
- P3. `packages/ui/src/features/events/RegistrationContactSection.test.tsx:77` (the shrink test and its sibling): round-1 patch 4 asked for a strict assertion. The first test accepts `body` or the dialog; the second clicks the non-focusable `h2` so no control holds focus. Put focus on a real control (a row action or the Close button), shrink the list, assert focus stays on it; a case that ends on `body` must be an explicit, named expectation, not an either-or. Why: neither test can fail when focus is wrongly moved.
- P4. `packages/ui/src/a11y/registration-contact-support.tsx:102-116` (`ContactSectionHarness`): round-1 patch 5 asked to scope the query to the harness root or open through a real click. It still runs a document-wide `querySelector(...).click()` in a layout effect and defaults `open = true`. Scope to the harness root (ref) and let a test choose a closed start; add one test that starts closed and opens by a real click. Why: a stray second section or a leftover tree gets clicked, tests asserting absence can pass vacuously, and every harness test starts with the sheet open.
- P5. `packages/ui/src/a11y/wcag-keyboard.test.tsx` and `wcag-screen-reader.test.tsx` (frontend-ui rule 7b and 7c): the new controls have no case. Add keyboard: Enter and Space on "Contacts (N)" opens the sheet, Tab stays inside it, Escape closes it and focus returns to the button; Escape on the preview closes the preview and leaves the contact sheet open (also add that assertion to `RegistrationContactTile.test.tsx`); the preview Close button. Add screen reader: the closed trigger ("Contacts (N)", haspopup, collapsed then expanded) and the preview dialog's name and Close. Why: the rule requires a case in all three suites for every new or changed control; only axe has them.
- P6. `apps/web/e2e/registration-contact-mock.ts:39,47` with `responsive-popups.spec.ts:241-253` and `responsive-overflow.spec.ts:104`: `longLabel` replaces the label of both rows, but the label is no longer rendered and is only compared to `'Register'`; so no row is the main row and the widest variant (mark chip beside the title, mint icon, yellow action) is never overflow-checked. Keep `label: 'Register'` on the first row and make the long fixture vary the message and the masked number. Why: the scenarios named "long label" test nothing long.
- P7. `packages/ui/src/features/events/RegistrationContactPreviewDialog.tsx:36-47`: the JSDoc of `RegistrationContactPreviewDialog` sits above `clearInitialFocusMark`. Move it back above the component and give the helper its own comment.
- P8. `_bmad-output/implementation-artifacts/12-6-open-a-sheet-...md:501`: stale text, says reason key `C_PREVIEW_DESC` is unused and the preview manifests use the frame's shorter description; the key was deleted in round 1. Correct the sentence.

## Decisions needed

None open. (The one question, the size of the phone-only primary Show number, was answered by the owner: 13 px, see P1.)

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 1 of C6 (Story 12.6 Part C) (2026-12-24)", backlog row FIND-261224-fkf (9 findings):

- Reveal guard lives in the tile; close, reopen and a second press sends a second reveal and loses the first notice (`RegistrationContactTile.tsx`, `press` / `inFlight`).
- A late UNAVAILABLE answer from an unmounted tile calls `onUnavailable` with a stale index; can show "no longer available" for the next event.
- Preview dialog: Cancel and Open WhatsApp moved into the scrolling body (short viewport).
- Sheet parity ledger: the desktop frame is the phone sheet, about 40 accepted offsets hide dialog layout regressions; the shadow entry sits under a "format" reason; no dark desktop variants; metric-dependent pinned values.
- Parity LABELS are hard-coded copies of `id.json` that differ from it.
- Positional selectors in both contact manifests.
- Popup route has no contact-sheet scenario in `responsive-popups.spec.ts`; the revealed overflow check runs inside the modal sheet only.
- Committed reasons cite internal decision-file paths.
- Placeholder rule and `'Register'` label match: already deferred by the Part C code review; nothing new.

## Dismissed

- Edge 2 (focus to `<body>` when a refetch empties the list without UNAVAILABLE): already in the Part C review's deferred section.
- Acceptance 6 and Blind 5, 6 (first row named by the literal `'Register'` label, "Contact 2" numbering): already deferred by the Part C review; numbering is pinned by a test and the dev notes record the reading.
- Blind 2 (type `RegistrationContactSectionLabels` not exported): `features/events/index.ts` re-exports both files; no defect.
- Blind 3 (`data-dialog-initial-focus` may not reach the DOM): `IconButton` spreads its rest props (`icon-button.tsx:21-29`); the missing test is P2.
- Blind 9 (spoken trust line asserted in the DOM only): already deferred by the Part C review.
- Blind 10 (harness `1 contacts available`, `closeDialog` and `sheetClose` share a string): test-only text and a harmless duplicate key.
- Blind 17 (`<mark>` announced as highlight, `[1]` marked): the regex part is already deferred; the announcement is the intended marking.
- Blind 18 (empty visible mask paragraph after reveal), Blind 19 (test heading match), Blind 21 (latent strict-mode name clash): no failing scenario found; the sheet has its own heading and the tests pin the sheet title.
- Blind 22 (no new contrast pairs): the pairs used (`brand-foreground`/`brand`, `pastel-foreground`/`pastel-mint`, `foreground`/`background`) are listed in `token-contrast.test.ts`; Acceptance Auditor confirmed no new pair.
- Blind 23 and Acceptance "checked and OK" items (no real data, no number in URL or attribute, locale parity, token-only colours, 44 px targets, `a11y-baseline.json` untouched): no finding.
- Edge 7 and 8 and 9 (checked, no defect): counts match rendered rows, the revealed number is cleared on close, the section remounts on event change.
- Acceptance 9 low (popup scenario) is deferred above; Acceptance 10 is P8.

Rules read: this session: project-context.md, frontend-ui.md, testing.md. Blind Hunter, Edge Case Hunter, Acceptance Auditor: each reported all three.

Result: patches
