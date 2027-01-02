---
baseline_commit: e94f8fa943ef7c347de6b02e12a6fe451b783c7e
---

# Story 16.12: Put Scout in the navigation and give the Feed to moderators

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.12
- Story key: `16-12-put-scout-in-the-navigation-and-give-the-feed-to-moderators`
- Status: done
- Process tier: Full (page gate by role), as in `epics.md`
- Slice: C26 (batch `s-C26`), **Story 16.12 only**, working branch `claude/s-C26-preview` (the story changes what the web renders: `CLAUDE.md` section 7). A child never merges and the script runs without `--merge`. After dev the story goes to `review` (`decisions/s-C26.md`).
- Merge condition (owner, 2026-12-30, `decisions/s-C26.md`): the pull request is merged "when the Scout page works in production" (`epics.md`, "Story 16.12"; AD-75 rule 3). The root session confirms that with the owner before merging, unless it can verify it itself.
- Depends on: 16.10 (done: the page at `/scout`, linked from nowhere), 16.11 (done: the bell). Wave 7 of the order of merging (contracts 12).
- Used by: nothing. This is the last story of Epic 16.

## Story

As a user,
I want Scout in the main menu,
so that I find it;
as the owner,
I want the Feed kept for moderators.

## Acceptance Criteria

Source: `epics.md`, "Story 16.12" (six criteria, kept in meaning; the sync note of 2026-12-25 applies), PRD 3.7 ("Display Subscribed Events"), 3.11 (wizard), 3.12 ("Feed in the User Menu", "Main Navigation"), 3.23 (FR157, FR166), spine AD-75, `scout-shared-contracts.md` sections 10, 11, 12.1, and the approved mockup `ux-designs/ux-festgrid-2026-12-25/mockups/03-menu-desktop-coming-soon.png` (frames "Menu" and "Desktop").

1. **Navigation.** The main navigation holds, in this order, Discover, Scout, Favorites and Calendar, in the phone bar and the desktop sidebar (expanded and collapsed). Scout goes to `/scout`, takes the place of Feed in `navEntries`, and is marked current on `/scout` (and not on `/`). Feed is not in the main navigation.
2. **Feed in the user menu.** `profileMenuEntries` has a Feed entry (`/feed`) for a moderator only (`requiresModerator: true`), placed right before "Moderator Items" (as the mockup does), carrying the small mono uppercase mark `MODERATOR` / `MODERATOR` (the mockup's tag) as visible text, so the link's accessible name is "Feed Moderator" (drawn upper case by CSS). A signed-in user who is not a moderator, a signed-out visitor and a user whose role is not yet known see no Feed entry.
3. **The gate.** `/feed` uses `useRequireModerator()` (through the existing `ModeratorGate` in `page.tsx`, as the wizard page does): a signed-out visitor gets the shared sign-in popup, any other signed-in user is sent to Discovery with `router.replace` and **no request for the Feed's events** (nor for its subscriptions, `me` apart) is made; a moderator sees the Feed exactly as today (the Feed itself does not change). This is a gate on the page, not on the data: `Query.events` still answers a user's own `isFromSubscribedAccount` (AD-75 rule 2).
4. **The wizard exit.** The onboarding wizard ends on `/feed` for a moderator and on Discovery (`/`) for anyone else, **also while the role is still unknown** (the exit is `/feed` only when the role is known to be `moderator`). A safe `redirect` still wins over both.
5. **Nothing else sends a user to `/feed`.** The app, its push notifications and its emails are searched for `/feed` (route strings, `href`, `push`, `replace`, `path`, notification and email builders, the service worker, docs of the app). The result is recorded in this story's Completion Notes (the dev repeats the search; this file records the search made at creation, below, under "The `/feed` search"). Any link to `/feed` that a non-moderator can reach is removed or made role dependent. A test keeps it that way (see Task 7).
6. **One pull request, merged when Scout works in production.** The four changes (navigation, user menu entry, gate, wizard exit) are one pull request (AD-75 rule 3), no migration, no API change; the end-to-end tests that use the Feed sign in as a moderator (`feed.spec.ts`, and the Feed routes of `responsive-overflow.spec.ts` and `responsive-popups.spec.ts`).
7. **The `[PLANNED: Epic 16]` marks of the PRD sections are resolved** with this story (18 marks at creation; Task 9 lists them): each becomes a plain statement of what is built, with the Epic 16 note kept in the amendment text, and nothing is claimed that is not built.
8. **Translations, both files, same keys:** `Nav.scout` ("Scout" in `en` and `id`); `UserMenu.feed` ("Feed" in `en`; "Feed" in `id`, as the mockup shows) and `UserMenu.moderatorMark` ("Moderator" in both, drawn upper case by CSS); `Nav.feed` is **removed** from both files (contracts 10). `NavKey` loses `feed` and gains `scout`.
9. **Accessibility (WCAG 2.2 AA, `frontend-ui.md` "Accessibility"):** the new nav item and the Feed menu row have cases in all three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader), with a moderator and a non-moderator variant for the menu; the Scout item has `aria-current="page"` on `/scout`, its collapsed-rail hover label also shows on keyboard focus (existing `NavRailItem` behaviour, asserted); the mark is visible text, 11 px or more, and is not the only signal that the entry is moderator-only (the role gate and the mark agree); a long Indonesian label plus the mark does not wrap or overflow the row (`min-h-11` kept); no permanent yellow row (the mockup's yellow Feed row is read as hover or focus, which every row already has).
10. **Tests move with the change** (Task 8): every existing test that named the Feed as the second nav item now names Scout; the "nothing links to /scout yet" ratchet of 16.10 becomes "exactly the navigation links to /scout"; a ratchet or test pins that `navEntries` has no `/feed`.
11. **Legal documents:** the dev checks the diff against `CLAUDE.md` section 8 and records the result in the Completion Notes. At creation none of the triggers is expected to apply (no new data, vendor, storage, retention, sign-in, notification, AI use or paid term; the four legal files do not mention the Feed or the menu: searched), so the expected note is `Legal docs: no change`. `CURRENT_LEGAL_VERSION` is not raised.

## Tasks / Subtasks

- [x] **Task 1: Start** (AC: #6)
  - [x] 1.1 `git fetch origin master`, merge `origin/master` into the working branch (merge, never rebase). Check the row of this story on `origin/master` still reads `ready-for-dev` or `in-progress` with this session's claim; if `review` or `done`, stop and ask.
  - [x] 1.2 Read `project-context.md`, `project-rules/frontend-ui.md` (Accessibility, "Every sign-in gate is the popup", the sidebar and tab bar paragraphs), `security.md` (the auth and sign-out paragraphs), `testing.md`; the PRD sections named in the ACs by grep.
- [x] **Task 2: Main navigation** (AC: #1, #8)
  - [x] 2.1 `packages/ui/src/core/app-shell/nav-entries.ts`: replace `{ labelKey: 'feed', href: '/feed', icon: Rss }` with `{ labelKey: 'scout', href: '/scout', icon: Radar }` in the same position (second). Drop the unused `Rss` import there. (`Radar` is exported by the installed `lucide-react`; checked at creation.)
  - [x] 2.2 `AppShell.tsx`: `NavKey = 'discover' | 'scout' | 'favorites' | 'calendar' | 'login' | 'menu'`. `AppShellWrapper.tsx`: `labels.scout = t('scout')` in place of `feed`.
  - [x] 2.3 Check `useNavRailItemInteraction` / `NavRailItem` mark `/scout` current by exact path and `/` only on `/`; Scout has no sub-route (the existing "`/` vs `/feed`" test already covers the prefix rule; add the `/scout` case).
- [x] **Task 3: User menu entry** (AC: #2, #8, #9)
  - [x] 3.1 `profile-menu-entries.ts`: add `{ id: 'feed', labelKey: 'feed', href: '/feed', icon: Rss, requiresModerator: true, markLabelKey: 'moderatorMark' }` immediately before `moderator-items`; add the optional field `markLabelKey?: string` to `ProfileMenuEntry` (doc comment: a short visible tag after the label, read as part of the name). `moderator-items` keeps `dividerBefore: true`, so the divider falls after Feed, as in the mockup order (Archive, Feed, divider, Moderator Items).
  - [x] 3.2 `UserMenu.tsx`: after the label span, when `entry.markLabelKey` and `labels[entry.markLabelKey]` exist, render `<span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">` (tokens only; no hex; 11 px is the floor). Not `aria-hidden`. No new component file (Gate 2).
  - [x] 3.3 `AppShellWrapper.tsx` `userMenuLabels`: `feed: tUserMenu('feed')`, `moderatorMark: tUserMenu('moderatorMark')`.
  - [x] 3.4 If the mark sits on `bg-muted` (hover) with `text-muted-foreground`, add that pair to `apps/web/src/a11y/token-contrast.test.ts` for both themes (the file is the registry for every pair); if the pair is already there, say so in the Completion Notes.
  - [x] 3.5 Other moderator entries (Moderator Items, Moderator Tools; the mockup tags them too) are **not** marked here: the epic names only the Feed. Record the difference from the mockup in the Completion Notes (see "Choices for approval", item 3).
- [x] **Task 4: The Feed gate** (AC: #3)
  - [x] 4.1 `apps/web/src/app/[locale]/feed/page.tsx`: wrap `<FeedContent />` in `<ModeratorGate>` (inside the existing `Suspense`/`RouteLoader`), as `wizard/.../page.tsx` does. `ModeratorGate` mounts its children only for a moderator, so `FeedContent`'s queries never run for anyone else.
  - [x] 4.2 `feed-content.tsx`: remove the now redundant `useRequireSession()` call and its import (the gate owns it); keep `enabled: !!session && !isLoading && timezoneSettled`. The page is otherwise unchanged. If a reviewer prefers the hook inside `FeedContent`, the same effect must hold: no `getEvents`, `getMySubscriptions` request before `authorized` (assert it in a test either way).
  - [x] 4.3 `feed-content.test.tsx` mocks the session; keep it as the content test (the content is only mounted for a moderator now). Add `feed/page.test.tsx` (or `feed-gate.test.tsx`): signed out calls the login prompt and fetches nothing; a user with `role: 'user'` is sent to `/` by `router.replace` and no `GetEvents` request is made; `moderator` renders the content; role pending renders the `RouteLoader` and makes no events request.
- [x] **Task 5: Wizard exit** (AC: #4)
  - [x] 5.1 `wizard-registry.types.ts`: `defaultExitPath` stays (the exit for everyone); add optional `moderatorExitPath?: string` (doc comment: used only when the role is known to be `moderator`). `wizard-registry.ts` onboarding: `defaultExitPath: '/'`, `moderatorExitPath: '/feed'`.
  - [x] 5.2 One pure function `resolveWizardExitPath(wizard, role, safeRedirect)` in `apps/web/src/features/wizard/` (kebab-case file, `.test.ts` beside it): safe redirect first; else `moderatorExitPath` when `role === 'moderator'` and it is defined; else `defaultExitPath`. An unknown role (`undefined`, `null`) and any other role give `defaultExitPath`.
  - [x] 5.3 `wizard-page-content.tsx` `onComplete` uses it; the role comes from `useMeQuery(graphqlClient, undefined, { enabled: !!session })` (already cached by `ModeratorGate`'s `useRequireModerator`, so no extra request). The existing test with `defaultExitPath: '/dashboard'` keeps passing; add cases: moderator ends on `/feed`; role `user` and role unknown end on `/`; a safe `redirect` wins; an unsafe one falls back by role.
- [x] **Task 6: Locales** (AC: #8)
  - [x] 6.1 `apps/web/locales/en.json` and `id.json`: add `Nav.scout`, `UserMenu.feed`, `UserMenu.moderatorMark`; remove `Nav.feed`. Check no other file reads `Nav.feed` (grep `t('feed')` in `AppShellWrapper` only). The translations parity test must stay green.
  - [x] 6.2 Leave the `FeedPage`, `Metadata.feedTitle` and `Wizards.onboarding` texts as they are (the Feed itself does not change). The non-moderator variants in `FeedPage` (`emptyStateViewer`, `emptyStateViewerCta`) become unreachable: do not remove them here; note them in the Completion Notes as a small follow-up (a defer-to-board item if the dev agrees).
- [x] **Task 7: The `/feed` search and its ratchet** (AC: #5, #10)
  - [x] 7.1 Repeat the search of "The `/feed` search" below at the head of the branch and record the result.
  - [x] 7.2 Replace the "nothing links to /scout yet (AC 1)" block of `apps/web/src/features/scout/scout-card-mapping.ratchet.test.ts` with "only the navigation links to `/scout`" (the one allowed place: `packages/ui/src/core/app-shell/nav-entries.ts`), keeping its walk and its scanned-file floor; add to a ratchet (same file or `nav-entries.test.ts`) that `navEntries` holds exactly `/`, `/scout`, `/favorites`, `/my-calendar` in that order and no `/feed`, and that every `profileMenuEntries` entry for `/feed` has `requiresModerator: true`.
- [x] **Task 8: Tests that change** (AC: #9, #10)
  - [x] 8.1 Unit, `packages/ui`: `AppShell.test.tsx` (hover labels `['Discover', 'Scout', 'Favorites', 'Calendar', ...]`), `bottom-bar-slot.test.tsx`, `profile-menu-entries.test.ts` (new `describe` for the Feed entry: position right before `moderator-items`, moderator only, mark key, icon `Rss`; and `navEntries` has no `/feed`, has `/scout`), `UserMenu.test.tsx` (moderator sees Feed with the mark and the name "Feed Moderator" (drawn upper case by CSS); a user and a signed-out visitor do not), `useNavRailItemInteraction.test.ts` (a `/scout` case; the `/feed` cases there test a generic link and may stay).
  - [x] 8.2 Accessibility, the three suites under `packages/ui/src/a11y/`: `wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx` (tab order `['Discover', 'Scout', 'Favorites', 'Calendar', ...]`), `wcag-screen-reader.test.tsx` (link names; the Feed menu row for a moderator and its absence for a user); the `navLabels` objects in these files, in `EventDetailWrapper.test.tsx` and `EventDetailLoading.test.tsx` change `feed` to `scout`. Run `pnpm run test:a11y`.
  - [x] 8.3 `apps/web`: the new gate test (4.3), the wizard tests (5.2, 5.3), `login-prompt-provider.test.tsx` and `job-announcer-provider.test.tsx` use `/feed` only as an example path (no change needed; confirm).
  - [x] 8.4 E2E (Playwright; critical flows only): `feed.spec.ts` uses the **moderator** state (`E2E_AUTH_MODERATOR_STORAGE_STATE`) instead of `E2E_AUTH_STORAGE_STATE` (which global setup points at the moderator under fake auth but may be set to anything by hand), and gains a case "an ordinary user who opens `/en/feed` lands on `/en`" (user state, as `moderator-only-pages.spec.ts` does). `moderator-only-pages.spec.ts` gains the menu check: a user's profile menu has no `/feed` link; a moderator's has one. `responsive-overflow.spec.ts`: move `/en/feed` from the `signed in` (user) list to the `moderator` group; the "profile menu with a Jobs badge" test visits `/en/feed` as a user: use `/en/favorites`. `responsive-popups.spec.ts` (`route: '/en/feed'`, `session: 'user'`, and the moderator entries that use it): use a route a user can open (`/en/favorites`) for the user entries; leave moderator entries on `/en/feed`. One new browser scenario in `scout.spec.ts` (or `nav.spec.ts`): from `/en`, click Scout in the navigation, land on `/en/scout`, Scout is marked current, Feed is not in the bar. `packages/visual-audit` default routes (`page-overflow-audit.ts`, `audit-args.ts`): keep `/en/feed` only if the audit signs in as a moderator; otherwise drop it (check, do not guess).
  - [x] 8.4a The browser tests need a local stack with `E2E_FAKE_AUTH=1`. If they cannot run in the dev session, report them as **not run**, never as passed. (Reported **not run**: no local fake-auth stack or browser in this session. See Completion Notes.)
- [x] **Task 9: Documents** (AC: #7)
  - [x] 9.1 PRD (`prd.md`), the 18 marks at creation (line numbers at creation, grep `PLANNED: Epic 16`): 3.2.6 (line 55), line 61, 3.7 "Display Subscribed Events" (152), 3.12 "Feed in the User Menu" (233), 3.11 wizard (268 and 279: the amendment text says "[PLANNED...]"; make it a plain statement), 3.12 "Main Navigation" (289), "Coming-Soon Features" (290), heading 3.23 (514), 4.25 (2191), 4.26 (2229), the Scout surfaces line (2256), "Scout Data" (2303), "Coming-Soon Interest" (2312), "Scout Filter Limit" (2336), the Scout metric (2366), the "Feed for Moderators Only" paragraph (559) and any other hit of the grep. Resolve each against what is **built** (read the code before you write "built"; items that were deferred or are PRO-only and not built stay worded as such, and any mark that is not Epic 16's own is left alone).
  - [x] 9.2 Spine: AD-70 to AD-75 headers and the three "Planned amendment (2026-12-25), Epic 16; NOT YET BUILT" lines (175, 1096, 4167) change to the `[BUILT: ...]` form AD-76 uses, with the story numbers. UX `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`: "Global Navigation" table (Feed row becomes Scout; Feed stays a route, reached from the user menu for moderators), the "five top-level destinations" wording, the rail paragraph (Discover/Scout/Favorites/Calendar) and the `/feed` route line. `epics.md`: "Planned, not yet built" in the Epic 16 source line and the FR166 line. `project-context.md`: the "Epic 16 is Scout, reserved" mention stays true; add nothing unless a rule changed. `scout-shared-contracts.md` section 10: mark the `Nav.scout`/`UserMenu.feed` row built.
  - [x] 9.3 `docs/infrastructure/*` and `architecture-diagram.md`: no change (no service, queue, Lambda, scraper, database, host or library added).
- [x] **Task 10: Legal check and finish** (AC: #11)
  - [x] 10.1 Check the diff against `CLAUDE.md` section 8 and write the result (expected `Legal docs: no change`).
  - [x] 10.2 Run the commands of the Verification Plan; fill the File List and Completion Notes; set the story and its `sprint-status.yaml` row to `review` (the row moves with the code pull request).

## Dev Notes

### Planned-changes block and read-before-edit list

The Epic 11 and 12 block of `project-context.md` does not touch this story (no extraction, schedule, list query, card, registration, outbound link or geocoding change). Files that exist and are **edited** (UPDATE), read in full at creation:

| File | Current state | What this story changes | Must be preserved |
| --- | --- | --- | --- |
| `packages/ui/src/core/app-shell/nav-entries.ts` | `navEntries`: Discover `/` (`Compass`), Feed `/feed` (`Rss`), Favorites, Calendar | Feed row becomes Scout `/scout` (`Radar`) | order of the other three; the interface `NavEntry` |
| `packages/ui/src/core/app-shell/AppShell.tsx` | renders `navEntries` in the phone bar and the sidebar through `NavRailItem`; `NavKey` union includes `feed` | `NavKey` swaps `feed` for `scout` | collapsed-rail hover labels, `aria-current`, the bottom-bar slot, sidebar fold |
| `packages/ui/src/core/app-shell/profile-menu-entries.ts` | ordered list; `requiresModerator` entries are filtered by `role === 'moderator'` in `UserMenu`; `moderator-items` and `moderator-tools` have `dividerBefore` | a Feed entry before `moderator-items`, new optional `markLabelKey` | every existing entry and id (tests pin positions: Jobs after Account Settings, privacy-settings after ai-filters) |
| `packages/ui/src/core/app-shell/UserMenu.tsx` | maps `visibleEntries` to `Link` rows with icon, label span and two inline badges (`moderator-items` count, `jobs` badge with `sr-only` sentence) | renders the mark span when `markLabelKey` is set | the badges, divider rule, first/last item keyboard handlers |
| `apps/web/src/components/layout/AppShellWrapper.tsx` | `labels: Record<NavKey, string>` (`feed: t('feed')`) and `userMenuLabels` | `scout`, `feed` (menu), `moderatorMark` labels | everything else |
| `apps/web/src/app/[locale]/feed/page.tsx` | server component: metadata, `Suspense` with `RouteLoader`, `<FeedContent />` | wrap in `ModeratorGate` | `force-dynamic`, metadata, the fallback |
| `apps/web/src/app/[locale]/feed/feed-content.tsx` | client; calls `useRequireSession()`; `useMeQuery` for `isModerator`; queries enabled by session | drops `useRequireSession()` | the whole Feed (queries, filters, cards, calendar, picker) |
| `apps/web/src/features/wizard/wizard-registry.ts` and `.types.ts` | onboarding: `defaultExitPath: '/feed'`, `requiresModerator: true` | `defaultExitPath: '/'`, `moderatorExitPath: '/feed'` | steps, `requiresModerator` |
| `.../wizard/[wizardKey]/[stepSlug]/wizard-page-content.tsx` | `onComplete`: `safeRedirect || wizard.defaultExitPath` | exit chosen by role | safe-redirect handling, `buildTargetUrl` keeps `redirect` |
| `apps/web/locales/en.json`, `id.json` | `Nav.feed` ("Feed" / "Umpan"); `UserMenu` has no feed entry | keys as in AC 8 | every other key |

Also read, not edited: `features/auth/use-require-moderator.ts` (`unauthorized` leads to `router.replace('/')` in an effect; `useRequireSession()` opens the sign-in popup; a moderator stays authorized across a failed refetch), `features/auth/moderator-gate.tsx` (children only when `authorized`, else `RouteLoader`), `features/wizard/is-safe-redirect-path.ts`, `NavRailItem.tsx`.

### The `/feed` search (made at creation, on the branch head)

Searched `apps/web/src`, `apps/web/public`, `apps/backend/src` (notification, email and Lambda code), `packages/ui/src`, `packages/domain/src`, `packages/shared-types`, `packages/analytics`, `docs/infrastructure`:

- **Sends a user to `/feed` (the two that matter):** `nav-entries.ts` (the main navigation, removed by Task 2) and `wizard-registry.ts` (`defaultExitPath`, Task 5).
- **Route and page files of the Feed itself:** `app/[locale]/feed/*`; list hand-offs use `fromList=feed` and are written by the Feed page only, so only a moderator creates them.
- **Tests and tooling that use `/feed` as an example path:** `login-prompt-provider.test.tsx`, `job-announcer-provider.test.tsx`, `firebase-messaging-sw.test.ts` (an already open window), `useNavRailItemInteraction.test.ts`, the a11y suites, `packages/visual-audit` default routes, `eslint-a11y-scope.mjs`, `domain` ratchets that name `feed-content.tsx`.
- **Push notifications, emails, backend:** no builder produces a `/feed` path or URL (notification `path`s are jobs, event and moderator pages; the service worker follows `data.path` for a same-origin path only). Backend hits of the word "feed" are unrelated (scraper feeds, the AD "feed query condition" in `packages/domain`).
- **Docs of the app:** the PRD, UX and wizard text only (Task 9).
- The dev repeats this search before finishing; a new hit that a non-moderator can reach is a finding to fix, not to record.

### Behaviour notes

- **Why `ModeratorGate` and not the hook inside `FeedContent`:** `FeedContent` starts `useGetMySubscriptionsQuery`, `useMeQuery`, the infinite events query and the favorites mutation on mount. A hook inside it runs after those start, so a user would cause a Feed request before the redirect. `ModeratorGate` mounts the content for a moderator only (the pattern of the wizard and of Account Settings). AC 3 is met because the gate is `useRequireModerator()`.
- **A moderator who is mid-session and refetches:** `useRequireModerator` keeps `authorized` when a refetch fails after the role was read (it checks the role before the error), so the Feed does not throw a moderator out.
- **Old links:** `/feed` for a user goes to Discovery with `replace`, so Back does not return to the gated page (PRD "an old link leads to Discovery", `[ASSUMPTION]` there, now built).
- **The wizard cannot be reached by a non-moderator** (`requiresModerator`, `ModeratorGate`), so the `/` exit is reachable only through a role that changes during the wizard or a registry entry added later; the rule is still required (AC 4, sync note of 2026-12-25) and tested as a pure function.
- **Event detail "back" and Next/Previous:** `fromList=feed` keeps working for a moderator. A non-moderator who types `?fromList=feed` gets the existing handling for an unknown list (no change; `navigation-hook.ts` is not edited).
- **Deploy order (AD-75 rule 4):** the migration and the API are already deployed (no API change here). No service, queue, Lambda or library is added.
- **Do not touch:** `Query.events` and its `isFromSubscribedAccount` answer, the Feed's content, the Scout page, the bell, the `FeedPage` texts.

### Architecture & UX Gate Findings

- **Gate 1 (architecture) and Gate 3 (foundations):** sourced from the epic readiness report (`epic-readiness/epic-16-readiness.md`, `swept: true`, 2026-12-25), which lists no prerequisite for 16.12 and notes "No story bypasses the API"; this story has no API, data or infrastructure change. The lightweight guard found nothing the sweep did not anticipate (no new external service, data entity or infra dependency).
- **Gate 2 (UI complexity and reusability), run at creation in the persona of Freya:** **No gap.** The nav change is a one-row data swap; the menu change adds a Feed entry and one optional field and a small inline tag in `UserMenu.tsx`, the same shape as the existing count badge and jobs badge; the tag has no state, hook or second consumer. No new component file and no prerequisite story. Risks handed to the dev (all in the ACs): the accessible name ("Feed Moderator", drawn upper case by CSS), tag size and contrast (11 px floor, tokens, contrast pair registered), no permanent yellow row, long Indonesian label without wrap, the Scout icon and `aria-current`, removal of the dead `Nav.feed` key, and the three a11y suites.
- **No prerequisite story was added** to `sprint-status.yaml` or `epics.md`.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: No mismatch found.
- Impacted fields/contracts: none in the database, GraphQL or shared types. TypeScript only: `NavKey` (a union in `packages/ui`), `ProfileMenuEntry` (one new optional field `markLabelKey?: string`), `WizardDefinition` (one new optional field `moderatorExitPath?: string`). `me.role` is the existing string (`'moderator'`), compared exactly.
- Required DB migration changes: No changes required (AD-75 rule 4: no migration).
- Required TypeScript type changes: the three above; all additive except the `NavKey` swap, whose only consumers are `AppShell`, `AppShellWrapper` and tests (grep at creation).
- Backward compatibility and rollout notes: the web only. An old tab holding the previous bundle still shows Feed in the bar until reload and then meets the gate; no server contract is involved. Merge when Scout works in production (see Story Details).
- Verification checks: `pnpm --filter web build` and `pnpm --filter @festgrid/ui` type check (the `labels: Record<NavKey, string>` object fails to compile if a key is missed); the translations parity test; the new tests.

### State management and async loaders

- **State:** no new state. Server State (React Query) for the existing `me` query only; no URL State, no Client Global State (zustand). The role used for the wizard exit is the cached `me` result.
- **Loader:** Non-Blocking. The gate shows the shared `RouteLoader` while the role loads (the route-shell fallback of `frontend-ui.md`, "Route-Level Suspense Fallback"), exactly as the wizard and Account Settings do; no blocking overlay, no new skeleton.

### Analytics (AD-5) and translations (AD-6)

- **Analytics:** none. The navigation sends no events today and none is added; no event name or payload is introduced. `ph-no-capture` not needed (no user-typed content).
- **Locale keys (`en`, `id`, next-intl, same keys in both files):** `Nav.scout` = "Scout" / "Scout"; `UserMenu.feed` = "Feed" / "Feed"; `UserMenu.moderatorMark` = "Moderator" / "Moderator" (upper case by CSS `uppercase`, so the text in the file is mixed case). Removed: `Nav.feed` ("Feed" / "Umpan").

### Legal documents (`CLAUDE.md` section 8)

- Triggers checked at creation: no new kind of personal data, vendor, storage key, retention change, sign-in method, notification type, AI use or paid term; a change of who sees which page and menu entry is not a trigger (the documents do not mention the Feed or the menu: searched `apps/web/content/legal/*`). Expected Completion Note: `Legal docs: no change`. `CURRENT_LEGAL_VERSION` is not raised. The dev still checks the final diff.

### Package boundaries

- **Reusable UI:** the nav entries, the user menu and the tag stay in `packages/ui/src/core/app-shell/` (they are already there; the tag is not reusable on its own, Gate 2).
- **Reusable function or mechanism:** `resolveWizardExitPath` is web-only, tiny and uses no DB or Node API; it lives in `apps/web/src/features/wizard/` beside the registry it reads, not in `packages/domain` (it depends on the web's `WizardDefinition` type). No `packages/domain` change, so no 100% coverage task.
- **Dependency rules:** React Query, nuqs and zustand stay in `apps/web` (only the existing `useMeQuery`); no new package, library or schema validator. Playwright stays in `apps/web`.
- **Schema changes:** none (so no Drizzle-kit migration). **Query DSL (AD-1, AD-2):** no event collection is read; no endpoint added. **Cloud or external service:** none, `SETUP_WALKTHROUGH.md` is not touched.

### Previous story intelligence

- **16.10 (done):** the page lives at `app/[locale]/scout/`; its ratchet `scout-card-mapping.ratchet.test.ts` has a block "nothing links to /scout yet (AC 1)" with a `LINK` regexp and a scanned-file floor: this story turns it into "only the navigation links". The page already handles a signed-out visitor (sign-in popup over the static title, closing leads to Discovery), so the Scout link can go to every visitor without a new gate. Its end-to-end tests mock the Scout API with made-up data (`helpers/scout-page.ts`); reuse that for the new navigation scenario.
- **16.11 (done):** the Scout page works with the bell; `deploy` order note: "Story 16.12 (navigation) waits for both" parts of 16.11 (merged).
- **Reviews of 16.10 and 16.11:** the habit was a11y gaps (names, focus, forced colours) and tests asserting one direction only. Assert both: a moderator sees Feed **and** a user does not; the user never triggers a `GetEvents` request **and** is redirected.
- **Wizard history:** `requiresModerator` and `ModeratorGate` on the wizard came from the owner decision of 2026-12-25 (`moderator-only-pages.spec.ts`).

### Git intelligence

`master` head at creation: merge of PR 602 (Story 16.11 part B); the working branch `claude/s-C26-preview` carries only the decisions commit `17fbf1a`. Recent commits are Scout page and bell rounds; none touches `nav-entries.ts`, `profile-menu-entries.ts`, `UserMenu.tsx`, the Feed or the wizard. Merge `origin/master` first (Task 1). Push order for a preview branch is in `CLAUDE.md` section 7 (the branch already ends in `-preview`: one push, grouped commits).

### Latest technical information

No new library or version. `lucide-react` (installed version) exports `Radar` (checked). Next.js and next-intl as in the repo; the gate relies on the existing `useRouter().replace` from `@/i18n/navigation`. `useQueryState` and nuqs are not involved.

### Project Structure Notes

- New: `apps/web/src/features/wizard/resolve-wizard-exit-path.ts` and `.test.ts`; `apps/web/src/app/[locale]/feed/feed-gate.test.tsx` (or `page.test.tsx`); optionally `apps/web/e2e/nav.spec.ts` (or a case in `scout.spec.ts`).
- Updated: the files of the table above, the tests of Task 8, the locale files, the planning documents of Task 9, `sprint-status.yaml` (status only).
- Variances: the epic says "marked as in the prototype" for the Feed entry: the approved mockup marks it with the `MODERATOR` tag; the same tag on Moderator Items and Moderator Tools is left out (choice 3).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Story 16.12: Put Scout in the navigation and give the Feed to moderators"; "Epic 16 (Scout)"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-75 (rules 1 to 4); AD-7 (auth surface, unchanged)]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 10, 11, 12, 12.1, 13]
- [Source: PRD `prd.md`, 3.7, 3.11, 3.12, 3.23 (FR157, FR166); the 18 `PLANNED: Epic 16` marks]
- [Source: `_bmad-output/planning-artifacts/ux-designs/ux-festgrid-2026-12-25/EXPERIENCE.md` and `mockups/03-menu-desktop-coming-soon.png`; `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`, "Global Navigation"; `DESIGN.md` `components.nav`]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md` (swept)]
- [Source: `_bmad-output/project-context.md`; `_bmad-output/project-rules/frontend-ui.md`, `testing.md`, `security.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C26.md` (owner decisions; merge condition)]
- [Source: `_bmad-output/implementation-artifacts/16-10-show-the-scout-page.md`, `16-11-ask-for-notifications-per-filter-with-a-bell.md`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`: grep for "16.12" found no entry that names this story]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/frontend-ui.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-75 (rules 1 to 4), AD-7 (no new field), AD-33 (not touched)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 10, 11, 12, 12.1, 13
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no backend, queue or database change; `architecture-diagram.md` and `high-level-overview.md` unchanged)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/ui/src/core/app-shell/nav-entries.ts`, `AppShell.tsx` (`NavKey`), `profile-menu-entries.ts`, `UserMenu.tsx`
- `apps/web/src/components/layout/AppShellWrapper.tsx`
- `apps/web/src/app/[locale]/feed/page.tsx`, `feed-content.tsx`, new gate test
- `apps/web/src/features/wizard/wizard-registry.ts`, `wizard-registry.types.ts`, new `resolve-wizard-exit-path.ts` (+ test), `app/[locale]/wizard/[wizardKey]/[stepSlug]/wizard-page-content.tsx` (+ its test)
- `apps/web/locales/en.json`, `id.json`
- Tests: `AppShell.test.tsx`, `bottom-bar-slot.test.tsx`, `profile-menu-entries.test.ts`, `UserMenu.test.tsx`, `useNavRailItemInteraction.test.ts`, the four a11y suites, `EventDetailWrapper.test.tsx`, `EventDetailLoading.test.tsx`, `scout-card-mapping.ratchet.test.ts`, `token-contrast.test.ts` (if a new pair)
- E2E: `feed.spec.ts`, `moderator-only-pages.spec.ts`, `responsive-overflow.spec.ts`, `responsive-popups.spec.ts`, `scout.spec.ts` or new `nav.spec.ts`; `packages/visual-audit` default routes only if the check of 8.4 says so
- Documents: PRD, spine, `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`, `epics.md`, `scout-shared-contracts.md` (Task 9)
- Story file and `sprint-status.yaml` (status), `deferred-work.md` only if a finding is deferred
- Not touched: `apps/backend`, `packages/database`, `packages/domain`, `packages/shared-types`, `apps/infrastructure`, `.github/workflows`, `apps/web/content/legal` (unless the check changes its answer), the Scout page and bell code.

### Rule Mapping

- AD-75 rule 1 (Scout gate unchanged; static title under the popup) -> nothing to build; the link may go to every visitor.
- AD-75 rule 2 (Feed uses `useRequireModerator()`, gate on the page not the data) -> Task 4; `Query.events` untouched.
- AD-75 rule 3 (Scout replaces Feed in `navEntries`; Feed is a moderator entry of the user menu; wizard exit by role; all ship together) -> Tasks 2, 3, 5; AC 6.
- AD-75 rule 4 (migration and API first; nothing added) -> no migration, no API.
- `frontend-ui.md` Accessibility rules 1 to 8 -> AC 9, Task 8.2; Neobrutalist tokens (tokens only, mono for tags, contrast pair registered) -> Task 3.2, 3.4; "Every sign-in gate is the popup" -> `useRequireModerator` already uses `useRequireSession`; Route-level fallback -> `ModeratorGate`'s `RouteLoader`.
- i18n (AD-6): both locale files, same keys (AC 8). Contracts 10 and 11 -> file owner is 16.12 for `nav-entries.ts`, `profile-menu-entries.ts`, `AppShell.tsx`, `AppShellWrapper.tsx`, `wizard-registry.ts`, `feed-content.tsx` (16.2 only passes the zone there: keep it).
- Contracts 12.1: user menu entries "both kept" with 15.3 (History) -> keep History and every other entry.
- Persistent rules: UI reuse in `packages/ui` (stays there); function reuse (not reusable, web-only); no external service; analytics none; state and loader categories stated; no schema change.
- Testing rules: testing trophy (integration with Vitest and msw, E2E for the critical flow only); `packages/domain` untouched so no coverage rule; a test must not depend on the real clock (none needed).

### Verification Plan

- From the repository root: `pnpm --filter @festgrid/ui test` and `pnpm --filter @festgrid/ui lint`; `pnpm run test:a11y`; `pnpm --filter web test` for the files above (then the whole suite; record failures that are not yours); `pnpm --filter web lint`; `pnpm --filter web build` (type check of the `Record<NavKey, string>`); the translations parity test; `pnpm --filter @festgrid/visual-audit test` if its routes change.
- Runtime proof: the Playwright specs of Task 8.4 on a local fake-auth stack, **or** state plainly that they were not run. A manual check at 375, 768 and 1280 px (phone bar with four items, collapsed and expanded sidebar, the user menu in English and Indonesian with the longest label).
- Boundary proof: `git diff --stat origin/master` lists only the files of the File List (files that came in through merged master are not this story's); nothing in `apps/backend`, `packages/database` or `apps/infrastructure`.
- The `/feed` search repeated and recorded (Task 7.1).

## Pre-Coding Approval Gate

State: **approved** by the root session on 2026-12-31 on the owner's autopilot delegation (`decisions/s-C26.md`, "Gate of Story 16.12"): all choices as written, choice 3 and choice 7 as recorded there.

- [x] Scope confirmation: the four changes of AC 1 to 4 as one pull request, the `/feed` search and its ratchet (AC 5, 10), the E2E moves (AC 6), the PRD marks and the related documents (AC 7), translations (AC 8), accessibility (AC 9). No API, database or infrastructure change.
- [x] Architecture and boundary confirmation: gate through `ModeratorGate` / `useRequireModerator()`; nav and menu stay in `packages/ui`; the exit function stays in `apps/web`; no new component file; no `packages/domain` change.
- [x] Testing plan confirmation: unit and component tests, the three a11y suites, the gate test (no events request for a user), the exit function tests, the updated ratchet, E2E on a moderator state (and a user redirect), with "not run" reported if the stack is missing.
- [x] Choices that go beyond the epic's wording, each with its source (for the human to approve):
  1. **The Scout icon is `Radar`** (lucide). Source: the approved mockup's bottom-bar glyph is a radar-like mark; the epic names no icon; mechanical.
  2. **The Feed row sits right before "Moderator Items"**, after Archive, History and Embed Widgets in the code's order. Source: mockup frame "Menu"; contracts 12.1 (both kept with History).
  3. **Only the Feed carries the `MODERATOR` mark; Moderator Items and Moderator Tools do not** (the mockup tags all three). Source: epic AC 1 names only the Feed; widening it touches two long-standing entries. Say if you want all three marked (one more line per entry).
  4. **Indonesian label is "Feed", not the old "Umpan"**. Source: mockup frame "Menu" shows "Feed".
  5. **The gate is `ModeratorGate` in `page.tsx`, and `FeedContent` drops its own `useRequireSession()`.** Source: AC "any other signed-in user goes to Discovery without a request for the Feed's events"; the wizard's precedent.
  6. **Wizard exit: `defaultExitPath: '/'` plus `moderatorExitPath: '/feed'`, chosen by the cached `me` role; unknown role gives `/`.** Source: epic AC 3 and the sync note of 2026-12-25.
  7. **Resolving the PRD marks also updates the spine headers (AD-70 to AD-75), the UX "Global Navigation" and the Epic 16 source line of `epics.md`**, so the documents do not contradict each other. Source: AC 7 names the PRD only; the spine says "when this file and the spine disagree, the spine wins" (contracts, intro). Say if you want the PRD only.
  8. **`FeedPage.emptyStateViewer*` texts are left in place** (unreachable by a user now). Source: "the Feed itself does not change".
  9. **Legal documents: expected `no change`.** Source: `CLAUDE.md` section 8; the owner's batch rule "the dev checks the legal documents and records the result".
- [x] Explicit human approval state: **approved** (root, 2026-12-31, owner's autopilot delegation)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-16-readiness.md`, swept) lists no prerequisite for 16.12 beyond the done stories 16.10 and 16.11; Gate 2 ran at creation: no gap. Confirm only that no gap was found.

## Testing Requirements

- [x] Integration and component tests: the nav entries (order, no `/feed`, `/scout` current), the user menu (moderator, user, signed out, role unknown), the Feed gate (signed out; user redirected with no events request; moderator renders; role pending shows the loader), the wizard exit (moderator `/feed`; user and unknown `/`; safe redirect wins; unsafe redirect falls back), translations parity.
- [x] Accessibility: the three suites in `packages/ui/src/a11y/` (axe, keyboard order, screen-reader names), run with `pnpm run test:a11y`.
- [x] Ratchets: only the navigation links to `/scout`; `navEntries` has no `/feed`; any `/feed` menu entry is moderator-only.
- [x] E2E (Playwright, critical flows only; written and moved, **not run** here, no fake-auth stack): moderator opens the Feed from the menu; a user landing on `/en/feed` ends on `/en`; the navigation takes a user to Scout; the existing Feed specs run as a moderator; responsive-overflow routes for the Feed run as a moderator. Report "not run" when the fake-auth stack is unavailable.
- [x] Unhappy paths (testing rule b): a failed `me` query never opens the Feed (a visitor whose role could not be read is sent to Discovery, as `useRequireModerator` does; a moderator whose role was already read is kept through a failed refetch); a user redirect makes no events request.

## Deliverables Checklist

- [x] Navigation: Scout in the phone bar and sidebar; Feed out of it
- [x] User menu: moderator-only Feed entry with its mark
- [x] `/feed` gated by `useRequireModerator()`; no events request for others
- [x] Wizard exit by role; safe redirect still wins
- [x] Locale keys in both files; `Nav.feed` removed
- [x] Tests updated and new; a11y suites; ratchets; E2E moved to moderator state
- [x] The `/feed` search recorded; PRD marks resolved; related documents updated
- [x] Completion Notes: choices as approved, commands run and results (failures that are not this story's named), E2E run or "not run", `Legal docs` line, the merge condition, the unreachable `FeedPage` viewer texts follow-up

## Out of Scope

- Any change to the Feed's content, queries, filters or calendar; to `Query.events` or `isFromSubscribedAccount`; to the Scout page, filters, bell or API.
- Marking Moderator Items and Moderator Tools with the `MODERATOR` tag (choice 3); removing the `FeedPage` texts for non-moderators (choice 8).
- A replacement list of followed accounts' events for ordinary users (owner, 2026-12-25: nothing replaces it).
- The shared header and filter panel redesign of the lists (Epic 13/14 UX of 2026-12-30), the PRO and notification features, any push or email change.
- Server-side refusal of the Feed for non-moderators by the API (the gate is the page's, AD-75 rule 2).
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction: AC 1 to 11
- [x] Required tests passing (unit, component, ratchets, a11y suites; E2E reported **not run**)
- [x] Lint and type checks passing for the touched packages (`@festgrid/ui`, `web`, and `visual-audit` if touched)
- [x] Accessibility: each new or changed control has a case in the three suites under `packages/ui/src/a11y/`, meets `frontend-ui.md` "Accessibility" rules 1 to 8
- [x] Legal docs: checked against `CLAUDE.md` section 8; the result is written in the Completion Notes
- [x] Architecture diagram: unchanged (no service, queue, Lambda, scraper, database, host or major library added); `high-level-overview.md` unchanged
- [x] The pull request is one pull request of the four changes; merge only when the Scout page works in production (the root session confirms with the owner); status handling: `review` travels in the code pull request

## Completion Status

- [x] Implementation complete; all tasks done; status `review`. The Playwright specs and the manual check at 375, 768 and 1280 px were **not run** (no browser stack in this session).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), story creation and development 2026-12-31.

### Debug Log References

- A unit test on the new Feed row showed the accessible name read "FeedModerator" (two inline spans, no whitespace). Fixed with a whitespace text node between the label and the mark in `UserMenu.tsx` (a flex row draws no whitespace, the accessible name keeps it): the name is "Feed Moderator".
- The wizard page test needed `useMeQuery` mocked (partial mock that keeps the other generated exports).
- Keyboard test: Tab order in the menu is Archive, History, Embed Widgets, Feed, Moderator Items, so the Feed case starts from Embed Widgets.

### Completion Notes List

- **Choices as approved** (gate of 2026-12-31): Scout icon `Radar`; Feed row before Moderator Items; only the Feed carries the `MODERATOR` mark (Moderator Items and Moderator Tools stay unmarked although the mockup tags all three: the AC names only the Feed); Indonesian label "Feed"; gate through `ModeratorGate` in `page.tsx`; wizard exit by role through `resolveWizardExitPath`; spine, UX and `epics.md` updated with the PRD.
- **Navigation (AC 1, 8):** `navEntries` second item is Scout `/scout` (`Radar`); `NavKey` swaps `feed` for `scout`; `Nav.feed` removed, `Nav.scout`, `UserMenu.feed`, `UserMenu.moderatorMark` added in `en` and `id`.
- **User menu (AC 2, 9):** Feed entry (`requiresModerator`, `markLabelKey: 'moderatorMark'`) right before Moderator Items; the mark is visible `font-mono text-[11px] uppercase` text, not `aria-hidden`, name "Feed Moderator" (CSS draws it upper case). Contrast: the mark is `muted-foreground` on `popover` (new pair registered in `token-contrast.test.ts`) and on `muted` at hover (pair already registered).
- **Gate (AC 3):** `/feed` is wrapped in `ModeratorGate`; `FeedContent` lost its own `useRequireSession()`. `feed-gate.test.tsx` asserts: signed out gets the popup and nothing mounts; a user is sent to `/` with `replace` and no request is made; a moderator sees the Feed; a pending role keeps the loader; a failed `me` query sends the visitor to `/` and never opens the Feed, while a moderator whose role was already read stays through a failed refetch (behaviour of `useRequireModerator`; the loader is for the pending state only). The old signed-out test in `feed-content.test.tsx` now asserts no request and nothing drawn.
- **Wizard exit (AC 4):** `defaultExitPath: '/'`, `moderatorExitPath: '/feed'`, pure `resolveWizardExitPath` (safe redirect, then moderator exit only when the role is known to be `moderator`, else default); tests for moderator, user, unknown role, safe redirect, unsafe redirect.
- **The `/feed` search (AC 5, Task 7.1), repeated at the branch head** over `apps/web/src`, `apps/web/public`, `apps/backend/src`, `packages/ui/src`, `packages/domain/src`, `packages/shared-types`, `packages/analytics`, `docs/infrastructure`: the only places that name the `/feed` route are the Feed page itself, the moderator-only user-menu entry and the wizard's moderator exit (both gated by role); the main navigation no longer does. No push notification, email, service worker or backend builder produces a `/feed` path. Remaining word hits are code comments about `feed-content.tsx`. No link to `/feed` that a non-moderator can reach was found. Ratchets: only `nav-entries.ts` links to `/scout` (with a scanned-file floor); `navEntries` is exactly `/`, `/scout`, `/favorites`, `/my-calendar`; every `/feed` entry of the profile menu is moderator-only.
- **Tests moved:** nav label objects and orders in `AppShell`, `bottom-bar-slot`, the four a11y suites, `EventDetailWrapper` and `EventDetailLoading` tests; new cases in all three a11y suites (Scout current page and no Feed link in axe; moderator and user Feed menu variants in axe, keyboard and screen reader).
- **E2E (Task 8.4), written and moved, NOT RUN:** `feed.spec.ts` signs in as a moderator and has a user-redirect case; `moderator-only-pages.spec.ts` checks the menu (no `/feed` link for a user, "Feed Moderator" for a moderator) and `/en/feed` joined its gated paths; `responsive-overflow.spec.ts` moved `/en/feed` to the moderator group and the Jobs badge test to `/en/favorites`; `responsive-popups.spec.ts` uses `/en/favorites` for the user entry; `scout.spec.ts` has the navigation scenario. There is no local fake-auth stack or browser in this session, so none of these ran. `packages/visual-audit` routes need no change: that audit runs signed out and already lists the other gated routes (it shows the popup over the shell). The manual check at 375, 768 and 1280 px was **not done**.
- **Verification Plan commands run (root, unfiltered):** `run-check --kind lint` pass; `--kind build` pass (includes the `Record<NavKey, string>` type check); `pnpm run test:a11y` pass (ui 323, web 316); `pnpm --filter @festgrid/ui test` pass; `apps/web` vitest 276 files, 3423 tests pass (includes the translations parity test). `run-check --kind test` (full) exits 1 with 47 failures, **all in `apps/infrastructure`** (`FestgridBackendStack` CDK tests, untouched by this story); a sample of them (BUG-074) passes when run alone, so they look like load or timeout failures of the parallel run, not a regression. Not fixed here; the root should rerun it or the CI result decides.
- **PRD (AC 7):** all 18 `[PLANNED: Epic 16; not yet built]` marks resolved (none left); each is now a plain statement, the amendment tags kept (headings 3.23, 4.25, 4.26 read "built in Epic 16"). The `[ASSUMPTION]` on the old-link redirect was left (not the owner's statement). Spine: AD-70 to AD-75 headers and the three amendment lines changed to the BUILT form; UX "Global Navigation" and the `/feed` and `/scout` route lines; `epics.md` Epic 16 source line and FR157 to FR166 lines; contracts section 10 row.
- **Follow-up (small):** the `FeedPage.emptyStateViewer` and `emptyStateViewerCta` texts are now unreachable (the Feed is for moderators); left in place as the story said. A defer-to-board item if the owner agrees.
- **Legal docs: no change.** None of the section 8 triggers applies (no new data, vendor, storage, retention, sign-in, notification, AI use or paid term; the legal files do not mention the Feed or the menu). `CURRENT_LEGAL_VERSION` not raised.
- **Architecture diagram and `high-level-overview.md`:** unchanged (nothing added).
- **Review follow-up round (2026-12-31), 7 patches, same-cause search per patch:**
  - ✅ [Patch 1] `/feed` ratchet: `scout-card-mapping.ratchet.test.ts` now has one scan (`scanForRoute`) for both routes over `apps/web/src`, `packages/ui/src`, `apps/web/public`, `apps/backend/src` and `packages/domain/src` (`.ts/.tsx/.js/.mjs`; keys `href`, `push`, `replace`, `path`, `url`, `*Path`, `*Url`). Same cause fixed: the `/scout` scan had the same narrow reach (app and ui only), now uses the same roots. A self-test pins the pattern. Test for the fix: the new ratchet (it fails on any new `/feed` link in those roots).
  - ✅ [Patch 2] Wording aligned (Testing Requirements, these notes): a failed `me` read sends a visitor home; the loader is only for pending. New test: a moderator whose role was read stays through a failed refetch. Same cause: no other story text said "keeps the loader" for the error case (grep).
  - ✅ [Patch 3] PRD Section 7 Scout metric: "to be measured". Same cause: the other 17 resolved marks were re-read against the code; the 3.23 lines for events (`coming_soon_*`) are built, none other claims a report.
  - ✅ [Patch 4] Mark span `shrink-0 whitespace-nowrap`; `UserMenu.test.tsx` pins both and `min-h-11`; `AppShell.test.tsx` asserts Scout `aria-current` on `/scout` and its collapsed-rail label shown on hover and focus (`group-focus-visible:opacity-100`, item focusable). Same cause: no other element in the story adds inline text to a menu row.
  - ✅ [Patch 5] `feed-content.test.tsx`: wall-clock wait replaced by `waitFor` on an idle query cache. Same cause: a search of the story's added test lines for `setTimeout`/`waitForTimeout` found no other (the e2e `waitForTimeout` lines are older).
  - ✅ [Patch 6] `useNavRailItemInteraction.test.ts`: the hook matches exactly (AC 4), so Task 2.3's "or sub-path" is not the behaviour; the test is renamed and pins `/scout/filters` as not current. The nav needs no sub-path match (Scout has no sub-route). Not changed in code (no scope change).
  - ✅ [Patch 7] `FeedContent` reads of `meData`, `isModerator`, `isRoleKnown` are not dead (empty-state text and link, choice 8); a comment says the guarantee lives in `ModeratorGate`. No test possible for a comment; the empty-state tests of `feed-content.test.tsx` already cover both roles.
  - Legal docs: no change (test, comment and wording changes only; PRD metric wording is not a legal trigger).
  - Verification after the round: `run-check` lint pass, build pass; `pnpm run test:a11y` pass (web 316); `@festgrid/ui` 3040 tests pass; `web` 3426 tests pass (276 files). The unfiltered `run-check --kind test` hit its 1200 s limit and was killed (not a test failure; the earlier full run had only `apps/infrastructure` CDK failures from load), so the two affected packages were run directly. E2E still **not run** (no fake-auth stack).
- **Extra follow-up round (2026-12-31), 4 patches of round 2, same-cause search per patch:**
  - ✅ [Patch 1] "Feed Moderator (drawn upper case by CSS)" in AC 2, Task 8.1, Gate 2 and `profile-menu-entries.ts`. Same cause: grep for `Feed MODERATOR` over the story, `apps`, `packages`, `docs` and the planning documents found no other. No test: wording only (the tests and E2E already assert "Feed Moderator").
  - ✅ [Patch 2] PRD 4.25 and 4.26 comments. Same cause: grep of `prd.md` for `NOT YET BUILT` and `PLANNED (Section 3.23` leaves line 2163 (Section 3.20) and line 700, neither Epic 16; the "none left" note above is now true. No test: PRD text.
  - ✅ [Patch 3] `routeLink` matches the string literal, not the key. New self-test lines (`redirect`, `navigate`, `openWindow`, `pathname`, keys `to`/`link`/`redirectTo`/`target`, `#top`, `new URL`, a variable, an array, a template with a prefix) fail against the old pattern; the real scans of both routes still give the same files, so no false hit. Same cause: the `/scout` scan shares the pattern and has its own self-test lines.
  - ✅ [Patch 4] File List and boundary line now include `deferred-work.md` and `backlog.yaml`. No test: documentation.
  - Legal docs: no change (comment, wording and test changes only).
  - Verification: `run-check` lint pass, build pass; `web` tests pass (3 tasks); `@festgrid/ui` tests pass (2 tasks); the unfiltered full run was not repeated (it hit its time limit last round), only the two filtered runs of the packages touched.
- **Merge condition:** merge only when the Scout page works in production; the root confirms with the owner. A child never merges.

### Change Log

- 2026-12-31: Extra follow-up round after the second review: 4 patches fixed (accessible-name wording, two PRD code-comment marks, wider `/feed` and `/scout` ratchet, File List). Status `review`.
- 2026-12-31: Follow-up round after the code review: 7 review patches fixed (see Review Findings and the notes below). Status `review`.
- 2026-12-31: Story 16.12 implemented: Scout in the navigation, moderator-only Feed in the user menu with a MODERATOR mark, `/feed` gated by `ModeratorGate`, wizard exit by role, locale keys, tests, ratchets, E2E moves (not run), PRD and related documents resolved. Status `review`.

### File List

- `packages/ui/src/core/app-shell/nav-entries.ts`, `AppShell.tsx`, `profile-menu-entries.ts`, `UserMenu.tsx`
- `packages/ui/src/core/app-shell/AppShell.test.tsx`, `bottom-bar-slot.test.tsx`, `profile-menu-entries.test.ts`, `UserMenu.test.tsx`
- `packages/ui/src/hooks/useNavRailItemInteraction.test.ts`
- `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `apps/web/src/components/layout/AppShellWrapper.tsx`
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/web/src/app/[locale]/feed/page.tsx`, `feed-content.tsx`, `feed-content.test.tsx`, `feed-gate.test.tsx` (new)
- `apps/web/src/features/wizard/wizard-registry.ts`, `wizard-registry.types.ts`, `resolve-wizard-exit-path.ts` (new), `resolve-wizard-exit-path.test.ts` (new)
- `apps/web/src/app/[locale]/wizard/[wizardKey]/[stepSlug]/wizard-page-content.tsx`, `wizard-page-content.test.tsx`
- `apps/web/src/features/events/EventDetailWrapper.test.tsx`, `EventDetailLoading.test.tsx`
- `apps/web/src/features/scout/scout-card-mapping.ratchet.test.ts`
- `apps/web/src/a11y/token-contrast.test.ts`
- `apps/web/e2e/feed.spec.ts`, `moderator-only-pages.spec.ts`, `responsive-overflow.spec.ts`, `responsive-popups.spec.ts`, `scout.spec.ts`
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `festgrid-architecture-spine.md`, `epics.md`, `scout-shared-contracts.md`
- `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`
- `_bmad-output/implementation-artifacts/deferred-work.md` (the Story 16.12 section), `backlog.yaml` (row FIND-261231-xsu)
- `_bmad-output/implementation-artifacts/16-12-put-scout-in-the-navigation-and-give-the-feed-to-moderators.md`, `sprint-status.yaml` (status only)

### Review Findings

Code review 2026-12-31 (Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran; each read the four rule files). 0 decision-needed, 7 patch, 1 defer batch, 12 dismissed. The owner's recorded answer for patch findings: "Leave as action items".

- [x] [Review][Patch] The `/feed` ratchet is narrower than AC 5: add a source scan that fails on a new `/feed` href, push or replace in `apps/web/src` outside the Feed page, the moderator-only menu entry and the wizard's `moderatorExitPath` (as the `/scout` scan does) [apps/web/src/features/scout/scout-card-mapping.ratchet.test.ts] — fixed: new ratchet "only the moderator-only places point at /feed" (scans app, ui, public, backend, domain; expects exactly `wizard-registry.ts` and `profile-menu-entries.ts`), plus a pattern self-test.
- [x] [Review][Patch] Test "never opens the Feed when the role query failed" asserts a redirect to `/`, while the Testing Requirements and the Completion Notes say "keeps the loader". Align the wording (behaviour follows `useRequireModerator`; a moderator whose role was already read is kept) [apps/web/src/app/[locale]/feed/feed-gate.test.tsx] — fixed: test renamed to say it redirects; new test keeps a moderator through a failed refetch; Testing Requirements and Completion Notes reworded.
- [x] [Review][Patch] PRD Section 7 metric line "Scout (Section 3.23)" lost its PLANNED mark and reads as built, but no report or analytics for the weekly share and the return rate exists (only the three coming-soon events). Reword as "to be measured" [prd.md, Section 7 metrics] — fixed: worded "to be measured", names the three events that exist.
- [x] [Review][Patch] AC 9 gaps in tests: no check that a long Indonesian label plus the mark does not wrap or overflow (the mark span has no `shrink-0` / `whitespace-nowrap`), and no assertion that Scout's collapsed-rail hover label also shows on keyboard focus [packages/ui/src/core/app-shell/UserMenu.tsx, AppShell.test.tsx] — fixed: mark has `shrink-0 whitespace-nowrap` (test pins them and `min-h-11`); AppShell test asserts Scout's collapsed-rail label shows on focus.
- [x] [Review][Patch] `feed-content.test.tsx` waits `setTimeout(resolve, 50)` to assert "nothing drawn": a wall-clock wait (testing.md, "Time in Tests"). Replace with a deterministic wait or `waitFor` on a settled state [apps/web/src/app/[locale]/feed/feed-content.test.tsx] — fixed: `waitFor` on an idle query cache, no wall-clock wait.
- [x] [Review][Patch] `useNavRailItemInteraction.test.ts`: the `/scout` case is named "and on a sub-path" but has no sub-path case; add one (`/scout/...`) or rename [packages/ui/src/hooks/useNavRailItemInteraction.test.ts] — fixed: the hook matches exactly (AC4), so the test is renamed and pins `/scout/filters` as not current.
- [x] [Review][Patch] `FeedContent` still reads `meData`, `isModerator` and `isRoleKnown` after losing `useRequireSession()`; the moderator-only guarantee lives only in `page.tsx`. Remove the now dead role reads or note in a comment that the gate owns it [apps/web/src/app/[locale]/feed/feed-content.tsx] — fixed: the reads are not dead (they pick the empty-state text and link); a comment says the guarantee is `ModeratorGate`'s.
- [x] [Review][Defer] `useRequireModerator`: a failed first `me` read sends a moderator home; an offline (paused) read shows the loader with no message; stale rail text in the UX `EXPERIENCE.md` [apps/web/src/features/auth/use-require-moderator.ts] — deferred, pre-existing

Dismissed as noise or by design (12): legal docs not recorded (the Completion Notes carry `Legal docs: no change`); `Umpan` to `Feed` (owner choice 4); mixed-case "Moderator" mark vs "MODERATOR" (CSS, recorded); wizard exit with an unknown role is `/` (AC 4); role compared case-sensitively (the API role is the lowercase string); missing menu label falls back to the key (typed labels, same as every entry); `design-artifacts` edit (required by Task 9.2); contrast pair coverage (registry covers both themes, hover pair already there); the `500` scan floor (the established pattern of the 16.10 ratchet); E2E skips without fake auth (existing convention, reported "not run"); fragment indentation; shared label fixtures.

Rules read: this session (core + frontend-ui, security, testing); Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported all four files.

### Review Findings (round 2)

Code review 2026-12-31, round 2 and last (whole diff `e94f8fa..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran). The seven round 1 patches were re-checked in code: all are really fixed (the `/feed` ratchet exists and passes, gate wording matches the code, PRD metric reworded, `shrink-0 whitespace-nowrap` and `min-h-11` pinned, wall-clock wait gone, `/scout/filters` pinned as not current, `FeedContent` role reads are live and commented). AC 1, 3, 4, 5, 6, 8, 10 and 11 pass; AC 2 and AC 7 fail on wording only. 0 decision-needed, 4 patch, 0 new defer, rest dismissed. Owner's recorded answer for patch findings: "Leave as action items".

- [x] [Review][Patch] The accessible name of the Feed row is written "Feed MODERATOR" in four places, but the code, the tests and the E2E produce "Feed Moderator" (the DOM text is "Moderator"; CSS `uppercase` only draws the capitals; the locale value and AC 8 already say mixed case). One finding, every place: story AC 2 (line 32), Task 8.1 (line 73), Gate 2 note (line 131), and the doc comment in `packages/ui/src/core/app-shell/profile-menu-entries.ts:12`. Reword to "Feed Moderator (drawn upper case by CSS)". The Debug Log and Completion Notes already say it right. Fixed: AC 2, Task 8.1, Gate 2 note and the doc comment in `profile-menu-entries.ts` now say "Feed Moderator" (drawn upper case by CSS).
- [x] [Review][Patch] AC 7 / Task 9.1 claim "all 18 marks resolved, none left", but two Epic 16 marks in other wording remain in the PRD code comments: `prd.md:2195` (4.25 ScoutFilter: "PLANNED (Section 3.23, FR158 to FR160, FR164): NOT YET BUILT.") and `prd.md:2233` (4.26 FeatureInterest: "PLANNED (Section 3.23, FR165): NOT YET BUILT."); their headings (2191, 2229) already say "built in Epic 16". Make both plain statements of what is built. Line 2163 (Section 3.20, FR143 to FR146) is not Epic 16's and stays; line 700 is not Epic 16 either. After the fix, grep `prd.md` for `NOT YET BUILT` and `PLANNED (Section 3.23` and record that none of Epic 16 is left; the Completion Notes sentence "none left" is then true. Fixed: `prd.md` 4.25 and 4.26 code comments are plain statements ("Built in Epic 16"); grep for `NOT YET BUILT` and `PLANNED (Section 3.23` finds none of Epic 16 (left: line 2163, Section 3.20, and line 700, neither Epic 16).
- [x] [Review][Patch] The `/feed` and `/scout` ratchet (`scout-card-mapping.ratchet.test.ts`, `routeLink`, line 42) matches only the keys `href|push|replace|path|url|*Path|*Url` followed by a quote, so AC 5's "a test keeps it that way" is only partly true. Not matched, for either route: `redirect('/feed')`, `navigate('/feed')`, `openWindow('/en/feed')`, `href={{ pathname: '/feed' }}`, keys `to`, `link`, `redirectTo`, `target`, `href='/feed#top'`, `new URL('/feed', base)`, a route held in a variable or array. Today's source has no such link (searched), so nothing is broken now. Widen the pattern to every quoted string literal that equals the route (`'/feed'`, `"/feed"`, `` `/feed` ``, with an optional locale prefix and a `?`, `#` or `/` after it) outside the allowed files, and add those shapes to its self-test (the same cause for the `/scout` scan, which shares `routeLink`). Fixed: `routeLink` now matches every quoted string literal equal to the route (with locale prefix and a `?`, `#` or `/` after it); self-test extended with the unmatched shapes.
- [x] [Review][Patch] The File List and the Verification Plan boundary ("nothing outside the list") omit two files the round 1 follow-up changed: `_bmad-output/implementation-artifacts/deferred-work.md` (the Story 16.12 section) and `backlog.yaml` (row FIND-261231-xsu). Add both to the File List. (The other files in the raw stat that are not listed, `epic-11-12-execution-slices.md`, `epic-18-readiness.md`, `decisions/s-C27.md` and the Epic 18 lines of `epics.md` and the spine, come from merged master and are not this story's.) Fixed: both files added to the File List and the boundary now covers them.

Dismissed or noted (not action items):
- A moderator whose first `me` read fails is sent home with no message, and an offline paused read shows the loader forever (`use-require-moderator.ts`): already deferred in round 1 as pre-existing (`useRequireModerator` itself is not changed here; the Feed now depends on it, but the wizard and Account Settings already did). Not raised again.
- `feed-content.test.tsx` signed-out test: the idle-cache `waitFor` is true at once, so only the later "nothing drawn" and "no request" assertions carry weight; the gate itself is covered by `feed-gate.test.tsx`. Weak, not wrong; no further round, so noted only.
- Role compare `toLowerCase()` in the badge poll versus the exact `'moderator'` in menu and gate: the API role is lowercase; theoretical.
- No active cue for a moderator on `/feed` (it is not a nav entry); cosmetic and by the story's design.
- The mark at 11 px: AC 9 sets 11 px as the floor.
- Wizard exit window while `me` is unresolved: the wizard is behind `ModeratorGate`, so the role is cached; by AC 4 an unknown role gives `/`.
- E2E and the 375, 768 and 1280 px manual check: **not run** (reported as such by the story); "no wrap" for a long Indonesian label is pinned by class names only, as jsdom has no layout. The label is "Feed" in both languages, so no long-label case exists.
- Scout is "Scout" in both locales: the contracts (section 10) say so.

Rules read: this session (core + frontend-ui lines 1-49, 107; security, testing in full). Blind Hunter: project-context, frontend-ui lines 49-139 only (not the whole file), security 1-23, testing 1-23. Edge Case Hunter: project-context, frontend-ui lines 49-129 only, security, testing. Acceptance Auditor: project-context, frontend-ui lines 49-139 only, security 1-23, testing 1-24. Each reviewer read a part of `frontend-ui.md` (the Accessibility and sign-in sections it needed), not the whole file.

### Review Findings (round 3)

Code review 2026-12-31, round 3 and last (whole diff `e94f8fa..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran; no test was run by the reviewers). The four round 2 patches were re-checked in code and text and are really fixed: "Feed Moderator" wording is right in AC 2, Task 8.1, the Gate 2 note and `profile-menu-entries.ts`; `prd.md` has no Epic 16 `PLANNED` or `NOT YET BUILT` mark left (the hits left are Epic 11, 15 and Section 3.20); `routeLink` matches every quoted route literal and its self-test holds the new shapes; the File List names `deferred-work.md` and `backlog.yaml`. AC 1 to 11 pass against the code. 0 decision-needed, 1 patch, 1 new defer batch, rest dismissed. Owner's recorded answer for patch findings: "Leave as action items". The one patch was fixed by the root session outside the pipeline on 2026-12-31 (wording only; no fourth review).

- [x] [Review][Patch] Task 2.3 (line 51) still says the nav marks `/scout` current "by exact path or sub-path". The code matches exactly (round 1 patch 6 pinned `/scout/filters` as not current, and its note admits Task 2.3 was not the behaviour), but the task text was never corrected. One place: reword Task 2.3 to "by exact path; `/` only on `/`; Scout has no sub-route". Wording only, no code.

Deferred (one batch, `deferred-work.md` "Deferred from: bmad-code-review Story 16.12, round 3 (2026-12-31)", backlog row FIND-261231-4cb): residual gaps of the `/feed` and `/scout` ratchet (`${origin}/${locale}/feed`, `new URL('feed', base)`, concatenated routes; roots and extensions scanned only for code; one combined floor) and weak assertions: `feed-gate.test.tsx` `mockRequest not called` (`FeedContent` and the hooks are mocked, `mockFeedMounted` is the real proof), `wcag-screen-reader.test.tsx` `has(log, 'link, feed')` lower case cannot fail, `feed.spec.ts` skips silently when only the old `E2E_AUTH_STORAGE_STATE` is set. No such link exists today and no AC is broken.

Dismissed or noted (not action items):
- A moderator whose first `me` read fails is sent home, and an offline paused read shows the loader forever (`use-require-moderator.ts`); the stale rail and "Menu contents" text of the UX `EXPERIENCE.md` (it still says "no manual collapse/expand control" and lists no Feed entry): all already deferred in round 1 (FIND-261231-xsu). Not raised again. Two reviewers raised the first one again.
- "The Feed is gated in the browser only": by design, AD-75 rule 2 ("a gate on the page, not on the data"; `Query.events` unchanged), recorded in AC 3 and Out of Scope.
- Scout for a signed-out visitor: the 16.10 page handles it (sign-in popup over the static title; AD-75 rule 1, Dev Notes). Not a gate change here.
- The idle-cache `waitFor` of the signed-out `feed-content.test.tsx` test: noted in round 2, not raised again; the gate is covered by `feed-gate.test.tsx`.
- `Umpan` to `Feed`, the wizard `defaultExitPath` being effectively dead for `onboarding`, the extra `me` read in the wizard (cached by `ModeratorGate`), the missing label fallback, the raw-key fallback in `UserMenu`: owner choices 4 and 6, AC 4, round 1 dismissals.
- `epics.md` says "Built (Stories 16.1 to 16.12)" while the story is in `review`: the merge condition is recorded as met (`decisions/s-C26.md`, 2026-12-31), so the wording stands.
- `decisions/s-C26.md` is not in the File List: it is written by the root session, not the dev. Test counts and `run-check` results in the Completion Notes could not be re-verified by the reviewers (nothing was rerun). E2E and the 375, 768 and 1280 px manual check stay **not run**, as the story says.
- Legal docs: no trigger applies (checked against `CLAUDE.md` section 8); `Legal docs: no change` is right.

Rules read: this session (project-context, frontend-ui lines 1-61 and 107, security, testing). Blind Hunter: project-context, security, testing and `frontend-ui.md` lines 48-59 plus a grep of the rest (not the whole file; its own report says so). Edge Case Hunter: project-context, `frontend-ui.md` lines 1-111, security, testing. Acceptance Auditor: project-context, security, testing, frontend-ui (it listed the file as read; its text shows it used the Accessibility part).
