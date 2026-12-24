# Slice review C6, round 1

Scope: Story 12.6 Part A (the only story of the slice), `git diff origin/master...HEAD`. Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents). No code changed by the reviewer.

Rules read: this session: `_bmad-output/project-context.md`, `_bmad-output/project-rules/frontend-ui.md` (lines 1-42 in full, the rest by the reviewers), `_bmad-output/project-rules/testing.md`. Blind Hunter: testing.md, frontend-ui.md (bullets at lines 28, 38, 40 only). Edge Case Hunter: project-context.md, frontend-ui.md (lines 1-30 only), testing.md. Acceptance Auditor: frontend-ui.md (lines 38-57 only), testing.md, security.md (first read failed on size, not re-read; the diff touches no auth, API route or user data). So frontend-ui.md was only partly read by every layer; that is a gap of this review.

## Patches

1. `_bmad-output/project-rules/frontend-ui.md:40` — the Register bullet still says "`useRegisterPrimaryOption` keeps data only for the same event id"; Story 12.6 renamed the hook to `useRegisterOptions`. The rule file is authoritative and now names a symbol that does not exist. Change the name in that sentence.
2. `packages/ui/src/a11y/wcag-keyboard.test.tsx:662-700` and `wcag-screen-reader.test.tsx` (trigger case) — the new keyboard and screen-reader cases for the options button and the sheet run only through `RegistrationSheetHarness`, which renders `variant="aside"`. Only the axe suite loops over bar, aside and footer. The phone bar (stacked layout, popup `lg:flex` override) has no Tab, Enter/Space or spoken-name case for the "Choose registration (N)" button (AC 11, frontend-ui.md accessibility: a case per changed control and surface). Run the trigger cases per variant (`bar`, `aside`).
3. `apps/web/src/a11y/token-contrast.test.ts:47-50` — the new pair `foreground` on `muted` already exists (line 70), and its text ("row chip on a muted fill") describes the wrong colours: the closed chip is `bg-muted text-muted-foreground` (`RegistrationOptionRow.tsx:44`), a pair that already exists (line 41). Remove the duplicate entry and correct the comment so it names the pairs the row really uses, each with its existing line.
4. `apps/web/src/features/events/EventDetailWrapper.tsx:752-753` (`sheetOpen`) — `sheetOpen` is derived from `registrationSheetEventId` plus guards (`!registrationPending`, `timeState !== "ENDED"`, `rows >= 2`), but the stored id is cleared only on an event change or when the count drops below 2. When a guard turns false (the event turns ENDED on the clock tick, or the read goes pending) and later true again, the sheet reopens by itself, with no user action. Clear the stored id when `timeState === "ENDED"` or `registrationPending` (a third effect, or one effect with all three conditions).
5. `packages/domain/src/events/pick-primary-registration-option.test.ts:35` — the safe-label rule changed from `label !== ''` to a trimmed check, so a whitespace-only label now loses to a real label when the primary is picked (Story 12.5a behaviour change). The new case lives only in `order-registration-options.test.ts`. Add a whitespace-label case to the pick test so the primary's rule is pinned where Story 12.5a pinned it.
6. `_bmad-output/implementation-artifacts/12-6-open-a-sheet-for-several-registration-options-and-show-the-tiers-and-the-from-price-beside-the-buttons.md` (AC 3, Tasks 4.2 and 5.3, the file plan, Completion Notes deviation 2) — the story text still uses `RegistrationOptionsSheet` and `onOpenRegistrationOptions` (code: `RegistrationSheet`, `onOpenRegistrationSheet`); deviation 2 says AC 5 puts the post link "under" the action, while AC 5 says "above it, as frame `sheet-phone-two-options` does", and the code matches the AC. The stale text will mislead Parts C and B. Update the names and delete or correct deviation 2.

## Decisions needed

None. The owner's extract covers the sheet, the closed-row link, the delivery order and the "from" rule; none of the findings contradicts it.

## Deferred

Written to `_bmad-output/implementation-artifacts/deferred-work.md`, section "Deferred from: slice review of C6, story 12-6 Part A (2026-12-24)", and registered as backlog row FIND-261224-sd3 (7 findings):

- `packages/ui/src/core/responsive-sheet.tsx:49-54` — the overlay stops touch events only; mouse and pen pointer events still reach the wrapper (AC 3 names both). Deliberate so an overlay click closes the sheet; unpinned.
- `apps/web/e2e/registration-sheet-mock.ts`, `responsive-popups.spec.ts:247-257` — no browser case for a closed event (dimmed row, "Open link anyway"), for a source post (low-confidence post link), or for the sheet inside the popup at 320 x 568; the browser suites have not run on the final code after the review patches. CI is the proof.
- `responsive-sheet.tsx` `headerTone` card branch and `subtitle` — no Part A caller; Part C and B scaffolding.
- `EventDetailWrapper.tsx:690-698` — the heading keeps `tabindex=-1` if `focus()` is refused.
- `EventDetailWrapper.test.tsx` — the existing tests are re-indented into a new `describe` (about 2,600 diff lines); noise for review.
- `registration-primary.test.ts:48-60` — `[a, b]` destructuring is the reverse of the asserted order.
- `registration-window-state.ts` — one ended and one future registration row gives UNKNOWN; a row without a start date counts as qualifying.

Already deferred by the per-story review (not repeated): the unreachable loading skeleton, the `./features/events/RegistrationSheet` subpath export, the placeholder parity canaries, the post link being the event's `originalPostUrl`, the UNKNOWN or wrongly CLOSED window for a vendor-audience event, unparseable dates.

## Dismissed

- Blind Hunter, "closed-row contrast pairs missing" — `muted-foreground` on `muted` (`token-contrast.test.ts:41`), `foreground` on `background` and the others exist; only the new entry is a duplicate (patch 3). The decorative handle `bg-brand-foreground/35` carries no text.
- Blind Hunter, `bg-black/50` and arbitrary text sizes — `blocking-loader.tsx` uses `bg-black/50` and `dialog.tsx`/`sheet.tsx` `bg-black/80`; 11 px meets the floor. Sheet shell duplicating `dialog.tsx` was the story's decision (no overlay primitive in `packages/ui`).
- Blind Hunter, `sprint-status.yaml` inconsistent — the 12.6 row was already `in-progress` on master (status PR); only `last_updated` moves in this diff, as the rules require.
- Blind Hunter, `compareRegistrationOptions` extra export — covered by the 100% domain gate through `orderRegistrationOptions`; harmless.
- Blind Hunter and Edge Case Hunter, same chip on every row / aria-label omits the chip or closed text — specified by the owner (one chip of the event's window, the same on every row); the closed text is in the row content and the name starts with the visible label.
- Edge Case Hunter, count below 2 closing the sheet on a transient 0 — `keepAcrossEvents` is false only across events; a refetch of the same event keeps its data, so count does not drop to 0.
- Edge Case Hunter, panel variant mapping to `footer`, missing-prop fallback to the single anchor, two mounted wrappers — the props are always set together by the one wrapper; a second mounted instance holds its own state and cannot open both sheets. No defect shown.
- Edge Case Hunter, whitespace/`undefined` label throwing — the mapper normalises `label ?? null` and the type is `string | null`.
- Acceptance Auditor, CI-green claim predates review fixes — recorded by the dev as open ("NOT done"), and the CI run on the pushed final commit is the owner's rule; covered in Deferred.
- Frame-vs-code differences listed as open parity entries (six questions in Completion Notes) — owner questions already recorded in the story; no new finding.

Result: patches
