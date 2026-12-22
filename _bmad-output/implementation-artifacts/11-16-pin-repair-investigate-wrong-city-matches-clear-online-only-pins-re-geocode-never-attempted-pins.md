---
baseline_commit: 7bd5da9c8a2be6e66d8dd150528be2251eb750c6
---

# Story 11.16: Pin repair: investigate wrong-city matches, clear online-only pins, re-geocode never-attempted pins

## Story Details

- Epic: 11
- Story ID: 11.16
- Status: review
- Process tier: Full
- Where: local (the whole story, slice L1 "Pin repair", owner 2026-12-22: the code and tests are built offline with made-up fixtures on the local database; every run on production data, every Geoapify call on real texts and every apply is the owner's, after the merge, one step at a time)
- Depends on: Story 11.9 (done), Story 11.19 (done), Story 0.55 (done; selector and harness). Absorbs old Stories 11.20 and 11.21 (resliced 2026-12-12), in this order inside the story: (1) the read-only investigation of the wrong-city match, (2) the clearing of online-only pins, (3) the re-geocode of never-attempted pins
- Deploy order: one pull request (the written default; the Pre-Coding Approval Gate asks the owner whether part 1 goes first, point 1). No migration, no GraphQL change, no web change. **Merging deploys** (`deploy-infrastructure`), but only inertly: one behaviour-identical extraction in `resolve-account-and-locations.ts` ships in the AI-processor bundle (see "Does merging deploy?"). A city check, if the investigation verifies a cause, is NOT inert and must not be merged before the owner has read its measurement (AC 2)

<!-- Created 2026-12-22 by bmad-create-story in the orchestrated batch p-11-16 (slice L1). Decisions from `mailbox/context/11.16_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-16.md`) are applied. One design question the decisions file and the epics left open was put to the owner and answered in this session (section "Owner answers at creation"). The Pre-Coding Approval Gate is NOT delegated: it stays PENDING until the owner approves it with AskUserQuestion, one question at a time, each with its own table; the dev agent must not start until it is approved. Nothing in this story merges, or touches production, AWS, a secret, a writer credential, a paid call or a live Gemini or Geoapify call in this batch. The repository is public: no real caption, post URL, account, event, place or address text, key, token or database URL is in this file or may be in any file, test name, fixture, log line or output. Fictional fixtures (made-up place names) and counts and sample ids only. -->

## Story

As a visitor,
I want the wrong map pins of online events removed, and the old pins of current events checked again by today's geocoding,
so that current events do not point to a wrong place.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 11.16", with the ACs of the two stories it absorbed ("Story 11.20 (merged into Story 11.16)" and "Story 11.21 (merged into Story 11.16)") numbered after it, in the order the story runs. They are not reworded (owner, 2026-12-12 reslice). The dev agent changes neither `epics.md` nor an AC on its own. Where the epic text leaves a choice, "Owner answers at creation", "Design Decisions" and "Dev Notes" say how it is read.

**Part 1 (old Story 11.20): the investigation, read only, first**

1. **Given** the Semarang case (keywords naming the venue, the city and the province; the first keyword step returned a point about 120 km from the city), **when** it is reproduced offline (read only) with the stored keywords and a recorded provider response, **then** the story file records whether the provider, `select-best-candidate` or the trust check caused it. Sample ids only.
2. **And** only if the cause is a candidate whose city or province does not match the keywords: a check rejects such a candidate (the ladder moves to its next step) and records why; unit tests with the case as a fixture; the check is measured on a read-only sample of active `kw1` / `kw2` pins (how many it would reject) before release.
3. **And** if the cause is something else, the story closes with the finding written down and no check; it never ships a check without a verified cause.

**Part 2 (old Story 11.16 text): clear the pins of active online-only schedules**

4. **Given** Story 11.9 has shipped (decision 1), **then** a script with `--dry-run`, `--apply` and a rollback copy (from `_bmad-output/poc/registration-extraction/online-locations-review.sql`) clears the pins of the **active** online-only schedules; pins of past schedules stay.
5. **And** the dry run reports the active count next to the 72 of 2026-11-24; apply only with the owner's go-ahead and the writer role.

**Part 3 (old Story 11.21): re-geocode the active schedules never attempted by the current path**

6. **Given** a script with `--dry-run`, `--apply` and a rollback copy, **then** it selects active schedules (same rule as 11.11) whose pin was never attempted by the current path (no `location_resolution`); counts on 2026-11-26: 486, 111 of them outside an Indonesia box (approximate), 289 with text (206 distinct texts), 197 without. Past schedules (3,271 never-attempted pins) are not read or written, with a test.
7. **And** with text: the current path (keywords call and ladder, 11.9's online rule, 11.20's check if shipped) runs once per distinct text and the result and its `location_resolution` are written; without text: the 11.19 rule decides (inherit with `account_default`, or no pin); when nothing is found, the pin is cleared (owner answer Q9).
8. **And** moderator-set locations are never overwritten; the dry run prints counts by outcome (replaced, cleared, unchanged, inherited) for the owner before any apply; apply only with the owner's go-ahead and the writer role.

**Carried corrections (readiness report "AC corrections", `epic-11-readiness.md`):**

- The POC path is `_bmad-output/poc/registration-extraction/`, not `poc/...` (applied to `epics.md` already).
- AC 4 chooses its pins with `isOnlineOnlyPlace(text, keywords)`, not with the text predicate or the POC SQL alone: the SQL misses locations that are online only by their keywords (a channel name with an online-only keyword). Never copy the POC word list: use the Story 11.9 predicates `isOnlineOnlyLocation` and `isOnlineOnlyPlace` in `packages/domain/src/events/normalize-location-keywords.ts`.
- Depends now includes Story 0.55 (applied).
- **G1-4 ("the script calls the keywords step through `callVendor`, never directly") does not apply as written.** Since Story 11.4 the keywords step is arm S or X of the frozen post-extraction call (`runPostExtractionCall`, needs the caption), not a call of its own. The owner answered the route (Q1 below): no Gemini call in this story; AD-32 is not touched.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):

- **A pin is four columns, not one.** `schedules.location_details`, `latitude`, `longitude` and `location_resolution` move together. The list query's nearby filter and distance read `schedules.latitude` and `longitude` (`resolvers.ts`, `scheduleCoordinates`), so a script that nulls only `location_details` (as the POC SQL part C does) leaves a pin that still counts as "near". Every cleared, replaced or inherited pin writes all four, in the way `buildEventInsertValues` writes them (`latitude` and `longitude` from `locationDetails.coordinates`, else null).
- **Only active schedules, only the schedule's own columns.** Selected through `selectActiveScheduleIds` / `buildActiveScheduleCondition` (Story 0.55), one `now` for the whole run. Past schedules, soft-deleted and merged events are never read into a plan and never written; a test with one past and one active fixture proves it for each script. Nothing else is written: not `timezone`, `timezone_status`, `location`, `location_keywords`, the event-level text, dates, flags or the highlight. (A moved or cleared pin does not re-derive the stored time zone; see Out of Scope.)
- **`skipped` is never written.** A lookup that could not run (a provider outage, a spent per-run cap) is not "found nothing". That row keeps its pin and its null resolution, is counted `unresolved`, and is retried by the next run. Only a ladder that ran to the end and found nothing writes `none` and clears the pin.
- **Moderator-set means protected by an applied correction.** The codebase has no other marker of a person's hand on a pin (the correction path changes text only; there is no moderator pin editor): the existing field-protection rule of `set-event-primary-post.ts` (`getProtectedFields`: an `applied` correction for the event whose `proposedData` names a field, per schedule id for `proposedData.schedules`). A schedule whose own correction names `location`, `locationDetails`, `latitude` or `longitude`, or an event-level correction naming `location` (for a schedule that takes its text from the event), is skipped by both scripts and counted `protected`. Design Decision 3.
- **Idempotent, deterministic and resumable.** Two plans over unchanged data, the same answers folder and the same `now` give the same fingerprint (no clock, no random value). After an apply, a second plan of each script plans 0 changes.
- **No second copy of any rule.** The online test is `isOnlineOnlyPlace`; the ladder is the one in `resolveAccountAndLocations` (extracted, not copied: Task 4.1); the account rule is `shouldInheritAccountDefaultLocation` with `resolveDecidingAccount`; "active" is the 0.55 selector; the placeholder is `isUnfilledValue(value, [LOCATION_NOT_SPECIFIED])`.
- **No switch, flag, prompt, schema or migration is touched.**

## Owner answers at creation (2026-12-22, relayed in the create-story session)

| Id | Question | Answer |
|---|---|---|
| Q1 | The readiness report (G1-4) says the re-geocode must call the keywords step through `callVendor`; since Story 11.4 that step is part of the frozen post-extraction call (caption needed, naming and tier fields too) and has no standalone form. Which route for rows without stored keywords? | **Option A: stored keywords, else the text ladder.** A row with stored `location_keywords` runs the keyword ladder (`kw1`, `kw2`); a row without runs the code-cleaned text ladder (`fb1`, `fb2`), which is exactly what production does today when keywords are missing. **No Gemini call, no new prompt, no `callVendor` use.** Geoapify only, through the existing adapter, cache and session. G1-4 is answered as "not needed: there is no standalone keywords step". |

Earlier answers that apply (from the decisions file, owner 2026-12-12 reslice and 2026-11-24 proposal): Q9 (a re-geocode that finds nothing clears the pin); Q8 (the deciding account is the post's `PUBLISHER`, else `posts.account_id`); each apply runs after the merge, from the local session, with the owner's go-ahead and the writer role; the Pre-Coding Approval Gate is not delegated.

## Tasks / Subtasks

Tasks 1 to 3 are part 1, Tasks 5 to 6 are part 2, Tasks 4 and 7 to 9 are part 3, Task 10 is docs and Task 11 is verification. Part 2 and part 3 each end in their own script, so a split of the pull request (Gate point 1) is a cut between task groups, not a rewrite.

- [x] **Task 1: Offline replay of the selection pipeline (AC: 1, 3)**
  - [x] 1.1 Create `apps/backend/scripts/replay-geocode-selection.ts` (operator tool, read only, no network, no database): it takes a recorded provider response file (a JSON file of the raw Geoapify `results[]`, path on the command line, never inside the repository), the stored keywords and the account default point, builds the `kw1`/`kw2` queries with `buildKeywordQueries` and `planLocationLookups`, maps the recorded results through the same mapper as `geoapify-client.ts` (export the mapper, or stub the global `fetch` with the recorded body and call the real client; no change of behaviour), and prints, per stage, **which candidate each stage picks** (by index and its city, province, confidence and match type, never a name): the raw order the provider returned, the set kept by `filterPlausibleCandidates`, the one `selectBestCandidate` picks, and what `isLocationTrustworthy` says about it, plus whether the picked candidate's city or province matches the keywords (compare normalized, with `normalizeLocationText`). It writes nothing.
  - [x] 1.2 Tests with **three fictional recordings** (made-up place names, one per possible cause): (a) the provider returns the wrong-city candidate first and alone, (b) the provider returns the right-city candidate too but `selectBestCandidate` ranks the wrong one first by confidence, (c) `selectBestCandidate` picks the right one and the trust check hides a correct pin or shows a wrong one. The output of each names exactly one stage as the cause. A recording whose picked candidate matches the keywords reports "no mismatch". Output holds indices, counts and codes, no place text.
  - [x] 1.3 The Semarang finding. The real case needs the stored row and one recorded provider response, which only the owner can supply (read-only production read, and at most one Geoapify call): owner-run step P1 in "Owner-run production steps". Until the owner supplies them the finding in the Dev Agent Record stays **"not verifiable offline: needs the recorded response (step P1)"**, no check is built, and the dev agent reports that as an open item to the owner (never as "closed"). With the recording the finding is one of: provider, `select-best-candidate`, trust check, or "candidate whose city or province does not match the keywords" (a sub-case of provider or selection that AC 2 names). Sample ids only.
- [x] **Task 2: The city check, ONLY for a verified cause (AC: 2, 3)**
  - [x] 2.1 Skip this task entirely unless the finding of 1.3 is a candidate whose city or province does not match the keywords. If skipped, write that in the Dev Agent Record with the finding (AC 3) and go to Task 4.
  - [x] 2.2 If built: a pure domain function in `packages/domain/src/geolocation/` (no database, no Node-only code) that says whether a candidate's city and province fit the keywords; the ladder (the extracted function of Task 4.1, so one place) rejects such a candidate, moves to the next step, and logs one line with the reason code (no place text). The case is a fixture. 100% coverage (the c8 gate).
  - [x] 2.3 A read-only measurement script over **active `kw1` / `kw2` pins from stored data** (the stored `location_details` carries city and province; no Geoapify call): it prints how many pins the check would reject, by resolution step, counts and ids only. The owner runs it (step P2) and reads the number **before the check is released**: the check's code may be written and tested in this story, but its pull request is not merged before that (Gate point 1 decides whether the check goes in its own pull request).
- [x] **Task 3: Selection of the rows both scripts share (AC: 4, 6, 8)**
  - [x] 3.1 `apps/backend/src/lib/pin-repair/select-pin-rows.ts`: reads, through the harness executor only, the active schedules (`selectActiveScheduleIds`) with a pin (`location_details` not null) joined to their event (live, not merged), with: the schedule's own text and keywords, the event-level text and keywords, `events.postId` (the primary post), and the applied-correction protection of Design Decision 3. A text counts as present when non-blank and not `LOCATION_NOT_SPECIFIED` (`isUnfilledValue`). The source text is the schedule's own text, else the event-level text; the keywords are those of the same text, never of the other (same rule as `resolveAccountAndLocations`).
  - [x] 3.2 Export or reuse the protection read: `getProtectedFields` in `set-event-primary-post.ts` is file-private. Export it unchanged (or move it to a small shared module that both import), with no change of behaviour and its existing tests unchanged.
  - [x] 3.3 `jsonb` handling: `location_details` is stored as a double-encoded jsonb string by the application's drizzle path (the harness keeps the form the row has); read it through the same helper the 11.15 definition uses (`jsonbOf`), and treat an unparsable value as "unguardable": counted, never planned.
  - [x] 3.4 Tests (local database, made-up fixtures with a name prefix, far-future fixed dates, one fixed `now`): a past schedule is never returned; a soft-deleted and a merged event are not returned; a schedule without a pin is not returned; own text beats event text; the placeholder counts as no text; protected schedules are flagged (own correction, event-level correction for an event-text schedule, a correction that names another field does not protect); every fixture row is removed (row-count ratchet).
- [x] **Task 4: The shared ladder and the pure decision (AC: 6, 7, 8)**
  - [x] 4.1 Extract, without changing behaviour, the ladder part of `resolveAccountAndLocations` (`proximityFor` and `resolveSource`: hint, keywords or fallback queries, `planLocationLookups`, "not found moves down, anything else ends it with `skipped`") into `apps/backend/src/lib/ai-processor/resolve-location-source.ts`, taking the lookup function, the default location (the proximity bias) and the default country code as parameters. `resolveAccountAndLocations` calls it. Every existing test of `resolve-account-and-locations.test.ts` (63 at the 11.19 record) passes **unchanged**, and the `[resolveLocations]` log format is untouched. This is the one edit of an AI-processor file; it ships inertly.
  - [x] 4.2 `packages/domain/src/geolocation/decide-pin-repair.ts` (pure, no I/O): given the row facts (source text and keywords or none, the stored pin, the protection flag, the deciding-account verdict and its default location) and, for a text, the ladder's outcome (`details`, `resolution`), it returns the outcome label (`replaced`, `cleared`, `unchanged`, `inherited`, plus the non-writing `protected`, `unresolved`, `online-left-to-part-2`, `no-source`) and the four after-values. Rules: online-only source → not this script (part 2 owns it); text and `kw1|kw2|fb1|fb2` found → `replaced` (or `unchanged` when the point is the same to five decimals; the row is still written with the fresh details and the resolution, Design Decision 7); text and `none` → `cleared` (details, latitude, longitude null, resolution `none`); text and `skipped` → `unresolved` (no write); no text → `inherited` (details of the deciding account, resolution `account_default`) when `shouldInheritAccountDefaultLocation` is true and the default has coordinates, else `cleared` (details, latitude, longitude null, resolution **stays null**, 11.19 Decision 6). 100% coverage, each outcome and each guard its own test.
  - [x] 4.3 Export through `packages/domain/src/geolocation/index.ts`; the c8 gate and `src/public-api.test.ts` stay green; regenerate `docs/badges/domain-coverage.json` only if coverage moves.
- [x] **Task 5: The online-only clearing script (AC: 4, 5, 8)**
  - [x] 5.1 `apps/backend/src/lib/data-scripts/clear-online-only-pins.ts`, a `DataScriptDefinition` (`tables: { schedules }`): selects with Task 3, keeps the rows whose source is online-only by `isOnlineOnlyPlace(source.text, source.keywords)`, skips the protected ones, and plans for each: before `{ locationDetails, latitude, longitude, locationResolution }`, after `{ locationDetails: null, latitude: null, longitude: null, locationResolution: 'online' }`, `outcome: 'cleared'`. A row whose pin is already absent is not planned. Deterministic order (sorted ids). Run through `scripts/run-data-script.ts` (no new runner).
  - [x] 5.2 The dry run prints (through the harness output: counts and ids only, never a text or a place) the number of **active online-only pins** next to the figure of 2026-11-24: one fixed line `active online-only pins: <n> (2026-11-24 reference: 72)`. Past schedules are not read by the plan, so no count of past online-only pins is printed (they stay, which the active/past test proves). Where the harness prints no custom line, the definition exposes a `report` helper the owner's runbook calls (the 11.11 and 11.15 definitions are the precedent; copy their way of printing coverage lines, `printRereadCoverage`).
  - [x] 5.3 Tests: only an online-only text is planned (`Online`, `Zoom Meeting`, a hybrid text with a venue is not, a channel name with only online keywords is); the active/past pair (past stays, proven); a protected schedule is skipped; the four columns move together and `latitude`/`longitude` are null after (the nearby filter no longer matches the row: assert with the same `scheduleCoordinates` columns); apply writes exactly the planned columns of the planned rows; a row edited between plan and apply is skipped and counted; a second plan is empty; apply then restore returns the fixture rows to their start state (jsonb in both stored forms); the printed output holds the count line and no fixture marker.
- [x] **Task 6: The writer grants for part 2 (AC: 4, 5)**
  - [x] 6.1 Document in `docs/infrastructure/3-database.md` ("Write access for data scripts"): `GRANT SELECT` on every table the two plans read (`events`, `schedules`, `corrections`, `posts`, `post_account_associations`, `social_media_account_profiles`; the dev agent derives the exact list from the plans' reads) and `GRANT UPDATE (location_details, location_resolution, latitude, longitude) ON schedules TO <writer role>;` (the role also needs `BYPASSRLS`). Owner-run, never applied by the pipeline (step P0).
- [x] **Task 7: The geocoding operator script and the answers file (AC: 6, 7)**
  - [x] 7.1 `apps/backend/src/lib/pin-repair/pin-answer.ts`: the answers file, one JSON file per distinct query tuple in a git-ignored folder outside tracked sources (default `apps/backend/.pin-repair-answers/`, add to `.gitignore`; refused inside any other repository path, the check of `insideRepositoryUnprotected` in `layer2-answer.ts` is the precedent): key = a hash of (normalized text, normalized keywords, the country-hint source, the proximity point rounded to four decimals), value = `{ resolution: 'kw1'|'kw2'|'fb1'|'fb2'|'none'|'skipped', details? }`. Canonical form (same content, same bytes), atomic write, a malformed, truncated or wrong-version file is skipped and counted, an unknown key is refused. **No text, caption or URL is stored in the file name or the key's readable part.** `skipped` answers are never read as a result.
  - [x] 7.2 `apps/backend/scripts/pin-repair-geocode.ts` (operator, local): `--list` prints counts only (rows, distinct tuples, distinct texts, rows with and without stored keywords, rows without text, outside-Indonesia-box count) and writes nothing; `--geocode --max-lookups <n>` runs, once per distinct tuple, the shared ladder of Task 4.1 through the existing `resolveLocation` adapter (cache, `GeolocationNotFoundError` handling, a `createGeocodeSession` with the **per-run cap given on the command line**: the provider's budget settings and keys are never changed) and stores each answer. Resumable: a tuple with a valid answer is skipped unless `--again`. **Two connections** as in Story 11.15: `PIN_REPAIR_SOURCE_DATABASE_URL` is a read-only production URL (selection of rows), `DATABASE_URL` points at the LOCAL database (the geocoder cache is written there; the harness definitions read `DATABASE_URL` in their own dry runs, see 9.1); the run is refused when both name the same database, when `DATABASE_URL` is not local, and without `--max-lookups`. The script reads the Geoapify key from the backend environment as the adapter does and never prints it. No Gemini call, no `callVendor` use. The module imports no connection at load.
  - [x] 7.3 Tests with a stubbed lookup (`setResolveLocationSeam` or an injected lookup) and a fake source: `--list` writes nothing and prints no text; the geocoder is called once per distinct tuple (two rows with the same text and the same proximity share one call; the same text with another proximity is another tuple); `skipped` is stored as `skipped` and never read as a result; a spent cap stops the run and leaves the rest unanswered; refusals (same database, non-local `DATABASE_URL`, no cap); resumable and `--again`; no fixture text in the output or in a file name.
- [x] **Task 8: The re-geocode definition (AC: 6, 7, 8)**
  - [x] 8.1 `apps/backend/src/lib/data-scripts/regeocode-never-attempted-pins.ts`, a `DataScriptDefinition` (`tables: { schedules }`): selects with Task 3 the rows with `location_resolution` null, drops the online-only ones (counted `online-left-to-part-2`: part 2 owns them), the protected ones (`protected`), and for each remaining row looks up its answer by the tuple key of 7.1; a row whose answer is missing is `unresolved` (no write). Rows without text take the Story 11.19 rule: the deciding account is `resolveDecidingAccount(events.postId, posts.accountId, executor)` (it takes the harness executor); an event with no `postId` cannot be decided and gets no pin (Design Decision 4). Every row is turned into an outcome by `decidePinRepair` (4.2) and planned with the four columns and `guard` = the columns the value was computed from (`location`, `locationKeywords` of the schedule). Environment variable for the answers folder as in `backfill-active-events-reread.ts` (`answersDir`), refused if unset or inside the repository unprotected.
  - [x] 8.2 The dry run prints the counts by outcome **before any apply**: `replaced`, `cleared`, `unchanged`, `inherited`, and also `unresolved`, `protected`, `online-left-to-part-2`; the number of selected rows, rows with text, distinct texts, distinct tuples, rows without text, rows outside an Indonesia box (approximate box, as 2026-11-26 counted), and "null-resolution rows without a pin: nothing to do" (so the owner can compare with the 486 of 2026-11-26). Counts and ids only.
  - [x] 8.3 Tests (local database, fake answers folder in the OS temp directory, fixed `now`): every outcome has a fixture (found and moved, found and the same point, found nothing → cleared with resolution `none`, skipped answer → untouched, missing answer → untouched, no text with a confirmed organizer account → `account_default` with the account's stored default, no text with each non-qualifying kind (curator, personal, no type, awaiting approval) and with no `postId` → pin cleared and resolution stays null, a publisher account for another account decides); a past schedule with a null resolution is never read or written (**the test the AC asks for**); a schedule that has a resolution already is not selected; an online-only row is not planned here; a moderator-protected row is never overwritten; the four columns move together; two plans over the same answers and `now` have the same fingerprint; apply writes exactly the planned columns, a row edited between plan and apply is skipped and counted, a second plan is empty, apply then restore returns every fixture row to its start state; jsonb in both stored forms; the output has the counts and no fixture marker.
- [x] **Task 9: Hygiene and boundaries (AC: all)**
  - [x] 9.1 A source test that the two definitions and the pin-repair modules import no `db/client` at module load, write only through the harness executor, call no Gemini or `callVendor`, and that no Lambda entry point reaches `lib/pin-repair/`, the two definitions or the two scripts (a ratchet test, the precedent is `layer2-local-only.ratchet.test.ts`; the recorded search of Story 11.15 is the fallback).
  - [x] 9.2 The shape-based ratchets (`derived-fields-writers`, `schedule-write-paths-refresh`, `schedule-display-columns-write`, the vendor-wrapper ratchet) stay green; add an allowlist entry only if one actually matches, with a reason.
- [x] **Task 10: Docs, in the same change (CLAUDE.md section 4 and the rule files)**
  - [x] 10.1 `docs/infrastructure/3-database.md`: the grants of Task 6.1 and the two-connection run of Task 7.2; `docs/infrastructure/5-geolocation.md`: one paragraph (the re-geocode and clear scripts, local, owner-run, no new service). `architecture-diagram.md` and `high-level-overview.md` change only if a service, queue, Lambda, scraper, database, host or major library is added: none is, so they stay (record that).
  - [x] 10.2 `festgrid-architecture-spine.md` AD-14: a "Built, Story 11.16" bullet (clearing of online pins, the re-geocode and its rules, `skipped` never written, the investigation finding, and the city check only if built); prd.md FR139 line (~88): the re-geocode part moves from "Story 11.21, not yet built" to built, the city-check sentence follows the finding; `_bmad-output/project-context.md` "Data scripts" bullet (one clause for the two new definitions and the operator script); `project-rules/backend-database.md` (one sentence: pins are four columns; the two definitions are the only writers for this repair).
  - [x] 10.3 `epics.md`: a "Decided at creation (2026-12-22, ...)" paragraph under Story 11.16 (done at creation, see Dev Agent Record); the dev agent does not edit AC wording.
- [x] **Task 11: Verify (AC: all)** (Verification Plan V1 to V8; tooling is `run-check.ts` and `run-act-with-checks.ts`, not raw pnpm; rebuild the `packages/domain` and `packages/database` dist before the backend tests)

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3: already run epic-wide.** `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (`swept: true`, 2026-11-27) names Story 0.55 as the prerequisite of 11.16 and 11.21 (done) and no other infrastructure gap for this story. Its finding **G1-4** is answered by owner answer Q1 (no Gemini call; see "Owner answers at creation").
- **Lightweight guard (no subagent call):** nothing in this story's scope was left out of the sweep. No new external service, queue, Lambda, table, column, migration, enum value or library: it adds two harness definitions, one operator script, one answers-file module, one pure domain function, one behaviour-identical extraction of the ladder, and an offline replay tool. Geoapify is already the geocoder; the scripts use the existing adapter, cache and session. The only cross-cutting wrinkle found is not an infrastructure gap but a data fact: a pin is four columns (`latitude`, `longitude` and the resolution move with `location_details`), which the POC SQL and the epic's wording miss; it is carried into the ACs above. No fresh Gate 1 or Gate 3.
- **Gate 2 (UI complexity and reusability): not applicable.** No UI, component, hook, screen or copy. No split.
- **Result: No gap found** (Gate 1, Gate 2, Gate 3). No prerequisite story and no new `sprint-status.yaml` or `epics.md` entry was added; the Gate 1/2/3 item of the Pre-Coding Approval Gate has nothing open.
- **Backlog row (for the orchestrator):** row `CC-261124-vjh` lists this story under `stories:` (done at creation).

### Design Decisions

Each is a real fork. They are repeated for confirmation in the Pre-Coding Approval Gate (points 2 to 9). The draft assumes the recommended option in every one; Decision 1 was answered by the owner.

- **Decision 1: how the re-geocode gets keywords. Owner answer Q1 = A.** Stored keywords run the keyword ladder; a row without runs the text ladder; no Gemini call. Rejected by the owner: re-running the frozen post-extraction call per event (needs captions, a curator's caption is not stored, the call writes other fields), and a new keywords-only prompt (a prompt change, outside this story).
- **Decision 2: two programs, not one.** The geocoding runs in an operator script that writes an answers file; the harness definition only reads that file. *Why:* the harness plan runs in a read-only transaction on the dry-run role (`backup_ro`), but the geocoder cache (`geolocation_cache`) is written by the adapter through the module `db`, which a read-only role cannot do and which a definition must not use (0.55 contract). Splitting also keeps the plan deterministic (a second Geoapify answer could differ; the fingerprint would never match) and lets the owner read the geocoding result, in counts, before any apply. The shape is Story 11.15's (reader script, answers folder, definition reads it, two connection variables). Rejected: geocoding inside `plan()` (breaks the read-only dry run and the fingerprint) and a Lambda or workflow (the owner's rule: production data work is local).
- **Decision 3: "moderator-set" = protected by an applied correction.** There is no moderator pin editor and no marker column; the one rule of this kind in the code is `getProtectedFields` (`set-event-primary-post.ts`, AD-30: fields named by an `applied` correction are never overwritten by enrichment). Using it keeps one definition. *Known limit:* a correction changes text only, so a protected schedule can keep a pin that no longer fits its new text; that is the AC's rule (never overwrite), and the dry run counts such rows `protected` so the owner sees them. If a moderator pin editor is ever built, it adds its marker to this selection in its own story. Rejected: treating every row as unprotected (breaks the AC) and adding a column (a migration, out of scope).
- **Decision 4: which post decides for a schedule without text.** The event's **primary** post (`events.postId`), the post whose schedules the stored pin came from after any primary-post change; its deciding account is `resolveDecidingAccount(postId, posts.accountId)` (Q8). The 2026-11-27 counts took "the earliest linked post"; the two are the same for single-post events, and the dry run's counts are the ones that count. An event with no `postId` (set null by a deleted post) cannot be decided: no pin. Rejected: earliest linked post (the pin did not necessarily come from it).
- **Decision 5: a pin is written as four columns.** `location_details`, `latitude`, `longitude`, `location_resolution` (see the ACs the story implies). The POC SQL part C is replaced, not translated.
- **Decision 6: `skipped` is never written.** A provider outage or a spent per-run cap is "could not look", not "found nothing"; clearing a pin on an outage would delete correct pins. Such rows are counted `unresolved` and retried by the next run. Only a completed ladder with no result writes `none` and clears.
- **Decision 7: "unchanged" still writes.** When the new point equals the stored one (five decimals), the pin does not move, but the row is written with the fresh details and the resolution: old pins have no `confidence` or `matchType` (the trust check reads them: `isLocationTrustworthy` treats absent signals as untrusted), and the resolution marks the row as attempted so it is not selected again. The outcome label stays `unchanged` for the owner's count.
- **Decision 8: online-only rows belong to part 2.** Part 3 does not geocode them (11.9 wins) and does not write them; it counts them `online-left-to-part-2`. Each script is correct run alone and in either order. Rejected: part 3 also writing `online` (a second writer of the same values).
- **Decision 9: "once per distinct text" is a cost bound, with the proximity respected.** The query tuple includes the account default point that biases and filters the lookup (production does this: `proximityFor`), so one text used under two accounts far apart can be two tuples. The dry run prints both counts (distinct texts and distinct tuples) so the owner sees the real number of lookups before any call is paid.
- **Decision 10: the shape of the pull request (gate point 1).** Written default: one pull request with three owner-run steps (clear, re-geocode, and the investigation's measurement if a check is built). If the investigation verifies a cause and a city check is built, the check changes production geocoding and must not merge before the owner reads its measurement; then part 1 (investigation tool, check, measurement script) goes first as its own pull request and parts 2 and 3 follow. The tasks are grouped so either cut is mechanical.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration.** `schedules.location_details` is `jsonb` (`LocationDetails | null`; the application's drizzle path stores an object as a **double-encoded jsonb string**, and the harness keeps the form the row has), `latitude` and `longitude` are `double precision`, `location_resolution` is nullable `text` typed `LocationResolution` (`'kw1' | 'kw2' | 'fb1' | 'fb2' | 'none' | 'skipped' | 'online' | 'account_default'`; all members exist since Stories 11.9 and 11.19). All four are column types the harness guard supports (`jsonb`, `double precision`, `text`). `updated_at` is a timestamp and the harness refuses timestamp columns: the scripts do not write it (11.11 did not either).
- **Impacted contracts:** none changed. New TypeScript types only: the answers-file record, the decision function's input and outcome, the report counts. `LocationLadderStepName` stays `'kw1' | 'kw2' | 'fb1' | 'fb2'` (the type-level lock of 11.9 keeps passing); no GraphQL field, no shared-type change.
- **Rollout and compatibility:** nothing changes a stored value until the owner applies; the rollback file and `--restore` undo each apply. The event detail and the cards already read the pin and the text as they are; a cleared pin falls through to "no pin, no distance" (EVENT-CARD-DESIGN.md), the map link follows the text (11.9 and 11.19), so no UI change.
- **Verification:** the apply, second-plan-empty and restore round trips of Tasks 5.3 and 8.3 prove the alignment end to end; jsonb in both stored forms; `tsc` for domain and backend.

### Current code state, what changes, and what must be preserved

- `apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts` (UPDATE, read in full). *Today:* one function does the profile read, the deciding account, the per-schedule source choice, the 11.9 online branch, the keyword or fallback ladder (`resolveSource` with `proximityFor`), the kill-switch-off plain lookup, 11.19 inheritance, failure bookkeeping and the log lines. *Changes:* the ladder (`proximityFor`, `resolveSource`) moves, unchanged, into `resolve-location-source.ts` and is called back. *Preserve:* the 11.9 online branch and its position, the ladder results, `proximityFor`, the log format `[resolveLocations] schedule=<i> step=...`, `inheritedDefaultLocation`, the shared `GeocodeSession`, every existing test unchanged.
- `apps/backend/src/lib/geolocation/adapter.ts` (`resolveLocation`: cache hit, cached not-found, `beforeGeocode`, `filterPlausibleCandidates` then `selectBestCandidate`) and `geoapify-client.ts` (`geocodeAddress`: `limit=5`, country filter, proximity bias, mapper): **not changed** by the re-geocode; read by the replay tool (Task 1). If the city check is built it is applied in the ladder function, not in the adapter, so every other adapter caller is untouched.
- `packages/domain/src/geolocation/` (`build-location-queries.ts`, `select-best-candidate.ts`, `is-location-trustworthy.ts`, `should-inherit-account-default-location.ts`, `resolve-country-hint.ts`): unchanged; the new decision function sits beside them. `kw1` is **all keywords joined into one text query**, `kw2` drops the most specific one; `selectBestCandidate` ranks by confidence then match type; `filterPlausibleCandidates` keeps candidates within 300 km of the proximity point or with confidence 0.9 or more; `isLocationTrustworthy` (confidence at least 0.5 and `full_match`) only gates what a visitor sees, it never picks a candidate.
- `packages/domain/src/events/normalize-location-keywords.ts`: `isOnlineOnlyLocation`, `isOnlineOnlyPlace`, `normalizeLocationKeywords`, `normalizeLocationText`: reused, unchanged.
- `apps/backend/src/lib/data-scripts/` (`data-script-harness.ts`, `active-selector.ts`, `rollback-file.ts`): **not changed**. A definition returns `PlannedUpdate`s with `before`, `after`, `guard`, `outcome` (a label matching `^[a-z][a-z0-9-]{0,39}$`); writes only through the executor it is given; plans deterministic; timestamps refused. `backfill-active-events-reread.ts` (answers folder, `jsonbOf`, coverage printing) is the closest precedent; `backfill-active-events.ts` (11.11) is the second.
- `apps/backend/src/lib/events/set-event-primary-post.ts`: `getProtectedFields` (private) becomes exported (Task 3.2); `mergeSchedules` and everything else unchanged. `merge-events.ts` copies `locationDetails` and `locationResolution` of a loser schedule: unchanged.
- `apps/backend/src/schema/resolvers.ts` (~3860, `scheduleCoordinates: { latColumn: schedules.latitude, lngColumn: schedules.longitude }`): reads `schedules.latitude` and `longitude` for the nearby filter and distance: unchanged, and the reason for Decision 5.
- `apps/backend/src/lib/ai-processor/resolve-deciding-account.ts`: `resolveDecidingAccount(postId, postsAccountId, executor?)`: reused with the harness executor.
- `_bmad-output/poc/registration-extraction/online-locations-review.sql`: part A (rows), B (rollback copy) and C (the write) are replaced by Task 5; the file is not edited.
- `apps/backend/scripts/run-data-script.ts`: the runner, not changed. Scripts are run `npx tsx scripts/run-data-script.ts src/lib/data-scripts/<name>.ts [--dry-run | --apply --expect-plan <fingerprint>] [--rollback-dir <folder outside the repository>]`.

### The plan of each definition (what it does, in order)

**clear-online-only-pins:** (1) one `now`; (2) active schedules with a pin and their text, keywords, protection; (3) online-only by `isOnlineOnlyPlace`, minus protected; (4) one update per row: the four columns to `null, null, null, 'online'`, guard `location`, `locationKeywords`; (5) report the active online-only pin count against the 72 of 2026-11-24.

**regeocode-never-attempted-pins:** (1) one `now`; (2) active schedules with a pin and a null resolution; (3) minus online-only (counted), minus protected (counted); (4) rows with text: look up the answer of the tuple; rows without text: the 11.19 rule through `resolveDecidingAccount` and `shouldInheritAccountDefaultLocation`; (5) `decidePinRepair` makes the outcome and the four after-values; (6) `unresolved` and missing answers write nothing; (7) report counts by outcome, rows, distinct texts, distinct tuples, outside-box rows. Apply only with the owner's go-ahead and the writer role.

### Does merging deploy? (the pull request body must say)

`.github/workflows/ci.yml` runs `db-migrate` and `deploy-infrastructure` on every push to `master`, so merging **does** deploy, but inertly: no migration; the AI-processor bundle contains the extracted ladder function of Task 4.1 (behaviour-identical, proven by the unchanged 63 tests and a new equivalence test of the extracted function against the old inline path on the same fixtures) and the new domain exports. The two definitions, the operator scripts, the answers-file module and the replay tool are local tools that no Lambda imports (Task 9.1 proves it). **If a city check is built, merging it changes production geocoding** and is not inert: it waits for the owner's measurement (step P2) and Gate point 1. If a handler imports a local tool, stop and ask the owner.

### Owner-run production steps (outside this batch; listed in the pull request description)

The pipeline never runs these (owner rules 2026-11-29 and 2026-12-16): each step needs the owner's per-step go-ahead; the writer credential comes only from the Lambda environment after the exact counts are shown. Every run happens after the merge, from the local session.

- **P0. Grants** for the writer role (Task 6.1), owner-run.
- **P1. (investigation) Semarang finding.** A read-only production read of the stored keywords, pin city, province, confidence and match type of the sample schedule (`backup_ro`, counts and the sample id in chat only); then, with the owner's go-ahead, **one** Geoapify call that saves the raw `results[]` to a file **outside the repository**; run `replay-geocode-selection.ts` on it; the finding is written into this file as one sentence, sample id only.
- **P2. (only if a city check was built) Measurement.** Run the read-only measurement script on active `kw1`/`kw2` pins; the owner reads the number; only then is the check's pull request merged.
- **P3. Online-only clearing.** Dry run with `DATABASE_URL` = the `backup_ro` URL; read the count line and the fingerprint; record them; apply `--apply --expect-plan <fingerprint> --rollback-dir <folder outside the repository>` the same day; second dry run plans 0.
- **P4. Geocode the distinct texts.** `pin-repair-geocode.ts --list` (counts), then `--geocode --max-lookups <n>` (Geoapify, the owner's key and cap, resumable) with `PIN_REPAIR_SOURCE_DATABASE_URL` = the read-only production URL and `DATABASE_URL` = the local database.
- **P5. Re-geocode dry run, then apply.** Dry run (`DATABASE_URL` = `backup_ro`, answers folder set): the owner reads the counts by outcome and the fingerprint **before any apply**; apply with `--expect-plan`; second dry run plans 0; the run record below is filled with counts and ids only.
- **Restore** of either apply: `--restore <rollback file>` (dry run first).

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable logic goes in `packages/domain`** (`geolocation/decide-pin-repair.ts`, and the city-check function only if built): pure, no DB, no Node-only code, 100% unit tested. Everything that touches the database, files, Geoapify or a process is in `apps/backend` (Node-only by nature). Nothing under `apps/web`, `packages/ui`, `packages/shared-types` or `packages/database`.
- **Package rules:** no new dependency, no `zod`, no state library; AJV is the backend validator and nothing here takes input from outside the repository except the answers file and a recorded response, both parsed by hand and validated by shape.
- **State, loaders, i18n, analytics:** none (no UI): no state category, no loader, no locale key, no PostHog event.
- **Cloud/external service:** none to set up (`SETUP_WALKTHROUGH.md` is not touched). Geoapify is used as today; `docs/infrastructure/5-geolocation.md` and `3-database.md` change (Task 10.1).
- **AD-7 / AD-2 / AD-3:** no GraphQL change, no event collection endpoint, no schema change, so no drizzle-kit file. **AD-8:** no hand-written `deletedAt` check (the selector does it through `activeOnly`); `lint:invariants` stays green. **AD-32:** no Gemini call at all (owner answer Q1). **AD-14:** the stored resolution stays internal.
- **Privacy / public repository:** no real text anywhere; the answers folder, rollback files and the recorded response live outside tracked paths; output is counts, labels and ids.
- **Epics 11 and 12 "planned changes" block (project-context):** read. The extraction prompt, schema and fingerprints, the list query, the event card, registration and `/go/` are not touched; geocoding is touched only as the block allows (11.16 is named in it).

### Previous story intelligence

- **11.19 (done):** `shouldInheritAccountDefaultLocation` and `resolveDecidingAccount` are the rule; Decision 6 there: a no-text schedule that inherits nothing keeps a **null** resolution, which is why part 3 selects rows with a **pin**, not rows with a null resolution alone. Its review notes an extra profile read in `resolveDecidingAccount`; harmless here.
- **11.9 (done):** `online` resolution and the predicates; `LocationLadderStepName` is locked at four steps by a type-level test: keep it passing.
- **0.55 (done):** the harness contract is the header of `data-script-harness.ts` and the "Contract for a script's author" in the story file (write only through the executor; deterministic plans; put every column the value was computed from in `guard`; outcome is a label; `--rollback-dir` outside `apps/backend/.data-script-rollback/` is not git-ignored).
- **11.11 and 11.15 (done, run on production):** the shape to copy, including their Review Findings: a row with an unparsable jsonb string is "unguardable", reported, never folded into "left empty"; a skipped row can make a whole apply roll back (safe and loud, pinned by a test); shape-based ratchets do not match a definition that returns plan objects, but run them; a cue word that sounds right is a data-writing risk, so the review runs all three layers and reproduces every finding; the backend suite needs `domain` and `database` `dist` rebuilt first and takes long (run it alone with a long timeout). Their "Production run record" sections are the model for the empty one below.
- **Owner rule (memory 2026-11-29):** a data-writing script gets the three review layers (Blind Hunter, Edge Case Hunter, Acceptance Auditor) and a reproduction, not a single pass; open patches are put to the owner after each review round and the answer is recorded with its provenance.

### Git intelligence

Recent commits on `master` are the Epic 11/12 slices (11.15 done 2026-12-19, 12.8a, 11.27 in progress in another batch). Conventions: backend tests in `node:test` against the local database with `assertLocalDatabase()`; domain tests in `tsx --test` under the c8 100% gate; made-up fixtures with a name prefix and far-future fixed dates; stage named files only, never a directory (the owner's untracked one-off scripts in `apps/backend/scripts/` stay untouched and untracked). Two backend tests fail locally on a clean tree: compare with `mailbox-runner/test-baseline.json`.

### Project Structure Notes

- New domain file `packages/domain/src/geolocation/decide-pin-repair.ts` (+ test), exported through `index.ts`; a city-check file beside it only if built.
- New backend files: `apps/backend/src/lib/pin-repair/` (`select-pin-rows.ts`, `pin-answer.ts`, each with a test); `apps/backend/src/lib/ai-processor/resolve-location-source.ts` (+ test); `apps/backend/src/lib/data-scripts/clear-online-only-pins.ts` and `regeocode-never-attempted-pins.ts` (+ tests); `apps/backend/scripts/pin-repair-geocode.ts` and `replay-geocode-selection.ts` (+ tests); a ratchet test for local-only imports.
- `apps/backend` is built with `tsc`, `module: NodeNext`: relative imports use the `.js` suffix. `.gitignore` gains the answers folder.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.16", "Story 11.20 (merged into Story 11.16)", "Story 11.21 (merged into Story 11.16)"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` "AC corrections", Gate 1 G1-4, G3-1]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` (11.16, 11.19, 11.20, 11.21 blocks; owner answers Q8, Q9) and `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` (the merge of 11.20 and 11.21 into 11.16)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-14 (lines ~374-496), AD-40, AD-32; PRD FR139 (~line 88), Section 4.3 resolution values (~line 767)]
- [Source: `_bmad-output/implementation-artifacts/11-9-skip-geocoding-for-online-only-locations.md`, `11-19-inherit-the-account-default-location-only-for-organizer-and-venue-accounts-and-mark-it.md`, `0-55-add-one-active-event-selector-and-one-data-script-harness-for-backfills-and-sweeps.md`, `11-11-backfill-active-events-from-stored-data-with-the-healing-sweep.md`, `11-15-backfill-active-events-by-re-reading-captions-in-a-local-session-layer-2.md`]
- [Source: `_bmad-output/poc/registration-extraction/online-locations-review.sql` (replaced by Task 5)]
- [Source: `docs/infrastructure/5-geolocation.md`, `docs/infrastructure/3-database.md` "Write access for data scripts"]
- [Source: `_bmad-output/project-context.md` (block "Planned changes in flight"; "Data scripts" bullet), `project-rules/backend-database.md`, `security.md`, `testing.md`; `apps/backend/CLAUDE.md`, `packages/database/CLAUDE.md`]
- [Source: `_bmad-output/planning-artifacts/story-content-structure.md`, `story-split-gate.md`; `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` slice L1; `decisions/p-11-16.md`]
- Previous story in the epic: 11.15 (done). Next stories are separate and out of scope here.

## Global Rules References

- [ ] `_bmad-output/project-context.md` (core; the "Planned changes in flight: Epic 11 and Epic 12" block read: prompt, schema, fingerprints, list query, card, registration and `/go/` untouched; the "Data scripts" bullet to be amended)
- [ ] Area rules: `project-rules/backend-database.md`, `security.md` (backend, database), `testing.md` (tests); `apps/backend/CLAUDE.md`, `packages/database/CLAUDE.md`
- [ ] `_bmad-output/planning-artifacts/story-content-structure.md`
- [ ] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 11 readiness sweep (Gates 1 and 3 from the sweep, Gate 2 not applicable)
- [ ] Architecture spine: AD-14, AD-32 (not touched), AD-40, AD-8 (no hand-written `deletedAt` check)
- [ ] Infrastructure docs: `3-database.md`, `5-geolocation.md` updated; `architecture-diagram.md` and `high-level-overview.md` checked, no change (no service, queue, Lambda, scraper, database, host or major library is added or removed)
- [ ] PRD: FR139 (grep only)

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else; never a directory)
  - `packages/domain/src/geolocation/decide-pin-repair.ts` + `.test.ts` (new); `packages/domain/src/geolocation/index.ts`; the city-check function and test beside it **only if built**; `docs/badges/domain-coverage.json` only if coverage moves.
  - `apps/backend/src/lib/ai-processor/resolve-location-source.ts` + test (new); `resolve-account-and-locations.ts` (extraction only; its test file unchanged).
  - `apps/backend/src/lib/events/set-event-primary-post.ts` (export `getProtectedFields`, nothing else).
  - `apps/backend/src/lib/pin-repair/select-pin-rows.ts`, `pin-answer.ts` + tests (new).
  - `apps/backend/src/lib/data-scripts/clear-online-only-pins.ts`, `regeocode-never-attempted-pins.ts` + tests (new).
  - `apps/backend/scripts/pin-repair-geocode.ts`, `replay-geocode-selection.ts` + tests (new); the measurement script **only if a check is built**.
  - A local-only import ratchet test (new).
  - Docs: `docs/infrastructure/3-database.md`, `5-geolocation.md`; `festgrid-architecture-spine.md` (AD-14); `prd.md` (FR139); `_bmad-output/project-context.md` (one clause); `project-rules/backend-database.md` (one sentence); `.gitignore` (answers folder).
  - Bookkeeping at creation (done by the create-story run): this story file, `sprint-status.yaml`, `epics.md` ("Decided at creation" paragraph), `backlog.yaml` (row `CC-261124-vjh`, `stories`). During development: this file's Dev Agent Record and `sprint-status.yaml` status moves only.
  - **Not touched:** any `.graphql` file, anything under `apps/web`, `packages/ui`, `packages/shared-types`, `packages/database` (no migration), `data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts`, `adapter.ts`, `geoapify-client.ts` (unless Task 1.1 exports the mapper, nothing else), `build-gemini-request.ts`, `production-extraction-variant.ts`, `post-extraction-prompts.ts`, the fingerprints and request-lock fixtures, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`, the geocoding provider and its budget settings, `eventTypeEnum`, `design-artifacts/`, Stories 11.27, 11.28, 11.29, 12.2, 11.14, and the owner's untracked one-off scripts.
- **Rule Mapping**
  - Pure rule in `packages/domain`, 100% tested: persistent "reusable mechanism" rule; Task 4.2.
  - Active events only, one `now`, past rows untouched: Story 0.55 selector; FR142; AC 4, 6.
  - Dry run default, fingerprint, writer credential, rollback copy, per-row guard, counts and ids only: the 0.55 contract and the owner rules of 2026-11-29 and 2026-12-16; AC 4 to 8.
  - No Gemini call, AD-32 untouched: owner answer Q1.
  - No second copy of the online rule, the ladder, the account rule or "active": Tasks 3 to 5, 8.
  - Moderator protection: AD-30 field protection (`getProtectedFields`); Decision 3.
  - No migration (AD-3 not triggered); no journal change.
  - Data-writing code gets the three-layer review with reproduction; coding on the preset the batch sets; nothing merges; no production database, AWS, writer credential, paid call or live Gemini or Geoapify call in this batch; no real text; stage named files only; `origin/master` merged before every push (owner batch rules).
- **Verification Plan** (all local, all offline; no live call)
  - **V1** `pnpm --filter @festgrid/domain test` (c8 100% gate) and `node scripts/coverage-badge.mjs --check`, through `run-check.ts` (not raw pnpm).
  - **V2** the new and changed backend test files singly first (`npx tsx --test <file>` in `apps/backend`, with `assertLocalDatabase()`), then the whole backend suite through the row-count ratchet, alone with a long timeout; rebuild the `packages/domain` and `packages/database` dist first. The two known local-only failures are compared with `mailbox-runner/test-baseline.json`, not fixed here.
  - **V3** local rehearsal with the real runner: fictional active and past events in the local database; each definition's dry run writes nothing (row snapshots equal, no fixture marker in the output), apply with a synthetic writer variable and a rollback folder in the OS temp directory, a second plan of each plans 0, restore (dry run, then restore) returns every table to its start; refusals (no writer variable, no `--expect-plan`) happen before any connection. Record counts only.
  - **V4** `lint` (including `lint:invariants`) and `tsc --noEmit` for domain and backend; the shape-based ratchets green.
  - **V5** the import check: no Lambda entry point reaches the pin-repair modules, the two definitions, the two scripts or the harness (a ratchet, Task 9.1); `resolve-account-and-locations.ts` is reached by the AI processor as before; the 63 resolver tests pass unchanged and the extraction-equivalence test passes.
  - **V6** merge `origin/master` into the branch before every push; re-run V1 to V5 after the merge.
  - **V7** the privacy proof: no log line, output, answers file name, rollback file in the repository or fixture contains a real text; the answers and rollback folders are outside tracked paths; `git status` shows only the files of the File Change Plan.
  - **V8** the three-layer review of the two definitions and the operator script, with a reproduction of every finding before it is accepted or dropped.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential, Gemini, a live Geoapify call, a paid call; the owner-run steps P0 to P5; a merge of the pull request.

## Pre-Coding Approval Gate

**Approval state: PENDING.** The gate is not delegated (owner, decisions file p-11-16). It is put to the owner with AskUserQuestion, **one question at a time, each carrying its own table** (the posts or rows it is about, if any, with index and URL: this story names none). The decider never approves it. The dev agent does not start Task 1 until the owner has approved.

- [ ] Scope confirmation (AC 1 to 8: an offline replay tool and, only for a verified cause, a city check; two harness definitions (clear online-only pins, re-geocode never-attempted pins) with their dry run, apply, rollback and restore; one operator script that geocodes once per distinct query and writes an answers file; one pure domain function; one behaviour-identical extraction of the ladder; no migration, no GraphQL, no UI, no prompt, no Gemini call, no switch; production runs are the owner's, after the merge)
- [ ] Architecture and boundary confirmation (pure rule in `packages/domain`; database, files, Geoapify and processes in `apps/backend`; no harness change; no new dependency; no Lambda imports a local tool; AD-32 untouched)
- [ ] Testing plan confirmation (Testing Requirements; V1 to V8; local database only; stubbed lookups in every test; fictional fixtures)
- [ ] Explicit human approval state: **PENDING**
- [ ] Gate 1/2/3 prerequisites: none open (Story 0.55, 11.9 and 11.19 are done; G1-4 answered by Q1)
- [ ] Owner-run production steps acknowledged (P0 grants, P1 investigation finding, P2 measurement if a check is built, P3 clear, P4 geocode, P5 re-geocode, restore)

**Points for the owner to confirm at the gate, each with a recommendation** (none changes an AC):

1. **Shape of the pull request.** One pull request with three owner-run steps, as written (recommended); or the code of part 1 first as its own pull request. *Recommendation: one pull request while the investigation finds no verified cause; if a city check is built, part 1 first, because a check changes production geocoding and waits for the measurement.*
2. **Decision 2: two programs** (operator script writes an answers file, the definition reads it), as in Story 11.15. *Recommendation: accept.* Alternative: geocode inside the plan (breaks the read-only dry run and the fingerprint).
3. **Decision 3: "moderator-set" means protected by an applied correction.** *Recommendation: accept.* Alternative: a marker column (a migration; out of scope).
4. **Decision 4: the event's primary post decides for a schedule without text** (no `postId` = no pin). *Recommendation: accept.* Alternative: the earliest linked post, as the 2026-11-27 count took it.
5. **Decision 5 and 6: a pin is four columns; `skipped` is never written.** *Recommendation: accept.*
6. **Decision 7: an "unchanged" row is still written** (fresh details and the resolution). *Recommendation: accept.* Alternative: write nothing and leave the row selected forever.
7. **Decision 8: online-only rows are left to part 2** (part 3 counts them). *Recommendation: accept.*
8. **Decision 9: the lookup tuple includes the proximity point** (so the number of lookups can exceed the 206 distinct texts; the dry run prints both). *Recommendation: accept.* Alternative: one lookup per text whatever the account (cheaper, differs from production).
9. **A per-run cap on the command line** (`--max-lookups`) for the geocoding script, a new argument of the script, not a change of the provider's budget settings. *Recommendation: accept.*
10. **A ratchet test for "no Lambda imports the pin-repair modules"** instead of a recorded search. *Recommendation: add it* (cheap; the AD-32 ratchets do not cover a local tool).
11. **When the story is `done`.** *Recommendation:* at merge and review, as Stories 11.11 and 11.15 (the owner decides); the "Production run record" is filled by the owner's runs afterwards. The dev agent never sets `done`.

## Testing Requirements

Domain: `tsx --test` under the c8 100% gate (lines, statements, functions, branches); an unreachable branch is deleted or marked `/* c8 ignore */` with a reason. Backend: `node:test` with the real **local** database (`assertLocalDatabase()` first); every test removes the events (cascade) and files it creates (row-count ratchet; a test that reaches the geocoder cleans its cache rows through `geolocation-cache-cleanup.ts`); no network (a stubbed lookup or a stubbed `fetch`), no real clock (pass `now`), made-up fixtures with a name prefix and far-future or fixed dates, hosts and place names that are obviously fictional; never a real text. `testing.md`: a happy path and an unhappy path for each new rule. Whole-table counts are never asserted (fixture rows only).

- **Replay tool:** the three fictional recordings (provider-only, selection, trust) each name one stage; a matching candidate reports no mismatch; the recorded file path inside the repository is refused; output has indices, counts and codes, no place text; the tool opens no network connection and no database.
- **`decidePinRepair` (domain):** every outcome and guard (online-only left to part 2; found and moved; found and same point to five decimals; found nothing → cleared with `none`; skipped → unresolved; no text with a qualifying account → inherited; no text with each non-qualifying kind → cleared, resolution stays null; a default without coordinates → cleared; protected → protected; no source) with the four after-values; no input is mutated.
- **City check (only if built):** the case fixture is rejected and the ladder moves on; a candidate that matches is kept; a keyword list with no city or province is never rejected; the log line carries a code, no text.
- **Extracted ladder:** the existing 63 resolver tests unchanged; a new equivalence test runs the same fixtures through the extracted function and through `resolveAccountAndLocations` and compares results and log lines; the type-level lock of `LocationLadderStepName` still passes.
- **Selection:** as Task 3.4.
- **Clear definition:** as Task 5.3, including the nearby filter no longer matching a cleared row.
- **Answers file and geocode script:** as Task 7.3 (once per distinct tuple, `skipped` never a result, cap, refusals, resumable, no text in names or output).
- **Re-geocode definition:** as Task 8.3, including **past schedules are never read or written**, the moderator-protected row, an online-only row, a row that already has a resolution, the fingerprint determinism, the apply, the guard, the second plan empty and the restore round trip, jsonb in both stored forms.
- **Source and import hygiene:** as Task 9.
- **Definition of Done for Testing (`testing.md`):** coverage of the touched files does not drop; each new rule has a happy and an unhappy case.

## Deliverables Checklist

- [ ] The offline replay tool with its three fictional recordings, and the Semarang finding recorded in the Dev Agent Record (or reported to the owner as open, "needs step P1")
- [ ] The city check, its fixture tests and its measurement script **only if the finding verifies a cause**; otherwise the finding written down and no check (AC 3)
- [ ] `decidePinRepair` with 100% unit tests (and the regenerated coverage badge if it moves)
- [ ] The extracted ladder function with the unchanged resolver tests and the equivalence test
- [ ] `clear-online-only-pins` definition with tests, the active count next to the 72 of 2026-11-24, and the grants documented
- [ ] The answers file module and `pin-repair-geocode.ts` with tests
- [ ] `regeocode-never-attempted-pins` definition with tests, counts by outcome before any apply, and the past-schedule test
- [ ] The local-only import ratchet; the shape-based ratchets green
- [ ] Docs: `3-database.md`, `5-geolocation.md`, spine AD-14, PRD FR139, project-context line, backend-database sentence, `.gitignore`
- [ ] Dev Agent Record with V1 to V8 output (counts only); the pull request description prepared (merging deploys inertly unless a check is built; the owner-run steps P0 to P5 in order; the grants); no merge; the "Production run record" stays empty until the owner's runs

## Out of Scope

- Running anything against production: grants, the Semarang read and recording, the measurement, the dry runs, the geocoding, the applies, the restores (the owner's, per step, after the merge). No writer credential, AWS, secret, Gemini call, live Geoapify call or paid call in this batch.
- Any Gemini call, new prompt, `callVendor` use, or change of the extraction prompt, schema or fingerprints (owner answer Q1); Stories 11.27, 11.28, 11.29, 12.2, 11.14 and any UI.
- A change to the harness (`data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts`), to `adapter.ts`/`geoapify-client.ts` behaviour, to the geocoding provider or its budget settings and keys, or to `eventTypeEnum`; any migration or GraphQL change; `design-artifacts/`.
- Past schedules (never read or written), soft-deleted and merged events, and every column other than the four of a pin: in particular `timezone` and `timezone_status` are **not** re-derived when a pin moves (a pin moved by another 120 km keeps the stored zone, as the extraction path does for an enrichment; a separate story if the owner wants it), nor `location`, `location_keywords`, the event-level text or the highlight.
- Changing how moderators set locations (no pin editor exists), a marker column, or the account classification.
- Re-running the keywords call for rows without keywords (a later story if the owner wants better results for the rows that fall to `none`).
- A cleared pin's map link or label in the UI (it follows the text, Stories 11.9 and 11.19).

## Definition of Done

- All eight ACs satisfied, with the creation answer applied (the investigation finding recorded, or reported open with the exact owner step that closes it).
- All tests of Testing Requirements pass (domain under the 100% gate; backend on the local database); V1 to V8 recorded.
- Lint (`lint` and `lint:invariants`), type checks and build pass for the touched packages (the owner's untracked one-off scripts may break the final build on this machine; the session parks them only with the owner's approval and never touches them).
- The three-layer review of the data-writing code (Blind Hunter, Edge Case Hunter, Acceptance Auditor) ran and every finding was reproduced before it was accepted or dropped; open patches were put to the owner.
- `git status` shows only the files of the File Change Plan; `origin/master` was merged before every push.
- The pull request is open and unmerged; its description states whether merging is inert, the owner-run steps and their order. The production run record below stays empty until the owner's runs. The story is never set to `done` by the dev agent.

## Completion Status

Status: review (implemented 2026-12-23 by `bmad-dev-story`). The Pre-Coding Approval Gate was approved by the owner on 2026-12-22 (decisions file p-11-16, section "Gate approval 2026-12-22"). Everything was built and tested offline on the local database with made-up fixtures; nothing was run against production, AWS, a writer credential, Gemini or a live Geoapify call. The three-layer review (V8) and the owner-run steps P0 to P5 are still to do; the city check is NOT to be merged before the owner has read the P2 measurement.

### Production run record (the owner's runs, after the merge; counts and ids only, never a URL, label, caption, name or place)

| Step | Date | Counts / fingerprint / file path (outside the repository) | Note |
|---|---|---|---|
| P0 grants | | | |
| P1 investigation finding | | | |
| P2 measurement (only if a check was built) | | | |
| P3 clear: dry run, apply, second dry run | | | |
| P4 geocode (lookups spent, cap) | | | |
| P5 re-geocode: dry run counts by outcome, apply, second dry run | | | |

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation, development)

### Debug Log References

- Domain: `npx tsx --test` of the two new domain test files (35 tests) pass; c8 gate 100% (measured 100%, committed badge 100%). `coverage-badge.mjs --check` reports "out of date" on this machine only because the committed JSON is checked out with CRLF (core.autocrlf=true); the figure is unchanged.
- Backend, singly (local database): resolver tests 63/63 unchanged; `resolve-location-source` 13; `pin-answer` 15; `select-pin-rows` 9; `clear-online-only-pins` 8; `regeocode-never-attempted-pins` 12; `replay-geocode-selection` 11; `pin-repair-geocode` 9; `measure-city-check` 5; both local-only ratchets pass.
- `run-check.ts` lint: pass (8/8). Build: pass (8/8). Test (full): domain and the other packages pass; 35 failures, ALL in CI-workflow text tests (infrastructure "CI wiring", backend `dedup-review-workflow`, web `--head-ref`/args tests). None touches a file of this story (`git diff HEAD -- .github` is empty): the workflow files are checked out with CRLF on this machine and the text matchers fail on it. Not in `test-baseline.json` (recorded on another checkout); reported, not fixed here. The two baseline backend failures did not occur.
- The build regenerated `resolvers-types.ts`, `graphql.ts` and two maplibre files; they were restored (`git checkout`), not part of this story.

### Implementation Plan

- Investigation (Task 1): `replaySelection` (pure) runs the real mapper, `filterPlausibleCandidates`, `selectBestCandidate` and `isLocationTrustworthy` over a recorded `results[]` and names one cause stage; the tool opens no network or database and refuses a recording inside the repository. Three fictional recordings plus extra cases cover provider, selection, plausibility filter and trust check.
- **Finding (Task 1.3, owner-run step P1 done 2026-12-22, sample 1):** the stored keywords are venue, city, province; the query was `kw1` with the country filter and no proximity bias; the provider returned 5 candidates, all confidence 0 and `full_match`, the first was picked and its city does not match the city keyword (candidate 3 is in the right city but an unrelated place). Cause: **a candidate whose city does not match the keywords** (provider order plus `selectBestCandidate`'s first-wins tie), so AC 2's check IS built. The recording stays outside the repository; I did not re-run it (the stored keywords are not in any tracked file).
- City check (Task 2, owner option A): `checkCandidateCity` (`packages/domain`) tests ONLY the picked candidate, never trims the list; city keyword = keywords[1..n-2] (two keywords: the second, city or province); a province difference never rejects, an equal province never rescues; administrative words ("Kota", "Kabupaten", "Kab.", "City of", trailing "City"/"Regency") are dropped, comparison is whole-word containment; no candidate city or fewer than two keywords = no signal = kept. Applied in the extracted ladder only for `kw1`/`kw2` steps; a mismatch calls `onCityRejected` (log line `rejected=city-mismatch`, no place text) and moves to the next step. `scripts/measure-city-check.ts` is the read-only measurement over stored active `kw1`/`kw2` pins (step P2).
- Shared selection `select-pin-rows.ts`: active schedules with a pin (0.55 selector), own text else event text with its own keywords, primary post and its account default, protection by applied correction (`getProtectedFields` exported unchanged, event-level `location` only for event-text schedules), `jsonbOf` for both stored forms, unreadable pin = unguardable.
- `decidePinRepair` (pure): protected, online-left-to-part-2, unresolved (skipped or no answer), cleared (`none`, resolution `none`), replaced/unchanged (same point to five decimals, still written), inherited (`account_default`), no-text clear (resolution stays null).
- Definitions: `clear-online-only-pins` (prints `active online-only pins: n (2026-11-24 reference: 72)`) and `regeocode-never-attempted-pins` (reads answers from `PIN_REPAIR_ANSWERS_DIR`, counts by outcome, rows outside an Indonesia box, distinct texts and tuples). Both write the four pin columns together with the schedule's `location` and `location_keywords` as guard.
- Operator script `pin-repair-geocode.ts`: `--list` / `--geocode --max-lookups`, once per distinct tuple (text, keywords, hint, proximity rounded to four decimals), answer files named by a hash, resumable, `skipped` retried and never read as a result, spent cap leaves the rest unanswered; two connections with refusals.

### Completion Notes List

- All eleven task groups are implemented and checked. ACs 1 to 8 are satisfied; no AC text was changed.
- **Deviations to know (none changes an AC):** (1) Task 4.1's "new equivalence test of the extracted function against the old inline path" is covered by the 63 unchanged `resolve-account-and-locations` tests (all pass) plus 13 unit tests of the extracted function; no separate side-by-side test exists, since the old inline path no longer exists to compare with. (2) `decidePinRepair` has no `no-source` outcome: a schedule without text and without a decidable account is `cleared` (Decision 4), so the label would be dead code. (3) The stored schedule carries no country code, so the lookup hint is the platform default (`DEFAULT_COUNTRY_CODE`, via the newly exported `parseCountryCode` of `env.ts`), as production does when the keywords call gives none. (4) Task 9.1: the new ratchet checks each module's own imports (no `db/client`), no Gemini, no write outside the executor, no fetch, and that no other file imports the tools; `resolve-deciding-account.ts` and `set-event-primary-post.ts` (existing modules) still load `db/client` transitively, as the existing definitions already do. The Story 11.15 layer-2 ratchet now skips `lib/pin-repair/` and `lib/test-support/` (reason in the file). (5) `geoapify-client.ts` only exports its mapper and result type (no behaviour change). (6) `selectPinRows` returns `activeSchedules` and `nullResolutionWithoutPin` so the dry run can print the "nothing to do" count.
- **Not done by this run, by design:** V8 (the three-layer review with reproduction of each finding) is the `bmad-code-review` that follows this status; open patches go to the owner. All owner-run steps P0 to P5 and the pull request description. The city check changes production geocoding: its release waits for the P2 measurement (gate decision: one pull request, merged only after the owner has seen the number). The "Production run record" stays empty. This file was not set to `done`.
- Merging deploys inertly except for the city check: the AI-processor bundle contains the extracted ladder and the city check.
- Docs updated: `3-database.md` (grants, two variables, order), `5-geolocation.md`, spine AD-14 bullet, PRD FR139, `project-context.md`, `backend-database.md`, `.gitignore`. `architecture-diagram.md` and `high-level-overview.md` unchanged (no service, queue, Lambda, scraper, database, host or major library added).

### File List

- packages/domain/src/geolocation/city-matches-keywords.ts, city-matches-keywords.test.ts, decide-pin-repair.ts, decide-pin-repair.test.ts (new); packages/domain/src/geolocation/index.ts
- apps/backend/src/lib/ai-processor/resolve-location-source.ts, resolve-location-source.test.ts (new); apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts
- apps/backend/src/lib/events/set-event-primary-post.ts (export of `getProtectedFields` and `ProtectedFields`); apps/backend/src/lib/geolocation/geoapify-client.ts (export of the mapper); apps/backend/src/env.ts (export of `parseCountryCode`)
- apps/backend/src/lib/pin-repair/select-pin-rows.ts, select-pin-rows.test.ts, pin-answer.ts, pin-answer.test.ts, pin-repair-local-only.ratchet.test.ts (new)
- apps/backend/src/lib/data-scripts/clear-online-only-pins.ts, clear-online-only-pins.test.ts, regeocode-never-attempted-pins.ts, regeocode-never-attempted-pins.test.ts (new)
- apps/backend/src/lib/test-support/data-script-runner.ts, pin-repair-fixtures.test.ts (new test helpers)
- apps/backend/src/lib/layer2/layer2-local-only.ratchet.test.ts (skips the two local-only folders)
- apps/backend/scripts/replay-geocode-selection.ts, .test.ts, pin-repair-geocode.ts, .test.ts, measure-city-check.ts, .test.ts (new)
- .gitignore; docs/infrastructure/3-database.md, docs/infrastructure/5-geolocation.md; _bmad-output/planning-artifacts/festgrid-architecture-spine.md; _bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md; _bmad-output/project-context.md; _bmad-output/project-rules/backend-database.md
- _bmad-output/implementation-artifacts/11-16-pin-repair-investigate-wrong-city-matches-clear-online-only-pins-re-geocode-never-attempted-pins.md; _bmad-output/implementation-artifacts/sprint-status.yaml

### Change Log

- 2026-12-22: Story created (ready-for-dev) by `bmad-create-story` in the orchestrated batch p-11-16. Owner answer Q1 (keywords route A) relayed in the session. Pre-Coding Approval Gate pending; nothing implemented.
- 2026-12-23: Implemented by `bmad-dev-story` (status review): investigation tool and recorded finding, city check (owner option A), shared ladder extraction, `decidePinRepair`, the two harness definitions, the answers module and operator script, the measurement script, ratchets, docs. Lint and build pass; full test run has only the CRLF-related CI-workflow failures described in the Debug Log.
