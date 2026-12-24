---
title: 'All login gates open the sign-in popup'
type: 'bugfix'
created: '2026-12-24'
status: 'done'
baseline_commit: '519b331'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/frontend-ui.md'
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Most sign-in gates send the visitor to `/login` (`router.push`). From the event popup this renders the login card on the page with the event detail dumped inline below it (the `@modal` layout drops its dialog when the path stops being `/events/`), which breaks the layout. Only the discovery and account-page hearts and the location button use the shared sign-in popup.

**Approach:** Every gate uses the existing `useLoginPrompt().requestLogin()` popup and the visitor stays where they are. Only the Login item of the main navbar opens the `/login` page.

## Boundaries & Constraints

**Always:**
- The navbar Login item and the auth-callback error still go to `/login`; `login-flow.ts` and `/auth/callback` do not change.
- Protected pages (including Feed, Favorites and Calendar opened from the navbar) keep their URL, fetch nothing while signed out, and show the popup over the empty page. Success loads the content in place; closing goes to `/` (replace).
- A session lost while on a protected page (logout) goes to `/` with no popup.
- After sign-in from an event action: Add to calendar, Correct data and Report open their dialog. Favorite and Follow/Unfollow are NOT run automatically (they are toggles and the signed-out page does not know the current state); the visitor presses again. Same as the discovery heart today.
- A successful sign-in from the popup refetches the active queries before `requestLogin` resolves, so hearts, calendar and follow state are not stale.
- Several callers asking at once share one popup and one result. Leaving the page closes the popup.

**Ask First:** any change to the look of the popup or of `/login`; any server or route-protection change.

**Never:** no second login dialog component; no inline login form or placeholder on a page; no change to `packages/ui`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Action in event popup | Signed out, press Favorite / Follow / Report / Correct / Calendar | Sign-in popup above the event popup; URL and event unchanged | Closing it leaves the event popup open |
| Sign-in succeeds (dialog action) | Report, Correct, Calendar | That dialog opens | N/A |
| Protected page | Signed out, open `/favorites` | URL stays, popup shows | Close: `/` |
| Protected page, success | As above, sign in | Content loads in place | N/A |
| Account settings | Signed out, several tabs ask | One popup | Close: `/` once |
| Logout | Signed in on `/feed`, log out | `/`, no popup | N/A |
| Moderator page | Signed out / signed in non-moderator | Popup / redirect `/` as today | After sign-in as non-moderator: `/` |
| Browser back | Popup open on `/favorites`, press back | Popup closes, previous page | No redirect to `/` afterwards |

</frozen-after-approval>

## Code Map

- `apps/web/src/components/providers/login-prompt-provider.tsx` -- shared popup; today a second request settles the first as `false`
- `apps/web/src/features/events/EventDetailWrapper.tsx` -- 9 `router.push("/login")` sites (~850-1280)
- `apps/web/src/features/auth/use-require-moderator.ts` -- moderator redirect
- Page redirects under `apps/web/src/app/[locale]/`: `feed/feed-content`, `favorites/favorites-content`, `my-calendar/my-calendar-content`, `archive/archive-content`, `reports/reports-content`, `jobs/jobs-content`, `jobs/[jobId]/job-detail-content`, `posts/select/posts-select-content`, `settings/account/{api-keys,subscriptions,notifications}-content`, `settings/ai-filters/ai-filters-content`, `settings/locations/locations-content`, `settings/widgets/page`
- `packages/ui/src/core/app-shell/AppShell.tsx:238` -- navbar Login link (unchanged)

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/src/components/providers/login-prompt-provider.tsx` -- share the pending promise; close on pathname change; await query invalidation before resolving `true`
- [x] `apps/web/src/features/auth/use-require-session.ts` (new) -- the protected-page gate: popup when signed out, `/` on close or lost session, safe under effect re-runs and unmount
- [x] The page files and `use-require-moderator.ts` in the Code Map -- replace each redirect with the hook
- [x] `apps/web/src/features/events/EventDetailWrapper.tsx` -- replace the 9 redirects per the rules above
- [x] Unit tests of the files above, plus the hook and provider -- update the "redirects to /login" cases, cover the matrix
- [x] `apps/web/e2e/event-details.spec.ts`, `apps/web/e2e/moderator-link-blocks.spec.ts` -- expect the popup, add a ratchet that only the navbar links to `/login`
- [x] `_bmad-output/project-rules/frontend-ui.md` -- extend the "Sign-in prompt" rule to every gate

**Acceptance Criteria:**
- Given a signed-out visitor, when any gate other than the navbar Login item triggers, then the URL is not `/login` and the sign-in popup is shown.
- Given the source tree, when the ratchet runs, then no file in `apps/web/src` navigates to `/login`.

## Verification

**Commands:**
- `pnpm --filter web test` -- expected: all pass
- `pnpm --filter web lint && pnpm --filter web build` -- expected: success
- `pnpm run test:a11y` -- expected: all pass

**Manual checks:**
- Browser, signed out, phone and desktop: event popup action and `/favorites` show the popup on top, layout intact; screenshots.

## Suggested Review Order

**The shared popup**

- One pending request per page; leaving the page ends it, also during the refetch.
  [`login-prompt-provider.tsx:51`](../../apps/web/src/components/providers/login-prompt-provider.tsx#L51)

- A page replacing another gated page gets its own prompt.
  [`login-prompt-provider.tsx:59`](../../apps/web/src/components/providers/login-prompt-provider.tsx#L59)

**Page gate**

- Popup over an empty page; close or lost session goes home.
  [`use-require-session.ts:11`](../../apps/web/src/features/auth/use-require-session.ts#L11)

- Moderator tools gate the shell itself, so no tabs sit behind the popup.
  [`moderator-tools-content.tsx:21`](../../apps/web/src/app/[locale]/moderator/tools/moderator-tools-content.tsx#L21)

**Actions in the event detail**

- Dialog actions open after sign-in; toggles do not run by themselves.
  [`EventDetailWrapper.tsx:853`](../../apps/web/src/features/events/EventDetailWrapper.tsx#L853)

- An open calendar dialog stays open when the session is gone.
  [`EventDetailWrapper.tsx:1042`](../../apps/web/src/features/events/EventDetailWrapper.tsx#L1042)

**Account switch without a reload**

- A different user drops the previous user's cached answers.
  [`auth-session-provider.tsx:28`](../../apps/web/src/components/providers/auth-session-provider.tsx#L28)

**Guard**

- Only the navbar and the auth callback may name the login path.
  [`login-gates.ratchet.test.ts:11`](../../apps/web/src/features/auth/login-gates.ratchet.test.ts#L11)
