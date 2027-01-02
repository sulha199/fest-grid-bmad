# Slice review 1 of slice C15 (Stories 15.3 and 15.5)

Diff: `git diff origin/master...HEAD` (59 files, +3188/-77; the web part of 15.3; the API part and 15.5 are already on master). Spec: both story files, the ledger, the owner decisions extract (`C15_review1.md`; nothing in it needed a question).
Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor all returned. No layer failed.
Rules read (this session): project-context.md, frontend-ui.md, security.md, testing.md. Each reviewer reported the same four files.
Cross-story check: 15.5 (bucket, API) and 15.3 web share no changed surface in this diff; the privacy text mentions the stored ordering and matches 15.5's rebuild behaviour; no contradiction found. The per-story rounds 1 and 2 already deferred most findings below (FIND-261226-2p8, -qdw, -niy), so they are not repeated.

## Patches

1. `packages/ui/src/a11y/wcag-automated-extended.test.tsx:107` (and `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`; `apps/web/e2e/a11y.spec.ts` profile-menu scenario): the new profile-menu entry `history` (`profile-menu-entries.ts`, label from `HistoryPage.menuLabel`) has no case in the three `packages/ui` a11y suites. The `UserMenu` fixture labels have no `history` key, so the entry renders the raw key "history" there (`UserMenu.tsx:213` falls back to `entry.labelKey`) and its spoken name and link are never asserted. Why: frontend-ui.md Accessibility rule 7 (every new or changed control gets a case) and AC 14. Fix: add `history: 'History'` to the fixture labels and assert the menu item "History" with its link in the axe, keyboard and screen-reader suites.

## Decisions needed

None.

## Deferred

Registered as FIND-261226-pbe (one row) with the section "Deferred from: slice review 1 of slice C15 (2026-12-26)" in `deferred-work.md`.

1. `apps/web/src/app/[locale]/history/history-content.tsx` (card labels block, about lines 60-90): the History page hand-copies the `cardLabels` and `buildEnumLabels` blocks and adds `HistoryPage.priceFrom`; a seventh copy of the card label set, no parity test. A later card-label change (Epic 11 or 12) must be repeated.
2. `history-content.tsx` "Clear all" while `isStalled`: the destructive action shows beside a "could not load more" alert and its confirm text says every event, though the user may have seen only some.
3. `privacy-content.tsx:45`: `keepViewHistory ?? true` vs the History page's `=== true` / `=== false` reading. The field is `Boolean!`, so it differs only while loading or on error. Low.
4. `apps/web/e2e/history.spec.ts`: `networkidle` waits, deletes the real account's history without restoring it, skipped without `E2E_AUTH_STORAGE_STATE` (so it has never run in CI). Partly covered by FIND-261226-2p8 ("never run"); the rest is new.

Already deferred by the per-story rounds (reported again by this review's layers, not re-registered): no `keepalive` on levels 1 and 2 and no bfcache re-arm; Next and Previous stop at the loaded pages; `['getMySettings', {}]` key and staleness; the English end-of-list string in `EventListView.tsx:176` shown on `/id/history`; Back leaving the site; midnight regroup; level 0 waiting for the settings read; failed refetch after Clear all; missing Playwright matrices.

## Dismissed

- Blind: `sentinelRef={isLast ? sentinelRef : () => undefined}` re-creates the observer (`history-content.tsx:328`). The last group gets the stable ref from `useInfiniteScroll`; only non-last groups get a fresh no-op, which observes nothing.
- Blind: Privacy text section 7 "removed items may remain until you ask" contradicts Clear all (`privacy.en.md:74`). That line lists favorites, followed accounts, locations and API keys; viewed history has its own retention and deletion lines.
- Blind: legal claims rest on backend code outside the diff (90 days, other users cannot see it). The API part is on master and covered by its own review; not a web finding.
- Blind: `ph-no-capture` only on the page container, dialog and toasts outside it. The privacy text claims only the Viewed history page is left out; the second sentence of that paragraph says usage analytics can still record the page view.
- Blind: StrictMode sends level 0 twice. Dev-only; the server upserts levels.
- Blind: `isContextValidForRoute = historyEntries.length > 0`, order store never cleared on unmount, dual `EventListView` per group without the column toggle, menu label from the `HistoryPage` namespace, padding `p-6` vs `p-3`, tab `keepMounted`, unmerged test imports, hard-coded `setTimeout` absence waits, `shadow-hard` class assertion, DST test asserts kinds only: style, test-style or by-design choices with no concrete failure; the owner's page design (UX 2026-12-24) and story text cover the layout.
- Blind: no docs, story or sprint-status change in the web diff. The story file and sprint-status are in the diff (6 `_bmad-output` files); the status move follows CLAUDE.md §6.
- Blind: legal `lastUpdated` pinned literally in `page.test.tsx`. Matches the repo's existing pattern for the other legal tests.
- Edge: double press on "Turn on history" (idempotent mutation); every loaded item dropped while `hasMore` (the server always sets `lastViewedAt`); clear failure toast when only the refetch fails (already deferred in round 2).
- Auditor: Next and Previous contradict "Context-Aware Detail Views". The story and contracts section 4.2 allow it and the rule has a stated bypass; already deferred with an owner revisit.

Result: patches
