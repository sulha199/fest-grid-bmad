---
backlog_id: CC-261221-kjd
---

# Sprint Change Proposal: the Activity type and the Parenting and Nature & Adventure categories

Date: 2026-12-21. Trigger: owner decisions of 2026-12-21 (taxonomy gaps seen in production tags). Mode: batch (the owner was not
available during the run; every decision below is the owner's or is listed under "Assumptions the owner should confirm").
Scope classification: **Moderate** (three new stories in Epic 11, three new slices, an AD-44 amendment marked PLANNED, a PRD enum
block marked PLANNED; no MVP change).

## 1. Issue summary

The taxonomy has no home for three kinds of events that the extraction meets every week:

1. **Participatory sport and outdoor activity.** A fun run, fun bike, mass workout (senam massal), hiking trip, camping weekend or
   beach clean-up is something people *do*, with no ranking of winners. `EventType` has no such form, so the model picks the nearest
   one, `COMPETITION`. A visitor who filters on Competition gets fun runs; the card highlight uses the competition ladder (prize
   first, "Juri" as the people label); and the display-flag rule for competitions (AD-58: a competition without a competition day
   counts its submission rows) applies to events that are not competitions.
2. **Content for parents.** Parenting seminars, pregnancy and baby classes, infant feeding (MPASI), child development (tumbuh
   kembang) and motherhood communities are filed under `FAMILY_AND_KIDS`, whose definition even names "parenting workshops". A
   parent looking for a parenting class and a family looking for a kids' play day are different visitors.
3. **Nature and adventure.** Hiking, camping, caving, bird watching, nature walks, stargazing and environment education have no
   category. The model files them under `SCIENCE_AND_ENGINEERING` (closest subject: "research", "nature"), under
   `SPORTS_AND_FITNESS`, or under `OTHER`.

Issue type: new requirement from the owner (product taxonomy), discovered by reading production tags. Evidence is the owner's own
reading of live events; no counts were taken in this planning run (no production access). Story 11.29's dry run counts the three
target groups before anything is read or written.

### Owner decisions (2026-12-21, recorded as given)

1. **New `EventType` `ACTIVITY`** (EN "Activity", ID "Aktivitas"): participants take part in the activity itself, with no ranking of
   winners. Deliberately broad (not `PARTICIPATORY_SPORT`) so it also holds hiking and camping. No indoor/outdoor split (a venue
   attribute, not a type). A race with ranked results, prizes for winners and race categories stays `COMPETITION`; a fun run, fun bike
   or mass class with no ranking is `ACTIVITY`; an event may carry several types.
2. **New `EventCategory` `PARENTING`** (EN "Parenting", ID "Parenting"): content aimed at parents. Events for children stay
   `FAMILY_AND_KIDS`; a family event with a parent talk may carry both. "Parenting workshops" leaves the `FAMILY_AND_KIDS` definition.
   Aliases: parenting, pengasuhan, ibu hamil, MPASI, tumbuh kembang, ibu dan bayi.
3. **New `EventCategory` `NATURE_AND_ADVENTURE`** (EN "Nature & Adventure", ID "Alam & Petualangan"): hiking, camping, caving, bird
   watching, nature walks, stargazing, environment and nature education. Competitive or scheduled sport keeps `SPORTS_AND_FITNESS`
   (co-tag allowed); commercial tours stay `TRAVEL_AND_TOURISM`; a clean-up as a cause may co-tag `CHARITY_AND_CAUSES`. Aliases:
   alam, petualangan, outdoor, pendakian, camping, wisata alam.
4. **Existing events are backfilled** by re-reading a narrow target set, locally, with the owner's go-ahead per apply, in the pattern
   of Story 11.15.
5. **Order:** the prompt and schema change waits for slice L2 (Story 11.2, the replay gate; Story 12.2); it ships only after a live
   interleaved A/B of six or more runs; the backfill waits until the taxonomy change is merged **and deployed**.

## 2. Impact analysis

### 2.1 Checklist record

| Item | Status | Finding |
|---|---|---|
| 1.1 Trigger | [x] | Owner decisions 2026-12-21; no single trigger story. |
| 1.2 Problem | [x] | New requirement: three gaps in the closed taxonomy (section 1). |
| 1.3 Evidence | [x] | Owner's reading of production tags; counts come from Story 11.29's dry run. |
| 2.1 Current epic | [x] | Epic 11 (extraction) can absorb it as three new stories; nothing done is reopened. |
| 2.2 Epic changes | [x] | Epic 11 gains 11.27, 11.28, 11.29; its Order line gains one step. 11.26 stays unused (see 2.3). |
| 2.3 Other epics | [x] | Epic 12: none. Epic 13 (Event Groups): none (groups do not read types or categories). |
| 2.4 New or obsolete epics | [N/A] | None. |
| 2.5 Order | [x] | After slice L2; the web offer after the API deploy; the backfill after deploy (section 5). |
| 3.1 PRD | [!] | The `EventType` and `EventCategory` blocks of section 4.1; applied now, marked PLANNED (section 4.4). |
| 3.2 Architecture | [!] | AD-44 Rules 3, 5, 7, 9 amended and a new Rule 11 for `EventType`; applied now, marked PLANNED (section 4.5). AD-61: the main fingerprint is re-recorded by Story 11.27 (no text change now). AD-58, AD-59: see 2.3 below. |
| 3.3 UX | [x] | No new screen. The filter chips grow from 12 to 13 types and 23 to 25 categories; AD-44 Rule 9 ("revisit grouping the chips if the set passes 24") is now triggered: carved out as a backlog row, not done here. The longest new label ("Alam & Petualangan") must fit the category tile at 320 px (Story 11.28 checks it). |
| 3.4 Other artifacts | [x] | No migration (see 2.2); no infrastructure, queue or Lambda change; `docs/infrastructure/3-database.md` gains the new data script (Story 11.29); the architecture diagram does not change (CLAUDE.md section 4 is not triggered). |
| 4.1 Direct adjustment | Viable | Effort medium, risk medium (prompt change). |
| 4.2 Rollback | Not viable | Nothing to roll back. |
| 4.3 MVP review | Not needed | The MVP is unchanged. |

### 2.2 Finding that changes the brief: no Postgres enum migration is needed for `ACTIVITY`

The brief expected a first `ALTER TYPE ... ADD VALUE` migration because `packages/database/schema.ts` declares
`eventTypeEnum = pgEnum('event_type', [...])`. Checked in this run: **no column uses that type.** `events.types` is
`text('types').array()` (`schema.ts` around line 504, with the comment "we use text arrays but expect values from eventTypeEnum");
the type was created by migration 0000 and no later migration or column references it (a search of `packages/database/migrations/*.sql`
for `"event_type"`, `::event_type` and `event_type[]` finds only the `CREATE TYPE` in 0000). It is the same situation `event_category`
was in before Story 0.53 retired it (AD-44 Rule 6). So:

- **Story 11.27 writes no migration and does not edit `eventTypeEnum`** (an edit would make `drizzle-kit generate` emit an
  `ALTER TYPE ... ADD VALUE` for a type nothing uses). It corrects the column comment to point at `EventType` in
  `@festgrid/shared-types` and adds a comment on the declaration that it is unused, does not list `ACTIVITY`, and is not the source of
  truth.
- **Retiring the unused type** (`DROP TYPE IF EXISTS "event_type"`, no `CASCADE`, the Story 0.53 precedent) is a production migration
  with no user value today; it is carved out as a backlog row (`IDEA-261221-4o1`), not done here.
- Consequence: Story 11.27 still escalates to **Full** (GraphQL schema change), but no story in this change writes a production
  migration.

### 2.3 Code facts the stories rely on (verified in this run)

- **Both enums reach the main prompt by derivation.** `production-extraction-variant.ts` builds the main response schema with
  `enum: Object.values(EventType)` and `enum: Object.values(EventCategory)`, the types line of the system text from
  `Object.values(EventType).join(', ')`, and embeds the category glossary rendered from `EVENT_CATEGORY_DEFINITIONS` and
  `CATEGORY_BOUNDARIES`. **Adding an enum member or a definition therefore changes the main call's system text and schema, and the
  fingerprint ratchet (`extraction-fingerprint.ratchet.test.ts`, main `85f1129049f7bb5d+7df66da1030dea3f`) fails** until the gate's
  new fingerprint is recorded. The enum change *is* the prompt change: it cannot ship ahead of the gate in a separate pull request.
- **The second call (arms S and X) and the tier call** are not expected to move (they do not list types or categories); Story 11.27
  proves it by their unchanged fingerprints.
- **A prompt change must update, in the same pull request:** `extraction-fingerprints.ts` (`EXTRACTION_FINGERPRINTS.main` and
  `EXTRACTION_FINGERPRINT_GATE_REFERENCE`, naming the Story 11.2 gate report); the literal in `extraction-fingerprint.ratchet.test.ts`
  (line 29); the fingerprint quoted in the header comment of `production-extraction-variant.ts`; the request-lock fixtures of
  `build-gemini-request.request-lock.test.ts` (`__fixtures__/extraction-request-lock/instruction-default.txt`, `instruction-L2.txt`,
  `response-schema.json`; the `request-L*.json` files only if they move); and it attaches the Story 11.2 gate report. Never edit a
  text or schema to make a hash fit (AD-61): a failed gate stops the story.
- **The AI-filter schema size ceiling.** `build-filter-extraction-request.ts` keeps `types` as an `enum` in a leaf that is unrolled
  into 7 copies; `build-filter-extraction-request.test.ts` caps the schema at 345 enum values (the largest Gemini accepted). One more
  `EventType` value adds 7. Categories are already a plain string there (the 0.52-0.54 lesson), so the two new categories add nothing.
  By arithmetic from that test's own comment (345 at 18 enum categories, so 219 without them), today is about 219 and `ACTIVITY` makes
  about 226, under the ceiling; Story 11.27 records the measured number. If it is over, `types` leaves the enum the way `categories`
  did, never by raising the ceiling.
- **The highlight ladder.** `compose-highlight.ts` has one `TYPE_RULES` row per type and `TYPE_PRECEDENCE`; a type with no row falls
  back to `OTHER` (prize first). `ACTIVITY` gets its own row (section 4.1, Story 11.27 AC 9).
- **Display flags.** `compute-display-flags.ts` only special-cases `COMPETITION` (`isCompetition`). `ACTIVITY` follows the default
  rule; nothing to change, one test pins it. The backfill's removal of `COMPETITION` from a fun run changes that event's flags, so the
  backfill recomputes them (Story 11.29).
- **The web offers enum values from `@festgrid/shared-types`**, not from the generated GraphQL types: the filter lists on the home,
  feed, favorites, archive and account pages (`Object.values(EventType)`, `Object.values(EventCategory)`), the correction dialog and
  `CorrectionForm` (`packages/ui`). See risk R5 for why this matters.
- **Two axes with similar names.** `events.activity_type` (Story 11.4, for example `RACE_PACK_COLLECTION`) and
  `events.participation_mode` (`compete | move | enjoy | learn | spend | other`, AD-60/AD-62) are separate from `EventType`. A timed
  fun run with a podium per category is `move` for the tier merge (PRD 3.7) and may be typed `COMPETITION` and `ACTIVITY` together.
  Neither column changes.
- **Ratchet Check B** scans only underscored ALL-CAPS tokens, so `MPASI`, `PARENTING` and `ACTIVITY` in prose are fine; any
  underscored token must be a real member (so the new rules can only be written in the same change that adds the members).

### 2.4 Artifact conflicts

- **PRD:** section 4.1 enum blocks only. No FR changes: FR text does not enumerate types or categories.
- **Architecture:** AD-44 (Rules 3, 5, 7, 9, new 11); AD-59 needs no text change (a new type row is a data change inside the
  composer); AD-61 needs no text change (its rule already covers "every later change").
- **UX:** no spec change; Rule 9 revisit carved out.
- **Epics and status:** three new stories, three new slices, three `sprint-status.yaml` rows.

## 3. Recommended approach

**Direct adjustment**, as three stories in Epic 11 and three slices:

| Story | What | Tier | Where | Slice |
|---|---|---|---|---|
| 11.27 | The register change for all three values in one change: shared types, definitions and boundaries, SDL, codegen, locales, the type's highlight row, the filter prompt, the main prompt through the replay gate, fingerprints and fixtures; the web keeps the new values out of its input lists until the API is deployed | Full (GraphQL schema change; prompt change) | local (the gate replays real posts) | **L8**, needs L2 |
| 11.28 | Offer the new values in the web filters and the correction form (remove the hold) | Small (web only, no schema) | cloud | **C9**, needs L8 |
| 11.29 | Backfill the type and categories of active events by a targeted re-read (Story 11.15 mechanism) | Full (database write) | local | **L9**, needs L8 |

**Why one story for all three values, not one slice for categories and one for the type (the brief's C9 and C10).** Each of the
three values changes the main prompt by derivation (2.3), so each needs a gate run with a fresh, never-read caption set, labels
written first, six or more interleaved runs, and the owner's time. Two separate changes would mean two gate runs, two fingerprint
changes and two fixture rewrites; one change means one. The gate's purpose (no lost events or schedules) is the same for both. If the
combined candidate fails the gate, the story splits it and runs the two halves separately (AC 13). The slice names keep the brief's
suggestion where they fit: **C9** is the cloud web step, **L8** the local taxonomy release, **L9** the backfill.

**Why the web offer is a separate story.** Every merge deploys the web 2.5 to 3 minutes before the API (owner rule from Story 11.25:
"split pull requests that change the GraphQL schema and web queries together"). The web lists its filter and correction options from
the shared enum, so in a single pull request the web would offer "Activity" before the API accepts it as an input, and a visitor who
picks it in that window gets an error (`check:graphql-skew` validates documents, not enum values in variables, so CI would not catch it).
Story 11.27 therefore ships the values with a one-place hold in the web's input lists, and Story 11.28 lifts the hold after 11.27's
`deploy-infrastructure` job is green. Display of the new labels on cards and the event page needs no hold: data with the new values
appears only after the AI processor deploys, and the labels ship in 11.27.

Alternatives weighed and not chosen: a narrow `PARTICIPATORY_SPORT` type (owner chose the broad `ACTIVITY`); an indoor/outdoor split
(owner: a venue attribute); leaving the existing events to expire (owner chose the backfill); a full re-read of every active event
(cost and risk without need: only three groups are mis-tagged); extending the unused `event_type` Postgres type (no column uses it,
2.2); bumping `HIGHLIGHT_RULES_VERSION` (no stored event carries `ACTIVITY` before the deploy, so no stored highlight is stale; a bump
would rewrite every active event for nothing; see the assumptions).

Effort: medium (one Full story with a gate, one Small, one Full local data story). Risk: medium (section 6). Timeline: L8 cannot start
before L2 (Story 11.2 is `backlog`), so this change lands after the gate tool exists; nothing else waits for it.

## 4. Detailed change proposals

### 4.1 Definitions and boundaries (the text Story 11.27 writes; recorded here so the gate tests exactly this)

`packages/shared-types/src/event-category-definitions.ts`:

**`FAMILY_AND_KIDS` definition**

OLD: `Activities and events for families and children, such as kids' play areas, parenting workshops, and family-friendly festivals.`

NEW: `Activities and events for families and children themselves, such as kids' play areas, kids' workshops and classes, and family-friendly festivals.`

**New `PARENTING` entry** (inserted after `SCIENCE_AND_ENGINEERING`, before `OTHER`)

> definition: `Content for parents and parents-to-be: parenting seminars and classes, pregnancy, birth and baby-care classes, infant feeding (MPASI), child development (tumbuh kembang), and motherhood or fatherhood communities.`
> aliases: `parenting`, `pengasuhan`, `ibu hamil`, `MPASI`, `tumbuh kembang`, `ibu dan bayi`

**New `NATURE_AND_ADVENTURE` entry** (after `PARENTING`, before `OTHER`)

> definition: `Outdoor nature and adventure experiences: hiking, camping, caving, bird watching, nature walks, stargazing, and nature or environment education.`
> aliases: `alam`, `petualangan`, `outdoor`, `pendakian`, `camping`, `wisata alam`

**New boundary `parenting-vs-family`** (appended to `CATEGORY_BOUNDARIES`)

> `Content aimed at parents or parents-to-be (parenting seminars, pregnancy, birth and baby-care classes, MPASI, tumbuh kembang, motherhood or fatherhood communities) routes to PARENTING; events for children themselves (play areas, kids' workshops, family festivals) stay FAMILY_AND_KIDS; a family event that also holds a talk for parents may carry both, headline first.`

**New boundary `nature-and-adventure`** (appended)

> `Hiking, camping, caving, bird watching, nature walks, stargazing, and nature or environment education route to NATURE_AND_ADVENTURE. A competitive or scheduled sport event (a trail run race, an MTB race) keeps SPORTS_AND_FITNESS as the headline and may add NATURE_AND_ADVENTURE; a commercial tour or travel package stays TRAVEL_AND_TOURISM; a beach or river clean-up held as a cause may add CHARITY_AND_CAUSES.`

**New boundary `nature-vs-science`** (appended; the decision the brief asked for)

> `A scientific research seminar or conference, or a science expo, stays SCIENCE_AND_ENGINEERING even when its subject is ecology, biology or astronomy; a public nature walk, stargazing night, outdoor trip or environment class for the public is NATURE_AND_ADVENTURE and not SCIENCE_AND_ENGINEERING; an event that is both (a field research trip open to the public) may carry both, headline first.`

Rationale for the science boundary: `SCIENCE_AND_ENGINEERING` is defined by research, engineering and maker content (AD-44 Rule 3, Story
0.54); the existing `science-and-engineering` boundary does not mention nature at all, so nature events landed there only because
nothing else fit. The line is drawn by *form of engagement with the subject*: studying or presenting research stays science; going
outdoors or learning about nature as a member of the public is nature. `SCIENCE_AND_ENGINEERING`'s own definition and boundary do not
change.

**New `EVENT_TYPE_BOUNDARIES`** (new export in the same file, so ratchet Check B covers it; rendered into the types line of both
prompts, see 4.2)

> `ACTIVITY: participants take part in the activity itself and no winners are ranked (a fun run, fun bike or fun walk, a mass workout or senam, hiking, camping, a clean-up). COMPETITION: a race or contest with ranked results, prizes for winners, or race categories. An event that has both (a fun run beside a ranked race) may carry both types.`

*Superseded 2026-12-23 (owner, Story 11.27): the gate showed this wording collapsed a multi-event post; the shipped sentence is the one in `EVENT_TYPE_BOUNDARIES` in `event-category-definitions.ts`. Do not copy the text above.*

The file header comment changes from "the 23-value taxonomy" to the 25-value taxonomy and names Story 11.27's two additions and the
type boundaries export.

**Highlight row for `ACTIVITY`** (`packages/domain/src/events/compose-highlight.ts`):

```ts
ACTIVITY: { ladder: ['inclusions', 'prize', 'free', 'promo', 'performers'], people: 'Bersama', free: 'Gratis', includes: 'Peserta dapat', prizeRank: { DOORPRIZE: 4, ITEM: 3, MONEY: 2 } },
```

`TYPE_PRECEDENCE`: `['PROMOTION', 'COMPETITION', 'ACTIVITY', 'PERFORMANCE', 'SEMINAR', 'WORKSHOP', 'FUNDRAISER', 'FESTIVAL', 'EXHIBITION', 'MARKET', 'CIVIC', 'GATHERING', 'OTHER']`.

Rationale: what makes a fun run, fun bike or mass workout worth joining is what participants receive (the race pack: jersey, medal),
then doorprizes (the common prize kind at these events, ranked first), then whether it is free; performers (a guest star, an
instructor) come last. `COMPETITION` stays ahead of `ACTIVITY` so an event typed both keeps the competition ladder; `ACTIVITY` sits ahead
of `PERFORMANCE`, `WORKSHOP` and `FESTIVAL` because people come to take part, not to watch.

### 4.2 Prompts

- **Main extraction prompt** (`production-extraction-variant.ts`, through the variant and the gate only): item 2 becomes
  `types: select appropriate values from this allowed list: ${allowedTypes}. ${renderedEventTypeBoundaries}` (one rendered line from
  `EVENT_TYPE_BOUNDARIES`); the categories glossary changes only through the definitions and boundaries above. Nothing else in the
  frozen text changes.
- **AI-filter prompt** (`build-filter-extraction-request.ts`): the `types` line gains the same rendered sentence; the glossary changes
  through the renderer. No fingerprint guards this prompt; the nightly filter eval and the schema size test do.
- **Second call and tier call:** unchanged; their fingerprints must not move.

### 4.3 New stories in `epics.md` (applied)

Inserted after Story 11.25, before "### Epic 12". The criteria below are the ones applied; `epics.md` carries them as bullets in the
epic's own style (the SDL and locale criteria joined into one bullet), so "AC n" in this proposal refers to the numbered lists here.

> ### Story 11.27: Add the Activity type and the Parenting and Nature & Adventure categories through the replay gate
>
> **Added 2026-12-21** (`sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md`, CC-261221-kjd).
> **Process tier:** Full (GraphQL schema change; extraction prompt and schema change). **Where:** local (the replay gate runs real
> posts with images on the owner's key); slice L8, after slice L2.
>
> **As a** visitor, **I want** fun runs, hikes and mass workouts typed as activities, parenting events filed under Parenting and
> nature trips under Nature & Adventure, **So that** the Competition, Family & Kids and Science & Engineering filters show what their
> names say.
>
> **Acceptance Criteria:**
>
> *(Categories)*
> 1. `EventCategory` (`packages/shared-types/src/index.ts`) gains `PARENTING` and `NATURE_AND_ADVENTURE`, in that order, after
>    `SCIENCE_AND_ENGINEERING` and before `OTHER` (declaration order is facet order; `OTHER` stays last); `Object.values(EventCategory)`
>    is exactly the 25 values. [AD-44 Rule 3, sixth and seventh additions]
> 2. `EVENT_CATEGORY_DEFINITIONS` gains both entries and `FAMILY_AND_KIDS` loses "parenting workshops", with the exact text of the
>    proposal's section 4.1 (each definition non-empty, at most 280 characters, single line; aliases as listed, Indonesian included).
>    The labels are EN "Parenting" / ID "Parenting" and EN "Nature & Adventure" / ID "Alam & Petualangan". [AD-44 Rules 3, 4]
> 3. `CATEGORY_BOUNDARIES` gains `parenting-vs-family`, `nature-and-adventure` and `nature-vs-science` with the exact text of section
>    4.1, appended after `science-and-engineering`; no existing rule changes. [AD-44 Rule 5]
>
> *(Type)*
> 4. `EventType` gains `ACTIVITY` before `OTHER` (13 values). The same file exports `EVENT_TYPE_BOUNDARIES` (section 4.1 text), and
>    the definitions ratchet's Check B also scans it (with a negative control). [AD-44 Rule 11]
> 5. **No migration.** `events.types` is `text[]` and the `event_type` Postgres type is used by no column: `eventTypeEnum` in
>    `packages/database/schema.ts` is not edited (an edit would make `drizzle-kit generate` emit an `ALTER TYPE ... ADD VALUE`); the
>    `types` column comment is corrected to name `EventType` in `@festgrid/shared-types` as the source, and the declaration gets a
>    comment that it is unused and not the source of truth (its retirement is backlog row IDEA-261221-4o1). `git diff` shows no file
>    under `packages/database/migrations/`. [AD-44 Rule 11]
>
> *(The register, both enums, one change)*
> 6. `apps/backend/src/schema/events.graphql`: `EventCategory` and `EventType` gain the new members in the same positions;
>    `pnpm codegen` in `apps/backend`, then in `apps/web`, regenerates and commits `apps/backend/src/generated/resolvers-types.ts` and
>    `apps/web/src/generated/graphql.ts`; `schema-consistency.test.ts` and `codegen-consistency.test.ts` pass unmodified.
>    Every other schema file that names the enums (`extraction.graphql`, `corrections.graphql`) is checked and changed only if it
>    lists the members itself. [AD-44 Rule 6]
> 7. `apps/web/locales/en.json` and `id.json`: `EventType.ACTIVITY` ("Activity" / "Aktivitas"), `EventCategory.PARENTING`
>    ("Parenting" / "Parenting"), `EventCategory.NATURE_AND_ADVENTURE` ("Nature & Adventure" / "Alam & Petualangan"), in enum order;
>    `locales.test.ts` passes unmodified. [AD-44 Rule 6, AD-6]
> 8. The PRD block of section 4.1 drops its PLANNED marks for these three values (the values were added there by this proposal);
>    `_bmad-output/project-rules/backend-database.md`'s "Event categories" note states 25 values, the two new routings and the
>    `ACTIVITY` type rule; AD-44's `[PLANNED: Story 11.27]` marks become `[BUILT]`.
>
> *(Readers of the type)*
> 9. `compose-highlight.ts` gains the `ACTIVITY` row and the precedence of section 4.1. A test pins the output of every existing type
>    as unchanged on the existing fixtures; new tests (fictional fixtures) cover an `ACTIVITY` event with inclusions, with only a
>    doorprize, free, and typed both `ACTIVITY` and `COMPETITION` (the competition row wins). `HIGHLIGHT_RULES_VERSION` stays 1
>    (no stored event carries `ACTIVITY` yet; see the proposal's assumptions). `packages/domain` stays at 100% coverage.
> 10. `compute-display-flags.ts` is unchanged; a test pins that an `ACTIVITY` event (with and without a race-pack row) follows the
>    default rule, and that an event typed `ACTIVITY` and `COMPETITION` follows the competition rule.
> 11. The AI-filter prompt's `types` line renders `EVENT_TYPE_BOUNDARIES`; `build-filter-extraction-request.test.ts` passes with the
>    ceiling of 345 unchanged, and the story records the measured enum count (about 226 expected). If the count is over 345, `types`
>    leaves the `enum` the way `categories` did (the prompt names the values, the transform drops unknown ones with a caveat); the
>    ceiling is never raised.
>
> *(The gate)*
> 12. The main prompt changes only through `production-extraction-variant.ts`: item 2 renders `EVENT_TYPE_BOUNDARIES` after the
>    allowed list; nothing else in the frozen text changes. The candidate passes the Story 11.2 replay gate (AD-61): interleaved A/B
>    against production, six or more runs, on a fresh, never-read caption set whose labels are written first; the set includes
>    multi-event posts (the collapse risk, project rule of 2026-11-10) and posts of each new kind (fun run or fun bike, mass workout,
>    hike or camp, parenting class, nature walk or stargazing), labelled with the expected types and categories. Gated: no lost events
>    or schedules, zero output-cap hits, no Gemini 400. Reported, not gated: the type and category assignment on the new-kind posts
>    against the labels; `COMPETITION`, `FAMILY_AND_KIDS` and `SCIENCE_AND_ENGINEERING` on posts that are not those kinds (no new
>    false moves).
> 13. If the combined candidate fails the gate, the story stops and asks the owner; the fallback is to gate the categories half and the
>    type half separately. No text or schema is edited to make a hash fit.
> 14. In the same pull request: `EXTRACTION_FINGERPRINTS.main` and `EXTRACTION_FINGERPRINT_GATE_REFERENCE` (naming the gate report),
>    the literal in `extraction-fingerprint.ratchet.test.ts`, the fingerprint in the header comment of
>    `production-extraction-variant.ts`, and the request-lock fixtures (`instruction-default.txt`, `instruction-L2.txt`,
>    `response-schema.json`, and any `request-L*.json` that moves) change together, with the gate report attached. The second-call
>    (arms S and X) and tier-call fingerprints do not change; if one moves, stop and ask.
> 15. The golden category corpus (`event-category-golden-corpus.fixtures.ts`) gains fictional fixtures: a parenting seminar
>    (`expected: [PARENTING]`, `mustNotInclude: [FAMILY_AND_KIDS, OTHER]`); a kids' play day with a parent talk (`expected:
>    [FAMILY_AND_KIDS, PARENTING]`); a guided hike (`expected: [NATURE_AND_ADVENTURE]`, `mustNotInclude: [SCIENCE_AND_ENGINEERING]`);
>    a trail run race (`expected: [SPORTS_AND_FITNESS]`, `NATURE_AND_ADVENTURE` optional); an ecology research seminar (`expected:
>    [SCIENCE_AND_ENGINEERING]`, `mustNotInclude: [NATURE_AND_ADVENTURE]`). Its header describes the 25-value taxonomy. The ratchet
>    gains a positive confirmation that the two new names appear, unflagged, in the definitions and boundaries. The live corpus run
>    is reported in the story and never gates CI (AD-44 Rule 10).
>
> *(Deploy order)*
> 16. **The web does not offer the new values as inputs in this pull request.** One exported constant (proposed:
>    `HELD_INPUT_ENUM_VALUES` in `packages/shared-types`, listing `ACTIVITY`, `PARENTING`, `NATURE_AND_ADVENTURE`) is read by every
>    list that offers `EventType` or `EventCategory` values as an input in `apps/web` and `packages/ui` (found by a search for
>    `Object.values(EventType)` and `Object.values(EventCategory)`: the filter lists of the home, feed, favorites, archive and account
>    pages, the correction dialog, `CorrectionForm`, and any other hit), and a test fails when such a list does not go through it.
>    Labels and display are not held. Story 11.28 empties the constant after this pull request's `deploy-infrastructure` job is green.
> 17. `pnpm --filter web build` passes (shared-types is consumed raw by Next; relative imports stay extensionless, ratchet Check E).
>    No `docs/infrastructure` or architecture diagram change (no service added).
>
> **Depends on:** Story 11.2 (the gate tool, slice L2); Story 11.4 (done). **Deploy order:** API, AI processor and web in one pull
> request with the web's input hold; Story 11.28 lifts the hold after the deploy.

> ### Story 11.28: Offer the Activity type and the new categories in the web filters and the correction form
>
> **Added 2026-12-21** (CC-261221-kjd). **Process tier:** Small (web only; no schema, no database). **Where:** cloud; slice C9.
>
> **As a** visitor, **I want** to filter on Activity, Parenting and Nature & Adventure, **So that** I can find those events directly.
>
> **Acceptance Criteria:**
> 1. **Given** Story 11.27's `deploy-infrastructure` job on `master` is green, **then** `HELD_INPUT_ENUM_VALUES` becomes empty (or is
>    removed with its readers, the dev agent's call, keeping the test that every offering list reads the enum through one place), and
>    the filter lists and the correction form offer the three values with their labels.
> 2. **And** the filter chips and the category tile fit at 320, 768 and 1280 px with the longest label ("Alam & Petualangan"; EN
>    "Nature & Adventure"): no clipped or overlapping chip; a screenshot pair per width in the story. Chip grouping is not changed
>    (AD-44 Rule 9 revisit is backlog row IDEA-261221-sqm).
> 3. **And** component tests cover picking each new value in one filter list and in the correction form; the e2e filter spec passes;
>    `pnpm --filter web run check:graphql-skew` passes with no added exception.
>
> **Depends on:** Story 11.27, merged and deployed. **Deploy order:** web only.

> ### Story 11.29: Backfill the type and categories of active events by a targeted re-read
>
> **Added 2026-12-21** (CC-261221-kjd, owner decision 4). **Process tier:** Full (database write). **Where:** local; slice L9.
>
> **As a** visitor, **I want** the fun runs, parenting classes and nature trips already listed to carry the new type and categories,
> **So that** the filters are right for events that exist now, not only for new posts.
>
> **Acceptance Criteria:**
> 1. **Targets (narrow, active events only).** A pure function in `packages/domain` with one exported cue list picks an ACTIVE event
>    (`selectActiveEventIds`, the AD-58 / Story 0.55 definition) into one of three groups from its stored fields only (event name,
>    description, schedule titles; no caption): (G1) `types` has `COMPETITION` and the text has a participatory cue (fun run, fun walk,
>    fun bike, funbike, gowes, jalan sehat, senam, zumba, aerobik, yoga bersama, hiking, pendakian, trekking, camping, kemah, bersih
>    pantai, clean up); (G2) `categories` has `FAMILY_AND_KIDS` and the text has a parenting cue (parenting, pengasuhan, ibu hamil,
>    kehamilan, MPASI, tumbuh kembang, ibu dan bayi, menyusui, ayah bunda, prenatal, newborn); (G3) `categories` has
>    `SCIENCE_AND_ENGINEERING` and the text has a nature cue (alam, hiking, pendakian, camping, kemah, gua, caving, pengamatan burung,
>    bird watching, stargazing, mangrove, hutan, konservasi, lingkungan, outdoor). Matching is whole-word, case-insensitive; tests use
>    fictional names only. An event with an accepted moderator correction is excluded and counted.
> 2. **The read** reuses Story 11.15's reader (`apps/backend/scripts/layer2-reread.ts`, local `claude -p`, the production request
>    builder, blurred full-resolution images where a link still works, the curator-caption rule, `--max-total-usd`, resumable) in a new
>    targets mode that reads only the source posts of the target events and writes to a **new** answers folder. The answer files gain
>    the main-call fingerprint they were made with, and the definition refuses an answer made with another fingerprint (this closes the
>    "no prompt-version stamp" part of FIND-261218-71x for this script). The 863 answers of Story 11.15 are never reused.
> 3. **The write rule** (per target event, from the answers paired as Story 11.15 pairs them, `reuse` to an active event only): add
>    `ACTIVITY`, `PARENTING` or `NATURE_AND_ADVENTURE` when the answer carries it; remove `COMPETITION` only for a G1 event whose answer
>    has `ACTIVITY` and not `COMPETITION`; remove `FAMILY_AND_KIDS` only for a G2 event whose answer has `PARENTING` and not
>    `FAMILY_AND_KIDS`; remove `SCIENCE_AND_ENGINEERING` only for a G3 event whose answer has `NATURE_AND_ADVENTURE` and not
>    `SCIENCE_AND_ENGINEERING`. A replacement takes the removed value's place in the list; an addition goes before `OTHER`; the
>    category cardinality rule holds (at most 6 real categories, `OTHER` last; an addition that would pass 6 is skipped and counted).
>    No other value is added or removed; no other column is written from the answer.
> 4. **Derived columns** as Story 11.15 computes them: the highlight from the planned `types` (the `ACTIVITY` row of Story 11.27),
>    and the schedule flags from the STORED values (its round 3 rule: separately guarded writes; the 5-minute `healDisplayFlags`
>    sweep brings the flags of a fun run that lost `COMPETITION` to the new rule). After the apply the drift count is 0 or the sweep
>    clears it within one cycle; the story records which.
> 5. **Harness:** a new definition `apps/backend/src/lib/data-scripts/backfill-taxonomy-reread.ts` through the Story 0.55 harness:
>    dry run by default, `--apply --expect-plan <fingerprint>`, rollback file outside the repository, updates only, guard over every
>    column the plan read, both stored jsonb forms (BUG-063). Writes: `events.types`, `events.categories`, `events.highlight`,
>    `events.highlight_rules_version`; nothing else.
> 6. **Reports (counts only, never a URL, caption, name or phone):** targets per group, excluded (corrected, past), source posts by
>    kind (caption, image only, none), answers read, stale, malformed, wrong fingerprint; per group: added, replaced, unchanged (the
>    answer kept the old value), skipped at the cap; planned, would-skip, fingerprint.
> 7. **Owner-run steps** (in the pull request description and the story's "Production run record", the Story 11.15 pattern):
>    precondition (Story 11.27 deployed and its fingerprint live); the target listing with counts; the cost estimate from the
>    listing (about US$0.045 a post at Story 11.15's measured rate); a canary of three posts; the full read with a cap the owner sets
>    (proposed US$20); the dry run with `backup_ro`; the owner's go-ahead after the counts and fingerprint are shown; the apply with
>    the writer credential from the Lambda environment; the drift count; a second dry run that plans 0.
> 8. `docs/infrastructure/3-database.md` lists the new data script with its columns; `project-rules/backend-database.md`'s data-script
>    note names it. Merging deploys inertly (no Lambda imports the reader or the definition; proved by a search, as in Story 11.15).
>
> **Depends on:** Story 11.27 merged and deployed (the reader builds the production request, which must carry the new taxonomy);
> Story 11.15 (done at merge: the reader); Story 0.55 (done). Not Story 11.28 (labels ship in 11.27).

Epic 11 header (applied): a paragraph "**Added 2026-12-21** (CC-261221-kjd) ..." after the "Resliced 2026-12-12" paragraph, and the
Order line gains step (7). Story 11.26 stays unused: the epic already names a "story proposed here as 11.26" that was never created
(Task 12 of Story 11.25), so the number is not reused, as 11.17 is not.

### 4.4 PRD (applied, marked PLANNED)

`prd.md` section 4.1, `EventType` block:

OLD:
```
  CIVIC,              // Town halls, public forums (New)
  OTHER
}
```
NEW:
```
  CIVIC,              // Town halls, public forums (New)
  ACTIVITY,           // [PLANNED: Story 11.27] Participants take part, no ranking of winners: fun runs, fun bikes, mass workouts, hiking, camping, clean-ups
  OTHER
}
```

`EventCategory` block:

OLD:
```
  SCIENCE_AND_ENGINEERING,
  OTHER
}
```
NEW:
```
  SCIENCE_AND_ENGINEERING,
  PARENTING,              // [PLANNED: Story 11.27]
  NATURE_AND_ADVENTURE,   // [PLANNED: Story 11.27]
  OTHER
}
```

The PLANNED comments follow CC-261124-vjh's practice ("the PRD, UX and spine mark every new rule PLANNED"); per-value prose stays out
of the `EventCategory` block (its pointer comment says so); Story 11.27 AC 8 removes the marks.

### 4.5 Architecture spine, AD-44 (applied, marked PLANNED)

- **Rule 3 (membership):** new paragraph "Sixth and seventh additions, `[ADOPTED, owner-directed 2026-12-21; PLANNED: Story 11.27]`"
  naming `PARENTING` and `NATURE_AND_ADVENTURE`, their labels, why they exist, and that the owner adopted them ahead of the Rule 6
  evidence (as Rule 3's earlier additions were). Not sensitive categories under AD-42 Rule 8 (`PARENTING` is a subject, not an
  audience: Rule 1 holds, it is defined by content for parents, not by who attends).
- **Rule 5 (boundary table):** the three new routings (section 4.1) appended, `[PLANNED]`.
- **Rule 7 (rollout):** "No mass re-extraction and no backfill" gains an exception for this change: Story 11.29's targeted re-read
  of active events, decided by the owner 2026-12-21.
- **Rule 9:** the set passes 24 (25 after Story 11.27); the chip grouping revisit is recorded as backlog row IDEA-261221-sqm.
- **New Rule 11, `EventType` membership `[PLANNED: Story 11.27]`:** `EventType` is the closed *form* taxonomy (Rule 1); `ACTIVITY`
  is added (definition and boundary with `COMPETITION` in `EVENT_TYPE_BOUNDARIES`, the one source both prompts render); no
  indoor/outdoor split; adding a type touches the same register as a category (shared enum, SDL, codegen, locales, PRD block) plus a
  `TYPE_RULES` row and a precedence position in the highlight composer (AD-59) and the AI-filter schema size check; the `event_type`
  Postgres type is used by no column and is neither extended nor the source of truth.

### 4.6 Slices (`epic-11-12-execution-slices.md`, applied; table and manifest in one edit)

Three rows appended at the end of the table (row order = working order) and three manifest entries; no existing row or manifest
entry changes (C6a, C6b and C6c are untouched, so no running slice's hash moves).

| Slice | Where | Stories | Needs | Note |
|---|---|---|---|---|
| L8 Taxonomy release | local | 11.27 | L2 | one pull request: API, AI processor, prompt with the gate report, web with the input hold |
| C9 Taxonomy in the web | cloud | 11.28 | L8 | starts after L8's `deploy-infrastructure` job is green (the board checks merge, not deploy) |
| L9 Taxonomy backfill | local | 11.29 | L8 | after L8 is merged AND deployed (not checked by the board); owner go-ahead per apply |

### 4.7 Status and board (applied)

- `sprint-status.yaml`: three rows at `backlog` after `11-25-...`, with a comment line; `last_updated` moved.
- `backlog.yaml`: the proposal row `CC-261221-kjd` (`status: triaged`) and five child rows (section 7).

## 5. Implementation handoff

| Who | What |
|---|---|
| Owner, local (slice L2, already planned) | Story 11.2 first (Story 12.2 is the slice L2b and does not block this change); this change cannot start before the gate tool exists. |
| Developer agent, local (slice L8) | Story 11.27, ending with the gate run on the owner's machine (labels written first, six or more interleaved runs). One pull request; the owner merges. |
| Developer agent, cloud (slice C9) | Story 11.28, after L8's deploy job is green. |
| Owner, local (slice L9) | Story 11.29's code (local session), then the owner-run steps: listing, cost, canary, read, dry run, go-ahead, apply, drift count, record. |
| Slice status session | Keeps the table's Status column and the ledgers current. |

Success criteria: new posts of the three kinds are tagged with the new values in the gate's fresh set and in production; no lost
events or schedules (gate); the Competition filter no longer lists fun runs in the targeted active events; the web never offers a
value the API rejects; nothing is written to production without the owner's go-ahead after the counts are shown.

## 6. Risks

- **R1 Multi-event collapse after a prompt change (high impact, the main risk).** A schema field or rule added to the one-call
  extraction once collapsed a multi-event flyer to one event in 17 to 50% of runs (2026-11-10). Here the schema grows by three enum
  values and the system text by one type sentence and three boundary lines. Mitigation: the gate (AC 12) with multi-event posts in
  the set and six or more interleaved runs; fall back to gating the halves separately (AC 13).
- **R2 Tag drift on existing kinds.** New boundaries could pull ordinary sport or family events away from `COMPETITION`,
  `SPORTS_AND_FITNESS` or `FAMILY_AND_KIDS`. Mitigation: the gate reports false moves (AC 12); the golden corpus keeps its existing
  fixtures green.
- **R3 The first Postgres enum migration: retired.** Not needed (2.2). Residual risk: a later developer edits `eventTypeEnum`
  believing it backs the column; the comment (AC 5) and IDEA-261221-4o1 cover it.
- **R4 The highlight ladder.** A wrong ladder for `ACTIVITY` would headline a doorprize over the race pack. Mitigation: the row is
  decided here (4.1) and pinned by tests; existing types are pinned unchanged. A later ladder change bumps `HIGHLIGHT_RULES_VERSION`
  as AD-59 requires.
- **R5 Deploy skew (web before API).** Without the hold, the web offers the new values as filter and correction inputs for about 3
  minutes before the API accepts them, and `check:graphql-skew` does not see enum values in variables. Mitigation: AC 16 of 11.27 and
  Story 11.28 after the deploy. The reverse direction (API returns a value the web cannot label) cannot happen: the labels ship in the
  same pull request and the web deploys first.
- **R6 AI-filter schema size.** About 226 of 345 by arithmetic; measured in AC 11; the escape is to drop the `types` enum, never to
  raise the ceiling.
- **R7 Backfill cost and scope.** Story 11.15 read 804 posts for about US$36 (about US$0.045 a post with `claude-sonnet-5-5`). The
  three target groups are a small slice of about 1,175 active events (2026-12-20 count); a working estimate of 50 to 300 target events
  and a similar number of posts puts the read at about **US$2 to US$15**, one or two hours. The listing prints the real number before
  any read; above 450 posts (about US$20) the owner decides first. Post image links expire within days, so the read runs soon after
  the listing; caption posts are unaffected.
- **R8 Backfill correctness.** The reader is Claude, production is Gemini; a re-read could tag differently from what Gemini would.
  Mitigation: removals happen only when the answer both drops the old value and carries the new one, within the target group; every
  write is guarded and reversible from the rollback file.
- **R9 Facet growth.** 25 categories passes AD-44 Rule 9's 24; the chip grouping revisit is deferred (IDEA-261221-sqm) and Story
  11.28 checks the chips fit.

## 7. Board rows (backlog.yaml, applied)

- `CC-261221-kjd` (proposal, `triaged`, impact `user-visible`, effort `m`).
- `IDEA-261221-sqm` (backlog, `cosmetic`, `s`): revisit FilterHub chip grouping now that categories pass 24 (AD-44 Rule 9).
- `IDEA-261221-4o1` (backlog, `latent`, `xs`): retire the unused `event_type` Postgres type (`DROP TYPE IF EXISTS`, no `CASCADE`).
- `IDEA-261221-85h` (backlog, `user-visible`, `s`): a wider taxonomy re-read beyond the three groups (fun runs typed `GATHERING` or
  `OTHER`, hikes under `SPORTS_AND_FITNESS` or `TRAVEL_AND_TOURISM`), decided after Story 11.29's counts.
- `IDEA-261221-u2y` (skipped): a narrow `PARTICIPATORY_SPORT` type (owner chose the broad `ACTIVITY`).
- `IDEA-261221-3vp` (skipped): an indoor/outdoor split of the type (owner: a venue attribute).

## 8. Verification of this planning run (2026-12-21)

- `mailbox-runner`: `npx tsx --test src/resolve-slice.test.ts` passed, 33 of 33 (the table and the manifest agree, and every
  manifest story has exactly one `sprint-status.yaml` row).
- `scripts/backlog-check.py`: no failure names a row written here; the failures it prints (checks 14, 15 and 17 on older rows, check
  17 on legacy ids not found at the merge-base) predate this change.
- No application code, locale, schema or generated file was changed; nothing was committed.

## 9. Assumptions the owner should confirm

**Owner answer, 2026-12-22 (chat):** assumptions 1, 5, 7, 9, 10 and 11 below are approved. Assumption 2 (no migration) was
re-checked against `packages/database/schema.ts` by the root session (`events.types` is `text[]`; no column uses `event_type`).
Assumptions 3, 4, 6, 8 and 12 were not put to the owner one by one and stay open until Story 11.27 is created.

1. **One story and one gate for all three values** (11.27), instead of separate slices for categories and the type. Reason: every
   value changes the main prompt by derivation, so separate slices would need two gate runs and two fingerprint changes. If you want
   them separate, 11.27 splits along its AC groups and the gate runs twice.
2. **No Postgres migration.** The `event_type` type backs no column, so it is neither extended nor dropped now (retirement is
   IDEA-261221-4o1). This replaces the brief's "first ADD VALUE migration".
3. **Slice names:** L8 (local taxonomy release, needs L2), C9 (cloud web offer, needs L8), L9 (local backfill, needs L8). **Owner
   decision 2026-12-22:** L8 needs Story 11.2 only; slice L2 was split, L2 keeps Story 11.2 and the new slice L2b holds Story 12.2
   (QR), so the taxonomy no longer waits for the QR memory gate.
4. **The web hold** (`HELD_INPUT_ENUM_VALUES`) in 11.27 and its removal in 11.28, as the way to honour "web after API" when one
   shared enum feeds both. The alternative is to accept a 3-minute window in which a visitor who picks a new chip gets an error once.
5. **The `ACTIVITY` highlight row and precedence** (section 4.1): ladder inclusions, prize, free, promo, performers; people label
   "Bersama"; doorprize ranked first; precedence after `COMPETITION`, before `PERFORMANCE`.
6. **No `HIGHLIGHT_RULES_VERSION` bump** in 11.27 (no stored event carries `ACTIVITY` before the deploy; a bump would rewrite every
   active event's version for no visible change). The backfill composes the new highlight for the events it retypes.
7. **The science boundary** (`nature-vs-science`): research seminars, conferences and science expos stay `SCIENCE_AND_ENGINEERING`
   even on ecology or astronomy; public nature walks, stargazing nights and environment classes are `NATURE_AND_ADVENTURE` only.
8. **The type sentence lives in `EVENT_TYPE_BOUNDARIES`** in the definitions file and is rendered into the types line of both
   prompts (not into the category glossary, so the model does not read a type rule among categories).
9. **Backfill reader = Claude via Story 11.15's reader** (the brief's "same mechanism"), not a Gemini re-run. A Gemini reader would be
   cheaper and match production exactly, but is new code; say if you prefer it.
10. **Backfill write rule**: removals only inside the target group and only when the answer carries the new value and drops the old
    one; events with an accepted moderator correction are skipped.
11. **The cue lists** of Story 11.29 AC 1 are a starting list (Claude's, as the 12.1 platform list was); the dry run's counts let you
    widen or narrow them before any read.
12. **Category order:** `PARENTING` then `NATURE_AND_ADVENTURE`, appended before `OTHER` (facet order follows declaration order).
