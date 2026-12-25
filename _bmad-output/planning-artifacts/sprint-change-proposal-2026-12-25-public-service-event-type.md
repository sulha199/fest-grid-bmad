---
backlog_id: CC-261225-sda
---

# Sprint Change Proposal: a Public Service event type, set from the post-extraction call

Date: 2026-12-25. Trigger: owner request of 2026-12-25 ("saya ingin menambahkan type baru public announcement sebagaimana di
backlog ... sebelum backfill", then "public service saja"), from backlog row `IDEA-261224-td8`. Mode: incremental (the owner
reviewed the edit proposals one by one). Scope classification: **Moderate** (three new stories in Epic 11, one new local slice,
one new boolean field in the post-extraction call, one new `EventType` value, no migration, no main-prompt change).

## 1. Issue summary

Some posts are notices, not events: a mobile SIM service, a road closure, a vehicle-tax discount, a toll road opening. Today
they are typed by the main prompt as `OTHER`, `PROMOTION` or `CIVIC`, so a visitor cannot filter on them and the type list says
nothing about them. The owner wants a `PUBLIC_SERVICE` type, and wants it **before the taxonomy backfill** (Story 11.29, slice
L9) so that the backfill does not have to be repeated.

The owner also asked for a `Youth & Student` category in the same sitting. **Dropped by the owner on 2026-12-25** ("public
service saja"); recorded as a skipped child row. Reasons we gave: a category by audience breaks the AD-44 convention that
categories are audience-neutral (`FAMILY_AND_KIDS` and `PARENTING` are the existing exceptions), it overlaps `EDUCATION` and
`CAREER`, it needs the main prompt and the replay gate, and a 26th category worsens `IDEA-261221-sqm` (25 categories already
pass AD-44 Rule 9's 24).

Evidence read for this proposal (code, no production data): `packages/shared-types/src/index.ts` (`EventType`,
`CODE_DERIVED_EVENT_TYPES`), `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` (the main prompt offers only
types that are not code-derived), `post-extraction-prompts.ts` and `post-extraction-call.ts` (the second call, arms S and X, its
`participationMode`), `packages/domain/src/events/apply-participation-mode-to-types.ts`, `compose-highlight.ts`, and the web
lists that read `Object.values(EventType)`.

## 2. Impact analysis

- **Epics:** Epic 11 gains Stories 11.38, 11.39 and 11.40. No story of Epic 11 or 12 is removed or reordered. Story 11.29 (the
  backfill) waits for Story 11.39's deploy; Story 11.34 (month-only extraction) stays after Story 11.29.
- **Prompts and fingerprints:** the **main** fingerprint does not move: a code-derived type is left out of the main prompt and
  schema (`promptEventTypes`). The **second call** moves (`secondS` and `secondX` fingerprints: one new boolean field, required
  in both arms), so it passes the AD-61 replay gate. The tier call must not move; if it does, the story stops and asks.
- **Why a boolean and not a new `participationMode` value:** `participationMode` has one value per event, so an event is a
  discount (`spend`) **or** a notice, never both; the owner wants a vehicle-tax discount to be `PROMOTION` and `PUBLIC_SERVICE`
  together ("sebaiknya keduanya"). A separate boolean adds the type and removes nothing. The owner asked for a POC first so the
  call is precise; Story 11.38 is that POC and compares the boolean (candidate A) with a seventh mode value `inform`
  (candidate B).
- **Display (owner decision 2026-12-25): mixed.** A `PUBLIC_SERVICE` event appears in the grid like any event, with the type
  label. The list query, the discovery ranking and `compute-display-flags` do not change (a test pins it). Showing these apart
  stays a possible later step (child row).
- **Architecture:** AD-44 Rule 11 gains a planned paragraph (`PUBLIC_SERVICE`, code-derived, set from the second call's
  `publicService` field). AD-61 note: the second call is gated when a field is added.
- **PRD:** the `EventType` block gains `PUBLIC_SERVICE` marked planned; one sentence in the section that describes the second
  call's matching inputs (the new field is a matching input and is never exposed, AD-60).
- **UX/web:** label EN "Public Service", ID "Layanan Publik" (labels are never held); the filter and correction-form lists hold
  the value (`HELD_INPUT_ENUM_VALUES`) until the API has deployed (web deploys 2.5 to 3 minutes before the API), lifted by
  Story 11.40. The AI filter prompt holds it too (`AI_FILTER_HELD_ENUM_VALUES`), re-enabled with `IDEA-261224-oac`.
- **Database:** none. `events.types` is `text[]`; `eventTypeEnum` is not edited (the `drizzle-kit generate` trap noted in Story
  11.27). No migration.
- **Backfill (owner decision 2026-12-25: one backfill):** Story 11.29 (slice L9) gains a fourth target group **G4** for
  `PUBLIC_SERVICE` and waits for Story 11.39's deploy, so one reading, one set of counts and one go-ahead per apply serve all four
  values. G4 is a plain addition (it narrows no existing type): it is picked from stored fields by a cue list that Story 11.38's
  read-only keyword count produces. The cost is a later L9: it now waits for the POC, the gate and the deploy.
- **Overlap settled:** `CIVIC` stays "town halls, public forums" (events people attend); `PUBLIC_SERVICE` is a notice or
  service. They may coexist on one event. `CIVIC_AND_COMMUNITY` (category) is unchanged. The name `ANNOUNCEMENT` is not used
  (it is a schedule/activity stage in Story 11.32 and AD-63).

## 3. Recommended approach

**Direct adjustment** (new stories inside Epic 11). Effort: medium (Story 11.38 small, Story 11.39 the size of a second-call
field change with a gate, Story 11.40 small). Risk: the model over-calls `publicService` on promotions that merely mention a
government body, and under-calls on discount posts; the POC measures both before anything is built. Timeline: Story 11.38 can
start now (local, read-only); the rest follows its verdict.

## 4. Detailed change proposals (all approved by the owner, 2026-12-25)

1. **`epics.md`: Stories 11.38, 11.39, 11.40** (new, after Story 11.37), and an "Added 2026-12-25" paragraph in Epic 11's
   header block.
2. **`sprint-status.yaml`:** three rows, `backlog`.
3. **`epic-11-12-execution-slices.md`:** new slice **L15** (local; steps 11.38, 11.39, 11.40; needs nothing), L9 `needs: [L15]`
   with a note, and the Epic 11 change bullet.
4. **`festgrid-architecture-spine.md`:** AD-44 Rule 11 planned paragraph.
5. **PRD:** `EventType` block `PUBLIC_SERVICE` planned.
6. **`project-rules/backend-database.md`:** "Event types" planned note.
7. **`backlog.yaml`:** this proposal's row `CC-261225-sda`; children (below); notes on `IDEA-261224-td8`, `IDEA-261224-oac`
   and `IDEA-261221-85h`.
8. **`epics.md` Story 11.29:** group G4 for `PUBLIC_SERVICE`, its write rule, and the dependency on Story 11.39's deploy.

Children carved out: display apart from events (backlog); a separate backfill of `PUBLIC_SERVICE` (skipped: folded into Story
11.29 as group G4); the `Youth & Student` category (skipped, owner 2026-12-25); a mode value `inform` instead of
the boolean is not a row (candidate B of the POC, decided by its verdict).

## 5. Implementation handoff

Moderate: slice L15 (local: the POC reads production posts through the read-only route with the owner's go-ahead per step, the
replay gate runs on the owner's Gemini key). Stories 11.38 (Small), 11.39 (Full), 11.40 (Small, web only). Success: the POC
verdict is recorded before 11.39 starts; the second-call gate passes with the main and tier fingerprints unchanged; the web
offers the type only after the API deploy; Story 11.29 runs after 11.39 is deployed.

## 6. Decisions, assumptions, open questions

- **Decided (owner):** type only; no `Youth & Student`; display mixed; a vehicle-tax discount may be `PROMOTION` and
  `PUBLIC_SERVICE` together; POC of the second call before the build; no category added.
- **ASSUMPTION A1:** the enum value is `PUBLIC_SERVICE` (EN "Public Service", ID "Layanan Publik"), not `ANNOUNCEMENT` or
  "Public Announcement" (the word `ANNOUNCEMENT` is already a stage).
- **ASSUMPTION A2:** `publicService = true` adds the type and removes none (so no change to `COMPETITION` or `ACTIVITY`).
- **Decided (owner, 2026-12-25) D6:** the `PUBLIC_SERVICE` backfill is group G4 of Story 11.29, not a separate pass (the earlier assumption that it would be skipped as too small was withdrawn).
- **OPEN Q-a (for the POC):** the thresholds (recall at least 80% on labelled positives, false positives at most 10% of the
  controls) are the proposal's; the owner may change them before Story 11.38 reads any result.
