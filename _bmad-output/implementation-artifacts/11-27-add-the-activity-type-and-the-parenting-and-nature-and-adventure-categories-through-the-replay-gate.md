---
baseline_commit: b74a3da149ff7d512c1aa22a491d32e579fd9ddc
---

# Story 11.27: Add the Activity type and the Parenting and Nature & Adventure categories through the replay gate

## Story Details

- Epic: 11
- Story ID: 11.27
- Status: review
- Process tier: Full (GraphQL schema change; extraction prompt and schema change)
- Where: local (the replay gate runs real posts with images on the owner's key; the dev agent never makes a live call and never asks for a key)
- Slice: L8 (this story only; it needs Story 11.2, which is `done`). Branch `claude/p-11-27`. The owner merges; no agent merges (a merge to master deploys production).

<!-- Backlog row: CC-261221-kjd (proposal, `promoted`; this story's key is appended to its `stories:`). Owner decisions of this batch: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-27.md` (read only). Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md` (sections 4.1 text and 9 assumptions). -->

## Story

As a visitor,
I want fun runs, hikes and mass workouts typed as activities, parenting events filed under Parenting and nature trips under Nature & Adventure,
so that the Competition, Family & Kids and Science & Engineering filters show what their names say.

## Acceptance Criteria

**(Categories)**

1. `EventCategory` (`packages/shared-types/src/index.ts`) gains `PARENTING` and `NATURE_AND_ADVENTURE`, in that order, after `SCIENCE_AND_ENGINEERING` and before `OTHER` (declaration order is facet order; `OTHER` stays last): `Object.values(EventCategory)` is exactly 25 values. [AD-44 Rule 3]
2. `EVENT_CATEGORY_DEFINITIONS` gains both entries and the `FAMILY_AND_KIDS` definition loses "parenting workshops", with the **exact text of section 4.1 of the proposal** (copy it, do not reword: the text is what the gate tests). Each definition is non-empty, at most 280 characters and single line; aliases `parenting`, `pengasuhan`, `ibu hamil`, `MPASI`, `tumbuh kembang`, `ibu dan bayi` and `alam`, `petualangan`, `outdoor`, `pendakian`, `camping`, `wisata alam`. [AD-44 Rules 3, 4]
3. `CATEGORY_BOUNDARIES` gains `parenting-vs-family`, `nature-and-adventure` and `nature-vs-science` (exact section 4.1 text), appended after `science-and-engineering`; no existing rule changes. The header comment of `event-category-definitions.ts` describes the 25-value taxonomy and names the type boundaries export. [AD-44 Rule 5]

**(Type)**

4. `EventType` gains `ACTIVITY` immediately before `OTHER` (13 values). `event-category-definitions.ts` exports `EVENT_TYPE_BOUNDARIES` (the `ACTIVITY` versus `COMPETITION` text of section 4.1, exact; **superseded 2026-12-23**: the first wording failed the gate, the shipped sentence is the owner's replacement, see Change Log and the decisions file), and the definitions ratchet's Check B also scans it, with a negative control (a synthetic underscored forward-reference token in an `EVENT_TYPE_BOUNDARIES`-shaped input is flagged). [AD-44 Rule 11]
5. **No migration.** `events.types` is `text[]` and the `event_type` Postgres type backs no column, so `eventTypeEnum` in `packages/database/schema.ts` is **not edited** (an edit would make `drizzle-kit generate` emit an `ALTER TYPE ... ADD VALUE`). Two comments change: the comment above `types: text('types').array()` names `EventType` in `@festgrid/shared-types` as the source, and the `eventTypeEnum` declaration gets a comment that it is unused, does not list `ACTIVITY` and is not the source of truth (retirement: backlog `IDEA-261221-4o1`). `git diff` shows no file under `packages/database/migrations/`. [AD-44 Rule 11]

**(The register, both enums, one change)**

6. `apps/backend/src/schema/events.graphql`: `EventType` gains `ACTIVITY` before `OTHER` and `EventCategory` gains the two new members in the same positions as AC 1. `pnpm codegen` in `apps/backend`, then in `apps/web` (that order), regenerates and commits `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts`; `schema-consistency.test.ts` and `codegen-consistency.test.ts` pass **unmodified**. `extraction.graphql` and `corrections.graphql` change only if they list the members themselves (checked at story creation: neither does). [AD-44 Rule 6]
7. `apps/web/locales/en.json` and `id.json` gain `EventType.ACTIVITY` ("Activity" / "Aktivitas"), `EventCategory.PARENTING` ("Parenting" / "Parenting") and `EventCategory.NATURE_AND_ADVENTURE` ("Nature & Adventure" / "Alam & Petualangan"), each before its `OTHER` sibling, in enum order; `locales.test.ts` passes unmodified. [AD-44 Rule 6, AD-6]
8. Documents (reviewed by hand, listed in the story checklist): the PRD section 4.1 blocks drop their `[PLANNED: Story 11.27]` marks (lines near 463 and 493 to 494 of `prd.md`; keep the pointer comments); `_bmad-output/project-rules/backend-database.md`'s "Event categories" note states 25 values, the two new routings (PARENTING, NATURE_AND_ADVENTURE with the science boundary), and the `ACTIVITY` rule (one sentence: type, not category; the `COMPETITION` boundary; `types` rendered from `EVENT_TYPE_BOUNDARIES`); AD-44's `[PLANNED: Story 11.27]` marks (Rule 3 sixth and seventh additions, Rule 5 boundary table, Rule 7 exception is Story 11.29's, Rule 11) become `[BUILT: Story 11.27]`; AD-61's "First release and fingerprint ratchet" paragraph gains one sentence naming the new main fingerprint and the gate reference **after** the gate passes (AC 14). The block "Planned changes in flight" of `_bmad-output/project-context.md` gets one sentence that Story 11.27 changed the main prompt through the gate (the RC is no longer byte-frozen).

**(Readers of the type)**

9. `packages/domain/src/events/compose-highlight.ts` gains the `TYPE_RULES.ACTIVITY` row exactly as: `{ ladder: ['inclusions', 'prize', 'free', 'promo', 'performers'], people: 'Bersama', free: 'Gratis', includes: 'Peserta dapat', prizeRank: { DOORPRIZE: 4, ITEM: 3, MONEY: 2 } }`, and `TYPE_PRECEDENCE` becomes `['PROMOTION', 'COMPETITION', 'ACTIVITY', 'PERFORMANCE', 'SEMINAR', 'WORKSHOP', 'FUNDRAISER', 'FESTIVAL', 'EXHIBITION', 'MARKET', 'CIVIC', 'GATHERING', 'OTHER']`. A test pins the output of **every existing type** as unchanged on the existing fixtures; new tests (fictional fixtures) cover an `ACTIVITY` event with inclusions, with only a doorprize, free, and typed both `ACTIVITY` and `COMPETITION` (the competition row wins). `HIGHLIGHT_RULES_VERSION` stays 1 (no stored event carries `ACTIVITY` before the deploy; see Pre-Coding Gate item b). `packages/domain` stays at 100% coverage (lines, statements, functions, branches). [AD-59]
10. `compute-display-flags.ts` is **unchanged**; a test pins that an `ACTIVITY` event (with and without a race-pack row) follows the default rule and that an event typed `ACTIVITY` and `COMPETITION` follows the competition rule. [AD-58]
11. The AI-filter prompt's `types` line (`build-filter-extraction-request.ts`) renders `EVENT_TYPE_BOUNDARIES` after the allowed list, through the **same renderer** as the main prompt (one text, one renderer: AD-44 Rule 4 spirit). `build-filter-extraction-request.test.ts` passes with its ceiling of 345 **unchanged**; the story records the measured enum count (about 226 expected: `types` is an `enum` unrolled into 7 copies, so one more value adds 7). If the count is over 345, `types` leaves the `enum` the way `categories` did (the prompt names the values, the transform drops unknown ones with a caveat); the ceiling is never raised. **Amended 2026-12-23 (owner, code review decision):** while `HELD_INPUT_ENUM_VALUES` holds them, the filter prompt and schema do not offer `ACTIVITY`, `PARENTING` or `NATURE_AND_ADVENTURE` (nor the type sentence, nor a boundary rule naming them), and the transform drops them with a caveat; Story 11.28 empties the constant, which offers them here too, and re-pins the measured enum count (219 while held).

**(The gate)**

12. The main prompt changes **only** through `apps/backend/src/lib/ai-processor/production-extraction-variant.ts`: item 2 becomes `types: select appropriate values from this allowed list: ${allowedTypes}. ${renderedEventTypeBoundaries}` and nothing else in the frozen text is edited by hand (the enum values and the category glossary change by derivation from AC 1 to 4). `build-gemini-request.ts` is not edited for prompt text. The ratchets that guard the single place of the prompt stay green.

    AC 12 and AC 4: **Amended 2026-12-23 (owner):** the main extraction prompt and schema do not offer `ACTIVITY` (`CODE_DERIVED_EVENT_TYPES`). Code sets it from the post-extraction call's `participationMode` (`applyParticipationModeToTypes`, `packages/domain`): `move` makes the event `ACTIVITY` and removes `COMPETITION`; `compete` makes it `COMPETITION` and never `ACTIVITY`; another mode, or a failed call, leaves the types. Reason: with the type in the main prompt a post of several competitions came back as one event. The `EVENT_TYPE_BOUNDARIES` sentence stays for the AI-filter prompt only. The `types` line of the main prompt is the released one, and `EventType.ACTIVITY` is not in the response schema.
13. The candidate passes the Story 11.2 replay gate (AD-61), run **by the owner** in their own shell with their own Gemini key: interleaved A/B against production, six or more runs, a fresh never-read caption set with labels written first, including multi-event posts (the collapse risk, rule of 2026-11-10) and posts of each new kind (fun run or fun bike, mass workout, hike or camp, parenting class, nature walk or stargazing). **Gated:** no lost events or schedules, zero output-cap hits, no Gemini 400 (the tool's verdict `PASS`). **Reported, not gated** (AC 18): the new values on the new-kind posts against the labels, and false moves away from `COMPETITION`, `FAMILY_AND_KIDS` and `SCIENCE_AND_ENGINEERING` on other posts. **The dev agent never runs the gate live, never asks for a key and treats a rehearsal as no gate.**
14. **Only after a `PASS`** (or an `OWNER DECISION` the owner accepts with `--owner-accepted "<reason>"`), in the same pull request, with the public gate report attached: `EXTRACTION_FINGERPRINTS.main` and `EXTRACTION_FINGERPRINT_GATE_REFERENCE` in `extraction-fingerprints.ts` (paste the `release` output, never compute and type a value by hand), the literal in `extraction-fingerprint.ratchet.test.ts` (line 29), the fingerprint quoted in the header comment of `production-extraction-variant.ts`, and the request-lock fixtures of `build-gemini-request.request-lock.test.ts` (`instruction-default.txt`, `instruction-L2.txt`, `response-schema.json`, and any `request-L*.json` that moves). The second-call (arms S and X) and tier-call fingerprints **do not change**; if one moves, stop and ask. **If the combined candidate fails the gate, the story stops and asks the owner** (fallback: gate the categories half and the type half separately). **Never edit a text or a schema to make a hash fit.**
15. The golden category corpus (`apps/backend/src/lib/ai-processor/event-category-golden-corpus.fixtures.ts`) gains five **fictional** fixtures: a parenting seminar (`expected: [PARENTING]`, `mustNotInclude: [FAMILY_AND_KIDS, OTHER]`); a kids' play day with a parent talk (`expected: [FAMILY_AND_KIDS, PARENTING]`); a guided hike (`expected: [NATURE_AND_ADVENTURE]`, `mustNotInclude: [SCIENCE_AND_ENGINEERING]`); a trail run race (`expected: [SPORTS_AND_FITNESS]`, `NATURE_AND_ADVENTURE` optional: neither array); an ecology research seminar (`expected: [SCIENCE_AND_ENGINEERING]`, `mustNotInclude: [NATURE_AND_ADVENTURE]`). Its header describes the 25-value taxonomy. The definitions ratchet gains a positive confirmation that the two new category names appear, unflagged, in real definitions and boundaries. The live corpus run (`RUN_LIVE_GEMINI_TESTS=true`) is the owner's, is reported in the story and never gates CI (AD-44 Rule 10).

**(Deploy order)**

16. **The web does not offer the new values as inputs in this pull request.** One exported constant `HELD_INPUT_ENUM_VALUES` in `packages/shared-types` (`ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`) is read by **every list that offers `EventType` or `EventCategory` values as an input** in `apps/web` and `packages/ui`. The lists found at story creation: `home-content.tsx` (`typesOptions`, `categoriesOptions`), `feed-content.tsx`, `favorites-content.tsx`, `account-content.tsx` (`[platformSlug]/[username]`) and `correction-dialog.tsx` (`typeOptions`, `categoryOptions`, which feed `CorrectionForm` in `packages/ui` through props); the dev agent re-runs the search for `Object.values(EventType)` and `Object.values(EventCategory)` (and the generated GraphQL enums of the same names) and handles any further hit. `archive-content.tsx` builds only **labels** today. **Labels and display are not held** (`buildEnumLabels(Object.values(...), t)` stays as it is, so a stored or URL-supplied new value still has a name). A **test fails when such a list does not go through the constant** (a source-scan ratchet in `apps/web`, with negative controls; see Dev Notes). Story 11.28 lifts the hold after this pull request's `deploy-infrastructure` job on `master` is green.
17. `pnpm --filter web build` passes (shared-types is consumed raw by Next: relative imports inside it stay extensionless, ratchet Check E). No `docs/infrastructure` or architecture diagram change (CLAUDE.md section 4 is not triggered: no service, queue, Lambda, scraper, database, hosting provider or major library is added, removed or replaced).

**(The report of the owner's gate run, decided 2026-12-22)**

18. The Story 11.2 gate tool does not score types or categories (its labels carry none, its scorer never reads them) and **is not edited** (owner rule). A separate **read-only** reporting step delivers the "reported, not gated" figures of AC 13: a pure scorer in `packages/domain/src/extraction-eval/` (new file beside the gate modules; the only existing file touched there is the barrel, one export line; 100% unit tested, hand-calculated expected numbers on a fictional recording) and a script `apps/backend/scripts/score-taxonomy-from-gate-recording.ts` that reads `gate-recording.json` and a **private** `taxonomy-labels.json` the owner writes in the set folder (per post id: expected and must-not-include types and categories, and a kind tag such as fun-run, mass-workout, hike, parenting, nature-walk, none). It prints **counts only**, with the same `#n` post numbering as the gate's public report: per new value, labelled posts, runs per arm that carry it, misses; and false moves, per arm, away from `COMPETITION`, `FAMILY_AND_KIDS` and `SCIENCE_AND_ENGINEERING` on posts not labelled with the new value. It refuses a recording or labels path inside the checkout (reuse `refuseInsideCheckout` from `gate-files.ts`), names no post, URL, caption or event name, writes no file in the repo and is never a CI step. `gate-library-no-gateway.test.ts` and the single-place ratchets stay green.
19. The pull request description (written by the dev agent, public: no real post, name or URL) lists the owner-run steps of "The gate run" (Dev Notes) in order, attaches `gate-report.md` once it exists (never `gate-report-private.md`, never the set folder), and the story's "Gate run record" (Dev Agent Record) holds the counts, the verdict, the new fingerprint, the measured filter enum count, the owner's golden-corpus run and the AC 18 figures.
20. **Out-of-scope files stay untouched** (`git diff --stat` against the baseline is reviewed against the File Change Plan): the Story 11.2 gate tool and its modules, the second-call and tier-call prompts, any migration, `eventTypeEnum` except its comment, any UI beyond the held-input constant and its readers, `design-artifacts/`, Stories 11.28, 11.29, 12.2 and 12.8a.

## Tasks / Subtasks

- [x] Task 1: Types, definitions and boundaries (AC: 1, 2, 3, 4)
  - [x] 1.1 `packages/shared-types/src/index.ts`: add `ACTIVITY` before `OTHER` in `EventType`; `PARENTING` and `NATURE_AND_ADVENTURE` before `OTHER` in `EventCategory` (relative imports stay extensionless).
  - [x] 1.2 `event-category-definitions.ts`: the two entries, the new `FAMILY_AND_KIDS` definition, three boundaries, `EVENT_TYPE_BOUNDARIES`, header comment. Copy the proposal text byte for byte (single line, no smart quotes); for `EVENT_TYPE_BOUNDARIES` the text was later replaced by the owner (2026-12-23, see Change Log).
  - [x] 1.3 Add the one renderer for the type sentence beside `renderEventCategoryGlossary()` in `apps/backend/src/lib/ai-gateway/` (see Dev Notes, design decision D7); unit test it.
- [x] Task 2: The register (AC: 5, 6, 7)
  - [x] 2.1 `events.graphql` (both enums), then `pnpm codegen` in `apps/backend`, then `apps/web`; commit both generated files; confirm `apps/web/fix-codegen.js` still runs clean.
  - [x] 2.2 `en.json` and `id.json` keys; run `locales.test.ts`, `schema-consistency.test.ts`, `codegen-consistency.test.ts` unmodified.
  - [x] 2.3 `packages/database/schema.ts`: the two comments only; confirm no drizzle-kit output (`pnpm --filter @festgrid/database run generate` must report "No schema changes"; delete nothing it does not emit, commit nothing it emits).
- [x] Task 3: Readers of the type (AC: 9, 10, 11)
  - [x] 3.1 `compose-highlight.ts` row and precedence; tests (every existing type pinned, four new cases); 100% coverage gate.
  - [x] 3.2 `compute-display-flags.test.ts`: the pin tests of AC 10 (no change to the function).
  - [x] 3.3 `build-filter-extraction-request.ts` types line through the renderer; record the measured enum count in the Dev Agent Record; if over 345, move `types` out of the `enum` as `categories` was.
- [x] Task 4: The main prompt through the variant (AC: 12)
  - [x] 4.1 `production-extraction-variant.ts` item 2 only; update the header comment text **except** the fingerprint (that waits for the gate, Task 9).
  - [x] 4.2 Regenerate the request-lock fixtures (see Dev Notes: LF line endings, there is no update switch) so that the diff shows only item 2, the glossary lines (two new, one reworded, three boundaries) and the two enum arrays of `response-schema.json`. Confirm `request-L*.json` do not move (or say which and why).
  - [x] 4.3 `pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts plan --set <empty or synthetic set>`: proves arm A is the last gate's prompt at `origin/master` and prints arm B's hash (the offline rehearsal of the pre-flight; no key, no call). Record the candidate hashes in the Dev Agent Record **as not yet recorded in `extraction-fingerprints.ts`**.
- [x] Task 5: Golden corpus and definitions ratchet (AC: 4, 15)
  - [x] 5.1 Five fictional fixtures and the header; positive-confirmation test for both new names; Check B scan of `EVENT_TYPE_BOUNDARIES` with its negative control; Checks A, C, D, E run unmodified at 25 values.
- [x] Task 6: The input hold (AC: 16, 17)
  - [x] 6.1 `HELD_INPUT_ENUM_VALUES` (and the small predicate, if used) in `packages/shared-types`; every offering list reads it (list in AC 16); `correction-dialog.tsx` per the decision of Pre-Coding Gate item e.
  - [x] 6.2 The ratchet test in `apps/web` (scan of `apps/web/src` and `packages/ui/src` non-test sources; negative controls: a list with an unfiltered `Object.values(EventType)` feeding options is flagged, a labels-only use is not, a file that reads the constant is not); component tests: the home filter list and the correction dialog's options do not contain the three values, but a value already selected on the event stays visible and submittable (item e).
  - [x] 6.3 `pnpm --filter web build`.
- [x] Task 7: Taxonomy report of the gate run (AC: 18)
  - [x] 7.1 Pure scorer in `packages/domain/src/extraction-eval/` + barrel line + tests with a fictional recording (hand-calculated numbers, 100% coverage).
  - [x] 7.2 The script, argument errors, path refusals, counts-only output; tests on the fictional recording written to a temp folder outside the checkout.
- [x] Task 8: Documents (AC: 8, 17)
  - [x] 8.1 PRD marks, `backend-database.md` note, AD-44 marks, `project-context.md` sentence (done 2026-12-22). The AD-61 sentence was written on 2026-12-23, after the gate passed.
- [x] Task 9: Gate run and record (AC: 13, 14, 19), **owner-run, dev agent waits**
  - [x] 9.1 The dev agent finishes Tasks 1 to 8, opens the pull request as a **draft** (the fingerprint ratchet is expected red on the main fingerprint only until 9.4) and hands the owner the steps of "The gate run".
  - [x] 9.2 The owner runs the gate and the report script. A `FAIL` stops the story and goes back to the owner (fallback in AC 14).
  - [x] 9.3 After a `PASS`: paste the `release` output into `extraction-fingerprints.ts`, the ratchet literal and the variant header; attach `gate-report.md`; AD-61 sentence.
  - [x] 9.4 Full checks through the repo tooling; mark the pull request ready; status `review` (never `done`).
- [ ] Task 10: Verification (AC: all)
  - [ ] 10.1 `run-check.ts` / `run-act-with-checks.ts` for lint, build and tests of `packages/shared-types`, `packages/domain`, `apps/backend`, `apps/web`, `packages/ui` (rebuild `packages/domain` and `packages/database` dist before backend tests; compare the two known local-only backend failures with `mailbox-runner/test-baseline.json` when it exists).
  - [ ] 10.2 `git diff --stat` against `baseline_commit` reviewed against AC 20.

### Review Findings

Code review 2026-12-23 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; branch diff against `origin/master`, 42 files). Acceptance Auditor: no AC violated.

- [x] [Review][Decision] The AI filter prompt now offers `ACTIVITY`, `PARENTING` and `NATURE_AND_ADVENTURE`, but no stored event carries them until Story 11.29 backfills — a filter request such as "fun run" can resolve to `types: [ACTIVITY]` and match nothing, where it used to match COMPETITION or FESTIVAL events. The web hold (AC 16) does not cover the AI path. Options: accept until 11.28/11.29, or hold the new values out of the filter prompt too. [apps/backend/src/lib/ai-gateway/build-filter-extraction-request.ts] **Resolved (owner, 2026-12-23): hold them out of the filter prompt too; done (AC 11 amended).**
- [x] [Review][Decision] `_bmad-output/project-context.md` now says the main prompt "changed through the gate" while the gate has not run (Gate run record empty, `extraction-fingerprints.ts` untouched). Options: keep the sentence and merge only after the owner's PASS (as the story says), or reword it to "candidate, pending the gate" now. [_bmad-output/project-context.md] **Resolved (owner, 2026-12-23): reworded to "candidate, pending the replay gate".**
- [x] [Review][Patch] `scoreTaxonomy` drops answered runs whose text `readTaxonomyEvents` cannot read, without counting them: they appear in no run count and the report has no "unreadable runs" line, so hit rates read better than they are. Count them per arm and print the post numbers. [packages/domain/src/extraction-eval/taxonomy-recording-score.ts:165]
- [x] [Review][Patch] Label ids that match no recorded post are ignored silently (only recorded posts without labels are reported); a stale or mistyped id makes the report look cleaner. Report label ids with no recording. [packages/domain/src/extraction-eval/taxonomy-recording-score.ts:161]
- [x] [Review][Patch] Post numbers `#n` are taken over posts that have cells in the recording (`[...new Set(cells.map(...))].sort()`), while the gate numbers its whole sorted post list; a post with no cells would shift every number and point the owner at the wrong post. Number over the same list as the gate, or check that the sets are equal and fail otherwise. [packages/domain/src/extraction-eval/taxonomy-recording-score.ts:161]
- [x] [Review][Patch] Labels are looked up in a plain `{}`: a post id such as `constructor` resolves an inherited function and throws; `__proto__` is lost. Use `Object.create(null)` or a `Map`. [packages/domain/src/extraction-eval/taxonomy-recording-score.ts:166]
- [x] [Review][Patch] `parseTaxonomyArgs` accepts a repeated flag and silently keeps the last; refuse a duplicate. [apps/backend/src/lib/ai-gateway/taxonomy-gate-recording-command.ts]
- [x] [Review][Defer] Deploy-order window between the AI-processor/ingestor Lambdas (new prompt writes the new values) and the API Lambda (new GraphQL enums) — unverified whether one CDK deploy makes it atomic; check at merge time, after the gate. — deferred, only reachable after the gate PASS and the merge
- [x] [Review][Defer] The held-input ratchet matches only literal `Object.values(EventType|EventCategory)` (renamed import, `Object.keys`, a hand-written list escape it; the test says so) and scans only `apps/web/src` and `packages/ui/src`. — deferred, spec'd (AC 16 owner-approved shape); Story 11.28 removes the hold

Dismissed as noise or by design (17): prompt ships before its gate (merge waits for the owner's PASS, decisions file); ACTIVITY vs COMPETITION and the boundary prose (text copied from proposal section 4.1); fixture 18/20 expectations and no type-axis fixture (the owner's gate measures the type axis); FAMILY_AND_KIDS recall (measured by the gate, not gated); `HELD_INPUT_ENUM_VALUES` typing and the shared-name collision (no shared name today); the cwd-dependent ratchet and command tests; `findUnheldOfferings` exported from a test file; mock-only correction-dialog test; the 226/345 filter-schema pin; the ACTIVITY highlight row and its copy ("Bersama"); the lenient run counting (report-only, not gated); shallow label validation; the CLI parser's error wording; privacy of `err.message` (reads only counts, `readJsonFile` prints no content); the stale `eventTypeEnum` (unused, owner-approved comment only); the `id.json` "Parenting" label; no a11y case for the correction dialog (no control added, rule file lists it as a known gap).

All 5 patches applied 2026-12-23 in the supervising session (owner: "do them all here"). The taxonomy report now reads `frozen.json` beside the labels file, so the labels file stays in the set folder. Note: until the fingerprint is recorded (Task 9.3), `extraction-replay-gate-commands.test.ts` fails as well as the fingerprint ratchet, because it reads the working tree as `origin/master`.

After the first CI run (owner approved, 2026-12-23): the schema size pins of Story 11.1 moved with the three new values (71 to 74, 74 to 77 enum values), and the local model reader of Story 11.15 now passes the system text with `--system-prompt-file`, because the longer prompt passed its Windows command-line guard (32,714 of 32,000 characters). Outside the File Change Plan. A real CLI read with this flag has not run yet.

#### Review round 2 (2026-12-23): the replaced `ACTIVITY` type sentence (`git diff f97b1967..HEAD`, follow-up change only)

Scope: `EVENT_TYPE_BOUNDARIES`, both request-lock instruction fixtures, the renderer test, the fingerprint and gate reference, the document updates. Read-only; no live Gemini call, prompt text and schema untouched, nothing pushed. Layers: the three subagent reviewers were not launched for this small follow-up (one grep-driven pass in the supervising review session); checked by hand against the diff, the story ACs and the area rules. Rules read: `_bmad-output/project-context.md` (core; the diff touches only `apps/backend` prompt code, `packages/shared-types` and documents, whose area index entry is "this file only" for shared-types; `backend-database.md` and `security.md` were not read in this pass, so no rule check against them is claimed). Offline check run: `tsx --test` on the renderer, fingerprint ratchet, request lock, definitions ratchet and filter-request tests: 46 of 46 pass. The recorded fingerprint `db56e4398498302f+1a2ceed215b21360` is the one the ratchet reproduces; the second-call and tier-call fingerprints did not move. The two fixtures differ from the previous commit only on item 2, and the sentence in them is byte-equal to `EVENT_TYPE_BOUNDARIES`.

- [x] [Review][Patch] Architecture spine AD-44 Rule 11 still states the old rule ("...A race or contest with ranked results, prizes for winners or race categories stays `COMPETITION`; an event with both may carry both"), marked BUILT. The prompt no longer says it, so the spine contradicts the shipped text. Rewrite to the new meaning (no ranked winners is `ACTIVITY`; ranked winners use `COMPETITION`) and say whether an event with both a fun run and a ranked race may carry both types is now left to the model (see the Decision below). [`_bmad-output/planning-artifacts/festgrid-architecture-spine.md` lines 3136 to 3142]
- [x] [Review][Patch] `_bmad-output/project-rules/backend-database.md`, "Event categories" note, still says "participants take part and no winners are ranked ...; a race with ranked results stays `COMPETITION` and an event with both may carry both". Same fix as above (this rule file is read by every later prompt story). [`_bmad-output/project-rules/backend-database.md` line 31]
- [x] [Review][Patch] The story file's own text still describes the old sentence or an unfinished gate: AC 4 and Task 1.2 and Dev Notes "exact section 4.1 text" / "copy the proposal text byte for byte" (the shipped sentence is the owner's replacement of 2026-12-23, not section 4.1); Implementation Plan line "exact section 4.1 text"; AC 14 and Completion Notes "Tasks 9 and 10.1 are not done and the status stays `in-progress`"; Completion Status last box and the `Not yet: extraction-fingerprints.ts ...` line under File List (both files are now changed and the AD-61 sentence is written; the File List also lacks the two changed fixtures and the two fingerprint files); the Gate run record is empty or says `NOT YET` with the first candidate's hashes (`13b57b1774ae53a0`, `fba4d606c7a7` / `4bc7aa14706d`) that no longer match the shipped prompt (`5253bfc5fd39`, `db56e4398498302f+1a2ceed215b21360`). Update the story: add an AC 4 note "superseded 2026-12-23 by the owner's wording, see Change Log and decisions file", fill the Gate run record from the second run (counts only), fix the status lines. The Change Log has no entry for the follow-up either. [this file]
- [x] [Review][Patch] The shipped gate run is the second one, and its record cannot reproduce the PASS: the Gate run record has no arm A and arm B hashes for the second run (only the candidate hash `5253bfc5fd39` in a note), no request count per Pacific day and no per-value taxonomy table. Add them (counts only) so AC 14 "the public gate report attached" is traceable. [this file, Gate run record]
- [x] [Review][Patch] Stale comment structure in `EVENT_TYPE_BOUNDARIES`' doc block: the inserted line "The first wording was replaced ..." sits between "...the one renderer `renderEventTypeBoundaries()`" and its parenthesis "(apps/backend/src/lib/ai-gateway/)", leaving a sentence without its full stop and a dangling location. Move the inserted line below the parenthesis. Comment only, but a comment change in this file does not move any fingerprint (the ratchet hashes the rendered prompt and schema, not the source). [`packages/shared-types/src/event-category-definitions.ts` around line 267]
- [ ] [Review][Decision] **OPEN (owner, 2026-12-23: leave open; the spine and rule file state only the shipped sentence and say the both-types case is open).** Mixed events. The old sentence told the model that a fun run beside a ranked race may carry both types; the new one drops it and says "When winners are ranked, use COMPETITION". The gate set measured the result (no lost events, `COMPETITION` never lost), but nothing in the set tells whether a post with both a fun run and a ranked race now comes back as `COMPETITION` only. Consequences that read this: Story 11.29's write rule (remove `COMPETITION` only from a G1 event whose answer has `ACTIVITY` and not `COMPETITION`), the composer's `ACTIVITY` + `COMPETITION` test and the display-flag pin (still valid, the code supports both types). Options: (a) accept it and record it in AD-44 Rule 11 as "a mixed event is typed by its ranked part" (Recommended: it is the wording the gate passed); (b) leave open and ask the owner to name one mixed post in the next gate set. Needs the owner.
- [ ] [Review][Decision] **OPEN (owner, 2026-12-23: not decided yet; fact the owner asked about: the nature and activity posts found in production today are NOT part of the gate set, they were only run in a rehearsal probe on thumbnails, which is not a gate. Do not decide it here).** The sentence is tuned on posts of the frozen set (the story's own caveat): the second gate run was the confirmation run, not a fresh never-read set (AC 13 asks for a fresh set with labels written first). The owner accepted it ("terima dan lanjutkan"), recorded above. Confirm whether this stands as the AC 13 evidence or a fresh set is wanted before Story 11.28 lifts the web hold. Needs the owner.
- [x] [Review][Patch] The sprint change proposal `sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md` section 4.1 still holds the first wording, and the story, spine and proposal all call it "the exact text". Left as is because it is the history of the approved proposal; add one line under section 4.1 that the wording was replaced on 2026-12-23 (owner, decisions file) so nobody copies it again. Covered by the first Patch above only if the spine is fixed; the proposal line is a one-line addition. A one-line note under section 4.1 that the wording was replaced on 2026-12-23 (owner, decisions file), so nobody copies it again. Nothing was deferred to `deferred-work.md` or the backlog in this round.

Verified, no finding: the renderer test (`startsWith('ACTIVITY is for ')`, `no ranked winners`) matches the shipped sentence; Check B (underscored tokens) passes because the new sentence has none; Check D (fewer than 3 category names outside the glossary) is unaffected; the filter prompt enum count (226, ceiling 345) is unchanged because the sentence adds no value; `project-context.md` and the AD-61 sentence say PASS 2026-12-23 consistently with the fingerprint file and the gate reference ("6 runs of 22 posts", 264 of 264 cells); the status moves (`review`, sprint-status) follow AC 14 after a PASS; the merge of `origin/master` brought in only the Vercel files (`apps/web/scripts/vercel-ignore-build.sh`, `apps/web/vercel.json`), unrelated to this story.

## Dev Notes

### Design decisions of the source proposal (recorded, with their status)

| # | Decision | Status |
| --- | --- | --- |
| D1 | One story and one gate for all three values (every value changes the main prompt by derivation); fallback: split the gate along categories and type | Approved by the owner 2026-12-22 (assumption 1) |
| D2 | No Postgres migration (`event_type` backs no column) | Re-checked against `schema.ts` by the root session 2026-12-22; owner rule "no migration" in the decisions file |
| D3 | L8 needs Story 11.2 only (the QR story 12.2 is slice L2b) | Decided by the owner 2026-12-22 (assumption 3) |
| D4 | The web hold `HELD_INPUT_ENUM_VALUES` (AC 16) | Owner rule in the decisions file; assumption 4 **still to be confirmed at the gate** (item a) |
| D5 | `ACTIVITY` highlight row and precedence | Approved (assumption 5) |
| D6 | No `HIGHLIGHT_RULES_VERSION` bump | **To be confirmed at the gate** (item b) |
| D7 | The type sentence lives in `EVENT_TYPE_BOUNDARIES` in the definitions file, rendered into the `types` line of both prompts, not into the category glossary | **To be confirmed at the gate** (item c) |
| D8 | Science boundary (`nature-vs-science`) | Approved (assumption 7) |
| D9 | Category order PARENTING then NATURE_AND_ADVENTURE before `OTHER` | **To be confirmed at the gate** (item d) |
| D10 | Gate-run taxonomy figures by a separate read-only script (AC 18) | **Owner answer, 2026-12-22, in the story-creation session** ("New read-only script"; the alternatives were no code and extending the gate tool) |
| D11 | Backfill reader, write rule and cue lists (Story 11.29 only) | Approved (assumptions 9, 10, 11); not this story |

### Architecture and technical constraints

- **Both enums reach the main call by derivation**, so adding a member *is* a prompt change: `production-extraction-variant.ts` builds `enum: Object.values(EventType)` (line 27), `enum: Object.values(EventCategory)` (line 31), the types line from `Object.values(EventType).join(', ')` (line 224) and the category glossary from `categoryGlossary` in the prompt context. The fingerprint ratchet (`extraction-fingerprint.ratchet.test.ts`) fails the moment the code changes; **that is correct and expected until the gate passes** (AD-61: "never edit a prompt or a schema to make a hash fit"). Do **not** record a locally computed fingerprint before the owner's `PASS`: recording a fresh hash of an intentionally changed prompt is exactly what the gate exists to prevent. The ratchet stays red on `main` only, in the draft pull request, until Task 9.3.
- **The extraction schemas validate by derivation too:** `extracted-event.schema.ts` and `proposed-event-correction.schema.ts` (backend), the domain's `filter-node-schema.ts` and the two `transformGemini...` functions all use `Object.values(...)`, so `ACTIVITY` and the two categories are accepted without edits. A value outside the enum fails Ajv and drops the whole extraction (AD-44 Rule 2): this is why API, AI processor and web must all know the values (they ship in one pull request).
- **Second call (arms S and X) and tier call:** their texts list `activityType` values (`RACE_PACK_COLLECTION` and so on). That is the **`events.activity_type` column, a different axis** from `EventType.ACTIVITY` (the proposal section 2.3 says so). Do not touch `post-extraction-prompts.ts`; their fingerprints must not move (the ratchet's second and tier assertions stay green; if one moves, stop and ask).
- **Check B scans only underscored ALL-CAPS tokens**, so `ACTIVITY`, `COMPETITION` and `PARENTING` in prose pass; every underscored token (`NATURE_AND_ADVENTURE`, `FAMILY_AND_KIDS`) must be a real member, so the new rules can only be written in the same change that adds the members. Check D ("fewer than 3 distinct `EventCategory` names outside the glossary block" in each built prompt): the `types` sentence names `ACTIVITY` and `COMPETITION`, which are types, not categories; do not add category names to it.
- **AD-44 Rule 7 window (accepted, recorded):** the API, AI-processor and ingestor Lambdas deploy separately, so a writer may emit `ACTIVITY` or a new category for a short time before the API can serialize it; an unserializable value nulls that event's whole list with a masked error and heals when the deploy completes. The web deploys 2.5 to 3 minutes **before** the API (`project_deploy_skew_web_before_api`), which is why the labels may ship now but the **inputs** wait (AC 16). `check:graphql-skew` validates documents, not enum values in variables, so CI would not catch an offered-too-early value.
- **Highlight composer (AD-59):** `ruleTypeOf(types)` falls back to the `OTHER` row for a type with no row; the new row is data inside `TYPE_RULES`, `TYPE_PRECEDENCE` is the precedence. `HighlightRuleType = keyof typeof TYPE_RULES`, so the `as const satisfies Record<string, TypeRule>` literal must carry the row for `TYPE_PRECEDENCE` to type-check. `compose-highlight.test.ts` already pins existing types; extend it, do not loosen it.
- **Display flags (AD-58):** `compute-display-flags.ts` special-cases only `COMPETITION` (`isCompetition`). Nothing to change; the new tests prove it.
- **Package boundaries:** pure constants and the held-values constant in `packages/shared-types` (no logic, no React, no DB); pure scorer in `packages/domain` (no `fs`, no DB, no React: the script in `apps/backend/scripts/` does the file reading); the renderer for the type sentence in `apps/backend/src/lib/ai-gateway/` beside the glossary renderer; web lists only read the constant. No state management, no new loader, no analytics event, no i18n keys beyond AC 7 (see below).

### Current state of the files this story changes (read at story creation; the dev agent re-reads each before editing)

| File | Today | This story changes | Must be preserved |
| --- | --- | --- | --- |
| `packages/shared-types/src/index.ts` | `EventType` 12 values (`OTHER` last), `EventCategory` 23 values (`SCIENCE_AND_ENGINEERING` before `OTHER`) | the three members | declaration order is facet order; `OTHER` last; extensionless relative imports |
| `packages/shared-types/src/event-category-definitions.ts` | 23 definitions, `CATEGORY_BOUNDARIES` ending with `science-and-engineering`, header says 23-value taxonomy | AC 2, 3, 4 | every existing rule's text; at most 280 chars per definition; type-only import of `EventCategory` (runtime cycle note in its first lines) |
| `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` | frozen RC text; `allowedTypes` at line 224; item 2 at line 245 | item 2 only | everything else byte for byte; `RC_FACTS_STAGE_AND_SPEAKERS_BLOCK`; `maxOutputTokens` 8192 |
| `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` | `types` line 19 lists `Object.values(EventType)`; `types` leaf `enum` at line 80 (unrolled into 7 copies); `categories` leaf is a plain string | types line (sentence) | the 345 ceiling; the `categories` non-enum workaround |
| `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/*` | the locked production request (RC) | text, glossary and enum arrays per AC 14 | `request-L*.json` unless they really move |
| `apps/backend/src/lib/ai-processor/extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts` | main `85f1129049f7bb5d+7df66da1030dea3f`, model `gemini-3.5-flash-lite`, cap 8192 | main value, gate reference, literal (after PASS only) | S, X and tier values; model; caps; all negative controls |
| `packages/domain/src/events/compose-highlight.ts` | 12 `TYPE_RULES` rows, `TYPE_PRECEDENCE` without `ACTIVITY` | row and precedence | every other row's output (pinned) |
| `packages/database/schema.ts` | `eventTypeEnum` (12 values, unused), comment "expect values from eventTypeEnum" at line 503 | two comments | the declaration itself (no value added) |
| `apps/web` lists and `correction-dialog.tsx` | build options from `Object.values(EventType)` and `Object.values(EventCategory)` | read the constant | labels via `buildEnumLabels`, URL parsing, the form's submit payload |
| `packages/ui` `CorrectionForm.tsx`, `core/multi-select.tsx` | options and selection come in as props; `MultiSelect` shows a button per **option** only | nothing, unless item e needs a prop | a selected value that is not among the options is still in the form state and still submitted, but has no button |

### The gate run (owner-run steps, in order)

The dev agent has no key and makes no live call. Nothing here runs until the owner says so.

1. **Write a fresh set outside the checkout** (the tool refuses a path inside it): real posts with images, never read by a model before and never used by an earlier release (the history file decides), including multi-event posts and posts of each new kind (fun run or fun bike, mass workout, hike or camp, parenting class, nature walk or stargazing). Per post `label.json` and `gate.json` as in `extraction-accuracy-eval.md` ("The replay release gate"), and, for AC 18, one private `taxonomy-labels.json` (expected and must-not-include types and categories per post id, and a kind tag). **Write every label before any model output is read.**
2. `freeze`, then a `--rehearsal` run on a few posts (`plan` prints the request ceiling and proves arm A is the last gate's prompt at `origin/master`; a rehearsal is not a gate).
3. `run --runs 6` or more with `--max-requests` sized from the ceiling, over one or more Pacific days with `--resume`.
4. `score`, then `pnpm --filter backend exec tsx scripts/score-taxonomy-from-gate-recording.ts --recording <set-or-out>/gate-recording.json --labels <set>/taxonomy-labels.json` (AC 18).
5. `release` prints the new main fingerprint and the gate-reference line for AC 14; `release --record --history <file>` appends the set to the history. The owner reads the taxonomy figures and decides; a `FAIL` stops the story and asks (fallback: gate the categories half and the type half separately; no edit of a text or schema to make a hash fit).
6. The dev agent (or a follow-up session) pastes the `release` output (AC 14), attaches `gate-report.md`, and the owner merges after reading it. `gate-report-private.md` and the set folder are never committed or attached.

### The held-input hold, in detail (AC 16)

- **Shape (dev agent's call, within the rule that exactly one place defines it):** `export const HELD_INPUT_ENUM_VALUES: readonly string[] = [EventType.ACTIVITY, EventCategory.PARENTING, EventCategory.NATURE_AND_ADVENTURE]` in `packages/shared-types`, plus an optional one-line predicate. Compare by **string value**: `correction-dialog.tsx` iterates the **generated** GraphQL enums (`@/generated/graphql`), the other lists the shared-types enums, and both hold the same strings.
- **Ratchet (Vitest, `apps/web`, a source scan like the other web ratchets):** scan non-test files under `apps/web/src` and `packages/ui/src`; every occurrence of `Object.values(EventType)` or `Object.values(EventCategory)` that is not the argument of `buildEnumLabels(` must sit in a file that reads `HELD_INPUT_ENUM_VALUES` (or the predicate). Document the known limit in the test comment: a hand-written literal list of values is invisible to the scan; review for that. Negative controls prove the scan flags an unfiltered list and passes a labels-only use and a filtered list. Story 11.28 removes the constant or empties it and keeps this test (its AC names that choice).
- **Item e (decided at the gate, recommended default):** a moderator opening the correction dialog on an event that already carries a held value (possible once the AI processor deploys, before Story 11.28) must not have it hidden silently: with a held value selected on the event, the options include it (so its button shows pressed and can be toggled off); held values the event does not carry stay out of the options.

### Architecture & UX Gate Findings

Epic 11's readiness report (`epic-readiness/epic-11-readiness.md`, `swept: true`, 2026-11-27) covers 11.1 to 11.22 and predates this story, so the guard "does this story contain something the sweep did not anticipate" was applied: it adds **no** new external service, data entity, queue, Lambda or infrastructure dependency (the sweep's G1-1 to G3-2 findings do not touch it; its carried corrections, "build on the existing eval harness and the schema-size check" (AC-6) and "the gate must replay the post-extraction call", are met by Story 11.2, which is done). Gate 1 and Gate 3 were therefore **not re-run**, and the reasoning is recorded here; Gate 2 was run **inline** in this session (the harness does not spawn subagents unless the owner asks) from the loaded evidence, with Freya's lens (UI complexity and reusability).

- **Gate 1 (architecture and infrastructure): no gap found.** No resolver, query or mutation is added (three additive enum members of existing GraphQL enums); the web calls no database, domain-only or external service; no secret or business rule in the frontend; no infrastructure. The AI path stays on the adapter and the three-queue pipeline (the prompt change is inside the existing main call). The taxonomy report script is a local, read-only tool over a local file and imports no gateway client.
- **Gate 2 (UI complexity and reusability): no gap found.** No new component, hook or variant: the filter lists and `CorrectionForm` already render options generically from props; `HELD_INPUT_ENUM_VALUES` is a pure constant, not a UI mechanism. **Observation for the owner (not scope):** the longest new label, "Alam & Petualangan" (EN "Nature & Adventure"), appears on event cards and the detail category tiles from the first deploy that stores such data, while Story 11.28's chip-and-tile fit check at 320, 768 and 1280 px runs after. The title-block tiles wrap today; if the owner wants the fit proven earlier, add a screenshot pair here. `DESIGN.md` and `EXPERIENCE.md` were not loaded: nothing visual changes.
- **Gate 3 (foundational and cross-cutting): no gap found.** The one shared mechanism this story needs, the replay gate, exists (Story 11.2, done); the definitions source and renderer exist (Stories 0.52 to 0.54, this story is the sixth and seventh additions); i18n, codegen and the fingerprint ratchet exist. Story 11.28 (lifts the hold) and Story 11.29 (backfill) are already in `epics.md` and `sprint-status.yaml`; no new prerequisite story is created, so `epics.md` and `sprint-status.yaml` get no new rows.

### Data Type Compatibility & Migration Requirements

- **Mismatch check:** none. `events.types` and `events.categories` are `text[]` (GIN-indexed): new string values need no DDL and no backfill (Story 11.29 re-tags existing events by a data script, not a migration). The `event_type` Postgres enum backs no column and is deliberately **not** extended (an edit would make `drizzle-kit generate` emit `ALTER TYPE ... ADD VALUE`, a first-ever enum migration for a type nothing uses); `event_category` was retired by Story 0.53.
- **TypeScript and contract updates (all additive):** `EventType` +1, `EventCategory` +2 in `packages/shared-types`; SDL enums +3 members; both generated files regenerated; `EVENT_CATEGORY_DEFINITIONS` is `Record` over the category keys, so `tsc` fails until both entries exist (the exhaustiveness proof); `TYPE_RULES` row; nullability and optionality of every field unchanged.
- **Backward compatibility and rollout:** old stored events never carry the new values, so no reader breaks; new values appear only after the AI processor deploys; labels ship in the same pull request and the web deploys first, so the reverse skew cannot happen; the opposite skew (web offering an input before the API accepts it) is closed by AC 16. Rolling back after a row carries a new value is the AD-44 Rule 8 problem: clean those rows first.
- **Verification:** `tsc` exhaustiveness, `schema-consistency.test.ts` and `codegen-consistency.test.ts` (exact set equality, generic), `locales.test.ts` (exact key equality), `seed.test.ts` and `seed-volume.test.ts` (every seed string is a member; generic), the definitions ratchet at 25 members, the request lock, the fingerprint ratchet after the gate, `pnpm --filter web build`.

### Analytics, i18n, state, loaders, setup

- **Analytics (AD-5):** none; no event, no payload.
- **i18n (AD-6), exact keys:** `EventType.ACTIVITY` = en "Activity", id "Aktivitas"; `EventCategory.PARENTING` = en "Parenting", id "Parenting"; `EventCategory.NATURE_AND_ADVENTURE` = en "Nature & Adventure", id "Alam & Petualangan". No other string; the gate and script output is operator text, not UI.
- **State management:** none new (filters stay URL state through nuqs, server data through React Query); the hold changes only which options are offered.
- **Loaders:** none (no asynchronous UI added).
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched.

### Testing standards that apply here

- `packages/domain`: 100% lines, statements, functions and branches (`c8`, `all: true`); never exclude a production file; the new scorer needs a test for every branch.
- `apps/backend`: `node:test` files; rebuild `packages/domain` and `packages/database` dist before backend tests; `pnpm --filter backend test` runs through the row-count ratchet (no new row may remain; the new tests write no database rows). Two backend tests are known local-only failures (`test-baseline.json`); lock-fixture tests also read CRLF on a Windows checkout and fail locally on files that are not LF: generate the fixtures with LF endings and compare with the master baseline before claiming a regression.
- `apps/web`: Vitest and Testing Library; a component test for the home list and the correction dialog; the source-scan ratchet. An accessibility case is not added (no control is added or changed; the lists lose three options).
- **Live runs:** none by the dev agent (no Gemini, no production database, no AWS, no paid scrape). The golden corpus live run and the gate are the owner's.
- Use the repo's own tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw `pnpm`; local Postgres, when a test needs it: `DATABASE_URL=postgresql://postgres:postgres@localhost:55432/festgrid` (the owner's throwaway cluster; the exported value wins over `.env`).

### References

- Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md` (section 4.1 exact text, 4.2 prompts, 4.4 PRD, 4.5 AD-44, 6 risks, 9 assumptions)
- Architecture spine: AD-44 Rules 2 to 11 (lines 2916 to 3195; Rule 11 for `EventType`), AD-58 (display flags), AD-59 (highlight composer), AD-60 (second call; frozen S, X, tier), AD-61 (replay gate and fingerprint ratchet)
- `docs/infrastructure/extraction-accuracy-eval.md`: "The fingerprint ratchet (Story 11.4)" and "The replay release gate (Story 11.2)"
- Precedent stories: `0-54-amend-event-category-cardinality-and-add-science-and-engineering.md` (the register path for a new category), `11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet.md` (fingerprints and request lock), `11-2-build-the-replay-release-gate-with-a-fresh-caption-set-per-release.md` (the gate tool, its recording shape in `packages/domain/src/extraction-eval/gate-types.ts`)
- Epic readiness: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (corrections AC-6 carried: built on the eval harness and the schema-size check; met by 11.2)
- PRD: section 4.1 (`EventType`, `EventCategory` blocks), section 5 "AI Extraction Quality" (FR141)
- Owner decisions: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-27.md`

## Global Rules References

- `_bmad-output/project-context.md` (core, and the "Planned changes in flight: Epic 11 and Epic 12" block: the extraction prompt changes only through a variant and the Story 11.2 gate) plus the area files read for the paths in scope: `project-rules/backend-database.md`, `security.md`, `frontend-ui.md`, `testing.md`
- `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- Architecture spine: AD-44, AD-58, AD-59, AD-60, AD-61 (`_bmad-output/planning-artifacts/festgrid-architecture-spine.md`)
- Infrastructure docs: `docs/infrastructure/extraction-accuracy-eval.md` (read; **not** changed: no service, queue, Lambda or database is added)

## Implementation Plan (Rule-Compliant)

### File Change Plan

Create:
- `packages/domain/src/extraction-eval/taxonomy-recording-score.ts` and its test (pure scorer, name is the dev agent's call within this folder)
- `apps/backend/scripts/score-taxonomy-from-gate-recording.ts` and its test (read-only)
- `apps/backend/src/lib/ai-gateway/render-event-type-boundaries.ts` and its test (the one renderer of the type sentence)
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts` (name is the dev agent's call)

Modify:
- `packages/shared-types/src/index.ts`, `packages/shared-types/src/event-category-definitions.ts` (members, definitions, boundaries, `EVENT_TYPE_BOUNDARIES`, `HELD_INPUT_ENUM_VALUES`)
- `apps/backend/src/schema/events.graphql`; `apps/backend/src/generated/resolvers-types.ts`; `apps/web/src/generated/graphql.ts` (regenerated)
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `packages/database/schema.ts` (two comments)
- `packages/domain/src/events/compose-highlight.ts`, `compose-highlight.test.ts`, `compute-display-flags.test.ts`; `packages/domain/src/extraction-eval/index.ts` (barrel line only)
- `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` (item 2; header after the gate), `extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts` (after the gate), `__fixtures__/extraction-request-lock/*`
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` (and its test only to record the measured count)
- `apps/backend/src/lib/ai-gateway/event-category-definitions.ratchet.test.ts`; `apps/backend/src/lib/ai-processor/event-category-golden-corpus.fixtures.ts`
- the held-input readers: `apps/web/src/app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `apps/web/src/features/events/correction-dialog.tsx` (and any further hit of the search)
- documents of AC 8: `prd.md` (section 4.1), `_bmad-output/project-rules/backend-database.md`, `festgrid-architecture-spine.md` (AD-44 marks; AD-61 sentence after the gate), `_bmad-output/project-context.md`
- `sprint-status.yaml` (status moves by the workflow tool only), `backlog.yaml` (promotion of `CC-261221-kjd`)

Do not touch: the Story 11.2 gate tool and its modules (`apps/backend/scripts/run-extraction-replay-gate.ts`, `apps/backend/src/lib/ai-gateway/gate-*.ts`, `extraction-replay-gate-*.ts`, the existing files of `packages/domain/src/extraction-eval/` other than the barrel), `post-extraction-prompts.ts`, `eventTypeEnum` (comment only), any file under `packages/database/migrations/`, `design-artifacts/`, `docs/infrastructure/`, `architecture-diagram.md`, Stories 11.28, 11.29, 12.2, 12.8a.

### Rule Mapping

- AD-44 Rule 3, 4, 5, 6 (membership, one source and one renderer, boundaries, closed register) -> AC 1 to 4, 6, 7, 15, Tasks 1, 2, 5
- AD-44 Rule 11 (`EventType`, no pgEnum edit) -> AC 4, 5, 11
- AD-44 Rule 7 (rollout window), Rule 10 (golden corpus never a CI gate) -> AC 15, Dev Notes
- AD-59 (composer) and AD-58 (flags unchanged) -> AC 9, 10
- AD-61 / FR141 (prompt changes only through a variant and the gate; fingerprint ratchet; never edit to fit a hash) -> AC 12, 13, 14, Task 9
- AD-1/AD-2 (no new endpoint) -> no query or resolver is added
- AD-3 (schema changes ship as drizzle-kit SQL migrations) -> **no schema change**, stated in AC 5 and the Data Type section
- AD-6 i18n (next-intl enum namespaces) -> AC 7; project-context "Locale-Sensitive Data Rendering" -> labels stay unheld (AC 16)
- Package rules (`packages/domain` pure and 100% tested; zod only in web, ajv only in backend; no React in domain) -> Dev Notes, File Change Plan
- Owner standing rules (no live call, no production database, no merge, merge `origin/master` before every push, public repo: fictional fixtures only, counts only) -> AC 13, 18, 19, Testing standards

### Verification Plan

- Unit: domain (composer pins, flag pins, scorer; 100% coverage); backend (renderer, definitions ratchet at 25 members with its new positive confirmation and the `EVENT_TYPE_BOUNDARIES` negative control, golden corpus structure, filter prompt enum count, request lock, fingerprint ratchet after the gate, the script on a fictional recording); web (held-input ratchet with negative controls, home list and correction dialog component tests).
- Generic register tests run **unmodified**: `schema-consistency.test.ts`, `codegen-consistency.test.ts`, `locales.test.ts`, `seed.test.ts`, `seed-volume.test.ts`.
- Build and type: `pnpm --filter web build`, `tsc` of `packages/shared-types`, `packages/domain`, `apps/backend`, lint including `lint:invariants` for `apps/backend`, `eslint-a11y` scope for the touched web files, `pnpm --filter web run check:graphql-skew` (no added exception).
- Offline pre-flight of the gate: `plan` (no key, no call).
- Owner-run: the gate (AC 13), the taxonomy figures (AC 18), the golden-corpus live run (AC 15), the merge.

## Pre-Coding Approval Gate

**Not delegated: the owner answers this gate themselves, one question at a time, each question carrying its own table or context** (decisions file, 2026-12-22). The dev agent starts only after the owner's answers are recorded here, with their source.

- [x] Scope confirmation (the 20 acceptance criteria; one pull request; the gate and the golden-corpus live run are the owner's; the dev agent makes no live call)
- [x] Architecture and boundary confirmation (no migration and no `eventTypeEnum` edit; the gate tool untouched; the pure scorer in `packages/domain`, the script in `apps/backend/scripts`; the held-input constant in `packages/shared-types`; the fingerprint recorded only after a gate `PASS`)
- [x] Testing plan confirmation (the Verification Plan above; the draft pull request carries one expected red check, the main fingerprint, until the gate passes)
- [x] **Assumptions of the proposal's section 9 not yet confirmed, each as its own question:**
  - [x] **(a) Assumption 4, the web hold.** Table to show: the alternative is no hold, accepting a window of about 3 minutes (the web deploys first) in which a visitor who picks a new chip gets one error, and `check:graphql-skew` cannot catch it (it checks documents, not enum values in variables). Approve the hold (`HELD_INPUT_ENUM_VALUES`, lifted by Story 11.28)? State: APPROVED (owner, 2026-12-22, gate answers in decisions file p-11-27.md)
  - [x] **(b) Assumption 6, no `HIGHLIGHT_RULES_VERSION` bump.** No stored event carries `ACTIVITY` before the deploy, so no stored highlight is stale; a bump would make the 5-minute sweep rewrite the version of every active event for no visible change. Story 11.29's backfill composes the new highlight for the events it retypes. Approve no bump? State: APPROVED (owner, 2026-12-22, gate answers in decisions file p-11-27.md)
  - [x] **(c) Assumption 8, where the type sentence lives.** `EVENT_TYPE_BOUNDARIES` in the definitions file, rendered into the `types` line of both prompts through one renderer, not into the category glossary (so the model does not read a type rule among categories). Approve? State: APPROVED (owner, 2026-12-22, gate answers in decisions file p-11-27.md)
  - [x] **(d) Assumption 12, category order.** `PARENTING` then `NATURE_AND_ADVENTURE`, appended before `OTHER` (declaration order is facet order, so this is the order of the filter chips). Approve? State: APPROVED (owner, 2026-12-22, gate answers in decisions file p-11-27.md)
- [x] **(e) Held values already on an event, in the correction dialog (raised at story creation).** Table to show: today `MultiSelect` draws one button per **option**; a held value that is selected on the event but not among the options has no button, stays in the form state and is submitted unchanged, so a moderator cannot see or remove it. Options: (1, recommended) include a held value in the options only when the event already carries it; (2) hide it and accept the invisible value until Story 11.28. State: APPROVED, Option 1 (owner, 2026-12-22, decisions file p-11-27.md)
- [x] Decision recorded at story creation, for the owner's information: the taxonomy figures of the gate run come from a new read-only script (AC 18), owner answer of 2026-12-22 in the create-story session; the gate tool is not edited. State: ANSWERED (owner, 2026-12-22)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (no prerequisite story: Gates 1 and 3 by the epic-11 sweep and the guard above, Gate 2 run inline, no gap; Story 11.2 is `done`, Story 11.4 is `done`)
- [x] Explicit human approval state: **APPROVED** (owner, 2026-12-22, decisions file `p-11-27.md`, "Pre-Coding Approval Gate answers"; item c: the owner first clicked "Put it in the glossary", then confirmed "Keep EVENT_TYPE_BOUNDARIES" on a follow-up; the story stands as written)

## Testing Requirements

- [ ] Unit tests (domain, 100%): composer row and precedence (every existing type pinned, `ACTIVITY` with inclusions, doorprize only, free, `ACTIVITY` + `COMPETITION`), flag pins, the taxonomy scorer.
- [ ] Backend tests: the one renderer, the definitions ratchet (Checks A to E at 25 members, positive confirmation, `EVENT_TYPE_BOUNDARIES` scan with negative control), golden corpus fixtures, the filter prompt enum count (ceiling 345 unchanged), request lock, fingerprint ratchet (after the gate), the report script on a fictional recording; stay green untouched: schema and codegen consistency, `gate-library-no-gateway.test.ts`, single-place ratchets, `build-gemini-request.test.ts`.
- [ ] Web: the held-input ratchet and its negative controls, component tests of the home filter and the correction dialog, `locales.test.ts`, `pnpm --filter web build`.
- [ ] Integration or E2E: none added; the existing e2e filter spec must keep passing (the lists only lose three options).
- [ ] Owner-run, recorded in the Gate run record: the replay gate verdict, the taxonomy figures, the golden-corpus live run.

## Deliverables Checklist

- [ ] Register change: enums, definitions, boundaries, type boundaries, SDL, generated files, locales
- [ ] `ACTIVITY` composer row and precedence, with the unchanged-output pins; display-flag pins
- [ ] Filter prompt `types` line and the recorded enum count
- [ ] Main prompt item 2 through the variant; request-lock fixtures regenerated
- [ ] Five fictional golden-corpus fixtures and the definitions ratchet additions
- [ ] `HELD_INPUT_ENUM_VALUES`, every offering list reading it, the ratchet, `pnpm --filter web build` green
- [ ] Taxonomy report scorer and script
- [ ] Documents of AC 8 (PRD marks, `backend-database.md`, AD-44 and AD-61, `project-context.md`)
- [ ] Draft pull request with the owner-run steps; after the gate: fingerprints and gate reference recorded, `gate-report.md` attached
- [ ] Dev Agent Record and Gate run record filled in

## Out of Scope

- Story 11.28 (lifts the web hold and offers the three values: slice C9), Story 11.29 (backfill of existing events: slice L9), Story 12.2 (QR, slice L2b), Story 12.8a (slice C6d).
- Any change to the Story 11.2 gate tool (`run-extraction-replay-gate.ts` and its modules). If it has a defect, stop and tell the owner.
- The second-call and tier-call prompts and schemas; `events.activity_type` and `events.participation_mode`.
- `eventTypeEnum` (comment only) and any migration; retiring the unused Postgres type (`IDEA-261221-4o1`); chip grouping for 25 categories (`IDEA-261221-sqm`); a wider re-read (`IDEA-261221-85h`).
- Any UI beyond the held-input constant and its readers; `design-artifacts/`; the longest-label fit check at 320, 768 and 1280 px (Story 11.28).
- A `HIGHLIGHT_RULES_VERSION` bump (pending item b), a live Gemini call, a real post, caption, URL, name or phone in any committed file, and `gate-report-private.md`.

## Definition of Done

- [ ] All acceptance criteria satisfied (AC 13 and 14 after the owner's gate `PASS`)
- [ ] Required tests passing, run through the repo's check tooling; `packages/domain` at 100%
- [ ] Lint (including `lint:invariants`) and type checks passing for the touched packages; `pnpm --filter web build` passes
- [ ] The fingerprint ratchet, the request lock and the second-call and tier-call fingerprints all green after Task 9.3
- [ ] `git diff --stat` against the baseline commit matches the File Change Plan (no migration, no gate-tool file)
- [ ] Committed on `claude/p-11-27` with `origin/master` merged in before every push; never merged by an agent; the story status moves only by the workflow tools and never to `done`

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-22); Pre-Coding Approval Gate pending (the owner answers it themselves)
- [x] Implemented and tested offline (Tasks 1 to 8, 2026-12-22); status stays `in-progress`: Tasks 9 and 10 wait for the owner's gate run (the story's own rule: `review` only after a gate `PASS`, AC 14)
- [x] Gate run by the owner (second run, PASS 2026-12-23); fingerprints recorded; AD-61 sentence; status `review`. Draft pull request: see the pull request itself.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation); claude-sonnet-5-5 (development, 2026-12-22)

### Debug Log References

- Two slips of mine while writing tests, both caught by the first run: a literal newline inside a string in `event-category-definitions.ratchet.test.ts` (esbuild "Unterminated string literal") and an untyped `prizes` literal in `compose-highlight.test.ts` (`tsc` error TS2345 in `packages/domain`). Both fixed before any check below.
- `apps/web/public/maplibre-gl-shared.mjs` and `maplibre-gl-worker.mjs` were rewritten by `pnpm build`; reverted with `git checkout` (not part of this story).
- `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` is a CRLF file: the first scripted edit left a lone LF in it, normalised back to CRLF (the template string is LF either way, so the prompt text is unaffected).

### Gate run record (owner-run; counts only, no post, URL, caption or name)

- Set size, runs, requests per Pacific day, model (second run, the one that passed): 22 posts, 6 runs, 264 of 264 cells, 356 requests, model `gemini-3.5-flash-lite`; requests per Pacific day: not recorded in the story (see the gate report outside the repo).
- Verdict, per-arm lost runs, cap hits, rejections: PASS; lost runs A 0 / B 0, cap hits 0, rejections 0. The first run (sentence one) was `INCOMPLETE` and could not pass (see above); it is history, not the record.
- New main fingerprint and gate reference line (as printed by `release`): RECORDED 2026-12-23: `db56e4398498302f+1a2ceed215b21360`, reference "Story 11.2 replay gate 2026-12-23, 6 runs of 22 posts, verdict PASS" (second run, arm B hash `5253bfc5fd39`). *(Superseded values below are the first candidate's, kept as history.)* Offline candidate hashes from `plan` and from the ratchet, **not recorded in `extraction-fingerprints.ts`**: system text `13b57b1774ae53a0`, response schema `1a2ceed215b21360` (ratchet form); `plan` prints arm A `fba4d606c7a7` (the last gate's prompt, proven at `origin/master`) and arm B `4bc7aa14706d` (12-character prompt hash). S, X and tier fingerprints unchanged.
- Taxonomy figures (AC 18): see "Replay gate, second run" above (`ACTIVITY` 22 of 24 runs on its 4 posts and 13 runs on other posts; `PARENTING` 6 of 6; `NATURE_AND_ADVENTURE` 7 runs on unlabelled posts, no positive post in the set; `COMPETITION` never lost; `FAMILY_AND_KIDS` lost A 1 / B 2; `SCIENCE_AND_ENGINEERING` 6 / 6).
- Measured filter enum count (ceiling 345): 226 (measured offline 2026-12-22 by `measureGeminiSchemaComplexity`; 219 before `ACTIVITY`; pinned in `build-filter-extraction-request.test.ts`). Not a gate figure.
- Golden-corpus live run (owner):

### Implementation Plan

- Definitions, boundaries and `EVENT_TYPE_BOUNDARIES` (a one-rule `CategoryBoundaryRule[]`; section 4.1 text first, replaced by the owner's sentence on 2026-12-23) in `event-category-definitions.ts`; one renderer `renderEventTypeBoundaries()` beside the glossary renderer, called by `production-extraction-variant.ts` (item 2 only) and by the AI-filter `types` line.
- Register: three enum members in `shared-types`, SDL, both codegens (backend then web), locales, two comments in `schema.ts`. `drizzle-kit generate` reports "No schema changes"; no file under `migrations/`.
- Highlight: `TYPE_RULES.ACTIVITY` and precedence exactly as the story gives; `compute-display-flags.ts` and `HIGHLIGHT_RULES_VERSION` untouched (gate items b).
- Hold: `HELD_INPUT_ENUM_VALUES` and `withoutHeldInputValues(values, keep)` in `shared-types/src/index.ts` (beside the enums, because the definitions file imports `EventCategory` as a type only). Five lists read it; the correction dialog passes the event's own types and categories as `keep` (gate item e, Option 1). A source-scan ratchet checks every `Object.values(EventType|EventCategory)` is the argument of `buildEnumLabels(` or `withoutHeldInputValues(` (stricter than "the file reads the constant").
- Report: pure scorer `taxonomy-recording-score.ts` (domain, barrel line), library `taxonomy-gate-recording-command.ts` (ai-gateway, no gateway client) and the thin script. Counts and `#n` only; `#n` is the sorted post ids of the recording, like the gate's report; refuses paths inside the checkout; writes nothing.
- Request lock fixtures regenerated by a throwaway script from the candidate's own build (no hand edit); only `instruction-default.txt`, `instruction-L2.txt` and `response-schema.json` moved, no `request-L*.json`.

### Completion Notes List

- Tasks 1 to 8 done offline (2026-12-22). *(History, superseded: the gate passed on 2026-12-23 and the status moved to `review`; see the Gate run record and Change Log.)* **Tasks 9 and 10.1 were not done then and the status stayed `in-progress`:** the story forbids `review` before the owner's gate `PASS` (AC 14), and the dev agent never runs the gate, never asks for a key and treats a rehearsal as no gate. Open: AD-61 sentence (AC 8), the fingerprint, gate reference, ratchet literal and variant header values (AC 14), `gate-report.md` in the pull request, the owner's golden-corpus live run, and the AC 18 figures.
- **Expected red check:** `extraction-fingerprint.ratchet.test.ts` fails on the main call only (system text and schema), as the story says; S, X and tier assertions are green. The candidate hash was never typed into `extraction-fingerprints.ts`.
- Offline pre-flight (Task 4.3): `plan` on a copy of the in-repo synthetic set (outside the checkout, no key, no call): arm A proven to be the last gate's prompt, second and tier calls match the record, schema size 74 enum values (+46 against arm A, "size not proven by a live call", flagged, never refused).
- Checks run through `run-check.ts` (cwd `mailbox-runner`, `DATABASE_URL` on the throwaway cluster): lint exit 0 (8 of 8 tasks), build exit 0 (8 of 8, `pnpm --filter web build` included), test exit 1 with 42 failures, none in this story's files: the fingerprint ratchet's two main-call tests (expected, see above); infrastructure `ci-wiring` (9) and backend dedup-review workflow text tests and RLS tests (about 26), all in files this change does not touch (`.github` and `apps/infrastructure` are identical to `origin/master`; `ci-wiring` says `ci.yml has no job "ci"`); web `reextract-images-banner` cooldown formatter, `fake-geoapify` `NODE_OPTIONS` and two `favorites-content` timing tests (the latter pass when run alone, 38 of 39 in the isolated run with only the banner test failing). None is in `test-baseline.json` (its four are different, backend, and did not show); I did not run `origin/master` to compare, so these are recorded as "unrelated by file, not proven on master": the owner or the review session should compare against master.
- Verification Plan commands run: `pnpm --filter web build` (inside `run-check --kind build`), `drizzle-kit generate` ("No schema changes"), targeted `tsx --test` of the ratchet, renderer, filter, lock and corpus-adjacent files, `vitest` of the ratchet, dialog, home and favorites files, domain tests with the rebuilt dist. Not run separately: `check:graphql-skew`, `lint:invariants` (both part of `pnpm lint`, which passed), the e2e filter spec (needs a local stack).
- AC 11 measured enum count: 226 of 345 (ceiling unchanged, `types` stays an `enum`).
- AC 9 pin: every pre-existing type's output on one rich fictional fact set is pinned (12 types, card and detail), generated from the unchanged rows and checked against the diff (rows untouched).
- AC 15: five fictional fixtures `17` to `21` (the plan's one fixture per kind). The live run is the owner's.
- Documents: PRD marks dropped, AD-44 marks `BUILT`, `backend-database.md` note, `project-context.md` sentence ("changed the main prompt through the gate"; true once the gate passes: the pull request merges only after that). AD-61 sentence: waits.
- Decisions applied from `p-11-27.md`: web hold (a), no `HIGHLIGHT_RULES_VERSION` bump (b), type sentence in `EVENT_TYPE_BOUNDARIES` (c), category order (d), dialog Option 1 (e), AC 18 as a new read-only script. `docs/infrastructure` and the gate tool untouched.
- Discrepancy recorded, no AC meaning changed: AC 16 says a list must "go through the constant"; the ratchet checks the stricter per-occurrence form and exposes the constant through the helper `withoutHeldInputValues`, which reads `HELD_INPUT_ENUM_VALUES`.

### File List

New:
- `apps/backend/scripts/score-taxonomy-from-gate-recording.ts`
- `apps/backend/src/lib/ai-gateway/render-event-type-boundaries.ts`, `render-event-type-boundaries.test.ts`
- `apps/backend/src/lib/ai-gateway/taxonomy-gate-recording-command.ts`, `taxonomy-gate-recording-command.test.ts`
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts`, `correction-dialog.held-input.test.tsx`
- `packages/domain/src/extraction-eval/taxonomy-recording-score.ts`, `taxonomy-recording-score.test.ts`

Modified:
- `packages/shared-types/src/index.ts`, `packages/shared-types/src/event-category-definitions.ts`
- `apps/backend/src/schema/events.graphql`, `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts`
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `packages/database/schema.ts` (two comments)
- `packages/domain/src/events/compose-highlight.ts`, `compose-highlight.test.ts`, `compute-display-flags.test.ts`; `packages/domain/src/extraction-eval/index.ts` (barrel line)
- `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` (import, item 2, header comment); `__fixtures__/extraction-request-lock/instruction-default.txt`, `instruction-L2.txt`, `response-schema.json`
- `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts`, `build-filter-extraction-request.test.ts`
- `apps/backend/src/lib/ai-gateway/event-category-definitions.ratchet.test.ts`; `apps/backend/src/lib/ai-processor/event-category-golden-corpus.fixtures.ts`
- `apps/web/src/app/[locale]/home-content.tsx`, `home-content.test.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `apps/web/src/features/events/correction-dialog.tsx`
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, `_bmad-output/project-rules/backend-database.md`, `_bmad-output/project-context.md`
- this story file

Changed after the gate (2026-12-23): `apps/backend/src/lib/ai-processor/extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts`, the two request-lock instruction fixtures and `render-event-type-boundaries.test.ts` (the replaced type sentence), the AD-61 sentence in the spine, `project-context.md`, `sprint-status.yaml`.

## Change Log

- 2026-12-23: the `ACTIVITY` type sentence was replaced by the owner (decisions file, "type sentence replaced"), the second gate run passed, the fingerprint and gate reference were recorded, status `review`. Review round 2 findings are above.
- 2026-12-22: Tasks 1 to 8 implemented offline (types, definitions, register, composer row, filter prompt, variant item 2, lock fixtures, corpus, input hold, taxonomy report, documents); gate answers recorded. Status stays `in-progress` until the owner's gate run.

#### Replay gate, first run (2026-12-23): not a PASS

- Set: 22 real posts with images, 37 labelled events, kept outside the repo; freeze id `874dee868fab4908`. Labels were drafted by the agent from images and captions before any model output was read; the owner decided the doubtful event counts and approved the freeze and the run.
- Run: 6 runs planned, model `gemini-3.5-flash-lite`, arm A `fba4d606c7a7`, arm B `4bc7aa14706d`, stage writes off. It stopped at the 352-request budget with 220 cells recorded, so the official verdict is `INCOMPLETE`.
- It cannot become `PASS`: arm B already lost 3 runs on post #1 (8 labelled events answered as 1) against 0 for arm A, and recorded answers are final. Cap hits 0, rejections 0.
- First-look composer: precision A 71.4% (10/14), B 75.0% (12/16); recall A 58.8%, B 70.6%.
- Taxonomy (reported): `ACTIVITY` carried in 19 of 20 runs on its 4 posts, and in 10 runs on posts labelled against it; `PARENTING` 5/5 on its post, also 4 runs on a counselling olympiad; `NATURE_AND_ADVENTURE` has no positive post in this set. `COMPETITION` and `FAMILY_AND_KIDS` were not lost.
- Image ticket prices: 19 of 20 missed by both arms (meets the trigger of IDEA-261124-ofm).
- No fingerprint or gate reference was recorded. Next step is the owner's decision.
- Split check (2026-12-23, owner chose to split; diagnostic, not a gate; temporary candidates, no committed code changed; post #1 only): `ACTIVITY` type alone answered 8 events in 6 of 6 runs (arm A 6 of 6). The two categories alone: 1 run of each arm (8 events) before the key's daily Gemini quota was spent; to be resumed after the Pacific-day reset.
- Split check finished (2026-12-23, second key), post #1, events per run (8 labelled): `ACTIVITY` alone 8 in 6/6; the two categories alone 8 in 6/6; the full change rerun as a control answered 1 event in 5 of 6 runs (arm A 8 in every run). Together with the gate run the full change collapsed 8 of 11 runs and the production prompt none. Each half alone did not collapse; the cause is in the combination and is not identified further.
- Pair check (2026-12-23), same post: `ACTIVITY` + `PARENTING` answered 1 event in 1 of 6 runs; `ACTIVITY` + `NATURE_AND_ADVENTURE` in 5 of 6 (arm A 8 in every run of both). Passing this one-post check: `ACTIVITY` alone, and the two categories without `ACTIVITY`. Six runs on one post; either still needs the full gate.
- Wording check (2026-12-23), same post, runs answering 1 event out of 6: all three values without the `EVENT_TYPE_BOUNDARIES` sentence 0; `ACTIVITY` + `NATURE_AND_ADVENTURE` without the sentence 0; with the sentence but without the `ACTIVITY` enum value 1; with the sentence minus its last "may carry both" part 5; all three values with only "race categories" removed from the sentence 5. So the boundary sentence is what the collapse depends on; which words in it do so is not identified.
- New sentences (2026-12-23, owner asked to try them on small data). s1: "ACTIVITY is for an event people join to do something, with no ranked winners, such as a fun run, fun walk, fun bike, senam, hiking, camping or a clean-up." s2: s1 plus "When winners are ranked, use COMPETITION." On post #1 neither collapsed (0 of 6 each). Rehearsal on 10 posts, 3 runs each: no post fell below its labelled event count with either; `ACTIVITY` on its 4 posts s1 11/12, s2 10/12; on the 6 other posts s1 7/18, s2 5/18. Not yet in code.
- Sentence s2 is now in the code (2026-12-23, owner): `EVENT_TYPE_BOUNDARIES`, both request-lock instruction fixtures and one test; candidate main prompt hash `5253bfc5fd39` (the hash tested on the small set). The "an event with both may carry both types" clause is no longer in the prompt.

#### Replay gate, second run with sentence s2 (2026-12-23): PASS, accepted by the owner

- Same frozen set (freeze id `874dee868fab4908`), 264 of 264 cells answered, 356 requests, arm B `5253bfc5fd39`. Lost runs A 0 / B 0, cap hits 0, rejections 0. Composer precision A 66.7% (10/15), B 81.3% (13/16), new baseline; recall A 58.8%, B 76.5%.
- Taxonomy (reported): `ACTIVITY` 22 of 24 runs on its 4 posts, and 13 runs on other posts (4 posts); `PARENTING` 6 of 6, 2 runs elsewhere; `NATURE_AND_ADVENTURE` 7 runs on posts not labelled for it, no positive post in the set. `COMPETITION` never lost; `FAMILY_AND_KIDS` lost A 1 / B 2; `SCIENCE_AND_ENGINEERING` 6 / 6.
- Caveat: the sentence was tuned on posts of this set, so the result is likely optimistic.
- The owner accepted the result (2026-12-23, chat: "terima dan lanjutkan"); the release is recorded in the history file outside the repo, and the fingerprint `db56e4398498302f+1a2ceed215b21360` and gate reference are in the code.

#### Nature posts probe (2026-12-23, owner asked why the gate set had no positive `NATURE_AND_ADVENTURE` post)

- Eight nature posts read from production (read-only) and run on the shipped prompt as a rehearsal, on their 480 px thumbnails (the full images of nearly all of them had expired). Not a gate, and none of the eight is in the gate set.
- `NATURE_AND_ADVENTURE` was on every answered run (21 of 21), on all eight posts.

#### Additional gate on a second set (2026-12-23, owner asked for it): FAIL, owner decision pending

- New set of 16 posts (31 labelled events; labels drafted from image and caption before any model read, approved by the owner), 6 runs, 192 of 192 cells answered, 299 requests, same arm B `5253bfc5fd39`. Many images were 480 px thumbnails.
- Verdict `FAIL`. Arm B was worse on two posts: one post of 3 competitions came back as 1 event in 2 of 6 runs (arm A 0 of 6), and one run of a fun-run post hit the output cap (arm A 0). Pooled lost runs A 8 / B 9, cap hits A 2 / B 1. Both arms returned 0 events on an image-only post of 8 competitions, and both split one run post into its distance categories.
- Taxonomy (arm B): `ACTIVITY` 59 of 59 runs on its 10 posts (6 runs elsewhere), `NATURE_AND_ADVENTURE` 18 of 18 on its 3 posts (12 elsewhere), `PARENTING` 6 of 6. `COMPETITION` lost 6 / 6 (both arms, one post).
- No `release` was run for this set. The fingerprint in the code is from the first passed gate. The pull request is back in draft until the owner decides.

#### Investigation of the 3-competition post (2026-12-23): variants, 12 runs per arm, prompt in code unchanged

- Runs that came back with 1 event instead of 3 (candidate arm, out of answered runs): full change 5 of 12; without the type sentence 4 of 12; the two categories only 1 of 11; the `ACTIVITY` type only 11 of 12.
- The baseline prompt (`origin/master`) collapses this post too: 12 of 47 answered runs over the four passes. Its 0 of 6 in the second set's gate was partly luck.
- Owner proposal, not decided: take `ACTIVITY` out of the main prompt and set it in code from the second call's `participationMode` (`move` / `compete`). In the recorded gate data (one second call per post) the mode matched the labels on 47 of 51 events.

#### Change of design (2026-12-23, owner: "lanjutkan")

- **Amended 2026-12-23 (owner):** the main extraction prompt and schema do not offer `ACTIVITY` (`CODE_DERIVED_EVENT_TYPES`). Code sets it from the post-extraction call's `participationMode` (`applyParticipationModeToTypes`, `packages/domain`): `move` makes the event `ACTIVITY` and removes `COMPETITION`; `compete` makes it `COMPETITION` and never `ACTIVITY`; another mode, or a failed call, leaves the types. Reason: with the type in the main prompt a post of several competitions came back as one event. The `EVENT_TYPE_BOUNDARIES` sentence stays for the AI-filter prompt only.
- Implemented; the fingerprint files are back to the released values until a gate passes. Arm B of the new runs is `f1931011ae1f` (the "categories only" variant of the investigation).

#### Re-gate with the `participationMode` design (2026-12-24, arm B `f1931011ae1f`)

- First set (22 posts, 264 cells, 482 requests): `PASS`. No lost runs or cap hits in either arm; composer precision 80.0% to 81.3%. After the rule, `ACTIVITY` on 4 of 4 labelled events and on 0 of 22 competition events.
- Second set (16 posts, 192 cells, 318 requests): `FAIL`. Arm B had more truncated answers on two posts (1 and 2 runs against 0). Pooled lost runs A 7 / B 9, cap hits A 1 / B 3. No answered run of the 3-competition post came back with fewer than 3 events.
- Cause of every truncated answer: the model repeats `"other"` in `slideRoles` (the post-plan field) until the 8192 token cap. It happens in the production prompt too (both arms, both second-set runs); this story does not touch that field.
- After the rule, second set: `ACTIVITY` on 10 of 12 labelled events (one call per post), and on 1 of 12 competition events. `PARENTING` 6 of 6 and `NATURE_AND_ADVENTURE` 18 of 18 runs on their posts.
- No `release` was run and no fingerprint recorded. Owner decision pending.

#### Test of a limit on `slideRoles` (2026-12-24): rejected

- The 3-competition post, 1 event instead of 3: with `maxItems: 20` on `slideRoles` 15 of 24 runs, then 10 of 12; without the limit 1 of 15 earlier and 1 of 13 in the concurrent round; without `slideRoles` at all 4 of 12; the production prompt 13 of 40. The concurrent round was cut short by the daily quota.
- `events` is written before `slideRoles` in the answer, so the effect comes from the schema, not from the list's length. A limit must not be added without a gate; neither variant is a fix.

#### Owner decision (2026-12-24): accept the second set's failure

- Source: the owner, in chat ("ya lakukan sesuai saranmu"), on the proposal to drop the limit, keep the gated prompt, record the fingerprint despite the second set's `FAIL`, file the `slideRoles` runaway as a bug and mark the pull request ready.
- Fingerprint recorded: `9d0bca31a0eac8e0+bb15322e8ab17692` (release of the passed 22-post set). The gate tool issues no release for the failed set.
- The defect is `BUG-261224-tqr`.
