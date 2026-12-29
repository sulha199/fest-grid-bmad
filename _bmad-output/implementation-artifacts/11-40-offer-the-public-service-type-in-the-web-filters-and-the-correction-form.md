---
baseline_commit: 91b2b97dde5fd48247fca9432ae1e4cb80e45068
---

# Story 11.40: Offer the Public Service type in the web filters and the correction form

## Story Details

- Epic: 11
- Story ID: 11.40
- Status: ready-for-dev
- Process tier: **Small** (epic tier, confirmed at story creation: web only, no schema, no database, no GraphQL change, no auth; the only code edit is one constant, the rest is tests, comments and documents).
- Where: local, slice L15, the last story of the slice. Branch `claude/p-11-40`. **No Vercel preview** (no list changes shape: the type chip list gains one chip in a list that already wraps; `epics.md` Story 11.40 "Where"; `CLAUDE.md` section 7). The owner merges the code pull request; no agent merges it and nothing here moves to `done`.
- Deploy order: web only, and **after** Story 11.39 is deployed. Story 11.39 (pull request #537, merged 2026-12-29, `done` in `sprint-status.yaml`) deployed the API that serializes `PUBLIC_SERVICE`; the owner's decisions file for this batch records "Story 11.39 is merged and deployed". The dev agent reads the `deploy-infrastructure` job of that merge on `master` before opening the code pull request, and stops and asks if it is not green.

<!-- Backlog row: CC-261225-sda (proposal, already `promoted`; this story's key is appended to its `stories:`; no child row is left uncovered, `IDEA-261225-kv9` is already its child). Owner decisions of this batch: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-40.md` (read only). Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-25-public-service-event-type.md`. -->

## Story

As a visitor,
I want to filter on Public Service,
so that I can find notices directly.

## Acceptance Criteria

The epic's three criteria (`epics.md`, Story 11.40) are the contract and are not changed; they are criteria 1, 5 and 6 below. The others make them testable.

**(Lift the web hold; epic AC 1)**

1. `HELD_INPUT_ENUM_VALUES` in `packages/shared-types/src/index.ts` is **empty again** (`[]`), as after Story 11.28. The constant, `withoutHeldInputValues` and its `keep` argument **stay**: they are the one place the web's offering lists read through, for the next value that needs a deploy-order hold (owner-approved design of Story 11.28). With it empty every list below offers all **14** `EventType` values and all 25 `EventCategory` values, in declaration order, and `PUBLIC_SERVICE` sits second to last, before `OTHER`. The lists are, all through `withoutHeldInputValues`, with no code change in any of them:
   - the type filter chips of the home page (`home-content.tsx`), the feed (`feed/feed-content.tsx`), the favorites page (`favorites/favorites-content.tsx`) and the account page (`[platformSlug]/[username]/account-content.tsx`);
   - the correction dialog (`apps/web/src/features/events/correction-dialog.tsx`, `typeOptions` with the event's own types as `keep`, now a no-op for this value) and, through its `typeOptions` prop, `CorrectionForm` in `packages/ui`;
   - **one more reader the epic does not list:** the Scout filter editor (`apps/web/src/features/scout/ScoutFilterEditorConnected.tsx`, `typeOptions` through `withoutHeldInputValues(Object.values(EventType), baseline.types)`). It reads the same constant, so it offers the type too without any code change. The API accepts it: `scout.graphql` types the field with the same `EventType` enum that Story 11.39 extended. A test pins it (criterion 4).
   - **The archive page (`archive/archive-content.tsx`) named in the epic has no type offering list:** it builds only labels (`buildEnumLabels(Object.values(EventType), tType)`), as does `history-content.tsx` and `post-events-content.tsx`. Nothing is added there. The dev agent re-runs the search (see "Offering lists found at story creation") and records the result; a list found later that bypasses the constant is handled, not skipped.
2. **The AI-filter prompt keeps holding the value** (re-enabled with `IDEA-261224-oac`): `AI_FILTER_HELD_ENUM_VALUES` is **not edited** and still holds `ACTIVITY`, `PUBLIC_SERVICE`, `PARENTING`, `NATURE_AND_ADVENTURE`; `withoutAIFilterHeldValues` and every reader of it (`build-filter-extraction-request.ts`, the filter transform in `packages/domain`) are untouched; `build-filter-extraction-request.test.ts` passes **unmodified**, its enum ceiling unchanged (never raised). The dev agent records a sha256 of `buildFilterExtractionSystemInstruction()` and of `JSON.stringify(buildFilterExtractionResponseSchema())` before the first edit and again after (one-off script, not committed), "identical" in the Dev Agent Record, as Story 11.28 did.
3. **Labels and text.** `EventType.PUBLIC_SERVICE` is already in `apps/web/locales/en.json` ("Public Service") and `id.json` ("Layanan Publik") since Story 11.39. **No key is added or changed**; `apps/web/locales/locales.test.ts` passes unmodified. The labels were never held (display shows them already).

**(Tests that pin every list; epic AC 1 "a test pins every list")**

4. Tests, changed not weakened:
   - `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts` keeps its source scan (every `Object.values(EventType|EventCategory)` is a `buildEnumLabels(` or `withoutHeldInputValues(` argument, with its negative controls and the non-vacuity guards), its two-holds separation check and the AI-hold pin. The test "the web holds exactly PUBLIC_SERVICE until Story 11.40 lifts it" becomes "the web holds nothing" (`HELD_INPUT_ENUM_VALUES` is `[]`, with a message that putting a value back is a deploy-order decision for the owner, not an edit to make a test pass). The offering assertions become: `withoutHeldInputValues(types)` equals all 14 values in order; `withoutHeldInputValues(categories)` all 25; a `keep` argument adds nothing; `PUBLIC_SERVICE` is second to last and `OTHER` last.
   - **One pick test per list that has its own list code:** the home type accordion (`home-content.test.tsx`: the test "does not offer Public Service as a type while the web hold is on" becomes "offers Public Service" plus "picking Public Service reaches the query as `PUBLIC_SERVICE`", the pattern of the Story 11.28 pick tests), the feed and the favorites tests (the two "does not offer Public Service" tests become offered-and-pick tests), the account page (`account-content.test.tsx`, a new offered-and-pick test), the correction dialog (`correction-dialog.held-input.test.tsx`: offered for an event that does not carry it, 14 options, each value once also when the event already carries it), `CorrectionForm.test.tsx` (picking `PUBLIC_SERVICE` reaches the submitted `types`, the way the existing `ACTIVITY` test at line ~302 does) and the Scout editor (`ScoutFilterEditorConnected.test.tsx`: the type group offers "Public Service"; picking it puts `PUBLIC_SERVICE` in the saved parts).
   - The tests use fictional events only (the repository is public).
   - The other generic tests pass unmodified: `locales.test.ts`, `schema-consistency.test.ts`, `codegen-consistency.test.ts`; `pnpm --filter web run check:graphql-skew` passes with **no added exception** (no `.graphql` document changes).

**(Fit; epic AC 2)**

5. The type chip list with the 14th chip fits at **320, 768 and 1280 px**: the Type accordion of the filter drawer (home, feed, favorites, account) opened, and the correction dialog's type list, in English and Indonesian. The chips wrap; no overflow, no overlap, no clipped control, the accordion's preview chip (the chosen labels joined by ", ") ellipsizes as it does today. "Layanan Publik" (14 characters) is shorter than the longest existing Indonesian type label "Penggalangan Dana" (17), and "Public Service" (14) is longer than every other English type label, so the English row is the one to look at; no new fit risk is expected, but it is **checked, not assumed**. **Evidence (owner decision for this batch):** a screenshot per width from the **local web app**, or the story records honestly why it was not possible (as Story 11.28 did; the local database and tooling have failed before, see Dev Notes "Local run"). The criterion is never claimed met without the screenshots or that statement.

**(Not hidden, not ranked differently; epic AC 3)**

6. A `PUBLIC_SERVICE` event is displayed **mixed** with the others (owner, 2026-12-25; no `Youth & Student` category). Tests pin it at three levels:
   - **List query, display flags, discovery ranking (source level):** the existing backend ratchet `apps/backend/src/schema/public-service-not-special-cased.ratchet.test.ts` (Story 11.39) already fails if the token `PUBLIC_SERVICE` appears in `compute-display-flags.ts`, `buildEventsQueryCondition.ts`, `packages/domain/src/discovery` or `apps/backend/src/lib/discovery`. It stays **unmodified** and must pass (the dev agent runs it).
   - **Epic 15 module (behaviour):** a new test in `packages/domain/src/discovery/` (the folder uses `node:test` through `tsx --test`) with fictional `DiscoveryCandidate`s: replacing the `types` of a candidate with `['PUBLIC_SERVICE']` leaves `buildBucket`'s order unchanged compared with any other type string, and an interest signal on a `PUBLIC_SERVICE` event raises candidates of that type like a signal on any other type (`signals.ts` matches by the type string). `packages/domain` stays at 100% coverage (a test-only change).
   - **Discovery list (web, behaviour):** in `home-content.test.tsx`, a fictional event whose `types` is `['PUBLIC_SERVICE']` returned between two ordinary events renders as an ordinary card at its position, and the request variables carry no `types`, `categories` or other condition that would exclude it by default.

**(Housekeeping)**

7. **Documents (reviewed by hand, in the checklist):** `HELD_INPUT_ENUM_VALUES`'s comment block in `packages/shared-types/src/index.ts` records the history (Story 11.39 held `PUBLIC_SERVICE`, Story 11.40 lifted it) and that it is empty again; `_bmad-output/project-rules/backend-database.md` ("Public Service" sentence of the Event types note) and `festgrid-architecture-spine.md` (AD-44 Rule 11, the sentence "The web and the AI-filter prompt hold the value until Story 11.40 and `IDEA-261224-oac`") say that the web offers it (Story 11.40) and only the AI-filter prompt still holds it. The PRD is not changed (its Rule 11 text names no web hold). `epics.md` is not edited (no acceptance criterion is changed or added). `backlog.yaml`: `CC-261225-sda` gets this story key in `stories`. `design-artifacts/`, `docs/infrastructure/` and `architecture-diagram.md` are not changed (nothing added or removed, `CLAUDE.md` section 4).
8. **Legal docs: no change** (`CLAUDE.md` section 8: no new personal data, vendor, cookie, storage key, analytics event that identifies a user, retention, sign-in, notification or AI use; a type label and a filter option are not on the trigger list). **No analytics event** is added; if an existing filter event carries the chosen type value it carries `PUBLIC_SERVICE` like any other (the dev agent checks `apps/web/src` for a type-specific analytics list and records "none" or the file).
9. **Out-of-scope files stay untouched** (`git diff --stat` against the baseline is reviewed against the File Change Plan): any migration or schema, `events.graphql` and generated files, the extraction prompts and fingerprints, `AI_FILTER_HELD_ENUM_VALUES` and its readers, `compose-highlight.ts`, `compute-display-flags.ts`, the list query, the discovery module's code, `sprint-status.yaml` rows other than this story's, `epic-11-12-execution-slices.md` (the root session owns the slice row), the files of Story 16.9 and every other session running in parallel.

## Tasks / Subtasks

- [ ] Task 1: Record the baseline (AC: 2)
  - [ ] 1.1 Confirm Story 11.39's merge deployed (the `deploy-infrastructure` job on `master`); stop and ask if not green.
  - [ ] 1.2 Before the first edit, record the sha256 of `buildFilterExtractionSystemInstruction()` and `JSON.stringify(buildFilterExtractionResponseSchema())` (one-off script or temporary test, not committed).
  - [ ] 1.3 Re-run the search of "Offering lists found at story creation" over `apps/web/src` and `packages/ui/src` and record every hit in the Dev Agent Record.
- [ ] Task 2: Lift the web hold (AC: 1, 2, 3)
  - [ ] 2.1 `packages/shared-types/src/index.ts`: `HELD_INPUT_ENUM_VALUES = []`; rewrite its comment (history, empty, the owner decides a future hold). Relative imports stay extensionless (ratchet Check E). Do not touch `AI_FILTER_HELD_ENUM_VALUES`.
  - [ ] 2.2 Re-run the hashes of 1.2 and record "identical".
- [ ] Task 3: Flip and extend the tests of the lists (AC: 1, 4)
  - [ ] 3.1 `held-input-enum-values.ratchet.test.ts` as AC 4 says (empty, 14 and 25 in order, `keep` adds nothing, message text).
  - [ ] 3.2 Home, feed, favorites: flip the three "does not offer Public Service" tests into offered-and-pick tests; account: new test; correction dialog: flip; `CorrectionForm.test.tsx` and the Scout editor test: add.
- [ ] Task 4: Not hidden, not ranked (AC: 6)
  - [ ] 4.1 New `node:test` file in `packages/domain/src/discovery/` (order unchanged for the type string; interest by type), 100% coverage kept.
  - [ ] 4.2 The home test of a `PUBLIC_SERVICE` event among ordinary ones; run the backend ratchet `public-service-not-special-cased.ratchet.test.ts` unmodified.
- [ ] Task 5: Documents and backlog (AC: 7, 8)
  - [ ] 5.1 `backend-database.md`, the spine's AD-44 Rule 11 sentence; `backlog.yaml` stays as written at story creation (verify the key is on `CC-261225-sda`).
- [ ] Task 6: Fit evidence (AC: 5)
  - [ ] 6.1 Run the local web app and take the screenshots (Type accordion open on a list page, correction dialog type list) at 320, 768 and 1280 px, EN and ID; or write honestly in Completion Notes why not.
- [ ] Task 7: Verification (AC: all)
  - [ ] 7.1 `run-check.ts` (not raw pnpm) for lint, types, tests and build of `packages/shared-types`, `packages/domain` (rebuild its `dist` before backend tests), `packages/ui`, `apps/web` (build includes `pnpm --filter web build`) and the backend ratchet file; `pnpm --filter web run check:graphql-skew`; `lint:a11y`; compare with `mailbox-runner/test-baseline.json`.
  - [ ] 7.2 `git diff --stat` against `baseline_commit` reviewed against AC 9. `origin/master` merged (never rebased) before each push.

## Dev Notes

### Process tier

Small, as in the epic. The change is one constant plus tests and comments; no escalation trigger of the reslice proposal applies (no database write, no GraphQL schema change, no auth).

### Architecture and technical constraints

- **State categories.** The type filter is **URL state (nuqs)** (the `types` parameter), unchanged. **Server state (React Query):** unchanged. **Client global state (zustand):** none. Nothing new is stored.
- **Loader category.** No asynchronous process is added; the existing non-blocking skeleton and infinite-scroll spinner of the lists are unchanged.
- **Packages (strict rules).** The reusable mechanism (`HELD_INPUT_ENUM_VALUES`, `withoutHeldInputValues`) stays in `packages/shared-types` (pure data and a pure filter, no React, no DB, no Node-only import). No new component or hook: `CorrectionForm` and the filter chips already render whatever options they are given. The new domain test needs no new dependency and adds no DB or Node-only import to `packages/domain`. No `zod`, `ajv`, Firebase or state library crosses a package boundary.
- **GraphQL / backend.** No resolver, query, schema or generated file changes (AD-1/AD-2 not touched). The web's `types` variable already carries the generated enum, which has `PublicService = 'PUBLIC_SERVICE'` (`apps/web/src/generated/graphql.ts` line ~576, Story 11.39); the offering lists hold the same strings from `@festgrid/shared-types`.
- **i18n (AD-6).** No key is added. Existing keys: `EventType.PUBLIC_SERVICE` EN "Public Service", ID "Layanan Publik" (`apps/web/locales/en.json` and `id.json`, line ~862).
- **Analytics (AD-5).** No event is added (AC 8).
- **Rollout nuance (for the owner).** Only events extracted after Story 11.39 deployed carry the type, and only when the post-extraction call said `publicService: true` (labelled recall 6 of 12, accepted by the owner on 2026-12-29). Older events carry none until the Story 11.29 backfill (slice L9, group G4). A visitor who picks Public Service may see an empty or short list until then. This is expected, not a defect of this story.
- **Documents of record at creation.** The slice row of `epic-11-12-execution-slices.md` still says "11.40 `backlog`": the root session owns that row; this story does not edit it.

### Offering lists found at story creation (the dev agent re-runs the search)

Search: `Object.values(EventType)`, `Object.values(EventCategory)`, `withoutHeldInputValues`, `HELD_INPUT_ENUM_VALUES` over `apps/web/src` and `packages/ui/src`.

| File | What it does | After this story |
| --- | --- | --- |
| `apps/web/src/app/[locale]/home-content.tsx` (`typesOptions`, `categoriesOptions`) | offering lists through `withoutHeldInputValues` | unchanged code, now yields all 14 and 25 |
| `.../feed/feed-content.tsx`, `.../favorites/favorites-content.tsx`, `.../[platformSlug]/[username]/account-content.tsx` | same | same |
| `apps/web/src/features/events/correction-dialog.tsx` (`typeOptions`, `categoryOptions` with `keep`) | options for `CorrectionForm` | same (`keep` is a no-op) |
| `apps/web/src/features/scout/ScoutFilterEditorConnected.tsx` (`typeOptions`, `categoryOptions` with the baseline as `keep`) | options for the Scout filter editor | same; **new finding**, not in the epic text |
| `archive-content.tsx`, `history-content.tsx`, `post-events-content.tsx`, and the label maps in the lists above | `buildEnumLabels(Object.values(...))`, labels only, never held | unchanged (the archive has no type chip list) |
| `packages/ui/src` | no `Object.values(EventType)`; `CorrectionForm` takes `typeOptions` as a prop | unchanged |
| `apps/backend/src/lib/ai-event-filters/*`, `apps/backend/src/lib/ai-gateway/*`, `packages/domain/src/ai-event-filters/*` | AI-filter prompt and transform, read `AI_FILTER_HELD_ENUM_VALUES` | **untouched** (separation check of the ratchet) |

### Current state of the files this story changes (read at story creation; the dev agent re-reads each before editing)

- **`packages/shared-types/src/index.ts` (lines ~65 to 106):** `EventType` has 14 values with `PUBLIC_SERVICE` before `OTHER`; `CODE_DERIVED_EVENT_TYPES` holds `ACTIVITY` and `PUBLIC_SERVICE`; `HELD_INPUT_ENUM_VALUES: readonly string[] = [EventType.PUBLIC_SERVICE]` with a comment naming Story 11.40 as the lift; `withoutHeldInputValues<T extends string>(values, keep = [])` filters by string value; `AI_FILTER_HELD_ENUM_VALUES` holds four values. **Preserve** the string-value comparison, the `keep` parameter, the AI hold and its helper, and `CODE_DERIVED_EVENT_TYPES`.
- **`held-input-enum-values.ratchet.test.ts`:** five tests plus negative controls (`findUnheldOfferings`, `mentionsHold`), `files.length > 100` and `occurrences >= 10` non-vacuity guards, the separation scan over `AI_SIDE_ROOTS`. Tests 1 and 2 (hold equals `[PUBLIC_SERVICE]`; offered = all but `PUBLIC_SERVICE`, `keep` releases it) are what flip. **Preserve** everything else.
- **`correction-dialog.held-input.test.tsx`:** mocks `CorrectionForm` and captures `typeOptions`; its second test asserts the hold (13 options, `keep` releases) and flips; the others stay (13 becomes 14 in the first).
- **`home-content.test.tsx` (~lines 819 to 867), `feed-content.test.tsx` (~326 to 353), `favorites-content.test.tsx` (~378 to 390):** the "does not offer Public Service" tests flip; the Story 11.28 pick tests stay and are the template (`openAccordion`, `mockRequestSpy`, the query-contains check).
- **`ScoutFilterEditorConnected.test.tsx` (~line 382):** asserts `withoutHeldInputValues` is called with `Object.values(EventType)` and the draft types as `keep`; **preserve** it and add the offered-and-pick case.
- **`CorrectionForm.test.tsx` (~line 302):** builds `typeOptions` and adds an `ACTIVITY` option to prove a pick reaches `submitted.types`; add the `PUBLIC_SERVICE` twin.
- **`account-content.test.tsx`:** has a fixture with `types: ['FESTIVAL']` and a mocked `@festgrid/ui`; read how it renders the discovery panel before adding the test (it may need to open the filter drawer, `openFilterDrawer` in `apps/web/src/test-utils/filter-drawer.ts`).
- **`packages/domain/src/discovery/signals.ts`:** `types` are free strings; interest by type groups events by `event.types` and matches candidates by `candidate.types` (lines ~98 to 117). There is no type allow-list. `__tests__/fixtures.ts` builds fictional candidates.

### Architecture & UX Gate Findings

Epic 11's readiness report (`epic-readiness/epic-11-readiness.md`, `swept: true`) covers the epic's stories and predates this story. Guard applied: does the scope contain anything the sweep did not anticipate? It adds **no** external service, data entity, queue, Lambda or infrastructure dependency, so Gate 1 and Gate 3 were **not re-run**. Gate 2 was run **inline** in this session (no subagent is spawned unless the owner asks, the precedent of Stories 11.27 and 11.28) with Freya's lens, from the loaded evidence (the lists above, the locale labels, `frontend-ui.md` "Filter drawer" paragraph: chips wrap, one accordion open at a time, `FilterAccordion` preview chip ellipsizes).

- **Gate 1 (architecture and infrastructure): no gap found.** No API surface is added; the web calls no database or external service; no secret or business rule enters the frontend; no infrastructure.
- **Gate 2 (UI complexity and reusability): no gap found.** One more option in lists that already take options as data; no component, hook or variant is created. The type facet now has 14 chips in the drawer; the accordion wraps, so the only visible change is one chip, possibly one more row at 320 px. Observation for the owner, not scope: the Type facet grows by one chip per new type, and the category facet already has 25 (`IDEA-261221-sqm`, grouping, is open); no change here.
- **Gate 3 (foundational and cross-cutting): no gap found.** i18n keys, the hold mechanism, the source-scan ratchet, the backend not-special-cased ratchet and the codegen register all exist. The Scout editor reading the same constant is a consequence of the one-constant design, not a missing dependency.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch found; no changes required.** `PUBLIC_SERVICE` is in `EventType` (`packages/shared-types`, 14 values), in `apps/backend/src/schema/events.graphql` (line ~39), in `apps/backend/src/generated/resolvers-types.ts` (line ~555), in `apps/web/src/generated/graphql.ts` (`PublicService = 'PUBLIC_SERVICE'`, line ~576) and in both locale files. `events.types` is `text[]` (no database enum is edited, Story 11.39), so there is no database type to migrate. The lists compare by string value. The only type-level change is the value of `HELD_INPUT_ENUM_VALUES` (still `readonly string[]`), so every existing call, including the `keep` argument, type-checks unchanged.
- **No migration** (AD-3 not triggered: no schema change, no `drizzle-kit` file).
- **Backward compatibility and rollout.** A shared or bookmarked URL with `types=PUBLIC_SERVICE` already worked (the value is not filtered from the URL, only from the offering lists); it now also shows as a selected chip. Rolling back the web puts the hold back in the lists only.
- **Verification.** The ratchet's "all 14 / all 25 offered" assertions, the per-list pick tests, `locales.test.ts`, `schema-consistency.test.ts` and `codegen-consistency.test.ts` unmodified, `pnpm --filter web build`, `check:graphql-skew`.

### Testing standards that apply here

`testing.md`: testing trophy (Vitest integration first), `packages/domain` at 100% coverage (the new domain test is test-only), no real clock in an assertion (pass a fixed `now` to `buildBucket`), fictional fixtures only (the repository is public: no real post URL, caption, account or event name in any file or pull request text). Component tests use the existing `renderWithProviders`, mocked `graphqlClient` and `openFilterDrawer` patterns of the files they extend (the drawer is mounted and `hidden` when closed). Run checks with `run-check.ts` / `run-act-with-checks.ts`, not raw pnpm.

### Local run (for the screenshots of AC 5)

The decisions file asks for screenshots from the local web app. The local database is the temporary one given by `DATABASE_URL` (never production; no AWS, no writer credential, no paid model call). Earlier sessions hit a corrupt local Postgres and a `pnpm` ENOENT in pipeline children; if the app cannot be started, record the exact failure in Completion Notes and say that no screenshot was taken. Signed-out filter drawers need no sign-in; the correction dialog needs a signed-in session, so a screenshot of it is optional if the local session cannot be seeded (say so).

### Package boundaries

`packages/shared-types` owns the hold constant (one value change). `apps/web` owns the lists and the tests. `packages/ui` gets one test only. `packages/domain` gets one test file only. `apps/backend` gets no edit (its ratchet is run, not changed). Nothing here is a DB- or Node-coupled addition to `packages/domain`.

### Previous story intelligence (Stories 11.28, 11.27 and 11.39)

- **Story 11.28** is the pattern: the constant is kept and emptied, the ratchet pins it, one pick test per list with its own list code, the AI hold is a separate constant that this story does not touch, fit evidence from the preview or an honest "not possible". Its owner check at close-out was "Tampilan sudah aman" by eye with no screenshot file; the screenshot criterion there stayed open. Do the screenshots here if the local app runs.
- **Story 11.27 / 11.28 review rounds:** a failure message cannot fail, so a pin's message is documentation; the pick tests of existing-working code can only catch a future regression: say so plainly in the Dev Agent Record rather than claiming they fail without the fix.
- **Story 11.39** (done): put the hold back for `PUBLIC_SERVICE`, pinned it in the ratchet and in the three "does not offer" tests, added the backend not-special-cased ratchet and the two comments that name this story. Its replay gate (2026-12-29: PASS on 72 posts, 6 runs) and recall 6 of 12 are in `project-context.md`.
- **Process notes:** the production-extraction variant file is CRLF (untouched here). Local Windows pipeline runs can show CRLF/path false failures in the full suite; CI judges.

### Git intelligence

The branch is `claude/p-11-40` on top of `master` at the merge of the Story 11.39 status pull request (#568), with one commit for this batch's decisions file. Pull request #537 (Story 11.39 code) introduced the hold, the ratchet changes and the three "does not offer" tests that flip here. Other sessions run at the same time (Story 16.9 among them): touch none of their files beyond what this story needs; the Scout editor test is the one file near Epic 16, edited only by adding a case.

### Latest technical information

No library is added or changed; nothing was researched on the web. `next-intl` and `nuqs` are as installed.

### Project Context Reference

`_bmad-output/project-context.md` (core; "Planned changes in flight: Epic 11 and Epic 12": this story touches no extraction prompt, schedule, list query, event card, registration, outbound link or geocoding), plus `project-rules/frontend-ui.md` (read: filter drawer paragraph), `testing.md` (read). `security.md` and `backend-database.md` were not needed for code (no auth, user data or API route; the one backend-database edit is a sentence in a document).

### References

- `_bmad-output/planning-artifacts/epics.md`, Story 11.40 (the contract) and Story 11.39
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-25-public-service-event-type.md` (CC-261225-sda)
- `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, slice L15
- `_bmad-output/implementation-artifacts/11-28-offer-the-activity-type-and-the-new-categories-in-the-web-filters-and-the-correction-form.md` (the pattern)
- `_bmad-output/implementation-artifacts/11-39-add-the-public-service-type-set-from-the-post-extraction-call-through-the-replay-gate.md` ("The input hold is two constants")
- `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-40.md` (owner decisions, read only)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-44 Rule 11

## Global Rules References

- `_bmad-output/project-context.md` (core) plus the area files read for the paths in scope: `project-rules/frontend-ui.md`, `testing.md`
- `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- Architecture spine: AD-44 (closed taxonomy; Rule 11 `PUBLIC_SERVICE` is code-derived and shown mixed), AD-6 (i18n, no key added), AD-5 (analytics: no event added)
- Infrastructure docs: `docs/infrastructure/index.md` (read; **not** changed: no service, queue, Lambda, database, hosting provider or major library is added or removed)

## Implementation Plan (Rule-Compliant)

### File Change Plan

Create:
- `packages/domain/src/discovery/public-service-as-any-type.test.ts` (name the dev agent's call; `node:test`, fictional candidates, fixed `now`)

Modify:
- `packages/shared-types/src/index.ts` (`HELD_INPUT_ENUM_VALUES = []`, comment)
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts`
- `apps/web/src/features/events/correction-dialog.held-input.test.tsx` (rename the file if its name misleads, as Story 11.28 allowed)
- `apps/web/src/app/[locale]/home-content.test.tsx`, `feed/feed-content.test.tsx`, `favorites/favorites-content.test.tsx`, `[platformSlug]/[username]/account-content.test.tsx`
- `apps/web/src/features/scout/ScoutFilterEditorConnected.test.tsx`
- `packages/ui/src/features/events/CorrectionForm.test.tsx`
- documents: `_bmad-output/project-rules/backend-database.md` (one sentence), `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-44 Rule 11, one sentence)
- `_bmad-output/implementation-artifacts/backlog.yaml` (`CC-261225-sda`, `stories` gets this key; written at story creation) and `sprint-status.yaml` (status moves by the workflow tool only)

Run, not edit: `apps/backend/src/schema/public-service-not-special-cased.ratchet.test.ts`, `build-filter-extraction-request.test.ts`, `locales.test.ts`.

Do not touch: see AC 9. In particular **no edit** to `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`, `account-content.tsx`, `correction-dialog.tsx` or `ScoutFilterEditorConnected.tsx`: the lift is the constant alone. If one of them needs an edit, something is wrong with the finding; stop and look.

### Rule Mapping

- AD-44 Rule 11 (code-derived type, shown mixed) -> AC 1, 6
- AD-6 i18n (labels from the locale files, parity ratchet) -> AC 3
- AD-5 analytics -> AC 8 (no event)
- Package rules (shared mechanism in `packages/shared-types`; domain test only, no React, no DB; no state library across packages) -> Dev Notes "Packages"
- Accessibility floor (chips are existing `aria-pressed` buttons; `a11y-baseline.json` stays empty, not edited) -> AC 5
- Deploy order (web after the API that serializes the value) -> Story Details, Task 1.1
- Owner standing rules (no production database, AWS, writer credential, paid model call or scrape; public repo with fictional fixtures only; stage named files only; merge `origin/master` before every push; never merge by hand; never `done`) -> Testing standards, Tasks 6 and 7

### Verification Plan

- Unit and component: the held-input ratchet with its negative controls, the per-list pick tests (home, feed, favorites, account, correction dialog, `CorrectionForm`, Scout editor), the domain discovery test (100% coverage), `build-filter-extraction-request.test.ts` unmodified, the backend not-special-cased ratchet unmodified.
- Generic tests run unmodified: `locales.test.ts`, `schema-consistency.test.ts`, `codegen-consistency.test.ts`.
- Build and type: `pnpm --filter web build` (shared-types is consumed raw by Next; relative imports stay extensionless), `tsc` for the touched packages, lint including `lint:a11y` (web) and `eslint . --max-warnings 0` (`packages/ui`), `check:graphql-skew` with no added exception.
- Browser proof: local screenshots at 320, 768 and 1280 px, or the plain statement that they could not be taken. CI e2e on the pull request (filter, a11y) is run by CI; nothing is claimed green before it is.

## Pre-Coding Approval Gate

**Default state: pending approval.** The decisions file records that the owner ordered the start of this story on 2026-12-29 and names no approval of the story's plan; that order is not an approval of this gate. Only the owner answers it, and the answer is recorded here with its source before development.

- [ ] Scope confirmation (the epic's three criteria plus the tests that pin every list; one constant changes; web only; no schema, database, prompt or fingerprint change). State: PENDING APPROVAL.
- [ ] Architecture and boundary confirmation (`HELD_INPUT_ENUM_VALUES` kept and empty; the AI hold untouched; no edit in any list file; the domain test is test-only). State: PENDING APPROVAL.
- [ ] **Readings of the owner's call to confirm or correct** (each is a detail the epic text does not spell out; each is easy to change):
  1. **The Scout filter editor offers the type too**, because it reads the same constant (the epic lists only the filter pages and the correction form). The alternative, keeping the type out of Scout, needs a code exemption in `ScoutFilterEditorConnected.tsx` and contradicts the one-constant design. Recommended: offer it.
  2. **The archive page gets no type filter**: it has no offering list today (labels only). The epic's word "archive" is read as "the pages that share the lists", not as a request for a new filter there.
  3. **Fit evidence is a local-app screenshot per width** (the decisions file), not a Vercel preview; if the local app cannot run, the story says so.
  State: PENDING APPROVAL.
- [ ] Testing plan confirmation (the Verification Plan above, including the domain test of "treated as any event" and the home list test). State: PENDING APPROVAL.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite story (Gates 1 and 3 by the epic-11 sweep and the guard above, Gate 2 run inline, no gap; Story 11.39 is `done`).
- [ ] Explicit human approval state: **PENDING APPROVAL**. It does not approve a merge.

## Testing Requirements

- [ ] Ratchet: held-input ratchet (empty, all 14 and 25 offered in order, `keep` adds nothing, separation checks, negative controls, AI hold pin unchanged)
- [ ] Pick tests: home, feed, favorites, account, correction dialog, `CorrectionForm`, Scout editor (each ends in the query variable or the submitted values `PUBLIC_SERVICE`)
- [ ] Not hidden, not ranked: domain discovery test (order unchanged, interest by type), home list test (ordinary card, no default exclusion), backend ratchet run unmodified
- [ ] AI prompt unchanged: hashes before and after recorded; `build-filter-extraction-request.test.ts` unmodified and passing
- [ ] Locale parity and the generic register tests unmodified and passing
- [ ] Fit at 320, 768 and 1280 px: screenshots from the local app, or the honest statement
- [ ] CI e2e on the pull request (filter, a11y with an empty `a11y-baseline.json`): run by CI, not claimed before

## Deliverables Checklist

- [ ] `HELD_INPUT_ENUM_VALUES` empty, comment rewritten; AI hold untouched
- [ ] Every list offers `PUBLIC_SERVICE` (home, feed, favorites, account, correction dialog, `CorrectionForm`, Scout editor), with the pick tests
- [ ] Ratchet and the three "does not offer" tests flipped, not weakened
- [ ] Domain discovery test and the home list test
- [ ] Documents: `backend-database.md` sentence, spine AD-44 Rule 11 sentence, `shared-types` comment
- [ ] Backlog: `CC-261225-sda` lists this story's key (written at story creation)
- [ ] Fit evidence per width, or the honest statement in Completion Notes
- [ ] Pull request (code) opened by the pipeline, not by this session; the owner merges. Dev Agent Record filled in.

## Out of Scope

- **The AI-filter prompt offering `PUBLIC_SERVICE`** (and `ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`): the follow-up `IDEA-261224-oac`. `AI_FILTER_HELD_ENUM_VALUES` is not edited.
- **Showing Public Service events apart** from the grid or ranking them differently: `IDEA-261225-kv9` (the owner chose mixed on 2026-12-25).
- **The backfill of existing events** (Story 11.29, slice L9): older events carry no type until it runs.
- A type filter on the archive page, category grouping for 25 categories (`IDEA-261221-sqm`), a `Youth & Student` category (decided against, owner 2026-12-25).
- The extraction prompts, fingerprints, schemas, migrations, `events.graphql`, generated files, `compose-highlight.ts`, `compute-display-flags.ts`, the list query and the discovery module's code.
- The slice manifest row of `epic-11-12-execution-slices.md` and any file of another running session.
- Any real post, caption, URL, account or event name in a committed file or pull request text; any live call, production database, AWS or paid model call.

## Definition of Done

- [ ] All acceptance criteria satisfied (AC 5's screenshots, or the honest statement of why not)
- [ ] Required tests passing through the repo's check tooling and compared with `mailbox-runner/test-baseline.json`; `packages/domain` at 100%
- [ ] Lint and type checks passing for the touched packages (including `lint:a11y` for the web); `pnpm --filter web build` and `check:graphql-skew` pass
- [ ] `a11y-baseline.json` still empty (not edited); locale parity green (`locales.test.ts` unmodified)
- [ ] `git diff --stat` against the baseline matches the File Change Plan (AC 9)
- [ ] `origin/master` merged into the branch before every push; the code pull request is merged only by the owner; the story status moves only by the workflow tools and never to `done` (the batch stops at `review`)

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-29); Pre-Coding Approval Gate pending. Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation, 2026-12-29)

### Debug Log References

### Completion Notes List

Legal docs: no change (see AC 8).

### File List

## Change Log

- 2026-12-29: story created from `epics.md` Story 11.40, the Story 11.28 pattern and the owner's decisions file for batch `p-11-40`.
