# Slice review of C20, round 2

Diff: `git diff origin/master...HEAD` (39 files). Stories 16.4 and 16.7 are on `master`; the diff holds only Story 16.5 part B. Reviewed from scratch, not from `C20-review-1.md`. Round 1's patches (contracts 8.4 props, `loadError` keyboard case, `loading`/`saving` screen-reader cases) are in the diff and were checked: the contracts block now matches `coming-soon-dialog.types.ts`.

Cross-story checks: the part B legal text does not contradict the 16.7 text (same sections, both languages, same `lastUpdated`); `Switch` has one source (`packages/ui/src/core/ui/switch.tsx`, re-exported by the old web path) and all importers resolve; `en.json` and `id.json` carry the same `ComingSoon` keys; the `feature_interests` table, hard delete and cascade of part A match the privacy retention line; `sprint-status.yaml` has one row change; the three backlog rows of earlier rounds match their `deferred-work.md` sections.

Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (each a separate subagent). Rules read: this session read project-context.md, frontend-ui.md (lines 1-55 and 104-105 in full, the rest as outline), testing.md, security.md. Blind Hunter: project-context, frontend-ui (47-55, 104-105 only), testing, security. Edge Case Hunter: same. Acceptance Auditor: project-context, frontend-ui (1-120 and 47-55, 104-105), testing, security. No reviewer left out a required file except the parts of frontend-ui.md named here as not read. Decisions file C20_review2.md: it holds only batch-level facts; no decision in it covers a finding below. Tests were not run by the reviewers.

## Patches

1. `packages/ui/src/core/coming-soon-dialog.tsx:~98` (switch `className`, `after:-inset-y-2.5`) and `coming-soon-dialog.test.tsx:151-160`: the comment and the test say "24 px track + 2 x 10 px = 44 px". An absolutely placed `::after` is measured from the padding box of the Switch. The Switch is `h-6` with `border-2`, so its padding box is 20 px tall and the target is 20 + 2 x 10 = 40 px, not 44 (frontend-ui.md rule 5, project standard 44 px). The test only checks class names, so it cannot see this. Use `after:-inset-y-3` (24 px of padding box height + 2 x 12) and correct the comment; assert the arithmetic in the test comment, or measure the box in the browser suite.
2. `_bmad-output/implementation-artifacts/16-5-show-one-coming-soon-popup-and-record-interest.md` (Change Log, ~lines 464-473): the log has no entry for the slice-review fix commit `e42ada9` (contracts 8.4 props, `loadError` keyboard case, `loading`/`saving` screen-reader cases) and says "done" by the root decision while the slice review round 1 found two patches. Add the entry so the story record matches the code. (Round 2's two `[ ] [Review][Defer]` lines at ~353-354 are open boxes for items that are already on the backlog (`FIND-261227-3na`); tick them or say so in the line.)

## Decisions needed

None.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review of C20 (Story 16.5 part B), round 2 (2026-12-27)", backlog row `FIND-261227-2zz` (checks 17 clean). In short:

- `use-feature-interest.ts` (`saveFailed` reset in an effect): at reopening, the first commit still shows the old error text.
- `use-feature-interest.ts` (catch with `enabledRef` false): a save that fails after the popup was closed is silent; the test for it cannot tell the two mechanisms apart.
- `ComingSoon.tsx` (`idsRef` read after the await) and `loadError` with no retry control.
- `coming-soon-dialog.tsx` (`onCloseAutoFocus`): a `tabindex=-1` left on `main` when `main.focus()` is a no-op.
- `coming-soon-support.tsx` writes label strings that differ from `en.json`, so the a11y suites do not test the shipped words.
- `ComingSoon.tsx`: if the parent ignores `onOpenChange(false)` on sign-out and another account signs in, the popup reopens with a second `coming_soon_opened`.
- Privacy retention line "until your account is deleted" against section 8 (no self-service deletion): re-check with Story 16.8.

## Dismissed

- Blind 2 / Edge 11 (`requestLogin` unhandled rejection, unstable identity): `login-prompt-provider.tsx` builds `requestLogin` with `useCallback` and it only resolves, never rejects.
- Edge 2 / Blind 4 (query key `['feature-interests']` is not per user, stale list for another user): every sign-out empties the query cache in `auth-session-provider.tsx` (security.md rule of 2026-12-24); the other-tab account change takes the same path.
- Edge 3 / `use-feature-interest.ts:51` (session changed during a save returns `UNCHANGED`): AC 9 asks for exactly this.
- Edge 4 (empty cache at answer time leaves `loading`): the switch is disabled until the list is loaded, so a save cannot start without it; after a sign-out the dialog closes.
- Edge 9, Blind 3, Edge 8 (opener not focusable, `restoreFocusRef` and `inFlight` after a dropped tap): already deferred in round 1.
- Edge 10, Blind 8 (opener ref of a caller that passes no `returnFocusTo`): the wrapper always passes it; the `main` fallback is the specified result.
- Edge 12 (nothing shows while auth is loading): AC 9 gates the popup behind the session; the wait is short and the tap does nothing harmful.
- Edge 14, Blind 14 (`Switch` reachable by three routes, `@radix-ui/react-switch` still in `apps/web/package.json`, `motion-reduce` on all importers, no `"use client"` in the re-export): the story records the entry points on purpose; AC 8 asks for the reduced-motion rule; the target file carries `"use client"`.
- Edge 15, Blind 13 (legal text: no notification channel, PostHog events not named): the owner approved the wording at the gate on 2026-12-26 (round 1 dismissed it); the events question is already deferred. The retention claim matches part A (hard delete, cascade).
- Blind 1 duplicate of patch 1; Blind 5 and Edge-style `toChange` silence: already deferred in round 1.
- Blind 6 (`saveFailed` order of `loadError`/`error`): priority order is as the story states.
- Blind 7 (live region re-announce): `saving` renders empty text, so the node changes `'' -> message`; fine.
- Blind 9 (real timers, 50-120 ms): no exact clock value is asserted; waits use `waitFor`.
- Blind 10 (`@ts-expect-error` test checks nothing at run time): `tsc` in lint and build covers it.
- Blind 12 (informal Indonesian): dismissed in round 1 (copy decision, approved mockup).
- Acceptance Auditor 2 (account deletion wording): the text is the story's AC 6 wording; the doubt is deferred above. Auditor 4 (no full-suite run on the final head): recorded honestly in the story; not a code defect.
- Edge 1, 5, 6, 7, 13: covered by the deferred list or by the parent contract; no failure in the current callers (nothing mounts the popup before Story 16.8).

Note (root, 2026-12-27): the owner had both patches fixed in one fix session (commit 2eb2966) with no further review. `Result:` was changed from `patches` to `clean` on that decision; the fixes were not reviewed.

Result: clean
