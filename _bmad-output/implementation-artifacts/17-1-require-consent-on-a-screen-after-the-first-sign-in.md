# Story 17.1: Require consent on a screen after the first sign-in (API part)

## Story Details

- Epic: 17 (Public Launch Readiness)
- Story ID: 17.1
- Story key: `17-1-require-consent-on-a-screen-after-the-first-sign-in`
- Status: ready-for-dev
- Process tier: Full
- Scope: **API, database migration and seed only.** The screen, the sign-in links, the Settings confirmation, the flag rule and the legal text are Story 17.1a (`17-1a-show-the-consent-screen-and-opt-in-on-the-web`). No change under `apps/web` except the regenerated `apps/web/src/generated/graphql.ts`.
- Depends on: none. The API parts of 15.7 to 15.10 are on `master` (`personalization-controls.ts`, `read-discovery-settings.ts`, `daily-user-rebuild.ts`, `Mutation.updateUserSettings`).
- Blocks: 17.1a (it needs this API deployed first: Vercel deploys before the API, and the check of Story 0.56 rejects web documents that the deployed schema lacks), and 17.3 (both edit `resolvers.ts`: merge 17.1 first).
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-17.1.md`, sections "For every story in this batch" and "Story 17.1" (tracked source; the batch's disposable extract is not cited). The owner approved the readiness decisions D1 to D9 of Epic 17 (2026-12-27).
- Working branch: `claude/p-17.1` (no Vercel preview: nothing the web renders changes). The owner merges the code pull request; no `--merge`, no auto-merge.
- Run beside it: web batch `s-C17-web` (do not touch its branch or its stories).

## Story

As a user,
I want my acceptance and my personalization choice recorded and enforced by the server,
so that nothing about me is used without my knowledge.

## Acceptance Criteria

Source: `epics.md`, "Story 17.1" (eleven criteria, spelled out and numbered here), AD-76 (all four rules), AD-68 (default false), AD-69 rules 1 and 5, PRD 3.21 and 3.24 (FR167, FR168), `epic-17-readiness.md` (G1-1 to G1-7, G3-3, decisions D1 to D3 and D8), the sprint change proposal `sprint-change-proposal-2026-12-27-public-launch.md` (CC-261227-6ji).

1. **The status, decided by the API (AD-76 rule 1).** A new `consent.graphql` adds `Query.myConsentStatus: ConsentStatus!` with `legalVersion: Int!` (the current constant), `termsAccepted: Boolean!` (an active `TERMS` row whose `legal_version` is at least the current one) and `personalizationConsented: Boolean!` (an active `PERSONALIZATION` row). The resolver starts with `requireAuth(context)`, takes the user id from the context only, and reads with one statement on `user_consents`; the answer is computed by a pure function of `packages/domain` (AC 2). The type carries no user identifier. The web only shows what this says.
2. **One legal-version constant, separate from `lastUpdated`.** `packages/domain/src/consent/` holds `CURRENT_LEGAL_VERSION` (a positive integer, value `1` at launch), `CONSENT_KINDS` (`TERMS`, `PERSONALIZATION`) with its type, and the pure `evaluateConsentStatus({ rows, currentVersion })` (rows are `{ kind, legalVersion, withdrawnAt }`). They are exported from the barrel and covered 100% (lines, statements, functions, branches). The constant is raised only for a material change that users must accept again; a typo or a clarification raises the documents' `lastUpdated` only. **`CLAUDE.md` section 8 gets one new bullet saying so** (what counts as material, where the constant lives, that raising it asks every user for the required box again and leaves the personalization choice alone), and `_bmad-output/project-context.md` (the "Legal documents upkeep" rule) gets one sentence that points to it (decision D3).
3. **Accepting writes one row per accepted kind.** A new mutation `acceptConsent(input: AcceptConsentInput!): ConsentStatus!` (input: `legalVersion: Int!` echoed from the status, `personalization: Boolean` nullable, `adultConfirmed: Boolean` nullable) writes, in one transaction, one `user_consents` row of kind `TERMS` with the legal version and the time, and one of kind `PERSONALIZATION` only when the answer is `true`. **The personalization answer is nullable, and `null` changes nothing**: accepting a new legal version never turns the choice on or off and never writes or withdraws a `PERSONALIZATION` row. No birth date, no age and no other personal value is stored (`adultConfirmed` is a check at the moment of the call, never stored on its own). The input `legalVersion` must equal the current constant, else the call fails with `extensions.code: 'LEGAL_VERSION_MISMATCH'` and writes nothing (the user accepted a text that is no longer the current one; the web reloads the status). Accepting the same version twice is idempotent (one active `TERMS` row per user and version; no error, no duplicate). Accepting while an older `TERMS` row exists adds a row; the old one stays (history is kept, AD-76 rule 3).
4. **Personalization on needs the 18+ confirmation and an active consent, in the same transaction as the setting (AD-76 rules 3 and 4).** For both `acceptConsent(personalization: true)` and `updateUserSettings(personalizationEnabled: true)`:
   - the call must carry `adultConfirmed: true`, or an active `PERSONALIZATION` consent must already exist; otherwise it is refused with `extensions.code: 'CONSENT_REQUIRED'` and nothing changes (not the setting, not a row, not a bucket);
   - with `adultConfirmed: true` and no active consent, a `PERSONALIZATION` row (current legal version, the request time) is written **in the same `db.transaction` as the `user_settings` update**; with an active consent already, no second row is written (one active `PERSONALIZATION` row per user: a different version never makes a second one);
   - turning it **off** (`updateUserSettings(personalizationEnabled: false)`, any value of `adultConfirmed`) sets `withdrawn_at` (the request time) on the user's active `PERSONALIZATION` row in the same transaction as the setting and the bucket delete that exist today; a repeated off withdraws nothing more and writes nothing; turning it on again later writes a new row (the withdrawn one stays);
   - `acceptConsent` with `personalization: false` is an explicit "off": it does what the line above says; with `null` it touches neither the setting nor the consent;
   - every statement of those transactions runs on `tx` and the lock `lockUserDiscoveryState` stays the first statement where `personalizationEnabled` changes (the existing rule of Story 15.10 and its ratchet); an accept that carries no personalization answer (terms only) takes no discovery lock and creates no `user_discovery_state` row;
   - the server switch is not read here (as in Story 15.10: an opt-out and a record are accepted whatever the switch says; the web decides whether the box is shown).
5. **New input fields are optional in the schema and enforced in the resolver (deploy skew).** `UpdateUserSettingsInput` gets `adultConfirmed: Boolean` (nullable, no `!`); `AcceptConsentInput.personalization` and `.adultConfirmed` are nullable. The refusal of AC 4 lives in the resolver and the functions it calls, not in the schema. **Until Story 17.1a ships, the Settings switch of Story 15.10 is refused for "on"** (it sends no `adultConfirmed`; accepted, owner decision; the web's existing documents are not edited).
6. **Personalization is off by default in all three places, and their tests change with them.** (a) `userSettings.personalizationEnabled` in `packages/database/schema.ts`: `.default(false)` (the column default is changed by the migration of AC 7); (b) `DISCOVERY_SETTINGS_DEFAULTS.personalizationEnabled` is `false` (`lib/user-settings/read-discovery-settings.ts`; `keepViewHistory` stays `true`); (c) `COALESCE(us.personalization_enabled, false)` in `selectDueFrequentUsers` (`lib/discovery/daily-user-rebuild.ts`). The comments that say "default true" (schema, `user-settings.graphql`, the settings reader) say false. A user with no settings row reads `false` through `readDiscoverySettings` and through `mySettings`.
7. **The migration.** Two migrations generated by `drizzle-kit` and checked in (AD-3; never a hand-set `when`): a **schema** migration (the new table with its CHECKs, indexes and row level security, and `ALTER COLUMN personalization_enabled SET DEFAULT false`) and a **custom data** migration (`pnpm run generate --custom --name=<slug>`) that, in this order: (1) sets `user_settings.personalization_enabled = false` for every existing row; (2) deletes every row of `discovery_buckets` that has a `user_id` (the anonymous bucket, `user_id IS NULL`, stays); (3) sets `user_discovery_state.open_days` and `discovered_ids` to empty arrays (`'{}'::date[]`, `'{}'::uuid[]`, never NULL). It is idempotent (a second run changes nothing). **The owner approved this criterion knowing that it removes production data for good** (only internal accounts exist so far; decisions file): the dev does not ask again and does not add a backup step. It touches no other table: not `event_views`, not `event_not_interested`, not `reset_at`, `inputs_changed_at` or the budget columns.
8. **Off means date order and nothing written.** For a user whose setting is off (a new user, a migrated one, one who opted out): `Query.discovery` answers `source: DATE`, no personal build runs, and no bucket row, no `discovered_ids` entry and no `open_days` entry is written, with or without a settings row. This holds through the existing gate (`isPersonalizationOnFor`, `recordDiscoveryRead`'s `personalizationOn`, the daily run's selection); AC 6 flips its default, and a test proves it for a user with **no** settings row (no statement writes `user_discovery_state` or `discovery_buckets`).
9. **At launch the API does not refuse other writes of an account that has not accepted the terms (owner; `FIND-261227-s2r`).** No resolver other than the ones of AC 4 reads `user_consents`. A test proves that an account with no consent row can still run an ordinary signed-in write (for example `updateUserSettings` without `personalizationEnabled`, and a favorite). Server-side enforcement of the terms stays on the backlog row.
10. **Row level security and authorization.** `user_consents` has `ENABLE ROW LEVEL SECURITY` in its migration and no policy (server-only, like the discovery and Scout tables); `row-level-security.test.ts` lists it in `SERVER_ONLY_TABLES` with a seeded row of user A; `docs/infrastructure/3-database.md` lists it. **Every new field starts with `requireAuth(context)`** (`myConsentStatus`, `acceptConsent`); neither is added to `PUBLIC_ROOT_FIELDS`; `auth-surface.ratchet.test.ts` stays green with no edit.
11. **The seed.** `packages/database/seed.ts` gets `FIXTURE_USER_CONSENTS`: one `TERMS` row for each of the two fake-auth accounts (the first `moderator` and the first `user` of `FIXTURE_USERS`; fake auth takes those two), with `legalVersion` taken from `CURRENT_LEGAL_VERSION` (never a literal, so raising the constant does not put the screen in front of the end-to-end specs), inserted in `seedDatabase` after `users`; `FIXTURE_COUNTS.userConsents` follows and `seed.integration.test.ts` asserts it. Personalization stays off for the fixtures.
12. **One writer, ratcheted.** Only `lib/consent/consent-store.ts` writes `user_consents` (insert and update), and `user_settings.personalization_enabled` is set to `true` only through the one transaction function of AC 4. A source-scan ratchet with negative controls (style of `personalization-controls.ratchet.test.ts`) fails otherwise; the existing `personalization-controls.ratchet.test.ts` is extended for the new argument and keeps its rules (lock first, one transaction, no `process.env`, no `Promise.all`).
13. **Data and logs.** Nothing is logged with a user id, a version history or a count; a log line holds the action (`ACCEPTED`, `PERSONALIZATION_ON`, `PERSONALIZATION_OFF`, `REFUSED`) and the duration only. Account deletion needs no code: both FKs cascade (a permanent delete removes the rows; a soft-deleted user's rows stay unused).
14. **Generated files and docs.** `pnpm --filter backend codegen` and `pnpm --filter web codegen` are clean after a second run, and `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` are committed (never merged by hand: on a conflict take either side and run codegen again). `docs/infrastructure/3-database.md` (the table, its indexes, the default change, the data migration, the RLS list) and `docs/infrastructure/2-backend.md` (a section "Consent record (Story 17.1)") are updated. `architecture-diagram.md` and `high-level-overview.md` are **not** changed (no service, queue, Lambda, scraper, hosting provider or library is added: say so in the Completion Notes).
15. **Legal documents: the owner's decision applies.** A new table that holds data about users is a trigger of `CLAUDE.md` section 8, and this story does **not** change the four files. The owner decided (2026-12-27) that the text of the consent record and the opt-in belongs to Story 17.1a, which is merged before any user can create a consent record. The dev checks the real diff against the other triggers and records in the Completion Notes: `Legal docs: not changed here by owner decision (decisions file, Story 17.1); the text is Story 17.1a`, and, if another trigger applies that 17.1a does not own, updates the four files instead.

## Tasks / Subtasks

- [ ] **Task 1: The domain package (AC 1, 2).** Before writing, run `git fetch origin master` and check that `packages/domain/src/consent/` and migration number `0116` are still free.
  - [ ] 1.1 `packages/domain/src/consent/legal-version.ts` (`CURRENT_LEGAL_VERSION = 1`, with the comment: separate from `lastUpdated`, raised only for a material change, see `CLAUDE.md` section 8), `consent-kinds.ts` (`CONSENT_KINDS`, `ConsentKind`), `evaluate-consent-status.ts`, `index.ts`; export `./consent/index.js` from `packages/domain/src/index.ts` (same style as the other barrels).
  - [ ] 1.2 Unit tests: every branch of `evaluateConsentStatus` (no rows; a `TERMS` row at the current version, at a higher one, at a lower one; a withdrawn `TERMS` row; an active and a withdrawn `PERSONALIZATION` row; both kinds together; unknown kind ignored is not needed because the type is closed). `pnpm --filter @festgrid/domain test` at 100%; regenerate and commit `docs/badges/domain-coverage.json` if coverage moves (`pnpm coverage:badge`).
- [ ] **Task 2: The table, the default and the migrations (AC 6a, 7, 10).**
  - [ ] 2.1 `packages/database/schema.ts`: `userConsents` (columns and CHECKs in "Data Type Compatibility"), the comment for the table, `personalizationEnabled ... .default(false)` with its comment rewritten.
  - [ ] 2.2 `pnpm --filter @festgrid/database generate` for the schema migration, then hand-edit what drizzle-kit 0.21 drops (CHECKs, the `WHERE` of the partial index, `ENABLE ROW LEVEL SECURITY`), as migrations 0114 and 0115 did, with a header comment; `pnpm run generate --custom --name=<slug>` for the data migration (AC 7 order). Check the journal `when` values are strictly increasing; run `migrations-journal-order.ratchet.test.ts`; run both on a copy of data that has a bucket, a state row with open days and ids, and a settings row set to `true`, and prove the result and the second run (AC 7).
  - [ ] 2.3 `user-consents.schema.test.ts` in `packages/database` (style of `discovery-tables.schema.test.ts`): columns and types, each CHECK rejects its bad value, the partial unique index, RLS enabled and no policy, the FK cascade; update `discovery-tables.schema.test.ts` (the `personalization_enabled` default is now `'false'` and `keep_view_history` stays `'true'`; the "new `user_settings` row reads true for both" test reads `false` and `true`).
- [ ] **Task 3: The three defaults (AC 6, 8).** `read-discovery-settings.ts` (constant and comments), `daily-user-rebuild.ts` (`COALESCE(..., false)`), `user-settings.graphql` comments; change `read-discovery-settings.test.ts`, `daily-user-rebuild.test.ts` and every backend test that relied on "no settings row means on" so that it writes the row it needs (list in "Tests that change"); add the AC 8 test for a user with no settings row.
- [ ] **Task 4: The consent store and the transactions (AC 3, 4, 12, 13).** `lib/consent/consent-store.ts` (the one writer: `recordTermsAcceptance`, `activatePersonalizationConsent`, `withdrawPersonalizationConsent`, and the reads), `lib/consent/accept-consent.ts` (the one transaction of `acceptConsent`), and the new argument of `updateSettingsWithPersonalization` in `lib/discovery/personalization-controls.ts` (consent write and withdrawal in its existing transaction, lock first). The step that sets the setting and the consent for a change of the personalization answer is **one function used by both entry points**, never copied. Extend the failure seam so a test can fail the last statement of each new transaction and prove nothing changed.
- [ ] **Task 5: The schema and the resolvers (AC 1, 3, 4, 5, 9, 10).** `schema/consent.graphql` (new; `extend type Query`, `extend type Mutation`, a comment naming the story, AD-76 and the error codes), `adultConfirmed` in `UpdateUserSettingsInput`, `Query.myConsentStatus` and `Mutation.acceptConsent` in `resolvers.ts` (`requireAuth` first; `GraphQLError` with `LEGAL_VERSION_MISMATCH` and `CONSENT_REQUIRED`), the `updateUserSettings` branch passes `adultConfirmed` and maps the refusal. Place the new resolvers away from the lines Story 17.3 will edit (the end of the `Mutation` and `Query` maps), and keep the diff in `resolvers.ts` small.
- [ ] **Task 6: The seed (AC 11).** `FIXTURE_USER_CONSENTS`, the insert, `FIXTURE_COUNTS.userConsents`, `seed.integration.test.ts`.
- [ ] **Task 7: Tests of the API (AC 1 to 5, 8, 9, 12, 13).** `schema/consent.test.ts` (Yoga harness on the real test database; list in "Testing Requirements"), `lib/consent/consent-store.test.ts`, `lib/consent/user-consents-single-writer.ratchet.test.ts`, the extension of `personalization-controls.ratchet.test.ts`, `lib/test-support/user-consents-cleanup.ts` (snapshot, then delete the rows created since, as `user-settings-cleanup.ts` does), `row-level-security.test.ts` (`SERVER_ONLY_TABLES` and the seeded row of user A).
- [ ] **Task 8: Generated files and docs (AC 2, 14, 15).** Both codegens; `3-database.md`; `2-backend.md`; the `CLAUDE.md` section 8 bullet and the `project-context.md` sentence (AC 2); `deferred-work.md` lines (below). Do **not** edit the four legal files (AC 15) and do **not** edit the web.
- [ ] **Task 9: Runtime check and the whole suite (AC 7, 8).** On the local database: run both migrations over rows that exist before them and show the three results; call `myConsentStatus`, `acceptConsent` (terms only; with personalization on; a stale version), `updateUserSettings` on, off and on again, with `curl` against the local API; then `pnpm --filter backend test` (the whole suite, through the row-count ratchet), `pnpm --filter @festgrid/database test`, `pnpm --filter @festgrid/domain test`, `tsc --noEmit` and `lint` (with `lint:invariants`) for the three packages, and the web `tsc --noEmit` (the generated file). If a full run cannot finish, write exactly which files ran (as the review of Story 15.10 required), never a bare "tests pass".
- [ ] **Task 10: Close-out (AC 15).** Completion Notes: the legal line of AC 15, the infrastructure-docs line of AC 14, the measured statement counts, and whether any trigger of `CLAUDE.md` section 8 other than the one the owner assigned to 17.1a applies.

## Dev Notes

### Planned-changes block and read-before-edit list

- Epics 11 and 12 block of `project-context.md`: this story touches none of extraction, schedules, the list query (`Query.events`), the event card, registration, outbound links or geocoding.
- **Read before editing** (all in full): `apps/backend/src/lib/discovery/personalization-controls.ts` and `personalization-controls.ratchet.test.ts`; `lib/discovery/user-discovery-state.ts` (`lockUserDiscoveryState`); `lib/discovery/personalization-access.ts`, `record-discovery-read.ts`, `read-pipeline.ts` (only where it reads the flag); `lib/user-settings/read-discovery-settings.ts` and its test, `new-user-settings-values.ts`, `get-or-create-user-settings.ts`; `schema/user-settings.graphql`; `schema/resolvers.ts` around `updateUserSettings` (line ~1485) and the end of the `Mutation` (`Mutation:` starts at line ~527) and `Query` (`Query:` at ~3221) maps; `schema/personalization-controls.test.ts` (39 mentions of the flag: the model for the new tests and the file that changes most); `lib/discovery/daily-user-rebuild.ts` (`selectDueFrequentUsers`) and its test; `packages/database/schema.ts` (`userSettings`, `userDiscoveryState`, `eventViews`), `seed.ts` (`FIXTURE_*`, `FIXTURE_COUNTS`, `seedDatabase`), `discovery-tables.schema.test.ts`, migrations `0114` and `0115` (the hand-edit pattern); `db/row-level-security.test.ts`; `lib/test-support/user-settings-cleanup.ts`; `apps/backend/scripts/run-tests-with-row-count-ratchet.ts` (how a leaked row fails the run); `docs/infrastructure/3-database.md` (the RLS list near line 20 and the Personalized Discovery section near lines 93 to 99).

### Current code state, what this story changes, what must be preserved

- **`schema/resolvers.ts`, `Mutation.updateUserSettings`.** Today: `requireAuth`, `validateHidePastEventsAfterDays`, `getOrCreateUserSettings`, then a branch for a non-null `personalizationEnabled` that hands everything to `updateSettingsWithPersonalization` (Story 15.10), else one `db.update(userSettings)`. **Changes:** the branch passes `adultConfirmed` and maps `ConsentRequiredError` to `GraphQLError` code `CONSENT_REQUIRED`. **Preserve:** the call without `personalizationEnabled` (its statements, its validation, its error mapping) exactly.
- **`lib/discovery/personalization-controls.ts`, `updateSettingsWithPersonalization`.** One `db.transaction`, `lockUserDiscoveryState` first, `readDiscoverySettings(userId, tx)`, the update, the bucket delete on off, `markDiscoveryInputsChanged` on a change, a test seam. **Changes:** `fields.adultConfirmed`; on a change to `true` the refusal check and the consent write; on `false` the withdrawal; all on `tx`. **Preserve:** the lock-first order (the ratchet reads it), "off deletes the bucket every time", "the mark only on a change", "on builds nothing", no `process.env`, no `Promise.all`, no counts in logs. The refusal happens **before** the update statement (so a refused call leaves nothing to roll back), but still inside the transaction after the lock and the read (the stored value decides "already on").
- **`lib/user-settings/read-discovery-settings.ts`.** `DISCOVERY_SETTINGS_DEFAULTS = { personalizationEnabled: true, keepViewHistory: true }` and the comment "default true, also with no settings row". **Change:** the first value and the comments. A test of Story 15.2 pins that the column defaults agree with it; it changes with the story.
- **`lib/discovery/daily-user-rebuild.ts` line ~63.** `WHERE COALESCE(us.personalization_enabled, true)`. **Change:** `false`. The rest of the statement (open days, due time, failure count, cap) stays.
- **`packages/database/schema.ts` line ~165.** `personalizationEnabled ... .default(true)`. **Change:** `.default(false)`; drizzle-kit emits `ALTER COLUMN ... SET DEFAULT false`. Existing rows are not touched by a default change: that is what the data migration is for.
- **The readers of the flag** (`isPersonalizationOnFor`, `writeUserBucket`'s recheck, `recordDiscoveryRead`, the daily run, `nextDiscoveryBatch`, `refreshDiscoveryBucket`) read the flag only and are **not edited**. The flag is the enforcement: it can become `true` only through the one transaction function of AC 4 (which needs the consent) and the data migration sets every existing one to `false`, so "flag on" implies "a recorded opt-in". Reading `user_consents` on every Discovery read would add a statement to the busiest path for no extra guarantee; the ratchet of AC 12 pins the single writer instead. (Decided here; the sweep's G1-4 asks for the writer-side rule.)
- **`apps/backend/src/lib/discovery/user-discovery-state.ts`.** `lockUserDiscoveryState` inserts the state row if missing. A terms-only accept must not call it (AC 4): otherwise every new user would get a `user_discovery_state` row at sign-in, which breaks "off writes no record".
- **`packages/database/seed.ts`.** `FIXTURE_USER_SETTINGS` has one row (jobs watermark, no personalization column: it takes the column default, now `false`). **Add** the consents; **preserve** the other fixtures and the delete order (`getTablesInDeleteOrder` is derived from the schema's FKs, so the new table needs no registration).
- **Web.** `apps/web/src/generated/graphql.ts` only (regenerated). The Settings switch of 15.10 on `master` may send `personalizationEnabled: true` with no `adultConfirmed`: it is refused with `CONSENT_REQUIRED` and shows its usual failure (accepted by the owner until 17.1a).

### Names decided here (Story 17.1a uses them as they are)

`Query.myConsentStatus`, `Mutation.acceptConsent`, the type `ConsentStatus` (`legalVersion`, `termsAccepted`, `personalizationConsented`), the input `AcceptConsentInput` (`legalVersion`, `personalization`, `adultConfirmed`), `UpdateUserSettingsInput.adultConfirmed`, the error codes `LEGAL_VERSION_MISMATCH` and `CONSENT_REQUIRED`, the domain names `CURRENT_LEGAL_VERSION`, `CONSENT_KINDS`, `evaluateConsentStatus`. The epic fixes none of these; they are the dev's contract with 17.1a, so the dev does not rename them later. The version is an **integer** (not a date) so that it cannot be mistaken for a document's `lastUpdated`, and `termsAccepted` compares with "at least the current" so a rollback of the constant never asks users again.

### Design decisions of this story (the gate checks them; not owner answers)

- **Kind column.** `text` with `CHECK (kind IN ('TERMS','PERSONALIZATION'))`, the list mirrored by `CONSENT_KINDS`; a later kind is a new migration (consent records deserve a database-enforced closed list; the epic's "allows later use" is met by it being text, not an enum type that needs `ALTER TYPE`). A test in `apps/backend` pins the CHECK values to `CONSENT_KINDS`.
- **Active rows.** One partial unique index on `(user_id, kind, legal_version) WHERE withdrawn_at IS NULL`; the code adds the cross-version rule (one active `PERSONALIZATION` row per user). `TERMS` rows are never withdrawn; a new version adds a row.
- **No `withdrawn_at >= accepted_at` CHECK.** Two API Lambdas can disagree by milliseconds; a CHECK would turn an opt-out into a failure. `withdrawn_at` is written from the request time.
- **No `created_at` / `updated_at`,** no soft delete: AD-76 names `accepted_at` and `withdrawn_at` as the record; the table is a log kept for the account's life (outside AD-8, like the discovery tables).
- **Switch off still records.** `acceptConsent(personalization: true)` is not refused while the server switch is off; nothing is built (the switch gates the build), and the web shows the box only while the switch is on.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-17-readiness.md` exists and is `swept: true` (2026-12-27), so Gate 1 and Gate 3 were **not** re-run. The relevant findings are cited, not re-derived: **G1-1** (the split into this story and 17.1a), **G1-2** (the three default places: AC 6), **G1-3** (the migration clean-up: AC 7), **G1-4** (the opt-in rule and the nullable answer: AC 3, 4, 5), **G1-5** (the version constant: AC 2), **G1-6** and decision D2 (personalization enforced, terms by the screen only: AC 9), **G1-7** (the fallback of a late 17.1 is the server switch, not this story), **G3-3** (the seed rows: AC 11), **G3-4** (no other gap; `user_consents.kind` stays open for later use). The report lists **no prerequisite story** for 17.1.
- **Gate 2 (UI complexity and reusability):** not applicable. This story has no UI, no component and no hook; the screen is 17.1a. No subagent was called.
- **Lightweight guard (is anything here outside the sweep?):** checked against the real code. Nothing needs a new external service, queue, Lambda, schedule, library or infrastructure; everything runs in the API Lambda on the one `db` connection, inside two short transactions of single-row statements. The three-queue and AI Gateway rule is not touched. Points the sweep did not spell out, now in the ACs: the terms-only accept must not take the discovery lock (AC 4: it would create state rows for every user); the stale-version echo (`LEGAL_VERSION_MISMATCH`, AC 3); the flag, not the consent table, is read on the hot path (above); the old Settings switch of 15.10 is refused (AC 5, accepted). **Result: no gap found; no prerequisite story key was added** to `sprint-status.yaml` or `epics.md`.
- **Infrastructure shard check** (`docs/infrastructure/2-backend.md`, `3-database.md`): no queue or Lambda change; memory and timeout of the API Lambda unchanged; the migration runs in the deploy step like the others; the data migration is a handful of set-based statements on small tables (4 user rows in production, 2026-12-27).

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: one new table, one default change, one data clean-up; no type mismatch.**
- **`user_consents`** (Drizzle `pgTable('user_consents')`, types from `drizzle-orm/pg-core`):
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()` (database-generated);
  - `user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE`;
  - `kind text NOT NULL`, `CHECK (kind IN ('TERMS','PERSONALIZATION'))` (constraint name `user_consents_kind_check`);
  - `legal_version integer NOT NULL`, `CHECK (legal_version >= 1)` (`user_consents_legal_version_check`);
  - `accepted_at timestamptz NOT NULL DEFAULT now()` (the writer passes the request time; the default is a safety net);
  - `withdrawn_at timestamptz NULL`;
  - indexes: `user_consents_user_kind_version_active_idx` UNIQUE `(user_id, kind, legal_version) WHERE withdrawn_at IS NULL` (also serves the status read: `user_id` leads), and `idx_user_consents_user_id (user_id)` so the cascade of a permanent account delete finds every row, withdrawn ones included, without a scan;
  - `ENABLE ROW LEVEL SECURITY`, no policy.
  - The Drizzle builder cannot express the CHECKs, the `WHERE` of the index or RLS (drizzle-kit 0.21): they are hand-written in the migration with a header comment, and `schema.ts` declares the index as a builder-level approximation, as `scoutFilters` does.
- **GraphQL / TypeScript alignment.** `legal_version integer` is `Int!` in `ConsentStatus` and `Int!` in `AcceptConsentInput` and `number` in TypeScript (`CURRENT_LEGAL_VERSION: number`; a `const` of literal type `1` would break a later raise: type it `number`). `kind` is not exposed to GraphQL (no enum): the API answers two booleans, so a later kind is not a schema change. Timestamps are never returned. `AcceptConsentInput.personalization` and `.adultConfirmed` are `Boolean` (nullable), `UpdateUserSettingsInput.adultConfirmed` is `Boolean` (nullable); generated types: `Maybe<boolean>` / `boolean | null | undefined`.
- **`user_settings.personalization_enabled`:** `boolean NOT NULL DEFAULT true` becomes `DEFAULT false`. A constant default needs no table rewrite. `DISCOVERY_SETTINGS_DEFAULTS` (TypeScript) and `COALESCE(..., false)` (SQL) follow, so the three agree (a test pins the column default against the constant, as Story 15.2's does).
- **Data migration (idempotent, in this order):** `UPDATE user_settings SET personalization_enabled = false WHERE personalization_enabled`; `DELETE FROM discovery_buckets WHERE user_id IS NOT NULL`; `UPDATE user_discovery_state SET open_days = '{}'::date[], discovered_ids = '{}'::uuid[] WHERE cardinality(open_days) > 0 OR cardinality(discovered_ids) > 0` (the CHECKs `cardinality(open_days) <= 7` and `<= 2000` hold for empty arrays; arrays are never NULL because the columns are `NOT NULL`).
- **Backward compatibility and rollout.** The migration runs before the new API code (the deploy order of `ci.yml`); with the old code and the new data, every flag reads `false` (date order), which is safe. The new GraphQL fields are additive and optional. With the new API and the old web (the web deploys first, but sends no new field), the only visible change is that the Settings "on" switch fails with `CONSENT_REQUIRED` (accepted). Rolling back the code leaves a column default of `false` and an extra table, both harmless. **The data migration cannot be undone** (owner approved; internal accounts only).
- **Verification checks:** the schema test, the migration run on prepared rows (Task 2.2, 9), `migrations-journal-order.ratchet.test.ts`, both codegens clean, `codegen-consistency.test.ts` and `schema-consistency.test.ts` green, the CHECK-to-constant pin test, the seed integration test.

### State management and async loaders

- State management: **none** (API part). In 17.1a the consent status is Server State (React Query), the pending checkbox state is local component state, nothing in URL State or zustand.
- Async process: **none** in this story (all calls are request/response). In 17.1a, "Continue" is a Blocking action.
- Analytics (AD-5): **no event is added by this story.** Any consent analytics event is 17.1a's decision; none carries what a user typed.
- i18n (AD-6): **no locale key.** The two error codes are for the web to map to its own messages in 17.1a.

### Package boundaries

- `packages/domain/src/consent/`: pure and dependency-free (no DB, no ORM, no Node-only module, no React): constants, the closed kind list and one function of plain objects. It is generic to the consent mechanism, not to one entity, so it has its own folder (not under `users/`). 100% unit coverage is enforced.
- `packages/database`: the table, the default, the migrations, the seed. `@festgrid/database` already depends on `@festgrid/domain`, so the seed imports `CURRENT_LEGAL_VERSION`.
- `apps/backend`: the DB-coupled writer and reader (`lib/consent/`), resolvers, SDL, tests. AJV only in the backend, zod only in the web: no schema library is added. `firebase-admin` is not touched. No reusable UI component, so nothing in `packages/ui`. No cloud or external service, so `SETUP_WALKTHROUGH.md` is not touched.
- Schema change: **Drizzle-kit generated SQL migration files checked into the repository** (AD-3), two of them, with the hand-edits listed above.
- Event collection rule (AD-1/AD-2): nothing here returns events; no new query endpoint for events.

### Previous story intelligence

- **Story 15.10 (API part, on `master`):** the model for this one: the Yoga harness test on the real database, `personalization-controls.ts` (one transaction, the lock first, `tx` for every statement, the failure seam), its ratchet with negative controls, the `.graphql` comment style, "no counts in logs", the statement-count tests written with their reason, and the Definition-of-Done lesson from its review: a full backend run that is killed is written down as "files X ran", never as "tests pass".
- **Story 15.2 (done):** created `user_settings.personalization_enabled` with a default of `true`, pinned the three agreements (column, `DISCOVERY_SETTINGS_DEFAULTS`, and the daily run came later); `discovery-tables.schema.test.ts` and `read-discovery-settings.test.ts` are its tests and change here.
- **Story 16.1 (done):** the latest example of a new server-only table with hand-written CHECKs, partial indexes and RLS in migration 0115, its schema test, the `row-level-security.test.ts` registration and the `3-database.md` entry: copy the pattern, do not invent one.
- **Story 15.5, 15.9:** `lockUserDiscoveryState`, `writeUserBucket`'s recheck of the flag, `recordDiscoveryRead` gated by `personalizationOn`: why flipping the default is enough for "off writes nothing".
- **Tests that rely on "no settings row means on" (to be found and fixed, Task 3):** the files that mention the switch or the flag are `schema/discovery.test.ts`, `discovery-refresh.test.ts`, `next-discovery-batch.test.ts`, `discovery-record.test.ts`, `anonymous-discovery.test.ts`, `not-interested.test.ts`, `view-history.test.ts`, `personalization-controls.test.ts`, `lib/discovery/build-user-bucket.test.ts`, `user-bucket-store.test.ts`, `record-discovery-read.test.ts`, `read-own-bucket.test.ts`, `merge-own-with-anonymous.test.ts`, `daily-rebuild.test.ts`, `daily-user-rebuild.test.ts`, `delete-expired-event-views.test.ts`, `lib/user-settings/read-discovery-settings.test.ts`, `lambdas/notifier.test.ts`, `env.test.ts`. A test that needs personalization on writes its own `user_settings` row with `personalizationEnabled: true` directly through the database (a fixture, not the API) and deletes it; `personalization-controls.test.ts` calls `updateUserSettings` with `adultConfirmed: true` instead. Do not weaken an assertion to get green.

### Git intelligence

Latest commits on `master`: `6034222` (owner decisions for this batch), `45ce857` (merge of PR 526), `023c58a` (the owner's three remaining Epic 17 decisions); the Epic 17 planning files (`epics.md`, `epic-17-readiness.md`, AD-76, PRD 3.24) were written on 2026-12-27. The discovery folder was built by Stories 15.3 to 15.11 on 2026-12-24 to 2026-12-27. Commit style: `feat(consent): Story 17.1, <short description>`; fixes `fix(17.1): ...`; pipeline commits `pipeline(p-17.1): ...`. Check `git log --oneline -5` again before the migration: Story 17.3 and the web batch may land commits on `master` first.

### Latest technical information

No new library or version. `drizzle-kit` is 0.21: it drops CHECKs, partial-index `WHERE` and RLS from generated SQL, so the hand-edit is required (as 0114 and 0115 show). `pnpm run generate --custom --name=<slug>` writes an empty migration for the data statements (a `--` before the flags makes it report "no schema changes"). The transaction pooler runs `prepare: false` and the API's `db` is one connection: every read inside `db.transaction` goes through `tx`, never `db`; a value passed to raw SQL carries its cast (`${userId}::uuid`, `${iso}::timestamptz`). For the upsert, drizzle's `onConflictDoNothing({ target, where })` takes the partial index's `WHERE`; test it against the real database, because a wrong target silently inserts a duplicate or raises. Time comes from `resolveRequestNow(context)` (tests pin it); never `now()` in the writer's SQL.

### Project Structure Notes

- New: `packages/domain/src/consent/{legal-version,consent-kinds,evaluate-consent-status}.ts`, `index.ts` and tests; `packages/database/migrations/0116_*.sql`, `0117_*.sql` (numbers if still free), their meta snapshot and journal entries, `packages/database/user-consents.schema.test.ts`; `apps/backend/src/schema/consent.graphql`, `schema/consent.test.ts`; `apps/backend/src/lib/consent/{consent-store,accept-consent,index}.ts`, `consent-store.test.ts`, `user-consents-single-writer.ratchet.test.ts`; `apps/backend/src/lib/test-support/user-consents-cleanup.ts`.
- Modified: `packages/domain/src/index.ts`, `docs/badges/domain-coverage.json` (if it moves), `packages/database/schema.ts`, `seed.ts`, `seed.integration.test.ts`, `discovery-tables.schema.test.ts`; `apps/backend/src/lib/discovery/personalization-controls.ts` (and its ratchet), `daily-user-rebuild.ts`, `lib/user-settings/read-discovery-settings.ts`, `schema/user-settings.graphql`, `schema/resolvers.ts`, `db/row-level-security.test.ts`, the tests listed under "Previous story intelligence"; both generated files; `docs/infrastructure/2-backend.md`, `3-database.md`; `CLAUDE.md` (section 8), `_bmad-output/project-context.md` (one sentence), `_bmad-output/implementation-artifacts/deferred-work.md`.
- Not edited, on purpose: `apps/web` (except the generated file), `apps/web/content/legal/*`, `Query.events`, the readers of the flag, `build-user-bucket.ts`, `read-pipeline.ts`, `packages/ui`, `packages/analytics`, `apps/infrastructure`, the architecture diagram and the high-level overview.
- Conflicts or variances: the epic says "Settings switch of 15.10 is refused for on until 17.1a" (kept); the epic's old UX wording of a dialog is 17.1a's; AD-76 and the PRD keep their `[PLANNED]` marks until 17.1a (the user-visible part) is built; the owner's rule that the legal text is 17.1a's overrides the trigger list of `CLAUDE.md` section 8 for this story.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 17" and "Story 17.1", "Story 17.1a"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-17-readiness.md`, Gate 1, Gate 3, "Owner decisions"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-76 (rules 1 to 4), AD-68, AD-69 rules 1 and 5]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-27-public-launch.md` (CC-261227-6ji), sections 1, 2 and 4.1]
- [Source: PRD `prd.md`, 3.21 (default, opt-in), 3.24 (FR167, FR168), Section 5 "Personalization Data"]
- [Source: `_bmad-output/implementation-artifacts/15-10-control-personalization-in-settings.md`, `16-1-fix-the-scout-data-structure-tables-and-shared-types.md`, `15-2-add-the-discovery-tables-settings-and-the-server-switch.md`]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`; `_bmad-output/project-context.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-17.1.md`, "For every story in this batch", "Story 17.1"]
- [Source: backlog row `FIND-261227-s2r` (terms enforcement on the server stays open)]

## Global Rules References

- [ ] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, `requireAuth` first and the auth ratchet, no id or count in a log, the row-count ratchet, time in tests, migration journal order, soft-delete convention and why this table is outside it)
- [ ] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [ ] Architecture spine `festgrid-architecture-spine.md`: AD-76, AD-68, AD-69 (AD-1/AD-2: no event query is added; AD-3: Drizzle-kit migrations; AD-5: no analytics event here; AD-6: no locale key here; AD-7: user id from the context only and `requireAuth` on both new fields)
- [ ] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`
- [ ] `CLAUDE.md` sections 6 (status moves by the pipeline), 7 (no preview needed), 8 (legal documents: the owner's assignment of the text to 17.1a)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/domain/src/consent/*` (new) and `packages/domain/src/index.ts`: the constant, the kinds, `evaluateConsentStatus`, tests (100%).
- `packages/database/schema.ts`: `userConsents`; `personalizationEnabled` default `false`.
- `packages/database/migrations/0116_*.sql` (schema: table, CHECKs, indexes, RLS, default) and `0117_*.sql` (custom data: the three statements), `meta/` snapshot and `_journal.json` (generated).
- `packages/database/seed.ts`, `seed.integration.test.ts`, `discovery-tables.schema.test.ts`, `user-consents.schema.test.ts` (new).
- `apps/backend/src/lib/consent/consent-store.ts`, `accept-consent.ts`, `index.ts` (new): the one writer and the accept transaction.
- `apps/backend/src/lib/discovery/personalization-controls.ts`: `adultConfirmed`, the refusal, the consent write and withdrawal in the existing transaction; the shared step used by both entry points.
- `apps/backend/src/lib/user-settings/read-discovery-settings.ts`, `lib/discovery/daily-user-rebuild.ts`: the two other defaults.
- `apps/backend/src/schema/consent.graphql` (new), `user-settings.graphql`, `schema/resolvers.ts`: the SDL, `myConsentStatus`, `acceptConsent`, the `updateUserSettings` branch.
- Tests: `schema/consent.test.ts` (new), `lib/consent/consent-store.test.ts` (new), `lib/consent/user-consents-single-writer.ratchet.test.ts` (new), `lib/discovery/personalization-controls.ratchet.test.ts`, `schema/personalization-controls.test.ts`, `db/row-level-security.test.ts`, the tests of "Previous story intelligence", `lib/test-support/user-consents-cleanup.ts` (new).
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (regenerated).
- `docs/infrastructure/2-backend.md`, `3-database.md`; `CLAUDE.md` section 8; `_bmad-output/project-context.md`; `_bmad-output/implementation-artifacts/deferred-work.md`.
- Not edited, on purpose: see "Project Structure Notes".

### Rule Mapping

- AD-76 rule 1 (the API decides) -> AC 1; rule 2 (terms required; personalization separate, optional, 18+; no birth date) -> AC 3, 4; rule 3 (on writes a consent, off withdraws, history kept) -> AC 3, 4; rule 4 (personalization enforced at launch, terms by the screen only, one version constant) -> AC 2, 4, 9.
- AD-68 (default false, also with no settings row) and AD-69 rule 1 (a personal record needs the user's recorded opt-in) -> AC 6, 7, 8.
- AD-3 (schema changes ship as Drizzle-kit generated SQL migrations) -> AC 7. backend-database.md "migration journal `when` strictly increasing" -> Task 2.2.
- AD-7 / security.md "every Query/Mutation authorizes up front" -> AC 1, 10. RLS rule of AD-64 to AD-68 (every new table) -> AC 10.
- backend-database.md "one connection per Lambda" -> AC 4 (every statement on `tx`, no four queries in flight). testing.md "Backend Tests Must Not Leave Rows", "Time in Tests", "Definition of Done for Testing" (an unhappy path for new logic) -> Testing Requirements.
- project-context.md "Code Organization": pure logic in `packages/domain`, no DB there -> the `consent` folder holds constants and one pure function; the DB-coupled writer is in `apps/backend`.
- `CLAUDE.md` section 8 -> AC 2 (the new bullet) and AC 15.
- Persistent rules: reusable function in `packages/domain` (yes, `consent/`); reusable UI (none); cloud or external service (none, no `SETUP_WALKTHROUGH.md` change); analytics events (none); locale keys (none); state categorized and loader categorized (above).

### Verification Plan

- `pnpm --filter @festgrid/domain test` (100% gate), `pnpm --filter @festgrid/database test` (schema tests, journal ratchet, seed integration), `pnpm --filter backend test` (the whole suite through the row-count ratchet), including `consent.test.ts`, `personalization-controls.test.ts`, the two ratchets, `auth-surface.ratchet.test.ts`, `row-level-security.test.ts`, `codegen-consistency.test.ts`, `schema-consistency.test.ts`.
- `tsc --noEmit` for domain, database, backend and web; `lint` for the same (backend includes `lint:invariants`); both codegens with no diff after a second run.
- Runtime check on the local database (Task 9): both migrations over prepared rows and a second run; the GraphQL calls with `curl`.

## Pre-Coding Approval Gate

- [ ] Scope confirmation: API, migration and seed only; no web change except the regenerated types file; the legal text, the screen, the Settings confirmation and the flag rule stay in 17.1a; `resolvers.ts` gets the new fields and the `updateUserSettings` branch only.
- [ ] Architecture and boundary confirmation: the table and its CHECKs, indexes and RLS; the two migrations; the constant and the pure function in `packages/domain/src/consent/`; the DB-coupled writer in `apps/backend/src/lib/consent/`; the flag stays the hot-path enforcement; the points decided here (names of the fields and error codes, integer version, `termsAccepted` as "at least current", `text` kind with a CHECK, no `withdrawn_at` CHECK, terms-only accept takes no discovery lock, the switch not read) are accepted.
- [ ] Testing plan confirmation: the Yoga harness on the real database for every AC, the two ratchets with negative controls, the migration run on prepared rows, the row-count cleanup, the statement counts written with their reason.
- [ ] Explicit human approval state: **pending approval** (the Pre-Coding Approval Gate is not delegated: only the owner answers it). Already decided by the owner and **not** to be asked again: the readiness decisions D1 to D9; the migration that deletes the user buckets and clears `open_days` and `discovered_ids` (production data removed for good, internal accounts only); the legal text belongs to 17.1a; the API refuses personalization "on" without a consent and does not refuse other writes (D2, `FIND-261227-s2r`); the owner merges the code pull request (no `--merge`, no auto-merge).
- [ ] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gates 1 and 3 from the swept readiness report (no prerequisite story); Gate 2 not applicable (no UI); the lightweight guard found no gap.

## Testing Requirements

- [ ] Unit tests (`packages/domain`, 100% lines, statements, functions, branches): `evaluateConsentStatus` (all branches of Task 1.2), the constants' shape (`CURRENT_LEGAL_VERSION` a positive integer, `CONSENT_KINDS` equal to the two kinds), and `src/public-api.test.ts` loading the new barrel.
- [ ] Schema tests (`packages/database`, real test database, rolled-back transactions): `user_consents` columns and types; each CHECK rejects its bad value; the partial unique index rejects a second active row of the same version and allows it once the first is withdrawn; RLS enabled and no policy; deleting the user cascades its rows; the `personalization_enabled` column default is `false` and agrees with `DISCOVERY_SETTINGS_DEFAULTS` (a test in `apps/backend` imports both); a new `user_settings` row reads `false` for personalization and `true` for the keep switch; the CHECK list agrees with `CONSENT_KINDS`.
- [ ] Migration test or recorded run (Task 2.2, 9): prepared rows (a `true` setting, a user bucket, an anonymous bucket, a state row with 3 open days and 5 discovered ids, a row of `event_views` and one of `event_not_interested`) -> after: setting `false`, user bucket gone, anonymous bucket kept, arrays empty and not NULL, history and marks unchanged; a second run changes nothing; the journal ratchet is green.
- [ ] Integration tests (`schema/consent.test.ts`, Yoga harness, real test database, far-future fixtures with a name prefix, `context.now` pinned, `NODE_ENV=test`):
  - status: no row -> `termsAccepted: false`, `personalizationConsented: false`, `legalVersion` equals the constant; after accept -> true; a `TERMS` row of a lower version -> false; a withdrawn `PERSONALIZATION` row -> false; another user's rows never count;
  - accept (terms only): one `TERMS` row with the version and the pinned time; `personalization: null` writes no `PERSONALIZATION` row, does not touch `personalization_enabled`, takes no `user_discovery_state` row (assert none was created); a second accept of the same version adds nothing and does not fail; accept of a new version after an old row adds a row and keeps the old one; a stale `legalVersion` -> `LEGAL_VERSION_MISMATCH` and nothing written;
  - accept with `personalization: true`: without `adultConfirmed` -> `CONSENT_REQUIRED`, **no row of either kind and the setting unchanged** (the terms are not half-written: one transaction); with `adultConfirmed: true` -> both rows, the setting `true`, `inputs_changed_at` set, in one transaction; `personalization: false` after that -> `withdrawn_at` set to the pinned time, setting `false`, bucket deleted; on again -> a new active row, the withdrawn one stays;
  - `updateUserSettings`: `personalizationEnabled: true` without `adultConfirmed` and without a consent -> `CONSENT_REQUIRED`, nothing changes (setting, rows, bucket, `inputs_changed_at`); with `adultConfirmed: true` -> on and a row; a repeated on (already on) -> no second row and no new mark; off -> withdrawn, bucket deleted, mark set; a repeated off -> nothing more; a call **without** `personalizationEnabled` keeps its statement count from before this story and writes no consent row; `adultConfirmed` alone (no `personalizationEnabled`) changes nothing;
  - AC 8: a user with **no** settings row: `Query.discovery` answers `DATE`, and after the read no row exists in `discovery_buckets` or `user_discovery_state` for the user; `mySettings.personalizationEnabled` is `false`; the daily-run selection does not pick the user (state row with 3 open days written directly by the test, no settings row);
  - AC 9: an account with no consent row can still run `updateUserSettings` (another field) and a favorite;
  - atomicity (AC 4): the seam fails the last statement of each of the two transactions and nothing changed (rows, setting, bucket, marks); a `hidePastEventsAfterDays` validation error with `personalizationEnabled: true, adultConfirmed: true` changes nothing;
  - auth and unhappy path (testing.md DoD b): signed out is `UNAUTHENTICATED` for both new fields with zero statements; the refusals above; a failure inside the transaction;
  - queries: the statement counts of `myConsentStatus` (one), `acceptConsent` terms-only, and the on and off paths, measured and written in the test with the reason.
- [ ] Ratchets with negative controls: single writer of `user_consents` and of `personalization_enabled = true` (AC 12); the extended `personalization-controls.ratchet.test.ts`; `auth-surface.ratchet.test.ts` and `row-level-security.test.ts` (with the new table) green.
- [ ] Seed: `seed.integration.test.ts` asserts `FIXTURE_COUNTS.userConsents` and that the two fake-auth accounts have an active `TERMS` row at `CURRENT_LEGAL_VERSION`.
- [ ] Row-count ratchet: every test that creates a consent row for a seeded user deletes it (`user-consents-cleanup.ts`); users a test creates are deleted with their rows by the cascade; the whole suite leaves no extra rows.
- [ ] E2E and component tests: **none in this story** (no web change); the end-to-end specs that sign in must still not meet a screen: nothing renders one until 17.1a, and the seeded rows keep that true afterwards.

## Deliverables Checklist

- [ ] The `consent` domain folder with its tests at 100%
- [ ] `user_consents` in `schema.ts`, the default change, the two migrations (schema and data) with their meta files, the schema tests
- [ ] `lib/consent/` (the writer and the accept transaction), the extended `personalization-controls.ts`, the three defaults
- [ ] `consent.graphql`, `adultConfirmed`, the two resolvers and the `updateUserSettings` branch
- [ ] The seed rows and `FIXTURE_COUNTS.userConsents`
- [ ] The tests and the two ratchets of AC 1 to 13, the cleanup helper
- [ ] Regenerated `resolvers-types.ts` and `graphql.ts`, committed
- [ ] `2-backend.md` section, `3-database.md` entries, the `CLAUDE.md` section 8 bullet, the `project-context.md` sentence, the `deferred-work.md` lines
- [ ] Completion Notes: legal line (AC 15), infrastructure-docs line (AC 14), statement counts, the exact test files and commands that ran

## Out of Scope

- Everything under `apps/web` except the regenerated `graphql.ts`: the consent screen, the sign-in links, the follow-up dialog wait, the status-failure rule (D8), the query resets after accepting, the Settings confirmation, the flag rule `variant === "test"`, the translations: **Story 17.1a**.
- The text of Terms and Privacy (English and Indonesian) about the opt-in, the consent record and the location sent with the Discover list request, and `lastUpdated` in the four files: **Story 17.1a** (owner decision 2026-12-27). Story 17.2 edits only its one sentence of the Privacy Policy.
- Server-side enforcement of the Terms (refusing other writes of an account that has not accepted): backlog row `FIND-261227-s2r`.
- The server switch, the PostHog flag and the analytics identity reset (Story 17.2); the hardening items (17.3); the load test and plan limits (17.4).
- Self-service deletion and export of consent records (`IDEA-261227-pej`); counsel review (`FIND-261227-skw`); consent for analytics of signed-out visitors (`FIND-261227-9k2`).
- A change to the ranking, `DISCOVERY_ALGO_VERSION`, the readers of the flag, `Query.events`, the on-demand budget or any build behaviour.
- A backup or export of the rows the data migration deletes (owner decision: not needed).
- No gate found a blocking gap, so there is no prerequisite story key.

### Deferred items (the dev adds these lines to `deferred-work.md` under "Deferred from: Story 17.1")

- The hot path trusts the flag, not the consent table: a future writer that sets `personalization_enabled` outside the one transaction function would bypass the consent. The single-writer ratchet (AC 12) is the guard; if a second writer is ever needed, add a read of `user_consents` to `isPersonalizationOnFor`.
- `PERSONALIZATION` consent stays active across a new legal version by design (accepting a version changes no choice); if counsel requires re-consent after a material change, a version bump would have to withdraw it, and 17.1a's screen would have to show the optional box again.
- The status read and the accept use the request clock (`accepted_at`, `withdrawn_at`); two API Lambdas with a skew can order a withdrawal a few milliseconds before the acceptance it ends. No CHECK forbids it on purpose.
- `acceptConsent(personalization: true)` is accepted while the server switch is off (nothing is built); decide with 17.1a whether the API should also refuse it, once the web hides the box with the switch off.

## Definition of Done

- [ ] AC satisfaction: AC 1 to 15
- [ ] Required tests passing (the whole backend suite through the row-count ratchet, the domain gate at 100%, the database tests; if a run is cut short, the exact files that ran are written down)
- [ ] Lint and type checks passing for touched packages (`domain`, `database`, `backend`, and `web` for the generated file)
- [ ] Legal documents: the AC 15 line recorded in the Completion Notes (not changed here by owner decision; text is Story 17.1a)
- [ ] Both generated files committed; codegen clean on a second run
- [ ] The pull request has merged `origin/master` first (done by the pipeline when the run ends) (merge, never rebase); the owner merges it

## Completion Status

- [ ] Story 17.1 (API, migration, seed) implemented and verified. Status after dev follows the pipeline; the web part is Story 17.1a.

Ultimate context engine analysis completed - comprehensive developer guide created

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`): story creation 2026-12-27.

### Debug Log References

- 2026-12-27: `origin/master` was merged into `claude/p-17.1` during dev (owner: "pull master", 2026-12-27). Master uses migration 0116 (Story 16.3), so the Story 17.1 migrations are now `0117_puzzling_the_anarchist.sql` (schema) and `0118_personalization_off_cleanup.sql` (data), same SQL as before. Conflicts in `schema.ts`, `row-level-security.test.ts`, `3-database.md` and `deferred-work.md` were resolved by keeping both sides; both codegens were run again; the local database was rebuilt from the merged migrations. The test suites have not been run since the merge.

### Completion Notes List

### File List

### Change Log

- 2026-12-27: Story created (`bmad-create-story`) from `epics.md` "Story 17.1", the Epic 17 readiness report (swept) and the owner's decisions file for batch `p-17.1`.
