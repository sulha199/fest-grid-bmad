---
baseline_commit: 9199d0b930686e98ff6e7bd61bf134243033b4de
---

# Story 12.3: Read registration options through a separate uncached query that returns safe descriptors only

## Story Details

- Epic: 12
- Story ID: 12.3
- Status: done

<!-- Created 2026-12-02 by bmad-create-story in an orchestrated batch (p-12-3: one story, one pull request). Decisions from the batch file `mailbox/context/12.3_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-3.md`) are applied. Three questions were put to the owner at creation and answered the same day, all as recommended (section "Owner answers at creation"). The Pre-Coding Approval Gate was NOT delegated: the owner approved it in the same session (section "Pre-Coding Approval Gate"). Nothing in this story merges, touches production, AWS, a secret or Gemini. -->

## Story

As a visitor,
I want the registration choices of an event without any number or organizer URL in the page,
so that cached pages never carry a phone or a raw destination.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.3" plus the owner's readiness corrections of 2026-12-02 (batch decisions file) and the owner answers at creation (below). The dev agent changes neither `epics.md` nor the wording of an AC on its own.

1. **A separate uncached query.** **Given** the registration read, **then** it is a new root field `Query.registrationOptions(eventId: ID!)` served by its own resolver. It is **never** read through `get-event-by-slug-cached.ts`, **never** a field of `Event`, and **never** part of `Query.events` (a test proves no type reachable from `Event`, `EventConnection` or any `Query` field other than this one returns the descriptor type).
2. **Safe descriptors only.** **And** each returned option has exactly: `id` (opaque), `type` (`LINK | WHATSAPP | PHONE | FILE | CONTACT`), `label`, `destinationHost`, `maskedPhone` (for example `+62 8** **** 12`) and `lowConfidence`. It **never** returns the full URL or the phone number: a test puts a recognisable URL path, query string and phone number in the fixture rows and asserts that the whole serialized response contains none of them, and that the GraphQL type has no `url`, `phone`, `phoneE164`, `source`, `eventId` or user-identifier field.
3. **Opaque id.** **And** the option id is the stable public form `ro_<row uuid>` built by one domain helper that also parses it back (strict: only that form, never a bare uuid, never a URL); Story 12.4's `/go/` resolves it with the parser. Event-link ids (12.4) take a different prefix.
4. **Public root field.** **And** `Query.registrationOptions` is listed in `PUBLIC_ROOT_FIELDS` of `apps/backend/src/schema/auth-surface.ratchet.test.ts` with a reason and a source (AD-7 amendment and AD-55; owner correction 2026-12-02); its resolver calls neither `requireAuth` nor `requireModerator`; nothing reachable from its return type carries a user identifier (the ratchet checks it).
5. **Excluded from meta tags, share payloads and analytics.** **And** options are excluded from meta tags, share payloads and analytics events: in this story no `apps/web` document or component reads the field, and a source-scan ratchet fails when a web or UI file (other than a named allow-list that is empty now; `.graphql` documents are scanned too) mentions `registrationOptions` or the descriptor type, and always when a file of a metadata, share or analytics concern does (Stories 12.1a and 12.5 each add their readers (every file the story owns: the document and its components) to the allow-list on purpose, in their own pull requests; the cached event read stays banned even when listed. Owner decision, 2026-12-02, PR review).
6. **Hides options past retention.** **And** (owner correction 2026-12-02; owner answers at creation) an option that carries a number (`phone_e164` not null) is not returned once its event is past **event end + 1 day**, judged by one shared SQL builder, `buildEventWithinRetentionCondition`, that this story creates in `packages/graphql-select` (Story 12.9 reuses it for the sweep). "Event end" is the latest schedule end date (else start date), in each schedule's own time zone through `schedule_past_cutoff_date` (UTC when the zone is not resolved); the event stays inside retention through the whole calendar day after that date. An event with no usable schedule is outside retention (fail closed). Options without a number (`LINK`, `FILE`, `CONTACT`) are not hidden by date.
7. **Deleted and merged events.** **And** an event that is soft-deleted or merged (`deleted_at` set, or `merged_into_event_id` set) returns an empty list, as does an unknown or malformed `eventId` (no error, no existence oracle). No slug-alias is followed: the caller passes the id of the page it already resolved.
8. **Unsafe label.** **And** (owner answer) a stored label that contains a URL-like token or a run of six or more digits (separators ignored) is returned as `null`, by one pure domain rule, `toSafeRegistrationLabel`; any other label is returned trimmed as stored.
9. **Masked phone.** **And** `maskedPhone` is built by one pure domain function from the stored E.164 number and shows at most five digits (`+62 8** **** 12` shape); a value that is not valid E.164 yields `null`; a row with no number yields `null`.
10. **API only, additive.** **And** the GraphQL change is additive (one query field, one object type; the existing enum `RegistrationOptionType` is reused; nothing removed); this pull request changes no `.graphql` document and no UI file under `apps/web`; the only `apps/web` file it may change is the regenerated, committed `apps/web/src/generated/graphql.ts`; `pnpm --filter web run check:graphql-skew` passes (no exception is ever added to make it pass); no migration is generated.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):
- Option rows exist today only as `LINK` rows (12.1); `WHATSAPP` and `PHONE` rows appear with Story 12.8. The read must already be correct for them, so tests insert such rows directly.
- A `LINK` option whose URL cannot be parsed returns `destinationHost: null` (never the raw string).
- The query is fetched per page view by the first web reader (Story 12.5), after the API is deployed. Nothing is cached on the API side and no `Cache-Control` is added; 12.5 must call it client-side or with `no-store`, never inside an `unstable_cache` or the request-cached `getEventBySlugCached` (recorded in Dev Notes for 12.5).
- `Query.events`, `Query.eventBySlug`, `get-event-by-slug-cached.ts`, ingestion, merge and the preview are untouched.

## Owner answers at creation (2026-12-02, put to the owner in the create-story session; all three as recommended)

| Question | Answer |
|---|---|
| 12.9 planned the shared "event end + 1 day" predicate, but 12.3 needs it first. Which story creates it? Time zone? Deleted and merged events? | **12.3 builds it** (new `packages/graphql-select/retention-sql.ts`; `active-sql.ts` stays untouched). 12.9 reuses it unchanged (a note is added to 12.9 in `epics.md`). Time zone: each schedule's own zone via `schedule_past_cutoff_date`, UTC when unresolved (settled by the code, the same rule as the list and the archive). Deleted and merged events: excluded by `activeOnly(events)` plus `merged_into_event_id IS NULL` (settled by the code: a merge sets `deleted_at`). |
| Which options does the retention rule hide? | **Only options carrying a number.** LINK, FILE and CONTACT options stay readable on past events (as `/go/` serves past events, FR132). |
| What does a label with a number or a URL return? | **`label = null`** (pure rule `toSafeRegistrationLabel`); Story 12.8 later makes it use `scrubContactData` so there is one detector (note below); Story 12.1a can reuse it for the preview. |

## Tasks / Subtasks

- [x] **Task 1: Domain rules, pure and 100% tested (AC: 2, 3, 8, 9)**
  - [x] 1.1 `packages/domain/src/events/registration-option-descriptor.ts` (new) + `.test.ts`, exported from `events/index.ts`: `toRegistrationOptionPublicId(uuid)`, `parseRegistrationOptionPublicId(id)`, `maskPhoneE164(e164)`, `toSafeRegistrationLabel(label)`, `toRegistrationOptionDescriptor(row)` (Dev Notes, "The domain rules" for the exact contracts) and the type `RegistrationOptionDescriptor`.
  - [x] 1.2 Reuse `getDestinationHost` from `select-registration-options.ts` (do not write a second host parser). Regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves; `src/public-api.test.ts` if it lists exports.
- [x] **Task 2: The shared retention builder (AC: 6, 7)**
  - [x] 2.1 `packages/graphql-select/retention-sql.ts` (new) + `retention-sql.test.ts`, exported from `index.ts`: `buildEventWithinRetentionCondition(instant, eventsTable)` built on `buildPastCutoffDateSql` with one grace day (Dev Notes, "The retention builder"). `active-sql.ts` and its tests are not edited.
  - [x] 2.2 `apps/backend/src/lib/events/event-retention.test.ts` (new): the fixture matrix on the local database with fixed instants.
- [x] **Task 3: Schema and resolver (AC: 1, 2, 4, 6, 7)**
  - [x] 3.1 `apps/backend/src/schema/registration-options.graphql`: `extend type Query { registrationOptions(eventId: ID!): [RegistrationOptionDescriptor!]! }` and `type RegistrationOptionDescriptor` (the two existing enums stay as they are).
  - [x] 3.2 `apps/backend/src/schema/resolvers.ts`: the inline `Query.registrationOptions` resolver (no auth helper; uuid check first; join to `events`; `activeOnly(events)`; `merged_into_event_id IS NULL`; retention only for rows with a number; ordered by `created_at, id`; limited; mapped by `toRegistrationOptionDescriptor`).
  - [x] 3.3 `auth-surface.ratchet.test.ts`: the `PUBLIC_ROOT_FIELDS` entry `Query.registrationOptions` (reason and source in Dev Notes).
- [x] **Task 4: Codegen (AC: 10)**
  - [x] 4.1 Run both codegens; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` only; the web diff is additions only. Run `pnpm --filter web run check:graphql-skew`.
- [x] **Task 5: Tests (AC: all)** — Testing Requirements below, written with each task, not at the end: `registration-options.read.test.ts` (resolver through Yoga), `registration-options.read.ratchet.test.ts` (exclusion), the domain, builder and matrix tests above.
- [x] **Task 6: Records and docs (AC: 5, 6)**
  - [x] 6.1 Remove the **PLANNED** markers this story ships: PRD §4.22 ("PLANNED (Stories 12.3, 12.8): the public read" becomes built for the read; the phone stays planned) and the FR131 sentence; spine AD-55 status line and rule 3 (read built; the reveal, phones and QR still planned), AD-55 rule 2 (the read predicate is built). Say plainly what stays planned.
  - [x] 6.2 One sentence in `_bmad-output/project-rules/backend-database.md` (the registration read is `Query.registrationOptions`, never through the cached event read; the retention rule is `buildEventWithinRetentionCondition`, the one definition 12.9 reuses).
  - [x] 6.3 `docs/infrastructure/2-backend.md`: grep it for a list of public GraphQL queries; add the new one only if such a list exists. `architecture-diagram.md` and `high-level-overview.md`: no service, queue, Lambda, database or library is added (CLAUDE.md §4), so they do not change; record that check in the Dev Agent Record.
- [x] **Task 7: Verification (AC: all)** — run V1 to V7 of the Verification Plan and record the output in the Dev Agent Record.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-12-01 (`epic-readiness/epic-12-readiness.md`, `swept: true`). Findings that apply to this story, cited rather than re-derived: **G1-1** (deploy order: 12.3 is API only, its first web reader ships with 12.5), **G1-6** (a stored preview carries masked phones only: the mask built here is the one 12.8 uses), **G1-9** (public root field entry, no user identifier in the return type), **G1-10** (analytics: autocapture records text and `href`; the readers' `ph-no-capture` belongs to 12.5 and 12.6), **G3-3** (the shared "event end + 1 day" predicate; see the guard below).

**Gate 2 (UI): not applicable.** The story has no UI file and no `apps/web` document; the first reader and its UI are Story 12.5. No subagent was run; nothing to split.

**Lightweight guard (what the sweep did not anticipate), one finding, handled without a new story by the owner's answer:** G3-3 gave the one SQL predicate "event end + 1 day" to Story 12.9 and said 12.3's read "uses the same predicate". But 12.3 ships first, so someone must create it earlier. The owner decided on 2026-12-02 that **12.3 creates it** (30 lines, inseparable from AC 6, in `packages/graphql-select`, reused unchanged by 12.9). No Epic 0 story, no lettered story and no `sprint-status.yaml` entry is added. `epics.md` gets the owner answers under Story 12.3 and a note under Story 12.9.

Other gate checks: no external service, no new data entity (the table exists since 12.1), no infra dependency (no Lambda, queue, secret or library), no migration. The hard dependency Story 12.1 is merged (PR #303).

### Current code state, what changes, and what must be preserved

| File | Today | This story | Must be preserved |
|---|---|---|---|
| `apps/backend/src/schema/registration-options.graphql` | the two enums `RegistrationOptionType`, `RegistrationOptionSource` | adds `extend type Query { registrationOptions }` and `type RegistrationOptionDescriptor` | the enums and the test that pins them to the constants (`registration-options.graphql.test.ts`) |
| `apps/backend/src/schema/resolvers.ts` | no registration read; `Query.eventBySlug` (line ~4401) is public with an optional moderator branch; `relatedEventIds` (~4559) is the model of a public read that uses `activeOnly(events)` and `isNull(events.mergedIntoEventId)` | one new inline resolver in `Query` | every other resolver; the AD-7 ratchet reads this file's AST, so the resolver must be an inline arrow function in the `Query` object |
| `apps/backend/src/schema/auth-surface.ratchet.test.ts` | `PUBLIC_ROOT_FIELDS` has nine entries | one more entry | the "exact" tests: the entry must name a real field that never calls `requireAuth` |
| `packages/graphql-select/active-sql.ts`, `past-cutoff-sql.ts` | `buildActiveEventCondition` (grace 0 literal, pinned by `active-sql.test.ts` with params `[INSTANT, 0]`), `buildPastCutoffDateSql` (the one cutoff call) | **not edited**; the new file imports `buildPastCutoffDateSql` | the 0.55 contract and its tests |
| `packages/graphql-select/index.ts` | exports five modules | exports `retention-sql.js` | order is irrelevant |
| `packages/domain/src/events/select-registration-options.ts` | `getDestinationHost`, `toRegistrationOptionPreview` (the preview echoes the label verbatim) | **not edited**; the new file imports `getDestinationHost` | the preview behaviour (a 12.1a concern; its label rule is the same helper, recorded in Out of Scope) |
| `packages/domain/src/events/index.ts` | exports the events modules | exports the new file | |
| `packages/database/schema.ts` `registrationOptions` | table with `id`, `event_id`, `type`, `label`, `url`, `phone_e164`, `source`, `low_confidence`, timestamps; index `idx_registration_options_event_id (event_id)` | **not edited** (no migration) | the table, the unique index, RLS |
| `apps/web/src/features/events/get-event-by-slug-cached.ts` and every web `.graphql` | do not mention registration options | **not edited** | the ratchet of AC 5 pins it |

### The domain rules (`packages/domain/src/events/registration-option-descriptor.ts`)

Pure: no DB, no Node-only import, no React, no `libphonenumber-js` (that library is Story 12.8's; adding it here would add a dependency and touch the architecture docs). 100% unit tested under c8. Event-specific, so it lives in `events/`.

```ts
export interface RegistrationOptionDescriptor {
  id: string;                              // `ro_<uuid>`
  type: RegistrationOptionType;
  label: string | null;                    // toSafeRegistrationLabel(...)
  destinationHost: string | null;          // getDestinationHost(url) or null
  maskedPhone: string | null;              // maskPhoneE164(phoneE164) or null
  lowConfidence: boolean;
}
// input row: { id: string; type; label: string | null; url: string | null; phoneE164: string | null; lowConfidence: boolean }
toRegistrationOptionDescriptor(row): RegistrationOptionDescriptor
toRegistrationOptionPublicId(uuid: string): string
parseRegistrationOptionPublicId(id: string): string | null
maskPhoneE164(e164: string | null | undefined): string | null
toSafeRegistrationLabel(label: string | null | undefined): string | null
```

- **Output type has no field that could hold a URL or a number** besides the two derived strings. The test serializes the output for a row whose URL path, query and phone digits are marker strings and asserts none of them appears.
- **Public id.** `ro_` + the lower-case row uuid. `parse` accepts only `^ro_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` and returns the uuid, else `null`. The prefix is the contract with Story 12.4 (event-link ids take another prefix, G1-3). The uuid is random (`defaultRandom`), so it discloses nothing about the option.
- **Mask.** Valid input matches `^\+[1-9]\d{7,14}$`; otherwise `null`. Output: `+` + first two digits, a space, the third digit, `**`, a space, `****`, a space, the last two digits, so `+6280012345678`-shaped input gives `+62 8** **** 78`. At most five digits ever show; the middle digits never do. (The shape assumes a two-digit country code, as the owner's example does; for another length it shows one digit more or less of the prefix, never more than five in total.) Story 12.8 may swap in a library-aware mask behind the same contract.
- **Safe label.** `null`/undefined, empty or whitespace-only gives `null`. Otherwise trimmed; then `null` when (a) it contains `http://`, `https://`, `www.` or a domain-like token (`[a-z0-9-]+\.[a-z]{2,}` with a letter immediately after the dot, case-insensitive, Unicode letters allowed in the first part), or (b) after Unicode normalisation (NFKC) and removing every separator class (whitespace, punctuation, symbols, marks and format characters: dashes of any width, `.`, `/`, `,`, `|`, middle dot, zero-width space, keycap marks), it holds a run of six or more decimal digits of any script. Accepted trade-off: a label with a price ("Rp 150.000"), a date or a house number run can become `null`; the client falls back to the type and the host. This is a conservative "looks like a number or a link" test, not a phone detector (AD-56's detector is 12.8's). **Note for 12.8:** `toSafeRegistrationLabel` must call `scrubContactData` once it exists so the project keeps one detector (add to 12.8's creation context).
- Tests (each its own case): public id round trip, uppercase and bare-uuid and `ro_` + junk rejected, URL input rejected; mask shape for a fictitious `+6280012345678`-style value, every length 8 to 15 digits shows at most five digits, no `+`, letters, spaces, empty, null and a 16-digit value give `null`; label: plain "Daftar di sini" kept (trimmed), URL with scheme, `www.`, bare `forms.gle/abc`, `wa.me/...`, a 10-digit run with spaces/dashes/parentheses, a 5-digit run kept, an empty label; descriptor: a `LINK` row with an unparsable URL has host `null`, a `PHONE` row with `url: null` has host `null` and a masked phone, `lowConfidence` is passed through. **Use only fictitious numbers (no number copied from data).**

### The retention builder (`packages/graphql-select/retention-sql.ts`)

```ts
export const REGISTRATION_RETENTION_GRACE_DAYS = 1;
export function buildEventWithinRetentionCondition(
  instant: string,                                   // ISO instant, bound as a parameter
  eventsTable: PgTable & { id: PgColumn }            // may be aliased
): SQL
// EXISTS (SELECT 1 FROM schedules WHERE schedules.event_id = <events>.id
//         AND COALESCE(end_date, start_date) >= schedule_past_cutoff_date(<instant>, tz, status, 1))
```

- It is built on `buildPastCutoffDateSql({ instant, hidePastEventsAfterDays: 1 }, schedules.timezone, schedules.timezoneStatus)` and writes **no** `AT TIME ZONE`, no date arithmetic and no `timezone_status` branch of its own (the same discipline as `active-sql.ts`; the unit test asserts it).
- It does **not** include the soft-delete guard: Story 12.9's sweep must also delete phones of a soft-deleted event, so it uses the **negation** of this builder (an event with no usable schedule is outside retention, so its phones are deleted: fail closed). The resolver adds `activeOnly(events)` itself.
- Reading: with a fixed instant `T1 = 2033-03-10T17:30:00Z` (as in `active-selector.test.ts`): a schedule with no zone ending 2033-03-09 is inside (cutoff date 2033-03-09), ending 2033-03-08 outside; a Jakarta `RESOLVED` schedule (local date 2033-03-11, cutoff 2033-03-10) ending 2033-03-09 is outside, ending 2033-03-10 inside; a New York `RESOLVED` schedule (local date 2033-03-10, cutoff 2033-03-09) ending 2033-03-08 is outside, 2033-03-09 inside; a Jakarta `NEEDS_CLARIFICATION` schedule is judged in UTC; no end date falls back to the start date; two schedules count as inside when either is; no schedule at all is outside.
- Where `active-sql.ts` pins grace 0 as a literal, this file pins grace 1 as the exported constant, so a change of the retention is one visible line.
- Story 12.9 imports this builder; it must not write a second "event end + 1 day" definition.

### The resolver (`Query.registrationOptions`)

```graphql
extend type Query {
  registrationOptions(eventId: ID!): [RegistrationOptionDescriptor!]!
}
type RegistrationOptionDescriptor {
  id: ID!
  type: RegistrationOptionType!
  label: String
  destinationHost: String
  maskedPhone: String
  lowConfidence: Boolean!
}
```

- **Shape of the code:** an inline arrow function in `resolvers.ts` `Query` (the AD-7 ratchet cannot see a helper). It does not call `requireAuth`, `requireModerator` and does not read `context.user` (a read of `context.user` would add a hand-rolled entry the ratchet forbids). First statement: parse `eventId` with the strict uuid test (reuse the existing uuid check in `resolvers.ts` near line 81 if it is exported or inline-suitable; do not write a third one); a non-uuid returns `[]` before any query (Postgres `invalid input syntax for type uuid` must never reach the caller).
- **Query:** `db.select({ id, type, label, url, phoneE164, lowConfidence }).from(registrationOptions).innerJoin(events, eq(events.id, registrationOptions.eventId)).where(and(eq(registrationOptions.eventId, eventId), activeOnly(events), isNull(events.mergedIntoEventId), or(isNull(registrationOptions.phoneE164), buildEventWithinRetentionCondition(nowIso, events)))).orderBy(asc(registrationOptions.createdAt), asc(registrationOptions.id)).limit(REGISTRATION_OPTIONS_READ_LIMIT)`, with the limit constant at 20 (10 links at most per event from `sanitizeEventLinks`, plus phones, a file and a contact; the cap only bounds an unauthenticated read). `activeOnly(events)` is the only soft-delete test (the invariants lint forbids a hand-written `isNull(events.deletedAt)`). Selecting `url` and `phoneE164` is necessary to derive the host and the mask; they are dropped by `toRegistrationOptionDescriptor` and never put in the response.
- **Order ends in the unique key** (project rule for list queries). Which option is the primary action is Story 12.5's state table, not this order.
- **Clock:** `new Date().toISOString()` read once in the resolver. The builder takes the instant as a parameter and is tested with fixed instants; resolver tests use fixtures far from today (2001 and 2099 dates) so no boundary depends on the real clock (`testing.md`, "Time in Tests").
- **Performance:** one indexed read (`idx_registration_options_event_id`), at most one `EXISTS` over `schedules` (indexed on `event_id`, as the list's own correlated reads), no per-row secondary query, nothing added to `Query.events` or `Query.eventBySlug`.
- **No existence oracle:** unknown, malformed, soft-deleted and merged events all return `[]`.
- **Not rate limited in this story.** The read exposes only host, label and a masked number (no secret), the id space is random uuids, and the per-IP budget of Story 0.57 is the reveal's (12.10), not the read's (AD-55 Rule 3). Recorded so nobody adds a limiter here by reflex.

### `PUBLIC_ROOT_FIELDS` entry (owner correction, G1-9)

```ts
'Query.registrationOptions': {
  reason: 'Public event detail: the call-to-action bar reads safe descriptors (opaque id, label, type, destination host, masked phone) without a session. It returns no URL, no number and no user identifier; the number is revealed only by Story 12.10.',
  source: 'Story 12.3; AD-55 Rule 3 and the AD-7 amendment (CC-261124-vjh); PRD FR131; epic-12-readiness G1-9',
},
```

The project rule says an entry is a product decision, so ask rather than add one to make the test pass. Here the owner named the entry in the batch decisions (2026-12-02) and the gate approves its text.

### Exclusion ratchet (AC 5), `registration-options.read.ratchet.test.ts`

- It reads source as text (precedent: `codegen-consistency.test.ts` reads `../web/src/generated/graphql.ts` from `process.cwd()`), skipping `generated/`, `node_modules`, `.next` and test files.
- **Whole-tree rule:** under `apps/web/src`, `packages/ui/src` and `packages/analytics/src`, no file mentions `registrationOptions`, `RegistrationOptionDescriptor` or `RegistrationOptions` except the files in `ALLOWED_READERS` (an exported constant, **empty** in this story, each future entry with a reason and the story). Stories 12.1a (its moderator preview document `moderation/reextract.graphql` and the preview component(s)) and 12.5 (its document and components) each add their readers and a test case there, in their own pull requests (owner decision, 2026-12-02). The list applies to `.graphql` documents too; the cached event read and metadata, share and analytics files are banned even when listed.
- **Permanent rule:** a file whose path matches `/(metadata|opengraph|og-image|share|analytics|posthog|seo|json-ld|sitemap)/i` never mentions them, even when allow-listed.
- **Schema rule:** walking object types from `Event`, `EventConnection` and `ReextractionPreviewEvent`, none has a field whose named type is `RegistrationOptionDescriptor`, and `Query.registrationOptions` is the only root field returning it. (The preview keeps its own moderator-only `ReextractionPreviewRegistrationOption`.)
- **Cached read rule:** `get-event-by-slug-cached.ts` and every `.graphql` under `apps/web/src` do not mention the field.
- A detector self-test (snippets that must and must not be flagged), as `auth-surface.ratchet.test.ts` does for its own detector.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch; no migration. The table, the enums and the constants exist since Story 12.1 and are already pinned to each other by `registration-options.graphql.test.ts`.
- **Contracts that must line up:** `RegistrationOptionDescriptor` (domain TypeScript) ⇄ GraphQL `RegistrationOptionDescriptor` ⇄ generated `resolvers-types.ts` ⇄ generated `apps/web/src/generated/graphql.ts`. Nullability: `label`, `destinationHost`, `maskedPhone` are nullable strings (the column `label` and `url` are nullable; a number exists only on number rows); `id`, `type`, `lowConfidence` are non-null; `type` reuses `RegistrationOptionType` (`LINK | WHATSAPP | PHONE | FILE | CONTACT`, the column is a non-null Postgres enum).
- **Required TypeScript changes:** the new domain module and its export; the generated files; the resolver's row type comes from the drizzle select (no `any`).
- **Backward compatibility and rollout:** additive only. Deploy order **API only** (G1-1): `deploy-infrastructure` serves the new field; no web document reads it in this story, so the web going live 2.5 to 3 minutes earlier changes nothing, and `check:graphql-skew` has nothing to compare beyond the regenerated types. The first web reader (12.5) merges only after this story's `deploy-infrastructure` job is green.
- **Verification checks:** V4 (generated diff is additions only) and V5 (skew check), the descriptor-shape test (no `url`/`phone` fields) and the serialized-response test.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable logic → `packages/domain`** (descriptor, public id, mask, safe label; pure). **DB-coupled SQL → `packages/graphql-select`** (the retention builder, the backend-only package that already holds `activeOnly` and `buildActiveEventCondition`; not `packages/domain`, which must stay free of Drizzle). **Resolver and tests → `apps/backend`.** Constants stay in `packages/shared-types` (nothing new there).
- **Package rules:** no `zod`, no state library, no new dependency anywhere, nothing under `apps/web` except the regenerated file. `ajv` is not needed (the only input is one `ID!`, checked by the uuid test).
- **State, loaders, i18n:** none in this story (API only; no locale keys). **For Story 12.5, recorded here:** the option list is Server State read per visit through the first web reader; its loader is non-blocking (a skeleton or an absent bar until it answers); the page never waits on it, and it is never cached with the event page.
- **Analytics (AD-5/AD-55 Rule 4):** no PostHog event, none to add. The exclusion is the ratchet of AC 5; the `ph-no-capture` marking of the bar and sheet belongs to 12.5 and 12.6 (G1-10).
- **Cloud/external service:** none. `SETUP_WALKTHROUGH.md` is not touched. No new service, queue, Lambda, scraper, database, host or major library, so `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` do not change (CLAUDE.md §4).
- **Event query DSL (AD-1/AD-2):** no event collection is retrieved; the read returns options of one event by id and is not an event query.
- **Three-queue architecture / adapter pattern (Gate 1 fact):** no change; no queue message, no AI call.
- **Migration rule:** none expected. If `drizzle-kit generate` reports a schema change, stop: something is wrong, ask the owner. Any migration would run on production at merge and must be drizzle-kit generated, never hand-written.

### Previous story intelligence (Story 12.1, PR #303, merged)

- The write side is done and reviewed: `registration_options` has `LINK` rows only; `phone_e164` exists and is never written before 12.8. `selectRegistrationOptions`, `getDestinationHost` and `toRegistrationOptionPreview` are in `packages/domain/src/events/select-registration-options.ts`; the helpers are in `apps/backend/src/lib/events/registration-options.ts`.
- Facts from the 12.1 review that bear on 12.3: a link a user adds through a correction never becomes an option; a URL over 2000 bytes is not an option (it stays in `events.links`); the preview echoes the label verbatim, so the label rule of AC 8 is open there too (12.1a).
- Patterns to copy: the Yoga-based GraphQL test in `registration-options.graphql.test.ts` (schema built from the merged `.graphql` files, `mockUser`, rows created and removed by the test); the real-database test style in `registration-options.test.ts` (`db.insert(events)` with a suffix, `t.after` deleting events so the FK cascade removes options; the row-count ratchet fails the run otherwise); the fixed-instant fixture matrix style of `lib/data-scripts/active-selector.test.ts`.
- Review lesson (12.1): lists are starting points, edge cases (size, subdomains, sources) surfaced in review; state boundary cases in the tests up front (done in Testing Requirements).
- Git: the last commits are the 12.1 merge (PR #303) and the batch decisions file; no other work touches these files.

### Project Structure Notes

- New files sit beside their neighbours: domain module beside `select-registration-options.ts`; builder beside `active-sql.ts`; resolver tests in `apps/backend/src/schema/` (Yoga) and `apps/backend/src/lib/events/` (database matrix); `apps/backend/src/schema/*.graphql` is the merged glob, so the new query goes into the existing `registration-options.graphql`.
- Backend tests use `node:test` with `db` from `../db/client.js`; the builder test uses `tsx --test` (`packages/graphql-select`); domain tests use `tsx --test` under c8 (100% gate).
- Variance: none.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.3", Epic 12 header, "Story 12.9", "Story 12.4" (ids and `/go/`)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, G1-6, G1-9, G1-10, G3-3, "AC corrections", "Owner answers"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-55 (lines 3988-3998), AD-56, AD-57, AD-8 and its Epic 12 amendment (line 166), AD-7 and its amendment (lines 130-132), AD-40]
- [Source: PRD §3.19 FR131 (line 380), FR132-FR134 (lines 330, 383-385), §4.22 (line 1842)]
- [Source: `_bmad-output/project-context.md` (core and the "Planned changes in flight" block); `project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `packages/graphql-select/active-sql.ts`, `past-cutoff-sql.ts`; `apps/backend/src/schema/auth-surface.ratchet.test.ts`; `_bmad-output/implementation-artifacts/12-1-store-registration-links-in-their-own-table.md`]
- [Source: batch decisions `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-3.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; "Planned changes in flight: Epic 11 and Epic 12" block applied: extraction prompt and schema untouched; list query, event card, `/go/` and geocoding untouched; the PUBLIC_ROOT_FIELDS rule applied with the owner's named entry)
- [x] Area rules: `project-rules/backend-database.md`, `security.md` (backend, `packages/graphql-select`), `testing.md` (tests in every package)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 12 readiness sweep
- [x] Architecture spine: AD-55 (rules 2 to 4), AD-7 and its amendment, AD-8 (hard-delete exception: nothing deleted here), AD-57 (id contract for `/go/`), AD-56 (the one detector stays 12.8's)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; no shard changes (no infra change); `2-backend.md` checked in Task 6.3
- [x] PRD: §3.19 FR131, §4.22 (markers updated for what ships)

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else)
  - `packages/domain/src/events/registration-option-descriptor.ts` (new) + `registration-option-descriptor.test.ts` (new); `events/index.ts`; `src/public-api.test.ts` only if it lists exports; `docs/badges/domain-coverage.json` (regenerate with `pnpm coverage:badge` when coverage moves).
  - `packages/graphql-select/retention-sql.ts` (new) + `retention-sql.test.ts` (new); `index.ts`.
  - `apps/backend/src/schema/registration-options.graphql`; `resolvers.ts` (one resolver); `auth-surface.ratchet.test.ts` (one entry); `registration-options.read.test.ts` (new); `registration-options.read.ratchet.test.ts` (new); `apps/backend/src/lib/events/event-retention.test.ts` (new); `apps/backend/src/generated/resolvers-types.ts`.
  - `apps/web/src/generated/graphql.ts` (regenerated; the only `apps/web` file).
  - Docs and records: PRD, spine, `_bmad-output/project-rules/backend-database.md`, `docs/infrastructure/2-backend.md` only if it lists public queries; `_bmad-output/planning-artifacts/epics.md` (Story 12.3 owner answers, Story 12.9 note), `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (G3-3 one line), this story file, `_bmad-output/implementation-artifacts/sprint-status.yaml` (status moves only), `_bmad-output/implementation-artifacts/backlog.yaml` (story key appended to CC-261124-vjh).
  - **Not touched:** any `.graphql` document or UI file under `apps/web`, `get-event-by-slug-cached.ts`, `Query.events`, `Query.eventBySlug`, `active-sql.ts`, `production-extraction-variant.ts` and the request-lock fixtures, `packages/database` (no schema, no migration), `registration-options.ts` write helpers, `select-registration-options.ts`, `apps/infrastructure`, `SETUP_WALKTHROUGH.md`.
- **Rule Mapping**
  - Separate uncached query, never in `Query.events` or the cached read → AC 1; AD-55 Rule 3; project-context ("`Query.events` is the highest-traffic endpoint", "never through `get-event-by-slug-cached.ts`").
  - Public field, no guard, no user identifier → AD-7 Rule 3 and the amendment; the `PUBLIC_ROOT_FIELDS` rule of project-context; `auth-surface.ratchet.test.ts`.
  - Descriptor only, never URL or number → AD-55 Rule 3; PRD FR131 and FR132; G1-6.
  - Retention builder in `packages/graphql-select`, domain stays DB-free → project-context "Code Organization" (no Drizzle in `packages/domain`); persistent rule on DB-coupled logic; AD-55 Rule 2 ("the read predicate already hides an option past its retention"); G3-3.
  - Soft-delete default through `activeOnly` → AD-8 Rule 2 and the invariants lint (no hand-written `isNull(events.deletedAt)`).
  - One host parser, one cutoff call → reuse `getDestinationHost` and `buildPastCutoffDateSql`; never a second definition.
  - Exclusion from meta, share, analytics → AD-55 Rule 4; G1-10; ratchet in this story, markers in 12.5/12.6.
  - Additive GraphQL, API only, skew check → G1-1; Story 0.56; the batch rules.
  - No migration → the batch rule ("expect none"); AD-3 stays satisfied (nothing to generate).
  - Domain logic 100% unit tested; backend integration tests with the real database; fixed `now` → `testing.md`.
  - Nothing merges; no production database, AWS, writer credential, secret or Gemini call; no real caption, name or number in any file; stage named files only; merge `origin/master` before every push → batch rules.
- **Verification Plan** (all local, all offline)
  - **V1** `pnpm --filter @festgrid/domain test` (c8 100% gate) and `pnpm --filter @festgrid/domain build`; `pnpm coverage:badge` and `node scripts/coverage-badge.mjs --check`.
  - **V2** `pnpm --filter @festgrid/graphql-select test` (the builder's SQL text and bound parameters, aliased table, no `AT TIME ZONE`).
  - **V3** the backend tests singly first (`npx tsx --test src/lib/events/event-retention.test.ts`, then the two `registration-options.read` files and `auth-surface.ratchet.test.ts`), then `pnpm --filter backend test` through the row-count ratchet (`apps/backend/scripts/run-tests-with-row-count-ratchet.ts`); every test removes the events it creates (the FK cascade removes the options). The 55 pre-existing, unrelated failures recorded in Story 12.1's Dev Agent Record (scraper, geolocation, account default location suites) may still appear: compare against the baseline, do not fix them here, and report any new failure.
  - **V4** `pnpm --filter backend run codegen` and `pnpm --filter web run codegen`; the diff of `apps/web/src/generated/graphql.ts` shows additions only (one type, one query field and its arguments type); `git status` shows no other `apps/web` file; `codegen-consistency.test.ts` and `schema-consistency.test.ts` pass.
  - **V5** `pnpm --filter web run check:graphql-skew` (default base; CI adds `--require-merge-commit`). If it fails: stop and ask the owner; never add an exception.
  - **V6** `pnpm --filter backend run lint` (including `lint:invariants`), `pnpm --filter @festgrid/domain run lint`, `pnpm --filter @festgrid/graphql-select run lint` if the package has the script, `tsc --noEmit` for backend, domain, graphql-select and web, and `pnpm --filter web build` (the generated file changed).
  - **V7** merge `origin/master` into the branch before every push; re-run V1 to V6 after the merge. `git diff --stat` shows only the files of the File Change Plan; no migration file appears; `drizzle-kit generate` (dry check) reports no schema change.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential or Gemini; a merge of the pull request (the owner decides in the orchestrating session).

## Pre-Coding Approval Gate

**Approval state: APPROVED by the owner, 2026-12-02.** The gate was not delegated (owner batch rule): the owner answered the gate question in the create-story session (AskUserQuestion, request `a05fdf2e-c1d0-44d6-95cb-107dca548816`, answers relayed into the tracked decisions file `decisions/p-12-3.md`): "Approve", with points 1 to 7 below accepted as recommended. No agent, including the decider, approved it.

- [x] Scope confirmation (AC 1 to 10; API only; one query, one descriptor type, one domain module, one retention builder, one ratchet; no UI, no web document, no phone, no reveal, no `/go/`, no migration)
- [x] Architecture and boundary confirmation (rules in `packages/domain`; SQL in `packages/graphql-select`; resolver inline in `resolvers.ts`; no new root-field exception beyond the named `PUBLIC_ROOT_FIELDS` entry; additive GraphQL; Gate 2 not applicable)
- [x] Testing plan confirmation (Testing Requirements; V1 to V7)
- [x] Explicit human approval state: approved by the owner, 2026-12-02
- [x] Gate 1/2/3 prerequisites: none open (Story 0.56 done; Story 12.1 merged; the one finding of the lightweight guard is resolved by the owner's answer and handled inside this story)
- [x] Records edited by this story and approved here: `epics.md` (owner answers under 12.3, a note under 12.9), `epic-12-readiness.md` G3-3 (one line), PRD and spine markers

**Decisions already made by the owner for this story** (2026-12-02, at creation): 12.3 builds the shared retention predicate; only number-carrying options are hidden by date; an unsafe label returns `null`.

**Points the owner confirmed at the gate (all seven accepted as recommended, 2026-12-02)**, each with the recommendation that was put (none changes an AC; each is a mechanical choice the dev agent would otherwise make alone):
1. **Public id `ro_<uuid>`** (AC 3). The raw row uuid with a fixed prefix; Story 12.4 parses it and gives event links another prefix. *Recommendation: accept.* Alternative (an HMAC-derived id) needs a secret that 12.4 creates later and would make 12.3 depend on it.
2. **Mask `+62 8** **** 12` built without `libphonenumber-js`** (AC 9). Shows at most five digits, assumes a two-digit country code as the owner's example does. *Recommendation: accept;* 12.8 can swap in a library-aware mask behind the same contract.
3. **Argument is `eventId: ID!`, not a slug; unknown, malformed, deleted and merged events return `[]`** (AC 7). The page has already resolved the event, aliases are followed by `eventBySlug`, and an empty list reveals nothing. *Recommendation: accept.*
4. **Read limit 20, ordered by `created_at, id`** (Dev Notes). *Recommendation: accept;* the primary action is chosen by 12.5, not by this order.
5. **Label rule false positives** (AC 8): a label with a price, a date or a long number run becomes `null`. *Recommendation: accept* (the client falls back to the host; a price on a button is not wanted anyway, decision 10).
6. **No rate limit on this read** (Dev Notes). *Recommendation: accept;* only the reveal (12.10) is rate limited (AD-55 Rule 3).
7. **Exclusion ratchet with an empty allow-list** (AC 5): Story 12.5 must extend it in its own pull request. *Recommendation: accept.* **Widened 2026-12-02 (owner, PR review):** Story 12.1a may list its readers as well; a reader is every file the story owns, document and components (see Change Log 2a).

## Testing Requirements

Domain: `tsx --test` under c8, 100% lines, statements, functions and branches. `packages/graphql-select`: `tsx --test`, no percentage gate, each branch class named below has a case. Backend: `node:test` with the real local test database, as the neighbouring tests. Each case below is its own test. No network; no real clock for an exact value (fixed `now` for the builder, far-from-today fixtures for the resolver); every test removes the rows it creates (row-count ratchet). **Fictitious data only:** URLs on `example.test`-style hosts with marker path and query strings, numbers of the form `+6280012345678` that are not copied from any data, no real caption or name.

- **Domain (AC 2, 3, 8, 9):** the cases listed in Dev Notes, "The domain rules". Include a descriptor test that serializes the output of a row whose URL path, query and phone digits are markers and asserts none appears, and a type-level assertion that the descriptor type has no `url`/`phone` key.
- **Retention builder, unit (AC 6):** exact SQL text and bound parameters `[instant, 1]`; contains `schedule_past_cutoff_date(` and no `AT TIME ZONE`, no `RESOLVED`, no interval arithmetic; correlates `schedules.event_id` to the passed table's `id`; works with an aliased events table; does not contain `deleted_at`.
- **Retention builder, database matrix (AC 6), `event-retention.test.ts`:** with fixed instants `T1 = 2033-03-10T17:30:00Z` and `T2 = 2033-03-11T02:00:00Z`: the cases of Dev Notes ("Reading"), each at the boundary both sides (inside and outside), plus no-zone UTC, Jakarta and New York `RESOLVED`, `NEEDS_CLARIFICATION` judged in UTC, no end date, two schedules, no schedule, a soft-deleted event still returns "inside" (the builder ignores `deleted_at`), and the negation selects the outside set exactly (the 12.9 use).
- **Resolver (AC 1, 2, 4, 6, 7, 8, 9), `registration-options.read.test.ts` through Yoga with `mockUser = null`:** an anonymous caller gets the options of an active future event; the response has exactly the six fields; the serialized body contains no marker of the URL path, query, scheme-plus-host-plus-path or the phone digits; a `LINK` row gives its host (`www.` removed); a `PHONE` row on a future event gives a masked phone and a null host; a `PHONE` and a `WHATSAPP` row on a past event (2001 dates) are not returned while a `LINK` and a `FILE` row of the same past event are; a row with `phone_e164` on an event with no schedule is not returned; a malformed id, an unknown uuid, a soft-deleted event and an event with `merged_into_event_id` set give `[]` with no error; the unsafe-label rows (URL, bare domain, digit run) give `label: null` and a clean label is kept; ordering is stable (`created_at`, `id`); at most 20 rows; `lowConfidence` is passed through; the id has the `ro_` form and parses back to the row uuid.
- **GraphQL shape and ratchets (AC 1, 2, 4, 5):** the type `RegistrationOptionDescriptor` has exactly `id, type, label, destinationHost, maskedPhone, lowConfidence`; `Query.registrationOptions` is `[RegistrationOptionDescriptor!]!`; `auth-surface.ratchet.test.ts` passes with the new entry (and would fail without it); the exclusion ratchet and its detector self-test pass; `Event` and `EventConnection` have no field of the descriptor type.
- **Alignment (AC 10):** the committed generated files contain the descriptor type and the query; `codegen-consistency.test.ts` and `schema-consistency.test.ts` stay green.
- **Unhappy paths (`testing.md`, Definition of Done):** malformed id, deleted and merged events, past-retention number rows, unsafe labels and invalid E.164 each have their own test.
- **Definition of Done for Testing:** a happy path and an unhappy path exist for each new rule; coverage does not drop; the domain coverage badge is regenerated if it moved.

## Deliverables Checklist

- [x] `registration-option-descriptor` (domain) with tests at 100% and the export
- [x] `retention-sql.ts` with unit tests and the database matrix test
- [x] `Query.registrationOptions` (schema and inline resolver) and the `PUBLIC_ROOT_FIELDS` entry
- [x] Exclusion ratchet with detector self-test and the empty allow-list
- [x] Both generated files regenerated and committed (additions only); skew check passed
- [x] Records: PRD and spine markers, `backend-database.md` sentence, `epics.md` (12.3 answers, 12.9 note), readiness G3-3 line, backlog row, sprint status
- [ ] Dev Agent Record with V1 to V7 output (done); the pull request opened with a description that states: API only, no migration, the new public field and its text, the retention builder 12.9 reuses; no merge

## Out of Scope

- Any web reader, document or UI: the action bar, the sheet, the low-confidence mark and their `ph-no-capture` (Stories 12.5 and 12.6); the exclusion ratchet's allow-list is extended there (and by Story 12.1a for its preview document).
- `/go/`, `isAllowedDestination`, the blocklist and the kill switch, event-link ids (Story 12.4); the id parser of this story is what 12.4 uses.
- Phones, WhatsApp detection and storage, `detectRegistrationPhones`, `scrubContactData`, `libphonenumber-js` (Story 12.8); the sweep that deletes phones (Story 12.9, which reuses `buildEventWithinRetentionCondition`); the reveal and its per-IP budget (Stories 12.10 and 0.57).
- The moderator preview's label (`toRegistrationOptionPreview` still echoes the label verbatim): Story 12.1a reuses `toSafeRegistrationLabel` for the host-only list if the owner wants it there; not changed here (12.1 is merged and its preview behaviour is not part of this story).
- QR (Story 12.2), prices (Story 12.7), any change to the extraction prompt or response schema (Story 11.2 is not built), any change to `Query.events`, `Query.eventBySlug` or the cached read.
- A per-IP limiter for this read; a `Cache-Control` header on the API response; following slug aliases; a migration or an index.
- Merging the pull request, any production database access, AWS, a secret, Gemini calls.

## Definition of Done

- All ten ACs satisfied, with the three creation answers applied.
- All tests of Testing Requirements pass, including the 100% domain gate, the row-count ratchet and the skew check; V1 to V7 recorded.
- Lint and type checks pass for domain, graphql-select, backend and web.
- `git status` shows only the files of the File Change Plan; the only `apps/web` change is `src/generated/graphql.ts`; no migration file; `origin/master` merged before every push.
- The pull request is opened (no `--merge`, no auto-merge); the owner decides about the merge in the orchestrating session.

## Completion Status

Status: done (implemented and reviewed 2026-12-02; the PR review follow-up is applied, see Change Log). Context analysis completed on 2026-12-02: the epic, the readiness report, the batch decisions, Story 12.1 (merged), AD-55/56/57/7/8, the PRD sections, the area rules and the code this story builds on (`active-sql.ts`, `past-cutoff-sql.ts`, `select-registration-options.ts`, `auth-surface.ratchet.test.ts`, the public `relatedEventIds` and `eventBySlug` resolvers, the 12.1 tests) were read. Three questions were put to the owner and answered the same day (above). The Pre-Coding Approval Gate was approved by the owner on 2026-12-02 (section "Pre-Coding Approval Gate"); the dev agent may start.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5), orchestrated batch p-12-3, 2026-12-02.

### Debug Log References

- The backend consumes `@festgrid/domain` and `@festgrid/graphql-select` through their built `dist`; both were rebuilt before the backend tests saw the new exports.

### Implementation Plan

- Domain rules (pure, 100% covered) in `registration-option-descriptor.ts`, reusing `getDestinationHost`; no `libphonenumber-js`.
- `buildEventWithinRetentionCondition` in `packages/graphql-select/retention-sql.ts`, built on `buildPastCutoffDateSql` with `REGISTRATION_RETENTION_GRACE_DAYS = 1`; no soft-delete guard (the resolver adds `activeOnly(events)`; 12.9 uses the negation).
- Inline `Query.registrationOptions` resolver: uuid check first (existing `UUID_PATTERN`), join to `events`, `activeOnly`, `merged_into_event_id IS NULL`, retention only for rows with a number, order `created_at, id`, limit 20, mapped by `toRegistrationOptionDescriptor`.
- Exclusion ratchet scans `apps/web/src`, `packages/ui/src`, `packages/analytics/src` with an empty `ALLOWED_READERS`.

### Completion Notes List

- All ten ACs implemented; the three creation answers and the seven gate points applied. API only, additive, no migration (`git status` shows no migration file).
- Tests added: domain 29 cases (100% gate holds, badge unchanged at 100%); builder unit 7; database matrix 12 (`event-retention.test.ts`, T1/T2, both sides of each boundary, negation exact); resolver 12 through Yoga (`registration-options.read.test.ts`); exclusion ratchet and detector self-test 11; `auth-surface.ratchet.test.ts` passes with the new entry.
- Verification Plan, run locally and offline:
  - V1 `pnpm --filter @festgrid/domain test` passes at 100%; `pnpm coverage:badge` and `node scripts/coverage-badge.mjs --check` current.
  - V2 `pnpm --filter @festgrid/graphql-select test`: 77 pass.
  - V3 backend tests singly first (retention matrix, both `registration-options.read` files, `auth-surface.ratchet`), then the full unfiltered `run-check --kind test`: every package except `infrastructure` passed, including backend through the row-count ratchet (no leftover rows, no new failures).
  - V4 both codegens run; `apps/web/src/generated/graphql.ts` diff is 16 additions, 0 deletions; the only `apps/web` file changed.
  - V5 `pnpm --filter web run check:graphql-skew`: passed, 0 accepted exceptions.
  - V6 unfiltered `run-check --kind lint` (8/8) and `--kind build` (8/8, includes `web build`) pass; `pnpm --filter backend run lint:invariants` clean.
  - V7 no migration file; `origin/master` is to be merged before the push (not pushed in this run).
- **Flag for the owner:** `[infrastructure]` tests fail in this sandbox (27 in the full run; 2 files fail alone) with "Missing required environment variables for prod deploy: SUPABASE_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, SES_FROM_EMAIL_ADDRESS". The variables are absent here (CI sets them); `apps/infrastructure` is untouched by this story. The invariant-sweep file passes when run alone. Not fixed here; CI is the check.
- Architecture check (CLAUDE.md section 4): no service, queue, Lambda, scraper, database, host or library added, so `architecture-diagram.md` and `high-level-overview.md` are unchanged. `docs/infrastructure/2-backend.md` lists no public GraphQL queries, so nothing added (Task 6.3).
- Records: PRD section 3.19/4.22 and spine AD-55 markers updated (read built; phones, reveal, QR, UI still planned); one sentence in `project-rules/backend-database.md`. `epics.md` (12.3 answers, 12.9 note), readiness G3-3 line and the backlog row were already written at creation and needed no change.
- Not done by design: no push, no pull request, no merge in this run.

### File List

- `packages/domain/src/events/registration-option-descriptor.ts` (new)
- `packages/domain/src/events/registration-option-descriptor.test.ts` (new)
- `packages/domain/src/events/index.ts`
- `packages/graphql-select/retention-sql.ts` (new)
- `packages/graphql-select/retention-sql.test.ts` (new)
- `packages/graphql-select/index.ts`
- `apps/backend/src/schema/registration-options.graphql`
- `apps/backend/src/schema/resolvers.ts`
- `apps/backend/src/schema/auth-surface.ratchet.test.ts`
- `apps/backend/src/schema/registration-options.read.test.ts` (new)
- `apps/backend/src/schema/registration-options.read.ratchet.test.ts` (new)
- `apps/backend/src/lib/events/event-retention.test.ts` (new)
- `apps/backend/src/generated/resolvers-types.ts`
- `apps/web/src/generated/graphql.ts`
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`
- `_bmad-output/project-rules/backend-database.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `_bmad-output/implementation-artifacts/12-3-read-registration-options-through-a-separate-uncached-query-that-returns-safe-descriptors-only.md`

### Change Log

- 2026-12-02: Story 12.3 created (ready-for-dev).
- 2026-12-02: Pre-Coding Approval Gate approved by the owner (seven confirmation points accepted as recommended).
- 2026-12-02: Implemented Story 12.3 (domain rules, shared retention builder, `Query.registrationOptions`, exclusion ratchet, codegen, records); status review.
- 2026-12-02, PR review follow-up (pull request comments, owner's review):
  1. The label guard ignores every separator class (`\s`, `\p{P}`, `\p{S}`, `\p{M}`, `\p{Cf}`) instead of a fixed list; tests for en dash, em dash, non-breaking hyphen, middle dot, pipe, zero-width space and keycap digits (each with a full number gives `null`), and `Rp 75.000` kept.
  2. **Owner decision (2026-12-02, agreed with the recommendation in their local session and asked for the comment on the pull request):** the exclusion ratchet may allow listed readers for both Story 12.1a's moderator preview document and Story 12.5's reader. The list now applies to `.graphql` documents too; the cached event read and metadata, share and analytics files stay banned even when listed. The list stays **empty** in this pull request; 12.1a and 12.5 add their entries in their own pull requests. Self-tests: an allow-listed `.graphql` reader passes and an unlisted one is flagged; the cached read and a `.graphql` of a share concern are flagged even when listed. This widens gate point 7.
  2a. **Clarification (owner, 2026-12-02, typed in the orchestrating session after a local simulation):** "one reader per story" is too narrow. A reader is **every file the story owns**, the `.graphql` document and the components that show the data; with only the document listed the ratchet still fails on the component. The mechanism already supports several entries, so no code change. Story 12.1a lists its document and preview component(s), Story 12.5 its document and the action bar, side card and modal footer components; each story writes its list when it is created. Recorded in `project-context.md` (block "Planned changes in flight"), `epics.md` (12.1a, 12.5) and the comment above `ALLOWED_READERS`.
  3. The ratchet keys its sources with forward slashes on every platform (`path.relative(...).split(path.sep).join('/')`), so it passes on Windows.
  4. Records: story lines about the examples and the separator set, decisions file, and `epics.md` Story 12.1a (it adds its preview document to the allow-list).
  5. Not part of this change (raised in the review): which schedule stages count as "event end" for retention (decide before Story 11.4 or in Story 12.9), and the option order (it follows `created_at` then id, not the order of the links in the post; Story 12.5 must not rely on it; keeping post order needs a position column).
  6. Sprint status: Story 12.3 `done`, Story 12.1 `done` (its pull request #303 is merged).

### Review Findings

Code review 2026-12-02 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; baseline 9199d0b..HEAD). 1 decision, 4 patch, 0 defer, 12 dismissed.

- [x] [Review][Decision] RESOLVED 2026-12-02 (owner): keep AC 8 as built, "price or date" means only the 6+ digit run; dismissed, no change. Label rule: does "price or date" mean only the 6+ digit run? Owner decision 5 says a label that holds a price, a date or any run of 6+ digits becomes null; AC 8 and the code only cover a URL-like token or 6+ digits. `Rp 75.000`, `Rp 50k`, `08/12/2026` and `Daftar sebelum 12 Desember` were returned as stored. *(Corrected 2026-12-02 after the PR review: once the separator patch added `/` and `:`, `08/12/2026` and `Sesi 10:00-12:00` are `null`; `Rp 150.000` is `null` and `Rp 75.000`, `Rp 50k` and `Daftar sebelum 12 Desember` are kept. The decision stands: only the 6+ digit run and a URL-like token are nulled.)* Changing it means new price and date patterns (AC 8 changes). [packages/domain/src/events/registration-option-descriptor.ts:70]
- [x] [Review][Patch] Digit-run guard misses a number written with `/ , _ * :` separators or non-ASCII digits (`0812/3456/789`, fullwidth or Arabic-Indic digits): a phone number can pass as a label. Widen the separator set and normalise digits (NFKC / `\p{Nd}`) before the 6-digit test, with tests. [packages/domain/src/events/registration-option-descriptor.ts:78]
- [x] [Review][Patch] `destinationHost` is `''` instead of `null` for a URL with no hostname (`mailto:`, `tel:`, `data:`); return `null` and add a test. [packages/domain/src/events/registration-option-descriptor.ts:90]
- [x] [Review][Patch] Exclusion ratchet: `isTestFile` is given `entry.name`, so the `__tests__` directory check never matches. Pass the repo-relative path. [apps/backend/src/schema/registration-options.read.ratchet.test.ts:47]
- [x] [Review][Patch] Exclusion ratchet can pass vacuously per root: a missing root directory is skipped silently and only a combined `> 50` file count guards it. Assert each of the three roots exists and has files. [apps/backend/src/schema/registration-options.read.ratchet.test.ts:41]
