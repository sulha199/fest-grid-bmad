---
baseline_commit: b9b77c7f30c38a07ba1121ffbd2db57333d2769d
---

# Story 12.4: Add the first-party link endpoint `/go/` with allow-list, blocklist and kill switch, and move the existing event links onto it

## Story Details

- Epic: 12
- Story ID: 12.4
- Status: in-progress (part A built and in review; parts B and C not started; never `done` from part A)
- Parts: **A** (API, additive: this batch `p-12-4`), **B** (web) and **C** (API follow-up), each its own pull request. **This story file covers all three so the plan is in one place; only part A is built in batch `p-12-4`.** Story 12.4 is NOT marked `done` here or in `sprint-status.yaml` by part A; it stays `in-progress` until B and C are merged (owner, 2026-12-02; `epic-11-12-execution-slices.md`, slice C5).

<!-- Created 2026-12-02 by bmad-create-story in the orchestrated batch p-12-4 (one story, part A only). Decisions from the batch file `mailbox/context/12.4_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-4.md`) are applied. The design questions were put to the owner's local session and the answers relayed (section "Owner decisions at creation"); a relayed answer is never a gate approval. The Pre-Coding Approval Gate below was put to the owner and approved for part A through the owner's local session, the route the decisions file names; the decider never approves it. Nothing in this story merges, touches production, AWS, a secret value or Gemini. -->

## Story

As a visitor,
I want every organizer link of an event to go through a checked first-party link,
so that a bad or blocked destination is stopped even on old events.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.4" (including its owner-answers bullet of 2026-12-02) plus the readiness corrections (`epic-12-readiness.md` G1-2, G1-3, G1-5, G1-9, G3-3, G3-4) and the owner decisions below. The dev agent changes neither `epics.md` nor the wording of an AC on its own. **Part A satisfies AC 1 to 10 on the API side only; AC 11 to 14 are parts B and C.**

1. **Endpoint contract, API side (AD-57 Rule 1).** **Given** the API field `Query.resolveOutboundLink(id: ID!)`, **then** it accepts only an opaque id, never a URL (its only argument is `id: ID!`; a URL given as the id answers UNAVAILABLE). It checks, in this order: the id form, the scheme allow-list, the host blocklist and the kill switch, and returns `{ outcome: REDIRECT, url }` or `{ outcome: UNAVAILABLE, url: null }`. An unknown, malformed, expired (deleted or merged event), blocked or removed id is UNAVAILABLE with no reason given (no oracle). The route that answers 302 or the first-party page is part B.
2. **Scheme allow-list and the `http` rule (owner decision B2).** **And** only `https` (and `tel`, for the options of Story 12.10) passes the pure rule `isAllowedDestination` in `packages/domain`. A stored `http://` URL is rewritten to `https://` (the scheme only; host, path, query and fragment unchanged; an explicit default port `:80` is dropped by URL parsing and the result is tested; no probing of the destination) and then passes the same checks. A URL with userinfo (`https://user:pass@host`), any other scheme (`javascript:`, `data:`, `file:`, `ftp:`, `mailto:`), an empty host or an unparsable URL is UNAVAILABLE. The id of an event link stays derived from the **stored** URL, not the upgraded one.
3. **Host blocklist (AD-57 Rule 1).** **And** a blocked host applies at once to every event, past ones included: an entry `example.test` blocks `example.test` and every subdomain (matched on a label boundary, so `badexample.test` and `example.test.evil.test` are NOT blocked by it). The entry is checked against the destination host after the `http` upgrade; case, a leading `www.` and a trailing dot are normalized.
4. **Kill switch per link (AD-57 Rule 1).** **And** a kill-switch entry targets one public id (`ro_<uuid>` for an option, `el_...` for an event link) and makes that id UNAVAILABLE at once, for past events too. Host blocklist and kill switch live in one table (AC 6).
5. **Number-carrying destinations are UNAVAILABLE until Story 12.10 (owner decision B3 and the G1 condition).** **And** `resolveOutboundLink` answers UNAVAILABLE for every option that carries a number (`phone_e164` not null, or type `WHATSAPP` or `PHONE`) and for every option **whose own destination URL** is on a number host (a `LINK` option with `url` on `wa.me` is refused even when `phone_e164` is null and the type is `LINK`; relayed gate suggestion, 2026-12-03, implementing decision B3) and for every event link whose host carries a phone number (`wa.me`, `m.wa.me`, `wa.link`, `api.whatsapp.com`, `whatsapp.com/send` and `web.whatsapp.com/send`, matched as host or subdomain by the **one** matcher of Story 12.1 `carriesPhoneNumber`, exported from `packages/domain` and not copied). The field is public, so a direct call on the API would otherwise bypass any per-IP limit in the web route. Story 12.10 lifts this check together with the per-IP budget (recorded in `epics.md`). Tests include look-alike hosts (`wa.me.evil.test`, `notwa.me`) and userinfo URLs (`https://wa.me@evil.test/`).
6. **The blocklist and kill-switch store, and its moderator operations (owner decision B1).** **And** part A builds one soft-delete table `outbound_link_blocks` (fields in Dev Notes), generated by drizzle-kit with RLS like the event tables, and three operations, each calling `requireModerator(context)` as its first statement: `Mutation.addOutboundLinkBlock(input)`, `Mutation.deleteOutboundLinkBlock(id, action: SoftDeleteAction!)` and `Query.outboundLinkBlocks`. Adding an entry that exists restores it or returns it (never a duplicate, tested for HOST and for LINK); a soft-deleted entry no longer applies; `DELETE` needs an active entry and `RESTORE` a deleted one, else `INVALID_STATE_TRANSITION`. The moderator page is Story 12.4a, not this story.
7. **Event-link ids are derived at read time (AD-57 Rule 3).** **And** `Event.links` returns a new output type `EventLinkDescriptor { id, label, host, url }` (additive: `links { url label }` keeps validating and returning the same values). `id` is `el_<event uuid>_<hash>`; the hash is a keyed hash (HMAC-SHA256, versioned message, first 16 bytes, base64url) of the event id and the **stored** URL, keyed by the server secret `LINK_ID_HMAC_SECRET`; nothing is stored and no row is written when a link is read or followed. `label` goes through `toSafeRegistrationLabel` (owner decision G3); `host` is `getDestinationHost` (`www.` removed; `null` when the URL does not parse); `url` is still served in part A. The id differs from the `ro_` prefix of options.
8. **Resolution and the double-encoded jsonb (BUG-063).** **And** an `el_` id is resolved by recomputing the hash over that event's `events.links` with a constant-time comparison; the event must be active and not merged; the stored value is read through one pure helper that accepts an array **or** the double-encoded jsonb string (and `null`), with a test that inserts a double-encoded row by raw SQL. A link over 2000 bytes is in `events.links` and still resolves (it is not an option). Test: a link of a past fixture event resolves to REDIRECT and **no row is written** in any table (row counts before and after).
9. **Fail closed when the secret is missing (owner decision, 2026-12-02).** **And** the code reads `LINK_ID_HMAC_SECRET` through `loadBackendEnv` with no default and no fallback; a missing, empty or shorter-than-32-characters value yields no event-link id: `Event.links { id }` fails that field (the `links` list becomes `null`, a log line says why, once per process), `resolveOutboundLink` answers UNAVAILABLE for an `el_` id, and the add-block operation refuses an `el_` target. Option ids (`ro_`) do not need the secret and keep working. The secret value is never logged, returned or put in a file.
10. **The gated full-URL read (owner decision G4, readiness G1-2, owner answer Q10).** **And** `Query.eventLinksForCorrection(eventId: ID!): [EventLink!]!` is guarded by `requireAuth(context)` as its first statement (any signed-in user, as `submitCorrection` is), returns the raw stored links (raw label, full URL) through the existing shared `EventLink` type, unwraps the double-encoded value, and returns `[]` for a malformed id, an unknown, deleted or merged event (no existence oracle). It takes no user id.
11. **Additive GraphQL, API only, no web file.** **And** the GraphQL change is additive: `url` is **never** removed from the shared `EventLink` type (`ProposedEventCorrectionData.links` uses it and `corrections.graphql` reads it), and `Event.links` keeps `links { url label }` valid; no `.graphql` document and no UI file under `apps/web` changes; the only `apps/web` file part A may change is the regenerated, committed `apps/web/src/generated/graphql.ts`; `pnpm --filter web run check:graphql-skew` passes with no added exception (never add one to make it pass: stop and ask the owner).
12. **Part B (web, a later pull request, merged after A's `deploy-infrastructure` job is green).** `getEventBySlug` selects `links { id label host }`; `EventDetailView.tsx` renders `<a href="/go/{id}" target="_blank" rel="noopener noreferrer">` (plain `<a>`, never `next/link`) with the label (host when the label is `null`) and the destination host, the full URL is not in the HTML (test on the rendered page, page and `@modal` route, cached through `get-event-by-slug-cached.ts`); the `/go/[id]` route handler in `apps/web` calls `resolveOutboundLink` and answers 302 with `Cache-Control: no-store` or the first-party "link no longer available" page, `X-Robots-Tag: noindex`, disallowed in `robots.txt`, and `middleware.ts` excludes `go`; the correction dialog reads `eventLinksForCorrection`, its links field is disabled until that read has succeeded, then the form remounts with the real seed (tests (a) and (b) of the epic); its cache patch (`correction-dialog.tsx:258` and `:314`) refetches instead of writing `{url,label}`; Story 4.10's three-state `links` rule is unchanged.
13. **Part C (API follow-up, after B is deployed).** The API makes `EventLinkDescriptor.url` nullable and always `null` (order-safe: old documents still validate; stale tabs show links without a destination), which meets "the public `Event.links` read returns descriptors and no `url`". Removing the field from the schema is a still later API-only pull request. Part C is the API step the epic's Deploy order describes ("the API may make `url` nullable and always null in the same pull request as B"); this story file names it C because the batch file does.
14. **Ratchet 12.z** covers `EventDetailView.tsx`'s link list (Story 12.11z, not this story).

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):
- `Event.links` is a field resolver on every `Event` returned by any root field (`eventBySlug`, `events`, mutations). It must work when the parent row has no `id` selected: the `id` of a link is computed lazily by a field resolver of `EventLinkDescriptor` from the event id the `Event.links` resolver attached, so an old document that asks only `links { url label }` never needs the id or the secret. A test selects `links { id label host url }` through `eventBySlug` and through `events`.
- Old `links { url label }` documents return exactly what they returned before (order, values, `label` possibly absent); only entries without a string `url` are dropped, where today they would have failed `url: String!` anyway.
- `/go/` serves past events by design (FR132): no retention rule applies to links; a soft-deleted or merged event is "expired" (UNAVAILABLE).
- A merge does not move event-link block entries (an `el_` id contains the event id), a host block does; this is recorded for Story 12.4a.
- No per-request click log is built (readiness G3-4); only `secret_missing` and unexpected errors are logged, never a URL, a number or a secret.

## Owner decisions at creation (2026-12-02)

Source: `decisions/p-12-4.md` and the batch file. The owner delegated these questions to their local session, which put them to the owner in a popup and relayed the answers; **none of it approves the Pre-Coding Approval Gate or a merge**.

| Question | Answer |
|---|---|
| G1 Where does `/go/` run? | **Web route handler + public API field.** Part A adds `Query.resolveOutboundLink(id)`; part B adds the `apps/web` route `/go/[id]`. Condition: the field refuses number-carrying options and event links (AC 5) until Story 12.10; a test proves it. Fact: `apps/web/src/app/api/graphql/route.ts` forwards only `authorization` today and adds no proxy secret or visitor IP (Story 0.57 is `backlog`), so a route handler can add them only after 0.57. |
| G2 The keyed-hash secret | **CDK-created placeholder, like the existing seven secrets.** No owner step before merge; nobody creates it first (a secret of the same name made by hand makes the deploy fail with "already exists"). Changes the earlier plan; recorded in `epics.md`, the readiness report and the execution-slices note. |
| G3 Event-link label | **Safe label** through `toSafeRegistrationLabel`; the gated correction read returns the raw label. |
| G4 Gated read authorization | **`requireAuth`, any signed-in user.** |
| B1 The store | **One soft-delete table `outbound_link_blocks` and three moderator operations.** Decided by the local session under the owner's instruction (AD-8 and the soft-delete convention), not a popup choice. Correction: no plain unique index on `(kind, host, target_id)` (NULLs are distinct): two unique indexes, one per column pair (Dev Notes). |
| B2 `http` links | **`/go/` never redirects to `http`:** the scheme is rewritten to `https` (nothing else changes, no probing) and the same checks apply. Production counts shown to the owner: about 14% of the links of active events and 18% on past events are `http`; the accepted cost is that a destination without `https` fails to open. |
| B3 Number links | **UNAVAILABLE until Story 12.10** for any number-carrying destination (option or event link); production counts shown: 1 such link on active events, 4 on past events. The departure from the literal "`wa.me` over https" is the owner's decision. |

Technical suggestions from the local session, applied here as plan, not as owner decisions: keep the generated secret value stable (never rename the construct id or `secretName`: a replacement regenerates the value), follow the pattern of the seven secrets including the `secretsSyncedAt` re-resolution, say in the docs that rotating the value changes every event-link id at the next deploy.

## Tasks / Subtasks

**Part A (this batch).**

- [x] **Task 1: Domain rules, pure and 100% tested (AC: 2, 3, 5, 7, 8)**
  - [x] 1.1 `packages/domain/src/events/outbound-link-policy.ts` (new) + `.test.ts`: `evaluateOutboundDestination(url, blockedHosts)`, `isAllowedDestination`, `normalizeBlockedHost`, `isHostBlocked` (contracts in Dev Notes). Export `carriesPhoneNumber` from `select-registration-options.ts` (it exists as a private function; **do not copy it**) and use it here.
  - [x] 1.2 `packages/domain/src/events/outbound-link-id.ts` (new) + `.test.ts`: `toEventLinkPublicId`, `parseEventLinkPublicId`, `parseOutboundLinkId` (option, event link or null; uses `parseRegistrationOptionPublicId`).
  - [x] 1.3 `packages/domain/src/events/stored-event-links.ts` (new) + `.test.ts`: `readStoredEventLinks(value: unknown): EventLink[]` (array, double-encoded string, `null`, garbage).
  - [x] 1.4 Export the three from `events/index.ts`; regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves; keep the 100% c8 gate.
- [x] **Task 2: Table and migration (AC: 6)**
  - [x] 2.1 `packages/database/schema.ts`: enum `outbound_link_block_kind` (`HOST`, `LINK`) and table `outbound_link_blocks`; run `drizzle-kit generate` (never hand-write the SQL beyond the one RLS line `ALTER TABLE "outbound_link_blocks" ENABLE ROW LEVEL SECURITY;` with its comment, as 0107). If generation reports anything else than this table and enum, stop and ask the owner. `migrations-journal-order.ratchet.test.ts` must pass (never hand-set a `when`).
- [x] **Task 3: Backend library (AC: 1, 4 to 9)**
  - [x] 3.1 `apps/backend/src/env.ts`: `linkIdHmacSecret?: string` from `LINK_ID_HMAC_SECRET`, no default (extend the env test).
  - [x] 3.2 `apps/backend/src/lib/outbound-links/event-link-hash.ts` (new) + test: `deriveEventLinkHash(secret, eventId, url)`, `findEventLinkByHash(secret, eventId, links, hash)` with `crypto.createHmac` and `timingSafeEqual`; `getLinkIdSecret()` that returns the secret or `null` (min 32 characters) and logs `link_id_secret_missing` once per process.
  - [x] 3.3 `apps/backend/src/lib/outbound-links/resolve-outbound-link.ts` (new) + integration test: the whole resolution (Dev Notes, "The resolution").
  - [x] 3.4 `apps/backend/src/lib/outbound-links/outbound-link-blocks.ts` (new) + test: list, add (restore or return existing), delete and restore, with the target-exists check.
- [x] **Task 4: Schema and resolvers (AC: 1, 6, 7, 10, 11)**
  - [x] 4.1 `apps/backend/src/schema/events.graphql`: `type EventLinkDescriptor { id: ID!, label: String, host: String, url: String! }`; `Event.links: [EventLinkDescriptor!]`. `type EventLink` stays as it is.
  - [x] 4.2 `apps/backend/src/schema/outbound-links.graphql` (new): `OutboundLinkOutcome`, `OutboundLinkResolution`, `OutboundLinkBlockKind`, `OutboundLinkBlock`, `AddOutboundLinkBlockInput`, `Query.resolveOutboundLink`, `Query.outboundLinkBlocks`, `Query.eventLinksForCorrection`, `Mutation.addOutboundLinkBlock`, `Mutation.deleteOutboundLinkBlock`.
  - [x] 4.3 `apps/backend/src/schema/resolvers.ts`: inline resolvers (`Event.links`, `EventLinkDescriptor.id|host|label`, the three queries, the two mutations); the guards are the first statement of each moderator and auth operation (the AD-7 ratchet reads statement shapes).
  - [x] 4.4 `apps/backend/src/schema/auth-surface.ratchet.test.ts`: `PUBLIC_ROOT_FIELDS` entry `Query.resolveOutboundLink` (reason and source in Dev Notes).
- [x] **Task 5: Infrastructure (AC: 9)**
  - [x] 5.1 `apps/infrastructure/lib/festgrid-backend-stack.ts`: a `secretsmanager.Secret` `festgrid-link-id-hmac-<stage>` (CDK-created, default generated value, `removalPolicy` as the others), `LINK_ID_HMAC_SECRET` in the **API Lambda only** through `secretValue.unsafeUnwrap()`, `grantRead(apiLambda)`. `festgrid-backend-stack.test.ts`: secret count 7 to 8, the env var and the grant on the API Lambda (and on no other), `GenerateSecretString` present, no `SecretString` literal. The 4 KB Lambda environment limit is checked (the invariant sweep).
- [x] **Task 6: Codegen (AC: 11)**
  - [x] 6.1 Run both codegens; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` only (the web diff is additions only plus the retyped `Event.links`); run `apps/web/fix-codegen.js` as the web codegen script does and check that exactly one `RegistrationOptionType` declaration remains. Run `pnpm --filter web run check:graphql-skew`, web `tsc` and `pnpm --filter web build` (the retyped field must not break a consumer).
- [x] **Task 7: Tests (AC: all)** — Testing Requirements below, written with each task, not at the end.
- [x] **Task 8: Records and docs (AC: 9, 11)**
  - [x] 8.1 `SETUP_WALKTHROUGH.md`: a short note after "One-Time Manual Secrets Population Steps": the link-id secret is created by CDK with a generated value, is **not** populated by hand and **not** created first, and rotating it changes every event-link id at the next deploy. `docs/infrastructure/architecture-diagram.md`: one clause in the "Secrets and keys" row. No service, queue, Lambda, scraper, database, host or library is added, so the diagram and `high-level-overview.md` need nothing else (CLAUDE.md section 4); record the check.
  - [x] 8.2 Markers: PRD FR132 and spine AD-57 (what part A built; the route, the unavailable page and the UI stay planned), the AD-7 amendment (the public field `resolveOutboundLink` is listed), AD-8 amendment sentence for `outbound_link_blocks` (soft delete, no exception), one sentence in `_bmad-output/project-rules/backend-database.md` (the outbound link policy and its single entry points) and in `security.md` (public field, secret, the number check).
  - [x] 8.3 This story file: Status stays `ready-for-dev` until the dev starts, then `in-progress`; **never `done`** from part A. `sprint-status.yaml` moves `12-4-...` to `in-progress` and no further (the sprint-status tool, one line). Gate state, File List and Change Log updated **before** the pull request is opened. `backlog.yaml`: the story key is already on the CC-261124-vjh row (check, do not duplicate).
  - [x] 8.4 Note for Story 12.4a in `epics.md` ("an event-link block does not follow a merge; a host block does").
- [x] **Task 9: Verification (AC: all)** — V1 to V8 of the Verification Plan, output recorded in the Dev Agent Record; the pull request opened (no `--merge`, no auto-merge) with the owner-run steps in its description (PR 307).

**Part B (web, later batch; not built here).** Listed so the plan is complete.

- [ ] B1 `getEventBySlug` selects `links { id label host }`; `packages/ui` `EventDetailView.tsx` and `EventDetailView.types.ts` render `<a href="/go/{id}" target="_blank" rel="noopener noreferrer">` with label (host as fallback), the destination host as visible text and a visually hidden "opens in a new tab" suffix; rendered-page test for page and `@modal` (AC 12).
- [ ] B2 `apps/web/src/app/go/[id]/route.ts` (outside the locale segment), the first-party unavailable page, `robots.txt`, `X-Robots-Tag`, `middleware.ts` matcher excluding `go`; it calls the API server side. **Part B also needs:** the route handler runs on Vercel and calls `BACKEND_GRAPHQL_URL`; today `api/graphql/route.ts` forwards only `authorization`, so before Story 12.10 the visitor IP and the proxy secret reach the API only after Story 0.57; one owner-run Vercel preview request confirms the route handler sees the visitor IP header before 12.10.
- [ ] B3 Correction dialog: a co-located hook `use-event-links-for-correction.ts` in `apps/web/src/features/events/`, links field disabled until the gated read has succeeded, remount (`formKey` + 1) with the real seed, tests (a) and (b), cache patch refetches; `CorrectionForm` gains a `linksDisabled` prop and a hint (Gate 2 findings below).
- [ ] B4 Locale keys (en and id), axe, keyboard and screen-reader cases for the unavailable page and the disabled field; `ph-no-capture` is not needed on the event-link list (G1-10 names the bar and the sheet), but the destination host text stays plain.

**Part C (API, after B is deployed).**

- [ ] C1 `EventLinkDescriptor.url` nullable and always `null`; tests that old documents still validate; the owner decides when breaking stale tabs is accepted before the later API-only removal.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-12-01 (`epic-readiness/epic-12-readiness.md`, `swept: true`); their findings are cited, not re-derived: **G1-1** (deploy order: A merges and deploys before B reads the new fields), **G1-2** (`Event.links` gets its own output type; `url` never leaves `EventLink`; the dialog trap and its fix are part B), **G1-3** (where `/go/` runs: decided by the owner above; the middleware-plus-rewrite question is moot for the route handler), **G1-4** (`/go/` must not hand out a number without the reveal: AC 5), **G1-5** (one table for blocklist and kill switch, `requireModerator` mutations, `isAllowedDestination` pure with the blocklist as an argument), **G1-9** (public root field entry for the resolve operation; no user identifier in its return type), **G3-2** (no trusted client IP until Story 0.57; the route cannot see the visitor today), **G3-3** (the HMAC secret and the store are this story's), **G3-4** (no click log).

**Gate 2 (UI), run for this story (Freya/Sally lens, 2026-12-02): No gap found.** Part A has no UI. For B and C: no new reusable component or hook belongs in `packages/ui`; the event-link row is the same anchor with a new `href`, a label or host fallback and a host suffix (a tiny local helper, not a component); the unavailable page is a one-off route page built from existing primitives in `apps/web` (extract an `UnavailableNotice` to `packages/ui/src/core` only if a second "gone" page appears); the gated-read hook is dialog-local, co-located in `apps/web/src/features/events/`; the unavailable page ships no later than the redirect route so a visitor never meets a bare 404. Locale keys to list in part B (en / id): `go.unavailable.title` "This link is no longer available" / "Tautan ini sudah tidak tersedia"; `go.unavailable.body` "It may have expired, been removed or been blocked." / "Tautan mungkin sudah kedaluwarsa, dihapus, atau diblokir."; `go.unavailable.backToEvents` "Back to events" / "Kembali ke acara"; `correction.links.loadingHint` "Loading current links…" / "Memuat tautan saat ini…"; `correction.links.unavailableHint` "Current links couldn't be loaded. Your other changes will still be saved; links stay unchanged." / "Tautan saat ini tidak dapat dimuat. Perubahan lain tetap disimpan; tautan tidak diubah."; `events.detail.linkOpensNewTab` "opens in a new tab" / "terbuka di tab baru". Accessibility: one `h1` and a focusable action on the unavailable page and the title as the document title; the disabled field carries `disabled`, `aria-disabled` and `aria-describedby` to the hint, the loading state is announced with `role="status"`; the host is visible next to every link (trust line); no nested controls; a case in the axe, keyboard and screen-reader suites. The subagent was given the EXPERIENCE.md excerpt "Planned: Event Registration and Call to Action" and the link facts, not the whole DESIGN.md (it holds no event-link tokens beyond the existing detail styling).

**Lightweight guard (what the sweep did not anticipate), one finding, handled inside this story:** the sweep says "the HMAC secret lives only in the API" and "create it locally"; the owner chose a CDK-created placeholder instead (decision G2), which changes the infra tests (secret count 8) and the docs. No new story, no Epic 0 story and no `sprint-status.yaml` entry is added. The dedup apply role: `mergeEvents` and `undoEventMerge` never touch `outbound_link_blocks` (checked in `merge-events.ts`, which writes `events`, `event_posts`, `event_match_candidates`, `event_merges`, `event_slug_aliases`, `favorites`, `calendar_additions`, `reports`, `registration_options` and `schedules`), and the role does not read the table, so **no `GRANT` is needed** and none is written; `merge-events-grants.test.ts` stays green because `mergeEvents` writes no new table.

### Current code state, what changes, and what must be preserved

| File | Today | This story (part A) | Must be preserved |
|---|---|---|---|
| `apps/backend/src/schema/events.graphql` | `type EventLink { url: String!, label: String }`; `Event.links: [EventLink!]` (line 146); no field resolver | adds `EventLinkDescriptor`; `Event.links: [EventLinkDescriptor!]` | `EventLink` unchanged (`ProposedEventCorrectionData.links` in `extraction.graphql:40`); every old `links { url label }` document validates |
| `apps/backend/src/schema/resolvers.ts` (5,377 lines) | `Event: {...}` map from line 5078 has no `links` resolver (the default property resolver returns `parent.links`, which Drizzle already parses even when the jsonb is double-encoded); `Query.registrationOptions` at 4559 (public, inline); `submitCorrection` sets `events.links` through `sanitizeEventLinks` (1696-1707) | `Event.links`, `EventLinkDescriptor.*`, five root operations | the AD-7 ratchet reads this file's AST: each operation is an inline arrow function with the guard as its first statement; `submitCorrection` and `removeLinkOptionsNotListed` untouched |
| `apps/backend/src/schema/auth-surface.ratchet.test.ts` | `PUBLIC_ROOT_FIELDS` has the entries up to `Query.registrationOptions` | one more entry | the "exact" tests |
| `packages/domain/src/events/select-registration-options.ts` | `getDestinationHost` (exported), `carriesPhoneNumber` and `isHostOrSubdomain` (private) | exports `carriesPhoneNumber` (and `isHostOrSubdomain` if the new module needs it) | `selectRegistrationOptions` behaviour and its tests |
| `packages/domain/src/events/registration-option-descriptor.ts` | `toRegistrationOptionPublicId`, `parseRegistrationOptionPublicId` (`ro_`), `toSafeRegistrationLabel` | reused as they are | the contracts and tests |
| `packages/domain/src/events/sanitize-event-links.ts` | `isAllowedHttpUrl`, `sanitizeEventLinks` (write-time, http or https, cap 10) | reused; **not changed** (the write path keeps accepting `http`) | writes still pass `sanitizeEventLinks` |
| `packages/database/schema.ts` | `registrationOptions` at 611; `events.links: jsonb<EventLink[]>` at 518; `embedDomains` is the soft-delete moderator-table precedent | enum and table `outbound_link_blocks` | every other table |
| `apps/backend/src/env.ts` | `loadBackendEnv()` with one field per variable, credentials without defaults | `linkIdHmacSecret` | the rest |
| `apps/infrastructure/lib/festgrid-backend-stack.ts` | seven `secretsmanager.Secret`s (139-167), `secretsSyncedAt` (283) on the Lambda environments, `grantRead` calls (880-904) | an eighth secret, one env var and one grant on `apiLambda` | the other Lambdas' environments (least privilege) and the 4 KB limit |
| `apps/infrastructure/lib/festgrid-backend-stack.test.ts` | asserts exactly 7 secrets (line 62) | asserts 8 and the new wiring | the walkers for env versus grants |
| `apps/web/**` | reads `links { url label }` in `queries.graphql:69`, `corrections.graphql`, `reextract.graphql` (own type) | **nothing** except the regenerated `src/generated/graphql.ts` | documents, `EventDetailView`, `correction-dialog.tsx`, `get-event-by-slug-cached.ts` |

### The domain rules (`packages/domain/src/events/`, pure, no Node-only import)

- Placement: the exports map already has `./events`, so no `package.json` change. `crypto` is Node-only and the project rule keeps such code out of `packages/domain`, so **the HMAC lives in `apps/backend`** (below); the domain holds only string rules.
- `isAllowedDestination(url: string): boolean` and `evaluateOutboundDestination(url, blockedHosts: readonly string[]): { allowed: true; url: string } | { allowed: false; reason: 'malformed' | 'userinfo' | 'scheme' | 'no_host' | 'host_blocked' }`: parse with `new URL`; reject userinfo; `https:` passes; `http:` is rewritten to `https:` through the `URL` object (so a default `:80` disappears and a non-default port stays; the test records both outcomes); `tel:` passes the allow-list only (the resolver still refuses it while it carries a number); every other scheme fails; host lower-case, no trailing dot; the blocklist is an argument, never read here.
- `isHostBlocked(host, blockedHosts)`: equal or ends with `.` + entry (label boundary).
- `normalizeBlockedHost(input: string): string | null`: accepts a bare host or a full URL, returns the lower-case host without `www.`, port, path or trailing dot; `null` for an empty value, userinfo, a value with no dot, a single label, a scheme other than http or https, or anything that does not parse. IP literals are accepted as hosts (blocking one is legitimate); this is stated so the dev does not add a rejection.
- `toEventLinkPublicId(eventId, hash)` and `parseEventLinkPublicId(id)`: `el_<lower-case uuid>_<22 base64url characters>`; strict (never a bare uuid, never a URL, never upper case). `parseOutboundLinkId(id)` returns `{ kind: 'option', optionId }`, `{ kind: 'event_link', eventId, hash }` or `null`.
- `readStoredEventLinks(value: unknown): EventLink[]`: an array is used as is; a string is `JSON.parse`d once (and a second time if the result is again a string, since BUG-063 shows one level but nothing proves it is the last); anything else, or an unparsable string, is `[]`; entries whose `url` is not a non-empty string are dropped; a non-string `label` becomes absent; order kept.
- 100% unit tested under c8 (lines, statements, functions, branches); a branch that cannot be reached is deleted or marked with a reason.

### The id and the resolution (`apps/backend/src/lib/outbound-links/`)

- Hash: `HMAC-SHA256(key = secret as UTF-8, message = "el1\n" + eventId.toLowerCase() + "\n" + storedUrl)`, first 16 bytes, base64url without padding (22 characters). The `el1` tag is the version (domain separation; a later scheme gets `el2`). Compared with `timingSafeEqual` after a length check. Two identical URLs in one event share an id; that is harmless.
- `resolveOutboundLink(id, deps)` returns `{ outcome, url }` and never throws for a bad id:
  1. `parseOutboundLinkId`; `null` gives UNAVAILABLE.
  2. Option (`ro_`): select the option joined to its event with `activeOnly(events)` and `mergedIntoEventId IS NULL` (no retention rule: past events are served). A row with `phone_e164` not null, or type `WHATSAPP` or `PHONE`, or `url` null, or a `url` whose host `carriesPhoneNumber` (checked on the destination, as for an event link): UNAVAILABLE (AC 5; the one place Story 12.10 lifts). The destination is `url`.
  3. Event link (`el_`): needs the secret (else UNAVAILABLE and the one-time log); select the event (active, not merged), `readStoredEventLinks(events.links)`, find the entry whose hash matches; none gives UNAVAILABLE; a destination whose host `carriesPhoneNumber` is UNAVAILABLE.
  4. One query reads the active block rows with `kind = 'HOST'` or `target_id = <the id>`; a LINK row (kill switch) gives UNAVAILABLE.
  5. `evaluateOutboundDestination(url, hostRows)`; allowed gives REDIRECT with the (possibly upgraded) URL.
- The resolver writes nothing (a test counts the rows of every table the path reads before and after).
- `Event.links` (field resolver on `Event`): `readStoredEventLinks(parent.links)` mapped to `{ eventId: parent.id, url, label }`; `EventLinkDescriptor.id` calls `deriveEventLinkHash` (secret missing: log once, throw `GraphQLError` code `LINK_ID_UNAVAILABLE`, which nulls the nullable list); `host` is `getDestinationHost(url)`; `label` is `toSafeRegistrationLabel(label)`; `url` is the stored URL. Cost: pure CPU, at most 10 HMACs per event and only when `id` is requested; no database access, so `Query.events` gains no round trip (backend-database rule on the highest-traffic endpoint).

### The table `outbound_link_blocks` (owner decision B1)

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` default random, primary key | |
| `kind` | enum `outbound_link_block_kind` (`HOST`, `LINK`) not null | HOST = host blocklist; LINK = kill switch of one id |
| `host` | `text` | set for HOST only: the normalized host (a block covers its subdomains) |
| `target_id` | `text` | set for LINK only: a public id (`ro_...` or `el_...`) |
| `reason` | `text` not null | trimmed, 1 to 200 characters |
| `created_by_user_id` | `uuid` not null, FK `users.id` | set by the server from the moderator, never an argument (AD-7 Rule 1) |
| `created_at` | timestamptz default now, not null | |
| `deleted_at` | timestamptz | soft delete (AD-8, project soft-delete convention); readers use `activeOnly(outboundLinkBlocks)` |

Indexes: `unique(kind, host)` and `unique(kind, target_id)`. Exactly one of `host` and `target_id` is set per row, so NULLs never collide inside one index and each index constrains only its own kind. A CHECK would be hand-written SQL, so the "exactly one is set, matching the kind" rule is enforced in code and tested. No partial index (drizzle-kit 0.21 drops the `WHERE`), so no hand-edit of the generated SQL. RLS enabled, no policy (server-only table, like 0084 and 0107): the only hand-written line, as the precedent says. A re-add of a soft-deleted entry restores it (`deleted_at = null`, new reason and creator); an add of an active entry returns it unchanged; a concurrent insert that hits the unique index re-reads and returns the winner. The table is picked up by `getTablesInDeleteOrder` from the schema's foreign keys; tests that create rows delete them (row-count ratchet).

Operations (moderator only, `requireModerator(context)` is the first statement of each; none takes a user id):
- `addOutboundLinkBlock(input: { kind, host, targetId, reason }): OutboundLinkBlock!`: HOST needs `host` (through `normalizeBlockedHost`, else `BAD_REQUEST`) and no `targetId`; LINK needs `targetId` and no `host`; `targetId` must parse as an option id of an existing option (any event state) or as an event-link id whose event exists and one of whose stored links derives that hash (needs the secret; else `BAD_REQUEST`); unknown target gives `NOT_FOUND`.
- `deleteOutboundLinkBlock(id: ID!, action: SoftDeleteAction!): OutboundLinkBlock!` (`SoftDeleteAction` is declared once in `typeDefs.graphql`; never redeclare it): `DELETE` on an active entry sets `deleted_at`; `RESTORE` on a deleted entry clears it; else `INVALID_STATE_TRANSITION`; unknown id `NOT_FOUND`.
- `outboundLinkBlocks(includeDeleted: Boolean = false): [OutboundLinkBlock!]!` ordered by `created_at` desc then `id`, at most 500 (the list is small by nature; Story 12.4a may add paging if it ever is not). `OutboundLinkBlock` carries `id kind host targetId reason createdByUserId createdAt deletedAt` (moderator-only type, so the user identifier is allowed here; it is not reachable from any public field).

### `PUBLIC_ROOT_FIELDS` entry (AD-7, G1-9)

`Query.resolveOutboundLink`: reason: "The first-party link endpoint `/go/{id}` reads it without a session. It takes only an opaque id, never a URL; it answers a destination only for an id that passes the scheme allow-list, the host blocklist and the kill switch, never for a destination that carries a phone number (until Story 12.10), and carries no user identifier."; source: "Story 12.4; AD-57 Rule 1 and the AD-7 amendment (CC-261124-vjh); PRD FR132; epic-12-readiness G1-3 and G1-9". `Query.eventLinksForCorrection` guards with `requireAuth` and needs no entry; `outboundLinkBlocks` and the two mutations guard with `requireModerator`.

### Data Type Compatibility & Migration Requirements

- **Finding:** one new table and one new Postgres enum (`outbound_link_block_kind`); no change to an existing column. `events.links` stays `jsonb<EventLink[]>` and its double-encoded production form is handled in code (`readStoredEventLinks`), not by a data migration (a data migration would write production data; none is made).
- **Contracts that must line up:** `OutboundLinkBlockKind` (domain/GraphQL `HOST | LINK`) = the Postgres enum = the Drizzle enum (a test pins the three, as `registration-options.graphql.test.ts` does for the registration enums); `EventLinkDescriptor` (GraphQL) = the resolver output = generated `resolvers-types.ts` = generated `apps/web/src/generated/graphql.ts`; nullability: `id: ID!`, `url: String!` (part C makes it nullable), `label` and `host` nullable; `OutboundLinkResolution.url` is non-null only for REDIRECT.
- **Required TypeScript changes:** the new domain modules and exports; the Drizzle table; the generated files; no `any` in the resolvers (rows come from typed selects).
- **Backward compatibility and rollout:** additive only. Deploy order A (API, additive); web B only after A's `deploy-infrastructure` job is green; the web goes live 2.5 to 3 minutes before the API, so nothing in `apps/web` reads a new field in A (G1-1). The migration runs on production when A merges (`db-migrate`); it creates an empty table, so nothing depends on timing. The new secret is created by the same deploy (`deploy-infrastructure`), after `db-migrate`; the new code never runs without it because the Lambda environment and the secret deploy in one stack, and the code still fails closed if it were empty.
- **Verification:** the pin test for the enum, the generated diff (additions and the retyped `Event.links` only), the skew check, `drizzle-kit generate` reporting no further change after the migration, and the old-document test.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable logic goes to `packages/domain`** (the policy, the id forms, the stored-links reader: pure). **Node-coupled and DB-coupled code goes to `apps/backend`** (`crypto` HMAC, the resolution with Drizzle). No React, no `zod`, no state library, no new dependency anywhere; `ajv` is not needed (the only external input is `ID!` and the moderator input, validated by the pure rules). The package rule on Node-only code in `packages/domain` is why the HMAC is not in the domain.
- **State and loaders (parts B and C, recorded):** the gated read is Server State (React Query) in the dialog; its loader is non-blocking (the links field is disabled with a hint, the rest of the form works); the `/go/` route has no client state. Part A has none.
- **i18n:** none in part A; the keys for part B are listed in the Gate 2 paragraph above (en and id).
- **Analytics (AD-5):** none, no PostHog event, no click log (G3-4); the event-link list needs no `ph-no-capture` (G1-10 names the bar and the sheet).
- **Cloud or external service:** one new AWS Secrets Manager secret. It updates `SETUP_WALKTHROUGH.md` (Task 8.1). No new queue, Lambda or service.
- **Event query DSL (AD-1/AD-2):** no event collection is retrieved; `Event.links` is a field of an event already selected, and the new operations address one id.
- **Three-queue architecture and adapter pattern (Gate 1 fact):** unchanged; no queue message, no AI call.
- **Migration rule (AD-3):** Drizzle-kit generated SQL checked into `packages/database/migrations`, the journal order ratchet green, one RLS line the only hand-written SQL (precedent 0091, 0092, 0096, 0103, 0107). If `drizzle-kit generate` reports a change beyond this table and enum, stop and ask.

### Security notes the dev must apply

- The resolve field is public and returns a URL; it is the same exposure as following `/go/` and no more. It never reveals why an id is unavailable. It never accepts a URL: a test sends `https://example.test/x` as the id.
- Look-alike and userinfo cases are tests, not comments: `https://user:pw@example.test/`, `https://example.test@evil.test/`, `https://evil.test/?u=https://example.test`, `https://example.test.evil.test/`, `https://badexample.test/` against a block on `example.test`; uppercase host; trailing dot; punycode host; and for the number hosts `https://wa.me.evil.test/1`, `https://notwa.me/1`, `https://m.wa.me/1`, `https://api.whatsapp.com/send?phone=1`, `https://web.whatsapp.com/send?phone=1`, `https://chat.whatsapp.com/<code>` (a group invite carries no number and stays allowed, as `carriesPhoneNumber` already says).
- A correction can put any http or https URL into `events.links` (any signed-in user): every such link passes the allow-list, the host blocklist and the kill switch at `/go/`; nothing is trusted because it is stored.
- No secret, URL, caption, phone number or name of a real person in any test, log or fixture: fictitious `example.test` hosts, marker paths and numbers of the form `+6280012345678`.
- The test secret is a fixed fictitious string set in the test only, never read from the environment of a real deployment. Windows: source-scan tests use forward-slash paths (`path.relative(...).split(path.sep).join('/')`) and never spawn `pnpm` without a shell.

### Previous story intelligence (Stories 12.1, 12.3, 12.1a, all merged)

- The id helper, the host function and the safe label exist and are reused: `parseRegistrationOptionPublicId` (strict `ro_` form), `getDestinationHost`, `toSafeRegistrationLabel`, `carriesPhoneNumber` (private today, exported here), `selectRegistrationOptions`. Do not write second copies.
- Patterns to copy: the inline public resolver and the `PUBLIC_ROOT_FIELDS` entry of `Query.registrationOptions` (resolvers.ts 4559, ratchet line 95); the Yoga-based GraphQL tests (`registration-options.read.test.ts`, `registration-options.graphql.test.ts`); the real-database test style (`event-retention.test.ts`, `assertLocalDatabase()`, made-up rows removed by the test, row-count ratchet); the exclusion ratchet's forward-slash keys.
- Review lessons: lists are starting points and edge cases (size, subdomains, separators, look-alikes) surface in review, so they are in the Testing Requirements up front; a label can carry a number; `apps/web/fix-codegen.js` removes a duplicate `RegistrationOptionType` after the web codegen (12.1a), so check the generated file after codegen; a review of 12.3 widened a gate point, so keep the gate points below precise.
- Facts to check in the code before relying on them (the batch file says so): option ids `ro_<uuid>` (checked: `parseRegistrationOptionPublicId`); `events.links` can hold a double-encoded string (checked: Drizzle's `jsonb` parses a string on read, so a Drizzle select returns the array in both forms, but raw SQL and any path that bypasses Drizzle see the string, hence the reader and its raw-SQL test); a link over 2000 bytes is in `events.links` and not an option (checked in `select-registration-options.ts`); `submitCorrection` needs only `requireAuth` and writes at once (checked, resolvers.ts 1589-1707); `registration_options` is already on the dedup grant list and `outbound_link_blocks` is not touched by any merge (checked).
- Git: the last commits are the 12.1a merge (PR 306) and the batch decisions; nothing else touches these files.

### Project Structure Notes

New files sit beside their neighbours: domain modules in `packages/domain/src/events/` beside `select-registration-options.ts`; backend helpers in a new `apps/backend/src/lib/outbound-links/` (one concern per file); the GraphQL schema file beside the others in `apps/backend/src/schema/` (the merged glob picks it up); the migration through drizzle-kit. Backend tests use `node:test` with `db` from `../db/client.js`; domain tests `tsx --test` under c8. Variance: the new `lib/outbound-links/` folder is new but follows the one-folder-per-area layout of `lib/`.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.4" (ACs, owner-answers bullet, Deploy order), "Story 12.4a", "Story 12.10", Epic 12 header]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1 to G1-5, G1-9, G1-10, G3-2 to G3-4, "AC corrections", "Owner answers"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-57 (Rules 1 to 3 and Deferred), AD-55, AD-7 and its amendment, AD-8, AD-40]
- [Source: PRD §3.19 FR132 (line 384), FR131, §5 Security (line 1950), §4.22]
- [Source: `_bmad-output/project-context.md` and the area rule files `backend-database.md`, `security.md`, `testing.md`]
- [Source: `packages/domain/src/events/select-registration-options.ts`, `registration-option-descriptor.ts`, `sanitize-event-links.ts`; `apps/backend/src/schema/resolvers.ts` (Query.registrationOptions, submitCorrection), `auth-surface.ratchet.test.ts`; `apps/infrastructure/lib/festgrid-backend-stack.ts` (secrets 139-167, grants 880-904) and its test; `packages/database/migrations/0107_*.sql`]
- [Source: `_bmad-output/implementation-artifacts/12-1-store-registration-links-in-their-own-table.md`, `12-3-read-registration-options-...md`]
- [Source: batch decisions `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-4.md` (and p-12-1, p-12-3, p-12-1a)]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; the "Planned changes in flight: Epic 11 and Epic 12" block applied: extraction prompt and schema untouched; the list query, event card, geocoding and schedules untouched; `/go/` is this story)
- [x] Area rules: `project-rules/backend-database.md`, `security.md` (backend, infrastructure, database, `packages/graphql-select` not edited), `testing.md` (tests in every package)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 12 readiness sweep (Gate 2 run here)
- [x] Architecture spine: AD-57 (Rules 1 to 3), AD-55 (Rule 3: no URL in the descriptor), AD-7 and its amendment (public field entry), AD-8 (soft delete of the new table), AD-3 (generated migration), AD-40 (the preview keeps its own type)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; `architecture-diagram.md` and `3-database.md` (grant paragraph) checked; `SETUP_WALKTHROUGH.md` gets the secret note
- [x] PRD: §3.19 FR132, §5 Security, §4.22 (markers updated for what part A builds)

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else)
  - `packages/domain/src/events/outbound-link-policy.ts` + `.test.ts` (new); `outbound-link-id.ts` + `.test.ts` (new); `stored-event-links.ts` + `.test.ts` (new); `select-registration-options.ts` (export `carriesPhoneNumber`, and `isHostOrSubdomain` if used); `events/index.ts`; `docs/badges/domain-coverage.json` (regenerate when coverage moves).
  - `packages/database/schema.ts`; `packages/database/migrations/0108_*.sql` and `migrations/meta/_journal.json`, `0108_snapshot.json` (drizzle-kit output, one RLS line added).
  - `apps/backend/src/env.ts` (+ its test); `apps/backend/src/lib/outbound-links/event-link-hash.ts`, `resolve-outbound-link.ts`, `outbound-link-blocks.ts` and one test file each (new).
  - `apps/backend/src/schema/events.graphql`; `outbound-links.graphql` (new); `resolvers.ts`; `auth-surface.ratchet.test.ts`; new tests `outbound-links.resolve.test.ts`, `outbound-links.blocks.test.ts`, `event-links.descriptor.test.ts`, `event-links-for-correction.test.ts`; `apps/backend/src/generated/resolvers-types.ts`.
  - `apps/infrastructure/lib/festgrid-backend-stack.ts` and `festgrid-backend-stack.test.ts`.
  - `apps/web/src/generated/graphql.ts` (regenerated, committed; the only `apps/web` file) and `apps/web/fix-codegen.js` only if the codegen needs it (then add it here and say why).
  - Docs and records: `SETUP_WALKTHROUGH.md`; `docs/infrastructure/architecture-diagram.md` (one clause); PRD, spine, `_bmad-output/project-rules/backend-database.md` and `security.md`; `_bmad-output/planning-artifacts/epics.md` (already edited at creation; the Story 12.4a note), this story file, `_bmad-output/implementation-artifacts/sprint-status.yaml` (status only).
  - **Not touched:** any `.graphql` document or UI file under `apps/web`, `get-event-by-slug-cached.ts`, `Query.events` (no new per-row query), `sanitize-event-links.ts`, `registration-options.ts` write helpers, `merge-events.ts`, `docs/infrastructure/3-database.md` (no grant), `production-extraction-variant.ts` and the request-lock fixtures, the extraction prompt and schema, `packages/graphql-select`.
- **Rule Mapping**
  - Opaque id only, scheme allow-list, blocklist, kill switch → AD-57 Rule 1; AC 1 to 5.
  - Event-link ids derived at read time, keyed hash, no stored id, no write → AD-57 Rule 3; AC 7, 8.
  - Public field with a listed reason and no user identifier → AD-7 Rule 3 and the amendment; `PUBLIC_ROOT_FIELDS` rule of project-context; G1-9.
  - Moderator operations guard first → AD-7 Rule 3; `requireModerator`.
  - Soft-delete table and mutation shape → project-context soft-delete convention; AD-8 Rules 1, 2 and 4.
  - Domain stays free of Node and DB code → project-context "Code Organization" and the persistent rule on DB or Node coupling: pure rules in `packages/domain`, HMAC and SQL in `apps/backend`.
  - Fail closed on a missing credential, no default → project-context "Credential Management".
  - Secret as a CDK placeholder with `secretsSyncedAt` and a grant on the one Lambda that needs it → the pattern of the seven secrets; `festgrid-backend-stack.test.ts` walkers; owner decision G2.
  - No number before the reveal → G1-4, FR133; owner decision B3 and the G1 condition.
  - Additive GraphQL, no `.graphql` or UI file in `apps/web`, skew check → G1-1; Story 0.56; batch rules.
  - Generated migration, one RLS line → AD-3; batch rule; precedent 0107.
  - Domain 100% unit tested; backend integration tests on the real local database; fixed `now` and no clock-exact assertions → `testing.md`.
  - Nothing merges; no production database, AWS call, writer credential, secret value or Gemini call; no real caption, name, URL or number in any file; stage named files only; merge `origin/master` before every push → batch rules.
- **Verification Plan** (all local and offline)
  - **V1** `pnpm --filter @festgrid/domain test` (c8 100% gate) and `pnpm --filter @festgrid/domain build`; `pnpm coverage:badge` and `node scripts/coverage-badge.mjs --check`.
  - **V2** `drizzle-kit generate` produced exactly the table and the enum; `drizzle-kit generate` run again reports no schema change; `migrations-journal-order.ratchet.test.ts` green; the migration applied on the local database (`pnpm --filter @festgrid/database migrate`).
  - **V3** the new backend tests singly first (`npx tsx --test` per file), then `pnpm --filter backend test` through the row-count ratchet (`apps/backend/scripts/run-tests-with-row-count-ratchet.ts`); the failures recorded as pre-existing in the Dev Agent Records of Stories 12.1 and 12.3 may still appear: compare against the baseline and report any new one.
  - **V4** both codegens; the diff of `apps/web/src/generated/graphql.ts` shows additions and the retyped `Event.links` only, exactly one `RegistrationOptionType` declaration remains; `git status` shows no other `apps/web` file; `codegen-consistency.test.ts` and `schema-consistency.test.ts` pass.
  - **V5** `pnpm --filter web run check:graphql-skew` (CI adds `--require-merge-commit`). If it fails: stop and ask the owner; never add an exception.
  - **V6** `pnpm --filter backend run lint` (including `lint:invariants`), domain and database lint, `tsc --noEmit` for backend, domain, database, infrastructure and web, `pnpm --filter web build` (the generated file changed).
  - **V7** `pnpm --filter infrastructure test` (the secret count, the wiring walkers, the invariant sweep). If the sandbox lacks the prod-deploy environment variables, the tests fail for that reason alone as Story 12.3 recorded: set the four variables with fictitious values in the shell for the run (never a real value), or record that CI is the check.
  - **V8** merge `origin/master` into the branch before every push and re-run V1 to V7; `git diff --stat` shows only the files of the File Change Plan; one migration file and its two meta files appear and nothing else under `packages/database/migrations`.
  - **Not run, by design:** anything against production, AWS, a secret value, the writer credential or Gemini; a Vercel preview request; a merge.

## Pre-Coding Approval Gate

**Approval state: APPROVED by the owner for part A only, 2026-12-03 (relayed).** Provenance: the gate question was put with AskUserQuestion (story commit 9f9e4e4) and answered "Approve (Recommended)" by the owner in a popup of the owner's local session, then relayed to the orchestrating session. This route is the one the tracked decisions file `decisions/p-12-4.md` names for this gate (line 11: the gate question of 12.4 part A goes to the owner's local session, at the owner's instruction typed in the orchestrating session on 2026-12-02, "tanyakan gate juga ke sesi lokal"; the decider never answers it). The owner did not type this answer in the orchestrating session. It approves **part A only**: no merge, nothing about parts B and C. The decider did not approve it. One technical suggestion was shown with the question and is applied as plan, **not a condition and no AC change**: `resolveOutboundLink` also applies `carriesPhoneNumber` to the destination URL of an option (AC 5, Task 3.3, Testing Requirements).

- [x] Scope confirmation (part A only: AC 1 to 11; the API side of `/go/`; the table and three moderator operations; the new `Event.links` type; the gated read; the id derivation and the secret; no web file except the regenerated types; no route, no rewrite, no UI, no moderator page, no Story 12.4a, no 12.10 reveal, no click log)
- [x] Architecture and boundary confirmation (pure rules in `packages/domain`; HMAC and SQL in `apps/backend`; inline resolvers in `resolvers.ts`; one public root field with a named `PUBLIC_ROOT_FIELDS` entry; additive GraphQL; Gate 2 done, no gap)
- [x] Testing plan confirmation (Testing Requirements; V1 to V8)
- [x] Explicit human approval state: approved by the owner for part A, 2026-12-03 (relayed from the owner's local session as `decisions/p-12-4.md` line 11 provides)
- [x] Gate 1/2/3 prerequisites: none open (Story 0.56 done; Story 12.1 and 12.3 merged; Story 0.57 is `backlog` and is not a prerequisite of part A; it blocks only the per-IP budget of Story 12.10)
- [x] Records edited by this story and approved here: `epics.md` (the owner-answers bullet of Story 12.4, its Deploy order wording, the note under Story 12.10, the Story 12.4a note), `epic-12-readiness.md` (two secret lines), `epic-11-12-execution-slices.md` (one line), spine AD-57 Rule 1 (the `http` and number sentences); PRD and spine markers and the area rule sentences at the end of development

**Points to confirm at the gate** (none changes an AC; each is a mechanical choice the dev agent would otherwise make alone; each with its recommendation):
1. **Id form and hash:** `el_<event uuid>_<22 characters>`, HMAC-SHA256 over a versioned message `el1\n<event id>\n<stored URL>`, first 16 bytes. *Recommendation: accept.* The stored URL (not the upgraded one) is hashed, so the id does not change when the `http` rule changes.
2. **Missing or short secret fails closed with no throw to the caller of `/go/`:** `Event.links` becomes `null` for the request (a one-time log), `resolveOutboundLink` answers UNAVAILABLE, `ro_` ids still work. Minimum 32 characters (CDK's generated value has 32). *Recommendation: accept.*
3. **The `url` of the descriptor is still public in part A** (order-safe for old documents, as the owner's Deploy order says) and becomes `null` only in part C. *Recommendation: accept.*
4. **Moderator list is not paged** (at most 500 rows, newest first). *Recommendation: accept;* Story 12.4a pages it if it ever matters.
5. **`addOutboundLinkBlock` checks that the target exists** (an option row, or an event whose stored links derive the hash) and refuses an `el_` target when the secret is missing. *Recommendation: accept;* a typo would otherwise be a silent no-op kill switch.
6. **Part C is "the API makes `url` nullable"** (the epic's own follow-up), named C only because the batch file names it. *Recommendation: accept.*
7. **No GRANT is needed and none is written** (`mergeEvents` and the dedup role never touch the table; checked in the code and pinned by the unchanged `merge-events-grants.test.ts`). *Recommendation: accept.*

**Owner-run steps, in order** (for the final report and the pull request description): (1) **none before merge** (no secret is created by anyone; do NOT create a secret named `festgrid-link-id-hmac-prod` by hand: the deploy would fail with "already exists"); (2) after the `db-migrate` job: **nothing** (no GRANT); (3) after the `deploy-infrastructure` job is green: optionally confirm the placeholder exists (`aws secretsmanager describe-secret --secret-id festgrid-link-id-hmac-prod`, no value read) and that the API answers `resolveOutboundLink` for a test id with UNAVAILABLE; (4) before Story 12.10: one Vercel preview request to confirm the route handler sees the visitor IP header, and Story 0.57. **Reminder:** Story 12.1b (backfill of options for existing events) is still `backlog` and must be done before Story 12.5 ships.

## Testing Requirements

Domain: `tsx --test` under c8, 100% lines, statements, functions and branches. Backend: `node:test` with the real local test database (`assertLocalDatabase()`), as the neighbouring tests; made-up events with a unique prefix, every row removed afterwards (the row-count ratchet fails the run otherwise; the FK cascade removes options). Infrastructure: the existing `festgrid-backend-stack.test.ts`. No network; no real clock for an exact value; the test secret is a fixed fictitious string set in the test. Each case below is its own test.

- **Domain policy (AC 2, 3, 5):** `https` passes; `http` upgrades to `https` with host, path, query and fragment unchanged (and `:80` dropped, `:8080` kept, both recorded); `javascript:`, `data:`, `file:`, `ftp:`, `mailto:` and `tel:` rules; userinfo; empty host; unparsable; uppercase host and trailing dot; punycode; blocked host equal, subdomain, `badexample.test`, `example.test.evil.test`, blocked host in the query string only; `normalizeBlockedHost` for a bare host, a URL, `www.`, a port, a path, a trailing dot, an uppercase value, empty, a single label, a scheme other than http(s), userinfo; `carriesPhoneNumber` variants and look-alikes (the list in Security notes).
- **Domain ids and stored links (AC 7, 8):** `toEventLinkPublicId` and `parseEventLinkPublicId` round trip; strict rejection of a bare uuid, upper case, a wrong length hash, a `ro_` id, a URL; `parseOutboundLinkId` for each kind; `readStoredEventLinks` for an array, a JSON string, a double-encoded string, `null`, `undefined`, garbage, entries without a url, a numeric label, order kept.
- **Hash (AC 7, 9):** stable for the same inputs; differs for another event id, another URL, another secret; `timingSafeEqual` path with a wrong length and a wrong value; a secret under 32 characters or empty or undefined is refused and logs once.
- **Resolution matrix (AC 1 to 5, 8), real database:** an option of a past event resolves (no retention rule); a `LINK` option of a soft-deleted and of a merged event is UNAVAILABLE; a `WHATSAPP` option, a `PHONE` option and a `LINK` option that has a `phone_e164` are UNAVAILABLE (each its own test); an option with `url` null; a `LINK` option whose `url` is on a number host (`https://wa.me/...`, `m.wa.me`, `api.whatsapp.com/send`) with `phone_e164` null is UNAVAILABLE (relayed gate suggestion); an event link of a past event resolves and **writes no row** (row counts of `registration_options`, `outbound_link_blocks`, `events` and `schedules` before and after); an event link over 2000 bytes resolves; a double-encoded `events.links` row inserted by raw SQL resolves, and its descriptor ids match the array form; a link on a number host in `events.links` is UNAVAILABLE; a blocked host (and a subdomain) is UNAVAILABLE for a past event too; a kill-switched `ro_` id and a kill-switched `el_` id are UNAVAILABLE; a soft-deleted block no longer applies and a restored one applies again; a stored `http` link redirects to `https`; a URL given as the id, a bare uuid, an empty string and a tampered hash are UNAVAILABLE with no error; the same answer for "unknown" and "blocked" (no oracle).
- **Secret missing (AC 9):** with the secret unset or short, an `el_` id is UNAVAILABLE, `Event.links { id }` returns `null` for the list with an error, `Event.links { url label }` still works, and an `ro_` id still resolves.
- **Blocks operations (AC 6):** anonymous gets `UNAUTHENTICATED` and a plain user `FORBIDDEN` on all three; add HOST, add LINK for an option and for an event link; the same HOST added twice and the same LINK added twice give one row (tests for both unique indexes), including after a soft delete (restored, new reason); the "exactly one of host and target_id" rule; unknown target `NOT_FOUND`; `DELETE` then `DELETE` gives `INVALID_STATE_TRANSITION`, `RESTORE` on an active entry too; list order and `includeDeleted`; the creator is the caller, never an argument (the input type has no user field).
- **Descriptor (AC 7, 11):** `Event.links { id label host url }` through `eventBySlug` and through `events`; the old `links { url label }` document returns the stored values in order; a label with a URL-like token or a run of 6 or more digits is `null`; `host` has no `www.`; the `EventLink` type still has `url` and `ProposedEventCorrectionData.links` is still `[EventLink!]` (schema assertion); no type reachable from a public field carries a user identifier (the AD-7 ratchet).
- **Gated read (AC 10):** anonymous `UNAUTHENTICATED`; a signed-in user gets raw URL and raw label in order; a double-encoded row works; malformed id, unknown, deleted and merged events give `[]`; the field has exactly one argument.
- **Ratchets and shape:** `auth-surface.ratchet.test.ts` passes with the new entry (and would fail without it); `resolveOutboundLink` has exactly the argument `id: ID!`; `OutboundLinkResolution` has exactly `outcome` and `url`; the moderator operations have the guard first (the ratchet); `merge-events-grants.test.ts` unchanged and green.
- **Infrastructure (AC 9):** eight secrets; the new secret has `GenerateSecretString` and no literal value; `LINK_ID_HMAC_SECRET` is in the API Lambda environment and in no other; the API Lambda role can read the new secret and no other role can; the invariant sweep (timeout, size) passes.
- **Alignment (AC 11):** the committed generated files contain the new types and operations; `codegen-consistency.test.ts` and `schema-consistency.test.ts` stay green; the pin test of the Postgres enum, the Drizzle enum and the GraphQL enum.
- **Unhappy paths (`testing.md`):** every rule above has a failing-input test (bad id, tampered hash, blocked, killed, number, missing secret, wrong role, wrong state transition).
- **Definition of Done for Testing:** a happy path and an unhappy path for each new rule; coverage does not drop; the domain coverage badge is regenerated if it moved.

## Deliverables Checklist

- [x] The three domain modules with tests at 100% and the exports
- [x] The table, the enum and the generated migration (one RLS line)
- [x] `event-link-hash`, `resolve-outbound-link`, `outbound-link-blocks` with tests
- [x] `EventLinkDescriptor`, `Event.links`, `resolveOutboundLink`, `eventLinksForCorrection`, the two moderator mutations and the list, and the `PUBLIC_ROOT_FIELDS` entry
- [x] The secret, the environment variable, the grant and the infrastructure tests (count 8)
- [x] Both generated files regenerated and committed; skew check passed
- [x] Records: `SETUP_WALKTHROUGH.md`, the diagram clause, PRD and spine markers, the two area-rule sentences, the Story 12.4a note, the sprint status line (`in-progress`, never `done`)
- [x] Dev Agent Record with V1 to V8 output, the File List and the Change Log updated **before** the pull request is opened; the pull request opened (no `--merge`, no auto-merge) with the owner-run steps; `origin/master` merged before every push
- [ ] (Parts B and C, later batches) the web route, the link list, the dialog, the unavailable page, `url` nullable

## Out of Scope

- **Part B and everything under `apps/web`** except the regenerated types: the `/go/[id]` route handler, the unavailable page, `robots.txt`, the middleware matcher, `getEventBySlug`'s new selection, `EventDetailView.tsx`, the correction dialog and its tests (a) and (b), locale keys. **Part C:** making `url` nullable. Removing `url` from the schema.
- **Story 12.4a** (the moderator page), **Story 12.11z** (ratchet 12.z), **Story 12.10** (the reveal, the per-IP budget on `/go/`, the lifting of the number check), **Story 0.57** (trusted client IP, proxy secret, per-IP limiter), **Story 12.8** (phones and `wa.me` as phone options), Story 12.5 and 12.6 (the bar and the sheet), Story 12.2 (QR), Story 12.7 (prices), Story 12.1b (the backfill, still `backlog`, must precede 12.5).
- A change to `sanitizeEventLinks` or the write path (an `http` link may still be stored; `/go/` upgrades it), a data migration of `events.links`, a rewrite or Lambda route for `/go/` (the owner chose the route handler), a click log, a rate limit on `resolveOutboundLink` (12.10 and 0.57), IP-literal host rejection, following slug aliases or merged events, moving block entries on a merge, secret rotation tooling, a second secret version.
- Any change to the extraction prompt or schema (Story 11.2 is not built), `Query.events`, the cached event read, or `registration_options`.
- Merging the pull request, any production database access, AWS call, secret value, writer credential or Gemini call; creating the secret by hand.

## Definition of Done

- AC 1 to 11 satisfied (part A), with the seven creation decisions applied; AC 12 and 13 recorded for the later pull requests.
- All tests of Testing Requirements pass, including the 100% domain gate, the row-count ratchet, the infrastructure tests and the skew check; V1 to V8 recorded.
- Lint and type checks pass for domain, database, backend, infrastructure and web.
- `git status` shows only the files of the File Change Plan; the only `apps/web` change is `src/generated/graphql.ts`; one migration generated by drizzle-kit; `origin/master` merged before every push.
- Story 12.4 is **not** marked `done` anywhere: its status is `in-progress` after part A.
- The pull request is opened (no `--merge`, no auto-merge) with the owner-run steps; the owner decides about the merge in the orchestrating session.

## Completion Status

Status: in-progress. Part A implemented 2026-12-03 and awaiting review; parts B and C not started. Pre-Coding Approval Gate approved for part A (2026-12-03, relayed). Context analysis completed on 2026-12-02: the epic, the readiness report, the batch decisions and the relayed owner answers, Stories 12.1 and 12.3 and their decisions files, AD-57, AD-55, AD-7, AD-8, the PRD FR132 text, the area rules, and the code this story builds on (`select-registration-options.ts`, `registration-option-descriptor.ts`, `sanitize-event-links.ts`, `Query.registrationOptions`, `submitCorrection`, `auth-surface.ratchet.test.ts`, the CDK stack and its test, the migration 0107, `delete-order.ts`, the web proxy route and middleware, the link-rendering code) were read. Seven design decisions were relayed from the owner's local session. Gate 2 (UI) was run and found no gap; Gates 1 and 3 are the epic-wide sweep. **The Pre-Coding Approval Gate was approved for part A on 2026-12-03 (relayed from the owner's local session, as the decisions file provides); the dev agent may start part A.**

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5), orchestrated batch p-12-4 (create-story), 2026-12-02.

### Debug Log References

- Domain: `pnpm --filter @festgrid/domain test` 2162 pass, 0 fail, 100% lines, statements, functions and branches (the three new modules at 100%); `pnpm coverage:badge` was not needed, `node scripts/coverage-badge.mjs --check` says "current (100%)".
- `drizzle-kit generate` produced exactly the enum `outbound_link_block_kind` and the table `outbound_link_blocks` (`0108_grey_pet_avengers`); the one hand-written line is the RLS statement with its comment (precedent 0107); a second `generate` reports "No schema changes"; applied locally with `pnpm migrate`; `migrations-journal-order.ratchet.test.ts` green.
- Two issues found and fixed during development: the backend reads `@festgrid/domain` and `@festgrid/database` from their built `dist`, so both were rebuilt before the backend tests saw the new exports; the first descriptor test expected raw labels, but owner decision G3 makes the descriptor label a safe label, so a label holding a number or a link reads `null` through `links { url label }` too (the test now says so).
- **Pre-existing failures, unchanged by this story** (compared on the stashed baseline): `festgrid-backend-stack.test.ts` "provisions correct resources" fails at its Scraper environment assertion (`Expected 12 but received "12"`, line 110, before and after this change; this story's own secret-count assertion at line 62 passes); `scraper.test.ts` daily-batch suites (on the 55-failure list of Story 12.1's record). In this sandbox the infrastructure tests also need the four deploy variables set to fictitious values, and under `run-check` (turbo) the Lambda bundling step fails with `self-signed certificate in certificate chain` fetching from the npm registry through the sandbox proxy; run directly (`pnpm test` in `apps/infrastructure` with the variables set) the package gives 45 pass and the one pre-existing failure. CI is the check for the turbo path.
- `apps/web`: `tsc --noEmit` reports the same 37 pre-existing errors before and after (none mention links or the generated file); `pnpm --filter web build` passes; `check:graphql-skew` passes with 0 accepted exceptions.

### Implementation Plan

- Followed "Implementation Plan (Rule-Compliant)". Pure rules in `packages/domain/src/events/` (`outbound-link-policy.ts`, `outbound-link-id.ts`, `stored-event-links.ts`); the one number matcher `carriesPhoneNumber` is now exported from `select-registration-options.ts` (with `isHostOrSubdomain`) and wrapped, not copied, by `destinationCarriesPhoneNumber`. The HMAC, the resolution and the block store are in `apps/backend/src/lib/outbound-links/`. Resolvers are inline in `resolvers.ts` with the guard as the first statement; `Event.links` is a field resolver with a lazy `EventLinkDescriptor.id`, so an old `links { url label }` document needs neither the id nor the secret and adds no query.
- Choices the story left to the dev: `tel:` counts as a number by definition in `destinationCarriesPhoneNumber` (so a `tel:` option URL is refused); a mapper `EventLinkDescriptor` was added to `apps/backend/codegen.ts` and `lib/graphql-mappers.ts` so the lazy id field can read the event id; `addOutboundLinkBlock` uses `ON CONFLICT DO NOTHING` then re-reads, instead of parsing a unique-violation error; the non-uuid `id` of `deleteOutboundLinkBlock` answers `NOT_FOUND`.

### Completion Notes List

- Part A is implemented: AC 1 to 11 are satisfied on the API side; AC 12 to 14 are parts B and C, not built. Story 12.4 stays `in-progress`, it is not `done`.
- **V1** domain tests 2162/2162, 100% coverage, build and lint clean. **V2** migration as above. **V3** the new backend tests pass singly (resolve 20, blocks 10, descriptor 7, gated read 6, hash and env 26 with the ratchet) and through `run-tests-with-row-count-ratchet.ts` (48 pass, no row growth); the full backend run showed only the two pre-existing scraper failures. **V4** both codegens run; the web diff is additions plus the retyped `Event.links`; one `RegistrationOptionType` declaration; `git status` shows `apps/web/src/generated/graphql.ts` as the only `apps/web` file. **V5** `check:graphql-skew` passed, no exception. **V6** `run-check` build and lint: all tasks passed (8 of 8), `pnpm --filter web build` passes. **V7** infrastructure tests as recorded under Debug Log References; this story's new wiring test and the secret count of 8 pass. **V8** `origin/master` merged before the push (`origin/master` had no new commits; PR 307, https://github.com/sulha199/fest-grid-bmad/pull/307).
- The AC 5 gate suggestion is built: an option whose own URL is on a number host is UNAVAILABLE even with `phone_e164` null (tested for `wa.me`, `m.wa.me`, `api.whatsapp.com` and `tel:`).
- Nothing touched production, AWS, a secret value, the writer credential or Gemini; no `GRANT` is needed (`mergeEvents` never writes `outbound_link_blocks`; `merge-events-grants.test.ts` untouched and green).
- **Owner-run steps, in order:** (1) none before merge (do NOT create `festgrid-link-id-hmac-prod` by hand: the deploy would fail with "already exists"); (2) after the `db-migrate` job: nothing (no GRANT); (3) after the `deploy-infrastructure` job is green: optionally `aws secretsmanager describe-secret --secret-id festgrid-link-id-hmac-prod` (no value read) and ask the API for `resolveOutboundLink` with a test id, expecting UNAVAILABLE; (4) before Story 12.10: one Vercel preview request to confirm the route handler sees the visitor IP header, and Story 0.57. **Story 12.1b (backfill of options for existing events) is still `backlog` and must be done before Story 12.5 ships.**
- What part B needs: the route handler `apps/web/src/app/go/[id]/route.ts` calls `resolveOutboundLink` server side and answers 302 or the first-party page; `api/graphql/route.ts` forwards only `authorization` today, so no proxy secret or visitor IP reaches the API before Story 0.57.

### File List

- `_bmad-output/implementation-artifacts/12-4-add-the-first-party-link-endpoint-and-move-the-existing-event-links-onto-it.md` (new)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status `ready-for-dev`)
- `_bmad-output/planning-artifacts/epics.md` (Story 12.4 owner-answers bullet and Deploy order wording, Story 12.10 note)
- `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` (the two secret lines)
- `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` (one line)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-57 Rule 1: the `http` and number sentences; part A built markers on AD-57, AD-7 and AD-8)
- Part A (this implementation): `packages/domain/src/events/outbound-link-policy.ts`, `outbound-link-policy.test.ts`, `outbound-link-id.ts`, `outbound-link-id.test.ts`, `stored-event-links.ts`, `stored-event-links.test.ts`, `select-registration-options.ts`, `index.ts`
- `packages/database/schema.ts`, `packages/database/migrations/0108_grey_pet_avengers.sql`, `migrations/meta/0108_snapshot.json`, `migrations/meta/_journal.json`, `packages/database/outbound-link-blocks.schema.test.ts`
- `apps/backend/src/env.ts`, `env.test.ts`, `codegen.ts`, `src/lib/graphql-mappers.ts`, `src/generated/resolvers-types.ts`
- `apps/backend/src/lib/outbound-links/event-link-hash.ts`, `event-link-hash.test.ts`, `resolve-outbound-link.ts`, `outbound-link-blocks.ts`
- `apps/backend/src/schema/events.graphql`, `outbound-links.graphql`, `resolvers.ts`, `auth-surface.ratchet.test.ts`, `outbound-links.resolve.test.ts`, `outbound-links.blocks.test.ts`, `event-links.descriptor.test.ts`, `event-links-for-correction.test.ts`
- `apps/infrastructure/lib/festgrid-backend-stack.ts`, `festgrid-backend-stack.test.ts`
- `apps/web/src/generated/graphql.ts` (regenerated; the only `apps/web` file)
- `SETUP_WALKTHROUGH.md`, `docs/infrastructure/architecture-diagram.md`, `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `_bmad-output/project-rules/backend-database.md`, `_bmad-output/project-rules/security.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status `in-progress`, never `done`), this story file
- Checked, not changed: `epics.md` (the Story 12.4a note already says an event-link block does not follow a merge), `backlog.yaml` (the story key is already on the CC-261124-vjh row), `high-level-overview.md` (no service, queue, Lambda, scraper, database, host or library added)

### Change Log

- 2026-12-02: Story 12.4 created (ready-for-dev), covering parts A, B and C; part A only is built in batch p-12-4. Owner decisions G1 to G4 and B1 to B3 applied. Gate 2 run: no gap.
- 2026-12-03: Pre-Coding Approval Gate approved by the owner for part A (relayed from the owner's local session; source `decisions/p-12-4.md` line 11). Applied the relayed suggestion: `resolveOutboundLink` also checks `carriesPhoneNumber` on an option's destination URL (AC 5, resolution step 2, one more test). No AC changed.
- 2026-12-03: Part A of Story 12.4 implemented (API, additive): the domain policy, id and stored-links modules; the table `outbound_link_blocks` (migration 0108, RLS line); `Query.resolveOutboundLink`, `Query.eventLinksForCorrection`, `Query.outboundLinkBlocks`, `Mutation.addOutboundLinkBlock` and `Mutation.deleteOutboundLinkBlock`; `Event.links` as `EventLinkDescriptor`; the CDK-generated secret `festgrid-link-id-hmac-<stage>` on the API Lambda only; regenerated types; docs and markers. Status stays `in-progress` until parts B and C are merged. No AC changed.
