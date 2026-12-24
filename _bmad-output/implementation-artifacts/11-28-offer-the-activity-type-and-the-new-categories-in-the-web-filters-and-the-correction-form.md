---
baseline_commit: 51c88387188dee79c11181c0e7fcfbc04690a947
---

# Story 11.28: Offer the Activity type and the new categories in the web filters and the correction form

## Story Details

- Epic: 11
- Story ID: 11.28
- Status: review
- Process tier: **Light** (re-assessed at story creation, see "Process tier" in Dev Notes). The epic says Small (web only; no schema, no database); the owner's scope addition of 2026-12-24 adds a visible UI behaviour (the drawer's AI button and the settings page of saved AI filters) and a rename across `packages/shared-types`, `packages/domain` and the AI-prompt tests of `apps/backend`. No escalation trigger of proposal rule P1 applies: no database write, no GraphQL schema change, no auth.
- Where: cloud; slice C9. Branch `claude/s-C9-preview` (a story that changes what the web renders keeps a `-preview` branch, `CLAUDE.md` section 7). The owner approves and merges the code pull request; no agent merges it.
- Revision: **revised 2026-12-24** after the owner's change request at the Pre-Coding Approval Gate (relayed request `gate-11.28-1`, decisions file `s-C9.md`, "Owner answers at the gate"): the settings page of saved AI filters is now in scope (AC 16 to 18) and the open questions (a) and (b) are answered. The gate is asked again; its state is pending.
- Deploy order: web first and alone in effect. The API Lambda also redeploys, because the AI-prompt hold is renamed in `packages/shared-types`, but its prompt text, schema and behaviour are byte-identical (AC 2).

<!-- Backlog row: CC-261221-kjd (proposal, `promoted`; this story's key is appended to its `stories:`). Owner decisions of this batch: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C9.md` (read only). Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md`. -->

## Story

As a visitor,
I want to filter on Activity, Parenting and Nature & Adventure,
so that I can find those events directly.

## Acceptance Criteria

**(Lift the web hold; epic AC 1)**

1. The values `ACTIVITY`, `PARENTING` and `NATURE_AND_ADVENTURE` are offered by every list that offers `EventType` or `EventCategory` values as an input in `apps/web` and `packages/ui`, with their labels (EN "Activity", "Parenting", "Nature & Adventure"; ID "Aktivitas", "Parenting", "Alam & Petualangan", already in `apps/web/locales/*.json` since Story 11.27). **Design (owner-approved 2026-12-24: the constant is kept and empty, not removed):** `HELD_INPUT_ENUM_VALUES` in `packages/shared-types` stays as the one place the web's offering lists read through, **and is empty**; `withoutHeldInputValues` stays and every reader keeps calling it. With the constant empty the lists are all 13 types and all 25 categories, in declaration order. The correction dialog keeps its `keep` argument (a held value the event carries stays an option), which is now a no-op until a value is held again. The search for readers is re-run (see "Offering lists found at story creation" in Dev Notes) and any further hit is handled.
2. **(The AI prompt keeps its hold; owner, 2026-12-23, confirmed 2026-12-24) The web hold and the AI-prompt hold are two separate things.** `packages/shared-types` exports `AI_FILTER_HELD_ENUM_VALUES` (`ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`) and `withoutAIFilterHeldValues(values)` (names are the dev agent's call, but they must not contain "input"; the two holds must not share a name or a constant). They are read by exactly these places, which stop reading the web constant: `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` (the `types` line, the `types` schema enum, the category glossary through `renderEventCategoryGlossary(...)`, and the `ACTIVITY` / `COMPETITION` sentence gate) and `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts` (the two `withoutHeldInputValues(...)` filters that drop a held value with a caveat). **No behaviour change in the AI prompt:** the system instruction and the response schema are byte-identical before and after (the dev agent records a hash of `buildFilterExtractionSystemInstruction()` and of `JSON.stringify(buildFilterExtractionResponseSchema())` taken before the first edit and again after, in the Dev Agent Record), the measured enum count stays **219** of the 345 ceiling (unchanged, never raised), and a held value is still dropped with the same caveat by the transform. The extraction prompt, `production-extraction-variant.ts`, any fingerprint, any schema and any migration are untouched.
3. **(The three tests stay meaningful; owner, 2026-12-24)** They are changed, not weakened:
   - `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts`: still scans the non-test sources of `apps/web/src` and `packages/ui/src` and fails for an `Object.values(EventType|EventCategory)` that is neither a `buildEnumLabels(` argument nor a `withoutHeldInputValues(` argument, with its negative controls. It now **pins the constant empty** (a new assertion: `HELD_INPUT_ENUM_VALUES` is `[]`, with a message that holding a value again is a deploy-order decision the owner takes, not an edit to make a test pass), and asserts that with it empty `withoutHeldInputValues(Object.values(EventType))` and `(EventCategory)` return all 13 and all 25 values in declaration order and that a `keep` argument adds nothing. It gains the **separation checks**: no non-test file under `apps/web/src` or `packages/ui/src` mentions `AI_FILTER_HELD_ENUM_VALUES` or `withoutAIFilterHeldValues`, and no non-test file under `apps/backend/src/lib/ai-event-filters`, `apps/backend/src/lib/ai-gateway` or `packages/domain/src/ai-event-filters` mentions `HELD_INPUT_ENUM_VALUES` or `withoutHeldInputValues` (each with a negative control on a source string). The comment that says Story 11.28 removes the constant is rewritten.
   - `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.test.ts`: reads `AI_FILTER_HELD_ENUM_VALUES`; the test "the held values are not offered to the filter prompt" keeps all its assertions (no value in the instruction, none in the schema, no type-boundary sentence, enum count 219, ceiling 345); its comment names the Story 11.29 backfill and the follow-up story of AC 14 as what lifts it, not Story 11.28.
   - `apps/backend/src/lib/ai-gateway/event-category-definitions.ratchet.test.ts`: the filter-prompt glossary check reads `AI_FILTER_HELD_ENUM_VALUES`; its other checks are untouched.
   - The domain test "a held value is dropped with a caveat" in `transform-gemini-response-to-event-filter.test.ts` keeps its assertions; only its title and comment change (the hold now ends with the follow-up story, not Story 11.28). `packages/domain` stays at 100% coverage.
4. **(Fit; epic AC 2)** The three new labels, the longest being "Alam & Petualangan" (EN "Nature & Adventure"), fit wherever a category or type is shown, at **320, 768 and 1280 px**: the rows of the category and type accordions of the filter drawer (`FilterHub`), the category pill of the grid card and the category tiles of the event page. An ellipsis by CSS is fine where it already applies; no overflow, no overlap, no clipped control. Grouping is not changed (AD-44 Rule 9; `IDEA-261221-sqm`). **Evidence:** the CI e2e overflow specs and a11y specs on the pull request, plus a screenshot pair per width taken **from the Vercel preview of the `-preview` branch**. The cloud sandbox runs no local Playwright (owner rule): if the screenshots cannot be taken there, the story file says so plainly in its Completion Notes and asks the owner to take them from the preview; the criterion is never claimed met without them.
5. **(Tests; epic AC 3)** Component tests cover picking each of the three new values in one filter list (the home filter, through the drawer: a type accordion pick of "Activity", a category accordion pick of "Parenting" and of "Nature & Adventure", each ending in the matching URL state / query variable) and in the correction form (the dialog's options contain all three, and picking each one reaches the submitted values). The existing Story 11.27 tests `home-content.test.tsx` "held input values" and `correction-dialog.held-input.test.tsx` are **updated** to the new truth (they assert the old hold today), not deleted. The e2e filter spec passes; `pnpm --filter web run check:graphql-skew` passes with **no added exception**.

**(Sync 2026-12-24: the AI button says "coming soon"; owner scope addition, not an acceptance criterion of `epics.md`)**

6. The AI button of the filter drawer (the sparkle button drawn by `FilterHub`) shows a "coming soon" message when it is clicked or activated by keyboard. It **does not** open the AI flow (`AIFilterOverlay` never opens) and **does not** call `resolvePromptToEventFilter` or any mutation (no quota, no API key use). The button stays visible under today's condition (`showAITrigger`, which follows `useApiKeyStatus`); who sees it does not change. The accessible name of the button stays "Filter with AI" / its ID equivalent (the e2e specs, the page tests and the screen-reader name do not change); the message explains why nothing opens.
7. **The shared place, and which entry points close (owner, 2026-12-24, answer "Termasuk menu/settings").** One change in `FilterHub` (`packages/ui/src/features/events/FilterHub.tsx`) covers every page that draws the AI button: home, feed and favorites (the three consumers of `useAIFilter` and `EventDiscoveryPanel`). The same owner answer also closes the second entry point, the **"AI filters" user-menu entry and the Settings > AI filters page**, as AC 16 to 18 say: the menu entry **stays** (`profile-menu-entries.ts` and `AppShellWrapper.tsx` are not edited) and leads to the page, which shows the same message. Entry points that stay open: none that create a filter; saved filters and an active filter stay usable (AC 12, 16).
8. **Pattern (owner-approved 2026-12-24: "the drawer message as a small popover").** The message is a small non-modal popover anchored to the button, built from the existing `Popover` primitive (`packages/ui/src/core/ui/popover.tsx`, already used by `WeekPicker` and `EventActionsMenu`), not `UpgradeCta` (a full-width labelled button with a badge and an interest event: it does not fit an icon button) and not a new overlay tier. It holds the message text and a visible close button (an `IconButton`, name from a new key, 44 px target). Accessibility, all verified by tests and by axe:
   - the trigger is a real focusable button, never `disabled` or `aria-disabled` (the `UpgradeCta` rule), and carries `aria-expanded` / `aria-haspopup` from the primitive;
   - the popover has the dialog role Radix gives it **and an accessible name** (use the existing "Filter with AI" label through `aria-label`, or a visible heading); focus moves into it on open and **returns to the button on close**; `Escape` closes it; the close button closes it by `Enter` and `Space`; clicking outside closes it;
   - it is readable in both themes with token colours only (`bg-popover`, `text-popover-foreground`, `border-ink`; the primitive already does this) and at 320 px it never exceeds the viewport (the primitive caps width and height);
   - the text is not conveyed by colour or icon alone, and nothing animates outside `motion-safe:`.
   The popover is the approved pattern. If it cannot satisfy these (axe, the drawer's stacking, or the CI `filter drawer` a11y scenarios), the dev agent does **not** switch pattern alone: it records what failed and asks the root session (a new question), because an inline `role="status"` note is a different approved-by-nobody pattern. The behaviour that is fixed is: a message on click, closable by keyboard, axe clean.
9. **Text, EN and ID, through next-intl** (full keys in Dev Notes). **Owner-approved 2026-12-24:** message ID "Fitur filter AI akan segera hadir.", EN "AI filters are coming soon."; close label ID "Tutup", EN "Close". The drawer popover reads the two `FilterHub` keys; the settings page reads its own `MyAIFiltersPage` key with the same texts (AC 16). Locale parity: `apps/web/locales/locales.test.ts` passes unmodified. No hard-coded string in `packages/ui`: the texts arrive as props.
10. **Where the "coming soon" decision lives: one constant for both entry points.** A new small module in `apps/web/src/features/events/` (proposed `ai-filter-entry.ts`, name the dev agent's call) exports one named constant (proposed `AI_FILTER_ENTRY_AVAILABLE = false`) and nothing else. `useAIFilter` (`use-ai-filter.ts`) and the settings page content (`ai-filters-content.tsx`) both import it, so the drawer button and the settings page can never disagree. With it `false`, `filterHubProps` carries the message and close label and `onAITriggerClick` does not open anything; the overlay code, `resolvePromptToEventFilter`, `handleSave` and the overlay props stay in place and stay tested, so re-enabling is one constant plus the follow-up story's own checks. Home, feed and favorites pass the new props through to `EventDiscoveryPanel`; `EventDiscoveryPanel` and its types forward them to `FilterHub`. A page that forgot to pass them must fail a test (AC 11).
11. **(Tests for the addition; owner, 2026-12-24)**
    - `FilterHub.test.tsx`: with the coming-soon props, clicking the trigger shows the message, does **not** call `onAITriggerClick`, `Escape` closes it and returns focus to the trigger, the close button closes it; without the props the trigger still calls `onAITriggerClick` (the existing test stays, it covers the future re-enabled state).
    - `use-ai-filter.test.ts`: with the constant `false`, the hook's `filterHubProps` carry the message and close label (from the `FilterHub` namespace keys), and calling `onAITriggerClick` (if still exposed) leaves `overlayProps.isOpen` false and calls the mutation **zero** times (the mocked `graphqlClient.request`, as the file's other tests do). The existing tests that drive `overlayProps.onSubmit` directly stay: they cover the code that is kept.
    - One page-level test per consumer: `home-content.test.tsx`, `feed-content.test.tsx`, `favorites-content.test.tsx` click the AI button (they already find it by name) and assert the message appears and that no `ResolvePromptToEventFilter` request was sent. The existing `feed-content.test.tsx` and `favorites-content.test.tsx` assertions that only check the button exists stay.
    - `apps/web/e2e/responsive-popups.spec.ts`: the scenario "discovery: Filter with AI overlay" is **updated** (not deleted) to open the new message and check it at each width and closes by `Escape`; the other scenarios stay. `apps/web/e2e/a11y-baseline.json` stays empty; the a11y scenarios (filter drawer, phone and desktop, both themes) pass without a new baseline entry.
    - A test that a saved or URL-supplied AI filter still shows its summary and its clear action: `use-ai-filter.test.ts` already covers `aiFilterSummary` and `onAIClear`; one test confirms both are still returned with the constant `false`.
12. **An AI filter that is already active, and a saved one, still work.** An `ai_filter` / `ai_expression` in the URL (or loaded) still renders its summary row in `FilterHub` and can still be cleared (and expanded when representable); the query still applies it. Saved filters stay visible, can be applied and can be deleted on the settings page (AC 16). Only the **new entry** (the drawer button and any way to create a saved filter) is closed. Nothing else in `useAIFilter` changes.
13. **Documents (reviewed by hand, listed in the checklist):** `_bmad-output/project-rules/backend-database.md`, "Event categories" note: the sentence "The web does not offer the three new values as inputs until Story 11.28 (`HELD_INPUT_ENUM_VALUES`, ...)" becomes "built: the web offers them (Story 11.28); the AI-filter prompt still holds them out (`AI_FILTER_HELD_ENUM_VALUES`) until the Story 11.29 backfill and its own follow-up story". `_bmad-output/project-rules/frontend-ui.md`: one sentence in the FilterHub / discovery bullet that the AI button shows a coming-soon message until the follow-up story and where the switch is. The PRD, section 3.1 "FilterHub Entry Point" (line about the prompt entry point), gets **one sentence** (owner-approved 2026-12-24) marking the entry as paused with a pointer to this story; the sentence also says the saved-filters page shows the same message and keeps its list. Nothing else in the PRD changes. The epics.md Story 11.28 gets only a **Sync 2026-12-24** paragraph after the existing Sync 2026-12-23 (the acceptance criteria there are not edited). `design-artifacts/` is not changed (no visual pattern is added beyond an existing primitive).
14. **Follow-up row.** `backlog.yaml` gets one new `idea` row, child of `CC-261221-kjd`, for the story that re-enables the AI entry points (the drawer button **and the settings page**) and offers the three values in the AI prompt (after Story 11.29's backfill has run on production data and the owner has checked the counts). No such row exists today (searched at story creation): it is `IDEA-261224-oac`, written at story creation and revised on 2026-12-24 to cover the settings page. The steps it names, for whoever builds it: switch `AI_FILTER_ENTRY_AVAILABLE` in `ai-filter-entry.ts` (one switch for both entry points); restore the settings page's "Try AI Filtering" call to action (its key stays in the locale files); empty `AI_FILTER_HELD_ENUM_VALUES` in `packages/shared-types`; re-measure the filter schema enum count (226 expected, ceiling 345 never raised) and update the tests that pin 219; update or remove the coming-soon tests (drawer and settings page) and the e2e scenarios; decide whether the button's name changes. The final report says Story 11.29 (slice L9, the backfill) is the next step.
15. **Out-of-scope files stay untouched** (`git diff --stat` against the baseline is reviewed against the File Change Plan): any migration or schema, `events.graphql`, generated files, the extraction prompt and its fingerprints, `build-gemini-request.ts`, `production-extraction-variant.ts`, `render-event-category-glossary.ts` (its `exclude` parameter already exists), `eventTypeEnum`, `docs/infrastructure/`, `architecture-diagram.md` (CLAUDE.md section 4 is not triggered: nothing is added or removed), the user-menu entry (`profile-menu-entries.ts`, `AppShellWrapper.tsx`), `AIFilterOverlay.tsx`, the backend resolvers `resolvePromptToEventFilter` and `saveAIEventFilter` (the web closes the entry; the API is not changed, see Dev Notes), `settings/ai-filters/page.tsx`, category grouping. **In scope since the revision:** `settings/ai-filters/ai-filters-content.tsx` and its test, only as AC 16 to 18 say.

**(Sync 2026-12-24, second part: the user-menu entry and the Settings > AI filters page; owner answers of 2026-12-24, "Pesan, daftar tetap")**

16. **The settings page `apps/web/src/app/[locale]/settings/ai-filters/` (`AiFiltersContent`).** With `AI_FILTER_ENTRY_AVAILABLE` `false` (AC 10):
    - the page shows the coming-soon message **at the top**, directly under the page header and above the list, in every state that renders the header: the saved-filters list, the empty state and the load-error state (not in the loading skeleton, not for a signed-out visitor, who still gets the sign-in popup over an empty page). It is a static, always-visible note (no popover, no close button: the page is its own place), with token colours, readable in both themes, wrapping without overflow at 320 px, and its text is not conveyed by an icon or colour alone (a decorative icon is allowed with `aria-hidden`). It needs no live region (it is present on load, not announced after an action);
    - **saved filters stay visible and deletable** exactly as today: the list, each row's summary, the desktop trash button, the swipe-to-reveal delete, the soft-delete with Undo toast (`saved_ai_filter_deleted` event unchanged) and the cache splice all stay. A saved filter **can still be applied**: the row click that opens the home page with the stored `ai_filter` and `ai_expression` is kept (it only builds URL state from a stored filter and calls no AI; reading of the owner's answer, see gate item (e));
    - **there is no way to create a new one**, and nothing on the page calls the AI. The empty state's call to action "Try AI Filtering" (`ctaLabel`, which sends the visitor to the home page to use the AI button) is **not rendered** while the entry is closed; the empty-state text and icon stay. The page calls no `resolvePromptToEventFilter` and no `saveAIEventFilter` (it never did: it only lists and deletes); the existing queries `getMyAIEventFilters` and the delete mutation are unchanged.
17. **Text for the settings page** (next-intl, `MyAIFiltersPage` namespace, same approved texts as AC 9): `MyAIFiltersPage.comingSoonMessage` EN "AI filters are coming soon.", ID "Fitur filter AI akan segera hadir." The `ctaLabel` key and the `aiOverlay*` keys stay in both locale files (the follow-up needs them). Parity ratchet unmodified.
18. **(Tests for the settings page; owner, 2026-12-24: "tests including e2e/a11y for that page")**
    - `ai-filters-content.test.tsx` (existing, extended; its present tests stay): the message is rendered under the header with a saved list, with an empty list and in the error state; with an empty list the "Try AI Filtering" button is **not** rendered and `router.push` is not called by anything but a row click; the message is not rendered while loading and a signed-out visitor sees nothing; deleting a saved filter still calls the delete mutation with `DELETE` and Undo with `RESTORE` (the existing test); a row click still opens `/?ai_filter=...&ai_expression=...` (the existing test); **no** request named `ResolvePromptToEventFilter` or `SaveAIEventFilter` is sent in any of these states (assert on the mocked `graphqlClient.request`).
    - `use-ai-filter` and the settings page read **one** constant: a test imports the constant module and asserts both modules' behaviour follows it (set through `vi.mock` of the constant module to `true` and `false`; with `true` the settings page shows the "Try AI Filtering" button and no message, and the hook's `filterHubProps` carries no coming-soon props and its `onAITriggerClick` opens the overlay), so re-enabling one switch is proven to cover both entry points.
    - `apps/web/e2e/responsive-overflow.spec.ts` already lists `/en/settings/ai-filters` among the signed-in routes at nine widths: it must stay green with the message present (no new entry needed; if the seeded user has no saved filters the empty state with the message is what it measures; record which in the Dev Agent Record).
    - **a11y e2e (new scan):** in `apps/web/e2e/a11y.spec.ts`, in the existing signed-in block (the one with `signed in (desktop, <theme>)`), add the page `/en/settings/ai-filters` in both themes with the message visible, scanned with the file's `audit` helper (axe tags `wcag2a`..`wcag22aa`, zero violations); in the same block, one scan with the **drawer's popover open** (signed-in user, filter drawer open, AI button clicked, popover visible). `apps/web/e2e/a11y-baseline.json` stays empty; no tolerance and no baseline entry is added for either scan.
    - The user-menu entry is unchanged: no test mentions the entry today (searched at revision), so one assertion is added: a unit test of `profile-menu-entries` (`packages/ui/src/core/app-shell/`) that the list still holds the entry `ai-filters` with `href` `/settings/ai-filters`, or the same check inside the signed-in e2e test "navbar with the profile menu open", the dev agent's call.

## Tasks / Subtasks

- [x] Task 1: Split the two holds in `packages/shared-types` (AC: 1, 2, 3)
  - [x] 1.1 Before editing, record in the Dev Agent Record the sha256 of `buildFilterExtractionSystemInstruction()` and of `JSON.stringify(buildFilterExtractionResponseSchema())` (a one-off script or a temporary test, not committed).
  - [x] 1.2 `packages/shared-types/src/index.ts`: add `AI_FILTER_HELD_ENUM_VALUES` (the three values) and `withoutAIFilterHeldValues`; set `HELD_INPUT_ENUM_VALUES` to `[]` and rewrite its comment (the web hold is lifted by this story; the constant stays as the one place for a future deploy-order hold; the AI hold is the other constant). Relative imports stay extensionless (ratchet Check E).
- [x] Task 2: Move the AI readers to the AI hold (AC: 2, 3)
  - [x] 2.1 `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts`: the four reads (types line, `types` schema enum, glossary, boundary sentence gate) read the AI constant; no other edit.
  - [x] 2.2 `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts`: the two filters read `withoutAIFilterHeldValues`; update its test title and comment; coverage stays 100%.
  - [x] 2.3 The two backend tests of AC 3; re-run the hash check of 1.1 and record "identical".
- [x] Task 3: Lift the web hold and update its tests (AC: 1, 3, 5)
  - [x] 3.1 Re-run the search (`Object.values(EventType)`, `Object.values(EventCategory)`, the generated GraphQL enums of the same names, and any hand-written list of values) over `apps/web/src` and `packages/ui/src`; record the hits in the Dev Agent Record. Expected readers: `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `correction-dialog.tsx`; label-only uses stay `buildEnumLabels(...)`.
  - [x] 3.2 Rewrite `held-input-enum-values.ratchet.test.ts` as AC 3 says (pin empty, all values offered, separation checks, negative controls).
  - [x] 3.3 Update `home-content.test.tsx` "held input values" into "offers Activity, Parenting and Nature & Adventure" with the pick tests of AC 5; update `correction-dialog.held-input.test.tsx` into a test that all three are offered and each can be picked (rename the file if its name misleads; keep the held-value-carried case as the no-op `keep` check).
  - [x] 3.4 Add the pick test for one other list that has its own copy of the list code (feed or favorites or account) if the home test does not already cover the shared helper.
- [x] Task 4: The "coming soon" message (AC: 6, 7, 8, 9, 10, 12)
  - [x] 4.1 `packages/ui/src/features/events/FilterHub.tsx` (and `EventDiscoveryPanel.tsx` / `EventDiscoveryPanel.types.ts` for the forwarded props): wrap the AI trigger in the `Popover` when the coming-soon props are present; otherwise the trigger calls `onAITriggerClick` as today. Props only, no strings in `packages/ui`.
  - [x] 4.2 `apps/web/locales/en.json` and `id.json`: the two keys of Dev Notes; locale parity test unmodified.
  - [x] 4.3 `apps/web/src/features/events/use-ai-filter.ts`: the named constant; with it `false`, `filterHubProps` carries the message and close label, `onAITriggerClick` opens nothing; the open path and the overlay stay.
  - [x] 4.4 `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`: pass the new props through (two lines each). Do not touch `AppShellWrapper.tsx` or `profile-menu-entries.ts` (the menu entry stays).
  - [x] 4.5 The one constant module of AC 10 (`ai-filter-entry.ts`), imported by `use-ai-filter.ts` and by `ai-filters-content.tsx`.
- [x] Task 4b: The settings page (AC: 16, 17, 10, 12)
  - [x] 4b.1 `settings/ai-filters/ai-filters-content.tsx`: the message note under `PageHeader` in the list, empty and error states; the "Try AI Filtering" button not rendered while the constant is `false` (the button code stays, behind the constant); delete, Undo, row click and the cache splice untouched.
  - [x] 4b.2 `en.json` and `id.json`: `MyAIFiltersPage.comingSoonMessage` (AC 17).
- [x] Task 5: Tests of the addition (AC: 11, 12, 18)
  - [x] 5.1 `FilterHub.test.tsx`, `use-ai-filter.test.ts`, the three page tests, `responsive-popups.spec.ts` as AC 11 says; run axe on the popover state in `packages/ui/src/a11y/` (the existing automated and keyboard files list the overlay; add the new state beside them) if the file's pattern allows.
  - [x] 5.2 The settings page tests, the one-constant test, the menu-entry assertion and the two new e2e a11y scans of AC 18; confirm `responsive-overflow.spec.ts` for `/en/settings/ai-filters` stays green.
- [x] Task 6: Documents (AC: 13, 14)
  - [x] 6.1 `backend-database.md`, `frontend-ui.md` (one sentence each; the frontend-ui sentence names both entry points and the one constant), PRD section 3.1 (one sentence), `epics.md` Sync 2026-12-24 paragraph (written at story creation and revised on 2026-12-24 for the settings page; verify it is there), the backlog follow-up row (written at story creation and revised; verify).
- [x] Task 7: Fit evidence (AC: 4)
  - [x] 7.1 (see Completion Notes: the screenshots could not be taken in the cloud and are asked of the owner) Push once to `claude/s-C9-preview` after merging `origin/master` (one deployment); read the preview URL from the Vercel status of the pushed commit; take (or ask the owner to take) the screenshot pair per width, or say plainly in Completion Notes that it was not possible; list the category and type accordion rows, the grid-card category pill and the event-page category tiles.
- [x] Task 8: Verification (AC: all)
  - [x] 8.1 `scripts/cloud-db-setup.sh` first, then `run-check.ts` / `run-act-with-checks.ts` for lint, types and tests of `packages/shared-types`, `packages/domain` (rebuild its `dist` before backend tests), `apps/backend`, `packages/ui`, `apps/web`; compare with `mailbox-runner/test-baseline.json`; `pnpm --filter web build`; `pnpm --filter web run check:graphql-skew`; `lint:a11y`.
  - [x] 8.2 `git diff --stat` against `baseline_commit` reviewed against AC 15. One re-run of the failed job is allowed if the "filter drawer (phone, dark)" a11y chip-hover flake is the only failure; record it; no test, tolerance or baseline is changed for it.

### Review Findings

Code review 2026-12-24 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; diff `origin/master...HEAD` for `apps/` and `packages/`). 0 decision-needed, 7 patch, 3 defer, 12 dismissed.

- [x] [Review][Patch] Drawer popover close label has a hard-coded English fallback and an optional prop pair: make `aiComingSoonMessage` and `aiComingSoonCloseLabel` one required pair (one object prop or a union) and drop `?? 'Close'` (AC 8, AC 9, rule "no string in `packages/ui`") [packages/ui/src/features/events/FilterHub.tsx:332] Fixed: one required `aiComingSoon: { message, closeLabel }` prop object in `FilterHub`, `EventDiscoveryPanel` and `useAIFilter`; the `?? 'Close'` fallback is gone. Test: `ai-filter-entry.test.tsx` and `use-ai-filter.test.ts` assert the object (a hook with only half of the pair no longer type-checks).
- [x] [Review][Patch] The popover message is not tied to its dialog: the content is named only "Filter with AI" (same as the trigger) and focus goes to Close, so a screen reader may never speak "AI filters are coming soon."; add `aria-describedby` (or `aria-labelledby`) to the message paragraph (AC 8, AC 11, a11y rule 4) [packages/ui/src/features/events/FilterHub.tsx:330] Fixed: the content keeps `aria-label` (the trigger name) and gets `aria-describedby` pointing at the message paragraph. Test: `FilterHub.test.tsx` asserts the dialog's accessible description; the screen-reader case speaks it.
- [x] [Review][Patch] a11y suites incomplete: only an axe case was added; add the keyboard case (Tab, Enter, Space, Escape, focus enters and returns, user-event not `fireEvent`) to `wcag-keyboard.test.tsx`, the screen-reader case to `wcag-screen-reader.test.tsx`, and an axe case for the settings-page note under `apps/web/src/a11y/` (a11y rule 7; AC 8, AC 18) [packages/ui/src/a11y/] Fixed: keyboard case in `wcag-keyboard.test.tsx` (user-event: Enter, Space, Tab, Escape, focus enters and returns, Enter on Close), screen-reader case in `wcag-screen-reader.test.tsx` (nuqs stub added there), axe case for the settings note in the new `apps/web/src/a11y/ai-filters-note-wcag-automated.test.tsx` (real EN and ID wording).
- [x] [Review][Patch] The pinned-empty assertion on `HELD_INPUT_ENUM_VALUES` has no failure message; AC 3 asks the message to say that holding a value again is a deploy-order decision for the owner (the sentence is only in a comment) [apps/web/src/features/events/held-input-enum-values.ratchet.test.ts] Fixed: failure message on the empty pin; the same class: the AI-hold pin in the same file got a message too (deploy-order decision for the owner).
- [x] [Review][Patch] Task 3.4: add a pick test for at least one more list (feed or favorites) showing the three values reach that list's offering; the correction dialog test only checks list lengths (13, 25), not that a pick works [apps/web/src/app/[locale]/feed/feed-content.test.tsx] Fixed: `feed-content.test.tsx` picks Activity, Parenting and Nature & Adventure and checks each reaches the feed query. The favorites list is built by the same `withoutHeldInputValues` call and is covered by its offering tests.
- [x] [Review][Patch] `PopoverClose` was added and exported from `packages/ui/src/core/ui/popover.tsx` but is not in the File Change Plan; record it there (additive, low risk) [packages/ui/src/core/ui/popover.tsx:3] Fixed: recorded in the File Change Plan.
- [x] [Review][Patch] Check the Settings > AI filters empty-state sentence: if it still invites the user to try AI filtering while the note says the entry is paused, reword it or hide it while `AI_FILTER_ENTRY_AVAILABLE` is false (AC 16) [apps/web/src/app/[locale]/settings/ai-filters/ai-filters-content.tsx:197] Checked, no change needed: the sentence is "You have no saved AI filters yet." (EN) and "Anda belum memiliki filter AI yang disimpan." (ID), a plain statement with no invitation; the "Try AI Filtering" button is already behind the constant and `ai-filter-entry.test.tsx` asserts it is absent while closed.
- [x] [Review][Defer] AI trigger keeps the old 40 px (`w-10 h-10`) box; the standard is 44 px and `IconButton` is preferred — inherited from the old button, not caused by this change — deferred, pre-existing
- [x] [Review][Defer] The hold-separation ratchet scans only three AI-side roots (`ai-event-filters`, `ai-gateway`, `packages/domain/src/ai-event-filters`); a reader elsewhere is not seen — deferred, hardening of a test this story only extended
- [x] [Review][Defer] The caveat text for a dropped value ("not supported") is misleading for a value the web does offer while the AI hold stays; belongs to the follow-up story `IDEA-261224-oac` — deferred

Not verifiable from the diff (owner or CI to confirm): AC 2 hash record, AC 4 screenshots (cloud cannot take them), AC 13 and 14 documents, e2e a11y scans with a seeded user, the `responsive-popups` scenario.

Dismissed after reading the code: other `useAIFilter` consumers (only home, feed and favorites use it, all three forward the props); `onAIExpand` opening the AI flow (it only copies the stored filter into the plain filters, it never sets `isOpen`); empty-string message; `onSubmit` unguarded (the overlay never opens); settings non-empty branch (AC 16 passes); dropped deploy-order precondition (gate records Story 11.27's deploy as green); brittle length tests; no-op `aiCalls` handlers; mocks in `ai-filter-entry.test.tsx`; IIFE in JSX; `fireEvent` in `FilterHub.test.tsx` (covered by the keyboard-suite patch); note without `role` (documented, owner reading (e)3); desktop-only e2e scans (the existing a11y spec runs its themed matrix).

## Dev Notes

### Process tier

Re-assessed at story creation (decisions file: "records why"). The epic tier is Small. The three-tier table of the reslice proposal (section 3.2) puts display-only work on data already exposed in Light and escalates to Full for a database write, a GraphQL schema change or auth; none applies. The owner's scope addition is a new visible control state, a message on the saved-filters settings page, and a rename across three packages, which is more than a Small fix and less than Full, so the story is recorded as **Light**: one review round, and the pipeline's checks run as for any story. The tier changes nothing about the gate: the Pre-Coding Approval Gate is the owner's (decisions file).

### Architecture and technical constraints

- **State categories (project rule).** The filter selection is **URL state (nuqs)**, already (`types`, `categories`, `q`, `ai_filter`, `ai_caveats`, `ai_expression` in `useAIFilter`). The "coming soon" open/closed flag is **local component state** (a Radix `Popover` open state inside `FilterHub`), not URL, not server, not global: nothing to share, nothing to restore on reload. **Server state (React Query):** none changes; the AI mutation is simply never called while the entry is closed, and the settings page keeps its `getMyAIEventFilters` query and delete mutation as they are. **Client global state (zustand):** none.
- **Loader category.** No asynchronous process is added. The AI resolve mutation (a Blocking loader flow in `AIFilterOverlay`) is not reachable from the button while the entry is closed; nothing else loads.
- **Analytics (AD-5).** No event is added. The owner asked for a message, not for interest tracking; `UpgradeCta`'s `onShown` / `onClick` pattern is not copied. **Owner-approved 2026-12-24: no analytics event.** The existing `saved_ai_filter_deleted` event on the settings page is unchanged. If counting clicks is ever wanted to decide when to re-enable, that is one PostHog event added by the follow-up.
- **i18n (AD-6).** Keys to add, in both `apps/web/locales/en.json` and `id.json`, inside the existing `FilterHub` object (after `aiTriggerTooltip`):

  | Key | EN | ID |
  | --- | --- | --- |
  | `FilterHub.aiComingSoonMessage` | AI filters are coming soon. | Fitur filter AI akan segera hadir. |
  | `FilterHub.aiComingSoonClose` | Close | Tutup |
  | `MyAIFiltersPage.comingSoonMessage` (settings page, in the existing `MyAIFiltersPage` object, after `undoLabel`) | AI filters are coming soon. | Fitur filter AI akan segera hadir. |

  The texts are **owner-approved (2026-12-24)**. The existing `FilterHub.aiOverlay*` keys and `MyAIFiltersPage.ctaLabel` stay: the overlay and the call to action are kept for the follow-up. Story 11.33 (slice C11 part B) also edits both message files and `apps/web/src/generated/graphql.ts` and may run in parallel: on a message-file conflict **keep both sides' keys and keep locale parity**.
- **Packages (strict rules).** The reusable UI part (the coming-soon popover state of the trigger) is **in `packages/ui`**, inside `FilterHub`, because `FilterHub` is the one shared place that draws the button; no new component file is needed (one use). The decision which state the entry points are in (the one constant of AC 10), and the translated strings, stay in `apps/web` (`useAIFilter`, `AiFiltersContent`, `next-intl`). The reusable mechanism for the type and category offering (`HELD_INPUT_ENUM_VALUES`, `withoutHeldInputValues`, and the AI twin) stays in `packages/shared-types`, as Story 11.27 placed it: both are pure data and a pure filter, with no React, no DB, no Node-only import, and the backend, domain and web already import `@festgrid/shared-types`. `packages/domain` keeps no React; its only change is the import name of one filter. No `zod` / `ajv` / Firebase / state-library crosses a package boundary; the backend gets no web import.
- **GraphQL / backend.** No resolver, query, mutation, schema or generated file changes (AD-1/AD-2 not touched; Gate 1 has nothing to evaluate). **The web closes the entry; the API does not:** `resolvePromptToEventFilter` and `saveAIEventFilter` stay callable by anyone with a session and a saved key who sends them directly. That is the owner's scope (a message, not an access block); blocking them server-side would be an auth-adjacent backend change and belongs to the follow-up story if the owner wants it. The web's `types` and `categories` filter variables already carry the generated enums, which contain the three values (`apps/web/src/generated/graphql.ts`, Story 11.27); the web lists come from `@festgrid/shared-types` and hold the same strings.
- **Rollout nuance (for the owner).** The three new filters work on stored data only for events extracted after Story 11.27 deployed (and for `ACTIVITY` only when the second call said `move`); older events carry none until the Story 11.29 backfill. The epic orders it this way (C9 before L9) and the owner confirmed the order; a visitor who picks a new value may see an empty or short list until the backfill has run.

### Offering lists found at story creation (the dev agent re-runs the search)

| File | What it does | After this story |
| --- | --- | --- |
| `apps/web/src/app/[locale]/home-content.tsx` (`typesOptions`, `categoriesOptions`) | offering list through `withoutHeldInputValues` | unchanged code, now yields all values |
| `.../feed/feed-content.tsx`, `.../favorites/favorites-content.tsx`, `.../[platformSlug]/[username]/account-content.tsx` | same | same |
| `apps/web/src/features/events/correction-dialog.tsx` (`typeOptions`, `categoryOptions` with `keep`) | options for `CorrectionForm` | same (`keep` is a no-op) |
| `archive-content.tsx`, `post-events-content.tsx`, labels in the above | `buildEnumLabels(Object.values(...))` labels only, never held | unchanged |
| `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` | AI prompt, three values held out | moves to `AI_FILTER_HELD_ENUM_VALUES` |
| `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts` | drops held values with a caveat | moves to `withoutAIFilterHeldValues` |
| `apps/backend/src/validation/*.schema.ts`, `render-event-category-glossary.ts`, `production-extraction-variant.ts`, `transform-gemini-response-to-event-info.ts`, `filter-node-schema.ts` | validation of writes and the extraction prompt: they use the full enums on purpose | **untouched** |

### Current state of the files this story changes (read at story creation; the dev agent re-reads each before editing)

- **`packages/shared-types/src/index.ts` (lines ~66 to 86):** exports `HELD_INPUT_ENUM_VALUES: readonly string[]` (the three values) and `withoutHeldInputValues<T extends string>(values, keep = [])`, which filters by string value (the generated GraphQL enums and these hold the same strings). Its comment says Story 11.28 empties or removes it. **Preserve:** the string-value comparison and the `keep` parameter.
- **`held-input-enum-values.ratchet.test.ts`:** source scan with `OFFER_PATTERN` and `ALLOWED_PREFIXES = ['buildEnumLabels(', 'withoutHeldInputValues(']`, three tests plus negative controls; a `files.length > 100` and `occurrences >= 10` non-vacuity guard. **Preserve** all of that; the first test ("holds exactly the three new values") and the `toHaveLength(length - 1/2)` assertions are what flip.
- **`correction-dialog.tsx` (lines ~63 to 73):** `withoutHeldInputValues(Object.values(EventType), event.types ?? [])` and the category twin, mapped to `{ value, label: tType(val) || val }`. **Preserve** the `keep` argument and the labels.
- **`build-filter-extraction-request.ts`:** line 1 imports the web constant; line 17 `typeBoundaries = HELD_INPUT_ENUM_VALUES.includes(EventType.ACTIVITY) ? '' : ...`; line 23 the `types` line; line 25 the glossary `renderEventCategoryGlossary(HELD_INPUT_ENUM_VALUES)`; line 84 the schema `enum`. **Preserve** the text and the 219 count exactly.
- **`transform-gemini-response-to-event-filter.ts` (lines ~46 to 63):** the two `withoutHeldInputValues(...).includes(...)` filters and their caveat texts. **Preserve** the caveat texts.
- **`FilterHub.tsx`:** the AI row (`showAIRow = showAITrigger || (showClear && hasSelection)`); the trigger is an `outline` `size="icon"` `Button` with the `Sparkles` icon, `w-10 h-10`, `title` and `aria-label` from `aiTriggerTooltip || labels.aiTriggerTooltip || 'Filter with AI'`, `onClick={onAITriggerClick}`. When `aiFilterSummary` is set, `FilterHub` renders the collapsed summary row instead (with `onAIExpand` and `onAIClear`); the trigger is not drawn then. **Preserve** the summary row, clear and expand, the row condition, the accessible name and the button's size and look.
- **`use-ai-filter.ts`:** `filterHubProps.showAITrigger = hasApiKey && !isLoadingKey`; `onAITriggerClick` resets `error`, `resolvedData`, `saveError`, `saveSuccess` and sets `isOpen` true; `overlayProps` feeds `AIFilterOverlay`; `handleApply`, `handleClose`, `handleRePrompt`, `handleSave`, `handleAIClear`, `handleAIExpand` and the URL parsing. **Preserve** everything except what the trigger does.
- **`home-content.tsx` / `feed-content.tsx` / `favorites-content.tsx`:** each builds the `FilterHub` labels (`aiTriggerTooltip: tFilterHub('aiTriggerTooltip')`), passes the seven `filterHubProps` fields one by one to `EventDiscoveryPanel`, and mounts `<AIFilterOverlay {...aiFilter.overlayProps} />`. **Preserve** the overlay mount (it never opens while the entry is closed).
- **`EventDiscoveryPanel.tsx` / `.types.ts`:** forwards the AI props to `FilterHub` (lines ~43 to 48, ~235 to 240) and has its own `labels` type with `aiTriggerTooltip` (line ~26 of the types file).
- **`settings/ai-filters/ai-filters-content.tsx` (270 lines, read at revision):** a client component; `useRequireSession()` and a signed-out `return null`; `useGetMyAiEventFiltersQuery` enabled by session; `useSoftDeleteWithUndo` with an `onExpire` cache splice; `handleDelete` (DELETE, the `saved_ai_filter_deleted` capture, `markPending` with a RESTORE callback); `cleanedFilters` through `resolveStoredFilter`; `handleRowClick` pushes `/?ai_filter=...&ai_expression=...`; the loading skeleton, the error state (`PageHeader` and the error text) and the main render: `PageHeader`, then either the empty state (dashed box, `Sparkles`, `emptyState` text and a **"Try AI Filtering" button that pushes `/`**, key `ctaLabel`) or the list (`SwipeToReveal` rows with the trash button). **Preserve** everything except: the message note under the header in the list, empty and error states, and the empty-state button, which is not rendered while the constant is `false`. `page.tsx` (metadata, `Suspense`) is not touched. Its test file `ai-filters-content.test.tsx` has tests for sign-in, the loading then list, a non-flat row, the row click, null-padded rows and delete with Undo; none covers the empty state or the error state, so the revision's tests add them.
- **The user-menu entry:** `packages/ui/src/core/app-shell/profile-menu-entries.ts` lists `{ id: 'ai-filters', labelKey: 'aiFilters', href: '/settings/ai-filters' }`; `AppShellWrapper.tsx` passes the label. **Not edited.**
- **`responsive-popups.spec.ts`:** the scenario "discovery: Filter with AI overlay" clicks "Filter with AI" as a signed-in user and expects a `[role="dialog"]`.

### Architecture & UX Gate Findings

Epic 11's readiness report (`epic-readiness/epic-11-readiness.md`, `swept: true`, 2026-11-27) covers stories 11.1 to 11.22 and predates this story. Guard applied: does this story's scope contain anything the sweep did not anticipate? It adds **no** external service, data entity, queue, Lambda or infrastructure dependency, so Gate 1 and Gate 3 were **not re-run**. Gate 2 was run **inline** in this session (the harness does not spawn subagents unless the owner asks, the precedent of Story 11.27) from the loaded evidence (`DESIGN.md` in full, `EXPERIENCE.md` Accessibility Floor and the notification-toast rules, `FilterHub.tsx`, `UpgradeCta`, the `Popover` primitive), with Freya's lens.

- **Gate 1 (architecture and infrastructure): no gap found.** No resolver, query, mutation or API surface is added; the web calls no database, domain-only or external service; no secret or business rule enters the frontend; no infrastructure. The AI mutation is made unreachable from the button and the settings page never calls one, but nothing is removed.
- **Gate 2 (UI complexity and reusability): no gap found.** The "coming soon" state is one use of one control, built from the existing `Popover` and `IconButton`; no reusable component, hook or variant is created, so there is nothing to split. If a second place ever needs a coming-soon note, extract it then. Two observations for the owner, not scope: (1) the sparkle trigger is 40 px (`w-10 h-10`), below the 44 px touch-target standard, as it was before this story (the CI target-size check passes today; not changed here); (2) the button keeps the name "Filter with AI" while it explains that it is not available yet (owner-approved 2026-12-24); a visitor hears "Filter with AI" and then "AI filters are coming soon." If the owner later prefers the name to say it too, that is a copy change in the follow-up. The settings page note is a second, static presentation of the same sentence, not a second component: it is one block of markup in one file with no states, so nothing is split; if a third place ever needs the note, extract a shared one then.
- **Gate 3 (foundational and cross-cutting): no gap found.** i18n, the message-file parity ratchet, the overlay layering tokens (`OVERLAY_MODAL_Z`) and the a11y harness exist. The mechanism "hold a value out of one consumer" exists in `packages/shared-types` and this story only splits it into two named holds. The follow-up (re-enable the button and the AI-prompt values) is **not** a prerequisite of this story; it is recorded as a backlog row (AC 14), and no `epics.md` prerequisite story or `sprint-status.yaml` key is added.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch found; no changes required.** `EventType` and `EventCategory` carry the three values in `packages/shared-types` (declaration order is facet order), in `apps/backend/src/schema/events.graphql`, in both generated files (`apps/web/src/generated/graphql.ts` lines ~395 to 397 and ~476, Story 11.27) and in both locale files (`EventType.ACTIVITY`, `EventCategory.PARENTING`, `EventCategory.NATURE_AND_ADVENTURE`, EN and ID). `events.types` and `events.categories` are `text[]`, so there is no database type to migrate. The web offering lists compare by string value, so the shared-types enum and the generated GraphQL enum agree. The only type-level change is two new exports in `packages/shared-types` (`AI_FILTER_HELD_ENUM_VALUES: readonly string[]`, `withoutAIFilterHeldValues<T extends string>(values: readonly T[]): T[]`) and `HELD_INPUT_ENUM_VALUES` becoming an empty `readonly string[]`, so every existing call (including the `keep` argument) type-checks unchanged.
- **No migration** (AD-3 not triggered: no schema change, no `drizzle-kit` file); the new `FilterHub.aiComingSoon` prop is one optional object `{ message, closeLabel }` (both strings required inside it, no fallback text), so older callers compile unchanged.
- **Backward compatibility and rollout.** A shared or bookmarked URL that carries `types=ACTIVITY` or `categories=PARENTING` already worked before this story (the URL value was never filtered, only the offering lists); it now also shows as a selected option. Saved AI filters and `ai_expression` URLs are unchanged. Rolling back the web restores the hold in the lists only.
- **Verification.** The ratchet's "all 13 / all 25 offered" assertions, the pick tests of AC 5, the byte-identical AI prompt check of AC 2, `locales.test.ts`, `schema-consistency.test.ts` and `codegen-consistency.test.ts` unmodified, `pnpm --filter web build` and `check:graphql-skew`.

### Testing standards that apply here

`testing.md`: testing trophy (Vitest integration first, Playwright for critical flows only), `packages/domain` at 100% coverage (its one change is an import name; its test keeps its assertions), no real clock in an assertion, fictional fixtures only (the repository is public: no real post URL, caption, account or event name in any file or pull request text). Component tests use the existing `renderWithProviders` / mocked `graphqlClient` patterns of the files they extend. Use `openFilterDrawer` (`apps/web/src/test-utils/filter-drawer.ts`, `apps/web/e2e/helpers/filters.ts`): the drawer is mounted and `hidden` when closed. Browser proof is CI e2e plus the Vercel preview; no local Playwright in the cloud sandbox.

### Package boundaries

`packages/ui` gets the popover state and two optional props, no string. `apps/web` owns `useAIFilter`, the translated texts and the page wiring. `packages/shared-types` owns both holds. `apps/backend` is touched only by the rename in one prompt builder and two tests. `packages/domain` only by one import name and one test title. Nothing here is a DB- or Node-coupled addition to `packages/domain`.

### Previous story intelligence (Story 11.27, and the review of 2026-12-23)

- The hold was approved by the owner as one constant read by every offering list, with a source-scan ratchet whose known limit is a hand-written literal list (review for that when the search is re-run).
- The review decision of 2026-12-23 added the AI-prompt hold *inside the same constant*; this story separates them. `renderEventCategoryGlossary` takes an `exclude` list, which is how the glossary stays the one renderer.
- The measured filter-schema enum count while held is **219** of **345**; with the three values offered it would be 226, still under the ceiling, but this story does **not** offer them to the AI prompt.
- 11.27's Pre-Coding Gate item (e): a held value an event already carries stays an option in the correction dialog (the `keep` argument). Keep that code path: it is the mechanism for the next held value.
- Process notes from 11.27: the production-extraction variant file is CRLF (untouched here); Windows-only command-line length issues do not apply to this story.

### Git intelligence

The last commits on the branch are slice documents (decisions file, owner scope addition) on top of `master` at the merge of Story 11.27 (`done`, PR #393 and #431). Story 11.27's web changes (the constant, the five readers, the ratchet, `home-content.test.tsx` "held input values", `correction-dialog.held-input.test.tsx`) are the exact files to edit. Recent web commits touching `FilterHub.tsx` are the owner-prototype filter drawer work (accordions, location popup, prototype parity gate): the drawer is **not** a prototype-parity surface for this story (no new visual beyond an existing primitive), but the `filter-drawer-prototype-parity` style gates, if registered for the drawer, must stay green; do not widen a tolerance.

### Latest technical information

No new library. The popover uses the repository's installed `@radix-ui/react-popover` through `packages/ui/src/core/ui/popover.tsx` (focus moves into the content on open and returns to the trigger on close; `Escape` and outside click close it; content gets `role="dialog"`). `next-intl` and `nuqs` are as installed. Nothing was researched on the web: the story adds no dependency.

### Project Context Reference

`_bmad-output/project-context.md` (core, "Planned changes in flight: Epic 11 and Epic 12": this story touches no extraction prompt, schedule, list query, event card, registration, outbound link or geocoding), plus `project-rules/frontend-ui.md`, `security.md` (read; the story touches no auth, user data or API route, and the one backend edit is a rename in a prompt builder), `backend-database.md` ("Event categories" note) and `testing.md`; `design-artifacts/UX-festgrid-run-1/DESIGN.md` and the relevant parts of `EXPERIENCE.md`.

### Sync 2026-12-24 (recorded as the decisions file asks; the same paragraph is added to `epics.md`)

Owner's words in chat, 2026-12-24: "tunda dulu filter AI. atau untuk saat ini, tombol itu jika di klik menampilkan fitur akan datang". The owner then chose the option "Tombol AI jadi 'segera hadir'" (the AI button says "coming soon"). Consequence recorded: acceptance criteria 6 to 12 and 16 to 18 above are an owner scope addition, not criteria of `epics.md`; the AI-prompt hold stays (owner, 2026-12-23, confirmed 2026-12-24); re-enabling the entry points and offering the three values to the AI prompt is a separate story after Story 11.29 (AC 14).

**Change request at the gate, 2026-12-24 (owner, relayed request `gate-11.28-1`, "Owner answers at the gate" in the decisions file):** the owner chose "Termasuk menu/settings" and "Pesan, daftar tetap": the user-menu entry stays, the Settings > AI filters page shows the coming-soon message at the top, saved filters stay visible and deletable, there is no way to create a new one and nothing on that page calls the AI. This replaced the earlier recommendation that the settings page stays unchanged (AC 7, 15, 16 to 18, the File Change Plan, the tests, the PRD sentence, the `epics.md` Sync and the backlog row were revised). The owner also approved the texts, the empty web hold constant, the drawer popover, the unchanged button name, no analytics event and the one PRD sentence.

### References

- `_bmad-output/planning-artifacts/epics.md`, Story 11.28 (with Sync 2026-12-23) and Story 11.29
- `_bmad-output/implementation-artifacts/11-27-add-the-activity-type-and-the-parenting-and-nature-and-adventure-categories-through-the-replay-gate.md` (AC 11 and its amendment, AC 16, "The held-input hold, in detail", the review decision on the AI filter prompt)
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md` (CC-261221-kjd)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-44 (Rule 9 grouping)
- `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C9.md` (owner decisions, read only)
- PRD section 3.1 (FilterHub entry point), section 3.12 (loaders)

## Global Rules References

- `_bmad-output/project-context.md` (core) plus the area files read for the paths in scope: `project-rules/frontend-ui.md`, `security.md`, `backend-database.md`, `testing.md`
- `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- Architecture spine: AD-44 (closed taxonomy, one definitions source, Rule 9 grouping not changed), AD-6 (i18n), AD-5 (analytics: no event added)
- Infrastructure docs: `docs/infrastructure/index.md` (read; **not** changed: no service, queue, Lambda, database, hosting provider or major library is added or removed)

## Implementation Plan (Rule-Compliant)

### File Change Plan

Create: `apps/web/src/features/events/ai-filter-entry.ts` only (the one constant of AC 10). The `FilterHub` change needs no new component file; new tests are added inside existing test files, and the dev agent may rename `correction-dialog.held-input.test.tsx` as Task 3.3 allows.

Modify:
- `packages/shared-types/src/index.ts` (AI hold exports; web constant emptied; comments)
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` (rename of four reads only)
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.test.ts`, `apps/backend/src/lib/ai-gateway/event-category-definitions.ratchet.test.ts` (rename, comments)
- `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts` and its test (rename, title, comment)
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts` (pin empty, all offered, separation checks)
- `apps/web/src/app/[locale]/home-content.test.tsx`, `apps/web/src/features/events/correction-dialog.held-input.test.tsx` (flipped to the new truth, pick tests); `feed-content.test.tsx`, `favorites-content.test.tsx` (message test)
- `packages/ui/src/features/events/FilterHub.tsx`, `FilterHub.test.tsx`, `EventDiscoveryPanel.tsx`, `EventDiscoveryPanel.types.ts` (coming-soon state and props); `packages/ui/src/core/ui/popover.tsx` (additive export `PopoverClose`, used by the popover's close button); the a11y test files of `packages/ui/src/a11y/` if the state is added there
- `apps/web/src/features/events/use-ai-filter.ts` and `use-ai-filter.test.ts`
- `apps/web/src/features/events/ai-filter-entry.ts` (**new**, the one constant; name the dev agent's call) and a small test of the one-switch behaviour (AC 18; in `use-ai-filter.test.ts` or the settings test file)
- `apps/web/src/app/[locale]/settings/ai-filters/ai-filters-content.tsx` and `ai-filters-content.test.tsx` (the message note, the empty-state button behind the constant; empty-state, error-state and no-AI-call tests)
- the menu-entry assertion of AC 18 (`packages/ui/src/core/app-shell/` test or `a11y.spec.ts`)
- `apps/web/src/app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx` (one pass-through prop each)
- `apps/web/locales/en.json`, `apps/web/locales/id.json` (three keys: two in `FilterHub`, one in `MyAIFiltersPage`)
- `apps/web/e2e/responsive-popups.spec.ts` (the AI scenario updated); `apps/web/e2e/a11y.spec.ts` (two new signed-in scans: the settings page, the open drawer popover); `apps/web/e2e/responsive-overflow.spec.ts` is run, not edited
- documents: `_bmad-output/project-rules/backend-database.md`, `_bmad-output/project-rules/frontend-ui.md`, `prd.md` section 3.1 (one sentence)
- at story creation and revision: `epics.md` (Sync 2026-12-24 paragraph), `backlog.yaml` (promotion of `CC-261221-kjd`, the follow-up child row), `sprint-status.yaml` (status moves by the workflow tool only)

Do not touch: see AC 15.

### Rule Mapping

- AD-44 (closed taxonomy; Rule 9 grouping not changed) -> AC 1, 4, 15
- AD-6 i18n (next-intl keys, EN and ID, parity ratchet) -> AC 9, Dev Notes key table
- AD-5 analytics -> no event added (owner-approved; Dev Notes)
- Package rules (reusable UI in `packages/ui`; shared data in `packages/shared-types`; no React in domain; no state library or schema validator across packages) -> Dev Notes "Packages", AC 8, 10
- Accessibility floor (WCAG 2.2 AA, focus return, `Escape`, 44 px close target, axe zero, `a11y-baseline.json` empty) -> AC 8, 11, 16, 18
- State categories (URL state for filters, local state for the popover) -> Dev Notes
- Owner standing rules (no production database, no AWS, no Gemini run, public repo with fictional fixtures only, stage named files only, merge `origin/master` before every push, never merge by hand, never `done`) -> Testing standards, Task 7 and 8

### Verification Plan

- Unit and component: `packages/domain` (100%), `packages/shared-types` type check, backend prompt-builder and ratchet tests, `FilterHub.test.tsx`, `use-ai-filter.test.ts`, the three page tests, the correction dialog test, the held-input ratchet with its negative controls.
- Generic tests run unmodified: `locales.test.ts`, `schema-consistency.test.ts`, `codegen-consistency.test.ts`.
- Build and type: `pnpm --filter web build`, `tsc` for the touched packages, lint including `lint:invariants` (backend) and `lint:a11y` (web) and `eslint . --max-warnings 0` (`packages/ui`), `pnpm --filter web run check:graphql-skew` with no added exception.
- CI e2e: filter, responsive-popups (updated), responsive-overflow (including `/en/settings/ai-filters` with the message), a11y (filter drawer, phone and desktop, both themes, plus the two new signed-in scans of AC 18) with an empty `a11y-baseline.json`.
- Browser proof: the Vercel preview of the `-preview` branch; the screenshot pair per width of AC 4 or the plain statement that they could not be taken.

## Pre-Coding Approval Gate

**Not delegated: only the owner answers this gate, and the answer is recorded here, with its source, before development.** A message from the root session, the decider or a peer session is not an approval (decisions file, 2026-12-24).

**History of this gate.** First asked on the story as created (2026-12-24). The owner's answer (popups of the root session `root C9 2026-12-25`, decisions file `s-C9.md`, "Owner answers at the gate"): "Approve" for the scope as shown (the filter drawer only), **together with a scope change that needs a revision first**. The revised story (this file, revision of 2026-12-24, relayed request `gate-11.28-1`) goes to the owner's gate **again before development**. The earlier "Approve" is therefore **not** an approval of this revised story, and no approval item below is ticked.

**Answers already given by the owner (recorded with their source; each is an answer to a question, not the approval of the story):**

- [x] **(a) Which AI entry points close.** ANSWERED (owner, 2026-12-24, decisions file "Owner answers at the gate"): the AI button of the filter drawer on all pages that draw it **and** the user-menu entry / Settings > AI filters page ("Termasuk menu/settings"). Treatment "Pesan, daftar tetap": the menu entry stays; the settings page shows the coming-soon message at the top; saved filters can still be seen and deleted; no way to create a new one; nothing on that page calls the AI. This **replaces** the slice prompt's recommendation that the settings page stays unchanged. Written into AC 7, 15, 16 to 18.

  | Place | File | Decided |
  | --- | --- | --- |
  | AI button in the filter drawer, home, feed, favorites | `FilterHub` via `EventDiscoveryPanel` | shows "coming soon" in a small popover |
  | Settings > AI filters page | `settings/ai-filters/ai-filters-content.tsx` | message at the top; list, delete and Undo stay; no create path |
  | User-menu entry "AI filters" | `profile-menu-entries.ts`, `AppShellWrapper.tsx` | stays, unchanged |
  | An AI filter already active in the URL or saved | summary row of `FilterHub`; settings list | unchanged (shown, usable, can be cleared or deleted) |
- [x] **(b) The message text.** ANSWERED, approved (owner, 2026-12-24): ID "Fitur filter AI akan segera hadir.", EN "AI filters are coming soon."; close label ID "Tutup", EN "Close". In AC 9 and 17 and the Dev Notes key table.
- [x] **(c) Decided at story creation, now confirmed.** ANSWERED, approved (owner, 2026-12-24): (1) the web hold constant is **kept and empty**, not removed; (2) the drawer message is a **small popover**; (3) the button keeps the name "Filter with AI" (and stays visible to the same users as today).
- [x] **(d) Analytics.** ANSWERED (owner, 2026-12-24): no analytics event.
- [x] **PRD.** ANSWERED, approved (owner, 2026-12-24): section 3.1 gets one sentence that the entry is paused (AC 13).

**Still to be answered by the owner on this revised story:**

- [x] **(e) My readings of the settings-page treatment, for the owner to confirm or correct** (each is a detail the owner's two words "Pesan, daftar tetap" do not spell out; each is easy to change in the code):
  1. **A saved filter can still be applied:** clicking a row keeps opening the home page with that stored filter (it only puts the stored expression in the URL and calls no AI). The alternative, a list that can only be viewed and deleted, would also fit the words. Recommended: keep it, because "nobody is stuck" and the filter summary and clear action on the home page keep working (AC 12).
  2. **The empty-state button "Try AI Filtering" is not shown** while the entry is closed (it sends a visitor to the AI button, which only says "coming soon"); the empty-state sentence stays. The button's code and its `ctaLabel` key stay for the follow-up.
  3. **The message is a static note under the page header**, in the list, empty and error states, with no close button; the drawer's popover has the close button.
  4. **The API is not changed:** `resolvePromptToEventFilter` and `saveAIEventFilter` stay callable by direct requests from a user with a session and a saved key. The web closes the entry; blocking the API would be a backend change for the follow-up, only if the owner wants it.

  State: APPROVED by the owner, 2026-12-24 (gate popup of the root session `root C9 2026-12-25`, answer "Approve", request `gate-11.28-1798122908121-2`; decisions file `s-C9.md`, "Gate approval of the revised story", readings (e)1 to (e)4 each confirmed).
- [x] Scope confirmation (the 18 acceptance criteria: the epic's three, the owner's "coming soon" addition for the drawer button and the settings page, and the two holds; one pull request; web plus the rename in `packages/shared-types`, `packages/domain` and the AI-prompt tests; no extraction prompt, schema or migration touched). State: APPROVED by the owner, 2026-12-24 (request `gate-11.28-1798122908121-2`).
- [x] Architecture and boundary confirmation (the web hold constant stays and is empty; a separate AI-prompt hold in `packages/shared-types`; the AI prompt byte-identical; the popover lives in `FilterHub`, no new component; one constant module read by the drawer hook and the settings page). State: APPROVED by the owner, 2026-12-24 (request `gate-11.28-1798122908121-2`).
- [x] Testing plan confirmation (the Verification Plan above, including the two new signed-in a11y scans and the one-constant test; fit evidence from the preview, or an honest "not possible in the cloud"). State: APPROVED by the owner, 2026-12-24 (request `gate-11.28-1798122908121-2`).
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite story (Gates 1 and 3 by the epic-11 sweep and the guard above, Gate 2 run inline, no gap; Story 11.27 is `done` and its `deploy-infrastructure` job on `master` was green, checked by the root on 2026-12-24).
- [x] Explicit human approval state: **APPROVED** by the owner on 2026-12-24 for the revised story (18 acceptance criteria, architecture, testing plan and the four readings of gate item (e)). It does not approve a merge.

## Testing Requirements

- [x] Ratchets: held-input ratchet (pin empty, all 13 and 25 offered, separation checks, negative controls); `build-filter-extraction-request.test.ts` (219, ceiling 345, no held value in instruction or schema); `event-category-definitions.ratchet.test.ts`; the domain transform test.
- [x] Byte-identical AI prompt: hashes before and after recorded in the Dev Agent Record.
- [x] Component tests: pick each new value in the home filter and in the correction form; the coming-soon message in `FilterHub`, `useAIFilter` and the three pages, with the mutation never called; an active AI filter still shows and clears.
- [x] Settings page tests (AC 18): the message in the list, empty and error states, no "Try AI Filtering" button, no AI request, delete and Undo and row click still work; the one-constant test (both entry points follow it); the menu-entry assertion.
- [x] Locale parity (`locales.test.ts` unmodified) and the generic register tests unmodified.
- [ ] E2E in CI (written, not run in the cloud; they run on the pull request): filter spec, responsive-popups (updated scenario), responsive-overflow (the settings route with the message), a11y including the two new signed-in scans (the settings page, the open drawer popover) in both themes, with empty `a11y-baseline.json`; `check:graphql-skew` without an added exception.
- [ ] Browser proof of the fit at 320, 768 and 1280 px from the Vercel preview: NOT done here (plain statement in Completion Notes; the owner takes the screenshots).

## Deliverables Checklist

- [x] Two named holds in `packages/shared-types`; web constant empty; AI readers moved; AI prompt byte-identical
- [x] The three values offered in every list and the correction form, with the pick tests
- [x] Ratchets and the three named tests changed, not weakened
- [x] "Coming soon" popover in `FilterHub`, props forwarded, the one constant module, EN and ID keys, tests, updated e2e scenario
- [x] Settings page: message note, empty-state button behind the constant, `MyAIFiltersPage.comingSoonMessage`, tests, the two new a11y e2e scans
- [x] Documents: `backend-database.md`, `frontend-ui.md`, PRD section 3.1 sentence, `epics.md` Sync 2026-12-24 (written at story creation, revised for the settings page)
- [x] Backlog: `CC-261221-kjd` promoted with this story key, follow-up child row `IDEA-261224-oac` (written at story creation, revised for the settings page)
- [ ] Fit evidence per width: not taken in the cloud, stated plainly in Completion Notes and asked of the owner
- [ ] Pull request (code) opened by the pipeline (not by this session); the owner merges. Dev Agent Record filled in (done).

## Out of Scope

- **Re-enabling the AI entry points (the drawer button and the settings page) and offering `ACTIVITY`, `PARENTING` and `NATURE_AND_ADVENTURE` to the AI prompt:** its own story after Story 11.29 has backfilled and the owner has checked the counts (backlog row `IDEA-261224-oac` of AC 14; it will own the one switch, restoring the settings page's call to action, re-measuring the enum count, 226 expected, and the type-boundary sentence).
- **Story 11.29** (the backfill of the type and categories of active events, slice L9): the next step after this story. This story does not depend on it and it does not depend on this one.
- The user-menu entry (stays as it is), `settings/ai-filters/page.tsx`, the AI overlay component, the backend resolvers `resolvePromptToEventFilter` and `saveAIEventFilter` (the API is not blocked; gate item (e) 4), and the saved-filters query and delete code: unchanged. The settings page changes only as AC 16 to 18 say.
- Category chip grouping for 25 categories (`IDEA-261221-sqm`); retiring the unused Postgres type (`IDEA-261221-4o1`); a wider taxonomy re-read (`IDEA-261221-85h`).
- The extraction prompt, fingerprints, schemas, migrations, `events.graphql` and generated files.
- The 40 px size of the sparkle trigger (observation only).
- Any real post, caption, URL, account or event name in a committed file or pull request text; any live call.

## Definition of Done

- [ ] All acceptance criteria satisfied except AC 4's screenshots (not possible in the cloud; requested from the owner, not claimed)
- [x] Required tests passing through the repo's check tooling and compared with `mailbox-runner/test-baseline.json`; `packages/domain` at 100%
- [x] Lint and type checks passing for the touched packages (including `lint:invariants` for the backend and `lint:a11y` for the web); `pnpm --filter web build` and `check:graphql-skew` pass
- [ ] `a11y-baseline.json` still empty (not edited; the two new e2e a11y scans run in CI); locale parity green (`locales.test.ts` passed unmodified)
- [x] `git diff --stat` against the baseline matches the File Change Plan (AC 15)
- [x] `origin/master` merged into the branch before every push; the code pull request is merged only by the owner; the story status moves only by the workflow tools and never to `done` (the batch stops at `review`)

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-24); Pre-Coding Approval Gate was pending then (the owner answered it later the same day). Ultimate context engine analysis completed - comprehensive developer guide created.
- [x] Revised 2026-12-24 after the owner's change request at the gate (`gate-11.28-1`): the settings page is in scope (AC 16 to 18), the texts and three design calls are approved. The Pre-Coding Approval Gate was asked again and **approved by the owner on 2026-12-24** (recorded in the gate section) before development.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation and development, 2026-12-24)

### Debug Log References

- AI prompt hashes (sha256, taken before the first edit and after Task 2): `buildFilterExtractionSystemInstruction()` `15cbeceaf45865e991326a9fccfb7341e06f3df3aad33d2fae47e11d6652b500` and `JSON.stringify(buildFilterExtractionResponseSchema())` `2877f691d0fce940c9ee78287d381e0066eba5487048504fa201ce84d6d1cf5f`: **identical** before and after. Enum count 219 unchanged (the test of AC 3 still passes).
- Search of offering lists re-run (Task 3.1) over `apps/web/src` and `packages/ui/src`: offering readers are `home-content.tsx` (2), `feed-content.tsx` (2), `favorites-content.tsx` (2), `account-content.tsx` (2), `correction-dialog.tsx` (2), all through `withoutHeldInputValues`; label-only `buildEnumLabels(Object.values(...))` in home, feed, favorites, account, archive, post-events. No hand-written literal list of the three values and no other hit; the generated GraphQL enums are not iterated in non-test source.
- `run-check.ts` lint: pass (8 of 8). build: pass (8 of 8, includes `pnpm --filter web build`). test: 10 of 13 tasks pass; the failed task is `infrastructure` (35 CDK stack tests), every one with `FetchError: request to https://registry.npmjs.org/sharp failed, reason: self-signed certificate in certificate chain` (the Lambda bundling step cannot download `sharp` through the sandbox proxy). `test-baseline.json` (recorded 2026-12-01) lists 4 backend failures and not these, so they are **not** in the baseline; they are an environment failure unrelated to this story (no infrastructure file touched; web, ui, domain, backend and shared-types all pass). Reported to the owner, not claimed green.
- `pnpm --filter web run check:graphql-skew`: passed, 0 accepted exceptions. `pnpm --filter web run lint:a11y`: passed. `sprint-status-comment-check.py`: clean.
- `responsive-overflow.spec.ts` for `/en/settings/ai-filters`: not run (no local Playwright in the cloud); it runs in CI. Which state it measures (saved list or empty state with the note) is decided by the seeded user's data and is to be read from the CI run.

- **Follow-up round (2026-12-24):** `run-check.ts` lint pass (8 of 8), build pass (8 of 8, includes `pnpm --filter web build`). The unfiltered test run hit the 1200 s limit inside `backend:test` (slow profile-scraper tests; no failure seen, no summary), so the tests were run scoped to the packages this round changed: `--filter web` and `--filter @festgrid/ui` pass (turbo reported them in 1 s, so a cache hit of identical inputs); no backend or domain file was touched in this round. The touched test files also ran directly with vitest (feed, ai-filter-entry, use-ai-filter, ratchet, settings axe in `apps/web`: 57 pass; `packages/ui` a11y and FilterHub: all pass).

### Completion Notes List

- **Two holds.** `packages/shared-types`: `HELD_INPUT_ENUM_VALUES` is now `[]` (kept, `withoutHeldInputValues` and its `keep` argument kept); new `AI_FILTER_HELD_ENUM_VALUES` and `withoutAIFilterHeldValues` hold the three values for the AI prompt. `build-filter-extraction-request.ts` and `transform-gemini-response-to-event-filter.ts` read the AI hold; the prompt and schema are byte-identical (hashes in Debug Log).
- **Web offering.** The three values are offered in every list (home, feed, favorites, account, correction dialog) with no code change in those files; the ratchet `held-input-enum-values.ratchet.test.ts` pins the constant empty, asserts all 13 types and 25 categories in order, and adds the separation checks with negative controls. Tests changed, not weakened: that ratchet, `build-filter-extraction-request.test.ts`, `event-category-definitions.ratchet.test.ts`, the domain transform test (title and comment only).
- **Pick tests.** `home-content.test.tsx` (offered; pick Activity, Parenting, Nature & Adventure reaches the query), `correction-dialog.held-input.test.tsx` (offered, no-op `keep`), `CorrectionForm.test.tsx` (picking each of the three reaches the submitted values; the dialog test mocks the form, so this covers the submit path).
- **Coming soon.** `FilterHub` gets one optional prop `aiComingSoon: { message, closeLabel }` (review round: it replaced two optional strings, and the `'Close'` fallback is gone); with it set the trigger is the Radix `Popover` trigger (a real enabled button, name unchanged) and the content is a small popover with the text and an `IconButton` close (`PopoverClose` is a new export of `core/ui/popover.tsx`). `useAIFilter` reads the new one-switch module `ai-filter-entry.ts` (`AI_FILTER_ENTRY_AVAILABLE: boolean = false`), passes the texts (new `FilterHub.aiComingSoonMessage` and `aiComingSoonClose` keys, EN and ID) and its `onAITriggerClick` returns early while closed; overlay, mutation, summary and clear are untouched. Home, feed and favorites forward the one prop. No analytics event (owner).
- **Settings page.** `ai-filters-content.tsx` shows a static `ComingSoonNote` (new `MyAIFiltersPage.comingSoonMessage`) under the header in the list, empty and error states, not while loading and not for a signed-out visitor; the "Try AI Filtering" button is behind the constant. Delete, Undo, row click and cache splice are untouched. The menu entry and `page.tsx` are not edited.
- **Tests added.** `FilterHub.test.tsx` (message on click, no `onAITriggerClick`, Escape and the close button return focus), `use-ai-filter.test.ts` (props, no open, zero mutation calls, summary and clear still returned), page tests in home, feed and favorites (message shown, no resolve request), `ai-filters-content.test.tsx` (note in list, empty and error states, no call to action, no AI request, loading and signed-out), `ai-filter-entry.test.tsx` (one constant drives both entry points, set to `true` and `false`), `profile-menu-entries.test.ts` (entry kept), axe on the open popover in `wcag-automated.test.tsx` (clean). E2E written, not run here: `responsive-popups.spec.ts` scenario updated (not deleted), two new signed-in scans in `a11y.spec.ts` (settings page and open popover, both themes); `a11y-baseline.json` not edited.
- **Verification commands run** (Verification Plan): lint, build and test through `run-check.ts` (results in Debug Log; the only failures are the sandbox-TLS `infrastructure` tests), `check:graphql-skew`, `lint:a11y`, `pnpm --filter web build` (inside the build task).
- **AC 4 NOT claimed.** The cloud sandbox runs no local Playwright, and no screenshot per width (320, 768, 1280 px) was taken from the Vercel preview: this session did not push the preview branch (the pipeline pushes). **Owner: please take the screenshot pair per width from the preview** (filter drawer category and type rows, grid-card category pill, event-page category tiles) with the three new labels; the criterion stays open until then.
- **Not done by choice, for the owner:** the API is not changed (`resolvePromptToEventFilter` and `saveAIEventFilter` stay callable directly; gate item (e)4). The sparkle trigger stays 40 px (observation). Next step: **Story 11.29 (slice L9, the backfill)**; re-enabling the AI button, the settings page and the three values in the AI prompt is the follow-up row `IDEA-261224-oac` (it exists in `backlog.yaml`, covers the settings page, and lists the steps).

### Review follow-up round (2026-12-24)

- **Other places of the same cause fixed:** the optional-pair pattern lived in `EventDiscoveryPanel.tsx`, `use-ai-filter.ts`, `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx` and four test files (all moved to the one `aiComingSoon` object); the missing failure message also applied to the AI-hold pin in `held-input-enum-values.ratchet.test.ts` (message added); `frontend-ui.md` named the two old props (reworded).
- **Tests that fail without the fix:** `ai-filter-entry.test.tsx` and `use-ai-filter.test.ts` (`toEqual` on the object), `FilterHub.test.tsx` (accessible description), the new keyboard, screen-reader and axe cases. The failure messages (patch 4) and the pick tests (patch 5) are tests themselves: a failure message cannot fail, and the feed pick test covers code that already worked, so it can only fail on a future regression (said plainly). Patch 6 and 7: no code, no test.
- Checks run after the round: see the Debug Log entry "Follow-up round".

### File List

- `packages/shared-types/src/index.ts`
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts`
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.test.ts`
- `apps/backend/src/lib/ai-gateway/event-category-definitions.ratchet.test.ts`
- `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts`
- `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.test.ts`
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts`
- `apps/web/src/features/events/correction-dialog.held-input.test.tsx`
- `apps/web/src/features/events/ai-filter-entry.ts` (new)
- `apps/web/src/features/events/ai-filter-entry.test.tsx` (new)
- `apps/web/src/features/events/use-ai-filter.ts`
- `apps/web/src/features/events/use-ai-filter.test.ts`
- `apps/web/src/app/[locale]/home-content.tsx`, `home-content.test.tsx`
- `apps/web/src/app/[locale]/feed/feed-content.tsx`, `feed-content.test.tsx`
- `apps/web/src/app/[locale]/favorites/favorites-content.tsx`, `favorites-content.test.tsx`
- `apps/web/src/app/[locale]/settings/ai-filters/ai-filters-content.tsx`, `ai-filters-content.test.tsx`
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/web/e2e/responsive-popups.spec.ts`, `apps/web/e2e/a11y.spec.ts`
- `packages/ui/src/features/events/FilterHub.tsx`, `FilterHub.test.tsx`, `EventDiscoveryPanel.tsx`, `CorrectionForm.test.tsx`
- `packages/ui/src/core/ui/popover.tsx` (new export `PopoverClose`)
- `packages/ui/src/core/app-shell/profile-menu-entries.test.ts`
- `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `apps/web/src/a11y/ai-filters-note-wcag-automated.test.tsx` (new)
- `_bmad-output/project-rules/backend-database.md`, `_bmad-output/project-rules/frontend-ui.md`
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (section 3.1, one sentence)
- `_bmad-output/implementation-artifacts/11-28-offer-the-activity-type-and-the-new-categories-in-the-web-filters-and-the-correction-form.md`, `_bmad-output/implementation-artifacts/sprint-status.yaml` (status only)
- Written at story creation and verified, not edited now: `_bmad-output/planning-artifacts/epics.md` (Sync 2026-12-24), `_bmad-output/implementation-artifacts/backlog.yaml` (`IDEA-261224-oac`, `CC-261221-kjd`)

## Change Log

- 2026-12-24: follow-up round after the code review (7 patch items, all ticked): one required `aiComingSoon` prop object, `aria-describedby` on the popover message, keyboard, screen-reader and settings-note a11y cases, failure messages on the two pinned holds, feed pick tests, `PopoverClose` in the File Change Plan, settings empty-state sentence checked (no change). Status `review`.
- 2026-12-24: story created (Light tier; epic scope plus the owner's "coming soon" addition recorded as Sync 2026-12-24).
- 2026-12-24: revised after the owner's change request at the gate (`gate-11.28-1`): the Settings > AI filters page shows the coming-soon message and loses its create path (AC 16 to 18, one constant for both entry points in AC 10); AC 7, 9, 12, 13, 14, 15 revised; the popover pattern, the texts, the empty web hold constant, the unchanged button name, no analytics and the PRD sentence recorded as approved; new gate item (e) lists four readings for the owner to confirm; approval state stays pending.
- [x] Implemented 2026-12-24 (dev): all tasks done; status `review`. Open items for the owner: AC 4 screenshots at 320, 768 and 1280 px from the Vercel preview; CI e2e (filter, responsive-popups, responsive-overflow, a11y) to run on the pull request.
- 2026-12-24: implemented (dev): the web hold lifted and split from the AI-prompt hold, the three values offered with pick tests, the drawer button and the settings page say "coming soon" behind one switch, documents updated; status `review`. AC 4 screenshots and CI e2e are open for the owner.
