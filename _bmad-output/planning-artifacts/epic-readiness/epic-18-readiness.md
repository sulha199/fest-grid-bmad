---
epic: 18
swept: true
date: 2026-12-31
stories_covered:
  - '18.1'
  - '18.2'
  - '18.3'
  - '18.4'
  - '18.5'
  - '18.6'
batch: s-C27
---

# Epic 18 Readiness Report: Search and Filter Redesign

Gate 1 (Architecture / Infrastructure Completeness) and Gate 3 (Foundational / Cross-Cutting Dependency Completeness) from `story-split-gate.md`, run once over Stories 18.1 to 18.6 by one Winston (`bmad-agent-architect`) pass. The orchestrator checked the claims the findings rest on in the code. Gate 2 stays per story in `bmad-create-story`.

**Inputs:** `epics.md` Epic 18; spine AD-1, AD-20, AD-33, AD-58, AD-64, AD-65, AD-70 to AD-79; `project-context.md` (core and the Epic 11/12 block); `story-split-gate.md`; `docs/infrastructure/index.md` and `ci-pipeline.md`; `scout-shared-contracts.md`; `sprint-status.yaml` (Epic 16: 16.1 to 16.10 done, 16.11 in-progress, 16.12 backlog; Epic 17 done; Epic 13: 13.2 to 13.5 backlog).

## Gate 1: Architecture / Infrastructure Completeness

**No gap found.**

- **18.1 and 18.2, API layer.** Every client sends conditions through `Query.events`. The server also compiles the `filter` and `expression` arguments itself with the same domain builders. So once 18.1's server is live, 18.2's change to `buildKeywordCondition` (`packages/domain/src/events/buildEventsQueryCondition.ts`) is safe for the event lists, Scout (`build-scout-condition.ts`), the AI filter (`compile-filter-node.ts`) and older clients.
- **One field map.** There is only one, `buildEventFieldMap` (`apps/backend/src/lib/events/event-list-conditions.ts`). Both `Query.events` and Discovery's read pipeline (`lib/discovery/read-pipeline.ts`, `read-view-history.ts`) use it, and 18.1's field-map test covers it.
- **Two build details stay inside 18.1.** AD-77 binds `drizzle-where.ts`, so neither needs a story of its own:
  - The `matchCondition` descriptor of `packages/graphql-select/drizzle-where.ts` handles equality and set operators only, not `contains`.
  - The field map is built from `{ userId, pastCutoff }` only. AD-77 rule 4 needs it to know whether the outer query excludes deleted events, because the partial indexes on the event columns depend on that.
- **Indexes: migration and deploy path.** Hand-written SQL through `pnpm run generate --custom` follows an existing pattern: migrations 0065, 0106 and 0120 already use `gin_trgm_ops`. `db-migrate` runs on a push to master before `deploy-infrastructure` (`docs/infrastructure/ci-pipeline.md`). "Deploy 18.1 before merging 18.2" is written in both stories. No new infrastructure is needed.
- **18.6.** `featureId` is a GraphQL `String` checked by `isComingSoonFeatureId`. `feature_interests.feature_id` has only a length CHECK (migration 0115). So "shared-types and API first, no migration" holds. `ComingSoonDialog` is built (Story 16.5).
- **18.3 to 18.5 make no frontend bypass.** The time choices become URL state plus a pure domain builder sent as `query`. Bucket selection stays in the web mode resolver. The Next 7 days bucket stays on the server. The panel reuses the existing controls. The `Overlay-modal` tier exists (`packages/ui/src/core/overlay-z.ts`). No auth or business rule moves into the UI.

## Gate 3: Foundational / Cross-Cutting Dependency Completeness

### G3-1 (important): the catalogue version and Scout's device cache after the keyword widens. Affects 18.1 and 18.2.

- **Untracked column.** After 18.2, Scout's keyword compiles to `textSearch`, which reads `schedules.title`. That column is not in `CATALOGUE_CHANGE_COLUMNS` (`apps/backend/src/lib/events/catalogue-version.ts`) or in the `schedules` UPDATE trigger of migration 0116. An edit that changes only a schedule title would therefore not move the catalogue version, and a Scout list stored on a device (AD-72) would miss the new match.
- **Blind check.** `catalogue-version.columns.test.ts` walks columns, SQL fragments and plain objects only. A `matchCondition` closure is a function, so the test would not see the column and would pass silently.
- **Matching changes with no data change.** `buildScoutListKey` (`packages/domain/src/scout/scout-list-key.ts`) hashes the keyword text, not the compiled condition. A stored list stays valid after 18.2 unless `EVENT_SEARCH_RULES_VERSION` is raised (AD-71 rule 3). It is still 1.
- **Hand-kept field list.** `SCOUT_CONDITION_FIELDS` is kept by hand, and its domain tests assert its contents and length.
- **Owner decisions, 2026-12-31:**
  - **Track the column.** `schedules.title` counts as a catalogue change, added by Story 18.1's migration. The spine's AD-71 now carries a planned amendment that says so.
  - **Accept the deploy gap.** For the few minutes between the API and web deploys, a device can rebuild with the old matching. No client rules token is added.
- **Placement:** AC corrections to 18.1 and 18.2, applied in `epics.md`.

### G3-2 (minor): moving the weekend rule. Affects 18.3.

18.3 moves Scout's weekend rule (`packages/domain/src/scout/scout-time-window.ts`) to a place both builders use. If Scout's output changed, AD-71 rule 3 would apply. **Placement:** an AC correction to 18.3, applied in `epics.md`: the Scout builder tests pass without edits.

### G3-3 (minor): analytics continuity. Affects 18.4.

`search_submitted { query }` and `filter_applied { types, categories }` are sent only from Discovery's `apps/web/src/app/[locale]/home-content.tsx`, and 18.4 replaces that page's search and filter code. The privacy text already covers the words a user searches for, so keeping these events is not a `CLAUDE.md` section 8 trigger. A new event that carries typed text would be one. **Placement:** an AC correction to 18.4, applied in `epics.md`.

### G3-4 (sequencing, not a story gap). Affects 18.1, 18.2 and 18.4.

- **Story 16.12 (backlog)** gates `/feed` to moderators and changes the nav. 18.4 changes the Feed header and its end-to-end helpers. A Depends note was added to 18.4: once 16.12 has merged, the Feed end-to-end tests sign in as a moderator.
- **Stories 13.2 and 13.4 (backlog)** each raise `EVENT_SEARCH_RULES_VERSION` (`scout-shared-contracts.md`, section 7.2). They also edit `event-list-conditions.ts`, the same file and constant as 18.1 and 18.2. This only causes merge conflicts: each raise adds 1 to whatever value is on master when it merges. No change.

### Checked, no gap

- **i18n:** next-intl with both locales. The ACs give the English and Indonesian text.
- **Header:** `AppHeader` is a built shared component that each page renders. The user menu lives in `AppShellWrapper`. The drawer's `aboveChrome` use has one caller, `EventDiscoveryPanel.tsx`.
- **AI filter compile path:** goes through `buildKeywordCondition`, so it widens with 18.2.
- **Discovery read pipeline:** uses the same field map.
- **Widget:** renders the panel with no list query of its own, so there is no separate keyword path.
- **Story 16.11 (in-progress):** touches Scout bells, not the keyword or the list query.
- **`/settings/ai-filters`:** keeps its own coming-soon note. AD-74 rule 6 says existing messages move only in their own story, and 18.6 moves only the panel button.

## New prerequisite stories

None. Every finding is an AC correction to an existing story (no Epic 0 story, no lettered story). `sprint-status.yaml` is unchanged.

## AC corrections applied to `epics.md`

| Story | Added | Finding |
| --- | --- | --- |
| 18.1 | The migration adds `schedules.title` to the `schedules` UPDATE trigger and `CATALOGUE_CHANGE_COLUMNS`. The column test sees the columns of the `textSearch` entry. | G3-1 |
| 18.2 | `SCOUT_CONDITION_FIELDS` lists `textSearch` in place of `eventName`, `performers` and `location`. `EVENT_SEARCH_RULES_VERSION` is raised by 1 in the same pull request. The deploy gap is accepted. | G3-1 |
| 18.3 | Moving the weekend rule leaves Scout's conditions unchanged. | G3-2 |
| 18.4 | `search_submitted` and `filter_applied` are kept. A new event with typed text gets the section 8 check. Depends note on 16.12. | G3-3, G3-4 |

## Other planning edits

- `festgrid-architecture-spine.md`, AD-71: a planned amendment adds `title` to rule 5's `schedules` list. It records that 18.1 builds it, that 18.2 raises the rules version, and that the owner accepted the deploy gap (2026-12-31).
- Not changed: `scout-shared-contracts.md` (section 3.3, the `SCOUT_CONDITION_FIELDS` list). That is Epic 16's frozen contract; Story 18.2 changes the code list, and its AC records the change.

## Amendment, 2026-12-31: stories merged

`sprint-change-proposal-2026-12-31-merge-epic-18-stories.md`: Story 18.3 is merged into 18.2 and Story 18.6 into 18.5, with no change to their acceptance criteria. The findings above stay valid: read "18.3" as 18.2 (finding G3-2) and "18.6" as 18.5 (part A is its API half).
