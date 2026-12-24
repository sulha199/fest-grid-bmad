---
baseline_commit: e65d9573afd320cea4160778b4ad281ab7a01a1a
---

# Story 11.14: Redesign the grid card (card part only)

## Story Details

- Epic: 11
- Story ID: 11.14
- Status: done
- Process tier: **Light** (escalates to Full on a GraphQL schema change, a database write or auth; none is planned: stage, `displayIsDummy` and the display dates are already exposed by Story 11.13 and requested by the list documents)
- Where: cloud. Slice and batch: **C4** (batch `s-C4`); Story 11.10 of the slice is done and merged (PR #347).
- Depends on: Story 11.13 (done), Story 11.25 (done: the detail-page sentence, a different surface), PR #367 (the neobrutalist grid card, built).

<!-- Created 2026-12-23 by bmad-create-story (ritual pipeline, slice C4). The owner's decisions are in `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md`, sections "For every story in this batch" and "Story 11.14", including four relayed answers of 2026-12-23 (askuser-root-1 to askuser-root-4). Where this file and the decisions disagree, the decisions win; a conflict with `epics.md` or the design files is asked, not resolved. -->

## Story

As a visitor,
I want a card whose date line says when a flagged date is a registration, an announcement, a pickup or a submission deadline,
so that I never read a closing day as the day of the event.

## Acceptance Criteria

The contract is `epics.md` "Story 11.14" with its **Sync 2026-12-23** paragraph and the owner decisions of 2026-12-23. **Superseded and never built:** the date box, the TILL tag, the footer left and right slots, the green performers area, the detail-page criterion (Story 11.25). The first half of criterion 1 (the stored highlight whole in the footer) and the one status pill are already built by PR #367.

1. **Short dummy-date label by stage (epics criterion 1, second half).** **Given** a grid card whose display schedule is flagged as a dummy date (`displayIsDummy` true and `stage` neither `event` nor `other`) and whose label is still active (AC 2), **then** the date part of the mono line (`[data-event-card-meta]`) is replaced by the short label of its stage, and the line reads `{label} • {distance}` (the label alone when no distance is known). Strings (owner, 2026-12-23; they replace the English strings of `EVENT-CARD-DESIGN.md` decision 5, including the earlier "Register by"):

   | Stage | EN | ID |
   | --- | --- | --- |
   | `registration` | "Reg. by Nov 6" | "Daftar s/d 6 Nov" |
   | `announcement` | "Notice Oct 17" | "Pengumuman 17 Okt" |
   | `preparation` | "Pickup Nov 13" | "Ambil kit 13 Nov" |
   | `submission` | "Due Nov 12" | "Submit s/d 12 Nov" |

   The date inside the label is in the card's own format for the locale (`Intl` day and short month: "Nov 6" in English, "6 Nov" in Indonesian). Which day: a window stage (`registration`, `submission`) shows the **end** of the window (`displayEndDate ?? eventEndDate ?? displayStartDate`), `announcement` and `preparation` show the **start** (`displayStartDate ?? eventStartDate`): the same rule as `dummyDay` of `EventScheduleTimeline`, so the card and the detail page never disagree.
2. **When it shows (owner answer askuser-root-2).** The label shows **until the flagged row's last day is over, in the venue time zone**: it stays through the whole last day ("Daftar s/d 6 Nov" is still shown on 6 Nov). The last day is the **last day of the row** (`displayEndDate ?? eventEndDate ?? displayStartDate ?? eventStartDate`), which is not always the day printed in the label (an `announcement` row that spans several days prints its start day and keeps the label through its last day), so a `submission` window keeps its label through its whole window and a one-day row through that day. The time zone is the card's active one (the schedule's resolved zone, else the viewer's). After the last day the card shows its normal date line and its normal status pill. A row whose stage is `event` or `other`, or whose `displayIsDummy` is false, never gets a label; a competition `submission` row keeps its real dates (its label shows "Due {end of the window}", the card date is unchanged).
3. **Status pill while the label shows (owner answer askuser-root-1).** The status pill says the existing **"Upcoming" / "Akan Datang"** (`statusUpcoming`), no countdown, in the existing neutral `default` variant. No new copy, no new colour pair. The pill and the label use **one** `now` and one time zone, so they cannot disagree around midnight.
4. **Placement and clipping (owner, confirmed 2026-12-23).** The label takes the place of the date part on the right of the info row; the status pill and the repeat badge on the left do not move; the date is not repeated beside the label; the label comes before the distance, so the CSS ellipsis (`truncate`, as today) takes the distance first. Accepted, never redesigned for: at 390 px (175 px card) every label is whole; at 360 px (160 px) the longest labels lose 4 to 10 px of the distance; at 320 px (140 px) the distance is cut after the label. The label itself is never cut at 175 px.
5. **EN and ID copy, locale parity.** The four label templates exist in `apps/web/locales/en.json` and `id.json` in the same change, under `EventCard` (keys in the section "Locale keys"). The locale parity test (`apps/web/locales/locales.test.ts`) passes. A component never carries English text of its own for this label (RTL and i18n rule): without the resolver prop the card shows its normal date line.
6. **Accessibility (EXPERIENCE.md A-1 to A-10).** Token colours only (the line keeps `text-muted-foreground` on `bg-card`, a pair already in `token-contrast.test.ts`; no new pair); text size stays `EVENT_CARD_META_TEXT_SIZE_CLASS`; the card link and the favorite button stay siblings (never nested). The flagged state has a case in the axe, keyboard and screen-reader suites of `packages/ui/src/a11y/` and in `apps/web/src/a11y/wcag-automated.test.tsx`; `apps/web/e2e/a11y-baseline.json` stays empty. The screen-reader case checks that the text a reader hears for the meta line is the label (and the distance), never the plain date.
7. **Browser check (owner, Verification 2).** A check in `packages/visual-audit` renders the flagged state in cards 140, 160 and 175 px wide and asserts: no horizontal overflow of the card; the label complete at 175 px; the label before the distance in the line; only the distance cut by the ellipsis.
8. **Parity ledger (owner, Verification 3).** The grid-card parity manifest (`event-card-grid-prototype-parity.ts`) carries one ledger entry for the flagged state, marked as a live-only state (`status: 'accepted'`), citing the owner decision of 2026-12-23 (no prototype frame shows it). Never a widened tolerance, never a deleted anchor.
9. **Nothing else moves.** No GraphQL, database or auth change; no change to the detail page, the compact or calendar cards, the filter, the drawer, the action bar or the registration sheet. A violation found by the first real axe, e2e or parity run is a finding in the new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline.

**Deviations (the criteria above are unchanged):** AC 1: the end-day fallback in the code adds `?? eventStartDate` after `displayStartDate`, as `dummyDay` of `EventScheduleTimeline` does (it differs only when `displayStartDate` is null). AC 4: the label is not "on the right of the info row"; the mono line wraps onto its own row under the status pill, left-aligned (accepted 2026-12-23, decisions file, review finding 1).

## Tasks / Subtasks

- [x] Task 1: The pure rule in `packages/domain` (AC: 1, 2)
  - [x] 1.1 Add `packages/domain/src/events/dummy-date-label.ts` exporting two pure functions, both exported from `packages/domain/src/events/index.ts`: `getDummyDateLabelParts(schedule)` returning `{ stage, day, lastDay } | null` (`day` is the day printed in the label, `lastDay` the row's last day, both `YYYY-MM-DD`; no clock), and `isDummyDateLabelActive(lastDay, now, timeZone)` (true while the local date of `now` in `timeZone` is not after `lastDay`). Input shape of the first: `{ stage?, displayIsDummy?, displayStartDate?, displayEndDate?, eventStartDate, eventEndDate? }`. No React, no DB, no Node-only module (only `Intl`).
  - [x] 1.2 100% unit tests (`dummy-date-label.test.ts`): each stage and its day; `event`, `other`, missing stage, `displayIsDummy` false or null give `null`; the last day itself still shows; the day after does not; a venue zone far ahead of and far behind UTC (the local day differs from the UTC day); an invalid or missing time zone falls back to the viewer's runtime zone without throwing; a window across a year boundary; a missing end date; a `submission` row.
- [x] Task 2: EventCard (AC: 1, 2, 3, 4, 6)
  - [x] 2.1 `EventCard.types.ts`: add `dummyDate?: { stage: string; day: string; lastDay: string } | null` to `EventCardProps` and `dummyDateLabel?: (stage: string, date: string) => string | null` to `EventCardLabels` (documented like `dummyDateSentence`).
  - [x] 2.2 `EventCard.tsx`: with `activeTimezone` and the one `now` already read for the render, keep the label only while `isDummyDateLabelActive(dummyDate.lastDay, now, activeTimezone)` is true; format the day with `Intl` (locale = `activeLocale`, `timeZone: 'UTC'` for a date-only string); build `metaLine` as `[label, distance]` instead of `[dateLine, distance]` while the label shows; set the status text to `defaultLabels.statusUpcoming` with variant `default` and `state` upcoming while it shows. Without `labels.dummyDateLabel` (or when it returns null) the card behaves exactly as today.
  - [x] 2.3 Do not touch the TILL computation's other uses, the footer, the pill component or the favorite wiring.
- [x] Task 3: Feed the card from the list (AC: 1, 2)
  - [x] 3.1 `EventListView.tsx`: from `displaySchedule`, build `dummyDate` with `getDummyDateLabelParts` and pass it in `derivedProps`; nothing else changes (the existing `displayStartDate` / `displayEndDate` props stay).
  - [x] 3.2 `EventListView.display-fields.test.tsx` (or a sibling test): a flagged display schedule reaches the card as `dummyDate`; an `event` row does not.
- [x] Task 4: Copy and call sites (AC: 5)
  - [x] 4.1 Add the four keys to `en.json` and `id.json` (section "Locale keys"); run `apps/web/locales/locales.test.ts`.
  - [x] 4.2 One shared helper in `apps/web/src/features/events/` (for example `dummy-date-card-label.ts`: `buildDummyDateCardLabel(tEventCard)` returning the resolver) with a test; spread it into the six `cardLabels` of `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`, `account-content.tsx`, `post-events-content.tsx` and `archive-content.tsx`. Do not copy the switch six times.
- [x] Task 5: Accessibility cases (AC: 6)
  - [x] 5.1 Add a flagged-state card to the axe suite (`wcag-automated.test.tsx` in `packages/ui/src/a11y/` and in `apps/web/src/a11y/`), the keyboard suite (the card link and the favorite button still reachable in order, nothing nested) and the screen-reader suite (the meta line reads the label and the distance; the pill reads "Upcoming").
  - [x] 5.2 If `apps/web/e2e/a11y.spec.ts` lists card states, add the flagged one; the baseline file stays empty. (It does not: it audits live pages, not card states, so nothing was added; `a11y-baseline.json` is still empty.)
- [x] Task 6: Browser check and ledger (AC: 7, 8)
  - [x] 6.1 Run `pnpm --filter @festgrid/visual-audit scope:classify -- --diff` before editing each file (see Dev Notes); tier 3 or 4: stop and ask the owner.
  - [x] 6.2 Add the flagged-state entry in `packages/visual-audit/manifests/` (a new manifest next to `event-card-grid-prototype-parity.ts`, mounting the real `EventCard` through the existing `event-card-grid-entry.ts` harness with a `dummyDate` prop and a resolver) for widths 140, 160 and 175 px with the assertions of AC 7; register it in `manifests/index.ts` and add it to `manifests-proof.spec.ts` as the existing entries are.
  - [x] 6.3 Add the live-only ledger entry (AC 8) in `event-card-grid-prototype-parity.ts` as the protocol of `.claude/skills/prototype-parity/` allows, `status: 'accepted'`, reason citing the owner decision of 2026-12-23.
  - [x] 6.4 (Chrome ran in the sandbox through the system `google-chrome`; see Dev Agent Record) If `parity:report` or the visual-audit specs cannot run in the sandbox, say so in the Dev Agent Record: CI is the proof. Manual visual checks (320 to 1280 px) stay "NOT done" unless someone really ran them.
- [x] Task 7: Design file and rules (AC: 1, 5)
  - [x] 7.1 Update `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md`: the "Dummy-date label (decision 5)" bullet gets the new English strings and the date format (the card changes through that file); change the heading tag of "Planned: grid card redesign" to say the label is built.
  - [x] 7.2 `_bmad-output/project-rules/frontend-ui.md`, the grid-card bullet: one sentence for the label (placement, pill, last-day rule, the resolver prop). `docs/infrastructure/` needs no change (no service, queue, Lambda, scraper, database or library).
- [ ] Task 8: Screenshots for the owner (decisions file) — NOT done (review 2026-12-23): nothing in the repo or CI shows any screenshot
  - [ ] 8.1 After the label is visible: screenshots of the label in a 2-column card at 390, 360 and 320 px, light and dark, with fictional data (the owner's rule: stay "NOT done" if not really rendered).
- [ ] Task 9: Verify (AC: all)
  - [ ] 9.1 (review 2026-12-23: domain, ui, web and visual-audit unit tests and ui lint pass after the review patches; the backend baseline comparison was never conclusive (run killed at the cap), and both grid-card parity tests are red in the sandbox, so this stays open) `run-check.ts` / `run-act-with-checks.ts` for `packages/domain`, `packages/ui`, `apps/web`, `packages/visual-audit` (tests, lint, types); rebuild `packages/domain` and `packages/database` dist first. Two backend tests fail on a clean Linux run (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`): compare with `mailbox-runner/test-baseline.json`; this story touches no backend code.

### Review Findings

Code review 2026-12-23 (three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor). Nothing was run by the reviewers: browser, CI and parity results stay unverified until CI runs.

- [x] [Review][Decision] RESOLVED 2026-12-23 (owner via root: accept the wrapped placement per epics.md Sync 2026-12-23, no layout change; dismissed): Placement: the Dev Agent Record says the info line wraps below the pill, left-aligned, at every width; the owner confirmed the label "on the right of the info row" with 4 to 10 px of distance clipped at 160 px. Accept the wrapped placement (old `flex-wrap` behaviour, disclosed) or change it? [EventCard.tsx meta line]
- [x] [Review][Patch] DECIDED 2026-12-23 (owner via root: fix in this story, UI side only; re-pick the flagged row by the venue day in the card, selectDisplaySchedule and the backend sort stay on UTC, EventListView.tsx tier 3 may change for this row choice only, with tests, no layout or class change): The display row is chosen by the UTC day (`selectDisplaySchedule`, kept in sync with the backend sort) but the label ends by the venue day. West of UTC the flagged row can drop out of the choice in the last venue hours when the event has another row; east of UTC the flagged row stays chosen up to 14 h after the label is over, so its dummy date shows as a real date line. Changing it touches a rule shared with the backend (Story 2.7). Fix here, or defer to a story of its own? [selectDisplaySchedule.ts:73-75, EventListView.tsx:86]
- [x] [Review][Patch] Pill override is not proven: card, screen-reader and a11y tests use dates 14+ days out, where the normal pill already says "Upcoming"; `not.toHaveTextContent('Upcoming Upcoming')` can never fail. Use an event starting within a few days (or started) and assert no countdown / "Now" text [EventCard.test.tsx, wcag-screen-reader.test.tsx]
- [x] [Review][Patch] Fake clock reset at the end of four tests, not in `afterEach`; a failed assertion leaks the time into later tests [EventCard.test.tsx]
- [x] [Review][Patch] `DAY` regex accepts impossible days ("2026-02-30"); `formatDummyDay` then prints "Mar 2" while `lastDay` keeps the bogus text. Round-trip check in `getDummyDateLabelParts` and `formatDummyDay`; `isDummyDateLabelActive` returns false for a `lastDay` that is not a real day (a string like "zzz" keeps the label for ever) [dummy-date-label.ts:13,39,56; EventCard.tsx formatDummyDay]
- [x] [Review][Patch] `getDummyDateLabelParts` does not check order: `lastDay` before the printed day (announcement/preparation with an end before the start) gives a label that is inactive from the first render. Return null when `lastDay < start`; add a test [dummy-date-label.ts:36-40]
- [x] [Review][Patch] `KEY_BY_STAGE[stage]` on a plain object returns inherited members for "constructor" or "toString"; use `Object.hasOwn` and test it [dummy-date-card-label.ts]
- [x] [Review][Patch] Browser proof assertions are weak: line 887 (`width === 175`) is implied by the line above; "label before the distance" is true by construction (`labelEnd` comes from the separator position); the proof never asserts that the distance is the part clipped; the `Range` assumes a single text node [manifests-proof.spec.ts ~855-887]
- [x] [Review][Patch] Story file ticks overstate: Task 8.1 (screenshots, chat-only claim), Task 9.1 (backend comparison "not conclusive": run killed at the cap) and "Required tests passing" (both grid-card parity tests red in the sandbox). Re-mark honestly and keep the Dev Agent Record consistent [this file]
- [x] [Review][Patch] The "pins to the timeline table" domain test only restates the table and does not exercise `EventScheduleTimeline`'s rule, so the two can drift [dummy-date-label.test.ts]
- [x] [Review][Defer] New parity ledger rows pin sandbox-measured widths (79.77 px, 140.41 px, 89.77 px) with a fallback font; only CI can say whether they hold. Not a code defect; the root's early draft PR gives the proof [event-card-grid-prototype-parity.ts] — deferred, CI-only proof
- [x] [Review][Defer] Venue zone is used only for a RESOLVED schedule zone, else the viewer's; the archive list document requests no zone fields; a page left open across midnight keeps the label until a re-render; SSR in a server zone can mismatch hydration near the boundary [EventCard.tsx:176,219,286] — deferred, same pattern as the rest of the card, low impact
- [x] [Review][Defer] `visual-audit` client entries import `apps/web` source and locale JSON by relative path (package boundary); `localDay` relies on the `en-CA` ISO format [event-card-grid-dummy-date-entry.ts, dummy-date-label.ts:47] — deferred, in the story's file plan / low risk

Patches applied 2026-12-23 (round 1): domain `isRealCalendarDay`, order check, `isDummyDateLabelActive` guard; new `selectCardDisplaySchedule` (venue-day row choice, `EventListView` uses it, `selectDisplaySchedule` and the backend sort unchanged) with 100% domain coverage; pill test now uses a date 3 days out (normal pill "Friday"); clock reset in `beforeEach`/`afterEach`; `Object.hasOwn` on the stage key; timeline and card pinned together in `EventScheduleTimeline.test.tsx`; story ticks re-marked. The browser-proof assertions rewritten in this round (`manifests-proof.spec.ts`: measured distance order, distance is the part cut, any number of text nodes) were typechecked but NOT run, and CI does not run the visual-audit browser specs. Passing here: domain (100% coverage, badge current), ui, web and visual-audit unit tests, ui lint; `apps/web` tsc has 56 errors, none in files of this story.

Dismissed as noise or decided: 11 (pill "Upcoming" until the flagged row's last day is the owner's answer; keys exist in both locales with a parity ratchet; fields are already requested; six call sites confirmed; copy chosen by the owner; label bidi/RTL not in en/id; template-literal date carries `Z`).

## Dev Notes

### Current code state, what changes, and what must be preserved

- **`packages/ui/src/features/events/EventCard.tsx` (UPDATE).** Today: `startDate`, `endDate`, times, `eventTimezone` come from `EventListView`; `activeTimezone = useEventTimezone(timezone, eventTimezone)`; one `now = new Date()` per render; `dateBoxLine = formatEventCardDateBoxLine(...)`; TILL text (`started` and an end day after today); `{text, variant} = formatEventStatus(...)`; `metaLine = [[tillBadgeText, dateBoxLine].join(' '), distance].join(' • ')`, rendered in `<span data-event-card-meta className="min-w-0 truncate font-mono font-bold text-muted-foreground {EVENT_CARD_META_TEXT_SIZE_CLASS}">` in the right half of the info row (`flex flex-wrap items-center justify-between`); the left half holds `EventCardStatusBadge` and `EventCardRepeatBadge`. **Changes:** `metaLine` and the status text while the label shows. **Preserve:** the favorite sibling, the link, the footer, the loading skeleton, the repeat badge tooltip hooks (called before the `loading` return: keep hook order), the `variant`/`prominentPoster`/`nearbyBadgeThreshold` accepted-and-ignored props.
- **`packages/ui/src/features/events/EventListView.tsx` (UPDATE).** `displaySchedule = selectDisplaySchedule(event.schedules)` (flagged-rows mode: only `isDisplay !== false` rows, dates from `displayStartDate` / `displayEndDate`); `startDate` is `displayStartDate ?? eventStartDate` (for a registration row that is the **end** of registration: `display_start_date = COALESCE(event_end_date, event_start_date)` for `registration`, `event_start_date` otherwise; `display_end_date` is `event_end_date` for every stage but `registration`, NULL there; migration `0106`). `mergedProps = {...derivedProps, ...getCardProps(event)}` (the six callers add `distanceKm`, favorites and `href`). **Change:** one new derived prop. **Preserve:** the display-schedule rule shared with the backend ORDER BY (`selectDisplaySchedule`, keep both in sync: this story does not edit it).
- **`packages/domain/src/events/compute-display-flags.ts` (READ ONLY).** Derives `isDisplay`; `displayIsDummy` is the generated column `is_display AND stage NOT IN ('event','other')`. The card never recomputes it.
- **`apps/web/src/features/events/mapper.ts` (READ ONLY, the owner's reference).** It maps `displayIsDummy` for the detail page (`dummyDateSentence`); the list reaches the card through `EventListView`'s `EventListViewScheduleShape` (`EventListView.types.ts` already has `stage`, `displayStartDate`, `displayEndDate`, `displayIsDummy`), so no mapper change is needed. `EventScheduleTimeline.tsx` (detail page, done, **do not edit**) holds the private `isDummyRow` and `dummyDay`; Task 1 re-states the day rule in the domain with a test that pins the two to the same table (a follow-up may let the timeline import the domain function; not in this story, because the detail page is out of scope).
- **The six call sites** pass `cardLabels` inline (`tEventCard('statusUpcoming')`, ...): `app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `posts/.../events/post-events-content.tsx`, `archive/archive-content.tsx`. The calendar cards (`WeeklyCalendarView`, `EventCardCompact`, `EventCardCalendarGridItem`) are other components and stay as they are.

### What is decided and must not be re-asked

All of it is in the decisions file: the placement, the clipping, the pill ("Upcoming" always), the last-day rule (venue time zone, through the whole last day), the English strings with the "Nov 6" format, the Indonesian strings unchanged, the verification trio, screenshots after the visible element. The shape of the code (domain function, resolver prop, one shared helper) is this story's design and follows the existing pattern of `dummyDateSentence` (resolver supplied by the caller, no English fallback in the component).

### Architecture & UX Gate Findings

- Epic 11 readiness report is swept (`epic-readiness/epic-11-readiness.md`, `swept: true`): Gate 1 and Gate 3 are cited from it, not re-run. Finding G1-1 (GraphQL fields for the new columns) is closed by Story 11.13; `coreEventName` is never exposed. No new API surface, no database access from the frontend, no new infra: no Gate 1 gap. The lightweight guard found nothing the sweep did not anticipate (no new service, entity or infra dependency; i18n, `packages/domain` and the card exist).
- **Gate 2 (run for this story, Freya lens): No gap found.** `EventCard` already exists and is reused at six call sites; this story adds one conditional text variant inside one existing line, no new component and no new media, loading or error state. `getDummyDateLabelParts` and `isDummyDateLabelActive` are non-trivial pure functions with a single consumer, sized for a Light story. Residual risks the gate named, handled here: (1) two date signals: the card has no date box any more, only the one mono line, so the label cannot contradict a second date; (2) logic duplicated with Story 11.25: the same day rule is pinned by a test (Task 1.2) and the shared rule lives in the domain; (3) accessible name: the screen-reader case checks the text of the meta line (AC 6); (4) edge cases of the date logic are unit tests (Task 1.2), not only the browser case; (5) pill and label share one `now` and one zone (AC 3).
- Reusable pieces: the pure function goes in `packages/domain/src/events/` (reusable, React-free, Intl only: frontend-safe in practice, no ORM or Node module); the UI change stays in the existing `packages/ui` `EventCard`; no new `packages/ui` component.
- No cloud or external service: `SETUP_WALKTHROUGH.md` needs no step.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch found. `schedules.stage` (text with a CHECK), `display_start_date`, `display_end_date` (date, generated), `display_is_dummy` (boolean, generated) reach the card as `stage?: string | null`, `displayStartDate?: string | null` (`YYYY-MM-DD`), `displayEndDate?: string | null`, `displayIsDummy?: boolean | null` in `EventListViewScheduleShape` (`EventListView.types.ts`, from the generated `apps/web/src/generated/graphql.ts`); the four list documents already request them (`queries.graphql`, ratcheted by `queries.graphql.test.ts`).
- Impacted fields/contracts: the new `EventCardProps.dummyDate` and `EventCardLabels.dummyDateLabel` (TypeScript only); the input and output types of `getDummyDateLabelParts` and `isDummyDateLabelActive` in `packages/domain`.
- Required DB migration changes: No changes required.
- Required TypeScript type changes: the two optional props above and the domain function's types; the GraphQL schema and codegen output do not change (a change there makes the story Full: stop and ask the owner).
- Backward compatibility and rollout notes: both new props are optional; a caller that passes neither keeps today's card. Ship order: web only, one pull request, no deploy order.
- Verification checks: domain unit tests (Task 1.2), `EventListView` test (Task 3.2), card tests (rendered label, normal line after the last day, pill text), locale parity test, the browser check and the a11y cases.

### State, loaders, analytics, i18n, boundaries

- **State:** none new. The label is derived from props and the card's own `now`; no Server State, URL State or Client Global State is added (React Query, nuqs and zustand stay in `apps/web`, untouched).
- **Loaders:** no asynchronous process; the card's loading skeleton is unchanged (Non-Blocking skeleton rule: the skeleton does not mirror the info row's text, so no skeleton change).
- **Analytics (AD-5):** no new user interaction; no PostHog event.
- **i18n (AD-6), locale keys** (next-intl, namespace `EventCard`, ICU `{date}`):
  - `en`: `dummyDateLabelRegistration` "Reg. by {date}", `dummyDateLabelAnnouncement` "Notice {date}", `dummyDateLabelPreparation` "Pickup {date}", `dummyDateLabelSubmission` "Due {date}".
  - `id`: `dummyDateLabelRegistration` "Daftar s/d {date}", `dummyDateLabelAnnouncement` "Pengumuman {date}", `dummyDateLabelPreparation` "Ambil kit {date}", `dummyDateLabelSubmission` "Submit s/d {date}".
  - The pill text reuses the existing `EventCard.statusUpcoming` ("Upcoming" / "Akan Datang"). The detail-page keys (`EventDetailsPage.dummyDate*`) are different, longer sentences and are not reused.
- **Package boundaries:** `packages/domain` gets only the pure function (no React, no DB/ORM, no Node-only module); `packages/ui` imports it from `@festgrid/domain/events` (it already imports types from there) and gets labels through props; `useTranslations` stays in `apps/web`; no zod, ajv, firebase or test-framework change.

### Locale and date detail the dev must get right

- A `YYYY-MM-DD` value is a calendar day, not an instant: format it with `timeZone: 'UTC'` (as `EventScheduleTimeline.formatDisplayDay` does), or the day shifts by the viewer's offset. Catch a bad value and fall back to no label (the normal date line), never throw.
- "Today" for the last-day check is the local date of `now` in the active (venue) time zone; compare `YYYY-MM-DD` strings (they sort like dates). A missing or invalid zone falls back to the runtime zone, as `getLocalDateInTimezone` does.
- The Indonesian short month comes from `Intl` ("Okt" for October); do not hand-write month names. Assert the strings in tests with a fixed locale and date ("Nov 6" for `en`, "6 Nov" for `id`).
- The card freezes no clock itself: tests pass `now` through the existing fake-timer pattern of `EventCard.test.tsx`.

### Verification notes (browser proof comes from CI only)

- No prototype frame shows a flagged-date state, so the owner's placement is the contract (`prototypes/neobrutalism/` approved 2026-12-20; `prototypes/registration-cta/event-card/grid-card-owner-layout.html` is NOT authoritative for colour or markup, A-8). The prototype-parity skill (`.claude/skills/prototype-parity/`) applies to the ledger entry only.
- If the browser suites cannot run in the sandbox, the root opens an early draft pull request so CI runs them; the CI result is the proof.
- `scope:classify` (`packages/visual-audit`) on each file before editing it. Expected: tier 1 or 2 (a new state of an existing component). Tier 3 or 4: stop and ask the owner.

### Previous story intelligence

- **Story 11.25 (done, same surface family):** introduced `dummyDateSentence` as a caller-supplied resolver with no English fallback, `isDummyRow` (`displayIsDummy` and stage not `event`/`other`) and `dummyDay` (window stages end day, others start day), and added the dummy sentence to the a11y suites. Follow the same pattern; the detail page is not edited here.
- **Story 11.13 (done):** `displayIsDummy` is generated in Postgres, so the frontend never recomputes it; `EventListViewScheduleShape` already carries all four fields.
- **PR #367 (neobrutalist grid card):** the card is one layout; text sizes come from `EVENT_CARD_META_TEXT_SIZE_CLASS` and siblings; the registered gate `event-card-grid-prototype-parity.ts` compares the card at 177 px against `grid-mobile-2col.html` with a ledger of pinned deviations. Add the flagged state without changing any existing ledger entry.
- Recent commits are slice-C4 decisions and merges; no overlapping code change.

### Project Structure Notes

- New files: `packages/domain/src/events/dummy-date-label.ts` and its test; `apps/web/src/features/events/dummy-date-card-label.ts` and its test; in `packages/visual-audit/manifests/` one manifest (`event-card-grid-dummy-date-label.ts`) with its own client entry (`client-entries/event-card-grid-dummy-date-entry.ts`, built because the existing harness passes only plain data and cannot carry the card's several cases), plus a ledger entry in the existing parity file. Everything else is an edit of an existing file. No variance from the unified structure.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.14", "Sync 2026-12-23"; "Story 11.13"; "Story 11.25"]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4.md` "Story 11.14" and the four relayed answers of 2026-12-23]
- [Source: `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md` "Neobrutalist grid card", "Planned: grid card redesign" (decision 5)]
- [Source: `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` Accessibility Floor, "Planned: Epic 11 and Epic 12 surfaces" A-1 to A-10]
- [Source: `_bmad-output/project-rules/frontend-ui.md` the grid-card bullet; `_bmad-output/project-rules/testing.md` the prototype parity gate]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` G1-1]
- [Source: `packages/database/migrations/0106_add_stage_display_columns.sql`; `packages/domain/src/events/selectDisplaySchedule.ts`; `packages/ui/src/features/events/EventScheduleTimeline.tsx`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight: Epic 11 and Epic 12") and `_bmad-output/project-rules/frontend-ui.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine (`_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-5 analytics (no event), AD-6 i18n, AD-19 UI/GraphQL type separation, AD-26 visual audit; no AD-17/AD-58 change)
- [x] Infrastructure docs (`docs/infrastructure/index.md`: frontend only, no change)

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - NEW `packages/domain/src/events/dummy-date-label.ts`, `dummy-date-label.test.ts`; EDIT `packages/domain/src/events/index.ts`.
  - EDIT `packages/ui/src/features/events/EventCard.tsx`, `EventCard.types.ts`, `EventCard.test.tsx`; EDIT `EventListView.tsx` and a display-fields test.
  - EDIT `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`; EDIT `apps/web/src/a11y/wcag-automated.test.tsx`; `apps/web/e2e/a11y.spec.ts` only if it lists card states.
  - NEW `apps/web/src/features/events/dummy-date-card-label.ts` and test; EDIT the six call sites; EDIT `apps/web/locales/en.json`, `id.json`.
  - NEW manifest `event-card-grid-dummy-date-label.ts` and client entry in `packages/visual-audit/manifests/` (+ `index.ts`, `manifests-proof.spec.ts`); EDIT `event-card-grid-prototype-parity.ts` (a second registered entry with the flagged props and three live-only ledger rows) and `client-entries/event-card-grid-entry.ts` (passes the real resolver).
  - EDIT `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md` (new EN strings), `_bmad-output/project-rules/frontend-ui.md` (one sentence).
  - Never touch: Stories 12.5a, 12.4a, 12.6, 11.27, 11.28, 11.29; the detail page; the filter and drawer; any API or database file; prototype files in `design-artifacts/`.
- **Rule Mapping:** pure rule in `packages/domain` (Code Organization rule, no React/ORM); UI only in `packages/ui` `EventCard` (no fork, changed through `EVENT-CARD-DESIGN.md`); token colours only and `EVENT_CARD_META_TEXT_SIZE_CLASS` (frontend-ui A-1 to A-10, owner decision 2026-12-21); EN + ID in one change (AD-6, locale parity ratchet); no new colour pair (`token-contrast.test.ts` untouched); card link and favorite not nested; no GraphQL change (Light tier); resolver prop with no English fallback (the `dummyDateSentence` pattern); parity ledger pinned, never widened (testing.md).
- **Verification Plan:** domain unit tests at 100%; card, list and helper tests; locale parity test; the three a11y suites plus the web axe suite, `a11y-baseline.json` empty; `scope:classify` before each edit; visual-audit browser check at 140, 160, 175 px and the parity ledger run in CI (`parity:report`); lint and types for the four packages through `run-check.ts`; screenshots for the owner (Task 8).

## Pre-Coding Approval Gate

Not delegated: the owner answers it (decisions file, 2026-12-23).

- [x] Scope confirmation
- [x] Architecture and boundary confirmation
- [x] Testing plan confirmation
- [x] Explicit human approval state: **approved by the owner on 2026-12-23**, answer "Approve" in a popup of the root session `root C4 2026-12-23` that showed the scope, the date rules, the pill, the code shape and the tests (request gate-11.14-1798024632593-1). Not a merge approval; not an approval of the status `done`.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gate 1 and 3: swept report, no gap; Gate 2: no gap found; no prerequisite story was added)

## Testing Requirements

- [x] Unit tests: `getDummyDateLabelParts` / `isDummyDateLabelActive` (Task 1.2), the shared label helper, `EventCard` (label shown with and without distance, EN and ID strings, last day still shown, day after shows the normal line and normal pill, pill "Upcoming" while shown, `event`/`other`/non-dummy never labelled, no resolver means no label), `EventListView` (the prop reaches the card)
- [x] Integration tests: locale parity (`locales.test.ts`); the web axe suite with a flagged card; `queries.graphql.test.ts` stays green (no document change)
- [x] A11y tests: axe, keyboard and screen-reader suites in `packages/ui/src/a11y/`; `a11y-baseline.json` stays empty
- [ ] E2E tests (the CI part is NOT done here; the visual-audit check ran in the sandbox before the code review only, see Dev Agent Record; CI does not run the visual-audit specs): the browser axe run of `apps/web/e2e/a11y.spec.ts` (CI), the visual-audit check at 140, 160 and 175 px and the parity run: no horizontal overflow, label whole at 175 px, label before the distance, only the distance cut

## Deliverables Checklist

- [x] The pure domain rule and its tests
- [x] The label on the grid card (EventCard, EventListView, six call sites, shared helper)
- [x] EN and ID copy and a green locale parity test
- [x] A11y cases in the four suites
- [x] Browser check at 140, 160, 175 px and the live-only ledger entry
- [x] `EVENT-CARD-DESIGN.md` and `frontend-ui.md` updated
- [ ] Screenshots for the owner (390, 360, 320 px, light and dark, fictional data) or an honest "NOT done" — NOT done

## Out of Scope

- The date box, the TILL tag, the footer left and right slots, the green performers area (superseded, never built).
- The detail page (Story 11.25, done; only touch if a test shows it broke), a refactor of `EventScheduleTimeline` to import the domain rule (a possible follow-up).
- The compact card, the calendar cards, the filter and drawer, the action bar and event page (Story 12.5a, slice C6c), the registration sheet and its frames (12.4a, 12.6, slice C6), Stories 11.27, 11.28, 11.29.
- Any GraphQL, database, API or auth change (the story escalates to Full if one is needed: stop and ask), `design-artifacts/` prototype files, local slices L1, L2b, L7, L9.
- No Gate 1/2/3 gap was found, so no prerequisite story key was added.

## Definition of Done

- [x] AC satisfaction
- [ ] Required tests passing (new and touched suites: pass in the sandbox after the review patches; NOT proven: the visual-audit proof spec as rewritten in the code review has not been run; the grid-card parity entries, incl. the new live-only ledger rows, were run in the sandbox only and are red there on 7 icon differences; CI runs neither; this file records no result of `a11y.spec.ts`)
- [x] Lint and type checks passing for touched packages
- [x] Accessibility: the flagged card has a case in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), no control is added, and `_bmad-output/project-rules/frontend-ui.md` "Accessibility" rules 1 to 8 hold (token colours, no nesting, size classes)

## Completion Status

- [x] Implemented 2026-12-23 and set to `review`; the Pre-Coding Approval Gate was approved by the owner on 2026-12-23. Set to `done` the same day on the owner's answer (see Change Log). Still open: no result of the browser axe run of `apps/web/e2e/a11y.spec.ts` is recorded here; the two grid-card parity tests show 7 icon-box differences in the sandbox that the existing entry shows too, and CI does not run them. Manual visual checks (320 to 1280 px) are NOT done. Not merged: the owner decides.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (story creation; implementation by `bmad-dev-story`)

### Debug Log References

- `scope:classify` before editing: `EventCard.tsx` and `EventCard.types.ts` tier 2 (component-wide); **`EventListView.tsx` tier 3 (shared primitive, 6 consumers at the threshold of 6)**. Stopped and asked the owner: **approved 2026-12-23** (popup of this session, "Yes, edit it": only the one derived `dummyDate` prop and a test, no layout, class or other behaviour change).
- Chrome: Playwright's pinned Chromium is not installed here, so browser runs used `/usr/bin/google-chrome` (`parity:report --chromium-path`, and a throwaway Playwright config that was deleted again).
- `parity:report` on the existing `event-card-grid:prototype-parity-mobile-2col:390x300` shows **7 unrecorded differences before and after this change** (venue-icon and highlight-icon boxes, highlight x: the prototype's Font Awesome `<i>` has no glyph offline). Not caused by this story and not hidden in the ledger; CI is the proof for those.
- Full `run-check.ts --kind test`: **34 failures, all `[infrastructure]` (`FestgridBackendStack` CDK bundling tests)**. The same 34 fail on a clean tree with this work stashed, and `test-baseline.json` does not list them (it records an older state): not caused by this story. `apps/web` `tsc --noEmit` also lists type errors in existing test files (e2e specs, `post-events-content.test.tsx`, ...); none is in a file this story touched. **Backend: NOT conclusive here.** In the full run 2 of 13 turbo tasks failed (infrastructure, and one more that `run-check.ts` did not name); a standalone `--filter backend` run hit the 20-minute cap and was killed, so the two known baseline failures (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) could not be compared one by one. This story changes no backend file; its only shared change is one new export in `packages/domain`, whose own suite passes.

### Implementation Plan

- Pure rule in `packages/domain` (`getDummyDateLabelParts`, `isDummyDateLabelActive`, Intl only, `en-CA` formatting for a sortable `YYYY-MM-DD`); the card reads one `now` and the card's active zone for the label and the pill; `EventListView` derives `dummyDate`; the text comes from a caller resolver (`EventCardLabels.dummyDateLabel`) built by one shared helper (`buildDummyDateCardLabel`) spread into the six `cardLabels`.

### Completion Notes List

- Task 1: `packages/domain/src/events/dummy-date-label.ts` + `dummy-date-label.test.ts` (14 tests; file at 100% lines, branches, functions; `pnpm --filter @festgrid/domain test` 2702 pass, coverage badge current). Exported from `events/index.ts`.
- Task 2: `EventCard.tsx`, `EventCard.types.ts` (`dummyDate`, `labels.dummyDateLabel`); 10 new card tests (EN and ID strings per stage, label before distance and alone, no repeated date, last day still shown in the venue zone, normal line and pill after, venue zone vs viewer zone, no resolver or no label or bad day means the normal card, link and favorite not nested). The pill is `statusUpcoming` in the `default` variant.
- Task 3: `EventListView.tsx` derives `dummyDate` (owner-approved tier 3 edit); 3 tests in `EventListView.display-fields.test.tsx`.
- Task 4: four keys in `en.json` and `id.json` under `EventCard`; `apps/web/src/features/events/dummy-date-card-label.ts` + test over the real message files; spread into the six call sites. `locales.test.ts` green.
- Task 5: flagged-state cases in `packages/ui/src/a11y/` (axe, keyboard, screen reader: the reader hears the label and the distance and "Upcoming", never the plain date) and in `apps/web/src/a11y/wcag-automated.test.tsx` (real EN and ID strings). `a11y-baseline.json` stays `{}`. No `e2e/a11y.spec.ts` change (it lists no card states).
- Task 6: new entries `event-card-grid:dummy-date-label:{140,160,175}px` (`manifests/event-card-grid-dummy-date-label.ts`, client entry `event-card-grid-dummy-date-entry.ts` mounting the real card, the real resolver and the shipped strings; 8 cases per width), checks in `manifests-proof.spec.ts`. **Ran in the sandbox in real Chrome with the assertions as first written, before the code review: all three passed** (no horizontal overflow of the card or page, label before the distance, label whole at 175 px, and at 160 and 140 px the label is whole and only the distance is cut). Parity ledger: `event-card-grid:prototype-parity-mobile-2col-dummy-date:390x300` renders the same frame with the flagged props and records three **accepted, live-only** rows (status width and fill, meta width), pinned, citing the owner decision of 2026-12-23; the existing entry and its ledger are unchanged (`buildEventCardGridParityEntry` got an optional `props` argument; `event-card-grid-entry.ts` now also passes the real resolver, which has no effect on a state without `dummyDate`). In this sandbox both grid-card parity tests fail only on the 7 sandbox icon differences above.
- Task 7: `EVENT-CARD-DESIGN.md` (new English strings, date format, banner and heading say the label is built, Sync line), `frontend-ui.md` (one grid-card sentence). `docs/infrastructure/` unchanged (no service, queue, Lambda, scraper, database or library).
- Task 8: NOT done. Nothing in the repository or CI shows the screenshots of the label (390, 360 and 320 px, light and dark), so none is counted. Manual visual checks 320 to 1280 px are NOT done.
- Task 9: `run-check.ts` lint and build unfiltered: pass (8 of 8 tasks each). Tests: all of `domain`, `ui`, `web`, `visual-audit` and the rest pass; pre-existing failures listed in the Debug Log; backend not conclusive, see there. Verification Plan commands run: domain tests, card/list/helper tests, locale parity, the three a11y suites plus the web axe suite, lint and build, the visual-audit browser check.
- **Where the code and an acceptance criterion differ (recorded, AC text unchanged):** (1) AC 1 writes the end-day fallback as `displayEndDate ?? eventEndDate ?? displayStartDate`; the code adds `?? eventStartDate` at the end, exactly as `dummyDay` of `EventScheduleTimeline` does (`displayStartDate ?? eventStartDate` as the start), so the card and the detail page cannot disagree; it differs from the AC wording only when `displayStartDate` is null. (2) AC 4 says the label sits "on the right of the info row". In the real browser the pill and the mono line wrap onto two rows whenever they do not fit side by side (the row is `flex-wrap`, as before this story), so at every width tested the line sits on its own row under the pill, left-aligned; the clipping numbers the owner accepted (4 to 10 px of the distance at 160 px, the distance cut at 140 px) are exactly those of the wrapped line. Not redesigned, as decided. (3) Tests of Tasks 1 to 3 were written together with the code, not run red first.
- Not done: CI proof of `apps/web/e2e/a11y.spec.ts`; a green run of the grid-card parity tests (CI does not run them); manual visual checks 320 to 1280 px. Nothing was merged. The story was at `review` when these notes were written and was set `done` afterwards (see Change Log).

### File List

- `packages/domain/src/events/dummy-date-label.ts` (new)
- `packages/domain/src/events/dummy-date-label.test.ts` (new)
- `packages/domain/src/events/index.ts`
- `packages/domain/src/events/select-card-display-schedule.ts` (new)
- `packages/domain/src/events/select-card-display-schedule.test.ts` (new)
- `packages/ui/src/features/events/EventCard.tsx`
- `packages/ui/src/features/events/EventCard.types.ts`
- `packages/ui/src/features/events/EventCard.test.tsx`
- `packages/ui/src/features/events/EventListView.tsx`
- `packages/ui/src/features/events/EventListView.display-fields.test.tsx`
- `packages/ui/src/features/events/EventListView.display-schedule.test.tsx`
- `packages/ui/src/features/events/EventScheduleTimeline.test.tsx`
- `packages/ui/src/a11y/wcag-automated.test.tsx`
- `packages/ui/src/a11y/wcag-keyboard.test.tsx`
- `packages/ui/src/a11y/wcag-screen-reader.test.tsx`
- `apps/web/src/a11y/wcag-automated.test.tsx`
- `apps/web/src/features/events/dummy-date-card-label.ts` (new)
- `apps/web/src/features/events/dummy-date-card-label.test.ts` (new)
- `apps/web/locales/en.json`
- `apps/web/locales/id.json`
- `apps/web/src/app/[locale]/home-content.tsx`
- `apps/web/src/app/[locale]/home-content.test.tsx`
- `apps/web/src/app/[locale]/feed/feed-content.tsx`
- `apps/web/src/app/[locale]/favorites/favorites-content.tsx`
- `apps/web/src/app/[locale]/[platformSlug]/[username]/account-content.tsx`
- `apps/web/src/app/[locale]/posts/[platformSlug]/[postType]/[platformPostId]/events/post-events-content.tsx`
- `apps/web/src/app/[locale]/archive/archive-content.tsx`
- `packages/visual-audit/manifests/event-card-grid-dummy-date-label.ts` (new)
- `packages/visual-audit/manifests/client-entries/event-card-grid-dummy-date-entry.ts` (new)
- `packages/visual-audit/manifests/client-entries/event-card-grid-entry.ts`
- `packages/visual-audit/manifests/event-card-grid-prototype-parity.ts`
- `packages/visual-audit/manifests/index.ts`
- `packages/visual-audit/manifests-proof.spec.ts`
- `design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md`
- `_bmad-output/project-rules/frontend-ui.md`
- `_bmad-output/implementation-artifacts/11-14-redesign-the-grid-card-card-part-only.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `_bmad-output/implementation-artifacts/backlog.yaml`
- `_bmad-output/implementation-artifacts/deferred-work.md`
- `_bmad-output/planning-artifacts/epics.md`

### Change Log

- 2026-12-23: Status `review` to `done` by the root session on the owner's answer (popup of `root C4 2026-12-23`: "Set done, finish"), after the nine review patches. Still open at that time: manual checks 320 to 1280 px NOT done; the visual-audit browser specs ran in the sandbox only; no merge.

- 2026-12-23: Story 11.14 implemented: short dummy-date label by stage on the grid card (domain rule, card, list derivation, EN and ID copy, shared resolver helper at six call sites), a11y cases, visual-audit browser check at 140, 160 and 175 px, live-only parity ledger entry, design and rules docs. Status `ready-for-dev` to `review`.
