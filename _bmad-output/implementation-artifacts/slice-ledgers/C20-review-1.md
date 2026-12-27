# Slice review of C20, round 1

Diff: `git diff origin/master...HEAD`. Stories 16.4 and 16.7 are already on `master`, so the diff holds only Story 16.5 part B (the web half: `ComingSoonDialog`, the moved `Switch`, the `ComingSoon` wrapper, translations, legal text). Cross-story checks made: the 16.7 legal text is not contradicted (this diff only adds three clauses and moves `lastUpdated`), the a11y scope entry and the `ComingSoon` locale namespace collide with nothing, the `Switch` move keeps its users working, the part A API (merged) matches what the hook calls.

Reviewers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (each a separate subagent). Rules read: this session read project-context.md, frontend-ui.md, testing.md, security.md; all three reviewers report reading frontend-ui.md, testing.md and security.md. Decisions file C20_review1.md: no decision in it covers a finding below.

## Patches

1. `_bmad-output/planning-artifacts/scout-shared-contracts.md:527` (section 8.4): the props block is stale. It lacks `interestStatus` value `'loadError'`, `labels.loadError`, `returnFocusTo` and `className`, which `coming-soon-dialog.types.ts` now has. The story says a change to a shape is made in the contracts first, in the same pull request, and Stories 16.8, 16.10 and 16.11 read the contracts first. Update the block (and the `ComingSoon` wrapper line of 8.x if it lists props).
2. `packages/ui/src/a11y/wcag-keyboard.test.tsx` (new `ComingSoonDialog` cases): no case opens the dialog with `interestStatus: 'loadError'` and checks that first focus is the Close button (AC 8 and rule 7b name this state; only `loading` and `saving` are covered). Add it. In `packages/ui/src/a11y/wcag-screen-reader.test.tsx` add `loading` and `saving` (busy, disabled, no value word) next to the existing ready, error and loadError cases (rule 7c: what is spoken).

## Decisions needed

None.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review of C20 (Story 16.5 part B), round 1 (2026-12-27)", backlog row `FIND-261227-c8a`.

- `apps/web/src/features/coming-soon/use-feature-interest.ts:60` (catch of `set`): a client-side failure after the server stored the change leaves the switch on the old value, and a retry answers `UNCHANGED`, so the subscribe event is never sent.
- `packages/ui/src/core/coming-soon-dialog.tsx` (`restoreFocusRef`): the flag stays true when the wrapper's `inFlight` guard drops the tap, so a later save end can pull focus to the switch; `privacy-content.tsx` holds a second copy of the idea.
- `packages/ui/src/core/coming-soon-dialog.tsx` (`onCloseAutoFocus`): returns after `opener.focus()` even when the opener cannot take focus, so the `main` fallback never runs.
- `apps/web/src/features/coming-soon/use-feature-interest.ts:21` (`toChange`): an unknown `change` maps to `UNCHANGED` silently, with no test; the `loadError` text can be present at mount, where a polite live region may stay silent.
- Browser a11y and popup scenarios, a `token-contrast` pair for the switch track and a wrapper case in `apps/web/src/a11y` are missing; nothing mounts the popup until Story 16.8, so they belong with its first caller.
- `apps/web/content/legal/privacy.*.md` section 2 does not name the three `coming_soon_*` events; re-check when the first surface mounts the popup.

## Dismissed

- `use-feature-interest.ts:51` returns `UNCHANGED` when the session user changed during a save (Edge Case Hunter: drops the event). The story (AC 9) asks for exactly this: the answer belongs to the earlier user and sends no event.
- `use-feature-interest.ts:54` (`cancelQueries` with no cached list). The own source's switch is disabled until the list is loaded, so a save cannot start without it; the bell source does not touch the cache.
- `ComingSoon.tsx:60` `requestLogin().then` without `.catch` (Blind Hunter): `requestLogin` only resolves (`login-prompt-provider.tsx`), never rejects.
- `ComingSoon.tsx:86` `catch {}` in `handleChange`: the source shows the failure through its status by contract; the bell's own source is Story 16.11's.
- Switch track `bg-input` contrast and `motion-reduce:transition-none` on the moved `Switch`: the classes are the old ones plus the reduced-motion rule AC 8 asks for; the token is not this story's. All users keep their tests.
- `@radix-ui/react-switch` still listed in `apps/web/package.json` and the two entry points (`./switch`, the index): the story records both on purpose.
- Informal Indonesian ("kamu") in the `ComingSoon` namespace: the story takes the words from the approved mockup; the register is an owner copy decision, not a defect.
- Legal wording "to tell you when a feature is ready" and the PRO badge: the owner approved the text at the gate (2026-12-26); no payment exists and the text describes the stored entry, not a channel.
- The popup reads the list only while open (`useFeatureInterest(..., shown && !interest)`): matches the loading rule of AC 8; no deviation in effect.
- Real timers in `ComingSoon.test.tsx` (50 to 80 ms) and the `@ts-expect-error` test: style points; the tests wait with `waitFor`, and `tsc` runs in the lint and build gates.
- Findings already deferred by the per-story review (stalled save, stale cached list, ids read after the await): not repeated.

Result: patches
