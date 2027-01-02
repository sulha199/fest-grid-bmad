# Slice review 1 of C6 (Story 12.6, Part B web, diff `origin/master...HEAD`)

Mode: full (spec: the Story 12.6 file). Diff: 51 files, +1387 / -81 (Parts A, C and B API are already on master; this diff is the web pull request `s-C6-partb-web`: the "Harga" section, "Mulai dari" in the sheet and the side card). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (each a separate subagent; the first run stopped on a rate limit and was resumed).
Rules read: this session: `_bmad-output/project-context.md`, `project-rules/frontend-ui.md` (all of it, in parts), `testing.md`, `security.md`. Blind Hunter: project-context, frontend-ui, testing. Edge Case Hunter: project-context, frontend-ui (lines 1-40 only), testing (lines 1-24): partial, said so. Acceptance Auditor: project-context and testing only; its `frontend-ui.md` read failed on size and was not retried, so that layer did not check the diff against it (I did, in this session).
Owner decisions applied from `C6_review1.md`: the toggle has no `aria-expanded` (root decision under the autopilot delegation, marked as not an owner answer); the "ended" zone difference is recorded; the hashtags stay under Sources; the "Mulai dari" line follows the frame's order inside the status block. No decision of that file is contradicted.
Cross-story check: `orderRegistrationOptions` and `ResponsiveSheet` (Part A), `RegistrationStatusBlock` (Parts A and B) and the API fields (Part B API) are used consistently; the API turns a negative, fractional or out-of-range price into "no price" (`toServedEventTiers`), so the web needs no second guard. The toggle is remounted per event (`key={slug}` on `EventDetailView`). The schedule query selects every field `pickEventTierZone` reads.

## Patches

1. `packages/ui/src/features/events/EventActionPanel.types.ts:52`: the doc comment of `fromPriceText` says the line is "Drawn above the call to action in the side card". The code (`EventActionPanel.tsx:302`, `RegistrationStatusBlock.tsx:46`), the tests, `frontend-ui.md` and the gate put it under the button, inside the status block. Fix: reword the comment (found by Blind Hunter and Acceptance Auditor).
2. `apps/web/e2e/a11y.spec.ts:37-40`: the new `openSeededEventModal` docblock was inserted between the next-themes docblock and the function it describes, so that comment now sits above the wrong function. Fix: move the new docblock below the next-themes one's function (keep each docblock directly above its own function).
3. `packages/ui/src/features/events/EventTiersSection.tsx:88`: an ended row uses `border-ink/60` on `bg-muted`; `token-contrast.test.ts` has only `ink` on `background` and on `card` (lines 56-57), so this border pair is unchecked (frontend-ui.md Neobrutalist tokens: "add a new token pair there"). Fix: add the pair (`ink/60` on `muted`, UI 3:1 if the border is the only outline) or use the solid `border-ink` token.
4. `packages/ui/src/features/events/EventActionPanel.tsx:302` (standalone "Mulai dari" branch) and `EventActionPanel.register.test.tsx` (the side-card case at the diff's lines 1473-1503): only REGISTER with the registration present is tested. The standalone branch (a non-REGISTER primary, a pending read, or a failed read with `fromPriceText` set) has no case, so a double or missing line there would pass. Fix: add one case each for pending, failed read and a non-REGISTER primary, asserting exactly one `data-from-price`.

## Decisions needed

None open.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 1 of C6 (Story 12.6 Part B web) (2026-12-24)"; backlog row `FIND-261224-ej3` (7 findings; `backlog-check.py --only 17` clean; the full run names the row only in the board's old truth-debt list, which every row shares).

- `EventDetailWrapper.tsx` `tiersToday` hold: the "Harga" section is missing from server HTML and appears after hydration (layout shift on a cold open); the "ended" zone can differ from the API's for a few hours a day (recorded).
- `EventTiersSection.tsx` toggle count "(N)" includes ended rows; focus is not scrolled into view after "Ringkas"; the Free chip sorts first (addition to the gate).
- `todayIsoInZone` relies on `en-CA` giving `YYYY-MM-DD`; `startDate` is requested and never read.
- The "Mulai dari" paragraph exists in two copies (panel and status block) with the same class string, coupled by a negated condition.
- Test gaps: wrapper cases only for the page route (popup covered only by e2e that was not run), the sheet header line only from the side card, no `seed.ts` assertion of the five tiers three e2e specs wait for, loose label-parity checks in `mapper.test.ts`.
- Process: browser proof and the owner's screenshots (AC 13) were not run in the sandbox; setting `done` should wait for a green CI run.

## Dismissed

- Toggle state not reset when the event changes (Edge Case Hunter 1, Blind Hunter 6): `EventDetailView` has `key={slug}` (`EventDetailWrapper.tsx:1481`), so the section remounts with every event.
- `pickEventTierZone` may lack schedule fields (Edge Case Hunter 4): `queries.graphql` selects `stage`, `isDisplay`, `isMainSchedule` and `timezoneStatus` on the event's schedules.
- Negative, NaN or fractional price (Edge Case Hunter 2, Blind Hunter 8): the API drops them to "no price" before the web sees them (`toServedEventTiers`, recorded in the Part B API review).
- Invalid or non-ISO `endDate` treated as no end (Edge Case Hunter 3): the same rule as `computeDisplayFromPrice` and the API; the section and "Mulai dari" agree.
- "Mulai dari" also in the "Harga" card header (Acceptance Auditor 2): it is part of the mockup the owner approved at the Part B web gate ("A: 2 baris", `decisions/s-C6-partb-web.md`, "The mockup the gate saw").
- Toggle name changes with no `aria-expanded` (Blind Hunter checked, no finding): the root's recorded decision under rule 3 of Accessibility.
- Long label or price chip at 320 px (Edge Case Hunter 9): label and conditions use `break-words`, the row is `min-w-0`; the extreme case needs a price of ten digits, which the API range check forbids.
- Class-name assertions in the "from" line tests (Blind Hunter 4): jsdom cannot read computed style; the prototype-parity run is the real check.
- `git status` shows the previous `C6-review-1.md` (Part B API review) deleted in the working tree (Acceptance Auditor 8): this file replaces it at the path the prompt names; the old text stays in git history.
- `fix-codegen.js` and `seed.ts` changes: justified, fictional data only.

Result: patches
