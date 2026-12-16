# Slice review 1 of C6a (Story 12.5, with the 12.5b slot it builds on)

Diff: `git diff origin/master...HEAD` (58 files; 4302 lines under `apps/` and `packages/` went to the three reviewers). Mode: full, spec = the 12.5 story file plus the 12.5b story; owner decisions from `mailbox/context/C6a_review1.md` applied (G1, G2 option A, RD, D2 temporary, RV6). Per-story review items were not repeated.

Rules read: this session read `_bmad-output/project-context.md`, `project-rules/frontend-ui.md`, `project-rules/testing.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported "Rules read:" with the same three files. `security.md` was not read (no auth, user-data or API-route code changed).

## Patches

1. `packages/ui/src/features/events/EventDetailSkeleton.tsx:15-23` (with `apps/web/src/features/events/EventDetailLoading.tsx:23` and `EventDetailWrapper.tsx:1152`): the loaded page route at `lg` now stacks media above details (`stackMediaAboveDetails`, one column, `EventDetailView.tsx:277-311`), but both page loading states (Suspense fallback and the wrapper's own `isPending` view) still draw the old `lg:grid-cols-5` image-left skeleton next to the 352 px aside skeleton, and without the sticky `h-14` header row. Why: the skeleton rule ("single source of truth", "keep skeletons in sync") and AC 11 (no layout shift). Fix: give the skeleton a stacked variant used by the page route, add the header row placeholder, and a test that pins the match. Verified in code (the prop is only passed from the wrapper at line 1001).
2. `apps/web/src/features/events/EventDetailLoading.tsx:15-33`: the Suspense fallback with `claimBottomBar` claims the slot (tab bar hidden below `md`) but renders no Back control, so a phone visitor in a slow cold load or a Next/Previous re-suspend has no way out. Why: AC 17 (Back in every state, including loading) and 12.5b AC 8 (the page supplies its own exit once the slot replaces the tab bar). Fix: render the Back control in the fallback (the same header row as the wrapper) and add a test.
3. `apps/web/src/a11y/wcag-automated.test.tsx` and `packages/ui/src/a11y/wcag-keyboard.test.tsx` (no case exists): the new sticky page header (Back, Previous, Next as round icon buttons with a 44 px pseudo-element hit area, `EventDetailWrapper.tsx:1109-1146`) has unit tests only. Why: `frontend-ui.md` Accessibility rule 7, every new or changed control gets axe, keyboard and screen-reader cases. Fix: add the cases (names, Tab order Back, Previous, Next, with and without list context).
4. `apps/web/src/features/events/EventDetailWrapper.tsx:78,1130`: `PAGE_HEADER_SELECTOR` is `[data-testid="event-page-header"]` and drives the scroll-padding save and restore. A build or test tool that strips `data-testid` silently breaks the restore. Fix: use a plain `data-event-page-header` attribute (keep the test id if the tests want it).
5. `packages/domain/src/events/resolve-event-actions.ts:63`: `schedule.locationKeywords ?? locationKeywords` treats an empty array on a schedule as "has keywords", so the event-level online-only keywords are ignored for that schedule (a place may be offered or lost wrongly). Verified in code. Fix: `schedule.locationKeywords?.length ? schedule.locationKeywords : locationKeywords`, and add the `[]` case to `resolve-event-actions.test.ts` (100% branch gate).
6. `packages/ui/src/features/events/EventActionPanel.tsx:221`: the aside skeleton is a fixed `h-40` (160 px), but the real card is about 132 px with the Add to Calendar primary (no trust line, no Calendar button) and shorter still for an ended event, so the sticky column changes height on swap. Why: AC 11 and the skeleton rule; the story's test compares only the bar and footer. Fix: take the skeleton height from the resolved primary where it is known, or use the common case with a test for each variant.

## Decisions needed

None.

## Deferred

Written to `_bmad-output/implementation-artifacts/deferred-work.md`, section "Deferred from: slice review 1 of C6a (story 12.5 with 12.5b), 2026-12-16", and registered as backlog row FIND-261216-zy8 (`scripts/backlog-check.py --only 17` is clean).

- `packages/ui/src/features/events/event-action-time-state.ts:40-52`: overnight end time without an end date, NaN dates, no `event`-stage row, and date-only starts reading LIVE from 00:00 (the last is pinned by a test; D2 is temporary by the owner's answer RA).
- `EventDetailWrapper.tsx:113-117` and the `AppShell.tsx` scroll-padding effects: save order depends on mount order during Next/Previous overlap.
- `EventDetailWrapper.tsx:829-843` and `share-event.ts`: no in-flight guard on Share; `AbortError` check uses `instanceof Error`.
- `EventActionPanel.tsx` fixed heights with a truncated trust line at 200% text zoom (the 64 px height is owner-fixed by RD item 4).
- `resolve-event-actions.ts:63`: hybrid and multi-venue events always use the event-level place.
- `AppShell.tsx` slot: dev error on a legitimate overlap claim, one-frame tab-bar flash on cold load, `md` to `lg` gap.
- Tests: the e2e owner-fix block only runs the Add to Calendar fixture, so the G2 Directions-inside-primary layout and trust-line spacing have no browser proof; `a11y.spec.ts` skips the live case when its card is missing; a real 50 ms sleep in `EventDetailWrapper.test.tsx`; class-string assertions.
- 12.5b story text still says 3.5 rem and a style-free slot (documentation).

## Dismissed

- `EventDetailWrapper.tsx:1228` `barNode` claims the slot on a not-found page: the hidden (line 751) and not-found (line 768) views return before `barNode`; confirmed by reading the code. The edge reviewers' worry was a refactor risk only.
- `EventDetailWrapper.tsx:1432-1441` calendar focus return after a viewport change, and the `onDirectionsOpen` event argument: no defect shown.
- `event-action-time-state.ts:47` skeleton forever if the viewer zone never settles: `useViewerTimezoneState` is existing code outside this diff and settles on mount; not shown to hang.
- `EventActionPanel.tsx` four variants mounted at once (Blind Hunter 10): intended by the rule "one variant visible, the others `display: none`".
- Locale naming of "Favorite" and "Calendar" (Blind Hunter 40): the owner chose these names (G12.5 point 4).
- Analytics events `event_directions_opened` and `event_shared` without a registry (Blind Hunter 43): payload is id and method only, no URL; no registry exists in the diff scope.
- Test-only route `test-bottom-bar` in the app tree (Blind Hunter 27): same pattern as the existing `test-job-progress`, gated by `E2E_FAKE_AUTH`.
- Stale `isFavorited` props removed from `EventDetailViewProps` (Blind Hunter 39): the monorepo type check and the per-story review cover the callers; no `visual-audit` use found by the reviewer.
- Hand-rolled "More actions" menu and calendar dialog (Blind Hunter 42): pre-existing pattern, not extended in kind by this diff.
- 12.5 and 12.5b "same height" contradiction (Acceptance Auditor): owner-approved by RV6 and recorded in the 12.5 story; only the 12.5b prose is stale (deferred as documentation).

Result: patches
