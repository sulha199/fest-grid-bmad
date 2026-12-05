---
baseline_commit: e83c80aff742b65a17618697ad739172b2d9d6b1
---

# Story 12.5b: Add a bottom-bar slot to the app shell that replaces the tab bar on a page

## Story Details

- Epic: 12
- Story ID: 12.5b
- Status: ready-for-dev (**dev must not start: the Pre-Coding Approval Gate is HELD**, and its point 2 is an owner choice that decides what Part B builds)
- Depends on: UX; AD-33. **Story 12.5 depends on this story** and waits for it. Build order in this batch (owner answer B12, 2026-12-05): **12.5b first, then 12.5**, one batch, one pull request.

<!-- Created 2026-12-05 by bmad-create-story in the orchestrated batch p-12-5 (child request 12.5b_bmad-create-story). Decisions from the batch file `mailbox/context/12.5b_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-5.md`, sections "For every story in this batch", "Amendments of 2026-12-05", "Story 12.5b") are applied. Gate 1 and Gate 3 are cited from the Epic 12 readiness sweep; Gate 2 ran (Freya persona subagent, read-only) and RECOMMENDS A SPLIT: per the owner's rule the create step did NOT split, it says so at the gate (point 1 below). No gate and no merge is approved by anything in this file. Nothing here touches production, AWS, a secret or Gemini. -->

## Story

As a visitor on a phone,
I want the event page to show its action bar where the app's tab bar is,
so that the call to action is in reach without two stacked bars and without links hidden behind a bar.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.5b" (owner, 2026-12-04, D11 followed literally), made testable below. The dev agent changes neither `epics.md` nor the wording of an AC on its own. **Part A** (AC 1 to 7, 9 to 11) is the slot and holds whatever the owner picks at the gate. **Part B** (AC 8) is the main-menu control; **it is built as written only if the owner confirms the recommended candidate at gate point 2**; otherwise AC 8 is replaced by the chosen candidate's criteria and the Part B tasks change with it (the gate answer is recorded in this file before dev).

1. **The slot, one typed mechanism.** `AppShell` renders one slot container **after `<main>` and outside `<nav aria-label="Main">`**. A page fills it with the exported `BottomBarSlot` component (`packages/ui`, `core/app-shell/`): it portals its children into the slot, so the page's own React context, handlers and state keep working. The page chooses what is in it; the shell knows nothing about events. `BottomBarSlot` renders nothing on the server and until the slot node exists (SSR-safe: no `document`, no `createPortal` without a node). Outside an `AppShell` it renders nothing.
2. **Claim and release.** `BottomBarSlot` claims the slot in an isomorphic layout effect (a layout effect in the browser, an effect on the server, so no hydration warning) and releases it on unmount and on route change (the page unmounts). Claimants are a stack of ids: **the last claimant is the only one rendered** (two pages never fill the slot at once); in development a second claim logs one `console.error` naming both. When a page unmounts and the next page mounts in the same commit (Next and Previous, `loading.tsx` to `page.tsx`), release and claim land in one render: a test asserts the tab bar is never committed between them.
3. **The tab bar is not rendered while the slot is claimed (below `md`).** While claimed, the tab-bar block (the `md:hidden` bottom bar inside the nav) is **not rendered at all**, not covered, not `aria-hidden`, not `display: none`: none of its links or buttons is in the tab order or the accessibility tree (WCAG 2.4.11 Focus Not Obscured). It returns, unchanged, the moment the slot is released.
4. **Placement, tier and reserved height.** The slot container is `sticky bottom-0 z-overlay-sticky md:ms-16 xl:ms-56` and has **no padding, border, background or height of its own** (the filler supplies them, so a filler that is `lg:hidden` leaves a zero-height slot). Because it is in flow after `<main>`, **its height is reserved by construction** and the last content row is never covered (`EXPERIENCE.md` A-6); while claimed `<main>` drops `pb-14` (it keeps `md:pb-0`) and the root uses `min-h-dvh` as well as `min-h-screen` (so the bar is not below the browser toolbar on iOS). Below `md` the slot is full width; from `md` to `lg` the left rail is unchanged and the slot is aligned with the content, offset by the rail. The `z-overlay-sticky` token is used (never `z-45`); the Radix overlays (50) stay above it. **If the browser checks show `sticky` cannot do this (an ancestor's overflow, a toolbar quirk), the fallback is a `fixed` slot with its measured height reserved as padding; the API of AC 1 and 2 does not change** (decision recorded in the Dev Agent Record).
5. **Nothing changes where the slot is not claimed.** A page that does not claim keeps the tab bar, its `pb-14 md:pb-0` padding, the rail and every class **exactly as today on every route and breakpoint** (the only DOM difference is one empty slot `div`; a regression case per breakpoint at 320, 390, 767, 768, 1023 and 1280 px, and the existing `AppShell.test.tsx`, `AppShellWrapper.test.tsx`, `layout.test.tsx` and the e2e navigation specs pass unchanged). `post-selection/components/summary-bar.tsx` (`fixed bottom-14 md:bottom-0`) is **not** migrated and keeps working because its page does not claim.
6. **Focus is never hidden under the bar.** While claimed, `AppShell` measures the slot's height (a `ResizeObserver`, guarded when the API is missing, as in jsdom) and sets `scroll-padding-bottom` on the document element to it, and restores the previous value on release, so a control that receives focus by Tab is scrolled clear of the bar (WCAG 2.4.11). At `lg` and up, where the filler is hidden, the measured height is 0.
7. **Landmarks.** `AppShell` keeps **exactly one `<nav aria-label="Main">` in the DOM**. While the slot is claimed below `md` and no menu is open the nav holds nothing visible, so it is `max-md:hidden` (it leaves the accessibility tree there, instead of an empty "Main" landmark); it is shown again while the main menu (AC 8) or the profile sheet is open, because both live inside it. At most one "Main" landmark is in the accessibility tree at any width and state (a test per state).
8. **(Part B, owner choice at gate point 2) The main navigation stays reachable on a phone.** `EXPERIENCE.md` says the five destinations are "always reachable from the app shell"; the prototypes show no navigation while the bar is up, which would break that. Recommended: an `AppShell`-owned **main menu**. `AppShell` holds its open state and renders a sheet (Radix Dialog from `@radix-ui/react-dialog`, already a `packages/ui` dependency; `OVERLAY_MODAL_Z`; no `role="menu"`) titled "Main menu" with a visible, always-reachable **Close** control, Escape and outside tap closing it and focus returning to the control that opened it, listing Discover, Feed, Favorites and Calendar as plain links (the current one with `aria-current="page"`) and the profile entry (a signed-out visitor: a link to `/login`; signed in: a button that **closes this sheet first, then opens the existing User Menu sheet**, with focus returning to the menu button, or to `<main>` if that button is gone). The exported `MainMenuButton` (an `IconButton`, `md:hidden`, name "Main menu" / "Menu utama", `aria-expanded`, `aria-haspopup="dialog"`) opens it; **it renders only while the slot is claimed** (so a page can place it unconditionally and it never shows next to a tab bar). The page places it in its own header row (Story 12.5), never inside the bar. The sheet closes on route change, on slot release, and when the viewport reaches `md`. No new `<nav>` landmark is added.
9. **Opening state edge.** When the slot becomes claimed while the profile menu is open from the tab bar (the trigger is about to leave the tree), that menu closes once on the change from not claimed to claimed (not while claimed, because Part B reopens it from the main menu).
10. **Accessibility, names, theming.** EN and ID names for everything new (keys below); tokens only (`bg-background`, `border-border`, `text-foreground`, `bg-popover`; no hard-coded colour, no `slate-400`, no faded text), lucide icons, 44 px targets, visible focus ring kept, nothing interactive nested in another control, `aria-label` only where allowed (rules 1 to 5 of "Accessibility (WCAG 2.2 AA)"). Cases in the axe, keyboard and screen-reader suites (Testing Requirements) and the browser accessibility and responsive scenarios on a fixture page. No claim of "WCAG compliant" anywhere.
11. **No consumer, no server, no data.** No real route claims the slot in this story (Story 12.5 is the first consumer); the intercepted `@modal` route never uses it (its own sticky footer, Story 12.5). The browser scenarios use a fixture page that is served only when `E2E_FAKE_AUTH=1` (as `test-job-progress`). Web only: no `.graphql` document, no API change, no migration, no new dependency, no analytics event, no mention of `registrationOptions`.

## Tasks / Subtasks

- [ ] **Task 1: The slot mechanism (Part A; AC 1 to 7, 9, 11)**
  - [ ] 1.1 `packages/ui/src/core/app-shell/bottom-bar-slot.tsx`: `BottomBarSlotContext` (provided by `AppShell`), `BottomBarSlot`, a small internal hook; exported through `core/app-shell/index.ts`. Claimant stack of `useId()` ids, last wins, dev-only `console.error` on a second claim, `createPortal` only when this claimant is the last and the slot node exists (callback-ref state, so the node is known after the first commit), isomorphic layout effect for claim and release.
  - [ ] 1.2 `AppShell.tsx`: the slot `div` after `<main>`; tab-bar block rendered only when not claimed; `<main>` padding and root `min-h-dvh` while claimed; `max-md:hidden` on the nav in the state of AC 7; the `ResizeObserver` and `scroll-padding-bottom` of AC 6; the one-time close of the profile menu of AC 9. Nothing else in the file changes for an unclaimed page.
  - [ ] 1.3 Tests next to the code (Testing Requirements): `bottom-bar-slot.test.tsx`, `AppShell.test.tsx` (the unclaimed regression and the claimed cases).
- [ ] **Task 2: The main menu (Part B; AC 8; only as the gate answers)**
  - [ ] 2.0 **Precondition:** the owner's answer to gate point 2 is recorded in "Pre-Coding Approval Gate". If it is not the recommended candidate, stop and re-plan this task with the chosen one.
  - [ ] 2.1 `MainMenuSheet.tsx` (inside `AppShell`'s tree, Radix Dialog, `OVERLAY_MODAL_Z`, list of links from `navEntries`, `aria-current`, profile hand-off, Close control) and `MainMenuButton.tsx` (+ tests); context for the open state; `AppShell` props `mainMenuLabels?: { button: string; title: string; close: string }`. `packages/ui` stays free of `next-intl` and zustand.
  - [ ] 2.2 Close on route change (`currentPath`), on slot release and at the `md` breakpoint (`matchMedia('(min-width: 768px)')`); profile hand-off with focus return as in AC 8; check how `UserMenu`'s `triggerRef` behaves when its own trigger is not rendered, and pass the menu button's ref.
- [ ] **Task 3: Web wiring and fixture (AC 8, 10, 11)**
  - [ ] 3.1 `AppShellWrapper.tsx` passes `mainMenuLabels` (namespace `Nav`, keys below); `apps/web/locales/en.json` and `id.json`; the locale parity test.
  - [ ] 3.2 `apps/web/src/app/[locale]/test-bottom-bar/page.tsx` + a client fixture (a page that claims the slot with a bar of three fixed buttons and long content, a page that does not, and a button that releases it); `notFound()` unless `E2E_FAKE_AUTH === '1'`, exactly as `test-job-progress/page.tsx`.
- [ ] **Task 4: Tests (all ACs)**, written with each task, not at the end: Testing Requirements below, including the four `packages/ui/src/a11y/` suites and the browser scenarios.
- [ ] **Task 5: Records (done at the dev step)**: spine AD-33 note ("slot built by Story 12.5b" and what stays for 12.5); one rule in `_bmad-output/project-rules/frontend-ui.md` (a page that needs a bottom bar fills `BottomBarSlot`; never its own `fixed` bar over the tab bar; the filler is in flow, `lg:hidden` if it is only for phones, with its own height and safe-area inset); a line in the Dev Agent Record naming the `EXPERIENCE.md` and `DESIGN.md` lines this story makes true or deviates from (the main-menu control is a deliberate deviation from the prototype header; `design-artifacts/` is **not** edited here). Architecture docs (CLAUDE.md section 4): no service, queue, Lambda, scraper, database, host or library is added, so `architecture-diagram.md` and `high-level-overview.md` do not change; record that check.
- [ ] **Task 6: Verification**: V1 to V6 of the Verification Plan, output in the Dev Agent Record.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-12-01 (`epic-readiness/epic-12-readiness.md`, `swept: true`) and are cited, not re-run: Story 12.5 and 12.6 are web only (G1-1), so the same holds here; nothing in this story touches a schema, a document or a deploy order. **Lightweight guard (what the sweep did not anticipate):** the global app shell's missing bottom-bar slot is exactly the Gate 3 "global app shell used across 2 or more routes" type; it was **not** absorbed into 12.5 but made this story by the owner's gate answer. No external service, data entity or infrastructure dependency is new.

**Gate 2 (UI complexity and reusability): ran 2026-12-05 (Freya persona subagent, read-only, with the UX excerpts and code facts pasted in). Result: SPLIT RECOMMENDED, NOT DONE.** The gate sees two pieces: **(a) the slot mechanism** (context, `BottomBarSlot`, claimant stack, tab-bar hiding, sticky container, scroll padding) and **(b) the main menu** (`MainMenuButton`, the shell-owned sheet, the profile hand-off), which trips Gate 2's "a reusable component with non-trivial states and accessibility requirements, needed by every future slot filler" and is an owner decision whose outcome may shrink or remove it (so the slot should not wait for it). Per the owner's rule (batch file: "say so at the gate and do not split it alone") **this file is one story with a Part A and a Part B**, and the split is gate point 1. The create-step recommendation is to **keep one story** (one batch, one pull request, 12.5 needs both, and Part B is conditional on gate point 2), with the tasks ordered so Part A can be merged alone if the owner splits. If the owner splits, the new letter follows the project's lettering rule and `epics.md` and `sprint-status.yaml` are updated by the gate step, not here.

**Answers to the batch file's four questions**, from code and documents:
1. *How the slot works:* a page fills it with `<BottomBarSlot>` (context + portal, claimant stack); `AppShell` renders an empty zero-height slot `div` when nothing claims; the tab bar returns on release (AC 1 to 3). The mechanism is React context + portal in `packages/ui`, not zustand: project rule "State Management" allows zustand only in `apps/web` (package isolation), and a stored `ReactNode` in a store would lose the page's closures and re-publish on every render. State category: **local component state in `AppShell` plus React context (scoped, ephemeral UI state)**; no Server State, no URL State, no Client Global State.
2. *How navigation stays reachable:* `EXPERIENCE.md` "Global Navigation" says the five destinations are "always reachable from the app shell"; D11 says only that the bar replaces the tab bar. The prototypes (`detail-mobile-page.html` M1, `bar-states.html`) draw no navigation while the bar is up, and prototypes are not authoritative (A-8). The page route's own header gives only "Back to Events" (no list context) or Previous and Next (list context): it reaches Discover at most. **Recommendation: the shell-owned main menu of AC 8.** Candidates judged: *tab bar returns on scroll up*: rejected, it breaks AC 3 ("never rendered"), shifts layout and fights D11; *the five destinations in the bar's own menu*: rejected, it puts navigation in an action bar and squeezes the primary (about 150 px at 390 px); *back and close only*: fails the spec ("always reachable", "one tap to Home and Favorites"); *a menu control in the page header with a per-page link list*: the cheaper runner-up, but every future filler would copy the list. Cost of the recommendation: Favorites is two taps, not one, and the header row gains a control (a deliberate deviation from the prototype header, recorded in the Dev Agent Record for the next `bmad-ux` run).
3. *Routes and tests touched, tier, reserved space:* every route renders `AppShell` (`AppShellWrapper` in `[locale]/layout.tsx`), so the regression cases of AC 5 matter more than the new ones. Tier: `z-overlay-sticky` (45) for the slot, above the chrome tier (40: rail, tab bar, the profile sheet's backdrop) and below the modal tier (50); the main-menu sheet uses `OVERLAY_MODAL_Z`. Reserved space: in-flow `sticky`, by construction (AC 4).
4. *Gate 2 result and what 12.5 must supply:* above, and "What Story 12.5 must supply" below.

### Owner answers and decisions that shape this story

| Source | Decision |
|---|---|
| Owner, 2026-12-04, Pre-Coding Gate of 12.5 (relayed) | D11 followed literally: below `lg` the bar **replaces** the tab bar; the slot is built first as its own story with its own plan and gate; the stack-above-the-tab-bar design is removed. **Not** an approval of this story's plan. |
| Owner, 2026-12-05, B12 (relayed) | 12.5b is built **inside this batch, before 12.5** (one batch, one pull request). 12.5 waits for it. |
| Owner, 2026-12-05 (relayed) | Ended events: below `lg` no bar, the slot is not filled and the tab bar stays (so the shell must show the tab bar again when the slot is released: AC 3). |
| Batch file, "Story 12.5b" | Questions for this gate, each with a recommendation: (1) how the slot works, (2) how navigation stays reachable and no link is focusable behind the bar, (3) routes and tests touched, tier, reserved space, (4) Gate 2 result and what the slot needs from 12.5. Answered below from code and documents. |

### Current code state, what changes, and what must be preserved

Read in full before writing this section (UPDATE files):

- **`packages/ui/src/core/app-shell/AppShell.tsx` (233 lines, `'use client'`).** Root `<div className="min-h-screen flex flex-col bg-background text-foreground">`. One `<nav aria-label="Main">` holds: (1) the **tab bar**, `fixed inset-x-0 bottom-0 z-chrome ... md:hidden h-14` with the five `NavRailItem` links (from `navEntries`) and the profile item (`renderProfileItem('mobile')`); (2) the mobile `UserMenu` (a sheet below `md`, `isOpen && activeTrigger === 'mobile'`); (3) the rail, `fixed inset-y-0 start-0 z-chrome hidden md:flex ... w-16 xl:w-56`, with its own `UserMenu`. `<main className="flex-1 flex flex-col md:ps-16 xl:ps-56 pb-14 md:pb-0">` renders `ambientBanner` then `children`. State today: `isOpen`, `activeTrigger`, two trigger refs. **Changes:** the slot, the claimed state, the conditional tab-bar block and main padding, the nav's `max-md:hidden` in AC 7, the observer, the one-time menu close, and (Part B) the main menu. **Preserve:** the single nav landmark, the rail, both `UserMenu`s and their `triggerRef` contract, the profile item's two states (signed out: link to `/login`; signed in: `aria-expanded` disclosure), `moderatorPendingItemCount` and jobs badges, `ambientBanner` as `<main>`'s first child, every `NavRailItem` prop.
- **`packages/ui/src/core/app-shell/UserMenu.tsx`:** below `md` a bottom sheet (`fixed inset-x-0 bottom-0`, `OVERLAY_MODAL_Z`, a `z-chrome` backdrop) with a Close control; focus returns to `triggerRef.current` on close (line 58). It is hand-rolled, not Radix, by the project's own note; it is **not** rewritten here.
- **`apps/web/src/components/layout/AppShellWrapper.tsx`:** supplies `labels`, `userMenuLabels`, `renderLink={Link}` and the ambient banner to `AppShell`; Part B adds `mainMenuLabels`.
- **`apps/web/src/app/[locale]/layout.tsx`:** `<AppShellWrapper>{children}{modal}</AppShellWrapper>`: the `@modal` route renders inside the same `AppShell` and must not claim the slot.
- **`apps/web/tailwind.config.ts`:** tiers `chrome` 40, `overlay-sticky` 45, `overlay-modal` 50, `overlay-blocking` 60. `ad33-z-index-layering.ratchet.test.ts` (source scan) must stay green: no raw `z-40`/`z-45`/`z-50`.
- **Other fixed-bottom code:** `post-selection/components/summary-bar.tsx` (`fixed bottom-14 md:bottom-0 ... z-overlay-sticky`, relies on the tab bar) and `WeeklyCalendarView.tsx` (comments about the rail's `z-chrome`). Neither claims the slot; neither changes.
- **Tooling facts:** Tailwind `^3.4.1` (`min-h-dvh` and `max-md:` variants exist); `@radix-ui/react-dialog` is a `packages/ui` dependency (`JobProgressDialog.tsx`, `confirm-action-dialog.tsx`); `IconButton` (`core/ui/icon-button.tsx`) requires `label`, hides the icon, gives 44 px.
- **Not touched:** `EventDetailWrapper.tsx`, `EventDetailView.tsx` and every event file (Story 12.5), `get-event-by-slug-cached.ts`, `queries.graphql`, `apps/web/src/app/go`, `apps/web/src/features/go`, `apps/infrastructure`, `apps/backend`, `packages/domain`, `packages/database`, `design-artifacts/`.

### The slot (design to follow; the dev may refine names, not behaviour)

```tsx
// bottom-bar-slot.tsx (shape)
interface BottomBarSlotContextValue {
  slotNode: HTMLElement | null;           // set by AppShell's callback ref
  claimants: string[];                    // stack, last wins
  claim: (id: string) => void;
  release: (id: string) => void;
}
export function BottomBarSlot({ children }: { children: React.ReactNode }): React.ReactPortal | null
```

- `AppShell` owns `const [slotNode, setSlotNode] = useState<HTMLElement | null>(null)` and `const [claimants, setClaimants] = useState<string[]>([])`; `claimed = claimants.length > 0`. `claim` appends (idempotent); `release` removes by id. A claim made during render is a bug: only effects call them.
- The container: `<div ref={setSlotNode} data-bottom-bar-slot className="sticky bottom-0 z-overlay-sticky md:ms-16 xl:ms-56" />` as the last child of the root, after `<main>`. Sticky inside the `min-h-dvh flex flex-col` root pins to the viewport bottom while the page scrolls and rests at the end of the document, so the last content row is never under it. `min-h-dvh` and the removal of `pb-14` apply **only while claimed**, so every unclaimed route keeps today's exact classes.
- **Why not `fixed` plus padding:** a measured padding needs the filler's height before first paint and drifts when it changes; in-flow sticky has neither problem. The `fixed` fallback is in AC 4 if a browser check disproves sticky.
- **Scroll padding (AC 6):** `ResizeObserver` on `slotNode` while claimed; `document.documentElement.style.scrollPaddingBottom = `${height}px``, restored on cleanup; a filler hidden at `lg` reports 0. The observer callback never reads layout in a loop (one write per change). jsdom has no `ResizeObserver`: guard with `typeof ResizeObserver === 'undefined'` and test with a stub.
- **First paint on a hard load (accepted, say it in the pull request; gate point 4):** the server cannot know a page will claim, so a shared event link opened below `md` paints the tab bar and swaps it for the bar after hydration. Client navigation is flash-free (layout effect, one commit). Mitigation inside this story: **both are 3.5 rem tall** (the filler's height token equals the tab bar's `h-14`, so there is no layout shift, only the swap), and `BottomBarSlot`'s contract asks a filler to render its skeleton in the same claim while its data loads. The alternative (a route hint prop on `AppShell`, computed from the pathname in `AppShellWrapper`) couples the shell to routes and still flashes the other way for an ended event; it is **not** recommended.
- **Nav `max-md:hidden` (AC 7):** `className={claimed && !isOpen && !isMainMenuOpen ? 'max-md:hidden' : undefined}` on the existing `<nav>`. Both sheets render inside it, so they keep their place in the tree while open.

### The main menu (Part B; AC 8)

- State: `isMainMenuOpen` in `AppShell`, exposed through a second small context (`MainMenuContext`: `{ claimed, open, openMenu, triggerRef }`). `MainMenuButton` reads it and renders `null` when `!claimed` or outside an `AppShell`.
- Sheet: Radix `Dialog.Root`/`Content` rendered **inline inside the nav (no `Portal`)** so the one landmark holds it; `Dialog.Title` "Main menu"; a bottom sheet below `md` (`fixed inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-xl border-t bg-popover text-popover-foreground`, `OVERLAY_MODAL_Z`), overlay at the same tier; the project's overlay rule (Radix primitive, focus trap, Escape, focus return, `aria-modal`) is met by the primitive. Content: a plain `<ul>` of `NavRailItem`-style links built from `navEntries` with `labels`, `renderLink` and `currentPath` (`aria-current="page"` on the current one), then the profile entry. **Not** `role="menu"` (EXPERIENCE: a disclosure of navigation links).
- **Profile hand-off:** signed out: the same `/login` link the tab bar used. Signed in: a button "Profile" (the existing label, with the pending badge sentence of `moderatorPendingLabel`) that calls `setIsMainMenuOpen(false)` and then `toggleMenu('mobile')` in the next tick, with the User Menu's `triggerRef` pointing at the menu button's ref (focus returns there on close); if the button is gone (the slot was released meanwhile), focus goes to `<main>` (`tabIndex={-1}`). Two sheets are never open together.
- Closing: on `currentPath` change, on slot release (`claimed` becomes false), and when `matchMedia('(min-width: 768px)')` starts matching.
- Targets and room: the page header will hold back or Previous and Next, a kebab, the close (modal only) and this button at 360 px: every control keeps 44 px (the existing header buttons are 40 px today; Story 12.5 handles its own row).

### What Story 12.5 must supply or avoid (the two fit)

(For 12.5's own step 4.0 precondition; its file is not edited here.)
- **Filler:** `<BottomBarSlot><div role="region" aria-label=... className="lg:hidden ph-no-capture ... bg-background border-t pb-[env(safe-area-inset-bottom)]">...</div></BottomBarSlot>`: in flow, its own height, background, top border and bottom safe-area inset; **no `fixed`, no `ms-*`, no `bottom-*`, no outer margin** (the slot supplies position and rail offset). 12.5's draft says `h-16`: align it with the tab bar's `h-14` (3.5 rem) plus the inset, or report the shift. The `env()` inset needs `viewport-fit=cover` in the viewport meta; the dev checks it and records the result.
- **Skeleton:** the same height as the real bar, `aria-hidden` or `role="status"` as 12.5 AC 11 says, nothing focusable, claiming the slot in the same way so the tab bar does not flash while the event loads.
- **Ended events:** decide whether to claim **at render time from the event's state**, never claim and release later; a live-to-ended flip while the page is open releases the slot and the tab bar returns (accepted), and the menu button disappears with the claim.
- **Menu button:** the page places `<MainMenuButton />` in its own header row (`md:hidden` is built in), never inside the bar; the modal route does not render it (the modal has its own close control and never claims).
- **Panel markup:** one `role="region"` per variant with a localized name; at `lg` and up the filler is `display: none`, so nothing is exposed twice.

### Locale keys (EN and ID, namespace `Nav`, Part B only)

`mainMenuButtonLabel` ("Main menu" / "Menu utama"), `mainMenuTitle` ("Main menu" / "Menu utama"), `mainMenuCloseLabel` ("Close menu" / "Tutup menu"). The ID wording is the plan's proposal: keep the file's register (check the neighbouring `Nav` and `UserMenu` keys) and flag any doubt in the pull request. The sheet reuses the existing `Nav` labels for the five destinations and the existing profile label. Part A adds no string (the slot has no visible text). `packages/ui` receives them as props (`mainMenuLabels`), never `next-intl`.

### Analytics (AD-5)

None added: no event, no payload. (The bar's own events belong to Story 12.5.) `ph-no-capture` is the filler's job (Story 12.5, readiness G1-10); the main menu is navigation and is not an action bar.

### Data Type Compatibility & Migration Requirements

No changes required. Rationale: no database, GraphQL, REST or stored-data type is read or written; the new TypeScript types are `BottomBarSlotContextValue`, the optional `mainMenuLabels` prop of `AppShellProps` and the `MainMenuContext` value, all inside `packages/ui` and structurally satisfied by `AppShellWrapper`. Backward compatibility: both new props are optional and an `AppShell` used without them (tests, other callers) behaves as today. No rollout concern: web only, one deploy.

### Package boundaries, state, loaders, i18n, cloud setup

- **Reusable UI to `packages/ui`** (`BottomBarSlot`, `MainMenuButton`, the sheet; `core/app-shell/`). Browser and route glue to `apps/web` (labels, fixture route). **No reusable logic for `packages/domain`:** nothing here is pure business logic (the slot and the menu are React). No DB, ORM or Node-only import anywhere.
- **Package rules:** no new dependency; `@radix-ui/react-dialog` is already in `packages/ui`; no `zod`, `ajv`, state library or Firebase import; Vitest and Testing Library as the neighbours; Playwright stays in `apps/web`.
- **State:** see "Answers" 1 (local state plus context). **Loader category:** none (nothing asynchronous); the filler's skeleton belongs to Story 12.5 (Non-Blocking).
- **i18n:** keys above. **Cloud or external service:** none; `SETUP_WALKTHROUGH.md` is not touched. **Event query DSL (AD-1/AD-2):** no event collection is read. **Three-queue architecture and adapter pattern:** untouched.
- **Windows:** source-scan tests use forward-slash paths and never spawn `pnpm` without a shell (the owner works on Windows).

### Previous story intelligence

- **Story 12.5 (this batch):** its Dev Notes already say the bar is rendered through this slot, that it does not edit `AppShell`, that below `md` the slot reserves the height and that its step 4.0 waits for this story's file; the points above ("What Story 12.5 must supply") tell it what to adapt. Its `h-16` bar against the tab bar's `h-14` is the one number to align.
- **Story 12.4 part B lessons** (merged): a locale key must equal its label property name where a parity ratchet exists; tests that leave trees mounted fire timers after teardown, so new tests unmount; the browser axe run needs a seeded event or fixture, so say plainly in the Dev Agent Record if it could not be run.
- **Gate answers of this batch:** the 2026-12-05 owner message makes the tab bar's return on release a requirement (ended events), not a nicety.
- **Open items (stated, not part of this story):** BUG-261204-fxc and BUG-261204-h1g are open; **Story 12.1b is still `backlog`** and must be done before Story 12.5a ships (it does not gate this story or 12.5).
- **Git (last commits):** `e83c80a` Story 12.5b section added to the batch decisions, `7071d62` and `ce5ccfa` the 12.5 amendments; no other work touches `AppShell`.

### Project Structure Notes

New files beside `AppShell.tsx` in `packages/ui/src/core/app-shell/` (`.test.tsx` per file, exported from `index.ts`, which `packages/ui/src/index.ts` already re-exports); the fixture route beside `test-job-progress` under `apps/web/src/app/[locale]/`; `apps/web/src/components/layout` is already in the `eslint-a11y-scope.mjs` surfaces (jsx-a11y errors apply; add the fixture file only if the scope lists routes). Variance: none.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.5b", "Story 12.5", Epic 12 header (order)]
- [Source: `_bmad-output/planning-artifacts/event-registration-cta-handoff-2026-11-20.md` D11, section on the frontend slot]
- [Source: `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` "Global Navigation", "Responsive & Platform", "Planned: Event Registration and Call to Action", A-1 to A-8; `DESIGN.md` "Planned components"; prototypes `prototypes/registration-cta/event-detail/detail-mobile-page.html` (M1, M3) and `bar-states.html` (C5), translated, not copied]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-33 (with the 2026-12-04 and 2026-12-05 notes)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, the 12.5 and 12.6 row]
- [Source: `_bmad-output/project-context.md` ("Planned changes in flight" applied: nothing of extraction, schedules, the list query, the event card, registration, links or geocoding is touched) and `project-rules/frontend-ui.md` (layering AD-33, accessibility rules 1 to 8, loaders, state management), `testing.md`]
- [Source: `packages/ui/src/core/app-shell/AppShell.tsx`, `UserMenu.tsx`, `NavRailItem.tsx`, `nav-entries.ts`, `packages/ui/src/core/overlay-z.ts`, `core/ui/icon-button.tsx`, `apps/web/src/components/layout/AppShellWrapper.tsx`, `apps/web/src/app/[locale]/layout.tsx`, `apps/web/tailwind.config.ts`, `apps/web/src/app/[locale]/test-job-progress/page.tsx`]
- [Source: batch decisions `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-5.md` ("Amendments of 2026-12-05", "Story 12.5b")]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; "Planned changes in flight: Epic 11 and Epic 12" block applied: not touched)
- [x] Area rules: `project-rules/frontend-ui.md` (layering AD-33, accessibility, loaders, state management, i18n) and `testing.md`; `security.md` read and found not applicable (no auth, user data or API route changes; the profile item keeps its existing behaviour)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 12 readiness sweep (Gate 2 run, result: split recommended, not done)
- [x] Architecture spine: AD-33 (tiers), AD-5 (no event), AD-6 (keys listed)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; no shard changes (frontend only)
- [x] PRD: FR131 (action bar) read for the placement sentence; this story changes no FR text
- [x] UX: `EXPERIENCE.md` Global Navigation, Responsive & Platform, planned Epic 12 section, A-1 to A-8; `DESIGN.md` "Planned components"

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else)
  - `packages/ui/src/core/app-shell/bottom-bar-slot.tsx` (new) + `bottom-bar-slot.test.tsx` (new); `AppShell.tsx`, `AppShell.test.tsx`, `index.ts`.
  - Part B: `packages/ui/src/core/app-shell/MainMenuSheet.tsx`, `MainMenuButton.tsx`, their `.test.tsx` and a small types file if the folder's convention asks for one (all new).
  - `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` (cases below).
  - `apps/web/src/components/layout/AppShellWrapper.tsx`, `AppShellWrapper.test.tsx` (only if labels need a case); `apps/web/locales/en.json`, `id.json`; `apps/web/src/app/[locale]/test-bottom-bar/page.tsx` + a client fixture (new); `apps/web/src/a11y/wcag-automated.test.tsx` (a case for the wrapper's labels, if the file covers the shell).
  - e2e: `apps/web/e2e/bottom-bar-slot.spec.ts` (new: slot behaviour on the fixture), `a11y.spec.ts` (the fixture claimed, phone and desktop, light and dark; `a11y-baseline.json` stays empty and is not edited), `responsive-overflow.spec.ts` (the fixture: no horizontal overflow, last row reachable).
  - Docs and records: spine (AD-33 note), `_bmad-output/project-rules/frontend-ui.md` (one rule), `epics.md` (Note on Story 12.5b, done at creation), this story file, `sprint-status.yaml` (status moves only).
  - **Not touched:** any `.graphql` document, `apps/web/src/generated/`, event files, the two event route `page.tsx` files, `@modal/layout.tsx`, `summary-bar.tsx`, `apps/web/src/app/go`, `apps/web/src/features/go`, `apps/infrastructure`, `apps/backend` (including `registration-options.read.ratchet.test.ts`), `packages/domain`, `packages/database`, `design-artifacts/`, `SETUP_WALKTHROUGH.md`, `docs/infrastructure/*`.
- **Rule Mapping**
  - Slot at `z-overlay-sticky`, the sheet at `OVERLAY_MODAL_Z`, no raw 40/45/50 → AD-33 and its ratchet.
  - Single nav landmark, native links and buttons, `IconButton`, names, 44 px, ring, no nesting, Radix for the sheet, no `role="menu"` → "Accessibility (WCAG 2.2 AA)" rules 1 to 7; EXPERIENCE "Global Navigation".
  - Cases in the three suites (plus extended) and the browser spec → rule 7 and A-7.
  - Context in `packages/ui`, no zustand there → "State Management Architecture" and the package-isolation rule.
  - Keys listed, props not `next-intl` → AD-6 and "Component Design".
  - Responsive containment on the fixture → "Responsive Containment" (`responsive-overflow.spec.ts`).
  - No change for unclaimed routes → AC 5 regression cases.
  - Nothing merges; no production database, AWS, writer credential, secret or Gemini call; no real caption, name, URL or number in any file; stage named files only; merge `origin/master` before every push; no `--merge`, no auto-merge; no backlog rows or notes → batch rules.
- **Verification Plan** (all local, all offline)
  - **V1** `pnpm --filter @festgrid/ui test` (including the a11y suites, `ad33-z-index-layering.ratchet.test.ts` and the existing AppShell, NavRailItem and UserMenu tests) and `pnpm --filter @festgrid/ui lint` (`--max-warnings 0`).
  - **V2** `pnpm --filter web test` (`AppShellWrapper`, `layout`, locale parity, a11y files); `pnpm --filter web lint` (includes `lint:a11y`); `pnpm test:a11y` (the named CI step).
  - **V3** `pnpm --filter web run check:graphql-skew` (no exception ever added; if it fails, stop and ask); `git diff --stat` shows no `.graphql`, no `generated/` file, no migration.
  - **V4** `tsc --noEmit` for `packages/ui` and web (compare with the web baseline of 37 errors recorded in Story 12.4 part B: no new error in a touched file) and `pnpm --filter web build`.
  - **V5** the browser, against a local stack with `E2E_FAKE_AUTH=1`: `pnpm --filter web exec playwright test e2e/bottom-bar-slot.spec.ts e2e/a11y.spec.ts e2e/responsive-overflow.spec.ts e2e/responsive-popups.spec.ts e2e/discovery.spec.ts`; manual check of the fixture at 320, 390, 767, 768, 1023 and 1280 px, light and dark, with Tab through the page (no tab-bar link reachable while claimed; a focused control is not hidden under the bar; the last row reachable; on a real iOS-sized viewport `dvh` and the inset). If the browser cannot run, say so plainly in the Dev Agent Record and do not claim a pass.
  - **V6** merge `origin/master` into the branch before every push; re-run V1 to V4 after the merge.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential or Gemini; a merge of the pull request (the owner decides).

## Pre-Coding Approval Gate

**Approval state: HELD. Not approved. DEV NOT STARTED.** This story has its own gate; nothing the owner said about Story 12.5 (including the approval-with-a-change of 2026-12-04 and the change request of 2026-12-05) is its approval, and the pipeline's own gate is not answered either. The gate question goes to the owner's local session, as for every gate of this batch; the decider never answers it.

- [ ] Scope confirmation (AC 1 to 11; web only; no consumer in this story; Part B as the gate answers point 2)
- [ ] Architecture and boundary confirmation (context + portal + claimant stack in `packages/ui`; in-flow sticky slot after `<main>` and outside the nav; tab bar not rendered while claimed; nav `max-md:hidden` in the empty state; scroll padding by measurement; no zustand, no domain code, no GraphQL change)
- [ ] Testing plan confirmation (Testing Requirements; V1 to V6)
- [ ] Explicit human approval state: **pending (held)**
- [ ] Gate 1/2/3 prerequisites: Gate 1 and Gate 3 cited from the sweep (no gap); **Gate 2 recommends a split (point 1), not done**; no other prerequisite
- [x] Records edited by this story and shown here: `epics.md` (a Note on Story 12.5b, done at creation), `sprint-status.yaml` (12.5b `ready-for-dev`); spine AD-33 and `frontend-ui.md` follow at the dev step

**Points for the owner at the gate** (each with the recommendation; none is answered):
1. **Gate 2 says: split.** Pieces: (A) the slot mechanism, (B) the main menu (a reusable component with its own states and accessibility, and an owner decision that may shrink it). *Recommendation: keep one story* (one batch, one pull request, 12.5 needs both; Part B is conditional on point 2; the tasks are ordered so Part A can merge alone). *If the owner wants the split:* B becomes its own lettered story and `epics.md` and `sprint-status.yaml` are updated at the gate, not by this create step.
2. **How the main navigation stays reachable on a phone (owner choice).** *Recommendation: the shell-owned main menu of AC 8* (a menu button in the page's header row, one tap to open, two to reach Favorites, Close control, `aria-current`, no second `<nav>`), because `EXPERIENCE.md` says the five destinations are "always reachable from the app shell" and the prototypes drew none. It adds a control to the event header (a deliberate deviation from the prototype header) and costs Part B. *Alternatives:* a menu control with a link list per page (cheaper, duplicated per filler); the tab bar returning on scroll up (breaks "never rendered", shifts layout; rejected); the destinations inside the bar's own menu (squeezes the primary; rejected); back and close only (reaches Discover at most; fails the spec).
3. **No link focusable behind the bar** is met by not rendering the tab bar (AC 3), plus scroll padding for the bar itself (AC 6). *Recommendation: confirm.* (Technical.)
4. **First paint on a hard load:** a shared link opened below `md` shows the tab bar for a moment, then the bar (same 3.5 rem height, so no layout shift). *Recommendation: accept and say so in the pull request;* the alternative, a route hint on `AppShell`, couples the shell to routes. (Technical.)
5. **Slot mechanics:** in-flow `sticky bottom-0` after `<main>` with `min-h-dvh` while claimed, last claimant wins with a dev warning, fallback to `fixed` plus measured padding if a browser check disproves sticky. *Recommendation: confirm.* (Technical.)
6. **Landmark wording of the epic's AC ("exactly one `<nav aria-label="Main">`"):** read as "exactly one in the DOM, at most one in the accessibility tree", with `max-md:hidden` on the empty nav (AC 7). *Recommendation: confirm.* (Technical.)
7. **Test-only fixture route** `[locale]/test-bottom-bar` (404 unless `E2E_FAKE_AUTH=1`, as `test-job-progress`) so the slot is proved in a browser before 12.5 exists. *Alternative:* prove it only in 12.5's scenarios (the same pull request), at the cost of a 12.5b that is "done" with no browser proof. *Recommendation: the fixture.* (Technical.)
8. **What Story 12.5 adapts** (the list above): filler height `h-14` plus inset instead of `h-16`, the skeleton claims the slot, claim at render time, the menu button in the header row, `viewport-fit=cover` check. *Recommendation: confirm;* 12.5's step 4.0 already makes it re-check this file.

## Testing Requirements

Vitest with Testing Library; Playwright only for the critical flow. Each case below is its own test. No network; every mounted tree unmounted; a stub for `ResizeObserver` and `matchMedia`. **Fictitious data only.**

- **Slot (AC 1 to 4, 6), `bottom-bar-slot.test.tsx`:** a filler renders its children inside the slot container (after `<main>`, outside the nav); nothing renders outside an `AppShell`; nothing renders on the server (`renderToString` of a claimant emits no children and does not throw); the filler's own context and handlers work through the portal (a click handler and a context value); two claimants: only the last renders, the first returns when the last unmounts, and one `console.error` names both in development; claim and release in one commit when a claimant is replaced by another (the tab bar is never in the committed DOM between them: observe with a `MutationObserver` or a render-count probe); release on unmount restores the tab bar; the slot container carries `sticky`, `bottom-0` and `z-overlay-sticky` and no padding, border or background class; scroll padding follows the stubbed observer's height and is restored on release; a missing `ResizeObserver` does not throw.
- **Unclaimed regression (AC 5), `AppShell.test.tsx`:** with nothing claiming, the tab bar, its classes (`fixed inset-x-0 bottom-0 z-chrome ... md:hidden h-14`), `<main>` padding (`pb-14 md:pb-0`), the root classes, the single nav and the rail are exactly as before (snapshot of the class strings, not of the markup); the existing two tests pass unchanged; the profile item's two states; the badge sentence.
- **Claimed (AC 3, 4, 7, 9):** no tab-bar link or button is in the DOM (`queryByRole`, by name, for all five entries and the profile item); `<main>` has no `pb-14`; the root has `min-h-dvh`; the nav is `max-md:hidden` with no menu open and not hidden with one open; exactly one `nav[aria-label="Main"]` in the DOM in every state; a profile menu open from the tab bar closes once when the slot is claimed and a menu opened afterwards (Part B hand-off) stays open.
- **Main menu (AC 8, Part B):** the button renders only while claimed, with the name "Main menu", `aria-expanded` and `aria-haspopup="dialog"`, and nothing outside an `AppShell`; the sheet has a title, a Close control, the five destinations as links with `aria-current` on the current one, no `role="menu"`, no `<nav>` inside it; a signed-out visitor sees a link to `/login`, a signed-in visitor a button; the hand-off closes the main sheet and opens the User Menu, focus returns to the menu button on close, and to `<main>` when the button is gone; Escape and Close return focus to the button; the sheet closes on a `currentPath` change, on release, and when `matchMedia` starts matching `md`; labels come from props.
- **Accessibility suites (AC 10, A-7), all under `packages/ui/src/a11y/`:** `wcag-automated.test.tsx` and `-extended`: axe with zero violations for `AppShell` unclaimed (unchanged), claimed with a fixture filler, claimed with the main menu open and the profile sheet open; `wcag-keyboard.test.tsx`: Tab order while claimed (page content, then the filler; **no tab-bar link at any point**), the menu button opens the sheet, Tab stays inside it, Escape and Close return focus, Enter and Space on the links and the profile entry; `wcag-screen-reader.test.tsx`: what is spoken (the region name of a fixture filler, "Main menu, button, collapsed", the dialog name, "link, current page" on the current destination, no unnamed "graphics-document", at most one "Main" navigation landmark in each state). `apps/web/src/a11y/wcag-automated.test.tsx` gets the wrapper's labels case if that file covers the shell.
- **Locale (AC 10):** the parity test passes (EN and ID have the same keys) and each new key has a reader.
- **Browser (AC 10, 11), on the fixture page:** `bottom-bar-slot.spec.ts`: below `md` the tab bar is absent and Tab never reaches a tab-bar link, the bar is at the bottom edge, the last content row is reachable by scrolling and by keyboard focus (not under the bar), the tab bar returns after the fixture's release button, and from `md` to `lg` the bar is offset by the rail (compare the bar's left edge with the rail's right edge at 768 and 1023 px); `a11y.spec.ts`: axe zero violations on the claimed fixture on phone and desktop in light and dark, `a11y-baseline.json` empty; `responsive-overflow.spec.ts`: no horizontal overflow at 320 to 1440 px claimed or not, and the existing scenarios unchanged; the existing navigation specs (`discovery.spec.ts`, `jobs.spec.ts`, `responsive-popups.spec.ts`) pass unchanged.
- **Ratchets:** `ad33-z-index-layering.ratchet.test.ts` green (no raw tier number); `registration-options.read.ratchet.test.ts` untouched and green (no mention of the three names in any new file).
- **Unhappy paths (`testing.md`, Definition of Done):** a second claimant, a claim with no slot node yet, a release that never comes (a page that unmounts mid-claim), a missing `ResizeObserver`, the profile menu open when the slot is claimed, the main menu open when the slot is released, a signed-out visitor.
- **Definition of Done for Testing:** a happy path and an unhappy path exist for each new rule; coverage does not drop.

## Deliverables Checklist

- [ ] `BottomBarSlot` with the claimant stack, SSR-safe, and the `AppShell` changes (slot, tab-bar hiding, padding, `min-h-dvh`, nav state, scroll padding, one-time menu close), with tests
- [ ] Unclaimed regression cases at every breakpoint; existing AppShell, wrapper and layout tests unchanged and green
- [ ] Part B as the gate answers: `MainMenuButton`, the sheet, the profile hand-off, props and keys, tests
- [ ] EN and ID keys, parity green
- [ ] axe, keyboard and screen-reader cases; browser scenarios on the fixture route (or the plain statement that they could not run)
- [ ] `test-bottom-bar` fixture route gated by `E2E_FAKE_AUTH`
- [ ] Records: spine AD-33 note, `frontend-ui.md` rule, Dev Agent Record with V1 to V6 output, the architecture-docs check and the list of `EXPERIENCE.md`/`DESIGN.md` lines made true or deviated from
- [ ] The pull request (one for the batch, with 12.5) states: web only, no API change, no migration; **Story 12.1b is still `backlog` and must be done before Story 12.5a ships**; BUG-261204-fxc and BUG-261204-h1g are open; the first-paint swap on a hard load below `md`; no merge

## Out of Scope

- **If the owner splits at gate point 1 (Gate 2 gap, not applied here):** Part B (the main menu: `MainMenuButton`, the shell-owned sheet, the profile hand-off, its keys and tests) becomes its own story, suggested key `12.5c` (a single-story letter off Story 12.5, the next free after 12.5b and 12.5a; never renumber), added to `epics.md` and `sprint-status.yaml` by the gate step, and 12.5 would then depend on it too.
- Any consumer of the slot: the event action bar, its skeleton, its ended-event behaviour, the side card and the modal footer, the header move, Share (**Story 12.5**).
- Registration options, the Register button, `/go/` links (Story 12.5a, which waits for Story 12.1b); the sheet for several options (12.6); prices (12.7); phones and WhatsApp (12.8 to 12.10); QR (12.2); the moderator blocklist page (12.4a); the backfill (12.1b).
- Migrating `summary-bar.tsx` or any other fixed-bottom element to the slot; a generic `StickyFooterBar` primitive.
- Rewriting `UserMenu` onto Radix; changing the rail, the tab bar's own content or `NavRailItem`.
- Editing `design-artifacts/` (its markers belong to the next `bmad-ux` run).
- A route hint on `AppShell` for a flash-free hard load (gate point 4), unless the owner asks.
- BUG-261204-fxc and BUG-261204-h1g; merging the pull request; any production database access, AWS, a secret, Gemini calls; creating backlog rows or notes.

## Definition of Done

- All eleven ACs satisfied (AC 8 as the gate answers point 2), with the gate answers recorded in this file.
- All tests of Testing Requirements pass, including the four accessibility suites and `pnpm test:a11y`; V1 to V6 recorded, with anything that could not run stated plainly.
- Lint (`--max-warnings 0` for `packages/ui`, `lint:a11y` for web) and type checks pass for the touched packages (web `tsc` shows no new error in a touched file).
- `git status` shows only the files of the File Change Plan; no `.graphql`, no generated file, no migration; `origin/master` merged before every push; `check:graphql-skew` green with no exception.
- The story file's status, gate state, File List and Change Log are updated before the pull request is opened; the pull request is opened (no `--merge`, no auto-merge); the owner decides about the merge in the orchestrating session.

## Completion Status

Status: ready-for-dev on paper; **the Pre-Coding Approval Gate is HELD (no approval exists for this story's plan); dev must not start. Build order in this batch: Story 12.5b first, then Story 12.5.** Context analysis completed on 2026-12-05: the batch decisions and their amendments, the epic and the readiness report, Stories 12.5 (this batch's file) and its amendments, `EXPERIENCE.md` (Global Navigation, Responsive & Platform, the planned Epic 12 sections), `DESIGN.md` "Planned components", the prototypes' tab-bar treatment, spine AD-33, the area rules, and the code this story changes (`AppShell.tsx`, `UserMenu.tsx`, `AppShellWrapper.tsx`, the locale layout, the Tailwind tiers, the other fixed-bottom code) were read. Gate 2 ran and recommended a split (not done: it is gate point 1). Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5), orchestrated batch p-12-5, 2026-12-05 (create step).

### Debug Log References

- Create step only; nothing was built or run. The Gate 2 subagent was read-only.

### Implementation Plan

See "Implementation Plan (Rule-Compliant)" above.

### Completion Notes List

- Create step (2026-12-05): story written; Gate 2 result (split recommended, not done) recorded; `epics.md` Note and `sprint-status.yaml` updated; no code, no test, no migration.
- To fill at the dev step: V1 to V6 output; the `sticky` versus `fixed` decision (AC 4); the `viewport-fit=cover` check; the `EXPERIENCE.md` and `DESIGN.md` lines made true or deviated from (for the next `bmad-ux` run); the architecture-docs check (CLAUDE.md section 4).

### File List

- `_bmad-output/implementation-artifacts/12-5b-add-a-bottom-bar-slot-to-the-app-shell-that-replaces-the-tab-bar-on-a-page.md` (new)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (12.5b status `backlog` to `ready-for-dev`)
- `_bmad-output/planning-artifacts/epics.md` (a Note on Story 12.5b)
- The dev step adds the files of the File Change Plan above.

### Change Log

- 2026-12-05: Story 12.5b created (ready-for-dev) from `epics.md` and the batch decisions. Gate 2 ran and recommended a split into the slot and the main menu; not split by the create step (owner's rule), recorded as gate point 1. The Pre-Coding Approval Gate is HELD with eight points for the owner, point 2 (how the main navigation stays reachable) being the owner's choice. Dev not started.
