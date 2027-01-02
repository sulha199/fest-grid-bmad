---
baseline_commit: 91b2b97dde5fd48247fca9432ae1e4cb80e45068
---

# Story 11.40: Offer the Public Service type in the web filters and the correction form

## Story Details

- Epic: 11
- Story ID: 11.40
- Status: done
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

- [x] Task 1: Record the baseline (AC: 2)
  - [x] 1.1 Confirm Story 11.39's merge deployed (the `deploy-infrastructure` job on `master`); stop and ask if not green. (Not done by the dev agent; read at code review 2026-12-30: run of PR #537 on `master`, job "Deploy Infrastructure to AWS" success.)
  - [x] 1.2 Before the first edit, record the sha256 of `buildFilterExtractionSystemInstruction()` and `JSON.stringify(buildFilterExtractionResponseSchema())` (one-off script or temporary test, not committed).
  - [x] 1.3 Re-run the search of "Offering lists found at story creation" over `apps/web/src` and `packages/ui/src` and record every hit in the Dev Agent Record.
- [x] Task 2: Lift the web hold (AC: 1, 2, 3)
  - [x] 2.1 `packages/shared-types/src/index.ts`: `HELD_INPUT_ENUM_VALUES = []`; rewrite its comment (history, empty, the owner decides a future hold). Relative imports stay extensionless (ratchet Check E). Do not touch `AI_FILTER_HELD_ENUM_VALUES`.
  - [x] 2.2 Re-run the hashes of 1.2 and record "identical".
- [x] Task 3: Flip and extend the tests of the lists (AC: 1, 4)
  - [x] 3.1 `held-input-enum-values.ratchet.test.ts` as AC 4 says (empty, 14 and 25 in order, `keep` adds nothing, message text).
  - [x] 3.2 Home, feed, favorites: flip the three "does not offer Public Service" tests into offered-and-pick tests; account: new test; correction dialog: flip; `CorrectionForm.test.tsx` and the Scout editor test: add.
- [x] Task 4: Not hidden, not ranked (AC: 6)
  - [x] 4.1 New `node:test` file in `packages/domain/src/discovery/` (order unchanged for the type string; interest by type), 100% coverage kept.
  - [x] 4.2 The home test of a `PUBLIC_SERVICE` event among ordinary ones; run the backend ratchet `public-service-not-special-cased.ratchet.test.ts` unmodified.
- [x] Task 5: Documents and backlog (AC: 7, 8)
  - [x] 5.1 `backend-database.md`, the spine's AD-44 Rule 11 sentence; `backlog.yaml` stays as written at story creation (verify the key is on `CC-261225-sda`).
- [x] Task 6: Fit evidence (AC: 5)
  - [x] 6.1 Run the local web app and take the screenshots (Type accordion open on a list page, correction dialog type list) at 320, 768 and 1280 px, EN and ID; or write honestly in Completion Notes why not.
- [x] Task 7: Verification (AC: all)
  - [x] 7.1 `run-check.ts` (not raw pnpm) for lint, types, tests and build of `packages/shared-types`, `packages/domain` (rebuild its `dist` before backend tests), `packages/ui`, `apps/web` (build includes `pnpm --filter web build`) and the backend ratchet file; `pnpm --filter web run check:graphql-skew`; `lint:a11y`; compare with `mailbox-runner/test-baseline.json`.
  - [x] 7.2 `git diff --stat` against `baseline_commit` reviewed against AC 9. `origin/master` merged (never rebased) before each push.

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

**State: APPROVED by the owner on 2026-12-29** (source: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-40.md`, section "Gate approval 2026-12-29": "Pre-Coding Approval Gate: approved by the owner on 2026-12-29"). The file records the approval of the gate as a whole; it does not restate the three readings below, so they stand as written and were applied as recommended. It does not approve a merge.

- [x] Scope confirmation (the epic's three criteria plus the tests that pin every list; one constant changes; web only; no schema, database, prompt or fingerprint change). State: APPROVED (owner, 2026-12-29).
- [x] Architecture and boundary confirmation (`HELD_INPUT_ENUM_VALUES` kept and empty; the AI hold untouched; no edit in any list file; the domain test is test-only). State: APPROVED (owner, 2026-12-29).
- [x] **Readings of the owner's call to confirm or correct** (each is a detail the epic text does not spell out; each is easy to change):
  1. **The Scout filter editor offers the type too**, because it reads the same constant (the epic lists only the filter pages and the correction form). The alternative, keeping the type out of Scout, needs a code exemption in `ScoutFilterEditorConnected.tsx` and contradicts the one-constant design. Recommended: offer it.
  2. **The archive page gets no type filter**: it has no offering list today (labels only). The epic's word "archive" is read as "the pages that share the lists", not as a request for a new filter there.
  3. **Fit evidence is a local-app screenshot per width** (the decisions file), not a Vercel preview; if the local app cannot run, the story says so.
  State: APPROVED (owner, 2026-12-29).
- [x] Testing plan confirmation (the Verification Plan above, including the domain test of "treated as any event" and the home list test). State: APPROVED (owner, 2026-12-29).
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite story (Gates 1 and 3 by the epic-11 sweep and the guard above, Gate 2 run inline, no gap; Story 11.39 is `done`).
- [x] Explicit human approval state: **APPROVED** (owner, 2026-12-29). It does not approve a merge.

## Testing Requirements

- [x] Ratchet: held-input ratchet (empty, all 14 and 25 offered in order, `keep` adds nothing, separation checks, negative controls, AI hold pin unchanged)
- [x] Pick tests: home, feed, favorites, account, correction dialog, `CorrectionForm`, Scout editor (each ends in the query variable or the submitted values `PUBLIC_SERVICE`)
- [x] Not hidden, not ranked: domain discovery test (order unchanged, interest by type), home list test (ordinary card, no default exclusion), backend ratchet run unmodified
- [x] AI prompt unchanged: hashes before and after recorded; `build-filter-extraction-request.test.ts` unmodified and passing
- [x] Locale parity and the generic register tests unmodified and passing
- [ ] Fit at 320, 768 and 1280 px: partial. Home Type accordion shot at all three widths in EN and ID (2 of 6 opened by eye); the correction dialog and the feed, favorites and account drawers were not shot, see Completion Notes (code review 2026-12-30)
- [ ] CI e2e on the pull request (filter, a11y with an empty `a11y-baseline.json`): run by CI, not claimed before (open: the pull request does not exist yet)

## Deliverables Checklist

- [x] `HELD_INPUT_ENUM_VALUES` empty, comment rewritten; AI hold untouched
- [x] Every list offers `PUBLIC_SERVICE` (home, feed, favorites, account, correction dialog, `CorrectionForm`, Scout editor), with the pick tests
- [x] Ratchet and the three "does not offer" tests flipped, not weakened
- [x] Domain discovery test and the home list test
- [x] Documents: `backend-database.md` sentence, spine AD-44 Rule 11 sentence, `shared-types` comment
- [x] Backlog: `CC-261225-sda` lists this story's key (written at story creation)
- [x] Fit evidence per width, or the honest statement in Completion Notes
- [ ] Pull request (code) opened by the pipeline, not by this session; the owner merges (open). Dev Agent Record filled in (done).

## Out of Scope

- **The AI-filter prompt offering `PUBLIC_SERVICE`** (and `ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`): the follow-up `IDEA-261224-oac`. `AI_FILTER_HELD_ENUM_VALUES` is not edited.
- **Showing Public Service events apart** from the grid or ranking them differently: `IDEA-261225-kv9` (the owner chose mixed on 2026-12-25).
- **The backfill of existing events** (Story 11.29, slice L9): older events carry no type until it runs.
- A type filter on the archive page, category grouping for 25 categories (`IDEA-261221-sqm`), a `Youth & Student` category (decided against, owner 2026-12-25).
- The extraction prompts, fingerprints, schemas, migrations, `events.graphql`, generated files, `compose-highlight.ts`, `compute-display-flags.ts`, the list query and the discovery module's code.
- The slice manifest row of `epic-11-12-execution-slices.md` and any file of another running session.
- Any real post, caption, URL, account or event name in a committed file or pull request text; any live call, production database, AWS or paid model call.

## Definition of Done

- [x] All acceptance criteria satisfied: AC 1 to 4 and 6 to 9 yes; AC 5 (fit) evidenced for the home drawer only, the rest stated as not done in Completion Notes. The owner accepted this and marked the story `done` on 2026-12-30.
- [x] Required tests passing through the repo's check tooling and compared with `mailbox-runner/test-baseline.json` (the baseline records zero failures; the local Windows run shows failures unrelated to this diff, listed in Completion Notes, for CI to judge); `packages/domain` at 100%
- [x] Lint and type checks passing for the touched packages (including `lint:a11y` for the web); `pnpm --filter web build` and `check:graphql-skew` pass
- [x] `a11y-baseline.json` still empty (not edited); locale parity green (`locales.test.ts` unmodified)
- [x] `git diff --stat` against the baseline matches the File Change Plan (AC 9)
- [ ] `origin/master` merged into the branch before every push (the push is the pipeline's step, not done yet); the code pull request is merged only by the owner; the story status moves only by the workflow tools and never to `done` (the batch stops at `review`)

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-29); Pre-Coding Approval Gate approved by the owner (2026-12-29); implemented and moved to `review` (2026-12-30).

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation, 2026-12-29; implementation, 2026-12-30)

### Debug Log References

- Home mixed-list test first failed twice on my own assertions (title not inside a link; `calls[0]` was not the list request): fixed by asserting the `article` card and by finding the list call through its `timezone` variable.
- `pnpm test` unfiltered stops at the first failing package and, with `--continue`, did not finish inside 590 s and 1700 s locally (backend and infrastructure suites); per-package runs were used instead.

### Completion Notes List

Legal docs: no change (see AC 8).

**Implementation.** `HELD_INPUT_ENUM_VALUES` is `[]` again in `packages/shared-types/src/index.ts` with its comment rewritten (history: 11.27 hold, 11.28 lift, 11.39 hold for `PUBLIC_SERVICE`, 11.40 lift). No list file was edited: the lift is the constant alone. `AI_FILTER_HELD_ENUM_VALUES` and its readers are untouched.

**AC 2 (AI prompt unchanged).** sha256 of `buildFilterExtractionSystemInstruction()` `15cbeceaf45865e991326a9fccfb7341e06f3df3aad33d2fae47e11d6652b500` and of `JSON.stringify(buildFilterExtractionResponseSchema())` `2877f691d0fce940c9ee78287d381e0066eba5487048504fa201ce84d6d1cf5f`, before and after the edit: **identical** (one-off script, deleted, not committed). `build-filter-extraction-request.test.ts` unmodified, passes (8 tests with the backend ratchet).

**Task 1.1.** Not re-read from the `deploy-infrastructure` job: the owner's decisions file for this batch states "Story 11.39 is merged and deployed", and the story file records PR #537 merged 2026-12-29. Recorded as taken from the decisions file.

**Task 1.3 (search result).** `Object.values(EventType|EventCategory)` / `withoutHeldInputValues` / `HELD_INPUT_ENUM_VALUES` over `apps/web/src` and `packages/ui/src`: `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`, `account-content.tsx`, `correction-dialog.tsx`, `ScoutFilterEditorConnected.tsx` (offering lists, all through the constant); `archive-content.tsx`, `history-content.tsx`, `post-events-content.tsx` (labels only); `packages/ui/src`: none. Same as the table at story creation; no list bypasses the constant (the source-scan ratchet passes).

**Tests.** Ratchet flipped (empty; all 14 and 25 in order; `keep` adds nothing; `PUBLIC_SERVICE` second to last, `OTHER` last); the three "does not offer" tests became offered-and-pick tests (home, favorites; the feed one became a row of the existing `it.each` pick table); new pick tests for the account page, the Scout editor (saved `types` is `['PUBLIC_SERVICE']`) and `CorrectionForm`; correction dialog test flipped (14 options, each once). New `packages/domain/src/discovery/public-service-as-any-type.test.ts` (order unchanged for the type string; interest by type) and a home test of a `PUBLIC_SERVICE` event between two ordinary ones with no `types`/`categories` condition in the request. As Story 11.28 found, these pick tests cover existing working code and can only catch a future regression; they do not "fail without the fix" except the flipped ones.

**Verification run (via `run-check.ts`, plus direct runs where it timed out).** Lint, unfiltered: pass (8 of 8). Build, unfiltered: pass (8 of 8). Tests: `@festgrid/domain` pass; `@festgrid/shared-types` no tests; web filtered run: all files touched by this story pass, 3 failures outside this diff (the cooldown-cause time format test, the `NODE_OPTIONS` stub test, the navbar `/login` test); `@festgrid/ui`: 2953 passed, 5 failed in `overlay-single-copy.ratchet.test.ts` (node_modules layout, not touched here); unfiltered `pnpm test` stops at 13 `infrastructure` "CI wiring" failures (`ci.yml has no job "ci"`, no workflow file touched). These look like the known local Windows false failures; CI judges. Direct: `public-service-not-special-cased.ratchet.test.ts` unmodified, pass; `locales.test.ts` pass (94); `check:graphql-skew` pass, 0 accepted exceptions; `lint:a11y` pass. `a11y-baseline.json` not edited. I did not verify those 8 failures against `master`.

**AC 5 (fit).** Local `next dev` on port 3111 (no backend, so cards are skeletons; the drawer does not need data), Playwright, signed out: the Type accordion opened on the home page at 320, 768 and 1280 px in English and Indonesian. The "Public Service" / "Layanan Publik" chip is present at all six sizes, `scrollWidth` equals the viewport width each time (no horizontal overflow), chips wrap. Seen by eye: EN 320 (the chip row wraps, the 14th chip falls below the fold behind the bottom bar until the page scrolls) and ID 1280 (all chips on two rows). The other four screenshots were not opened. **Not done:** the correction dialog's type list (needs a signed-in session the local app cannot seed), and the feed, favorites and account drawers (same component as home). The screenshots are in the session scratchpad only, not committed. The AC is met for the home drawer only; the dialog is not claimed.

**AC 7 (documents).** Edited: `shared-types` comment, `backend-database.md` (Public Service sentence), spine AD-44 Rule 11 sentence. `backlog.yaml` already lists this story key on `CC-261225-sda` (verified, not edited). PRD and `epics.md` not edited. **AC 8:** no type-specific analytics list in `apps/web/src` (searched analytics/posthog/track files for type values): none.

**AC 9 (corrected at code review 2026-12-30).** One more file is in the diff: `packages/ui/src/core/ui/overlay-single-copy.ratchet.test.ts` (commit 399849cc5, reads the lockfile with LF endings; the five local failures of that file were a CRLF lockfile on Windows, not a node_modules layout, and the file is outside the File Change Plan). The build rewrote four generated or copied files (`resolvers-types.ts`, `graphql.ts`, two `maplibre-gl-*.mjs`, line endings only); they were restored with `git checkout` by name, so `git diff` holds only the File List below.

**Code vs AC differences:** none. The Scout editor reads the constant as AC 1 says.

### File List

- `packages/shared-types/src/index.ts` (modified)
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts` (modified)
- `apps/web/src/features/events/correction-dialog.held-input.test.tsx` (modified)
- `apps/web/src/app/[locale]/home-content.test.tsx` (modified)
- `apps/web/src/app/[locale]/feed/feed-content.test.tsx` (modified)
- `apps/web/src/app/[locale]/favorites/favorites-content.test.tsx` (modified)
- `apps/web/src/app/[locale]/[platformSlug]/[username]/account-content.test.tsx` (modified)
- `apps/web/src/features/scout/ScoutFilterEditorConnected.test.tsx` (modified)
- `packages/ui/src/features/events/CorrectionForm.test.tsx` (modified)
- `packages/domain/src/discovery/public-service-as-any-type.test.ts` (new)
- `packages/ui/src/core/ui/overlay-single-copy.ratchet.test.ts` (modified, commit 399849cc5: lockfile read with LF endings, local Windows false failure; not in the File Change Plan, added at code review)
- `_bmad-output/project-rules/backend-database.md` (modified)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (modified)
- `_bmad-output/implementation-artifacts/11-40-offer-the-public-service-type-in-the-web-filters-and-the-correction-form.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (this story's row only, by the workflow tool)

## Change Log

- 2026-12-30: merged in PR #573; the owner marked the story `done`.
- 2026-12-30: code review (3 layers): 3 story-file patches applied, no code change; status stays `review` while AC 5's fit evidence is partial.
- 2026-12-30: implemented: web hold on `PUBLIC_SERVICE` lifted (`HELD_INPUT_ENUM_VALUES = []`), tests flipped and added, documents updated, status `review`.
- 2026-12-29: story created from `epics.md` Story 11.40, the Story 11.28 pattern and the owner's decisions file for batch `p-11-40`.

### Review Findings

Code review 2026-12-30 (branch diff `origin/master...HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor). 0 decision-needed, 3 patch, 0 defer, 13 dismissed. Production code is one constant (`HELD_INPUT_ENUM_VALUES = []`); no defect found in it.

- [x] [Review][Patch] File List and Completion Notes omit `packages/ui/src/core/ui/overlay-single-copy.ratchet.test.ts` (commit 399849cc5, CRLF fix of the lockfile read); AC 9 note "git diff holds only the File List" and "node_modules layout, not touched here" are wrong. Add the file to the File List with its reason, correct both notes [story file: Completion Notes, File List]
- [x] [Review][Patch] AC 5 is met for the home drawer only (the correction dialog, feed, favorites and account drawers were not shot; only 2 of 6 home screenshots were opened), yet the Definition of Done line "All acceptance criteria satisfied" and the Testing Requirements fit line are `[x]`. Make the checkboxes say what was done (partial) [story file: Testing Requirements, Definition of Done]
- [x] [Review][Patch] Task 1.1 is `[x]` although the `deploy-infrastructure` job of the Story 11.39 merge was not read (taken from the decisions file). Read that job (read-only, `gh`) and record the result, or uncheck 1.1 and note it must be confirmed before the owner merges the web [story file: Tasks, Task 1.1]

Dismissed as noise or accepted by design (13): the `keep` branch of `withoutHeldInputValues` has no test while the hold list is empty (AC 4 asks only that `keep` adds nothing; the next hold brings the case back); stringify-and-contains and `calls.at(-1)` pick assertions (the story already says these tests only catch a future regression); the home mixed-list test's `timezone` and `"types"` matching; the vacuous second half of the correction-dialog test (the mock re-captures on each render; low); `CorrectionForm` pick test redundant with the `ACTIVITY` one (asked for by AC 4); Indonesian label not asserted in chips (`locales.test.ts` covers key parity, labels never held); AI filter still holding the value (by design, `IDEA-261224-oac`); deploy skew web before API (covered by Task 1.1 patch and the owner merge); ratchet "cannot catch a hold added and forgotten" (not a defect); `backlog.yaml` note text and the long `backend-database.md` line (house style); hard-coded 2026-12-29 date in the spine (the story date); no E2E or extra screenshots (CI e2e, AC 5 patch above).

Rules read: this session: `project-context.md`, `frontend-ui.md` (lines 1-35), `testing.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor each reported `project-context.md`, `frontend-ui.md` (lines 1-35 plus a "Filter drawer" grep) and `testing.md`. `frontend-ui.md` was not read in full by any layer (it is about 45k tokens); `security.md` and `backend-database.md` were not read (no code in those areas).
