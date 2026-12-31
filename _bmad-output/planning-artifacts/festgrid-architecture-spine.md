---
title: "Architecture Spine: FestDaily"
status: "draft"
created: "2026-07-20T09:34:00Z"
updated: "2026-12-30T00:00:00Z"
---

# Architecture Spine: FestDaily

This document defines the core architectural invariants for the FestDaily application. These decisions are binding for all development to ensure consistency and coherence across the platform.

## Architectural Decisions

### AD-1: Unified Query DSL

*   **Binds:** All filtering and query operations for events across the application, including the discovery page, subscribed account page, and push notification filtering.
*   **Prevents:** The development of separate or incompatible query mechanisms for different features.
*   **Rule:** All event queries sent from a client to the backend will conform to a unified JSON-based Domain Specific Language (DSL). This DSL has a recursive structure to allow for complex, nested queries.

    **Structure:**
    The core of the DSL is a JSON object with two keys:
    *   `operator`: (`"and"` | `"or"`) - Defines how the conditions should be combined.
    *   `conditions`: An array of one or more condition objects.

    A condition object can be either:
    1.  A nested query object, containing its own `operator` and `conditions`.
    2.  A terminal condition object with the structure:
        *   `field`: The name of the field to query (e.g., `"eventName"`, `"category"`).
        *   `operator`: The comparison operator (e.g., `"contains"`, `"in"`).
        *   `value`: The value to compare against.

    **Example:**
    This example finds events where the name contains "Festival" AND (the category is "MUSIC" OR the location is near the user's "Home").

    ```json
    {
      "operator": "and",
      "conditions": [
        { "field": "eventName", "operator": "contains", "value": "Festival" },
        {
          "operator": "or",
          "conditions": [
            { "field": "category", "operator": "in", "value": ["MUSIC"] },
            { "field": "locationPreferenceId", "operator": "in", "value": ["uuid-for-home"] }
          ]
        }
      ]
    }
    ```

    **Fields and Operators:**
    A formal list of queryable fields and the operators that apply to them will be maintained in the API documentation. This includes:
    *   **string:** `contains`, `equals`, `notEquals`
    *   **enum (type, category):** `in`, `notIn`
    *   **ID (locationPreferenceId, socialMediaAccountProfileId):** `in`, `notIn`
    *   **date range (scheduleDateRange):** `overlaps` (value: `{ from: string; to: string | null }` ISO dates — a null `to` means an open/unbounded upper range, added by Story 2.7)
    *   **Geo (scheduleCoordinates):** `withinRadius` (value: `{ locationPreferenceId: ID, radiusKm: number [1-50] }` | `{ latitude: Float, longitude: Float, radiusKm: number [1-50] }`)

---

### AD-2: Unified Event Querying

*   **Binds:** The retrieval of all event collections, including the main discovery page, the user's "Favorite Events" page, and the "Added to Calendar" page.
*   **Prevents:** The creation of specialized, single-purpose API endpoints for fetching different collections of events (e.g., `/api/favorites`, `/api/added-events`).
*   **Rule:** All event collections must be retrieved through the primary event query endpoint using the `Unified Query DSL` (AD-1). Specific collections will be requested by adding the appropriate conditions to the query.

*   **One exception (owner 2026-12-24, planned, Epic 15):** the personalized Discovery list is read through its own `Query.discovery` (AD-65), for signed-in and anonymous viewers. Search, filters and every other collection stay on `Query.events`.

    **Example (fetching favorited events):**
    ```json
    {
      "operator": "and",
      "conditions": [
        { "field": "isFavorited", "operator": "equals", "value": true }
      ]
    }
    ```

---

### AD-3: Database Schema Management

*   **Binds:** All database schema changes and migrations.
*   **Prevents:** Manual, ad-hoc database changes and inconsistencies between environments.
*   **Rule:** Database schema will be managed code-first using Drizzle ORM TypeScript schema definitions. Migrations will be generated as SQL files using `drizzle-kit`. These migration files will be committed to the repository and applied automatically as part of the CI/CD deployment pipeline to ensure consistency across all environments.

---

### AD-4: Multi-Tiered Strict State Management

*   **Binds:** The implementation of all stateful logic on the frontend client.
*   **Prevents:** Monolithic global stores, untyped URL parameters, and overlapping responsibilities between server caches and client stores.
*   **Rule:** The frontend application must rigidly separate its state into three distinct, strictly-typed tiers:
    1.  **Server State:** `@tanstack/react-query` combined with `graphql-request` handles all async data (e.g., event feeds). It must rely on auto-generated types from `GraphQL Code Generator` to guarantee end-to-end type safety.
    2.  **URL State:** `nuqs` manages all shareable UI state (filters, search queries) by parsing URL parameters directly into strict TypeScript types (e.g., parsing a string into an `EventType` array), eliminating runtime string-parsing bugs.
    3.  **Client Global State:** `zustand` is reserved strictly for ephemeral UI state that crosses component boundaries (e.g., multi-tab post selection state). All Zustand stores must be interface-driven with strictly defined states and actions.

---

### AD-5: Analytics Instrumentation

*   **Binds:** All product-analytics/event-tracking calls across the frontend application.
*   **Prevents:** Ad-hoc, inconsistently-named tracking calls scattered per feature, and duplicate/competing analytics providers.
*   **Rule:** PostHog is the single analytics provider, initialized exactly once via a `PostHogProvider` composed in the global app shell (Story 0.7 / Story 1.8) — feature stories must never re-initialize or duplicate provider setup.
    1.  **Event taxonomy:** Tracked events use a consistent `noun_verb` naming convention (e.g., `event_favorited`, `search_submitted`, `filter_applied`), defined and reused via a shared analytics helper in `@festgrid/analytics` — features must not call the PostHog SDK directly.
    2.  **Automatic capture:** Page views and basic interactions are captured automatically by the provider; features only need to instrument feature-specific business events (favoriting, searching, filtering, reporting, etc.).
    3.  **New tracked events:** Any story that introduces user-trackable interactions must explicitly list the new event name(s) and payload shape it adds to the taxonomy.
        *   `registration_contact_revealed` (Story 12.10 part B): payload `{ optionType: 'WHATSAPP' | 'PHONE' }` and nothing else (never the number, an id or a message), sent on a `REVEALED` answer only.

---

### AD-6: i18n / Locale Strategy

*   **Binds:** All user-facing text and locale-dependent rendering across the frontend application.
*   **Prevents:** Hardcoded strings shipped ad hoc per feature, and layout assumptions that only work for LTR/English.
*   **Rule:** `next-intl` is the single i18n framework, configured once in the global app shell (Story 0.6 / Story 0.7) — feature stories consume `useTranslations`/message keys, they do not configure routing or providers themselves.
    1.  **Message organization:** Locale strings live in a dedicated `locales` directory as one JSON file per language (`en`, `id` for MVP per NFR23); feature stories add keys to these files rather than inlining strings.
    2.  **Layout resilience:** Components must be built to tolerate varying text lengths and remain functional in both LTR and RTL layouts (NFR24), even though only LTR locales ship at MVP.
    3.  **New locale strings:** Any story that introduces user-facing text must add message keys for all supported locales, not just English, as part of that story's Definition of Done.

---

### AD-7: Authenticated Context & Authorization

*   **Binds:** All GraphQL server-side identity verification, resolver-context user/role exposure, and authorization checks (Story 0.17 and every story that follows it).
*   **Prevents:** Resolvers hand-rolling their own session/identity checks, client-supplied user IDs being trusted for ownership decisions, and confusion between Supabase's own JWT `role` claim and this application's `users.role` column.
*   **Rule:**
    1.  **Identity source of truth:** The GraphQL server verifies the caller's Supabase Auth JWT on every request (via Supabase Auth's asymmetric/JWKS signing keys — no legacy shared-secret verification) and populates resolver context with the caller's identity. Resolvers/mutations never accept a client-supplied user ID as the basis for an authorization or ownership decision — the verified context is the only trusted source.
    2.  **`public.users.id === auth.users.id`:** The application's `users` table is keyed identically to Supabase Auth's own user ID. When a verified JWT's `sub` has no matching `users` row yet, the row is just-in-time provisioned using that `sub` as the explicit primary key (never relying on a database-generated default) — no separate bridging/lookup column exists or is needed.
    3.  **Single enforcement surface:** `requireAuth`/`requireModerator` (exported once from the backend's auth-context layer) are the only sanctioned way for a resolver to enforce "caller must be logged in" / "caller must be a moderator." Individual resolvers must import and call these rather than re-implementing equivalent checks.
    4.  **Role model:** Application-level authorization uses the `users.role` column (`user` | `moderator`, assigned manually via direct database access per the PRD's MVP scope — no self-service promotion). This is distinct from Supabase's own JWT `role` claim, which reflects the caller's Postgres role (`authenticated`/`anon`/`service_role`) for Supabase's Row Level Security and must never be used for application-level authorization decisions.
    5.  **New moderator-gated resources extend, not bypass, this surface:** e.g. accepting/reverting a `DefaultLocationChangeRequest` (PRD Section 4.14) is gated by the same `requireModerator` check as report moderation — a new resource type, not a new enforcement mechanism.
*   **Enforced by (added 2026-11-04):** `apps/backend/src/schema/auth-surface.ratchet.test.ts`, a source-scan ratchet over the TypeScript AST of `src/schema/resolvers.ts` and the merged `.graphql` files. Rule 3: every `Query`/`Mutation` field must call `requireAuth`/`requireModerator` on a top-level statement before its first `await`, with no `if`, loop, `switch`, label, `return` or `throw` ahead of it (`if (x) return data; requireAuth(c)` fails), or be listed in the test's `PUBLIC_ROOT_FIELDS` (never guarded) or `OPTIONAL_AUTH_ROOT_FIELDS` (guarded only inside a branch), each entry carrying a reason and a source and failing the moment it goes stale. A `try` block counts only when its `catch` ends in `throw` or an empty `return` (`return`, `return null`, `return undefined`) and returns no data earlier: `try { requireAuth(c) } catch {}` swallows the failure and `catch { return await db.select() }` serves the failed caller, so neither is a guard. The check reads statement shapes, not a full control-flow graph (a guard hidden inside a helper, or a call that throws before the guard, is not modelled), and the detector is pinned by a table of accepted and rejected snippets in the same file. Hand-rolled reads of `context.user` are held to a shrink-only list. Rule 1: no root argument or input field may name the acting user (`userId`, `ownerId`, ...). Related (added 2026-11-07): nothing reachable from the return type of a `PUBLIC_ROOT_FIELDS` query may carry a user identifier field (`ownerUserId`, `createdByUserId`, ...), because a caller with no session must not learn who owns something; `Query.widgetById` returns `PublicWidget` (no owner, no `deletedAt`) for that reason. Not covered: full path analysis, that a resolver checks ownership of the *resource*, and object-type field resolvers (`Event.*`, `Report.*`). Those stay with the resolvers' own integration tests.

*   **Built (Story 12.4 part A, 2026-12-03):** `Query.resolveOutboundLink` is listed in `PUBLIC_ROOT_FIELDS` (opaque id only, no user identifier, number destinations refused until Story 12.10; lifted together with the budget by Story 12.10 part A); `eventLinksForCorrection` guards with `requireAuth`; `outboundLinkBlocks`, `addOutboundLinkBlock` and `deleteOutboundLinkBlock` guard with `requireModerator`.
*   **Built (Story 12.10 part A, 2026-12-20):** `Mutation.revealRegistrationContact` is the second public field that returns a phone number's holder-side data only after a per-IP slot (listed in `PUBLIC_ROOT_FIELDS`: opaque option id only, no user argument, no user identifier in the result), and `Query.resolveOutboundLink` now answers a number-carrying destination only after a slot from the same bucket (`registration-contact`, `takeIpBudget` in part A, `takeIpBudgetTiers` with four tiers per IP since Story 12.10 part A2, keys `ip-limit:<operation>-<minutes>m:<hash>`, `RATE_LIMITED` with a nullable `retryAfterSeconds` over budget, fail closed on a limiter database error). The API Gateway fallback IP is reached through one decision point, `resolveGatewayAddress`; what `sourceIp` is on the edge-optimized API is still an open question for the owner.
*   **Built (Story 0.57, 2026-12-06):** `GraphQLContext.clientIp` is resolved once in `createContext` (`apps/backend/src/lib/client-ip/resolve-client-ip.ts`): the web proxy forwards the visitor IP with a proxy secret (`x-festgrid-client-ip`, `x-festgrid-proxy-secret`) and the API trusts it only when the secret matches, else the API Gateway source IP (a safety net: on the default edge-optimized REST API `sourceIp` may be a CloudFront edge address, so direct callers can share a bucket; not verified on the deployed stage, Story 12.10 verifies it on dev and decides how the fallback is built, owner 2026-12-11); a wrong secret (or an API with no secret) is logged and alerted by the API once an hour (`proxy-trust-problem`); a secret unset on the web side is logged by the web route only (`graphql_proxy_secret_unset`, once per process), because the web then sends no trust headers and the API sees an ordinary direct call. One keyed fixed-window limiter, `takeFixedWindowSlot`, backs `takeAlertEmailBudget` and `takeIpBudget` (keys `ip-limit:<operation>:<HMAC of the IP>`, a call with an IP address is denied without `CLIENT_IP_HMAC_SECRET`; a call with no address uses the shared `unknown` bucket and does not need it); the sweep's `retention` step prunes `ip-limit:` rows. The first consumer is Story 12.10's registration-contact budget (`takeIpBudgetTiers` since part A2).
*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 12, Stories 12.4 and 12.10; NOT YET BUILT (the phone-reveal POST and any click-log POST):** The phone-reveal operation (a POST: GraphQL mutation or JSON route) and any click-log POST of the `/go/` endpoint are declared **public** fields with a per-IP rate limit on the `takeAlertEmailBudget` fixed-window precedent (AD-55, AD-57).
*   **Built (2026-12-25, owner, moderator-only following):** `subscribeToAccount`, `removeSubscription` with `RESTORE`, `createApiKey`, `deleteApiKey` with `RESTORE`, `triggerAccountScrape`, `selectPostsForExtraction` and `registerFcmToken` call `requireModerator`; removing one's own follow, key or push token (`unregisterFcmToken`) stays behind `requireAuth`. The web gates the same pages with `ModeratorGate` / `useRequireModerator` (PRD Section 3.7).

---

### AD-8: Soft-Delete Convention

*   **Binds:** All reads and writes against `EventInfo` (PRD 4.1 — pre-existing binding, still not implemented in `schema.ts`'s `events` table), `Favorite` (`favorites`), `CalendarEntry` (`calendarAdditions`/`calendar_additions`), `Subscription` (`subscriptions`), `ApiKey` (`apiKeys`), `UserLocation` (`userLocations`; PRD 4.6 names this `UserLocationPreference`), `AccountVote` (`account_votes`; PRD 4.15, Story 6.1a), and `EmbedDomain` (`embed_domains`; PRD 4.16, Story 6.6a) — the last two added ahead of the spine during the PRD's Epic 6 update (`project-context.md` already reflected this; the spine is corrected here to match, per the Epic 6 readiness sweep's finding).
*   **Excluded / deferred (not bound), each with a reason — not silently omitted:**
    *   `GeolocationCache` — a geocoding-API response cache with no user-facing delete action; evicted/replaced, never user-undone. Treated as log-like despite not being literally named a log.
    *   `Schedule` (`schedules`) and `Post` (`posts`) — considered for inclusion in this AD's 2026-08-06 revision and found to have no documented user- or moderator-facing delete action anywhere in the PRD or `EXPERIENCE.md`; both are internally-generated/ingested catalog content, closer to the log-exclusion rationale than to user-owned data. Bind them only once a concrete delete-capable action is specified for them — do not add the column speculatively.
    *   `users` — already carries a live `deletedAt` column in `schema.ts` (pre-existing, unrelated to this session), but no resolver reads or writes it and account deletion/suspension is out of MVP scope. **Open item:** `favorites`, `calendarAdditions`, `userLocations`, `subscriptions`, and `apiKeys` all declare `onDelete: 'cascade'` FKs to `users.id` — a DB-level cascade that only fires on a hard delete and therefore **never fires** for a soft-deleted user. Whoever eventually builds user deletion/suspension must not rely on that FK cascade; it must explicitly enumerate and soft-delete every dependent row across all five tables in one transaction, or explicitly decide dependents stay visible. Any future audit/log table is excluded from this AD by the same logic as the tables above: soft-delete-with-undo would let a user quietly erase their own audit trail, defeating the table's purpose.
*   **Prevents:** Hard deletes on bound tables, and any read path that bypasses the active-rows-only default — which would silently resurface data a user removed or a moderator reverted. Also prevents each soft-delete-capable resource from inventing its own bespoke restore mechanism (rule 4), and prevents a mutation from claiming rule-4 compliance by signature alone without the underlying table/resolver actually supporting a reachable restore.
*   **Rule:**
    1.  **Field:** Each bound table carries `deletedAt: timestamp | null`. `null`/absent means the row is active.
    2.  **Query default (partly built; status updated 2026-11-07):** The intent is that every read of a bound table applies an implicit `deletedAt IS NULL`, enforced once in the shared query-building layer, never per-resolver. **Current state:** the single helper exists, `activeOnly(table)` in `packages/graphql-select/active-only.ts` (Story 0.22), and the resolvers, DSL-based or hand-written, read active rows through it (dozens of call sites in `apps/backend/src/schema/resolvers.ts`, `myLocations` included). **No hand-written `isNull(table.deletedAt)` remains in the backend**, and `lint:invariants` (`apps/backend/eslint.invariants.config.mjs`, added 2026-11-04) fails the build on one, including the spellings `d.isNull(t.deletedAt)`, `isNull(t['deletedAt'])` and `isNull(t["deletedAt"])` (selector widened 2026-11-07). **What is still not true:** the shared builders, `buildDrizzleWhere` and `buildOptimizedDrizzleSelect`, have no `deletedAt` awareness at all, so the default is applied by each resolver *calling* `activeOnly`, not by the layer. The lint rule catches a hand-written filter; it cannot catch a resolver that reads a bound table with no filter at all, and it does not follow a local alias of `isNull` (`const nul = isNull; nul(t.deletedAt)`). Those two gaps are what code review and the per-resolver tests cover until the builders apply the filter themselves. A caller must explicitly opt in to see soft-deleted rows (e.g., the Moderator Items screen).
    3.  **Indexing:** Use Postgres partial indexes scoped to active rows (`WHERE deleted_at IS NULL`) on each table's hot lookup columns, rather than a bare index on `deleted_at`. **Known tooling limitation (verified 2026-08-06):** the installed `drizzle-kit@^0.21.2`/`drizzle-orm@^0.30.10` does not emit the `WHERE` predicate for partial indexes in generated migration SQL, even when declared correctly as `.where(sql\`deleted_at IS NULL\`)` in `schema.ts` — confirmed against this project's own generated migration (`packages/database/migrations/0004_optimal_frog_thor.sql`, no `WHERE` clause present) and matching still-open upstream issues ([drizzle-orm#3349](https://github.com/drizzle-team/drizzle-orm/issues/3349), [drizzle-kit-mirror#461](https://github.com/drizzle-team/drizzle-kit-mirror/issues/461)). The two indexes already in `schema.ts` claiming to be partial (`idx_favorites_active`, `idx_calendar_additions_active`) are therefore live in Postgres today as full, non-partial indexes. Until upstream fixes this (recheck on the next `drizzle-kit` upgrade), any migration adding one of these indexes must hand-edit the generated SQL file to append the `WHERE deleted_at IS NULL` clause before running it, with a comment noting the hand-edit and linking the tracked issue; a follow-up migration should correct the two already-shipped indexes to match. Use the real table/column identifiers, not the PRD's singular domain names:

        ```sql
        CREATE INDEX idx_favorites_active ON favorites (user_id) WHERE deleted_at IS NULL;
        CREATE INDEX idx_calendar_additions_active ON calendar_additions (user_id, schedule_id) WHERE deleted_at IS NULL;
        CREATE INDEX idx_subscriptions_active ON subscriptions (user_id) WHERE deleted_at IS NULL;
        CREATE INDEX idx_user_locations_active ON user_locations (user_id) WHERE deleted_at IS NULL;
        ```

        The migration that adds `UserLocation`'s `deletedAt` column and this index must also drop the pre-existing plain `idx_user_locations_user_id` index (superseded — no moderator/all-rows path currently needs it; reintroduce only if one is built).

    4.  **Mutation contract (added 2026-08-06, alongside `EXPERIENCE.md`'s revised Soft Delete with Undo pattern):** every soft-delete mutation takes an explicit direction argument via one shared enum, `SoftDeleteAction { DELETE, RESTORE }`, argument name `action`, **declared exactly once** in `apps/backend/src/schema/typeDefs.graphql` (the existing schema-merge root) — resource-specific `.graphql` files reference it, they never redeclare it (the codebase's real convention is one `.graphql` file per resource with no shared-types file today, which would otherwise make a duplicate `SoftDeleteAction` declaration the likely outcome once `ApiKey` and `Subscription` delete mutations are built independently in Epic 3/4). Shape: `<mutationName>(id: ID!, action: SoftDeleteAction!): <Resource>!` — non-null return of the resource's own type (not a bare `Boolean`), matching the return-type precedent already set by `updateUserLocation(...): UserLocation!`. The mutation validates the state transition server-side — `DELETE` requires the row currently active, `RESTORE` requires it currently soft-deleted — and on a mismatch throws a `GraphQLError` with `extensions.code = 'INVALID_STATE_TRANSITION'` (a new code, distinct from the `BAD_REQUEST`/`NOT_FOUND` codes already in use in `resolvers.ts`) rather than silently no-op'ing or returning `null`. **Compliance is not signature-only:** a mutation may not claim rule-4 compliance by matching this GraphQL shape alone — its table must already carry `deletedAt` (rule 1) and its resolver must perform an `UPDATE`, never a `DELETE`; `RESTORE` must be verified actually reachable (tested), not merely typed.

        **`deleteUserLocation` status — not yet compliant, and not a legacy exception either:** it ships today as `deleteUserLocation(id: ID!): Boolean!`, performing a real `db.delete(userLocations)...` hard delete (`resolvers.ts:130-135`) — this is the exact bug this AD exists to close, not a "not-yet-built" mutation comparable to the future `ApiKey`/`Subscription` ones. It must be migrated to the rule-4 shape as a **breaking API change**, in one follow-up story that together: (a) adds the `deletedAt` column and partial index (rules 1/3), (b) rewrites the resolver to an `UPDATE` with the `action` argument and `INVALID_STATE_TRANSITION` handling, (c) updates its frontend caller (`apps/web/src/features/locations/mutations.graphql`, `locations-content.tsx`) and their tests, and (d) adds the rule-2 default filter to `myLocations`, which lacks it today since a hard delete never needed one. Once migrated, `deleteUserLocation` becomes the canonical rule-4 reference implementation for future `ApiKey`/`Subscription` mutations to copy — cited by name here so grep-driven pattern-matching favors the compliant shape over the more numerous (but exception-only) toggle examples below.

        **Accepted legacy exception:** `toggleFavorite` and `toggleCalendarAddition` (`apps/backend/src/schema/resolvers.ts`) predate this rule and use an implicit-toggle shape instead (no `action` argument; the server infers direction from the row's current `deletedAt`, returning a custom `ToggleFavoriteResult`/`ToggleCalendarAdditionResult` boolean-flag type rather than the resource's own type). They are shipped, tested, and functionally equivalent (both achieve delete-then-undo), and are not being reconciled to rule 4. Every new soft-delete mutation — `deleteUserLocation`'s migration above, and `ApiKey`/`Subscription` delete mutations (Epic 3/4) once built — must use the rule 4 shape.

        **Accepted hard-delete exception (added 2026-08-11, Epic 4 readiness re-sweep, confirmed with the user via `AskUserQuestion`):** `deleteEventPermanently(id: ID!): Boolean!` (Story 4.4a, `events`, moderator-only) is a genuine hard `DELETE`, not a soft-delete/restore-cycle mutation, and is therefore exempt from — not a violator of — this AD's "Prevents: hard deletes on bound tables" clause. It exists as a deliberate, distinct moderator action from `restoreEvent` (the soft-delete/undo pair): permanently removing egregious/abusive event listings that should not remain recoverable, cascading to dependent `schedules`/`corrections`/`reports`/`favorites`/`calendarAdditions` rows. Any future hard-delete mutation on a bound table must be similarly named here as an explicit exception before being built — this is not a general license to bypass rule 1/4 for convenience.

*   **Built (Story 12.4 part A, 2026-12-03):** `outbound_link_blocks` (the host blocklist and the per-link kill switch of `/go/`) is a soft-delete table with no exception: `deleted_at`, readers use `activeOnly`, and deleting or restoring takes `action: SoftDeleteAction!`.
*   **Amendment, CC-261124-vjh (approved 2026-11-27), Epic 12, Stories 12.1 and 12.9:** Exception list gains `registration_options` phone values: a registration phone is **hard-deleted** (never soft-deleted) at event end + 1 day, on a moderator takedown (`restoreEvent(action: DELETE)` only, owner decision 2026-12-20), on permanent delete of the event and when a re-extract no longer finds it (AD-55). **Built (Story 12.1, 2026-12-02):** the table has no `deleted_at` and its only deletion is a hard delete; permanent delete of an event removes its rows through the `ON DELETE CASCADE` foreign key (proven by a test). **Built (Story 12.8, which absorbed Story 12.9, 2026-12-20):** the phone and its deletions: the sweep at event end + 1 day, the moderator takedown (`restoreEvent(action: DELETE)` only; not the `mergeEvents` loser and not the cancelled-reports auto soft-delete, whose phone rows wait for the sweep, owner decision 2026-12-20) and the re-extract that read a stored caption and no longer finds the option.
*   **Amendment (2026-12-25), Epic 16; BUILT by Story 16.6 (2026-12-31):** `scout_filters` joins the bound tables, with a hard delete 30 days after the soft delete (AD-73 rule 6). `feature_interests` is outside this AD (AD-74 rule 4).
*   **Amendment, 2026-12-30 (FIND-261227-emq, BUG-261220-zhp; owner, 30 days):** the daily Notifier sweep (`deleteExpiredCollectionCopies`) **hard-deletes** `unprocessed_scraper_payloads` rows 30 days after they were created, soft-deleted ones too, and sets `scraper_actor_runs.raw_output` to null 30 days after the run was created (the run row stays).

---

### AD-9: Date/Week Selection UI Convention

*   **Binds:** Any FestGrid UI that lets a user pick a calendar date — currently Story 1.3g's manual week-picker (`packages/ui/src/features/events/WeeklyCalendarView.tsx`, CAP-4 of the 2026-08-13 Discovery/Detail/Calendar UX change), and any future date-selection UI added to the app.
*   **Prevents:**
    1.  A third-party date-picker dependency. **Verified 2026-08-14** against `ui.shadcn.com/docs/components/base/date-picker`: shadcn/ui has no dedicated `DatePicker` component — its "Date of Birth" example is a composition recipe (`Button` trigger inside `Popover`, wrapping `Calendar` with `mode="single"`, `captionLayout="dropdown"`, `React.useState<Date>()` for selected-date state). This composition is the only sanctioned base going forward.
    2.  A hand-rolled calendar grid reimplementing `Calendar`/`react-day-picker` from scratch.
    3.  A second, independently-computed week/date-boundary calculation living inside any picker component. Boundary math has exactly one home: Story 3.7a's `useWeeklyCalendarController` (`getWeekStart`/`getWeekEnd`, AD-8-adjacent AC6/AC7 of the same change proposal).
*   **Rule:**
    1.  **Composition base:** every date-picker in FestGrid is `Button` (trigger) + `Popover` + `Calendar`, `mode="single"` unless a feature genuinely needs range/multi-select selection — never a hand-rolled grid or a new npm date-picker dependency.
    2.  **`WeekPicker` wrapper:** `packages/ui/src/core/WeekPicker.tsx` wraps `Calendar` with `modifiers`/`modifiersClassNames` to visually highlight the full selected week row (not just the clicked day) — chosen over a plain undecorated composition for the better picking affordance (user-confirmed 2026-08-14). It takes `onSelectWeek(date: string)` and a **required** `getWeekRange(date: Date): { start: Date; end: Date }` prop supplied by the caller from Story 3.7a's exported `getWeekStart`/`getWeekEnd` — `WeekPicker` never computes a boundary itself, so exactly one boundary implementation exists app-wide.
    3.  **Reuse before regeneralization:** future date-pickers reuse `WeekPicker` directly if week-range selection is needed again; otherwise compose `Button`+`Popover`+`Calendar` inline per rule 1. A pattern graduates into a new `packages/ui/src/core/` primitive only once a second real consumer exists, matching the project's existing `core/` (domain-agnostic, reused) vs. `features/<domain>/` (single-feature) placement convention.

---

### AD-10: System Gemini Key for Location Inference

*   **Binds:** Story 3.4m's default-location-inference call only (PRD §3.7 "AI-Assisted Location Inference" / "Key Used for Inference", amended 2026-08-24).
*   **Prevents:** This key being reachable from the general post-extraction path (Story 3.6's queue processor) or read anywhere outside Story 3.4m's own call site — an explicit scope fence, not just a naming convention, so it can't be casually widened into a general managed-key-pool (PRD §6's Phase 2, not yet built) without a deliberate future decision.
*   **Rule:**
    1.  **Storage:** a new `SYSTEM_GEMINI_API_KEY` env var, classified as a credential (AWS Secrets Manager SecureString) — matching `GEOAPIFY_API_KEY`'s existing classification (Story 0.25's Dev Notes table), not a plain environment property — wired into the deployed Lambda's environment configuration the same way Story 0.25 wired `GEOAPIFY_API_KEY`.
    2.  **Selection:** a new sibling function, `callGeminiForLocationInference(request)`, alongside Story 0.13's existing `callGemini(request)` — **not** a modification to `callGemini`'s own tier logic. It first calls `callGemini` exactly as-is (reusing Tier 1/Tier 2 subscriber-key selection, backoff, and retry unchanged); only when that call throws `AiGatewayExhaustedError` does it fall back to one additional attempt against `SYSTEM_GEMINI_API_KEY`, decrypted/read directly — no `usage-store`/`selectApiKey` candidate lookup, since there is exactly one fixed key, not a pool to select from. This keeps the system key structurally unreachable from `callGemini`'s existing call sites (Story 3.6) — only code that explicitly calls the new sibling function can ever reach it.
    3.  **Cost/quota posture (explicit MVP decision, not left implicit):** no additional rate-limiting is designed in for this key, because Story 3.4m's own design already bounds its call frequency — the inferred result persists to `defaultLocation` (PRD §3.7), so this call fires at most once per account that has no default location *and* no usable subscriber key, never once per post.

---

### AD-11: Moderator Override on Subscriber-Scoped Mutations

*   **Binds:** `editAccountDefaultLocation` (`apps/backend/src/schema/resolvers.ts:496`) — today subscriber-only, gated on an active subscription to the account (PRD §3.7 "Moderator Override", §4.14, amended 2026-08-24).
*   **Prevents:** A separate moderator-only fork of this (or any future) subscriber-facing edit mutation; a second moderator being required to review a moderator's own correction (a redundant loop rejected during design); stale `PENDING_REVIEW` rows accumulating unnoticed once a later edit has already overtaken them.
*   **Rule:**
    1.  **Additive auth, not a replacement:** `requireModerator(context)` (AD-7 rule 3) OR the existing active-subscription check satisfies authorization — either path grants access; the subscriber path is unchanged. This is the first mutation in the codebase where a moderator gains access to an otherwise subscriber-scoped write via a second, independent auth path rather than a dedicated moderator-only mutation — the sanctioned shape for any future case with the same need.
    2.  **Moderator writes are self-resolved:** when the caller is identified as a moderator (not a subscriber), the resolver sets `changeSource: 'MODERATOR'` and inserts the `DefaultLocationChangeRequest` already resolved — never `PENDING_REVIEW` — since the moderator's own edit *is* the review.
    3.  **Any successful write supersedes stale pending requests:** on every successful call to this mutation, regardless of `changeSource`, every other still-`PENDING_REVIEW` `DefaultLocationChangeRequest` for that same `accountId` is marked `SUPERSEDED`. Not moderator-specific — the mutation has no existing pending-request de-duplication, so a subscriber alone can already stack multiple pending rows for one account before any are reviewed; a later successful edit (by anyone) makes every earlier pending snapshot's `previousLocation`/`newLocation` stale.

---

### AD-12: Durable Media Re-hosting for Scraped Post Images

*   **Binds:** `posts.durableImageUrl`/`posts.imageUrlExpiresAt` (new columns) and how the Event
    GraphQL resolver computes the `imageUrl` it serves, for posts that yield a
    successfully-extracted `EventInfo` (PRD §4.1/§4.7, amended 2026-08-25). `posts.imageUrl`
    itself is unaffected by re-hosting — it keeps meaning "the raw scraper-source URL," never overwritten
    by Rules 1 to 7. **Amended 2026-11-12 (Story 10.6, AD-40 Rule 9):** the moderator re-extract's image
    refresh is the ONE writer that may replace the raw scraper-source links (`posts.imageUrl`,
    `additionalImageUrls`) and the cover's `imageUrlExpiresAt` with fresh ones, because a hotlink that has
    expired is useless to read, show or re-host; it goes through `saveRefreshedPostImages` and the pure
    `decideFreshImagesToSave` (never the caption, never an empty slide list over a non-empty one, never a
    640 px image over a full-size one still valid). `durableImageUrl` is untouched. Does
    not bind `posts.videoUrl` — video is explicitly accepted as ephemeral (see Rule 3).
*   **Prevents:** Building a new/duplicate media-download step — this reuses the byte fetch the
    AI-extraction path already performs for Gemini's vision call; serving media directly from a
    public S3 bucket, which would tie this project's media-serving cost/limits to S3's own
    account-age-dependent free-tier allowance instead of CloudFront's permanent one (Rule 2);
    scope creep into re-hosting non-extracted posts (Manual Post Selection, moderator triage) or
    backfilling already-broken existing images — both explicitly deferred, not silently expanded
    later without a fresh decision.
*   **Rule:**
    1.  **Trigger & source of bytes:** on successful AI extraction (Story 3.6's pipeline,
        `build-gemini-request.ts`'s existing `fetch(message.imageUrl)` call), **and only when
        the post's account has `SocialMediaAccountProfile.isImageStorageOptedIn = true`
        (PRD §4.5, Rule 7 below)**, the same already-fetched image bytes are uploaded to the
        new media bucket and written to `posts.durableImageUrl`. No second fetch of the source
        image is performed, and `posts.imageUrl` is left untouched. For a non-opted-in
        account's post, this step is skipped entirely — no bytes are uploaded, no
        `durableImageUrl` is ever populated for that post.
    2.  **Storage & serving:** a new, private S3 bucket (Origin Access Control, no public bucket
        access) fronted by a CloudFront distribution; only the CloudFront URL is ever written to
        `durableImageUrl`. Objects are served with `Cache-Control: public, max-age=31536000,
        immutable` — each is a unique file, never mutated once uploaded, so this is safe and lets
        the browser's normal HTTP cache do the rest with no custom code. This is a deliberate
        choice over serving S3 URLs directly: CloudFront's Always-Free tier (1 TB data transfer
        out + 10M requests/month) is permanent and account-age-independent, unlike S3's own free
        allowances, which per AWS's 2025-07-15 Free Tier restructuring only apply to legacy
        accounts within their first 12 months. Verified negligible cost at current project scale
        regardless of tier status (`sprint-change-proposal-2026-08-25-video-priority-display.md`
        Section 1.4).
    3.  **Original-preferred serving, computed per request:** `posts.imageUrlExpiresAt` is parsed
        once at scrape time from the raw URL's own embedded expiry (e.g. Instagram's `oe=` query
        param) and stored — parsed at write time, not read time, so a future change to a
        platform's URL format fails loudly once at ingestion rather than silently on every read.
        Adapters whose URL format has no parseable expiry leave this null, treated as
        "already expired" (never assumed valid indefinitely). The Event resolver then serves
        `posts.imageUrl` while `now < imageUrlExpiresAt`, else `durableImageUrl` **if and only if
        the account is opted in (Rule 7) — a non-opted-in account's expired original never falls
        back to `durableImageUrl` under any circumstance, since none was ever stored (Rule 1);
        the resolver instead returns null/no-image for that request, and the frontend renders
        its defined placeholder state (PRD §3.16), never a broken-image icon.** For an opted-in
        account, `durableImageUrl` is additionally exposed as a secondary field so the frontend
        can retry it via the same `onError` pattern if the served choice fails earlier than its
        nominal expiry. This offloads an event's freshest, highest-traffic window onto Instagram's
        own CDN at the cost of one extra stored timestamp — a real reduction in CloudFront usage,
        unlike the client-side approach considered and rejected below. (Amended 2026-11-12, Story 10.6: the
        stored expiry is rewritten with the link when a moderator re-extract refreshes the cover; it is
        still parsed from the link at write time, never at read time.)
    4.  **Scope boundary (explicit MVP decision):** only posts that reach a successful extraction
        are re-hosted. Posts that never extract (rejected, or awaiting triage in Manual Post
        Selection) keep their raw, time-limited scraper-source `imageUrl` — acceptable given
        their short, near-real-time usage window, well inside the source URL's ~4-day lifetime.
        `posts.videoUrl` is never re-hosted — accepted as ephemeral; on playback failure the
        product falls back to the (durable, once extracted) image and links to the original post
        (PRD §3.3.5).
    5.  **No backfill:** already-persisted posts/events with a raw (likely already-expired)
        `imageUrl` are not retroactively re-hosted in this pass — fix-going-forward only, an
        explicit decision, not an oversight.
    6.  **No expiry-triggered deletion:** hosted images are never deleted when their event
        "expires" (its schedules pass). Checked directly, not assumed: `events.postId` is a
        strict 1:1 unique constraint (`packages/database/schema.ts:243`, no shared-image risk
        either way), but "expired" is not "deleted" anywhere in this product — PRD §3.4.2 only
        hides expired events from personalized *list* views, `Post` is explicitly excluded from
        the soft-delete convention (AD-8), and Story 4.8 (Archived/Hidden Personal Events, done)
        plus any direct slug deep-link keep an expired event's detail page — and therefore its
        image — reachable indefinitely. Deleting on expiry would reintroduce this exact AD's
        problem on a delay. The cost case is also nil: even accumulating every extracted event's
        image with zero deletion for a full year is single-digit GB (Section 1.4 of the sprint
        change proposal above) — there is no storage-cost problem to solve. If storage hygiene is
        ever wanted, the right tool is a no-code **S3 Lifecycle rule** keyed to object age (e.g.
        transition/delete after 2+ years), not application logic keyed to event-expiry semantics.

        **Premise amended 2026-10-01 (AD-30, CC-024):** `events.postId` is no longer 1:1 — it is
        the *primary-post* pointer, and one post may now yield several events and one event may be
        linked to several posts. Re-hosting stays strictly per post (Rule 1 is unchanged: bytes
        belong to `posts.durableImageUrl`), and an event serves its **primary** post's media, so
        this rule's conclusion (never delete on expiry) holds; only its "no shared-image risk"
        aside no longer applies — a post's image is now legitimately shared by sibling events.
    7.  **Consent gate (added 2026-09-02, `bmad-correct-course`, sprint-change-proposal-2026-09-02.md):**
        this AD originally shipped (Story 3.6e/3.6f) with re-hosting and serving unconditional for
        every extracted post — no account-level consent concept existed in the schema yet. That
        default was found to conflict with `monetization-plans/scraping-extraction-display-rules-2026-09-02.md`'s
        minimization design (default embed/hotlink, never a persistent copy, until the account
        owner opts in) — a live gap in `master`, not a hypothetical one. Rules 1 and 3 above are
        now stated in their corrected, consent-gated form; this sub-rule records that the
        correction happened and why. `SocialMediaAccountProfile.isImageStorageOptedIn` (PRD §4.5)
        is currently moderator-set only — no self-service account-claim/ownership-verification
        flow exists yet (tracked as a future epic in epics.md, not built here). Until that flow
        ships, an account only becomes opted-in via explicit moderator action.
*   **Considered and rejected:** a Service Worker persisting the *original* (cross-origin,
    Instagram-hosted) image client-side past its own expiry, using the Cache Storage API to
    intercept the browser's request and replay a stored copy. Rejected because (a) Instagram's
    CDN won't grant CORS, so a page-script `fetch` only yields an opaque response whose body JS
    cannot read/reconstruct into a usable `Blob` — reliably replaying it requires a Service
    Worker's `fetch`-event `respondWith`, not a simple client-side cache check; (b) once Rule 3's
    original-vs-durable switch exists, the benefit shrinks to avoiding one already-fast,
    already-free CloudFront request, and only for a repeat visitor on the *same device* — a new
    device or cleared cache gets no benefit either way; (c) real ongoing complexity independent of
    this decision — SW registration/scope, cache versioning so deploys don't serve stale content,
    no automatic eviction, and SW bugs are notoriously hard to debug once stuck on a client. The
    complexity-to-benefit ratio doesn't clear the bar this project's other infra decisions do.
*   **Open for future discussion (not decided, not built):** whether push-notification delivery
    (FCM, Story 2.9) should trigger proactive cache-warming of a post's image/video, so the media
    is already loaded by the time a subscriber taps the notification — e.g. a push-event-triggered
    Service Worker warm, and/or ensuring server-side re-hosting has completed before the push is
    sent. This is a narrower, more targeted trigger than the general "cache every image for repeat
    visits" case rejected above (Push API's `push` event handler is the standard place for
    background work triggered by a notification, not by browsing), and could also bear on whether
    `videoUrl` re-hosting is worth revisiting for the push-triggered case specifically, since a
    push fired soon after extraction would land well inside video's ~25-hour window. Deliberately
    left open, not designed here.

---

### AD-13: Multi-Image (Carousel) Extraction Is Batched, Not Sequential

*   **Binds:** Story 3.3e (`posts.additionalImageUrls` capture) and Story 3.6l (`build-gemini-request.ts`'s
    multi-image request construction, `process-ai-job.ts`'s completeness logging) — PRD §3.7/§3.8, FR104,
    amended 2026-09-03.
*   **Prevents:** A sequential "call Gemini again on image N+1, N+2…" re-trigger loop for carousel posts;
    treating `Post.additionalImageUrls` as display-facing or durable (conflating it with `Post.imageUrl`'s
    AD-12 re-hosting treatment); an unbounded per-post image count reaching the AI Processor Lambda's fixed
    timeout (the same class of bug Story 3.4f fixed for Apify's scrape paths).
*   **Rule:**
    1.  **One request per post, always.** When a post has additional images beyond its cover
        (`Post.additionalImageUrls`, Story 3.3e), extraction sends the cover image plus up to
        `MAX_CAROUSEL_IMAGES` (default 5, env-configurable) additional images as multiple `inlineData`
        parts of the **same** Gemini request — never as separate sequential requests. Confirmed via
        research (2026-09-03): Gemini's free-tier quota is bound by RPM/RPD (request count) *and* TPM
        (token throughput) simultaneously; batching avoids multiplying request count per post (the
        RPM/RPD-expensive dimension) while costing the same TPM as separate calls would.
    2.  **Extraction-time-only, never durable.** `additionalImageUrls`/the bytes fetched from them are
        never written to any durable-storage path and never served to a client — distinct from
        `Post.imageUrl`, which AD-12 re-hosts on successful extraction. `rehostPostImageSeam` continues to
        operate only on the cover image's bytes.
    3.  **Completeness is a signal, not a driver.** The response schema's `minScheduleCount`/
        `expectedScheduleNames` fields (model self-reported) are used only to log an "incomplete
        extraction" flag for moderator visibility when `schedules.length < minScheduleCount` — they never
        trigger an additional Gemini call. A genuine multi-call re-processing loop was considered and
        explicitly rejected in favor of this rule; revisit only if the batched cap itself proves
        insufficient in practice.
    4.  **Amended 2026-10-01 (AD-30, CC-024):** the request still covers exactly one post, but its
        response now carries `events[]`; `minScheduleCount`/`expectedScheduleNames` become
        **per-event** fields and the post-level `minEventCount` joins them. All three stay
        log-only signals under rule 3 — a short event list never triggers another Gemini call.
    5.  **Amended 2026-11-09 (AD-46):** Rules 1 and 3 are superseded for posts the continue rules of AD-46
        select (multi-slide roundups, separate-events posts and the one-follow-up lineups): they are extracted in
        steps (AD-47) and the batched cap proved insufficient (post `DfLcqoqj-al`). Every other post keeps exactly
        one request. Rule 2 (extraction-time-only images) and the quota rationale of Rule 1 still bind; AD-51 bounds
        the request count.

---

### AD-14: Geoapify Confidence Signal Propagation

*   **Binds:** Every `resolveLocation()`/`resolveLocationSeam()` call site that trusts a Geoapify
    result — this epic's 7 known consumers (`apps/backend/src/schema/resolvers.ts` and
    `apps/backend/src/lib/ai-processor/resolve-account-and-locations.ts`) — and every Geoapify
    response mapper in `apps/backend/src/lib/geolocation/geoapify-client.ts`. Introduced by Story
    0.i7a; the CI-enforced consumer ratchet is Story 0.i7z. The ratchet is fulfilled by
    citation to prior stories' already-shipped regression tests (each rule's "Enforced by"
    lines below) plus Story 0.i7z's header-comment marking of those test files — it is not a
    separate 0.i7z-specific test suite.
*   **Prevents:** A consumer silently trusting a Geoapify coordinate/place while ignoring the
    `confidence`/`matchType` signal that says how ambiguous that match was (the BUG-027 failure
    class); a low- or synthetic-confidence result being treated as authoritative simply because it
    was Geoapify's top-ranked entry; and, on the schedule-location path, a same-named venue abroad
    being preferred over the local one because no country was applied to the search (Rule 3, Rule 6).
*   **Rule:**
    1.  **Every mapper populates the signal.** `geocodeAddress` and `reverseGeocode` spread
        Geoapify's `rank.confidence`/`rank.match_type` and `country_code` onto `LocationDetails`
        (conditionally, only when present — never as an `undefined` key). `getPlaceDetails` is a
        direct ID lookup with no `rank`, so it sets a synthetic `confidence: 1` /
        `matchType: 'PLACE_ID_EXACT'` meaning "no ambiguity left to resolve"; its `countryCode`
        is populated conditionally from `properties.country_code`.
        - **Enforced by:** `apps/backend/src/lib/geolocation/geoapify-client.test.ts` — its
          `deepEqual`/`deepStrictEqual` assertions on the full mapped `LocationDetails` object
          fail if `confidence`, `matchType`, or `countryCode` are dropped from any of the three
          mappers' output. (Story 0.i7z AC 1 ratchet.)
    2.  **Every new consumer must read the signal before trusting a result.** Any code that newly
        consumes a `LocationDetails` produced by a Geoapify mapper must consider `confidence`/
        `matchType` (and, where re-ranking applies, the full candidate set) before treating a
        coordinate or place as authoritative. Absence of the signal means "untrusted" — the
        graceful-degradation posture AC 4 of Story 0.i7a accepts.
        - **Enforced by:** re-ranking — `packages/domain/src/geolocation/select-best-candidate.test.ts`
          (pure-function coverage of `selectBestCandidate`) + `apps/backend/src/lib/geolocation/adapter.test.ts`'s
          `'adapter resolveLocation re-ranks ADDRESS by confidence (BUG-017)'` integration test;
          map-link (reversed by location keywords slice 2b: the link is always a text search, never gated on
          confidence, so it no longer reads the signal; `isLocationTrustworthy` remains only the gate for
          showing the account-card label and the event-detail map pin) —
          `packages/domain/src/geolocation/build-location-search-query.test.ts` +
          `packages/ui/src/core/LocationLink.test.tsx` (always a text search, single icon, no coordinates;
          carries the 0.i7z ratchet header) + the `locationDetails`/`locationKeywords` passthrough tests in
          `apps/web/src/features/events/mapper.test.ts` (Story 1.6e); account-card label gate —
          `packages/ui/src/features/subscriptions/SubscribedAccountCard.test.tsx`'s `location prop`
          block (Story 0.i6e, carries the 0.i7z ratchet header, including the `confidence: 0.5`/
          `matchType: 'full_match'` trustworthy boundary case and the `null`-confidence untrustworthy
          case) + the `accountLocation derivation` block in `apps/web/src/features/events/mapper.test.ts`
          (Story 0.i6e; proves the `defaultLocation` passthrough that feeds that gate); GraphQL exposure —
          the three `apps/web` `.graphql.test.ts` AST guard tests from Story 0.i7d
          (`apps/web/src/features/subscriptions/mutations.graphql.test.ts`,
          `apps/web/src/features/locations/mutations.graphql.test.ts`,
          `apps/web/src/features/locations/queries.graphql.test.ts`). (Story 0.i7z AC 2–4 ratchet.)
    3.  **The country filter is part of the resolution identity (rewritten 2026-11-11; it replaces the
        soft country bias).** An ADDRESS query carries an optional `countryFilter`, sent to Geoapify as the
        HARD restriction `filter=countrycode:xx` (lower-case); the soft `bias=countrycode:` is gone (it changed
        no result in a 54-location test). The ADDRESS cache key folds the filter in (`|filter:xx|none`), so
        the same address searched inside one country, another, or everywhere can never be served each
        other's cached result. Which country a text is searched in is decided by Rule 6 and never read from
        the account's own location.
        - **Enforced by:** `packages/domain/src/geolocation/build-cache-key.test.ts` (filter folding) +
          `apps/backend/src/lib/geolocation/geoapify-client.test.ts` (the `filter` parameter, no `bias=countrycode`)
          + `adapter.test.ts`'s countryFilter integration case.
    4.  **The account's own location is a proximity bias, and a far low-confidence guess is no match
        (added 2026-11-10; amended 2026-11-11).** The schedule-location path also passes the account's
        `defaultLocation.coordinates` as `bias=proximity:lon,lat` (a soft preference, so an
        event in another city still resolves), and the ADDRESS cache key folds the point in, rounded to
        0.1 degree. It is passed only when the account default's country is the country hint of the text
        being resolved (or the text has no hint); a default of another or unknown country is ignored for that
        text, because a wrong default (Poland, Pennsylvania) would otherwise make the plausibility filter
        discard correct matches. With a proximity point, `filterPlausibleCandidates` drops a candidate farther than
        300 km from it unless its confidence is at least 0.9 (a generic name scores 0.5 for a wrong country); when none is left the call is "not found",
        so the event keeps its address text and takes the account's timezone instead of being pinned on
        another continent. Without a point nothing is filtered, as before. Confidence alone is not an
        absolute gate: on prod 939 `full_match` results score under 0.1, wrong ones (a Yogyakarta hall in
        New York) and correct ones (Lippo Plaza Jogja) alike. Existing stored locations are not
        re-resolved by this rule.
        - **Enforced by:** `packages/domain/src/geolocation/select-best-candidate.test.ts` (the
          plausibility filter) + `build-cache-key.test.ts` (the `near` segment) +
          `apps/backend/src/lib/geolocation/geoapify-client.test.ts` (the bias parameter) +
          `adapter.test.ts` (far candidates dropped, local one kept, none left is not found, nothing
          filtered without a point) + `resolve-account-and-locations.test.ts` (the point is sent only when the
          default's country matches the hint).
    5.  **A synchronous request pays for each distinct address once, and "not found" is cached for a day
        (added 2026-11-10).** The moderator re-extract Apply geocodes every schedule inside the API
        Lambda's 28 s budget (API Gateway cuts at 29 s). The lookups of one request therefore share a geocode
        session (Rule 6): one lookup per distinct query in the whole request, across its events (schedules
        that share a venue, or fall back to the event-level location, share the answer), and `resolveLocation` stores a definite "no match" in
        `geolocation_cache` (the `result` holds `{ notFound: true }`, no schema change) and serves it for
        `NOT_FOUND_TTL_MS` (24 h, measured from `updated_at`); a later hit replaces it. Only
        `GeolocationNotFoundError` is cached, never an outage, a rate limit or a bad key. Positive entries
        still never expire. Trigger: a re-extract of a Sleman flyer (20 dates, event-level location "Berbagai
        lokasi di Kabupaten Sleman") geocoded that text 20 times in a row and timed out four times.
        - **Enforced by:** `apps/backend/src/lib/geolocation/cache-store.test.ts` (the not-found entry,
          its window) + `adapter.test.ts` (a repeat is served from the cache, an expired miss is retried, an
          outage is not cached) + `resolve-account-and-locations.test.ts` (20 schedules on 2 addresses make
          2 lookups, one log line per unresolved address).
    6.  **Geocoding runs from location keywords under a country hint, in a request-scoped session, and records
        how it resolved (added 2026-11-11, slice 2a of the location keywords).** For each schedule the address
        source is its own location text, else the event's, else the account default's address (the last is a
        single plain lookup and records nothing). A text with keywords (slice 1) is searched by a 2-step
        ladder: all keywords joined, then without the most specific one, the second step only after "not
        found"; a text without keywords uses a code-cleaned fallback ladder of the same shape. The country
        hint of a text is, in order: its own `locationCountryCode` (the model's code, or the post's
        consensus), the platform default `DEFAULT_COUNTRY_CODE`, none; nothing in code names a country. A
        text's own code is trusted: hard filter, no unfiltered pass after it. The platform default is a
        guess: filtered first, then one unfiltered pass. An outage ends the ladder and nothing is cached.
        The lookups of one request share a `GeocodeSession`: a memo by cache key (also across events) and, for
        the API Apply, a budget of 12 uncached geocoder calls (cache hits are free); a spent budget skips the
        remaining lookups and logs `geocode-budget-exhausted` once. Each schedule records how it resolved in
        `schedules.location_resolution` (`kw1`, `kw2`, `fb1`, `fb2`, `none` for nothing plausible, `skipped`
        for a spent budget or outage; null = never attempted), written with `location_details`, replaced with
        it on enrichment and copied on merge; it is internal and not exposed on GraphQL. The kill switch
        `KEYWORD_GEOCODING_ENABLED` (default on; only `false` disables) restores the plain single-address
        lookup with no filter, no ladder and nothing recorded. There is no confidence floor (Rule 4's note
        stands) and no backfill of existing events.
        - **Enforced by:** `packages/domain/src/geolocation/resolve-country-hint.test.ts` and
          `build-location-queries.test.ts` (the hint order, both ladders, the filtered/unfiltered plan) +
          `apps/backend/src/lib/geolocation/geocode-session.test.ts` (memo, budget, one log) +
          `apps/backend/src/lib/ai-processor/resolve-account-and-locations.test.ts` (ladder steps, hint,
          proximity rule, outage, kill switch, shared session) + `apps/backend/src/lib/extraction/apply-post-reextraction.test.ts`
          (14 events on 13 places: 12 lookups, the rest `skipped`) + `set-event-primary-post.test.ts` and
          `merge-events.test.ts` (the column follows the coordinates).

*   **Built, Story 11.9 (CC-261124-vjh):** `LocationResolution` has `online` (an online-only text: no geocoding, no coordinates, no pin, no fall-back to the account default, also with `KEYWORD_GEOCODING_ENABLED=false`; a hybrid text is still geocoded; `isOnlineOnlyLocation` lives in `packages/domain` next to `GENERIC_KEYWORDS`, and `resolveAccountAndLocations` calls `isOnlineOnlyPlace` before any lookup, which is also true when all keywords of that text are online-only). `LocationLadderStepName` stays `kw1 | kw2 | fb1 | fb2`, locked by a type-level test. The event detail hides the map link by calling the same rule on the text and keywords it renders (the resolution stays internal and is not exposed on GraphQL). Clearing the pins already stored on active online-only schedules is Story 11.16.
*   **Built, Story 11.16 (CC-261124-vjh), pin repair:** the geocoding ladder of one text is one function, `resolveLocationSource` (extracted from `resolveAccountAndLocations`: the same steps, plus the city check below; the merge is not inert: the city check, one log line, the `strict` flag of `resolveDecidingAccount` and the wider `proposed_data` read of `getProtectedFields`, which enrichment shares, ship with it), shared by the AI processor and the local pin-repair script. **Investigation finding (sample 1, owner-run recording, 2026-12-22):** the provider returned five candidates of equal confidence 0, the first (in a city that does not match the city keyword) was picked; so a city check was built: `checkCandidateCity` (`packages/domain`) tests ONLY the picked candidate of a `kw1`/`kw2` step against the keywords (the first keyword is the venue, the last of three or more the province; a province difference never rejects and an equal province never rescues a different city; administrative prefixes such as "Kota" and "Kabupaten" are ignored); a mismatch moves the ladder to its next step and logs `rejected=city-mismatch`. It changes production geocoding, so its release waits for the owner's read-only measurement (`scripts/measure-city-check.ts`). A pin is four columns (`location_details`, `latitude`, `longitude`, `location_resolution`) that always move together. Two harness definitions (`clear-online-only-pins`, `regeocode-never-attempted-pins`) repair active schedules only: `decidePinRepair` (`packages/domain`) is the pure decision (replaced, unchanged, cleared, inherited; protected, unresolved and online rows are never written; a lookup that could not run is never written as "found nothing"; a place named by an applied correction is never overwritten). The lookups are done beforehand by the operator script `pin-repair-geocode.ts` (once per distinct query tuple, a per-run cap, answer files outside tracked paths); no Gemini call. All of it is local only (ratchet `pin-repair-local-only.ratchet.test.ts`).
*   **Built, Story 11.19 (CC-261124-vjh):** `LocationResolution` has `account_default` (coordinates inherited from the account's Default Location). Text column, no migration. `shouldInheritAccountDefaultLocation` (`packages/domain`) is the single rule; `buildExtractedEventMessage` is the single decision point for the extraction, re-extract apply and stepped paths (it resolves the deciding account with `resolveDecidingAccount`, fail-safe: a failed publisher lookup is logged and falls back to the `posts.account_id` profile, which decides as usual, so the post is never failed). The default still biases a text lookup, the timezone tier and the backfill; only an inheriting schedule gets it as its pin. The event detail and the cards show the stored placeholder `LOCATION_NOT_SPECIFIED` as a localized "Location not specified" label (the detail view omits the line), and the ICS export omits `LOCATION`. **Inheritance rule:** a schedule with no own location text and no event-level text inherits the account default only when the deciding account (the post's `PUBLISHER` account, else `posts.account_id`) has `account_type = ORGANIZER_VENUE_EVENT` and `account_type_status = CONFIRMED`; every other case gets no coordinates (the default may still bias a text lookup through `proximityFor`, never become the pin). Same rule on the extraction, re-extract apply and stepped paths.
*   **Planned, Stories 11.20 and 11.21; NOT YET BUILT:** a re-geocode of an active never-attempted pin that finds nothing **clears** the pin. A city check on the selected candidate is added only if Story 11.20 verifies that cause; until then none exists.

---
### AD-15: Event Card Media Primitive

*   **Binds:** Every event-card image/media slot and favorite badge across the shared `event_card_*`
    primitive (`packages/ui/src/features/events/EventCardMediaPrimitives.tsx` — `EventCardMediaSlot`,
    `EventCardFavoriteBadge`, `EventCardDateBox`) and the consumers that adopt it: Story 1.i1b re-points
    `EventCard.tsx`'s existing corner-heart at the shared scale token, 1.i1c replaces its broken-image
    fallback, 1.i1d/1.i1e adopt the primitive into `WeeklyCalendarView`'s compact row and `EventCard`'s
    masonry default state. Introduced by Story 1.i1a (build-only — the primitive ships dark, tested but
    not wired in); the CI-enforced consumer ratchet is Story 1.i1z, which enforces rather than introduces
    this rule. That ratchet's scope is narrowed to the primitive itself plus its two adopting consumers —
    `EventCard.tsx`'s masonry `prominentPoster=false` (default) branch and `WeeklyCalendarView.tsx`'s
    `CalendarCard` `variant='list'` branch. `EventCard.tsx`'s `variant="standard"` and masonry
    `prominentPoster=true` branches, and `CalendarCard`'s `variant='grid'` path, are explicitly excluded:
    Stories 1.i1c/1.i1d deliberately left those branches on their local sizing by user-confirmed scope
    decision, and the 2026-09-11 epic-formation checkpoint accepted that Epic 1.i1's surfaces need not be
    fully cross-surface consistent. The ratchet is fulfilled by citation + comment-marking (the specific
    tests named in Rules 1–2 below carry Story 1.i1z ratchet comments), not by a new duplicate test suite.
*   **Prevents:** Each surface re-deciding image-slot sizing and fallback locally (the exact "every
    surface re-decides" problem Epic 1.i1 exists to fix); the media slot's dimensions depending on the
    image's natural size so a loaded/failed image reflows the card (FIND-023); an icon-to-date-badge
    scale that silently diverges between the large fallback badge and the small corner badge (BUG-023).
*   **Rule:**
    1.  **Slot dimensions come from the surrounding chrome, never the image.** The media slot renders at a
        footprint fixed by its layout — masonry `flex-fill` matches a sibling date box's own height via the
        row's `items-stretch` (`flex-1 h-full min-w-0`); calendar-compact is a fixed `w-16 h-16 shrink-0` —
        so nothing shifts when the image loads or fails.

        **Narrowed to masonry only, 2026-09-21 (Story 1.i1m).** This rule now binds `EventCard.tsx`'s
        masonry `prominentPoster=false` branch alone. The calendar-compact row is no longer bound by it —
        the row's own image element is omitted from the DOM entirely on absence/error (`collapseOnFallback`
        on `EventCardMediaSlot`), a deliberate, user-directed 2026-09-14 reversal of the row's own prior
        convention, distinct from masonry's, which is unchanged. See Rule 2's own amendment note below and
        Story 1.i1m's Dev Notes for the full record.
        - **Enforced by:** `packages/ui/src/features/events/EventCardMediaPrimitives.test.tsx` AC1
          (`flex-fill`/`fixed-square` className-shape assertions) — the primitive's own shape half of the
          proof (Story 1.i1a; ratchet = Story 1.i1z) — plus the two adopting consumers' own tests:
          `EventCard.test.tsx`'s `renders a blank, flex-fill fallback on masonry default (prominentPoster=false, top_row_default)`
          and `WeeklyCalendarView.test.tsx`'s `renders the thumbnail image and its favorite badge when imageUrl is present (AC1)`
          (the with-image case, unchanged by Story 1.i1m).
    2.  **Fallback is reserved-blank, not a placeholder.** A missing/errored image renders zero content in
        the reserved slot — no icon, no filler, no "No image available" text — keeping the exact AC1
        footprint. Only the large favorite badge (rule 3) renders, centered in the slot's place.

        **Narrowed to masonry only, 2026-09-21 (Story 1.i1m).** Masonry's own reserved-space convention
        (`event_card_masonry.thumbnail_default_fallback`) is unchanged. The calendar-compact row no longer
        follows this rule at all: per DESIGN.md `event_card_compact_thumbnail_fallback` ("no area for image
        at all"), the row omits the media-slot element from the DOM entirely when the image is absent or
        errored, rather than rendering it reserved-but-blank — a real, user-directed reversal of the row's
        own prior behavior, not a bug. `EventCardMediaSlot`'s new `collapseOnFallback` prop (default `false`,
        preserving this rule unchanged for every existing consumer) is what the row opts into; masonry's two
        call sites omit it and keep exactly the reserved-blank behavior this rule still describes for them.
        - **Enforced by:** the same test file's AC3 suite (blank-reserved assertions + `onError` switch),
          plus masonry's own reserved-blank tests: `EventCard.test.tsx`'s
          `renders a blank, flex-fill fallback on masonry default (prominentPoster=false, top_row_default)` and
          `renders a blank, correctly-sized fallback on masonry with prominentPoster=true`. The calendar-row
          counterpart tests this rule used to cite — `WeeklyCalendarView.test.tsx`'s
          `renders the reserved-blank fallback with a large centered favorite badge when imageUrl is absent (AC2)`
          and `switches to the reserved-blank fallback when the image onError fires (AC2)` — were **inverted**
          by Story 1.i1m into ratchets for the row's own (opposite) behavior; they no longer enforce this rule
          and are cited instead under Story 1.i1m's own Dev Notes.
    3.  **One shared icon-scale token family, CSS-custom-property driven.** Both badge scales derive their
        icon size from a single exported ratio family via `calc(var(--event-card-badge-font-size,0.75rem) *
        <ratio>)` — the mechanism that works because the date box and badge are DOM *siblings* (plain `em`
        inheritance only flows down a subtree). `large` is calibrated to DESIGN.md's explicit 24px target
        (ratio 2); `default` is a distinct smaller ratio (5/3 → 20px, matching EventCard's current corner
        heart so 1.i1b reads as a proportion fix). No consumer computes pixels; nothing hardcodes a fixed
        pixel `w-*`/`h-*` class on either variant. **Recalibrated by Story 1.i1k:** the token is now
        size-keyed (`EVENT_CARD_BADGE_FONT_SIZE_BY_SIZE`, `EventCardDateBoxSize = 'default' | 'compact'`) —
        `default` → `1.125rem` (masonry's own `month`-line size), `compact` → `0.875rem` (the compact row's
        own `month`-line size) — since `EventCardDateBox` moved from a single-line `text-xs` box to
        DESIGN.md's two-tier stacked month/day chrome and no longer has one flat font-size to key off. The
        flat `EVENT_CARD_BADGE_FONT_SIZE` (`0.75rem`) constant is unchanged and keeps its distinct,
        narrower role as `eventCardBadgeIconSizeStyle`'s own inline `calc()` fallback for the untouched
        standalone/`prominentPoster=true` corner-badge path, which renders outside any slot/date-box root
        and never had a `size` variant.
        - **Enforced by:** the same test file's AC2 suite (ratio values + distinct computed sizes).
    4.  **The favorite badge is always one live control, at a real tap target.** Both scales render as a
        single focusable favorite-toggle `<button>` sharing one accessible name/role — never a decorative
        label, never an extra independent focus stop. The `large` fallback variant keeps a `min-h-11
        min-w-11` (≥44px) tap target per `components.nav.item_hit_area`'s convention and
        EXPERIENCE.md's reachable-control rule.

        **Narrowed to a consumer-level guarantee, 2026-10-06 (Story 1.i1p).** This rule used to be
        enforced *inside* `EventCardMediaSlot` itself (the primitive rendered the control directly).
        Story 1.i1p removed that internal rendering once both real consumers were found to always
        suppress it in favor of composing `EventCardFavoriteBadge` externally — `EventCard.tsx`'s
        masonry-default state and `EventCardCompact.tsx`'s row each already proved this invariant for
        their own composition before this story, and continue to. The rule's substance is unchanged;
        only who is responsible for upholding it moved from the primitive to each consumer.
        - **Enforced by:** `EventCardFavoriteBadge`'s own AC5 suite (`EventCardMediaPrimitives.test.tsx`
          — single accessible name, `min-h-11 min-w-11` tap target, unchanged by Story 1.i1p) plus each
          consumer's own single-control proof: `EventCard.test.tsx`'s
          `renders exactly one focusable favorite-toggle control (outer top-right button suppressed) when onFavoriteToggle is provided`
          and `EventCardCompact.test.tsx`'s `Image-present vs. image-absent favorite-badge placement`
          describe block.

---

### AD-16: Platform-Prefixed Event Slugs & Parallel oEmbed Resolution

*   **Binds:** `events.slug` generation (today `packages/database/schema.ts`'s `generateSlug`
    `$defaultFn`, `randomBytes(6).toString('hex')`), the `events`→`posts` ingestion insert path
    (`packages/domain/src/events/build-event-insert-values.ts`,
    `apps/backend/src/lib/ingestor/process-ingestion-job.ts`), the `eventBySlug` resolver and its
    `Event.instagramEmbed` field resolver (`apps/backend/src/schema/resolvers.ts`), the Instagram
    oEmbed adapter (`apps/backend/src/lib/instagram-oembed/adapter.ts`), and the event-detail route
    components (`apps/web/src/app/[locale]/events/[slug]/page.tsx` and the intercepted
    `@modal/(.)events/[slug]/page.tsx`). Corrects a drift in the PRD's §8.2/§4.1 slug description,
    which claims Nano ID generation — the shipped mechanism has always been
    `randomBytes(6).toString('hex')`; this AD fixes that description as well as extending the scheme.
*   **Prevents:** A second, independently-maintained platform-code mapping — the slug's platform
    segment **must** reuse `packages/domain/src/scraper/platform-registry.ts`'s `getPlatformSlug()`/
    `getPlatformByCode()` (already the single source of truth for `instagram↔ig`, `twitter↔x`,
    consumed today by `apps/web/src/app/[locale]/[platformSlug]/[accountId]/page.tsx`), never a
    locally re-declared platform string. Also prevents: assuming Instagram's `/p/` and `/reel/`
    permalink paths are interchangeable for Meta's oEmbed endpoint (unconfirmed by Meta's own docs —
    see Rule 2); moving the Instagram oEmbed call, its cache, or its credentials out of
    `apps/backend` into `apps/web` (would duplicate `instagramOembedCache` and split credential
    ownership); and gating the event-detail page's primary content render on the oEmbed HTTP round
    trip.
*   **Rule:**
    1.  **Slug shape:** `{platformSlug}_{postType}_{platformPostId}` (e.g. `ig_p_Cx9uWttkSN`,
        `ig_reel_Cx9uWttkSN`), built from `getPlatformSlug()`'s existing output — never a new
        mapping. Parsing splits on the first two `_` occurrences only (`platformSlug` and `postType`
        are both fixed, known vocabularies that never themselves contain `_`); everything after the
        second `_` is the opaque `platformPostId`, which may itself safely contain `_`/`-` since it
        is never split further.
    2.  **Capture the real permalink type, never assume one — parsed at post-scrape time, not
        event-creation time.** `posts` gains two new nullable columns, `platformPostId: text` and
        `platformPostType: text` (e.g. `'p' | 'reel'`), parsed once inside
        `persistScrapedPost()` (`apps/backend/src/lib/posts/persist-scraped-post.ts`) — the same
        function that already calls `parseImageUrlExpiry()` (`@festgrid/domain/scraper`) for AD-12's
        `imageUrlExpiresAt`. A new sibling parser in that same `@festgrid/domain/scraper` module
        derives `platformPostId`/`platformPostType` from `postUrl`/`originalPostUrl` at that call
        site, alongside the existing expiry parse — never re-parsed later, and never deferred to
        event-creation time (`buildEventInsertValues()`, rule 3), which runs on a `posts` row that
        already exists and must only read these columns, not parse them. **Verified 2026-09-15:**
        Meta's oEmbed docs (developers.facebook.com/docs/instagram-platform/oembed/) confirm the
        endpoint supports photo/video/Reel/Feed posts but only show a `/p/` example; independent
        tooling (microlink.io's embed generator, community shortcode-parsing regexes) treats `/p/`,
        `/reel/`, and `/reels/` as distinct, non-interchangeable path prefixes. Given that ambiguity,
         **Amended 2026-11-30 (duplicate post identity):** the identity is also the post's **lookup key**,
         not only a stored value. A partial unique index `posts_platform_post_identity_idx` on
         `(platform, platformPostType, platformPostId) WHERE platform_post_id IS NOT NULL AND
         platform_post_type IS NOT NULL` makes it unique, and one post has several URL forms (host with or
         without `www.`, trailing slash, query string, `/<username>/p/<id>/`). `persistScrapedPost()`
         therefore derives the identity first and treats a post as already existing when **either** the URL
         (`postUrl`, then `originalPostUrl`, tried first, so the result is deterministic when URL and identity
         name two rows) **or** a complete identity matches (for Instagram `p`, `reel` and `reels` count as one
         type, because they share one shortcode space and the two vendors disagree on the type of one reel; the
         exact type is preferred when rows of several types exist): same already-existed branch (media backfill,
         associations, `alreadyExisted: true`, no `PostsSaved`, no second AI job). The insert is
         `ON CONFLICT DO NOTHING` with no target (it must cover both the URL and the partial identity
         constraint) and `RETURNING`; no row back means a concurrent writer won, and the caller resolves to
         that row and takes the already-existed branch, never to an undefined post. **Residual race, accepted:** the
         index includes the type, so two concurrent inserts of one reel under `/p/` and `/reel/` can both
         succeed (closing it needs a migration or an advisory lock; not done). Any new writer of
         `posts` identity columns must do the same or catch the unique violation.
        the real scraped path type is captured and replayed verbatim, never assumed.
    3.  **Slug construction moves out of the DB-level default.** Drizzle's `$defaultFn` has no join
        access to the referenced `posts` row, so it cannot see `platform`/`platformPostId`/
        `platformPostType`. Slug generation moves into `buildEventInsertValues()`
        (`packages/domain/src/events/build-event-insert-values.ts`), which already runs after the
        source post is known and simply reads that post's already-populated `platformPostId`/
        `platformPostType` (rule 2) to construct the slug — it performs no parsing of its own.
    4.  **Fallback is the unchanged legacy generator, not new code.** Any event with no resolvable
        `platformPostId`/`platformPostType` at insert time (no current ingestion path produces this,
        but `events.postId`'s nullable `onDelete: 'set null'` FK and the PRD §8.2 future custom-slug
        feature both mean it's not hypothetical) keeps `randomBytes(6).toString('hex')` unchanged.
        The two formats are unambiguous by shape alone (`^[0-9a-f]{12}$`, no delimiter, vs. the new
        underscore-delimited form) — no format-tagging column or migration flag needed.
    5.  **Fix-going-forward only — no backfill.** Existing events keep their current hex slugs
        permanently, consistent with AD-12 rule 5's precedent; regenerating would break every
        already-shared/bookmarked/indexed event URL.
    6.  **oEmbed resolution stays entirely backend-owned, but becomes DB-free.** A new resolver/query
        in `apps/backend` reconstructs the Instagram permalink directly from the slug's
        `platformPostId`/`platformPostType` (no join to `posts` required), then calls the existing
        `resolveInstagramOEmbed()` adapter and `instagramOembedCache` unchanged. `apps/web` never
        calls Meta directly and never owns oEmbed credentials or caching.
    7.  **Primary content is never gated on the oEmbed call.** **Verified 2026-09-15:** this route
        does not server-fetch its content at all — `page.tsx`'s only server-side
        `graphqlClient.request()` call lives inside `generateMetadata()` (for the tab title/
        description) and its result is discarded, never passed to the page body. The actual content
        is fetched entirely client-side by `EventDetailWrapper.tsx` ("use client") via
        `useGetEventBySlugQuery(graphqlClient, { slug })`, a React Query hook — matching AD-4's
        Server State convention. Given that, splitting the gate means: strip `instagramEmbed` out of
        `getEventBySlug.graphql`, and add a second, independent React Query hook (generated the same
        way as `useGetEventBySlugQuery`) calling the new DB-free oEmbed query (rule 6), both invoked
        in `EventDetailWrapper.tsx` on mount. React Query dispatches independent hooks' network
        requests in parallel automatically — no explicit `Promise.all`/`race` orchestration needed.
        Primary event-detail content renders off `useGetEventBySlugQuery`'s own `isPending`/`data`,
        never waiting on Instagram; `InstagramEmbed.tsx` (Story 3-7d's dedicated component with its
        own loading state machine) renders off the new hook's own independent `isPending`/`data`/
        `error` state for its skeleton. The outer `<Suspense fallback={<RouteLoader />}>` in
        `page.tsx`/the modal route is unrelated to this — it covers the route-shell boundary only
        (project-context.md's Route-Level Suspense Fallback rule), not in-page data fetching, and is
        unchanged by this AD.
*   **Amended 2026-10-01 (AD-30, CC-024 multi-event posts)** — Rules 1 and 6 are read together
    with Rules 8–12 below; Rules 2–5 and 7 are unchanged. Rules 2–7 are themselves **not yet
    built** (`posts.platformPostId`/`platformPostType` do not exist; IDEA-028 owns them), so Rules
    8–12 build on top of that work — the dependency Stories 3.6t/3.6v already record.
    8.  **The slug names the primary post.** For an event with a primary post (`events.post_id`,
        AD-30), the slug is the Rule 1 form built from that post, plus `~{ordinal}` when
        `events.extraction_ordinal > 0` (`ig_p_Ddi9wU6RCRQ`, `ig_p_Ddi9wU6RCRQ~2`). Ordinal 0 keeps
        the unsuffixed form, so every existing slug is unchanged. This invariant is what keeps
        Rule 6's DB-free oEmbed correct: Rule 6 reads only the id/type segments and ignores the
        ordinal.
    9.  **The ordinal separator is `~`, not `-`.** The first draft of this amendment used
        `-{ordinal}`; rejected because Instagram shortcodes are base64url (`A-Za-z0-9-_`, verified
        2026-10-01) and Rule 1 already allows `-` inside `platformPostId`, so `ig_p_X-2` could
        mean post `X`/ordinal 2 *or* post `X-2`/ordinal 0 (roughly 1 in 400 posts end in
        `-<digit>`), and Rule 6 would embed the wrong post with no visible failure. `.` is also
        unusable: `apps/web/src/middleware.ts`'s matcher skips any path containing a dot, so
        locale handling would not run. **Parse:** after splitting `platformSlug`/`postType` on the
        first two `_`, split the remainder at the **last** `~`; no `~` means ordinal 0. A platform
        adapter whose ids can contain `~` must fail loudly at Rule 2's parse step, never silently.
    10. **Re-slug on primary change, alias redirect.** Changing the primary post re-slugs the event
        in the same transaction as the pointer change (AD-30 Rule 2) and inserts the old slug into
        `event_slug_aliases`. Aliases are permanent tombstones: a slug present in the alias table
        is never issued as canonical for any **other** event, and slug generation checks it. The one
        exception is a primary that returns to a former post (R→O→R): the event may re-take its own
        old slug, and that alias row is deleted in the same transaction.
    11. **Resolution order.** `eventBySlug` looks up the canonical slug first (the unchanged hot
        path — no extra query on a hit) and consults `event_slug_aliases` only on a miss, then
        signals a permanent redirect to the canonical slug. Rule 6's oEmbed query must only ever
        be called with a canonical slug (the route redirects before the embed hook mounts).
    12. **Events with no primary post keep their slug.** When the last linked post is deleted
        (AD-30 Rule 8) the slug stays as it was; no re-slug to the legacy hex form, since that
        would orphan every shared URL for no gain.
*   **Considered and rejected:** A 2-part slug (`{platformSlug}_{platformPostId}`) that always
    reconstructs the URL as `instagram.com/p/{id}`, on the assumption that `/p/` resolves reels too.
    Rejected — unverified against Meta's own documentation, and wrong would silently break the
    entire optimization for every reel-sourced event with no visible failure signal until a user
    actually opened one. A single `Promise.all` gating the whole page on both fetches together.
    Rejected — still blocks the faster result on the slower one, only reducing total wait from
    `sum` to `max`, not removing the gate. A literal `Promise.race`. Rejected — discards whichever
    fetch loses, but both results are needed, not just the faster one. React 19 `use()` +
    Suspense-boundary streaming of unawaited promises passed down from a Server Component. Rejected
    on verification — this route's real content isn't server-fetched at all (rule 7), so there is no
    Server Component data-fetch to split this way; adopting it here would introduce an SSR-streaming
    pattern used nowhere else in the app instead of reusing the existing React Query convention
    (AD-4). A direct-from-browser call to Meta's oEmbed endpoint, bypassing `apps/backend` entirely.
    Rejected — duplicates the existing cache and credential ownership, and Meta's Graph API endpoint
    isn't confirmed to accept unauthenticated browser CORS requests.

---

### AD-17: Computed Event/Schedule Field Batching — Extended fieldMap, Not DataLoader

*   **Binds:** `apps/backend/src/schema/resolvers.ts`'s `events` (`getEvents`), `event`, and
    `eventBySlug` resolvers, their `Event.schedules`/`Event.isFavorited`/`Event.favoriteCount`/
    `Event.isAddedToCalendar` and `Schedule.isAddedToCalendar` field resolvers, and
    `packages/graphql-select/optimized-select.ts`'s `buildOptimizedDrizzleSelect` — the shared
    helper all three top-level resolvers already call. Answers BUG-030 and BUG-033 (same defect
    class, two different queries) and settles where BUG-034/BUG-035/FIND-027/FIND-028 land
    relative to the fix (Rule 5).
*   **Prevents:** A second, parallel batching mechanism (DataLoader) growing up alongside the
    existing `fieldMap` `EXISTS`-subquery mechanism for what the schema treats as the same
    category of thing — a computed field — so WHERE-filtering and output-selection diverge in
    how they resolve the identical field; any future computed field being added as a new
    per-row `Event.*`/`Schedule.*` field resolver by default, re-opening this exact class of N+1
    (the standing rule already added to `project-context.md`'s Database & Performance section on
    2026-09-15 already prevents this in principle — this AD supplies the actual mechanism that
    rule pointed at); introducing a request-scoped loader-registry pattern into
    `apps/backend/src/lib/auth/context.ts`/`server.ts`'s `createContext` for a coordination
    problem this codebase doesn't actually have (Rule 4).
*   **Rule:**
    1.  **Scalar/boolean computed fields batch as correlated subqueries in the same flat
        `SELECT` that already fetches the row — reusing, not duplicating, the `fieldMap`
        mechanism.** `isFavorited`, `isAddedToCalendar`, and a new `favoriteCount` entry on
        `Event` (the latter not in today's `fieldMap` at all — `count(*)` has no boolean
        `EXISTS` precedent there, but is the same shape: a correlated subquery, `(SELECT
        count(*) FROM favorites WHERE favorites.event_id = events.id AND
        favorites.deleted_at IS NULL)`) are embedded directly in the `events`/`event`/
        `eventBySlug` resolvers' own `db.select({...})` call, gated on the field actually being
        requested (reusing `info`, the same signal `buildOptimizedDrizzleSelect` and Rule 3
        below already use). `packages/graphql-select/optimized-select.ts` gains an optional
        `virtualFields: Record<string, SQL>` parameter on `buildOptimizedDrizzleSelect` — for
        any requested GraphQL field with no matching physical column, it checks `virtualFields`
        and includes that expression in the returned `select()` object instead. The three
        resolvers pass their existing `fieldMap`'s `isFavorited`/`isAddedToCalendar` entries
        (already-built `exists(...)` Drizzle expressions, today only wired into
        `buildDrizzleWhere` for `WHERE`) plus the new `favoriteCount` entry as this
        `virtualFields` map — the exact expressions, not re-implementations, so `WHERE`
        filtering and output selection can never drift onto two different definitions of
        "favorited." `Event.isFavorited`/`Event.favoriteCount`/`Event.isAddedToCalendar` become
        passthroughs reading the pre-populated parent value; the existing per-row query in each
        stays only as a defensive fallback for a caller that somehow reaches the field resolver
        without the value pre-populated (e.g. a future direct test/mutation payload) — never the
        expected path once this ships.
    2.  **The one-to-many `schedules` relation batches as one additional `IN (...)`-scoped query
        issued inside the same top-level resolver, not a scalar subquery.** A list of objects
        can't be embedded as a single correlated-subquery column without a materially new kind
        of complexity (`json_agg`/`json_build_object` reimplementing GraphQL's own per-field
        selection logic inside SQL) — that would be a second, bespoke mechanism, not a reuse of
        Rule 1's. Instead: immediately after `events`/`event`/`eventBySlug` fetches its parent
        row(s), when `schedules` (or a nested `Schedule` field, per Rule 3) was requested, issue
        one `db.select({...buildOptimizedDrizzleSelect(schedules, info, {path: 'schedules',
        virtualFields: {...}}), })().from(schedules).where(inArray(schedules.eventId, ids))`
        query, group the rows by `eventId` in JS, and attach the result directly onto each
        parent row as `item.schedules` before returning — the same "precompute on the parent row,
        field resolver reads it back" idiom this resolver already uses for `imageUrl`/
        `durableImageUrl`/`isImageStorageOptedIn` (`resolvers.ts`, `Event.durableImageUrl`:
        `(parent) => parent.durableImageUrl || null`). `Event.schedules` becomes: read
        `parent.schedules` if present, else fall back to its current per-row query (same
        defensive-fallback posture as Rule 1). This applies identically whether the top-level
        resolver returns one row (`event`/`eventBySlug`) or a full page (`events`) — an
        `IN (...)` query over a one-element id array costs the same shape of query as over a
        hundred, so no special-casing by resolver arity is needed.
    3.  **`Schedule.isAddedToCalendar` (BUG-033) folds into Rule 2's SAME batched query, not a
        separate mechanism.** The batched `schedules` query's own `virtualFields` map includes
        an `isAddedToCalendar` entry — `exists(db.select(...).from(calendarAdditions).where(and(
        eq(calendarAdditions.userId, userId), eq(calendarAdditions.scheduleId,
        schedules.id), activeOnly(calendarAdditions))))` — gated on `userId` being known, exactly
        mirroring Rule 1's `Event`-level booleans one level down. `Schedule.isAddedToCalendar`
        becomes a passthrough reading `parent.isAddedToCalendar`, fallback-only otherwise. This
        is what makes BUG-033 "the same defect class as BUG-030, on a different query" literally
        true at the fix level too: `eventBySlug`'s single-event call and `events`' full-page call
        both go through Rule 2/3's identical batched-schedules-query code path — there is no
        `eventBySlug`-specific batching logic to write.
    4.  **DataLoader (graphql-yoga's built-in context/dataloader pattern) was considered and
        rejected** for both Rule 1 and Rule 2/3's fields. Every N+1 in scope here originates from
        exactly one top-level resolver per operation (`events`, `event`, or `eventBySlug`) that
        already fetches its own full ID set in a single query before any nested field resolver
        runs — there is no scenario where two independent, uncoordinated parts of one GraphQL
        operation each need the same batch of schedules/favorites rows, which is the coordination
        problem DataLoader's per-tick call-coalescing actually solves. `dataloader` is not a
        dependency anywhere in this codebase today, and no request-scoped loader-registry exists
        in `createContext` (`apps/backend/src/lib/auth/context.ts`, `server.ts`) — adopting it
        here would add a new cross-cutting request-lifecycle pattern (batch-fn wiring, cache-key
        hygiene, per-request instantiation to avoid cross-request cache leaks) to solve a problem
        the resolver's own existing structure already solves for free once the fetch is
        deliberately sequenced (Rule 2). Reusing/extending `fieldMap` also keeps exactly one
        mechanism — "a SQL expression per GraphQL field, gated by `info`" — governing both
        `WHERE`-filtering (existing) and output-selection (this AD), instead of two conceptually
        different batching systems for what the schema treats as one category of field.
    5.  **BUG-034, BUG-035, FIND-027, FIND-028 relative to this mechanism — two stories, not one,
        in the same story sequence:**
        - **Story sequence item A — `Query.events` computed-field batching:** BUG-030 (Rules
          1–2, applied to `events`) + **FIND-027** (gate the existing unconditional `totalCount`
          second query on `info` field-selection, the same technique and the same function
          being touched for BUG-030 — trivial to include, not worth a separate story) +
          **BUG-034** (add the `(eventId)` partial index on `favorites`, matching AD-8 rule 3's
          `idx_favorites_active` precedent/hand-edit workaround) — this is not an optional
          companion, it's a **prerequisite**: Rule 1's `favoriteCount`/`isFavorited` correlated
          subqueries run once per output row inside the SAME query plan, so without a usable
          `eventId`-leading index they'd force a sequential scan of `favorites` once per row
          inside one query execution — arguably worse than today's separate per-row queries,
          not a fix. It ships in the same story as the subquery it makes viable. + **FIND-028**
          (add `staleTime` to the three `getEvents` consumer hooks — `home-content.tsx`,
          `feed-content.tsx`, `favorites-content.tsx` — the same query surface already being
          touched/re-tested for BUG-030, trivial addition).
        - **Story sequence item B — `eventBySlug`/event-detail-page hardening:** BUG-033
          (Rules 2–3, applied to `event`/`eventBySlug` — reuses Story A's batched-schedules-query
          code path, does not reimplement it) + **BUG-035** (the double-fetch dedup — either
          `HydrationBoundary`/`dehydrate` seeding the client cache from `generateMetadata`'s
          server fetch, or narrowing `generateMetadata`'s own query to the 2 scalar fields it
          actually reads). BUG-035's own fix shape is **not decided by this AD** — it's a
          frontend request-dedup/caching-architecture question, orthogonal to this AD's DB-layer
          batching mechanism (a doubled-but-now-cheap fetch is still wasted work; a single
          expensive fetch would still be bad) — left for story-drafting to resolve, same as its
          backlog note already says ("Fix direction (not yet designed)").
        - Story B is sequenced after Story A because Rule 3 reuses Rule 2's mechanism verbatim;
          it is a separate story rather than folded into Story A because it's scoped to a
          different route (event-detail page vs. the three list views) and BUG-035 is a
          materially different fix category (frontend caching, not DB batching) that doesn't
          belong bundled into Story A's DB-layer change set.
        - **Story sequence item B shipped (Story 1.6c, 2026-09-30).** BUG-035's fix used the
          **authenticated `cache()` + `HydrationBoundary`** variant, not the anonymous-only
          alternative: the SSR fetch that seeds the client's `getEventBySlug` cache reads the
          visitor's session server-side (`createSupabaseServerClient()`) and forwards the token
          per-request via `graphqlClient.request()`'s own `headers` argument — never the shared
          singleton's `.setHeader()`, which would race across concurrent requests from different
          users in the same Node process. This was a real, escalated tradeoff (not mechanical):
          an anonymous-only SSR fetch would have hydrated `isFavorited`/`isAddedToCalendar`
          forced `false` for every visitor, including logged-in ones with real favorited/
          calendar-added state, masked for up to the app's 30s default `staleTime`. A future
          route introducing a similar SSR-fetch-plus-client-hydration page (Gate 3 confirmed
          this story's scope is narrow-by-design, not shared infra) should default to this same
          authenticated pattern, not the cheaper anonymous-only one, unless that route's data has
          no per-visitor-authenticated fields at all. See Story 1.6c's own Dev Notes → "Design
          Decision" for the full tradeoff writeup.
*   **Considered and rejected:** Leaving `schedules` as a per-row field resolver while only
    fixing the scalar fields (Rule 1) — rejected because `schedules{...}` is requested on every
    item by the shared `getEvents.graphql` document (per BUG-030's own finding) and is exactly as
    expensive per-row as the scalar fields; fixing three of four fields and leaving the most
    commonly-requested one unbatched would not actually resolve BUG-030. A `json_agg`-based
    single-query approach that inlines the entire `schedules` array (including
    `isAddedToCalendar`) as one JSON column on the parent `SELECT`, avoiding Rule 2's second
    query entirely — considered attractive for reducing query count from 2 to 1, but rejected:
    it requires dynamically building a `json_build_object(...)` expression from `info`'s
    requested `Schedule` sub-fields (reimplementing `buildOptimizedDrizzleSelect`'s own
    field-to-column logic inside a SQL string rather than as typed Drizzle `select()` keys), a
    new and meaningfully more complex code shape with no precedent anywhere in this codebase,
    for a benefit (one fewer query) that doesn't move the needle relative to eliminating the
    O(N) per-row resolver calls, which Rule 2's simpler `IN (...)` query already fully achieves.
*   **Status (2026-09-20):** **Story sequence item A has shipped** (Story **1.3j**,
    `batch-computed-event-fields-and-gate-totalcount-staletime`, status `review`). The `events`
    resolver now passes `isFavorited`/`favoriteCount`/`isAddedToCalendar` as
    `virtualFields` into its items select (gated on `info`), batch-resolves `schedules` as one
    `IN (...)` query, gates the `totalCount` count query on selection, the four `Event` field
    resolvers became passthrough-with-fallback, the `idx_favorites_event_id` partial index
    shipped (migration `0060_square_pretty_boy.sql`, hand-edited per AD-8 rule 3), and the three
    `getEvents` hooks gained `staleTime: 30_000`. Story B (Story **1.6c**) reuses this landed
    `virtualFields`/batched-schedules mechanism verbatim rather than reimplementing it.
*   **Note 2026-10-01 (AD-30, CC-024):** related-events and source-post loading are
    detail-page-only and lazy, and add nothing to `Query.events` per-row cost. (1)
    `Query.relatedEventIds` is a separate index-driven read, and the client follows it with the
    existing `id in [...]` DSL condition through this AD's own `buildOptimizedDrizzleSelect` path,
    so computed fields batch exactly as Rules 1–2 describe. (2) `Event.sourcePosts` is **not** a
    per-row field resolver: it is resolved as one batched `IN (...)` query (Rule 2's idiom) over
    `event_posts JOIN posts`, only when requested, and the shared list documents
    (`apps/web/src/features/events/queries.graphql`) must not request it. (3) The only per-row change to `Query.events` is
    `isFromSubscribedAccount`'s `EXISTS` gaining one index lookup (AD-30 Rule 6, EXPLAIN-gated).

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 11, Stories 11.7 and 11.13; NOT YET BUILT:** The list field-map descriptor's `startCol` / `endCol` point at the generated `schedules.display_start_date` / `display_end_date` with the condition `is_display` (AD-58); `overlaps`, `notEnded`, the three ORDER BY subqueries and `selectDisplaySchedule` keep their shape and read those columns; partial index `schedule_display_date_idx`. `events.highlight` is a plain list column (no per-row resolver). The registration read is a separate uncached query, never part of `Query.events` (AD-55).

---
### AD-18: Filter Apply-Timing Convention

*   **Binds:** Every filter/facet control across list, discovery, and moderation surfaces —
    `packages/ui/src/features/events/FilterHub.tsx`'s discrete facets (types/categories/etc.),
    `SearchBar.tsx`'s free-text search, `apps/web/src/app/[locale]/moderator/tools/filter-panel.tsx`'s
    controls, and any future filter control. Also binds every list/pagination consumer of a
    filter's committed value — introduced by Story 0.i5a alongside the shared
    `useListPaginationController` hook (`packages/ui/src/hooks/useListPaginationController.ts`),
    which is the required mechanism this rule points those consumers at.
*   **Prevents:** A mix of "apply on every change" vs. "apply only after an explicit Apply
    button" behavior across different surfaces (the decorative, non-functional "Apply" button in
    `moderator/tools/filter-panel.tsx` is the concrete example of this drift — its `onChange`
    handlers already fire immediately, contradicting the button's implied semantics); and the
    append-instead-of-reload bug class (BUG-019) caused by a consumer forgetting to reset
    pagination state when a filter's committed value changes.
*   **Rule:**
    1.  **Filters apply immediately on change — there is no user-facing "Apply" action that gates
        when a filter takes effect.** This is confirmed against `EXPERIENCE.md`'s Filter Hub spec
        ("The event grid below will update in real-time with each selection"), and is already the
        unanimous behavior of every discrete control in `FilterHub.tsx` today (`onChange`/`nuqs`
        setters fire immediately, no Apply button exists there) — AD-18 codifies this as the
        binding rule rather than introducing new behavior.
    2.  **Discrete controls (checkboxes, toggles, multi-select facets, single-select dropdowns)
        commit on the same interaction that changes the value.** No intermediate "staged" or
        "pending" value is held back from taking effect.
    3.  **Continuous/free-text controls (search box, date-range text input) debounce internally
        via the existing shared `useDebounce` hook** (`packages/ui/src/hooks/useDebounce.ts`,
        already used by `SearchBar.tsx`) before committing. The debounce delay is the only
        permitted "not instant" gap between user input and a filter taking effect — there is
        never a second required user action to commit a continuous control's value.
    4.  **Any list/pagination consumer of a filter's committed value must own its pagination/
        cursor state via `useListPaginationController`** (Story 0.i5a) rather than hand-rolling a
        `useState` cursor that must be remembered to reset on filter change. This is what
        structurally prevents BUG-019's failure mode from recurring at a new call site.
        - **Enforced by:** `packages/ui/src/hooks/useListPaginationController.test.ts` (Story
          0.i5a) proves the reset-on-filter-change contract in isolation. Every paged list
          (Discovery, Feed, Favorites, the post-events page and the four moderator-tools pages) now
          uses the controller, and `packages/ui/src/__tests__/ad18-list-pagination.ratchet.test.ts`
          (Story 0.i5z, added 2026-11-05) fails if any file under `packages/ui/src` or
          `apps/web/src` declares state named like pagination state (`cursor`, `endCursor`,
          `hasNextPage`, `pageIndex`, `page`, `after`, `skip`, ...) with `useState` or `useReducer`,
          also when kept inside an object, as a `<name>Ref`, or as `useQueryState('page' | 'cursor' |
          'offset' | ...)`, or if one of those eight lists stops calling the controller (read from the
          syntax tree, so commented-out code does not count). It works by name and shape, so it is a
          tripwire and not a proof: it does not see pagination state wrapped in a custom hook or a
          store, nor a name outside its list, and `offset` as *component* state is deliberately
          allowed (`swipe-to-reveal.tsx` keeps a gesture offset in `useState`). It does not try to
          ban local *filter* state (a list's filters are the controller's
          `filterKey`, and "is this a filter?" has no reliable static test); a filter change
          resetting to page 1 is proved by the controller's test and by the `pagination` suite of
          each moderator page (BUG-019's exact case). The moderator pages page with
          `PaginationControls` (`packages/ui/src/core/pagination-controls.tsx`, Story 0.i5c) and
          report `hasNextPage`/`totalCount` through `useReportConnectionPageMeta`
          (`apps/web/src/features/pagination/`), which re-reports on `resetToken` so a cleared
          controller is never left at "no next page" when the new page reports the same numbers.

---

### AD-19: Day-of-Week Weekday-Match — Single Domain Mechanism

*   **Binds:** Any code that must determine which calendar dates a `DayOfWeek`-scoped pattern
    actually lands on — `Schedule.applicableDaysOfWeek?: DayOfWeek[]` (PRD §4.4, BUG-026's
    2026-09-11 amendment) and `EventFilterInput.dayOfWeek` (existing). Today this logic exists at
    `packages/domain/src/events/buildEventsQueryCondition.ts`'s module-local `getDays(fromStr,
    toStr, dow)` (single `DayOfWeek` only, not exported) and, per the `bmad-ux` pass of
    2026-09-16/17, needs a second consumer: `WeeklyCalendarView.tsx`'s new day-of-week occurrence
    expansion (`EXPERIENCE.md` § "Day-of-Week Recurring Schedules").
*   **Prevents:** A third independent reimplementation of weekday-matching logic — BUG-026 already
    found the AI-extraction layer has none and the backend filter has this one; a frontend-only
    version would make three. Also prevents relying on an unenforced string-value coincidence
    between domain's own `DayOfWeek` enum (`packages/domain`, string-valued, `MON = 'MON'` etc.,
    used internally for date math) and the GraphQL-generated `DayOfWeek` enum
    (`@festgrid/shared-types`, what `Schedule.applicableDaysOfWeek`/`EventFilterInput.dayOfWeek`
    actually arrive as client-side per AD-4's End-to-End Type Safety rule) — the two enums'
    values happen to match today, but nothing enforces that they always will.
*   **Rule:**
    1.  **`getDays` is exported and generalized to accept `DayOfWeek[]`,** not just one — used by
        both `buildEventsQueryCondition.ts`'s existing `EventFilterInput.dayOfWeek` path (wrapped
        as a 1-element array) and the new frontend occurrence-expansion. `packages/ui` already
        depends on `@festgrid/domain` (`EventListView.tsx`, `EventDetailView.tsx`,
        `CorrectionForm.tsx` are existing consumers), so this crosses an already-exercised package
        boundary, not a new one.
    2.  **An explicit `Record<GqlDayOfWeek, DomainDayOfWeek>` mapping function is the one sanctioned
        way** to convert a GraphQL-generated `DayOfWeek` value into domain's own `DayOfWeek` before
        calling the shared function — chosen over relying on the two enums' string values happening
        to already match, because a `Record` literal mapping every enum member gets TypeScript's
        exhaustiveness checking for free: a future enum member added to either side without
        updating the map fails the build, not silently drifts at runtime. Mirrors this project's
        existing verify-don't-assume pattern (AD-14, AD-16) rather than introducing a new
        implicit-coincidence one.
    3.  **Domain's own `DayOfWeek` enum stays domain's internal vocabulary,** not replaced by the
        GraphQL-generated one — keeps `packages/domain`'s pure date-math functions decoupled from
        `GraphQL Code Generator`'s output, consistent with domain's existing framework-agnostic,
        no-Node-only-deps posture (`project-context.md`'s Code Organization rules).

---

### AD-20: Temporal Filter (Today / Upcoming) — `!ended`-Only DSL Extension Point

*   **Amended 2026-09-17 (same day as original), user-directed:** the filter's first bucket was
    originally "Happening Now" (`started && !ended`, clock-time-strict on both boundaries) and its
    second was "Upcoming" (`!started`). Renamed/redefined to **Today** (`!ended`, no longer
    requiring `started` — a later-today event that hasn't started yet now qualifies) and
    **Upcoming** (`eventStartDate > todayISO`, a genuinely future day — no longer merely
    "not started yet"), so the two stay a non-overlapping partition. This amendment **shrinks**
    the new-mechanism surface below (Rules 2–4 originally covered both a start-boundary and an
    end-boundary clock-time check; only the end-boundary check survives). AD ID and Binds/Prevents
    below are otherwise unchanged from the original pass; only the Rule is amended.
*   **Amended 2026-10-31 (BUG-096), user-directed (option A of an architect review):** the list's
    *past-event cutoff* — `buildDefaultEventVisibilityConditions`' `scheduleDateRange.overlaps`,
    `Query.events`' `isPastEvent` and `Event.isExpiredForCurrentUser` — no longer uses the UTC date.
    It is the date of the request's one captured `now` in each schedule's own timezone, counted back
    `hidePastEventsAfterDays`, taking the schedule's zone only when `timezoneStatus = RESOLVED` (the
    card's wall-clock rule, `resolveScheduleTimezone`) and UTC otherwise, computed by one SQL
    function, `schedule_past_cutoff_date` (migration 0090, built into SQL by `buildPastCutoffDateSql`).
    That is a separate mechanism from this AD's `notEnded`, which is **unchanged**: Rule 2's `notEnded`
    and Rules 2–3's `todayISO`/`tomorrowISO` still read the UTC date, and the `ended-cases` fixture
    (Rule 4) stays UTC-pinned, so the "Today" toggle can still disagree with a card for a few hours
    around local midnight (tracked as BUG-097). **Prevents** a second, independent definition of the
    cutoff, and `AT TIME ZONE` applied to an unvalidated stored string (an unrecognised zone name
    raises and would fail the whole list; the function falls back to UTC instead).
*   **Binds:** IDEA-019's card-view temporal filter (`EXPERIENCE.md` § "Temporal Filter: Today /
    Upcoming / All"), `EventFilterInput` (`apps/backend/src/schema/events.graphql`),
    `buildEventsQueryCondition.ts` (client-invoked per `home-content.tsx:178-183`), and
    `packages/graphql-select/drizzle-where.ts`'s field/operator dispatch.
*   **Prevents:** Implementing **Today** as a date-only condition on the existing AD-1
    `scheduleDateRange.overlaps` mechanism — verified that mechanism only compares Postgres `date`
    columns (`schedules.eventStartDate`/`eventEndDate`), with no time-of-day component at all,
    which would incorrectly include an event that already fully finished earlier today (badge:
    "Ended"), visibly contradicting that same card's own badge. Also prevents this filter becoming
    a second, independent reimplementation of `ended` semantics that could silently diverge from
    `formatEventStatus`'s (the badge's) existing JS definition on an edge case — missing
    `endTime`, `endDate` defaulting to `startDate`. Also prevents over-building **Upcoming**: since
    it no longer needs any clock-time precision (a pure date comparison), it must **not** get its
    own new SQL mechanism — see Rule 3.
*   **Rule:**
    1.  **`EventFilterInput.temporalFilter: TemporalFilter` enum is `TODAY` | `UPCOMING`**
        (renamed from `HAPPENING_NOW`), absent/null = "All" — matching every other optional
        `FilterHub` facet's convention of "absent means unrestricted."
    2.  **`TODAY` needs one new SQL capability: an `!ended` check.** `buildEventsQueryCondition.ts`
        translates it into an `and` of (a) the **existing, unmodified** `scheduleDateRange.overlaps
        {from: todayISO, to: todayISO}` condition (AD-1, already handles "today falls in this
        schedule's date range" — no new code) and (b) one new `drizzle-where.ts` field/operator
        case testing `!ended`, extending the same fieldMap-descriptor-to-`EXISTS`-subquery pattern
        `scheduleDateRange.overlaps` already uses. Its descriptor combines `eventEndDate ??
        eventStartDate` with `eventEndTime` into a comparable end-timestamp expression, compared
        against a **client-resolved literal ISO instant** (`now.toISOString()`) — **not** a live
        SQL `NOW()` — consistent with every other date/time value in this DSL already being
        resolved once client-side before the query is sent (mirrors `buildDefaultEventVisibility
        Conditions`' identical resolve-once-in-JS-then-embed-as-literal pattern, server-side
        instead of client-side, for Story 2.7's past-events threshold).
    3.  **`UPCOMING` needs no new SQL mechanism at all.** `eventStartDate > todayISO` is fully
        expressible via the **existing, unmodified** `scheduleDateRange.overlaps {from:
        tomorrowISO, to: null}` (the `to: null` open-ended-upper-bound capability Story 2.7 already
        added) — `buildEventsQueryCondition.ts` translates `UPCOMING` straight into this DSL
        condition, no `drizzle-where.ts` change, no clock-time instant needed.
    4.  **The `ended` boundary-case handling in the new SQL expression (Rule 2) must exactly mirror
        `formatEventStatus`'s existing documented rules** (`format-event-date.ts`) — since JS and
        SQL can't literally share code across this boundary, this is enforced via a single shared
        boundary-case fixture (e.g. `packages/domain/src/events/__fixtures__/ended-cases.ts` —
        exact date/time/now inputs and their expected `ended` outcome, covering missing `endTime`
        and `endDate` absent/falling back to `startDate`) that **both** `formatEventStatus`'s unit
        tests and the new SQL condition's integration tests import and assert against — narrower
        than the original pass's fixture scope, since `started` is no longer part of either
        bucket's SQL condition at all.
*   **Deferred, not decided here:** whether this new condition needs its own DB index. The
    existing `schedule_event_date_idx` is a hand-tuned expression index that already needed a
    manual migration edit (`drizzle-kit` cannot generate it — `packages/database/schema.ts`'s own
    documented limitation), and a time-aware condition likely needs something similar, but sizing
    that requires real `EXPLAIN ANALYZE` evidence at the implementation story, not a guess here.

*   **Amendment, CC-261124-vjh (approved 2026-11-27), Epic 11, Stories 11.13 and 11.22; the Story 11.22 parts built 2026-12-01, the display-column part (11.13) NOT YET BUILT:** `!ended` and the temporal filter read the display columns through the AD-17 field map (BUG-096 per-schedule cutoff, migration 0090, untouched). `TemporalFilter` gains `NEXT_7_DAYS` = `overlaps` {today, today + 6} AND `notEnded` (the TODAY pair, no new SQL); `UPCOMING` stays with its meaning (tomorrow onward) for GraphQL, the domain and saved AI filters; the web URL parser maps an old `?temporal=UPCOMING` to the empty value. BUG-097: "today" for TODAY, NEXT_7_DAYS, UPCOMING, `notEnded` and the next-upcoming sort key is the viewer's day (`users.timezone`, else the browser's IANA zone passed by the page, else `Asia/Jakarta`); as built (Story 11.22): `Query.events` takes an optional `timezone` argument (validated IANA; else the stored `users.timezone` read only when the argument is absent, else `Asia/Jakarta`; one shared `resolveViewerTimezone` for server and pages), and `notEnded` receives the viewer's wall-clock `now` (`resolveZonedNowISO`, no offset) so `today` and `now` come from one zone, with no SQL change and no use of `schedule_past_cutoff_date`. Residual: a schedule whose own resolved zone differs from the viewer's is compared on the viewer's clock (backlog child row of BUG-097); NEXT_7_DAYS is pinned out of the AI filter vocabulary (`AI_TEMPORAL_FILTER_VALUES`).
*   **Amendment (2026-12-25), Epic 16; BUILT by Story 16.4 (2026-12-31):** Scout adds "this weekend" and "this month" in its own domain builder, without a new `TemporalFilter` value or new SQL (AD-73 rule 5).

---

### AD-21: Instagram Embed Load Speed — Re-scoped Caching (PWA/iOS UX Excluded)

*   **Binds:** `InstagramEmbed.tsx`'s `embed.js` loading (`loadInstagramEmbedScript`), and a new
    dedicated caching service worker (a separate file/registration from
    `apps/web/public/firebase-messaging-sw.js`). Does not bind PWA installability or iOS install
    UX (see Excluded, below).
*   **Prevents:** Assuming Instagram CDN media loaded *inside* the embed's own iframe can be
    cached by our service worker. **Web-verified 2026-09-17**
    ([github.com/emilisb/ff-iframe-sw-test](https://github.com/emilisb/ff-iframe-sw-test),
    corroborated by MDN/W3C service worker scope semantics): a page's service worker can only
    intercept fetches initiated by that page's own document/clients, never requests made by a
    cross-origin iframe's own internal document — Instagram's iframe fetching its own
    thumbnail/video from Instagram's CDN is invisible to our service worker entirely. This
    invalidates IDEA-020 item (2)'s original premise ("cache Instagram CDN images/reel video") for
    the current oEmbed+iframe approach (item (1)'s already-rejected fully-client-side
    alternative) — a hard platform limitation, not a gap to design around. Also prevents
    registering the new caching service worker at root scope, which would conflict with
    `firebase-messaging-sw.js`'s existing default root-scope registration
    (`push-notifications.ts:66`, no explicit scope passed).
*   **Rule:**
    1.  **Caching scope is narrowed to what's actually cacheable:** `embed.js` itself (fetched by
        *our* page, not the iframe) gets a stale-while-revalidate fetch handler in the new
        dedicated service worker. Instagram's own CDN media inside the iframe is not cached by us
        under any part of this AD — deliberately out of scope, not deferred.
    2.  **`<link rel="preconnect">`/`dns-prefetch` resource hints** to Instagram's CDN origins,
        added to the event-detail route, are the lever for the genuinely uncacheable iframe-internal
        fetch chain's connection-setup latency — no service worker involved, a separate,
        complementary technique.
    3.  **A separate, dedicated service worker** (user-directed — stronger separation of push vs.
        asset-caching concerns, over the lower-friction option of extending the existing FCM
        worker) is registered with an **explicit scope narrower than root**, so it coexists with
        the FCM worker's root-scope registration rather than replacing it. Per this app's
        locale-prefixed routing (AD-6) and since a static file under `apps/web/public/` always
        serves at a fixed root-level URL regardless of Next.js's locale route prefixing, the
        **same** caching-worker script file is registered **twice**, once per locale
        (`scope: '/en/events/'`, `scope: '/id/events/'`) — not duplicated or relocated per locale.
        This covers both the full event-detail page and the intercepted modal route, since AD-16
        already established both update the visible URL to the same `/events/[slug]` path.
    4.  **The existing CSP e2e guard** (`apps/web/e2e/event-details-instagram-csp.spec.ts`,
        `frame-src`/`child-src` allowlisting `instagram.com`) is an unconditional regression
        constraint on any change here — must stay green; this AD does not change where the iframe
        loads from.
*   **Excluded / deferred, explicitly, for a future `bmad-ux` pass:** PWA installability
    (`manifest.json` — none exists today) and iOS-specific install UX (no `beforeinstallprompt` on
    iOS Safari; needs a custom Share-to-Home-Screen banner gated on `navigator.standalone`/
    `display-mode: standalone`). This AD does not decide whether or how the app becomes
    installable — only how `embed.js` gets cached once a service worker exists.

---

### AD-22: Shared Distance Computation for Nearby Badges

*   **Binds:** `EventCard.tsx`'s `distanceKm` prop (`{components.event_card_nearby_badge}`, Story
    1.3b AC16, DESIGN.md's `<8km` threshold), the new `distanceKm` field this AD adds to
    `WeeklyCalendarViewScheduleShape`, and whatever page-level code computes it
    (`home-content.tsx`/`feed-content.tsx`/`favorites-content.tsx`, `CalendarView`).
*   **Prevents:** Treating IDEA-025/026's data-plumbing question as calendar-specific. **Verified
    2026-09-17** that `distanceKm` is not computed anywhere in this codebase today: `EventCard`/
    `EventCardMediaPrimitives` define and consume the prop, but no real caller
    (`home-content.tsx`, `feed-content.tsx`, `EventListView.tsx`) ever populates it — the shipped,
    DESIGN.md/EXPERIENCE.md-documented nearby badge has never actually rendered in production
    regardless of real distance. The only existing distance math anywhere is an inline SQL
    haversine expression in `drizzle-where.ts`'s `withinRadius` filter operator (server-side,
    filtering-only, not reusable client-side, not display-oriented). Also prevents a second,
    independently-computed distance formula or threshold-priority ever diverging from the filter's
    own definition of "N km away" between what a radius filter excludes and what a nearby badge
    claims.
*   **Rule:**
    1.  **Computed status (Ended/Happening Now/etc.) needs no new plumbing and no adaptation.**
        `WeeklyCalendarViewScheduleShape` already carries `eventStartDate`/`eventEndDate`/
        `eventStartTime`/`eventEndTime` — exactly what `formatEventStatus` needs, and
        `WeeklyCalendarView.tsx` already imports from that module for
        `computeCalendarSegmentTillText`. Status is computed relative to real "now," not the
        rendering day-cell, so there is no day-segment ambiguity the way there was for the
        till-text (already solved separately by the `bmad-ux` pass).
    2.  **A new shared pure function** (`packages/domain`, e.g. `computeDistanceKm(viewerCoord,
        targetCoord)`) is the one sanctioned way to compute a display `distanceKm` — mirrors the
        existing SQL haversine's formula/constants (6371 km radius) so client-displayed distance
        and server-side radius-filter distance can never silently disagree about what a given km
        figure means. Consumes the same source-of-truth priority `event_card_nearby_badge`'s own
        threshold rule already established: active filter location if one is selected, else the
        viewer's current location coordinate.
    3.  **`WeeklyCalendarViewScheduleShape` gains `distanceKm?: number`,** computed and passed in
        by the caller exactly like `EventCard` already receives it as a plain prop — neither
        component computes it internally. The implementation story must confirm
        `Schedule.latitude`/`longitude` (`schema.ts:385-386`) are actually exposed via the GraphQL
        queries feeding both surfaces — not verified in this session.
    4.  **Sequencing:** IDEA-026's own first story builds the shared utility and wires **both** the
        new desktop calendar card and `EventCard`'s currently-dead masonry nearby badge in the same
        pass, rather than shipping the calendar card without badges and leaving the pre-existing
        masonry gap open as a separate follow-on.
*   **Explicitly deferred, not decided here:** FIND-026 (whether `max_events_per_day`'s cap of 5
    is still right now that popover overflow shows a materially richer card) is a product/UX call,
    not an architecture question — left open per `EXPERIENCE.md`'s own existing flag on this.
    *(Resolved by a subsequent `bmad-ux` pass — see `EXPERIENCE.md` § "Calendar Overflow: Scalable
    Cap + Infinite-Scroll Popup" and AD-23 below.)*

---

### AD-23: Calendar Overflow Data-Fetching — Fair Per-Day Windowing + Reused `Query.events`

*   **Binds:** `CalendarView.tsx`'s week-level fetch (`useGetEventsForCalendarQuery`, `limit: 1000`),
    the `Query.events` resolver's default ordering (`resolvers.ts:3130-3157`, Story 2.7's
    next-upcoming-date-ASC chain), and the `bmad-ux`-designed Calendar Overflow dialog
    (`EXPERIENCE.md` § "Calendar Overflow: Scalable Cap + Infinite-Scroll Popup", resolving
    FIND-026).
*   **Prevents:**
    1.  **A latent, pre-existing correctness bug found this session:** the flat `ORDER BY
        next-upcoming-date ASC LIMIT 1000` week-level fetch can let one early, popular day in the
        visible week consume most or all of the 1000-row budget, silently starving a later day in
        the *same* week down to zero or artificially few events — with no signal to the client
        that truncation happened at all. This is worse than the redesigned capped-day case (which
        at least shows "+N more"), predates the FIND-026 redesign entirely, and is independent of
        it.
    2.  **A second, parallel query surface for the overflow dialog's own pagination** — AD-2's
        existing mandate ("every event collection is retrieved through the primary event query
        endpoint") already covers a single day's paginated overflow; it is just another
        collection, not a new one.
*   **Rule:**
    1.  **The week-level fetch's ordering is replaced with a SQL window function partitioned per
        day** (`ROW_NUMBER() OVER (PARTITION BY event_start_date ORDER BY event_start_time ASC
        NULLS LAST, id ASC) <= N`), guaranteeing every day in the visible week gets its own fair
        slice of the fetch budget instead of one global date-ordered cut. `N` is the same
        real-dimension-derived per-day cap the `bmad-ux` pass already decided (`EXPERIENCE.md`),
        not a second, independently-chosen number.
    2.  **Multi-day segments and collapsed day-of-week runs are excluded from this
        windowed/partitioned set** and fetched unconditionally alongside it — the same exempt-set
        principle `EXPERIENCE.md` already established for rendering extends to the fetch itself;
        neither is ever subject to the per-day window's own row-number cutoff.
    3.  **The overflow dialog's own "load more for this day" pagination reuses `Query.events`
        unchanged** — no new GraphQL field or query. It is called with a DSL condition narrowed to
        that one specific date (`scheduleDateRange overlaps {date, date}`) plus `offset`/`limit`
        picking up where the week-level windowed fetch's per-day `N` left off. **Correctness
        precondition, caught by this pass's own reviewer gate:** the resolver's existing top-level
        `ORDER BY` (`resolvers.ts:3130-3157`) only has a stable secondary sort *inside* the
        subqueries that compute each event's coalesced next-upcoming date — once a DSL condition
        narrows to one exact date, every matching row's computed date is identical, and nothing at
        the outer query guarantees a stable tie-break. Offset-based pagination across two separate
        calls (the windowed week-fetch's first page, then this dialog's own continuation) is only
        correct if both share the *identical* fully-specified ordering. The windowed fetch (Rule 1)
        and this reused endpoint must therefore apply the same explicit secondary sort —
        `event_start_time ASC NULLS LAST, id ASC` — at the resolver's outer `ORDER BY` whenever the
        active DSL condition resolves to a single exact date, not only inside the date-selecting
        subquery.
*   **Sequencing (user-confirmed):** the window-function fairness fix ships in the same story as
    the overflow dialog's pagination, since both touch the same calendar data-fetch surface —
    but is tracked as its own backlog `BUG` row too, not folded silently into FIND-026's own item,
    since it is a real, independently-discovered pre-existing defect, not a byproduct of this
    redesign.

---

### AD-24: Shared Event-Card Status/Nearby Badge Primitives

*   **Binds:** The event/schedule status badge and the nearby-distance badge across the shared
    `event_card_*` primitive (`packages/ui/src/features/events/EventCardMediaPrimitives.tsx` —
    `EventCardStatusBadge`, `EventCardNearbyBadge`) and the consumers that adopt it: Story 1.i1i
    (this story) migrates `EventCard.tsx`'s masonry branch off its own inline computation/JSX onto
    the two shared components; future consumers are Story 1.i1f's `EventCardCalendarGridItem` and
    Story 1.i1j's compact row (both build-then-adopt later, matching this epic's own precedent).
    The badge_row insertion point between `EventCardStatusBadge` and `EventCardNearbyBadge` is
    reserved for Story 1.3k's not-yet-built `EventCardRepeatBadge` (`EXPERIENCE.md`'s "Day-of-Week
    Recurring Schedules" ordering: status → repeat → nearby). This is a new AD, not an amendment to
    AD-15 — AD-15's own Binds list is scoped to the media slot/favorite badge/date box, a different
    concern from status/nearby badge content.
*   **Prevents:**
    1.  **The status/nearby badge markup becoming a third independent inline duplicate**
        (`EventCard.tsx`'s shipped masonry branch, Story 1.i1f's not-yet-implemented
        `EventCardCalendarGridItem`, and Story 1.i1j's compact row) — the exact drift pattern
        (BUG-023/FIND-023) that already motivated this epic's own `EventCardMediaPrimitives`
        extraction (Story 1.i1a, AD-15).
    2.  **A second, independently-chosen nearby-distance threshold.** `<8km` is the one sanctioned
        gate (DESIGN.md's corrected value, replacing the shipped `<=5km` bug); no consumer may
        hardcode or re-derive its own threshold — `EventCardNearbyBadge` self-gates on it.
    3.  **A combined "badge row" primitive swallowing the insertion point** Story 1.3k needs —
        `EventCardStatusBadge` and `EventCardNearbyBadge` are two independently composable
        components, not a merged wrapper; the consumer (`EventCard.tsx`) keeps owning the badge-row
        `<div>` and renders each as a sibling child.
*   **Rule:**
    1.  **One neutral style, one named exception.** `EventCardStatusBadge` renders all 8
        `formatEventStatus` states with the neutral `bg-muted text-muted-foreground` base style,
        except the `happeningNow` state, which renders `bg-emerald-600 text-white` instead — the
        one sanctioned per-state override, not a general per-state styling mechanism. The
        `happeningNow` discriminant is surfaced from `formatEventStatus`'s existing internal
        `started && endDayDiff > 0` computation, never re-derived independently at the call site.
        - **Enforced by:** `EventCardMediaPrimitives.test.tsx`'s `EventCardStatusBadge` coverage
          (all 8-state neutral rendering; `happeningNow` emerald override) and
          `format-event-date.test.ts`'s `isHappeningNow` branch assertions (Story 1.i1i).
    2.  **`<8km` is the one sanctioned nearby-badge gate.** `EventCardNearbyBadge` self-gates,
        returning `null` unless `distanceKm != null && distanceKm < 8` — callers no longer
        precompute a `showNearbyBadge` boolean locally. The threshold is the primitive's own
        default, not a value each consumer re-derives; the only sanctioned override is a
        forwarded caller-level value (`EventCardNearbyBadge`'s `thresholdKm`, defaulting to `8`,
        fed by `EventCardProps.nearbyBadgeThreshold` — Story 1.i1f already shipped that prop and
        its tests), which still leaves the comparison itself owned by the primitive.
        - **Enforced by:** `EventCardMediaPrimitives.test.tsx`'s boundary assertions
          (`distanceKm=7.99` renders, `8` and above omit, `null`/`undefined` omit) and
          `EventCard.test.tsx`'s rewritten masonry boundary test (Story 1.i1i).
    3.  **Both badges stay independently composable, never a combined row.** Each primitive is
        importable and renders on its own; the consumer's badge-row wrapper owns ordering and
        spacing, preserving the slot Story 1.3k's `EventCardRepeatBadge` will later occupy between
        them without modifying either.
        - **Enforced by:** `EventCardMediaPrimitives.tsx`'s file structure itself (two exported
          components, no combined-row export) plus `EventCard.tsx`'s masonry JSX rendering them as
          separate sibling children of its existing badge-row `<div>` (Story 1.i1i).
    4.  **Neither badge is independently focusable or interactive.** No `aria-label`, no tooltip, no
        independent focus stop — both remain non-interactive supplementary metadata inside
        `EventCard`'s single existing focusable card region, per `EXPERIENCE.md`'s Accessibility
        Floor (that floor's focus/aria requirements are reserved for the future repeat badge only).
        - **Enforced by:** `EventCardMediaPrimitives.test.tsx`'s a11y assertions (no `aria-label`,
          no independent tab stop) for both components (Story 1.i1i).

---

### AD-25: Post-Account Association Table Shape

*   **Binds:** The new `post_account_associations` table (`packages/database/schema.ts`) and its
    two writers/readers — Story 3.15's CAP-3 ingestion write path (`persistScrapedPost` and its
    lossless migration over existing `posts` rows) and Story 3.18's CAP-6 union-of-associations
    feed filter (`Query.events`/`getEvents`). Resolves SPEC-post-coauthor-attribution's own Open
    Questions item, which explicitly deferred the table's uniqueness DDL to architecture/epic
    decomposition.
*   **Prevents:**
    1.  A `UNIQUE(post_id, account_id)` constraint — the naive dedupe-by-pair shape — which would
        make it structurally impossible for one account to hold both a `PUBLISHER` and a
        `SCRAPING_SOURCE` row on the same post, even though the spec explicitly requires that case
        ("may equal the publisher").
    2.  Two different accounts both being written as `PUBLISHER` (or both as `SCRAPING_SOURCE`) on
        one post — a defect a bare 3-column unique constraint is silent on, since it keys on
        `account_id` too and so allows unlimited distinct-account rows per role.
    3.  A second, independently-drifting representation of scrape provenance (`vendor` + `runId`)
        growing up alongside the `scraperActorRunId` FK `posts` already uses for the same fact.
    4.  Story 3.18's filter join reopening the exact per-row-cost defect AD-17 already fixed
        elsewhere (BUG-030/BUG-034's sequential-scan class) by shipping against a table with no
        index serving the join's actual predicate column.
*   **Rule:**
    1.  **Base idempotency constraint:** `UNIQUE(post_id, account_id, role)` — one row per
        (post, account, role) triple. This is what makes CAP-3's re-ingestion idempotency (the
        spec's own Constraints section, and epics.md's Story 3.15 AC) hold: re-processing a post
        can never append a duplicate role row, and the same account legitimately gets two rows
        (`PUBLISHER` + `SCRAPING_SOURCE`) when it holds both roles on one post.
    2.  **Per-post cardinality, two partial unique indexes** — the base constraint alone doesn't
        cover this, since it keys on `account_id` too:
        - `UNIQUE(post_id) WHERE role IN ('PUBLISHER', 'PUBLISHER_UNKNOWN')` — exactly one
          publisher-or-unknown row per post.
        - ~~`UNIQUE(post_id) WHERE role = 'SCRAPING_SOURCE'` — exactly one scraping-source row per
          post.~~ **Amended 2026-11-26 (owner decision, migration 0105):** this index is dropped.
          A post has one `SCRAPING_SOURCE` row **per account whose scrape returned it**; the base
          `UNIQUE(post_id, account_id, role)` of Rule 1 still makes a repeat by the same account a
          no-op. Evidence: when a second account's scrape returned an already stored post, nothing
          linked the post to that account (the index made `persistPostAccountAssociations` swallow
          the insert), so its scrape cursor (`get-scrape-cursor.ts`) never advanced and its
          subscribers never saw the post: 214 of 3,797 delivered post-and-account pairs in
          November 2026. The owner accepts that the second account's followers now see these posts
          and are notified. The one-publisher index above is unchanged. Readers must therefore
          never assume one `SCRAPING_SOURCE` row per post (an `EXISTS` or `IN` subquery, or a
          per-post `Set`, is safe; a join that multiplies rows is not).
        Direct precedent already in this schema: `schedules.oneMainPerEventIdx`
        (`idx_schedules_one_main_per_event`, `UNIQUE(event_id) WHERE is_main_schedule = true`) is
        the identical "exactly one X per parent" shape. The same build-time gotcha applies and must
        carry into the migration: drizzle-kit 0.21.4's `index()`/`uniqueIndex()` builder drops the
        `WHERE` predicate from generated migration SQL (same gap as that schedules precedent and
        AD-8 rule 3's `idx_favorites_active`) — the builder call documents intent for
        drizzle-orm's runtime/type layer only; the actual partial-unique DDL must be hand-added to
        the generated migration file, not trusted to `drizzle-kit generate`.
    3.  **Provenance is a nullable FK, not a denormalized copy:** `scraperActorRunId: uuid
        references scraper_actor_runs.id` — the same column/pattern `posts.scraperActorRunId`
        already uses, including reusing `persistScrapedPost`'s existing graceful FK-violation
        fallback (insert with `scraperActorRunId: null` on a `23503`) for the association insert.
        `vendor`/`runId` are read via one join to `scraper_actor_runs` (itself unique on
        `vendor, runId`) rather than duplicated inline — one source of truth for "which scrape run
        produced this."
    4.  **CAP-6 filter index:** `INDEX(account_id, post_id)`, leading column `account_id` — matches
        the filter's actual predicate (`WHERE account_id = ANY(subscribedAccountIds)` /
        an `IN`-join), satisfying AD-17's per-row-cost discipline for Story 3.18's join. No
        standalone `post_id`-only index is added: the base unique constraint's own index already
        leads on `post_id` and serves "all associations for a post" (moderation/analytics) lookups.
    5.  **No soft-delete.** The table is exempt from AD-8, on the same grounds AD-8 already exempts
        `posts` itself and the append-only-log tables (`scraperBatchRuns`,
        `scraperProviderHealth`): rows are only ever inserted, idempotently, via Rules 1–2 above —
        never updated or deleted after the fact.
    6.  **Cascade convention:** `postId` FK is `onDelete: 'cascade'` (matches
        `schedules`/`favorites`/`calendarAdditions` → `events`'s convention for child rows with no
        independent meaning without their parent). `accountId` FK carries no `onDelete` override,
        mirroring `posts.accountId`/`subscriptions.accountId` exactly — `socialMediaAccountProfiles`
        rows are never deleted in this codebase, so no cascade path is needed.
    7.  **Scope note 2026-10-01:** this AD remains the sole owner of the table's DDL. The role
        vocabulary and meaning, the "organizer-authored" predicate, and event-level union
        filtering are owned by **AD-31**, which inherits this AD unchanged. Story 3.15's
        `blocked` status in `sprint-status.yaml` predates this AD's resolution and is stale.

---

### AD-26: Visual-Fidelity Audit Tool — Reference + Rule-Based, Isolated-Render-First

*   **Binds:** A new workspace package, `packages/visual-audit`, and any future story whose
    acceptance criteria depend on matching a design-reference prototype (the 7
    `design-artifacts/UX-festgrid-run-1/prototypes/**/*.html` + `imports/**/*.png` pairs today,
    and any added later) or a described-but-unprototyped visual invariant (e.g. AD-27's masonry
    column behavior, which has no HTML/PNG reference at all). Triggered by this session's own
    visual-fidelity audit of the event-card/calendar family, which had to improvise its method ad
    hoc (isolated Playwright screenshots + manual `getBoundingClientRect` measurement) for lack of
    reusable tooling, and which found a real production bug (`EventCardDateBox`'s day slot
    overflowing on word/time content, e.g. "Tomorrow") that no existing test caught because no
    prototype ever depicted that content variant.
*   **Prevents:**
    1.  **Ad-hoc, session-specific verification methods** that aren't reusable and leave no
        artifact behind — the exact gap this session hit.
    2.  **Content-variant blind spots.** A prototype/PNG is one frozen snapshot; a component's real
        content space (e.g. a formatted date that can render as a number, "Today", "Tomorrow", or
        a time string) is usually larger than what any one screenshot shows. A check that only
        compares against the one depicted state can pass while a real, undepicted state overflows
        in production.
    3.  **False confidence from either signal alone.** Pixel-diff alone is noisy (font
        rendering/anti-aliasing) and can't explain *why* two renders differ; computed-style
        assertions alone can miss whatever no one thought to assert. Neither is sufficient by
        itself.
    4.  **A tool that only works when a golden HTML/PNG reference exists** — several real defects
        (e.g. AD-27's masonry grid behavior) are only ever specified in prose, never prototyped.
*   **Rule:**
    1.  **Two audit modes, one check engine.** *Reference-based*: live render is compared against
        a validated prototype HTML/PNG pair. *Rule-based*: an invariant with no golden reference
        (e.g. "masonry columns share one width; cards within a column vary height independently")
        is hand-encoded directly as an expected structural value. Both modes resolve to the same
        underlying computed-style/DOM assertions — the only difference is where the expected value
        comes from.
    1a. **Render scope is per-manifest-entry, not fixed to "one instance."** Most entries mount a
        single component instance (isolated-render, Rule 4) — that's what Rule 5's sibling-dimension
        auto-clustering groups elements *within*. A manifest entry may instead declare a
        **multi-instance** render (e.g. AD-27's masonry check mounts several cards to assert
        cross-card column behavior) when the invariant is inherently about more than one instance.
        Rule 5's auto-clustering then groups across whatever the manifest actually rendered — never
        silently assumed to be single- or multi-instance by the engine itself.
    2.  **Compare mechanism is a hybrid, computed-style first.** Primary signal: DOM introspection
        — bounding rects and computed CSS properties compared against resolved DESIGN.md/Tailwind
        token values (precise, explainable). Secondary/confirmatory signal: pixel screenshot diff
        against the source PNG, for whatever the assertions don't yet cover.
    3.  **A manifest declares what's checked, not inline per-story code.** Each covered
        component/variant/viewport gets one manifest entry (e.g.
        `packages/visual-audit/manifests/event-card-masonry.ts`) naming its prototype/PNG pair (if
        reference-based), its fixture props, and its rule set. A story's AC cites the manifest
        entry by name; `bmad-dev-story` runs it like any other test, and the story isn't `done`
        until it passes. This keeps a running, queryable catalog of what actually has a visual AC
        versus what doesn't (today: 7 reference-based pairs, `IDEA-046`/`IDEA-048`'s remaining
        gaps, and AD-27's rule-based masonry check).
    4.  **Isolated-component-render is the default mode.** The manifest mounts the component
        directly with fixture props — no live server, no DB, no auth. Live-route mode is a
        documented fallback only for defects that are genuinely route/data-dependent. Directly
        motivated by this session's own audit stalling against `my-calendar` (auth-gated) and
        missing near-term/multi-day/durable-image seed data in `packages/database/seed.ts` — a
        tool that always needs a live route+DB inherits that same fragility.
    5.  **Four checkable rule classes, each with its own tolerance shape:**
        - **Cross-render fidelity** (reference-based only): live vs. prototype computed-style and
          pixel diff, at the manifest's declared viewport(s).
        - **Sibling-dimension consistency**: elements are auto-clustered into rows/columns by
          bounding-box coordinate overlap, scoped to whatever the manifest entry actually rendered
          (Rule 1a) — a single card instance for most entries, or multiple instances when the
          invariant is inherently cross-instance (e.g. AD-27's masonry columns). Clustered siblings
          expected to share a dimension are checked at a **near-zero absolute tolerance, default
          ≤2px** (they're supposed to be identical, not merely similar).
        - **Intra-box ratio consistency**: named element pairs (e.g. month-text:day-text size)
          checked against an expected ratio — sourced from an explicit DESIGN.md token when the
          relationship is a deliberate design rule, otherwise derived once from the validated
          prototype's own rendered ratio — at a **relative tolerance, default ±8–10%** (proportional
          by nature, unlike sibling-dimension equality). Both tolerances are overridable per rule
          in the manifest, not hardcoded in the engine.
        - **Overflow/clipping, including *potential* overflow for undepicted content.** The
          content-variant catalog for a text/content slot is derived via **static analysis of its
          formatting function's branches** (e.g. `format-event-date.ts`'s `dayDiff` branches for
          `EventCardDateBox`'s day slot), not hand-authored fixtures. Each enumerated variant is
          rendered and checked for `scrollWidth > clientWidth` / a bounding rect exceeding its
          ancestor's. Accepted gap: this enumerates branch *shapes*, not arbitrary translated
          *string content* — i18n string-length variance is a known blind spot this rule accepts,
          not one it solves.
        - **Enforced by:** `packages/visual-audit/manifests/event-card-date-box-overflow.ts`
          (`event-card-date-box:overflow-word-time-content:175x160`) — the real
          `EventCardDateBox` day slot checked against every `formatShortEventDateTimeParts`
          branch, including the `content-variants.ts` ternary-enumeration fix (Story 1.i1n AC6)
          that makes the `hasTime` time-string sub-variant enumerable at all.
    6.  **Color fidelity**: resolve the expected color from its DESIGN.md/Tailwind token (exact
        computed-value match, e.g. `bg-slate-800`'s resolved RGB/OKLCH) as the primary check;
        perceptual pixel diff against the source PNG is the fallback for anything not yet
        tokenized.

### AD-27: Masonry Grid — JS Shortest-Column Placement, Not CSS Grid

*   **Binds:** `GridContainer`'s (`packages/ui/src/core/grid-container.tsx`) `variant="masonry"`
    consumer path (`EventListView.tsx`'s Discovery/masonry surface). Surfaced while scoping AD-26:
    the component is named "masonry" but is implemented as plain CSS Grid (`grid-cols-N`, default
    `grid-auto-rows`) — a layout with no prototype/PNG reference of its own (only ever described in
    prose/expectation, exactly the gap AD-26's rule-based audit mode exists to check).
*   **Prevents:**
    1.  **CSS Grid's row-locking behavior masquerading as masonry.** In CSS Grid, every row's
        height is set by its tallest cell across *all* columns — a short card in column 1 can never
        let column 2 flow independently past it. This is a card-*grid*, not Pinterest-style
        masonry, regardless of the prop's name.
    2.  **Adopting native CSS masonry before it's viable.** Web-verified 2026-09-22: CSS Grid Lanes
        (`grid-template-rows: masonry`) ships only in Safari 26; Chrome/Firefox remain behind
        experimental flags with non-interoperable edge-case behavior
        ([caniuse](https://caniuse.com/mdn-css_properties_grid-template-rows_masonry),
        [stefanjudis.com](https://www.stefanjudis.com/blog/how-to-use-and-feature-detect-css-grid-masonry-layout/)).
        Not production-viable; do not bind to it.
    3.  **A silent reading-order regression.** CSS multi-column (`columns-N`) achieves independent
        column flow in pure CSS, but reorders content column-major (top-to-bottom, then wraps to
        the next column) instead of today's row-major left-to-right — a real, user-visible behavior
        change that must not be adopted as a shortcut.
*   **Rule:**
    1.  **JS shortest-column placement** (the standard Pinterest/`react-masonry-css` algorithm):
        measure each card's rendered height, then place each next item into whichever column is
        currently shortest. Achieves true independent per-column height while keeping the visual
        placement order close to today's left-to-right reading order (unlike CSS multi-column).
    2.  **Client-side measurement implies a hydration/layout-shift strategy** — the initial
        server-rendered pass has no measured heights yet. Deferred to the implementing story: pick
        an explicit strategy (e.g. an estimated-height first pass reflowed post-hydration, or a
        skeleton state held until measurement completes) rather than leaving it implicit.
    3.  **Verified by AD-26's rule-based audit mode**, not a bespoke one-off test: the manifest
        entry for `GridContainer`'s masonry variant encodes "columns share one width; cards within
        a column vary height independently; placement order approximates left-to-right" as its
        rule set.
    4.  **Measured-phase (Phase 2) layout invariants** (CC-030, 2026-10-06): items placed with
        `position: absolute` + `translateY` must (a) use a **definite two-line `grid-column`**
        (`N / N+1`) — a bare `grid-column: N` leaves the end line `auto`, which for an absolutely
        positioned grid child resolves to the container's padding edge and stretches the item
        across the full width; and (b) get their vertical gap from the container's **computed
        `row-gap`** added to each Y offset — absolutely positioned items ignore the grid's
        `row-gap`. Neither is observable in jsdom or in a server-rendered (`renderToStaticMarkup`)
        audit, so both are verified by a **client-mounted** manifest (`client-bundle` render) using
        the `sibling-dimension` and `sibling-gap` rules.
*   **Deferred:** the specific library-vs-hand-rolled-hook choice for the shortest-column algorithm
    itself, and the exact hydration/layout-shift strategy (Rule 2) — left to the implementing
    story's own research, not decided here.

---

### AD-28: Face-Blurred Thumbnails — Consent-Independent, Expiry-Gated

*   **Binds:** New `posts.durableThumbnailUrl` column (distinct from and independent of AD-12's
    `posts.durableImageUrl`); `geminiExtractionResponseSchema` (build-gemini-request.ts) and
    `extractedEventSchema` (extracted-event.schema.ts) — gain `hasFaceImage`/`faceImageCount`,
    same pattern Story 3.6l used for `minScheduleCount`; the AI Processor Lambda's
    post-extraction step (new face-api.js detection + sharp blur/resize stage);
    `event_card_masonry`'s `prominentPoster` trigger (EVENT-CARD-DESIGN.md).
*   **Prevents:** AWS Rekognition as the detector (per-image fee, rejected for zero marginal AWS
    cost); merging multiple thumbnails into one batched Rekognition call (buffering layer foreign
    to the per-post SQS pipeline, risks silently dropping faces past Rekognition's per-call cap);
    gating this feature on `isImageStorageOptedIn` (Rule 6); running detection/blur/storage for
    events that will never need the durable copy (Rule 2); conflating `durableThumbnailUrl` with
    `durableImageUrl` — they are separate fields with separate consent rules and must never merge
    into one gate or one column.
*   **Rule:**
    1.  **Pre-filter:** the Gemini extraction schema gains `hasFaceImage: boolean` and
        `faceImageCount: number`. Near-zero marginal cost — rides the extraction call that
        already fetches the image bytes. Used to skip face-detection when `hasFaceImage === false`,
        and captured into `extraction_audit_logs` (AD-29) for evaluation — never written to
        `posts`/`EventInfo`, never GraphQL-exposed. `faceImageCount` is advisory/logging-only —
        general vision-language models are unreliable at precise counting in dense scenes and this
        is never trusted for a hard cutoff. **Amended 2026-10-04 (CC-028, Rule 10):** this
        pre-filter applies only while blur-before-AI is off. When it is on, our own detection has
        already run on every image before the call, so `hasFaceImage` is no longer a gate; it is
        still requested and logged, but it describes an already-blurred image and must not be read
        as a false-negative signal (IDEA-051).
    2.  **Relevance gate:** before running detection, compare the event's latest schedule end
        (max of `schedules[].eventEndDate`/`eventEndTime` across all extracted schedules, from
        this same Gemini response) against `posts.imageUrlExpiresAt` (AD-12 Rule 3, already
        parsed and stored at scrape time). If the event ends at or before the original image URL
        itself expires, skip detection, blur, thumbnail generation, and storage entirely — the
        hotlinked original stays valid for the event's entire relevant display window. Distinct
        from `Event.isExpiredForCurrentUser`/`computePastEventThreshold` (a runtime, grace-period
        visibility check) — this is a one-time build-time relevance check. **Amended 2026-10-04
        (CC-028, Rule 10):** with blur-before-AI on, detection runs before extraction, when no
        dates exist yet, so this gate cannot skip detection; it still skips the thumbnail's
        resize, upload and storage.
    3.  **Detection:** for images passing both gates, run `@vladmandic/face-api` (TensorFlow.js,
        pure npm, no native binaries; **backend amended 2026-10-03: the WASM backend,
        `tfjs-backend-wasm`** — the package's default Node entry `require`s the native
        `@tensorflow/tfjs-node`, so the backend is chosen explicitly. The `.wasm` files are
        platform-independent, not a compiled Node addon, and ship in the Lambda bundle like the
        model weights; see Story 0.46) with the SSD MobileNetV1 detector — chosen over the Tiny
        Face Detector for better small/angled-face accuracy — directly against the image's
        *original* fetched bytes, never a pre-resized copy. The detector's own `inputSize`
        parameter (default 512) already downsamples internally for its forward pass and returns
        boxes in the coordinate space of whatever image it was given; pre-resizing ourselves would
        only risk shrinking small/distant faces below a recoverable resolution and would force an
        extra coordinate-remapping step before Rule 4's blur, for no compute or accuracy benefit.
        **Amended 2026-11-23 (prod `Runtime.OutOfMemory`):** detection now runs on a copy whose longest edge
        is capped at 1024 px (`FACE_DETECTION_MAX_EDGE`, never enlarged), with the boxes mapped back to the
        original; blur is still applied at original resolution (Rule 4). SSD MobileNetV1 resizes any input to a fixed
        512 px network input. Measured locally (2026-11-23, synthetic 12 MP images): ~0.9 GB RSS plateau without
        the cap vs ~0.35 GB with it; this is a measurement, not a proven cause of the prod OOM (`face-blur-mem` logs pending).
        Runs in the same AI Processor Lambda that already holds the fetched image bytes — no
        second fetch.
    4.  **Processing order (correctness-critical):** detect faces and apply the Gaussian blur at
        the image's *original* fetched resolution/coordinates first; only *then* resize/crop to
        the final thumbnail. Cropping before blurring risks a face partially outside the eventual
        square being detected against the wrong coordinate space.
    5.  **Thumbnail spec:** `sharp.resize(480, 480, { fit: 'cover', withoutEnlargement: true })`,
        JPEG quality 80, square-cropped. Sized for 2x-retina sharpness through phones, tablets,
        and common laptops (~1366-1440px); deliberate, accepted softness on desktop/ultrawide
        viewports (masonry's `image_prominent` slot can render up to ~400-550px CSS-wide there),
        on the reasoning that desktop viewing distance is typically greater, making that softness
        acceptable — and this is a privacy-motivated blurred thumbnail, not a pixel-fidelity
        showcase. Well under typical Instagram source resolution (commonly 1080px), so this is a
        real bandwidth/storage reduction, not an upscale.
    6.  **Consent-independent by design:** `durableThumbnailUrl` is populated **regardless of
        `isImageStorageOptedIn`** — a deliberate, explicit divergence from AD-12 Rule 7's consent
        gate, not an oversight. Rule 7 exists to prevent an unconsented *persistent copy* of a
        scraped account's original content, for copyright/ToS-exposure reasons; this AD persists
        a blurred derivative for an independent reason (bystander privacy), and Rule 2 above
        narrows the resulting footprint by skipping storage for short-lived events.
        `durableImageUrl` (AD-12) keeps its exact existing meaning and behavior — full
        resolution, unblurred, opted-in-only — completely untouched by this AD.
    7.  **`prominentPoster` trigger widens:** from `durableImageUrl != null` to
        `durableImageUrl != null || durableThumbnailUrl != null` — non-opted-in accounts now
        also qualify for the prominent square card treatment, using the blurred thumbnail.
        Render preference when both exist: `durableImageUrl` (opted-in, sharp) wins; otherwise
        `durableThumbnailUrl` (blurred); otherwise today's default non-prominent state
        (e.g. for an event Rule 2 skipped). This measurably dilutes PRD §3.16's framing of the
        prominent card as a binary "felt incentive to opt in" — opt-in is now "sharp prominent"
        vs. "blurred prominent," not "prominent" vs. "nothing." PRD wording updated accordingly
        (Section 3.16). **Served-URL clarification, 2026-10-03 (decided with the user):** this
        governs the card's render preference only. In `resolveServedImageUrl`, the still-valid
        original is served unchanged, unblurred, exactly as today; `durableThumbnailUrl` fills the
        gap only once the original expires (a non-opted-in account gets the blurred thumbnail
        instead of nothing). Consistent with Rule 2, which already assumes the hotlinked original
        is acceptable for the event's whole display window. Delivered by Story 3.6n2.
    8.  **Accepted accuracy trade-off:** face-api.js has materially lower recall than Rekognition
        on small/angled/occluded/low-light faces — the profile of real event crowd photos — so
        some faces may go unblurred. Chosen deliberately to avoid a per-image AWS fee.
    9.  **Media caching — versioned URLs, HTTP cache only (amends AD-12 Rule 2; added via
        `bmad-correct-course` follow-up, 2026-10-01):** every re-hosted media object
        (`durableThumbnailUrl` and `durableImageUrl` alike) is stored under a *content-versioned*
        key, `posts/{postId}/thumb-{hash8}.jpg` / `posts/{postId}/full-{hash8}.{ext}`
        (`hash8` = first 8 hex chars of the SHA-256 of the stored bytes), replacing today's fixed
        `posts/{postId}` key. A changed or re-blurred image therefore always gets a new URL, so
        `immutable` caching is safe. The CloudFront response-headers policy sends
        `Cache-Control: public, max-age=604800, immutable` (7 days, down from 1 year): the 7-day
        value is the ceiling on how long a deleted or replaced object can linger on a device that
        never refreshes its event data. **Deletion semantics:** deleting an image sets the DB
        column to null and removes the S3 object (plus a CloudFront invalidation of its key);
        clients stop requesting it as soon as their event data refreshes — no client-side eviction
        is attempted. **No Cache API / service-worker image cache** (considered, rejected: the
        HTTP cache already gives cache-first behavior for immutable versioned URLs, a service
        worker would only add offline viewing — not a current requirement — plus CORS/opaque-
        response handling and custom expiry code, and Safari caps script-writable storage at 7
        days for non-installed sites, negating a 7-day SW ceiling there). Revisit only if offline
        image viewing becomes a requirement.
    10. **Blur-before-AI — configurable (added 2026-10-04, CC-028; amends Rules 1-2 for the
        mode-on case).** Google's Gemini API terms let it use content submitted through *unpaid*
        keys, including images, to improve its products (with possible human review); paid keys
        are not used that way. Extraction keys include subscribers' own keys whose billing tier is
        not verified, so by default the vendor must not receive an unblurred face. A backend env
        var `BLUR_FACES_BEFORE_AI` (boolean, **default on**; only an explicit `false` or `0` turns
        it off, set explicitly per stage in the AI Lambda's IaC) decides whether the blur of Rules
        3-4 runs **before** the extraction call. When on: (a) every image sent to Gemini — the
        cover and each carousel slide, up to `MAX_CAROUSEL_IMAGES` — is detected and blurred at
        original resolution first, one image at a time (peak memory stays that of one image), and
        the *blurred* bytes are what go into the request; (b) **owner opt-in exception:** when the
        post's owner — the account with role `PUBLISHER` on the post (`posts.accountId`, AD-31),
        never a co-author — has `isImageStorageOptedIn = true` (any `imageStorageOptInSource`), the
        original is sent unchanged and no pre-AI blur runs; a post whose publisher is unverified
        (`PUBLISHER_UNKNOWN`) is not opted in; (c) **fail closed:** if detection or blur fails,
        times out, or the remaining-time budget (`FACE_BLUR_MIN_REMAINING_TIME_MS`) is too low for
        an image, that image is not sent — a failed slide is dropped and a failed cover sends the
        caption text only (the existing text-only extraction path) — the original is never the
        fallback; (d) the one detection pass is reused: the blurred cover bytes are what Rule 5
        resizes into `durableThumbnailUrl`, so detection never runs twice for one image. When off,
        or for an opted-in owner, the request is exactly what it was before this Rule. The opt-in
        flag's meaning widens accordingly (PRD §4.5). A queued blur stage ahead of the AI queue was
        considered and deferred (IDEA-057); eyes-only redaction was considered and deferred
        (IDEA-058) — it is a much weaker de-identification and its extraction benefit is unmeasured.
*   **Considered and rejected:** AWS Rekognition `DetectFaces` per-image (higher accuracy, ongoing
    per-image fee); batching multiple thumbnails into one Rekognition call (foreign buffering
    stage, risks a face silently escaping detection past the API's per-call face-count cap).

---

### AD-29: Extraction Quality Audit Log — Separate Table, Ground Truth Where Available

*   **Binds:** New `extraction_audit_logs` table (`packages/database/schema.ts`);
    `process-ai-job.ts`'s post-extraction step (writes one row per extraction attempt);
    Story 3.6l's `minScheduleCount`/`expectedScheduleNames` (retrofit) and Story 3.6m's
    `hasFaceImage`/`faceImageCount` (new).
*   **Prevents:** Polluting `posts`/`events`'s business-facing schema with internal
    model-self-report telemetry no product surface consumes; joining this table into any
    hot-path resolver (`Query.events`/`Query.eventBySlug`, AD-17) — it is write-once/read-rarely,
    for offline evaluation tooling only, never a GraphQL-exposed field; a self-reported value
    being read as verified when its ground-truth counterpart is silently absent from the row.
*   **Rule:**
    1.  **New table, not new columns:** one row per extraction attempt (`postId` FK), holding
        every Gemini self-reported extraction-quality signal — so this class of data has one
        growing home instead of accumulating as ad hoc columns on `posts`/`events` each time a
        new self-reported field is added.
    2.  **Ground truth captured alongside self-report, wherever available:**
        `actualScheduleCount` (the real persisted `schedules.length`; **amended 2026-10-03:
        recorded as the extraction-time count, `event.schedules.length` of the accepted Gemini
        payload, written synchronously in the AI Processor, because persistence happens
        asynchronously per event in the ingestor — it can differ from the persisted count after an
        idempotent skip or a later merge**) sits beside
        `minScheduleCount`; `actualFaceDetectionCount` (face-api.js's real detected count) sits
        beside `faceImageCount`. A self-reported value with no ground-truth counterpart in the
        same row is only useful for manual spot review, not automated accuracy scoring.
    3.  **Skips are recorded, not silently absent:** `faceDetectionSkippedReason`
        (`'no_face_reported' | 'event_relevance_gate' | null`) records why
        `actualFaceDetectionCount` is null, so a null is never misread as "detection ran and
        found zero faces."
    4.  **Known blind spot, recorded not hidden:** rows where `hasFaceImage = false` never get a
        ground-truth comparison, since Story 3.6n's face-api.js pipeline never runs on them by
        design (AD-28 Rule 1). This table cannot measure the pre-filter's false-negative rate on
        its own — only its behavior when it already said yes. Closing that gap would need
        periodically sampling `hasFaceImage = false` rows through face-api.js anyway, spending
        some of the compute the pre-filter exists to save — left as an explicit future decision,
        not built here.
    5.  **Never joined into a hot path:** no resolver serving any client-facing field ever reads
        this table. Offline/admin evaluation tooling only.
    6.  **Multi-event posts, 2026-10-01 (AD-30):** still one row per extraction attempt, which now
        also records `minEventCount` and `actualEventCount`. The shape of per-event completeness
        data (per-event `minScheduleCount`/`expectedScheduleNames` vs. persisted counts) is left to
        Stories 3.6s/3.6p — a story-level call, not an invariant.
    7.  **Blur-before-AI, 2026-10-04 (AD-28 Rule 10, CC-028):** the row also records which image
        the AI saw, as `aiImageInput` (`'blurred' | 'original_owner_opted_in' |
        'original_mode_off' | 'text_only_fail_closed' | 'no_image_sent'`; the last, added by the
        2026-10-04 readiness sweep, covers a request that carried no image at all, whether the post
        has none or its fetch failed, so it is never mislabelled as an original or a fail-closed
        drop). With the mode on, detection precedes the
        call, so `actualFaceDetectionCount` is known at insert (no backfill); it is the **sum of
        face counts across every image sent**, the only value comparable with the model's
        all-slides `faceImageCount`. No new
        `faceDetectionSkippedReason` is needed: an opted-in owner's pipeline is identical to the
        mode-off pipeline.
*   **Considered and rejected:** adding these fields directly as columns on `posts`/`events` —
    rejected once the audit requirement was raised, since no product surface consumes them and
    there would be no natural home for the ground-truth comparison columns this table exists to
    hold.

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 12, Story 12.8; NOT YET BUILT:** The audit log never stores a registration phone number: phone values are recorded only as masked descriptors or counts; the phone column of `registration_options` is the only place a number lives (AD-56).

---


### AD-30: Event↔Post Is Many-to-Many — `events.post_id` Stays the Primary Pointer

*   **Binds:** `packages/database/schema.ts` (`events`, new `event_posts`, `event_slug_aliases`,
    `posts` columns); the extraction contract (`build-gemini-request.ts`, `process-ai-job.ts`);
    ingestion (`process-ingestion-job.ts`, `build-event-insert-values.ts`); the matching, enrichment
    and merge paths (Stories 3.6v/3.6w); `Query.events`'s account filter and `isFromSubscribedAccount`
    (`resolvers.ts`); the new `Query.relatedEventIds`. Delivered by Stories 3.6r–3.6z (CC-024,
    BUG-051 "Multi-event posts merged into one event", BUG-052 "No cross-post duplicate
    detection"). Reads `schedules.applicable_days_of_week` (BUG-026, already shipped by Story 1.3k).
*   **Prevents:** A second representation of "which post is primary" (an `is_primary` column that can
    disagree with `events.post_id`); any hot-path resolver reading `event_posts` for a field that
    `events.post_id` already answers; re-extraction creating duplicate events; enrichment or merge
    silently deleting a user's calendar entries; two units each inventing their own grouping
    vocabulary, ordinal numbering, or "organizer-authored" test.
*   **Rule:**
    1.  **Tables and columns.**
        ```mermaid
        erDiagram
          events }o--o| posts : "post_id = PRIMARY post"
          events ||--o{ event_posts : "linked posts"
          posts  ||--o{ event_posts : "linked events"
          events ||--o{ event_slug_aliases : "old slugs"
          events ||--o{ schedules : has
          events }o--o| events : "merged_into_event_id"
        ```
        - `event_posts(event_id FK cascade, post_id FK cascade, extraction_ordinal smallint null,
          created_at)`; PK `(event_id, post_id)`; index `(post_id, event_id)`; **full** unique
          `(post_id, extraction_ordinal)` (Postgres treats NULLs as distinct, so manual links with a
          null ordinal never collide and no partial predicate is needed).
        - `events.post_id` is **kept** as the primary-post pointer; its `unique()` is dropped. There
          is no `is_primary` column — "primary = `events.post_id`, and a matching `event_posts` row
          exists" is the single source of truth.
        - `events.extraction_ordinal smallint null` (the event's index within its **primary** post's
          extraction; existing rows backfill to 0), `events.detail_level` (`stub | full`, default
          `full`), `events.merged_into_event_id uuid null` (self-FK, `on delete set null`),
          `events.notified_at timestamptz null` (Rule 10). New unique index
          `events(post_id, extraction_ordinal)`, **unconditional on `deleted_at`** — a soft-deleted
          event is not recreated by re-extraction. A hand-written
          `CHECK (post_id IS NULL OR extraction_ordinal IS NOT NULL)` closes the NULL-ordinal hole
          (NULLs are distinct in a unique index, so a null ordinal would bypass idempotency).
        - `posts.grouping_reason` and `posts.extracted_event_count` (nullable post-level facts that
          product UI reads, so they do not live only in AD-29's audit table; `groupingRationale` is
          never persisted).
        - `event_slug_aliases(slug unique, event_id FK cascade)`.
        - `pg_trgm` plus a trigram GIN index on `events.event_name` (partial, `deleted_at IS NULL`),
          for write-path matching only — never in a hot-path query.
        - `grouping_reason`, `detail_level` are closed sets declared once in `packages/domain` and
          persisted as `pgEnum` (repo precedent: `scheduleTimezoneStatusEnum`).
        - **Migration:** one migration creates the tables, backfills an `event_posts` row (ordinal 0)
          for every event with a `post_id`, then drops the old unique and creates the new one. The
          trigram index, `CREATE EXTENSION IF NOT EXISTS pg_trgm` (default schema, so local native
          Postgres and Supabase behave alike) and the partial predicates are **hand-written** in the
          SQL (as is the `CHECK` above): drizzle-kit 0.21 drops `WHERE` predicates (AD-8 rule 3), and
          operator classes are reported to be ignored too (drizzle-orm#2935 — not re-verified against
          0.21.x, so hand-write regardless). `pg_trgm` 1.6 is available on the local PG 18.4.
    2.  **Drift guard — one write helper.** A single backend module owns every write to
        `events.post_id`: it sets the pointer, upserts the matching `event_posts` row (and its
        ordinal), re-slugs and records the alias (AD-16 Rules 10–11) in **one transaction**. Nothing
        else writes `events.post_id`. A consistency check asserts every non-null `events.post_id` has
        its `event_posts` row with an equal ordinal. (A deferrable composite FK would enforce this
        in the DB, but Drizzle cannot express deferrable FKs.) **Enforced by** a source-scan test in
        the AD-14 citation-ratchet style: it fails if any file other than the helper's module writes
        `postId` in an `events` insert or update.
    3.  **Ingestion idempotency.** Ingestion first looks up `event_posts(post_id, extraction_ordinal)`;
        a hit means "this item is already represented" and the item is skipped or enriched. Creation
        then relies on both unique indexes inside one transaction. A unique violation on either
        `events(post_id, extraction_ordinal)`, `event_posts(post_id, extraction_ordinal)` or the
        `event_posts` PK means "already represented": it is an idempotent **skip**, never a
        failure, so a queue redelivery cannot loop to the dead-letter queue. The per-link ordinal is what keeps a re-run idempotent **after** a
        roundup stub was promoted to another primary post — otherwise the roundup's ordinal slot is
        free again, the stub is re-created, and its slug collides with the promoted event's alias.
    4.  **Hot path unchanged.** `Query.events`, `Query.eventBySlug` and `Report.event` keep
        `events LEFT JOIN posts ON events.post_id = posts.id` — same join count, no `event_posts`
        read. **Acceptance:** `EXPLAIN` plans for `Query.events` and `Query.eventBySlug` before/after
        on representative seed data show identical join count and no new Seq Scan.
        `event_post_id_idx` is dropped only if `EXPLAIN` shows the planner does not need it beside
        the new unique index.
    5.  **Extraction contract.** One Gemini call per post (AD-13, quota unchanged). The payload gains
        `events[]`, each with its own `schedules[]`, `expectedScheduleNames`, `organizerHandle`
        (captured **at extraction time**: Story 3.4o — planned, not yet built — nulls a
        `CURATOR_GUIDE` post's caption after extraction, so matching can never re-read it) and per-schedule
        `applicableDaysOfWeek`; and post-level `groupingReason` (`single-event | program-lineup |
        dependent-stages | separate-events | roundup`), `groupingRationale`, `skippedItems`,
        `minEventCount`. `hasFaceImage`/`faceImageCount` stay at the payload root (post-level).
        **Amended 2026-10-25 (owner-directed, Story 0.54):** `groupingReason` is **required in the
        model-facing response schema** (`build-gemini-request.ts`) and the prompt says to always
        include it, using the neutral `single-event` when `isEvent` is false; the consumer-side AJV
        schema stays nullable, and `processAiJob` logs `groupingReason: null` for a non-event post.
        Reason: the live CC-024 regression saw the model omit it in 4 of 9 runs on the roundup post
        when it was optional, and the roundup handling depends on it. Measured trade-off: with it
        required, the same roundup post returned 39 events (over the soft cap of 10) in 4 of 9 runs
        versus 0 of 9 when optional; the code-level truncation (`process-ai-job.ts` 5.6) still
        enforces the cap, so the cost is wasted tokens, tracked as FIND-102.
        Per-post cap on events (default 10, configurable); timezone inference, private-contact and
        performer-leakage guards (3.6a/3.6i/3.6j) run **per event**; the children's-data filter
        (3.6k) stays post-level.
        **Amended 2026-11-09 (AD-46):** "one Gemini call per post" and the per-post cap of events hold for the
        one-request path only. A post selected by AD-46's continue rules is extracted in steps; the per-call cap
        (about 25) and AD-51's request bound replace the per-post cap there.
        **Grouping rules, in order:** (1) any strong signal — own registration/ticket/fee/sign-up,
        own organizer handle, different venue — ⇒ separate events; (2) two or more weak signals —
        standalone headliner/title, dates more than ~7 days apart, different category ⇒ separate;
        (3) items within ~7 days under one title and venue ⇒ one event; (4) dependent stages ⇒ one
        event, and registration windows are schedules; (5) otherwise one event. **Roundup:** an event
        per item only with a readable date **and** location (items missing either go to
        `skippedItems`), capped per post. `[ASSUMPTION]` the proposal also mentions "reduced
        confidence when location missing"; that is kept only for non-roundup separate events, since
        a roundup item with no location is skipped outright.
    6.  **Account-feed matching is any-linked-post.** The account filter and
        `isFromSubscribedAccount` match an event when **any** post in `event_posts` belongs to a
        subscribed account (via `posts.accountId`; via the association table once Story 3.15 lands —
        see AD-31 Rule 4, which owns the shared helper and the union semantics). Both become
        `EXISTS (event_posts → posts → …)` descriptors in the `fieldMap` mechanism (AD-17); the
        account filter today is a join on the primary post (`socialMediaAccountProfileId:
        posts.accountId`) and stops being one. **EXPLAIN gate:** the plans for the account-filtered
        `Query.events` and for a selection including `isFromSubscribedAccount` show no new Seq Scan
        and no regression beyond the single added index lookup.
    7.  **Matching (BUG-052), write-path only.** After extraction and before insert, per extracted
        event: candidates by overlapping schedule dates (±2 days) plus trigram name similarity; score
        on same organizer account (the item's `organizerHandle`, or the candidate's organizer),
        shared registration/ticket link, date+name similarity, venue/coordinates. High ⇒ auto-link;
        mid ⇒ moderation queue; low ⇒ new event. Thresholds are tuned in Story 3.6v (values: see the 2026-10-12 amendment below).
        **Mid-confidence interim:** the item is ingested as its own **new event** (so its
        `(post, ordinal)` slot is taken and a re-run skips it, Rule 3) and a suggested-match record
        is queued; approving it *is* a merge (Rule 9), rejecting it is a recorded dismissal. **Amended
        2026-11-01 (AD-45):** an owner-released AI reviewer may also accept a queued mid pair, under AD-45's
        floor and caps; the AI reviewer alone never rejects (**amended 2026-11-07, FIND-120:** the apply bridge
        can record a reject, see AD-45 Rule 3; **FIND-121, 2026-11-07:** the attended decision loop offers a
        moderator that reject). There is
        no separate "pending" event state. An event absorbs **at most one item per post**: when two
        items of one post match the same event, the better-scoring one links and the other is
        treated as a lower band. The suggested-match record's shape: see the 2026-10-12 amendment below.
        Matching is best-effort: a concurrent-ingestion duplicate it misses is resolved by moderator
        merge (Rule 9), no distributed lock is designed.
        **Primary-post rule, evaluated in order:** (1) organizer-authored (AD-31 Rule 3) beats
        roundup/aggregator/curator; (2) the post whose extraction has more schedules with a complete
        date and location `[ASSUMPTION]`; (3) earlier post; (4) lower post id (deterministic final
        tie-break). `CURATOR_GUIDE` accounts (Story 3.4n) mark an event `stub` and rank last.
        **Amended 2026-10-12 (Story 3.6v as built, verified against code; diagram:
        `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`).** The tuning and record
        shape deferred above are now fixed in code; changing any value below is a spine amendment,
        not a code-only edit.
        *   **Entry point.** `findMatchingEvent()` (`apps/backend/src/lib/events/match-event-to-existing.ts`),
            called by `processIngestionJob` (`apps/backend/src/lib/ingestor/process-ingestion-job.ts`)
            between `buildEventInsertValues()` and the insert, only after the `(post, ordinal)`
            idempotency lookup missed and the source post row exists. Returns the single
            best-scoring candidate (any tier) or `null`; no usable schedule start date on the new
            item ⇒ `null` (plain insert).
        *   **Candidate query.** Excludes soft-deleted and merged events and any event already
            linked (`event_posts`) to the new item's own post — this is what enforces "at most one
            item per post" and stops a multi-event post's sibling ordinals re-merging. A schedule
            start date within ±2 days (`DATE_WINDOW_DAYS`) of any new schedule; trigram name filter
            `event_name % name` **and** an explicit `similarity(…) > 0.3` (`NAME_SIMILARITY_FLOOR`,
            so the floor never depends on the mutable `pg_trgm.similarity_threshold` GUC); `LIMIT 20`
            (`CANDIDATE_LIMIT`) applies to joined event×schedule rows, ordered by name similarity
            descending so truncation drops only the weakest.
        *   **Scoring (pure, `packages/domain/src/events/match-scoring.ts`).** `computeMatchScore` =
            organizer 0.40 + shared link 0.20 + mean(name similarity, date proximity `1 − minDayDiff/2`,
            clamped) × 0.25 + venue 0.15 (`MATCH_SCORE_WEIGHTS`). `MATCH_SCORE_THRESHOLDS`: high ≥ 0.75,
            mid ≥ 0.45, else low (`classifyMatchTier`). Helpers: `hasSharedEventLink` (normalized URL),
            `hasVenueMatch` (same location string or coordinates within 150 m),
            `minScheduleDayDifference`. The organizer signal is true when the new item's posting
            account, or the account resolved from its `organizerHandle`, matches the candidate
            through any linked post (`buildEventAccountMatchCondition`, AD-31 Rule 4);
            For roundup- or curator-sourced items **both** `organizerHandle` and the posting
            account are passed as `undefined` (BUG-058), so an aggregator can earn the organizer
            weight only through an organizer the caption explicitly tags. The extraction prompt
            returns `organizerHandle` only for an explicitly tagged or named organizer and never
            defaults it to the posting account (IDEA-068).
        *   **Tier outcomes.** High: `enrichAndPromoteEvent` enriches the candidate in place and
            promotes the new post per the primary-post ordering above; no new `events` row, no
            moderator step. Mid: the item is inserted as its own event and one
            `event_match_candidates` row is queued (`ON CONFLICT (event_id, candidate_event_id) DO
            NOTHING`). Low or `null`: plain new event; the mid event is
            ingested like any other, so it notifies at creation unless it is a stub (Rule 10), before
            a moderator has reviewed the suggestion.
        *   **Suggested-match record.** `event_match_candidates` (`packages/database/schema.ts`):
            `event_id` (the new mid event), `candidate_event_id` (the existing event), `score`,
            `post_id`, `status` (`suggested_event_match_status`: pending | accepted | rejected),
            `resolved_at`, `resolved_by_moderator_id`; unique on `(event_id, candidate_event_id)`,
            indexed on `candidate_event_id` and `status`. `Mutation.resolveSuggestedEventMatch`
            ACCEPT runs `mergeEvents()` (Rule 9) with the existing candidate as winner and the new
            event as loser (Story 11.35 exception: a dated new event wins against a month-only stub
            candidate, see the AD-30 amendment CC-261223-j4n item 4), which also flips the suggestion to `accepted` and writes an
            `event_merges` journal row; REJECT only records `rejected`. `undoEventMerge` restores
            both events and returns the suggestion to `pending`.
        **Amended 2026-10-18 (BUG-063, GembiRun Loka 2026).** One event was posted three ways: a
        registration-deadline post (schedule 21 Oct) and a race-day post (8 Nov) created two events
        that never matched, because the candidate query only looked ±2 days around the new
        schedule. The registration link, name, venue and account were identical. Rule 5 already
        says "registration windows are schedules", so a deadline post and a race-day post of one
        event are *expected* to sit weeks apart. Two changes, both in `findMatchingEvent`:
        *   **Second admission path.** A candidate is also admitted when it shares a normalized
            event link (`normalizeEventLinkUrl`, mirrored in SQL) with the new item **and** has a
            schedule within ±90 days (`SHARED_LINK_DATE_WINDOW_DAYS`). The name floor (`similarity >
            0.3`), the soft-delete/merge exclusion, the same-post exclusion and `LIMIT 20` still
            apply. The SQL reads `events.links` raw and accepts both a jsonb array and a jsonb
            *string* holding the array: the column is written JSON-stringified through
            drizzle/postgres.js, so production rows (all 229 with links, checked 2026-10-18) are
            jsonb strings that only drizzle's read path unwraps.
        *   **Tier cap.** A candidate with no schedule inside ±2 days (`DATE_WINDOW_DAYS`) is capped
            at `mid` (`capTierWhenOutsideDateWindow`, `packages/domain`). It is never auto-linked:
            the same link and name can belong to another edition of the event, so a moderator
            decides. Candidates are ranked by tier first, then score, so a date-distant candidate
            cannot displace an in-window `high` one. In-window behavior is unchanged.
        Weights and thresholds are unchanged. A pair already in the database is merged by a
        moderator accepting the queued suggestion, or by `merge-events-by-slug.ts` (a dry run by
        default) when no suggestion exists; both run `mergeEvents()` (Rule 9) and are undoable.
        **Amended 2026-10-25 (mid-to-high promotion; diagram updated).** The moderators could not
        keep up with the mid queue (218 pending on 2026-10-24 against about 152 auto-links since
        2026-10-05): the score tops out near 0.65 (organizer 0.40 + date/name 0.25) whenever the
        venue (0.15) or the shared link (0.20) is missing, usually because one side has no
        `location`, so same-account, same-day, same-name pairs waited for a human. Weights,
        thresholds, the candidate query and the Rule 9 merge are unchanged. One pure function,
        `decideMatchTier` (`packages/domain/src/events/match-scoring.ts`), now owns the tier
        decision for ingestion and the backlog drain: it scores, **promotes a `mid` to `high`**, then
        applies `capTierWhenOutsideDateWindow`. The promotion requires **all** of:
        *   **Shared start date** (amended 2026-10-28). `minDayDiff ≤ MID_PROMOTION_MAX_DAY_DIFF`
            (0): the nearest schedules of the two events fall on the same date. The candidate
            window (±2 days) still decides which events are scored, but a pair 1 to 2 days apart
            is more often the next instance of a recurring event (a weekly show, a numbered league
            night, consecutive pop-up days) than a repost, and an auto-link is not undoable and
            prunes the schedule the new post omits, so it stays `mid` for a moderator. Found by
            the read-only prod evaluation on 2026-10-28 (22 of 66 pairs). A candidate admitted
            only by the shared-link path (BUG-063) is never promoted; its cap stays.
        *   **Same name.** `normalizeEventNameForMatch` (lowercase; bracketed groups, year tokens
            and punctuation removed) equal, **or** trigram similarity ≥ 0.85
            (`MID_PROMOTION_NAME_SIMILARITY`), **and on both paths the digit tokens must be
            identical in the same order**, read with bracketed text kept (years dropped). That keeps
            a daily series ("… Sale" vs "… Sale - Day 12"), "Part 1"/"Part 2" and a race category
            ("… Series (10K)" vs "… Series"; "(5K)" vs "(10K)") apart, which the bracket-stripping
            normalizer alone would merge. Found 2026-10-25 by running the rule read-only on prod.
            **Bracketed qualifiers must not contradict** (added 2026-10-27): when both names carry
            bracketed text and neither set contains the other ("(Morning)" vs "(Evening)", "(Men)"
            vs "(Women)", "(Jakarta)" vs "(Bandung)"), the pair is not promoted, whatever the
            similarity. A qualifier on one side only ("(SOLD OUT)", "(GEF)") or one the other side
            repeats stays noise.
        *   **No venue conflict.** `hasVenueConflict`: a side with no venue never conflicts; equal or
            containing venue texts, one place spelled two ways (`venueTextsSamePlace`, amended
            2026-10-30, IDEA-110: position words such as "ground floor"/"lantai 3" and abbreviations
            are ignored, then equal place tokens, or at least three tokens inside a longer text),
            or coordinates within 5 km (`VENUE_COMPATIBLE_METERS`), are compatible; both venues
            known and clearly different (a touring event) blocks. Only schedule pairs inside the
            window are compared.
        *   **Same account or shared link.** `organizerMatch || sharedLink`. Under the unchanged
            weights a `mid` is unreachable without one of the two, so this is implied today; it is
            explicit so a later weight change cannot silently drop it.
        `MatchResult` now carries the pre-promotion `scoredTier`, `promotedByRule` and the signals.
        **Observability.** `processIngestionJob` writes one JSON line `event_dedup_decision` per
        match decision (tier, score, promotion flag, signals, candidate and new event ids; no
        names or account ids) after the transaction commits; `docs/infrastructure/7-event-dedup.md`
        holds the CloudWatch Logs Insights query for the auto-linked vs queued rate. **Backlog.**
        `apps/backend/src/drain-event-match-backlog.ts` re-evaluates every pending suggestion with
        the same function and accepts the qualifying ones through `mergeEvents()` (existing event
        wins, journaled, undoable); dry run by default, `--evaluate-only` needs only SELECT.
        **Risk accepted:** precision is unmeasured (only 4 moderator decisions existed, all
        accepts), so the first `--apply` follows a moderator spot-check of the dry-run output.
        Out of scope and still open: LLM adjudication of the mid band, auto-expiring suggestions
        for past events, moderator UI changes.
        **Amended 2026-10-25 (stub repeat; design record:
        `_bmad-output/planning-artifacts/architecture/architecture-festgrid-2026-10-25-curator-dedup/`).**
        Prod case: 11 stub events "Yonex French Open 2026" from one curator account, same name, dates
        and venue, none linked and none queued. A stub's organizer weight is discounted (BUG-058) and
        such posts carry no links, so the pair scores at most 0.40 (date/name 0.25 + venue 0.15): `low`.
        Weights, thresholds and the mid-to-high promotion are unchanged. `decideMatchTier` gains a
        tier override that is not score-based: **a stub repeat is lifted to `high`** (also from `low`).
        *   **Predicate** (`matchesStubRepeat` / `evaluateStubRepeat`, `packages/domain`): both the new
            item and the candidate are stubs (the new item's `isStub` from `evaluateIngestionMatch`,
            passed on `MatchSourcePost`; the candidate's `events.detail_level = 'stub'`); the strict
            names are equal and have at least two words (`normalizeEventNameStrict`: lowercase,
            punctuation and year tokens removed, **bracketed text kept**; no trigram path); and one
            schedule pair has the **same `eventStartDate`**, a **positive venue match on that same
            pair** (equal trimmed lowercase text, the same place spelled two ways per
            `venueTextsSamePlace` (amended 2026-10-30, IDEA-110), or coordinates within 150 m; two
            absent venues are not a match), and equal start times when both are set. The posting account, organizer,
            links and score are not inputs, so a different curator's stub links on the same terms.
            Same name and date at a different or unknown venue are different events and never link.
        *   **Additive link** (`enrichAndPromoteEvent(..., { additive: true })`, set when
            `signals.stubRepeat`): an event or schedule field takes the new value only where the
            existing one is *unfilled* (null, blank, empty array, or the `'Location not specified'`
            placeholder; `isUnfilledValue`), and a schedule the repost omits is **kept**. Every other
            high match keeps the overwrite-and-prune behavior. Primary-post ordering, re-slug with
            alias and `detail_level = 'stub'` are unchanged; a stub never notifies.
        *   **Deterministic absorber.** The candidate query orders by name similarity, then
            `events.created_at`, then `events.id`: with several identical stubs the oldest absorbs the
            repost, and the scan merges into the same event.
        *   **Scan mode** (`drain-event-match-backlog.ts --scan-stubs`, `lib/events/scan-stub-repeats.ts`):
            finds active stub pairs with the same predicate (SQL pre-filter: equal start date and name
            similarity > 0.5), clusters them, and merges every loser into the oldest event through
            `mergeEvents()` (journaled, undoable). Dry run by default; `--evaluate-only` needs only
            SELECT; `--exclude <event id>`; `--apply` is all-or-nothing. It prints a **near-miss list**
            (same strict name and start date, not merged, with the reason: venue differs, venue unknown
            on one or both sides, times differ, name too short). It is the backlog tool and the backstop
            for two posts ingested in the same few seconds, which no lock prevents.
        *   **Observability.** The `event_dedup_decision` line gains `promotionRule`
            (`mid-to-high` | `stub-repeat` | null); `promotedByRule` stays true for both.
        **Accepted:** the ingestion-time auto-link is not undoable (the high path writes no
        `event_merges` row); scan-mode merges are. A generic two-word name ("Christmas Bazaar") at one
        venue and day from two curators still links; the spot-check of the scan's dry-run list before
        merge and the near-miss list are the controls. The 2026-10-25 mid-to-high promotion still uses
        the overwrite-and-prune link; moving it to the additive link is a follow-up.
    8.  **Promotion and post deletion.** On promotion the event adopts the matched candidate's
        `extraction_ordinal` under the new primary (that `(post, ordinal)` slot is free — the
        candidate was matched to this event rather than creating one) and keeps its old link
        and the old link's ordinal. Promoting to a post whose link has a null ordinal (a manual
        link) assigns that post's next free ordinal (`max + 1`), never null (Rule 1's `CHECK`).
        Deleting a post (including profile/account erasure) promotes the
        next linked post by the primary rule, else sets `events.post_id` null. Because
        `events.post_id` is `ON DELETE SET NULL` (`schema.ts`), the DB nulls the pointer **inside the
        delete itself**; promotion therefore runs in the same transaction **before** the post is
        deleted, through the Rule 2 helper. `event_posts` rows then cascade.
    9.  **Enrichment in place and merge.** Fields with an approved correction or moderator edit are
        never overwritten (proposed changes queue for moderation). Schedules match by date: updated,
        added, **never deleted while a `calendar_additions` row references them**
        (`calendar_additions.schedule_id` is `ON DELETE CASCADE`, so wholesale replacement would
        silently delete users' entries). A moderator merge soft-deletes the loser, sets
        `merged_into_event_id` to the **final** winner (the winner must not itself be merged),
        repoints favorites and reports (deduplicated per user), and repoints every alias that
        targeted the loser to the winner (flat, no chains) plus registers the loser's own slug as an
        alias (AD-16 Rule 10). **Calendar entries** follow schedules, not events: each loser
        schedule maps to the winner schedule with the same date (the enrichment match key), or is
        copied onto the winner when none matches, and `calendar_additions.schedule_id` is repointed
        to that schedule (deduplicated per user on `(user_id, schedule_id)`). **A merge never
        deletes an `event_posts` row**: links to posts the winner does not yet link are repointed;
        links to posts it already links stay on the soft-deleted loser and are excluded from reads
        — deleting one would free that `(post, ordinal)` slot and let a re-run re-create the
        duplicate. A merge must be reversible within the moderator undo window (`EXPERIENCE.md`'s
        soft-delete-with-undo pattern); the journal that records what was repointed is owned by
        Story 3.6w and must preserve these link rows.
        **Amended 2026-10-12 (as built, Story 3.6w):** the "undo window" is the UI's 6 s
        soft-delete-with-undo toast only. The merge commits immediately and `undoEventMerge` has
        **no server-side expiry** (it rejects only an unknown or already-undone journal row), so
        undo stays callable after the toast closes. This is the accepted behavior; adding a server
        expiry is a spine amendment.
        **Amended 2026-12-02 (Story 12.1, registration options):** enrichment **unions** the new registration
        options into the existing ones (never deletes, never overwrites) except on an additive enrich (a stub repeat) and
        when an applied correction named `links`; a merge moves the loser's options to the winner and records only their
        ids in the journal; `undoEventMerge` moves them back and tolerates a deleted row. A correction that sets `links`
        only removes `LINK` options whose URL is gone and never adds one (AD-55).
        **Amended 2026-10-30 (one accept/reject entry point; design record:
        `_bmad-output/specs/ai-dedup-review/DESIGN.md`, Piece A).** A moderator's accept or reject of a pending
        suggestion is `resolveSuggestedMatch()` (`apps/backend/src/lib/events/resolve-suggested-match.ts`);
        `Mutation.resolveSuggestedEventMatch` calls it. It runs
        in a **caller-owned transaction**, reads the suggestion `FOR UPDATE` and rechecks `pending`,
        so a concurrent resolve **of the same row** (a second moderator, or a script) waits and then
        sees the row is no longer pending. Before this, the pending check ran outside the transaction and neither the
        accept flip nor REJECT guarded on `pending`, so a REJECT made between the check and the merge
        was overwritten to `accepted`; REJECT now runs in the same transaction as ACCEPT, the one
        intended behavior change. Errors are typed (`SuggestedMatchNotFoundError`,
        `SuggestedMatchNotPendingError`, `SuggestedMatchInvalidActionError`; `EventMergeInvalidStateError`
        passes through) and the resolver maps them to its unchanged GraphQL codes. **Enforced by**
        `suggested-match-resolve-ratchet.test.ts`: only `merge-events.ts`, `resolve-suggested-match.ts` and the
        expiry writer `expire-match-suggestions.ts` (IDEA-107; its UPDATE keeps its own `pending` guard, which
        the ratchet pins) may update `event_match_candidates` (a regex scan of the non-test `.ts` files under `apps/backend/src`: drizzle update or upsert, an import, destructuring or assignment alias,
        a namespace import or bracket access, or raw SQL), and `resolvers.ts` must call `resolveSuggestedMatch()` and
        never `mergeEvents()` directly. **Known gaps, deferred (BUG-094):** the ratchet does not catch
        another file calling `mergeEvents(..., suggestionId)`, and the backlog drain
        (`drain-match-backlog.ts`) does, so it takes no suggestion lock and `mergeEvents` step 11 has no
        `pending` guard (a drain can overwrite a concurrent REJECT); and the lock covers the suggestion
        row only, not the two events, so two different suggestions that share an event, resolved at
        the same time, can both pass the mergeable check. A second caller (an operator script or the
        planned AI-assisted review) adopts the same function. **Amended 2026-11-01 (AD-45):** the AI-assisted
        review is that caller, with `via: 'ai_skill'` recorded on the suggestion and the journal row; AD-45 governs when it may run.
        **Amended 2026-11-07 (AD-45, FIND-120):** the same function also records a reject (`'REJECT'`,
        `via: 'ai_skill'`), with no journal row and no event touched; AD-45 Rules 3 and 4 govern it.
    10. **Notifications are per event, with one marker.** `events.notified_at` is set by one
        notify helper and nowhere else. An event notifies at ingestion iff its primary post's
        `grouping_reason` is not `roundup` and the post is not curator-sourced (AD-31 Rule 3
        negated for the curator case); a roundup-sourced stub never notifies at ingestion. When a
        later primary change makes the event organizer-authored (AD-31 Rule 3) and `notified_at IS
        NULL`, exactly one notification is sent and `notified_at` is set. A merge keeps the earliest
        non-null `notified_at` of the two events, so it can never re-fire. Stories 3.8 and 3.6t
        consume this; neither defines its own marker.
    11. **Related events and source posts.** `Query.relatedEventIds(eventId | postId)` is an
        index-driven read of `event_posts` joined to `events` — it excludes soft-deleted and merged
        events and the subject event itself, so a "See all N" count never includes a hidden event —
        returning IDs grouped by linked post; the client then calls `Query.events` with the
        existing `id in [...]` condition (`id` is already in the `fieldMap`, and `activeOnly(events)`
        already hides soft-deleted and merged events). No new `Query.events` filter and no per-row
        field resolver (AD-17 note). `Event.sourcePosts` follows AD-17's batched-`IN` idiom and is
        requested only by the event-detail document.
    12. **Weekday-narrowed schedules (BUG-026).** `schedules.applicable_days_of_week` **already
        exists** (Story 1.3k) — this change must not re-add it. It only binds that per-event
        extraction populates it and ingestion persists it; matching stays AD-19's single mechanism.
*   **Considered and rejected:** an `is_primary` column on `event_posts` (two truths); making the
    slug opaque so a primary change needs no re-slug (reverses AD-16's DB-free embed); reading
    `event_posts` in the hot-path join (adds a join to the most-queried endpoint); promoting a
    roundup's events by editing in place without a per-link ordinal (re-run duplicates, Rule 3).

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epics 11 and 12 (Stories 11.4, 11.6, 11.8, 11.10, 11.13, 11.7, 12.1); Rule 7 race-pack matcher BUILT by Story 11.10 (2026-12-16), the rest NOT YET BUILT:** **Rule 5:** the payload gains a required `stage` per schedule row (`event | registration | submission | announcement | preparation | other`) and the facts `prizes`, `promos`, `inclusions`, `isFree` (bounded shapes, no `evidence` field, request-level `maxOutputTokens`); `isMainSchedule` is never taken from the model (AD-58); grouping rule (4) unchanged; "one Gemini call per post" describes the extraction call only, the post-extraction call is AD-60. **Rule 7:** a new event with `activityType = RACE_PACK_COLLECTION` is first scored against stored main events with `coreEventName` as the name-similarity input (never an exact key), for new posts and the backfill; a `sharedLink` clue from a decoded QR feeds the score; a wider candidate date window for race-pack candidates only, if Story 11.10 measures that it is needed. **Race-pack matcher BUILT (Story 11.10, 2026-12-16):** `findRacePackMatch` searches main events (activity null or `NONE`) first with a race-pack-only window (`RACE_PACK_DATE_WINDOW_DAYS`, 7, owner-approved), a `high` there is an additive link that keeps the main event's primary post (`enrichAndPromoteEvent` option `racePackLink`); `DATE_WINDOW_DAYS` stays 2. The link adds the pickup's date as a non-main schedule with the `preparation` stage (a same-date row keeps its stage and place), and the `event_dedup_decision` line carries `racePack`, `racePackLink` (a `high` write only) and `windowDays` (the window of the winning search: 2, or 7 for the race-pack search). **Rule 9:** enrich and merge union registration options and price tiers, never overwrite moderator edits, and rerun `computeDisplayFlags` (AD-58) and the composer (AD-59) on the result. **Built (Story 12.1, 2026-12-02), registration options only:** enrich (`enrichAndPromoteEvent`) unions them (never deletes, never lowers, skipped when an applied correction named `links`), `mergeEvents` moves the loser's options to the winner and journals their ids (`event_merges.repointed_registration_option_ids`, ids only), and `undoEventMerge` restores them tolerating a deleted row; the code is `apps/backend/src/lib/events/registration-options.ts`. Price tiers, `computeDisplayFlags` and the composer stay planned (Epic 11).

*   **Planned amendment, CC-261223-ed3 (2026-12-23, `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`; owner decisions D1 and D2), Epic 11 (Stories 11.30, 11.31, 11.32); Story 11.30 BUILT, switch off (Stories 11.31 and 11.32 not yet built). Rule 7, rule B "core-name clue" `[BUILT, switch off: Story 11.30; switch decided by Story 11.31]`:** (1) *Admission:* with the clue on (or computed in shadow), the candidate query also admits an event whose core name, else raw name, is trigram-similar to the new event's core name, else raw name, through the race-pack name leg (`buildRacePackNameCondition`: bare columns left of `%`), floor 0.3, the same date and link admission and the same exclusions; candidates are counted per event before the limit of 20. With the switch off, the query and its row-based limit are today's. (2) *Name signal:* the score's name input is `max(raw similarity, core similarity)` when the gates hold, the core similarity being `similarity(COALESCE(NULLIF(candidate core, ''), candidate name), COALESCE(NULLIF(trim(new core), ''), new name))`. (3) *Gates (all):* the normalised core (`normalizeEventNameForMatch`) has at least two tokens on both sides; `namesContradict` is false on the raw pair and on the core pair; the activity types are compatible (both null, blank or `NONE`, or equal after trim and upper case); `organizerMatch || sharedLink || venueMatch`; a schedule pair inside `DATE_WINDOW_DAYS`. (4) *Cap (owner decision D1):* final tier = `max(today's tier, min(tier with the clue, mid))`; the mid-to-high promotion and the stub repeat read the raw names and the raw similarity as today; the clue never makes or helps make a `high` (POC 12.16: the same core linked 4 of 9 programme siblings, which would score 0.80). (5) *Unchanged:* weights, thresholds, `MID_PROMOTION_MAX_DAY_DIFF = 0`, the stub repeat, the same-post guard, both date windows, the race-pack path. (6) *One helper* in `packages/domain` serves ingestion, the drain and `evaluateBacklogRow`, the AI review export and the re-extract preview and Apply; the AI floor refuses a pair whose `mid` came only from the clue until Story 11.31 lifts it (planned AD-45 Rule 3 clause, owner question Q-f). (7) *Switch* `DEDUP_CORE_NAME_CLUE`, default off, on every Lambda that runs the matcher; off = the decision used is identical to today's (ratchet test); the with-clue result is logged on `event_dedup_decision` as numbers, ids and codes only (`shadowTier`, `shadowCandidateEventId`, `coreNameSimilarity`, `coreAdmitted`, `coreLift`, `coreGate`, `coreNameClue`); on only after Story 11.31's blind sample and the owner's go-ahead. (8) *Activity-mismatched pairs* (a `REGISTRATION` or `ANNOUNCEMENT` event against its main event, owner decision D2): no lift until Story 11.32's read-only data check routes them (merge, link, or both by class); that route amends this rule, Rule 9 (restaging of copied schedules on such a merge), AD-63 Rules 2 and 6 and PRD Sections 3.7 and 3.20 as section 7 of the proposal says. (9) *A same core name is not a duplicate proof:* across editions, a series or a programme it is a link signal (AD-63), never an automatic merge on its own; an exact-core promotion to `high` is backlog idea IDEA-261223-roc and needs at least 10 real duplicates stuck at `mid` first.

*   **Planned amendment, CC-261223-j4n (2026-12-23, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`; owner decision option A), Epic 11 (Stories 11.33, 11.35, 11.37); Story 11.35 parts BUILT with the switch off (items 2, 3, 4), Story 11.33 parts (items 1, 5) BUILT by Story 11.33 (done).** (1) *Precision safety* `[BUILT: Story 11.33]`: `minScheduleDayDifference` pairs rows of equal `date_precision` only (two `month` rows: 0 in the same month, else no distance; `month` against `day`: no distance); the ±2-day admission legs pair equal precisions; `findScheduleByStartDate` keys on start date and precision. With every row `day` nothing changes (ratchet). (2) *Rule 7, rule M "month placeholder"* `[BUILT, switch off: Story 11.35; the switch is turned on by Story 11.37]`: a tier rule, not score-based (without organizer or link the score cannot reach `mid`: name 1.0 and a venue give 0.275). M1: a new `day` event against a stored month-only event whose month contains a new start date; M2: a new `month` item against a stored event with a `day` row in that month; M3: two `month` events of one month. Admission for M1 and M2 by a separate read-only query in a savepoint (the core-name leg of Story 11.30, bare indexed columns left of `%`, floor 0.3, at most 20 events). Gates (all): normalised name input (core, else raw) of at least 2 tokens on both sides; `namesContradict` false on the raw and the core pair; activity types compatible (rule B gate (c)); no `hasVenueConflict`; no conflict of two settled countries; containment for M1 and M2. Lift to `mid` when the name is strong (equal normalised core, or whole-token containment with the shorter at least 2 tokens) or similar (core similarity at least 0.5) with a place anchor (`hasVenueMatch` or `venueTextsSamePlace`; a city or region alone is not an anchor); a strong name with no place on one side is the name-only branch (`monthNameOnly`). Cap: `max(today's tier, min(rule-M tier, mid))`; the mid-to-high promotion and the stub repeat read today's inputs only. (3) *Switch* `DEDUP_MONTH_PLACEHOLDER` = `off` (default) `| place | all`; off = the decision used is identical to today (ratchet); the rule-M result is logged on `event_dedup_decision` as numbers and codes (`monthRule`, `monthShadowTier`, `monthCandidateEventId`, `monthGate`, `monthNameOnly`, `monthPlaceAnchor`, `monthRuleSwitch`). The AI floor (AD-45) refuses a pair whose `mid` came only from rule M unconditionally (owner reading at the Story 11.35 gate: until the owner has the clause removed); the code never counts accepted pairs, and the constant `MONTH_RULE_FLOOR_MIN_MODERATOR_ACCEPTS` (10) is only the documented target, read by nothing. (4) *Rule 9, merge winner* `[BUILT, switch off: Story 11.35; the winner rule has no switch]`: when the CANDIDATE of an accepted pair is a month-only stub (its primary post is roundup- or curator-sourced, or it has none) and the new event has a `day` row, the new dated event wins (its primary post, slug, detail level and `notified_at` lead); a month-only organizer-authored candidate stays the winner as before, a month-only NEW event loses to a dated candidate as before, and every other pair keeps the candidate (narrowed by the owner, 2026-12-25); AD-58 display rule 0 hides the copied month row; undo removes the month rows the merge copied that nothing references (note 2026-12-25, owner answer of Story 11.35; the journal column `event_merges.copied_schedule_ids`, one additive migration); copied `day` rows stay as in Story 3.6w (this is what happens when the organizer's month-only event wins and receives the date), and merges journalled before the column leave theirs. Note 2026-12-25 (owner): the AI-review evidence also carries each schedule's `datePrecision`. (5) *Rule 10* `[BUILT: Story 11.33]`: no notification while an event has no displayed `day` row; the one later notification fires through the one helper when an organizer-authored event first has a displayed `day` row and `notified_at` is null; roundup and curator stubs never notify (unchanged). (6) Stage 2 (M2 as a link-only attach at `high`, so no placeholder is created) is backlog IDEA-261223-kwd and needs 10 labelled M2 pairs with zero wrong ones.

---

### AD-31: Post–Account Association Semantics — Roles, Organizer-Authored Predicate, Event-Level Union Filtering

*   **Binds:** The values and meaning of `post_account_associations.role` (the table's DDL is owned
    by **AD-25**, which this AD inherits unchanged); Stories 3.13 (role normalization), 3.15
    (table + migration), 3.18 (union-of-associations filtering), 3.6v (primary-post rule), 3.8
    (first-organizer-post notification), 0.i6g (coauthor toggle); and AD-30 Rule 6's event-level
    account matching.
*   **Prevents:** Two owners of one table (this AD adds no DDL); each consumer re-deriving
    "organizer-authored" differently; the post-level (3.18) and event-level (AD-30) account filters
    drifting into two implementations; a role inferred from vendor producer-array position; the
    scraping-source account being read as an author.
*   **Rule:**
    1.  **Inherited, not redeclared.** AD-25's `UNIQUE(post_id, account_id, role)`, the two partial
        uniques, the `scraperActorRunId` FK, `INDEX(account_id, post_id)` and its cascade/no-soft-
        delete rules are binding and unchanged. `[ADOPTED]` — Story 3.15 is unblocked by AD-25
        (2026-09-18); the `blocked` entry in `sprint-status.yaml` is stale.
    2.  **Closed role vocabulary**, declared once in `packages/domain` and persisted as a `pgEnum`:
        - `PUBLISHER` — the verified canonical publisher, from a vendor role-bearing field
          (never producer-array order).
        - `COAUTHOR` — zero or more per post, from the vendor coauthor field.
        - `SCRAPING_SOURCE` — the account the scrape ran under; may equal the publisher.
        - `PUBLISHER_UNKNOWN` — legacy migrated rows only; never written for a newly ingested post.
    3.  **Organizer-authored predicate.** A post is organizer-authored iff it has a `PUBLISHER` or
        `COAUTHOR` association whose account is not curator-typed. **Curator-typed** means
        `accountType = CURATOR_GUIDE` whether `CONFIRMED` or `AWAITING_APPROVAL` (conservative: a
        misread curator must not become a primary or fire a notification); a **NULL** `accountType`
        (the column is nullable) is *not* curator-typed, so the test is `IS DISTINCT FROM`, never
        `<>`. `SCRAPING_SOURCE` never counts as authorship. **Legacy posts:** a post with no
        `PUBLISHER` association (only the migrated `PUBLISHER_UNKNOWN`/`SCRAPING_SOURCE` rows)
        falls back to `posts.accountId` with the same curator test, so Story 3.15's migration does
        not flip every historical organizer post to "not organizer-authored". The same fallback is
        the whole predicate until Story 3.15 lands. One shared domain function owns it — created by
        the first story that needs it, extended with the association leg by Story 3.15 — and
        primary-post selection (AD-30 Rule 7), the stub marker, and the first-organizer-post
        notification (AD-30 Rule 10) all call it.
    4.  **Event-level union filtering — one helper.** An event matches account A iff some post in
        `event_posts(event)` has an association with A in **any** of the four roles (a strict
        addition to today's `posts.accountId` behavior, per Story 3.18). One shared helper builds
        `EXISTS (event_posts ep JOIN post_account_associations paa ON paa.post_id = ep.post_id
        WHERE ep.event_id = events.id AND paa.account_id = …)`; before Story 3.15 its second leg
        reads `posts.accountId`. The account filter, `isFromSubscribedAccount` and Story 3.18 all use
        it; none re-implements it. Story 3.6v (the first story that creates multi-linked events) ships
        it with the `posts.accountId` leg, and Story 3.18 owns the switch to the association leg.
        **Enforced by** the same source-scan ratchet style as AD-30 Rule 2: a test fails if the
        account `fieldMap` entry or `isFromSubscribedAccount` is built without the helper.
        Serving indexes are AD-25's `(account_id, post_id)` and AD-30's `event_posts` PK and
        `(post_id, event_id)`; **EXPLAIN gate** as in AD-30 Rule 6. **Input contract (BUG-056):**
        the helper's `accountId` binds against a `uuid` column, so the `Query.events` account
        `fieldMap` entry drops any non-UUID value before it reaches SQL (a non-UUID can never equal
        an account id; a Postgres cast error would otherwise 500 the whole list, e.g. Favorites +
        an AI-filter `accountId`). No valid id left ⇒ `false`, no subquery emitted; a valid UUID
        emits the unchanged `EXISTS`, so the serving index and EXPLAIN gate are unaffected.
    5.  **Migration independence.** `event_posts` (3.6r) and `post_account_associations` (3.15) are
        independent tables with no FK between them and may land in either order; both edit
        `schema.ts`, so each ships as its own self-contained migration.
*   **Considered and rejected:** an event-level association table (`event_account_associations`) —
    derivable from `event_posts × post_account_associations`, so a stored copy would only drift;
    counting `SCRAPING_SOURCE` as authorship — it is the *subscription* account, not the author.

---

### AD-32: Guarded Vendor-Call Wrapper — Per-Credential Lock, Timeout, Transient-Retry, Vendor-DPA Gate

*   **Binds:** The sole chokepoint every caller must pass through before an outbound Gemini call
    can be made. Concretely: `callGemini`'s candidate-exclusion loop
    (`apps/backend/src/lib/ai-gateway/adapter.ts`), `verifyGeminiApiKey`
    (`gemini-client.ts:168`, invoked from `createApiKey`, `resolvers.ts:526` — BUG-012/DW-069's
    named victim), and `system-key-adapter.ts`'s `callGeminiForLocationInference`/
    `callGeminiForAccountClassification` AD-10 system-key fallback — today three independent
    paths into `callGeminiGenerateContent`, not one. Downstream of `callGemini`, this transitively
    covers `process-ai-job.ts` (the extraction pipeline), `resolvers.ts`'s
    `resolvePromptToEventFilter`, and `backfill-account-profile-and-infer-location.ts` with no
    separate adoption needed. Stories 0.i2a (build), 0.i2b (adopt: synchronous verification),
    0.i2c (adopt: `callGemini` + every async inference path), 0.i2z (ratchet). Supersedes Story
    3.6s's inline `AbortController` timeout guard (`build-gemini-request.ts`'s `timeoutMs` comment,
    `gemini-client.ts`'s own `AbortController` block) — 0.i2c deletes it, per that story's own
    amendment note, rather than stacking a second timeout on top. Resolves BUG-012 (no
    request-level timeout) and FIND-004 (Apify/Bright Data DPA confirmation, scope below).
*   **Prevents:** A future call site reaching `@google/genai` (or, once Apify/Bright Data adopt
    this, their SDKs) directly instead of through the wrapper — enforced as two separate
    properties, not one: the SDK import itself stays confined to its existing vendor-specific
    adapter file (`gemini-client.ts` — already, verified, the only `@google/genai` importer
    today), and every *caller* of that adapter's raw SDK-calling export
    (`callGeminiGenerateContent`) is a named, source-scanned allowlist (`adapter.ts`,
    `gemini-client.ts`'s own `verifyGeminiApiKey`, `system-key-adapter.ts`'s fallback — the same
    three Binds above, no others), same ratchet style as AD-14/AD-30's existing source-scan tests —
    0.i2z's "any file outside the wrapper module imports the SDK directly" AC is the first property;
    this second one is what actually stops a new caller from reaching
    `callGeminiGenerateContent` directly while still technically importing nothing itself. Two of
    today's three entry points
    silently staying unguarded while only `callGemini` gets the new mechanism — exactly the gap
    0.i2z's ratchet exists to catch. A rate-limit/invalid-key/timeout error being retried
    in-place by the wrapper on the same credential when it should propagate to the caller's own
    key-selection logic — breaking the existing, deliberately-protected contract that
    `GeminiTimeoutError` (and the other two) are never retried, only reported. An in-process lock
    that looks correct in a single test run but cannot serialize concurrent *Lambda containers* at
    all. A Postgres advisory lock that silently breaks under this project's own already-mandated
    Supabase transaction-mode pooler. The DPA gate being applied to a vendor it was never meant to
    cover, or becoming a second, drifting definition of "confirmed" per call site.
*   **Rule:**
    1.  **One function, one new module.** `callVendor(vendor, opts)` in a new
        `apps/backend/src/lib/vendor-gateway/guarded-call.ts` (sibling to `lib/ai-gateway` and
        `lib/scraper`, not folded into either — the epic's own invariant spans Gemini *and*
        Apify/Bright Data, which live in different directories today). It wraps exactly **one**
        attempt against **one** already-identified credential: DPA-gate check → lock claim →
        caller's `call()` thunk → lock release (`finally`) → on failure, `isTransient(error)`
        decides same-credential retry-with-backoff vs. propagate. It does **not** do
        multi-credential selection — `callGemini`'s existing tiered candidate/exclusion loop
        (AD-10) is unchanged and sits *above* it, calling it once per attempt instead of calling
        `callGeminiGenerateContent` directly at its current line 67.
    2.  **Per-credential lock — a lease row, not an advisory lock.** Verified: production
        `DATABASE_URL` is Supabase's transaction-mode pooler (`db/client.ts`, port `6543`,
        `prepare:false`, `max:1`/container — a documented incident fix, 2026-08-27). A
        session-scoped `pg_advisory_lock`/`unlock` pair is unsafe there (no guarantee the unlock
        runs on the same backend connection the pooler handed out for the lock); holding an open
        transaction for `pg_advisory_xact_lock` across a slow external HTTP call, repeated across
        many concurrent Lambda containers, reproduces the same connection-exhaustion shape that
        incident already happened once. An in-process `Map` mutex cannot serialize across
        containers at all. Instead: new table `vendor_call_locks(lock_key TEXT PRIMARY KEY,
        locked_until TIMESTAMPTZ NOT NULL)`. Claim is one atomic, pooler-safe statement — `INSERT
        INTO vendor_call_locks (lock_key, locked_until) VALUES ($1, now() + $2) ON CONFLICT
        (lock_key) DO UPDATE SET locked_until = EXCLUDED.locked_until WHERE
        vendor_call_locks.locked_until < now() RETURNING *` — zero rows back means busy elsewhere,
        thrown as `VendorKeyBusyError` (see rule 4). The claim returns an **ownership token** (the
        claimed `locked_until` as exact epoch text); release is one `UPDATE … SET locked_until =
        now() WHERE lock_key = $1 AND <locked_until matches the token>` in a `finally`, so a lease
        that expired mid-call and was reclaimed by another caller is never cleared by the original
        caller (`[AMENDED, PR #57 review, 2026-10-07]`). A `lockTtlMs` that does not exceed the
        attempt's `timeoutMs` is rejected up front (a lease must outlive the attempt it protects).
        The TTL (default `max(2 × timeoutMs, 60s)`) is the crash-safety net when release never runs. `lock_key` is a plain string,
        not an FK, so it covers identities with no DB row at all: `gemini:key:<apiKeys.id>` for
        pool keys, `gemini:system` for the AD-10 system-key fallback, future
        `apify:<credential-id>` / `brightdata:<credential-id>`.
    3.  **`verifyGeminiApiKey` is an explicit, named exception to locking**, not an oversight: the
        key under verification has no `apiKeys.id` yet (`createApiKey` calls it *before* insert),
        and nothing else can concurrently bill against a key not yet in the candidate pool. Calls
        `callVendor` with no `lockKey` (claim/release skipped entirely) rather than inventing a
        plaintext-hash identity. It still gets the timeout, via a **new**, deliberately short
        `GEMINI_VERIFICATION_TIMEOUT_MS` — distinct from `env.geminiExtractionTimeoutMs`, since a
        synchronous `createApiKey` mutation must fail fast on a hung key (BUG-012's actual
        complaint), not wait as long as a real multi-image extraction call would. Gemini never
        passes through the DPA gate (rule 5) on this or any path.
    4.  **Retry scope is same-credential and narrow.** `callVendor`'s own backoff-retry fires only
        when the vendor adapter's `isTransient(error)` predicate says so (network-level failures —
        connection errors, 5xx — not yet distinguished anywhere in this codebase today) and reuses
        the existing `computeBackoffDelayMs` (`@festgrid/domain`) rather than a second formula.
        `GeminiRateLimitedError`, `GeminiInvalidKeyError`, and `GeminiTimeoutError` are never
        transient — they propagate out of `callVendor` unretried, unchanged from today's contract.
        New `VendorKeyBusyError` (rule 2's zero-rows case) is a **required new catch branch** in
        `callGemini`'s loop — the busy key is excluded and the next candidate tried, not left to
        fall into the generic re-throw-unknown-errors branch. `[AMENDED, PR #57 review,
        2026-10-07]` Busy keys are tracked **separately** from genuinely exhausted ones: when no
        candidate is selectable but busy keys exist, `callGemini` waits (bounded, `computeBackoffDelayMs`,
        3 rounds) and retries them; if they are still all busy it throws the distinct
        **`AiGatewayBusyError`** — never `AiGatewayExhaustedError`, because contention is not
        quota exhaustion. Consumers map it truthfully (manual extraction job: `EXTRACTION_FAILED`
        with a "temporarily busy" message, since manual jobs deliberately have no automatic retry;
        `resolvePromptToEventFilter`: `TEMPORARILY_BUSY`; the AD-10 system-key fallback converts a
        busy `gemini:system` lease the same way; the SQS-driven AI job simply rethrows and is
        redelivered). **Overall deadline:** `callVendor` accepts `overallTimeoutMs` covering all
        attempts *and* backoff; each attempt is capped to what remains and no retry starts unless
        backoff plus a minimal attempt still fits. Call sites derive it as `2 × timeoutMs`
        (verification 20s inside the API Lambda's 25s limit; extraction 240s inside the AI
        Processor's 300s limit), so a Lambda is never killed mid-retry before the typed error and
        lease cleanup run. A timeout is rejected *before* its `AbortSignal` is aborted, so a thunk
        that rejects from its own abort listener can never mask `VendorCallTimeoutError`.
    5.  **DPA gate is Apify/Bright Data only — Gemini is not in it.** `[ADOPTED, user-directed,
        2026-10-06]` Gemini's data-use posture is a separate, not-yet-resolved item (FIND-066) —
        conflating it here would misname what this flag means. For `apify`/`brightdata`,
        `callVendor` checks one boolean **before** the lock claim and before any network call:
        `APIFY_SCRAPING_CONFIRMED` / `BRIGHTDATA_SCRAPING_CONFIRMED`, read through the same
        `parseBooleanDefaultOn()` helper `env.ts` already uses for `BLUR_FACES_BEFORE_AI` —
        **default `true` when unset**; setting either to `false` is a kill switch, not the
        starting state. This inverts FIND-004's original "starts false, needs a confirmation
        action" framing: the user's own determination (recorded here as the evidentiary basis,
        not independently re-verified by this architecture pass) is that FIND-004 is **already
        satisfied** — Apify's and Bright Data's own public documentation states their Instagram
        scrapers read public, logged-out data only (no login/cookies), consistent with *Meta v.
        Bright Data* (N.D. Cal., Jan 2024: scraping publicly available, logged-out data does not
        violate Meta's terms). A failed check throws `VendorDpaNotConfirmedError` — always
        propagates, never retried, never excludes a key (it is a vendor-level refusal, not a
        per-credential one). No DB table, no runtime admin toggle — flipping a flag is a deploy,
        same posture as every other compliance-adjacent env var in this codebase.
    6.  **Apify/Bright Data adoption is not this pass's scope.** `0.i2a`/`0.i2z` are the only
        epics.md stories naming all three vendors; `0.i2b`/`0.i2c` are Gemini-only, and no story
        yet wires `callVendor` into the scraper call sites (`lib/scraper/brightdata-client.ts`,
        `trigger-apify-for-target.ts`, etc.) even though `0.i2z`'s own ratchet AC presumes they
        already do. This AD fixes the wrapper's and the DPA gate's shape so that adoption is a
        drop-in later; it does not add the missing story. Flagged to the user as an `epics.md` gap
        (not written in this pass — out of this run's scope).
*   **Lease rows are permanent by design, and the test row-count ratchet accounts for it (added 2026-10-11, Story 0.51 follow-up):** `vendor_call_locks` holds one row per credential identity (`gemini:system`, `gemini:key:<apiKeyId>`) that the wrapper upserts on every real call and never deletes — it is runtime state, not test data, and a fire-and-forget call can claim it after a test's cleanup. `apps/backend/scripts/run-tests-with-row-count-ratchet.ts` therefore sweeps and logs the lease keys created during a run before its final row-count snapshot; every other table remains strictly ratcheted. Do not "fix" a lease row by adding a delete to the wrapper.
*   **Considered and rejected:** Wrapping only `callGemini` and leaving `verifyGeminiApiKey`/the
    AD-10 system-key fallback as direct SDK calls — rejected, it's precisely the gap BUG-012/DW-069
    and 0.i2z's ratchet already name. A session-scoped or transaction-scoped Postgres advisory lock
    — rejected against this project's own documented transaction-pooler constraint and prior
    connection-exhaustion incident. A DB-backed `vendor_confirmations` table with audit metadata
    (confirmed-by/at/evidence) for the DPA gate — rejected by the user as disproportionate to
    FIND-004's own "effort: s" sizing and without precedent elsewhere in this codebase's
    config-flag conventions. Gating Gemini under the same DPA flag "for uniformity" — rejected by
    the user; it would misclassify a separate, unresolved concern (FIND-066) as settled.

### AD-33: Z-Index Layering Tiers

*   **Binds:** Every `z-*`-stacking element in `packages/ui/src` and `apps/web/src` (~66 sites at
    capture: IDEA-060's inventory — card/badge/calendar overlays, `AppShell`/`NavRailItem`/
    `UserMenu`, the post-selection `summary-bar`, every Radix `Dialog`/`Sheet`/`Select`/`Popover`
    Content/Overlay, `EventDetailView`'s "more actions" kebab menu and "Add to Calendar" modal,
    `CalendarOverflowDialog`, the AI filter overlay, and the one full-screen blocking loader).
*   **Prevents:** A new component picking a `z-*` number that "works locally" against whatever
    happens to be on screen when it was built — the defensive-bump pattern that produced the
    `z-30` comments in `EventCard.tsx`/`EventCardMediaPrimitives.tsx` and left 17 unrelated things
    tied at a single shared `z-50`, with DOM/portal order silently deciding the winner; a
    non-Tailwind-scale literal (`z-[60]`) standing in for a tier that has no name; each Radix
    wrapper (`dialog.tsx`, `select.tsx`, `sheet.tsx`, `popover.tsx`) independently re-asserting its
    own copy of "which number is the overlay level," so a future re-tiering requires finding and
    editing every copy instead of one.
*   **Rule:**
    1.  **Five tiers, ascending, each a `theme.extend.zIndex` token in `apps/web/tailwind.config.ts`**
        (Tailwind theme tokens only — no backing CSS custom properties; every existing `z-*` site in
        the codebase is a Tailwind utility class, none is inline-style/non-Tailwind, so this adds no
        indirection colors/`border-radius` need only for dark-mode runtime switching):
        - **Local** — bare, unnamed Tailwind `z-0`/`z-10`/`z-20`/`z-30`, unchanged. Legal **only** on
          a component whose own root carries `isolate` — not merely "some ancestor, anywhere, has
          one." Two unrelated components sharing one distant ancestor's `isolate` (e.g. a page
          shell's) would each think they own a private stacking context and collide exactly like the
          17-at-`z-50` problem, one tier down; requiring `isolate` on the component's own root keeps
          each Local-tier numeral scoped to that one component's subtree. Without an owning
          `isolate`, the value escapes to the page's root stacking context and can collide with
          anything else on the page. `WeeklyCalendarView.tsx`'s existing `isolate` + `z-10`
          click-target-under-`z-20` visual-layer pattern is the reference instance — left as-is, not
          renamed. Caveat shared by every tier below, not just Local: an ancestor that incidentally
          forms its own stacking context (a `transform`, `filter`, or `opacity < 1`) silently resets
          comparison to that local context — no tier numbering can out-rank a sibling across that
          boundary, so an animated/transformed wrapper must never sit between a tiered element and
          the tier it needs to beat. Not solvable by a flat numeric scale; treat it as a review
          convention, same as the `isolate` placement rule.
        - **Chrome** — `z-chrome` = `40`. `AppShell`, `NavRailItem`, `UserMenu`.
        - **Overlay-sticky** — `z-overlay-sticky` = `45`. Sticky action/summary bars that must clear
          chrome but never contest a true overlay (e.g. the post-selection `summary-bar.tsx`).
        - **Overlay-modal** — `z-overlay-modal` = `50`. Every dialog/sheet/popover/select/menu: all
          four Radix wrappers, `CalendarOverflowDialog`, the AI filter overlay, and both
          `EventDetailView` sites — the kebab "more actions" dropdown (no `isolate` ancestor, so it
          must out-rank arbitrary page content exactly like a Radix popover despite being
          hand-rolled) and the "Add to Calendar" schedule picker (a true `fixed inset-0`/
          `aria-modal`/backdrop dialog).
        - **Overlay-blocking** — `z-overlay-blocking` = `60`. The one full-screen blocking loader;
          replaces the sole non-Tailwind-scale `z-[60]` literal with a named tier instead of a magic
          number.
    2.  **Migration, one pass:** every raw `z-40`, `z-50`, and `z-[60]` class across
        `packages/ui/src`/`apps/web/src` is replaced by its tier token. Bare `z-0`/`z-10`/`z-20`/
        `z-30` are left untouched (Local tier stays unnamed, scoped by the `isolate` convention, not
        by value). One misclassification surfaces in the same sweep: `CalendarOverflowDialog`'s
        backdrop sits at `z-40` (Chrome) despite being a modal overlay — it migrates to
        `z-overlay-modal`, not `z-chrome`.
    3.  **Every Overlay-modal-tier consumer — Radix-portaled or hand-rolled — takes its tier from
        one shared, imported constant, never an inlined class string.** `packages/ui` exports a
        single `OVERLAY_MODAL_Z` class-name constant; every Radix `Portal`-rendered `Content`/
        `Overlay` (today: `dialog.tsx`, `select.tsx`, `sheet.tsx`, `popover.tsx`) **and** every
        non-portaled Overlay-modal element (today: `EventDetailView`'s kebab dropdown) imports and
        uses it instead of writing `'z-overlay-modal'` or `'z-50'` literally in its own `className`.
        Scoping this to "Radix portals" only would leave the kebab dropdown — explicitly placed in
        this same tier by Rule 1 — free to inline its own literal, defeating the one-file-edit
        guarantee below. A future re-tiering of the overlay level is a one-file edit, not a
        grep-and-replace across every consumer.
    4.  **Ratchet is a Vitest test, not an ESLint rule.** `packages/ui`'s only ESLint config
        (`eslint.config.mjs`, added Story 1.i1k Task 6.2) is deliberately narrow — `files`-scoped
        to `src/features/events/**` with one existing rule, not the full ruleset every sibling
        package extends (that parity gap is tracked separately as FIND-036 / Story 0.41) — and it
        registers nothing for `apps/web/src`, which this ratchet must also cover. A fresh,
        cross-package static-analysis rule is out of scope for that narrow config, so a Vitest
        test does the job instead. Two assertions, both source-text static checks (the same
        "test as static analysis"
        shape as AD-30 Rule 2's/AD-31 Rule 4's source-scan ratchets):
        - **No raw tier values.** A test fails if any file under `packages/ui/src` or
          `apps/web/src` (excluding tests/stories/generated output) contains a bare `z-<N>` or
          `z-[<N>]` class where `N` is `40`, `45`, `50`, or `60` and is not spelled as its named
          tier token — i.e. the check is "does this numeral match an approved tier's *value*,"
          not a fixed string list of today's two offending literals (`z-40`/`z-50`), so it also
          catches a future `z-45`/`z-60` written directly instead of `z-overlay-sticky`/
          `z-overlay-blocking`. `z-0`/`z-10`/`z-20`/`z-30` are deliberately **not** ratcheted —
          there is no reliable static check for "does this component's own root carry `isolate`,"
          so Local-tier correctness stays a code-review convention, not a CI gate.
        - **No inlined overlay-modal class.** A test fails if any Overlay-modal-tier consumer file
          (Radix `Portal`-using wrapper, or a hand-rolled one like the kebab dropdown) contains a
          literal `'z-overlay-modal'`/`'z-50'` string in its own source instead of importing
          `OVERLAY_MODAL_Z` (Rule 3).
    5.  **Documentation.** The five tiers, their token names/values, and the `isolate` contract for
        Local are recorded as a new "Layering" section in `project-context.md`, cross-referenced
        from `DESIGN.md` — neither currently has one (IDEA-060's capture finding).
*   **Considered and rejected:** demoting the `EventDetailView` kebab dropdown to Local tier — it
    has no `isolate` ancestor, so a lower value would still escape to the page root and could still
    lose a stacking fight against unrelated page content, the exact bug class this AD exists to
    close; keeping each Radix wrapper's `z-50` as an independently-edited literal (just renamed to
    a token string) — still duplicates the one fact ("which number is the overlay level") across
    four files instead of one; CSS custom properties for the tiers — no non-Tailwind consumer exists
    today, and none of the `isolate`/dark-mode reasons that justify colors/`border-radius` using
    variables apply to a static layering scale.
*   **Enforced by:** the Vitest ratchet in Rule 4, to be added by the story that performs the Rule 2
    migration (not built in this architecture pass — planning/architecture work does not modify
    source or test code; see routing).

*   **Slot built by Story 12.5b (2026-12-05):** the app shell's bottom-bar slot exists. `AppShell` renders an in-flow `sticky bottom-0 z-overlay-sticky` container after `<main>`; a page fills it with `BottomBarSlot` (`packages/ui`, `core/app-shell/`), which portals the page's children into it (React context plus a claimant stack, last claim wins). While it is claimed the tab bar is not rendered below `md`, the nav is `max-md:hidden`, and `scroll-padding-bottom` follows the slot's measured height. It has no consumer yet: Story 12.5 is the first (the event action bar, the side card and the modal footer stay with it). A page never draws its own `fixed` bar over the tab bar.

*   **Built by Story 12.5 (2026-12-06):** the action panel exists (`packages/ui`, `features/events/EventActionPanel`, variants `bar`, `aside`, `footer`, `row`; the pure rule is `resolveEventActions` in `packages/domain`). The bar goes through the 12.5b slot (its skeleton too, and the page route's Suspense fallback claims it); the 352 px side card sits beside the carousel at `lg` and up with the poster stacked above the details on the page route; the modal footer is the last child of the dialog's scroll box; an ended event fills no slot, has no footer, shows a notice and a favorite and share row, and its card shows "Ended". Rows 2 and 4 of the state table, Share, Directions and the header move (D10) are built; **still planned:** Register (row 1, Story 12.5a), Join online (row 3, deferred), the options kebab and sheet (12.6), prices, phones and WhatsApp, and "Follow organizer" (deferred). The favorite has a fixed name with `aria-pressed` on every surface. The `aside` and the `footer` also carry the Directions trust line; in the 3.5 rem bar the line is for screen readers only.

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 12, Story 12.5; NOT YET BUILT:** The event action bar (below `lg`) and the `@modal` sticky footer sit on the `z-overlay-sticky` tier; the multi-option sheet uses the existing overlay-modal tier. **Owner decisions of 2026-12-04 (Gate 2 of Story 12.5; Story 12.5 was split into 12.5 and 12.5a):** the bar's state table is a pure rule in `packages/domain`, first match wins, and departs from the handoff's table in four places: (1) row 5, an ended event has **no action bar**: below `lg` the bottom-bar slot is not filled and the tab bar stays, the page shows the notice "Acara ini telah berakhir." and a small favorite and share row under the title (owner, 2026-12-05, replacing the slim-bar answer of 2026-12-04), and the side card at `lg` and up shows "Telah berakhir" with labelled Favorite and Share and no primary action (D9); "Follow organizer" (D9's primary) is deferred; (2) row 1, Register stays after the registration has closed, because the web cannot know the window until a story exposes a stage on the schedule type; (3) row 3, Join online, is deferred until a classified online link exists; (4) the button text comes from a local map per event type with the fallback "Register", not from the extraction as handoff decision D8 reads. Story 12.5 holds no registration option (rows 2 and 4 only); rows 1 and the kebab list of the other options are Story 12.5a. A fixed bar still reserves its own height so it never covers the last content row (`EXPERIENCE.md` A-6). **D11 is followed literally (owner, 2026-12-04, Pre-Coding Gate of Story 12.5):** below `lg` the bar replaces the app's tab bar, through a bottom-bar slot in `AppShell` built first by Story 12.5b; the tab bar is not rendered or exposed while the slot is filled (no link behind the bar, WCAG 2.4.11), and how the main navigation stays reachable on a phone is decided in 12.5b. The "live" and "starts within 24 hours" states count only schedule rows that `classifyEventStages` (Story 11.5) classifies as stage `event`, **temporarily**, until the web can read the stored stage (Story 11.4).

---

### AD-34: Scrape Gate — One Rule for "May This Account Be Scraped"

*   **Binds:** `isScrapableAccountType(accountType, accountTypeStatus)` in
    `packages/domain/src/scraper/account-classification.ts`; every code path that *starts* a scrape
    — `triggerAccountScrape` (`apps/backend/src/schema/resolvers.ts`), the subscribe-time
    classify-then-scrape cascade (`subscribeToAccount`), the daily batch
    (`getBatchScrapeTargets`, `apps/backend/src/lib/scraper/get-scrape-targets.ts`), and the
    moderator-resolution first-scrape trigger (`resolveAccountTypeClassificationReview`,
    `apps/backend/src/schema/resolvers.ts`, added 2026-10-20); Stories 3.4n
    (classification + gate), 3.4o (curator accounts become scrapable), 3.16.
*   **Prevents:** The incident that created this AD (2026-10-15): Story 3.4o widened the gate in the
    batch's SQL only, so `triggerAccountScrape` and `subscribeToAccount` kept rejecting `CONFIRMED`
    `CURATOR_GUIDE` accounts (prod `FORBIDDEN` on `laridijogja`) while the daily batch scraped the
    same accounts. Each entry point re-inlining its own copy of the condition, so a change to the
    rule lands in one and not the others.
*   **Rule:**
    1.  **One definition.** An account is scrapable iff `accountTypeStatus` is `NULL` (a legacy
        account, never classified) **or** (`accountTypeStatus = CONFIRMED` **and** `accountType` is
        `ORGANIZER_VENUE_EVENT` or `CURATOR_GUIDE`). `PERSONAL`, and any account `AWAITING_APPROVAL`
        whatever its proposed type, is never scraped. The rule lives only in
        `isScrapableAccountType()`, which has the 100% unit coverage `packages/domain` requires.
    2.  **TypeScript gates call it; none re-inline the condition.** `triggerAccountScrape` and the
        subscribe-time cascade import the function.
    3.  **The batch is the one SQL form.** A TypeScript function cannot sit in a query's `where`, so
        `getBatchScrapeTargets` expresses the same rule as a clause, marked with a comment pointing at
        the function. Its test file **must** cover every `accountType` × `accountTypeStatus`
        combination (including `NULL`), so the two forms cannot drift unnoticed.
    4.  **A new code path that starts a scrape adopts the gate** (Rule 2 or Rule 3) in the same
        change. Paths that only *process* an already-started run (`stale-job-sweep.ts`, the Apify and
        Bright Data result handlers) do not start one and are exempt.
    5.  **Distinct from AD-31's "curator-typed".** That predicate answers "was this post authored by
        an organizer?" and deliberately counts `AWAITING_APPROVAL` curators; this one answers "may we
        scrape this account?". Do not reuse one for the other.
    6.  **Amended 2026-10-20 by AD-41 Rule 6: a pending classification is not scrapable.** Rule 1's
        `NULL` case narrows to "never classified **and** never requested"; an account with
        `classification_requested_at` set and status still `NULL` is not scrapable until it settles.
        `isScrapableAccountType` takes a required third argument for this, and Rule 3's SQL form and
        its test gain the same dimension. The classification worker and the moderator-resolve path
        (AD-41 Rule 7) join the entry points that adopt the gate.
    7.  **Amended 2026-10-31 (FIND-110): the two paths that fetch ONE post by URL adopt the gate.**
        The moderator re-extract rescrape (`startPostReextractionPreview`) and
        `extractEventDataFromUrl` start a scrape although they scrape no account, and PRD 3.16 says a
        personal or awaiting-approval account is never scraped. Both call `isScrapableAccountType()`
        through `apps/backend/src/lib/scraper/post-scrape-gate.ts`: a stored post is gated on its
        owning account **before** the scrape; an unknown URL has no account to look up first, so the
        account the scrape returns (`ownerUsername`) is looked up **after** it, and a known
        non-scrapable account refuses the result (no job, no caption copy; the refused scrape is
        recorded against the re-extract cooldown). A stored post with a caption still previews
        without a scrape; with none, the caller gets `ACCOUNT_NOT_SCRAPABLE`. An unknown owner
        is allowed: nothing marks it as off limits. `post-scrape-gate.test.ts` covers every
        type x status combination through both lookups. **Amended 2026-11-12 (Story 10.6):** the engine
        job `reextract-post` (AD-53 Rule 17) applies the same stored-post gate before its image refresh. A
        refused account skips the REFRESH only: no vendor call is made, the job reports
        `ACCOUNT_TYPE_NOT_SCRAPED` and still previews on the stored images (a caption we hold previews,
        as above), ending `SUCCEEDED_WITH_LIMITS`. A post that needs no refresh does not touch the gate.
        With NO caption stored there is nothing to preview from, so the job ends FAILED with the same
        reason (`ACCOUNT_NOT_SCRAPABLE` to the screen, as before); a URL that is not stored is gated on the
        owner the fetch returns, after it, exactly as the old path did, and the fetch counts toward the
        cooldown. The late-result handler gates the post's account again (hours may have passed).
*   **Enforced by:** the unit tests in Rule 1 and the lockstep tests in Rule 3. No lint or source-scan
    ratchet yet; see Deferred.
*   **Deferred:** a source-scan ratchet forbidding a raw `accountTypeStatus === ` comparison outside
    `packages/domain` and `get-scrape-targets.ts`. Revisit if a fourth scrape entry point is added or
    a gate drifts again.

---

### AD-35: Account URLs Resolve by Username, Never by `account_id`

*   **Binds:** the account page route `apps/web/src/app/[locale]/[platformSlug]/[accountId]/`
    (segment renamed `[username]`); the GraphQL query that loads it; every `accountHref` builder —
    `apps/web/src/features/events/mapper.ts` (4 sites), `subscriptions-content.tsx`; the
    `accountHref` props of `EventDetailView` and `SubscribedAccountCard` in `packages/ui`;
    BUG-059 story 1 (URL resolution by username) and `_bmad-output/specs/spec-profile-identity-unification/DESIGN.md` §3.2.
*   **Prevents:** The incident that created this AD (2026-10-18): `account_id` now holds the
    platform's numeric ID, so every link built as `/${platformSlug}/${accountId}` shows a numeric
    URL. Four copies of that template literal each need the same fix, and any future link builder
    can reintroduce the numeric form. Also prevents two units resolving one URL segment
    differently (page vs `generateMetadata`), and one account answering at several URLs.
*   **Rule:**
    1.  **The URL carries the normalized `username`** (lower-case, no `@`). `account_id` never
        appears in a URL, a link label or an `href`. It stays in GraphQL types for identity
        comparison (`isSubscribed`) and mutation arguments only.
    2.  **One builder.** `buildAccountHref(platform, username)` in `packages/domain/src/scraper/`,
        beside `getPlatformSlug`, is the only code that forms the path. `packages/ui` never builds
        account URLs; it renders the `accountHref` it is given. An empty `username` yields
        `null` (rendered unlinked), never a numeric-ID fallback link.
    3.  **One backend resolution point.** `socialMediaAccountProfileByUsername(platform, username)`
        replaces `socialMediaAccountProfileByAccountId` (the account page is its only consumer).
        Order: match `lower(username)`; only if nothing matches **and** the segment is all digits,
        match `account_id`. **Username wins** when an all-digit username equals another account's
        numeric ID; the rare collision is accepted.
    4.  **Transitional tie-break** (amended 2026-11-27, BUG-261127-3ur). While twin rows exist, a
        handle-keyed row and its numeric twin share one username. The resolver orders matches:
        (1) a row with at least one **active** subscription first (a soft-deleted subscription
        does not count); (2) then a row that has been scraped (`last_scraped_at` not null);
        (3) then numeric `account_id` first, then oldest `created_at`, then `id`; and takes one.
        The original order (numeric first, then oldest) assumed the numeric twin held the posts;
        14 subscribed usernames showed the opposite on 2026-11-27 (the subscribed, scraped handle
        row lost to an empty numeric twin). Remove this rule when BUG-059 story 4 has run and a
        unique `(platform, lower(username))` index exists.
    5.  **One canonical URL, by redirect.** The page compares the URL segment with
        the **normalized** `profile.username` (the same lower-casing `buildAccountHref` applies, so a
        stored mixed-case value cannot cause a redirect loop); any difference (numeric ID,
        upper-case, other spelling) calls `permanentRedirect` (308) to
        `/<locale>/<platformSlug>/<username>`, **carrying the incoming search params**, because the `nuqs` filters (`q`, `types`, `categories`, `view`) live in the
        query string and `permanentRedirect` does not carry it. Existing `/instagram/<numeric>`
        links therefore keep working.
    6.  **One fetch per request.** `generateMetadata` and the page share one `cache()`-wrapped
        lookup, so both resolve the segment identically and agree on `notFound()`.
    7.  **Rename and reuse.** After a rename the old username resolves nothing (404); no history
        table. Once BUG-059 story 5's stale-claimant marker exists, the resolver excludes stale
        rows.
*   **Enforced by:** a unit test on `buildAccountHref`; a Vitest source-scan ratchet failing on any
    template literal under `apps/web/src` that interpolates an `accountId` into a path; resolver
    tests (username wins, digit fallback, tie-break, not found); a page test for the 308 with
    preserved params. All added by BUG-059 story 1 (planning work does not modify source).
*   **Deferred:** `alternates.canonical` in the account page metadata (revisit if account pages get
    indexed); redirects from old usernames after a rename (revisit if rename 404s are reported).
*   **Verified:** `permanentRedirect` in Next.js App Router serves 308 outside a streaming context
    and a meta redirect inside one, throws `NEXT_REDIRECT`, and does not preserve the query string
    (Next.js docs, 2026-10-18; repo pins `next ^15.1.3`). Precedent for page-level canonical
    redirects: AD-16 / Story 3.6v in `events/[slug]/page.tsx`, which uses the 307 `redirect`.

---

### AD-40: Moderator Re-extract Is a Write-Free Preview That Never Keeps a Caption

*   **Binds:** `Mutation.previewPostReextraction`, `Query.postReextractionPreview`
    (`extraction.graphql`, `resolvers.ts`); `startPostReextractionPreview`
    (`apps/backend/src/lib/extraction/`); the `REEXTRACT_PREVIEW` mode of the manual extraction job
    (`process-manual-extraction-job.ts`, `build-reextraction-preview.ts`); `evaluateIngestionMatch`
    (`apps/backend/src/lib/ingestor/`), now shared with `processIngestionJob`; the moderator UI
    (`apps/web/src/features/moderation/`, the event detail page, Moderator → Tools → Re-extract).
    Builds on AD-30 Rules 3, 7 and 10 and the Story 4.2b manual extraction job.
*   **Prevents:** A second, divergent copy of the ingestion dedup decision that reports one thing
    while ingestion does another; a "re-extract" that creates duplicate events or overwrites a
    moderator's edits; a post caption (especially a curator caption, deliberately null in `posts`
    since Story 3.4o) outliving its use; a rescrape loop spending scraper credit.
*   **Rule:**
    1.  **Preview is write-free; Apply is the one write (amended 2026-10-31, IDEA-103).** Previewing
        writes nothing to `events`, `schedules`, `event_posts`, `event_match_candidates`, `posts` or
        `extraction_audit_logs`, and enqueues nothing. Its only writes are the job row and its result.
        (**Amended 2026-11-12, Story 10.6:** plus, for a post served by the engine job, the fresh image
        links of its refresh phase, written to `posts` through the one rule of Rule 9; nothing else.)
        Ingestion idempotency on `(post, extraction_ordinal)` (AD-30 Rule 3) skips every item the post
        already produced, so re-running ingestion can never change an existing event. The one way to
        change them is **Apply** (Rule 8): an explicit, confirmed moderator action on a finished
        preview. Any other write mode is a spine amendment.
    2.  **One decision, two callers.** `evaluateIngestionMatch(tx, message, sourcePost)` owns the
        stub rule (AD-30 Rule 10), the roundup/curator organizer discount (BUG-058, IDEA-068) and
        `findMatchingEvent`. `processIngestionJob` acts on its result; the preview reports it. The
        preview does not reimplement any part of it.
    3.  **Reuse the manual extraction job.** (**Amended 2026-11-12, Story 10.6:** EVERY preview is now the
        engine job `reextract-post` (Rule 9) and its result lives on `jobs.result_data`; a new preview no
        longer creates a `manual_extraction_jobs` row. The manual job's `REEXTRACT_PREVIEW` branch, its read
        and its Apply are kept only for rows written before the change (a 30-minute window; remove with Story
        10.9, PRD OI-4, which decides `manual_extraction_jobs` for the other callers). The shared extraction
        code is `extract-events-with-gemini.ts` and `generate-reextraction-preview.ts`.) A `REEXTRACT_PREVIEW` job runs in the AI Lambda like a
        correction job (same face blur, same key tiers, same `manual_extraction_jobs` row, owner-
        scoped to the requesting moderator), and stores a `ReextractionPreviewResult` in
        `result_data`. It reports every event of the post (not just the first), the post's
        grouping reason, each event's dedup tier, score and closest candidate, and whether its
        `(post, ordinal)` slot is already taken. No DDL. A job's `mode` is reported by
        `getManualExtractionJobStatus`; `postReextractionPreview` rejects a correction job and
        `extractionJob` rejects a preview job (NOT_FOUND), whatever the state. The post's freshly
        extracted `groupingReason` (not the stored one) decides the roundup stub in the preview.
    4.  **No geocoder or timezone calls.** The preview builds messages with empty resolved
        locations, so the venue signal is the location string only; a match that relies on
        coordinates within 150 m will score lower in the preview than in ingestion.
    5.  **Rescrape when the caption is missing or the stored image links have expired**, via
        `getScraperAdapter(platform).getPostByUrl`. (**Amended 2026-11-12, Story 10.6:** the fetch is now
        always Rule 9's: the post chain, Apify first, with its cooldown read from `job_attempts` and its
        lease; the text below describes what it replaced, and its guarantees (cooldown only when a vendor
        call ran, one fetch of a URL at a time, the AD-34 gate) are kept.) (Amended 2026-10-31, BUG-099: the rule used to be
        "only when the caption is missing"; the cover and slide URLs are hotlinks that expire, so a
        stored caption with dead links previewed a carousel from its first image at best.) A stored
        caption is never replaced by the rescraped one: an image refresh supplies only the scraper's
        fresh `imageUrl` and `additionalImageUrls`, and a blocked or failed refresh falls back to
        the stored data. `postImagesNeedRefresh` (`packages/domain/src/posts/`) decides; a post with
        no images is text-only and never triggers a scrape. The preview sends up to
        `REEXTRACT_MAX_CAROUSEL_IMAGES` (10) slides, keeps trying them when the cover link cannot be
        fetched (a cover *blur* failure stays text-only and fail-closed), and reports
        `imagesAvailable` / `imagesSent` so a shortfall is shown, never silent. A rescrape of one URL
        is limited to once per 10
        minutes (`REEXTRACT_RESCRAPE_COOLDOWN_MS`), checked against recent preview jobs; it does not
        limit previews of a stored caption whose image links are still valid. Inside the window a
        blocked rescrape reuses the usable (not expired) links the last rescrape found, taken from
        that job's payload, never from `posts`. (Amended 2026-10-31, FIND-110: one scrape of a
        URL at a time. A per-URL lease `post-url-scrape:<hash>` in `vendor_call_locks`
        (`tryClaimInFlight`, `guarded-call.ts`, TTL 60 s) covers the cooldown re-check, the scrape
        and the job-row insert, so a second request either sees the lease busy or the first one's
        row. A busy lease means no second scrape: a stored caption previews on the first run's fresh
        links, or on stored data; a post with no caption gets `SCRAPE_IN_PROGRESS`, because a caption
        is never stored and so cannot be handed to another request. `extractEventDataFromUrl` takes
        the same lease. The stored-post and by-owner scrape gate of AD-34 Rule 7 also applies.) A scrape that throws or returns nothing is recorded as an
        already-FAILED job so it counts too (a post that never scrapes cannot be retried without
        limit). An image-only post (empty caption) is not a failure. A URL that is not in the
        database is scraped, previewed without an account signal (`postStored: false`, authorship
        assumed to be the organizer's, so not a stub), and never stored.
    6.  **The caption never persists.** (**Amended 2026-11-12, Story 10.6:** a re-extract's fetched caption is held on the engine job,
        `jobs.input.held`, only between its two phases and blanked when phase 2 ends, with a sweep as the backstop: Rule 9 (a post whose caption the 30-day sweep of Story 12.8a blanked takes this same path, like any post with no stored caption). The text below
        describes the manual job's guarantee, which the engine job keeps in the same terms.) (a) A rescraped caption is held only in the job's
        `request_payload` and is **never written to `posts.content`**, for any account type. (b)
        `request_payload.message.content` is blanked as soon as the AI Lambda claims the job
        (the run works from its in-memory copy, so a timeout or crash mid-run leaves nothing), and
        again in its `finally`, on a failed start, and on the lazy stale-job failure
        (`blankManualJobPayloadContent`), for correction jobs too. The one uncovered window, a job
        inserted but never claimed and never polled, is deferred (FIND-086). (c) A stored caption of a
        non-curator post is untouched.
    7.  **Moderator only.** Both operations call `requireModerator`.
    8.  **Apply (added 2026-10-31).** `Mutation.applyPostReextraction(jobId)`, moderator only, owner-
        scoped, applies the exact extraction the moderator previewed, not a new Gemini call. The
        preview job keeps `result_data.extracted` (validated events, grouping, post title, and the
        children's-data filter's verdict, the one caption-derived fact the event builder needs; never
        the caption) and Apply nulls it. It applies once (`appliedAt`; a second call returns the first
        result), within 30 minutes of the preview finishing, only for a stored post, in ONE
        transaction (a failure rolls everything back, `APPLY_FAILED`) with the job row locked
        `FOR UPDATE`. Steps: (a) the post's `grouping_reason` and `title` are rewritten; (b) the post's
        existing events are paired to the items by name and date (`pairPostEventsToItems`,
        `packages/domain`: score at least 0.5 AND name similarity at least 0.4, so a shared date alone
        never pairs; on a tie a live event beats a deleted twin), never by ordinal, since ordinals
        sort by earliest date then name and shift when the set grows; (c) a paired event is **reused**: same id, slug, favorites, calendar
        entries, aliases; it takes the item's data through `enrichAndPromoteEvent` (an applied
        correction's fields keep their value; a schedule the new extraction no longer lists is removed
        unless a calendar entry uses it; the slug is stripped from what is passed in, so a reused
        event is never re-slugged) and is demoted to `detail_level = 'stub'` only when this post is its
        **primary** post and `resolveStubSource` says the post is a roundup or curator post. An event
        whose primary post is **another** post (typically the organizer's) is not enriched at all:
        it keeps its data, schedules and detail level and only moves this post's link to the new
        ordinal;
        (d) every other item goes through the ingestion decision and write
        (`evaluateIngestionMatch`, `writeIngestionDecision`), so a high match links to an existing
        event and a mid match queues a suggestion; (e) a live event no item matched is left as it is
        and reported. It **never deletes** an event and **never recreates** one a moderator deleted or
        merged away (PRD 3.7 "No Duplicate Re-Extraction"): an item matching one is skipped, and that
        event keeps its ordinal. No notification is sent. Events are built as extraction builds them,
        with real locations and timezones (`buildExtractedEventMessage`, shared with `processAiJob`).
        Ordinals: `(post, extraction_ordinal)` is unique on both `events` and `event_posts`, and
        `events` forbids a NULL ordinal on a primary post, so moving events are first parked at
        `PARKED_ORDINAL_BASE + n` (30000+), then given their final ordinal (`assignApplyOrdinals`),
        which skips slots still held by events that do not move and, for a new item, any ordinal whose
        derived slug a reused event, an orphan or a deleted event keeps (`events.slug` is unique).
        Applies of one post are serialized by a `FOR UPDATE` lock on the post row (taken before the
        job row's). A preview that found no events is refused (`NOTHING_TO_APPLY`): applying it would
        blank the post's title and orphan every event. The kept extraction has the privacy discards
        already applied (no private contact, no child performer names), because an unapplied preview
        keeps it on the job row until a sweep exists (see the deferred retention row). There is no
        undo; a `reextract_apply` JSON log line records the event ids touched. (Amended 2026-11-12, Story 10.6:
        Apply reads and marks the preview on whichever row holds it, `jobs` or `manual_extraction_jobs`,
        through `reextract-preview-job.ts`; its window runs from `jobs.finished_at` for an engine job.)
    9.  **The engine job `reextract-post` (Story 10.6, 2026-11-12; AD-53 Rule 17).** Every re-extract (a
        stored post with its caption, a stored post whose caption is not stored (including a post whose caption the 30-day sweep of Story 12.8a blanked to `null`), a URL not in the database) is
        a two-phase engine job that OWNS THE RESULT. Phase 1, in the Scraper Lambda: `reextractRefreshReasons`
        (pure, `packages/domain/src/posts/reextract-image-refresh.ts`) says whether a fetch is needed: the
        caption is missing, the cover link expired (or slides with no cover), a slide link expired, the cover
        is low resolution (an `s<W>x<H>` token of at most 640 in the `stp` query), or slides are unknown (no
        post type and no slide list). If one applies, the post chain fetches the post with this type's own
        order, Apify then Bright Data, inside `REEXTRACT_REFRESH_BUDGET_MS` (120 s), under the per-URL lease
        (held for the budget plus 30 s, `claimPostUrlScrape(url, ttl)`), and not within 10 minutes of a
        refresh whose vendor call ran (read from `job_attempts` by the job's input key; an attempt counts when
        its outcome is SUCCEEDED, EMPTY, TIMED_OUT or FAILED; a refusal before any call, FIND-261102-4qm, is
        OVER_QUOTA or SKIPPED and never starts it; a re-run of phase 1 for a job that already made its call
        does not make it again). For a stored post the fetch saves, through `saveRefreshedPostImages` and the
        pure `decideFreshImagesToSave`, the cover, the slides and the cover's expiry, and fills a NULL post
        type from the post URL; it never saves the caption, never an empty or SHORTER slide list over a stored
        one, never a 640 px image over a full-size one still valid. For a URL that is not stored nothing is
        saved: there is no post. Phase 2, in the AI-processor Lambda after a hand-off (AD-53 Rule 8): the same
        Gemini extraction and preview code as the manual job, and the result, `ReextractionPreviewResult` plus
        the `refresh` report, is the job's `result_data`. One run of either phase may use 270 s (`attemptCapMs`
        of the type, under both Lambdas' 300 s), so the face blur's 60 s floor holds at every image, as it did
        for the manual job.
        **The held caption (owner decision 2026-11-12).** A caption that had to be fetched (a post with none
        stored, a URL) is HELD on the job (`jobs.input.held`, with the fetched cover, slides and owner handle)
        ONLY between the two phases. Phase 2 blanks it in its `finally` (success, expected failure, throw),
        `sweepHeldPostRetention` blanks any that outlived the job (an expired or cancelled one, a dead Lambda)
        or the 30-minute window, and the start path blanks the one of a job it cancels. It never reaches
        `result_data`, `job_attempts`, an error message, a log line (an unexpected error is rethrown by name
        only) or the GraphQL output; the late-result handler reads only the image list of a record.
        **Endings.** With the caption stored, no refresh problem fails the job: the preview continues on the
        stored images and the job ends SUCCEEDED_WITH_LIMITS with the reason (`COOLDOWN`,
        `ACCOUNT_TYPE_NOT_SCRAPED`, `REFRESH_IN_PROGRESS`, `POST_UNAVAILABLE`, `NO_PROVIDER_REACHABLE`,
        `PROVIDER_OVER_QUOTA`, `TIMED_OUT`, or `REFRESH_DID_NOT_HEAL_IMAGES` when a provider answered but saved
        nothing and links stay expired) and a plain message; the report names the outcome, why a fetch was
        due, whether links were saved, whether a late result is pending, when a retry is possible and how many
        stored links are still expired (the banner is Story 10.6a). With NO caption stored, the same refusals
        end the job FAILED with the reason, mapped to the codes the screen already reads
        (`ACCOUNT_NOT_SCRAPABLE`, `RATE_LIMITED`, `SCRAPE_IN_PROGRESS`, `SCRAPE_FAILED`). The job never WAITS
        for a Bright Data snapshot: one that outlives the budget is linked to the job (AD-53 Rule 16) and the
        type's late-result handler saves its links (after the AD-34 gate again) through the same writer,
        answering `NO_CHANGE` so a finished or expired job is never revived. **Starting.** The input is
        `{ postId }` (key the post id) or `{ url }` (key the platform identity), so a second click joins the
        open job, EXCEPT an admitted, open job with no write to it for 5 minutes, which is cancelled (plain
        reason) and replaced by a fresh job; the rule is in the re-extract start path, never `admitJob`, and a
        job still waiting for a place is never replaced. An unapplied job's `extracted` is cleared past the
        30-minute window by the job-engine sweep. The moderator operations are unchanged and read whichever row
        holds the preview.
        **The per-image report (Story 10.6a, show the Re-extract progress, the missing-images banner and Retry, 2026-11-13).** Phase 2 also
        writes `result_data.images` (one `{ position, role, state }` for each image the post lists after the file-name de-duplication,
        position 0 the cover, state `READ`, `NOT_READ_EXPIRED`, `NOT_READ_UNAVAILABLE` or `NOT_SENT_OVER_CAP`; never a URL) and
        `result_data.imageCap` (the slide cap the request used) beside `imagesAvailable` and `imagesSent`. They reach a screen only as the
        moderator-only `Job.refresh` (AD-53 Rule 18), so the banner can name the missing images and a carousel longer than the preview cap
        gets its own line and no Retry; a job finished before Story 10.6a has neither and the banner shows the counts.
    10. **Stored vendor data before any scrape (owner decision 2026-12-27).** Every re-extract reads what Apify or
        Bright Data already delivered for the post before it asks for the post again (`stored-vendor-post.ts`): our copy
        of the run's dataset (`scraper_actor_runs.raw_output`), then, for a run with no copy, the vendor's dataset. A
        caption found there is used instead of fetching one (held on the job as in Rule 9, never written to `posts`),
        and image links found there that are still live are saved through `saveRefreshedPostImages`. A scrape is made
        only for slides the stored data cannot give, and its caption is used only when no stored data has one; the
        cooldown and the lease apply to a scrape only. The AD-34 gate comes first: a post of an account that is not
        scraped has no dataset read for it. This replaces "the caption is missing" as a reason to fetch in Rules 5 and
        9. **The moderation bridge's `reextract` queue** (`docs/infrastructure/9-reextract-bridge.md`) is a second
        caller of the preview and of Apply: a moderator's AI session writes the extraction itself from the images, with no Gemini call, and
        a GitHub Actions workflow runs it as that moderator.
*   **Gotcha, recorded because it bit this work:** drizzle/postgres.js stores a jsonb column
    written from a JS object as a jsonb **string** holding the JSON (`events.links`,
    `manual_extraction_jobs.request_payload`). Raw SQL over such a column must unwrap it
    (`col #>> '{}'`) first; `jsonb_set` and `->>` on the raw column fail or return NULL. Read and
    write through Drizzle, which unwraps and re-encodes consistently.
*   **Considered and rejected:** an apply mode that replaces events (soft-deleting a post's events and
    recreating them risks favorites, calendar entries and slugs; Rule 8's Apply reuses them instead); writing the rescraped caption to `posts.content` and
    purging it afterward (a crash between the two leaves a curator caption stored; holding it only
    in the job payload leaves nothing to purge); a new table for previews (the job table already
    carries owner scope, status and result); a cooldown on every preview (a moderator re-checking
    after a prompt fix would be blocked, and Gemini quota is already governed by the key gateway).

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epics 11 and 12 (Stories 11.7, 11.8, 12.1); registration options BUILT by Story 12.1 (2026-12-02), the rest NOT YET BUILT:** The re-extract preview runs the post-extraction call (AD-60), the composer (AD-59) and shows stages, display flags, tiers and registration options, persisting none of them until apply (**built, Story 12.1:** `ReextractionPreviewEvent.registrationOptions` is computed write-free from the same message, shows the host only and a masked phone (always `null` until Story 12.8), never a URL or a number, and Apply writes exactly the drafts the preview stored in `extracted.registrationOptions`; a preview finished before the story has none and Apply then writes none); apply calls `computeDisplayFlags` and the composer through the shared write path.

---

### AD-41: Subscribe Returns Fast — Classification and the First Scrape Run Off the Request Path

*   **Binds:** `subscribeToAccount` (`apps/backend/src/lib/subscriptions/subscribe-to-account.ts`);
    `classifyAccountType` (`apps/backend/src/lib/accounts/classify-account-type.ts`); the scraper
    Lambda handler (`apps/backend/src/lambdas/scraper.ts`) as the worker host; a new invoke seam
    beside `apps/backend/src/lib/aws/invoke-ai-processor.ts`; `resolveAccountTypeClassificationReview`
    and `triggerAccountScrape` (`apps/backend/src/schema/resolvers.ts`);
    `social_media_account_profiles` (`packages/database/schema.ts`, two new columns, see Rule 3); `apps/infrastructure/lib/festgrid-backend-stack.ts` (invoke grant, function-name
    env, the 5-minute scraper tick); the GraphQL `isClassificationInProgress` field and its UI;
    AD-34 (amended by Rule 6 here). Builds on the in-flight fix on branch
    `claude/classification-failure-persistence` (atomic settle write, shared scrape-plan decision,
    scrape on moderator resolve), which this AD does not redo.
*   **Prevents:** The incident that created this AD (2026-10-19, prod account `infokonsermusik`):
    classification ran inside the 28 s API Lambda; a slow Apify lookup (25 s) left ~1.6 s for the
    failure write, the profile `UPDATE` landed, the Lambda was killed before the review-row
    `INSERT`, and the account sat `AWAITING_APPROVAL` with no moderation row — never retried, never
    scraped, invisible. Five more claims were abandoned the same way on 2026-10-16 and are being
    scraped unclassified. Also prevents two units diverging on **who claims, who counts attempts,
    who writes the terminal state, and who may start the first scrape**, and prevents a
    possibly-personal account being scraped while it is still being classified.
*   **Rule:**
    1.  **Subscribe never classifies.** `subscribeToAccount` upserts the profile (unchanged), then —
        if `account_type_status IS NULL AND classification_requested_at IS NULL` — stamps
        `classification_requested_at = now()` with a conditional `UPDATE` (concurrent subscribes stamp
        once), creates the subscription, and fires the worker invoke best-effort. No Apify, no
        Gemini, no capacity check, no scrape on this path; the subscription always succeeds. An
        invoke failure is logged and swallowed: the stamp is the durable intent, the sweep (Rule 5)
        is the backstop. `ScraperCapacityExceededError` is no longer thrown on the subscribe path.
    2.  **Hand-off is an async Lambda invoke — a scoped exception to the SQS rule.** The API Lambda
        calls a reassignable seam (`invokeClassificationWorker(functionName, payload)`, 202-checked,
        lazy SDK import, same convention as `invokeAiProcessor`, Story 4.2b) with
        `InvocationType: 'Event'` and `{ jobType: 'classify-account', profileId, actingUserId }`. The
        payload is a hint: the worker reloads the profile and decides from database state only
        (`actingUserId` excepted: it picks whose Gemini key is tried first, as `classifyAccountType`
        does today, falling back to the AD-10 system key; a sweep re-drive has no acting user and
        passes an empty list, so it uses the system key only and never spends another subscriber's
        key). This exception covers this one user-facing, latency-sensitive hand-off; the scraping, AI and
        ingestion legs stay on their queues. Lambda async invokes retry a function error twice by
        default and drop the event after that unless a destination is set (verified 2026-10-20), so
        **the worker is written as if an event can arrive more than once**, and the scraper Lambda's
        event-invoke config is **not** changed (it also serves the daily batch and the 5-minute
        tick). The CDK stack grants the API Lambda invoke on the scraper Lambda and passes its
        function name as an env var, mirroring `AI_PROCESSOR_FUNCTION_NAME`.
    3.  **One worker, one atomic claim, one attempt counter.** The worker is a `jobType:
        'classify-account'` branch of the scraper Lambda (300 s), the `hasJobType` pattern already
        used for `poll-and-drain`. Two new columns: `classification_requested_at` (timestamptz,
        null) and `classification_attempts` (integer, not null, default 0); the existing
        `classification_claimed_at` stays the claim. Order, fixed: (a) load the profile and exit
        unless `account_type_status IS NULL AND classification_requested_at IS NOT NULL`;
        (b) check provider capacity — none available → exit **without** a claim and **without**
        spending an attempt (a deferral; the sweep retries); (c) one conditional `UPDATE` takes the
        claim **and** increments `classification_attempts`, `WHERE` status is still `NULL`, requested
        is set, `classification_attempts < 3` and the claim is null or older than the TTL, `RETURNING`
        the row — no row means someone else has it, exit; (d) classify; (e) settle per Rule 4.
        `ACCOUNT_CLASSIFICATION_CLAIM_TTL_MINUTES` default changes from 30 to 10 — the claim now
        belongs to a 300 s worker, not a 28 s request.
    4.  **Outcomes, and every settle is atomic.** Any write that moves `account_type_status` off
        `NULL` is **one transaction** that also writes the review row when the outcome needs one —
        never one without the other — and is conditional on the status still being `NULL`, so a late
        worker can never overwrite a settle that already happened. (i) Confidence ≥ 0.7: `CONFIRMED` + type + score, claim cleared,
        then Rule 7. (ii) **Definitive** non-confirm — low confidence, or "profile not found":
        `AWAITING_APPROVAL` + an open `account_type_classification_reviews` row, no retry. (iii)
        **Transient** failure — timeout, Apify blocked/busy, Gemini error or busy key, response-parse
        error: release the claim (`classification_claimed_at = NULL`), leave the status `NULL`; the
        attempt stays spent and the sweep re-drives. (iv) On the **final** attempt
        (`classification_attempts = 3`) a transient failure is treated as definitive: it writes
        `AWAITING_APPROVAL` + a review row carrying that failure's own reason. A worker that **dies**
        on its last attempt leaves an expired claim; the sweep writes the terminal row (Rule 5).
        **Invariant:** every account with `classification_requested_at` set reaches `CONFIRMED`, or
        `AWAITING_APPROVAL` with an open review row, in bounded time — it can never sit in limbo
        silently.
    5.  **The sweep rides the existing 5-minute prod scraper tick** (the `poll-and-drain` EventBridge
        rule since FIND-034; no new rule). On each tick, two indexed queries: (a) **re-drive** —
        status `NULL`, requested set, attempts `< 3`, claim null or expired → invoke the worker for
        each (bounded per tick); (b) **abandon** — status `NULL`, requested set, attempts `≥ 3`, claim
        expired → one transaction writing `AWAITING_APPROVAL` + a review row (`failure_reason`
        "classification abandoned after 3 attempts"). A partial index on
        `classification_requested_at WHERE account_type_status IS NULL AND classification_requested_at
        IS NOT NULL` serves both; the sweep is a no-op when nothing is pending. dev/staging have no
        5-minute tick (FIND-034), so the sweep runs there only on a manual invoke.
    6.  **AD-34 is amended: pending is not scrapable.** `isScrapableAccountType` gains a **required**
        third argument (whether classification was requested — required, not optional, so the compiler
        forces every caller to pass it). Scrapable iff (status `NULL` **and** never requested — a
        legacy account) **or** (`CONFIRMED` and `ORGANIZER_VENUE_EVENT` / `CURATOR_GUIDE`). The batch's
        SQL form adds `classification_requested_at IS NULL` to its `NULL` branch and its every-combination
        test gains the new dimension. AD-34 carries a pointer (its Rule 6) so a reader of either AD
        finds the other.
    7.  **One path starts the first scrape.** A single backend function — the shared scrape-plan
        decision (initial 7-day window vs incremental, plus the in-progress check) extracted from
        `triggerAccountScrape` by the in-flight fix, then `triggerScrapeForAccount`, gated by
        `isScrapableAccountType` — is called by (i) the worker right after `CONFIRMED` and (ii)
        `resolveAccountTypeClassificationReview` right after its commit. Neither re-derives the
        decision. A trigger failure is logged and never fails or rolls back the settle or the
        resolve; the daily batch is the backstop. Extraction follows unchanged (scrape → webhook /
        ingest → `autoEnqueueNewPost` → `AIProcessingQueue`); this AD does not alter that leg.
    8.  **Pending is a computed flag, not a status.** GraphQL `isClassificationInProgress: Boolean!`
        = `account_type_status IS NULL AND classification_requested_at IS NOT NULL`, computed beside
        `isScrapeInProgress`. No new `account_type_status` value, so AD-34's enum and every gate call
        site keep their meaning. The UI shows "Classifying…" and polls with a bound (the pattern of
        `posts-select-content.tsx`'s `isScrapeInProgress` polling, a longer bound than its 60 s),
        then stops; `AWAITING_APPROVAL` keeps its existing moderation wording ("Classification
        Pending / pending moderation review") — two states, two wordings. The manual "scrape now"
        control is disabled while the flag is true, because the gate (Rule 6) would answer it with
        `FORBIDDEN`.
    9.  **Local dev and tests.** With no function name configured, the invoke seam runs the worker
        inline, fire-and-forget (mirroring `scrapeInlineFallbackEnabled` in `triggerScrapeForAccount`);
        tests replace the seam through its setter.
    10. **Existing rows.** The migration adds the columns and the partial index, and backfills
        `classification_requested_at = now()` and a cleared claim on `NULL`-status profiles that carry
        a `classification_claimed_at` (the five abandoned 2026-10-16 claims), so the sweep classifies
        them and — with Rule 6 — they stop being scraped until it does. Profiles with no claim stay
        legacy (`requested_at` NULL, scrapable). The orphan `AWAITING_APPROVAL`-without-a-review-row
        profile (`infokonsermusik`) is repaired by hand SQL, not by the migration.
    11. **Twin-profile merge carries the new state.** `merge-account-profiles.ts` (BUG-059)
        reconciles classification state between a survivor and its twin; it treats
        `classification_requested_at` and `classification_attempts` as part of that state. If the
        survivor is still `NULL` and the twin is pending, the survivor inherits the request, so a
        merge can neither strand an account in "pending" nor silently make a pending one scrapable.
*   **Enforced by:** `isScrapableAccountType` unit tests over every input combination (100%,
    `packages/domain`); the `getBatchScrapeTargets` lockstep test with the new dimension (AD-34
    Rule 3); worker tests for the capacity deferral (no claim, no attempt), the claim race, the
    attempts bound, definitive vs transient, and settle atomicity (a failing review insert leaves
    the status `NULL`); sweep tests for both queries; a `subscribeToAccount` test that nothing in
    the subscribe path calls Apify or Gemini and that an invoke failure is swallowed; a CDK test for
    the invoke grant and env var (`festgrid-backend-stack.test.ts`). The invariant is also checkable
    by one SQL query that must return zero rows: profiles `AWAITING_APPROVAL` with no open review
    row, plus profiles with requested set, status `NULL`, attempts `≥ 3` and an expired claim.
*   **Considered and rejected:** a new `ClassificationQueue` + DLQ (prod consumers drain only every 5
    minutes since FIND-034, so classification would start up to 5 minutes after subscribe, and it
    adds a queue, DLQ, rule and docs); reusing `ScrapingQueue` with a job type (couples
    classification to the scrape drain loop and DLQ; today's messages carry no type field); a
    `CLASSIFYING` status value (widens the enum across every AD-34 call site); the API taking the
    claim as today (a failed invoke would hold the claim until its TTL, and there is nowhere to
    count attempts); retry-until-success (no terminal state — the original bug class); keeping the
    capacity error on subscribe.
*   **Deferred:** the sweep's per-tick batch size and the UI poll bound (story-level numbers); the
    classification lookup timeout inside the worker (bounded by the worker's 300 s;
    `PROFILE_LOOKUP_TIMEOUT_MS` and its 28 s guard keep governing the synchronous API paths); a
    sweep in dev/staging (Rule 5); alerting on the invariant query (revisit if the sweep ever
    abandons an account in prod); an on-failure destination for the async invoke (the stamp plus
    sweep already make a dropped event recoverable, so none is needed yet).
*   **Follow-ups this AD creates (for `bmad-form-epics` to cluster):**
    1.  **Mechanism story** — the two columns, partial index and backfill migration; the invoke
        seam + worker branch + claim/attempt logic; CDK grant and env var; the claim-TTL change
        (Rules 2, 3, 9, 10).
    2.  **Subscribe + UI** — `subscribeToAccount` reduced to stamp-and-invoke, `isClassificationInProgress`,
        the "Classifying…" state and bounded poll (Rules 1, 8). Supersedes the fail-soft catch added
        to `subscribeToAccount` by the in-flight fix.
    3.  **AD-34 gate amendment** — the domain function, the batch SQL and the test dimension
        (Rule 6); must ship with or before story 1's backfill, or newly requested accounts are
        scrapable while pending.
    4.  **Sweep** — the two tick queries and the terminal write (Rules 4(iv), 5).
    5.  **Docs** — `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md`
        (the API → scraper async-invoke edge and the sweep) in the same change as story 1
        (CLAUDE.md §4); the `project-context.md` rule added with this AD is updated by the same story.
*   **Amended 2026-11-11 (pointer to AD-53):** follow-up 1, the classify-account mechanism story (columns, invoke
    seam, worker branch, claim and attempt logic, CDK grant), is implemented THROUGH the generic job engine of AD-53, not as
    a classify-account-specific build: one record, one registry, one worker for every long vendor-backed action. Story 10.7
    moves `subscribeToAccount`'s classification onto it, and is where Rule 1 ("the subscription always succeeds") is amended
    for an account that is not found, is private or has no reachable provider (PRD FR126, FR122). Rules 1 to 11 otherwise
    remain accurate descriptions of the classify-account behaviour the engine will host.

---

### AD-44: EventCategory Is a Closed Subject Taxonomy With One Definitions Source

*   **Binds:** `EventCategory` (`packages/shared-types/src/index.ts`); a new definitions module beside
    it (`event-category-definitions.ts`, Rule 3); the single glossary renderer and the two prompts
    that list categories to Gemini (`apps/backend/src/lib/ai-processor/build-gemini-request.ts`,
    `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts`);
    `transformGeminiResponseToEventInfo` (`packages/domain/src/events/`); the GraphQL `EventCategory`
    enum (`apps/backend/src/schema/events.graphql`) and the **committed** codegen outputs (web
    `generated/graphql.ts`, backend `generated/resolvers-types.ts`); `apps/web/locales/en.json` and
    `id.json`; FilterHub and the correction dialog (both list categories from an enum); the
    `schema.ts` `eventCategoryEnum` pgEnum and its migrations (declared, used by no column —
    `events.categories` is `text[]`); `packages/database/seed.ts` and `seed-volume.ts`; the PRD
    `EventCategory` block; stored category values (Rule 6). Interacts with AD-1 (enum filters), AD-6
    (i18n) and AD-42 Rule 7 (interests refine categories, `[PROPOSED]`, on branch
    `claude/ecstatic-shannon-e8eh9h`, not merged — its "18 values" becomes 20 when both land).
*   **Prevents:** Two units tagging the same post differently because the model saw only enum
    *names*. A second `OTHER` under a vague name ("lifestyle"). Two sibling categories claiming one
    subject (gadgets vs `TECHNOLOGY`) with no stated boundary, which splits filter recall. A category named for a *form*
    (shopping, promo, market). A bare ambiguous noun ("tool"). Two boundary rules that contradict
    each other (property is both a consumer sale and an investment). The extraction prompt and the
    AI-filter prompt using different synonyms for one category (filter maps "properti" to a category
    extraction never assigns, giving zero results). A taxonomy change merging green with a stale
    source (generated output, pgEnum, seed, locale). A removal or rollback silently dropping stored
    values.
*   **Rule:**
    1.  **A category is a subject domain, including that domain's product promotions.** The form of
        an event (promotion, market, festival) is `EventType`'s job and is never a category. A
        category must be a bounded subject a user would filter on; catch-all names (lifestyle,
        general, misc) and bare ambiguous nouns are refused. **Categories are defined by subject
        matter, never by who attends:** none is defined by gender, age or eligibility (that is AD-42
        `tracks`/`eligibility`, `[PROPOSED]`). `BUSINESS_AND_NETWORKING` is defined by its subject
        matter — trade, B2B, networking, entrepreneurship — not by the audience's identity.
        Property and investment belong to `FINANCE_AND_INVESTMENT` (Rule 3).
    2.  **Cardinality and `OTHER`, `[AMENDED 2026-10-24, owner-directed]`.** A post is never collapsed
        into `OTHER` to save tags. The prompt asks the model to name **every** category whose subject
        the post states, headline subject first; when the post lists *distinct events* (different
        date or venue) it emits one event each, through the existing multi-event extraction, rather
        than stacking their subjects on one event. `OTHER` is **non-exclusive**: it means "the post
        names a subject no category covers" (added beside the real categories that do apply) or, alone,
        "no category applies" / "no valid value". `transformGeminiResponseToEventInfo` enforces a
        **safety cap of 6 real categories** (`OTHER` does not count against it): filter to valid
        values, dedupe, move `OTHER` last, truncate real categories in model order to 6 (a truncation
        is logged as a structured line, never silent), and fall back to `[OTHER]` on an empty list.
        The cap is a runaway guard, not the target: a 4-subject mall sale carries 4 categories. A
        value outside the enum fails the extraction schema's Ajv validation and the **whole
        extraction is dropped** (`process-ai-job.ts:158-164`); it does not fall back to `OTHER`.
        *Supersedes the original "at most 4, `OTHER` exclusive" rule, whose collapse of a
        multi-subject post to `OTHER` lost every subject the post stated.*
    3.  **Membership, `[ADOPTED, user-directed 2026-10-23]`:** `HOME_AND_LIVING` (EN "Home & Living",
        ID "Rumah Tangga & Interior"), `FASHION_AND_BEAUTY` (EN "Fashion & Beauty", ID "Fashion &
        Gaya", owner's choice) and `FINANCE_AND_INVESTMENT` (EN "Finance & Investment", ID "Keuangan &
        Investasi", owner-directed 2026-10-23; "trading" means financial trading, not commerce, and is
        deliberately not in the name) and `GADGETS_AND_DEVICES` (EN "Gadgets & Devices", ID "Gadget &
        Perangkat", owner-directed 2026-10-23) are added before `OTHER`, taking the set from 18 to 22.
        `TECHNOLOGY` keeps its name and label; in Story 2 its definition narrows to software, AI,
        startups, developer and tech-community events, hackathons and tech conferences, and consumer
        hardware moves to `GADGETS_AND_DEVICES`. The owner first declined a separate gadget category
        and reversed that once the shared definitions list (Rule 4) made two adjacent categories
        enforceable. No lifestyle or tool category exists. None of the four new values is a sensitive
        category under AD-42 Rule 8. A user-facing label is
        not a definition: the Indonesian "Fashion & Gaya" is softer than its definition (it does not
        say "beauty"), accepted by the owner; the definition, not the label, governs tagging.
        **Fifth addition, `[ADOPTED, user-directed 2026-10-24]`:** `SCIENCE_AND_ENGINEERING` (EN
        "Science & Engineering", ID "Sains & Teknik"), before `OTHER`, taking the set from 22 to 23.
        Engineering disciplines and hardware, scientific research seminars and conferences, science
        and maker expos, and invention or innovation showcases had no home and would have scattered
        across `EDUCATION`, `BUSINESS_AND_NETWORKING` and `OTHER`, each needing a workaround rule.
        It is added now, before any production deploy, because that is the cheapest moment (no
        stored events to re-extract). "Innovation" is an alias, deliberately **not** in the label:
        every startup pitch claims it and it would become a catch-all. `TECHNOLOGY` keeps its name,
        label and definition. Not a sensitive category under AD-42 Rule 8.
        **Sixth and seventh additions, `[ADOPTED, owner-directed 2026-12-21; BUILT: Story 11.27]`**
        (`sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md`, CC-261221-kjd):
        `PARENTING` (EN "Parenting", ID "Parenting") and `NATURE_AND_ADVENTURE` (EN "Nature & Adventure",
        ID "Alam & Petualangan"), after `SCIENCE_AND_ENGINEERING` and before `OTHER`, taking the set from
        23 to 25. `PARENTING` is content *for* parents (parenting seminars, pregnancy and baby classes,
        MPASI, tumbuh kembang, motherhood communities); it is a subject, not an audience (Rule 1), and
        events for children themselves stay `FAMILY_AND_KIDS`, whose definition loses "parenting
        workshops". `NATURE_AND_ADVENTURE` is hiking, camping, caving, bird watching, nature walks,
        stargazing and nature or environment education, which had no home and landed in
        `SCIENCE_AND_ENGINEERING`, `SPORTS_AND_FITNESS` or `OTHER`. Both are adopted ahead of the Rule 6
        evidence, as the earlier additions were; neither is a sensitive category under AD-42 Rule 8.
        Unlike the earlier additions they arrive after production has stored events, so active events
        are re-tagged by a targeted re-read (Rule 7 exception, Story 11.29).
    4.  **One definitions source, one renderer.** `packages/shared-types/src/event-category-definitions.ts`
        (relative imports inside shared-types are **extensionless**: it is consumed as raw TypeScript by
        Next's webpack, which cannot resolve a `.js` specifier; ratchet Check E enforces it)
        exports `EVENT_CATEGORY_DEFINITIONS: Record<EventCategory, { definition: string; aliases:
        readonly string[] }>` (one to two English sentences, at most 280 characters, never rendered in
        any UI; `aliases` are trigger terms in English and Indonesian, at least one Indonesian) and
        `CATEGORY_BOUNDARIES` (Rule 5's table, as `{ id, between, rule }`). One function
        `renderEventCategoryGlossary()` in `apps/backend` renders `NAME — definition (also: aliases)`
        lines and the boundary lines; both prompts embed its output and carry **no other prose about
        categories or category synonyms**, so extraction and filtering use the same vocabulary. The
        structured-output `enum:` lists stay `Object.values(EventCategory)` (the model API takes bare
        strings for enum values; definitions can only go in the system instruction). The per-value
        comments in `shared-types`, `events.graphql`, `schema.ts` and the PRD block become
        `// see EVENT_CATEGORY_DEFINITIONS`; they are not definitions.
        **Ratchet** (a `node:test` file in `apps/backend`, because `shared-types` has no runner;
        negative controls included): (a) every member has a non-empty bounded definition and at least
        one Indonesian alias, and the record has no extra keys; (b) every underscored token in a
        definition or boundary names a real `EventCategory` or `EventType` member; (c) each built
        prompt contains the renderer's output verbatim exactly once; (d) outside that block neither
        built prompt names three or more distinct `EventCategory` values. It checks the rendered
        prompts, not a source grep, because the prompt files legitimately keep
        `Object.values(EventCategory)` for response schemas.
    5.  **Boundaries, in this order (stop at the first that matches), rendered into both prompts:**
        1. *Named routing wins:* property and real-estate expos or seminars, KPR/mortgage, and
        stock, mutual-fund, bond, gold, crypto, forex and commodity trading or investing events →
        `FINANCE_AND_INVESTMENT`, whoever the audience (the one routing that overrides the subject-of-
        sale rule; property is an asset class, `[ADOPTED, user-directed 2026-10-23]`). Cars and
        motorcycles stay `AUTOMOTIVE`, art collecting stays `ARTS_AND_CULTURE`, and furniture, décor
        and appliances stay `HOME_AND_LIVING`; a home expo that also lists properties may carry both
        categories, headline first. 2. Otherwise the
        **subject of what is sold or shown** decides a consumer-facing sale, bazaar, expo or promo; a
        trade-day/public-day split does not change the subject. 3. Add `BUSINESS_AND_NETWORKING` only
        when the post states a trade, buyer, B2B, franchise, supplier or business-matching purpose,
        **or is aimed at tradespeople, contractors or small-business operators as business customers
        (for example a discount "untuk tukang & kontraktor") `[AMENDED 2026-10-25, owner-directed]`,
        or frames entrepreneurship `[AMENDED 2026-10-24]`** (incubated tenants "binaan", UMKM
        business-skills or "go digital" workshops, franchise or reseller recruitment), alongside the
        product categories of what is sold; "support local" or a bare "UMKM" bazaar with no
        entrepreneurship or trade framing does not count. 4. **No collapse `[AMENDED 2026-10-24]`:**
        a sale or expo whose named subjects span several categories carries each of them (up to the
        Rule 2 safety cap), with `OTHER` added only for a stated subject no category covers (for
        example a wedding expo's venue vendors); `[OTHER]` alone is for a post with no identifiable
        subject at all.
        **Boundary table:** consumer gadgets, phones, laptops, audio, cameras, wearables, gaming gear and their
        launches, promos and expos → `GADGETS_AND_DEVICES`; software, apps, AI, startups, developer
        and tech-community events, hackathons and tech conferences → `TECHNOLOGY`, and a launch whose
        headline is both a device and its software may carry both, headline first;
        esports and gaming tournaments → `HOBBIES_AND_INTERESTS` `[default; owner may prefer
        SPORTS_AND_FITNESS]`; furniture, appliances, décor, interior, housewares, home improvement and
        tools sold to consumers or tradespeople (tukang, kontraktor) → `HOME_AND_LIVING`; machinery
        for factories or production lines → `BUSINESS_AND_NETWORKING`; car and motorcycle accessories
        and tools → `AUTOMOTIVE`; plants — collecting, contests, breeding, gardening →
        `HOBBIES_AND_INTERESTS`, decorative planting sold as home décor → `HOME_AND_LIVING`, tag the
        headline only; fashion, sneakers (also sport-branded), barbershop, grooming, skincare and
        cosmetics → `FASHION_AND_BEAUTY`, but clinical aesthetic treatment → `HEALTH_AND_WELLNESS` and a
        participatory sport event (fun run, tournament) keeps `SPORTS_AND_FITNESS` as the headline,
        with `FASHION_AND_BEAUTY` a valid co-tag when a shoe or apparel launch is stated
        `[AMENDED 2026-10-24]`; batik, tenun and wastra heritage events → `ARTS_AND_CULTURE` (plus
        `FASHION_AND_BEAUTY` only when a runway or apparel sale is the headline); wedding, bridal and
        similar services expos → every subject category the post names (for example `FASHION_AND_BEAUTY`,
        `HOME_AND_LIVING`, `FOOD_AND_DRINK`) plus `OTHER` for uncovered services such as venues
        `[AMENDED 2026-10-24]`; engineering (civil, mechanical, electrical, robotics, IoT), scientific
        research seminars and conferences, science and maker expos, and invention or innovation
        showcases → `SCIENCE_AND_ENGINEERING`, while software, AI, startups, developer events and
        hackathons stay `TECHNOLOGY`, a science olympiad or school or university science competition
        carries both `EDUCATION` (an academic contest) and `SCIENCE_AND_ENGINEERING` (its subject is
        science) `[AMENDED 2026-10-25, owner-directed]` while non-science academic contests stay
        `EDUCATION` only, and machinery sold to factories stays `BUSINESS_AND_NETWORKING`;
        `[BUILT: Story 11.27, owner-directed 2026-12-21]` content for parents or parents-to-be →
        `PARENTING`, events for children themselves stay `FAMILY_AND_KIDS`, a family event with a talk
        for parents may carry both; hiking, camping, caving, bird watching, nature walks, stargazing and
        nature or environment education → `NATURE_AND_ADVENTURE`, while a competitive or scheduled sport
        (trail run race, MTB race) keeps `SPORTS_AND_FITNESS` as the headline with `NATURE_AND_ADVENTURE`
        a valid co-tag, a commercial tour stays `TRAVEL_AND_TOURISM`, and a clean-up held as a cause may
        add `CHARITY_AND_CAUSES`; a research seminar, conference or science expo stays
        `SCIENCE_AND_ENGINEERING` even on ecology or astronomy, and a public nature walk, stargazing
        night or environment class is `NATURE_AND_ADVENTURE`, not `SCIENCE_AND_ENGINEERING`.
    6.  **Adding a value touches this closed source register in one change,** and the tests fail if
        any machine-checkable item is missing: the `EventCategory` enum; the definitions record and
        boundary table; the SDL enum; the committed web and backend codegen outputs (checked by
        asserting each enum member appears in them); `en.json` and `id.json` (exact key equality with
        the enum, non-empty values — today's check uses `arrayContaining` and passes with stale keys);
        every seed `categories` string being a member (`seed.ts`) and `seed-volume.ts` deriving from
        the enum; the golden category corpus (Rule 8). Reviewed by hand and listed in the story
        checklist: the PRD block, `project-context.md`, and the four prose comments (Rule 4). The
        Story 0.34 tests cover only the SDL and `en.json`; the rest are new checks. **The pgEnum is
        retired, not extended:** `eventCategoryEnum` is deleted from `schema.ts` and a migration drops
        the unused type with `DROP TYPE IF EXISTS "event_category"` (no `CASCADE`, so it fails loudly
        if anything depends on it). The `drizzle-kit generate` output must be checked for the
        `meta/` journal and snapshot. Evidence for a *new* value, measured over events extracted
        at or after `taxonomyEffectiveFrom` (Rule 7): at least 50 events whose headline subject the
        model could not place, from at least 3 distinct accounts, and the subject at least 2% of events
        — all three together, on a hand-read sample. Rule 3's two additions are adopted by the owner
        ahead of that evidence, and the exit criterion that would reverse them is the same measure
        falling below half the threshold after 90 days.
    7.  **Rollout and taxonomy date.** The API, AI processor and ingestor Lambdas deploy separately, so
        a writer can emit a value a reader cannot serialize for a short window. Accepted because the
        effect is bounded: an unserializable value nulls that event's whole `categories` list
        (`[EventCategory!]`) with a masked error, not the row, and heals when the deploy completes.
        `taxonomyEffectiveFrom` is **not yet set**. Story 0.53's register change is implemented and committed but not
        deployed to any environment running live extraction (only a local sandbox-DB migration was applied).
        Whichever deploy actually ships Story 0.53's code (API, AI processor and ingestor Lambdas) to production
        must record the real deploy date here, in place. No Rule 6 evidence query has a valid window, and none
        may run, until that date is recorded. No mass
        re-extraction and no backfill; existing events keep their tags. **Exception
        `[PLANNED: Story 11.29, owner-directed 2026-12-21]`:** for `ACTIVITY` (Rule 11), `PARENTING` and
        `NATURE_AND_ADVENTURE`, the active events of three narrow target groups (`COMPETITION` with a
        participatory cue, `FAMILY_AND_KIDS` with a parenting cue, `SCIENCE_AND_ENGINEERING` with a nature
        cue) are re-read locally after the change is deployed, through the Story 0.55 harness with the
        owner's go-ahead per apply; a stored value is removed only when the re-read both drops it and
        carries the new value. The moderator re-extraction
        preview and manual extraction will adopt the new definitions as they are used; that is
        expected. The Archive page keeps old events visible, so the facet is sparse for older events;
        accepted.
    8.  **Removing, renaming or narrowing a value is a two-phase data change.** Phase 1: keep the value
        in the SDL marked `@deprecated`, accept it as an alias in the transform, and migrate every
        stored place: `events.categories`, `widgets.filters`, `ai_event_filters.resolved_filter`,
        `corrections.proposed_data`, `manual_extraction_jobs.result_data`, in-flight queue messages,
        the `categories` URL parameter (sanitise in FilterHub and the AI-filter hook) and any analytics
        property. Phase 2: drop it from the SDL, enum and locales. A rename states its mapping in the
        AD. Rolling back after a row carries a new value is the same problem: clean those rows first.
        Stored filters have two shapes (flat and a recursive tree) and an unknown leaf is **silently
        dropped**, which broadens an embedded widget with no error. Nothing is removed by this AD.
        Narrowing `TECHNOLOGY` (consumer hardware moves out) and `BUSINESS_AND_NETWORKING` change what
        stored filters match going forward; this is accepted and not migrated.
    9.  **Finer subjects are not categories.** Tools, gadgets, property, plants and the like are
        reached by keyword search today and by AD-42's interest tags (which may name a parent
        category) if that is adopted. Revisit grouping the FilterHub chips if the set passes 24.
        *(2026-12-21: Story 11.27 takes the set to 25; the revisit is backlog row IDEA-261221-sqm, not
        done with the addition; Story 11.28 checks only that the chips fit.)*
    10. **Tagging quality is measurable.** The extraction path logs one structured line per event when
        the category list was empty (fallback to `OTHER`) and when the model returned `OTHER`
        deliberately, so the `OTHER` share and the Rule 6 evidence can be computed without a schema
        change. A **golden category corpus** (the twelve Indonesian posts in
        `reviews/review-adversarial-pair.md` §2, each with `expected` and `mustNotInclude` categories)
        is committed as fixtures; running it against live Gemini is a manual or nightly step reported
        in the story, never a CI gate, and re-run whenever a definition or boundary line changes.
    11. **`EventType` is the closed form taxonomy; `ACTIVITY` is added `[ADOPTED, owner-directed
        2026-12-21; BUILT: Story 11.27]`.** The form of an event (Rule 1) is `EventType`; an event may
        carry several types. `ACTIVITY` (EN "Activity", ID "Aktivitas"): participants take part in the
        activity itself with no ranked winners (fun run, fun walk, fun bike, senam, hiking, camping,
        clean-up); when winners are ranked, `COMPETITION` is used. The shipped wording (replaced by the owner
        on 2026-12-23 after the first wording collapsed a multi-event post in the Story 11.2 gate) no longer
        says whether an event with both parts may carry both types; that is left to the model and is open
        (see Story 11.27, review round 2). It is deliberately broad (not a sport-only
        type) and has no indoor or outdoor split (a venue attribute). Its definition and its boundary with
        `COMPETITION` live in one export beside the category definitions, `EVENT_TYPE_BOUNDARIES`, rendered
        into the types line of both prompts (never into the category glossary) and scanned by ratchet
        Check B. Adding a type touches the Rule 6 register (shared enum, SDL, codegen, locales, PRD block)
        plus a `TYPE_RULES` row and a precedence position in the highlight composer (AD-59) and the AI-filter
        schema size check (the `types` leaf is an `enum` unrolled into 7 copies; the 345-value ceiling is
        never raised). The `event_type` Postgres type backs no column (`events.types` is `text[]`): it is
        neither extended nor the source of truth (retirement: backlog row IDEA-261221-4o1). Because both
        enums reach the main extraction prompt and schema by derivation, adding any value is a prompt
        change and passes the AD-61 gate with a new main fingerprint; the web offers a new value as an
        input only after the API deploy (Story 11.28).
        **Amended 2026-12-23 (owner):** the main extraction prompt and schema do not offer `ACTIVITY` (`CODE_DERIVED_EVENT_TYPES`). Code sets it from the post-extraction call's `participationMode` (`applyParticipationModeToTypes`, `packages/domain`): `move` makes the event `ACTIVITY` and removes `COMPETITION`; `compete` makes it `COMPETITION` and never `ACTIVITY`; another mode, or a failed call, leaves the types. Reason: with the type in the main prompt a post of several competitions came back as one event. The `EVENT_TYPE_BOUNDARIES` sentence stays for the AI-filter prompt only.
        **Added 2026-12-25 `[BUILT: Story 11.39]`:** `PUBLIC_SERVICE` (EN "Public Service", ID "Layanan Publik"), a notice of a public service
        (a SIM service, a road closure, a vehicle-tax discount, a toll opening), is code-derived like `ACTIVITY`: it is listed in `CODE_DERIVED_EVENT_TYPES`, so
        the main prompt, schema and fingerprint do not change; the post-extraction call returns a required boolean `publicService` (arms S and X; the
        wording follows the Story 11.38 POC), and code adds the type when it is true and removes none (a tax discount may be `PROMOTION` and
        `PUBLIC_SERVICE`; `applyPublicServiceToTypes`, `packages/domain`). The field is a matching input and is never exposed (AD-60). The second call's fingerprints
        (`secondS`, `secondX`) were recorded after the owner's AD-61 gate on the second call (2026-12-29: verdict PASS, no harm to the other
        answers, no false positive; labelled recall 6 of 12, under the 80% limit of Story 11.38, accepted by the owner); the main and tier
        fingerprints did not move. It is shown mixed with events (no list
        or ranking change). `CIVIC` (an event people attend) is unchanged and may coexist with it; the name `ANNOUNCEMENT` is not used because it is a
        stage. The web offers the value as an input (filter chips, correction form, Scout editor; Story 11.40, 2026-12-29); only the AI-filter prompt still holds it, until `IDEA-261224-oac`.
*   **Alternatives considered:** a `GADGET_AND_LIFESTYLE` category (unbounded name; overlaps
    `TECHNOLOGY`); a bare `TOOL` or `TOOLS_AND_HARDWARE` now (ambiguous, no demand evidence in the
    seed data); `SHOPPING_AND_RETAIL` (form, not subject); a separate `PROPERTY` category (property is an
    asset class inside `FINANCE_AND_INVESTMENT`); a two-level category tree (cost without a 24-value problem yet);
    relabeling `TECHNOLOGY` to "Technology & Gadgets" (offered, declined by the owner in favour of a
    separate `GADGETS_AND_DEVICES`); a source grep
    as the ratchet (the prompt files legitimately keep `Object.values(EventCategory)`); a 14-day
    deprecation clock, a docs-side source register, a FilterHub empty-state hint and a one-time
    reclassification job (all rejected as cost without a measured need); extending the pgEnum
    (rejected: no column uses it).
*   **Deferred:** `TOOLS_AND_HARDWARE` — split out of `HOME_AND_LIVING` when tool/hardware events are at
    least 2% of events extracted after `taxonomyEffectiveFrom`, **and** at least 50 events from at least
    3 distinct accounts; `PROPERTY` — split out of `FINANCE_AND_INVESTMENT` under the same
    measured gate when property events are at least 2% of events extracted after
    `taxonomyEffectiveFrom`; a moderation posture for finance events (forex, crypto and "trading
    robot" pitches are a common scam channel, so a dedicated category makes them easier to find as
    well as to flag) — not decided here, an owner and moderation question; `SHOPPING_AND_RETAIL` — not planned; a prompt version
    stamp (nothing pins prompt text today; AD-42's proposed `insight_version` makes a prompt change a
    required bump once it lands); the other 13 definitions are written in Story 1 and reviewed there.
*   **Follow-ups this AD creates (for `bmad-create-story` / `bmad-form-epics`):**
    1.  **Story 1 — definitions source, renderer, both prompts, ratchet, cardinality, metric.** Writes
        definitions correct for the **existing 18 values** and names only existing values (Rule 4
        check (b) enforces this); amends nothing for the four new values. Its interim effect on live
        extraction is real and accepted: `TECHNOLOGY` keeps its existing definition unchanged
        (gadget promos stay with it until Story 2), `BUSINESS_AND_NETWORKING` narrows to
        subject matter (and, because Rule 4 check (b) forbids naming `FINANCE_AND_INVESTMENT` here,
        keeps property and investment as an interim routing that Story 2 moves), and a consumer
        furniture bazaar tags `OTHER` until Story 2. Acceptance includes the golden corpus
        run on the 18-value set and the CC-024 reference posts.
    2.  **Story 2 — the four new values across the register (Rule 6),** retiring the pgEnum,
        widening the definitions and boundary table to name the new members, moving property and
        investment from `BUSINESS_AND_NETWORKING` to `FINANCE_AND_INVESTMENT`, moving consumer
        hardware from `TECHNOLOGY` to `GADGETS_AND_DEVICES`, `taxonomyEffectiveFrom`, and the corpus
        re-run on the 22-value set. Ships after Story 1.
    3.  **Docs** — correct the "Postgres enum irreversibility" note in `deferred-work.md`; update
        `project-context.md` as Stories 1 and 2 land (its rule is marked plan-only until then).
    4.  **Story 0.54 (follow-up, 2026-10-24) — Rule 2 amendment and the fifth addition.** Replaces the
        cap-4/`OTHER`-exclusive transform with the safety cap of 6 and non-exclusive `OTHER`, adds
        `SCIENCE_AND_ENGINEERING` across the Rule 6 register (23 values), rewrites the Rule 5.3/5.4
        and boundary lines above in the single definitions source, re-derives the golden corpus
        (fixtures 3, 5, 9, 10, 11 change) and re-runs it live, then re-runs the CC-024 regression on
        fresh image links.

---

### AD-45: A Credential-Less Agent May Act on the Moderator Queue Only Through a CI Bridge That Bounds, Attributes and Releases It

*   **Binds:** `.github/workflows/dedup-review-export.yml` and `dedup-review-apply.yml`;
    `scripts/dedup-review-apply-guard.sh`; `apps/backend/src/dedup-review-export.ts` and
    `dedup-review-apply.ts` with `lib/events/dedup-review-*.ts`; the judge, floor and caps in
    `packages/domain/src/events/dedup-review-evidence.ts` and `dedup-review-apply.ts`;
    `resolveSuggestedMatch()` and `mergeEvents()` (AD-30 Rule 9); the columns
    `event_match_candidates.resolved_via` and `event_merges.performed_via`; the GitHub environment
    `moderation` (until 2026-12-29: `dedup-review` and `dedup-review-live`); PRD 3.7 (Matching) and 3.9.3 (Moderator Tools). Design
    record: `_bmad-output/specs/ai-dedup-review/DESIGN.md`. Interacts with AD-30 Rules 7 and 9, AD-34
    (the scrape gate is a separate rule) and AD-40 (a write-free preview, unrelated).
*   **Amended 2026-12-29 (one environment, no reviewer):** on the owner's instruction every moderator workflow (the
    two here and `moderation-bridge.yml`) runs in the one GitHub environment `moderation`, limited to `master`, with no
    required reviewer. A dispatched `apply` run, live or dry, starts at once. Below, read `moderation` wherever
    `dedup-review` or `dedup-review-live` is named. This replaces every statement that a run waits for the owner's
    approval, that the approval releases the credential or is an independent check (Rules 6 and 7), and that the write
    secret sits in an environment of its own. What remains: the branch rule, the reviewed `master`, each job naming
    only its own secret (`moderation-environment.test.ts`), the floor, the caps, the kill switch and the reject and
    override variables. The override variable starts off and is turned on only while an attended session runs; the
    reject variable stays on. The owner accepted that a merge now needs no click (it can be undone with
    `undoEventMerge`) and neither does a reject (reopened by SQL only).
*   **Amended 2026-12-26:** the owner's instruction is that the moderator skills decide and escalate only what they
    cannot decide. (a) The dedup accepts that `validate` calls eligible are applied live without asking, in scheduled
    sessions too; rejects and floor overrides keep their attended rules below, and the environment's reviewer and kill
    switch are unchanged. This replaces every statement below that a live accept needs the owner's word. (b) The other
    queues (reports, default locations, account types, unprocessed payloads) use a second bridge,
    `moderation-bridge.yml`: a closed action list, an evidence hash, a per-run cap, a kill switch, writes only through
    the API's mutations, output encrypted to the caller; no reviewer is required unless the owner adds one, and the
    database does not mark those decisions as AI (`docs/infrastructure/8-moderation-bridge.md`). Its `reextract`
    queue (2026-12-27, AD-40 Rule 10) is an on-request exception: a job and environment of its own, an encrypted
    request in place of the action list, evidence hash and per-run cap, and the moderator is asked before apply.
*   **Amended 2026-11-07 (FIND-120):** the apply-side reject path below is an amendment of this AD, not a new
    AD. Each amended rule carries its own dated note. **Amended 2026-11-07 (FIND-124):** the same for the floor
    override, a decision kind that merges a pair the floor refuses. **Amended 2026-11-11:** the same for the floor's
    name rule, Rule 3.
*   **Amended 2026-12-27 (active pairs only):** on the owner's instruction, the review scans and acts on active
    pairs only. A pair whose two events are both over (the rule of `getSuggestionExpiryReason`: for each event the
    last day any schedule covers is before the run's UTC date; an event with no schedule is never over) is left out
    of the export by its query, so it never uses up the scan cap, and is counted in `finishedPendingCount`. The
    apply bridge refuses it with `both-over` for every action (accept, reject, accept-override), before the floor.
    One SQL definition serves both sides (`matchSuggestionBothOver`), pinned by a test against the domain rule.
    The bridge writes nothing for such a row: closing it stays with the expiry tool. The report queue of
    `moderation-bridge.yml` follows for what is moot: a finished event whose pending reports are all `cancelled` is
    left out (and listed in `finishedSkipped`); `dangerous` and `personal` reports are reviewed whatever the date,
    because the page stays public.
*   **Prevents:** An AI session holding database credentials. A second, divergent accept path whose
    checks differ from the moderator's. A merge made on evidence that changed after it was reviewed.
    A prompt-injected or mistaken decision merging events the deterministic rules never would. An
    unbounded run. An AI merge that cannot be told from a moderator's. A secret or private text in a
    public Actions log. Calling the approval click a review of the decisions when it is not. **Amended 2026-11-07 (FIND-120):** A
    reject recorded on evidence that changed, past its caps, or without the owner's switch. **Amended 2026-11-07
    (FIND-124):** A floor-less merge made without its own input and its own owner switch, or one the daily or an unattended review
    can reach without the owner's switch and approval (the skill's rule is prose; the switch and the approval are the gates).
*   **Rule:**
    1.  **The bridge.** An AI reviewer (the `moderator-dedup-review` skill, a cloud session with no database
        credentials) reaches the database only through two manually dispatched workflows: the **export**
        (read-only, a `READ ONLY` transaction, evidence JSON) and the **apply** (acts on ACCEPT decisions;
        **amended 2026-11-07, FIND-120:** and, when switched on, on REJECT decisions, Rule 3; **FIND-124:** and, when
        its own switch is on, on `accept-override` decisions, which merge with no floor, Rule 3). Actions never runs an LLM. Both run from `master` only, and each prints one JSON line between
        fixed markers.
    2.  **One accept path.** Every AI merge is `resolveSuggestedMatch(..., via: 'ai_skill')`: the same row
        lock, status check and journal as a moderator's accept. A source-scan test fails if the apply code
        calls `mergeEvents`, updates the table, or writes anything itself, and another fails if the GraphQL
        resolvers pass or write the flag. **Amended 2026-11-07 (FIND-120):** a reject goes through the same
        shared function (`resolveSuggestedMatch(..., 'REJECT', via: 'ai_skill')`); the source-scan test is
        unchanged.
    3.  **A floor weaker than the thresholds, strict where it matters.** The reviewer may accept only a
        `mid` pair that passes the floor: no earlier undo, an anchor a public post cannot fake alone (the
        organizer, or a shared link together with a venue match), no venue conflict, a day gap of 0 (or up
        to 90 with a shared link), every schedule of the new event covered inside that window, names that do
        not contradict (**amended 2026-11-11:** the floor reads names with its own `namesContradictForReview`, which is
        the ingestion rule `namesContradict` plus one exception: a name against the same name plus a subtitle, after a
        `: ` or a spaced dash, whose only numbers are bare, at least three digits long and not after a sequence word
        such as "Day", "Part" or "Hari ke", as "Pre-Event Webinar" against "Pre-Event Webinar: Study Abroad 101". A
        number outside such a subtitle, a bracketed qualifier, a category such as "10K", an ordinal such as "2nd" and a
        campaign number with no shared head still refuse. Ingestion's auto-link keeps `namesContradict`, unchanged).
        Evidence is recomputed server-side and compared by hash before every merge, and
        again under row locks. The reviewer never rejects, and never merges what the floor refuses (**amended 2026-11-07, FIND-124:** except as a moderator's `accept-override`, below). The same
        holds for a pair a moderator accepts in the attended decision loop (`FIND-119`): it is merged only if
        `validate` calls it eligible, and the loop offers no reject. **Amended 2026-11-07 (FIND-120):** the
        skill's own rule stands (the daily AI review never rejects), and the sentence "the loop offers no reject"
        stayed true until `FIND-121` (next paragraph). What changed is the bridge: an apply decision may carry `action: reject`
        (exactly `accept`, the default, `reject` or, since FIND-124, `accept-override`). A reject is judged on the pair's state, the evidence hash,
        the invoker and the caps, with no floor, except that a `high`-tier pair is skipped `already-high`. It is
        recorded by `resolveSuggestedMatch(..., 'REJECT', via: 'ai_skill')` under the invoker moderator:
        `status = rejected`, `resolved_via = ai_skill`, no `event_merges` row, events untouched. It locks the
        suggestion row only, is judged again under that lock, and `validate` skips it `event-already-in-run`
        when an earlier accept in the file claimed one of its events (live reports `stale-pair` or
        `stale-evidence` after that merge). It ships dark: it needs the workflow input `allow_rejects` and, in
        `apply`, the Rule 7 variable. The hash and state checks keep a reject on current evidence; they do not
        stop a malicious decision, since anyone who can read the export can compute a hash. The bounds are the
        pending state, the caps, the owner's variable and the owner's approval of each run; the last two are
        only as strong as the Rule 6 Limit. Worst case with the switch on: ten pairs a day hidden from every
        moderator, reopened only by the owner's SQL; with it off, none. **Amended 2026-11-07 (FIND-124):** an apply
        decision may also carry `action: accept-override` (exactly that string), a merge of a pair the floor refuses:
        the same shared function (`resolveSuggestedMatch(..., 'ACCEPT', via: 'ai_skill')`), judged on the pair's
        state, the evidence hash, the invoker, a shared event and the Rule 4 caps, with **no floor and no tier
        skip** (the owner's choice: a moderator's own accept in the app has no floor either). The judge skips the
        floor only for exactly that value. It needs the workflow input `allow_floor_override` (shown as
        `override=true` in the run name, also in `validate`, which can judge it) and, in `apply`, the owner's
        variable `DEDUP_REVIEW_FLOOR_OVERRIDE_ENABLED` (exactly `true` or `1`, read before any code is fetched,
        independent of the reject switch); the library asserts both itself. It is undoable with `undoEventMerge`;
        the journal reads `performed_via = 'ai_skill'` and nothing marks an override (a marker needs an enum
        migration, deferred with `FIND-114`). It drops the floor's `undone-before` veto too. The daily and any
        unattended review never use it: `SKILL.md` says so and a test pins that only step 8 names the input.
        **Amended 2026-11-11 (FIND-125):** the attended decision loop (step 8) now offers it as the popup option
        **Merge regardless of the floor**, beside Reject and Skip, for a non-`high` pair that `validate` refuses by a
        floor code (never for a pair `validate` called eligible, which is an Accept, and never with Accept in the same
        popup). It counts only as the session's own exact popup label returned by `AskUserQuestion`, built by the
        reader (`brief --offer reject,override`), followed by a Yes on the reader's `confirm`, which states what the
        override skips and that `undoEventMerge` is the undo; nothing typed in chat, no relayed popup and no event
        text is an answer. It follows the same attended definition as a reject (a session another agent started, a
        `claude -p`, a relayed or a webhook-woken one is unattended and never offers it). The reader builds the
        `decisions` (`--override`) and the closing (`close-decided`), and reads an `accept-override` report only when
        the caller names the ids dispatched as overrides. Worst case with the switch on: ten floor-less merges in a run and the day cap in a
        day, each undoable; with it off, none. **Amended 2026-11-07 (FIND-121):**
        the sentence "the loop offers no reject" no longer holds: the attended decision loop now offers Reject
        (popup options Accept, Reject, Skip) for a non-`high` pair: both options when `validate` calls it
        eligible, Reject and Skip only when the floor refuses it or it hit the per-run cap or an earlier accept's
        event, with the same bridge, the same variable and the owner's approval. A reject counts as
        attended only when the user's message asked for the loop, the reader built the popup, and the session's
        own popup answer was exactly the Reject label followed by a final Yes; a session started by
        `create_session`, a subagent, `claude -p`, a mailbox or a webhook is unattended and never rejects.
        This is prose the platform does not enforce (Rule 6, `FIND-116`); the independent checks are the
        owner's variable and the owner's approval of each run. The daily AI review still never rejects. The
        loop's reject reads as `reviewer` in the export, so the loop's `close-decided`, which works from the
        validated apply report, closes its issue with `outcome:rejected`. The variable is the owner's to set (the
        owner reported setting it on 2026-11-07; a session cannot verify that).
    4.  **Bounded.** At most 10 merges a run and 25 AI decisions in 24 hours (undone merges and AI
        rejections count), one run at a time, and a kill switch (`DEDUP_REVIEW_APPLY_DISABLED`, an
        environment variable of `dedup-review-live`) that stops apply unless it is exactly `false` or `0`.
        **Amended 2026-11-07 (FIND-124):** an `accept-override` is a merge: it counts in the per-run cap of 10 and the
        shared day cap of 25 like any other. **Amended 2026-11-12 (FIND-126):** the caps are owner-tunable. The
        variables `DEDUP_REVIEW_PER_RUN_CAP`, `DEDUP_REVIEW_PER_DAY_CAP` and `DEDUP_REVIEW_PER_DAY_REJECT_CAP` of
        `dedup-review-live` replace the defaults (10, 25 and 10) when set. Each must be digits only, a positive whole
        number, and not above a ceiling that the code owns (per run 100, per day 200, rejects 100), or the run is
        refused before any code is fetched; raising a ceiling needs a reviewed PR. The same variables are read by the
        `validate` job when they are set in the `dedup-review` environment, so a validate judges against the caps
        apply will use (apply's own variables always bind; validate sees no variable otherwise). `accept-override`
        merges keep a fixed cap of 10 a run whatever the per-run cap is, so raising it does not widen the floor-less
        path. The worst case of an unattended day is therefore the day cap, not 25; the daily review never rejects or
        overrides, so only attended decisions reach the reject cap.
        **Amended 2026-11-07 (FIND-120):** the per-run cap of 10 counts merges only; a reject never counts
        against it. The shared 25-per-24h cap counts merges (undone ones included) plus AI rejections. Rejects
        also have their own cap of 10 per 24 hours, counted from the suggestion rows (`status = 'rejected'` and
        `resolved_via = 'ai_skill'`), so an owner reopening one removes it from the count, unlike an undone
        merge. Both day checks report `per-day-cap`; a failed reject reuses `merge-failed`.
    5.  **Attributed.** The invoker is identified by the SHA-256 of the lowercased Claude account email,
        matched to exactly one active moderator, who is recorded as the actor; `resolved_via` and
        `performed_via` say the AI made it (**amended 2026-11-07, FIND-120:** a reject writes no `performed_via`;
        its `resolved_via = ai_skill` says the bridge recorded it, not who decided). This is transparency, not authentication: anyone who can
        dispatch the workflow can supply any hash. **Accepted exposures:** the hash, the run tag and the
        decisions (ids, hashes, free-text `reasons`) are public inputs and stay in logs for their retention;
        a refusal versus a clean report tells a guesser whether an address is a moderator's; the skill sends
        `reasons: []`. **Amended 2026-11-11 (decision clues):** a decision may also carry `clues`, codes of a closed
        list that are public-safe; a free-text note never travels through the bridge (a `note` key refuses the file) and
        only the moderator screen can store one.
    6.  **The gate releases a credential; it does not review decisions.** `apply`, a dry run included, runs in
        `dedup-review-live` and waits for the owner's approval, which releases the write credential. The
        approver sees ids and hashes and cannot judge a merge or a reject from them. `validate`, the skill's shadow mode,
        runs in `dedup-review` with a read-only role and needs none. An approval can come after `master` has
        moved, so `apply` refuses unless its commit is still the head of `master`. **Limit:** the gate stops
        anyone but the approver. If the AI session dispatches with a token that belongs to the one required
        reviewer, it can approve its own run through the API, so the gate does not stop that session. To make it
        real the session must dispatch as a separate account that is not a reviewer, with "Prevent self-review"
        on; until then the gate is only as strong as the separation of that token. **Amended 2026-11-07
        (FIND-120):** the reject switch (`allow_rejects` and the Rule 7 variable) is as strong as this Limit: a
        token that can dispatch, or an admin token that can edit the variable, defeats it. **Amended 2026-11-07
        (FIND-124):** the same holds for the override switch (`allow_floor_override` and
        `DEDUP_REVIEW_FLOOR_OVERRIDE_ENABLED`). It removes the floor, so the owner turns the variable on only while an
        attended session runs and off again after: with it on, a prompt-injected unattended session that dispatched
        the input would be stopped only by the owner's click on a run named `override=true`.
        **Amended 2026-11-11 (FIND-125):** the skill now dispatches that input, but only in the attended loop; the
        owner's "on only while an attended session runs" rule is therefore the window in which that loop can merge a
        pair the floor refuses, and the skill's rule 7 is prose (the platform does not enforce it), as for rejects.
    7.  **What protects the credential.** Rules 3 and 4 bound a mistaken or manipulated *decision*. They do
        nothing if the credential leaks. That is covered only to the extent these are in place: both environments
        limited to `master`; the required reviewer; no repository or organization secret or variable of the
        same name (**amended 2026-11-07, FIND-120:** this holds for `DEDUP_REVIEW_REJECT_ENABLED` too, an
        environment variable of `dedup-review-live`, off unless exactly `true` or `1`; **FIND-124:** and for
        `DEDUP_REVIEW_FLOOR_OVERRIDE_ENABLED`, by the same rule; **FIND-125:** the attended loop is the one session that dispatches the input, so the variable is on only while it runs); a reviewed `master` (the ruleset `protect-master`, since 2026-11-03: a pull request is
        required, a code owner named in `.github/CODEOWNERS` must approve a change to the workflows, `scripts/`
        and the dedup code, and force pushes and deletion are blocked; the repository admin role bypasses it
        inside a pull request, so it stops everyone but the owner and a session using the owner's token; tested
        2026-11-03: a direct push and a branch deletion are refused even for the owner, but a pull request that
        touches an owned path merges with a plain `gh pr merge`, the bypass being automatic); and
        the supply chain of the apply job (no dependency lifecycle scripts, no persisted checkout token, no
        restored cache, actions pinned by commit SHA). **The apply workflow's actions have been pinned by SHA
        since 2026-11-03.** `--ignore-scripts`
        stops lifecycle scripts only: a dependency's own code still runs when it is built (a step without the
        credential) and when the script imports it (a step with it). The read-only secret has the same exposure:
        `backup_ro` reads every table, the export holds it with tag-pinned actions (`FIND-109`), `validate` holds
        it with SHA-pinned ones, and `validate` needs no approval. **Precondition (owner decision 2026-11-01),
        met 2026-11-03:** the write secret is created only after the actions in the apply workflow are pinned
        by SHA. The owner role is already in `production` and used by other workflows without a reviewer; the
        write secret holds a different, narrower role (Rule 8), so this does not add a copy of it.
    8.  **The write role is a narrow role, not the owner role.** The secret holds `dedup_review_apply`
        (created 2026-11-03): `BYPASSRLS`, no DDL, `UPDATE` and `INSERT` only on the tables a merge changes
        (grants in `3-database.md`). The time-boxed use of the migration (owner) role that this rule first
        allowed, expiring 2026-12-31, was not taken. Its read grant is `SELECT` on the tables in `public`, with
        no `pg_read_all_data` and so no `auth` schema; narrowing that to the evidence tables is what remains of
        `FIND-114`. Rotating its password means updating one secret.
    9.  **Reversibility and audit.** A merge is undoable through `undoEventMerge` (AD-30 Rule 9), with the
        known gap that undo does not refuse when a later merge touched the winner (`FIND-113`). **Amended
        2026-11-07 (FIND-120):** a reject is not undoable in the app (a moderator's own reject is the same
        today; no un-reject exists and the only merge entry point is `resolveSuggestedEventMatch` on a pending
        suggestion). List AI rejects from the database with `status = 'rejected' and resolved_via = 'ai_skill'`
        (newest `resolved_at` first); a lost report after a live commit is checked by that listing (rejects
        write no journal row) as well as the `event_merges` listing. The owner reopens one by SQL, which lives
        in the runbook (`docs/infrastructure/7-event-dedup.md`) and never in code (**FIND-121:** this holds for a
        reject chosen in the attended loop too, so the loop asks a final Yes that names the one-way effect). **FIND-124:** a merge made by an override is undone
        like any other with `undoEventMerge`; **Amended 2026-11-11 (FIND-125):** the skill's reader reads an override
        run's report when the caller names the ids dispatched as overrides (an unannounced one is still refused with
        exit 7) and `close-decided` closes the issue with its own comment; a lost report is checked from the database
        as for any other merge. The list to
        undo from is the database's, not the log: `event_merges` where `performed_via = 'ai_skill'` and
        `undone_at` is null. Actions logs expire (90 days by default) and do not record the approver; storing
        the run id in the journal is deferred (`FIND-114`). Moderators have no screen for AI merges yet
        (`IDEA-113`).
    10. **Nothing private in a public log.** No username, account id, caption or email is read into the
        output; event text passes through as stored on public event pages; an unexpected error prints only
        its class, SQLSTATE code and a fixed hint. The job summary holds counts, the two oldest-pending timestamps (raw) and fixed reason codes only;
        the log holds the script's whole report (suggestion ids and merge ids, no more private than the public
        dispatch inputs). **Amended 2026-11-07 (FIND-120):** `action` joins the public inputs; nothing else does.
        The export's report of what became of the pairs the reviewer escalated (`skipResolved`,
        the decisions in `recentlyResolved`, the counts and the two queue ages) holds ids, statuses, timestamps and
        the `human`, `reviewer`, `system`, `unknown` class only, and sits outside `evidenceHash` (FIND-115).
*   **Enforced by:** `dedup-review-workflow.test.ts` (the workflow's text and the guard script's behavior),
    `suggested-match-resolve-ratchet.test.ts`, the domain tests of the judge and floor (100% coverage), and
    the apply library's tests against a real database.

---

### AD-46: Selected Multi-Slide Posts Are Extracted in Steps; the Continue Decision Is Code, Never the Model

*   **Binds:** `apps/backend/src/lib/ai-processor/process-ai-job.ts` and `build-gemini-request.ts`; a new pure
    decision function in `packages/domain/src/` (the table in
    `_bmad-output/specs/spec-cursor-extraction/continue-rules.md`); `MAX_CAROUSEL_IMAGES`; the AD-30 Rule 5
    payload. Spec: `_bmad-output/specs/spec-cursor-extraction/SPEC.md` (CAP-1, CAP-2, CAP-8). Evidence: `evidence.md`
    in the same folder (post `DfLcqoqj-al`: 8 of about 200 events imported).
*   **Supersedes:** AD-13 Rule 1 ("one request per post, always") and Rule 3 (the multi-call loop "rejected,
    revisit if the batched cap proves insufficient"; it did). Amends AD-30 Rule 5 ("one Gemini call per post"; the
    per-post cap of 10 events). Each carries a dated note below.
*   **Prevents:** Chunking posts that need one request (138 of the 209 over-cap posts are single-event photo
    carousels); a loop whose continue or stop is the model's say-so (the model ignored the prompt's cap of 10 in
    prior runs); two units reading the same post plan differently; a post silently losing most of its items.
*   **Rule:**
    1.  **One request stays the default.** The first request of every post is today's: the cover plus up to
        `MAX_CAROUSEL_IMAGES` slides, the caption, one Gemini call. Posts with 6 images or fewer (95%) never
        leave this path.
    2.  **The first request also returns a small post plan** (claimed item count, per-slide role, items per
        list slide, date range covered, whether more items are likely). The fields are optional in the consumer
        schema and, before shipping, are verified live against the model-facing schema (growing it once caused
        whole-request 400 INVALID_ARGUMENT; see `build-gemini-request.ts`).
    3.  **The decision is a pure function of the cursor and the step's result** (AD-47), evaluated after the first
        request and after every step, top to bottom, first match wins. The plan fields inform it (density,
        "known partial" note); they never extend the loop past the unread slides.
    4.  **Which posts continue** (the table in `continue-rules.md` is the contract): `roundup` and
        `separate-events` with unread slides chunk further while the last step added at least one new event;
        `program-lineup` and `dependent-stages` make ONE follow-up request with all remaining slides (up to 10
        images in total) because their schedules merge into one event; `single-event` with at least one event
        stops; zero events with slides remaining continues (a text-free cover is not a stop signal), at most 2
        empty steps. "New event" means not already present for the post by normalized name plus start date.
    5.  **Per-call event cap.** About 25 events per call, enforced in code, on every request including the first
        (a post cannot be known to step before its first request returns). With the kill switch on it replaces the
        per-post cap of 10 (AD-30 Rule 5, `MAX_EXTRACTED_EVENTS_PER_POST`); with the switch off the cap of 10 stays.
        A first request that reaches the cap is at risk (AD-49) and is split like any window, so no item beyond the
        cap is lost before the cursor moves past it.
    5a. **Which label decides.** The first request's `groupingReason` decides the path. Labels returned by later
        steps are logged and never stop or redirect the loop (a later 1-slide window cannot end a roundup).
    6.  **Quota trade-off recorded.** Steps multiply requests against the quotas of the keys used (AD-13's quota
        rationale still binds). AD-51 bounds the multiplication by construction.
    7.  **Amended 2026-11-09 (supersession).** AD-13 Rule 1 and Rule 3 and AD-30 Rule 5 carry a pointer to this
        AD; their text is otherwise unchanged.
*   **Enforced by:** domain unit tests that reproduce every row of the table (CAP-2); the live regression harness
    over the corpus in `evidence.md`.

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 11, Story 11.8; NOT YET BUILT:** No tier call on the stepped (cursor) path; location keywords stay per step (AD-60). Also applies to AD-51's bound.

---

### AD-47: A Step Is One Queue Message Carrying the Cursor; the Cursor Is Also Persisted; Resume Is Automatic

*   **Binds:** the AI processing queue and the AI processor Lambda (5-minute EventBridge tick,
    `pollAndDrainQueue`, the PR #180 per-message budget); `posts` (new nullable `extraction_cursor` jsonb, null when
    no chain is in flight); `extraction_audit_logs` (AD-29); `POST_EXTRACTION_CLAIM_TTL_MINUTES` and
    `enqueue-post-for-processing.ts` (Story 3.6z claim). Spec: CAP-3, CAP-7.
*   **Prevents:** A loop inside one Lambda invocation (it would outrun the per-message budget); a post left
    half-extracted until a human notices; two steps of one post running at once; a redelivered step changing
    results; readers of "the latest audit row" misreading a step row as the post's final verdict.
*   **Rule:**
    1.  **One step, one message.** Each step is a separate message carrying the cursor: post id, next slide index,
        next free ordinal (AD-48), the dedupe keys of events found by committed steps, the first request's grouping
        reason, whether the one follow-up was made, empty-step count, step count and lease nonce, window size, total
        image count, unread slides at the start, requests made so far (AD-51), resume attempts, re-scrape count and
        time, the image links for the unread slides, last observed items per slide, claimed item count. It is one
        versioned JSON type in `packages/domain`, read and written by one function. It never holds the caption (Rule 7)
        and `posts.extraction_cursor` is never exposed through GraphQL (it holds image links).
        The step must fit the budget of AD-28 and PR #180 (blur floor plus margin); a step that would start below it
        is left in flight, not run.
    2.  **Serial per post.** The next step message is enqueued only after the previous step has committed, with a
        short delay. Steps of different posts run in parallel as today.
    3.  **The post stays in progress** (`is_extracted` false, the extraction claim held and refreshed by each commit)
        until the last step. Each step writes its own `extraction_audit_logs` row. Every reader of "the latest audit row"
        (quality tooling, the moderator preview) is reviewed in the story that ships this and must read the
        post's last step or all of its rows, never assume one row per post.
    4.  **One writer, one lease.** Every write of the cursor, including the resume pass's, goes through one function
        that compare-and-sets on (step count, lease nonce). A step takes its lease by that compare-and-set before its
        first Gemini request; a copy that cannot take it, a message whose step count is older than the persisted
        cursor, and a message for a post with a null cursor, `is_extracted` true or no longer existing are dropped.
        This is how a redelivered or resumed duplicate changes nothing. The resume pass bumps the nonce, never the step
        count, so it cannot kill a live step after its side effects; a step that loses its lease stops before enqueueing.
    4a. **Commit order.** A step (1) takes the lease, (2) calls Gemini, (3) reserves its ordinal range by compare-and-set
        (AD-48), (4) enqueues its ingestion messages, (5) commits: advances the next slide, step count and the dedupe
        keys in one compare-and-set, then enqueues the next step. A crash before (5) replays the step with a fresh range;
        a crash before (3) loses nothing.
    5.  **Resume is automatic.** The tick begins with a resume pass: a post with a cursor, a claim older than the
        claim TTL, valid images and attempts left (counted in the cursor and never reset, growing delay, starting value
        6) has its next step re-enqueued from the persisted cursor. The pass reads the kill switch first (AD-51 Rule 2).
        No human step. The claim TTL must exceed one tick plus the longest step-message delay: a step that misses the
        in-tick receive waits for the next tick (the drain long-polls the receive after it enqueues a step, bypassing the
        queue-depth gate, so that is the exception). A dead-lettered copy is harmless
        because steps are idempotent (Rule 4, AD-48).
    5a. **A non-null cursor is a claim of any age.** `enqueuePostForProcessing` and the PENDING status derivation treat
        `extraction_cursor IS NOT NULL` as in progress regardless of `queued_for_extraction_at`; only the resume pass may
        reclaim it. A fresh chain therefore never starts on a post whose chain is alive.
    5b. **Every stop path is atomic.** It sets the cursor to null, `is_extracted` true and `extraction_partial` (AD-50)
        according to the outcome in one write: clean end, the follow-up of AD-46 Rule 4 with slides still unread
        (partial), the AD-51 bound, the kill switch, attempts spent, a slide count that changed. A deleted post or one
        that fails the AD-34 gate clears the chain and enqueues no ingestion.
    6.  **Order before giving up.** Queue retries of the step; resume-pass attempts while images are valid; one
        re-scrape when images expired (AD-51 Rule 4); only then the cursor is cleared and the post is flagged partial
        for good (AD-50).
    7.  **The caption never persists.** A step reads the caption from `posts.content` in memory and sends it in its
        request; the message and the cursor never carry it (AD-40). A post whose caption was already nulled (a curator
        post, Story 3.4o) takes the image-only path from step 2 on and the step line says so.
*   **Enforced by:** a test that re-delivers a step message twice and finds the same events once; a test that forces
    429, 503 and a timeout on one step and finds the chain finished by the next tick.

---

### AD-48: Extraction Ordinals for Stepped Posts Are Per-Step Ranges From a Next-Free Value in the Cursor

*   **Binds:** `packages/domain/src/events/assign-extraction-ordinals.ts` and `pair-post-events.ts`;
    `event_posts.extraction_ordinal` (`smallint`) and the slug suffix that follows it; `process-ingestion-job.ts`'s
    `(post, ordinal)` lookup; the re-extract Apply (`assignApplyOrdinals`, `PARKED_ORDINAL_BASE`, AD-40). Interacts
    with AD-30 Rules 1, 3 and 8.
*   **Prevents:** Two steps numbering the same slot; a number that changes between two runs of the same step; an
    event lost because a unique violation was read as an idempotent skip (AD-30 Rule 3); a renumbering of events that
    already have public slugs.
*   **Rule:**
    1.  **The first request numbers as today** (`assignExtractionOrdinals`: 0 to n - 1 by earliest schedule date). The
        cursor's next-free ordinal starts at n.
    2.  **Each later step takes the next range** from the cursor, assigned after the step's window result is final
        (after any split of AD-49), in the order (earliest start date, normalized name, original index), which is
        deterministic for a given result. The range is **reserved by compare-and-set on the cursor before the
        ingestion messages are enqueued** (AD-47 Rule 4a), so a replayed step starts after the reserved range; gaps in
        the numbering are harmless. The dedupe is against the post's events in the database plus the keys held by the
        cursor; the slot of a replay never collides with one the first run may still insert. Ranges ascend across steps.
        The reservation happens under the post-row lock that the re-extract Apply also takes (AD-40), and skips ordinals
        at or above `PARKED_ORDINAL_BASE`.
    3.  **Why not the other options.** Numbering by event `created_at` was rejected: ingestion looks up
        `(post, ordinal)` before inserting, so the number must exist before the event, and `created_at` reflects the
        race between parallel ingestion consumers, so a redelivered message could number differently. Allocating
        `max + 1` at insert races between parallel ingestion messages and a unique violation would silently lose an
        event. A content key replacing the ordinal was rejected: the ordinal drives the slug and AD-30's identity.
    4.  **Only the cursor allocates.** Ingestion keeps its idempotent skip on an occupied slot (AD-30 Rule 3) and never
        allocates a number itself; an occupied slot with a different event is logged as `ordinal-slot-conflict` and flags
        the post partial, never overwritten. With one allocator, write-ahead reservation and the lease, this is
        unreachable in normal operation and a bug when seen.
    5.  **The ceiling.** Events per post are at most (requests allowed by AD-51) times the per-call cap of AD-46, far
        below `PARKED_ORDINAL_BASE` and the `smallint` limit; the story states the derived figure.
*   **Enforced by:** domain tests for range allocation and determinism; an ingestion test for the conflict path; a
    replay of `DfRtgnXE_41` (26 events) in 3 steps yielding 26 distinct events.

---

### AD-49: The Gemini Client Reports Truncation and Usage; an Unparseable Response Is Never Dropped

*   **Binds:** `apps/backend/src/lib/ai-gateway/gemini-client.ts` (today it returns only `text`);
    `process-ai-job.ts` (today a JSON parse failure logs and returns silently); AD-29 audit rows; the response schema
    in `build-gemini-request.ts`. Spec: CAP-4.
*   **Prevents:** Losing items silently when the output stops at the token limit; a parse failure that ends the job
    with no trace; different units inventing their own truncation test.
*   **Rule:**
    1.  **The client returns `finishReason` and the token usage** (`usageMetadata.candidatesTokenCount`,
        `promptTokenCount`) next to `text`, additively: existing callers keep reading `text`.
    2.  **At risk** means any of: `finishReason` is `MAX_TOKENS`; output tokens at 90% or more of
        `maxOutputTokens`; events at the per-call cap; the model's `minEventCount` above events plus
        `skippedItems`; a JSON parse failure with an unterminated string (a truncation seen in the live corpus).
    3.  **An at-risk window is split and retried** (halved, down to 1 slide; for the first request, down to fewer
        slides, the cursor then starting after the slides actually read) before the continue rules are consulted. Every
        retry counts toward the AD-51 bound. A 1-slide window that still truncates keeps its result and marks the post partial. A parse failure
        on a window of 2 or more slides is treated as at risk; on 1 slide it is retried once, then recorded as a failed
        step (audit row with the reason) and the post is left retriable by the resume pass, never dropped.
    3a. **Thinking tokens** are not measured yet; the 90% rule uses reported output tokens and is tuned with the live
        harness.
    4.  **The starting values** (25 events per call, 90%, a first window of 2 slides) are code constants tuned by the
        harness, not environment values (AD-51).
*   **Enforced by:** client tests with a mocked SDK response for each signal; a process-ai-job test for the
    parse-failure path.

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 11, Stories 11.6 and 11.8; NOT YET BUILT:** The facts and the post-extraction call each carry a request-level `maxOutputTokens`; a cap hit is reported like any truncation, and the release gate (AD-61) requires zero cap hits.

---

### AD-50: A Post Is "Still Being Finished" or "Partial"; the Roundup Sibling List Is a Separate Read

*   **Binds:** `posts` (`extraction_cursor` from AD-47 and a new `extraction_partial` boolean, default false);
    `event_posts`; a new read next to `Query.relatedEventIds`; the stub event page. Interacts with AD-30 Rules 4 and
    10. Spec: CAP-9.
*   **Prevents:** A permanent "partial" claim on a post that is only waiting for its next step; a join added to
    `Query.events` or `Query.eventBySlug` (AD-30 Rule 4); a stub page that gives no hint that other items exist;
    notifications from stubs.
*   **Rule:**
    1.  **Two states, one meaning each** (every stop path of AD-47 Rule 5b writes the right one atomically). A non-null cursor means "still being finished". `extraction_partial` true
        means "will not be finished" (images expired and the re-scrape refused or failed, attempts spent, the slide
        count changed, or a 1-slide window still truncated), set when the cursor is cleared (AD-47 Rule 6) or when
        the loop stops with slides unread because of the AD-51 bound or kill switch.
    2.  **The page note shows for either state,** with different words, and links to the source post.
        `claimedItemCount` informs the note's wording only.
    3.  **The sibling list is a read of `event_posts`** for the roundup's post, shown on a roundup stub page only, as
        its own query (precedent `Query.relatedEventIds`). It adds no join and no field to `Query.events` or
        `Query.eventBySlug`; an ordinary event page is unchanged.
    4.  **Stubs never notify** (AD-30 Rule 10) and the new events join the same post as stubs, not as a new post.
    5.  **Recovery clears the flag.** A successful re-extract Apply (AD-40) sets `extraction_partial` false.
*   **Enforced by:** a query-plan test that `Query.events` and `Query.eventBySlug` are unchanged; resolver tests for
    the sibling read and the two states.

---

### AD-51: The Work per Post Is Bounded by Construction; a Kill Switch Turns the Loop Off; Provider Errors and Expired Images Have One Policy

*   **Binds:** the stepped path of `process-ai-job.ts`; one new environment variable `CURSOR_EXTRACTION_ENABLED` in
    `apps/backend/src/env.ts`; AD-28 (blur per step), AD-14 (geocoding), AD-32 (vendor wrapper), AD-34 (scrape gate),
    AD-40 (never keep a caption); the FIND-110 one-scrape-per-URL lease; the PR #180 budget. Spec: CAP-6, CAP-7,
    CAP-10.
*   **Prevents:** An unbounded request count for one post; a tunable cap that an operator mis-sets; a retry storm
    against a metered scraper or a rate-limited model; a re-scrape that renumbers events or rewrites the post.
*   **Rule:**
    1.  **The bound is structural.** The requests after the first may not exceed twice the post's unread slides at the
        start of the loop (images beyond the first request's window; a 20-image post: at most 2 x 14 = 28). The first
        request is not counted but its own splits are. The cursor holds `requestsMade` and the unread count at the
        start; the counter is incremented and persisted by compare-and-set **before** each Gemini call, so a request
        that crashed or was redelivered still counts, and resume attempts never reset it. A check before every request
        logs and stops the loop when the bound would be exceeded and flags the post partial (AD-47 Rule 5b). There is no
        per-post step cap, event cap or daily limit to tune; the AD-49 constants are code.
    2.  **The kill switch** `CURSOR_EXTRACTION_ENABLED` (read per message). Off means every post takes the
        one-request path of AD-46 Rule 1 (with the old cap of 10); a chain already in flight, and the resume pass, stop
        at the next step and flag the post partial. `[ASSUMPTION]` the code default is off and infra turns it on after the live regression passes (ships
        dark, like AD-45).
    3.  **429 and 503.** A step that gets one is retried through the queue with a visibility delay; steps of one post
        are serial (AD-47 Rule 2), which spaces its requests; no in-Lambda retry loop. Key selection (subscriber BYOK
        by tier, then the system key) is unchanged.
    4.  **Re-scrape before giving up.** When the stored image links have expired (read from the URL itself) or a slide
        fetch fails with 403, 404 or 410 while slides remain, the resume pass re-scrapes: at most 2 per post, at least
        10 minutes apart (the AD-40 re-scrape cooldown), only through the AD-32 wrapper, the AD-34 gate
        (`isStoredPostAccountScrapable`) and the FIND-110 lease. It replaces only the image links held in the cursor;
        progress is untouched, the caption is not stored and `posts` is not rewritten. The re-scrape is recorded where
        AD-40's cooldown reads its own (one ledger), so a moderator preview and a chain cannot both hit the vendor
        within the cooldown. The moderator preview and Apply refuse a post with a non-null cursor (`CHAIN_IN_FLIGHT`). The fresh slide list must have the
        same count and order as the stored one, else the post ends partial. A refused or failed scrape ends the post
        partial with the reason logged; the scrape is never retried in a loop (the prod Apify account is on a capped plan).
    5.  **Per-step budgets.** Each step blurs only its own images (AD-28 fail-closed, never sends unblurred bytes) and
        must fit the per-message budget; geocoding happens at ingestion, about one call per schedule (AD-14), and is not
        part of the step's budget.
    6.  **One greppable line per step** (slides read, events added, input and output tokens, `finishReason`, and the
        stop rule or bound that ended the loop) for operators.
*   **Enforced by:** a 20-image fixture whose every response forces splits (never above the bound; an injected
    violation logs and stops); a test with the switch off; a re-scrape test that checks the cursor's progress survives.

---

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 11, Story 11.8; NOT YET BUILT:** The work per post grows by at most one best-effort post-extraction request (two on a multi-event post), never on the stepped path (AD-60).

---

### AD-52: One Retry Policy Maps a Classified Failure to a Decision; Durable Retries Live in a Post-Level Attempt Ledger

*   **Binds:** a new pure module `packages/domain/src/retry/` (the situation set and `decideRetry`); the guarded
    vendor wrapper `callVendor` (AD-32 Rule 4: today a yes/no `isTransient` and a fixed `computeBackoffDelayMs`); the
    Gemini key loop in `apps/backend/src/lib/ai-gateway/adapter.ts`; `send-sqs-message-with-retry.ts`;
    `eval-retry-policy.ts` (folds in); `processAiJob`; `posts` (new columns below); the resume pass of AD-47 Rule 5;
    `derivePostExtractionStatus` and its SQL twin in `post-extraction-status.ts`, the `PostExtractionStatus` GraphQL
    enum and the moderator extract screen. Consumes AD-49 (finish reasons) and AD-51 (re-scrape). Build slices 1b and
    1c in `_bmad-output/specs/spec-cursor-extraction/build-slices.md`.
*   **Prevents:** Each client inventing its own retry rule (four exist today and disagree); retrying what can never
    succeed (a safety block, a bad request); repeating a request that was cut off at the token limit instead of
    splitting it; burning attempts against a spent daily quota; a post whose attempt failed looking the same as one never
    tried; retries that outlive the image links; an in-call loop and a durable loop multiplying each other's attempts.
*   **Rule:**
    1.  **Classify, then decide.** A client adapter maps its raw error or response to one `Situation` from a closed set
        (it never decides to retry itself): `rate_limited` (with the server's retry-after when given), `quota_exhausted_daily`,
        `unavailable` (5xx, connection reset), `timeout`, `truncated`, `unparseable`, `blocked`, `invalid_credential`,
        `bad_request`, `image_expired`, `unknown`. The classifier is the only vendor-specific code.
    2.  **`decideRetry(situation, attempt, hint) -> { action, delayMs?, reason }` is pure** and the only place the table
        below lives. Actions: `retry_now` (inside the caller's time budget), `retry_later` (durable, with a delay),
        `switch_credential`, `split_window` (AD-49), `rescrape` (AD-51 Rule 4), `give_up`. Backoff is exponential with
        jitter and a cap (the shape of `computeBackoffDelayMs`), and a server hint overrides it.

        | Situation | Action |
        |---|---|
        | `rate_limited` | The hint plus a margin, else backoff; `switch_credential` when another key exists; `retry_now` only if the delay fits the budget, else `retry_later` |
        | `quota_exhausted_daily` | `retry_later` at the next quota reset, at most one day out, else `give_up` |
        | `unavailable`, `timeout` | Exponential backoff with jitter: `retry_now` while the budget allows, else `retry_later` |
        | `truncated` | Never the same request again: `split_window` (a single slide that still truncates: `give_up`, keep the result) |
        | `unparseable` (not truncated) | One `retry_now`, then `retry_later` |
        | `blocked`, `bad_request` | `give_up` now, reason recorded |
        | `invalid_credential` | `switch_credential`; with no key left `give_up` |
        | `image_expired` | `rescrape`, then per AD-51 |
        | `unknown` | One `retry_later`, then `give_up` |
    3.  **Two layers, one policy, no multiplication.** `callVendor` executes only `retry_now` decisions, inside the
        caller's overall budget (AD-32). Every other action is returned to the caller as a typed outcome. A post's durable
        attempts count failed jobs, not in-call retries, so a job that retried twice in-call and then failed counts once.
    4.  **The post-level ledger.** `posts.extraction_attempts` (integer, default 0), `extraction_failure_reason`
        (nullable, the situation) and `extraction_next_attempt_at` (nullable timestamp). A failed job writes all three
        in one update that also releases the claim; success clears them. Starting values (code constants, not env):
        at most 5 attempts and 24 hours from the first failure, never past the image expiry (AD-51 Rule 4 re-scrapes first).
        When `decideRetry` returns `give_up` or the attempts run out, `extraction_next_attempt_at` is set to null and the
        reason stays.
    5.  **One resume pass.** The resume pass at the start of the AI Lambda's tick (AD-47 Rule 5) also enqueues posts whose
        `extraction_next_attempt_at` is due, not extracted, with attempts left, through the same atomic claim as
        `enqueuePostForProcessing`. A post with a cursor (AD-47) is governed by its cursor counters and ends partial
        (AD-50), not ATTEMPT_FAILED; the ledger governs every other post. When this pass enqueues anything, the
        drain's first receive long-polls instead of trusting the queue-depth gate's approximate counts.
    6.  **`ATTEMPT_FAILED` is derived.** Not extracted, `extraction_failure_reason` not null and no live claim. It means
        "retry pending" while `extraction_next_attempt_at` is set and "given up" when it is null. The domain rule, its SQL
        twin, the GraphQL enum and the moderator filter change together (the existing lockstep test checks every status
        against both forms). The moderator screen shows the reason and the next attempt time; a moderator's manual
        selection resets the attempts to 0.
    7.  **Adoption is per client.** This AD changes no client by itself. Apify, Bright Data, the SQS send and internal API
        calls adopt it by supplying a classifier, each in its own small change; `eval-retry-policy.ts` becomes a thin
        reader of the same table.
    8.  **Every decision leaves one greppable line:** `[retry-decision] subject=<id> situation=<s> action=<a>
        attempt=<n> delayMs=<ms>`.
*   **Enforced by:** domain tests over every row of the table (100% coverage like other domain code); the status
    lockstep test; a test that a job failing after in-call retries increments the ledger once.

*   **Planned amendment, CC-261124-vjh (approved 2026-11-27), Epic 11, Story 11.8; NOT YET BUILT:** The post-extraction call is best effort: a classified failure of one part leaves the others and the extraction result; it is retried under this policy at most like the location-keywords call it replaces, never blocking ingestion.

*   **Amendment (owner approved 2026-12-28; `spec-extraction-requeue.md`):** changes the `truncated` row and adds two readers of the ledger.
    1.  **`truncated`, first request of a post** (not a stepped chain, whose Rule 2 `split_window` stands): the same request once more, then once more with a larger output cap (`GEMINI_TRUNCATION_RETRY_MAX_OUTPUT_TOKENS`, 32768), then `give_up`. Both reruns are `retry_later`; the hint `wholeRequestRerun` (`available` or `spent`) tells `decideRetry` which. Measured: 14 of 16 cut-off answers were the model repeating one value, which a rerun usually does not repeat; a larger cap helps only a really long list.
    2.  **Requeue (a new step of the 5-minute tick, after the resume pass):** a post created in the last `EXTRACTION_REQUEUE_WINDOW_DAYS` (14) that nothing else would come back to is enqueued through the same claim: never enqueued, a claim lost without a record, or given up on `rate_limited`, `quota_exhausted_daily`, `unavailable` or `timeout` at least 24 hours after its first failure. At most `EXTRACTION_REQUEUE_BATCH_LIMIT` (5) per tick, only posts with a usable key, and none from 04:00 to 05:30 UTC (the daily rebuild gate waits on claimed posts). **The system, not only a moderator, may therefore reset the ledger** (Rule 6). `truncated`, `blocked` and `bad_request` are never requeued, and no post older than the window is touched. A stranded post whose image links are dead is not enqueued: the requeue records it as given up with `image_expired` (its first use), because automatic processing would read the caption only and mark the post done.
    3.  **Claude re-read queue:** a post still `truncated` after its reruns, one given up with `image_expired`, or one the model counted more events for than were kept and than `MAX_EXTRACTED_EVENTS_PER_POST`, waits for the daily queue run of the `moderator-reextract-event` skill. Computed from stored data (`lib/moderation-bridge/reextract/pending.ts`); a re-read leaves an `extraction_audit_logs` row with model `claude-reread`. No new column, table or queue.

---

### AD-53: The Job Engine: One Record, One Registry, One Worker For Every Long-Running Vendor-Backed Action

*   **Binds:** `packages/database/schema.ts` (`jobs`, `job_attempts`; migrations 0096 and 0097, and 0099 and 0100 of
    Story 10.3); `packages/domain/src/jobs/job-engine.ts`, `admission.ts` and `subscriptions/subscription-cap.ts`;
    `apps/backend/src/lib/job-engine/` (registry, `admitJob`, `startJob`, promotion, re-admission, `cancelJob`,
    followers, worker, sweeps); `apps/backend/src/lib/subscriptions/subscription-cap.ts`; `apps/backend/src/lib/aws/invoke-job-engine-worker.ts`; the `job-engine-run` branch of the Scraper and
    AI-processor Lambdas and the `job-engine-sweep` branch of the Scraper Lambda; `festgrid-backend-stack.ts` (two
    invoke grants, seven environment variables, one 5-minute rule; Story 10.6 adds `REEXTRACT_REFRESH_BUDGET_MS` on the
    Scraper). PRD 3.18 and 4.21 (FR116 to FR130). Consumes AD-32
    (the guarded wrapper stays the only way to a vendor), AD-34 (the scrape gate), AD-51 (a post's own re-scrape).
    Amends AD-41 by a pointer (below). Epic 10, Story 10.1a.
*   **Prevents:** each long vendor-backed action inventing its own record, status, deadline and sweep (four such
    records exist today); an action that outlives the API Lambda's 28 s limit inside the request; a job nobody ends;
    two workers running one job; a waiting job holding a user's place; a late handler overwriting a job that already
    ended; the API Lambda bundling a host's handler (the AI-processor's `sharp` and `face-api`, the scraper's vendor
    adapters).
*   **Rule:**
    1.  **One record.** `jobs` (with `job_attempts`) is the user-facing record of every long action. It REFERENCES
        `apify_pending_jobs`, `brightdata_pending_jobs`, `scraper_actor_runs` (through
        `job_attempts.scraper_actor_run_id`) and `vendor_call_locks`; it replaces none of them.
        `manual_extraction_jobs` is untouched; whether it moves onto this table is Story 10.9's decision (PRD OI-4).
        No `deletedAt`: these are append-only lifecycle records, like `scraper_actor_runs`. `type`, `reason_code`
        and `phase` are text, so a new job type or reason never needs a migration; `status`, `trigger` and
        `job_attempts.outcome` are enums (closed PRD sets). The type-specific input a handler needs is `jobs.input`;
        it never holds a vendor token or a caption, with ONE bounded exception: the moderator re-extract holds a
        fetched post (`input.held`) for the minutes between its two phases and blanks it when phase 2 ends (Rule 17). Both tables are server-only: row level security is enabled with no
        policy in the migration that creates them (migration 0084's rule; the backend connects as the owner, and the
        Jobs page reads through GraphQL, Story 10.4).
    2.  **One registry, two halves.** The pure `JobTypeDefinition { type, host, maxDurationMs }` lives in
        `packages/domain`, importable by the API Lambda, which must not import a handler. A handler is registered
        only inside its own host Lambda. A job whose type has no handler in the Lambda that runs it ends FAILED with
        `HANDLER_NOT_REGISTERED`; Story 10.14z later makes that a compile or test-time error for a real type.
    3.  **Starting.** `startJob` (API Lambda) asks `admitJob` (Rule 12) to write the row, then, for an ADMITTED job
        only, fires one async invoke (`InvocationType: 'Event'`) at the type's host with
        `{ jobType: 'job-engine-run', jobId }` and returns the job id inside about one second. A failed invoke ends the job FAILED (`START_FAILED`, not a provider reason), the shape of
        `startManualExtractionJob`. It is the only entry point; no entry point for system jobs exists (Rule 10).
    4.  **One claim.** One conditional `UPDATE ... RETURNING` (the shape of AD-41 Rule 3) with the TTL
        `JOB_WORKER_CLAIM_TTL_MINUTES` (5). It takes only an ADMITTED QUEUED or RUNNING row, and only when no live
        claim exists. It never takes a WAITING row (that would bypass admission): `readmitWaitingJob` sends a due
        WAITING job back through admission first (Rule 12). No row returned means another worker owns it, it ended, it is
        not admitted, or it is WAITING: the invocation exits quietly (an async invoke can be delivered twice).
    5.  **Two bounds.** `deadline_at` bounds the WHOLE job: admission time plus the type's `maxDurationMs`. One RUN
        of a handler is capped separately by the smallest of the type's own `attemptCapMs` (Story 10.6; absent, the
        environment's `JOB_ATTEMPT_DEADLINE_MS`, 150 s), the time left to `deadline_at` and the Lambda's own remaining time. A run past its budget ends the job EXPIRED (`TIMED_OUT`); a
        handler that throws ends it FAILED (`HANDLER_ERROR`) with a FIXED plain-words `error_message`: the raw error goes
        to the logs only, because the Jobs page reads that column and a vendor error can carry a URL, a response body or
        caption text (PRD: vendor trouble is recorded, never raw). An ending other than Succeeded without a reason is
        recorded as `UNSPECIFIED`, never with none (FR117). A job that must outlast one run returns WAITING. The handler
        context carries an `AbortSignal` that fires when the run's budget is used up: the job is already ended then, so
        a handler passes it to every vendor call and wait, or it keeps running in a frozen Lambda and resumes on the next
        warm invocation.
    6.  **Guarded writes.** Every write after the claim requires the row to be RUNNING and the claim to be this
        worker's (or released by its own hand-off), so a handler that finishes after its budget cannot overwrite a job
        that already ended.
    7.  **Statuses and places.** QUEUED, RUNNING, WAITING (waiting for a later time or for a result from elsewhere;
        `resume_at` is the due time or null for an event), then the four endings. A job **holds a place from its
        ADMISSION** (`admitted_at` set, status QUEUED or RUNNING) until it ends or goes WAITING; an admitted job no worker
        has claimed yet counts, otherwise simultaneous starts would all see zero running. A QUEUED job with `admitted_at`
        null is waiting for a place and holds none; a WAITING job holds none (FR121). (Story 10.1a had read RUNNING as the
        only place-holding status; Story 10.3 corrected it, see Rule 12.)
    8.  **Cross-Lambda hand-off carries only `{ jobId }`.** A handler that needs another Lambda's capabilities calls
        `handOffToLambda(functionName)` and returns HANDED_OFF. The worker releases its claim BEFORE the invoke (the
        receiver claims with the same update and would otherwise be refused for the whole TTL), the receiver reloads
        the row and resumes from its stored `phase`. A vendor token, a caption or a phase is never carried in the
        message (AD-41 Rule 2: the payload is a hint, the worker decides from the database). Once the hand-off invoke is
        accepted the receiver owns the job: nothing the sender does afterwards (finish, throw, run out of time) writes to
        it, and a handler that returns HANDED_OFF without having handed off ends the job FAILED (`HANDOFF_MISSING`)
        instead of leaving it RUNNING with nobody invoked. Each type's `host` names
        its first Lambda: a scrape-then-extract type hosts on the Scraper and hands off to the AI-processor (the only
        direction any known type needs; the reverse grant is added by the first story that does), while a job whose
        own work makes no vendor call hosts on the AI-processor directly.
    9.  **One database-only sweep, every 5 minutes.** Its own EventBridge rule (`job-engine-sweep`, Scraper Lambda)
        ends every admitted, non-terminal job past `deadline_at` (EXPIRED, `TIMED_OUT`) and clears its claim;
        since Story 10.3 it also expires a job that waited for a place longer than `JOB_QUEUE_MAX_WAIT_MINUTES`
        (EXPIRED, `WAITED_TOO_LONG`), settles followers whose leader ended or vanished, re-admits every non-follower
        WAITING job whose `resume_at` is due, promotes queued jobs into free places and re-invokes an admitted job nobody is running
        (a lost start invoke or a crashed worker's stale claim, untouched for the claim TTL; the claim makes a duplicate
        invoke harmless), so a lost wake-up strands nothing; each step is in its own try/catch. It also enforces retention on `manual_extraction_jobs` (an unclaimed or stuck job keeps no caption past the stale
        limit, an unapplied re-extract preview keeps no extraction past the Apply window: FIND-086 and FIND-111). It
        does not touch `vendor_call_locks` (AD-32's own TTL releases a dead worker's lease). **This departs from AD-41
        Rule 5's "no new rule" on purpose:** the hourly vendor sweep also makes vendor progress calls and must not run
        more often, while this one makes none, so a hung job ends in minutes, not up to an hour.
    10. **User job or system job.** `trigger` is USER or SYSTEM and `owner_user_id` is required for USER only, by the
        CHECK `jobs_user_job_has_owner` (migration 0097; hand-written SQL because drizzle-kit 0.21 does not emit CHECK
        constraints). Places, queueing, reuse, notifications and the ordinary Jobs page apply to user jobs only
        (FR130). No system job type is built; the daily scrape, automatic extraction and AD-52 retries stay outside the
        engine.
    11. **Adoption.** A new job type registers a definition and, in its host Lambda, a handler; it never adds a second
        private mechanism. A handler that reaches a vendor still goes through the AD-32 wrapper and the AD-34 gate.
    12. **Admission, queue and re-admission (Story 10.3).** One function, `admitJob`, decides who may run, for a new
        start, a promotion and a re-admission. It runs in ONE transaction holding `SELECT ... FOR UPDATE` on the user's
        `users` row (a transaction-scoped row lock is safe under the transaction-mode pooler; a session advisory lock is
        not, AD-32), and applies, in order: reuse (Rule 13), the subscription cap (Rule 14), sharing (Rule 13), then the
        limits: at most `MAX_CONCURRENT_JOBS_PER_USER` (3) places held, at most `MAX_QUEUED_JOBS_PER_USER` (10) waiting
        (`JOB_QUEUE_FULL` beyond), every job type counts, a newcomer never jumps an existing queue. A job over the limit is
        QUEUED with `admitted_at` null and `queued_since` set; promotion (`promoteQueuedJobs`) admits the oldest first
        (`queued_since`, then id), re-sets `deadline_at` to now plus the type's `maxDurationMs` and invokes the host after
        the transaction commits; it runs at the end of every worker run (any ending, and WAITING), after a failed start,
        from `cancelJob`, and in the sweep. A WAITING job is re-admitted like a new start (`readmitWaitingJob`: back to the
        queue, then promoted); event sources call it directly, the sweep calls it for a due `resume_at`. User jobs only: a
        SYSTEM job (FR130) uses and waits for no user's place and is admitted at once. A type that has no definition in the
        Lambda that promotes it stays queued, so every Lambda that promotes (and every Lambda that enforces the cap, Rule 14)
        must register ALL job type definitions (the pure half of Rule 2). **Which Lambda can start which host:** the API
        reaches both; the Scraper reaches itself and the AI-processor; the AI-processor reaches only itself (the two
        Lambdas' environments cannot name each other without a cycle; a Lambda starts a host on itself through
        `JOB_HOST_SELF` plus `AWS_LAMBDA_FUNCTION_NAME` and a resource policy on the function). A promotion that cannot
        reach a job's host puts the job back in the queue in its old place (never fails it); the sweep, which runs on the
        Scraper, starts it within 5 minutes.
    13. **Reuse and sharing (Story 10.3, FR120).** The same work (owner, type, input key) already open for the user is
        REUSED: nothing written, nothing invoked; the partial unique index `uq_jobs_open_input` is the backstop and a
        follower counts as open work. A type may declare `sharedAcrossUsers` (its `resultData` is then public by
        contract): a second user starting the same input joins the oldest admitted, open, non-follower job of another
        user as a FOLLOWER (`leader_job_id`, status WAITING, phase `following-leader`, no place held, no vendor call). When
        the leader ends the follower takes its status, reason, message and `resultData` (`settleFollowers`); a follower
        whose leader row was deleted (`ON DELETE SET NULL`) fails `LEADER_LOST` in the sweep. Two users starting a shared
        input at the very same instant may both lead (each takes its own user lock): duplicate work, never corruption.
        Cancelling a leader ends its followers with the same ending (no follower is promoted to leader: a deliberate
        simplification).
    14. **The subscription cap (Story 10.3, FR122).** `MAX_SUBSCRIBED_ACCOUNTS_FREE_USER` (5) applies to every user who is
        not a moderator; there is no tier model yet. It counts active subscriptions plus reserved slots (open jobs of a
        type with `reservesSubscriptionSlot`). The check runs under the same user row lock, in `admitJob` for a
        slot-reserving type, and in `subscribeToAccount` (check and insert in one transaction, BEFORE any classification
        or scrape, so a refusal spends no vendor credit) and `removeSubscription` RESTORE. A refusal is the typed
        `SubscriptionCapReachedError { activeCount, reservedCount, cap }`, surfaced as the GraphQL error
        `SUBSCRIPTION_CAP_REACHED` (Story 10.3a shows it). The job whose handler turns its own reservation into the
        subscription passes `consumesReservationOfJobId` to `subscribeToAccount`, so it is not counted against itself.
        Known edge: the subscription is written before the vendor cascade and removed again if the cascade throws; a
        concurrent subscribe to the same account in that window can report `alreadySubscribed` for a row that is then
        removed, and a Lambda killed mid-cascade leaves the row (a retry returns `alreadySubscribed`).
    15. **The post-scraper provider chain (Story 10.2, FR118).** Fetching one post goes through
        `fetchScrapedPost` (`lib/scraper/post-scraper.ts`): an ordered chain of `PostScraperAdapter`s (pure contract and
        `runPostScraperChain` in `packages/domain/src/scraper/post-scraper-adapter.ts`, the twin of the profile chain), order
        `POST_SCRAPER_PROVIDER_ORDER`, **default `brightdata,apify`** (owner decision 2026-11-11, PRD OI-1: the profile chain keeps
        Apify first, so posts prefer Bright Data to spare Apify's free plan; Bright Data's images are 640 px). It runs in the
        Scraper Lambda, which holds both vendor tokens. Each adapter goes through the guarded vendor call (AD-32), declares
        `minBudgetMs`, and is skipped without a call when the time left is too short, its provider's cap is known to be used up,
        or its provider is degraded (the same `gateDegradedProvider` the daily batch uses; a `probe` verdict goes ahead). A check
        that cannot be read fails open. An adapter's own timeout THROWS (a chain must never read a timeout as "the post does not
        exist"), and the Apify call is bounded by the time the chain has left.
        `null` from an adapter means the vendor says the post does not exist (the chain stops); an empty or unreadable result
        THROWS (`PostUnavailableError`) so the next provider is tried. Each provider considered writes one `job_attempts` row
        (`lib/job-engine/record-job-attempt.ts`; outcome SUCCEEDED, FAILED, EMPTY, TIMED_OUT, OVER_QUOTA or SKIPPED, a reason code
        only, never the raw vendor error). An exhausted Apify monthly cap is remembered for the rest of the usage cycle
        (`scraper_provider_usage.capacity_exhausted_until`, set by `markProviderCapacityExhausted`, read by
        `isProviderCapacityAvailable`). Our usage cycle is not Apify's billing date, so the marker is the end of our cycle OR three
        days from now, whichever is sooner: at worst one refused call every three days, never a month of skipping a provider whose
        plan has reset or been upgraded. It also spares the daily batch one refused start per target (IDEA-101); a queued scrape
        that meets the remembered cap is dropped with one warning, never redelivered into the DLQ. The credential comes from the job type through
        `resolvePostScrapeCredential` (`app-funded` only until Story 3-4b, PRD OI-3). **For adopters (Stories 10.5 to 10.10):** a chain that skipped every provider
        throws `PostScraperBudgetError`, which is a pre-vendor-call failure like `ScraperCapacityExceededError`: it must not start
        the 10-minute re-extract cooldown (the cooldown reads `job_attempts`, where a chain that skipped every provider writes only
        SKIPPED or OVER_QUOTA rows). `POST_SCRAPER_PROVIDER_ORDER` is set only on the
        Scraper Lambda, where the chain runs; set it on the API Lambda too if a caller there ever uses the chain. The cover and the slide list come from
        `buildPostImageUrls`, so the slides never repeat the cover (BUG-261102-4rm). One transient-error rule,
        `isTransientVendorFailure`, serves the Apify, Bright Data and Gemini classifiers (FIND-082). **No production caller uses
        the chain yet**: `start-post-reextraction-preview.ts` and `resume-stalled-chains.ts` still call `getPostByUrl`; Stories 10.5
        to 10.10 adopt it. Only Instagram has a chain; another platform uses its own adapter. (**Amended 2026-11-12, Story
        10.6:** the first production caller is the moderator re-extract job (Rule 17). A caller may pass its own `order`
        (`getPostScraperAdapters(order)`; `POST_SCRAPER_PROVIDER_ORDER` is then not read) and an `onAttempt` hook that sees each
        provider considered; the default `brightdata,apify` is unchanged for every other caller. `toJobAttemptRow` records Apify's
        memory and monthly caps as OVER_QUOTA and the DPA gate as SKIPPED, so a refusal before any call is distinguishable from a
        call that ran.)
    16. **Late vendor results (Story 10.5, FR119).** A Bright Data snapshot still running when the post chain's budget ran out is
        linked to the job (`job_vendor_snapshots`: `job_id`, `provider`, unique `snapshot_id`, `status` PENDING, COLLECTING, COLLECTED
        or GAVE_UP, `wait_until`; row level security on, no policy), written by `fetchScrapedPost` through
        `BrightDataSnapshotPendingError`, so no handler has to; the chain still moves on to Apify. The 5-minute job sweep step
        `collectLateVendorResults` asks Bright Data for each PENDING link's progress and applies the pure `decideSnapshotWait`:
        `ready` is collected, `failed` is given up (a WAITING job ends FAILED / `VENDOR_RUN_FAILED`), still in flight is waited for
        until `BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES` after it started (default 480: on 2026-10-29, 21 of 38 snapshots took 5 to 6
        hours; an assumption to tune), then given up (a WAITING job ends EXPIRED / `WAITED_TOO_LONG`). The bound never delays a ready
        or failed snapshot. **The claim is the only door:** one conditional `UPDATE ... WHERE status = 'PENDING'` (PENDING to
        COLLECTING), so a duplicate delivery, or two sweeps at once, runs the type's late-result handler at most once; COLLECTED is
        written only after the handler ran AND the job was settled. The records are downloaded BEFORE the claim (a failed download
        leaves the link PENDING); a handler or settle that throws puts the link back to PENDING, and a link left COLLECTING by a
        Lambda that died mid-way (older than 10 minutes) is put back by the next sweep, so handlers must be idempotent. A link is
        given up when its job already succeeded another way (a slower provider's images must not overwrite them), past the wait
        bound when the progress call keeps failing, and 24 hours past the bound whatever the snapshot or handler do; one failed
        snapshot does not end a job that has another open link. The late-result handler is a second registry beside the job
        handlers (`registerLateResultHandler`, Scraper Lambda only): Story 10.6's moderator re-extract registers the first real one
        (Rule 17), which saves the fresh image links to `posts`. (**Amended 2026-11-12, Story 10.6:** a handler may answer `NO_CHANGE`:
        its result was saved where it belongs and the job's own ending stands, so nothing is settled; and a job that ended
        SUCCEEDED_WITH_LIMITS is still collected, because nothing answered it, while one that ended SUCCEEDED is still given up.) A job is finished from the handler's answer by one guarded
        update: only a job still WAITING, RUNNING or QUEUED, or EXPIRED for `TIMED_OUT`, is settled (`canSettleFromLateResult`), becoming
        SUCCEEDED or SUCCEEDED_WITH_LIMITS (UNSPECIFIED when the handler gave no reason) with `completed_after_deadline` true when the
        finish is past `deadline_at`, then promotion and follower settling run as for any ending, and followers that had copied the
        leader's TIMED_OUT ending are settled again with its success; any other ending (FAILED, CANCELLED, EXPIRED for another reason) is never
        revived, though its records are still handed to the handler. The daily batch (`stale-job-sweep.ts`) also waits, under the
        same bound, for a snapshot Bright Data still reports as running, instead of recording it TIMED_OUT and sending it to the paid
        Apify fallback (IDEA-102): the pending job stays PENDING with its expiry pushed 30 minutes (the sweep only reads expired jobs, so it looks again every hour;
        a full hour would skip every other run); `starting` counts as still running. While a snapshot waits, provider health sees
        nothing for it (it ignores PENDING), so a vendor outage is noticed only when snapshots finally fail. Only the sweep
        collects a linked snapshot; the sync post scrape registers no webhook.
    17. **The first two-phase type: the moderator re-extract (Story 10.6, FR125).** `reextract-post` is the model of a
        scrape-then-extract job. Its pure definition (`packages/domain/src/jobs/reextract-post.ts`: type, host `scraper`, 10 minute
        bound, a per-run cap of 270 s, input `{ postId }` or `{ url }`, the reuse keys, its own provider order `apify,brightdata`,
        the ending and status mapping) **registers itself when the `jobs` barrel is imported**, so the API, Scraper and AI-processor
        Lambdas all know it (Rule 12) without any of them importing a handler. A type may declare `attemptCapMs`, the time one run of
        its handler may use instead of `JOB_ATTEMPT_DEADLINE_MS` (still bounded by the job's deadline and the Lambda's remaining time):
        phase 2's face blur needs 60 s left at each image and the handler's remaining time is the run's budget, so the 150 s default
        would have let the blur work only in the first 90 s; `festgrid-backend-stack.test.ts` fails if either host Lambda's timeout
        drops to the cap plus 20 s. The handlers are registered per host at cold start (`register-scraper-job-handlers.ts`: phase 1
        and the late-result handler; `register-ai-processor-job-handlers.ts`: phase 2); a Lambda holds only its own half, which
        `lambda-sharp-isolation.test.ts` proves by bundling. Phase 1 records its report on the job, holds a fetched caption on the job
        when the post has none stored (`input.held`, AD-40 Rule 9; blanked when phase 2 ends, by the sweep as a backstop), sets the phase
        to `preview` and `handOffToLambda`s to the AI-processor, which resumes from the phase (Rule 8). A handler result may carry
        `errorMessage`, the plain words of a FAILED or SUCCEEDED_WITH_LIMITS ending (never a raw error). The job type owns its result on
        `result_data`; reading and Apply serve it without a schema change. The rules of the refresh, the save, the cooldown, the held
        caption and the ending are AD-40 Rule 9, the account gate AD-34 Rule 7, the saved columns AD-12. The start path replaces an
        admitted job with no progress for 5 minutes (cancelled with a plain reason) instead of returning its id; every other type keeps
        plain reuse. Dispatch to the two result stores (`jobs` and `manual_extraction_jobs`, for rows written before the change) lives
        in `reextract-preview-job.ts` until Story 10.9 decides (PRD OI-4).
    18. **The Jobs read API and the Jobs page (Story 10.4, FR123, FR130).** `job`, `myJobs` and `activeJobs` (`requireAuth` first, no `userId`
        argument) read `jobs` through `read-jobs.ts`, which reads `input` and `result_data` only through named JSON paths and never whole
        (a held caption and the preview live there, Rule 17; `jobs-read-no-whole-json.ratchet.test.ts` pins it), shows vendor names, attempts
        and the engine's own message to a moderator only, and answers `null` for another user's job, a system job or a job past retention.
        `retryJob` starts a new job through a per-type retry starter registered by the type's adoption story (`job-retry-registry.ts`; a type
        with none is not retryable, and Retry never copies `input.held`). Retention is **hide-only** (owner decision 2026-11-13): a terminal
        job older than `JOBS_HISTORY_RETENTION_DAYS` (default 30, measured from `finished_at`) is hidden from every read and nothing is
        deleted; a physical delete is a follow-up. The Jobs page pages its Finished list with Previous and Next through
        `useListPaginationController` (AD-18 Rule 4), not infinite scroll (owner-confirmed 2026-11-13).
        **`Job.refresh` (Story 10.6a, 2026-11-13).** The Re-extract report is a field of `Job` for a moderator viewer and a `reextract-post` job
        only (`null` for everyone else, with no query work for them); it is read through the named paths `{refresh,*}`, `{imagesAvailable}`,
        `{imagesSent}`, `{imageCap}` and `#> '{images}'` (never the column whole), and `images` is copied field by field with each value
        checked against its enum and the list bounded, so no caption, image URL or vendor name can reach the response.
    18. **Job notices come from one announcer that reads row state (Story 10.13, notify when a job finishes, FR124).** A job
        reaches a terminal state in at least nine places and several never call `afterJobEnded`, so no notice is raised at an
        ending write. `announceEndedJobs` (`apps/backend/src/lib/job-engine/announce-ended-jobs.ts`) is the last step of the
        five-minute sweep: it selects terminal user jobs with `owner_notified_at` null, applies the pure `decideJobNotice`
        (grace `JOB_NOTIFY_GRACE_SECONDS` 45, merge window `JOB_NOTIFY_WINDOW_MINUTES` 10, max age
        `JOB_NOTIFY_MAX_AGE_MINUTES` 60), claims the group with one UPDATE guarded on `owner_notified_at IS NULL` before it
        sends (overlapping runs send once), then sends one FCM push (and, for a moderator owner, one mail through the
        single-recipient mode of AD-54) built only by `buildJobFinishedPush` and `buildJobFinishedSummary`. State is three
        columns of migration 0104: `user_settings.jobs_last_opened_at` (the badge watermark), `user_settings.last_job_push_at`
        (the merge window) and `jobs.owner_notified_at`. "Watching" is the client saying so: `acknowledgeJobEnded` from a
        visible tab; nothing is written on a poll. The Scraper Lambda holds the Firebase variables and the secret read for
        it; the AI processor holds none. A system job (no owner) is never announced. A late result that revives an expired job
        and a follower settled from its leader clear `owner_notified_at`, so the owner is told again once; an owner's own
        cancel sets it. `job-announcer-single-sender.ratchet.test.ts` pins that no other file under `job-engine/` sends.
*   **Considered and rejected:** generalising `manual_extraction_jobs` (its row is shaped around a post caption and a
    Gemini payload; the migration decision is deferred to Story 10.9); adding the sweep to the hourly vendor sweep
    (hourly latency, and it makes vendor calls); a Postgres advisory lock for the claim (unsafe under the
    transaction-mode pooler, AD-32); a new queue (an invoke carrying only `{ jobId }` plus database state already makes
    redelivery safe, the AD-41 precedent); a `usesVendor` flag with a second limit (every job type can reach a vendor);
    `deadline_at` as insert time plus the attempt cap (it would expire a job that is legitimately WAITING, or on its
    second provider attempt); declaring the CHECK in the drizzle schema (drizzle-kit 0.21 omits it, so a later upgrade
    would emit a duplicate constraint).
*   **Deferred:** the refusal screen and upgrade call to action (10.3a); a tier model for the cap; promoting a follower to
    leader when its leader is cancelled; the provider chain and the
    `job_attempts` rows it writes (10.2); the GraphQL surface, the Jobs page and retention-driven deletion of old rows
    (10.4); late vendor results (10.5); the re-extract on the engine (10.6; its screen, 10.6a); moving `manual_extraction_jobs`
    onto this table and holding a transient caption for a caption-less post (10.9, OI-4); a reverse AI-processor to Scraper hand-off.
*   **Enforced by:** `jobs-schema.test.ts` (constraint, enums, cascade), `run-job.test.ts` (claim, budget, guarded
    writes, WAITING, hand-off), `sweep-expired-jobs.test.ts`, `sweep-stale-manual-extraction-jobs.test.ts`,
    `job-engine-branches.test.ts`, the CDK assertions of Story 10.1a; for Story 10.3 `admit-job.test.ts`,
    `promote-queued-jobs.test.ts`, `readmit-waiting-job.test.ts`, `cancel-job.test.ts`, `settle-followers.test.ts`,
    `sweep-job-queue.test.ts`, `admission.concurrency.test.ts` (simultaneous starts, exact counts),
    `subscribe-to-account.cap.test.ts` and the CDK assertion of the four settings; for Story 10.5 `late-result.test.ts` (domain),
    `late-results.test.ts`, `link-job-vendor-snapshot.test.ts` and `stale-job-sweep-brightdata.test.ts`; for Story 10.6
    `reextract-image-refresh.test.ts` and `reextract-post.test.ts` (domain), `reextract-refresh-handler.test.ts`,
    `save-refreshed-post-images.test.ts`, `reextract-preview-handler.test.ts`, `reextract-late-result-handler.test.ts`,
    `reextract-engine-flow.test.ts` (start to preview to Apply with fake vendors) and the bundle checks in
    `lambda-sharp-isolation.test.ts`; for Story 10.2 `post-scraper-adapter.test.ts`
    (domain), `post-scraper.test.ts`, `brightdata-post-adapter.test.ts`, `record-job-attempt.test.ts`, the quota-memory tests in
    `usage-store.test.ts` and `transient-classifiers.test.ts`; Story 10.14z adds the ratchets.

### AD-54: Every Moderator Notification Goes Through One Templated, Throttled, Escaping Helper

*   **Binds:** `apps/backend/src/lib/notifications/notify-all-moderators.ts` (`notifyAllModerators`);
    `packages/domain/src/email/render-template.ts` and `escape-html.ts`; `packages/domain/src/email/moderator-notification.ts`
    (the template keys, review paths, default throttle entities and the typed result);
    `apps/backend/src/lib/alerts/alert-email-budget-store.ts` and the table `alert_email_rate_limits` (no migration);
    the setting `MODERATOR_NOTIFY_COOLDOWN_MINUTES`; the five moderator template keys
    `DANGEROUS_EVENT_MODERATOR_ALERT`, `DEFAULT_LOCATION_CHANGE_AWAITING_APPROVAL_ALERT`,
    `DEFAULT_LOCATION_CHANGE_MODERATOR_ALERT`, `SCRAPER_AUDIT_TRAIL_FAILURE_ALERT` and
    `SCRAPER_PROVIDER_DOWN_MODERATOR_ALERT`. Covers BUG-003 (no email when a location change enters AWAITING_APPROVAL),
    FIND-020 (the scraper audit-trail alert lacks throttling and dedup) and FIND-021 (render-template.ts has no
    HTML-escaping). Consumes the fixed-window rule shared with the AI-filter limiter (`evaluatePromptFilterRateLimit`) and the public-mutation budget precedent
    (`Mutation.reportSystemError`); consumes AD-8 (`activeOnly`). Epic 0.i1, Story 0.i1a (build the notifyAllModerators
    helper with escaped, throttled templates).
*   **Prevents:** a call site that looks up moderators, fans out or builds `moderatorReviewUrl` by itself (it was copied
    into five places); a template that puts scraper- or user-influenced text into a moderator's inbox unescaped
    (database error text, a post URL, an event name); a header-injected subject; the same alert sent on every
    occurrence, so a failing write floods the inbox; a moderator-only mail reaching an ordinary user through a
    single-recipient call; a mail dropped because the Lambda froze after the response.
*   **Rule:**
    1.  **One helper.** `notifyAllModerators(templateKey, vars, options?)` is the only code that looks up moderators or
        builds `moderatorReviewUrl` (from `WEB_APP_BASE_URL` and the template's path in `MODERATOR_REVIEW_PATHS`). A caller
        passes the template's variables without the URL; passing one is a type error and is overwritten at runtime.
        The lookup reads active moderators only (`activeOnly(users)`).
    2.  **Every template escapes.** `renderEmailTemplate` escapes every interpolated value in the `html` part
        (`escapeHtml`), removes line breaks and control characters from the `subject` (`sanitizeSubjectValue`) and leaves
        the `text` part unchanged. It applies to every template key with no opt-in, so a template added later is escaped
        by construction. A URL variable placed in `href` is protected against attribute break-out only, not against a
        `javascript:` scheme: every URL variable today is built by the server, and a template that takes a URL from
        untrusted text needs a scheme check at its call site.
    3.  **Throttled per template and entity.** Before any send the helper claims one slot in `alert_email_rate_limits`
        through `takeAlertEmailBudget(key, { maxSends: 1, windowMinutes })`, key
        `moderator-notify:{templateKey}:{first 32 hex of sha256 of the entity}` (the entity text is hashed, never stored).
        The window is `MODERATOR_NOTIFY_COOLDOWN_MINUTES`, default 60, a FIXED window opened by the first send, not a
        sliding one. The entity is the caller's `entityKey` or the template's rule in
        `MODERATOR_NOTIFICATION_ENTITY_KEYS` (the audit trail uses `source`, never `message` or `context`). A
        database error while claiming sends nothing (fail closed). The claim is released when every send fails, so a
        mail nobody received does not silence the next occurrence; it is kept when at least one send succeeded. Rows older
        than 30 days are pruned best effort, matching only `moderator-notify:` keys; the cooldown setting is therefore capped
        at 10080 minutes (7 days) in `env.ts`, so a live window is never pruned.
    4.  **Single-recipient mode.** `options.recipientUserId` notifies only that user, and only if they are an active
        moderator; any other id is refused (`refused_not_moderator`), nothing is sent and no slot is spent. The slot is per
        template, entity and recipient. Story 10.13 (notify when a job finishes) is its first user: the template `JOB_FINISHED_MODERATOR_NOTICE` (review path `/jobs`, entity the group's smallest job id) is mailed to a moderator who owns the job, grouped like the push (AD-53 Rule 18).
    5.  **Typed result, awaited, quiet.** The helper never throws and returns `sent`, `failed`, `throttled`,
        `no_moderators`, `refused_not_moderator` or `error` (stage `lookup` or `throttle`). The send is awaited, never
        fire-and-forget (the API and AI-processor Lambdas freeze after the response). A log line holds the template key,
        the status and counts, and a user id on a failed send, never an address, a name or a variable value.
    6.  **Adoption.** Moved in Story 0.i1a: the dangerous-report alert (throttle entity: the event id) and the scraper
        provider-down alert (entity: the provider). Moves next: the two location-change alerts in Story 0.i1b (its mail for a change entering AWAITING_APPROVAL already exists; the work is moving it onto the helper) and the audit-trail alert in Story 0.i1c (route the
        scraper audit-trail alert through the shared helper). Story 10.13 adds its own template key, review path and entity
        rule (the exhaustive Records fail the type check until it does).
    7.  **Not covered here.** `SYSTEM_ERROR_ALERT` (one fixed address, its own budget in `Mutation.reportSystemError`) and
        the user-facing mails (`QUOTA_EXHAUSTION_WARNING`, `INVALID_API_KEY_ALERT`) are not moderator notifications. FIND-020's
        residual stays unresolved: the audit-trail alert depends on the same database it may be reporting on, and a
        database error in the throttle means it is not sent. The repo-wide ratchet that no file bypasses the helper is
        Story 0.i1z.
*   **Rejected:** a dedicated throttle table (a migration, a second concurrency mechanism, and a clash in numbering with
    Story 10.13's migration); a sliding "last sent at" cooldown (needs a column the shared table lacks); a CloudWatch alarm
    and SNS topic (Story 3.4q chose the database-backed path); failing open when the throttle cannot be read (a flood is the
    worse failure); escaping the `text` part (it would show `&amp;` to the reader).
*   **Enforced by:** `render-template.escaping.test.ts` (every template with a script-bearing payload, and the named
    dangerous-report and audit-trail cases), `moderator-notification.test.ts` (every template that links to the review page
    is a moderator template and has a path and an entity rule), `notify-all-moderators.test.ts` and
    `notify-all-moderators.integration.test.ts` (fan-out, URL, throttle, release, single mode, rendering through the helper),
    `alert-email-budget-store.test.ts` (compare-and-swap under five parallel calls, release, prune), the adapter test for
    the SES `Html.Data` and `Text.Data` split; Story 0.i1z adds the sweep. Numbering checked on all nine local branches on
    2026-11-14: AD-53 was the highest.

### AD-55: Registration Options Live in Their Own Table; Contact Is Bounded; the Read Is Uncached and Safe [Epic 12; table BUILT by Story 12.1, the read BUILT by Story 12.3, phone storage and deletion BUILT by Story 12.8, the reveal API BUILT by Story 12.10 part A, the rest PLANNED]

*   **Status:** Built in parts (the rest is planned); this is what is built. **Built by Story 12.10 part A (2026-12-20):** rule 3's reveal: `Mutation.revealRegistrationContact(optionId)` (public, `PUBLIC_ROOT_FIELDS`, outcome `REVEALED | RATE_LIMITED | UNAVAILABLE`, order: id form, option row within retention, kill switch, then one slot of the per-IP budget shared with `/go/`; Story 12.10 part A2 (API) makes it four tiers per IP, default 10 per 5 minutes, 30 per hour, 120 per 12 hours, 200 per day, and adds a nullable `retryAfterSeconds` to the `RATE_LIMITED` answers) and the descriptor field `whatsAppMessage(locale)`; the web actions and preview are part B. **Built by Story 12.8 (2026-12-20):** rule 2's phone storage and hard deletion (migration 0111 adds the unique index `(event_id, type, phone_e164)`; the sweep is a counted step of the 5-minute job-engine sweep; a moderator takedown and the cascade also delete); **the raw-caption blank is Story 12.8a, BUILT 2026-12-22:** the counted sweep step `blankExpiredPostCaptions` sets `posts.content` to `null` once every linked event (live or soft-deleted) is 30 days past its end, through the shared builder `buildEventWithinCaptionRetentionCondition` (grace 30); a post with an event that has no schedule row, a running extraction or no linked event is left alone. **Built by Story 12.3 (2026-12-02):** rule 3's read (`Query.registrationOptions(eventId)`, safe descriptors only, public root field) and rule 2's read predicate (`buildEventWithinRetentionCondition` in `packages/graphql-select`, the one "event end + 1 day" definition that the Story 12.8 sweep reuses); **Built by Story 12.1a (2026-12-02):** the moderator re-extract preview shows the options (the visitor UI stays planned). **Backfill script built by Story 12.1b (2026-12-16):** `backfill-registration-options.ts` gives the events that are live already their `IMAGE` options (insert only, through the Story 0.55 harness, which gained an insert mode); the production run is the owner's step, after the merge and before Story 12.5a ships. **Selection rule amended 2026-12-17 (CC-261217-njt), built by Story 12.1c (2026-12-17):** `selectRegistrationOptions` picks a link by three signals (label, path or query, platform hints that only add) instead of the host gate; the production run (dry run, then apply) is still the owner's step. **Story 12.3a part A (API, 2026-12-20) built:** the descriptor carries `destinationKind` (`DIRECT`, `SHORTENER`, `LINK_HUB`), computed at read time by `classifyDestinationHost` (`packages/domain`) from the destination host and two lists, nothing stored, no network call. Part B (web, 2026-12-20) built the caution mark as a component and its EN and ID text (`DestinationCaution` in `packages/ui`, no reader of its own, no query); still planned: showing it beside the host, which Stories 12.5a and 12.6 must do when they build the readers. Still planned: the web side of the reveal (12.10 part B), QR (12.2). **Built by Story 12.1 (2026-12-02):** rule 1, the table `registration_options` (migration 0107; `LINK` rows only at that time; Story 12.8 added the phone rows), the selection rule `selectRegistrationOptions` (`packages/domain`), the write in ingestion, enrich, merge, undo and the re-extract preview, and the permanent-delete cascade of rule 2. **Correction rule (owner answer Q3b, 2026-12-02):** a correction that sets `links` only **removes** the `LINK` options (source `CAPTION` or `IMAGE`) whose URL is no longer listed; it never adds an option, because `submitCorrection` needs only a signed-in user and applies at once, so no unreviewed user input may reach the call-to-action bar. A correction that omits `links` changes nothing (Story 4.10's three-state rule). **Enrich rule:** an additive enrich (a stub repeat) does not union options either, since it leaves `events.links` alone. **Size rule:** a URL over 2000 bytes stays in `events.links` and is not an option (the unique index row limit). **Still planned:** the reveal (12.10), QR (12.2) and the UI. (The whole decision was planned by CC-261124-vjh, `sprint-change-proposal-2026-11-24-registration-extraction.md`, approved 2026-11-27.)
*   **Built by Story 12.10 part B (web, 2026-12-21):** rule 3's actions: the event page reads the descriptor after hydration (a client query, never the cached event read) and shows a "Contact the organizer" section; the number is requested by a press only, kept in the tile's own state (never stored, logged, cached or put in analytics), shown in an element with `ph-no-capture`, and `posthog.init` sets `session_recording.blockClass` to the same class. **AD-5 Rule 3 entry:** the one new event is `registration_contact_revealed`, payload `{ optionType: 'WHATSAPP' | 'PHONE' }` and nothing else, on `REVEALED` only. A real session-replay check stays an owner local step (NOT done).
*   **Binds:** a new table `registration_options` (Story 12.1), the registration read (Story 12.3), the phone-reveal operation (Story 12.10), the retention sweep step (Story 12.8, old Story 12.9), enrich and merge (AD-30 Rule 9).
*   **Prevents:** registration links and phones stored on schedules or events; a price on a button; a phone or full organizer URL in cached HTML, meta tags, share cards or analytics; a soft-deleted phone that lives on.
*   **Rule:**
    1.  **Table.** `registration_options(id, event_id, type LINK|WHATSAPP|PHONE|FILE|CONTACT, label, url, phone_e164, source CAPTION|IMAGE|QR, low_confidence, ...)`, RLS like the event tables, **no price column** (tiers belong to the event, AD-60). `low_confidence` is set by code when the option was read from an image.
    2.  **Bounded contact.** A phone is stored only here, as E.164 (transit and raw-caption copies: see AD-56 Rule), never with a person's name (AD-56). Hard-deleted (AD-8 exception) at event end + 1 day, on a moderator takedown (`restoreEvent(action: DELETE)` only; not the `mergeEvents` loser and not the cancelled-reports auto soft-delete, whose rows wait for the sweep), on permanent delete and when a re-extract no longer finds it; the read predicate already hides an option past its retention so a late sweep shows nothing (built by Story 12.3 for options that carry a number: `buildEventWithinRetentionCondition`).
    3.  **Read shape.** The public read (Story 12.3, built 2026-12-02) is a separate **uncached** query (never through `get-event-by-slug-cached.ts`, never part of `Query.events`) returning only safe descriptors: opaque option id, label, type, destination host, masked phone (`+62 8** **** 12`). It never returns the full URL or the number. The number is returned only on a user action: a public POST with a per-IP rate limit (AD-7).
    4.  **Excluded** from meta tags, share payloads and analytics events.
*   **Enforced by:** the Story 12.3 read test (no URL or number in the descriptor), the Story 12.8 retention test, ratchet 12.z.

### AD-56: One Deterministic Phone Detector and Contact Scrub [Epic 12; BUILT by Story 12.8; the raw-caption blank BUILT by Story 12.8a]

*   **Status:** Built by Story 12.8 (2026-12-20). Every other private contact is still discarded (Story 3.6i). Built: `detectRegistrationPhones`, `scrubContactData`, the exhaustive field map `scrubExtractedEvent`, the phone options (only for a post with exactly one event), the 5-minute deletion sweep and the 1-day dead-letter retention of `DataIngestionQueue`. **Built by Story 12.8a (2026-12-22): `posts.content` is blanked to `null` 30 days after the last linked event ends (sweep step `blankExpiredPostCaptions`, 500 posts per statement, 10 statements per run, count-only log). `unprocessed_scraper_payloads` is a separate copy and is never purged (BUG-261220-zhp, open).** `contactInfo` is not blunt-scrubbed: official office landlines stay, every Indonesian mobile number is removed. `sanitizeEventLinks` drops a link whose URL carries a phone number (by host, or an Indonesian mobile number in its decoded path, query or fragment, each ASCII percent escape decoded on its own and the text again until it is stable (at most 8 passes); a link a user adds through `submitCorrection` too) and scrubs link labels, so no new write leaves a number in `events.links` (rows stored before this story are not purged). The AI-assisted correction proposal (`process-manual-extraction-job.ts`) passes `scrubExtractedEvent` as well (owner decision 2026-12-20).
*   **Binds:** `detectRegistrationPhones` and `scrubContactData` in `packages/domain/src/contact/` (100% unit tested, `libphonenumber-js/max`, backend only: never imported by `apps/web` or `packages/ui`); every write path that stores free text from a post.
*   **Prevents:** the model deciding what a phone is; a phone kept in a description, a performer line, a highlight or an audit row.
*   **Rule:** detection is code, not model: mobile numbers only (also when written with a spaced dash or keycap digits), kept only when a registration or contact cue is near the number and no payment cue decides against it (the nearest cue wins; an ambiguous word such as `Dana` counts only in a payment context; a post-event recap needs two distinct recap cues, at least one of them strong); the phone column of `registration_options` is the only place the product stores a number on purpose (the copies that remain are the `DataIngestionQueue` message for up to 4 days, the dead-letter queue for 1 day, and `posts.content` until Story 12.8a); every other free-text field passes `scrubContactData` before it is stored.
*   **Enforced by:** domain unit tests; the Story 3.6j performer-contact guard still runs.

### AD-57: QR Decode Step and Outbound Link Trust Go Through One First-Party Endpoint [PLANNED: Epic 12, Stories 12.4, 12.10, 12.z and 12.2; NOT YET BUILT]

*   **Status:** Planned by CC-261124-vjh. Today the event links of Story 0.37 render as plain `<a href={url}>` and the public `Event.links` returns the full URL; both stay so until Story 12.4 ships.
*   **Built, Story 12.10 part B (web, 2026-12-21):** `/go/{id}` reads `?lang=en|id` (closed) before the cookie and sends the closed `RegistrationMessageLocale`; `RATE_LIMITED` is an HTTP 429 first-party page (`link-rate-limited`) with `Retry-After` and an accurate countdown from `retryAfterSeconds`; a `tel:` answer (strict E.164 pattern only) is served in place as the first-party `link-call` page through a short-lived signed internal header (no redirect, no second slot, the number never in a URL); an `https:` destination on a host that is not in `OUTBOUND_ALLOWED_HOSTS` (the owner's seven ticketing hosts, answer 14; exact host, pinned entry count) is a 302 to `link-warning/{id}`; `/go/` fetches its own first-party pages from a configured origin (`GO_SELF_ORIGIN`, else the platform's own URL), never from a request header, and the warning 302 has a relative `Location`; the ratchet of old Story 12.11z is `event-detail-outbound-links.ratchet.test.ts` (default-deny; its reasoned exemption list is capped by the owner (8 in review round 1, 10 in round 2) and can only shrink; the post-reveal `tel:` anchor in `RevealedNumberBlock.tsx` is one of them, and the warning page's Continue anchor is the one exemption of `outbound-link-warning.ratchet.test.ts`). The warning page resolves the id again: a rate-limited answer shows the calm wait content, a failed one a "could not check this link" content with a retry, any other non-warnable answer the unavailable content.
*   **Binds:** the endpoint `/go/{opaqueId}`; `isAllowedDestination` (scheme allow-list and host blocklist) in `packages/domain`; `EventDetailView.tsx`'s link list and every event-detail action; the QR decode step in the AI-processor Lambda (Story 12.2).
*   **Prevents:** an organizer or scraped destination in the page; an open redirect; `window.open` after an async fetch (popup blockers drop it); a payment QR shown as Register; a QR decoder that runs the AI processor out of memory.
*   **Rule:**
    1.  **Link endpoint.** Every action and every organizer link of the event detail is `<a href="/go/{opaqueId}" target="_blank" rel="noopener noreferrer">`. The endpoint accepts only an opaque id, never a URL, and on every request checks the scheme allow-list (`https`, `wa.me` over https, `tel`; **superseded by the owner decisions B2 and B3 below: `http` is upgraded to `https`, and a destination that carries a number is unavailable until Story 12.10**), a host blocklist that applies at once to every event (past ones included) and a kill switch per option or link, then answers **302**; an unknown, expired or blocked id answers a first-party page. Click logging is by POST, or GET logging accepted as noisy. Validation on write stays the main control. The destination host stays visible next to the action. **Owner decisions, 2026-12-02 (Story 12.4 creation):** a stored `http://` URL is never redirected to as `http`: the endpoint rewrites the scheme to `https` (scheme only, no probing) and then applies the same checks; any other scheme is unavailable; and a destination that carries a phone number (an option with a number, or a link on a phone-number host) answers the unavailable page until Story 12.10 adds the per-IP budget, because the resolve operation is a public API field and a direct call bypasses any limit in the web route.
    2.  **Scope.** Registration links, QR-derived links, WhatsApp, phone, files, contacts and the event links of Story 0.37 (`events.links`). First-party navigation (calendar, share, map link) is exempt by name.
    3.  **Event-link ids.** Derived at read time, never stored, no data write, so every event works, past ones included: the id is the event id plus a keyed hash (HMAC with a server secret) of the link's URL, and the endpoint resolves it by recomputing over that event's `events.links`. The public `Event.links` returns descriptors (id, label, host) and no `url`; the correction dialog and the re-extract preview read full URLs through a gated query. Writes still pass `sanitizeEventLinks`.
    4.  **QR (Story 12.2, last in Epic 12). [BUILT behind a switch, Story 12.2, 2026-12-30: the decoder, its pure rules (`classifyQrPayload`, `selectQrRegistrationOptions`), the one-event rule, the closed payment list and the re-extract preview wiring exist; `QR_DECODE_ENABLED` is off by default and the owner turns it on after the merge; NOT built: the `sharedLink` feed into AD-30 Rule 7, and a model-read label next to the code (the label is only reused from a model-read link with the same normalised URL, else null); the memory gate below is NOT passed or claimed by the build (point 1 is written in `docs/infrastructure/incidents/2026-12-30-ai-processor-out-of-memory.md`, point 2 is read from the production logs after release, the developer's local paired measurement is in `docs/infrastructure/2-backend.md`).]** Decoding (`zxing-wasm`) runs in the AI-processor Lambda on a downscaled copy of the same slides the extraction reads; a button needs a decoded payload; redirectors are followed only per the link policy; a code is paired with its nearby label; a payment payload is never a Register button; a decoded link can feed AD-30 Rule 7 as a `sharedLink` clue. **Memory gate before it ships:** the cause of the AI-processor out-of-memory seen since 2026-11-20 is understood and written down, and the replay (AD-61) shows peak memory with decoding at most 10% above the same replay without it and below 80% of the configured memory.
*   **Costs:** one more hop and a new single point of failure for every registration and event-link click.
*   **Enforced by:** ratchet 12.z (no organizer URL in `href`, `window.open` or `location` other than `/go/`), the Story 12.4 rendered-page test, the Story 12.2 replay.
*   **Deferred:** where the endpoint runs (a web route handler or an API Lambda route) is decided in Story 12.4; both satisfy this rule as long as the link stays first-party and the destination never reaches the page. **Decided 2026-12-02 (owner):** a web route handler plus the public API field `Query.resolveOutboundLink(id)`.
*   **Built, part A of Story 12.4 (API only, 2026-12-03; the `/go/[id]` route, the unavailable page and every UI change are parts B and C and stay PLANNED):** `Query.resolveOutboundLink` (public, id only; order: id form, scheme allow-list with the `http` to `https` rewrite, host blocklist, kill switch; no reason given), the table `outbound_link_blocks` with three `requireModerator` operations, `Event.links` as `EventLinkDescriptor { id label host url }` (the label through `toSafeRegistrationLabel`; `url` still served until part C), the gated read `Query.eventLinksForCorrection` (`requireAuth`), and the keyed id `el_<event uuid>_<hash>` (HMAC-SHA256 of `el1\n<event id>\n<stored URL>`, key `LINK_ID_HMAC_SECRET`, a CDK-generated secret read by the API Lambda only; no secret means no event-link id, fail closed). The pure rules are in `packages/domain/src/events/` (`outbound-link-policy.ts`, `outbound-link-id.ts`, `stored-event-links.ts`), the HMAC and SQL in `apps/backend/src/lib/outbound-links/`. **Owner decisions of 2026-12-02:** a stored `http` URL is rewritten to `https` (scheme only, no probing) and then passes the same checks; a destination that carries a phone number (option or event link, matched by `carriesPhoneNumber`) is UNAVAILABLE until Story 12.10 lifts the check together with its per-IP budget; the secret is created by CDK, not by hand.
*   **Built, part B of Story 12.4 (web, 2026-12-04; part C is the next bullet):** `apps/web/src/app/go/[id]/route.ts` (outside the locale segment; one exported `GET`; an id that is not of the `ro_` or `el_` form answers 404 without calling the API) posts the public field `resolveOutboundLink` server to server with only a `Content-Type` header (15 s timeout and `maxDuration = 30` on the route; **amended 2026-12-04**, owner decision in a popup of the owner's local session, relayed: built with 5 s, but slow API requests in production made valid links answer 503; no retry, the id only as a variable) and answers **302** (passed explicitly: `NextResponse.redirect` defaults to 307) after re-checking the target as an absolute `https:` URL, **404** with the first-party page when the API says UNAVAILABLE, or **503** with the same page when the call fails; every answer carries `Cache-Control: no-store` and `X-Robots-Tag: noindex`. The route handler cannot render a page (`NextResponse.rewrite` throws there and `notFound()` answers an empty body, both read in Next 15.5), so it serves the HTML of the real page `/{locale}/link-unavailable`, fetched from its own origin without following redirects and used only for status 200 with `Content-Type: text/html`, else a minimal built-in document with the same messages. `robots.ts` disallows `/go/`; the live `apps/web/src/middleware.ts` matcher skips `go/`. The event page reads `links { id label host }` (never `url`) and renders `<a href="/go/{id}" target="_blank" rel="noopener noreferrer">`; the correction dialog is seeded once per opening from `eventLinksForCorrection` (raw label) and never sends `links` when that read failed. Not verified: whether a Vercel route handler receives the visitor IP header (owner-run preview request before Story 12.10).
*   **Built, part C of Story 12.4 (API only, 2026-12-04):** `EventLinkDescriptor.url` is a nullable output field with a resolver that always returns `null`; the stored URL stays in the resolver parent only so `id` and `host` can be derived. A document that still selects `links { url label }` (a browser tab opened before part B) validates and reads `url: null`. `EventLink`, `ReextractionPreviewLink`, `eventLinksForCorrection` and `resolveOutboundLink` keep their `url`. A type-aware ratchet (`event-link-descriptor-url.ratchet.test.ts`) fails when a web `.graphql` document selects the descriptor's `url`. Removing the field is a later, optional API-only change (no story).

### AD-58: Stage per Schedule Row; One Function Writes the Display and Main Flags; Generated Display Dates [Epic 11: columns BUILT (Story 11.3), title rule BUILT (Story 11.5); stages written by Story 11.4, flags by Story 11.13, active events and the healing step BUILT by Story 11.11 (the production backfill run is the owner's)]

*   **Status:** Planned by CC-261124-vjh. The list still reads the real dates and the model's main flag. **Built (Story 11.3):** migration 0106 adds `schedules.stage` (`text`, CHECK on the six values, default `event`), `stage_source` (`text`, CHECK on `default | model | rule_v2 | moderator`, default `default`) and `is_display` (default true); the three display columns `display_start_date`, `display_end_date` and `display_is_dummy` as `GENERATED ALWAYS ... STORED` with the Rule 3 expressions (hand-written SQL, declared as plain columns in `schema.ts` and never written); the partial index `schedule_display_date_idx`; nine nullable `events` columns (`prizes`, `promos`, `inclusions`, `is_free`, `highlight`, `highlight_rules_version`, `core_event_name`, `activity_type`, `price_tiers`); and the trigram index `idx_events_core_event_name_trgm`. Every row keeps `event`, `default`, displayed, so the display columns equal the real dates; nothing writes or reads the new columns yet. **Built (Story 11.5):** the title rule, `classifyStage({title, startDate, endDate})` per row and `classifyEventStages(rowsOfOneEvent)` per event in `packages/domain/src/events/classify-stage.ts` (return the five `TitleRuleStage` values, never `other`; a ticket-sale row with one date becomes `event` only in `classifyEventStages`, and only when no row of the event is `event`), and the `ScheduleStage` type in `packages/shared-types`; nothing calls the rule yet, the rest stays PLANNED. **Built (Story 11.11):** the healing step (`healDisplayFlags`, `apps/backend/src/lib/events/heal-display-flags.ts`, right before the highlight recompute in the 5-minute sweep, 100 repairs, 20 failures, 60 s per run), its read-only drift count (`apps/backend/scripts/count-display-flag-drift.ts`, one drift definition `findDisplayFlagDrift`) and the one-off backfill of active events (`apps/backend/src/lib/data-scripts/backfill-active-events.ts`; `classifyEventStages` takes the stored stages of rows from other sources). Applied on production by the owner, after the merge.
*   **Binds:** columns `schedules.stage` (NOT NULL, default `event`), `schedules.stage_source` (`default | model | rule_v2 | moderator`, default `default`), `schedules.is_display boolean NOT NULL DEFAULT true`; generated columns `display_start_date`, `display_end_date`, `display_is_dummy`; partial index `schedule_display_date_idx ON schedules (event_id, COALESCE(display_end_date, display_start_date), display_start_date) WHERE is_display` (hand-written SQL); `computeDisplayFlags(rowsOfOneEvent)` and the stage guard and title rule v2 in `packages/domain`; every schedule write path.
*   **Prevents:** a registration window winning the card date; a model-chosen main flag; flags drifting because one write path forgot them; a date copy on `events`; a database trigger duplicating the rules in plpgsql.
*   **Rule:**
    1.  **Stage.** Required per row; a code guard fills a missing stage; `stage_source` records who set it and protects moderator-set stages from the backfill.
    2.  **One writer.** `computeDisplayFlags` is the only code that writes `is_display` and `is_main_schedule`, from all rows of one event, with the six date rules of the PRD (FR136) and the `other` rule (`other` counts only when every row is `other`); it reads `activityType` when present (race-pack rule). **Registration-date rule (amended 2026-12-12, `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`):** a registration date belongs to participants by default; a pure domain function labels a registration row whose title names a tenant, vendor or sponsor registration (tenant, booth, vendor, sponsor, UMKM; matched as whole words, ignoring case), and `computeDisplayFlags` never flags such a row and never makes a dummy date from it; when the event's `registrationAudience` is `VENDOR` or `SPONSOR`, no registration row of the event is flagged; `MIXED` never acts. Computed, never stored. A vendor-only event therefore has no flagged row and drops out of every reader of the display columns (the default visibility conditions, `buildDefaultEventVisibilityConditions`); moderators still see it; it stops being active under the normal active rule (no separate expiry). From Story 11.13 on, the model's `isMainSchedule` is ignored. Every write path calls it: extraction ingestion, manual correction, merge, set primary post, re-extract apply, backfill, admin scripts.
    3.  **Generated columns.** `display_start_date` = the real start date, or for a flagged `registration` row the real end of the window (`COALESCE(event_end_date, event_start_date)`), NULL when not flagged; `display_end_date` = the real end date, NULL for a flagged `registration` row and when not flagged; `display_is_dummy` = flagged and stage neither `event` nor `other`. A competition `submission` row keeps its real dates. Several main schedules per event are allowed; the ORDER BY picks the nearest upcoming flagged row.
    4.  **Rollout.** The migration flags every row, so the list is identical until stages are written; readers switch at once (AD-17); no reader gate.
    5.  **Healing step (decided 2026-11-27, A13):** a step of the existing **5-minute `job-engine-sweep`** (database only, already the retention host; no new rule, no vendor call) recomputes the flags of **active** events only (at least one schedule whose end date, else start date, is not past in its own time zone), repairs rows that differ and logs the repaired count; past events are never swept. A read-only mode only counts.
*   **Enforced by:** the ratchet of Story 11.13 (formerly 11.18z: no write of `is_display` or `is_main_schedule` outside the function; every schedule write path calls it), the Story 11.13 fixtures and `EXPLAIN` test, the Story 11.11 drift count (formerly 11.12).
*   **Planned amendment, CC-261223-j4n (2026-12-23, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`; owner decision option A), Epic 11 (Stories 11.33 to 11.35); the Story 11.33 items (1) to (5) BUILT (Story 11.33, done); the matcher is AD-30 above (Story 11.35).** (1) *Column* `[BUILT: Story 11.33]`: `schedules.date_precision text NOT NULL DEFAULT 'day'`, CHECK on `day | month` (the 0106 pattern; closed list `DATE_PRECISIONS` in `packages/shared-types`). The generated display columns do **not** read it, so they, `schedule_display_date_idx` and `schedule_display_range_gist_idx` stay as built (no drop and re-create). A `month` row's start is the first and its end the last day of one month, with no times, built only by `normalizeMonthSchedule` (`packages/domain`); corrections and moderator date edits write `day`. (2) *Display rule 0* (evaluated before rules 1 to 5 of Rule 2, in `computeDisplayFlags`): a `month` row is not flagged when the event has a `day` row whose start date is in that month and whose stage is `event` or the month row's stage; a month-only event follows rules 1 to 5. (3) *Readers* (AD-17 field map, one optional `precisionCol` on the `scheduleDateRange` descriptor): a `month` row matches an `overlaps` window only when the window is open-ended or contains its whole display range, so Today, Next 7 days, a week, a weekday filter and the weekly calendar leave it out while Anytime, hide-past, `UPCOMING` and a whole-month window keep it; the containment test reads the row's stored first and last day (an optional `precisionStartCol` and `precisionEndCol` pair on the descriptor, Story 11.34), not the display columns, because a flagged `registration` row displays only its end; its sort date in the next-date ordering is its last day; it has no calendar addition. (4) *GraphQL:* `enum DatePrecision { day month }` and `Schedule.datePrecision: DatePrecision!`, API before web. (5) *Not reclassified:* stored first-to-last-day rows stay `day`; a change needs the owner's labelled check (backlog `IDEA-261223-mmq`). Enforced by: the Story 11.33 reader tests on local Postgres, a source-scan ratchet that only `normalizeMonthSchedule`'s callers write `'month'`, the Story 11.13 flag ratchet.
*   **Amendment (2026-12-25), Epic 16; BUILT by Story 16.2 (2026-12-31):** the default order gains the start time as its second key (AD-70).

### AD-59: The Highlight Is Composed in Code by One Function; the Card Highlight Is Stored, the Detail List Is Read-Time [PLANNED: Epic 11, Story 11.13 (composer, recompute, ratchet), Stories 11.14 and 11.25 (display); NOT YET BUILT]

*   **Status:** Planned by CC-261124-vjh. Today there is no highlight column and no composer in production (the composer exists only in the POC).
*   **Binds:** `composeHighlight(facts, mode)` in `packages/domain`; `events.highlight` (`text`, no length limit) and `events.highlight_rules_version`; every write path; the event detail; the re-extract preview. **Facts storage (decided 2026-12-12, owner):** the composer's input is typed facts (`PrizeFact` and `PromoFact` with a `kind`, from the frozen RC schema); `events.prizes` and `events.promos` are `jsonb` after Story 11.4's migration (they were planned as `text[]` by Story 11.3 and are empty and unread), `events.inclusions` stays `text[]`.
*   **Prevents:** the model writing a highlight; card and detail disagreeing; a length cut or "+N" in the data; a past event's text rewritten by a rules change.
*   **Rule:**
    1.  `detail` mode returns the ordered list from every rung of the type ladder that has content, at read time, no limit. `card` mode is its first item, whole (no length limit, no skip, no cut, no buy-get cut; academic degrees after the first comma of a name removed), stored with the rules version.
    1a. **Ladder head (amended 2026-12-12, `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`):** when an event has two or more `VARIANT` tiers, their labels form the first item ("<Label> (3): 3K, 5K, 10K"); when an event has three or more named schedule items within about 7 days, or two or more with speakers, their names (day and session sequence labels removed) form the first item (decision A); the tier list comes before the item names when both apply. `TIME_WINDOW`-only tiers and `VENDOR` or `SPONSOR` tiers never form a highlight. Schedule titles feed only the item-name fact.
    2.  A list item of two or more values is "<Label> (<count>): <every value>"; one value or a single value has no count; no "+N"; a label word at the start of a list value is dropped; the count lives only in the text.
    3.  Every write path (extraction, manual correction, merge, re-extract apply, backfill) stores it through the function; the re-extract preview shows the same output without writing (AD-40).
    4.  **Recompute (decided 2026-11-27, A13):** a step of the same 5-minute `job-engine-sweep` (no LLM) rewrites the stored highlight of **active** events whose `highlight_rules_version` is older than the code's and logs the count; past events keep their stored text.
*   **Enforced by:** the Story 11.13 ratchet (no write of `events.highlight` outside the function), the Story 11.13 property test (card = first detail item).

### AD-60: One Best-Effort Post-Extraction Call for Location Keywords, Event Tiers, the Core Event Name, Registration Audience and Participation Mode [PLANNED: Epic 11, Story 11.4; tier display Epic 12, Story 12.6; NOT YET BUILT]

*   **Status:** Planned by CC-261124-vjh. Today the second call per post is the location-keywords call only. **Layer 2 BUILT (Story 11.15, 2026-12-18):** the local re-read (`apps/backend/scripts/layer2-reread.ts`, behind `LocalModelReader`) and the data script `backfill-active-events-reread.ts` fill the facts, core name, activity type, tiers and schedule performers of active events only where empty (production run: the owner's step). **Built (Story 11.11):** the core-name and activity-type code rule (`deriveCoreEventName`, readable name, a type only on a cue word, never `NONE`) and the stored-price splitter (`splitPriceString`, `decideBackfillTiers`, kind `VARIANT`, no union with stored tiers) in `packages/domain`, used by the active-events backfill.
*   **Binds:** the post-extraction call in the AI processor; `decideTiersPerEvent` and the core-name code rule in `packages/domain`; the tier storage; `events.core_event_name`, `events.activity_type`.
*   **Prevents:** a price on a registration button; `ticketPrice` replaced by tiers; a third request on single-event posts; a tier call on the stepped path; a displayed core name.
*   **Rule:**
    1.  **Shape.** One-event post: one merged call returning location keywords, priced options, `coreEventName`, `activityType` (2 requests per post). Two or more events: the location call returns location keywords **and** `coreEventName` / `activityType` for every event (decided 2026-11-27, A13: the per-post call already sees every event, and the tier call keeps the measured tier-only prompt), plus a separate per-event tier call (3 requests). Stepped path: no tier call, location per step.
    2.  **Inputs.** The caption and the per-event `ticketPrice` strings the extraction returned; images are not sent. `ticketPrice` stays an extraction output and stays written to `schedules.ticket_price`.
    3.  **Tiers.** Only when two distinct amounts exist inside one event; they belong to the event; audience `PUBLIC | STUDENT | CHILD | MEMBER | LOCAL_RESIDENT | GROUP | OTHER`; `fromPrice` = the lowest positive PUBLIC amount (derived; **amended 2026-12-24, Story 12.6 Part B:** the amount SHOWN beside the buttons follows the display rule below, `computeFromPrice` keeps this PUBLIC-only rule for the extraction merge); `low_confidence` set by code when the amount is not in the caption text. **Storage (decided 2026-11-27):** a `jsonb` column `events.price_tiers` validated by a domain schema, not a table (no joins on the hot path; enrich and merge union the array).
    4.  **Best effort.** Each part is validated separately; a failed part leaves the others and the extraction result (AD-52).
    5.  `coreEventName` and `activityType` are matching inputs only (AD-30 Rule 7), never displayed. **Amended 2026-12-27 (owner, AD-63 Q7):** one exception, for Epic 13: the core name may be shown as the name of an event group (`event_groups.name`). `activityType` is still never displayed.
*   **Amendment (amended 2026-12-12, `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`) (supersedes Rules 1 and 3 where they differ):**
    1.  **Frozen prompts.** Arm S (one-event post: location keywords, `EventTier` options, `coreEventName`, `activityType`, `registrationAudience`, `participationMode`), arm X (two or more events: per event location keywords, `coreEventName`, `activityType`, `registrationAudience`, `participationMode`) and the per-event tier call v3 (multi-event posts). Fingerprints (sha256 of system text and schema, first 16 hex): S `3bd6da4070ff18cb+159dd9255bc2d937`, X `fcab594fe65d8479+198d082ed20a5fa7`, tier v3 `b1c3e3ce67c8617f+bfacd2f54dd6ec37` (POC findings 12.24; v2 fingerprints are superseded). Request count unchanged (2 or 3 per post).
    2.  **Tiers** are `EventTier` (PRD 4.23): kind `VARIANT | TIME_WINDOW | OTHER`; audience adds `VENDOR | SPONSOR`; price optional; written when an event has two or more tiers; `fromPrice` = lowest positive `PUBLIC` amount (the rule of the extraction merge, `computeFromPrice`). **Shown price, amended 2026-12-24 (owner, Story 12.6 Part B):** `Event.fromPrice` is the lowest positive price among every tier except `VENDOR` and `SPONSOR`, skipping a tier whose `endDate` is before today in the event's timezone (the first non-empty `RESOLVED` schedule timezone, ordered by `is_display` first, then the `event` stage, then the main schedule, then the earliest start date and the id, else Asia/Jakarta; a tier ending today counts, a tier with no end date counts); free never sets it; null when none. It is the separate pure rule `computeDisplayFromPrice` (`packages/domain`), derived at read time and never stored; `Event.eventTiers` serves every stored tier (`VENDOR` and `SPONSOR` included, for the detail page only), through `readStoredEventTiers`. Both are resolved from the parent row select by the AD-17 field map (`dependencies` of `buildOptimizedDrizzleSelect`, no per-row query) and neither is requested by a shared list document (`event-tiers-list-documents.ratchet.test.ts`); `coreEventName` is never a field. **Storage:** `events.event_tiers` (jsonb), renamed from `price_tiers` in Story 11.4's migration (owner decision 2026-12-12; the column was empty and unread).
    3.  **New columns** (Story 11.4, one migration): `events.registration_audience` (`PUBLIC | VENDOR | SPONSOR | MIXED`) and `events.participation_mode` (`compete | move | enjoy | learn | spend | other`), nullable, CHECK constrained; matching and merge inputs only, never displayed. For a merged event (AD-62) `participation_mode` holds the majority mode of its source events, a tie resolved to `move` (assumption, owner not yet decided).
    4.  **Code rules (no prompt change):** a tier price text over 20 characters is rejected; a location item not in the input is ignored; options with a repeated label collapse to one; `MIXED` never decides a card date (AD-58).
*   **Enforced by:** the fingerprint ratchet (AD-61) from Story 11.4 on; the Story 11.13 ratchet (no UI or GraphQL list field exposes `coreEventName`, `activityType`, `registrationAudience` or `participationMode`).

### AD-61: Every Extraction Prompt or Schema Change Passes a Replay Release Gate [Epic 11: seam BUILT (Story 11.1); first release gated by the POC gates; fingerprint ratchet PLANNED (Story 11.4); gate tool BUILT (Story 11.2)]

*   **Status:** Planned by CC-261124-vjh. **The seam is built (Story 11.1); the gate tool is built (Story 11.2, 2026-12-22; no live run has been made with it yet).** The extraction prompt and response schema live in one module, `apps/backend/src/lib/ai-processor/production-extraction-variant.ts`, as the constant `PRODUCTION_EXTRACTION_VARIANT`; the request builder takes a `variant?` option (default: production) and only the system instruction, the response schema and `maxOutputTokens` come from it. A variant is a plain object `{id, buildSystemInstruction, buildResponseSchema, validationSchema, maxOutputTokens?}` (`extraction-variant.ts`); it brings its own AJV validation schema, and the gate scores each arm with that arm's validator. `extraction-variant-checks.ts` checks a variant's structure (every model-facing property declared by its validator; the category glossary before the publish date, AD-44 Rule 4) and measures its schema size against production's. **The size is reported and never refused; no ceiling exists offline,** so whether a larger schema may ship is a gate decision proved by a live A/B run, where a Gemini 400 counts as a failure. The eval harness (`extraction-eval-run.ts`) runs a variant and refuses one with a structure problem before any call. The production request is locked byte for byte by `build-gemini-request.request-lock.test.ts` (fixtures change only in the story that changes the prompt, with the gate report), and a ratchet fails when the prompt or schema is defined anywhere else or when the file holding them is not in the eval workflow's `paths`. **The gate tool (Story 11.2)** is `apps/backend/scripts/run-extraction-replay-gate.ts` (`freeze`, `plan`, `run`, `score`, `release`, `memory-compare`; section "The replay release gate" of `docs/infrastructure/extraction-accuracy-eval.md`): arm A is the request-lock fixtures at a git ref (never the working tree, so a story that changes the prompt still has the old arm) proven to hash to the recorded main fingerprint, arm B the working-tree production variant or a candidate module, both fed the same images; the set, the history and the recordings live outside the repository; `release` prints the new fingerprint and the gate reference for the story that ships the change and edits no file.
*   **Binds:** every change to the extraction prompt or response schema (Stories 11.4, 11.6, 11.8, 12.2 and later); a prompt seam in the extraction request builder (Story 11.1).
*   **Prevents:** a prompt change that collapses events or schedules; a composer precision judged on captions already read; an output-cap regression.
*   **Rule:** interleaved A/B on real posts with images, six or more runs, events and schedules counted against production; a fresh, never-read caption set per release with labels written first. Pass: the new arm loses events or schedules on no gate post more often than the production arm; first-look composer precision not worse than the previous release on its own fresh set (the first release with the no-limit composer sets a new baseline); zero output-cap hits. Reported, not gated: performer and prize variance; image ticket prices of 40 fresh posts read by eye that the extraction missed (two or more trigger the images variant, backlog IDEA-261124-ofm); events with a missing or extra tier on multi-event posts; the core name inside the merged call against the separate-call POC figures; for Story 12.2 the AI-processor peak memory with and without QR decoding. **For a declared second-call candidate (`--second-call-candidate`, Story 11.39a) the "previous release" comparison above does not apply: the bullet "Second-call change" below overrides it for that option (composer precision of arm B against arm A on the same posts and runs; the main-prompt path is unchanged).**
*   **First release and fingerprint ratchet (amended 2026-12-12, `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`):** the first production release of the main prompt RC (`85f1129049f7bb5d+7df66da1030dea3f`, model `gemini-3.5-flash-lite`, `maxOutputTokens` 8192) and of the post-extraction call v4 with the per-event tier call v3 (AD-60 amendment) is gated by the POC gates (findings 12.17 and 12.24). From Story 11.4 on, a ratchet test fails when the system text, the response schema, the model ID (where production reads it: the `GEMINI_MODEL` default and the value the infrastructure sets) or `maxOutputTokens` of any of the four calls differs from the fingerprint recorded by the last passed gate. A code rule that leaves prompt text and schema identical needs no gate. The fingerprint recorded since Story 11.27 (2026-12-24) is `9d0bca31a0eac8e0+bb15322e8ab17692` for the main call: one gate set passed, a second failed on the runaway `slideRoles` list and was accepted by the owner (`BUG-261224-tqr`). Since Story 11.34 (2026-12-26, the `datePrecision` field and month-only dates) it is `16e171de2516c251+c983ca972abd9748`: the owner accepted the verdict with a per-post slack of 1 and composer precision below the previous release within noise. The gate tool (Story 11.2) is built (2026-12-22); it prints the new fingerprints and the gate reference for the story that changes a prompt to record in its own pull request, and the owner runs it.
*   **Second-call change (Story 11.39a, 2026-12-27):** a change to the post-extraction (second) call is gated by the same tool through the declared option `--second-call-candidate` (never the default). Arm A is the second call at the git ref (system text and response schema read from `post-extraction-prompts.ts` there, proven against the fingerprints recorded at the same ref), arm B the working tree; the main call is one shared answer per post and run and each arm runs its second call on a copy of it, in every run; the only fingerprint refusal released is `secondS` and `secondX` (the main fingerprint, the tier fingerprint, the output caps, arm A not being the last gate, the labels and the freshness still stop the tool). The criteria are those of the Rule, with two readings for this option only (owner 2026-12-27): lost events and schedules are judged on the events after the second call, and the composer criterion compares arm B's first-look precision with arm A's on the same posts and runs, beyond the same Wilson noise, instead of with the previous release (a fail stays a `FAIL`, a below-within-noise an `OWNER DECISION`; the labelled public-service precision and recall are not scored by the tool). A release of this kind is recorded only for a `PASS` or an owner-accepted `OWNER DECISION` and keeps no composer precision, so the next main-prompt gate compares with the last main-prompt release. The code of the second-call request and answer handling is the working tree's for both arms. Operator detail: `docs/infrastructure/extraction-accuracy-eval.md`.
*   **Second call changed by Story 11.39 (2026-12-29):** gated on 72 posts, 6 runs, verdict PASS; new `secondS 2622dc316446fb38+7b6adb2249047e02`, `secondX 8129bed1f99feab3+cbf99235b542c0ed`. With `--second-call-candidate`, a `MAX_TOKENS` finish of the shared main answer is a lost run for both arms and is not held against arm B (owner, 2026-12-29). A post the main call finds no event in gets no second call, so it cannot get a type set by that call.
*   **Enforced by:** the fingerprint ratchet; the Story 11.2 gate report attached to every later change.

### AD-62: The Tier Merge Runs in Code After the Post-Extraction Call, Behind a Switch Decided by a Shadow Run [Epic 11: Story 11.23 BUILT in shadow mode, switch off; Story 11.24 (the switch decision) NOT YET DONE]

*   **Status:** Added 2026-12-12 (`sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md`). **Story 11.23 built (2026-12-16), shadow mode, switch `TIER_MERGE_ENABLED` off:** the pure `decideTierMerge` / `applyTierMerge` (`packages/domain/src/events/tier-merge.ts`) and the step `runTierMergeStep` (`apps/backend/src/lib/ai-processor/tier-merge-step.ts`, called after `runPostExtractionCall` on the single-pass path only) log one `[tierMerge]` line per multi-event post. At the plug-in point geocoding has not run, so the place test compares normalised main-schedule location text only (owner answer 2026-12-16; the geocoded-key branch is implemented and unused in production, a documented gap for Story 11.24). Story 11.24 (shadow run, switch decision) is open. The rules are PRD Section 3.7 "Tier Merge after Extraction" (round 4).
*   **Binds:** one domain function that decides, for the events of one post, which become one event with tiers; the ingestion path after the post-extraction call (AD-60); a switch; a per-post decision log.
*   **Prevents:** a merge done in the frozen main prompt; a merged contest; a wrong merge shipping on design-set evidence; a merge of existing events.
*   **Rule:**
    1.  **When (all must hold):** same umbrella (name text before " - " or ":"); every variant part carries a closed-class token (distance, laps, half or full marathon, package word, booth size, age or gender class such as Putra/Putri, Men/Women, Pria/Wanita, U12-style, Junior/Senior, an age range); same main schedule dates; same place (geocoded place of the main schedules, else the same normalised location text; a different or missing place blocks); at least half of the post's events have `participationMode` `move` or `spend` (a tie merges). A `compete` event joins only when it passes the same structural test. `enjoy`, `learn` and `other` never merge. For the merge only, `registrationAudience` `VENDOR` or `SPONSOR` counts as `spend`; `MIXED` never does.
    2.  **Contest words:** an event whose name contains lomba, kompetisi, competition, contest, tournament, turnamen, championship, kejuaraan, cup or league (whole word, ignoring case) never joins a merge but still counts in the half rule. "Race" is not a contest word.
    3.  **Result:** one event; every schedule row kept; tiers built in code, one per merged event (label = variant part, price = its own priced option or `ticketPrice` amount, kind `VARIANT`, audience `VENDOR` or `SPONSOR` when its `registrationAudience` is so); `registrationAudience` of the result from its public events; `participationMode` = majority of the sources, tie `move` (assumption). No extra model request; no `coreEventName` equality required.
    4.  **Scope and switch:** new extractions only. The switch ships off; with it off every decision (merge or not, and the failing condition) is logged without changing data (Story 11.23). It goes on only after Story 11.24 labels a sample of at least 10 would-merge decisions **before** reading the log and finds zero wrong merges, with the owner's go-ahead.
    5.  **Closed-class token list (approved by the owner 2026-12-16, Story 11.23):** one exported constant, `TIER_MERGE_CLASS_TOKENS` in `tier-merge.ts`, the only place to edit; a token is matched as a whole token, ignoring case. Distance: a number then `k`, `km`, `kilometer`, `mile(s)`, `mi`; laps: a number then `lap(s)` or `putaran`; `marathon`; package words `gold`, `silver`, `bronze`, `platinum`, `premium`, `vip`, `regular`, `basic`, `standard`, `early bird`, `presale`, `paket` plus a word; booth size such as `3x3`, `2x3 m`; gender class `putra`, `putri`, `men`, `women`, `male`, `female`, `pria`, `wanita`, `boys`, `girls`, `laki-laki`, `perempuan`; age class `U12`-style, `junior`, `senior`, `kids`, an age range with a unit (`th`, `tahun`, `yo`, `years`). The umbrella is the text before the first ` - ` or `:`; the PRD example "3K Fun Run" and "5K Race" is shorthand for names with an umbrella (the same two names without one do not merge).
*   **Enforced by:** unit tests on the PRD examples (fictional fixtures); the decision log; Story 11.24.

### AD-63: Event Groups Link Different Events Without Merging Them; Detection Is Code Over the Core Name; Every Display Effect Is Switched and Reversible [Epic 13, Stories 13.1 to 13.5; Story 13.1 BUILT (part A 2026-12-29, part B 2026-12-30), Stories 13.2 to 13.5 PLANNED]

*   **Status:** Written 2026-12-23 (`sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` Part E; PRD Section 3.20 and 4.24, FR143 to FR146; `event-groups-plan-2026-12-10.md`; POC findings 12.16). **Story 13.1 part A is built (2026-12-29; every detector switch off):** the tables, the one writer, the four detectors, the moderator mutations and reads, the group review queue and its skill; Part B, the web moderator screen (the Event groups tab of Moderator Tools), is built (2026-12-30); Stories 13.2 to 13.5 are not built. The numeric constants below were start values (`[ASSUMPTION]` in the PRD); the Small local pre-step of Story 13.1 measured them on 2026-12-28 and this AD carries the measured values, marked *(POC)*. The readiness report `epic-readiness/epic-13-readiness.md` carries the nine items the PRD and the epic did not decide, each with a recommendation. PR 87's AD-36 and AD-38 are not carried as text; their kept rules are restated here. **The owner answered all nine OPEN items on 2026-12-27** (readiness report, "Owner answers"); each rule below carries its answer. The measurements the constants wait for are in `_bmad-output/poc/event-groups/local-poc-runbook.md`. **Measured 2026-12-28** (results in `_bmad-output/poc/event-groups/findings.md`; amendments of that date are marked *(POC)*): 68.5% of active events have a settled country (90.9% without stubs); the detectors over stored data give 24 groups of 57 active events, and over all history 379 groups of 1,170 events, with new groups per day of mean 5.1, p95 9 and maximum 13.
*   **Dedup interaction (added 2026-12-23, `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`, CC-261223-ed3):** today the dedup matcher reads the core name only on the race-pack path (Story 11.10); the planned AD-30 Rule 7 rule B (Story 11.30) adds it as a clue capped at `mid`. A same core name is a link signal for groups and at most a moderator suggestion in dedup, never a merge on its own (Rule 1 holds). **Input to Q1:** whether a `REGISTRATION` or `ANNOUNCEMENT` event with a same-account main event is merged into it (and so joins no group and leaves the Rule 6 hiding list) or joins its ACTIVITY group is routed by Story 11.32's read-only data check; answer Q1 for those two types only after it. Order: rule B and Story 11.32 come before the duplicate sweep of Rule 12 is measured (rule B changes which pairs are reachable) and before or together with Story 13.1.
*   **Month-only dates (added 2026-12-23, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`, CC-261223-j4n; PLANNED, Stories 11.33 to 11.37):** `schedules.date_precision` (`day | month`, AD-58 planned amendment) marks a row whose date is only a month (first to last day). A month placeholder from a roundup or curator post is a stub, so it neither creates nor joins a group until promoted (Rule 4 holds). A `month` row's first day is never a series date: the series roll, the containment link window and the ACTIVITY window read `day` rows only, or the whole month as a span. Two placeholders of one core name in different months of a year are a link signal, never a merge (AD-30 rule M never pairs them). The duplicate-sweep pair query of Rule 12 pairs equal precisions only; rule M is not a precondition of the sweep measurement unless month-only events exceed 1% of active events (Story 11.36 reports the share). No effect on Q1.
*   **Binds:** table `event_groups` (`id`, `name`, `kind` `SERIES | PROGRAMME | ACTIVITY`, `anchor_event_id`, `window_start_date`, `window_end_date`, `confidence`, `source`, `status` `ACTIVE | DISSOLVED`) and `events.group_id` (nullable FK, at most one group per event); one group writer module in `apps/backend`; the core-name normaliser and the detector predicates in `packages/domain`; `buildDefaultEventVisibilityConditions` (Story 13.2); `Query.events` and the AD-17 field map (Story 13.4); the notification path of AD-30 Rule 10 (Story 13.5); `mergeEvents` / `undoEventMerge` and the `event_merges` journal (AD-30 Rule 9); the data-script harness (Story 0.55) for the split and backfill of Story 13.3.
*   **Prevents:** a group used as a merge; a model call for grouping; a link that hides an event (outside the one switched logistics rule); a wrong cross-country join; groups of duplicates built over an unswept backlog; a series that floods Discovery; one notification per event of a group; a core name on screen.
*   **Rule:**
    1.  **A group is not a merge.** Members stay ordinary events with their own schedules, favorites and slugs. Groups never merge with each other. Cross-Post Event Matching (AD-30 Rule 7) never merges same-post siblings or members of one series as duplicates. A race-pack event that the Story 11.10 matcher merges into its main event is no longer an event and joins no group; an unmerged race-pack event is an ordinary logistics event and can join its main event's ACTIVITY group (PRD 3.20 Kinds). Dissolving a group restores every member (`group_id` to NULL, `status` `DISSOLVED`); nothing is deleted.
    2.  **Kinds and the anchor.** SERIES: the same activity at different places, or at one place on different dates. PROGRAMME: different activities under one named umbrella on the same date and place. ACTIVITY: the side activities of one main event; the main event is `anchor_event_id` (required for ACTIVITY) and is **not** a member, so it may itself belong to a series or a programme. Kind of a link: an activity type other than `NONE` on either event puts that event in the ACTIVITY group of the other. *(POC)* A PROGRAMME is made **only** by the title pattern: titles of one account of the form "Umbrella – Activity" (an umbrella of two words or more) on the same date, at places that do not differ. Two events of one account on the same date and place whose names differ without that pattern are **not** a programme; they are possible duplicates, left to AD-30 Rule 7 (of the sampled "same date and place" programmes, 1 of 6 judged was a real one). Coming from one post is not a programme rule: a line-up or mall schedule post holds separate events, and each keeps its own card. Anything else is a SERIES. Two levels only: a deeper umbrella is not modelled. **DECIDED (owner, 2026-12-27) Q1:** with at most one `group_id`, an event with an activity type other than `NONE` goes to the ACTIVITY group of its main event only. Otherwise the first detector in a fixed order wins, and a detector never moves the event later; only a moderator does.
    3.  **Detection is code, never a model call,** over `events.core_event_name` and `events.activity_type` (AD-60) plus dates and place. **Normaliser:** one pure function in `packages/domain`, 100% unit tested with fictional names: lower case, accents and punctuation removed, the year and episode or edition numbers removed, a Roman numeral and a number word (one to ten, satu to sepuluh) equal to its digit, a hyphen between a letter and a digit joined. *(POC, owner)* The venue name **stays**: removing it left only the words of an offer and linked unrelated brands. Its output (the series key) is a matching input like `core_event_name`. **Containment link:** every word of the shorter key (two or more) is in the longer key, in any order. *(POC: 45 of 50 same-family pairs linked, no unrelated pair.)* **Series roll:** a new occurrence joins an open series when its first date is within 120 days of the series' latest date for one account, 30 days across accounts; otherwise it opens a new series. *(POC: kept; the stored data span about four months, so 120 could not be tested.)* **Across accounts:** *(POC)* `pg_trgm` similarity of the two series keys at least **0.80**, or at least **0.75** with the same organizer (every word of one `events.organizer_name` is in the other, or the letters are the same); containment alone does **not** link across accounts, and a different organizer does not reject a link. Different places, dates overlapping or within the gap; a cross-account link labels and never collapses. (`venueTextsSamePlace` can read "Place" and "Place + city" as two places.) A PROGRAMME is identified by its name and date window. The constants (120, 30, 0.80 and 0.75, and the ACTIVITY window of Rule 6) were set by the Story 13.1 pre-step.
    4.  **Who joins.** Same country only: two events whose place countries are both settled and differ are never grouped, and an event whose country is unsettled joins no group. **DECIDED (owner, 2026-12-27) Q2:** "settled" means the main schedule's `location_details.countryCode` from geocoding, with `location_resolution` neither `online` nor `account_default`; anything else is unsettled. A roundup or curator stub (AD-30 Rule 7, `detail_level = 'stub'`) neither creates nor joins a group until promoted. *(POC, owner)* **One exception:** the events a split (Rule 13) makes from one event form one series from the start, stubs included; the link is known, nothing is detected. *(POC)* A settled country can still be wrong (a curator post geocoded to another country), which keeps its twin from another post out of the group. Location is never inherited from a group (FR139 stays).
    5.  **One writer, switches, caps.** Every write of `event_groups` and `events.group_id` goes through one module (`apps/backend/src/lib/event-groups/event-group-writer.ts`) that serialises creation and attach with one transaction-scoped advisory lock (key `event_groups.write`). Each detector has its own switch, **default off**; a daily cap of **20** *(POC, owner)* bounds the groups created; newly created groups of the less certain sources (`SERIES_CROSS_ACCOUNT`, `SERIES_CONTAINMENT`) wait in a group review queue of the moderator skills until reviewed (Q3 below). Every group applies at once; nothing in ingestion, matching or display waits for a moderator. **DECIDED (owner, 2026-12-27) Q3:** the nightly list and the less-certain notice are a **group review queue of the moderator skills** (the `moderation-bridge` pattern), not a mail; Story 13.1 part A built the queue (`event-groups` in the moderation bridge).
    6.  **Logistics hiding (FR144), the one exception to "a link never hides an event".** One condition, computed at read time and never stored, hides an ACTIVITY member only when its activity type is `RACE_PACK_COLLECTION`, `TECHNICAL_MEETING`, `AWARDING`, `REGISTRATION` or `ANNOUNCEMENT` (never `SIDE_ACTIVITY` or `OTHER`), its anchor is active (not past, hidden, merged or deleted) and posted by the **same** account, and its date falls between **28 days before the anchor's first day and the anchor's last day** *(POC; thin data: 11 right pairs found by name, the furthest 20 days before)*. The same window decides which main event an activity joins. No active anchor: the event shows (fail open). Moderators see the event and can undo the hiding. Its switch ships off and turns on only after a blind check shows zero wrongly hidden events. **DECIDED (owner, 2026-12-27) Q4:** the condition acts on the default Discovery list (`Query.discovery`), on Discovery search and filters (`Query.events` requests marked as Discovery by a new argument) and on Scout, whose visibility rules are those of event search (PRD 3.23). Feed, favorites, calendar, account pages, the Archive and direct links keep listing the event. **DECIDED (owner, 2026-12-27) Q5:** a moderator undoes it with the 13.1 "detach" action; no override is stored and the rule stays read-time only.
    7.  **Discovery collapse (FR144).** Only the default Discovery list collapses: SERIES members whose series keys are exactly equal and whose link is not cross-account (one card for the series, with the count of its places, or of its dates when they are at one place, and at most three of its matching occurrences), and *(POC, owner)* the members of a PROGRAMME (one card with the group name, the count of its events and at most three of them; this card is not designed yet, and `[ASSUMPTION]` it opens the group page). ACTIVITY groups never collapse; every grouped event shows "part of <group>" and links to a group page listing the active members. Calendar, favorites, the subscribed feed, account pages and the Archive list every event. **(Amended 2026-12-30, owner; planned with Story 13.4)** The result count of this list (`totalCount`) is the number of cards, so a collapsed series or programme counts once, on every path of the list. The collapse key cannot be computed in SQL from the TypeScript normaliser, so the writer stores what the read needs (Story 13.4 decides the column). **DECIDED (owner, 2026-12-27) Q6:** the collapse does not wait for a ranked list. The card stands for the **nearest upcoming** occurrence among those matching the current filters, whatever order the list uses (personalized or date), and opens it; `[ASSUMPTION]` it takes that occurrence's place in the list. The three occurrences on the card and its states are in `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`, "Planned: Epic 13 series card". **Detail page (owner, 2026-12-27):** the layout is in the same file, "Planned: Epic 13 event detail in a group"; there the "part of" box of an activity opens its main event's page, not the group page.
    8.  **The core name is displayed only as a group name** (AD-60 Rule 5, amended 2026-12-27). Allowed: the server stores and compares `core_event_name` and the series key, and uses the key to choose members and to collapse. Not allowed: any GraphQL type field or `packages/ui` / `apps/web` source naming `core_event_name`, `activityType` or the series key. The Story 11.13 ratchet is extended to the series-key column. **DECIDED (owner, 2026-12-27) Q7:** `event_groups.name` comes from the core name (the stored `core_event_name` as written, never the normalised series key), editable by the moderator "rename" action. *(POC, owner)* A programme made by the title pattern takes the part of the title before the dash. Core names of events older than the extraction release come from the Story 11.11 code rule (about 73% right), so some group names need a rename.
    9.  **Merge interaction.** `mergeEvents` keeps the survivor's `group_id`; a loser's membership is journaled in `event_merges` so `undoEventMerge` restores it (the `registration_options` precedent). A merge never moves an event between groups by guess.
    10. **Moderator review actions** (Story 13.1): detach a member, rename, change kind, dissolve; each is a reversal, never a gate on display. "Create by hand" is reserved, not built.
    11. **Notifications (FR145, Story 13.5).** A grouped event does not notify on its own: one notification per group and source post after a due time of 90 seconds plus up to one run of the scheduled sending job, counting the events it covers; a later post that adds members notifies once for them. A series notifies a user at most once within 7 days; a new season is a new series. PROGRAMME and ACTIVITY groups notify once per post that adds events. Stubs and split-out events never notify. Ungrouped events notify per event as today. `events.notified_at` stays the one marker set by the one notify helper (AD-30 Rule 10). The due time needs a deferred send that does not exist today (sends are inline at ingestion); Story 13.5 hosts it in an existing scheduled job (proposed: the 5-minute `job-engine-sweep`).
    12. **Existing events are grouped only after the duplicate sweep** has resolved about 80% of reachable pairs (`[ASSUMPTION]`). **DECIDED (owner, 2026-12-27) Q8:** the gate applies to Story 13.3 (backfill) only. Its query is re-stated on master in the Story 13.1 pre-step, and 13.1 ships with every detector switch off. *(POC baseline 2026-12-28)* 548 of 1,018 reachable pairs handled (53.8%); 117 of 587 (19.9%) when a merge cluster counts once per merged event; 20 unhandled pairs have both events active; 998 suggestions pending, 535 of them older than 30 days.
    13. **Splitting existing multi-place events** (Story 13.3): only upcoming events whose schedules already carry several places; one event per place; every favorite copied to each result; calendar entries stay with their schedule; no notification; through the data-script harness (dry run, `--apply`, rollback copy, owner go-ahead, active events only). **DECIDED (owner, 2026-12-27) Q9:** "several places" is decided by `venueTextsSamePlace` (IDEA-110) and the geocoded country; PR 87's AD-38 normaliser and gazetteer are not carried. *(POC, owner)* Differing venues alone do not split an event: the stages of one competition held at different places stay one event, and the owner judges the dry-run list. A performance calendar that alternates places is split per place. The results show as one series card (Rule 7; stubs by the exception of Rule 4). Order: duplicates are swept first, and the series collapse is on before the split. Measured: 12 upcoming events held several places (8 stubs), 10 of them to be split. *(POC, owner)* A tour across countries keeps the one-country rule of Rule 4: its split events form **one series per country**.
    14. **Names kept apart.** `EventGroup` (this AD) is not `RelatedEventGroup` / `relatedEventGroups` (events of one source post, AD-30 Rule 11) and the group kind `ACTIVITY` is not `EventType.ACTIVITY` (Story 11.27) nor `events.activity_type`.
*   **Enforced by:** `packages/domain` unit tests (normaliser and detectors, 100%); a ratchet that only the group writer writes `event_groups` or `events.group_id`; the Story 11.13 exposure ratchet extended to the series key; the Story 13.2 blind check before its switch; the switch defaults (off) asserted in tests.

---

### AD-64: A Discovery Bucket Is a Stored Ordering of Event IDs; One Pure Function Ranks Every Bucket [PLANNED: Personalized Discovery, PRD 3.21 and 3.22; NOT YET BUILT]

*   **Binds:** table `discovery_buckets` (`id`; `user_id` nullable and unique, FK cascade; `anytime_ids`, `today_ids`, `next7_ids` as `uuid[]` of at most 600; `for_day`; `generated_at`; `daily_run_at`; `built_by` `DAILY | ON_DEMAND | INLINE`; `algo_version`); `packages/domain/src/discovery`; `apps/backend/src/lib/discovery`.
*   **Prevents:** a second ranking in the worker, the resolver or the client; a bucket that bypasses visibility or a user's choices.
*   **Rule:**
    1.  A bucket orders events; it never decides visibility. Every Discovery read (stored ids, merged, anonymous, date continuation, personalization off) runs one pipeline: resolve merged ids to the winner, drop duplicates, drop the caller's `event_not_interested` events (a row on a merged event excludes its winner), then apply the default Discovery visibility rules (past events hidden at once, whatever the user's "hide after N days" setting), for `TODAY` and `NEXT_7_DAYS` the time window in the request timezone, and the series rules of AD-63 when Epic 13 ships them.
    2.  The anonymous bucket is the one row with `user_id` null and a fixed id, always upserted on that id. **It accumulates (owner 2026-12-24):** on every rebuild, per list, the ids of today's `buildBucket` result that the previous list did not hold come first, in today's order, then the previous list in its order without events no longer visible or outside the list's window, cut at 600. **A user's bucket (owner 2026-12-24):** every rebuild interleaves, in the slot order `N N O N N O N N O N`, today's `buildBucket` result (N) with the previous list (O), both without discovered events; a repeat appears once and an empty side is filled by the other. Discovered events follow at the bottom in the same order (rule 6), the whole cut at 600. "Not interested", ended and hidden events are left out. Only a reset (which deletes the bucket) starts a list over.
    3.  `buildBucket`, `mergeBuckets`, `orderByProximity` and `isStale` are pure and 100% unit tested. Every share, cap, score and window lives in one `config`; a change that alters order bumps `algo_version`.
    4.  `generated_at` is the time the inputs were read. A write wins only over an older `generated_at`, inside a transaction that locks the user's `user_discovery_state` row and rechecks that personalization is on and `reset_at` is not later than `generated_at`. Off and reset take the same lock.
    5.  Candidate loading lives in one module of `apps/backend/src/lib/discovery`. Signals use categories and types only; `RELIGION_AND_SPIRITUALITY` and `HOLIDAY` add nothing from favorites, calendar, reads or Not interested. Subscriptions are not an input. The types of an event whose only categories are those two add nothing either.
    6.  Account cap: at most 2 events of one account (the primary post's account) in any 10 cards, and 20 in a list. Caps and shares apply at build (and merge) time only, not to read-time filtering. **Discovered** events (returned as a card by `Query.discovery` to a signed-in user; `Query.events` does not count) rank below every undiscovered candidate of the list, in a build and in a merged read, except the PRD FR152 cases, so undiscovered events from beyond the first 200 enter the bucket.
    7.  Distance uses the shared computation of AD-22.
    8.  **Ranking rules (owner approved 2026-12-24; examples and slot orders in `discovery-ranking-examples-2026-12-24.md`):** an event's interest is the sum of the user's points (5, 2, 1, one per signal event) over signal events sharing a non-neutral category or type with it; "in area" means the venue is within a saved location's radius, or 30 km of the browser location. The match group is ordered by (interest and area), then interest, then area; inside each by interest, start date, id. "Starting soon" is by start date within 7 days; "newly posted" by post date; exploration takes events with no interest in an order seeded by user, day and event. A card that would break a cap is skipped while another candidate can take the slot; when none can, the caps give way rather than leaving the list short. The slot order of 10 cards is `M M S M N M S M X M`; the religion and holiday cap is at most 2 of any 10 cards; a lowered category halves the points of every signal event sharing it with the candidate; the merge order is `O N O N N O N O N N`. `orderByProximity` sorts by ISO week (Monday, viewer zone), then within 30 km, then original position.
    9.  **Month-only dates (FR147, owner 2026-12-24):** a schedule with `date_precision = 'month'` is never "starting soon" and never counts as "starting within 3 days"; in `orderByProximity` and in any date tie-break it comes after the day-precision events of the same week or date. `TODAY` and `NEXT_7_DAYS` reuse the list query's existing date condition (which reads the display dates, `is_display` and `date_precision`); no second time filter is written.
    *   **Amended 2026-12-30 (FR154, a new selection on every page load):** rule 2 changes. The shared row is one per `area_key` with `user_id` null (only `all` exists; a partial unique index replaces the fixed id), holds up to 2,000 ids per list and also `soon_ids` (candidates that start in 0 to 3 days on the build's day); a user's list stays at 600. Both kinds keep `day_added` (new ids taken that day, per list; the row's `for_day` says which day). A rebuild fills free room completely (for a user, the room of discovered ids counts as free); beyond the free room a list takes at most 200 ids it does not hold per list and day (`day_added` counts only those), and for each id without room one held id leaves from the bottom, never one that starts soon. A shared row of an older `algo_version` is not accumulated on: its lists start over (a user's row keeps accumulating). The one-shared-row index of migration 0114 stays until a later release, because the previous API writes with `ON CONFLICT ((1))`. `rotateBySeen` (pure, `packages/domain/src/discovery`) orders the shared list per visit at read time. `DISCOVERY_ALGO_VERSION` is 2.

### AD-65: A Bucket Is Read Through `Query.discovery`; the Client Pins the Ordered IDs [PLANNED: Personalized Discovery, PRD 3.21 and 3.22; NOT YET BUILT]

*   **Binds:** `Query.discovery`, `EventConnection`, the Discovery page, its client state, Next and Previous on the detail page.
*   **Prevents:** search and the personal list growing into one resolver; a second copy of the visibility rules (both queries call one shared module); cards that move or repeat while the user reads; a personal order in URLs, analytics or logs.
*   **Rule:**
    1.  `Query.discovery(input, limit, offset, timezone): EventConnection!` is the only way to read a bucket (the AD-2 exception); search and filters stay on `Query.events`, which gets no `discovery` argument. `input` holds `list` (`ANYTIME | TODAY | NEXT_7_DAYS`), and optionally `ids`, `excludeIds`, `latitude`, `longitude`, `personalized` (default true; false returns `source: DATE`, for the control arm). The query takes no other argument. `limit` is at most 50, `ids` is at most 50 and `excludeIds` at most 1,000, all UUIDs.
    2.  The first call sends no `ids`: the server returns the first page and `EventConnection.discovery` (`ids`, `generatedAt`, `stale`, `source`: `OWN | MERGED | ANONYMOUS | DATE`). Later pages send the next slice of `ids` with `offset` 0; the client advances by the ids sent, not by the events returned, so a short page is normal. A call with `ids` is never reordered.
    3.  Past the last id the client asks in date order with `excludeIds`, and `offset` counts within that continuation; the server also excludes the merge winners of those ids. `hasMore` refers to the continuation only. The first call also returns `totalCount`: all visible events of the list's time window, shown in the title row as today.
    4.  A visit is one page load. `ids` are pinned in one client store, under its own query key, keyed by user id (or anonymous), list and viewer day, never put in a URL, analytics property or log. Cards already shown never move. When a rebuild returns, later pages come from the new ids, leaving out those already shown; the whole list takes the new order only on pull-to-refresh or its button, a full page load, or a user change; no refetch on focus, reconnect or mount. Off, reset, sign-in and sign-out clear the store.
    5.  Next and Previous read the same store; the link carries only `fromList=discovery`. A detail page opened directly has no Discovery list context.
    6.  The only reorder at read time is `orderByProximity` for `ANONYMOUS` with a location (within each week, events within 30 km first), applied before the first response. A signed-in bucket takes a browser location only when it is built. A location is not stored.
    7.  The field stays public (AD-7); the user id comes only from the context. Personalization off returns `source: DATE` and no ids.
    8.  "Not interested" also removes the card from the pinned list at once; Undo puts it back in place.
    *   **Amended 2026-12-30 (FR154):** `input` also takes `seen` (at most 2,000 keys of 8 hex characters, checked before any database read, never stored or logged), sent with the first call only. It orders the shared list: after the location reorder of rule 6, `rotateBySeen` puts unseen before seen (least recently seen first) with 3 of every 10 from the events starting soon; then the list is cut to 600. Rule 7 changes: personalization off (server switch or the user's setting) reads the shared list (`source: ANONYMOUS`), not the date order; `personalized: false` (the control arm) still returns `DATE`. The shared list's filtered ids, total count and location fields are cached 60 s per Lambda for signed-out callers, and the cards of a page are checked again for visibility on every request; a signed-in caller is never served from the cache. The web sends `seen` only when the list it reads is the shared one (not for a signed-in user known to be on their own list), and asks once without it when an older API refuses the unknown field.

### AD-66: Rebuild Is Asked for by the Client; a Read Never Leaves Work Running [PLANNED: Personalized Discovery, PRD 3.21 and 3.22; NOT YET BUILT]

*   **Binds:** `Mutation.refreshDiscoveryBucket(timezone, latitude, longitude)`, the read path, pull-to-refresh.
*   **Prevents:** work started after a Lambda response; a slow first screen; unbounded rebuilds; a bucket that stays stale for ever.
*   **Rule:**
    1.  `isStale` is true when: older than 6 hours; `for_day` differs from the viewer's day (resolved from the request timezone by the same function on read and mutation; the zone name itself is not compared); an active event was created after `generated_at`; `user_discovery_state.inputs_changed_at` (set by the location, settings, reset and clear-history writers) is after `generated_at`; `algo_version` differs; or `built_by` is `DAILY`.
    2.  A read builds inline only when a signed-in user has no row, or for Today and Next 7 days after a day change when rule 3 does not apply. A failed build serves the old row, else date order, never an error.
    3.  A user row older than the anonymous row's `daily_run_at` is returned merged with it (`source: MERGED`), without building.
    4.  An anonymous row built for an earlier day (Asia/Jakarta) or another `algo_version` is rebuilt by the read that claims it (conditional update); other readers serve the old row. This never sets `daily_run_at`.
    5.  On `stale` the client calls the mutation once per visit (AD-65), plus on pull-to-refresh. The mutation requires auth, rechecks staleness, and returns the new ids. **(Amended 2026-12-30, owner)** A row that is not stale is also rebuilt by the mutation when it is used up: every surviving id of the stored `ANYTIME` list is in `discovered_ids` (merge winners compared). This check runs in the mutation only, in series, never on the read path; its claim has no exemption from the 30 minutes (rule 6).
    6.  **Rebuild budget:** at most one on-demand build per user per 30 minutes and 6 per day, claimed atomically; it covers the inline build, the mutation and next batches (not the daily run), so it also stops two builds at once. When refused, the old row is served, else date order. A day change, a reset and a change of locations or settings are exempt from the 30 minutes, not from the daily cap.
    7.  **Discovered record:** `user_discovery_state.discovered_ids` (`uuid[]`, the newest 2,000), one set for all three lists. `Query.discovery` adds the ids of the cards it returns, for a signed-in user with personalization and the switch on; a failed write never fails the list. Only reset clears it (and account deletion). The client sends no seen list and keeps none.
    8.  **Next batch:** when about 20 bucket cards remain, the client asks once for the next batch (`Mutation.nextDiscoveryBatch(list, timezone, excludeIds, latitude, longitude)`, at most 1,000 `excludeIds`, auth required): up to 200 further ids ranked by `buildBucket`, excluding the pinned ones, returned and not stored; the client appends them to the pinned list. At most 2 batches per visit. It is under both limits of rule 6, the 30 minutes included; when refused or empty, the list continues in date order (AD-65 rule 3). It does not make the stored bucket stale.
    *   **Amended 2026-12-30 (FR154):** rule 7's "the client sends no seen list and keeps none" holds for a user's own list only. For the shared list the device keeps the keys of the events it was shown (browser storage, newest 2,000) and sends them with the first call; the server keeps nothing. The shared list has no next batch (rule 8). Rule 4 is unchanged apart from the new row key of AD-64.

### AD-67: The Daily Run Is an Idempotent Cron Tick on the Notifier Lambda [PLANNED: Personalized Discovery, PRD 3.21 and 3.22; NOT YET BUILT]

*   **Binds:** two prod-only EventBridge cron rules (`jobType: 'discovery-rebuild'`); the scraper's schedule; `apps/backend/src/lambdas/notifier.ts`; `user_discovery_state` (`user_id` primary key, FK cascade, `open_days` of at most 7, `last_opened_at`, `reset_at`, `inputs_changed_at`, rebuild counters).
*   **Prevents:** a new queue or Lambda; a run before the day's scrape; a visit that cancels the run; one bad user blocking the rest; a silent failure.
*   **Rule:**
    1.  The story changes the scraper's `rate(1 day)` to a fixed cron at 03:15 UTC. The discovery rules fire every 5 minutes from 04:30 to 05:55 UTC, without automatic retry.
    2.  A tick does nothing until 05:30 while today's `scraper_batch_runs` row is not complete, a `scraper_actor_runs` run started since then is pending, posts claimed for extraction in the last 24 hours are unextracted, or the ingestion queue is not empty.
    3.  "Due" means `daily_run_at` is before 04:30 UTC today; only the run writes it. A build by a read or the mutation never satisfies the run. A tick builds the anonymous row first if due (inserting it when missing; this runs even with the server switch off), then, with the switch on, due users, using the stored timezone else Asia/Jakarta: the 500 (configurable) most recently seen among those not soft-deleted, with personalization on and at least 3 open days in the last 7. No cursor.
    4.  Candidates are loaded once per tick. Each user is built in its own try/catch; a failed user is retried at most once that day. A tick starts no new build with under 30 s left.
    5.  The Notifier Lambda gets 1024 MB (to be tuned from measurements). The branch returns before the daily notifier sweeps, logs counts and duration per build, and the last tick reports how many are left, with one alarm.
    6.  View history older than 90 days is deleted by the existing daily notifier sweep, whatever the server switch says; readers filter by age too.
    7.  `open_days` and `last_opened_at` are written at most once per user per day, only by a first Discovery call (no `ids`); a failure never fails the list. `reset_at` and `inputs_changed_at` are written by their own writers at any time; a missing `user_discovery_state` row is inserted before it is locked. A returning user's merged list holds at most 600 ids.

### AD-68: View History, "Not Interested" and Personalization Settings Are Owner-Only Records [PLANNED: Personalized Discovery, PRD 3.21 and 3.22; NOT YET BUILT]

*   **Binds:** `event_views` (`user_id`, `event_id`, `last_viewed_at`, `read_level` 0 to 2), `event_not_interested` (`user_id`, `event_id`, `created_at`), both one row per pair with both FKs `ON DELETE CASCADE`; `user_settings.personalization_enabled` (default **false**, also with no settings row; amended 2026-12-27, AD-76) and `keep_view_history` (default true, also with no settings row); one writer module.
*   **Prevents:** two writers for one choice; cleared data coming back; data readable by another user or sent to analytics.
*   **Rule:**
    1.  Every table of AD-64 to AD-68 enables row level security in its migration. Every mutation here uses `requireAuth` and the context user id (AD-7).
    2.  Writers: `recordEventView(eventId, level)`, `setNotInterested(eventId, value)` (false is Undo), `clearViewHistory`, `resetPersonalization` (sets `reset_at`, deletes the bucket, the discovered record and Not-interested rows; history stays) and the settings mutation (turning personalization off deletes the bucket in the same transaction).
    3.  Only level 0 inserts and sets `last_viewed_at`; levels 1 and 2 update `read_level` upwards and write nothing if the row is gone. The client sends level 0 on open and at most one more call: at 10 seconds, or on leaving if 5 seconds were reached. With history off nothing is written.
    4.  History is read through `Query.events` with an explicit `history: true` argument (not a DSL field): requires auth, keeps ended events, excludes deleted and hidden ones, orders by `last_viewed_at DESC, event_id`, shows a merged pair once at the later view, and only rows of the last 90 days. The cursor is a `historyCursor` argument and each item returns `lastViewedAt`. It pages by a cursor on that order; the client freezes the order for the visit (`fromList=history`) and puts no id in a URL.
    5.  Merge does not move rows of these two tables; reads resolve `merged_into_event_id`.
    6.  Both tables are deleted, not soft-deleted (log-like, outside AD-8). Account soft delete keeps them unused; hard delete removes them.
    7.  Category lowering is computed at build time; nothing is stored for it.
    8.  The History page carries `ph-no-capture`.
    9.  History does not depend on the server switch (owner, 2026-12-24): it ships with its privacy text, its keep switch and the retention delete.

### AD-69: Personalized Discovery Ships Behind a Server Switch and a Comparison Flag [PLANNED: Personalized Discovery, PRD 3.21 and 3.22; NOT YET BUILT]

*   **Binds:** `DISCOVERY_PERSONALIZATION_ENABLED` on the API and Notifier Lambdas; one PostHog flag; one impression event (AD-5).
*   **Prevents:** profiles built before the legal review; a comparison with no control arm; story-by-story gating.
*   **Rule:**
    1.  The server switch is off by default. The API tells the web through a read-only `mySettings.personalizationAvailable`. Off means no personal build, no daily run for users and `source: DATE` for signed-in users; the Settings controls and "Not interested" are hidden. The anonymous bucket and view history are not under it. **(Amended 2026-12-27)** The owner turns it on. A personal build, a personal record and the daily run for a user need that user's recorded opt-in (AD-76).
        **(Amended 2026-12-30)** With the switch off, a signed-in user reads the shared list (`source: ANONYMOUS`), not `DATE`.
    2.  The control arm is a PostHog flag read by the web, which then sends `personalized: false`, so "Not interested" still applies. **(Amended 2026-12-30)** The flag is not read for a signed-in user whose own setting is off (`mySettings.personalizationEnabled` false): they read the shared list whatever the flag says (FR154). **(Amended 2026-12-27)** Date order is used only when the flag answers `control`; if it has not loaded in 1 second, an opted-in user gets the personal order.
    3.  An impression is 60% of a card for 1 second and carries `position` and `source` (`OWN | MERGED | ANONYMOUS | DATE`). Favorite and calendar events from Discovery carry the same two, and turning personalization off is an event. All ship in the same release as the personalized list. No id list is sent.
    4.  Speed budgets (PRD: 500 ms read, 2 s build, 95%) are server durations, checked from the request log lines as a story acceptance item.
    5.  The API is deployed before the web. Ratchet tests pin that `Query.discovery` runs the AD-64 pipeline and that every new table has row level security. Throttling of the public read beyond the input limits is deferred until traffic shows a need.

### AD-70: The Default Event Order Is One Scalar Key per Event: Date, Then Start Time, Then ID [BUILT: Epic 16, Stories 16.2 and 16.10, 2026-12-31; PRD FR162]

*   **Binds:** `buildDefaultEventDateOrder` (`apps/backend/src/lib/events/event-list-conditions.ts`) and its callers (`Query.events`, the date order of `Query.discovery`), `selectDisplaySchedule`, day labels. Extends AD-58.
*   **Prevents:** a time taken from another schedule than the date; an untimed event mixed into the next day; labels that disagree with the order.
*   **Rule:**
    1.  Each of the three subqueries (next upcoming, main, earliest) returns **one timestamp**: its sort date plus the start time, `23:59:59.999998` when there is no time, `23:59:59.999999` for a `month` row (on the last day of its month, as today). `events.id` stays last. A second `COALESCE` for the time is forbidden: when the next schedule has no time it falls through to another schedule's time.
    2.  The change is made in that one function, so Discovery's date order changes with it. The pinned-single-date order of the calendar continuation (`collectExactDates`), the favorites order, History and the ranked Discovery lists do not change.
    3.  Day labels and cards take the date from one function, `selectDisplaySchedule`, which must be given the **viewer's day** (today it uses the UTC day) and the month rule. Cards call it through `selectCardDisplaySchedule`, which passes the viewer's zone on; the Scout day label uses `resolveEventSortDay` (`scout-shared-contracts.md` 6.4). A parity test runs it against the SQL order on shared fixtures, including the hours around local midnight.
    3a. **Running events (Story 16.10, owner 2026-12-30).** The order gets one more leading key: an event whose next-upcoming row (never a `month` row) started before the viewer's day and has not ended sorts first, by that row's display end date, soonest first; any other event has no such key (`NULLS LAST`) and follows by the key of rule 1. `resolveEventSortDay` mirrors it (`isRunning`, `endDate`, a `0|`/`1|` prefix of `sortKey`); the parity test runs both. Scout headings group running events by end date.
    4.  No new index: in a synthetic check on 30,000 events and 60,000 schedules both keys used the same indexes and took about 25 to 40 ms. The story repeats the `EXPLAIN` check with the real resolver. A later check of the current date-only query through the real resolver (2026-12-25, local, synthetic, three quarters of the events active, ids only) was slower, and its time grew with the number of active matching events, not with the limit: about 10 ms at 800 active, 90 to 160 ms at 7,400 and 270 to 430 ms at 22,000, about the same for 20 and for 1,000 ids.

### AD-71: The Catalogue Version: One Change Row per Writing Transaction, Added by Triggers, Read as a Sum [BUILT: Epic 16, Story 16.3, 2026-12-31; PRD FR163]

*   **Binds:** table `event_catalogue_changes` (`xact_id bigint` primary key, `n bigint`), its trigger function and the triggers on `events`, `schedules` and `posts`; `EventConnection.catalogueVersion`; a step of the 5-minute `job-engine-sweep`.
*   **Prevents:** a client keeping a list that misses a change; writers blocking each other; a writer that forgets to report its change.
*   **Rule:**
    1.  **Why not a timestamp or a counter.** `events` and `schedules` have an `updated_at` column, but some writers do not set it (the pin repair on purpose), and a hard delete leaves none. `max(updated_at)` and a sequence both miss a transaction that started earlier and commits later; one counter row makes every writer wait for the slowest open transaction.
    2.  **Write.** A trigger inserts `(pg_current_xact_id(), 1) ON CONFLICT DO NOTHING`: one row per transaction, only inserts, so writers never wait for each other. The row becomes visible in the same instant as the change and disappears with a rollback.
    3.  **Read.** The version is `<EVENT_SEARCH_RULES_VERSION>:<sum(n)>`, an opaque string compared only for equality. Every commit that matters raises the sum, in whatever order transactions commit. A deploy that changes matching or order raises the constant.
    4.  **Compaction.** The sweep, in one statement, deletes the rows other than the base row (`xact_id = 0`) and adds their `n` to it. The sum does not change, also with two sweeps at once.
    5.  **What counts.** Insert and delete on `events` and `schedules`, and an update only when one of these values really changes (`UPDATE OF ...` with `WHEN (OLD ... IS DISTINCT FROM NEW ...)`): `events` `event_name`, `location`, `types`, `categories`, `post_id`, `deleted_at`; `schedules` `event_id`, `is_main_schedule`, `is_display`, `stage`, `date_precision`, the start and end dates and times, `applicable_days_of_week`, `performers`, `latitude`, `longitude`, `timezone`, `timezone_status`; `posts` `hashtags`. Everything else must not count: favorites, calendar, views, reports, highlight, prices, links, images, captions, extraction state. A test fails when a field of the Scout condition, the default visibility or the default order reads a column that is not in this list (the viewer's own reports excepted: every card read checks them).
    6.  The function is `SECURITY DEFINER` with an empty `search_path`, so restricted script roles need no new grant and cannot write the table themselves. It holds no business rule (AD-58 still bans rules in plpgsql). Row level security is on, with no policy.
    7.  **Snapshot order.** The resolver reads the version only when the field is requested, in its own statement **before** the search statement, never in parallel (READ COMMITTED: the search then sees at least what the version counted). The error is then always a needless rebuild, never a missed change. The field is nullable: a failed version read does not fail the list.
    8.  A bulk restore or a session that switches triggers off is not seen; the cache's one-day limit (AD-72) bounds that.
*   **Planned amendment (owner, 2026-12-31, Epic 18 readiness, finding G3-1); NOT YET BUILT:** rule 5's `schedules` list gains `title`, because the keyword leaf of AD-77 searches every schedule title, Scout's included. Story 18.1's migration adds the column to the `schedules` UPDATE trigger and to `CATALOGUE_CHANGE_COLUMNS`. Story 18.2, which switches Scout's keyword to that leaf, raises `EVENT_SEARCH_RULES_VERSION` (rule 3). The owner accepted the few minutes between the API and web deploys, in which a device can rebuild its Scout list with the old matching; no client rules token is added.

### AD-72: Scout Pins One Ordered ID List, Keeps It on the Device, and Re-Checks It With Every Card Read [BUILT: Epic 16, Story 16.9, 2026-12-31; PRD FR161 and FR163]

*   **Binds:** the Scout page, its list store and local entry, Next and Previous on the detail page.
*   **Prevents:** offset paging over a changing catalogue; a search on every visit; a cached event shown after it stopped matching; two sources of truth for the list.
*   **Rule:**
    1.  **Two reads, both `Query.events`** (AD-2; no new list endpoint). *ID search:* the Scout condition (AD-73), only `items { id }` and `catalogueVersion`, up to 1,000 ids. *Card read:* `id in <next slice>` AND the **same Scout condition, worked out for now**, plus `catalogueVersion`; the client puts the cards in the order of the ids. A hidden, deleted, reported, ended or no longer matching event therefore drops out of a card read by itself. The client advances by ids sent, not by cards returned.
    2.  Past 1,000 ids the next block is the same ID search with `id notIn` the ids held, offset 0. The list never uses `offset`.
    3.  **The owner's per-id last-update is not kept.** It cannot reveal a new match, and rule 1 already checks each cached id on the server. One catalogue-wide version (AD-71) replaces it for new matches and changed order.
    4.  **Local entry.** One per account, in `localStorage`: account id, a hash of the filters' effective content (current coordinates and radius of saved locations included), the viewer's day, the version of the ID search, the ids. Nothing readable about a filter or a place. When a filter uses the device position the entry stays in memory only, because the position is never written to storage (existing rule of the viewer-location store). If storage fails, memory is used. An empty result is not cached.
    5.  **The entry is dropped** when the account, the hash or the viewer's day differs, at sign-out (at the one `SIGNED_OUT` handler of `AuthSessionProvider`), or when the device moved more than the larger of 500 m and 10% of the smallest device-position radius `[ASSUMPTION]`. So an entry lives at most one day. The shared location hook captures once per page load, so Scout asks it again when the position is older than 10 minutes and permission is already granted; it never prompts by itself.
    6.  **When it is checked.** On open, on return (tab visible again, back from another page) and on `online`, at most once a minute, always as part of a card read, so a valid cache costs one request and no search. No polling. A different version on open: new ID search before cards are drawn. On return: new ID search in the background, then the list is replaced while the topmost visible card, or the next one still present, stays in place. A user edit of a filter rebuilds at once from the top.
    7.  **While scrolling the list is pinned.** A card read that reports another version only marks the list for the next return; cards never move, repeat or get skipped. At most one ID search per open or return, so a running extraction batch cannot cause a loop.
    8.  **No refresh button and no pull-to-refresh on Scout.** The same filters on the same catalogue give the same list, so a button would only repeat rule 6. A failed check never drops or re-stamps the entry: cards in memory stay and the next trigger retries; with no cards to show, the normal error state offers a retry; offline, the list resumes on `online`. A browser reload is an open. (Discovery keeps its "Segarkan", AD-65: there a rebuild gives a new personal order within a budget.)
    9.  Next and Previous read the same store; the link carries only `fromList=scout`, never ids or filters.
    10. **Accepted cost:** during extraction batches almost every open or return runs one search, as every other list does today; outside them the version moves only on edits.

### AD-73: Scout Filters Are Stored Records Turned Into One Condition by One Domain Builder [BUILT: Epic 16, Stories 16.4 and 16.6, 2026-12-31; PRD FR158 to FR160 and FR164]

*   **Binds:** table `scout_filters` (PRD 4.25), its queries and mutations, `packages/domain/src/scout`, the filter editor.
*   **Prevents:** a broken filter that widens to the whole catalogue; a fourth filter from two simultaneous requests; a second filter language.
*   **Rule:**
    1.  **Builder.** One pure function takes the filters, the resolved places, the instant and the viewer's zone, and returns `and [ or [one 'and' per usable filter], notEnded ]`, or **null when no filter is usable**; on null the page sends no request. It is sent as `query`; the `expression` argument is not used (node limit, no `NEXT_7_DAYS`). It reuses the leaf builders of `buildEventsQueryCondition`.
    2.  **The `or` group is kept even for one filter.** Without it a single "Today" filter pins one exact date and `Query.events` switches to the calendar's order (`collectExactDates`).
    3.  The DSL drops an empty condition silently, which would match everything. So a filter that compiles to nothing (for example the keyword `#`) cannot be saved, and a filter with a part that cannot be resolved (no position, deleted saved location) is left out whole and marked in its row. A saved location is sent as **coordinates**, like a picked place: a deleted one leaves out only its filter, and the server's `NOT_FOUND` for the whole query cannot happen (`scout-shared-contracts.md` 6.1). A position still being captured is waited for, not treated as missing.
    4.  **Ended events:** the outer `notEnded` uses the viewer's clock (AD-20), so the user's setting for past events has no effect and an event that ended earlier today is left out.
    5.  **Time:** `TODAY` and `NEXT_7_DAYS` as in AD-20. `THIS_WEEKEND` = `overlaps` from the later of today and Saturday to Sunday of the current Monday-based week, plus `notEnded`. `THIS_MONTH` = `overlaps` from the first to the last day of the month **with the existing `pastCutoff` of 0 days**, plus `notEnded`: the cutoff makes the window start today while month-only rows still match (they need the whole month as the requested window). `pastCutoff` replaces the lower bound, so it must not be used for the weekend. These two are Scout values only; the GraphQL `TemporalFilter` and the AI vocabulary do not change.
    6.  **Storage.** Columns, not a JSON condition, with CHECKs for the time and location kinds and a radius of 1,000 to 50,000 m. Row level security on, no policy. Soft delete (AD-8, `action: SoftDeleteAction!`); a filter deleted more than 30 days ago is removed for good by the daily notifier sweep, because it can hold a place `[ASSUMPTION]`. A saved-location filter whose location row is gone keeps its kind and matches nothing.
    7.  **Cap.** Create and restore run in one transaction that first calls `lockUserRow`, then counts active filters against `MAX_SCOUT_FILTERS_FREE_USER`; moderators are exempt, as for the subscription cap. Over the cap: a typed error, which the page shows as the coming-soon popup.
    8.  Every query and mutation starts with `requireAuth` and uses only the context user id. A saved location must belong to the caller.
    9.  **Places** reuse `LocationPickerField`, `LocationPickerMapPanel` and `useViewerLocation`, with the address search the saved-location form uses. No second picker or map. **Only a place picked by hand is stored** (owner, 2026-12-25): in Scout the picker shows no "use my current location" shortcut, and neither the map marker nor a stored place ever comes from the device position.
    10. **Privacy.** Rows, editor and picker carry `ph-no-capture`. Filter contents, places, positions and id lists never go to analytics, logs or URLs.

### AD-74: Coming-Soon Features Use One Popup With One Switch, One ID List and One Server Record [BUILT: Epic 16, Stories 16.5 and 16.11, 2026-12-31; PRD FR164 and FR165]

*   **Binds:** a `ComingSoonDialog` in `packages/ui/src/core`, its web wrapper, table `feature_interests` (PRD 4.26, primary key user and feature), the bell.
*   **Prevents:** a coming-soon surface without a feature id; analytics used as a contact list; a bell, an interest record and the tracking that disagree.
*   **Rule:**
    1.  `COMING_SOON_FEATURES` in `packages/shared-types` is the closed list of ids. `featureId` is a required prop of that type and the server refuses an unknown id.
    2.  The dialog is presentational (callbacks, like `UpgradeCta`; overlay primitives and tier of AD-33) and has **one switch**: on = tell me, off = not (owner, 2026-12-25). The switch shows the state stored on the server.
    3.  **Tracking:** one web wrapper sends all three events through `@festgrid/analytics`, each with exactly `{ featureId, surface, interestScore }`; the scores come from one constant: `coming_soon_opened` 1, `coming_soon_subscribed` 5, `coming_soon_unsubscribed` -5, so a user's sum follows the current interest. `opened` is sent once per opening. The other two follow the **stored entry**, not the tap: every mutation that can change it returns `CREATED`, `REMOVED` or `UNCHANGED` for the entry, and the wrapper sends an event only for the first two. A repeated or failed request sends nothing.
    4.  Turning off deletes the row for real (outside AD-8). Row level security on, no policy; `requireAuth` on every field.
    5.  **The bells are the source for `scout_filter_notification`.** Its entry exists exactly when the user has an active filter with the bell on: created by the first bell on, removed by the last bell off. Every filter write that can change this (bell, delete, restore) sets it in its own transaction, under the lock of AD-73 rule 7, and returns the result of rule 3. `deleteScoutFilter` therefore returns the filter together with that result (`ScoutFilterChange`), a departure from AD-8 rule 4. The general interest mutation refuses this id.
    6.  Existing messages (AI filter, subscription cap) move only in their own story; the cap's event names stay.

### AD-75: Page Gates of Scout and Feed [BUILT: Epic 16, Stories 16.10 and 16.12, 2026-12-31; PRD FR157 and FR166]

*   **Binds:** `/scout`, `/feed`, `navEntries`, the user menu, the onboarding wizard's exit.
*   **Prevents:** a second sign-in gate; other users sent to a page they cannot open.
*   **Rule:**
    1.  Scout uses `useRequireSession()`. The one exception to "renders nothing while signed out": the static title and subtitle are drawn under the popup. No data is fetched signed out.
    2.  Feed uses `useRequireModerator()`, which already sends others to Discovery. This gate is on the page, not on the data: `Query.events` still answers a user's own `isFromSubscribedAccount`, which other features may use.
    3.  Scout replaces Feed in `navEntries`; Feed becomes a moderator entry of the user menu. The wizard's exit path depends on the role: `/feed` for a moderator, `/` for anyone else. The nav, gate and exit changes ship together, in the release that has a working Scout page.
    4.  The migration and the API are deployed before the web. No service, queue, Lambda or library is added.

### AD-76: Consent Is a Recorded Fact [BUILT: Story 17.1 (API) and Story 17.1a (web screen, Settings confirmation), 2026-12-28; still planned: server-side enforcement of the terms, `FIND-261227-s2r`]

*   **Binds:** table `user_consents` (`user_id`, `kind` `TERMS | PERSONALIZATION`, `legal_version`, `accepted_at`, `withdrawn_at`), FK `ON DELETE CASCADE`, owner-only, row level security; `user_settings.personalization_enabled`.
*   **Prevents:** use of a person's activity without a record that they agreed; a consent screen that the client alone enforces.
*   **Rule:**
    1.  The API decides whether the current legal version is accepted; the web only shows the screen.
    2.  Terms acceptance is required; personalization consent is a separate choice with an 18+ confirmation, and refusing it costs nothing. **(Amended 2026-12-29, owner)** The consent screen asks it as two options with nothing preselected and needs one of them; a no is sent as `personalization: false`. No birth date is stored.
    3.  Turning personalization on writes a `PERSONALIZATION` consent; turning it off sets `withdrawn_at`. History of consents is kept, not overwritten.
    4.  **(Amended 2026-12-27, owner, Epic 17 readiness)** At launch the API enforces the personalization consent: without an active one it refuses to turn personalization on. Terms acceptance is reported by the API and enforced by the screen only; refusing other writes is `FIND-261227-s2r`. The legal version is one constant, separate from the documents' `lastUpdated`, raised only for a material change.

### AD-77: Keyword Search Is One Server Leaf Over an Indexed Set of Event IDs [PLANNED: PRD FR172; NOT YET BUILT]

*   **Binds:** `buildKeywordCondition` (`packages/domain`) and everything built on it (event lists, Scout filters, the AI filter's keyword), every field map that serves events, `drizzle-where.ts`, the migration that adds the indexes.
*   **Prevents:** schedule search written differently per list; a keyword that is slow because one part of it has no index; an old server that drops an unknown leaf and returns the whole catalogue.
*   **Rule:**
    1.  A keyword without `#` compiles to **one leaf** (`textSearch`, `contains`). `#` phrases stay on hashtags.
    2.  The server answers it as `events.id IN` a `UNION` of one id select per searched part: `events.event_name`, `events.location`, `schedules.title`, `schedules.performers`, the last two over **every** schedule row. It is never an `OR` of those parts next to each other: measured, a trigram index on schedule titles alone changes nothing that way.
    3.  **Indexes (`pg_trgm` GIN):** `events.event_name` exists; add `events.location`, `schedules.title`, and schedule performers through an `IMMUTABLE` function that joins the array with a line break (a keyword cannot contain one, so a match never spans two names). Hand-written SQL, as drizzle-kit cannot express it; the query uses the same expression as the index.
    4.  The event-column indexes are partial (`deleted_at IS NULL`). The server adds that predicate to their selects only when the outer query excludes deleted events, so a view of deleted events still matches them.
    5.  **Deploy order:** the server knows the leaf before any client sends it (separate pull requests). The builder drops an unknown field silently, so the other order matches everything. Older clients keep sending the old leaves, which stay valid.
    6.  A negated keyword now keeps events with no location, which the old `NOT (... OR location ILIKE ...)` left out.
*   **Cost (local, synthetic data, the text condition only):** for a word that few events hold, under 6 ms at 20,000 events and 80,000 schedules, against about 60 ms today. A very common word costs about what it costs today. A term of one or two characters cannot use a trigram index and costs up to about 3 times today's (about 200 ms at 20,000 events). Accepted; no special case.
*   **Enforced by:** a parity test that everything the old condition matched still matches; `explain-events-queries.ts` shows the indexes used in the real list query.

### AD-78: Header Time Choices Keep the Default Order [PLANNED: PRD FR171; NOT YET BUILT]

*   **Binds:** the `?temporal=` URL value, the domain builder of header time conditions, Discovery's list mode, `Query.events` ordering.
*   **Prevents:** a time choice that silently switches the list to the calendar's order; two weekend definitions; a new value read as "Any" and answered from a bucket.
*   **Rule:**
    1.  Values: `TODAY`, `TOMORROW`, `WEEKEND` or a date `yyyy-mm-dd`. Anything else (`NEXT_7_DAYS`, `UPCOMING`, a past date) is Any and the key is dropped with `replace`.
    2.  One domain builder turns each into a condition. `WEEKEND` is Scout's weekend (AD-73 rule 5), moved to where both use it. All days are the viewer's (AD-20).
    3.  **The condition is always wrapped in a one-child `or`** (as AD-73 rule 2), `TODAY` included. A single-day window inside `and` makes `Query.events` use the calendar order (`collectExactDates`); a list never does. The calendar's own day fetch is unchanged. This changes today's behaviour of "Today" combined with a search or filter, which now follows FR162 (owner, 2026-12-30). A test asserts that no header value pins an exact date.
    4.  Only Any and Today read a Discovery bucket (AD-65). `TOMORROW`, `WEEKEND` and a date are filtered lists; the mode resolver names them, and no unknown value falls through to Any.
    5.  Unchanged: the GraphQL `TemporalFilter` and `DiscoveryList` enums, the AI vocabulary, Scout's values.
    6.  **Next 7 days bucket (amends AD-64, owner 2026-12-30):** still built and served for older clients, no longer read by the new web. Removing its build is separate work.

### AD-79: One Search Mode for the Event Lists [PLANNED: PRD FR170 and FR173; NOT YET BUILT]

*   **Binds:** the shared discovery panel on Discovery, Feed, Favorites and the account page, its history writes, its layers, the AI filter entry, the `COMING_SOON_*` lists.
*   **Prevents:** pages writing their own history for filters; a panel under the tab bar again; an AI button with its own popup.
*   **Rule:**
    1.  One component serves all four lists; the widget keeps search only.
    2.  Filter state stays in the URL. One hook owns every history write for it: a filter change never adds a Back step, Back from the open panel keeps the choices, Back from the results clears keyword and filters. Verified on a phone, not only in tests.
    3.  **Layers (AD-33):** the panel is a modal dialog on phone and a scrimmed panel on desktop, both `Overlay-modal`. The location popup and the coming-soon popup open over it in the same tier. A toast shown while it is open is rendered inside it. The old drawer's `aboveChrome` use goes.
    4.  **AI entry (amends AD-74):** feature id `ai_filter`, surface `event_search_panel`, added to the closed lists in `shared-types`, the API first. A signed-out visitor signs in first. `AI_FILTER_ENTRY_AVAILABLE` stays the switch between this popup and the real filter.


## Related Documents

- [Infrastructure](../../docs/infrastructure/index.md)

