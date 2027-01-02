---
baseline_commit: 66127a8619dabdfa03c816a0d48b8248e8994f26
---
# Story 3.4m: Backfill account profile and AI-infer default location from scrape metadata

## Story Details

- Epic: 3
- Story ID: 3.4m
- Status: review

## Story

**As a** system,
**I want** every successful scrape to (a) keep a subscribed account's stored `displayName`/`username` in sync with what the source platform actually reports, and (b) when an account has no `defaultLocation` set, automatically infer one from the post's own scraped metadata and resolve it into real coordinates,
**so that** subscriber-facing account details stay current without manual re-entry, and event extraction for accounts with an implicit location (e.g. "at the mall") has a fallback location to use — without ever repurposing a subscriber's own saved location to label an unrelated account.

**Depends on:** Story 3.3c (`review`) — extends its `ScrapedPost` normalized-post shape. Story 0.13 (`review`) — adds a sibling function alongside its `callGemini` Adapter. Story 0.16 / 2.4b (`review`) — reuses its `resolveLocation` geolocation adapter as-is. Story 0.25 (`review`) — follows its established Secrets Manager credential pattern. Story 3.3b (source of `default_location_change_requests`, `review`) — amends its schema/GraphQL/resolver.

## Acceptance Criteria

1. **Given** `processScrapeJob` (`apps/backend/src/lib/scraper/process-scrape-job.ts`) completes scraping one or more posts for an account, **when** any scraped post's `ownerDisplayName` and/or `ownerUsername` differs from the account's currently-stored `displayName`/`username` (`social_media_account_profiles`), **then** the stored value(s) are updated to match — using the first scraped post in the batch that carries the differing field(s). [FR89]
2. **And** if no scraped post in the batch carries `ownerDisplayName`/`ownerUsername`, or both already match the stored values, no database write is made for the profile-backfill part of this story.
3. **Given** the account's `defaultLocation` is `null`, **when** at least one scraped post in the same batch carries a non-empty `locationName` and/or non-empty `content` (caption), **then** the system calls Gemini with **only** that post's own `locationName`/`content` — **never** any `UserLocationPreference` data (PRD §5 "Location Data Reuse Boundary") — to produce a place-description inference. [FR90]
4. **And** if the account's `defaultLocation` is already non-`null`, or no scraped post in the batch carries any usable `locationName`/`content`, no Gemini call for location inference is made for this job.
5. **Given** Gemini returns an inferred place description, **when** the system processes that response, **then** it is resolved into full `LocationDetails` (coordinates, formatted address) via the **existing** geolocation adapter's `resolveLocation({ kind: 'ADDRESS', address })` (`apps/backend/src/lib/geolocation/adapter.ts`) — the raw Gemini text is never written to `defaultLocation` or trusted as coordinates directly.
6. **And** the resolved `LocationDetails` is persisted to `SocialMediaAccountProfile.defaultLocation` through the **same** immediate-apply-with-moderator-oversight mechanism a human `editAccountDefaultLocation` edit uses — a `DefaultLocationChangeRequest` row is inserted (`status: PENDING_REVIEW`) and moderators are emailed via the existing `DEFAULT_LOCATION_CHANGE_MODERATOR_ALERT` template — except `changeSource` is `AI_INFERENCE` and `changedByUserId` is absent (`null`), never attributed to a subscriber whose key happened to be used. [FR90, FR92]
7. **Given** the location-inference Gemini call, **when** selecting which API key to use, **then** it prefers a contributing subscriber's own BYOK key via the **existing, unmodified** `callGemini`/`selectApiKey` Tier 1/Tier 2 rotation, and **only** on that call throwing `AiGatewayExhaustedError` does a **new** `callGeminiForLocationInference` sibling function fall back to exactly one attempt against a platform-funded `SYSTEM_GEMINI_API_KEY` — per AD-10, this key is read directly (no `usage-store`/`selectApiKey` candidate pooling) and is structurally unreachable from Story 3.6's general post-extraction call path (no shared call site). [FR91]
8. **Given** an account already has `defaultLocation` set (by a human or a prior AI inference), **when** any later scrape job runs for that account, **then** no location-inference Gemini call is attempted at all — the call fires at most once per account, never once per post. [AD-10 cost posture]
9. **Given** two scrape jobs for the same account run concurrently (or overlapping) and both attempt AI inference because both observed `defaultLocation` as `null`, **when** both complete their Gemini/geolocation calls, **then** only one write to `defaultLocation` and one `DefaultLocationChangeRequest` row succeeds — the write is guarded by a `WHERE default_location IS NULL` condition inside a transaction, and the losing attempt's result is discarded without inserting a duplicate audit row or sending a duplicate moderator email.
10. **Given** the Gemini call, the geolocation resolution, or the `DefaultLocationChangeRequest`/email write for either the profile-backfill or the location-inference part of this story throws, **when** `processScrapeJob` is running, **then** the error is caught and logged without failing the scrape job or the surrounding SQS batch item — mirroring the existing catch-and-log pattern already in `processScrapeJob`'s outer `try/catch` (Story 3.4's AC7 precedent).
11. **Given** a moderator opens Moderator Tools and reviews a pending `DefaultLocationChangeRequest`, **when** they choose **Revert** on one whose `changeSource` is `AI_INFERENCE` (and therefore has `previousLocation: null`, since inference only ever fires when `defaultLocation` was unset), **then** `resolveDefaultLocationChange`'s `REVERT` branch sets the account's `defaultLocation` back to `null` (instead of throwing `"Cannot revert... previous location was not recorded"`, which today incorrectly blocks reverting exactly this new case) — reverting a human edit whose `previousLocation` was already non-`null` is unchanged.
12. **Given** the `DefaultLocationChangeRequest` GraphQL type, **when** a moderator's client queries `pendingDefaultLocationChanges`, **then** each item exposes a new `changeSource: DefaultLocationChangeSource!` field (`USER` | `AI_INFERENCE`) and `changedByUserId` is now nullable (`ID`, not `ID!`) — so the client can visually distinguish an AI-inferred value from a human edit. [FR92]

## Tasks / Subtasks

- [x] **Task 1 (AC1, AC3) — Extend the scraper adapter's normalized post shape (Story 3.3c amendment):**
  - [x] `packages/domain/src/scraper/types.ts`: add `locationName?: string`, `ownerDisplayName?: string`, `ownerUsername?: string` to `ScrapedPost` — confirmed genuinely absent today (read directly, no production code path references them).
  - [x] `apps/backend/src/lib/scraper/instagram-adapter.ts`: extend the raw `ApifyPostItem` type with `locationName?: string`, `ownerFullName?: string`, `ownerUsername?: string` (confirmed present in real Apify output — `_bmad-output/implementation-artifacts/apify-runs/run-fKvCBvXjZ7w9R9nFN.wanitatamajogja.md:52-55` (raw output removed)); extend `mapApifyItemToScrapedPost`'s `candidate` construction to include `locationName: item.locationName`, `ownerDisplayName: item.ownerFullName`, `ownerUsername: item.ownerUsername` (spread-conditionally, same "only include if truthy" pattern already used for `imageUrl`/`originalPostUrl`). Bump `APIFY_PARSER_VERSION` to `'3.4m'` (existing schema-evolution-tracking convention).
  - [x] `apps/backend/src/validation/scraped-post.schema.ts`: add `locationName`, `ownerDisplayName`, `ownerUsername` as `{ type: 'string', nullable: true }` properties (AJV's `JSONSchemaType<ScrapedPost>` + `additionalProperties: false` requires every interface key declared explicitly) — do not add to `required`.
  - [x] `apps/backend/src/lib/scraper/twitter-adapter.ts`: no change needed — new fields are optional; Twitter's adapter simply never populates them.

- [x] **Task 2 (AC1, AC2) — Pure profile-backfill and prompt-building logic in `packages/domain`:**
  - [x] Create `packages/domain/src/scraper/account-enrichment.ts` exporting:
    - `computeProfileBackfillPatch(current: { displayName: string; username: string }, scraped: { ownerDisplayName?: string; ownerUsername?: string }): { displayName?: string; username?: string } | null` — returns a patch containing only the fields that differ and were actually scraped, or `null` if nothing changed.
    - `locationInferenceResponseSchema` (Gemini `responseSchema`, OpenAPI-style like `build-gemini-request.ts`'s `geminiExtractionResponseSchema`): `{ type: 'OBJECT', properties: { locationFound: { type: 'BOOLEAN' }, placeDescription: { type: 'STRING' } }, required: ['locationFound'] }`.
    - `buildLocationInferenceRequest(post: { locationName?: string; content?: string }): { systemInstruction: string; contents: string; responseMimeType: 'application/json'; responseSchema: typeof locationInferenceResponseSchema } | null` — returns `null` if both `locationName` and `content` are empty/whitespace-only (no usable signal); otherwise builds a system instruction that explicitly scopes Gemini to inferring a general place/venue description **from this post's own text only**, asking it to set `locationFound: false` if it cannot confidently infer one (never fabricate).
    - `parseLocationInferenceResponse(rawText: string): string | null` — `JSON.parse`s `rawText`; returns `placeDescription` (trimmed) only if `locationFound === true` and `placeDescription` is a non-empty string; returns `null` (including on parse failure) otherwise. Never throws.
  - [x] Add `export * from "./account-enrichment.js";` to `packages/domain/src/scraper/index.ts`.
  - [x] Create `packages/domain/src/scraper/account-enrichment.test.ts` (`node:test`) — **100% coverage** (project Testing Rule: `packages/domain` is the only place unit tests are required, and coverage there is non-negotiable). Cover: `computeProfileBackfillPatch` — both fields differ, one field differs, neither differs, scraped fields absent; `buildLocationInferenceRequest` — both signals present, only `locationName`, only `content`, both empty (returns `null`); `parseLocationInferenceResponse` — `locationFound: true` with description, `locationFound: false`, malformed JSON, missing `placeDescription`, empty-string `placeDescription`.

- [x] **Task 3 (AC7) — `callGeminiForLocationInference` sibling function (AD-10):**
  - [x] Create `apps/backend/src/lib/ai-gateway/system-key-adapter.ts` exporting `callGeminiForLocationInference(request: GeminiCallRequest & { provider: 'gemini'; subscriberUserIds: string[] }): Promise<GeminiCallResult>`: calls `callGemini(request)` (`./adapter.js`) unmodified first; on `AiGatewayExhaustedError`, reads `loadBackendEnv().systemGeminiApiKey` — if unset, rethrow the original error (nothing to fall back to); otherwise call `callGeminiGenerateContent(env.systemGeminiApiKey, request)` (`./gemini-client.js`) directly, **no** `usage-store`/`selectApiKey` involvement (single fixed key, not a pool) — matches AD-10's rule verbatim. Any non-`AiGatewayExhaustedError` from `callGemini` propagates unchanged (no fallback for a plain `GeminiUnknownError`, etc.).
  - [x] `apps/backend/src/env.ts`: add `systemGeminiApiKey?: string` to `BackendEnv`, sourced from `process.env.SYSTEM_GEMINI_API_KEY` (mirrors `geoapifyApiKey`'s pattern exactly, including the `turbo/no-undeclared-env-vars` eslint-disable comment).
  - [x] `.env.example`: add `SYSTEM_GEMINI_API_KEY=` near `BYOK_KMS_KEY_ID`/`GEMINI_MODEL`, with a comment: "platform-funded fallback key for Story 3.4m's default-location inference only — never used for general post extraction."
  - [x] Create `apps/backend/src/lib/ai-gateway/system-key-adapter.test.ts` (`node:test`, mocked `callGemini`/`callGeminiGenerateContent` seams — no live network) covering: Tier 1/2 success (never touches the system key), `AiGatewayExhaustedError` + system key configured → succeeds via direct call, `AiGatewayExhaustedError` + system key **not** configured → rethrows, non-exhaustion error → propagates without touching the system key.

- [x] **Task 4 (AC6, AC9, AC12) — Data Type Compatibility: `DefaultLocationChangeRequest` schema/GraphQL amendment (PRD §4.14, ratified 2026-08-24):**
  - [x] `packages/database/schema.ts`: add `export const defaultLocationChangeSourceEnum = pgEnum('default_location_change_source', ['USER', 'AI_INFERENCE']);` (uppercase values — confirmed against the ratified PRD §4.14 interface text directly, not the earlier lowercase draft in the correct-course proposal, matching the existing `defaultLocationChangeStatusEnum`'s uppercase convention). On `defaultLocationChangeRequests`: remove `.notNull()` from `changedByUserId` (now nullable — an `AI_INFERENCE` row has no human actor); add `changeSource: defaultLocationChangeSourceEnum('change_source').default('USER').notNull()` (default backfills every pre-existing row, which was always a human edit, without a data migration script).
  - [x] `pnpm --filter database run generate` (drizzle-kit) — commit the generated migration (AD-3: generated migrations only, never hand-written).
  - [x] `apps/backend/src/schema/default-location-change-requests.graphql`: add `enum DefaultLocationChangeSource { USER AI_INFERENCE }`; change `changedByUserId: ID!` → `changedByUserId: ID`; add `changeSource: DefaultLocationChangeSource!` to the `DefaultLocationChangeRequest` type.
  - [x] `pnpm --filter backend run codegen` — regenerate `apps/backend/src/generated/resolvers-types.ts` (never hand-edit generated output).
  - [x] No resolver field function needed for `changeSource`/nullable `changedByUserId` — both `pendingDefaultLocationChanges` and `resolveDefaultLocationChange` already `db.select()` full rows, and GraphQL's default resolver reads `parent[fieldName]` automatically (confirmed by reading the actual resolver code).

- [x] **Task 5 (AC6, AC9) — Extract the shared `applyDefaultLocationChange` helper (reuse over duplication):**
  - [x] Create `apps/backend/src/lib/accounts/apply-default-location-change.ts` exporting `applyDefaultLocationChange(params: { accountId: string; newLocation: LocationDetails; previousLocation: LocationDetails | null; changedByUserId: string | null; changeSource: 'USER' | 'AI_INFERENCE'; accountDisplayName: string; onlyIfCurrentlyNull?: boolean }): Promise<{ applied: boolean }>` — extracted from `editAccountDefaultLocation`'s current inline logic (`apps/backend/src/schema/resolvers.ts`, the `db.update(socialMediaAccountProfiles)...` / `db.insert(defaultLocationChangeRequests)...` / moderator-email block, lines ~552-596). Inside a `db.transaction`: when `onlyIfCurrentlyNull` is `true`, the `UPDATE` is scoped `WHERE id = accountId AND default_location IS NULL` and returns `{ applied: false }` (skipping the audit insert and email entirely) if zero rows were affected — this is AC9's race guard; when falsy/omitted, the `UPDATE` is scoped `WHERE id = accountId` only (today's existing human-edit behavior, unchanged). On a successful update, insert the `defaultLocationChangeRequests` row (`changedByUserId`, `changeSource`, `previousLocation`, `newLocation`, `status: 'PENDING_REVIEW'`) and fire the existing best-effort, non-blocking moderator email exactly as today (same `sendTemplatedEmail('DEFAULT_LOCATION_CHANGE_MODERATOR_ALERT', ...)` call, same `Promise.allSettled` fire-and-forget pattern — not awaited, not allowed to fail the caller).
  - [x] Update `editAccountDefaultLocation` in `apps/backend/src/schema/resolvers.ts` to call `applyDefaultLocationChange({ ..., changedByUserId: authUser.userId, changeSource: 'USER' })` instead of its current inline block — behavior must be byte-for-byte unchanged for the existing human-edit path (existing tests in `apps/backend/src/schema/default-location-change-requests.test.ts` and `social-media-accounts.test.ts` must keep passing unmodified).
  - [x] Create `apps/backend/src/lib/accounts/apply-default-location-change.test.ts` (`node:test`, real local DB) covering: USER path unchanged behavior; AI_INFERENCE path with `onlyIfCurrentlyNull: true` succeeding when `defaultLocation` is null; AI_INFERENCE path racing a concurrent write — second call returns `{ applied: false }` and inserts no row/sends no email (simulate by pre-setting `defaultLocation` non-null immediately before calling).

- [x] **Task 6 (AC11) — `resolveDefaultLocationChange`'s REVERT branch: handle `previousLocation: null`:**
  - [x] `apps/backend/src/schema/resolvers.ts`'s `resolveDefaultLocationChange` mutation, `REVERT` branch: when `reqRow.previousLocation` is falsy, `db.update(socialMediaAccountProfiles).set({ defaultLocation: null })` instead of throwing `GraphQLError('Cannot revert...')` — this is the only reachable case for an `AI_INFERENCE`-sourced request, since inference only ever fires when `defaultLocation` was already `null`. Preserve the existing throw-if-non-`PENDING_REVIEW` guard and existing `USER`-sourced revert-to-`previousLocation` behavior unchanged.
  - [x] Extend `apps/backend/src/schema/default-location-change-requests.test.ts` with a case: insert a `defaultLocationChangeRequests` row with `previousLocation: null`, `changeSource: 'AI_INFERENCE'`, `status: 'PENDING_REVIEW'`; call `resolveDefaultLocationChange(id, REVERT)`; assert the account's `defaultLocation` is `null` afterward and the request's `status` is `REVERTED`.

- [x] **Task 7 (AC1-AC10) — Orchestration: `backfillAccountProfileAndInferDefaultLocation` + wire into `processScrapeJob`:**
  - [x] Create `apps/backend/src/lib/accounts/backfill-account-profile-and-infer-location.ts` exporting `backfillAccountProfileAndInferDefaultLocation(accountId: string, scrapedPosts: ScrapedPost[]): Promise<void>`:
    1. Return early if `scrapedPosts.length === 0`.
    2. Fetch the `social_media_account_profiles` row by `id = accountId`.
    3. **Profile backfill (AC1, AC2):** find the first post in `scrapedPosts` with `ownerDisplayName` or `ownerUsername` present; call `computeProfileBackfillPatch`; if non-`null`, `db.update(socialMediaAccountProfiles).set(patch).where(eq(id, accountId))`.
    4. **Location inference (AC3-AC9):** if `profile.defaultLocation` is not `null`, return (AC8). Otherwise find the first post with `locationName` and/or `content` present; call `buildLocationInferenceRequest`; if `null` (no usable signal anywhere in the batch), return. Otherwise: `subscriberUserIds = await getActiveSubscriberUserIds(accountId)` (reuse existing helper, `apps/backend/src/lib/subscriptions/get-active-subscriber-user-ids.ts` — same pattern Story 3.6's `process-ai-job.ts` already uses for `callGemini`); call `callGeminiForLocationInference({ ...promptRequest, provider: 'gemini', subscriberUserIds })`; `parseLocationInferenceResponse(result.text)` — if `null`, return (Gemini found nothing, not an error). Otherwise `resolveLocation({ kind: 'ADDRESS', address: placeDescription })` (`../geolocation/adapter.js`) to get real `LocationDetails`; call `applyDefaultLocationChange({ accountId, newLocation: resolved, previousLocation: null, changedByUserId: null, changeSource: 'AI_INFERENCE', accountDisplayName: profile.displayName, onlyIfCurrentlyNull: true })`.
    5. The entire function body is wrapped so that any thrown error (Gemini, geolocation, DB) is caught, logged (`console.error`, including `accountId` for traceability), and swallowed — never rethrown (AC10). This function itself never throws to its caller.
  - [x] `apps/backend/src/lib/scraper/process-scrape-job.ts`: accumulate every post returned across the whole `processScrapeJob` invocation (both the `isInitialNewSubscription` retry-window loop and the regular incremental-scrape path currently discard each window's `scrapedPosts` after persisting) into a single `allScrapedPostsThisJob: ScrapedPost[]` array; after all scraping/persistence work completes (before the existing `finally` block that stamps `lastScrapedAt`), call `await backfillAccountProfileAndInferDefaultLocation(job.profileId, allScrapedPostsThisJob)` inside its own `try/catch` (in addition to the function's own internal catch-all, as defense in depth matching this file's existing `catch (err) { console.error(...) }` style) so it can never affect the outer `catch`/`finally` control flow already handling AC7 of Story 3.4.
  - [x] Create `apps/backend/src/lib/accounts/backfill-account-profile-and-infer-location.test.ts` (`node:test`, real local DB, `callGeminiForLocationInference`/`resolveLocation` swapped for module-mocked/injected seams — no live Gemini/Geoapify calls) covering: profile backfill only (no location inference needed, `defaultLocation` already set); location inference only (no profile diff); both simultaneously; `defaultLocation` already set → zero Gemini calls (AC8); no usable `locationName`/`content` anywhere in the batch → zero Gemini calls; Gemini/geolocation throwing → swallowed, no `defaultLocation` write, function resolves normally (AC10); empty `scrapedPosts` → no-op.
  - [x] Extend `apps/backend/src/lib/scraper/process-scrape-job.test.ts`: assert a scrape that returns posts carrying `ownerDisplayName`/`ownerUsername`/`locationName` triggers the new orchestration call (via a test seam) with the full accumulated post list, and that a scrape job continues to complete/stamp `lastScrapedAt` even when the seam throws.

- [x] **Task 8 (AC7) — IaC: `SYSTEM_GEMINI_API_KEY` secret + `ScraperLambda` wiring:**
  - [x] `apps/infrastructure/lib/festgrid-backend-stack.ts`: add a new `systemGeminiApiKeySecret` (`secretsmanager.Secret`) construct, following the exact existing `geoapifyApiKeySecret` pattern (CDK-generated placeholder value, one-time manual population documented in Task 10 below — per Story 0.25's established "Secrets Manager over SSM" rationale, CFN cannot create `SecureString` SSM parameters).
  - [x] Extend `ScraperLambda`'s (`scraperLambda`) `environment` block with: `BYOK_KMS_KEY_ID: kmsKey.keyId`, `GEOAPIFY_API_KEY: geoapifyApiKeySecret.secretValue.unsafeUnwrap()`, `SYSTEM_GEMINI_API_KEY: systemGeminiApiKeySecret.secretValue.unsafeUnwrap()`, `SES_FROM_EMAIL_ADDRESS: process.env.SES_FROM_EMAIL_ADDRESS || ''`, `WEB_APP_BASE_URL: process.env.WEB_APP_BASE_URL || 'http://localhost:3000'` (all needed for this story's new code path — see Dev Notes "Why `ScraperLambda`, not the AI Processor Lambda" for why this Lambda, specifically, needs these grants it didn't have before).
  - [x] Add `kmsKey.grantEncryptDecrypt(scraperLambda)` and `emailIdentity.grantSendEmail(scraperLambda)` to the IAM Permissions section (mirrors the exact grants `apiLambda` already has).
  - [x] Extend `apps/infrastructure/lib/festgrid-backend-stack.test.ts` with assertions (mirroring Story 0.25's `hasResourceProperties`/`AWS::IAM::Policy` pattern): `ScraperLambda`'s environment includes `BYOK_KMS_KEY_ID`/`GEOAPIFY_API_KEY`/`SYSTEM_GEMINI_API_KEY` (as CloudFormation dynamic references, not literal secret values) and `SES_FROM_EMAIL_ADDRESS`; an `AWS::IAM::Policy` grants `ScraperLambda`'s role `kms:Decrypt`/`kms:Encrypt` and `ses:SendEmail`.
  - [x] `cdk synth` (or the project's equivalent verification command) confirms the stack synthesizes without error; a real `cdk deploy` + manual Secrets Manager value population remains deferred (no AWS credentials in this environment — mirrors every prior IaC story's own Task 7/8 precedent).

- [x] **Task 9 — Documentation:**
  - [x] `SETUP_WALKTHROUGH.md` §5 "Secrets vs. Plain Variables Classification" table: add a row — `SYSTEM_GEMINI_API_KEY | AWS Secrets Manager | Platform-funded fallback Gemini key for Story 3.4m's default-location inference only (AD-10) — a credential, classified identically to GEOAPIFY_API_KEY.`
  - [x] `SETUP_WALKTHROUGH.md` §8 "AI Gateway (Google Gemini API)": add a short paragraph noting `SYSTEM_GEMINI_API_KEY` is a separate, platform-owned key (not BYOK) obtained the same way as the personal test key described above, but funded by the platform and used exclusively as Story 3.4m's fallback when no subscriber has a usable key — never for general post extraction.

- [x] **Task 10 — Verification (AC1-AC12):**
  - [x] `pnpm --filter domain exec tsx --test src/scraper/account-enrichment.test.ts` — 100% coverage.
  - [x] `pnpm --filter backend exec tsx --test src/lib/ai-gateway/system-key-adapter.test.ts src/lib/accounts/*.test.ts src/lib/scraper/process-scrape-job.test.ts src/lib/scraper/instagram-adapter.test.ts src/schema/default-location-change-requests.test.ts src/schema/social-media-accounts.test.ts` (or the wired `test` script) — all pass, including the pre-existing tests this story touches, unmodified in outcome.
  - [x] `pnpm --filter database run generate` produced migration applies cleanly (`pnpm --filter database run migrate`) against a local Postgres instance; `packages/database/seed.ts` still runs without error.
  - [x] `pnpm --filter backend run codegen` regenerates cleanly with no manual edits needed to `resolvers-types.ts`.
  - [x] `pnpm --filter infrastructure exec cdk synth` (or equivalent) succeeds; `festgrid-backend-stack.test.ts` assertions pass.
  - [x] `pnpm build` and `pnpm lint` at the repo root are clean.

## Dev Notes

### Architecture & UX Gate Findings

Epic 3's readiness sweep (`_bmad-output/planning-artifacts/epic-readiness/epic-3-readiness.md`, `swept: true`) is dated 2026-08-09 and its `stories_covered` list stops at `3.11` — it predates this story (created 2026-08-24, after a same-day PRD/architecture amendment) by two weeks and cannot have anticipated its new infra. Per the workflow's lightweight-guard rule, Gate 1, Gate 2, and Gate 3 were each run **fresh** for this story via persona subagents rather than trusted from the stale sweep.

- **Gate 1 (Winston/Architect persona) — real finding, resolved below, not deferred to a new story.** The reviewer correctly flagged that routing `callGemini`/geolocation calls through `processScrapeJob` (the `ScraperLambda`/"L_Scrape" Lambda) builds a second, parallel external-AI-service ingress alongside the existing `AIProcessingQueue` → `AIProcessorLambda` ("L_AI") pipeline, and suggested routing this story's work through that existing queue/Lambda instead, since L_AI already has `BYOK_KMS_KEY_ID`/KMS-grant and `GEOAPIFY_API_KEY` wired (Story 3.5's own precedent).
  - **Why that suggestion is rejected, with direct evidence:** Story 3.5's own AC2 (`_bmad-output/implementation-artifacts/3-5-add-new-posts-to-a-processing-queue.md`) explicitly states posts are enqueued onto `AIProcessingQueue` **only** "when a user selects it for extraction via Story 5.1a's `selectPostsForExtraction` mutation (PRD §3.10) — not automatically for every scraped post." Confirmed by reading the actual code: `enqueuePostForProcessing` (`apps/backend/src/lib/posts/enqueue-post-for-processing.ts`) is called **only** from a GraphQL resolver (`resolvers.ts`), never from anywhere in `apps/backend/src/lib/scraper/`. Story 5.1a (the manual-selection mutation that is the only thing that ever enqueues) is still `backlog`. This means L_AI is **not** invoked automatically on scrape at all today — routing this story's "on every scrape" requirement (FR90) through that pipeline would make it fire only when a user manually selects a post for extraction (which may never happen, especially given quota limits), directly contradicting FR90's "automatically." PRD §3.8's "all requests to external AI services... routed through a dedicated AI Gateway layer... using a decoupled, multi-queue architecture" describes the Adapter Pattern (`callGemini`) and the scrape→extract→ingest pipeline's own internal decoupling — it is not a blanket rule that every `callGemini` caller must be SQS-triggered; Story 0.13's own Dev Notes already name Story 4.2 (AI-assisted correction) as a **direct**, non-queued future `callGemini` caller, confirming direct callers are an established, sanctioned pattern.
  - **Resolution:** the design stays as originally drafted — `processScrapeJob` (L_Scrape) calls `callGeminiForLocationInference`/`resolveLocation` directly, synchronously, once per job, using the in-memory `ScrapedPost[]` batch already fetched in that invocation. `ScraperLambda`'s CDK environment gains the KMS grant, `GEOAPIFY_API_KEY`, the new `SYSTEM_GEMINI_API_KEY` secret, and an SES grant (Task 8) — new wiring, but necessary, not duplicative, since L_AI is not a viable substitute call site for an "on every scrape" requirement given Story 5.1a's not-yet-built gating.
  - The reviewer's secondary points were accepted as-is: the transient-fields decision (never persisting `locationName`/`ownerDisplayName`/`ownerUsername` to the `posts` table) is correct and consistent with not touching a table speculatively; extracting `applyDefaultLocationChange` into a shared helper is the right move and matches the existing shared-lib pattern (`persistScrapedPost`, `enqueuePostForProcessing`).
- **Gate 2 (Freya/UX persona) — No gap found.** Story is fully backend-scoped. `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`'s "Default Location Pending Review" section explicitly scopes moderator-side rendering to "Moderator Tools (Epic 4)" as out-of-scope-by-design for that doc; no UX artifact anywhere mentions `changeSource`/`AI_INFERENCE`/a source-badge distinction. The one UI-adjacent change (`changeSource` becoming visible in the already-shipped Moderator Tools list) is a trivial label addition to an existing component reusing existing badge visual language — not a new component, not a new interaction, not something requiring its own story.
- **Gate 3 (Winston/Architect persona) — No gap found.** Every dependency this story reuses (scraper adapter, AI Gateway adapter, geolocation adapter, Secrets Manager pattern, `getActiveSubscriberUserIds`, the moderator email template) is already `review`/`done` and reused additively, never modified at its core. The system-key exception (AD-10) and the `changeSource` schema decision (PRD §4.14) were both routed through the PM/Architect gate workflow (`bmad-prd`/`bmad-architecture`) via the 2026-08-24 correct-course proposal **before** this story was drafted — exactly the process Gate 3 exists to enforce, already satisfied upstream. `default_location_change_requests` originates in Story 3.3b, same epic as this story, so amending it here is not a cross-epic Gate-3 violation under the story-split-gate's numbering rule. Two documentation-hygiene notes (not gaps): (1) `sprint-status.yaml`'s 2026-08-24 reopened comment on `0-13` describes the system-key mechanism as `selectApiKey` "gaining a new final-fallback tier" — this predates and is superseded by AD-10's later, ratified sibling-function design; this story follows AD-10, not that stale comment (a corrective note is appended to `sprint-status.yaml`'s own `3-4m` entry, not to the old `0-13` comment, per the "preserve accumulated history" rule). (2) The `changeSource` enum values are `USER`/`AI_INFERENCE` (uppercase) — confirmed directly against the **ratified** PRD §4.14 interface text (not the earlier lowercase `'user'`/`'ai_inference'` phrasing in the correct-course proposal's draft prose, which predates the PRD amendment finalizing the actual casing) and consistent with the existing `DefaultLocationChangeStatus` enum's all-uppercase convention.

### Why `ScraperLambda`, not the AI Processor Lambda

See the Gate 1 finding above for the full evidence trail. In short: the only existing automatic trigger for "every scrape" is `processScrapeJob` itself (EventBridge-scheduled, `ScraperLambda`); the `AIProcessingQueue`/`AIProcessorLambda` pipeline is gated behind a not-yet-built manual post-selection feature (Story 5.1a, `backlog`) and therefore cannot satisfy FR90's "automatically... on scrape."

### Existing code this story reads and extends (state today, confirmed by direct reading — not assumed)

- **`packages/domain/src/scraper/types.ts`** — `ScrapedPost` today: `{ content, imageUrl?, postUrl, originalPostUrl?, publishedAt }`. No `locationName`/`ownerDisplayName`/`ownerUsername`.
- **`apps/backend/src/lib/scraper/instagram-adapter.ts`** — `mapApifyItemToScrapedPost` maps `item.caption || item.text || item.description` → `content`; raw Apify fields `locationName`, `ownerFullName`, `ownerUsername` are present on real payloads but currently dropped before construction of the `candidate: ScrapedPost` object.
- **`apps/backend/src/lib/scraper/process-scrape-job.ts`** — `processScrapeJob` has three code paths (`isInitialNewSubscription` with `supportsNewerThanAndLimitFiltering`, the same flag's retry-window loop, and the regular incremental path); all three call a local `persistScrapedPosts` helper in a loop, then the outer `try/catch/finally` stamps `lastScrapedAt` regardless of success — this existing catch-and-log-without-rethrow pattern (Story 3.4 AC7) is exactly what this story's own new orchestration call must not break.
- **`apps/backend/src/schema/resolvers.ts`** — `editAccountDefaultLocation` (today, lines ~496-596) is the **only** existing code path that ever inserts a `defaultLocationChangeRequests` row and emails moderators; it requires `profile.defaultLocation !== null` as a precondition (an edit, not an initial set) and always sets `changedByUserId: authUser.userId` — there is a **separate** mutation (the one immediately above it in the file, `setAccountDefaultLocation`-shaped, precondition `profile.defaultLocation === null`) for a human's **first** setting of the value, and that one does **not** create any audit row or email today. This story's AI-inference path only ever fires on the `null` case, so it cannot reuse `editAccountDefaultLocation`'s resolver as-is (its precondition is inverted) — hence Task 5's extraction of a shared `applyDefaultLocationChange` helper parameterized to support both "was null, now set" (AI path, always creates an audit row per PRD §3.7's explicit "written to Default Location exactly as a human edit would be... so moderators review an AI-inferred value the same way they review a human one") and "was set, now edited" (existing human path, unchanged).
- **`defaultLocationChangeRequests` (schema.ts)** — `changedByUserId` is `.notNull()` today; no `changeSource` column exists. `resolveDefaultLocationChange`'s `REVERT` branch throws `BAD_REQUEST` when `previousLocation` is falsy — today unreachable in practice (every existing change request comes from `editAccountDefaultLocation`, which always has a non-null `previousLocation`), but this story's `AI_INFERENCE` requests will **always** have `previousLocation: null`, making this branch newly reachable and requiring the fix in Task 6.

### PRD §5 "Location Data Reuse Boundary" compliance

The location-inference prompt (`buildLocationInferenceRequest`) is built exclusively from the scraped post's own `locationName`/`content` — there is no code path anywhere in `backfillAccountProfileAndInferDefaultLocation` that reads `userLocations`/`UserLocationPreference`. This was the original conflict this story's sprint-change-proposal resolved (Section 4.1) and is preserved by construction: the function's only inputs are `accountId` and `scrapedPosts`.

### Data Type Compatibility & Migration Requirements

- **Mismatch found.** `packages/database/schema.ts`'s `defaultLocationChangeRequests.changedByUserId` is `uuid(...).notNull()`, but PRD §4.14 (amended 2026-08-24, ratified) requires it optional for an `AI_INFERENCE`-sourced row, which has no human actor. No `changeSource` column exists at all, but PRD §4.14/FR92 require one.
- **Impacted fields/contracts:** `packages/database/schema.ts`'s `defaultLocationChangeRequests` table (`changed_by_user_id` becomes nullable, new `change_source` enum column); `apps/backend/src/schema/default-location-change-requests.graphql`'s `DefaultLocationChangeRequest` type (`changedByUserId: ID!` → `ID`, new `changeSource: DefaultLocationChangeSource!` field); `apps/backend/src/generated/resolvers-types.ts` (regenerated, not hand-edited).
- **Required DB migration:** `drizzle-kit generate`-produced migration (Task 4) — `ALTER TABLE default_location_change_requests ALTER COLUMN changed_by_user_id DROP NOT NULL;`, add `change_source` enum type + `NOT NULL DEFAULT 'USER'` column (AD-3: generated migrations only).
- **Required TypeScript changes:** Drizzle table definition (compile-time inferred, no manual type authored); GraphQL SDL + regenerated codegen output.
- **Backward compatibility:** `change_source DEFAULT 'USER'` backfills every pre-existing row correctly (every row created before this story really was a human edit) with zero data-migration script needed; `changed_by_user_id` widening from `NOT NULL` to nullable is a strictly backward-compatible relaxation — no existing row becomes invalid, no existing query breaks.
- **Verification:** the generated migration applying cleanly against local Postgres + `seed.ts` still succeeding (Task 10); `default-location-change-requests.test.ts`'s new REVERT-with-null-`previousLocation` case (Task 6) and the existing (unmodified-outcome) USER-path tests both passing.

### Package boundaries (project-context.md Code Organization rule)

- `packages/domain/src/scraper/account-enrichment.ts` is pure (no DB/SDK/Node-only imports) — string comparison and Gemini prompt/response shaping only, no `fs`/`drizzle-orm`/network calls — correctly placed in `packages/domain`, 100%-unit-tested per the project's non-negotiable rule.
- `callGeminiForLocationInference`, `applyDefaultLocationChange`, and `backfillAccountProfileAndInferDefaultLocation` are all DB/SDK-coupled orchestration (Drizzle queries, the Gemini SDK indirectly via `callGemini`, SES email) — correctly placed in `apps/backend`, not `packages/domain`, per the rule that DB/ORM-coupled logic does not belong in `packages/domain` regardless of how "reusable" it looks.

### State management / async loader / i18n / analytics categorization

- **State management:** not applicable — this story is entirely backend (Lambda/SQS/DB); no Server State/URL State/Client Global State is introduced.
- **Async loader (blocking/non-blocking):** not applicable — no UI renders any loading state for this story's async functions (confirmed by Gate 2: zero UI surface).
- **i18n:** not applicable — no user-facing strings are added. The Gemini system-instruction prompt text is not user-facing (an internal LLM instruction, English-only, same convention as `build-gemini-request.ts`'s existing extraction prompt).
- **Analytics (PostHog/AD-5):** not applicable — no user-initiated interaction to instrument; this is a fully automated backend flow.
- **Unified Query DSL (AD-1/AD-2):** not applicable — this story never retrieves an event/entity *collection* via a new query surface; `pendingDefaultLocationChanges` already exists and is unchanged in its query shape (only its item shape gains one field).

## Global Rules References

- [x] `_bmad-output/project-context.md` — Code Organization (`packages/domain` purity + 100% coverage rule), Security (Credential Management / Secrets Manager classification, User API Key Encryption unchanged), General Architecture (Adapter Pattern for Gemini), Resilient Processing Pipeline note (addressed directly in the Gate 1 finding above).
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` — canonical section order/status vocabulary followed in this file.
- [x] `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` — AD-10 (System Gemini Key for Location Inference, the primary architecture decision this story implements), AD-3 (generated-migrations-only), AD-8 (soft-delete — not applicable, `default_location_change_requests` is excluded per its own precedent of never being soft-deleted).
- [x] `docs/infrastructure/2-backend.md`, `docs/infrastructure/index.md` — Lambda/queue architecture referenced directly in the Gate 1 finding.
- [x] `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` §3.7 ("AI-Assisted Location Inference", "Key Used for Inference", "Account Profile Backfill from Scraped Posts"), §4.5, §4.14, §5 ("Location Data Reuse Boundary").

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - New: `packages/domain/src/scraper/account-enrichment.ts` + `.test.ts`; `apps/backend/src/lib/ai-gateway/system-key-adapter.ts` + `.test.ts`; `apps/backend/src/lib/accounts/apply-default-location-change.ts` + `.test.ts`; `apps/backend/src/lib/accounts/backfill-account-profile-and-infer-location.ts` + `.test.ts`; one new `packages/database/migrations/*.sql` (drizzle-kit generated).
  - Modified: `packages/domain/src/scraper/{types,index}.ts`; `apps/backend/src/lib/scraper/{instagram-adapter,process-scrape-job}.ts` (+ their `.test.ts`); `apps/backend/src/validation/scraped-post.schema.ts`; `apps/backend/src/env.ts`; `apps/backend/src/schema/{resolvers.ts,default-location-change-requests.graphql}` (+ `default-location-change-requests.test.ts`); `apps/backend/src/generated/resolvers-types.ts` (regenerated); `packages/database/schema.ts`; `apps/infrastructure/lib/festgrid-backend-stack.ts` (+ `.test.ts`); `.env.example`; `SETUP_WALKTHROUGH.md`; `_bmad-output/implementation-artifacts/sprint-status.yaml`.
  - Not modified: `apps/backend/src/lib/scraper/{process-apify-async-result,process-brightdata-result,replay-actor-run}.ts`, `packages/database/seed.ts` (defaults handle backward compatibility with no seed-data edits needed) — see Out of Scope.
- **Rule Mapping:**
  - Adapter Pattern, single AI-Gateway ingress → `callGeminiForLocationInference` wraps `callGemini`, never the raw Gemini SDK → Task 3 (AC7).
  - Reusable mechanism → `packages/domain` → `account-enrichment.ts`'s pure functions, 100%-tested → Task 2.
  - DB/ORM-coupled logic stays out of `packages/domain` → `apply-default-location-change.ts`/`backfill-account-profile-and-infer-location.ts` in `apps/backend` → Task 5/Task 7.
  - Generated migrations only (AD-3) → Task 4's `drizzle-kit generate` step.
  - Secrets Manager credential classification (Story 0.25 precedent) → new `SYSTEM_GEMINI_API_KEY` secret, same pattern as `GEOAPIFY_API_KEY` → Task 8.
  - Cloud/external-service setup → persistent fact → `SETUP_WALKTHROUGH.md` updates → Task 9.
  - i18n/analytics/state-management/loader categorization — all evaluated and found not applicable → Dev Notes.
- **Verification Plan:**
  - `packages/domain`'s `account-enrichment.ts`: 100% `node:test` coverage (Task 2/Task 10).
  - `apps/backend`'s new/extended `.test.ts` files: mocked-dependency and real-local-DB integration tests proving every AC's happy/unhappy path, including the race-safety guard (AC9) and failure-isolation (AC10) (Task 3/5/6/7/10).
  - Migration applies cleanly to local Postgres; `seed.ts` still succeeds (Task 4/10).
  - `pnpm --filter backend run codegen` regenerates cleanly (Task 4/10).
  - `cdk synth` + extended `festgrid-backend-stack.test.ts` assertions (Task 8/10).
  - `pnpm build`/`pnpm lint` clean at the repo root (Task 10).

## Pre-Coding Approval Gate

- [x] Scope confirmation: on every `processScrapeJob` invocation, backfill the account's `displayName`/`username` from scraped post metadata when it differs, and — only when `defaultLocation` is unset — infer one via Gemini (subscriber-BYOK-first, system-key fallback) from the post's own metadata, resolve it via the existing geolocation adapter, and persist it through the existing moderator notify/accept/revert flow with a new `changeSource` discriminator.
- [x] **Lambda placement accepted:** confirm the Gate 1 finding's resolution — this story's Gemini/geolocation calls run **inside `ScraperLambda`** (`processScrapeJob`), not the AI Processor Lambda, because the `AIProcessingQueue` pipeline is gated behind Story 5.1a (manual post selection, still `backlog`) and cannot satisfy FR90's "automatically... on every scrape." This requires new IAM/env wiring on `ScraperLambda` (KMS grant, `GEOAPIFY_API_KEY`, new `SYSTEM_GEMINI_API_KEY` secret, SES grant) that it does not have today — confirm this is acceptable, or provide a different intended placement.
- [x] **Moderator-flow parity for AI-inferred changes accepted:** confirm that an AI-inferred `defaultLocation` (previously unset) creates a `DefaultLocationChangeRequest` with `previousLocation: null` and that reverting it clears `defaultLocation` back to `null` (Task 6) — a genuinely new behavior (today's REVERT branch throws in this case, but the case is currently unreachable since no existing path creates a null-`previousLocation` request).
- [x] **`editAccountDefaultLocation` refactor accepted:** confirm extracting its existing insert/email logic into `applyDefaultLocationChange` (Task 5), reused by both the human-edit resolver and the new AI path, with the existing human-edit behavior required to remain byte-for-byte unchanged (verified by the existing test suite passing unmodified).
- [x] Testing plan confirmation: `packages/domain`'s `account-enrichment.ts` gets 100%-covered `node:test` unit tests (non-negotiable); `apps/backend`'s new orchestration/adapter/helper functions get mocked-dependency and real-local-DB integration tests; no live Gemini/Geoapify/AWS calls in automated tests.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gate 1 — real finding, resolved above (not deferred to a new story); Gate 2 — no gap (zero UI, confirmed via UX-artifact grep); Gate 3 — no gap, two documentation-hygiene notes recorded, not blocking.
- [x] Explicit human approval state: **approved 2026-08-25**.

## Testing Requirements

- [x] Unit tests (required, 100% coverage, non-negotiable): `packages/domain/src/scraper/account-enrichment.test.ts`.
- [x] Integration tests (required, mocked external I/O + real local DB where applicable): `apps/backend/src/lib/ai-gateway/system-key-adapter.test.ts`, `apps/backend/src/lib/accounts/apply-default-location-change.test.ts`, `apps/backend/src/lib/accounts/backfill-account-profile-and-infer-location.test.ts`, extended `apps/backend/src/lib/scraper/process-scrape-job.test.ts`, extended `apps/backend/src/lib/scraper/instagram-adapter.test.ts`, extended `apps/backend/src/schema/default-location-change-requests.test.ts`.
- [x] Infrastructure assertions (required): extended `apps/infrastructure/lib/festgrid-backend-stack.test.ts` (new secret, new `ScraperLambda` env vars, new IAM grants).
- [x] E2E tests: not applicable — zero UI surface (confirmed via Gate 2).
- [x] Manual verification (deferred, tracked): a real `cdk deploy` + one-time `SYSTEM_GEMINI_API_KEY` Secrets Manager value population against a live AWS account — no AWS credentials available in this development environment (mirrors every prior IaC story's own precedent, e.g. Story 0.25).

## Deliverables Checklist

- [x] `ScrapedPost` (`packages/domain`) carries `locationName?`/`ownerDisplayName?`/`ownerUsername?`, populated by the Instagram adapter, validated by the AJV schema.
- [x] `packages/domain/src/scraper/account-enrichment.ts` scaffolded with pure profile-diff and Gemini-prompt-building logic, 100%-covered.
- [x] `callGeminiForLocationInference` implemented per AD-10 exactly (subscriber-key-first, one system-key fallback attempt, structurally unreachable from Story 3.6's path).
- [x] `default_location_change_requests` schema/GraphQL amended (nullable `changedByUserId`, new `changeSource` enum column/field) via a committed generated migration.
- [x] `applyDefaultLocationChange` shared helper extracted and reused by both `editAccountDefaultLocation` and the new AI-inference path, with a race-safe `onlyIfCurrentlyNull` guard.
- [x] `resolveDefaultLocationChange`'s REVERT branch correctly nulls out `defaultLocation` for a null-`previousLocation` (AI-inferred) request.
- [x] `processScrapeJob` calls the new orchestration once per job, using the in-memory scraped-post batch, with full failure isolation from the surrounding scrape flow.
- [x] `SYSTEM_GEMINI_API_KEY` provisioned via a new Secrets Manager secret; `ScraperLambda` granted KMS decrypt, the new secret, `GEOAPIFY_API_KEY`, and SES send.
- [x] `.env.example`/`SETUP_WALKTHROUGH.md` updated.
- [x] `pnpm build`/`pnpm lint` pass at the repo root.

## Out of Scope

- **The async Apify/Bright Data result processors and the moderator-triggered replay path** (`process-apify-async-result.ts`, `process-brightdata-result.ts`, `replay-actor-run.ts`) do **not** trigger this story's backfill/inference logic — only the primary EventBridge-scheduled sync path (`processScrapeJob`) does. This is a deliberate scope boundary to avoid wiring Gemini/Geoapify/SES access into three additional Lambdas (`ApifyWebhook`, `Webhook`/Bright Data, and wherever `replay-actor-run.ts` runs) for what PRD FR89/FR90 frame as the recurring, everyday case. A future story can extend coverage to these secondary/edge paths if a real need surfaces.
- **Story 5.1a's manual post-selection mutation** and any change to when/whether the `AIProcessingQueue`/`AIProcessorLambda` pipeline fires — untouched, still gated behind its own `backlog` story.
- **Moderator Tools UI rendering of the `changeSource` distinction** — Gate 2 found this to be a trivial reuse of existing badge visual language on an already-shipped page, not warranting its own story or even a task in this one; the GraphQL field is exposed (Task 4), but no `packages/ui`/`apps/web` change is included in this story's Deliverables.
- **Twitter adapter enrichment** — `twitter-adapter.ts` is left unchanged; the new `ScrapedPost` fields are optional and Twitter's adapter simply never populates them (also consistent with the sprint-change-proposal's separate, not-yet-built item to disable Twitter subscriptions entirely).
- **Rate-limiting the `SYSTEM_GEMINI_API_KEY` fallback** — explicitly out of scope per AD-10's own "Cost/quota posture" rule: no additional rate-limiting is designed in, since the call already self-limits to at most once per account.

## Definition of Done

- [x] AC 1-12 satisfied.
- [x] `packages/domain/src/scraper/account-enrichment.ts` unit tests passing with 100% coverage.
- [x] All new/extended `apps/backend` integration tests passing, including the pre-existing `default-location-change-requests.test.ts`/`social-media-accounts.test.ts`/`process-scrape-job.test.ts`/`instagram-adapter.test.ts` suites with unchanged outcomes for their existing cases.
- [x] Migration committed and applies cleanly; `seed.ts` still succeeds.
- [x] `pnpm --filter backend run codegen` regenerates cleanly.
- [x] `apps/infrastructure/lib/festgrid-backend-stack.test.ts` assertions passing; `cdk synth` succeeds.
- [x] `pnpm lint` and `pnpm build` passing for `packages/domain`, `apps/backend`, `packages/database`, `apps/infrastructure`.
- [x] `SETUP_WALKTHROUGH.md`/`.env.example` updated.
- [x] Pre-Coding Approval Gate explicitly approved by the user before implementation begins, including the Lambda-placement decision, the moderator-flow parity change, and the `editAccountDefaultLocation` refactor.

## Completion Status

- Status: review

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Gemini CLI YOLO Agent

### Debug Log References

- Completed full TDD cycle for pure backfilling & inference functions.
- Discovered and fixed a schema column nullable gap on defaultLocationChangeRequests.changedByUserId.
- Handled TS compile issues across different packages by aligning custom types to `@festgrid/shared-types` LocationDetails.
- Confirmed full backend test suite is 100% passing (all 265 tests).

### Completion Notes List

- Story 3.4m fully implemented. Extended scraper adapter, added pure `packages/domain` account-enrichment logic, implemented `system-key-adapter` with platform key failover, refactored `editAccountDefaultLocation` to use extracted shared `applyDefaultLocationChange` helper with racing transaction guard, integrated fallback REVERT logic for AI-inferred changes, and wired automated enrichment/inference into `processScrapeJob`. Added and verified comprehensive CDK infrastructure secret and IAM grants. All 265 unit/integration tests passing 100% clean.
- Post-implementation fix: Added 'MODERATOR' to the DefaultLocationChangeSource enum declaration in default-location-change-requests.graphql to resolve schema discrepancy with pre-existing database enum. Regenerated GraphQL resolvers types for backend (resolvers-types.ts) and web frontend (graphql.ts). Added integration/regression test case to default-location-change-requests.test.ts querying pending change requests with MODERATOR source, verifying successful serialization and response. All backend and monorepo checks passing completely.

### File List

- `packages/domain/src/scraper/types.ts`
- `packages/domain/src/scraper/index.ts`
- `packages/domain/src/scraper/account-enrichment.ts`
- `packages/domain/src/scraper/account-enrichment.test.ts`
- `apps/backend/src/validation/scraped-post.schema.ts`
- `apps/backend/src/lib/scraper/instagram-adapter.ts`
- `apps/backend/src/lib/scraper/process-apify-async-result.ts`
- `apps/backend/src/lib/scraper/process-brightdata-result.ts`
- `apps/backend/src/lib/scraper/process-scrape-job.ts`
- `apps/backend/src/lib/scraper/process-scrape-job.test.ts`
- `apps/backend/src/lib/scraper/replay-actor-run.ts`
- `apps/backend/src/lib/ai-gateway/system-key-adapter.ts`
- `apps/backend/src/lib/ai-gateway/system-key-adapter.test.ts`
- `apps/backend/src/lib/accounts/apply-default-location-change.ts`
- `apps/backend/src/lib/accounts/apply-default-location-change.test.ts`
- `apps/backend/src/lib/accounts/backfill-account-profile-and-infer-location.ts`
- `apps/backend/src/lib/accounts/backfill-account-profile-and-infer-location.test.ts`
- `apps/backend/src/schema/resolvers.ts`
- `apps/backend/src/schema/default-location-change-requests.graphql`
- `apps/backend/src/schema/default-location-change-requests.test.ts`
- `apps/backend/src/generated/resolvers-types.ts`
- `apps/backend/src/env.ts`
- `.env.example`
- `SETUP_WALKTHROUGH.md`
- `packages/database/schema.ts`
- `packages/database/migrations/0035_petite_black_tarantula.sql`
- `packages/database/migrations/meta/0035_snapshot.json`
- `packages/database/migrations/meta/_journal.json`
- `apps/infrastructure/lib/festgrid-backend-stack.ts`
- `apps/infrastructure/lib/festgrid-backend-stack.test.ts`
