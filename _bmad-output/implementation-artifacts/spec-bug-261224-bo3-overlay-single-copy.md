---
title: 'Menus and selects inside a dialog work again'
type: 'bugfix'
created: '2026-12-24'
status: 'done'
baseline_commit: 'fe70855'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/frontend-ui.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** BUG-261224-bo3: in the event popup the "More actions" menu can be neither clicked nor reached by keyboard, so Report and Correct data only work on the full event page. Cause: `@radix-ui/react-dialog` 1.1.21 brings its own copies of the overlay internals (`dismissable-layer` 1.1.17, `focus-scope` 1.1.14, `focus-guards` 1.1.5), while Popover and Select use newer copies. The two copies do not know about each other, so the dialog blocks pointer events on the menu and pulls focus back.

**Approach:** Raise `@radix-ui/react-dialog` to 1.1.23, which pins the same internals as the installed Popover and Select, and add a test that fails when a second copy appears again.

## Boundaries & Constraints

**Always:**
- Exactly one installed version of each overlay module that keeps shared state (`dismissable-layer`, `focus-scope`, `focus-guards`).
- Every existing dialog keeps its behaviour: Escape, outside click, focus trap, focus return.
- A menu or select inside a dialog closes alone on Escape; the dialog stays open.

**Ask First:** a `pnpm.overrides` entry; upgrading any package other than `@radix-ui/react-dialog` and what it pulls in; any change to a component to work around the bug.

**Never:** no `pointer-events` CSS patch; no `modal={false}` on the event popup; no replacement of the Radix components; no visual change.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Click menu item | Event popup, signed in, "More actions" → Report or Correct | That dialog opens | N/A |
| Signed out | Same, no session | Sign-in popup above the event popup | Closing it leaves the event popup open |
| Keyboard | Enter on the kebab | Focus on the first item; arrows move; Enter picks | Escape closes the menu only, focus back on the kebab |
| Full event page | Same menu | Unchanged | N/A |

</frozen-after-approval>

## Code Map

- `apps/web/package.json`, `packages/ui/package.json` -- both declare `@radix-ui/react-dialog` `^1.1.21`
- `pnpm-lock.yaml` -- the one dependent of the old internals is `react-dialog@1.1.21`
- `packages/ui/src/features/events/EventActionsMenu.tsx` -- the menu, a Radix Popover (unchanged)
- `apps/web/src/app/[locale]/settings/account/{api-key-form-dialog,subscribe-account-dialog}.tsx` -- Select inside a Dialog, same cause; check in the browser
- `apps/web/e2e/event-details.spec.ts` -- event popup tests

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/package.json`, `packages/ui/package.json`, `pnpm-lock.yaml` -- `@radix-ui/react-dialog` `^1.1.23` -- one copy of the internals
- [x] `packages/ui/src/core/ui/overlay-single-copy.ratchet.test.ts` (new) -- read the lockfile; fail on a second version of the three modules
- [x] `apps/web/e2e/event-details.spec.ts` -- in the event popup, pick a menu item by mouse and by keyboard
- [x] `_bmad-output/implementation-artifacts/backlog.yaml` -- set BUG-261224-bo3 to `done`

**Acceptance Criteria:**
- Given the event popup on a phone or desktop viewport, when the visitor uses "More actions" by mouse or keyboard, then every item can be reached and picked.
- Given the lockfile, when the ratchet runs, then each of the three modules resolves to one version.
- Given a dialog with a select (API key form, subscribe account), when an option is clicked, then it is selected.

## Verification

**Commands:**
- `pnpm test` -- expected: all pass
- `pnpm lint && pnpm build` -- expected: success
- `pnpm run test:a11y` -- expected: all pass
- `pnpm --filter web exec playwright test event-details responsive-popups a11y.spec` -- expected: pass, apart from the two contrast failures already present before this change

**Manual checks:**
- Browser, phone and desktop: menu in the event popup; one select inside a dialog; screenshot.

## Suggested Review Order

**The fix**

- One version bump puts Dialog, Popover and Select on the same internals.
  [`package.json:23`](../../apps/web/package.json#L23)

- The same bump for the shared UI package.
  [`package.json:68`](../../packages/ui/package.json#L68)

**Found in review**

- The carousel no longer takes arrow keys from a portal above it.
  [`carousel.tsx:90`](../../apps/web/src/components/ui/carousel.tsx#L90)

**Guards and tests**

- Counts installed copies, peer variants included.
  [`overlay-single-copy.ratchet.test.ts:12`](../../packages/ui/src/core/ui/overlay-single-copy.ratchet.test.ts#L12)

- The popup menu on phone and desktop, signed in and out.
  [`event-details.spec.ts:96`](../../apps/web/e2e/event-details.spec.ts#L96)

- A select inside a dialog.
  [`responsive-popups.spec.ts:326`](../../apps/web/e2e/responsive-popups.spec.ts#L326)

- Menu accessibility scans wait for the fade-in.
  [`a11y.spec.ts:321`](../../apps/web/e2e/a11y.spec.ts#L321)
