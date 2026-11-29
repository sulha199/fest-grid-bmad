---
baseline_commit: 3df38c65d1408c2a810304eaed2c1a935887ebaa
---

# Story 11.19: Inherit the account default location only for organizer and venue accounts, and mark it

## Story Details

- Epic: 11
- Story ID: 11.19
- Status: done

<!-- Backlog row: CC-261124-vjh (proposal, promoted by this story). Slice C1 (cloud), branch `claude/slice-c1`, slice PR #275 (do not open another); run it after Story 11.9, which is done on this branch (`epic-11-12-execution-slices.md`). Never commit on master. Story 0.55 (active-event selector and data-script harness) is ordered AFTER 11.19 and is not a prerequisite. -->

## Story

As a visitor,
I want an event without its own location to take an account's default location only when that account is the organizer or the venue,
so that a curator's home city is not pinned on someone else's event.

## Acceptance Criteria

1. **One pure decision function.** `shouldInheritAccountDefaultLocation(account: { accountType?: AccountType | null; accountTypeStatus?: AccountTypeStatus | null } | null | undefined): boolean` lives in `packages/domain/src/geolocation/` (new file `should-inherit-account-default-location.ts`, exported from `geolocation/index.ts`).
   - It is `true` only for `accountType = 'ORGANIZER_VENUE_EVENT'` **and** `accountTypeStatus = 'CONFIRMED'`.
   - It is `false` for `CURATOR_GUIDE` and `PERSONAL` (with either status), for a null or undefined type, for `ORGANIZER_VENUE_EVENT` with `AWAITING_APPROVAL`, for `ORGANIZER_VENUE_EVENT` with a null or undefined status, and for a null or undefined account.
   - The input types are structural string unions (the domain package must not import `@festgrid/database`); a test fails to compile if they drift from the database enums' values (compare against the `accountTypeEnum` and `accountTypeStatusEnum` value lists, as the nearest existing enum-lock test does).
   - Unit tests (node:test) cover every account kind and status combination and give the file **100% coverage** (statements, branches, functions, lines).

2. **The deciding account (owner answer Q8).** In `apps/backend/src/lib/ai-processor/`, a new `resolve-deciding-account.ts` (exported `resolveDecidingAccount(postId, postsAccountId, executor?)`) returns the profile of the account that decides: the post's **`PUBLISHER`** account when a `post_account_associations` row with `role = 'PUBLISHER'` exists for the post, else the profile `posts.account_id` (the `accountId` the caller already passes).
   - `PUBLISHER_UNKNOWN`, `COAUTHOR` and `SCRAPING_SOURCE` rows never decide (an unverified publisher is not a publisher; a post can have several `SCRAPING_SOURCE` accounts since PR #269, so they cannot name one account). The model is `resolvePostPublisherOptIn` (`apps/backend/src/lib/posts/resolve-post-publisher-opt-in.ts`): one query joined to `social_media_account_profiles`, `role = 'PUBLISHER'`, at most one row by the partial unique index.
   - The query selects the profile's `id`, `accountType`, `accountTypeStatus` and `defaultLocation`.
   - A failed lookup is **fail safe**: it logs once (`console.error`, same style as `resolvePostPublisherOptIn`) and falls back to the `posts.account_id` profile. It never fails the post.
   - Tests, against the local test DB like the neighbour tests: no association row (falls back); a `PUBLISHER` row for another account (that account decides); a `PUBLISHER` row for the same account; only `PUBLISHER_UNKNOWN`, only `COAUTHOR`, and two `SCRAPING_SOURCE` rows (all fall back); a thrown query (falls back, logs).

3. **Inherit and mark.** In `resolveAccountAndLocations` (`apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts`), when a schedule has **no own text and no event-level text** (`source` is undefined) and `shouldInheritAccountDefaultLocation(deciding account)` is true and the deciding account's default location has coordinates:
   - `resolvedScheduleLocations.set(i, <the deciding account's stored default location>)` and `resolvedScheduleResolutions.set(i, 'account_default')`;
   - the stored `LocationDetails` is used **as it is**: no `resolveLocationSeam` call, no `GeocodeSession` budget spent, no Geoapify request (Design Decision 2);
   - one `console.info` line, `[resolveLocations] schedule=<i> step=account_default`, in the format of the existing line;
   - this holds with `KEYWORD_GEOCODING_ENABLED=false` too (Design Decision 3).
   - A default location without coordinates is not inherited: no entry in either map (an `account_default` mark would promise a pin that does not exist).

4. **No inheritance for every other case.** Given the same schedule (no own text, no event-level text) and a deciding account that is `CURATOR_GUIDE`, `PERSONAL`, has no account type, or is `ORGANIZER_VENUE_EVENT` with `AWAITING_APPROVAL`:
   - the schedule gets **no entry** in `resolvedScheduleLocations` and **no entry** in `resolvedScheduleResolutions` (no coordinates, no pin; `location_resolution` stays null; the card's distance slot falls through to its next rung because there is no `locationDetails`);
   - the account default is **never** geocoded as the schedule's own text any more (the final fallback block that built `defaultAddress` and called `resolveText` is removed);
   - the default may still bias a text lookup of text that exists, as today (`proximityFor` for the ladder, and `resolveText`'s `proximity` for the kill-switch-off path); it never becomes the pin. That bias keeps using the default of the **`posts.account_id`** profile as today (Design Decision 4).

5. **Text of its own is unchanged.** A schedule with its own text, or with event-level text, follows the keyword ladder exactly as before 11.19 (`kw1`, `kw2`, `fb1`, `fb2`, `none`, `skipped`, or the kill-switch-off plain lookup with nothing recorded), whatever the account kind. An online-only text (`isOnlineOnlyPlace`) is still `online` and never inherits (11.9 wins): the 11.9 branch stays before everything new, and a test shows an organizer account with an online-only text gets `online` and no inherited pin.

6. **The event-level text follows the same rule.** `transformGeminiResponseToEventInfo` (`packages/domain/src/events/transform-gemini-response-to-event-info.ts`, line ~58) copies the account default's address into the event-level `location` text when the post names none, for **any** account today. After this story it copies only the **inherited** default:
   - the transform's context field `defaultLocation` is **renamed** `inheritedDefaultLocation` (so a caller cannot pass an account's plain default by habit), and `buildExtractedEventMessage` passes the value that `resolveAccountAndLocations` returns as `inheritedDefaultLocation` (`undefined` unless the deciding account qualifies);
   - a post without location text on a non-qualifying account therefore stores no event-level text, and `buildEventInsertValues` stores its existing `LOCATION_NOT_SPECIFIED` placeholder (unchanged);
   - `resolveAccountAndLocations` returns, in addition to today's fields, `inheritedDefaultLocation?: LocationDetails` (the deciding account's default when `shouldInheritAccountDefaultLocation` is true and it has coordinates; else undefined). Its existing `defaultLocation` (the `posts.account_id` profile's default) stays as it is for the timezone tier (`resolveScheduleTimezones`, tier 2) and the inference backfill (`process-ai-job.ts` step 8.5, `if (!defaultLocation)`).
   - Tests: the transform with an inherited default (text copied), with none (no text), and with the post's own text (own text wins); `buildEventInsertValues` with the placeholder.

7. **All three write paths, one decision point.** The decision is made once, in `resolveAccountAndLocations`, reached through `buildExtractedEventMessage` from `processAiJob`, the re-extract Apply (`apply-post-reextraction.ts`, AD-40) and the stepped path (`process-extraction-step.ts`). `buildExtractedEventMessage` passes `context.postId` to the resolver as a new option (`options.postId`); when the option is absent (existing direct callers and tests), the deciding account is the `accountId` argument's profile.
   - A test through `buildExtractedEventMessage` shows, for an organizer account, a schedule with `locationResolution: 'account_default'`, `locationDetails` equal to the default, and the event-level text equal to the default's address; and, for a curator account, no `locationDetails`, no resolution and no event-level text.
   - A test through `transformGeminiResponseToEventInfo` and `buildEventInsertValues` shows `account_default` reaches the insert values (`locationResolution: 'account_default'`); the re-extract Apply and the stepped path each get one test (or an assertion in their existing suites) that the inherited default arrives in the built message, so a future caller that bypasses `buildExtractedEventMessage` fails a test.

8. **The event detail hides the map link when there is no location.** In `packages/ui/src/features/events/EventDetailView.tsx` (around lines 576-596, the two `<address>` branches), the event-level `location` is treated as **absent** when it is blank or equals the placeholder `LOCATION_NOT_SPECIFIED` (use `isUnfilledValue(location, [LOCATION_NOT_SPECIFIED])` from `@festgrid/domain/events`, which `EventDetailView.tsx` already imports from):
   - for such a value the event-level branch renders nothing (no `<address>`, no `LocationLink`, no icon, no `sr-only` label), exactly like the blank case that exists today;
   - a schedule's own `location` is unchanged (it is `null` in the mapper when blank);
   - **Why here:** today the placeholder is rendered as a real location with a Google Maps text-search link ("Location not specified"). Without this change a curator's event with no place would stop carrying a pin and still show a map link, which breaks the epic's "the map link is hidden". The "0.i7c map-link gate" the epic AC names is not in this code (readiness correction, below); the hide goes in the event detail.
   - `LocationLink.tsx`, the GraphQL schema, the web query and `apps/web/src/features/events/mapper.ts` are **not** changed (Design Decision 1).
   - Tests in `EventDetailView.test.tsx`: the placeholder event-level text with a text-less schedule (no `<address>`, no link); the placeholder with a schedule that has its own text (the schedule line still renders, the event-level one does not); a normal event-level place (unchanged); blank (unchanged).

9. **Accessibility.** The suites under `packages/ui/src/a11y/` that render `EventDetailView` get one case with the placeholder location: axe reports zero violations, no location landmark or label is announced, and Tab has no stop for it. The existing `LocationLink` cases do not change. No new colour, token or control.

10. **Types stay locked.** `LocationResolution` already has `online` and `account_default` (added by 11.9 and typed, nothing wrote `account_default` until now). This story **verifies and keeps** that: it does not add the members again, and `LocationLadderStepName` stays exactly `'kw1' | 'kw2' | 'fb1' | 'fb2'` (the type-level lock test from 11.9 in `build-location-queries.test.ts` keeps passing and is not edited). The doc comment of `account_default` in `packages/shared-types/src/index.ts` is updated from "written by Story 11.19" to say what is written and when. There is **no migration** (`schedules.location_resolution` is a text column).

11. **Old rows are not rewritten.** No script, backfill or migration. Events already stored with an account default as pin or as event-level text keep it; active rows are Story 11.21 (never-attempted) and Story 11.16 (online). Scale (corrected 2026-11-29: the epic figures count active **pins** without location text, not accounts): 167 pins from confirmed organizer or venue accounts (kept), 203 from curator accounts and 59 from accounts with no type (no pin under the rule), production read-only 2026-11-27, approximate. Account counts, 2026-11-29: 20 confirmed organizer or venue and 21 confirmed curator.

11a. **Cards and calendar say it in the reader's language** (owner decision 2026-11-29, option B). Wherever a visitor surface would print the stored placeholder `LOCATION_NOT_SPECIFIED` as an event's location (the event card in the list and grid, the related-events compact card, the calendar views and their popover or day list), it shows a localized label instead: new i18n key in `en.json` ("Location not specified") and `id.json` ("Lokasi tidak disebutkan"); the locale-parity test stays green.
    - The label replaces the text **at display only**. The event data used by the correction dialog, edit forms, mutations and map search keeps the stored value, so a translated label is never saved as a location and never searched on a map.
    - The label is plain text: no link, no pin or map icon. Same slot and styles as `locationName` today; no new colour or token.
    - The placeholder is detected with `isUnfilledValue(value, [LOCATION_NOT_SPECIFIED])`, in one shared helper, not by comparing strings in each component.
    - The event detail stays as AC 8 says (the event-level location line is hidden).
    - Calendar export (ICS): the `LOCATION` property is omitted for the placeholder, because calendar apps treat that field as a searchable place.
    - Tests per surface changed, and cases in `packages/ui/src/a11y/` for the changed list or card surface.

12. **Docs stay true.** In the same change:
    - AD-14 in `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (the "Planned amendment" bullet, lines ~490-493): split the built part (`account_default` written for a confirmed organizer or venue deciding account, no pin for every other case, event-level text follows, one decision function, same rule on all three paths) into a new "Built, Story 11.19" bullet; the re-geocode-clears-the-pin and the city-check sentences stay planned (Stories 11.20 and 11.21). Its "not exposed on GraphQL" sentence is kept.
    - PRD `prd.md`: the FR139 line (~86) and the Section 4.3 note (~667-676): mark the 11.19 part as built and 11.21 as still planned; the sentence "describes today's behaviour (any account's default location is inherited…)" is rewritten to the new behaviour.
    - `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md` line ~718 ("No pin, no distance"): "account default not inherited, Story 11.19" is now built; check `EXPERIENCE.md` for any statement that a no-location event always shows the account's default and fix it.
    - `docs/infrastructure/*` does not change (no service, queue, Lambda, scraper, database, host or library is added or removed).

## Tasks / Subtasks

- [x] **Task 1: Domain decision function (AC: 1)**
  - [x] 1.1 Create `packages/domain/src/geolocation/should-inherit-account-default-location.ts` with the function and its structural input types, a doc comment that names owner answer Q8 and the sprint change proposal (CC-261124-vjh), C11, and says an unclassified account never inherits.
  - [x] 1.2 Export it from `packages/domain/src/geolocation/index.ts` (consumers import `@festgrid/domain/geolocation`).
  - [x] 1.3 Create the test file (node:test) with the full matrix: 3 types plus null/undefined × 2 statuses plus null/undefined, null and undefined account; add the enum-value lock against the database enums.
  - [x] 1.4 Confirm `pnpm --filter @festgrid/domain test` c8 coverage for the new file is 100%.
- [x] **Task 2: Deciding account lookup (AC: 2)**
  - [x] 2.1 Create `apps/backend/src/lib/ai-processor/resolve-deciding-account.ts` modelled on `apps/backend/src/lib/posts/resolve-post-publisher-opt-in.ts` (same `DbExecutor`, same fail-safe log style), plus its test file against the local test DB (the neighbour tests create profiles and associations with unique ids).
  - [x] 2.2 Cover the seven cases of AC 2.
- [x] **Task 3: Resolver change (AC: 3, 4, 5, 6, 7)**
  - [x] 3.1 `resolveAccountAndLocations`: add `postId?: string` to `ResolveLocationsOptions`; read `accountType` and `accountTypeStatus` in the profile query (the existing profile row stays the source of `sourceSocialMediaAccountId`, `defaultLocation` and the proximity bias); call `resolveDecidingAccount` only when `options.postId` is set; compute `inheritedDefaultLocation`.
  - [x] 3.2 Replace the final fallback block (`const address = source?.text ?? (defaultAddress …)`) as follows: when `source` is defined and the kill switch is off, run `resolveText(source.text, i)` exactly as today (nothing recorded); when `source` is undefined, inherit per AC 3 or do nothing per AC 4. Remove the now-unused `defaultAddress` variable.
  - [x] 3.3 Keep, untouched: the 11.9 online branch (before everything new), the ladder, `proximityFor`, `resolveSource`, failure bookkeeping, the `GeocodeSession`, the log-line format, the existing fields of the return value.
  - [x] 3.4 `build-extracted-event-message.ts`: pass `postId: context.postId` into the options; pass `inheritedDefaultLocation` (not `defaultLocation`) to the transform; keep returning `defaultLocation` (the backfill reads it).
  - [x] 3.5 Rename the transform context field to `inheritedDefaultLocation` in `transform-gemini-response-to-event-info.ts` and every caller and test (grep `defaultLocation` in `packages/domain/src/events` and in `apps/backend`); the behaviour of line ~58 does not otherwise change.
  - [x] 3.6 Update `resolve-account-and-locations.test.ts`: the test near line ~220 ("account default address looked up as before, no resolution") and the "Case B" test near line ~351 build profiles with a null account type; under the new rule they inherit nothing. Rewrite them to the new expectation and add a matrix by account kind and status (organizer confirmed: inherited, `account_default`, seam not called; organizer awaiting approval, curator, personal, null type: no entry, no resolution, seam not called for the default address; own text with each kind: ladder unchanged; online-only text with an organizer: `online`; default without coordinates: no inheritance; kill switch off with an organizer: inherited; a `PUBLISHER` for another account decides (organizer publisher with a curator `posts.account_id`: inherits the **publisher's** default; curator publisher with an organizer `posts.account_id`: no pin); no `postId` option: the `accountId` profile decides).
  - [x] 3.7 Tests through `buildExtractedEventMessage` (extend `build-extracted-event-message.test.ts` from 11.9), the transform and `buildEventInsertValues` (AC 6, 7); one assertion each in the re-extract Apply and stepped-path suites.
- [x] **Task 4: Event detail (AC: 8, 9)**
  - [x] 4.1 `EventDetailView.tsx`: gate the event-level branch with `isUnfilledValue(location, [LOCATION_NOT_SPECIFIED])` (a small file-local const above the JSX). Do not change the `schedule.location ? … : location ? …` shape for real text, and keep the `ml-7` / `scheduleAsHeader` layout.
  - [x] 4.2 Component tests (AC 8) and a11y cases (AC 9); run `pnpm run test:a11y`.
  - [x] 4.3 Implement AC 11a (localized label on cards, related events and calendar; ICS omits `LOCATION`). List every surface found, by grep for `locationName` and `location` readers, in the Dev Agent Record. Moderator pages are not visitor surfaces and are not changed.
- [x] **Task 5: Types and docs (AC: 10, 12)**
  - [x] 5.1 Update the `account_default` doc line in `packages/shared-types/src/index.ts`; confirm `LocationLadderStepName` is untouched and the 11.9 lock test passes.
  - [x] 5.2 Update AD-14, the PRD lines and `EVENT-CARD-DESIGN.md` / `EXPERIENCE.md` as AC 12 says. Do not edit `epics.md` AC wording.
- [x] **Task 6: Verify (AC: all)**
  - [x] 6.1 `pnpm --filter @festgrid/domain test`, `pnpm --filter @festgrid/backend test` for the touched files (seed the local test DB first with `pnpm --filter @festgrid/database seed`, as the 11.9 record notes), `pnpm --filter @festgrid/ui test`, `pnpm run test:a11y`, lint and type checks of `shared-types`, `domain`, `backend`, `ui` and `apps/web`.
  - [x] 6.2 Check that no Geoapify seam call happens for an inherited default and that `step=account_default` is logged once per inheriting schedule.
  - [x] 6.3 Grep `apps` and `packages` for any remaining reader of the old `defaultLocation` transform field and for other callers that build a schedule location from an account default; list the result in the Dev Agent Record.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3: already run epic-wide.** `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (`swept: true`, 2026-11-27, owner answers 2026-11-28) names no prerequisite story and no infrastructure gap for 11.19 (its findings G1-1 to G1-5 and G3-1, G3-2 name other stories). **Depends:** none new for 11.19; Story 0.55 (`0-55-add-one-active-event-selector-and-one-data-script-harness-for-backfills-and-sweeps`, backlog) is ordered **after** 11.19 and is a prerequisite of 11.7, 11.11, 11.12, 11.15, 11.16 and 11.21, not of this story. The sweep's "AC-2, 11.9 and 11.19" correction is carried into this story:
  - the event detail renders an **ungated** `LocationLink` (`packages/ui/src/core/LocationLink.tsx`; `EventDetailView.tsx` ~lines 576-596); the "0.i7c map-link gate" the epic AC names is not in this code (Story 0.i7c is `review`), so the map-link hide goes in `EventDetailView` (AC 8);
  - `online` and `account_default` on `LocationResolution` must not widen `LocationLadderStepName` (`build-location-queries.ts`): already done and locked by 11.9, kept here (AC 10).
- **Lightweight guard (no subagent call):** the scope is one pure function, one profile-field read plus one association lookup in an existing backend function, a context-field rename, and one conditional in a render branch. No new external service, queue, Lambda, data entity, column or infrastructure dependency; the sweep covered the geocoding path. The backend change **removes** a Geoapify call (the old default-address lookup). No fresh Gate 1 or Gate 3.
- **Gate 2 (UI complexity and reusability), run as a lightweight decision, no subagent** (the UI scope is below every trigger: no reusable component, no hook, no new state, variant, token, icon or visual pattern; the only change is that one existing conditional treats the stored placeholder like a blank). The relevant spec is already clear: `EVENT-CARD-DESIGN.md` "No pin, no distance" (the left slot falls through and the map link is hidden) and `EXPERIENCE.md` A-1, A-2, A-4, A-5. Verdict: **no split.** If the owner wants a subagent review of the UI part, it is a read-only addition at the gate.
- **The grid card and list need no change for the pin:** they show distance only, computed from `locationDetails`; with no coordinates the distance slot already falls through. The card's `locationName` text is handled by AC 11a.

- **Backlog row (for the orchestrator):** `backlog.yaml` was **not** edited in this run (the edit was denied). The proposal row `CC-261124-vjh` should list `11-19-inherit-the-account-default-location-only-for-organizer-and-venue-accounts-and-mark-it` under `stories:` (it lists only 11.9 today). `scripts/backlog-check.py` reports four check-15 failures (long notes on `BUG-261126-u6f`, `BUG-261127-3ur`, `FIND-126`, `IDEA-261121-tvh`); none involves this story and none is touched here.

### Design Decisions

Each below is a real fork. This run could not ask the owner (the invocation said to stop at the gate and the run is non-interactive), so the recommended option was taken and every one is listed in the Pre-Coding Approval Gate for explicit confirmation before coding starts.

- **Decision 1: how the map link is hidden.** Chosen: **(a) fix the cause on both ends with no API change.** The server stops writing a pin **and** stops copying the default address into the event-level text (AC 6), and the event detail stops rendering the stored `LOCATION_NOT_SPECIFIED` placeholder as a place (AC 8). Reason: the link is built from the text, never from coordinates (`LocationLink` is always a Google Maps text search), so hiding "the pin" alone would leave a link to the words "Location not specified". It follows 11.9's Decision 1 (the UI reads what it renders, not a stored resolution) and AD-14 ("internal, not exposed on GraphQL"). Rejected: **(b)** expose `locationResolution` on `Schedule` in GraphQL (new SDL field, AD-17 field-map entry, codegen, mapper change, an AD-14 amendment; 11.9 already rejected it, and it does not help old rows or text that exists); **(c)** hide the link whenever `locationDetails` is empty (too wide: it would hide the valid text link of every `none` or `skipped` schedule, and of every row written before keywords). Known consequence: old events whose text is a curator's default address (written before this story) keep their link until Story 11.21 handles active rows; that is the intended scope split.
- **Decision 2: use the stored default, do not geocode it again.** Chosen: the schedule takes the deciding account's stored `LocationDetails` as it is. Today the code re-geocodes the default's address text (one Geoapify call, cached by session), which can return a different place than the one the account owner confirmed. Reusing the stored value is exact, free and needs no seam call. Rejected: keeping the lookup (extra cost, risk of drift between the account's pin and the event's pin). Consequence: a default without coordinates is not inherited (AC 3).
- **Decision 3: the kill switch.** `KEYWORD_GEOCODING_ENABLED=false` restores "the plain single-address lookup, nothing recorded" for text that exists. Chosen: inheritance **still applies** with the switch off, and records `account_default`, because it is not a geocoding step and the switch exists to turn off the keyword ladder, not to bring back curator pins. This matches 11.9's Decision 2. Rejected: honouring "nothing recorded" (it would pin a curator's home city whenever the switch is off).
- **Decision 4: which default biases a text lookup, and which one is inherited.** Chosen: the **inherited** default is the **deciding account's** (publisher, else `posts.account_id`); the **bias** (`proximityFor`, `resolveText`'s `proximity`), the timezone tier 2 and the inference backfill keep using the default of the `posts.account_id` profile, exactly as today. Reason: the AC says the default "may still bias a text lookup as today"; changing the bias source would change ladder results for every schedule with text, outside this story. Rejected: switching all of them to the deciding account (wider behavioural change, needs replay evidence). Note for the owner: the timezone tier can still read a curator's default (a timezone is not a pin); the epic does not ask to change it.
- **Decision 5: `PUBLISHER_UNKNOWN` does not decide.** Chosen: only a verified `PUBLISHER` role decides; an unknown publisher falls back to `posts.account_id`. Same stance as `resolvePostPublisherOptIn` (an unverified publisher counts as not opted in). `persist-scraped-post` writes `posts.account_id = publisherProfileId ?? accountId`, so in most posts the two are the same profile and the lookup changes nothing; it matters when the publisher is resolved after the post was attributed to a scraping account.
- **Decision 6: no marker when nothing is inherited.** Chosen: a no-pin schedule keeps `location_resolution = null`, not a new value. A new member would widen the union beyond what the epic names. Consequence for Story 11.21: a null resolution on a schedule that has no text is **not** "never attempted"; 11.21 must apply `shouldInheritAccountDefaultLocation` itself and must not geocode an account default for it.
- **Decision 7: the decision function is a pure domain function; the association lookup stays in the backend.** The rule is reused by 11.21; the lookup needs the database.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch. `schedules.location_resolution` is a nullable `text` column, and `LocationResolution` already lists `account_default` (added in 11.9). `social_media_account_profiles.account_type` and `account_type_status` are Postgres enums (`ORGANIZER_VENUE_EVENT | PERSONAL | CURATOR_GUIDE`, `CONFIRMED | AWAITING_APPROVAL`); both columns are nullable, hence the null cases in AC 1.
- **Impacted fields/contracts:** the return value of `resolveAccountAndLocations` (new optional `inheritedDefaultLocation`), `ResolveLocationsOptions` (new optional `postId`), the context argument of `transformGeminiResponseToEventInfo` (`defaultLocation` renamed `inheritedDefaultLocation`), the doc comment of `LocationResolution.account_default`. `Schedule` on GraphQL has no `locationResolution` field and gets none.
- **Required DB migration changes:** none. No drizzle-kit migration, no data migration, no backfill (old rows: AC 11).
- **Required TypeScript type changes:** the structural input type of the decision function; the renamed context field; the new optional return field and option.
- **Backward compatibility and rollout notes:** additive for old rows, which are read unchanged. New curator, personal, unclassified and not-yet-confirmed posts without location text stop getting a pin and an event-level text, which is the intent. No flag. A `posts.account_id` profile that is deleted still throws "not found", as today. No ordering constraint with 11.20 or 11.21; 11.21 reuses the decision function.
- **Verification checks:** the 100% matrix test of the pure function; the resolver matrix; the end-to-end tests of AC 7 (resolver → message → insert values); `tsc` on every package that imports the renamed field; the unchanged GraphQL schema (codegen produces no diff); no migration file.

### Current code state, what changes, and what must be preserved

- `apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts`
  - *Today:* reads `accountId` and `defaultLocation` of the `posts.account_id` profile; per schedule picks `source` (own text, else event-level text); an online-only source is `online` (11.9); otherwise the keyword ladder when the kill switch is on; otherwise (no text, or the switch off) the plain single-address lookup of `source.text` or **of the account default's address text for any account**, recording nothing.
  - *Changes:* reads `accountType` and `accountTypeStatus`; optional deciding-account lookup; the no-text case inherits the stored default or does nothing (AC 3, 4); the default-address lookup is removed; returns `inheritedDefaultLocation`.
  - *Preserve:* the 11.9 online branch and its position, the ladder, `proximityFor`, `resolveText`'s proximity from the profile default, failure bookkeeping, the shared `GeocodeSession`, the `[resolveLocations]` log format, `sourceSocialMediaAccountId`, `defaultLocation`, `resolvedScheduleLocations`, `resolvedScheduleResolutions`.
- `apps/backend/src/lib/ai-processor/build-extracted-event-message.ts`: passes `postId` in; passes `inheritedDefaultLocation` to the transform; still returns `defaultLocation` for `processAiJob`'s backfill. Reached by `processAiJob`, `apply-post-reextraction.ts` and `process-extraction-step.ts`; there is no other caller of `resolveAccountAndLocations`.
- `packages/domain/src/events/transform-gemini-response-to-event-info.ts` (~line 58): the event-level text copy; the only reader of the context's default. `eventKeywords` are attached only next to the model's own location text (unchanged).
- `packages/domain/src/events/build-event-insert-values.ts`: `location: message.location ?? LOCATION_NOT_SPECIFIED`; `locationResolution: s.locationResolution ?? null`. Unchanged; the placeholder is what AC 8 teaches the UI to ignore.
- `apps/backend/src/lib/ai-processor/process-ai-job.ts` step 8.5 (`if (!defaultLocation)` triggers the inference backfill) and `resolve-schedule-timezones.ts` tier 2 (`defaultLocation?.timezone`): unchanged (Decision 4).
- `apps/web/src/features/events/mapper.ts`: `location: event.location || ''` and `s.location?.trim() ? … : null`; unchanged. `LocationLink.tsx`: unchanged (always a text search, returns null for a blank name).
- `packages/ui/src/features/events/EventDetailView.tsx`: the file-local `LocationLine` (11.9) and the two `<address>` branches; only the event-level branch's condition changes.
- `packages/database/schema.ts`: `socialMediaAccountProfiles` (~169-205) and `postAccountAssociations` (~463-480; at most one `PUBLISHER`/`PUBLISHER_UNKNOWN` row per post, partial unique index). Unchanged.

### Project Structure Notes

- Reusable logic in `packages/domain` (the decision function; domain stays free of DB, React and Node-only code). The association lookup is backend-only. No new UI component: the UI change is one condition (Gate 2).
- **State and loaders:** none. No client state, loader, query or store.
- **i18n keys:** one new key for the AC 11a label, in `en.json` and `id.json`; `locationLabel` is reused as today. The locale-parity test must stay green.
- **PostHog / analytics:** none.
- **Boundaries:** no GraphQL resolver, SDL, field-map or codegen change; no Lambda, queue, IaC or `docs/infrastructure` change; no Gemini call, so AD-32 `callVendor` is not touched; the Geoapify adapter is called **less**.
- **Cloud slice rule (slice C1):** the work needs only the repository and the local Postgres. No production database, AWS or writer credential; never print environment values. No real post caption, account name or place name in any file: tests use invented strings and generated ids only. Stage named files only; do not merge; do not open a pull request (PR #275 is the slice PR).
- **Testing conventions:** `packages/domain` and `apps/backend` use `node:test` with `node:assert` (backend against the local test DB, with the `setResolveLocationSeam` seam); `packages/ui` and `apps/web` use Vitest and Testing Library; `packages/domain` is held to 100% coverage with c8.

### Out of scope neighbours (so the dev does not drift)

- Re-geocoding or clearing the pins of active schedules already stored, and the re-geocode that finds nothing clearing a pin: Story 11.21 (needs Story 0.55). Clearing active online pins: Story 11.16.
- The wrong-city investigation and any city check: Story 11.20.
- Moderator pages that print an event's location text (not visitor surfaces; AC 11a covers the visitor ones).
- The enrichment and merge copy of coordinates and resolution (`set-event-primary-post.ts`, `merge-events.ts`).
- `SubscribedAccountCard`'s `LocationLink` (an account's own default location, not an event location).
- Exposing `locationResolution` on GraphQL (Decision 1); changing the proximity-bias or timezone source (Decision 4); a new marker value for "no pin" (Decision 6).
- Changing how account type is classified or confirmed (Section 3.16).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` — Epic 11, Story 11.19 (and 11.9, 11.16, 11.20, 11.21 for neighbours)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` — "AC corrections… AC-2, 11.9 and 11.19"; New prerequisite Story 0.55 (after 11.19); Gate 1 and Gate 3 (no 11.19 finding)]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` — C11 (account default only for organizer or venue), owner answers Q8 (deciding account) and Q9 (old rows)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` — AD-14 and its "Planned amendment, CC-261124-vjh"; AD-40 re-extraction Apply; AD-32 (not touched)]
- [Source: `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` — FR139 (~line 86), Section 4.3 note (~667-676), Section 3.16 account classification]
- [Source: `_bmad-output/project-context.md` — "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)"; Accessibility rules; testing conventions]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` — Slice C1, branch `claude/slice-c1`]
- [Source: `_bmad-output/implementation-artifacts/11-9-skip-geocoding-for-online-only-locations.md` — done; Decisions 1 and 2; the types and the ladder lock]
- [Source: `apps/backend/src/lib/posts/resolve-post-publisher-opt-in.ts` and `is-organizer-authored-post.ts` — the PUBLISHER lookup precedent]
- [Source: `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md` — "No pin, no distance"; `EXPERIENCE.md` — Accessibility Floor A-1, A-2, A-4, A-5]
- [Source: `_bmad-output/planning-artifacts/story-content-structure.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (read; "Planned changes in flight: Epic 11 and Epic 12" block applied)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine (`festgrid-architecture-spine.md`, AD-14, AD-32, AD-40)
- [x] Infrastructure docs: checked, no update needed (`docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` change only when a service, queue, Lambda, scraper, database, host or major library changes; none does)
- [x] PRD (`prd.md`, FR139)

## Implementation Plan (Rule-Compliant)

- **File Change Plan**
  - `packages/domain/src/geolocation/should-inherit-account-default-location.ts` (new) + `.test.ts` (new); `packages/domain/src/geolocation/index.ts`.
  - `apps/backend/src/lib/ai-processor/resolve-deciding-account.ts` (new) + `.test.ts` (new).
  - `apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts` + `resolve-account-and-locations.test.ts`.
  - `apps/backend/src/lib/ai-processor/build-extracted-event-message.ts` + `build-extracted-event-message.test.ts`.
  - `packages/domain/src/events/transform-gemini-response-to-event-info.ts` (+ its test, and the `build-event-insert-values` test).
  - The re-extract Apply and stepped-path suites: one assertion each (`apply-post-reextraction.test.ts`, the `process-extraction-step` test).
  - `packages/ui/src/features/events/EventDetailView.tsx` (+ `EventDetailView.test.tsx`); `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`.
  - `packages/shared-types/src/index.ts`: doc comment only.
  - Docs: `festgrid-architecture-spine.md` (AD-14), `prd.md` (FR139, Section 4.3), `EVENT-CARD-DESIGN.md`, `EXPERIENCE.md` if it states the old behaviour.
  - **Not touched:** any `.graphql`, `resolvers.ts`, `LocationLink.tsx`, `SubscribedAccountCard.tsx`, `build-location-queries.ts`, migrations, `docs/infrastructure/*`, IaC. (`mapper.ts` and locale files may change for AC 11a only, without altering the data that edit flows read.)
- **Rule Mapping**
  - Reusable logic in `packages/domain`, 100% unit tested → AC 1; project-context testing rules.
  - One decision point for all three write paths → AD-40; AC 7.
  - Resolution stays internal, not exposed on GraphQL → AD-14; Decision 1.
  - Ladder not widened → readiness AC-2 correction; AC 10.
  - Fail-safe lookup, one log line, no secret printed → backend conventions; AC 2.
  - No Gemini call (AD-32 untouched); fewer Geoapify calls.
  - Accessibility → project-context Accessibility rules, EXPERIENCE.md A-1, A-2, A-5; AC 8, 9.
  - Planning isolation: this story file is the only planning output; the code lands in the dev-story step.
- **Verification Plan**
  - Unit: `pnpm --filter @festgrid/domain test` (100% for the function), `pnpm --filter @festgrid/backend test` (resolver, deciding account, message, insert values), `pnpm --filter @festgrid/ui test`, `pnpm run test:a11y`.
  - Static: `tsc` and lint for `shared-types`, `domain`, `backend`, `ui` and `apps/web`; GraphQL codegen shows no diff.
  - Runtime evidence: in the resolver test, the geocoder seam call count is 0 for an inherited default, the session's spend count is 0, and `step=account_default` is logged once per inheriting schedule.
  - Manual (optional, local): seed a curator-account post without a place and an organizer-account post without a place; the first event detail shows no location and no link, the second shows the account's place with a link.

## Pre-Coding Approval Gate

- [x] Scope confirmation (the twelve ACs and AC 11a; 11.16, 11.20 and 11.21 stay out; Story 0.55 comes after this story and is not needed)
- [x] Architecture and boundary confirmation (pure domain function, backend lookup and resolver change, one UI condition; no GraphQL, migration or infra change)
- [x] Testing plan confirmation (Tasks 1.3, 2.2, 3.6, 3.7, 4.2)
- [x] Design Decision 1 confirmed (hide the link by stopping the event-level default text on the server and ignoring the placeholder in the event detail; no GraphQL exposure), Decision 2 (use the stored default, no re-geocode), Decision 3 (inheritance also with the kill switch off), Decision 4 (bias, timezone and backfill keep the `posts.account_id` default), Decision 5 (`PUBLISHER_UNKNOWN` does not decide), Decision 6 (no new marker; 11.21 applies the function), Decision 7
- [x] Explicit human approval state: **APPROVED 2026-11-29**.
  - How: the owner delegated gate answers for slice C1 to the supervising local Claude Code session, typing the delegation in the cloud session (`session_017B8j2afZ11VACLSEQAe8AH`) and in the local session, and asked to be consulted only on new decisions.
  - Decided by the local session: Design Decisions 1 to 7 as written. Checked against the owner-approved proposal (C11, owner answers Q8 and Q9) and production read-only data of 2026-11-29: no `PUBLISHER` row of the last 30 days differs from the posting account, so Decisions 4 and 5 change nothing today; 19 of 20 confirmed organizer or venue accounts have a default with coordinates, all Indonesian but one (a wrong default abroad, a data fix outside this story), so Decision 2 holds.
  - Asked to the owner, because it was new: what cards show when an event has no location (about 285 of 2,757 events of the last 30 days would be affected). Answer: option B, a bilingual label (AC 11a).
  - The ICS detail of AC 11a is the local session's reading of that answer. The owner can overrule any point at pull request review.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gate 1 and 3: epic-11 sweep, no 11.19 prerequisite; Gate 2: lightweight decision, no split)

## Testing Requirements

- [x] Unit tests: the decision function (100% coverage, full matrix), the deciding-account lookup, the resolver matrix, the transform and insert values.
- [x] Integration tests: `resolveAccountAndLocations` and `resolveDecidingAccount` against the local test database with the geocoder seam; `buildExtractedEventMessage`; the re-extract Apply and stepped-path assertions.
- [x] Component tests: `EventDetailView` with the placeholder, blank, real text and schedule-over-event cases.
- [x] Accessibility tests: axe, keyboard and screen reader cases (`pnpm run test:a11y`).
- [x] E2E tests: none required (no new route, control or popup).

## Deliverables Checklist

- [x] `shouldInheritAccountDefaultLocation` exported from `@festgrid/domain/geolocation`, 100% covered
- [x] `resolveDecidingAccount` (publisher, else `posts.account_id`; fail safe)
- [x] Organizer or venue (confirmed) schedules without text take the stored default and are marked `account_default`; every other account gets no pin and no mark; the default-address lookup is gone
- [x] Event-level default text follows the same rule (`inheritedDefaultLocation`)
- [x] Event detail hides the placeholder location and its map link
- [x] The three write paths covered by tests; ladder unchanged for text that exists; `online` still wins
- [x] `LocationLadderStepName` still four steps (11.9 lock passing)
- [x] AD-14, PRD FR139, `EVENT-CARD-DESIGN.md` (and `EXPERIENCE.md` if needed) updated
- [x] Dev Agent Record filled in (Task 4.3 finding, Task 6.3 grep result)

## Out of Scope

- Rewriting, re-geocoding or clearing any stored row (Stories 11.16, 11.21; Story 0.55 harness comes after this story).
- The wrong-city investigation and city check (Story 11.20).
- Placeholder text on the grid card or related-events cards, unless the owner approves the one-line fix at the gate.
- Exposing `locationResolution` on GraphQL; any `LocationLink` prop; any change to `SubscribedAccountCard`.
- Changing the bias source, the timezone tier or the inference backfill.
- Any database migration, backfill or production data change; any change to how accounts are classified.

## Definition of Done

- [x] All acceptance criteria satisfied
- [x] Required tests passing (domain, backend, ui, a11y)
- [x] Lint and type checks passing for touched packages (`shared-types`, `domain`, `backend`, `ui`, `apps/web`)
- [x] Accessibility: the placeholder case is in the three suites under `packages/ui/src/a11y/` (`pnpm run test:a11y`); no new control; project-context "Accessibility" rules hold
- [x] No GraphQL schema or codegen diff; no migration file
- [x] Docs of AC 12 updated in the same change
- [x] Committed on `claude/slice-c1` (never on master), with the sprint status moved by the workflow tools

## Completion Status

- [x] Implemented; status review (2026-11-29)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation)

### Debug Log References

- Backend `pnpm test`: all 11.19 suites pass; four pre-existing, unrelated failures in `src/lambdas/scraper.test.ts` ("Invalid time value" from a date-dependent fixture, a file this story does not touch).
- `pnpm build`: `web#build` fails only on `next/font` fetching Google Fonts (`SELF_SIGNED_CERT_IN_CHAIN`, sandbox proxy); shared-types, domain, database, backend (after fixing `import.meta` in the guard test), ui build. `apps/web` tsc shows only errors in untouched test files.

### Implementation Plan

- Domain `shouldInheritAccountDefaultLocation` (CONFIRMED + ORGANIZER_VENUE_EVENT only), enum lock test in the backend (domain cannot import the database).
- `resolveDecidingAccount` (PUBLISHER, else `posts.account_id`; fail-safe null). `resolveAccountAndLocations` takes `postId`, returns `inheritedDefaultLocation`; the default-address lookup is removed; `defaultLocation` is kept for bias, timezone tier and backfill. `buildExtractedEventMessage` is the single decision point for the three write paths.
- UI: event detail ignores the placeholder (AC 8). AC 11a: `LocationNotSpecifiedLabelProvider` / `useLocationDisplayText` in `packages/ui` (English default), mounted once in the web locale layout via a client provider reading `EventCard.locationNotSpecified` (en/id). ICS omits `LOCATION` for the placeholder.

### Completion Notes List

- All 12 ACs and AC 11a implemented. No GraphQL, codegen or migration change.
- **Deviation (AC 7, stepped path):** the stepped path (`process-extraction-step.ts`) has no test suite and a harness is too heavy, so `inheritance-decision-point.test.ts` is a source-level guard: only the builder calls `resolveAccountAndLocations`, the builder passes `postId` and `inheritedDefaultLocation`, and the three write paths call the builder with `postId`. processAiJob and Apply are covered end to end.
- **Task 4.3 surfaces (AC 11a):** changed `EventCard.tsx` (masonry location), `EventCardCompact.tsx`, `EventCardCalendarGridItem.tsx` (both compositions); these are the leaf renderers used by `EventListView`, `WeeklyCalendarView` and the related-events lists, whose data sources (`EventListView.tsx`, `useWeeklyCalendarController.ts` `mapCalendarSchedules`, `EventDetailWrapper.tsx`) pass the stored text unchanged. `buildIcsCalendar.ts` omits `LOCATION`. Moderator pages unchanged.
- **Task 6.3 grep:** remaining readers of the transform context are `build-extracted-event-message.ts` (passes `inheritedDefaultLocation`), `build-reextraction-preview.ts` and `scripts/poc-ingestion-preview.ts` (neither passes a default, so they never inherit; unchanged). `defaultLocation` is still read for the bias/timezone/backfill in `process-ai-job.ts`, `apply-default-location-change.ts`, `backfill-account-profile-and-infer-location.ts` and `merge-account-profiles.ts` (account profile management, not schedule building). No other code builds a schedule location from an account default.
- **Verification Plan:** domain tests 100% (c8 all files 100); backend 11.19 suites green (resolver 63, deciding account 9, builder, Apply 19, guard 3); ui 1822 and web 1082 pass; `test:a11y` passes (ui + web); `pnpm lint` passes. The resolver tests assert the geocoder seam is not called for an inherited default and that `step=account_default` is logged. Manual local check not done.
- Backlog row note (CC-261124-vjh should list story 11.19) left for the orchestrator.

### File List

- packages/domain: `src/geolocation/should-inherit-account-default-location.ts` (+test), `src/geolocation/index.ts`, `src/events/transform-gemini-response-to-event-info.ts` (+test), `src/events/build-event-insert-values.test.ts`
- packages/shared-types: `src/index.ts`
- apps/backend: `src/lib/ai-processor/resolve-deciding-account.ts` (+test), `resolve-account-and-locations.ts` (+test), `build-extracted-event-message.ts` (+test), `inheritance-decision-point.test.ts`, `should-inherit-account-default-location.lock.test.ts`, `src/lib/extraction/apply-post-reextraction.test.ts`
- packages/ui: `src/features/events/EventDetailView.tsx` (+test), `EventCard.tsx`, `EventCardCompact.tsx`, `EventCardCalendarGridItem.tsx`, `LocationNotSpecifiedLabel.tsx` (+test), `index.ts`, `src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- apps/web: `src/components/providers/location-not-specified-provider.tsx`, `src/app/[locale]/layout.tsx`, `src/lib/calendar/buildIcsCalendar.ts` (+test), `locales/en.json`, `locales/id.json`
- docs: `festgrid-architecture-spine.md` (AD-14), `prd.md` (FR139, Section 4.3), `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md`

### Change Log

- 2026-11-29: Story created (ready-for-dev) by `bmad-create-story` in the cloud slice session. Pre-Coding Approval Gate pending; nothing implemented.
- 2026-11-29: Gate approved by the supervising local session under the owner's delegation; AC 11a added (owner decision, option B); the scale figures in AC 11 corrected.
- 2026-11-29: Implemented by `bmad-dev-story`; status review.

## Senior Developer Review (AI), 2026-11-29

Scope: commit be77272 against 3df38c6, reviewed against AC 1-12, AC 11a and the approved Design Decisions 1-7. Review only; no application code or test changed. Backend suites for 11.19 re-run locally: 101 tests, 101 pass (deciding account, resolver, builder, decision-point guard, enum lock, re-extract Apply). The known `trigger-brightdata-for-target` failure is outside this story and untouched.

**Verdict: approve with minor follow-ups. No blocking finding. No owner decision is required.**

Checked and found correct: the decision function (CONFIRMED + ORGANIZER_VENUE_EVENT only); the resolver keeps the 11.9 online branch first, removes the default-address geocode, inherits the stored default with no seam call, no budget and the same `[resolveLocations] schedule=<i> step=account_default` log, and works with the kill switch off; a default without coordinates is not inherited; the bias, timezone tier and backfill still read the `posts.account_id` default (Decision 4); the transform field rename is complete (preview and the PoC script pass no default); the placeholder is hidden on the detail view and shown as a localized label on the cards and calendar surfaces through one shared helper; ICS omits `LOCATION`; docs updated; no migration, no GraphQL change.

Findings (all minor):

1. **AC 7, stepped path has no behavioural test (accepted deviation).** `inheritance-decision-point.test.ts` is a source-regex guard (e.g. `[^}]*` matching on call text) and is brittle against reformatting. It does prove wiring, and the single decision point is real. Recommend: keep, and add a behavioural test when Story 0.55's harness lands.
2. **AD-14 "Built" bullet misstates the fail-safe.** It says "a failed lookup means no inheritance". The code and AC 2 fall back to the `posts.account_id` profile, which can still inherit if that profile is a confirmed organizer. Fix the sentence (doc only).
3. **Extra query.** `resolveDecidingAccount` re-reads the `posts.account_id` profile that `resolveAccountAndLocations` already loaded. Harmless; could skip the second read by returning null when no publisher row exists. Optional.
4. **Event-level text for organizers with all-own-text schedules.** The organizer's default address is still copied into the event-level `location` even when every schedule has its own text. Unchanged from before and matches AC 6; noted for Story 11.21.
5. **Provider coverage.** The label provider is mounted in the `[locale]` layout only; the English default covers any surface rendered outside it (for example embeds). Not a defect; worth a glance when widgets are touched.

Owner decisions needed: none.

**Follow-up applied after the review (2026-11-29):** finding 2 fixed (the AD-14 "Built" bullet now says a failed publisher lookup falls back to the `posts.account_id` profile). Findings 1, 3, 4 and 5 are optional follow-ups, none blocking.
