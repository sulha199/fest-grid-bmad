---
title: 'Shared app header with a children slot on every active page'
type: 'feature'
created: '2026-12-26'
status: 'done'
baseline_commit: '003fde270363e09ddfa0ff0bac0b242fb34fd2a6'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/frontend-ui.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The header card (brand row, scroll-up nudge) is built into `EventDiscoveryPanel`, so only the discovery-type lists have it and Feed and the account page show it below their title.

**Approach:** Extract it into a shared `AppHeader` in `packages/ui` with a children slot for the bottom part (filter bar and drawer), use it as the first block of every active page, and make that a page rule with a ratchet test.

## Boundaries & Constraints

**Always:**
- Discovery and Favorites keep their DOM, look, `data-testid="discovery-header"` and behaviour (parity gate and `motion.spec.ts` unchanged, no tolerance widened).
- Scroll behaviour is the current one: sticky under the ambient banner, shifts 28 px up while scrolling down below `lg`, never while a drawer is open or focus is inside, off for reduced motion.
- From `lg` the sidebar owns the logo: a header with no children renders nothing visible there.
- The header shows in loading, error and empty states of a page too; each page keeps one `<h1>`, below the header.

**Ask First:** changing the look or content of the header; giving the header to an excluded surface; touching a file a running story owns beyond a one-line export or a new rule bullet.

**Never:** no change to the event detail page or modal header (back, previous, next), the `/widget/[id]` embed, `/login`, the wizard or the `test-*` fixtures. No new locale keys, no schema or API change.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Header only, phone/tablet | Page without filters | Brand row, sticky, nudges on scroll down, settles on stop | N/A |
| Header only, desktop | Width >= 1024 px | Nothing visible, no extra gap | N/A |
| With children | Discovery, Favorites, Feed, account | Brand row plus filter bar; from `lg` filter bar only | N/A |
| Calendar below header | `/my-calendar`, phone, scrolled | Sticky day headers are not hidden behind the app header | N/A |

</frozen-after-approval>

## Code Map

- `packages/ui/src/features/events/EventDiscoveryPanel.tsx` -- owns today's header card, `useScrollNudge`, column toggle, drawer, view tabs.
- `packages/ui/src/hooks/useScrollNudge.ts` -- the scroll effect, reused as is.
- `packages/ui/src/core/app-shell/AppShell.tsx` -- publishes `--ambient-banner-h`; not edited.
- `apps/web/src/app/[locale]/**/*-content.tsx` -- page bodies.

## Tasks & Acceptance

**Execution:**
- [x] `packages/ui/src/core/app-header.tsx` (+ test, export in `index.ts`) -- new `AppHeader`: brand card, `children`, nudge with a `disabled` flag, hidden from `lg` without children.
- [x] `packages/ui/src/features/events/EventDiscoveryPanel.tsx` -- render its card through `AppHeader`, same markup.
- [x] `feed/feed-content.tsx`, `[platformSlug]/[username]/account-content.tsx` -- header first; title, picker and profile card move below it (`pageHeading`).
- [x] Add `<AppHeader />` as first child in: `my-calendar`, `archive`, `history` (its back/title row stays below), `reports`, `jobs`, `jobs/[jobId]`, `moderator/items`, `moderator/tools`, `posts/select`, `posts/.../events`, `settings/{account,ai-filters,locations,privacy,widgets}`, `votes`, the `link-*` pages and their `features/go` contents, `features/legal/legal-document-view.tsx` (terms, privacy).
- [x] `apps/web/src/components/layout/app-header.ratchet.test.ts` -- every `app/[locale]/**/page.tsx` renders the header or is in a reasoned exclusion list.
- [x] `_bmad-output/project-rules/frontend-ui.md` -- new "App header" bullet (the page rule, exclusions, children slot).
- [x] `packages/ui/src/a11y/` suites -- cases for the header.

**Acceptance Criteria:**
- Given any active page on a phone, when the user scrolls down, then the header behaves as on Discovery today.
- Given a new route without the header and not excluded, when tests run, then the ratchet fails and names it.

## Spec Change Log

- 2026-12-26, owner at approval: deliver in two pull requests. PR 1 = `AppHeader`, the discovery panel built on it, the page rule, the ratchet (with a shrinking pending list) and a11y cases, merged to `master` first so other work can adopt the header. PR 2 = the header on the pages that do not conflict with running work.

- 2026-12-26, PR 1 review (two reviewers): rule wording made exact (session-gated pages and route loaders have no header; the widget keeps the card), ratchet ignores line-start comments and pins the pending count, `app-header.tsx` added to the parity CSS sources. Open for PR 2: Feed and account put the header first; `/my-calendar` sticky day headers must clear the header; check the header-only gap in a real browser.

- 2026-12-26, PR 2: all 22 pending pages adopted. `AppHeader` publishes `--app-header-h` and the calendar's day headers stick below it; `className` (margin only) for Account Settings; the post selection draws the header only as its own page. Browser check (phone and desktop, local stack): one header per page, no overflow, the nudge works, the day tabs sit under the header. CI for PR 1 showed an old test leak (trees never unmounted in the event detail wrapper tests), fixed with `cleanup()`.

- 2026-12-26, PR 1 merged (PR 495). PR 2 review (two reviewers), patched: the blocking overlay takes no `space-y` margin; the post selection's loading, error and empty states use `PageContainer`; the same top and side insets below `lg`; the moderator items' own loading state draws the header. Accepted: while scrolling down, the calendar's day headers keep their place and a 28 px strip shows under the nudged header until the scroll stops.

## Design Notes

Conflict check (2026-12-26): no running story edits a header file today. Possible small textual conflicts: `frontend-ui.md` (15.8 web, 16.5, 16.7) and `packages/ui/src/index.ts`, `a11y/` (16.5 part B, 16.7). Backlog Story 15.7 will later edit `EventDiscoveryPanel` and `home-content.tsx` (pull-to-refresh); Story 16.10 (Scout page) must follow the new rule. Open PRs 480, 388, 315, 87 touch no file of this work.

## Verification

**Commands:**
- `pnpm --filter @festgrid/ui test` -- expected: pass
- `pnpm --filter web test` -- expected: pass
- `pnpm --filter @festgrid/ui lint` and `pnpm --filter web lint` -- expected: exit 0
- `pnpm --filter web build` -- expected: success
- discovery-header parity manifest and `apps/web/e2e/motion.spec.ts` -- expected: pass

**Manual checks:** phone screenshots of the header-only and filter pages. Push to the `-preview` branch for a Vercel preview. Legal docs: no change.

## Suggested Review Order

**The component**

- One card for every page; a bottom slot, and nothing from `lg` without one
  [`app-header.tsx:46`](../../packages/ui/src/core/app-header.tsx#L46)

- Publishes its height so other sticky bars can sit below it
  [`app-header.tsx:16`](../../packages/ui/src/core/app-header.tsx#L16)

- The discovery panel is built on it, with identical markup
  [`EventDiscoveryPanel.tsx:129`](../../packages/ui/src/features/events/EventDiscoveryPanel.tsx#L129)

**The page rule**

- What every page must do, and what is outside
  [`frontend-ui.md:60`](../project-rules/frontend-ui.md#L60)

- A new page without the header fails here
  [`app-header.ratchet.test.ts:15`](../../apps/web/src/components/layout/app-header.ratchet.test.ts#L15)

**Pages that needed more than one line**

- Feed: header first, title and picker below it
  [`feed-content.tsx:286`](../../apps/web/src/app/[locale]/feed/feed-content.tsx#L286)

- Account page: the profile card moves under the header
  [`account-content.tsx:251`](../../apps/web/src/app/[locale]/[platformSlug]/[username]/account-content.tsx#L251)

- Post selection draws the header only as its own page
  [`posts-select-content.tsx:35`](../../apps/web/src/app/[locale]/posts/select/posts-select-content.tsx#L35)

- Account Settings owns the header of its tabs
  [`account-settings-content.tsx:44`](../../apps/web/src/app/[locale]/settings/account/account-settings-content.tsx#L44)

**Side effects**

- Calendar day headers stick below the banner and header
  [`WeeklyCalendarView.tsx:51`](../../packages/ui/src/features/events/WeeklyCalendarView.tsx#L51)

- The blocking overlay ignores a page's `space-y` margin
  [`blocking-loader.tsx:82`](../../packages/ui/src/core/blocking-loader.tsx#L82)

**Tests**

- The published height and its removal
  [`app-header.test.tsx:64`](../../packages/ui/src/core/app-header.test.tsx#L64)

- The old tree leak that failed CI
  [`EventDetailWrapper.test.tsx:514`](../../apps/web/src/features/events/EventDetailWrapper.test.tsx#L514)
