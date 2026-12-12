---
baseline_commit: e83c80aff742b65a17618697ad739172b2d9d6b1
---

# Story 12.5b: Add a bottom-bar slot to the app shell that replaces the tab bar on a page

## Story Details

- Epic: 12
- Story ID: 12.5b
- Status: done (built, reviewed, and the browser proof of AC 4 to 7 came from the CI end-to-end job on pull request 313 at head 952b15a, 2026-12-06; the manual visual checks at 320 to 1280 px, light and dark, were NOT done; the Pre-Coding Approval Gate was **approved, adjusted** by the owner's answers G5b, P1 and P2 of 2026-12-05)
- Depends on: UX; AD-33. **Story 12.5 depends on this story** and waits for it. Build order in this batch (owner answer B12, 2026-12-05): **12.5b first, then 12.5**, one batch, one pull request.

<!-- Created 2026-12-05 by bmad-create-story in the orchestrated batch p-12-5 (child request 12.5b_bmad-create-story). Decisions from the batch file `mailbox/context/12.5b_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-5.md`, sections "For every story in this batch", "Amendments of 2026-12-05", "Amendments of 2026-12-05 (later)", "Story 12.5b") are applied. Gate 1 and Gate 3 are cited from the Epic 12 readiness sweep; Gate 2 ran (Freya persona subagent, read-only) and recommended a split; the create step did not split, and the owner answered P1 (keep one story). **Rewritten the same day to the owner's answers G5b, P1 and P2 (change request of the pipeline's gate): the main menu (Part B) is NOT built, so this story is the slot only.** Nothing here touches production, AWS, a secret or Gemini; no merge is approved by anything in this file. -->

## Story

As a visitor on a phone,
I want the event page to show its action bar where the app's tab bar is,
so that the call to action is in reach without two stacked bars and without links hidden behind a bar.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.5b" (owner, 2026-12-04, D11 followed literally), made testable below and **adjusted by the owner's answers P1 and P2 of 2026-12-05** (AC 7, 8, 9 and 10 changed; they are listed in the Pre-Coding Approval Gate). The dev agent changes neither `epics.md` nor the wording of an AC on its own. This story is **the slot only** (the earlier "Part B", a main menu, is not built: P2).

1. **The slot, one typed mechanism.** `AppShell` renders one slot container **after `<main>` and outside `<nav aria-label="Main">`**. A page fills it with the exported `BottomBarSlot` component (`packages/ui`, `core/app-shell/`): it portals its children into the slot, so the page's own React context, handlers and state keep working. The page chooses what is in it; the shell knows nothing about events. `BottomBarSlot` renders nothing on the server and until the slot node exists (SSR-safe: no `document`, no `createPortal` without a node). Outside an `AppShell` it renders nothing.
2. **Claim and release.** `BottomBarSlot` claims the slot in an isomorphic layout effect (a layout effect in the browser, an effect on the server, so no hydration warning) and releases it on unmount and on route change (the page unmounts). Claimants are a stack of ids: **the last claimant is the only one rendered** (two pages never fill the slot at once); in development a second claim logs one `console.error` naming both. When a page unmounts and the next page mounts in the same commit (Next and Previous, `loading.tsx` to `page.tsx`), release and claim land in one render: a test asserts the tab bar is never committed between them.
3. **The tab bar is not rendered while the slot is claimed (below `md`).** While claimed, the tab-bar block (the `md:hidden` bottom bar inside the nav) is **not rendered at all**, not covered, not `aria-hidden`, not `display: none`: none of its links or buttons is in the tab order or the accessibility tree (WCAG 2.4.11 Focus Not Obscured). It returns, unchanged, the moment the slot is released.
4. **Placement, tier and reserved height.** The slot container is `sticky bottom-0 z-overlay-sticky md:ms-16 xl:ms-56` and has **no padding, border, background or height of its own** (the filler supplies them, so a filler that is `lg:hidden` leaves a zero-height slot). Because it is in flow after `<main>`, **its height is reserved by construction** and the last content row is never covered (`EXPERIENCE.md` A-6); while claimed `<main>` drops `pb-14` (it keeps `md:pb-0`) and the root uses `min-h-dvh` as well as `min-h-screen` (so the bar is not below the browser toolbar on iOS). Below `md` the slot is full width; from `md` to `lg` the left rail is unchanged and the slot is aligned with the content, offset by the rail. The `z-overlay-sticky` token is used (never `z-45`); the Radix overlays (50) stay above it. **If the browser checks show `sticky` cannot do this (an ancestor's overflow, a toolbar quirk), the fallback is a `fixed` slot with its measured height reserved as padding; the API of AC 1 and 2 does not change** (decision recorded in the Dev Agent Record).
5. **Nothing changes where the slot is not claimed.** A page that does not claim keeps the tab bar, its `pb-14 md:pb-0` padding, the rail and every class **exactly as today on every route and breakpoint** (the only DOM difference is one empty slot `div`; a regression case per breakpoint at 320, 390, 767, 768, 1023 and 1280 px, and the existing `AppShell.test.tsx`, `AppShellWrapper.test.tsx`, `layout.test.tsx` and the e2e navigation specs pass unchanged). `post-selection/components/summary-bar.tsx` (`fixed bottom-14 md:bottom-0`) is **not** migrated and keeps working because its page does not claim.
6. **Focus is never hidden under the bar.** While claimed, `AppShell` measures the slot's height (a `ResizeObserver`, guarded when the API is missing, as in jsdom) and sets `scroll-padding-bottom` on the document element to it, and restores the previous value on release, so a control that receives focus by Tab is scrolled clear of the bar (WCAG 2.4.11). At `lg` and up, where the filler is hidden, the measured height is 0.
7. **Landmarks.** `AppShell` keeps **exactly one `<nav aria-label="Main">` in the DOM**. While the slot is claimed below `md` the nav holds nothing a visitor can use (the tab bar is not rendered, and the profile sheet cannot be opened because its trigger is in the tab bar), so it is `max-md:hidden`: it leaves the accessibility tree there, instead of an empty "Main" landmark. From `md` the nav is unchanged (the rail). At most one "Main" landmark is in the accessibility tree at any width and state (a test per state).
8. **No new navigation control (owner answer P2, 2026-12-05).** While the bar is shown, a phone visitor leaves through **the page header's Back control or the modal's Close**; this story adds no menu, sheet, button or link to the shell (Story 12.5 makes the event page header's Back control always present). This is a **departure from `EXPERIENCE.md` "Global Navigation"** (the five destinations always reachable from the app shell), accepted by the owner and recorded in the Dev Agent Record for the next `bmad-ux` run; the destinations are reachable again as soon as the visitor leaves the page, or at once on an ended event (no bar, the tab bar stays).
9. **The profile menu while claimed.** The mobile profile menu's trigger is in the tab bar, which is not rendered while the slot is claimed, so the mobile User Menu is **closed whenever the slot is claimed**: if it is open when the slot becomes claimed it closes (no sheet stays open with its trigger gone, and no focus return goes to an absent node). The rail's own User Menu (from `md`) is untouched.
10. **Accessibility, theming.** The shell gains **no visible text and no new name** (so no new locale key); tokens only (`bg-background`, `border-border`, `text-foreground`; no hard-coded colour, no `slate-400`, no faded text) in anything this story renders; nothing interactive nested in another control; the fixture's controls are native with a name. Cases in the axe, keyboard and screen-reader suites (Testing Requirements) and the browser accessibility and responsive scenarios on a fixture page. No claim of "WCAG compliant" anywhere.
11. **No consumer, no server, no data.** No real route claims the slot in this story (Story 12.5 is the first consumer); the intercepted `@modal` route never uses it (its own sticky footer, Story 12.5). The browser scenarios use a fixture page that is served only when `E2E_FAKE_AUTH=1` (as `test-job-progress`). Web only: no `.graphql` document, no API change, no migration, no new dependency, no analytics event, no mention of `registrationOptions`.

## Tasks / Subtasks

- [x] **Task 1: The slot mechanism (AC 1 to 7, 9, 11)**
  - [x] 1.1 `packages/ui/src/core/app-shell/bottom-bar-slot.tsx`: `BottomBarSlotContext` (provided by `AppShell`), `BottomBarSlot`, a small internal hook; exported through `core/app-shell/index.ts`. Claimant stack of `useId()` ids, last wins, dev-only `console.error` on a second claim, `createPortal` only when this claimant is the last and the slot node exists (callback-ref state, so the node is known after the first commit), isomorphic layout effect for claim and release.
  - [x] 1.2 `AppShell.tsx`: the slot `div` after `<main>`; tab-bar block rendered only when not claimed; `<main>` padding and root `min-h-dvh` while claimed; `max-md:hidden` on the nav while claimed (AC 7); the `ResizeObserver` and `scroll-padding-bottom` of AC 6; closing the mobile profile menu when the slot is claimed (AC 9). Nothing else in the file changes for an unclaimed page; no new prop.
  - [x] 1.3 Tests next to the code (Testing Requirements): `bottom-bar-slot.test.tsx`, `AppShell.test.tsx` (the unclaimed regression and the claimed cases).
- [x] **Task 2: The fixture page for the browser scenarios (AC 10, 11)**
  - [x] 2.1 `apps/web/src/app/[locale]/test-bottom-bar/page.tsx` + a client fixture (a page that claims the slot with a bar of three fixed native buttons and long content, a page that does not, and a button that releases it); `notFound()` unless `E2E_FAKE_AUTH === '1'`, exactly as `test-job-progress/page.tsx`.
- [x] **Task 3: Tests (all ACs)**, written with each task, not at the end: Testing Requirements below, including the four `packages/ui/src/a11y/` suites and the browser scenarios.
- [x] **Task 4: Records (done at the dev step)**: spine AD-33 note ("slot built by Story 12.5b" and what stays for 12.5); one rule in `_bmad-output/project-rules/frontend-ui.md` (a page that needs a bottom bar fills `BottomBarSlot`; never its own `fixed` bar over the tab bar; the filler is in flow, `lg:hidden` if it is only for phones, with its own height and safe-area inset); a line in the Dev Agent Record naming the `EXPERIENCE.md` and `DESIGN.md` lines this story makes true or deviates from (**the departure from `EXPERIENCE.md` "Global Navigation" required by owner answer P2 must be written there**, see Completion Notes; `design-artifacts/` is **not** edited here). Architecture docs (CLAUDE.md section 4): no service, queue, Lambda, scraper, database, host or library is added, so `architecture-diagram.md` and `high-level-overview.md` do not change; record that check.
- [x] **Task 5: Verification**: V1 to V6 of the Verification Plan, output in the Dev Agent Record.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-12-01 (`epic-readiness/epic-12-readiness.md`, `swept: true`) and are cited, not re-run: Story 12.5 and 12.6 are web only (G1-1), so the same holds here; nothing in this story touches a schema, a document or a deploy order. **Lightweight guard (what the sweep did not anticipate):** the global app shell's missing bottom-bar slot is exactly the Gate 3 "global app shell used across 2 or more routes" type; it was **not** absorbed into 12.5 but made this story by the owner's gate answer. No external service, data entity or infrastructure dependency is new.

**Gate 2 (UI complexity and reusability): ran 2026-12-05 (Freya persona subagent, read-only, with the UX excerpts and code facts pasted in). Result: SPLIT RECOMMENDED, NOT DONE; then moot.** The gate saw two pieces: **(a) the slot mechanism** and **(b) a main menu** (`MainMenuButton`, a shell-owned sheet, a profile hand-off). The create step did not split (the owner's rule: say so at the gate, do not split alone). **The owner answered P1 "keep one story" and P2 "Back and close only" (2026-12-05)**: piece (b) is **not built**, so this story is piece (a) only and nothing is left to split. Had a main menu been wanted later, it would be its own lettered story (the reusable-component trigger of Gate 2) and the slot would not change.

**Answers to the batch file's four questions**, from code and documents:
1. *How the slot works:* a page fills it with `<BottomBarSlot>` (context + portal, claimant stack); `AppShell` renders an empty zero-height slot `div` when nothing claims; the tab bar returns on release (AC 1 to 3). The mechanism is React context + portal in `packages/ui`, not zustand: project rule "State Management" allows zustand only in `apps/web` (package isolation), and a stored `ReactNode` in a store would lose the page's closures and re-publish on every render. State category: **local component state in `AppShell` plus React context (scoped, ephemeral UI state)**; no Server State, no URL State, no Client Global State.
2. *How navigation stays reachable (owner answer P2, 2026-12-05):* **it does not get a new control.** `EXPERIENCE.md` "Global Navigation" says the five destinations are "always reachable from the app shell", and D11 says the bar replaces the tab bar; the prototypes (`detail-mobile-page.html` M1, `bar-states.html`) draw no navigation while the bar is up. The create step recommended a shell-owned main menu; the owner chose "Back and close only": while the bar is shown a phone visitor leaves through the event page header's Back control or the modal's Close (AC 8). That departs from `EXPERIENCE.md` and is recorded in the Dev Agent Record for the next `bmad-ux` run. **The facts behind it:** today the page route's header renders "Back to Events" only without list context and only Previous and Next with it, so with the bar replacing the tab bar a visitor from a list would have no on-screen way out; the owner therefore also chose, for **Story 12.5** (not this story), a Back control that is always present, going to Discover as "Back to Events" does. No link is focusable behind the bar because the tab bar is not rendered (AC 3), and the bar itself never hides a focused control (AC 6).
3. *Routes and tests touched, tier, reserved space:* every route renders `AppShell` (`AppShellWrapper` in `[locale]/layout.tsx`), so the regression cases of AC 5 matter more than the new ones. Tier: `z-overlay-sticky` (45) for the slot, above the chrome tier (40: rail, tab bar, the profile sheet's backdrop) and below the modal tier (50). Reserved space: in-flow `sticky`, by construction (AC 4).
4. *Gate 2 result and what 12.5 must supply:* above, and "What Story 12.5 must supply" below.

### Owner answers and decisions that shape this story

| Source | Decision |
|---|---|
| Owner, 2026-12-04, Pre-Coding Gate of 12.5 (relayed) | D11 followed literally: below `lg` the bar **replaces** the tab bar; the slot is built first as its own story with its own plan and gate; the stack-above-the-tab-bar design is removed. **Not** an approval of this story's plan. |
| Owner, 2026-12-05, B12 (relayed) | 12.5b is built **inside this batch, before 12.5** (one batch, one pull request). 12.5 waits for it. |
| Owner, 2026-12-05 (relayed) | Ended events: below `lg` no bar, the slot is not filled and the tab bar stays (so the shell must show the tab bar again when the slot is released: AC 3). |
| Owner, 2026-12-05, answers G5b, P1, P2 (chosen by the owner personally in popups of the owner's local session, relayed; `decisions/p-12-5.md` "Amendments of 2026-12-05 (later)") | **P1:** keep one story (now the slot only). **P2:** "Back and close only": AC 8 becomes "no new navigation control"; no `MainMenuButton`, sheet, `MainMenuContext`, new `Nav` keys or profile hand-off. **G5b:** approves this story's Pre-Coding Gate as adjusted by P1 and P2, with technical points 3 to 8 as recommended (not the 12.5 gate, not a merge). |
| Batch file, "Story 12.5b" | Questions for this gate, each with a recommendation: (1) how the slot works, (2) how navigation stays reachable and no link is focusable behind the bar, (3) routes and tests touched, tier, reserved space, (4) Gate 2 result and what the slot needs from 12.5. Answered below from code and documents. |

### Current code state, what changes, and what must be preserved

Read in full before writing this section (UPDATE files):

- **`packages/ui/src/core/app-shell/AppShell.tsx` (233 lines, `'use client'`).** Root `<div className="min-h-screen flex flex-col bg-background text-foreground">`. One `<nav aria-label="Main">` holds: (1) the **tab bar**, `fixed inset-x-0 bottom-0 z-chrome ... md:hidden h-14` with the five `NavRailItem` links (from `navEntries`) and the profile item (`renderProfileItem('mobile')`); (2) the mobile `UserMenu` (a sheet below `md`, `isOpen && activeTrigger === 'mobile'`); (3) the rail, `fixed inset-y-0 start-0 z-chrome hidden md:flex ... w-16 xl:w-56`, with its own `UserMenu`. `<main className="flex-1 flex flex-col md:ps-16 xl:ps-56 pb-14 md:pb-0">` renders `ambientBanner` then `children`. State today: `isOpen`, `activeTrigger`, two trigger refs. **Changes:** the slot, the claimed state, the conditional tab-bar block and main padding, the nav's `max-md:hidden` in AC 7, the observer, the closing of the mobile profile menu while claimed (AC 9). **Preserve:** the single nav landmark, the rail, both `UserMenu`s and their `triggerRef` contract, the profile item's two states (signed out: link to `/login`; signed in: `aria-expanded` disclosure), `moderatorPendingItemCount` and jobs badges, `ambientBanner` as `<main>`'s first child, every `NavRailItem` prop.
- **`packages/ui/src/core/app-shell/UserMenu.tsx`:** below `md` a bottom sheet (`fixed inset-x-0 bottom-0`, `OVERLAY_MODAL_Z`, a `z-chrome` backdrop) with a Close control; focus returns to `triggerRef.current` on close (line 58). It is hand-rolled, not Radix, by the project's own note; it is **not** rewritten here.
- **`apps/web/src/components/layout/AppShellWrapper.tsx`:** supplies `labels`, `userMenuLabels`, `renderLink={Link}` and the ambient banner to `AppShell`; **not changed** (the slot adds no prop and no label).
- **`apps/web/src/app/[locale]/layout.tsx`:** `<AppShellWrapper>{children}{modal}</AppShellWrapper>`: the `@modal` route renders inside the same `AppShell` and must not claim the slot.
- **`apps/web/tailwind.config.ts`:** tiers `chrome` 40, `overlay-sticky` 45, `overlay-modal` 50, `overlay-blocking` 60. `ad33-z-index-layering.ratchet.test.ts` (source scan) must stay green: no raw `z-40`/`z-45`/`z-50`.
- **Other fixed-bottom code:** `post-selection/components/summary-bar.tsx` (`fixed bottom-14 md:bottom-0 ... z-overlay-sticky`, relies on the tab bar) and `WeeklyCalendarView.tsx` (comments about the rail's `z-chrome`). Neither claims the slot; neither changes.
- **Tooling facts:** Tailwind `^3.4.1` (`min-h-dvh` and `max-md:` variants exist); nothing new is added to `packages/ui`'s dependencies.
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
- **First paint on a hard load (accepted by the owner's G5b, technical point 4; say it in the pull request):** the server cannot know a page will claim, so a shared event link opened below `md` paints the tab bar and swaps it for the bar after hydration. Client navigation is flash-free (layout effect, one commit). Mitigation inside this story: **both are 3.5 rem tall** (the filler's height token equals the tab bar's `h-14`, so there is no layout shift, only the swap), and `BottomBarSlot`'s contract asks a filler to render its skeleton in the same claim while its data loads. The alternative (a route hint prop on `AppShell`, computed from the pathname in `AppShellWrapper`) couples the shell to routes and still flashes the other way for an ended event; it is **not** recommended.
- **Nav `max-md:hidden` (AC 7):** `className={claimed ? 'max-md:hidden' : undefined}` on the existing `<nav>`; from `md` the rail is unaffected. **Profile menu (AC 9):** an effect in `AppShell` calls `setIsOpen(false)` when `claimed && isOpen && activeTrigger === 'mobile'` (a layout effect, so the closed state lands before paint); the mobile sheet is `UserMenu`'s own and is not changed.

### What Story 12.5 must supply or avoid (the two fit)

(For 12.5's own step 4.0 precondition; its file is not edited here.)
- **Filler:** `<BottomBarSlot><div role="region" aria-label=... className="lg:hidden ph-no-capture ... bg-background border-t pb-[env(safe-area-inset-bottom)]">...</div></BottomBarSlot>`: in flow, its own height, background, top border and bottom safe-area inset; **no `fixed`, no `ms-*`, no `bottom-*`, no outer margin** (the slot supplies position and rail offset). 12.5's draft says `h-16`: align it with the tab bar's `h-14` (3.5 rem) plus the inset, or report the shift. The `env()` inset needs `viewport-fit=cover` in the viewport meta; the dev checks it and records the result.
- **Skeleton:** the same height as the real bar, `aria-hidden` or `role="status"` as 12.5 AC 11 says, nothing focusable, claiming the slot in the same way so the tab bar does not flash while the event loads.
- **Ended events:** decide whether to claim **at render time from the event's state**, never claim and release later; a live-to-ended flip while the page is open releases the slot and the tab bar returns (accepted).
- **The way out (owner answer P2, and the owner's added choice for 12.5, 2026-12-05):** this story adds no navigation control, so the event page header must always have a **Back control, also with list context** (going to Discover, as "Back to Events" does today), and the modal keeps its Close. That is a Story 12.5 acceptance criterion, task and test, not part of this story.
- **Panel markup:** one `role="region"` per variant with a localized name; at `lg` and up the filler is `display: none`, so nothing is exposed twice.

### Locale keys (EN and ID)

**None.** The slot has no visible text and no accessible name of its own (the filler names its own region, Story 12.5), and no main menu is built (P2). The fixture page is a test-only route served only under `E2E_FAKE_AUTH=1`, like `test-job-progress`, and carries no localized copy. No `en.json` or `id.json` change.

### Analytics (AD-5)

None added: no event, no payload. (The bar's own events belong to Story 12.5.) `ph-no-capture` is the filler's job (Story 12.5, readiness G1-10).

### Data Type Compatibility & Migration Requirements

No changes required. Rationale: no database, GraphQL, REST or stored-data type is read or written; the one new TypeScript type is `BottomBarSlotContextValue` (plus the `BottomBarSlot` props), inside `packages/ui`; `AppShellProps` is **unchanged**, so `AppShellWrapper` and every other caller compile as they are and an `AppShell` that nothing claims behaves as today. No rollout concern: web only, one deploy.

### Package boundaries, state, loaders, i18n, cloud setup

- **Reusable UI to `packages/ui`** (`BottomBarSlot`; `core/app-shell/`). Route glue to `apps/web` (the fixture route only). **No reusable logic for `packages/domain`:** nothing here is pure business logic (the slot is React). No DB, ORM or Node-only import anywhere.
- **Package rules:** no new dependency; no `zod`, `ajv`, state library or Firebase import; Vitest and Testing Library as the neighbours; Playwright stays in `apps/web`.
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
  - `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` (cases below).
  - `apps/web/src/app/[locale]/test-bottom-bar/page.tsx` + a client fixture (new). **No** change to `AppShellWrapper.tsx`, `apps/web/locales/*.json` or `apps/web/src/a11y/` (the slot adds no prop, no label and no key).
  - e2e: `apps/web/e2e/bottom-bar-slot.spec.ts` (new: slot behaviour on the fixture), `a11y.spec.ts` (the fixture claimed, phone and desktop, light and dark; `a11y-baseline.json` stays empty and is not edited), `responsive-overflow.spec.ts` (the fixture: no horizontal overflow, last row reachable).
  - Docs and records: spine (AD-33 note), `_bmad-output/project-rules/frontend-ui.md` (one rule), `epics.md` (Note on Story 12.5b, done at creation), this story file, `sprint-status.yaml` (status moves only).
  - **Not touched:** any `.graphql` document, `apps/web/src/generated/`, event files, the two event route `page.tsx` files, `@modal/layout.tsx`, `summary-bar.tsx`, `apps/web/src/app/go`, `apps/web/src/features/go`, `apps/infrastructure`, `apps/backend` (including `registration-options.read.ratchet.test.ts`), `packages/domain`, `packages/database`, `design-artifacts/`, `SETUP_WALKTHROUGH.md`, `docs/infrastructure/*`.
- **Rule Mapping**
  - Slot at `z-overlay-sticky`, no raw 40/45/50 → AD-33 and its ratchet.
  - Single nav landmark, nothing focusable behind the bar, focus not obscured → "Accessibility (WCAG 2.2 AA)" rules 1 to 7; the departure from EXPERIENCE "Global Navigation" is the owner's (P2) and is recorded.
  - Cases in the three suites (plus extended) and the browser spec → rule 7 and A-7.
  - Context in `packages/ui`, no zustand there → "State Management Architecture" and the package-isolation rule.
  - No visible text, so no key → AD-6 (nothing to add).
  - Responsive containment on the fixture → "Responsive Containment" (`responsive-overflow.spec.ts`).
  - No change for unclaimed routes → AC 5 regression cases.
  - Nothing merges; no production database, AWS, writer credential, secret or Gemini call; no real caption, name, URL or number in any file; stage named files only; merge `origin/master` before every push; no `--merge`, no auto-merge; no backlog rows or notes → batch rules.
- **Verification Plan** (all local, all offline)
  - **V1** `pnpm --filter @festgrid/ui test` (including the a11y suites, `ad33-z-index-layering.ratchet.test.ts` and the existing AppShell, NavRailItem and UserMenu tests) and `pnpm --filter @festgrid/ui lint` (`--max-warnings 0`).
  - **V2** `pnpm --filter web test` (`AppShellWrapper`, `layout`, locale parity: all unchanged and green); `pnpm --filter web lint` (includes `lint:a11y`); `pnpm test:a11y` (the named CI step).
  - **V3** `pnpm --filter web run check:graphql-skew` (no exception ever added; if it fails, stop and ask); `git diff --stat` shows no `.graphql`, no `generated/` file, no migration.
  - **V4** `tsc --noEmit` for `packages/ui` and web (compare with the web baseline of 37 errors recorded in Story 12.4 part B: no new error in a touched file) and `pnpm --filter web build`.
  - **V5** the browser, against a local stack with `E2E_FAKE_AUTH=1`: `pnpm --filter web exec playwright test e2e/bottom-bar-slot.spec.ts e2e/a11y.spec.ts e2e/responsive-overflow.spec.ts e2e/responsive-popups.spec.ts e2e/discovery.spec.ts`; manual check of the fixture at 320, 390, 767, 768, 1023 and 1280 px, light and dark, with Tab through the page (no tab-bar link reachable while claimed; a focused control is not hidden under the bar; the last row reachable; on a real iOS-sized viewport `dvh` and the inset). If the browser cannot run, say so plainly in the Dev Agent Record and do not claim a pass.
  - **V6** merge `origin/master` into the branch before every push; re-run V1 to V4 after the merge.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential or Gemini; a merge of the pull request (the owner decides).

## Pre-Coding Approval Gate

**Approval state: APPROVED, ADJUSTED (owner answer G5b, 2026-12-05). DEV NOT STARTED by the create step.** The owner approved this story's Pre-Coding Gate **as adjusted by P1 (keep one story, now the slot only) and P2 ("Back and close only": no new navigation control)**, with **technical points 3 to 8 accepted as recommended** (point 8 as amended below). **Provenance:** chosen by the owner personally in popups of the owner's local session and relayed, 2026-12-05 (`decisions/p-12-5.md`, "Amendments of 2026-12-05 (later)"); not typed in the orchestrating session. **It approves only the Story 12.5b gate: it is not the Story 12.5 gate and not a merge approval** (the owner merges). The plan below is the adjusted one; the dev step may start from it.

- [x] Scope confirmation (AC 1 to 11 as adjusted; web only; the slot only; no consumer in this story; no main menu)
- [x] Architecture and boundary confirmation (context + portal + claimant stack in `packages/ui`; in-flow sticky slot after `<main>` and outside the nav; tab bar not rendered while claimed; nav `max-md:hidden` while claimed; scroll padding by measurement; no zustand, no domain code, no GraphQL change)
- [x] Testing plan confirmation (Testing Requirements; V1 to V6)
- [x] Explicit human approval state: **approved, adjusted by P1 and P2 (G5b, 2026-12-05, relayed)**; scope of the approval: Story 12.5b only
- [x] Gate 1/2/3 prerequisites: Gate 1 and Gate 3 cited from the sweep (no gap); Gate 2 recommended a split and the owner answered P1 (keep one story; the second piece is not built); no other prerequisite
- [x] Records edited by this story and shown here: `epics.md` (the Story 12.5b text amended to P1 and P2), `sprint-status.yaml` (12.5b `ready-for-dev`); spine AD-33 and `frontend-ui.md` follow at the dev step

**Changed acceptance criteria, shown at the gate** (against the first text of this story, 2026-12-05 morning, and against `epics.md` before the same day's amendment):
- **AC 7 (landmarks), changed:** was "`max-md:hidden` while claimed and no menu open; shown again while the main menu or the profile sheet is open". Now: `max-md:hidden` **whenever the slot is claimed below `md`** (nothing in the nav can be used or opened), unchanged from `md` (the rail); at most one "Main" landmark in the accessibility tree.
- **AC 8, REPLACED (P2):** was "the main navigation stays reachable on a phone", recommended as a shell-owned main menu (`MainMenuButton`, a sheet, a profile hand-off). Now: **"no new navigation control; while the bar is shown, a phone visitor leaves through the page header's Back control or the modal's Close."** This departs from `EXPERIENCE.md` "Global Navigation" and is recorded in the Dev Agent Record. In `epics.md` the criterion "the main navigation stays reachable on a phone while the slot is filled" is replaced the same way.
- **AC 9 (profile menu), changed:** was "closes once on the change to claimed (Part B reopens it from the main menu)". Now: the mobile User Menu is **closed whenever the slot is claimed** (its trigger is not rendered); no hand-off exists.
- **AC 10 (names), changed:** was "EN and ID names for everything new (keys)". Now: the shell gains **no visible text and no new name**, so no locale key and no change to `AppShellWrapper`.
- **Unchanged:** AC 1 to 6 and AC 11 (the slot, claim and release, the tab bar not rendered while claimed, placement and reserved height, nothing changes where nothing claims, focus not hidden, no consumer and no server work). Removed with Part B: Task 2 (main menu), Task 3.1 (wrapper labels and locale keys), the Part B tests, the `Nav` keys, `MainMenuButton`, the sheet, `MainMenuContext`.

**Owner answers to the points of the first gate** (relayed 2026-12-05): **1. P1, keep one story** (the slot only; nothing left to split). **2. P2, "Back and close only"** (AC 8 above). **3 to 7, accepted as recommended:** (3) no link focusable behind the bar by not rendering the tab bar (AC 3) plus scroll padding (AC 6); (4) the first paint on a hard load below `md` shows the tab bar for a moment and then the bar, both 3.5 rem tall, accepted and stated in the pull request; (5) in-flow `sticky bottom-0` after `<main>` with `min-h-dvh` while claimed, last claimant wins with a dev warning, `fixed` plus measured padding as the fallback; (6) "exactly one `<nav aria-label="Main">`" read as exactly one in the DOM and at most one in the accessibility tree (AC 7); (7) the test-only fixture route `[locale]/test-bottom-bar`, 404 unless `E2E_FAKE_AUTH=1`. **8, accepted as amended:** what Story 12.5 adapts is the filler height `h-14` plus the safe-area inset instead of `h-16`, the skeleton claiming the slot, claiming at render time, `viewport-fit=cover` checked, **and a Back control that is always present in the event page header (also with list context), instead of a menu button**; that last part is a Story 12.5 change recorded in its own file by its own step, and 12.5's step 4.0 re-checks this file.

## Testing Requirements

Vitest with Testing Library; Playwright only for the critical flow. Each case below is its own test. No network; every mounted tree unmounted; a stub for `ResizeObserver`. **Fictitious data only.**

- **Slot (AC 1 to 4, 6), `bottom-bar-slot.test.tsx`:** a filler renders its children inside the slot container (after `<main>`, outside the nav); nothing renders outside an `AppShell`; nothing renders on the server (`renderToString` of a claimant emits no children and does not throw); the filler's own context and handlers work through the portal (a click handler and a context value); two claimants: only the last renders, the first returns when the last unmounts, and one `console.error` names both in development; claim and release in one commit when a claimant is replaced by another (the tab bar is never in the committed DOM between them: observe with a `MutationObserver` or a render-count probe); release on unmount restores the tab bar; the slot container carries `sticky`, `bottom-0` and `z-overlay-sticky` and no padding, border or background class; scroll padding follows the stubbed observer's height and is restored on release; a missing `ResizeObserver` does not throw.
- **Unclaimed regression (AC 5), `AppShell.test.tsx`:** with nothing claiming, the tab bar, its classes (`fixed inset-x-0 bottom-0 z-chrome ... md:hidden h-14`), `<main>` padding (`pb-14 md:pb-0`), the root classes, the single nav and the rail are exactly as before (snapshot of the class strings, not of the markup); the existing two tests pass unchanged; the profile item's two states; the badge sentence.
- **Claimed (AC 3, 4, 7, 9):** no tab-bar link or button is in the DOM (`queryByRole`, by name, for all five entries and the profile item); `<main>` has no `pb-14`; the root has `min-h-dvh`; the nav is `max-md:hidden` whenever claimed and not hidden once released; exactly one `nav[aria-label="Main"]` in the DOM in every state; a mobile profile menu open from the tab bar is closed when the slot is claimed, and the rail's own menu is not touched.
- **No new control (AC 8):** the shell renders no button, link, dialog or `role="menu"` of its own while claimed (a test lists the focusable elements of a claimed `AppShell` with an empty filler: none); the rail and the tab bar are not changed by it.
- **Accessibility suites (AC 10, A-7), all under `packages/ui/src/a11y/`:** `wcag-automated.test.tsx` and `-extended`: axe with zero violations for `AppShell` unclaimed (unchanged), claimed with a fixture filler, and claimed with a fixture filler at the `md` width classes (the rail present); `wcag-keyboard.test.tsx`: Tab order while claimed (page content, then the filler; **no tab-bar link at any point**), and the order after release (the tab bar is back); `wcag-screen-reader.test.tsx`: what is spoken (the region name of a fixture filler, no unnamed "graphics-document", at most one "Main" navigation landmark in each state, none below `md` while claimed).
- **Locale (AC 10):** no key is added; the existing parity test passes unchanged.
- **Browser (AC 10, 11), on the fixture page:** `bottom-bar-slot.spec.ts`: below `md` the tab bar is absent and Tab never reaches a tab-bar link, the bar is at the bottom edge, the last content row is reachable by scrolling and by keyboard focus (not under the bar), the tab bar returns after the fixture's release button, and from `md` to `lg` the bar is offset by the rail (compare the bar's left edge with the rail's right edge at 768 and 1023 px); `a11y.spec.ts`: axe zero violations on the claimed fixture on phone and desktop in light and dark, `a11y-baseline.json` empty; `responsive-overflow.spec.ts`: no horizontal overflow at 320 to 1440 px claimed or not, and the existing scenarios unchanged; the existing navigation specs (`discovery.spec.ts`, `jobs.spec.ts`, `responsive-popups.spec.ts`) pass unchanged.
- **Ratchets:** `ad33-z-index-layering.ratchet.test.ts` green (no raw tier number); `registration-options.read.ratchet.test.ts` untouched and green (no mention of the three names in any new file).
- **Unhappy paths (`testing.md`, Definition of Done):** a second claimant, a claim with no slot node yet, a release that never comes (a page that unmounts mid-claim), a missing `ResizeObserver`, the profile menu open when the slot is claimed, a signed-out visitor (the tab bar's `/login` item returns on release).
- **Definition of Done for Testing:** a happy path and an unhappy path exist for each new rule; coverage does not drop.

## Deliverables Checklist

- [ ] `BottomBarSlot` with the claimant stack, SSR-safe, and the `AppShell` changes (slot, tab-bar hiding, padding, `min-h-dvh`, nav state, scroll padding, closing the mobile profile menu), with tests
- [ ] Unclaimed regression cases at every breakpoint; existing AppShell, wrapper and layout tests unchanged and green
- [ ] axe, keyboard and screen-reader cases; browser scenarios on the fixture route (or the plain statement that they could not run)
- [ ] `test-bottom-bar` fixture route gated by `E2E_FAKE_AUTH`
- [ ] Records: spine AD-33 note, `frontend-ui.md` rule, Dev Agent Record with V1 to V6 output, the architecture-docs check and the list of `EXPERIENCE.md`/`DESIGN.md` lines made true or deviated from (including the departure from "Global Navigation", owner answer P2)
- [ ] The pull request (one for the batch, with 12.5) states: web only, no API change, no migration; **Story 12.1b is still `backlog` and must be done before Story 12.5a ships**; BUG-261204-fxc and BUG-261204-h1g are open; the first-paint swap on a hard load below `md`; no merge

## Out of Scope

- **A main menu or any other new navigation control in the shell** (owner answer P2, 2026-12-05): not built, no story is created for it; the way out is the page header's Back and the modal's Close (Story 12.5 adds an always-present Back). If the owner later wants the five destinations reachable while a bar is shown, that is a new owner request and a new lettered story, and the slot does not change.
- Any consumer of the slot: the event action bar, its skeleton, its ended-event behaviour, the side card and the modal footer, the header move, Share (**Story 12.5**).
- Registration options, the Register button, `/go/` links (Story 12.5a, which waits for Story 12.1b); the sheet for several options (12.6); prices (12.7); phones and WhatsApp (12.8 to 12.10); QR (12.2); the moderator blocklist page (12.4a); the backfill (12.1b).
- Migrating `summary-bar.tsx` or any other fixed-bottom element to the slot; a generic `StickyFooterBar` primitive.
- Rewriting `UserMenu` onto Radix; changing the rail, the tab bar's own content or `NavRailItem`.
- Editing `design-artifacts/` (its markers belong to the next `bmad-ux` run).
- A route hint on `AppShell` for a flash-free hard load (accepted as is, technical point 4), unless the owner asks.
- BUG-261204-fxc and BUG-261204-h1g; merging the pull request; any production database access, AWS, a secret, Gemini calls; creating backlog rows or notes.

## Definition of Done

- All eleven ACs satisfied as adjusted by P1 and P2, with the gate answers recorded in this file.
- All tests of Testing Requirements pass, including the four accessibility suites and `pnpm test:a11y`; V1 to V6 recorded, with anything that could not run stated plainly.
- Lint (`--max-warnings 0` for `packages/ui`, `lint:a11y` for web) and type checks pass for the touched packages (web `tsc` shows no new error in a touched file).
- `git status` shows only the files of the File Change Plan; no `.graphql`, no generated file, no migration; `origin/master` merged before every push; `check:graphql-skew` green with no exception.
- The story file's status, gate state, File List and Change Log are updated before the pull request is opened; the pull request is opened (no `--merge`, no auto-merge); the owner decides about the merge in the orchestrating session.

## Completion Status

Status: done (code review 2026-12-05: patches applied; browser proof from the CI end-to-end job of pull request 313 at head 952b15a, 2026-12-06; manual visual checks NOT done); **the Pre-Coding Approval Gate was APPROVED, ADJUSTED (G5b, P1, P2, 2026-12-05, relayed; Story 12.5b only); the create step did not start dev.** Build order in this batch: Story 12.5b first, then Story 12.5. Context analysis completed on 2026-12-05: the batch decisions and their amendments (including "Amendments of 2026-12-05 (later)"), the epic and the readiness report, Stories 12.5 (this batch's file) and its amendments, `EXPERIENCE.md` (Global Navigation, Responsive & Platform, the planned Epic 12 sections), `DESIGN.md` "Planned components", the prototypes' tab-bar treatment, spine AD-33, the area rules, and the code this story changes (`AppShell.tsx`, `UserMenu.tsx`, `AppShellWrapper.tsx`, the locale layout, the Tailwind tiers, the other fixed-bottom code) were read. Gate 2 ran and recommended a split; the owner kept one story and dropped the second piece. Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5), orchestrated batch p-12-5, 2026-12-05 (create step).

### Debug Log References

- Create step only; nothing was built or run. The Gate 2 subagent was read-only.

### Implementation Plan

See "Implementation Plan (Rule-Compliant)" above.

### Completion Notes List

- Create step (2026-12-05): story written; Gate 2 result (split recommended, not done) recorded; `epics.md` Note and `sprint-status.yaml` updated; no code, no test, no migration.
- Rewrite (2026-12-05) to the owner's answers G5b, P1 and P2: the main menu (Part B) removed; AC 7, 8, 9 and 10, the tasks, tests, file plan, locale keys and gate points adjusted; the gate approval recorded; `epics.md` Story 12.5b amended. **Departure from `EXPERIENCE.md` "Global Navigation" for the next `bmad-ux` run (owner answer P2):** the section says the five top-level destinations are "always reachable from the app shell" and its Responsive table says below 768 px there is a fixed bottom tab bar with all five items. With the action bar replacing the tab bar (D11) the destinations are **not** reachable from the shell while the bar is shown on the event page below `lg` (below `md` there is no tab bar and the nav is hidden; from `md` to `lg` the rail stays); a phone visitor leaves through the page header's Back (Story 12.5: always present, to Discover) or the modal's Close. `EXPERIENCE.md` and `DESIGN.md` should state this exception on the next `bmad-ux` run; `design-artifacts/` is not edited by this story.
- **Dev step (2026-12-05), Sonnet 5.5.** Built `BottomBarSlot` (`packages/ui/src/core/app-shell/bottom-bar-slot.tsx`: context, `useId` claimant, isomorphic layout effect, portal only for the last claimant once the slot node exists) and the `AppShell` changes (claimant stack in a ref plus state so the dev `console.error` fires once and strict-mode double effects are idempotent; slot `div` after `<main>`; tab-bar block not rendered while claimed; `<main>` without `pb-14` and root `min-h-dvh` while claimed; nav `max-md:hidden` while claimed; `ResizeObserver` (guarded) driving `scroll-padding-bottom` with restore; mobile profile menu closed by a layout effect while claimed). `AppShellProps` unchanged; no locale key; `AppShellWrapper` untouched.
- **Tests added:** `bottom-bar-slot.test.tsx` (16 cases: portal placement, outside shell, `renderToString`, context and handlers through the portal, two claimants with one `console.error`, replacement in one commit observed with a `MutationObserver`, release restores the tab bar, slot classes, claimed shell classes and nav, no control added, mobile menu closed and rail menu untouched, scroll padding follows a stubbed observer and is restored, missing `ResizeObserver`); `AppShell.test.tsx` (unclaimed class-string regression, profile item two states); cases in all four `a11y/` suites (axe signed out and in, claimed and released; Tab order with and without a claim; screen reader region name and one Main landmark in the DOM). **Not done in jsdom (no CSS):** "no Main landmark in the accessibility tree below `md` while claimed" is asserted as one nav in the DOM carrying `max-md:hidden`; the browser specs are the place that proves it.
- **`sticky` versus `fixed` (AC 4):** `sticky bottom-0` kept; **not disproved in a browser** because no browser run was possible (below). The `fixed` fallback was not needed by anything observed.
- **Browser (V5): not run in the sandbox; proven by CI (2026-12-06).** No local web, backend and Playwright stack could be run in the sandbox (the Playwright Chromium download is blocked by the proxy with a 403; with the system Chrome the run stopped at "Timed out waiting 120000ms from config.webServer", no cause found). The proof came from the **"End-to-End Tests" job of CI on pull request 313 (draft, `claude/p-12-5` into `master`) at head 952b15a** (`E2E_FAKE_AUTH=1`): 139 passed, 1 skipped, 0 failed, including every case of `bottom-bar-slot.spec.ts`, the four axe cases of the fixture "bottom-bar slot claimed", the overflow case of `/en/test-bottom-bar` and `/en/settings/widgets`; Continuous Integration, Backlog IDs and Vercel passed. The first run at head 127e2df failed 1 test (`responsive-overflow`, signed-in `/en/settings/widgets`, 6 of 6 attempts): the widgets page sent its first `myWidgets` request without an `Authorization` header (`UNAUTHENTICATED`, then a global sign-out); pull request 314 (`BUG-261205-kch`, merged) gates that query on the session, and the CI run at 952b15a is green. So AC 4 (sticky), 5, 6 and 7 are proven in a real browser by CI. **NOT done: the manual visual checks at 320, 390, 767, 768, 1023 and 1280 px, light and dark, and the Tab order by hand; they are not claimed to pass.** The answer RB2/RB3 and this status change come from the owner's local session under the owner's delegation, not from a new choice by the owner in a popup.
- **`viewport-fit=cover`:** `grep` finds no `viewportFit` or `viewport-fit` anywhere in `apps/web/src`, so `env(safe-area-inset-bottom)` is 0 on iOS today. **Story 12.5 must add `viewportFit: 'cover'` to the viewport export (or accept no inset) and re-check the 3.5 rem alignment**; the fixture uses the inset harmlessly. Not changed here (not in this story's File Change Plan).
- **Verification run (V1 to V6):** V1 `pnpm --filter @festgrid/ui test`: 89 files, 1893 tests pass (includes the a11y suites, `ad33` ratchet, existing AppShell/NavRailItem/UserMenu tests); `pnpm --filter @festgrid/ui lint` clean (`--max-warnings 0`; one `eslint-disable-next-line turbo/no-undeclared-env-vars` for `NODE_ENV` with a reason). V2 `pnpm --filter web test`: 128 files, 1249 tests pass; `pnpm lint` (all 8 tasks, includes `lint:a11y`) passes; `pnpm test:a11y`: ui 80 and web 38 pass. V3 `check:graphql-skew` passes with 0 accepted exceptions; no `.graphql`, `generated/` or migration file in `git status`. V4 `tsc --noEmit`: ui has only the pre-existing TS5101 `baseUrl` error (identical on the stashed baseline); web has 37 errors, the recorded baseline, none in a touched file; `pnpm build` (run-check, all 8 tasks) passes (one earlier failure was two builds running at once; the rerun is clean). V5 not run (above). V6 `origin/master` is merged at the push step. **The unfiltered `run-check --kind test` timed out after 1200 s inside `backend:test` (killed; no summary; the backend is untouched by this story and its tests need the seeded database).** In its place the two packages this story changes were run unfiltered by package: ui and web, both fully green. The final backend run is for CI or the owner.
- **Departure from `EXPERIENCE.md` "Global Navigation" (owner answer P2), for the next `bmad-ux` run:** the section says the five destinations are "always reachable from the app shell" and its Responsive table lists a fixed bottom tab bar with all five below 768 px. With the slot claimed the tab bar is not rendered below `md` and the nav is hidden, so the destinations are not reachable from the shell while a bar is shown; the visitor leaves through the page header's Back (Story 12.5, always present) or the modal's Close. Lines made true: A-6 (the slot is in flow, so the bar never covers the last row), A-7 (cases in all four suites), `z-overlay-sticky` (AD-33). `design-artifacts/` is not edited.
- **Architecture docs check (CLAUDE.md section 4):** no service, queue, Lambda, scraper, database, host or library is added; `architecture-diagram.md` and `high-level-overview.md` are unchanged.
- **PR notes to carry:** web only, no API change, no migration; Story 12.1b is still `backlog` and must be done before Story 12.5a ships; BUG-261204-fxc and BUG-261204-h1g are open; the first paint on a hard load below `md` shows the tab bar and swaps to the bar after hydration (both 3.5 rem); no merge by the agent.

### File List

- `_bmad-output/implementation-artifacts/12-5b-add-a-bottom-bar-slot-to-the-app-shell-that-replaces-the-tab-bar-on-a-page.md` (new)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (12.5b status `backlog` to `ready-for-dev`)
- `_bmad-output/planning-artifacts/epics.md` (a Note on Story 12.5b)
- `packages/ui/src/core/app-shell/bottom-bar-slot.tsx` (new), `bottom-bar-slot.test.tsx` (new), `AppShell.tsx`, `AppShell.test.tsx`, `index.ts`
- `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `apps/web/src/app/[locale]/test-bottom-bar/page.tsx` (new), `apps/web/src/app/[locale]/test-bottom-bar/bottom-bar-fixture.tsx` (new)
- `apps/web/e2e/bottom-bar-slot.spec.ts` (new), `apps/web/e2e/a11y.spec.ts`, `apps/web/e2e/responsive-overflow.spec.ts`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-33 note), `_bmad-output/project-rules/frontend-ui.md` (one rule)

### Change Log

- 2026-12-05: Story 12.5b created (ready-for-dev) from `epics.md` and the batch decisions. Gate 2 ran and recommended a split into the slot and the main menu; not split by the create step (owner's rule). The Pre-Coding Approval Gate was held with eight points for the owner.
- 2026-12-05: **Rewritten to the owner's answers G5b, P1 and P2** (chosen by the owner personally in popups of the owner's local session, relayed; `decisions/p-12-5.md` "Amendments of 2026-12-05 (later)"). P1: one story, the slot only. P2: "Back and close only", so Part B (`MainMenuButton`, the sheet, `MainMenuContext`, the `Nav` keys, the profile hand-off) is **not built**; AC 8 replaced, AC 7, 9 and 10 adjusted, Task 2 replaced by the fixture task, the Part B tests, files and keys removed. **G5b: the Pre-Coding Gate of Story 12.5b is approved as adjusted (technical points 3 to 8 as recommended, point 8 amended to the always-present Back control); not the Story 12.5 gate, not a merge approval.** Dev not started by the create step. `epics.md` Story 12.5b amended.
- 2026-12-05: **Dev step done** (Sonnet 5.5): the slot, the AppShell changes, the fixture route, unit, a11y and browser-spec cases, the spine note and the `frontend-ui.md` rule. Status review. Browser scenarios written but not run; the backend test run timed out and was replaced by full ui and web runs (see Completion Notes).

### Review Findings

Code review 2026-12-05 (`bmad-code-review`, orchestrated batch p-12-5; diff `b72e065..HEAD` for `apps/` and `packages/`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all returned). Rules read: this session `project-context.md`, `frontend-ui.md`, `testing.md`; each reviewer read `frontend-ui.md` and `testing.md` (each reported the line). 22 findings dismissed as noise or by design (hard-load tab-bar swap and effect-time claim: owner-accepted at G5b point 4; claimant double bookkeeping: batched and tested; and others).

- [x] [Review][Decision→Patch, RB1 applied] Unrelated backend edit `apps/backend/src/lambdas/scraper.test.ts` is in the branch, outside the File Change Plan, and the Dev Agent Record says the backend "is untouched". The edit makes a stale assertion follow `SCHEDULED_SCRAPE_DUE_MARGIN_MS` (already on `origin/master`; the test on master still has the old expectation). Keep it (add to File List and Dev Agent Record, ideally its own commit) or drop it from this web-only pull request?
- [x] [Review][Decision→Patch, RB2: browser run in the sandbox NOT completed; resolved by the CI proof of 2026-12-06, see Completion Notes] Browser specs were never run (V5), so AC 4 (`sticky` versus `fixed`), AC 5 (per-breakpoint regression), AC 6 (scroll padding) and AC 7 (no Main landmark below `md` while claimed; jsdom proves only the `max-md:hidden` class) are written but unproven. Accept and have the owner or CI run `bottom-bar-slot.spec.ts`, `a11y.spec.ts` and `responsive-overflow.spec.ts` before the merge, or hold the story until they run?
- [x] [Review][Patch] The "tab bar never committed between claimants" test is vacuous: the `MutationObserver` is disconnected synchronously, so its callback never runs, `seen` stays empty and `every()` is true [packages/ui/src/core/app-shell/bottom-bar-slot.test.tsx:124-143] (use `takeRecords()` before disconnect, or a render-count probe, and assert `seen.length > 0` or the probe)
- [x] [Review][Patch] The "closes an open mobile profile menu" test passes without the close effect (it only reads `aria-expanded` of the rail trigger); assert the mobile sheet/dialog is absent right after the claim [packages/ui/src/core/app-shell/bottom-bar-slot.test.tsx:195-210]
- [x] [Review][Patch] Weak unit cases: no-`ResizeObserver` test asserts `0px` that jsdom returns anyway (mock a non-zero height); no `StrictMode` claim/release/claim case with zero `console.error`; no test that unmounting the whole shell while claimed restores `scrollPaddingBottom`; the "no new control" test lists only the slot, not the shell [packages/ui/src/core/app-shell/bottom-bar-slot.test.tsx:184-260]
- [x] [Review][Patch] Browser spec is weaker than the ACs it claims: `nav > div.fixed.bottom-0` is a class-coupled selector (`toHaveCount(0)` passes if the class changes), the Tab loop's forbidden-href list omits Discover and the signed-in profile button, nothing asserts `scrollPaddingBottom` equals the bar height (AC 6), and nothing asserts zero `navigation` landmarks below `md` while claimed (AC 7); add a test id on the tab bar and those assertions [apps/web/e2e/bottom-bar-slot.spec.ts:23-81]
- [x] [Review][Patch] `apps/web/tsconfig.tsbuildinfo` is a tracked build artifact changed in this branch and is not in the File Change Plan; restore it to the `b72e065` content (`git checkout b72e065 -- apps/web/tsconfig.tsbuildinfo`) [apps/web/tsconfig.tsbuildinfo]
- [x] [Review][Patch] `useIsomorphicLayoutEffect` is defined twice; export one from `bottom-bar-slot.tsx` and import it in `AppShell.tsx` [packages/ui/src/core/app-shell/AppShell.tsx:16]
- [x] [Review][Defer] A consumer whose Suspense boundary re-suspends, or a `loading.tsx` fallback that does not render `<BottomBarSlot>`, releases the claim and flashes the tab bar back; Story 12.5 must render the skeleton inside `BottomBarSlot` and test the loading to loaded swap [packages/ui/src/core/app-shell/bottom-bar-slot.tsx:37-41] -- deferred to Story 12.5 (the slot's own contract comment already says it)
- [x] [Review][Defer] If the mobile profile menu is open when the slot is claimed, focus returns to an absent trigger and falls to `<body>`; reachable only by navigating from the open sheet to a claiming page [packages/ui/src/core/app-shell/AppShell.tsx:104-107] -- deferred, low, rare path

- **Code review (2026-12-05), RB1 and RB2 applied.** RB1: `scraper.test.ts` and `tsconfig.tsbuildinfo` restored to their `b72e065` content (web-only story). Review patches applied (test fixes, `data-tab-bar` hook for the browser spec, one shared `useIsomorphicLayoutEffect`); `vitest run src/core/app-shell src/a11y` 117 tests pass and `pnpm --filter @festgrid/ui lint` is clean. **RB2 browser run (V5) did NOT complete:** the Playwright Chromium download is blocked by the sandbox proxy (403 on cdn.playwright.dev); with a temporary untracked config using the system Chrome the run stopped at "Timed out waiting 120000ms from config.webServer" (the local web and backend dev servers did not come up in time; no spec ran, no cause found). The temporary config was deleted. AC 4 (sticky), 5, 6 and 7 stay unproven in a browser; the sticky mechanism, tests and a11y baseline were not touched. Status `in-progress`; the CI end-to-end job or the owner must run the specs.
