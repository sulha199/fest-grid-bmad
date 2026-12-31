---
project_name: 'festgrid'
baseline_commit: 198301f0757cfed0df2316ac947793691ff189e9
user_name: 'shulha'
date: '2026-08-01T00:00:00Z'
status: 'complete'
rule_count: 65
optimized_for_llm: true
sections_completed:
  - 'technology_stack'
  - 'critical_implementation_rules'
  - 'code_quality_rules'
  - 'testing_rules'
  - 'development_workflow_rules'
  - 'critical_dont_miss_rules'
---

# Project Context for AI Agents

_This file contains critical rules and patterns that AI agents must follow when implementing code in this project. Focus on unobvious details that agents might otherwise miss._

---

## Project Rules Index (read first)

This file is the core and the index. The rules for each area live in `_bmad-output/project-rules/`. The files listed for the paths in scope are **mandatory reading** before you edit, review or write a story about those paths. The area files hold each rule in short form with an ID (`[BD-15]`, `[FE-26]`); the full text is in `_bmad-output/project-rules/detail/` under the same ID (accessibility is `[FE-26]` in `frontend-ui.md`, testing rules are in `testing.md`). Detail files are **not** mandatory reading: `grep` the ID and read that line before you change the code the rule covers. A new or changed rule goes into both: at most two sentences in the area file, everything else (reasons, dates, limits, edge cases) in the detail file. `scripts/project-rules-check.py` fails when an area file grows past its limit or an ID has no detail entry.

| Touched path | Read before editing or reviewing |
| --- | --- |
| `apps/backend`, `apps/infrastructure`, `packages/database`, `packages/graphql-select` | `_bmad-output/project-rules/backend-database.md` and `_bmad-output/project-rules/security.md` |
| `apps/web`, `packages/ui`, `packages/visual-audit`, `packages/analytics` | `_bmad-output/project-rules/frontend-ui.md`; also `security.md` when the `apps/web` code touches auth, user data or API routes |
| `packages/domain`, `packages/shared-types` | this file only |
| `packages/eslint-config`, `packages/typescript-config`, `packages/testing-config` | this file only (Code Quality & Style Rules); also `testing.md` for `testing-config` |
| Writing or changing tests, in any package | `_bmad-output/project-rules/testing.md` |

A story that spans areas reads every file for every area it spans, at story creation, development and review alike.

## App Name
The application name is "FestDaily" (previously "FestGrid"). All instances of "FestGrid" in legacy documentation should be treated as "FestDaily" in implementation. Do not raise issues for renaming "FestGrid" to "FestDaily".

## Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)

The owner approved `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` on 2026-11-27 (Epic 11 Extraction and honest dates, Epic 12 Registration, CTA bar and prices; 32 stories in `epics.md`, all `backlog`). None of it is built yet; the PRD, UX and spine mark every new rule **PLANNED**.
- **Read the proposal before changing any of:** the extraction prompt or response schema (every change goes through the replay gate of Story 11.2, AD-61: the tool is built, `apps/backend/scripts/run-extraction-replay-gate.ts`, run locally by the owner; docs in `docs/infrastructure/extraction-accuracy-eval.md`); schedule columns; the list query (`Query.events`), sorting and the temporal filter; the highlight and the event card; registration, the CTA bar, prices and outbound links (`/go/`); location geocoding and default-location inheritance.
- **Ask the owner** before doing anything that contradicts the plan.
- **Story 11.34 changed the main prompt (replay gate 2026-12-26, accepted by the owner).** It adds the optional schedule field `datePrecision` (`day` | `month`), rule `4e` and two ROUNDUP HANDLING clauses; code (`applyMonthPrecision`, `packages/domain/src/events/`) makes a `month` row one whole month with no times in `processAiJob`, `processExtractionStep` and `generateReextractionPreview`, never in the correction job. The main fingerprint is `16e171de2516c251+c983ca972abd9748`; the second-call and tier-call fingerprints did not move.
- **Story 11.27 changed the main prompt through the replay gate (2026-12-24: set of 22 posts PASS; set of 16 posts FAIL, accepted by the owner, `BUG-261224-tqr`).** It added the `PARENTING` and `NATURE_AND_ADVENTURE` categories (`ACTIVITY` is set by code from `participationMode`, not by this prompt), so the RC below is no longer byte-frozen; the fingerprint recorded in `extraction-fingerprints.ts` is the reference (the second call and the tier call are unchanged). Never edit the main prompt without the gate.
- **Story 11.39 changed the post-extraction (second) call through the replay gate (2026-12-29: verdict PASS on 72 posts, 6 runs).** Arms S and X now also answer `publicService`; code adds the `PUBLIC_SERVICE` event type from it. The new `secondS` and `secondX` fingerprints are in `extraction-fingerprints.ts`; the main and tier calls did not change. The owner accepted a labelled recall of 6 of 12 (no false positive): a post the main call finds no event in cannot get the type.
- **Resliced 2026-12-12** (`sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`, approved): the main prompt (RC) and the post-extraction call (v4 arms S and X, per-event tier call v3) are **frozen**; Story 11.4 ports them as they are, with a fingerprint ratchet over system text, response schema, model ID and `maxOutputTokens` (fingerprints in AD-60 and AD-61). Never edit those prompts or schemas without the gate (FR141). `events.price_tiers` becomes `events.event_tiers` in Story 11.4's migration. Every story in `epics.md` carries a process tier (Full, Light, Small).
- **Taken:** AD-55 to AD-62 (AD-63 reserved for Event Groups) and epic numbers 11, 12 and 13 (11.17 stays unused: its cover story was skipped 2026-12-13, `IDEA-261124-8jo`; Epic 14 is proposed for PR 315, Epic 15 is Personalized Discovery, AD-64 to AD-69; Epic 16 is Scout, reserved 2026-12-25, FR157 to FR166 and AD-70 to AD-75). Pick the next free numbers for anything else.
- **Extraction prompt and schema (built by Story 11.1):** they live in `apps/backend/src/lib/ai-processor/production-extraction-variant.ts`. Change them only through a variant and the Story 11.2 gate, never inline in `build-gemini-request.ts`. `build-gemini-request.request-lock.test.ts` locks the whole production request byte for byte (its fixtures change only in the story that changes the prompt on purpose).
- **Data scripts:** Epic 11 backfills and sweeps use the active-event selector (`buildActiveEventCondition`, `selectActiveEventIds`) and the data-script harness of Story 0.55 (dry run by default, `DATA_SCRIPT_WRITER_DATABASE_URL` for `--apply`, rollback file; updates and, since Story 12.1b, inserts of rows the script names with ids it made itself, a scoped exception to database-generated ids, see `docs/infrastructure/3-database.md`). Story 11.11 adds a second script, `backfill-active-events.ts` (stage, flags, highlight, core name, activity type and tiers of active events, updates only), run through the same harness, and the operator script `apps/backend/src/backfill-race-pack-links.ts` (not a harness script: it merges or suggests through the Story 11.10 matcher). Story 11.15 adds the third script, `backfill-active-events-reread.ts` (facts, highlight, core name, activity type, tiers and schedule performers from a local re-read, only where empty), which reads the answer files written by the operator script `apps/backend/scripts/layer2-reread.ts` (it spawns the local `claude -p`; local only, no Lambda imports `lib/layer2/`). Story 11.16 adds two more definitions, `clear-online-only-pins.ts` and `regeocode-never-attempted-pins.ts` (the four columns of a pin move together; active schedules only), and the operator script `apps/backend/scripts/pin-repair-geocode.ts` that writes their answer files (local only, no Lambda imports `lib/pin-repair/`).
- Remove this block when Epics 11 and 12 are done (Epic 13 has its own rules in AD-63).

## Reference Documents

The following documents contain detailed specifications, architectures, and design definitions for the project. Ensure you read only the required ones when it matters.

### Planning & Requirements
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`

### Architecture & Infrastructure
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` *(1,000+ lines, but uniformly organized as one `### AD-N: Title` section per decision — when a rule above cites a specific AD (e.g. "see Architecture Spine AD-17"), run `python3 scripts/md-outline.py find "^AD-17:" _bmad-output/planning-artifacts/festgrid-architecture-spine.md` to get that section's exact line range, then read only that range, instead of loading the whole file. Only load it in full when the task genuinely requires cross-checking against every architectural decision at once, e.g. an epic-wide readiness sweep.)*
- `docs/infrastructure/index.md` *(sharded — read the relevant section file under `docs/infrastructure/` only when the task touches that layer)*
- `SETUP_WALKTHROUGH.md` *(Read only if you need to read/write related to deployment/setup to save token usage)*

---

## Technology Stack & Versions

*   **Monorepo:** `pnpm` and `turbo`
*   **Language:** `TypeScript 6` (Strict mode enabled)
*   **Frontend:** `Next.js 15+`, `React 19`
*   **Backend:** Serverless on AWS (`API Gateway`, `Lambda`, `SQS`, `EventBridge`)
*   **Database:** `Supabase` (PostgreSQL) with `Drizzle ORM`
*   **Analytics & User Interactions:** `PostHog` (for product analytics, session replay, and feature flags)
*   **Push Notifications:** `Firebase Cloud Messaging (FCM)`
*   **Shared Code:** Workspace packages (`@festgrid/shared-types`, `@festgrid/typescript-config`, `@festgrid/eslint-config`, `@festgrid/ui`, `@festgrid/analytics`)
*   **Linting:** `ESLint` extending global flat configurations in `packages/eslint-config`
*   **UI Component Library:** `Shadcn/ui` (built on Radix UI and Tailwind CSS) - all reusable UI components must be placed in the `@festgrid/ui` package.

## Critical Implementation Rules

### Database & Performance

- **Migration journal `when` must be strictly increasing** (added 2026-10-31, BUG-095): drizzle applies a migration only if its `packages/database/migrations/meta/_journal.json` `when` is newer than the newest one already recorded in the database, so an entry not newer than an earlier one is skipped silently on any database that already ran the earlier one (a fresh local/CI database applies everything and hides it). 0056 was skipped on prod this way and is re-applied by 0086. Never hand-set a `when`: generate entries with `drizzle-kit generate` (`pnpm run generate --custom --name=<slug>` for a data migration; a `--` before the flags makes it report "no schema changes"). `migrations-journal-order.ratchet.test.ts` in `packages/database` enforces the order, with 0056 as its one named exception.
- **Connection Pooling (added 2026-08-27, incident fix):** Production `DATABASE_URL` **must** use Supabase's transaction-mode pooler (port `6543`) with `prepare: false` on the `postgres()` client (`apps/backend/src/db/client.ts`) — never the session-mode pooler (port `5432`), which caps total concurrent Lambda connections at a low `pool_size` and gets exhausted by routine post-login query bursts. See `docs/infrastructure/3-database.md` and `docs/infrastructure/incidents/2026-08-27-connection-pool-exhaustion.md`.

- **Soft-Delete Convention:** Tables that support removal **must** use a `deletedAt: timestamp | null` column, default every query to `deletedAt IS NULL`, and index hot lookup columns with a **partial index** scoped to that condition (never a bare index on `deletedAt`). Soft-delete mutations take an explicit `action: SoftDeleteAction!` (`DELETE`/`RESTORE`) argument. **See Architecture Spine AD-8** for the exact table list/exclusions, current per-resolver (not yet centralized) enforcement state, and the `drizzle-kit`-drops-the-WHERE-clause workaround.

### Security

- **Credential Management:** Important credentials (e.g. `DATABASE_URL`, API keys) **must** be stored securely in `.env` files and never be hardcoded or have fallback default values in code.
- **User API Key Encryption:** All user-provided API keys (BYOK) **must** be stored encrypted at rest in the database. The application **must** use a dedicated, secure service like AWS KMS for managing encryption keys. Keys will be decrypted in memory by a trusted service (e.g., an AWS Lambda function with specific IAM permissions) only when needed to make an external API call, and never logged or stored in plaintext.

- **Every GraphQL `Query`/`Mutation` must authorize up front, or be declared public (added 2026-11-04, AD-7):** A new root field's resolver, written inline in the domain module under `apps/backend/src/schema/resolver-modules/` (`resolvers.ts` only composes those modules; do not add fields to it; a test that scans resolver code reads them through `lib/test-support/resolver-source.ts`), calls `requireAuth(context)` or `requireModerator(context)` as a top-level statement, before its first `await` and with no `if`, loop, `switch`, `return` or `throw` ahead of it (the ratchet reads statement shapes, so `if (x) return data; requireAuth(context)` fails; it does not model a full control-flow graph, so keep the guard first in practice). Never read `context.user` yourself, never accept a `userId`/`ownerId` argument, and never wrap the call in a `catch` that ignores it or returns data (a `catch` may only `throw` or return nothing). A field that is meant to be reachable without a session is added to `PUBLIC_ROOT_FIELDS` in `apps/backend/src/schema/auth-surface.ratchet.test.ts` with a reason and a source (story, PRD section or AD); that is a product decision, so ask rather than add it to make the test pass. A public field's return type, and everything reachable from it, must not carry a user identifier (`ownerUserId`, `createdByUserId`, ...): return a public type without it, as `Query.widgetById` returns `PublicWidget` and not the owner-facing `Widget`. The ratchet's failure message names the resolver and the fix.

### General Architecture

- **TypeScript Strict Mode:** All code **must** be compliant with strict TypeScript.
- **Path Aliases:** Use monorepo path aliases (e.g., `@festgrid/shared-types`) for all internal package imports.
- **Adapter Pattern:** Use an adapter pattern for all external AI services (e.g., Gemini) to ensure modularity.

### Code Quality & Style Rules

- **Code Organization (Domain vs UI):** Pure, framework-agnostic business logic **must** live in a dedicated `packages/domain` package. Within this package, logic should be organized into sub-folders by domain area (e.g., `/events`, `/users`, `/subscriptions`). 
  - **CRITICAL RESTRICTION:** Absolutely NO React code (including hooks, UI state, or React imports) is allowed in `packages/domain`. This package may be imported by Node/Backend stacks (e.g., AWS Lambda), and importing React will bloat or break backend bundles.
  - Any reusable React hooks (e.g., `useInfiniteScroll`, `useListContext`) or stateful UI logic must be placed inside `packages/ui/src/hooks/` or co-located with their UI components.
  - **CRITICAL RESTRICTION:** Logic placed in `packages/domain` must be pure and dependency-free of any DB/ORM-specific modules (e.g. `drizzle-orm` table/column types, a DB client/schema) or other Node-runtime-only dependencies (`fs`, `net`, `dotenv`, a raw DB driver, etc.) — `packages/domain` is only guaranteed Node/backend-safe (see above), not frontend-safe, and an undocumented DB/Node dependency risks bloating or breaking a future frontend import. If a piece of logic is inherently DB/ORM-coupled, it does not belong in `packages/domain` — put it in `apps/backend` or an existing backend-only package instead (e.g. `packages/graphql-select`, which holds Drizzle-query-building utilities like `buildOptimizedDrizzleSelect`).
  - When the portable logic/types being placed in `packages/domain` represent a generic, cross-entity mechanism (e.g. a query DSL, a pagination shape, a validation pattern) rather than logic specific to one domain entity, organize them into a generic subfolder (e.g. `packages/domain/src/query/`) instead of nesting them under a single entity's folder (e.g. `/events/`), so the mechanism reads as reusable across other entities (e.g. reports, subscriptions) rather than events-specific.
- **UI Components & Scalability:** All reusable UI components (e.g., Shadcn/ui components, custom generic components) **must** be created in a dedicated `packages/ui` workspace package. To ensure scalability and ease of future migration (if we need to break the UI into separate packages), components **must** be strictly organized by role within `packages/ui/src/`:
  - **Core Primitives:** Place generic, domain-agnostic components (e.g., Shadcn `Button`, `Card`, generic `MultiSelect`) in `packages/ui/src/core/`.
  - **Domain Features:** Place domain-specific reusable components in `packages/ui/src/features/<domain>/` (e.g., `packages/ui/src/features/events/EventCard.tsx`, `packages/ui/src/features/events/FilterHub.tsx`, `packages/ui/src/features/auth/GoogleLoginButton.tsx`).
- **Shared Linting & TypeScript Base Configurations:** All workspace packages **must** extend the global linting flat configurations from `@festgrid/eslint-config` (inside `packages/eslint-config`) and TypeScript configurations from `@festgrid/typescript-config` (inside `packages/typescript-config`).
- **A lint rule extending `base` cannot fail a build (added 2026-11-04):** `packages/eslint-config/base.js` loads `eslint-plugin-only-warn`, which patches ESLint for the whole process and downgrades every `error` to a warning, so a rule set to `"error"` in a config that extends `base` prints a warning and `eslint` exits 0 (only `--max-warnings 0` turns warnings into a failure, and `apps/backend` carries ~1,400 warnings of backlog, so it cannot take that flag yet). An Architecture Spine rule that must break the build is therefore declared in a **separate invariants pass**: a second config built with `invariantsConfig()` from `@festgrid/eslint-config/invariants` (it never imports `base`, so `only-warn` is never loaded), run by a `lint:invariants` script chained onto the package's `lint` script. The pass ignores inline `eslint-disable` comments by design: an accepted exception is a change to that config, visible in review. Backend today: `apps/backend/eslint.invariants.config.mjs` enforces AD-8 rule 2 (no hand-written `isNull(table.deletedAt)`; use `activeOnly(table)`), proven by `apps/backend/src/eslint-enforcement.test.ts`, which spawns the real command and asserts a non-zero exit. Do not add an enforcement rule only to an `eslint.config.mjs` that extends `base`.

### Development Workflow Rules

- **Legal documents upkeep (added 2026-12-25):** a `bmad-quick-dev` run, or a story moving to `review` or `done`, that changes what the Terms of Service or the Privacy Policy say (personal data, vendors, cookies and storage, retention, sign-in, notifications, AI use, data sources, user content, payment) updates `apps/web/content/legal/{terms,privacy}.{en,id}.md` in the same pull request; otherwise it records `Legal docs: no change`. The full trigger list is in the root `CLAUDE.md`, §8 "Legal Documents Upkeep", which also says when the separate legal version `CURRENT_LEGAL_VERSION` (`packages/domain/src/consent/`) is raised (a material change only; it is not `lastUpdated`).
- **Pull Request Template:** The PR template **must** include a mandatory checklist item: "[ ] I have confirmed that any new complex business logic has been moved to the `packages/domain` package and is 100% unit tested."

---

## Usage Guidelines

**For AI Agents:**

- Read this file before implementing any code.
- Follow ALL rules exactly as documented.
- When in doubt, ask for clarification.

**For Humans:**

- Keep this file lean and focused on rules AI agents might miss.
- Update when the technology stack or core patterns change.
- Review quarterly to remove rules that have become obvious or obsolete.

_Last Updated: 2026-11-27T00:00:00Z_
