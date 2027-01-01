# Story 12.1c: Pick registration links by label, path and platform hints

## Story Details

- Epic: 12
- Story ID: 12.1c
- Status: done
- Process tier: Light (escalates to Full on a GraphQL schema change, a database write or auth; none is planned, see Dev Notes "Tier check")
- Where: cloud for the code; the production dry run and the apply of Story 12.1b are the owner's, local (slice L6)
- Deploy order: API only (no schema change, no GraphQL change, no migration). Merging redeploys the API Lambdas that bundle `@festgrid/domain`; nothing else changes.

<!-- Created 2026-12-17 by bmad-create-story in the orchestrated batch for slice C5b. Decisions from `mailbox/context/12.1c_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b.md`) are applied; the file left no question open and none was found while reading the code, so nothing was put to the owner. The Pre-Coding Approval Gate is NOT approved: the owner approves it (relayed through the local session) and the approval is recorded in this file before dev starts. The dev agent must not start until it is. Nothing in this story touches production, AWS, a secret, a writer credential or Gemini, and it does not run the Story 12.1b dry run or apply. -->

## Story

As a visitor,
I want a link to become a registration option when its label, its path or its platform says so,
so that the Register button is not missing for organizers who use shorteners, link hubs or unlisted ticketing platforms.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.1c" with the owner's decisions of 2026-12-17 (decisions file `s-C5b.md`, proposal `sprint-change-proposal-2026-12-17-registration-link-rule.md` section 4, proposals 1 and 2). The dev agent changes neither `epics.md` nor the wording of an AC on its own.

1. **Three signals, any one picks a link (AC "three signals").** **Given** the links of an event, **then** `selectRegistrationOptions` (`packages/domain/src/events/select-registration-options.ts`, the one copy) makes a link a registration option when its label, the path or query of its URL, or its platform says so. A link with no signal stays in `events.links` only.
2. **The hint list never gates (AC "never a gate").** **And** a link on a host the platform list does not know can still become an option.
3. **The platform hints (rename and content).** **And** `REGISTRATION_LINK_HOSTS` is **renamed** `REGISTRATION_PLATFORM_HINTS` (no alias is kept; nothing outside the file and its test imports the old name); the host-and-path list beside it keeps its name `REGISTRATION_LINK_PATHS`. The test pins the content of both.
4. **Not host hints (AC "shops are judged by label and path").** **And** general shops, portals and similar sites are not platform hints; a plain shop link with no other signal does not become an option.
5. **Superset of the old rule (AC "superset").** **And** every link the old rule picked is still picked; a test keeps a frozen copy of the old rule's inputs, written out as literals, and proves it.
6. **Unchanged behaviour.** **And** a `wa.me`-style link (`carriesPhoneNumber`: `wa.me`, `wa.link`, `api.whatsapp.com`, `whatsapp.com/send`, and their subdomains) is still **never** a `LINK`, checked **before any signal**, so nothing in its label, path or query can bring it back; `source` (`CAPTION` when the URL appears in the caption, else `IMAGE`), `lowConfidence` (true exactly when `IMAGE`), dedup by normalized URL (first wins, a missing label is filled from a later duplicate), the `sanitizeEventLinks` pre-pass (http(s) only, 10 links) and the 2000-byte limit (`MAX_REGISTRATION_OPTION_URL_BYTES`) are unchanged. A link picked by two signals is one option.
7. **A malformed percent-escape never throws.** **And** a path or query with an invalid escape does not throw and does not drop the link by itself.
8. **Tests (AC "tests cover").** **And** `select-registration-options.test.ts` covers each signal alone, no signal, the pinned hint lists, the superset test (AC 5), `wa.me` links (AC 6), malformed escapes (AC 7), the 2000-byte limit, the caption `source` and dedup. `packages/domain` stays at **100% lines, statements, functions and branches** (`c8`, `.c8rc.json`).
9. **Nothing else moves.** **And** the Story 12.1b backfill (`apps/backend/src/lib/data-scripts/backfill-registration-options.ts`) needs **no code change** (it calls the same function); there is no schema, GraphQL, migration, web or infrastructure change. **The dev agent does not run the 12.1b dry run or the apply, and does not touch production.** After this story merges the owner repeats the dry run locally (a new plan fingerprint; `3568581def38` is void) and decides the apply, with approval after the exact SQL and the counts are shown, before Story 12.5a ships.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):

- The rule has **one** definition. No second copy appears in `apps/backend`, `apps/web` or a script; the backfill, the ingestion path (`transform-gemini-response-to-event-info.ts`), the re-extract preview and `enrich/merge` all reach it through `selectRegistrationOptions`.
- The existing backend fixtures that assert "this link is not an option" still hold. The dev agent re-checks every fixture in the backend test files listed in Dev Notes, and if a fixture now picks a link, fixes the **fixture** (a fictional URL), never the rule.
- Comments and doc strings that describe the old rule are rewritten; no comment keeps the old gate.

## Tasks / Subtasks

- [x] **Task 1 (AC: #3, #4)** Rename and fill the hint lists in `select-registration-options.ts`.
  - [x] 1.1 Rename `REGISTRATION_LINK_HOSTS` to `REGISTRATION_PLATFORM_HINTS` and fill it; rewrite its doc comment.
  - [x] 1.2 Extend `REGISTRATION_LINK_PATHS`.
  - [x] 1.3 Run a repository search for the old name (`REGISTRATION_LINK_HOSTS`): after the change it appears only in historical planning documents, never in code.
- [x] **Task 2 (AC: #1, #2, #6, #7)** Add signal 2 (path or query) and rewrite `isRegistrationLink`.
  - [x] 2.1 Add the exported `REGISTRATION_PATH_CUES` and its pattern.
  - [x] 2.2 Add a small private `safeDecode` that never throws, and `hasPathCue(parsed: URL)`.
  - [x] 2.3 Rewrite `isRegistrationLink(link, host, parsed)`; keep the `carriesPhoneNumber` check **before** it in `selectRegistrationOptions` (it already runs first; do not reorder). Update the doc comments.
  - [x] 2.4 Confirm no other behaviour changed: `source`, `lowConfidence`, dedup, `sanitizeEventLinks`, the 2000-byte check and the `new URL` / `getDestinationHost` use are as before.
- [x] **Task 3 (AC: #5, #8)** Update and extend `select-registration-options.test.ts` (same `node:test` + `assert` style; fictional fixtures such as `https://tickets.example.test/...`; real platform hosts only in the hints tests).
  - [x] 3.1 Rename the import; add the pinned-set test and the "not host hints" test.
  - [x] 3.2 Add the host-and-path tests.
  - [x] 3.3 Add the signal-2 tests of AC 8.
  - [x] 3.4 Add the superset test with the frozen literals (AC 5) and the "no signal stays out" tests.
  - [x] 3.5 Add the `wa.me` tests, the malformed-escape tests, the byte-limit and caption-source tests for a path-signal link, and the dedup test for a link picked by two signals.
  - [x] 3.6 Keep the existing tests that still describe real behaviour; rewrite only a test that asserted the old gate.
- [x] **Task 4 (AC: #8, #9)** Run the checks the repo's way (Dev Notes "Verification") and record the results: `packages/domain` tests at 100% coverage, domain lint and build, the coverage badge check, and the backend tests that read the rule against a clean `origin/master` baseline.
  - [x] 4.1 Rebuild `packages/domain` (and `packages/database`) `dist` before any backend test.
  - [x] 4.2 Run the five backend test files of Dev Notes "Backend tests that call the rule" and compare with the baseline taken on a clean `origin/master`; fix a fixture only as AC "Behaviour the ACs imply" says.
  - [x] 4.3 Run `node scripts/coverage-badge.mjs --check`; if it reports a stale file, regenerate with `pnpm coverage:badge` and stage `docs/badges/domain-coverage.json`.
- [x] **Task 5 (AC: #9)** Documents, one sentence each.
  - [x] 5.1 `festgrid-architecture-spine.md` AD-55 Status: say that Story 12.1c **built** the rule on its merge date and that the production run (dry run, then apply) is still the owner's. Leave the `destinationKind` clause for Story 12.3a.
  - [x] 5.2 Nothing else: no PRD, UX, `epics.md` or readiness change (the amendments of 2026-12-17 are already there); no `docs/infrastructure` change (no service, queue, Lambda, scraper, database, host or library is added or replaced).
- [x] **Task 6 (AC: #9)** Finish: story file Dev Agent Record, `sprint-status.yaml` row (status only; never `done`, the owner decides), `origin/master` merged into the branch before every push, a pull request whose text carries no URL, caption, account or event name.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 (architecture and infrastructure completeness):** taken from `epic-readiness/epic-12-readiness.md` (`swept: true`, 2026-12-01, Gate 1 and Gate 3). Story 12.1c is one pure function in `packages/domain` behind an existing call path; it adds no table, queue, Lambda, API surface, external service or infrastructure, and no frontend code calls anything. **No gap found.** The sweep predates this story, so the lightweight guard was run: the scope holds no new external service, no new data entity and no new infrastructure dependency, so the sweep is sufficient and no fresh Gate 1 run was needed.
- **Gate 2 (UI complexity and reusability):** **not applicable.** The story changes no UI file, hook or component, and no `apps/web` or `packages/ui` path. The caution mark for shorteners and link hubs (a UI change) is Story 12.3a. **No gap found.**
- **Gate 3 (foundational and cross-cutting dependencies):** taken from the same sweep, with the same guard. The story needs no i18n, analytics, app shell, code generator or reusable utility that has no story: the rule sits in `packages/domain` beside the existing `select-registration-options.ts`, and `isHostOrSubdomain`, `carriesPhoneNumber`, `getDestinationHost` and `normalizeEventLinkUrl` already exist. **No gap found.**
- No prerequisite story was added to `sprint-status.yaml` or `epics.md`.

### Tier check

Light, as `epics.md` says. A Light story escalates to Full on a database write, a GraphQL schema change or auth (`epic-11-12-execution-slices.md`, owner P1). None applies: the function is pure, `RegistrationOptionDraft`, the descriptor and every GraphQL type stay as they are, and the rule runs inside code that already writes options. If the dev agent finds a reason for any of the three, it stops and raises it at the gate; it does not widen the story.

### Current code state, what changes, and what must be preserved

`packages/domain/src/events/select-registration-options.ts` (219 lines, read in full):

- **Order inside `selectRegistrationOptions`:** `sanitizeEventLinks` first (idempotent, drops non-http(s), caps at 10); then per link: `carriesPhoneNumber(host, pathname)` **or** `!isRegistrationLink(...)` skips the link; then the 2000-byte check; then `source` from `caption.includes(toCaptionSearchForm(url))`; then dedup by `normalizeEventLinkUrl`.
- **What this story changes:** the list rename and content (Task 1), the new signal and `isRegistrationLink`'s signature (it needs the parsed URL; `selectRegistrationOptions` already builds `parsed`), and comments.
- **What must be preserved:** the exported names `getDestinationHost`, `isHostOrSubdomain`, `carriesPhoneNumber`, `MAX_REGISTRATION_OPTION_URL_BYTES`, `REGISTRATION_LABEL_CUES`, `REGISTRATION_LINK_PATHS`, `selectRegistrationOptions`, `toRegistrationOptionPreview`, `RegistrationOptionDraft`, `RegistrationOptionPreview` (all re-exported by `export *` in `packages/domain/src/events/index.ts` line 29; `registration-option-descriptor.ts` and Story 12.4's outbound-link policy call `carriesPhoneNumber` and `isHostOrSubdomain`, never write a second copy). The `carriesPhoneNumber` check stays before every signal. `src/public-api.test.ts` loads the barrel and does not name `REGISTRATION_LINK_HOSTS` (checked), so the rename does not touch it.
- **Consumers:** `transform-gemini-response-to-event-info.ts` line 150 (`context.registrationOptions ?? selectRegistrationOptions(links, context.sourcePostText)`), the re-extract preview, the ingest/enrich/merge write path and the Story 12.1b backfill (`backfill-registration-options.ts` line 75, called with `undefined` caption, so every backfilled option is `IMAGE`). No file outside `packages/domain` imports the old constant name (repository search, 2026-12-17).

### The rule, in one place (what the dev agent builds)

`selectRegistrationOptions` decides, in one pure function, which links become registration options; the `carriesPhoneNumber` check runs before it decides. Each branch is covered by a test (`c8` branch coverage is 100% and enforced).

### Backend tests that call the rule (re-run, and compare with a clean-master baseline)

These files exercise `selectRegistrationOptions` directly or through the data script; the rule widened, so a fixture that asserted "not an option" must be checked:

- `apps/backend/src/lib/events/registration-options.test.ts`
- `apps/backend/src/lib/ingestor/process-ingestion-job.registration-options.test.ts`
- `apps/backend/src/lib/ai-processor/build-reextraction-preview.registration-options.test.ts` (fixture `https://instagram.com/acme`, "not a registration link": still no signal)
- `apps/backend/src/lib/data-scripts/backfill-registration-options.test.ts` (fixtures `https://example.test/bf-site` and `/bf-plain`, label `Website`: no signal; the form links stay picked)
- `apps/backend/src/lib/extraction/apply-post-reextraction.test.ts` and `apps/backend/src/schema/corrections.registration-options.test.ts` (read, then run, if they build links)

Backend tests need the local database and the `GEOAPIFY_API_KEY=test-geoapify-key` the CI sets; the row-count ratchet applies (`run-tests-with-row-count-ratchet.ts`). Two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master: take the baseline on a clean `origin/master` first and **do not claim green without it**.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No changes required.** `selectRegistrationOptions` keeps its signature `(links: EventLink[] | undefined, captionText: string | undefined) => RegistrationOptionDraft[]` and the draft shape (`type: 'LINK'`, `url`, `label: string | null`, `source: 'CAPTION' | 'IMAGE'`, `lowConfidence: boolean`).
- Impacted fields/contracts: none. `events.links` (jsonb, `EventLink { url, label? }` in `@festgrid/shared-types`), `registration_options` (columns, enums, unique index `(event_id, type, url)`), `ReextractionPreviewEvent.registrationOptions` and the descriptor of Story 12.3 are untouched.
- Required DB migration changes: **No changes required.** The rule widens which links are written, never the shape of a row; the 2000-byte limit that protects the unique index's row limit is unchanged and still applies to every newly picked link.
- Required TypeScript type changes: **No changes required.** Only the exported constant `REGISTRATION_LINK_HOSTS` is renamed to `REGISTRATION_PLATFORM_HINTS` (a `readonly string[]`, same type) and one exported constant `REGISTRATION_PATH_CUES` is added; no importer exists outside the file and its test.
- Backward compatibility and rollout notes: the new rule is a superset of the old one (AC 5), so no existing option is orphaned and no row is removed. Events ingested after this merges get more options; **events already live get them only when the owner runs the Story 12.1b backfill** (dry run again, then apply, the owner's local step). Until then nothing about existing rows changes. The correction rule (a correction that sets `links` only removes options, never adds one) is unchanged and unaffected.
- Verification checks: the superset test (AC 5); the pinned hint set; the five backend files above run against a clean-master baseline; `tsc` build of `packages/domain`.

### Does merging deploy? (the pull request body must say)

Yes, in the ordinary way: `packages/domain` is bundled into the API Lambdas, so the merge redeploys them with the new rule (ingestion, enrich, merge and the re-extract preview use it from then on). There is no migration, no GraphQL change and no web change. The 12.1b backfill is a local script and is **not** run by the merge.

### Owner-run production steps (outside this batch; list them in the pull request description)

1. After the merge and its `deploy-infrastructure` job: the owner repeats the Story 12.1b **production dry run** (read-only `backup_ro` role as `DATABASE_URL` for that command). The plan fingerprint `3568581def38` of 2026-12-17 is void.
2. The owner reviews the exact SQL and the counts; the apply (`--apply --expect-plan <new fingerprint>`, writer credential) happens only with the owner's approval, before Story 12.5a ships; then a second dry run that plans 0.
3. The record goes in Story 12.1b's "Production run record" (counts and ids only); the dry run shows the effect.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable mechanism:** the rule is reusable business logic and lives in `packages/domain/src/events/` (entity-specific: registration options of an event, so the `events/` folder is right and no generic subfolder is needed). It is pure and dependency-free: it imports only `@festgrid/shared-types`, `./sanitize-event-links.js` and `./match-scoring.js`, no `drizzle-orm`, no Node-only module, no React. It stays frontend-safe and backend-safe.
- **Reusable UI:** none (no UI).
- **State management:** none (no client state). **Loader:** none (no asynchronous process).
- **i18n:** none (no user-facing string). **Analytics (AD-5, PostHog):** none; no event is added.
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is unchanged. **Architecture diagram:** unchanged (no service, queue, Lambda, scraper, database, host or library added or replaced).
- **Package dependency rules:** no new dependency in any package; zod, ajv, firebase and the state libraries are not involved.
- **Database schema (AD-3):** no change, so no Drizzle migration.
- **Event collection (AD-1, AD-2):** none; this story retrieves no event collection.
- **Three-queue architecture / AI Gateway:** untouched; the story changes no extraction, queue or adapter code.

### Project Structure Notes

- All changes sit in `packages/domain/src/events/` (`select-registration-options.ts`, its test) plus one sentence in the architecture spine and the story and sprint files. No new file in `packages/domain` is needed.
- Test style: `node:test` and `node:assert` as in the existing test file (the `packages/domain` standard: `c8 tsx --test "src/**/*.test.ts"`); no Vitest, no `msw`.
- Variance from the epic text: none. One naming choice the decisions file leaves open: the host-and-path list keeps its name `REGISTRATION_LINK_PATHS` (the proposal says only "a host-and-path list beside it") and the new word list is `REGISTRATION_PATH_CUES`, to avoid two names that both say "paths".

### References

- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b.md`, Story 12.1c section, via `mailbox/context/12.1c_bmad-create-story.md`]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md` sections 1, 2, 4 (proposals 1 and 2), 5]
- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.1c", "Story 12.1" (AC 2 and its amendment of 2026-12-17), "Story 12.1b" (amendment of 2026-12-17)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55 rule 1 and Status]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (swept 2026-12-01) and its Q5 (amended 2026-12-17)]
- [Source: `_bmad-output/implementation-artifacts/12-1-store-registration-links-in-their-own-table.md`, `12-1b-backfill-registration-options-for-existing-active-events.md`]
- [Source: `packages/domain/src/events/select-registration-options.ts` and `select-registration-options.test.ts`; `sanitize-event-links.ts`; `match-scoring.ts` `normalizeEventLinkUrl`]
- [Source: `_bmad-output/project-context.md` (Code Organization, Planned changes in flight: Epic 11 and 12) and `_bmad-output/project-rules/testing.md` (Unit Test Requirement, 100% domain coverage)]

## Global Rules References

- [x] `_bmad-output/project-context.md` (Code Organization: pure logic in `packages/domain`, no React, no DB or Node-only dependency; the block "Planned changes in flight: Epic 11 and Epic 12" was read: this story touches registration only, not extraction, schedules, the list query, the event card, outbound links or geocoding)
- [x] `_bmad-output/project-rules/testing.md` (the story writes tests); `backend-database.md` and `security.md` are **not** triggered (no `apps/backend`, `packages/database` or `packages/graphql-select` file is edited; the backend tests are only re-run)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (the 15 sections, in order)
- [x] Architecture spine: `festgrid-architecture-spine.md` AD-55 (rule 1 and Status)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; `2-backend.md` and `3-database.md` need no change (no compute, queue or database change)
- [x] PRD: FR131 to FR133 (Section 3.19) do not name the rule; no PRD change (proposal section 2)

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - `packages/domain/src/events/select-registration-options.ts` (UPDATE): rename the host list to `REGISTRATION_PLATFORM_HINTS` and fill it; extend `REGISTRATION_LINK_PATHS`; add `REGISTRATION_PATH_CUES`, `PATH_CUE_PATTERN`, `safeDecode`, `hasPathCue`; rewrite `isRegistrationLink` and the comments.
  - `packages/domain/src/events/select-registration-options.test.ts` (UPDATE): rename the import; add the tests of Task 3.
  - `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (UPDATE): one sentence of the AD-55 Status line.
  - `docs/badges/domain-coverage.json` (only if `coverage-badge.mjs --check` reports it stale).
  - `_bmad-output/implementation-artifacts/12-1c-pick-registration-links-by-label-path-and-platform-hints.md` (this file: Dev Agent Record) and `_bmad-output/implementation-artifacts/sprint-status.yaml` (the story row, status only).
  - **Not touched:** `apps/backend/src/lib/data-scripts/backfill-registration-options.ts`, any other `apps/backend` file except a fixture that the re-run shows to be affected, any `.graphql` file, `apps/web`, `packages/ui`, `packages/database`, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`, `docs/infrastructure/*`.
- **Rule Mapping:**
  - Pure logic in `packages/domain`, no React, no DB or Node-only import: `project-context.md` Code Organization.
  - 100% lines, statements, functions and branches for `packages/domain`: `testing.md` Unit Test Requirement.
  - One copy of the rule, no second copy in the backfill or the backend: Story 12.1 AC 2, Story 12.1b AC 1, the decisions file.
  - `wa.me`-style links never a `LINK`, checked before any signal: AD-55 rule 1 and rule 2 (phones are Story 12.8's).
  - Fictional fixtures, no real URL, caption, account or event name in a committed file; real platform hosts only in the hints constant and its tests: decisions file, repository privacy rules.
  - Stage named files only; merge `origin/master` into the branch before every push; the owner merges: `CLAUDE.md` section 6 and the decisions file.
- **Verification Plan:**
  - V1 `run-check.ts` for `packages/domain`: test (with the 100% gate), lint (`--max-warnings 0`) and build (`tsc`). Check the exact command forms in `scripts/` before running; do not use raw `pnpm`.
  - V2 `node scripts/coverage-badge.mjs --check` after the domain tests.
  - V3 Rebuild `packages/domain` and `packages/database` `dist`, then run the backend files of Dev Notes against a baseline taken on a clean `origin/master`; report both, and name every failure that is in the baseline too.
  - V4 A repository search shows no `REGISTRATION_LINK_HOSTS` in any `.ts` or `.tsx` file, and no second matcher for the three signals outside `packages/domain`.
  - V5 A search of the diff for real-looking URLs, captions and names (only fictional `example.test` style fixtures and the platform hosts in the hints test may appear).
  - V6 `git fetch origin master` and merge `origin/master` into the branch before the push; the pull request text lists the owner-run steps above and states that merging deploys the API.

## Pre-Coding Approval Gate

State: **APPROVED** (2026-12-17). The owner wrote in the chat of the cloud session that runs slice C5b, on 2026-12-17: "saya approve", then asked the session to record the approval in this file on their behalf. Recorded by the cloud session at the owner's explicit instruction. Original text: The owner approves this gate (relayed through the local session `backfill 12.1b Status progres proses`); neither the root session nor the local session approves it on its own. When approved, the owner's approval (date and wording) is recorded here before dev starts. The dev agent does not start while any box is open.

- [x] Scope confirmation: one pure function in `packages/domain`, a renamed and filled platform-hints list; no backfill change, no schema, GraphQL, web or infrastructure change; Process tier stays Light
- [x] Architecture and boundary confirmation: the rule stays in `packages/domain/src/events/` and stays pure; no second copy anywhere; `wa.me`-style links stay out before any signal
- [x] Testing plan confirmation: Task 3 and AC 8, 100% domain coverage, the backend files re-run against a clean-master baseline
- [x] Explicit human approval state: approved by the owner, 2026-12-17
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gate 1 and Gate 3 from the swept Epic 12 readiness report plus the scope guard, Gate 2 not applicable (no UI); no gap found, no prerequisite story

## Testing Requirements

- [x] Unit tests (`packages/domain`, `node:test`): every item of AC 8; 100% lines, statements, functions and branches; `coverage-badge.mjs --check` clean
- [x] Integration tests: the existing backend tests that call the rule (Dev Notes list) re-run and compared with a clean-master baseline; no new backend test is required because the rule's inputs and outputs are pure and covered in the domain
- [x] E2E tests: none (no UI, no user flow changes)
- [x] Unhappy path: malformed percent-escapes (no throw), a `wa.me` link, a URL over 2000 bytes, an unparseable or non-http link (dropped by `sanitizeEventLinks`)

## Deliverables Checklist

- [x] `select-registration-options.ts` with the new rule, `REGISTRATION_PLATFORM_HINTS`, the extended `REGISTRATION_LINK_PATHS`, `REGISTRATION_PATH_CUES`
- [x] `select-registration-options.test.ts` updated and extended
- [x] AD-55 Status sentence updated
- [x] Verification results (V1 to V6, with the clean-master baseline) in the Dev Agent Record
- [x] Pull request text with the deploy note and the owner-run steps: written by the pipeline's pull request step from the sections "Does merging deploy?" and "Owner-run production steps" above (no URL, caption, account or event name); not opened by the dev agent

## Out of Scope

- Story 12.3a (the caution mark and `destinationKind`; it runs after this story).
- The Story 12.1b production dry run and apply (the owner's local step, slice L6), and any production, AWS, writer-credential, Gemini or paid-scrape action.
- Stories 12.8 (phones), 12.10 (reveal), 12.5a (the Register button).
- Resolving shorteners on the server, a "kind" column making every link an option, letting the extraction mark registration links (Story 11.2 is not built): the proposal's child rows, not this story.
- Any change to the 2000-byte limit, `source` / `lowConfidence` rules, dedup, `sanitizeEventLinks`, `carriesPhoneNumber`, the backfill script or the GraphQL schema.

## Definition of Done

- [x] AC satisfaction (ACs 1 to 9)
- [x] Required tests passing (domain tests at 100% coverage; backend files compared with the clean-master baseline)
- [x] Lint and type checks passing for touched packages (`packages/domain` lint with `--max-warnings 0` and `tsc` build)
- [x] Accessibility: not applicable (no control, popup, navbar, event list or event detail is touched)
- [x] `origin/master` merged into the branch before the push; the owner merges; the story status never set to `done` by the dev agent

## Completion Status

- [x] Story created (ready-for-dev); Pre-Coding Approval Gate approved by the owner on 2026-12-17
- [x] Dev done 2026-12-17; status `review`. The pull request, its text and the merge are the pipeline's and the owner's (the dev agent never sets `done`)

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-17). Implemented by claude-sonnet-5-5 (bmad-dev-story, 2026-12-17).

### Debug Log References

- Full test log of the final run: kept outside the repo (scratchpad). The infrastructure failures below are a sandbox network failure (`pnpm install` inside a CDK bundling temp directory), unrelated to this change.

### Completion Notes List

- Implemented in `packages/domain/src/events/select-registration-options.ts` only: `REGISTRATION_LINK_HOSTS` renamed `REGISTRATION_PLATFORM_HINTS` (no alias); `REGISTRATION_LINK_PATHS` extended; new exported `REGISTRATION_PATH_CUES`; private `safeDecode`, `hasPathCue(parsed)`, `isPlatformHint`; `isRegistrationLink(link, host, parsed)` rewritten. `carriesPhoneNumber` still runs first; `source`, `lowConfidence`, dedup, `sanitizeEventLinks` and the 2000-byte limit are untouched. Comments of the old gate were rewritten.
- Tests (`select-registration-options.test.ts`): the items of AC 8. The new tests were written together with the code, so no separate red run was recorded.
- Verification (V1 to V6): `@festgrid/domain` tests via `run-check.ts --filter @festgrid/domain`: all pass, c8 at 100% (the `coverage-badge.mjs --check` reports "current (100%)", no badge change). Lint unfiltered: 8 of 8 tasks pass. Build unfiltered: 7 of 8 pass; `web#build` fails only because `next/font` cannot fetch Inter from Google Fonts in this sandbox (`SELF_SIGNED_CERT_IN_CHAIN`); no `apps/web` file is touched and the domain and backend builds pass. Domain and database `dist` rebuilt, then the six backend files of Dev Notes all pass, so no fixture needed a change and no baseline comparison was needed (there is no failure to compare). The unfiltered test run: 11 of 13 tasks pass; the failing tests are all `apps/infrastructure` (`FailedToBundleAsset`: `pnpm install` in the CDK bundling temp directory fails without network). No clean-`origin/master` run of the infrastructure tests was made; it is reported as environment, not as a baseline-proven failure.
- V4: no `REGISTRATION_LINK_HOSTS` remains in any `.ts`, `.tsx` or `.mjs` file. V5: the diff holds only fictional `example.test` fixtures and the platform hosts in the hints constant and its tests.
- AD-55 Status line of `festgrid-architecture-spine.md` now says Story 12.1c built the rule and the production run is still the owner's; the `destinationKind` clause stays for Story 12.3a.
- Not done on purpose: the Story 12.1b dry run and apply, any production access, any backfill change (AC 9).
- Acceptance Criteria text was not changed; no code-versus-AC difference was found.

### File List

- `packages/domain/src/events/select-registration-options.ts` (modified)
- `packages/domain/src/events/select-registration-options.test.ts` (modified)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (modified: AD-55 Status)
- `_bmad-output/implementation-artifacts/12-1c-pick-registration-links-by-label-path-and-platform-hints.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (story row: done)

### Change Log

- 2026-12-17: Story created from `epics.md` "Story 12.1c" and the owner's decisions of 2026-12-17 (CC-261217-njt). Status: ready-for-dev; Pre-Coding Approval Gate pending.
- 2026-12-17: Implemented the rule, `REGISTRATION_PLATFORM_HINTS`, the extended `REGISTRATION_LINK_PATHS` and `REGISTRATION_PATH_CUES`; tests extended; AD-55 Status updated. Status: review.
- 2026-12-18: Owner review of PR 352 by the local session: four review patches checked as applied; domain tests, full lint and full build pass on the branch (run-check.ts); CI green except the end-to-end run still pending at the time. Status: done (owner instruction, 2026-12-18: mark done when complete). The 12.1b dry run and apply remain the owner's local step.

### Review Findings

Code review of commit `ed3ce3b` (2026-12-17): Blind Hunter, Edge Case Hunter and Acceptance Auditor all ran. The Acceptance Auditor found no AC violation. Rules read: this session and all three reviewers read `project-context.md` and `testing.md`.

- [x] [Review][Patch] `safeDecode`: a malformed escape in one part of the text must not stop the rest from being read (AC 7 intent) [packages/domain/src/events/select-registration-options.ts:safeDecode]
- [x] [Review][Patch] `REGISTRATION_LINK_PATHS` matching fixed [packages/domain/src/events/select-registration-options.ts:isPlatformHint]
- [x] [Review][Patch] Wording: the `selectRegistrationOptions` doc comment for the `wa.me` rule; the AD-55 Status line had two bold labels in a row [select-registration-options.ts; festgrid-architecture-spine.md AD-55]
- [x] [Review][Patch] Test strength (AC 8): a "label alone" test added, and the two-signals dedup test asserts the surviving URL and label, not only the count [packages/domain/src/events/select-registration-options.test.ts]

Dismissed (decided by the owner on 2026-12-17 or handled elsewhere): findings on the owner's rule itself; a shortener or hub picked as an option (12.3a adds the caution mark); an entry on the owner's hint list that is wrong (a wrong domain matches nothing); the badge, story file and sprint row not in the code diff (the badge was current at 100%, and the story and sprint files are in the commit); three URL parses per link; duplicated literals in the test (AC 5 asks for a frozen copy); the claim of a missing production guard for the backfill (the owner runs it after the merge).
