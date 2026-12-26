# Slice C15 review 2 (whole diff `git diff origin/master...HEAD`, 64 files, web part of Story 15.3)

Reviewed from scratch (review 1 not trusted). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (all three ran). Story 15.5 is `done` and the web diff does not touch the bucket or `Query.discovery`: no contradiction found. The decisions file `s-C15-web.md` answered the legal-docs scope question (personalization is not described); it did not cover the Next/Previous rule conflict.

Rules read: this session read `_bmad-output/project-context.md`, `project-rules/frontend-ui.md` (lines 1-68 incl. Accessibility), `security.md`, `testing.md`. Blind Hunter: all four (frontend-ui lines 1-68). Edge Case Hunter: all four (frontend-ui lines 40-69). Acceptance Auditor: all four.

## Patches

1. `apps/web/src/app/[locale]/history/history-content.tsx:38` (used at about :210, :283, :290) and `apps/web/src/app/[locale]/settings/account/privacy-content.tsx:113` — `ACTION_BUTTON_CLASS` sets `bg-brand` with `BUTTON_PRESS_CLASS` but no `text-brand-foreground` (and no `hover:text-highlight-foreground`). The shared `Button` default (`packages/ui/src/core/ui/button.tsx:16`) carries both. Why: the neobrutalist rule says the yellow fill always carries ink text; in the dark theme these buttons ("Turn on history", both "Try again") inherit light page text on yellow. jsdom axe cannot see it. Fix: add the two classes (or use `Button`).
2. `packages/ui/src/features/events/EventListView.tsx:176` — hard-coded English "You've reached the end of the list." is shown under the last History group, so `/id/history` has an English line. Why: AC 14 (every string in en and id) is not met; it was deferred as FIND-261226-qdw but the story is `done`. Fix: take the text from a label prop (the History page and the other callers pass it).
3. `apps/web/content/legal/privacy.en.md:75` and `privacy.id.md:75` — the retention bullet says anything already worked out from the entries, "such as a stored ordering of events", is replaced when rebuilt. Why: that describes the personal bucket of Story 15.5, which is off; the decisions file says "Personalization is off and is not described" and CLAUDE.md §8 says describe only what is built. Fix: drop the clause in both languages (keep `lastUpdated`).
4. `apps/web/src/app/[locale]/history/history-content.tsx:356` — the "Clear all" button shows when `hasShown && !isLoading`, with no `!isError`. If only `getMySettings` failed, the load-error alert and a live destructive button show together. Fix: add `&& !isError`.
5. `apps/web/src/a11y/history-pages-support.tsx:33` (and the suites that assert a "Today" heading) — the fixture entry is `Date.now() - 0.01 h` with the real clock; within about 36 seconds after midnight it lands in "This week" and the "Today" assertion fails. Why: testing.md "Time in Tests". Fix: pass a fixed `now` or fake the clock as `history-content.test.tsx` does.

## Decisions needed

None. The one real conflict between documents (History Next/Previous stops at loaded pages: contracts section 4.2 allows it, frontend-ui.md "Context-Aware Detail Views" says to fetch the next page) was already recorded as deferred by the earlier reviews with "revisit with the owner" and no recorded decision settles it; it stays a deferral (below), not a blocker for this slice.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 2 of slice C15 (2026-12-26)", and registered as backlog row `FIND-261226-mos` (one batched row, none of them user-visible today):

- `use-record-event-view.ts`: effect re-run sends a second level 0; failed level 0 still followed by level 1/2; no re-arm after bfcache restore.
- `navigation-hook.ts`: Next/Previous stop at loaded pages vs the project rule (owner to settle which document wins); one render without list context while the session loads.
- `history-order-store.ts`: order outlives the page (a shared `fromList=history` link in the same tab reuses it); clearing on unmount would break the full-page detail route, so it needs a visit token.
- `history-content.tsx`: `!hasShown` with a next page and no sentinel; off notice uses `hasEntries` vs body `hasShown`; misleading "frozen clock" comment; favorite fields with no `onFavoriteToggle`; dead `try/catch` in `buildEnumLabels`.
- `privacy-content.tsx`: no busy guard on "Matikan dan hapus" (double press runs twice).
- `use-keep-view-history.ts`: `setQueryData` skipped when the settings key is not cached; a record in flight can re-add an entry after Clear all.
- `profile-menu-entries.ts` / `UserMenu.tsx`: missing label shows the raw key, no ratchet.
- Test gaps: modal-route recording, signed-out sees no History entry; switch below 44 px (shared primitive); domain coverage badge to be checked by CI.

Already deferred earlier and not re-raised: `keepalive` on levels 1/2 (FIND-261226-2p8), Back with `history.length > 1`, midnight regroup, stale list after failed clear refetch, settings cache keys, Playwright matrices and the never-run `history.spec.ts` (FIND-261226-niy), card labels built a seventh time, Clear all while stalled (FIND-261226-pbe).

## Dismissed

- `apps/web/tsconfig.tsbuildinfo` is changed in the diff: it is a tracked file on master; not this slice's decision.
- `slice-ledgers/C15.md` file counts and "Added" list include files merged from master: generated by the pipeline, not code.
- "Only you can see it" (UI) versus "Other users cannot see it" (legal): same meaning; the UI text is the owner-approved EXPERIENCE.md text.
- Dialog button order, title and 40 px height differ from the UX mockup: the AC question is met; the 40 px buttons are the shared primitive.
- No "Privacy" tab hiding for signed-out visitors: the page renders nothing and opens the sign-in popup; AC 13 is met for the menu.
- `EventListView` loading state may nest a second `role="status"`: unverified, the jsdom a11y suites for the real page pass.
- `localDayOf` exported with no consumer: harmless, covered by its test.

Result: patches
