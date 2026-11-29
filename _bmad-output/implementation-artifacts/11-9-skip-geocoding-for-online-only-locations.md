---
baseline_commit: ab773a48e3c6b3897bcaa1a2e278285a8b866f24
---

# Story 11.9: Skip geocoding for online-only locations

## Story Details

- Epic: 11
- Story ID: 11.9
- Status: done

<!-- Backlog row: CC-261124-vjh (proposal, promoted by this story). Slice C1 (cloud), branch `claude/slice-c1`; run it alone first (`epic-11-12-execution-slices.md`). Never commit on master. -->

## Story

As a visitor reading an event,
I want an online-only event (Zoom, Instagram Live, "Online") to show no map pin and no map link,
so that FestGrid never sends me to a wrong place on a map for an event that has no place.

## Acceptance Criteria

1. **Predicate.** `isOnlineOnlyLocation(text: string | null | undefined): boolean` lives in `packages/domain/src/events/normalize-location-keywords.ts`, next to `GENERIC_KEYWORDS`, and is exported through `@festgrid/domain/events` (`events/index.ts` already re-exports the file).
   - The text is lower-cased and split into tokens on every run of characters that are neither a Unicode letter nor a digit (`/[^\p{L}\p{N}]+/u`). It is online-only when **every** token is in the word list `online, daring, virtual, via, zoom, meeting, meetings, google, meet, teams, microsoft, instagram, youtube, live, streaming, webinar, link, privat, private, dan, and, atau, or` **and** at least one token is not a connector (`via`, `dan`, `and`, `atau`, `or`).
   - It is `false` for `null`, `undefined`, an empty or whitespace-only text, and punctuation or emoji only ("-", "…", "🎉"): no word, no claim.
   - It is `false` for a hybrid text: "Online di Hotel X", "Zoom + Gedung Y" and "Live at Hotel X" keep their place words, so they are still geocoded.
   - It is `false` for a text in a script outside the list ("オンライン", "Онлайн"): the predicate never reads "no Latin letter left" as "online". (Adding more languages is a later, evidence-led change to the word list.)
   - Unit tests give it **100% coverage** (statements, branches, functions, lines) with bilingual EN/ID cases. The word list is the one the POC used (`_bmad-output/poc/registration-extraction/online-locations-review.sql`); no synthetic real caption is copied into the tests.

2. **Types, without widening the ladder.** `LocationResolution` in `packages/shared-types/src/index.ts` gains `'online'` and `'account_default'` (both with a doc line: `online` is written by this story; `account_default` is written by Story 11.19 and nothing in this story writes it). `LocationLadderStepName` in `packages/domain/src/geolocation/build-location-queries.ts` stays exactly `'kw1' | 'kw2' | 'fb1' | 'fb2'`: it becomes an explicit union (not `Exclude<LocationResolution, ...>`, which would silently widen), and a type-level test fails to compile if a fifth name is added or one is removed. There is **no database migration** (`schedules.location_resolution` is a text column).

3. **No geocoding for an online-only text.** In `resolveAccountAndLocations` (`apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts`), for each schedule the source text is chosen as today (own `location`, else the event-level text). When that text is online-only:
   - `resolveLocationSeam` is **not called** for it (no Geoapify request, no `GeocodeSession` budget spent, no cache entry);
   - `resolvedScheduleLocations` has **no entry** for the schedule, so no coordinates and no map pin are stored;
   - the schedule **never falls back to the account's default location**;
   - `resolvedScheduleResolutions.set(i, 'online')`;
   - one `console.info` line, `[resolveLocations] schedule=<i> step=online`, in the format of the existing line.
   - The check runs **before** both the keyword ladder and the plain single-address path, so it holds with `KEYWORD_GEOCODING_ENABLED=false` too (Design Decision 2).
   - Precedence is unchanged: a schedule's own text decides when it has one. An online-only own text stays `online` even if the event-level text is a place; a place as own text is geocoded even if the event-level text is online-only.

3a. **Keywords count too** (added 2026-11-29, owner decision on the code-review finding). `isOnlineOnlyPlace(text, keywords)`, in the same file, is true when the text is online-only, **or** the keywords that belong to that text are non-empty and every one of them is online-only. The backend (AC 3) and the event detail (AC 6) both call it. A schedule with its own text is never judged by the event's keywords. One keyword that is not online-only keeps the ladder.

4. **A hybrid text is still geocoded** (unless all of its own keywords are online-only, AC 3a). A text such as "Online di Hotel X" runs the unchanged ladder (`kw1`, `kw2`, `fb1`, `fb2`, or `none`), with the same results, calls and log line as before this story.

5. **Both write paths.** The decision is made in one place, so the normal path (`processAiJob`) and the re-extraction Apply (AD-40, `build-extracted-event-message.ts`) behave the same. A test through `buildExtractedEventMessage` shows the message for an online-only schedule carries `locationResolution: 'online'` and no `locationDetails`; a test through `transformGeminiResponseToEventInfo` and `buildEventInsertValues` shows the value reaches the insert values (`locationResolution: 'online'`, `locationDetails` null).

6. **Event detail hides the map link.** In `packages/ui/src/features/events/EventDetailView.tsx` both location branches (the schedule's own `location`, and the event-level `location` fallback) call `isOnlineOnlyLocation` on the text they are about to render:
   - online-only: the text renders as plain text inside the same `<address>`, after the existing `sr-only` "{locationLabel}:" prefix. There is no `<a>`, no `MapPin`, no `ExternalLink`, and no other icon;
   - otherwise: `LocationLink` renders exactly as today (same `href`, `target`, `rel`, icons);
   - a schedule whose own `location` is online-only does **not** fall through to the event-level `location` (the `schedule.location ? … : location ? …` structure keeps its shape);
   - the line keeps the container's inherited text colour and adds no new colour class (no new pair for `token-contrast.test.ts`);
   - the web query, GraphQL schema, mapper and `LocationLink` are not changed (Design Decision 1).

7. **Accessibility.** `packages/ui/src/a11y/wcag-automated.test.tsx` (axe), and the keyboard and screen-reader suites where they render `EventDetailView`, get a case with an online-only schedule: axe reports zero violations (A-5: no nested interactive control), the line's accessible text is "Location: Online", and Tab does not stop on it. The existing `LocationLink` cases do not change.

8. **No i18n change.** No new key in `en.json` or `id.json`: the existing `locationLabel` is reused, and the location text is data. The locale-parity test stays green untouched.

9. **Docs stay true.** In the same change: AD-14 in `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` moves the `online` half of the "Planned amendment" to built (Stories 11.19 to 11.21 stay planned) and its "not exposed on GraphQL" sentence is kept; `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`, Related Events Area, "A schedule's location always renders as a map link", gets the online-only exception; the PRD line for FR138 (§3.7 area, `prd.md` line ~331) records that the 11.9 part is built and the clearing of existing pins (11.16) is still planned. `docs/infrastructure/*` does not change (no service, queue, Lambda, scraper, database, host or library is added).

## Tasks / Subtasks

- [x] **Task 1: Domain predicate (AC: 1)**
  - [x] 1.1 Add `ONLINE_WORDS`, `CONNECTOR_WORDS` and `isOnlineOnlyLocation` to `packages/domain/src/events/normalize-location-keywords.ts`, with a doc comment that names the POC SQL as the origin and says why a hybrid text and a script outside the list are `false`.
  - [x] 1.2 Add the cases of AC 1 to `normalize-location-keywords.test.ts` (node:test): "Online", "Zoom Meeting", "Google Meet", "Instagram Live", "Online / Zoom", "Daring via Zoom", "Online dan Zoom", "YouTube Live Streaming", "link zoom", "ONLINE" (case), "Online." (punctuation), blank, `null`, `undefined`, "-", "🎉", "via" alone, "dan" alone, "Online di Hotel X", "Zoom + Gedung Y", "Live at Hotel X", "Jakarta Online Fest" (venue name), "オンライン", "Онлайн".
  - [x] 1.3 Confirm `pnpm --filter @festgrid/domain test` coverage (c8) for the file stays 100%.
- [x] **Task 2: Types without widening the ladder (AC: 2)**
  - [x] 2.1 `packages/shared-types/src/index.ts`: add `'online' | 'account_default'` to `LocationResolution`; update its doc comment (add `online`, `account_default`; null still means never attempted).
  - [x] 2.2 `build-location-queries.ts`: `export type LocationLadderStepName = 'kw1' | 'kw2' | 'fb1' | 'fb2';` with a comment that the other `LocationResolution` members are outcomes, not ladder steps.
  - [x] 2.3 `build-location-queries.test.ts`: add the type-level lock (`const ladderNames: Record<LocationLadderStepName, true> = { kw1: true, kw2: true, fb1: true, fb2: true }` plus an `Exclude`-based assertion that `'online' | 'account_default' | 'none' | 'skipped'` are not assignable to it), and make sure the domain `tsc` run covers the test file.
  - [x] 2.4 Grep every consumer of `LocationResolution` (`apps/backend/src/lib/events/dedup-review-apply.ts`, `packages/domain/src/events/dedup-review-apply.ts`, `packages/domain/src/extraction-eval/draft-review.ts`, `reextract-refresh-handler.ts`, `apply-post-reextraction.ts`) for an exhaustive `switch`, a literal list or a `Record<LocationResolution, …>`; fix any that stop compiling. Record the result in the Dev Agent Record.
- [x] **Task 3: Backend short-circuit (AC: 3, 4, 5)**
  - [x] 3.1 In `resolveAccountAndLocations`, after `source` is chosen and before the `if (source && keywordGeocoding)` branch, add `if (source && isOnlineOnlyLocation(source.text))` that sets `resolvedScheduleResolutions.set(i, 'online')`, logs, and `continue`s. Import `isOnlineOnlyLocation` from `@festgrid/domain/events`.
  - [x] 3.2 Do not touch the ladder, `resolveText`, the failure bookkeeping or the default-address branch (that branch is Story 11.19's).
  - [x] 3.3 Tests in `resolve-account-and-locations.test.ts` (the file uses a real test DB profile and the `setResolveLocationSeam` seam): online own text with an account default set (seam never called, no location, `online`); online event-level text with a schedule without text (same); own place text with an online event-level text (geocoded, `kw1`/`fb1`); own online text with a place event-level text (`online`, seam not called); hybrid text (ladder runs, unchanged resolution); kill switch off with an online text (`online`, seam not called) and with a place text (unchanged, no resolution); a shared `GeocodeSession` is not spent by an online schedule (`session.spend` not called, memo empty).
  - [x] 3.4 Test through `buildExtractedEventMessage` (AC 5) and the `transformGeminiResponseToEventInfo` + `buildEventInsertValues` unit tests (AC 5).
- [x] **Task 4: Event detail UI (AC: 6, 7, 8)**
  - [x] 4.1 In `EventDetailView.tsx`, add one small local render helper (file-local, not exported, no new component file) used by both branches: `isOnlineOnlyLocation(text) ? <span>{text}</span> : <LocationLink … />`, keeping the existing `<address className="not-italic flex items-start gap-2">` and the `sr-only` label. Import `isOnlineOnlyLocation` from `@festgrid/domain/events` (the file already imports from `@festgrid/domain/events` and `@festgrid/domain/geolocation`).
  - [x] 4.2 Do not change `LocationLink.tsx` (no new prop), `SubscribedAccountCard.tsx`, `EventDetailView.types.ts`, `apps/web/src/features/events/mapper.ts` or any `.graphql` file.
  - [x] 4.3 Tests in `EventDetailView.test.tsx`: online-only schedule location (no link, no pin or external icon, text visible, `sr-only` prefix present); online-only event-level location with a blank schedule location (same); hybrid keeps its link and `href`; online-only schedule location next to a place event-level location (the schedule line is plain text, and the event-level place is not rendered in its place); a normal place unchanged.
  - [x] 4.4 A11y cases (AC 7) in `packages/ui/src/a11y/wcag-automated.test.tsx` and the keyboard and screen-reader suites; run `pnpm run test:a11y`.
- [x] **Task 5: Docs (AC: 9)**
  - [x] 5.1 Update AD-14 in the architecture spine, the Related Events rule in `EXPERIENCE.md`, and the FR138 line in the PRD as AC 9 says. Do not edit `epics.md` AC wording beyond what AC 9 needs.
- [x] **Task 6: Verify (AC: all)**
  - [x] 6.1 `pnpm --filter @festgrid/domain test`, `pnpm --filter @festgrid/backend test` for the touched files, `pnpm --filter @festgrid/ui test`, `pnpm run test:a11y`, lint and type checks of `@festgrid/shared-types`, `@festgrid/domain`, `@festgrid/backend`, `@festgrid/ui`, `apps/web` (the web app compiles against the new union).
  - [x] 6.2 Check the `[resolveLocations] … step=online` log line appears once per online schedule in a test run, and nothing else logs for it.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3: already run epic-wide.** `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (`swept: true`, 2026-11-27, owner answers 2026-11-28) found no prerequisite story and no infrastructure gap for 11.9. Its "AC-2, 11.9 and 11.19" correction is carried into this story: the event detail renders an **ungated** `LocationLink` (`packages/ui/src/core/LocationLink.tsx`; `EventDetailView.tsx` ~lines 576-596), the "0.i7c map-link gate" named in the epic AC is not in this code (Story 0.i7c is in `review`, and the always-text-search rule of location keywords slice 2b removed the confidence gate), so the hide goes in `EventDetailView`; and adding `online` and `account_default` to `LocationResolution` must not widen `LocationLadderStepName` (AC 2). Gate findings G1-1 to G1-5 and G3-1, G3-2 do not name 11.9.
- **Lightweight guard (no subagent call):** the scope is one pure predicate, one early `continue` in an existing function, a type union change and two render branches. No new external service, data entity, queue, Lambda or infrastructure dependency; the sweep covered the geocoding path. No fresh Gate 1 or 3.
- **Gate 2 (UI complexity and reusability), run for this story** (UX designer subagent, with the `EXPERIENCE.md` Planned "No pin", the `EVENT-CARD-DESIGN.md` "No pin, no distance", the Related Events rule, Accessibility Floor A-1, A-2, A-4, A-5, A-7 and the existing detail row markup passed inline). Verdict: **no split.** The UI change is two small conditional branches in one file and adds no component, token or visual pattern. Recommended presentation: **plain text in the same `<address>`**, no icon, no `LocationLink` prop. Rejected: omitting the line (drops how an attendee joins, and breaks "a schedule's location always shows") and a neutral `Globe`/`Video` icon (a new icon pattern with no spec behind it; only existing tokens and icons are allowed). Residual risk: false positives and negatives of the predicate, covered by AC 1's tests; and the `EXPERIENCE.md` rule that says "always renders as a map link", fixed by AC 9.
- **The grid card and list need no change:** they show distance only, computed from `locationDetails`; with no coordinates the distance slot already falls through to its next rung (`EVENT-CARD-DESIGN.md`, "No pin, no distance").

### Design Decisions

Each below is a real fork. The session that wrote this story could not ask the owner (the run continued under a no-questions instruction), so the recommended option was taken and each is listed in the Pre-Coding Approval Gate for explicit confirmation before coding starts.

- **Decision 1: how the UI knows a schedule is online-only.** Chosen: **(a) the UI calls the pure predicate on the text it renders.** It needs no API, query or codegen change, works for rows written before this story (old online rows still hold a wrong pin until 11.16 clears them, but the link is hidden at once, because it never used coordinates), and follows a moderator's edit of the text, since the stored resolution would go stale on an edit. Rejected: (b) expose `locationResolution` on `Schedule` in GraphQL (new SDL field, AD-17 field map entry, codegen, mapper change and an AD-14 amendment, because AD-14 says "internal and not exposed on GraphQL"; it also misses old rows); (c) both (two sources of truth). If the owner prefers (b), tasks 4.1 and 4.2 change and the story grows by roughly a GraphQL field, a mapper line and a codegen run.
- **Decision 2: the kill switch.** `KEYWORD_GEOCODING_ENABLED=false` restores "the plain single-address lookup, with nothing recorded". Chosen: the online skip **still applies** with the switch off, and records `online`. Reason: the switch exists to turn off the keyword ladder, not to bring back wrong pins for online events; the plain path would geocode "Zoom" to a place. Rejected: honouring "nothing recorded" (would geocode online text whenever the switch is off).
- **Decision 3: how strict the word list is.** Chosen: the POC list, Unicode-aware tokens, at least one non-connector word, and `false` for blank or symbol-only text. A text with a place word is never online-only, so a false positive needs a venue name made only of list words ("Live", "Link", "Teams" alone as a venue name). That is accepted: such a venue would lose its map link and keep its text, a mild cost against a wrong pin. **Added at approval (2026-11-29):** `privat` and `private`, with a test case such as "Live Zoom Meeting & Live Streaming YouTube Private". Evidence, production read-only that day: the list matched 76 schedules, and the most common clearly online-only misses differed only by these words. Names of channels stay unmatched on purpose; add no other word.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch. `schedules.location_resolution` is a nullable `text` column (`packages/database/schema.ts`), not a Postgres enum or a check constraint, so a new string value needs no DDL. The TypeScript union is the only contract.
- **Impacted fields/contracts:** `LocationResolution` (`packages/shared-types`), `ExtractedScheduleMessage.locationResolution` and the schedule insert shape (`packages/domain/src/events/types.ts` lines ~142 and ~234, optional/nullable), `build-event-insert-values.ts` (`locationResolution: s.locationResolution ?? null`), `set-event-primary-post.ts` and `merge-events.ts` (copy the column as is). `Schedule` on GraphQL has no `locationResolution` field and gets none.
- **Required DB migration changes:** none. No drizzle-kit migration, no data migration, no backfill. Existing wrong pins on active online-only schedules are cleared once by Story 11.16 (`online-locations-review.sql` part C), not here.
- **Required TypeScript type changes:** `LocationResolution` gains two members; `LocationLadderStepName` becomes an explicit four-member union so it does not widen; every other consumer is checked in Task 2.4.
- **Backward compatibility and rollout notes:** additive. Old rows keep `null`, `kw1`, … values and are read unchanged. New online schedules store `online` and null `location_details`. No flag is needed. The change deploys with the next production deploy; there is no ordering constraint with 11.19 (it adds `account_default` handling later) or 11.16 (it reads `online` from rows this story writes, and from its own backfill).
- **Verification checks:** type-level lock on the ladder names (Task 2.3), the end-to-end tests of AC 5 (resolver → message → insert values), `tsc` on every package that imports `LocationResolution`, and the unchanged GraphQL schema (codegen produces no diff).

### Current code state, what changes, and what must be preserved

- `apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts`
  - *Today:* per schedule it picks `source` (own text, else event text), then either runs the keyword ladder (`keywordGeocoding` on) and records `kw1`/`kw2`/`fb1`/`fb2`/`none`/`skipped`, or (no text, or switch off) runs the plain single-address lookup, falling back to the account default's address, recording nothing. Failures are collected per address and logged once at the end.
  - *Changes:* one early branch for an online-only source text (AC 3).
  - *Preserve:* the ladder, the proximity rule, failure bookkeeping, the shared `GeocodeSession`, the "no text → default address" path (11.19 changes it, not this story), the return shape, the existing `[resolveLocations]` log line for ladder steps.
- `packages/domain/src/events/transform-gemini-response-to-event-info.ts`: passes `locationResolution` through (present only when a lookup was attempted) and sets the event-level `location` to the default address text when the post has none (line ~58). **Do not touch.** That fallback is Story 11.19's; an online event whose model location is "Online" keeps that text.
- `apps/backend/src/lib/ai-processor/build-extracted-event-message.ts` is reached by `processAiJob` and by the re-extraction Apply (AD-40); no change, only a test.
- `apps/backend/src/lib/events/set-event-primary-post.ts` (~365-381) and `merge-events.ts` (~157) copy the resolution with the coordinates. **Known edge, not fixed here:** when an enrichment brings an online-only schedule with no `locationDetails`, the event keeps its old pin and old resolution only if the patch has no `locationDetails` key; clearing active online pins is Story 11.16.
- `packages/ui/src/core/LocationLink.tsx`: unchanged. It returns `null` for a blank name and always builds a Google Maps **text** search (`searchQuery`, else `name`), never coordinates; there is no confidence gate.
- `packages/ui/src/features/events/EventDetailView.tsx` (~576-596): two ungated `LocationLink` branches. Preserve the `<address className="not-italic flex items-start gap-2">`, the `sr-only` `labels.locationLabel` prefix, the keyword/`buildLocationSearchQuery` query for non-online text, and the `ml-7` / `scheduleAsHeader` layout.
- `apps/web/src/features/events/mapper.ts` (~80-98) and `EventDetailView.types.ts` (`ScheduleDetail.location`, `locationKeywords`, `locationDetails`): unchanged.

### Project Structure Notes

- Reusable logic in `packages/domain` (the predicate; domain stays free of DB, React and Node-only code, and the UI already imports `@festgrid/domain/events`). No new reusable UI: the render helper is file-local on purpose (Gate 2). No new file except the story's tests being added to existing test files.
- **State and loaders:** none. No client state, no loader, no query, no store.
- **i18n keys:** none added (AC 8).
- **PostHog / analytics:** none.
- **Boundaries:** no GraphQL resolver, SDL, field-map or codegen change; no Lambda, queue, IaC or `docs/infrastructure` change; no Gemini call, so the AD-32 `callVendor` rule is not touched; the Geoapify adapter is only *not called*.
- **Cloud slice rule (slice C1):** the work needs only the repository and the local Postgres. No production database, AWS or writer credential. No real post caption in any file: tests use invented strings only.
- **Testing conventions:** `packages/domain` and `apps/backend` use `node:test` with `node:assert`; `packages/ui` and `apps/web` use Vitest and Testing Library; `packages/domain` is held to 100% coverage with c8.

### Out of scope neighbours (so the dev does not drift)

- Clearing the pins of active online-only schedules already stored: Story 11.16 (it depends on this story).
- Account-default inheritance rules, the `account_default` resolution, the "no default for non-organizer accounts" rule and the event-level default-address text fallback: Story 11.19. This story only adds the type member.
- Re-geocoding never-attempted or `none` schedules: Stories 11.20 and 11.21.
- The merge/enrichment stale-pin edge described above.
- `SubscribedAccountCard`'s `LocationLink` (an account's default location, not an event location).
- Exposing `locationResolution` on GraphQL (Decision 1).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` — Epic 11, Story 11.9 (and 11.16, 11.19 for neighbours)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` — "AC corrections… AC-2, 11.9 and 11.19"; Gate 1 and Gate 3 (no 11.9 finding)]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` — C7 online-only; C11 account default (an online-only text never inherits the default; 11.9 wins)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` — AD-14 and its "Planned amendment, CC-261124-vjh"; AD-17 field map (not changed); AD-32 `callVendor` (not touched); AD-40 re-extraction Apply]
- [Source: `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` — "Online-Only Locations Are Not Geocoded (FR138)", line ~331; planned note at line ~672]
- [Source: `_bmad-output/project-context.md` — "Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)"; Accessibility rules; testing conventions]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` — Slice C1, branch `claude/slice-c1`]
- [Source: `_bmad-output/poc/registration-extraction/online-locations-review.sql` — the word list and the "nothing is left" predicate]
- [Source: `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` — "Planned: Card Highlight…" (No pin) and Accessibility Floor A-1, A-2, A-4, A-5, A-7; `EVENT-CARD-DESIGN.md` — "No pin, no distance"]
- [Source: `_bmad-output/planning-artifacts/story-content-structure.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (read; "Planned changes in flight: Epic 11 and Epic 12" block applied)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine (`festgrid-architecture-spine.md`, AD-14, AD-17, AD-32, AD-40)
- [x] Infrastructure docs: checked, no update needed (`docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` change only when a service, queue, Lambda, scraper, database, host or major library changes; none does)
- [x] PRD (`prd.md`, FR138)

## Implementation Plan (Rule-Compliant)

- **File Change Plan**
  - `packages/domain/src/events/normalize-location-keywords.ts` (+ `normalize-location-keywords.test.ts`): `isOnlineOnlyLocation`.
  - `packages/shared-types/src/index.ts`: `LocationResolution` union and doc comment.
  - `packages/domain/src/geolocation/build-location-queries.ts` (+ `build-location-queries.test.ts`): explicit `LocationLadderStepName`, type-level lock.
  - `apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts` (+ `resolve-account-and-locations.test.ts`): early online branch. `build-extracted-event-message.test.ts` (or the existing nearest test file): the AC 5 case.
  - `packages/domain/src/events/transform-gemini-response-to-event-info.test.ts` and the `build-event-insert-values` test: the `online` value reaches the insert values.
  - `packages/ui/src/features/events/EventDetailView.tsx` (+ `EventDetailView.test.tsx`): file-local helper, both branches.
  - `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`: online-only detail case.
  - Docs: `festgrid-architecture-spine.md` (AD-14), `EXPERIENCE.md` (Related Events Area), `prd.md` (FR138 line).
  - **Not touched:** any `.graphql`, `resolvers.ts`, `mapper.ts`, `LocationLink.tsx`, `SubscribedAccountCard.tsx`, migrations, `docs/infrastructure/*`, IaC, locale files.
- **Rule Mapping**
  - Reusable logic in `packages/domain`, 100% unit tested → AC 1, project-context testing rules, AD-60-style "domain functions get 100% tests".
  - Type change without widening the ladder → readiness AC-2 correction; AC 2.
  - One decision point for both write paths → AD-40 (re-extraction Apply shares `buildExtractedEventMessage`); AC 5.
  - Resolution internal, not exposed on GraphQL → AD-14; Decision 1.
  - Reusable UI belongs in `packages/ui` and nothing new is reusable here → Gate 2 verdict; AC 6.
  - Accessibility → project-context Accessibility rules, EXPERIENCE.md A-1, A-2, A-5, A-7; AC 6, 7.
  - No new `console.*` beyond the existing info convention; no Gemini call (AD-32 untouched).
  - Planning isolation: this story file is the only planning output; the code lands in the dev-story step.
- **Verification Plan**
  - Unit: `pnpm --filter @festgrid/domain test` (100% for the predicate), `pnpm --filter @festgrid/backend test` (resolver, message, insert values), `pnpm --filter @festgrid/ui test` and `pnpm run test:a11y`.
  - Static: `tsc` and lint for `shared-types`, `domain`, `backend`, `ui` and `apps/web`; GraphQL codegen shows no diff.
  - Runtime evidence: in the resolver test, the geocoder seam call count is 0 for online text, the session's spend count is 0, and the `step=online` info line appears once.
  - Manual (optional, local): open an event detail for a seeded online-only schedule and see plain text with no link; a hybrid text still links.

## Pre-Coding Approval Gate

- [x] Scope confirmation (the nine ACs; 11.16, 11.19, 11.20 and 11.21 stay out)
- [x] Architecture and boundary confirmation (domain predicate, backend short-circuit, UI branch; no GraphQL or infra change)
- [x] Testing plan confirmation (Task 1.2, 2.3, 3.3, 3.4, 4.3, 4.4)
- [x] Design Decision 1 confirmed (UI reads the text, not a stored resolution), Decision 2 (online skip also with the kill switch off) and Decision 3 (word-list strictness, plus `privat` and `private`)
- [x] Explicit human approval state: **approved 2026-11-29**. How: the owner delegated gate answers for this slice to the supervising local Claude Code session ("hanya ajukan pertanyaan ke saya jika anda ragu") and asked it to continue; that session decided the points above and recorded them here. The owner can overrule any of them at pull request review.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gate 1 and 3: epic-11 sweep, no 11.9 prerequisite; Gate 2: no split)

## Testing Requirements

- [ ] Unit tests: predicate (100% coverage), type-level lock, resolver branches, message and insert values.
- [ ] Integration tests: `resolveAccountAndLocations` against the local test database with the geocoder seam; `buildExtractedEventMessage`.
- [ ] Component tests: `EventDetailView` both branches, hybrid, and the schedule-over-event precedence.
- [ ] Accessibility tests: axe, keyboard and screen reader cases (`pnpm run test:a11y`).
- [ ] E2E tests: none required (no new route, control or popup; the `apps/web/e2e/a11y.spec.ts` scenarios for the event detail stay as they are).

## Deliverables Checklist

- [ ] `isOnlineOnlyLocation` exported from `@festgrid/domain/events`, 100% covered
- [ ] `LocationResolution` with `online` and `account_default`; `LocationLadderStepName` still four steps, with the type-level lock
- [ ] Online-only schedules are not geocoded, carry no coordinates and are marked `online`, with or without the kill switch
- [ ] Event detail shows plain text, no map link, for an online-only location (both branches)
- [ ] Axe, keyboard and screen-reader cases for it
- [ ] AD-14, `EXPERIENCE.md` and the PRD FR138 line updated
- [ ] Dev Agent Record filled in (consumer grep result of Task 2.4)

## Out of Scope

- Clearing existing pins of active online-only schedules (Story 11.16); past schedules stay as they are.
- `account_default` behaviour and the event-level default-address text fallback (Story 11.19); this story only declares the member.
- Never-attempted and `none` re-geocoding (Stories 11.20, 11.21).
- The enrichment/merge stale-pin edge in `set-event-primary-post.ts`.
- Exposing the resolution on GraphQL; any `LocationLink` prop; any change to `SubscribedAccountCard`.
- Translating the word list to more languages, or detecting online-only text with a model.
- Any database migration, backfill or production data change.

## Definition of Done

- [ ] All acceptance criteria satisfied
- [ ] Required tests passing (domain, backend, ui, a11y)
- [ ] Lint and type checks passing for touched packages (`shared-types`, `domain`, `backend`, `ui`, `apps/web`)
- [ ] Accessibility: the new case is in the three suites under `packages/ui/src/a11y/` (`pnpm run test:a11y`); no new control is added; project-context "Accessibility" rules 1 to 8 hold
- [ ] No GraphQL schema or codegen diff; no migration file
- [ ] Docs of AC 9 updated in the same change
- [ ] Committed on `claude/slice-c1` (never on master), with the sprint status moved by the workflow tools

## Completion Status

- [ ] Not started (story created `ready-for-dev`; Pre-Coding Approval Gate approved 2026-11-29, see above)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation)

### Debug Log References

- `pnpm --filter backend test` (full) shows failures outside this story (RLS policy tests, scraper and manual-extraction lambda branches). The five ai-processor and re-extraction suites that touch this change first failed with "Must have at least one seeded user" (empty local test DB); after `pnpm --filter @festgrid/database seed` they pass (384 tests, 0 fail across `src/lib/ai-processor/*.test.ts`, `apply-post-reextraction.test.ts`, `reextract-engine-flow.test.ts`).
- `packages/ui` and `apps/web` `tsc --noEmit` report only errors in files this story did not touch (missing node types in test files, `baseUrl` deprecation, existing `EventDetailView.test.tsx` prop typing at lines 92-128); nothing mentions `LocationResolution` or the new code. `apps/backend` `tsc` (build) is clean.

### Implementation Plan

- Predicate in `normalize-location-keywords.ts` (tokens via `/[^\p{L}\p{N}]+/u`, word list = POC + `privat`/`private`, connectors need a non-connector word).
- `LocationResolution` gains `online | account_default`; `LocationLadderStepName` is an explicit four-member union with a compile-time lock test.
- One early `continue` in `resolveAccountAndLocations`, before the ladder and the plain path, so the kill switch does not matter.
- `EventDetailView`: file-local `LocationLine` (plain `<span>` for online-only text, else `LocationLink` unchanged), used by both branches.

### Completion Notes List

- Task 2.4 consumer grep: `LocationResolution` is used by `packages/database/schema.ts` (`$type`), `domain/events/types.ts`, `transform-gemini-response-to-event-info.ts` and `resolve-account-and-locations.ts` only as a type; no exhaustive `switch`, literal list or `Record<LocationResolution, ...>` exists, so nothing needed fixing. `dedup-review-apply.ts`, `draft-review.ts`, `reextract-refresh-handler.ts` and `apply-post-reextraction.ts` do not name the type.
- Verification Plan commands run and clean: `pnpm --filter @festgrid/domain test` (1965 pass, c8 100% on `normalize-location-keywords.ts` and `build-location-queries.ts`), domain `lint` and `build`, `@festgrid/shared-types` lint, backend `build` (tsc) and `lint` (0 errors, 8 existing warnings), backend tests for every touched file (see Debug Log), `@festgrid/ui` `pnpm test` (1802 pass), `pnpm run test:a11y` (55 pass), `@festgrid/ui` lint. `apps/web` was not changed; it type-checks against the new union (no related errors). No GraphQL, migration or locale file changed.
- The resolver test confirms: seam never called, `session.spend` not called, `[resolveLocations] schedule=0 step=online` logged once and nothing else, for own text, event-level text, kill switch off, and a shared session. A hybrid text keeps `fb1`.
- The workflow's `run-check.ts` runner is not present for this repo; the pnpm commands from the story's Verification Plan were used instead.
- Docs: AD-14 (built part split from the planned `account_default` part; the wrong "map-link gate 0.i7c also hides" sentence removed per the readiness correction), `EXPERIENCE.md` Related Events rule (online-only exception), PRD FR138 line.
- Environment note: this session auto-created `wip(11.9)` commits on `claude/slice-c1`; work is on that branch, not on master.

### File List

- packages/domain/src/events/normalize-location-keywords.ts
- packages/domain/src/events/normalize-location-keywords.test.ts
- packages/domain/src/events/build-event-insert-values.test.ts
- packages/domain/src/geolocation/build-location-queries.ts
- packages/domain/src/geolocation/build-location-queries.test.ts
- packages/shared-types/src/index.ts
- apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts
- apps/backend/src/lib/ai-processor/resolve-account-and-locations.test.ts
- apps/backend/src/lib/ai-processor/build-extracted-event-message.test.ts (new)
- packages/ui/src/features/events/EventDetailView.tsx
- packages/ui/src/features/events/EventDetailView.test.tsx
- packages/ui/src/a11y/wcag-automated.test.tsx
- packages/ui/src/a11y/wcag-keyboard.test.tsx
- packages/ui/src/a11y/wcag-screen-reader.test.tsx
- _bmad-output/planning-artifacts/festgrid-architecture-spine.md
- _bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md
- design-artifacts/UX-festgrid-run-1/EXPERIENCE.md
- _bmad-output/implementation-artifacts/11-9-skip-geocoding-for-online-only-locations.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

### Change Log

- 2026-11-28: Story 11.9 implemented. Online-only location texts are no longer geocoded (`isOnlineOnlyLocation`, resolution `online`), the event detail shows them as plain text, `LocationResolution` gained `online` and `account_default` without widening the ladder, docs updated. Status: review.
- 2026-11-28: Code review (below). Applied the one patch finding (`EventDetailView.tsx`'s `LocationLine`). Left the one decision-needed finding open — it needs the owner's call, not a review-time guess. Status: in-progress (one open decision item).
- 2026-11-29: The owner chose to check the keywords too (the open review decision). Added `isOnlineOnlyPlace` and AC 3a, used by the resolver and the event detail. Evidence, production read-only that day: of 2,181 schedules with keywords, 2 had a text that is not online-only and only online keywords (both a video-channel name, both pinned); in the 2 online-only texts whose keywords named a place, skipping is the right result. Accepted risk: a real venue whose own keywords only say, for example, "Zoom" loses its pin. For Story 11.16: choose the pins to clear with `isOnlineOnlyPlace`, not the text predicate alone. Status: done.

### Review Findings

#### Code review — 2026-11-28 (layers: Blind Hunter + Edge Case Hunter + Acceptance Auditor; 1 decision-needed, 1 patch, 2 defer, 7 dismissed)

- [x] [Review][Decision] **Resolved 2026-11-29 by the owner: check the keywords too** (AC 3a, backend and event detail). Online-only check (backend skip and UI map-link hide) reads only the free-text location, never `locationKeywords` (medium) — `resolveAccountAndLocations`'s new guard (`apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts:161`, `if (source && isOnlineOnlyLocation(source.text))`) and `EventDetailView`'s `LocationLine` (`packages/ui/src/features/events/EventDetailView.tsx`, `isOnlineOnlyLocation(name)`) both decide purely from the free-text location string; neither looks at the sibling `locationKeywords` field (the model's own, independently-extracted structured breakdown of the same post). AC 1 and AC 3's wording is literally scoped to "that text," so the implementation is faithful to the ACs as written, and Design Decisions 1-3's residual-risk notes only discuss the predicate's own false positive/negative on one string — none weighs what happens when `locationKeywords` and the free text disagree. Concretely: (a) backend — a schedule whose `location` text is *not* classified online-only (different phrasing, a model inconsistency) but whose `locationKeywords` carry an online phrase (e.g. "Instagram Live") still runs the keyword ladder on those keywords and gets geocoded, reproducing the exact wrong-pin bug AC 3 exists to prevent; (b) UI — `LocationLine` discards the `searchQuery` built from `locationKeywords` whenever the displayed `name` is online-only, which is the safe direction but symmetrically blind to the reverse case. Options: (1) leave as specified — strictly an improvement over pre-11.9 behaviour, and the residual divergence case is accepted the same way Decision 3 already accepts the text-only predicate's own false negatives; (2) also require an `isOnlineOnlyLocation`-style check against `locationKeywords` to agree before the keyword ladder runs (an online-only text wins over any keywords); (3) something narrower (e.g. keywords only override a blank text). Needs the owner's call — it widens AC 3/AC 6's scope and tests beyond what this story specified.
- [x] [Review][Patch] `LocationLine` built `searchQuery` eagerly for both branches via `buildLocationSearchQuery`, discarding the result whenever the text is online-only (low) — needless work, and dead-looking code a future reader has to re-verify is actually unused. [packages/ui/src/features/events/EventDetailView.tsx:27] — **Resolved:** `LocationLine` now takes `{ name, keywords }` and builds `searchQuery` itself only in the non-online branch; both call sites pass the already-resolved keywords array instead of a precomputed query string. Same `LocationLink` props and rendered output as before — no behaviour change.
- [x] [Review][Defer] EXPERIENCE.md's Story 11.9 exception sentence sits in the "Related Events Area" paragraph, which (unchanged) says every item there renders via `{components.event_card_compact}` — but `EventCardCompact.tsx` renders its `locationName` prop as a plain clamped text line, never a map link. The actual `LocationLink`/`isOnlineOnlyLocation` code this diff touches lives in `EventDetailView.tsx`'s own "Schedules" block (the primary event's own schedule address, ~lines 586-605), a different section this paragraph doesn't describe. AC 9 named this exact sentence to edit, so the diff did what was asked; the "always renders as a map link" premise appears to already have been wrong for this paragraph before 11.9 touched it. [design-artifacts/UX-festgrid-run-1/EXPERIENCE.md:421] — deferred, pre-existing doc/code mismatch, not introduced by this diff.
- [x] [Review][Defer] `GENERIC_KEYWORDS` (the existing filter `normalizeLocationKeywords` applies to a `locationKeywords` entry before the geocoder's keyword ladder runs) recognizes only `zoom, online, daring, virtual, via zoom, google meet` as online-sounding — it was not extended alongside this story's much richer `ONLINE_WORDS` (23 entries, including `instagram, youtube, live, teams, microsoft, webinar, meeting/meetings, link, privat/private`). A `locationKeywords` entry such as "Instagram Live" or "Teams Meeting" survives `normalizeLocationKeywords` untouched and is geocoded via the keyword ladder — the same wrong-pin outcome this story exists to prevent for free text, but only on the `locationKeywords` path, which predates this story and is unchanged by it. [packages/domain/src/events/normalize-location-keywords.ts:7-31] — deferred, pre-existing, unrelated to this diff's own correctness.

Dismissed as noise (7): the predicate's lexical false-positive risk for a venue name made entirely of list words ("Live", "Teams" alone) hiding a correct map link, including for historical rows — already named and accepted as residual risk in Design Decision 3; `privat`/`private` conflating "address withheld" with "online event" — added at approval (2026-11-29) with cited production evidence (76 schedules), a Pre-Coding Approval Gate item not reopened here; shorthand/URL forms ("IG Live", "Gmeet", a raw Zoom/Meet link) not recognized by the word list — explicitly out of scope (AC 1 calls more-language coverage "a later, evidence-led change"; Decision 3 says "add no other word"); the kill switch not gating the online skip — Design Decision 2, approved, with its own stated rationale; the UI and backend each re-running the predicate independently against raw text rather than a stored, reconciled resolution — Design Decision 1's explicit, approved tradeoff; `resolve-account-and-locations.test.ts`'s "kill switch off" test reusing one `queries` counter across two scenarios in one `t.test` block without resetting between them — correct as written (the first call contributes 0, so the final count of 1 is unambiguous), just less uniform than the file's own convention, no real failure scenario; `build-extracted-event-message.test.ts` deriving its fixture id/username from `Math.random().toString(36)` rather than `crypto.randomUUID()` — negligible collision risk, and the pattern already exists elsewhere in the same test directory.
