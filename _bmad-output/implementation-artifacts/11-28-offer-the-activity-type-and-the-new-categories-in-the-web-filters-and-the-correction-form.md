---
baseline_commit: 51c88387188dee79c11181c0e7fcfbc04690a947
---

# Story 11.28: Offer the Activity type and the new categories in the web filters and the correction form

## Story Details

- Epic: 11
- Story ID: 11.28
- Status: ready-for-dev
- Process tier: **Light** (re-assessed at story creation, see "Process tier" in Dev Notes). The epic says Small (web only; no schema, no database); the owner's scope addition of 2026-12-24 adds a visible UI behaviour and a rename across `packages/shared-types`, `packages/domain` and the AI-prompt tests of `apps/backend`. No escalation trigger of proposal rule P1 applies: no database write, no GraphQL schema change, no auth.
- Where: cloud; slice C9. Branch `claude/s-C9-preview` (a story that changes what the web renders keeps a `-preview` branch, `CLAUDE.md` section 7). The owner approves and merges the code pull request; no agent merges it.
- Deploy order: web first and alone in effect. The API Lambda also redeploys, because the AI-prompt hold is renamed in `packages/shared-types`, but its prompt text, schema and behaviour are byte-identical (AC 2).

<!-- Backlog row: CC-261221-kjd (proposal, `promoted`; this story's key is appended to its `stories:`). Owner decisions of this batch: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C9.md` (read only). Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md`. -->

## Story

As a visitor,
I want to filter on Activity, Parenting and Nature & Adventure,
so that I can find those events directly.

## Acceptance Criteria

**(Lift the web hold; epic AC 1)**

1. The values `ACTIVITY`, `PARENTING` and `NATURE_AND_ADVENTURE` are offered by every list that offers `EventType` or `EventCategory` values as an input in `apps/web` and `packages/ui`, with their labels (EN "Activity", "Parenting", "Nature & Adventure"; ID "Aktivitas", "Parenting", "Alam & Petualangan", already in `apps/web/locales/*.json` since Story 11.27). **Design (decided at story creation; item (c) of the gate asks the owner to confirm):** `HELD_INPUT_ENUM_VALUES` in `packages/shared-types` stays as the one place the web's offering lists read through, **and is empty**; `withoutHeldInputValues` stays and every reader keeps calling it. With the constant empty the lists are all 13 types and all 25 categories, in declaration order. The correction dialog keeps its `keep` argument (a held value the event carries stays an option), which is now a no-op until a value is held again. The search for readers is re-run (see "Offering lists found at story creation" in Dev Notes) and any further hit is handled.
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
7. **The shared place.** One change in `FilterHub` (`packages/ui/src/features/events/FilterHub.tsx`) covers every page that draws the button: home, feed and favorites (the three consumers of `useAIFilter` and `EventDiscoveryPanel`). **Recommended and not yet approved (item (a) of the gate):** the settings page `settings/ai-filters/`, the user-menu entry "AI filters" (`AppShellWrapper.tsx`) and the saved-filter code do **not** change, so a user can still see and delete saved filters. The story is written on this recommendation.
8. **Pattern (decided at story creation; item (c) of the gate asks the owner to confirm).** The message is a small non-modal popover anchored to the button, built from the existing `Popover` primitive (`packages/ui/src/core/ui/popover.tsx`, already used by `WeekPicker` and `EventActionsMenu`), not `UpgradeCta` (a full-width labelled button with a badge and an interest event: it does not fit an icon button) and not a new overlay tier. It holds the message text and a visible close button (an `IconButton`, name from a new key, 44 px target). Accessibility, all verified by tests and by axe:
   - the trigger is a real focusable button, never `disabled` or `aria-disabled` (the `UpgradeCta` rule), and carries `aria-expanded` / `aria-haspopup` from the primitive;
   - the popover has the dialog role Radix gives it **and an accessible name** (use the existing "Filter with AI" label through `aria-label`, or a visible heading); focus moves into it on open and **returns to the button on close**; `Escape` closes it; the close button closes it by `Enter` and `Space`; clicking outside closes it;
   - it is readable in both themes with token colours only (`bg-popover`, `text-popover-foreground`, `border-ink`; the primitive already does this) and at 320 px it never exceeds the viewport (the primitive caps width and height);
   - the text is not conveyed by colour or icon alone, and nothing animates outside `motion-safe:`.
   If a popover cannot satisfy these (axe, the drawer's stacking, or the CI `filter drawer` a11y scenarios), the dev agent may fall back to an inline note directly under the button, a `role="status"` region that exists in the DOM before its text appears, with the same close button, and records why in the Dev Agent Record. That is the dev agent's call within this AC; the owner's behaviour (a message on click, closable by keyboard, axe clean) is what is fixed.
9. **Text, EN and ID, through next-intl** in the `FilterHub` namespace (full keys in Dev Notes): the message and the close label. Text proposed by the slice prompt and **not yet approved (item (b) of the gate):** ID "Fitur filter AI akan segera hadir.", EN "AI filters are coming soon." Locale parity: `apps/web/locales/locales.test.ts` passes unmodified. No hard-coded string in `packages/ui`: the texts arrive as props.
10. **Where the "coming soon" decision lives.** `useAIFilter` (`apps/web/src/features/events/use-ai-filter.ts`) decides, in one named constant (proposed `AI_FILTER_ENTRY_AVAILABLE = false`), whether the button opens the flow or shows the message. With it `false`, `filterHubProps` carries the message and close label and `onAITriggerClick` does not open anything; the overlay code, `resolvePromptToEventFilter`, `handleSave` and the overlay props stay in place and stay tested, so re-enabling is one constant plus the follow-up story's own checks. Home, feed and favorites pass the new props through to `EventDiscoveryPanel`; `EventDiscoveryPanel` and its types forward them to `FilterHub`. A page that forgot to pass them must fail a test (AC 11).
11. **(Tests for the addition; owner, 2026-12-24)**
    - `FilterHub.test.tsx`: with the coming-soon props, clicking the trigger shows the message, does **not** call `onAITriggerClick`, `Escape` closes it and returns focus to the trigger, the close button closes it; without the props the trigger still calls `onAITriggerClick` (the existing test stays, it covers the future re-enabled state).
    - `use-ai-filter.test.ts`: with the constant `false`, the hook's `filterHubProps` carry the message and close label (from the `FilterHub` namespace keys), and calling `onAITriggerClick` (if still exposed) leaves `overlayProps.isOpen` false and calls the mutation **zero** times (the mocked `graphqlClient.request`, as the file's other tests do). The existing tests that drive `overlayProps.onSubmit` directly stay: they cover the code that is kept.
    - One page-level test per consumer: `home-content.test.tsx`, `feed-content.test.tsx`, `favorites-content.test.tsx` click the AI button (they already find it by name) and assert the message appears and that no `ResolvePromptToEventFilter` request was sent. The existing `feed-content.test.tsx` and `favorites-content.test.tsx` assertions that only check the button exists stay.
    - `apps/web/e2e/responsive-popups.spec.ts`: the scenario "discovery: Filter with AI overlay" is **updated** (not deleted) to open the new message and check it at each width and closes by `Escape`; the other scenarios stay. `apps/web/e2e/a11y-baseline.json` stays empty; the a11y scenarios (filter drawer, phone and desktop, both themes) pass without a new baseline entry.
    - A test that a saved or URL-supplied AI filter still shows its summary and its clear action: `use-ai-filter.test.ts` already covers `aiFilterSummary` and `onAIClear`; one test confirms both are still returned with the constant `false`.
12. **An AI filter that is already active still works.** An `ai_filter` / `ai_expression` in the URL (or loaded) still renders its summary row in `FilterHub` and can still be cleared (and expanded when representable); the query still applies it. Only the **new entry through the button** is closed. Nothing else in `useAIFilter` changes.
13. **Documents (reviewed by hand, listed in the checklist):** `_bmad-output/project-rules/backend-database.md`, "Event categories" note: the sentence "The web does not offer the three new values as inputs until Story 11.28 (`HELD_INPUT_ENUM_VALUES`, ...)" becomes "built: the web offers them (Story 11.28); the AI-filter prompt still holds them out (`AI_FILTER_HELD_ENUM_VALUES`) until the Story 11.29 backfill and its own follow-up story". `_bmad-output/project-rules/frontend-ui.md`: one sentence in the FilterHub / discovery bullet that the AI button shows a coming-soon message until the follow-up story and where the switch is. The PRD, section 3.1 "FilterHub Entry Point" (line about the prompt entry point), gets one sentence marking the entry as paused (owner, 2026-12-24) with a pointer to this story; nothing else in the PRD changes. The epics.md Story 11.28 gets only a **Sync 2026-12-24** paragraph after the existing Sync 2026-12-23 (the acceptance criteria there are not edited). `design-artifacts/` is not changed (no visual pattern is added beyond an existing primitive).
14. **Follow-up row.** `backlog.yaml` gets one new `idea` row, child of `CC-261221-kjd`, for the story that re-enables the AI button and offers the three values in the AI prompt (after Story 11.29's backfill has run on production data and the owner has checked the counts). No such row exists today (searched at story creation): it is `IDEA-261224-oac`, written at story creation. The steps it names, for whoever builds it: switch `AI_FILTER_ENTRY_AVAILABLE` in `use-ai-filter.ts`; empty `AI_FILTER_HELD_ENUM_VALUES` in `packages/shared-types`; re-measure the filter schema enum count (226 expected, ceiling 345 never raised) and update the tests that pin 219; update or remove the coming-soon tests and the e2e scenario; decide whether the button's name and a click event change. The final report says Story 11.29 (slice L9, the backfill) is the next step.
15. **Out-of-scope files stay untouched** (`git diff --stat` against the baseline is reviewed against the File Change Plan): any migration or schema, `events.graphql`, generated files, the extraction prompt and its fingerprints, `build-gemini-request.ts`, `production-extraction-variant.ts`, `render-event-category-glossary.ts` (its `exclude` parameter already exists), `eventTypeEnum`, `docs/infrastructure/`, `architecture-diagram.md` (CLAUDE.md section 4 is not triggered: nothing is added or removed), the settings page for saved AI filters, the user menu, `AIFilterOverlay.tsx`, category grouping.

## Tasks / Subtasks

- [ ] Task 1: Split the two holds in `packages/shared-types` (AC: 1, 2, 3)
  - [ ] 1.1 Before editing, record in the Dev Agent Record the sha256 of `buildFilterExtractionSystemInstruction()` and of `JSON.stringify(buildFilterExtractionResponseSchema())` (a one-off script or a temporary test, not committed).
  - [ ] 1.2 `packages/shared-types/src/index.ts`: add `AI_FILTER_HELD_ENUM_VALUES` (the three values) and `withoutAIFilterHeldValues`; set `HELD_INPUT_ENUM_VALUES` to `[]` and rewrite its comment (the web hold is lifted by this story; the constant stays as the one place for a future deploy-order hold; the AI hold is the other constant). Relative imports stay extensionless (ratchet Check E).
- [ ] Task 2: Move the AI readers to the AI hold (AC: 2, 3)
  - [ ] 2.1 `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts`: the four reads (types line, `types` schema enum, glossary, boundary sentence gate) read the AI constant; no other edit.
  - [ ] 2.2 `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts`: the two filters read `withoutAIFilterHeldValues`; update its test title and comment; coverage stays 100%.
  - [ ] 2.3 The two backend tests of AC 3; re-run the hash check of 1.1 and record "identical".
- [ ] Task 3: Lift the web hold and update its tests (AC: 1, 3, 5)
  - [ ] 3.1 Re-run the search (`Object.values(EventType)`, `Object.values(EventCategory)`, the generated GraphQL enums of the same names, and any hand-written list of values) over `apps/web/src` and `packages/ui/src`; record the hits in the Dev Agent Record. Expected readers: `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `correction-dialog.tsx`; label-only uses stay `buildEnumLabels(...)`.
  - [ ] 3.2 Rewrite `held-input-enum-values.ratchet.test.ts` as AC 3 says (pin empty, all values offered, separation checks, negative controls).
  - [ ] 3.3 Update `home-content.test.tsx` "held input values" into "offers Activity, Parenting and Nature & Adventure" with the pick tests of AC 5; update `correction-dialog.held-input.test.tsx` into a test that all three are offered and each can be picked (rename the file if its name misleads; keep the held-value-carried case as the no-op `keep` check).
  - [ ] 3.4 Add the pick test for one other list that has its own copy of the list code (feed or favorites or account) if the home test does not already cover the shared helper.
- [ ] Task 4: The "coming soon" message (AC: 6, 7, 8, 9, 10, 12)
  - [ ] 4.1 `packages/ui/src/features/events/FilterHub.tsx` (and `EventDiscoveryPanel.tsx` / `EventDiscoveryPanel.types.ts` for the forwarded props): wrap the AI trigger in the `Popover` when the coming-soon props are present; otherwise the trigger calls `onAITriggerClick` as today. Props only, no strings in `packages/ui`.
  - [ ] 4.2 `apps/web/locales/en.json` and `id.json`: the two keys of Dev Notes; locale parity test unmodified.
  - [ ] 4.3 `apps/web/src/features/events/use-ai-filter.ts`: the named constant; with it `false`, `filterHubProps` carries the message and close label, `onAITriggerClick` opens nothing; the open path and the overlay stay.
  - [ ] 4.4 `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`: pass the new props through (two lines each). Do not touch `settings/ai-filters/` or `AppShellWrapper.tsx`.
- [ ] Task 5: Tests of the addition (AC: 11, 12)
  - [ ] 5.1 `FilterHub.test.tsx`, `use-ai-filter.test.ts`, the three page tests, `responsive-popups.spec.ts` as AC 11 says; run axe on the popover state in `packages/ui/src/a11y/` (the existing automated and keyboard files list the overlay; add the new state beside them) if the file's pattern allows.
- [ ] Task 6: Documents (AC: 13, 14)
  - [ ] 6.1 `backend-database.md`, `frontend-ui.md`, PRD section 3.1, `epics.md` Sync 2026-12-24 paragraph (already written at story creation; verify it is there), the backlog follow-up row (written at story creation; verify).
- [ ] Task 7: Fit evidence (AC: 4)
  - [ ] 7.1 Push once to `claude/s-C9-preview` after merging `origin/master` (one deployment); read the preview URL from the Vercel status of the pushed commit; take (or ask the owner to take) the screenshot pair per width, or say plainly in Completion Notes that it was not possible; list the category and type accordion rows, the grid-card category pill and the event-page category tiles.
- [ ] Task 8: Verification (AC: all)
  - [ ] 8.1 `scripts/cloud-db-setup.sh` first, then `run-check.ts` / `run-act-with-checks.ts` for lint, types and tests of `packages/shared-types`, `packages/domain` (rebuild its `dist` before backend tests), `apps/backend`, `packages/ui`, `apps/web`; compare with `mailbox-runner/test-baseline.json`; `pnpm --filter web build`; `pnpm --filter web run check:graphql-skew`; `lint:a11y`.
  - [ ] 8.2 `git diff --stat` against `baseline_commit` reviewed against AC 15. One re-run of the failed job is allowed if the "filter drawer (phone, dark)" a11y chip-hover flake is the only failure; record it; no test, tolerance or baseline is changed for it.

## Dev Notes

### Process tier

Re-assessed at story creation (decisions file: "records why"). The epic tier is Small. The three-tier table of the reslice proposal (section 3.2) puts display-only work on data already exposed in Light and escalates to Full for a database write, a GraphQL schema change or auth; none applies. The owner's scope addition is a new visible control state plus a rename across three packages, which is more than a Small fix and less than Full, so the story is recorded as **Light**: one review round, and the pipeline's checks run as for any story. The tier changes nothing about the gate: the Pre-Coding Approval Gate is the owner's (decisions file).

### Architecture and technical constraints

- **State categories (project rule).** The filter selection is **URL state (nuqs)**, already (`types`, `categories`, `q`, `ai_filter`, `ai_caveats`, `ai_expression` in `useAIFilter`). The "coming soon" open/closed flag is **local component state** (a Radix `Popover` open state inside `FilterHub`), not URL, not server, not global: nothing to share, nothing to restore on reload. **Server state (React Query):** none changes; the AI mutation is simply never called while the entry is closed. **Client global state (zustand):** none.
- **Loader category.** No asynchronous process is added. The AI resolve mutation (a Blocking loader flow in `AIFilterOverlay`) is not reachable from the button while the entry is closed; nothing else loads.
- **Analytics (AD-5).** No event is added. The owner asked for a message, not for interest tracking; `UpgradeCta`'s `onShown` / `onClick` pattern is not copied. If the owner wants to count clicks to decide when to re-enable, that is one PostHog event added by the follow-up (gate item (d) asks).
- **i18n (AD-6).** Keys to add, in both `apps/web/locales/en.json` and `id.json`, inside the existing `FilterHub` object (after `aiTriggerTooltip`):

  | Key | EN | ID |
  | --- | --- | --- |
  | `FilterHub.aiComingSoonMessage` | AI filters are coming soon. | Fitur filter AI akan segera hadir. |
  | `FilterHub.aiComingSoonClose` | Close | Tutup |

  The keys carry the proposed texts, which wait for gate item (b). The existing `FilterHub.aiOverlay*` keys stay: the overlay is kept for the follow-up. Story 11.33 (slice C11 part B) also edits both message files and `apps/web/src/generated/graphql.ts` and may run in parallel: on a message-file conflict **keep both sides' keys and keep locale parity**.
- **Packages (strict rules).** The reusable UI part (the coming-soon popover state of the trigger) is **in `packages/ui`**, inside `FilterHub`, because `FilterHub` is the one shared place that draws the button; no new component file is needed (one use). The decision which state the button is in, and the translated strings, stay in `apps/web` (`useAIFilter`, `next-intl`). The reusable mechanism for the type and category offering (`HELD_INPUT_ENUM_VALUES`, `withoutHeldInputValues`, and the AI twin) stays in `packages/shared-types`, as Story 11.27 placed it: both are pure data and a pure filter, with no React, no DB, no Node-only import, and the backend, domain and web already import `@festgrid/shared-types`. `packages/domain` keeps no React; its only change is the import name of one filter. No `zod` / `ajv` / Firebase / state-library crosses a package boundary; the backend gets no web import.
- **GraphQL / backend.** No resolver, query, mutation, schema or generated file changes (AD-1/AD-2 not touched; Gate 1 has nothing to evaluate). The web's `types` and `categories` filter variables already carry the generated enums, which contain the three values (`apps/web/src/generated/graphql.ts`, Story 11.27); the web lists come from `@festgrid/shared-types` and hold the same strings.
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
- **`responsive-popups.spec.ts`:** the scenario "discovery: Filter with AI overlay" clicks "Filter with AI" as a signed-in user and expects a `[role="dialog"]`.

### Architecture & UX Gate Findings

Epic 11's readiness report (`epic-readiness/epic-11-readiness.md`, `swept: true`, 2026-11-27) covers stories 11.1 to 11.22 and predates this story. Guard applied: does this story's scope contain anything the sweep did not anticipate? It adds **no** external service, data entity, queue, Lambda or infrastructure dependency, so Gate 1 and Gate 3 were **not re-run**. Gate 2 was run **inline** in this session (the harness does not spawn subagents unless the owner asks, the precedent of Story 11.27) from the loaded evidence (`DESIGN.md` in full, `EXPERIENCE.md` Accessibility Floor and the notification-toast rules, `FilterHub.tsx`, `UpgradeCta`, the `Popover` primitive), with Freya's lens.

- **Gate 1 (architecture and infrastructure): no gap found.** No resolver, query, mutation or API surface is added; the web calls no database, domain-only or external service; no secret or business rule enters the frontend; no infrastructure. The AI mutation is made unreachable from the button, not removed.
- **Gate 2 (UI complexity and reusability): no gap found.** The "coming soon" state is one use of one control, built from the existing `Popover` and `IconButton`; no reusable component, hook or variant is created, so there is nothing to split. If a second place ever needs a coming-soon note, extract it then. Two observations for the owner, not scope: (1) the sparkle trigger is 40 px (`w-10 h-10`), below the 44 px touch-target standard, as it was before this story (the CI target-size check passes today; not changed here); (2) the button keeps the name "Filter with AI" while it explains that it is not available yet. That keeps tests and screen-reader names stable, but a visitor hears "Filter with AI" and then "AI filters are coming soon." If the owner prefers the name to say it too, that is a copy change in the follow-up.
- **Gate 3 (foundational and cross-cutting): no gap found.** i18n, the message-file parity ratchet, the overlay layering tokens (`OVERLAY_MODAL_Z`) and the a11y harness exist. The mechanism "hold a value out of one consumer" exists in `packages/shared-types` and this story only splits it into two named holds. The follow-up (re-enable the button and the AI-prompt values) is **not** a prerequisite of this story; it is recorded as a backlog row (AC 14), and no `epics.md` prerequisite story or `sprint-status.yaml` key is added.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch found; no changes required.** `EventType` and `EventCategory` carry the three values in `packages/shared-types` (declaration order is facet order), in `apps/backend/src/schema/events.graphql`, in both generated files (`apps/web/src/generated/graphql.ts` lines ~395 to 397 and ~476, Story 11.27) and in both locale files (`EventType.ACTIVITY`, `EventCategory.PARENTING`, `EventCategory.NATURE_AND_ADVENTURE`, EN and ID). `events.types` and `events.categories` are `text[]`, so there is no database type to migrate. The web offering lists compare by string value, so the shared-types enum and the generated GraphQL enum agree. The only type-level change is two new exports in `packages/shared-types` (`AI_FILTER_HELD_ENUM_VALUES: readonly string[]`, `withoutAIFilterHeldValues<T extends string>(values: readonly T[]): T[]`) and `HELD_INPUT_ENUM_VALUES` becoming an empty `readonly string[]`, so every existing call (including the `keep` argument) type-checks unchanged.
- **No migration** (AD-3 not triggered: no schema change, no `drizzle-kit` file); the new `FilterHub.aiComingSoon*` props are optional strings and a boolean-free design, so older callers compile unchanged.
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

Owner's words in chat, 2026-12-24: "tunda dulu filter AI. atau untuk saat ini, tombol itu jika di klik menampilkan fitur akan datang". The owner then chose the option "Tombol AI jadi 'segera hadir'" (the AI button says "coming soon"). Consequence recorded: acceptance criteria 6 to 12 above are an owner scope addition, not criteria of `epics.md`; the AI-prompt hold stays (owner, 2026-12-23, confirmed 2026-12-24); re-enabling the button and offering the three values to the AI prompt is a separate story after Story 11.29 (AC 14).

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

Create: none required (the `FilterHub` change needs no new component file; new tests are added inside existing test files, and the dev agent may add `correction-dialog.*.test.tsx` renames as Task 3.3 allows).

Modify:
- `packages/shared-types/src/index.ts` (AI hold exports; web constant emptied; comments)
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` (rename of four reads only)
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.test.ts`, `apps/backend/src/lib/ai-gateway/event-category-definitions.ratchet.test.ts` (rename, comments)
- `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts` and its test (rename, title, comment)
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts` (pin empty, all offered, separation checks)
- `apps/web/src/app/[locale]/home-content.test.tsx`, `apps/web/src/features/events/correction-dialog.held-input.test.tsx` (flipped to the new truth, pick tests); `feed-content.test.tsx`, `favorites-content.test.tsx` (message test)
- `packages/ui/src/features/events/FilterHub.tsx`, `FilterHub.test.tsx`, `EventDiscoveryPanel.tsx`, `EventDiscoveryPanel.types.ts` (coming-soon state and props); the a11y test files of `packages/ui/src/a11y/` if the state is added there
- `apps/web/src/features/events/use-ai-filter.ts` and `use-ai-filter.test.ts`
- `apps/web/src/app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx` (two pass-through props each)
- `apps/web/locales/en.json`, `apps/web/locales/id.json` (two keys)
- `apps/web/e2e/responsive-popups.spec.ts` (the AI scenario updated)
- documents: `_bmad-output/project-rules/backend-database.md`, `_bmad-output/project-rules/frontend-ui.md`, `prd.md` section 3.1 (one sentence)
- at story creation: `epics.md` (Sync 2026-12-24 paragraph), `backlog.yaml` (promotion of `CC-261221-kjd`, one new child row), `sprint-status.yaml` (status moves by the workflow tool only)

Do not touch: see AC 15.

### Rule Mapping

- AD-44 (closed taxonomy; Rule 9 grouping not changed) -> AC 1, 4, 15
- AD-6 i18n (next-intl keys, EN and ID, parity ratchet) -> AC 9, Dev Notes key table
- AD-5 analytics -> no event added (Dev Notes; gate item (d))
- Package rules (reusable UI in `packages/ui`; shared data in `packages/shared-types`; no React in domain; no state library or schema validator across packages) -> Dev Notes "Packages", AC 8, 10
- Accessibility floor (WCAG 2.2 AA, focus return, `Escape`, 44 px close target, axe zero, `a11y-baseline.json` empty) -> AC 8, 11
- State categories (URL state for filters, local state for the popover) -> Dev Notes
- Owner standing rules (no production database, no AWS, no Gemini run, public repo with fictional fixtures only, stage named files only, merge `origin/master` before every push, never merge by hand, never `done`) -> Testing standards, Task 7 and 8

### Verification Plan

- Unit and component: `packages/domain` (100%), `packages/shared-types` type check, backend prompt-builder and ratchet tests, `FilterHub.test.tsx`, `use-ai-filter.test.ts`, the three page tests, the correction dialog test, the held-input ratchet with its negative controls.
- Generic tests run unmodified: `locales.test.ts`, `schema-consistency.test.ts`, `codegen-consistency.test.ts`.
- Build and type: `pnpm --filter web build`, `tsc` for the touched packages, lint including `lint:invariants` (backend) and `lint:a11y` (web) and `eslint . --max-warnings 0` (`packages/ui`), `pnpm --filter web run check:graphql-skew` with no added exception.
- CI e2e: filter, responsive-popups (updated), responsive-overflow, a11y (filter drawer, phone and desktop, both themes) with an empty `a11y-baseline.json`.
- Browser proof: the Vercel preview of the `-preview` branch; the screenshot pair per width of AC 4 or the plain statement that they could not be taken.

## Pre-Coding Approval Gate

**Not delegated: only the owner answers this gate, and the answer is recorded here, with its source, before development.** A message from the root session, the decider or a peer session is not an approval (decisions file, 2026-12-24).

- [ ] Scope confirmation (the 15 acceptance criteria: the epic's three plus the owner's "coming soon" addition; one pull request; web plus the rename in `packages/shared-types`, `packages/domain` and the AI-prompt tests; no extraction prompt, schema or migration touched). State: PENDING APPROVAL
- [ ] Architecture and boundary confirmation (the web hold constant stays and is empty; a separate AI-prompt hold in `packages/shared-types`; the AI prompt byte-identical; the popover lives in `FilterHub`, no new component). State: PENDING APPROVAL
- [ ] Testing plan confirmation (the Verification Plan above; fit evidence from the preview, or an honest "not possible in the cloud"). State: PENDING APPROVAL
- [ ] **(a) Open question of the decisions file: which AI buttons close.** Table to show the owner:

  | Place | File | Recommended (not approved) |
  | --- | --- | --- |
  | AI button in the filter drawer, all pages that draw it (home, feed, favorites) | `FilterHub` via `EventDiscoveryPanel` | shows "coming soon" |
  | Settings, AI filters page (list and delete saved filters) | `apps/web/src/app/[locale]/settings/ai-filters/` | unchanged |
  | User-menu entry "AI filters" | `AppShellWrapper.tsx` | unchanged |
  | An AI filter already active in the URL or saved | summary row of `FilterHub` | unchanged (shown, can be cleared) |

  Approve the recommendation? State: PENDING (owner)
- [ ] **(b) Open question of the decisions file: the message text.** EN "AI filters are coming soon." and ID "Fitur filter AI akan segera hadir." (close label EN "Close", ID "Tutup"). Approve these texts or give others? State: PENDING (owner)
- [ ] **(c) Decided at story creation, owner to confirm (each is reversible in the code):** (1) the web hold constant is **kept, empty**, with the ratchet pinning it empty, rather than removed with its readers (reason: the same deploy-order skew recurs with every future enum value, and the ratchet then keeps a meaning; cost: eight call sites call a filter that returns its input); (2) the message is a **small popover** from the existing `Popover` primitive, with an inline `role="status"` note as the fallback if axe or the drawer layering fails, rather than `UpgradeCta` or a toast (reason: a toast needs timing rules, `UpgradeCta` is a labelled full-width button; the popover gives focus return and `Escape` for free); (3) the button keeps its accessible name "Filter with AI" and is shown only to users who already see it today (a saved API key). State: PENDING (owner)
- [ ] **(d) Optional, default no:** count clicks on the coming-soon button with one PostHog event (for example to decide when to re-enable)? Default: no analytics in this story. State: PENDING (owner; silence means no)
- [ ] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite story (Gates 1 and 3 by the epic-11 sweep and the guard above, Gate 2 run inline, no gap; Story 11.27 is `done` and its `deploy-infrastructure` job on `master` was green, checked by the root on 2026-12-24).
- [ ] Explicit human approval state: **PENDING APPROVAL** (owner)

## Testing Requirements

- [ ] Ratchets: held-input ratchet (pin empty, all 13 and 25 offered, separation checks, negative controls); `build-filter-extraction-request.test.ts` (219, ceiling 345, no held value in instruction or schema); `event-category-definitions.ratchet.test.ts`; the domain transform test.
- [ ] Byte-identical AI prompt: hashes before and after recorded in the Dev Agent Record.
- [ ] Component tests: pick each new value in the home filter and in the correction form; the coming-soon message in `FilterHub`, `useAIFilter` and the three pages, with the mutation never called; an active AI filter still shows and clears.
- [ ] Locale parity (`locales.test.ts` unmodified) and the generic register tests unmodified.
- [ ] E2E in CI: filter spec, responsive-popups (updated scenario), responsive-overflow, a11y with empty `a11y-baseline.json`; `check:graphql-skew` without an added exception.
- [ ] Browser proof of the fit at 320, 768 and 1280 px from the Vercel preview (or the plain statement).

## Deliverables Checklist

- [ ] Two named holds in `packages/shared-types`; web constant empty; AI readers moved; AI prompt byte-identical
- [ ] The three values offered in every list and the correction form, with the pick tests
- [ ] Ratchets and the three named tests changed, not weakened
- [ ] "Coming soon" popover in `FilterHub`, props forwarded, `useAIFilter` constant, EN and ID keys, tests, updated e2e scenario
- [ ] Documents: `backend-database.md`, `frontend-ui.md`, PRD section 3.1 sentence, `epics.md` Sync 2026-12-24 (done at story creation)
- [ ] Backlog: `CC-261221-kjd` promoted with this story key, follow-up child row added (done at story creation)
- [ ] Fit evidence per width, or the plain statement
- [ ] Pull request (code) opened by the pipeline; the owner merges; Dev Agent Record filled in

## Out of Scope

- **Re-enabling the AI button and offering `ACTIVITY`, `PARENTING` and `NATURE_AND_ADVENTURE` to the AI prompt:** its own story after Story 11.29 has backfilled and the owner has checked the counts (backlog row of AC 14; it will own re-measuring the enum count, 226 expected, and the type-boundary sentence).
- **Story 11.29** (the backfill of the type and categories of active events, slice L9): the next step after this story. This story does not depend on it and it does not depend on this one.
- The settings page for saved AI filters, the user-menu entry, the AI overlay component, `resolvePromptToEventFilter` and the backend resolver: unchanged (subject to gate item (a)).
- Category chip grouping for 25 categories (`IDEA-261221-sqm`); retiring the unused Postgres type (`IDEA-261221-4o1`); a wider taxonomy re-read (`IDEA-261221-85h`).
- The extraction prompt, fingerprints, schemas, migrations, `events.graphql` and generated files.
- The 40 px size of the sparkle trigger (observation only).
- Any real post, caption, URL, account or event name in a committed file or pull request text; any live call.

## Definition of Done

- [ ] All acceptance criteria satisfied (AC 4's screenshots from the preview, or stated as not possible and requested from the owner; never claimed without them)
- [ ] Required tests passing through the repo's check tooling and compared with `mailbox-runner/test-baseline.json`; `packages/domain` at 100%
- [ ] Lint and type checks passing for the touched packages (including `lint:invariants` for the backend and `lint:a11y` for the web); `pnpm --filter web build` and `check:graphql-skew` pass
- [ ] `a11y-baseline.json` still empty; locale parity green
- [ ] `git diff --stat` against the baseline matches the File Change Plan (AC 15)
- [ ] `origin/master` merged into the branch before every push; the code pull request is merged only by the owner; the story status moves only by the workflow tools and never to `done` (the batch stops at `review`)

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-24); Pre-Coding Approval Gate pending (the owner answers it themselves). Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation, 2026-12-24)

### Debug Log References

### Completion Notes List

### File List

## Change Log

- 2026-12-24: story created (Light tier; epic scope plus the owner's "coming soon" addition recorded as Sync 2026-12-24).
