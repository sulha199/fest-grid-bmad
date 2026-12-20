# Story 12.3a: Mark a registration option whose destination hides its target

## Story Details

- Epic: 12
- Story ID: 12.3a
- Status: done (part A merged; part B developed 2026-12-20, `review` travels with part B, `done` after a clean review in the same pull request)
- Process tier: Full (GraphQL schema change)
- Parts: A (API, merged) and B (web, slice C5b part B). **The tasks above cover part A (done); the part B tasks are in the section "Part B (web)" below.**

<!-- Created 2026-12-20 by bmad-create-story in the orchestrated slice C5b, part A (API only). Decisions applied from `mailbox/context/12.3a_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b-parta.md`). Nothing in this story merges, touches production, AWS, a secret, a paid scrape or Gemini. The Pre-Coding Approval Gate is NOT approved: the owner approves it. -->

## Story

As a visitor,
I want a warning mark when a registration link goes through a shortener or a link hub,
so that I know the page I will reach is not shown by its address.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.3a" (Sprint Change Proposal 2026-12-17, proposal 3). The dev agent changes neither `epics.md` nor the wording of an AC on its own. Each AC says which part ships it.

1. **(Part A) The field and the one function.** **Given** an option, **then** `RegistrationOptionDescriptor` gains `destinationKind` (`DIRECT`, `SHORTENER`, `LINK_HUB`), computed at read time by one function `classifyDestinationHost` in `packages/domain` from two lists: `LINK_SHORTENER_HOSTS` (`bit.ly`, `s.id`, `tinyurl.com`, `twb.nz`, `is.gd`, `t.ly`, `cutt.ly`, `rebrand.ly`, `rb.gy`, `shorturl.at`, `ow.ly`) and `LINK_HUB_HOSTS` (`linktr.ee`, `linktree.com`, `lynk.id`, `beacons.ai`, `bio.link`, `lnk.bio`, `taplink.cc`). Nothing is stored and nothing is fetched: no network call, so AD-57 and its SSRF review are not touched. An addition to a list is a one-line change with a test.
2. **(Part B, not in this batch) The caution mark.** **And** wherever the destination host is shown (the bar's trust line, the kebab rows, the sheet of Story 12.6), a `SHORTENER` or `LINK_HUB` option also shows a caution icon with an accessible name and text ("Opens another page via bit.ly" / "Membuka halaman lain lewat bit.ly"; EN and ID), never colour alone. A `DIRECT` option looks as before. The mark never blocks or delays the click; `/go/` is unchanged.
3. **(Both parts) Records and the ratchet.** **And** `DESIGN.md` ("Planned components") and `EXPERIENCE.md` get one entry each for the mark (part B), and every file that mentions the new field joins `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts`, each with its reason and the story, in its own pull request. In part A no file outside the generated ones mentions the field, so the list stays as it is; part A makes the ratchet **see** the new field (Dev Notes, "The ratchet"), so part B's files must be listed or the build fails.

**Part A only, from the decisions file (owner, 2026-12-20, slice prompt):**

4. **API only, additive.** The GraphQL change is additive (one new enum `DestinationKind`, one new output field; nothing removed). The pull request changes no `.graphql` document and no UI file under `apps/web`; the only `apps/web` file it may change is the regenerated, committed `apps/web/src/generated/graphql.ts`. `pnpm --filter web run check:graphql-skew` passes; **no exception is ever added to make it pass: stop and ask the owner.** No migration, nothing stored.
5. **Behaviour the ACs imply and the dev agent owns.** Every option has a `destinationKind` (the field is non-null): a row with no URL (`PHONE`, `WHATSAPP`, `CONTACT`, `FILE` rows) and a URL that does not parse are `DIRECT`. `DIRECT` means "not known to hide its target", never "checked and safe": no comment, test name or message may say "safe". The kind is derived from the same host the descriptor already returns (`destinationHost`), so the host a visitor sees and the kind never disagree. Matching is on a label boundary (exact host or a subdomain; `notbit.ly` and `bit.ly.example.test` are `DIRECT`), case-insensitive, and a trailing dot (`bit.ly.`) does not hide a host.

## Tasks / Subtasks

- [x] **Task 1: The classifier, pure and 100% tested (AC: 1, 5)**
  - [x] 1.1 `packages/domain/src/events/classify-destination-host.ts` (new) + `.test.ts`: `DESTINATION_KINDS`, type `DestinationKind`, `LINK_SHORTENER_HOSTS`, `LINK_HUB_HOSTS`, `classifyDestinationHost(host)` (contract in Dev Notes, "The classifier"). Reuse `isHostOrSubdomain` from `select-registration-options.ts`; write no second matcher.
  - [x] 1.2 Export it from `packages/domain/src/events/index.ts` (barrel: on a merge conflict keep **both** sides' exports). `src/public-api.test.ts` loads every barrel; change it only if it lists names. Regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves.
- [x] **Task 2: The descriptor (AC: 1, 5)**
  - [x] 2.1 `registration-option-descriptor.ts`: add `destinationKind: DestinationKind` to `RegistrationOptionDescriptor` and set it in `toRegistrationOptionDescriptor` from the `destinationHost` already computed there. Update `registration-option-descriptor.test.ts` (the exact-object test and the key list).
- [x] **Task 3: Schema, resolver types, codegen (AC: 1, 4)**
  - [x] 3.1 `apps/backend/src/schema/registration-options.graphql`: `enum DestinationKind { DIRECT SHORTENER LINK_HUB }` and `destinationKind: DestinationKind!` on `RegistrationOptionDescriptor`. `resolvers.ts` needs no edit (the existing resolver maps rows through `toRegistrationOptionDescriptor`); confirm and record it.
  - [x] 3.2 Run both codegens; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` only; the web diff is additions only. Run `pnpm --filter web run check:graphql-skew`.
- [x] **Task 4: The ratchet (AC: 3)**
  - [x] 4.1 `registration-options.read.ratchet.test.ts`: extend `MENTION` to also match `destinationKind` and `DestinationKind`; add detector self-test cases; leave `ALLOWED_READERS` unchanged (Dev Notes, "The ratchet"). Run a repository search first: no scanned non-generated file mentions either name today.
- [x] **Task 5: Backend tests (AC: 1, 4, 5)**
  - [x] 5.1 `registration-options.read.test.ts`: add `destinationKind` to `QUERY` and to both key-list assertions (the six fields become seven); new cases from Testing Requirements.
  - [x] 5.2 `registration-options.graphql.test.ts`: pin the enum `DestinationKind` to `DESTINATION_KINDS`, as the file already pins the two registration enums.
- [x] **Task 6: Records (AC: 1)**
  - [x] 6.1 Architecture spine AD-55 Status: the sentence "Story 12.3a adds `destinationKind` to the descriptor" becomes built for part A (API, date), the mark stays planned (part B). PRD: one sentence at the FR131 bullet (Section 3.19) and the Section 4.22 line "BUILT (Story 12.3 ...)": the descriptor also carries `destinationKind`; the visitor mark stays planned. `_bmad-output/project-rules/backend-database.md`: one sentence beside the registration-read sentence (the kind is `classifyDestinationHost`, read time, never stored). Say plainly what stays planned.
  - [x] 6.2 `docs/infrastructure/*`, `architecture-diagram.md`, `high-level-overview.md`: no service, queue, Lambda, database, host or library is added (CLAUDE.md section 4), so they do not change; record the check.
- [x] **Task 7: Verification (AC: all)** — V1 to V7 of the Verification Plan; record the output in the Dev Agent Record.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 (architecture and infrastructure completeness):** taken from `epic-readiness/epic-12-readiness.md` (`swept: true`, 2026-12-01): **G1-1** (deploy order: an addition ships API first, the web reader only after the API's `deploy-infrastructure` job is green; this is why the story has two pull requests), **G1-9** (the public root field already exists since Story 12.3 and its return type carries no user identifier; a new enum field changes neither), **G1-10** (analytics: the mark adds no event). Story 0.56's `check:graphql-skew` enforces G1-1. **No gap found.** **Lightweight guard:** the scope holds no new external service, no new data entity and no new infrastructure dependency (a pure function, one enum, one field), so the sweep is sufficient and no fresh Gate 1 run was needed.
- **Gate 2 (UI complexity and reusability):** run for the story as a whole on 2026-12-20 (one-shot analysis, Freya lens, with the `DESIGN.md` "Planned components" and `EXPERIENCE.md` registration excerpts passed in). Verdict: **one story, no split.** Part A has no UI. For part B the analysis recommends one purely presentational component, `DestinationCaution` (props `kind: 'SHORTENER' | 'LINK_HUB'`, `label`, optional `className`; decorative icon `aria-hidden`, the visible text is the accessible name; no hook, no state, not a button or tooltip trigger) in `packages/ui/src/features/events/`, reused by the bar's trust line, the kebab rows and the sheet through a slot on the trust line (reuse only the mark if the trust line is not already one shared component); `apps/web` builds the text with next-intl (`{host}` in EN and ID). It is a recommendation for the part B creation pass, not a decision of this batch. **No gap found; no prerequisite story.**
- **Gate 3 (foundational and cross-cutting dependencies):** from the same sweep, same guard: the story needs no i18n setup, analytics wiring, app shell or code generator that has no story (part A needs none of them; the codegen and the skew check exist). **No gap found.**
- No prerequisite story was added to `sprint-status.yaml` or `epics.md`.

### Current code state, what changes, and what must be preserved

| File | Today | This story (part A) | Must be preserved |
|---|---|---|---|
| `packages/domain/src/events/registration-option-descriptor.ts` | `RegistrationOptionDescriptor` has six fields; `toRegistrationOptionDescriptor` computes `destinationHost` as `getDestinationHost(url) \|\| null` | adds `destinationKind` from that host | the other five fields, the "no URL, no number" guarantee, `toSafeRegistrationLabel`, `maskPhoneE164`, the public id helpers |
| `packages/domain/src/events/select-registration-options.ts` | `getDestinationHost`, `isHostOrSubdomain` (label-boundary match), `REGISTRATION_PLATFORM_HINTS` | **not edited**; the new file imports `isHostOrSubdomain` | every export and its tests |
| `packages/domain/src/events/index.ts` | `export *` of the events modules | exports the new file | both sides' exports on a merge conflict |
| `apps/backend/src/schema/registration-options.graphql` | enums `RegistrationOptionType`, `RegistrationOptionSource`; `type RegistrationOptionDescriptor` (six fields); `extend type Query { registrationOptions(eventId: ID!) }` | one enum, one field | the other types and the query; nothing removed |
| `apps/backend/src/schema/resolvers.ts` (`Query.registrationOptions`, ~line 4666) | selects `id, type, label, url, phoneE164, lowConfidence`, maps rows with `toRegistrationOptionDescriptor` | **not edited** | the AD-7 ratchet reads this file's AST; the retention rule and the `activeOnly` default |
| `apps/backend/src/schema/registration-options.read.test.ts` | `QUERY` selects six fields; two assertions list six keys | seven fields | the whole existing matrix |
| `apps/backend/src/schema/registration-options.read.ratchet.test.ts` | `MENTION = /registrationOptions\|RegistrationOptionDescriptor\|RegistrationOptions/`; `ALLOWED_READERS` has two entries (Story 12.1a); `generated/` is skipped | `MENTION` also matches the new names | the two entries, `CONCERN_PATH`, every existing case |
| `ReextractionPreviewRegistrationOption` (`extraction.graphql`) | the moderator preview's own type: type, label, host, masked phone, `lowConfidence`, `source` | **not edited** (it is not the descriptor) | the preview shape and its test |

### The classifier (`packages/domain/src/events/classify-destination-host.ts`)

```ts
export const DESTINATION_KINDS = ['DIRECT', 'SHORTENER', 'LINK_HUB'] as const;
export type DestinationKind = (typeof DESTINATION_KINDS)[number];
export const LINK_SHORTENER_HOSTS: readonly string[] = [/* the 11 hosts of AC 1, in that order */];
export const LINK_HUB_HOSTS: readonly string[] = [/* the 7 hosts of AC 1, in that order */];
export function classifyDestinationHost(host: string | null | undefined): DestinationKind;
```

- **Pure and dependency-free:** it imports only `isHostOrSubdomain` (same package). No `drizzle-orm`, no Node-only module, no React, no network. It lives in `packages/domain/src/events/`: it classifies the host of an option's URL, so it is event-specific (no generic subfolder). The persistent rule on DB or Node-only logic does not trigger.
- **Contract:** `null`, `undefined`, empty or whitespace-only gives `DIRECT`. Otherwise trim, lower-case, and strip every trailing dot (`bit.ly.` is the same host); then `SHORTENER` when the host is, or is a subdomain of, a `LINK_SHORTENER_HOSTS` entry, else `LINK_HUB` on the same test against `LINK_HUB_HOSTS`, else `DIRECT`. The two lists are disjoint, so the order of the two checks is not observable. A leading `www.` needs no special case (a subdomain match covers it). Matching a subdomain is deliberate: a false positive only shows a caution mark, a miss hides one (a page on a subdomain of a link hub is still a hub page).
- **Not a security control.** It is a hint for a visitor. A new shortener that is not listed is `DIRECT` until someone adds it (a one-line change with a test, per AC 1). Look-alike or internationalised hosts match nothing and are `DIRECT`. Nothing blocks, delays or rewrites a click: the allow-list, blocklist and kill switch stay Story 12.4's `evaluateOutboundDestination`, and `/go/` is not touched.
- **Where the host comes from:** `toRegistrationOptionDescriptor` passes the `destinationHost` it computed (lower-case, no `www.`, `null` for no URL, an unparsable URL or a URL with no host). One host parser (`getDestinationHost`), never a second.
- **Why the constants live in `packages/domain` and not in `packages/shared-types`:** `shared-types` holds the closed lists that are also database enums (`REGISTRATION_OPTION_TYPES`, `..._SOURCES`). The kind is computed and never stored, so there is no database enum to pin it to; a backend test pins the GraphQL enum to `DESTINATION_KINDS` instead (Task 5.2).
- **Tests (domain, `node:test`, each its own case, c8 100% lines, statements, functions and branches):**
  - every host of both lists classifies as its kind (the real hosts may appear **only** here and in the pinned lists; every other fixture uses fictional hosts such as `tickets.example.test`);
  - both lists pinned exactly (order and content), each entry lower-case, with no scheme, path, `www.` or duplicate, and the two lists share no entry;
  - subdomain match (`go.<shortener>`, `<name>.<hub>`), `www.` prefix, upper-case input, trailing dot, surrounding whitespace;
  - near misses that must be `DIRECT`: a longer host that merely ends with a listed name without a dot (`notbit.ly`, and a host that ends with `s.id` without a dot before it), the listed name inside another host (`bit.ly.example.test`), a sibling (`tickets.example.test`), a registration platform host from `REGISTRATION_PLATFORM_HINTS`, an IP literal, `localhost`;
  - `null`, `undefined`, `''`, `'   '`, `'.'` give `DIRECT`;
  - `DESTINATION_KINDS` is exactly `['DIRECT', 'SHORTENER', 'LINK_HUB']`.

### The descriptor (`toRegistrationOptionDescriptor`)

- The row's URL never reaches the descriptor; only the derived host and the kind do. The existing serialized-output test (no URL path, query, scheme or phone digits) must still pass with the new field present.
- New cases: a `LINK` row on a listed shortener host gives `SHORTENER`; a hub gives `LINK_HUB`; an ordinary host `DIRECT`; a `PHONE` row (no URL) `DIRECT`; an unparsable URL `DIRECT`; a `mailto:` URL (empty hostname) `DIRECT`; the kind is derived from the same host the descriptor returns (a URL whose host is upper-case or has `www.`). The key-list test becomes the seven keys. The compile-time "no `url` or `phone` key" check stays.

### GraphQL, resolver and codegen

```graphql
enum DestinationKind { DIRECT SHORTENER LINK_HUB }
type RegistrationOptionDescriptor {
  id: ID!
  type: RegistrationOptionType!
  label: String
  destinationHost: String
  destinationKind: DestinationKind!
  maskedPhone: String
  lowConfidence: Boolean!
}
```

- The enum values are the domain strings, so graphql-js serializes the domain value as it is; no resolver map. The new field is **non-null**: the domain always returns one of the three values.
- **Additive only:** the web is deployed about 2.5 to 3 minutes before the API (G1-1). No web document reads the field in part A, so the early web changes nothing, and `check:graphql-skew` compares only additions. Do not reorder or rename existing fields in the schema file.
- Run `pnpm --filter backend run codegen` and `pnpm --filter web run codegen` (check the exact forms in the package scripts); commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` only. The web diff must be additions only (the enum, the field on the type). `git status` must show no other `apps/web` file and no `.graphql` document. `codegen-consistency.test.ts` and `schema-consistency.test.ts` stay green.
- **No migration.** If `drizzle-kit generate` (dry check) reports a schema change, stop and ask the owner.

### The ratchet (`registration-options.read.ratchet.test.ts`)

- AC 3 says every file that mentions the new field joins `ALLOWED_READERS`. Today the detector's `MENTION` regex would not see `destinationKind`, so a part B file could mention it with no entry and no failure. **Part A extends `MENTION`** to `registrationOptions|RegistrationOptionDescriptor|RegistrationOptions|destinationKind|DestinationKind`, so the rule is enforced from the first pull request. `ALLOWED_READERS` is **unchanged in part A**: `apps/web/src/generated/graphql.ts` (the only web file that mentions the field) is under `generated/`, which the scan skips, and no other scanned file does (repository search to be re-run by the dev agent before the edit; if a scanned file already mentions either name, stop and report: it would need an entry with a reason).
- Self-test cases to add: a snippet with `destinationKind` in an ordinary file is flagged; an allow-listed file may mention it; a metadata, share or analytics path is flagged even when listed (the existing `CONCERN_PATH` rule covers the new names because it works on the path).
- Part B adds, in its own pull request, each web file it creates that mentions the field (the query document, the component that reads the kind, the trust-line wiring), each with its reason and `12.3a`, and updates the first `deepStrictEqual` of the list.
- **Not a retention or caching change:** `Query.registrationOptions` stays uncached and public; options stay excluded from meta tags, share payloads and analytics (the ratchet still bans the field in those paths).

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch; **no migration**. `destinationKind` is computed at read time and stored nowhere.
- **Impacted fields and contracts:** domain `RegistrationOptionDescriptor` (TypeScript) ⇄ GraphQL `RegistrationOptionDescriptor` and enum `DestinationKind` ⇄ generated `resolvers-types.ts` ⇄ generated `apps/web/src/generated/graphql.ts`. Nullability: `destinationKind` is non-null in all four; `destinationHost` stays nullable (a row with no URL has no host and is `DIRECT`). Enum values: `DIRECT | SHORTENER | LINK_HUB`, one source (`DESTINATION_KINDS`), pinned to the GraphQL enum by a backend test.
- **Required TypeScript changes:** the new domain module and export; one field on the domain interface; the two generated files.
- **Backward compatibility and rollout:** additive only; deploy order **API only** (the web reader is part B, merged only after part A's `deploy-infrastructure` job is green). A stale browser tab keeps sending documents that do not select the field: they keep working. Removing the field later is not planned.
- **Verification checks:** the enum pin test, the descriptor key-list tests, the resolver test through Yoga, V4 (generated diff is additions only) and V5 (skew check).

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable mechanism, part A:** `classifyDestinationHost` is reusable logic and lives in **`packages/domain`** (pure, no DB or Node-only import, 100% unit tested). Nothing DB-coupled is added, so nothing goes to `packages/graphql-select`. **Reusable UI:** none in part A; the part B component is `packages/ui/src/features/events/DestinationCaution` (Gate 2).
- **Package rules:** no new dependency anywhere; nothing under `apps/web` except the regenerated file; no `zod`, no state library, no `ajv` (no input is validated: the host comes from the database row).
- **State management (part B, recorded for its creation):** the option list is **Server State** (React Query), read by Story 12.5a/12.6's reader; no URL state, no Zustand. The mark is derived from a field of that list and holds no state. **Loader (part B):** none of its own; the options loader is **Non-Blocking** (skeleton or absent bar until the query answers). Part A has no asynchronous process and no state.
- **i18n (part B; AD-6, `next-intl`):** the text is built in `apps/web` and passed to `packages/ui` as a prop. Locales `en` and `id`, one message with an ICU `{host}` argument: `en` = `Opens another page via {host}`, `id` = `Membuka halaman lain lewat {host}`. The key path is fixed when part B is created, inside the namespace Story 12.5's action bar already uses (the dev agent of part B must read it and list the exact key then). Part A adds no locale key.
- **Analytics (AD-5, AD-55 rule 4):** no PostHog event is added or needed; options and their kinds stay out of analytics, meta tags and share payloads (the ratchet). Part B's mark sits inside the controls that already carry `ph-no-capture` (Stories 12.5, 12.6).
- **Cloud or external service:** none; `SETUP_WALKTHROUGH.md` is not touched. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` do not change.
- **Event query DSL (AD-1/AD-2):** no event collection is retrieved; the read returns options of one event by id.
- **Three-queue architecture and AI Gateway (Gate 1 fact):** no queue message, no AI call, no extraction change. The frozen extraction prompts and schemas (Epic 11) are untouched.
- **Planned changes in flight (Epic 11 and 12 block read):** this story touches registration only; it does not touch extraction, schedules, the list query, the event card, outbound links (`/go/`, `evaluateOutboundDestination`) or geocoding.

### Previous story intelligence

- **Story 12.3 (done):** built `RegistrationOptionDescriptor`, `toRegistrationOptionDescriptor`, `Query.registrationOptions`, the `PUBLIC_ROOT_FIELDS` entry and this ratchet. Patterns to copy: the Yoga-based test with `mockUser = null` (`registration-options.read.test.ts`), rows created and removed by the test (`t.after` deletes events, the FK cascade removes options; the row-count ratchet fails the run otherwise), fixtures far from today (2001 and 2099), the schema built from the merged `.graphql` files, an enum pin test beside the table. The serialized-output test (no URL, no digits) is the safety net for any new field.
- **Story 12.1c (done):** the pinned-list pattern (`REGISTRATION_PLATFORM_HINTS` pinned exactly, "an addition is a one-line change with a test"), the near-miss tests, `isHostOrSubdomain` as the one label-boundary matcher, the clean-master baseline discipline for the backend tests. Review lesson from 12.1 and 12.1c: lists are starting points and edge cases (subdomains, near misses, boundary words) surface in review, so they are stated up front here.
- **Story 12.1c's Proposal 3 estimate:** about 40% of the qualifying links of the active events go through a shortener (21%) or Linktree (19%). That is why 12.5a waits for this story. Nothing about it is stored or backfilled: the kind is read time, so existing options get it at once when the API deploys.
- **Git:** the last commits are the slice C5b decisions file and unrelated merges (PR 361, 362); no open work touches `registration-option-descriptor.ts`, the registration GraphQL file or the ratchet. Shared files that can conflict with parallel work: `sprint-status.yaml`, `epics.md`, `packages/domain/src/events/index.ts` (keep both sides' exports), `packages/domain/src/public-api.test.ts`.

### Latest technical information

No library is added or upgraded and no external API is used, so no web research was needed. The two host lists are the owner's (proposal 3); they are not re-verified here (a wrong domain matches nothing).

### Project Structure Notes

- New domain file beside its neighbours in `packages/domain/src/events/`; schema change in the existing `registration-options.graphql` (the merged `*.graphql` glob); tests beside the code (`node:test`, `tsx --test`; domain under c8 100%; backend with the real local database and the row-count ratchet). Variance from the epic text: none.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.3a" (ACs, Deploy order, Note), "Story 12.3", Epic 12 "Order"]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md` "Proposal 3"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55 (rule 3, Status), AD-57 (no network call, SSRF review not touched)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, G1-9, G1-10]
- [Source: PRD Section 3.19 FR131 (line 396), Section 4.22 (line 1942)]
- [Source: `_bmad-output/implementation-artifacts/12-3-read-registration-options-through-a-separate-uncached-query-that-returns-safe-descriptors-only.md`, `12-1c-pick-registration-links-by-label-path-and-platform-hints.md`]
- [Source: `packages/domain/src/events/select-registration-options.ts` (`getDestinationHost`, `isHostOrSubdomain`), `registration-option-descriptor.ts`; `apps/backend/src/schema/registration-options.graphql`, `registration-options.read.ratchet.test.ts`]
- [Source: `design-artifacts/UX-festgrid-run-1/DESIGN.md` "Planned components", `EXPERIENCE.md` "Planned: Event Registration and Call to Action" (part B entries)]
- [Source: `_bmad-output/project-context.md` and `project-rules/backend-database.md`, `security.md`, `testing.md`; batch decisions `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b-parta.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (Code Organization: pure logic in `packages/domain`; the block "Planned changes in flight: Epic 11 and Epic 12" read: registration only, no extraction, list, card, `/go/` or geocoding change)
- [x] Area rules: `project-rules/backend-database.md` and `security.md` (backend schema, public field unchanged in kind), `testing.md` (domain 100%, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order) and `story-split-gate.md` (Gate 2 run; Gates 1 and 3 from the swept readiness report)
- [x] Architecture spine: AD-55 (rule 3 and Status), AD-57 (no network call), AD-7 (no new root field, no user identifier)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; no shard changes (no infra change)
- [x] PRD: FR131 (Section 3.19) and Section 4.22, one sentence each

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, never a directory)
  - `packages/domain/src/events/classify-destination-host.ts` (new) + `classify-destination-host.test.ts` (new); `registration-option-descriptor.ts` and its test (UPDATE); `events/index.ts` (UPDATE, keep both sides on conflict); `src/public-api.test.ts` only if it lists names; `docs/badges/domain-coverage.json` only if `node scripts/coverage-badge.mjs --check` reports it stale.
  - `apps/backend/src/schema/registration-options.graphql` (UPDATE); `registration-options.read.test.ts`, `registration-options.graphql.test.ts`, `registration-options.read.ratchet.test.ts` (UPDATE); `apps/backend/src/generated/resolvers-types.ts` (regenerated).
  - `apps/web/src/generated/graphql.ts` (regenerated; the **only** `apps/web` file).
  - Records: `festgrid-architecture-spine.md` (AD-55 Status), the PRD (two sentences), `_bmad-output/project-rules/backend-database.md` (one sentence), this story file (Dev Agent Record), `sprint-status.yaml` (status moves only, per the owner's answer on the status rule below).
  - **Not touched:** `resolvers.ts`, any `.graphql` document or UI file under `apps/web` or `packages/ui`, `get-event-by-slug-cached.ts`, `Query.events`, `select-registration-options.ts`, the outbound-link code and `/go/`, `ReextractionPreviewRegistrationOption`, `packages/database` (no schema, no migration), the Story 12.1b backfill script, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`, `epics.md`, `DESIGN.md`, `EXPERIENCE.md`.
- **Rule Mapping**
  - One classifier, one host parser, one boundary matcher → reuse `getDestinationHost` and `isHostOrSubdomain`; AC 1.
  - Pure logic in `packages/domain`, 100% covered, no DB or Node-only import → `project-context.md` Code Organization; `testing.md`.
  - Additive GraphQL, API only, skew check without exceptions → G1-1, Story 0.56, the decisions file.
  - No network call, nothing stored, `/go/` unchanged → AD-57; AC 1 and 2.
  - Field never leaks a URL or a number → AD-55 rule 3; the existing serialized-output tests.
  - Field not readable from meta, share or analytics paths → AD-55 rule 4; the extended ratchet.
  - Real hosts only in the two lists and their tests; fictional fixtures elsewhere; no real post URL, caption, name or number in a committed file → decisions file, public repository rules.
  - Stage named files only; merge `origin/master` into the branch before every push; the owner merges (no `--merge`, no auto-merge) → `CLAUDE.md` section 6 and the decisions file.
- **Verification Plan** (all local, all offline; the repo's own check tooling, not raw `pnpm`)
  - **V0** `scripts/cloud-db-setup.sh` before the first check (cloud session, preset `all-claude-medium`). Check the exact command forms of `run-check.ts` and `run-act-with-checks.ts` in `_bmad-output/specs/ritual-session-orchestrator/` before running them.
  - **V1** domain: test (c8 100% gate), lint with `--max-warnings 0` and build (`tsc`); `node scripts/coverage-badge.mjs --check`.
  - **V2** rebuild `packages/domain` and `packages/database` `dist`, then the backend files singly first (`registration-options.read.test.ts`, `registration-options.graphql.test.ts`, `registration-options.read.ratchet.test.ts`, `auth-surface.ratchet.test.ts`, `codegen-consistency.test.ts`, `schema-consistency.test.ts`), then the backend suite through the row-count ratchet. Compare every failure with `mailbox-runner/test-baseline.json`; **do not claim green without that comparison** and report any failure that is not in it.
  - **V3** both codegens; the web generated diff is additions only; `git status` shows no other `apps/web` file and no `.graphql` document.
  - **V4** `pnpm --filter web run check:graphql-skew` (through the check tooling). If it fails: stop and ask the owner; never add an exception.
  - **V5** backend lint including `lint:invariants`; `tsc --noEmit` for domain, backend and web; `pnpm --filter web build` (the generated file changed), through the check tooling.
  - **V6** `drizzle-kit generate` (dry check) reports no schema change; no migration file appears.
  - **V7** `git fetch origin master`, merge `origin/master` into the branch before every push (merge, never rebase), re-run V1 to V5 after the merge; `git diff --stat` shows only the files of the File Change Plan; a search of the diff finds no real-looking post URL, caption, account or event name (only the listed shortener and hub hosts in the lists and their tests).
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential, a paid scrape or Gemini; a merge of the pull request; the Story 12.1b backfill apply (slice L6 stays on hold; its script is not changed).

## Pre-Coding Approval Gate

**Approval state: APPROVED by the owner on 2026-12-20** (answered "Approve" through the root session's question, request gate-12.3a-1797734652060-1; recorded from `mailbox/context/12.3a_bmad-dev-story.md`, tracked source `decisions/s-C5b-parta.md`). Neither the root session nor the decider approved it on its own.

- [x] Scope confirmation: part A only (the enum, the field, `classifyDestinationHost` with the two owner lists, the extended ratchet, the records); no web document, no UI, no mark, no `DESIGN.md` or `EXPERIENCE.md` entry (part B); no migration; no network call
- [x] Architecture and boundary confirmation: classifier in `packages/domain/src/events/`, pure; field non-null, `DIRECT` for no URL and unparsable URL; subdomain, case and trailing-dot matching; `MENTION` of the ratchet extended with the new names, `ALLOWED_READERS` unchanged in part A; additive GraphQL; Gate 2 recommendation recorded for part B only
- [x] Testing plan confirmation: Testing Requirements and V0 to V7, including the clean-master baseline comparison and the skew check
- [x] Explicit human approval state: approved (owner, 2026-12-20)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gate 1 and 3 from the swept Epic 12 readiness report plus the guard, Gate 2 run (single story); no gap found, no prerequisite story

**Open question for the owner at this gate (a question, not a decision; from the decisions file).** The story ships in two pull requests, but the pipeline expects `review` after dev and `done` after review (`pipeline-design.md`, "Status rule for a multi-part story"). **Should Story 12.3a stay `in-progress` after the dev and the review of part A, and move to `review` and `done` only with part B?**
- **Recommendation: yes, stay `in-progress`.** Reason: Story 12.5a "Depends on" 12.3a, and a `done` row would tell the board that the caution mark exists when only the field does; `done` for the story belongs to the pull request of the code that completes it (part B), as `CLAUDE.md` section 6 says for `review` and `done`. In-progress is already on `master` through the claim, so part A's pull request carries no status change. For the pipeline this needs the line `Status after dev: in-progress` and `Status after review: in-progress` in the story's section of the decisions file (only the owner or the root, from the owner's answer, writes it); without it the script stops at `review`.
- The alternative (`done` at part A) is cheaper for the script and wrong for the board. This batch does not set `done` for the story before the owner answers.

## Part B (web): tasks, plan and gate

<!-- Added 2026-12-20 by bmad-dev-story (slice C5b part B) from `mailbox/context/12.3a_bmad-dev-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C5b-partb.md`). No code was written for part B. The part B gate below is PENDING. -->

**Scope (owner, 2026-12-20, slice prompt):** AC 2 (the caution mark) and the part B half of AC 3. No API change: no `.graphql` schema file, no resolver, no migration, no change to `classifyDestinationHost` or its lists; `pnpm --filter web run check:graphql-skew` passes with no added exception (stop and ask if it does not). The mark never blocks or delays the click; `/go/` is unchanged; a `DIRECT` option looks as before; never colour alone (icon with an accessible name plus text, EN and ID); `DIRECT` is never described as "safe". Story 12.6 (the sheet) is not built here: **12.6 must show the mark when it is built** (recorded here for its creation).

### Finding that needs the owner (recorded before any code)

AC 2 says "wherever the destination host is shown (the bar's trust line, the kebab rows, the sheet)". Read on 2026-12-20, in the code on `master`:

- The bar's trust line in Story 12.5 (`directionsTrustLine` in `apps/web/src/features/events/mapper.ts`, `EventActionPanel.tsx`) is the **Directions** trust line. It does not show a registration destination host.
- There are no kebab rows and no Register action: the registration reader is Story 12.5a (`backlog`) and the sheet is Story 12.6 (`backlog`). No public web file reads `Query.registrationOptions` today.
- The one web place that shows a registration option's host is the moderator re-extract preview (`reextract-preview-result.tsx`, `optionHost`). It reads `ReextractionPreviewRegistrationOption`, which has no kind (part A left it out on purpose: adding it is an API change).
- The event detail links (`EventDetailView.tsx`, Story 0.37 and 12.4) show a host too, but they are `event.links`, not registration options, and carry no kind.

So today there is **no public surface that shows a registration option's destination host and has the kind**. The decisions file says to add the mark "where the destination host is shown today (the bar's trust line and kebab rows)"; those places do not show it yet. The question is put to the owner together with the gate (below). Recommendation: build and test the component and its records now, wire it where the reader will exist (12.5a, 12.6) and say so.

### Part B tasks

- [x] **Task B1: `DestinationCaution`, presentational (AC 2)**
  - [x] B1.1 `packages/ui/src/features/events/DestinationCaution.tsx` (+ `.test.tsx`): props `kind: 'SHORTENER' | 'LINK_HUB'`, `label` (the text, built in `apps/web`), optional `className`; a decorative icon (`aria-hidden`) beside the visible text, which is the accessible name; tokens only; no hook, no state, not a button or a tooltip trigger, no click handler. Exported from the package barrel like its neighbours. Test: renders the text and the icon; `DIRECT` is not a possible value (type); does not render a link or a button.
  - [x] B1.2 Cases in `packages/ui/src/a11y/` (axe, keyboard: not focusable and does not capture the click of its parent control; screen reader: the text is read once) and `pnpm run test:a11y` in the package.
- [x] **Task B2: The text in `apps/web` (AC 2)**
  - [x] B2.1 One ICU message in `apps/web/locales/en.json` and `id.json`: `Opens another page via {host}` / `Membuka halaman lain lewat {host}`. Key inside the namespace of Story 12.5's action bar (the namespace that holds `directionsTrustLine`; the exact key path is read and listed here when B2 starts). A small helper in `apps/web` builds the text from the option's host and kind, and returns nothing for `DIRECT`; the web locale tests (parity of EN and ID keys) stay green.
- [x] **Task B3: The place of the mark (AC 2), owner's answer: mark only, no reader**
  - [x] B3.1 Owner's answer "Mark only, no reader": the component, helper and records are ready; no query document and no reader were added. **Story 12.5a (Register action in the bar) and Story 12.6 (the sheet) must show the mark where they show the destination host.**
- [x] **Task B4: Ratchet (AC 3)**
  - [x] B4.1 Done: `apps/web/src/features/events/destination-caution.ts` (the only non-generated, non-test file that names `DestinationKind`) is listed with reason and `12.3a`, and the first `deepStrictEqual` has the third entry. Original plan: every web file that mentions `destinationKind` or `DestinationKind` joins `ALLOWED_READERS` in `apps/backend/src/schema/registration-options.read.ratchet.test.ts` with its reason and `12.3a`, and the first `deepStrictEqual` of the list is updated. If no web file mentions the field (component and helper take a prop named for the text, not the field), the list stays and the reason is recorded here.
- [x] **Task B5: Records (AC 3)**
  - [x] B5.1 `design-artifacts/UX-festgrid-run-1/DESIGN.md` ("Planned components"): one entry for `DestinationCaution`. `EXPERIENCE.md` ("Planned: Event Registration and Call to Action"): one entry for the mark (text, never colour alone, never blocks the click, `DIRECT` unchanged, 12.6 must show it).
  - [x] B5.2 Update the part A records that say "the mark stays planned" (AD-55 Status, PRD FR131 and Section 4.22, `backend-database.md` sentence) to say what part B built and what stays planned (the placement in 12.5a and 12.6, if so decided).
- [x] **Task B6: Verification (AC: all)** V-B1 to V-B7 below; record the output in the Dev Agent Record. A keyboard-only pass is done, or "not done" is said in the pull request.

### Part B implementation plan

- **File Change Plan** (stage by name, never a directory): `packages/ui/src/features/events/DestinationCaution.tsx` and `.test.tsx` (new) and the package barrel; `packages/ui/src/a11y/` cases (new or updated); `apps/web/locales/en.json`, `id.json` (key `EventDetailsPage.destinationCautionText`; parity; shared with parallel work, merge `origin/master` before every push); a small helper in `apps/web/src/features/events/` (new) with its test; `registration-options.read.ratchet.test.ts` (UPDATE, only if a web file mentions the field); `DESIGN.md`, `EXPERIENCE.md`; the three part A records; this story file; `sprint-status.yaml` (`review` after dev, `done` after a clean review, per the owner's status rule). **Not touched:** any `.graphql` file, `resolvers.ts`, `classify-destination-host.ts` and its lists, `packages/database`, `/go/`, `evaluateOutboundDestination`, the Story 12.5 layout beyond the mark, `apps/infrastructure`, `.github/workflows`, `epics.md`, the Story 12.1b backfill script.
- **Rule mapping:** tokens only, EN and ID copy, `IconButton` only for icon-only controls (the mark is not a control) → `frontend-ui.md`; options and kinds stay out of analytics, meta tags and share payloads, the mark sits inside controls that already carry `ph-no-capture` → AD-55 rule 4; no claim of "WCAG compliant" in any text; one presentational component reused by every place (Gate 2) → `packages/ui`; text built in `apps/web`, passed as a prop (AD-6).
- **Verification Plan (part B; repo check tooling, not raw `pnpm`):** **V-B0** `scripts/cloud-db-setup.sh` once; `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt` for the web build and the infrastructure tests. **V-B1** `packages/ui` tests and `pnpm run test:a11y`. **V-B2** web tests (locale parity). **V-B3** backend ratchet file singly, then the suite compared with `mailbox-runner/test-baseline.json`; rebuild `packages/domain` and `packages/database` dist first. **V-B4** `pnpm --filter web run check:graphql-skew`, no exception ever added. **V-B5** unfiltered lint and build through `run-check.ts`. **V-B6** `git fetch origin master` and merge into the branch before every push; `git diff --stat` shows only the plan's files; no real post URL, caption or name in the diff. **V-B7** keyboard-only pass done, or "not done" said in the pull request.

## Pre-Coding Approval Gate (part B)

**Approval state: APPROVED by the owner on 2026-12-20** (answer "Mark only, no reader", the recommended option; relayed through the root session; recorded from `mailbox/context/12.3a_bmad-dev-story.md`, tracked source `decisions/s-C5b-parta.md`/`s-C5b-partb.md`, "Relayed answer 2026-12-20 (the owner): Pre-Coding Approval Gate of part B"). Neither the root session nor the decider approved it on its own. **Resolution of the finding:** build `DestinationCaution`, the text helper, the EN and ID message, the a11y cases, the `DESIGN.md` and `EXPERIENCE.md` entries and the `ALLOWED_READERS` entries (if any scanned file mentions the field). **No query document and no reader in the bar**: Story 12.5a (Register action) and Story 12.6 (the sheet) must show the mark when they are built. Status goes to `review` after dev and `done` after a clean review, in this pull request.

- [x] Scope confirmation: part B only (the component, the text, the records, the ratchet entries); no API, no `.graphql`, no sheet (12.6), no Register action (12.5a), no reader
- [x] Architecture and boundary confirmation: `DestinationCaution` in `packages/ui` (presentational), text built in `apps/web`, `{host}` in one ICU message in the action bar's namespace
- [x] Decision on the finding: mark only, no reader; placement is 12.5a's and 12.6's job
- [x] Testing plan confirmation: V-B0 to V-B7
- [x] Explicit human approval state: approved (owner, 2026-12-20)

## Testing Requirements

Domain: `tsx --test` under c8, 100% lines, statements, functions and branches. Backend: `node:test` with the real local test database as the neighbouring tests; every test removes the rows it creates (row-count ratchet); fixtures far from today. **Fictional data only:** hosts such as `tickets.example.test` with marker paths; the real shortener and hub hosts only in the two lists, their pinned-list test and (through the imported constants, never a literal) in the resolver test.

- [x] **Domain, classifier (AC 1, 5):** the case list of Dev Notes, "The classifier" (every listed host, pinned lists, subdomain, `www.`, case, trailing dot, whitespace, near misses, null and empty inputs, the constant).
- [x] **Domain, descriptor (AC 1, 5):** the cases of Dev Notes, "The descriptor"; the serialized output still holds no URL path, query, scheme or phone digits; the key list has seven keys; the "no `url` or `phone` key" compile-time check stays.
- [x] **Resolver through Yoga, no session (AC 1, 5), `registration-options.read.test.ts`:** an event with a `LINK` row on a shortener host (built from `LINK_SHORTENER_HOSTS[0]`) gives `destinationKind: SHORTENER`; a hub row `LINK_HUB`; a row on an example host `DIRECT`; a `PHONE` row `DIRECT` with `destinationHost: null`; the response has seven fields; the host and the kind agree; the serialized body still holds no URL path or query marker and no phone digits.
- [x] **GraphQL shape (AC 1, 4), `registration-options.graphql.test.ts`:** the enum `DestinationKind` has exactly the values of `DESTINATION_KINDS`; `RegistrationOptionDescriptor.destinationKind` is `DestinationKind!`; the descriptor still has no `url`, `phone`, `phoneE164`, `source`, `eventId` or user-identifier field; `Event`, `EventConnection` and the preview types still have no field of the descriptor type.
- [x] **Ratchet (AC 3), `registration-options.read.ratchet.test.ts`:** the extended detector self-test cases; the whole existing file passes unchanged otherwise (`ALLOWED_READERS` as it is).
- [x] **Alignment (AC 4):** both generated files contain the enum and the field; `codegen-consistency.test.ts` and `schema-consistency.test.ts` stay green; `check:graphql-skew` passes.
- [x] **Unhappy paths (`testing.md`):** no URL, an unparsable URL, a `mailto:` URL, a near-miss host and an empty host each have their own test.
- [x] E2E tests: none (no UI, no user flow changes in part A).
- [x] Definition of Done for Testing: a happy and an unhappy path for the new rule; the domain coverage does not drop; the badge is regenerated if it moved.

## Deliverables Checklist

- [x] `classifyDestinationHost`, the two lists and `DESTINATION_KINDS` in `packages/domain`, tested at 100%, exported
- [x] `destinationKind` on the domain descriptor and on the GraphQL type (enum `DestinationKind`), additive
- [x] Both generated files regenerated and committed (additions only); skew check passed with no exception
- [x] Ratchet extended to the new names; `ALLOWED_READERS` unchanged and the reason recorded
- [x] Backend and domain tests updated and added; clean-master baseline comparison recorded
- [x] Records: AD-55 Status, PRD two sentences, `backend-database.md` sentence
- [x] Dev Agent Record with V0 to V7 output
- [ ] Pull request opened by the pipeline (no `--merge`, no auto-merge) with a description that states: API only, additive, no migration, merging deploys the API, part B waits for this pull request's `deploy-infrastructure` job

## Out of Scope

- **Stale after part B (2026-12-20), kept as the record:** part B built `DestinationCaution`, the text, the a11y cases, the records and the ratchet entry; by the owner's answer ("Mark only, no reader") the query document and the wiring in the trust line, kebab rows and sheet stay out of this story and belong to Stories 12.5a and 12.6. The original list was: the query document that reads `registrationOptions`, `DestinationCaution` and its wiring in the trust line, kebab rows and sheet, the EN and ID text and exact locale key, the accessible name, the a11y suite cases (`packages/ui/src/a11y/`: axe, keyboard, screen reader), the `DESIGN.md` ("Planned components") and `EXPERIENCE.md` entries, the files it adds to `ALLOWED_READERS`. Part B's tasks are written when it is created (its Definition of Done includes the Accessibility line of the template). It cannot start before the readers it decorates exist (the bar's Register action is Story 12.5a, the sheet is Story 12.6): the mark's place in each is part B's question.
- The moderator re-extract preview (`ReextractionPreviewRegistrationOption` has no kind; not asked for).
- Resolving a shortener on the server to show the real host (backlog `IDEA-261217-mi7`, skipped: a network call and an SSRF review under AD-57); any change to the lists beyond the owner's 18 hosts; any block, delay or rewrite of a click; `/go/`, `evaluateOutboundDestination`, the blocklist, the kill switch.
- Phones, WhatsApp and the reveal (Stories 12.8, 12.10), the Register button (12.5a), prices, QR.
- The Story 12.1b production dry run and apply (slice L6 is on hold; the script is not changed), a migration, any production database, AWS, a secret, a paid scrape or a Gemini call, merging the pull request.

## Definition of Done

- [x] AC satisfaction (ACs 1 and 3 for the part A scope, 4 and 5; AC 2 and the records of `DESIGN.md` and `EXPERIENCE.md` belong to part B)
- [x] Required tests passing (100% domain gate, row-count ratchet, skew check; backend failures compared with `test-baseline.json`)
- [x] Lint and type checks passing for touched packages (domain, backend, web build for the generated file)
- [x] `git status` shows only the files of the File Change Plan; the only `apps/web` change is `src/generated/graphql.ts`; no migration file; `origin/master` merged before every push
- [ ] Pull request opened, not merged; the owner decides about the merge
- [x] Accessibility: not applicable to part A (no control, popup, navbar, event list or event detail is touched); part B carries it

## Completion Status

Status: in-progress after part A (see the owner's status rule). Created as ready-for-dev; ultimate context engine analysis completed on 2026-12-20: the epic and its Deploy order, the Sprint Change Proposal (proposal 3), the swept Epic 12 readiness report (G1-1, G1-9, G1-10), the batch decisions, Stories 12.3 and 12.1c (done), AD-55 and AD-57, the PRD sections, the area rules, the UX excerpts (Gate 2) and the code this story builds on (`registration-option-descriptor.ts`, `select-registration-options.ts`, the registration GraphQL file, the resolver, the read test and the ratchet) were read. No question was put to the owner at creation: every choice follows the epic text, the owner's lists or an existing pattern. **One question is left for the Pre-Coding Approval Gate** (status of the story after part A). The Pre-Coding Approval Gate was approved by the owner on 2026-12-20 (recorded in its section). **Part A dev completed 2026-12-20**; the owner answered the open question: the story stays `in-progress` after part A, `review` and `done` come with part B. **Part B dev completed 2026-12-20** (gate approved by the owner, "Mark only, no reader"): status `review`; `done` follows a clean review in the same pull request.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), orchestrated slice C5b part A.

### Debug Log References

- Raw logs in `/tmp` (not committed): `test.log` (full run), `test-be.log`, `test-web.log`, `test-infra.log`, `lint.log`, `build.log`.
- Cloud sandbox note: outbound HTTPS goes through a proxy with its own CA. `next build` (Google Fonts) and the infrastructure test (`sharp` download from the npm registry) fail with `self-signed certificate in certificate chain` unless `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt` is set. With it, web build passes; the infrastructure test still fails (see V2).

### Completion Notes List

- **Decision recorded:** Pre-Coding Approval Gate approved by the owner 2026-12-20 (decisions file, request gate-12.3a-1797734652060-1); recorded in the gate section before coding. Status rule (owner, 2026-12-20): the story stays `in-progress` after part A; `sprint-status.yaml` was not changed by this dev pass (row already `in-progress` on master).
- **Built (part A only):** `classifyDestinationHost`, `DESTINATION_KINDS`, `DestinationKind`, `LINK_SHORTENER_HOSTS` (11) and `LINK_HUB_HOSTS` (7) in `packages/domain/src/events/classify-destination-host.ts`, reusing `isHostOrSubdomain` (no second matcher); exported through the events barrel. `toRegistrationOptionDescriptor` computes the host once and passes that same host to the classifier, so host and kind cannot disagree. Non-null `destinationKind` on the descriptor; `DIRECT` for no URL, unparsable URL and URL with no host. No comment or test says "safe".
- **GraphQL:** enum `DestinationKind` and `destinationKind: DestinationKind!` in `registration-options.graphql`, additive. `resolvers.ts` was not edited (confirmed: the existing resolver maps rows through `toRegistrationOptionDescriptor`). Both codegens run; the web diff is additions only (the enum and one field); no other `apps/web` file and no `.graphql` document changed.
- **Ratchet:** `MENTION` extended with `destinationKind|DestinationKind`; self-tests added. A repository search before the edit found no scanned non-generated file naming either, so `ALLOWED_READERS` is unchanged (reason: the only web mention is the generated file, which the scan skips). Part B must list its files.
- **AC 2 / DESIGN.md / EXPERIENCE.md** belong to part B and were not touched. No AC text was changed. No code/AC differences to record.
- **Records:** AD-55 Status, PRD (FR131 bullet and the Section 4.22 BUILT line), `project-rules/backend-database.md`: one sentence each, saying the mark stays planned. `docs/infrastructure/*`, `architecture-diagram.md`, `high-level-overview.md`: checked, no service, queue, Lambda, database, host or library added, so not changed (CLAUDE.md section 4). No walkthrough or code comment went stale (the schema comment on the descriptor was updated).
- **Verification (V0 to V7), commands actually run:**
  - V0 `scripts/cloud-db-setup.sh`: ran, OK.
  - V1 domain: tests in the full unfiltered run: 2428 pass, 0 fail (c8 100% gate in the package script; `node scripts/coverage-badge.mjs --check`: "current (100%)", badge file unchanged). Lint and build through the check tool: passed.
  - V2 rebuilt `packages/domain` and `packages/database` dist; the six backend files singly (`registration-options.read.test.ts` 16 pass, `.graphql.test.ts` 5, `.read.ratchet.test.ts` 20, `auth-surface.ratchet.test.ts` 44, `codegen-consistency.test.ts` 4, `schema-consistency.test.ts` 4, 0 fail); full backend suite through the row-count ratchet (`run-check --kind test --filter backend`, baseline compared): "NO NEW FAILURES (2 baseline failure(s) ignored)": the two are `returns CAPACITY_EXHAUSTED when capacity unavailable` and `trigger-brightdata-for-target`, both listed in `mailbox-runner/test-baseline.json`. Web tests: all passed. **Infrastructure tests: 34 failures, not in the baseline, caused by the sandbox** (`FetchError: request to https://registry.npmjs.org/sharp failed ... self-signed certificate in certificate chain`); this change touches no infrastructure file, and CI (no proxy) is where they are expected to pass. Flagged for the owner, not claimed green.
  - V3 both codegens; web generated diff additions only; `git status` shows no other `apps/web` file and no `.graphql` document.
  - V4 `pnpm --filter web run check:graphql-skew`: passed (0 accepted exceptions; none added).
  - V5 unfiltered lint (includes backend `lint:invariants`) and build via `run-check`: all passed (web build with `NODE_EXTRA_CA_CERTS` for the font fetch); `tsc` for domain, backend and web is part of those builds.
  - V6 `drizzle-kit generate`: "No schema changes, nothing to migrate"; no migration file.
  - V7 `git fetch origin master` done; the merge of `origin/master` into the branch and the pull request are the pipeline's step (nothing committed or pushed by this dev pass beyond the commit below). The diff holds only the files of the File Change Plan; the real shortener and hub hosts appear only in the two lists and their tests; no real post URL, caption, account or event name.
- Domain, descriptor, resolver (through Yoga), GraphQL shape, ratchet and unhappy-path tests exist and pass (list in File List).

### File List

**Part B (web):**

- `packages/ui/src/features/events/DestinationCaution.tsx` (new)
- `packages/ui/src/features/events/DestinationCaution.test.tsx` (new)
- `packages/ui/src/features/events/index.ts`
- `packages/ui/src/a11y/wcag-automated.test.tsx`
- `packages/ui/src/a11y/wcag-keyboard.test.tsx`
- `packages/ui/src/a11y/wcag-screen-reader.test.tsx`
- `apps/web/src/features/events/destination-caution.ts` (new)
- `apps/web/src/features/events/destination-caution.test.ts` (new)
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/backend/src/schema/registration-options.read.ratchet.test.ts`
- `design-artifacts/UX-festgrid-run-1/DESIGN.md`, `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `_bmad-output/project-rules/backend-database.md` (the part A "mark planned" sentences)
- `_bmad-output/implementation-artifacts/12-3a-mark-a-registration-option-whose-destination-hides-its-target.md` (this file), `_bmad-output/implementation-artifacts/sprint-status.yaml` (status `review`)

**Part A:**

- `packages/domain/src/events/classify-destination-host.ts` (new)
- `packages/domain/src/events/classify-destination-host.test.ts` (new)
- `packages/domain/src/events/registration-option-descriptor.ts`
- `packages/domain/src/events/registration-option-descriptor.test.ts`
- `packages/domain/src/events/index.ts`
- `apps/backend/src/schema/registration-options.graphql`
- `apps/backend/src/schema/registration-options.read.test.ts`
- `apps/backend/src/schema/registration-options.graphql.test.ts`
- `apps/backend/src/schema/registration-options.read.ratchet.test.ts`
- `apps/backend/src/generated/resolvers-types.ts` (regenerated)
- `apps/web/src/generated/graphql.ts` (regenerated; the only `apps/web` file)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-55 Status)
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (two sentences)
- `_bmad-output/project-rules/backend-database.md` (one sentence)
- `_bmad-output/implementation-artifacts/12-3a-mark-a-registration-option-whose-destination-hides-its-target.md` (this file)

### Dev Agent Record, part B (web, 2026-12-20)

- **Gate:** approved by the owner on 2026-12-20, "Mark only, no reader" (recorded in the part B gate section before any code). Model: Claude Sonnet 5.5, orchestrated slice C5b part B.
- **Built:** `DestinationCaution` (`packages/ui/src/features/events/`, exported through the events barrel): a `TriangleAlert` icon (`aria-hidden`) and the visible text, `text-xs text-muted-foreground`, no state, hook, handler or tabindex, so it never blocks the click of its parent. `buildDestinationCaution` and `useDestinationCaution` (`apps/web/src/features/events/destination-caution.ts`): `DIRECT`, a null, empty or blank host give `null` (no mark). Message `EventDetailsPage.destinationCautionText` in `en.json` and `id.json`, one ICU `{host}` argument, inside the namespace that holds `directionsTrustLine`. No claim of "safe" or "WCAG compliant" anywhere.
- **Not built, by the owner's answer:** no query document, no reader, no placement. **Finding recorded:** on master no public surface shows a registration option's destination host with its kind (the bar's trust line is the Directions line; 12.5a and 12.6 are backlog). **12.5a and 12.6 must show the mark where they show the host.** The helper is not yet imported by any component.
- **Ratchet:** `destination-caution.ts` joined `ALLOWED_READERS` (reason, `12.3a`); first `deepStrictEqual` updated. No other scanned file names the field.
- **No API change:** no `.graphql`, resolver, migration or change to `classifyDestinationHost`.
- **Verification (V-B0 to V-B7), commands actually run:** V-B0 `cloud-db-setup` ran at session start; `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt` set for build and tests. V-B1 `packages/ui` `vitest run`: 2140 pass (new: 5 component cases, axe 2, keyboard 1, screen reader 1); eslint on touched ui files clean. V-B2 web helper test 5 pass (EN and ID message, no "safe"/"aman" as a word). V-B3 ratchet file singly 20 pass; full unfiltered `run-check --kind test` (log `/tmp/test-partb.log`): only `returns CAPACITY_EXHAUSTED when capacity unavailable` and `trigger-brightdata-for-target` fail, both in `mailbox-runner/test-baseline.json`; no new failure. A first backend-only run hit the 20-minute run-check cap without a summary and was repeated with a longer timeout. V-B4 `pnpm --filter web run check:graphql-skew`: exit 0, no exception added. V-B5 unfiltered `--kind lint`: 8 of 8 pass; `--kind build`: 8 of 8 pass. V-B6 diff holds only the plan's files; fixtures are fictional (`tickets.example.test`, `hub.example.test`).
- **V-B7 keyboard-only pass: NOT DONE** by a person. Only the automated jsdom keyboard case ran (no tab stop, Enter on the parent still fires); the pull request says so. Colour contrast of `text-muted-foreground` was not measured here; it is the token the trust line already uses.

### Review Findings

Round 1, `bmad-code-review` on part A (commit `ac0f7cf`, full mode against this story file), 2026-12-20, run by the pipeline child `12.3a/bmad-code-review`: **clean**. All three layers ran (Blind Hunter, Edge Case Hunter, Acceptance Auditor); 0 `decision-needed`, 0 `patch`, 0 `defer`; about 20 raw items dismissed as noise or by design (no acceptance criterion violated). The child changed no file because the owner's status rule keeps the story `in-progress`, so the pipeline stopped with "changed nothing"; the owner chose to finish by hand (decisions file, "Relayed answer 2026-12-20 (the owner): review stop"). The review child did not run the tests; the root ran the infrastructure tests again (59 of 59 pass with `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`; the 34 failures named in V2 above were the sandbox proxy certificate, not this change). The end-of-slice review of the script was not run for this batch.

Round 2, `bmad-code-review` on part B (branch diff against `origin/master`, commit `6647a0b`, full mode), 2026-12-20: Blind Hunter, Edge Case Hunter and Acceptance Auditor all ran. 0 `decision-needed`, 2 `patch`, 0 `defer`, 13 dismissed (by design, covered by an owner decision, or out of this story's reach). No acceptance criterion is violated.

- [x] [Review][Patch] The mark's text is `truncate`d, so on a narrow row the host (the last words of the sentence) can be cut off by the ellipsis, which hides the part the caution is about; let the text wrap (`break-words`) instead, and add a case with a long host [packages/ui/src/features/events/DestinationCaution.tsx:21]
- [x] [Review][Patch] `buildDestinationCaution` returns a mark for any kind except `DIRECT`; allow only `SHORTENER` and `LINK_HUB` explicitly, so an unexpected runtime value gets no mark, and add a case for it [apps/web/src/features/events/destination-caution.ts:22]

Dismissed, with the reason: bidi isolation and host normalisation (the host is the descriptor's bare, lower-case host from `classifyDestinationHost`, never a raw URL); `data-destination-kind` in the DOM (the mark sits inside controls that carry `ph-no-capture`, AD-55 rule 4, and the owner's decision says so); contrast of `text-muted-foreground` (an existing pair, the trust line uses it); `useDestinationCaution` untested and not yet used, the `t as Translate` cast, and the second `DestinationCautionProps` in `apps/web` (no caller exists by the owner's answer "Mark only, no reader"; Stories 12.5a and 12.6 wire and test the hook where they place the mark); the mark inside a `menuitem` or the name "Register Opens another page via host" (placement is 12.5a's and 12.6's, noted in `EXPERIENCE.md`); an empty label (the helper never builds one); allowlist by path only (the ratchet's design); `design-artifacts/` edited (the owner's AC 3 asks for it); the brittle locale test and the word list for "safe" (the story's own pin).

Rules read, this session: `_bmad-output/project-context.md`, `frontend-ui.md`, `testing.md`, `backend-database.md` (first 40 lines), `security.md` (first 40 lines). Blind Hunter and Edge Case Hunter: `frontend-ui.md`, `testing.md`. Acceptance Auditor: `frontend-ui.md`, `testing.md`, `backend-database.md`, `security.md`.

### Change Log

- 2026-12-20: Story 12.3a part A (API only): `classifyDestinationHost` and the two host lists in `packages/domain`; `destinationKind` on the descriptor and the GraphQL type (enum `DestinationKind`, additive); ratchet `MENTION` extended; both generated files regenerated; tests added; records updated. Status stays `in-progress` (owner's status rule); part B (web) not started.
- 2026-12-20: Code review of part A: clean (0 decision-needed, 0 patch, 0 defer). Status stays `in-progress` (owner's status rule). Infrastructure tests re-run: 59 of 59 pass with the proxy CA bundle set.
- 2026-12-20: Part B (web) planned by bmad-dev-story: tasks B1 to B6, plan, verification plan and a Pre-Coding Approval Gate (part B) added, state PENDING. No part B code written. Finding recorded: no public surface shows a registration option's destination host with its kind yet (12.5a and 12.6 are backlog); put to the owner with the gate.
- 2026-12-20: Part B (web) developed after the owner approved the gate ("Mark only, no reader"): `DestinationCaution`, the text helper and EN and ID message, a11y cases, ratchet entry, `DESIGN.md` and `EXPERIENCE.md` entries, records updated. No reader or placement: Stories 12.5a and 12.6 must show the mark. All checks green against the baseline; keyboard-only pass by a person not done. Status `review`.
