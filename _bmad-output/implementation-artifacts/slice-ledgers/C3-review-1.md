# Slice review 1 of C3

Diff: `git diff origin/master...HEAD` (25 files, +493 / -22; the web and UI half of Story 11.13 and one backend ratchet test). Spec: Story 11.13 (AC 17, AC 20). Decisions file read (`C3_review1.md`): it holds only the standing batch rules and the shared references, and no question below needed it.
Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran, none failed).
Rules read, this session: `_bmad-output/project-context.md`, `project-rules/frontend-ui.md`, `project-rules/testing.md`, `project-rules/backend-database.md` (`security.md` not read: no auth, user-data or API-route code in the diff).
Rules read, per reviewer: Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported all four files above.

Cross-story check: the slice has one story in two parts (backend PR 1, already on master; web PR 2). The web documents match `events.graphql` and `extraction.graphql` (every field exists, and `highlight` and `highlightItems` are selected only in `getEventBySlug` and `PostReextractionPreview`, both named in `ALLOWED_DOCUMENTS`). Every `apps/web` consumer of `selectDisplaySchedule`, the list view and `mapCalendarSchedules` reads through documents of `features/events/queries.graphql`, and all of those select the five display fields. Only `corrections.graphql` and `duplicate-events.graphql` select schedules without them, and they feed no list or calendar. No mechanism is built twice beyond the list and calendar fallback rule, which is covered by a closed per-story item below.

## Patches

None.

## Decisions needed

None.

## Deferred

All items below were already deferred by the per-story review of PR 2 (FIND-261213-tww, `deferred-work.md`). Nothing new is deferred in this run, so no `deferred-work.md` entry or backlog row is added.

- `packages/ui/src/features/events/EventListView.tsx:81-83`, `packages/ui/src/hooks/useWeeklyCalendarController.ts:76`: a dummy display date (`displayIsDummy`) is shown with the real start and end times and the real schedule timezone. Invisible until Stories 11.4 and 11.14 ship; handed to 11.14.
- `EventListView.tsx:80`, `useWeeklyCalendarController.ts:74-75`: a display start with a null display end takes the real end (the SQL range falls back `displayEnd -> displayStart -> eventEnd`). The same fallback exists in `selectDisplaySchedule`, and stored data holds both together (generated columns), so it is not reachable today.
- `useWeeklyCalendarController.ts:60`: My Calendar drops a user-added schedule with `isDisplay === false` (AC 20 says drop; owner to confirm when 11.4 produces non-event rows).
- `EventDetailView.types.ts`, `EventDetailWrapper` (ICS, main schedule): the detail view does not filter `isDisplay === false`; Story 11.25.
- `highlight-items-list-documents.ratchet.test.ts`: it scans `.graphql` files only, so a document in a template string would bypass the rule (pre-existing, noted in its header).

## Dismissed

- `EventListView.tsx:~65-83` vs `useWeeklyCalendarController.ts:58-76` (Blind Hunter, Edge Case Hunter): an event whose rows are all `isDisplay: false` leaves the calendar but renders a card with an empty date in the list. The default list hides such an event on the server (`buildDefaultEventVisibilityConditions`), so the payload is not produced; closed in the per-story review.
- `selectDisplaySchedule.ts` flagged-mode test `isDisplay !== undefined` and null (Edge Case Hunter): `Schedule.isDisplay` is `Boolean!` in `events.graphql`, so the web never receives null.
- `mapper.ts:98-102` passes the display fields without `?? null` (Blind Hunter): `undefined` means "older payload" by design and keeps the real-date mode; the list and calendar tests pin it.
- `reextract-preview-result.tsx:143-160` hard-coded `(isDisplay: …)`, raw highlight, `key={i}`, no label, no axe case for the new `<p>` and `<ul>` (Blind Hunter, Acceptance Auditor): AC 20 says "shown raw, no new label, no locale key", the moderator preview is outside the Accessibility scope list of `frontend-ui.md`, and the per-story review dismissed it.
- Five more columns on `getEvents` and the detail read, and `highlight` shipped unrendered in `getEventBySlug` (Blind Hunter): `stage`, `isDisplay` and `display_*` are stored or generated columns read by the optimized select, with no per-row resolver (AC 17); `highlightItems` is batched and requested only in the detail and preview documents, which the ratchet pins.
- `apps/web/fix-codegen.js:29` lazy regex (Blind Hunter): the same pattern as its neighbours, and codegen and build pass; per-story dismissed.
- Four near-identical optional-field blocks in `packages/ui` type files (Blind Hunter): each surface has its own structural shape by design (AD-58); a shared type would couple the list, calendar and detail props, and the story names no such shape.
- Archive query consumer may not use the display dates (Edge Case Hunter): `archive-content.tsx` renders through `EventListView`, which reads them.
- `packages/domain` 100% coverage of `selectDisplaySchedule` and `compute-display-flags` (Blind Hunter): outside this diff (PR 1, already on master and reviewed there).
- Preview test "older stored result" may not lack the fields (Blind Hunter): `makePreview()` builds events without `highlight`, `highlightItems` and `isDisplay`, and the test asserts no block renders.

Result: clean
