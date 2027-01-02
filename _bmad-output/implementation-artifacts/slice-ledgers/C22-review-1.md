# Slice review C22, round 1

Scope: `git diff origin/master...HEAD` (62 files, +4782/-18), Story 16.8 only. Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents). Rules read: this session read project-context.md, frontend-ui.md, testing.md, security.md. Blind Hunter and Acceptance Auditor report the same four files. **Edge Case Hunter did not read frontend-ui.md** (its first read failed on size and was not retried), so no frontend-ui rule was checked by that layer. Per-story rounds 1 and 2 (21 items) were not repeated. Owner rule applied: patch findings are left as action items.

## Patches

1. `apps/web/src/features/scout/ScoutFilterEditorConnected.tsx:186-200` (`handleSave`), render-phase reset at `:86` — The create-or-update choice, Delete and the id sent come from the live `filter` prop, while draft and baseline are frozen at open. If the parent's `filter` becomes `null` while `open` (the list refetch no longer holds it, deleted on another device), Save takes the create path and silently makes a NEW filter; if the parent swaps `filter` to B while open, B is overwritten with A's parts. Why: Story 16.10 will derive `filter` from the refetched list. Freeze the filter (or its id) at open, and send that id. Add a test for both cases.
2. `ScoutFilterEditorConnected.tsx` `typeOptions`/`categoryOptions` (`withoutHeldInputValues`) with `packages/ui/src/core/choice-chips.tsx` `toggle` — A held-only value (`ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`) is in the option list only while it is in the draft: deselecting it unmounts the focused chip (focus falls to the dialog or `body`, WCAG 2.4.3, frontend-ui rule 5) and it cannot be re-selected. `toggle` also drops any stored value not in `options` on the first toggle of any chip in that group, silently marking the draft dirty. Keep held values in the options for the whole opening, and keep unknown values untouched.
3. `ScoutFilterEditorConnected.tsx:219-250` (`handleDelete`) — The server delete, `removeFromList` and `invalidateList` share one `try`. A throw in the cache step after the server deleted shows "Could not delete" and keeps the sheet open on an already-deleted filter with no Undo (contradicts AC 17). Put only the server call in the `try` that reports failure; do the cache steps after it, best effort.
4. `ScoutFilterEditorConnected.tsx:~232-239` (undo callback) with `packages/ui/src/hooks/useSoftDeleteWithUndo.ts:45` — (a) A failed restore `console.error`s the raw `ClientError`, which carries `request.variables` (the filter id): breaks the story's "no id in any log" (AC 15, AD-73 rule 10); the privacy test covers only create and the cap path. (b) The undo catch does not `invalidateList()`, so after `INVALID_STATE_TRANSITION` or `NOT_FOUND` (restored elsewhere) the cache still lacks the filter and every retry fails the same way. Rethrow a message-only error or log nothing for this caller, invalidate in the catch, and extend the privacy test to the undo-refused, undo-failed and delete-failed paths.
5. `ScoutFilterEditorConnected.tsx:137` (`knownLocations = savedQuery.isFetching ? null : savedLocations`) — Any background refetch (window focus, the invalidate after the location dialog) turns it `null`: the "saved place gone" issue vanishes, Save turns on, the summary flips to "Saved place" and the status line changes for a screen reader; a query error leaves it `null` for good, so a gone place is never flagged. Round 1 chose "judge only while not fetching"; judge on `data === undefined` (initial load) instead, and treat an error explicitly.
6. `_bmad-output/implementation-artifacts/16-8-create-and-edit-a-filter.md:355-361, 82, 321, 404-405` and AC 6 — The story contradicts itself: Completion Notes still say "Playwright: written, not run", "by-eye comparison: not done", "45 tests of infrastructure failed", while Task 13 and Testing Requirements say 18 of 18 ran; status is `done` with Task 13 and "AC 1 to 23 satisfied" unticked (the by-eye part of AC 21 never done) and no owner override recorded at those items; the last Change Log line reads `review`; AC 6 says a status region says "Saving the filter..." while AC 13, contracts 8.4 and the code make the Blocking loader the only spoken region. Reconcile the notes, record the owner's order of 2026-12-29 (decisions file) at the unticked items, order the Change Log, and fix AC 6.
7. `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 9 and 11 — Contracts 9 still says delete and restore use the surface `scout_filter_row` and a delete answering `REMOVED` sends `coming_soon_unsubscribed`; the story sends nothing for delete or restore now (16.11 owns it). Section 8.4/11 also does not say that `useScoutFilters().limit` is `null` both for a moderator (no cap) and before the first load (16.10 must read `status` first). Add both notes (contracts first).
8. `apps/web/locales/id.json` `time.NEXT_7_DAYS` = "7 hari" — says "7 days", the English says "Next 7 days". Make the Indonesian text "7 hari ke depan" (check its width in the chip row).

## Decisions needed

None.

## Deferred

Written to `_bmad-output/implementation-artifacts/deferred-work.md`, section "Deferred from: slice review C22 (round 1, Story 16.8 web) (2026-12-29)", backlog row `FIND-261229-tvg`:

- `map-scout-filter.ts` / `use-scout-filters.ts` — a stored filter the web cannot read (unknown `time` or place kind, picked place without label or coordinates) is left out and only counted, but still counts toward the cap, and cannot be opened, edited or deleted from the web. Story 16.10 owns the list: show a delete-only row.
- `ScoutFilterEditorConnected.tsx` — an editor left open across a sign-out gets `UNAUTHENTICATED` mapped to the generic sentence for good.
- `ScoutFilterEditorConnected.tsx` `handleSave` `location-gone` — the server issue stays until the draft is edited, though the refetch may show the place exists; two reasons can stack, the status line shows the first.
- `ScoutFilterEditor.tsx` keyword input — no `maxLength` or paste guard; validation spreads the whole string on every render.
- Nits: dead `safeLabel` catch; `aria-invalid` on a `<button>`; a problem text reachable three ways; `RADIUS_OUT_OF_RANGE` text hard-codes 1 and 50 km.

Already deferred, not repeated: create is not idempotent after an ambiguous failure, and the Terms hard-code the cap of three (`FIND-261229-yvn`); dark-theme focus ring on yellow pinned for light only (Story 16.8 section).

## Dismissed

- Blind Hunter 1, `ScoutFilterEditorConnected.tsx:336` (cap path: `onCloseAutoFocus` may pull focus from the coming-soon popup back to the opener) — the browser scenarios ran (18 of 18) and assert focus inside the popup after it opens and again after 300 ms; the risk did not occur.
- Blind Hunter 2 and Auditor "Legal documents", `apps/web/content/legal/*` — `lastUpdated` is already 2026-12-29 in all four files; the owner decided on 2026-12-29 that `CURRENT_LEGAL_VERSION` is not raised (decisions file, round 2 dismissals). Terms and privacy statements checked against the code (sweep wired in `notifier.ts`, no self-service account deletion): they match.
- Blind Hunter 6 and 7, Edge 10 and 13 as defects — recorded as nits in Deferred, not patches.
- Blind Hunter 8 (unrun e2e, Restore with `filter: null` untested) — the e2e ran; the null case is covered by patch 4's tests.
- Blind Hunter 9, `token-contrast.test.ts` comment about a light `destructive` on `card` pair — the pair exists (round 2 item 4 kept it); no change needed.
- Edge 12, `RADIUS_OUT_OF_RANGE` hard-coded bounds — the bounds are a product constant and a contracts value (section 13), not a setting; nit only.
- Auditor 6 (dark-theme ring on yellow) — already recorded in deferred-work.md.
- Auditor 5 and Edge 11 — merged into patch 3. Edge 2 and 9 — merged into patch 1. Edge 7 and Blind 4 — merged into patch 5.
- Cross-story view: Story 16.6 (API) and 16.8 (web) match on `ScoutFilterFields`, `lat`/`lng`, `SCOUT_FILTER_CAP_REACHED` (`cap`, `activeCount`), `NOT_FOUND` with `LOCATION_NOT_FOUND`, `INVALID_STATE_TRANSITION` and `BAD_USER_INPUT` issues (`scout.graphql`, `resolvers.ts:281-303`); no contradiction and no mechanism built twice found. The ledger lists moderation-bridge and dedup-review files as changed by this story: they are not in `git diff origin/master...HEAD` (master merge), so they are outside this review.

Result: patches
