import * as dotenv from 'dotenv';
import { resolve } from 'path';
import { REEXTRACT_MAX_CAROUSEL_IMAGES } from '@festgrid/domain/posts';
import { parseDetectorSwitch, type EventGroupDetectorInstants } from '@festgrid/domain/events';
import { normalizePrivateKey } from './lib/notifications/normalize-private-key.js';

export interface BackendEnv {
  port: number;
  supabaseUrl?: string;
  databaseUrl?: string;
  geoapifyApiKey?: string;
  // Story 12.4 / AD-57 Rule 3: the key of the event-link id hash. No default and no fallback; the code fails closed when it is missing or shorter than 32 characters.
  linkIdHmacSecret?: string;
  // Story 0.57 / AD-7: the secret the web proxy sends with the visitor IP, and the key of the IP hash. No default and no fallback in code;
  // a missing or short (under 32 characters) value means "untrusted" (proxy secret) or "fail closed" (IP hash key).
  graphqlProxySecret?: string;
  clientIpHmacSecret?: string;
  firebaseProjectId?: string;
  firebaseClientEmail?: string;
  firebasePrivateKey?: string;
  sesFromEmailAddress?: string;
  systemErrorAlertEmail?: string;
  byokKmsKeyId?: string;
  // Rollout switch for the fail-closed KMS handling in ai-gateway/kms.ts: when true, a KMS decrypt
  // failure falls back to decoding the stored value as legacy base64 instead of throwing. Off by
  // default so production fails closed; turn it on only while migrating rows that an older
  // fail-open build stored as base64 of the plaintext key.
  byokAllowLegacyBase64Fallback: boolean;
  geminiModel: string;
  // Model for resolvePromptToEventFilter only. The shared GEMINI_MODEL (a lite tier, tuned for
  // post extraction) cannot reliably fill the tree-shaped filter schema: on vague prompts like
  // "exciting events for kids" it fills free-text fields with guesses. See AD / BUG note in resolver.
  geminiFilterModel: string;
  apiKeyInvalidAttemptsThreshold: number;
  geminiPostsPerKeyPerCycle: number;
  apiKeyUsageCycleDays: number;
  // Story 9.8 -- per-user request-volume guard on resolvePromptToEventFilter (distinct from,
  // additive to, the per-key callVendor lock/timeout/backoff above). Default 10 requests per
  // 10-minute rolling-fixed window per user -- see that story's Dev Notes decision 3 for why.
  promptFilterRateLimitMaxRequests: number;
  promptFilterRateLimitWindowMinutes: number;
  systemErrorAlertMaxEmails: number;
  systemErrorAlertWindowMinutes: number;
  // Story 12.10 (AD-55 Rule 3): the one per-IP budget shared by `Mutation.revealRegistrationContact` and `/go/` for a destination that
  // carries a phone number. FOUR TIERS per IP (owner answer 18, 2026-12-21; part A2): default `10/5,30/60,120/720,200/1440`, that is 10 requests
  // per 5 minutes, 30 per hour, 120 per 12 hours and 200 per day. Setting `REGISTRATION_CONTACT_BUDGET_TIERS` (see `parseBudgetTiers`).
  registrationContactBudgetTiers: ReadonlyArray<BudgetTier>;
  // Story 0.i1a (AD-54): the cooldown of one moderator notification per template and entity, in minutes.
  moderatorNotifyCooldownMinutes: number;
  webAppBaseUrl: string;
  // Batch cap for how many additional carousel (Sidecar) slide images are sent to Gemini in a
  // single extraction request, beyond the cover image (Story 3.6l). Keeps the AI Processor
  // Lambda inside its fixed 300s timeout (AD-13) and bounds per-request token usage.
  maxCarouselImages: number;
  // Slides a moderator re-extract preview sends (AD-40 amendment, BUG-099). Separate from the
  // ingestion cap above; default REEXTRACT_MAX_CAROUSEL_IMAGES (10).
  maxReextractCarouselImages: number;
  // Story 3.6s (AD-30 Rule 5) — roundup per-post event cap, default 10, configurable. Used both
  // as the Gemini-facing schema's `events.maxItems` hint and as the code-level truncation
  // backstop in process-ai-job.ts (never a hard AJV cap -- see extracted-event.schema.ts).
  maxExtractedEventsPerPost: number;
  // The platform's home country (ISO-2): the last-resort country hint for geocoding and the "most places are in ..." line of
  // the location keywords prompt. `null` when set to an empty value (no assumption at all). Default "ID"; a new market sets it.
  defaultCountryCode: string | null;
  // Kill switch for keyword geocoding (slice 2a): on (the default) geocodes from the location keywords with a country hint and a
  // ladder, and records `schedules.location_resolution`; only the value `false` turns it off, which restores the plain
  // single-address lookup (no keywords, no country filter, no ladder, nothing recorded; the old soft country bias is gone for good).
  keywordGeocodingEnabled: boolean;
  // AD-51 Rule 2: the kill switch for stepped (cursor) extraction. Off (the default: it ships dark) means every post
  // takes the one-request path; a chain in flight stops at its next step and the post is flagged partial.
  cursorExtractionEnabled: boolean;
  /** Story 11.4 (AD-58, AC 19): stage writes switch. `true` only for the exact string "true"; unset or anything else is off. */
  stageWritesEnabled: boolean;
  /** Story 11.23 (AD-62): tier-merge switch, AI-processor Lambda only. `true` only for the exact string "true"; unset or anything else is off (shadow mode: decided and logged, no event changes). */
  tierMergeEnabled: boolean;
  /** Story 12.2 (AD-57 Rule 4): QR decode switch, AI-processor Lambda only, and the kill switch. `true` only for the exact string "true"; unset or anything else is off (no decoder module is loaded). */
  qrDecodeEnabled: boolean;
  /** Story 11.30 (AD-30 Rule 7, planned rule B): core-name dedup clue switch, on every Lambda that runs the matcher. `true` only for the exact string "true"; unset or anything else is off (shadow mode: the with-clue decision is computed and logged, today's decision is used). */
  dedupCoreNameClue: boolean;
  /** Story 11.35 (AD-30 Rule 7, planned rule M): month-placeholder switch, on every Lambda that runs the matcher: `off` (default), `place` or `all`; anything else is `off`. Off: rule M is computed and logged, today's decision is used. */
  dedupMonthPlaceholder: DedupMonthPlaceholderMode;
  // Story 3.6s (AC7) — an explicit response-size cap on the Gemini extraction call.
  geminiMaxOutputTokens: number;
  /** The output cap of the last rerun of a post whose answer was cut off twice (`usesLargeOutputCap`); the first request keeps the cap above. */
  geminiTruncationRetryMaxOutputTokens: number;
  /** How old (days, by `posts.created_at`) a stranded post may be and still be requeued, warned about, or re-read by Claude. Default 14. */
  extractionRequeueWindowDays: number;
  /** Stranded posts requeued per 5-minute tick of the AI Lambda. Default 5; 0 switches the requeue off. */
  extractionRequeueBatchLimit: number;
  // Story 0.i2c — callVendor's (apps/backend/src/lib/vendor-gateway/guarded-call.ts)
  // opts.timeoutMs bound, consumed by both adapter.ts's callGemini (per-key-candidate attempts)
  // and system-key-adapter.ts's AD-10 system-key fallback. Default 120000ms leaves ~180s of
  // headroom inside the AI Processor Lambda's fixed 300s timeout
  // (apps/infrastructure/lib/festgrid-backend-stack.ts) for image fetching (before the call) and
  // DB/enqueue work (after it). A timeout throws VendorCallTimeoutError, which propagates
  // unretried out of processAiJob/the resolvers as a retryable job failure (never a silent hang).
  geminiExtractionTimeoutMs: number;
  // Story 0.i2b (AD-32 Rule 3) — callVendor's opts.timeoutMs bound for verifyGeminiApiKey's
  // synchronous, user-facing createApiKey verification call only (never the extraction
  // pipeline, which uses geminiExtractionTimeoutMs above). Default 10000ms (10s) is
  // deliberately short and distinct from geminiExtractionTimeoutMs's 120000ms: a minimal
  // { contents: 'ping' } call typically returns in well under a second, so 10s gives generous
  // margin above normal latency while still failing a hung verification call roughly 12x
  // faster than the extraction timeout would, directly addressing BUG-012's "blocks the caller
  // indefinitely" complaint for this synchronous mutation.
  geminiVerificationTimeoutMs: number;
  scrapingQueueUrl?: string;
  scrapeInlineFallbackEnabled: boolean;
  aiProcessingQueueUrl?: string;
  // Story 4.2b -- AI Lambda function name the API Lambda async-invokes for manual extraction.
  aiProcessorFunctionName?: string;
  // Story 10.1a -- the Scraper Lambda's function name, set on the API Lambda so startJob can invoke a job type whose
  // `host` is 'scraper' (the API Lambda's mirror of aiProcessorFunctionName).
  scraperFunctionName?: string;
  aiProcessingInlineFallbackEnabled: boolean;
  // Story 3.6z (AC3) — TTL (minutes) for enqueuePostForProcessing's atomic claim
  // (posts.queued_for_extraction_at). Default derivation: AIProcessingQueue's visibility
  // timeout (300s) x maxReceiveCount (3) = 900s (15 min) worst-case time from first claim to
  // the message landing in its DLQ (apps/infrastructure/lib/festgrid-backend-stack.ts). 30
  // minutes gives a safety margin above that so a legitimately-still-retrying message's claim
  // is never prematurely reclaimed by another enqueue attempt on the same post.
  postExtractionClaimTtlMinutes: number;
  dataIngestionQueueUrl?: string;
  dataIngestionInlineFallbackEnabled: boolean;
  apifyApiToken?: string;
  scrapeResultsLimit: number;
  // Max Apify/Bright Data triggers in flight at once in the daily batch (account-wide Apify memory cap).
  scrapeTriggerConcurrency: number;
  // Budget for one synchronous Apify call on the scraper Lambda's queue path (not the API Lambda's 26s).
  scrapeQueueApifyCallTimeoutMs: number;
  scrapeInitialLookbackDays: number;
  scrapeSkipRecentHours: number;
  // Cadence backoff (IDEA-105): after a run that found no new post, a profile whose posting rhythm is known waits
  // its typical gap (times the multiplier, rounded up) before the next scheduled scrape, never more than max days.
  // SCRAPE_BACKOFF_MAX_DAYS=1 turns it off.
  scrapeBackoffGapMultiplier: number;
  scrapeBackoffMaxDays: number;
  scraperMonthlyBudgetUsd: number;
  scraperPricePerThousandItemsUsd: number;
  scraperCapacityThresholdRatio: number;
  scraperUsageCycleDays: number;
  queueNotificationThresholdDays: number;
  queueNotificationThresholdCount: number;
  queueNotificationCooldownDays: number;
  scraperProviderAlertThresholdDays: number;
  scraperProviderAlertCooldownDays: number;
  // Bright Data integration env vars
  brightdataApiToken?: string;
  brightdataDatasetId?: string;
  brightdataWebhookBaseUrl?: string;
  // Bright Data's Instagram Profiles dataset (the posts dataset is `brightdataDatasetId`).
  brightdataProfileDatasetId?: string;
  // POST_SCRAPER_PROVIDER_ORDER (Story 10.2), raw: parsed by parsePostScraperOrder in @festgrid/domain. Default `brightdata,apify`
  // (owner decision 2026-11-11, PRD OI-1), unlike the profile order below.
  postScraperProviderOrder?: string;
  // PROFILE_SCRAPER_PROVIDER_ORDER, raw: parsed by parseProfileScraperOrder in @festgrid/domain.
  profileScraperProviderOrder?: string;
  brightdataJobTimeoutMinutes?: number;
  brightdataPricePerThousandItemsUsd?: number;
  brightdataMonthlyBudgetUsd?: number;
  brightdataWebhookSecret?: string;
  brightdataWebhookDlqArn?: string;
  // Apify integration env vars
  apifyWebhookBaseUrl?: string;
  apifyJobTimeoutMinutes?: number;
  // Unprocessed payload retention
  /** Days a payload that failed validation is kept before the daily sweep hard-deletes it (BUG-261220-zhp). The Privacy Policy says 30. */
  unprocessedPayloadRetentionDays?: number;
  // Scrape in-progress timeout
  scrapeInProgressTimeoutHours?: string;
  // Manual extract screen (PRD 3.10, Story 5.4a): a last successful scrape older than this many days is
  // too old to call an account inactive; no post newer than this many days makes it inactive.
  accountScrapeStaleDays?: string;
  accountInactiveAfterDays?: string;
  systemGeminiApiKey?: string;
  postMediaBucketName?: string;
  postMediaCdnDomain?: string;
  postMediaDistributionId?: string;
  // Below this AI-inference confidence score (0.0-1.0), a Default Location change is held as
  // AWAITING_APPROVAL instead of applying immediately (added 2026-08-28)
  locationInferenceConfidenceThreshold: number;
  // Story 3.16 — TTL (minutes) for subscribeToAccount's atomic classification claim
  // (social_media_account_profiles.classification_claimed_at). Same 30-minute default and
  // reclaim-after-TTL rationale as postExtractionClaimTtlMinutes (Story 3.6z) above.
  accountClassificationClaimTtlMinutes: number;
  // Story 10.1a -- the job engine. One RUN of a job handler is capped at this many ms (inside the 300 s Lambda); the
  // whole job's own bound is its type's maxDurationMs (jobs.deadline_at).
  jobAttemptDeadlineMs: number;
  // Story 10.1a -- TTL (minutes) of the worker's claim on a job (jobs.worker_claimed_at), after which a crashed worker's
  // claim can be taken over. Mirrors accountClassificationClaimTtlMinutes (AD-41 Rule 3).
  jobWorkerClaimTtlMinutes: number;
  // Story 10.5 (IDEA-102) -- how long (minutes) the sweep waits for a Bright Data snapshot the vendor still reports as running
  // before giving up (the daily batch falls back to Apify, a linked job snapshot is given up on). On 2026-10-29, 21 of 38
  // snapshots took 5 to 6 hours; the default is an assumption to tune.
  brightdataSnapshotMaxWaitMinutes: number;
  // Story 10.6 -- the refresh phase of the moderator re-extract job: the time (ms) the post chain may use for one refresh. Apify is
  // bounded at 20 s and Bright Data needs about 90 s, so the default leaves Bright Data its minimum after a failing Apify. Scraper Lambda only.
  reextractRefreshBudgetMs: number;
  // Story 10.3 -- admission (FR121). Places one user may hold at once (an admitted QUEUED or RUNNING job holds one).
  maxConcurrentJobsPerUser: number;
  // Story 10.3 -- jobs one user may have waiting for a place; a start beyond it is refused JOB_QUEUE_FULL.
  maxQueuedJobsPerUser: number;
  // Story 10.3 -- minutes a job may wait for a place (from queued_since) before the sweep ends it EXPIRED / WAITED_TOO_LONG.
  jobQueueMaxWaitMinutes: number;
  // Story 10.4 (FR123; owner override 2026-11-13: hide-only) -- days a finished job stays listed on the Jobs page and readable by id.
  // Older finished jobs are hidden from the read API; nothing is deleted. API Lambda only.
  jobsHistoryRetentionDays: number;
  // Story 10.13 (notify when a job finishes) -- Scraper Lambda only (the 5-minute sweep step that announces ended jobs).
  // One notice per owner per window (minutes); the grace (seconds) a just-ended job waits so a watching owner can acknowledge it;
  // the age (minutes) past which an ended job is marked handled with no notice.
  jobNotifyWindowMinutes: number;
  jobNotifyGraceSeconds: number;
  jobNotifyMaxAgeMinutes: number;
  // Story 10.3 -- the subscription cap (FR122) for every user who is not a moderator.
  maxSubscribedAccountsFreeUser: number;
  // Story 16.6 (AD-73 rule 7, contracts 7.2) -- the Scout filter cap for every user who is not a moderator. API Lambda only; the web reads `limit`.
  maxScoutFiltersFreeUser: number;
  // Story 3.6n (AC5) — remaining-time floor (ms), read from the Lambda Context's
  // getRemainingTimeInMillis() before starting face detection. Below this floor, the stage is
  // skipped defensively rather than risking an AWS-enforced hard kill mid-stage. The 60000ms
  // (60s) default is a conservative placeholder -- Story 0.46's real measurement (worst-case
  // stage ~1.1s locally, ~277x headroom against the 300s Lambda timeout/queue visibility
  // timeout) found headroom is NOT thin, so this guard is a cheap safety check, not a design
  // adapter, and the placeholder default was kept as-is rather than tuned tighter.
  faceBlurMinRemainingTimeMs: number;
  // Story 3.20 (AD-28 Rule 10) — default-ON gate for blurring every image (cover + carousel
  // slides) before it is sent to Gemini, unless the post's PUBLISHER account has opted in to
  // image storage. This is the first default-on boolean env var in this file -- see
  // parseBooleanDefaultOn below for why it needs its own parser (all other booleans here are
  // default-off, `=== 'true'`).
  blurFacesBeforeAi: boolean;
  // Story 0.i2a (AD-32 Rule 5, FIND-004) — default-ON DPA kill switch for the Apify vendor's
  // outbound scraping calls, checked by the guarded vendor-call wrapper
  // (apps/backend/src/lib/vendor-gateway/guarded-call.ts) before any lock claim or network call.
  // Unset -> calls proceed (DPA presumed confirmed); an explicit 'false'/'0' disables Apify calls
  // pending DPA reconfirmation, without a code deploy. Never read for `vendor: 'gemini'`.
  apifyScrapingConfirmed: boolean;
  // Story 0.i2a (AD-32 Rule 5, FIND-004) — same default-ON DPA kill switch as
  // apifyScrapingConfirmed above, for the Bright Data vendor.
  brightdataScrapingConfirmed: boolean;
}

function parseNonNegativeInt(value: string | undefined, name: string, defaultValue: number): number {
  const parsed = Number.parseInt(value || String(defaultValue), 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer.`);
  }
  return parsed;
}

/** The longest moderator-notification cooldown accepted (7 days); see alert-email-budget-store.ts pruning. */
export const MODERATOR_NOTIFY_COOLDOWN_MAX_MINUTES = 10080;

function parsePositiveInt(value: string | undefined, name: string, defaultValue: number, maxValue?: number): number {
  const text = (value || String(defaultValue)).trim();
  // `parseInt` alone would read "1e3" as 1 and "10abc" as 10: a typo must fail loudly, not quietly
  // become a different limit.
  const parsed = /^\d+$/.test(text) ? Number.parseInt(text, 10) : Number.NaN;
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer (>= 1).`);
  }
  if (maxValue !== undefined && parsed > maxValue) {
    throw new Error(`${name} must be at most ${maxValue}.`);
  }
  return parsed;
}

export interface BudgetTier {
  maxRequests: number;
  windowMinutes: number;
}

/** Default of `REGISTRATION_CONTACT_BUDGET_TIERS`: 10 per 5 minutes, 30 per hour, 120 per 12 hours, 200 per day (owner, 2026-12-21). */
export const DEFAULT_REGISTRATION_CONTACT_BUDGET_TIERS = '10/5,30/60,120/720,200/1440';
const BUDGET_TIERS_MAX_COUNT = 6;

/**
 * Parses a tier table: comma-separated `<maxRequests>/<windowMinutes>` items (spaces allowed around an item). Unset or blank gives the
 * default. Rejected (it throws, so the environment fails to load): a malformed or empty item, fewer than 1 or more than 6 tiers, a
 * `maxRequests` outside 1 to 10 000, a `windowMinutes` outside 1 to 1 440 (the limiter's own range; the 24 h cap keeps the 2-day prune safe),
 * windows that are not strictly increasing, or maxima that are not strictly increasing (a longer window with a cap that is not higher would
 * be a dead tier).
 */
export function parseBudgetTiers(value: string | undefined, name: string, defaultValue: string): ReadonlyArray<BudgetTier> {
  const text = value === undefined || value.trim() === '' ? defaultValue : value;
  const items = text.split(',').map((item) => item.trim());
  if (items.length < 1 || items.length > BUDGET_TIERS_MAX_COUNT) {
    throw new Error(`${name} must hold 1 to ${BUDGET_TIERS_MAX_COUNT} tiers.`);
  }
  const tiers = items.map((item): BudgetTier => {
    const match = /^(\d+)\s*\/\s*(\d+)$/.exec(item);
    if (match === null) {
      throw new Error(`${name} must be comma-separated <maxRequests>/<windowMinutes> items.`);
    }
    const maxRequests = Number.parseInt(match[1] ?? '', 10);
    const windowMinutes = Number.parseInt(match[2] ?? '', 10);
    if (!Number.isSafeInteger(maxRequests) || maxRequests < 1 || maxRequests > 10_000) {
      throw new Error(`${name}: maxRequests must be an integer from 1 to 10000.`);
    }
    if (!Number.isSafeInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 1_440) {
      throw new Error(`${name}: windowMinutes must be an integer from 1 to 1440.`);
    }
    return { maxRequests, windowMinutes };
  });
  for (let index = 1; index < tiers.length; index += 1) {
    const previous = tiers[index - 1];
    const current = tiers[index];
    if (previous === undefined || current === undefined) continue;
    if (current.windowMinutes <= previous.windowMinutes) {
      throw new Error(`${name}: the windows must be strictly increasing.`);
    }
    if (current.maxRequests <= previous.maxRequests) {
      throw new Error(`${name}: the maximum requests must be strictly increasing.`);
    }
  }
  return tiers;
}

/** An ISO-2 country code: unset -> the default, set but empty -> null (no assumption), anything else that is not two letters fails loudly. */
export function parseCountryCode(value: string | undefined, defaultValue: string): string | null {
  if (value === undefined) return defaultValue;
  const text = value.trim().toUpperCase();
  if (text === '') return null;
  if (!/^[A-Z]{2}$/.test(text)) {
    throw new Error('DEFAULT_COUNTRY_CODE must be a two-letter ISO country code (or empty for none).');
  }
  return text;
}

// Story 3.20 (Task 1.1) -- unlike this file's other boolean env vars (all default OFF via a
// plain `=== 'true'` check), BLUR_FACES_BEFORE_AI defaults ON: unset -> true; only an explicit
// 'false'/'0' (case-insensitive, trimmed) turns it off; any other value -> true.
export function parseBooleanDefaultOn(value: string | undefined, name: string): boolean {
  if (value === undefined) {
    return true;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  if (normalized !== 'true' && normalized !== '1' && normalized !== '') {
    // Fail-safe stays ON, but an operator who typed 'off'/'no' during an incident must not be
    // silently ignored.
    console.warn(`${name}="${value}" is not a recognised boolean; treating as ON. Use 'false' or '0' to disable.`);
  }
  return true;
}

/** Validate that required Bright Data vars are present */
function assertBrightDataEnv(env: BackendEnv) {
  const missing: string[] = [];
  if (!env.brightdataApiToken) missing.push('BRIGHTDATA_API_TOKEN');
  if (!env.brightdataDatasetId) missing.push('BRIGHTDATA_DATASET_ID');
  if (!env.brightdataWebhookBaseUrl) missing.push('BRIGHTDATA_WEBHOOK_BASE_URL');
  if (missing.length) {
    throw new Error(`Missing required Bright Data environment variables: ${missing.join(', ')}. Please add them to your .env file.`);
  }
}

/**
 * Story 11.30: the core-name clue switch, the one place `DEDUP_CORE_NAME_CLUE` is read. A function (not `loadBackendEnv()`) so the
 * matcher, which runs in Lambdas and scripts that carry no `BACKEND_PORT`, can read it without loading the whole environment.
 */
export function isDedupCoreNameClueOn(): boolean {
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  return process.env.DEDUP_CORE_NAME_CLUE === 'true';
}

/** Story 11.35: how rule M (the month-placeholder match) acts. `off` (the default): computed and logged only; `place`: only pairs with a place anchor act; `all`: the name-only branch acts too. */
export type DedupMonthPlaceholderMode = 'off' | 'place' | 'all';

/**
 * Story 11.35 (AD-30 Rule 7, planned rule M): the month-placeholder switch, the one place `DEDUP_MONTH_PLACEHOLDER` is read. Anything
 * other than the exact strings `place` and `all` is `off`. A function for the same reason as `isDedupCoreNameClueOn`.
 */
export function getDedupMonthPlaceholderMode(): DedupMonthPlaceholderMode {
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  const value = process.env.DEDUP_MONTH_PLACEHOLDER;
  return value === 'place' || value === 'all' ? value : 'off';
}

/**
 * Story 13.1 (AD-63 Rule 5): the four event-group detector switches, the one place the four variables are read. Each value is the INSTANT
 * the detector was switched on (ISO 8601 with a time and a zone, for example `2026-12-30T08:00:00Z`): unset, empty or unparsable is off,
 * and a valid instant is on from that instant (only events created at or after it become members, owner 2026-12-29). Functions (not
 * `loadBackendEnv()`) so the Ingestor Lambda, which carries no `BACKEND_PORT`, can read them. Changing a value is a deploy.
 */
export function getEventGroupDetectorInstants(): EventGroupDetectorInstants {
  /* eslint-disable turbo/no-undeclared-env-vars */
  return {
    activity: parseDetectorSwitch(process.env.EVENT_GROUP_DETECTOR_ACTIVITY),
    programmeTitle: parseDetectorSwitch(process.env.EVENT_GROUP_DETECTOR_PROGRAMME_TITLE),
    seriesSameAccount: parseDetectorSwitch(process.env.EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT),
    seriesCrossAccount: parseDetectorSwitch(process.env.EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT),
  };
  /* eslint-enable turbo/no-undeclared-env-vars */
}

/**
 * Story 15.2 (AD-69 rule 1): the Personalized Discovery server switch, the one place `DISCOVERY_PERSONALIZATION_ENABLED` is read. A function
 * (not `loadBackendEnv()`) so the Notifier Lambda, which carries no `BACKEND_PORT`, can read it without loading the whole environment.
 * Only the exact string `true` switches it on; unset or empty is off. Story 15.4 reads it (the discovery read path and `UserSettings.personalizationAvailable`); Stories 15.5, 15.11 and 15.12 import this same function.
 */
export function isDiscoveryPersonalizationOn(): boolean {
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  return process.env.DISCOVERY_PERSONALIZATION_ENABLED === 'true';
}

export function loadBackendEnv(): BackendEnv {
  // Read relative to this file's position to ensure it finds root .env regardless of process.cwd()
  let resolvedDir = '';
  if (typeof __dirname !== 'undefined') {
    resolvedDir = __dirname;
  } else {
    resolvedDir = resolve(process.cwd(), 'src');
  }

  dotenv.config({ path: resolve(resolvedDir, '../../../.env') });
  dotenv.config({ path: resolve(resolvedDir, '../../.env') });
  // Fallbacks for various cwd environments
  dotenv.config({ path: resolve(process.cwd(), '../../.env') });
  dotenv.config({ path: resolve(process.cwd(), '.env') });

  const portStr = process.env.BACKEND_PORT;
  if (!portStr) {
    throw new Error('BACKEND_PORT is not defined in environment variables.');
  }

  const port = parseInt(portStr, 10);
  if (isNaN(port)) {
    throw new Error('BACKEND_PORT must be a valid number.');
  }

  const env: BackendEnv = {
    port,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    supabaseUrl: process.env.SUPABASE_URL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    databaseUrl: process.env.DATABASE_URL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    geoapifyApiKey: process.env.GEOAPIFY_API_KEY,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    linkIdHmacSecret: process.env.LINK_ID_HMAC_SECRET,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    graphqlProxySecret: process.env.GRAPHQL_PROXY_SECRET,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    clientIpHmacSecret: process.env.CLIENT_IP_HMAC_SECRET,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    firebaseProjectId: process.env.FIREBASE_PROJECT_ID,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY ? normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY) : undefined,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    sesFromEmailAddress: process.env.SES_FROM_EMAIL_ADDRESS,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    systemErrorAlertEmail: process.env.SYSTEM_ERROR_ALERT_EMAIL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    byokKmsKeyId: process.env.BYOK_KMS_KEY_ID,
    byokAllowLegacyBase64Fallback: process.env.BYOK_ALLOW_LEGACY_BASE64_FALLBACK === 'true',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    // Optional: unset, empty or whitespace-only all fall back to the default (never throws).
    geminiFilterModel: process.env.GEMINI_FILTER_MODEL?.trim() || 'gemini-3.5-flash',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    apiKeyInvalidAttemptsThreshold: parseInt(process.env.API_KEY_INVALID_ATTEMPTS_THRESHOLD || '5', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    geminiPostsPerKeyPerCycle: parseNonNegativeInt(
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      process.env.GEMINI_POSTS_PER_KEY_PER_CYCLE,
      'GEMINI_POSTS_PER_KEY_PER_CYCLE',
      300
    ),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    apiKeyUsageCycleDays: parseInt(process.env.API_KEY_USAGE_CYCLE_DAYS || '30', 10),
    // Story 9.8 AC2 -- both figures configurable, default 10 requests / 10-minute window.
    promptFilterRateLimitMaxRequests: parsePositiveInt(
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      process.env.PROMPT_FILTER_RATE_LIMIT_MAX_REQUESTS,
      'PROMPT_FILTER_RATE_LIMIT_MAX_REQUESTS',
      10
    ),
    promptFilterRateLimitWindowMinutes: parsePositiveInt(
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      process.env.PROMPT_FILTER_RATE_LIMIT_WINDOW_MINUTES,
      'PROMPT_FILTER_RATE_LIMIT_WINDOW_MINUTES',
      10
    ),
    // `Mutation.reportSystemError` is public: at most this many alert emails per window (default 10 per
    // 10 minutes); further reports are logged, not emailed. See alert-email-budget-store.ts.
    systemErrorAlertMaxEmails: parsePositiveInt(
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      process.env.SYSTEM_ERROR_ALERT_MAX_EMAILS,
      'SYSTEM_ERROR_ALERT_MAX_EMAILS',
      10
    ),
    systemErrorAlertWindowMinutes: parsePositiveInt(
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      process.env.SYSTEM_ERROR_ALERT_WINDOW_MINUTES,
      'SYSTEM_ERROR_ALERT_WINDOW_MINUTES',
      10
    ),
    // Story 12.10 part A2: the registration-contact per-IP budget, four tiers. The ranges are checked here, when the environment loads, and
    // never at call time. Not wired in the CDK stack (code default); overriding it in production is a separate infrastructure change.
    registrationContactBudgetTiers: parseBudgetTiers(
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      process.env.REGISTRATION_CONTACT_BUDGET_TIERS,
      'REGISTRATION_CONTACT_BUDGET_TIERS',
      DEFAULT_REGISTRATION_CONTACT_BUDGET_TIERS
    ),
    // Story 0.i1a (AD-54): one moderator notification per template and entity per this many minutes
    // (a fixed window in `alert_email_rate_limits`, see notify-all-moderators.ts). Default 60.
    moderatorNotifyCooldownMinutes: parsePositiveInt(
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      process.env.MODERATOR_NOTIFY_COOLDOWN_MINUTES,
      'MODERATOR_NOTIFY_COOLDOWN_MINUTES',
      60,
      // At most 7 days: the helper prunes throttle rows whose window opened over 30 days ago, so a longer
      // cooldown could have a live window deleted.
      MODERATOR_NOTIFY_COOLDOWN_MAX_MINUTES
    ),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    webAppBaseUrl: process.env.WEB_APP_BASE_URL || 'http://localhost:3000',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapingQueueUrl: process.env.SCRAPING_QUEUE_URL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeInlineFallbackEnabled: process.env.SCRAPE_INLINE_FALLBACK_ENABLED === 'true',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    aiProcessingQueueUrl: process.env.AI_PROCESSING_QUEUE_URL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    aiProcessorFunctionName: process.env.AI_PROCESSOR_FUNCTION_NAME,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scraperFunctionName: process.env.SCRAPER_FUNCTION_NAME,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    aiProcessingInlineFallbackEnabled: process.env.AI_PROCESSING_INLINE_FALLBACK_ENABLED === 'true',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    postExtractionClaimTtlMinutes: parseInt(process.env.POST_EXTRACTION_CLAIM_TTL_MINUTES || '30', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    dataIngestionQueueUrl: process.env.DATA_INGESTION_QUEUE_URL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    dataIngestionInlineFallbackEnabled: process.env.DATA_INGESTION_INLINE_FALLBACK_ENABLED === 'true',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    apifyApiToken: process.env.APIFY_API_TOKEN,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeResultsLimit: parseInt(process.env.SCRAPE_RESULTS_LIMIT || '30', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeTriggerConcurrency: Math.max(1, parseInt(process.env.SCRAPE_TRIGGER_CONCURRENCY || '3', 10) || 3),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeQueueApifyCallTimeoutMs: Math.max(1_000, parseInt(process.env.SCRAPE_QUEUE_APIFY_CALL_TIMEOUT_MS || '120000', 10) || 120_000),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    maxCarouselImages: parseInt(process.env.MAX_CAROUSEL_IMAGES || '5', 10),
    maxReextractCarouselImages: parsePositiveInt(process.env.MAX_REEXTRACT_CAROUSEL_IMAGES, 'MAX_REEXTRACT_CAROUSEL_IMAGES', REEXTRACT_MAX_CAROUSEL_IMAGES),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    maxExtractedEventsPerPost: parseInt(process.env.MAX_EXTRACTED_EVENTS_PER_POST || '10', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    defaultCountryCode: parseCountryCode(process.env.DEFAULT_COUNTRY_CODE, 'ID'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    keywordGeocodingEnabled: process.env.KEYWORD_GEOCODING_ENABLED !== 'false',
    cursorExtractionEnabled: process.env.CURSOR_EXTRACTION_ENABLED === 'true',
    stageWritesEnabled: process.env.STAGE_WRITES_ENABLED === 'true',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    tierMergeEnabled: process.env.TIER_MERGE_ENABLED === 'true',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    qrDecodeEnabled: process.env.QR_DECODE_ENABLED === 'true',
    dedupCoreNameClue: isDedupCoreNameClueOn(),
    dedupMonthPlaceholder: getDedupMonthPlaceholderMode(),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    geminiMaxOutputTokens: parseInt(process.env.GEMINI_MAX_OUTPUT_TOKENS || '8192', 10),
    geminiTruncationRetryMaxOutputTokens: parsePositiveInt(
      process.env.GEMINI_TRUNCATION_RETRY_MAX_OUTPUT_TOKENS,
      'GEMINI_TRUNCATION_RETRY_MAX_OUTPUT_TOKENS',
      32768,
      65536
    ),
    extractionRequeueWindowDays: parsePositiveInt(process.env.EXTRACTION_REQUEUE_WINDOW_DAYS, 'EXTRACTION_REQUEUE_WINDOW_DAYS', 14, 365),
    extractionRequeueBatchLimit:
      process.env.EXTRACTION_REQUEUE_BATCH_LIMIT?.trim() === '0'
        ? 0
        : parsePositiveInt(process.env.EXTRACTION_REQUEUE_BATCH_LIMIT, 'EXTRACTION_REQUEUE_BATCH_LIMIT', 5, 100),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    geminiExtractionTimeoutMs: parseInt(process.env.GEMINI_EXTRACTION_TIMEOUT_MS || '120000', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    geminiVerificationTimeoutMs: parseInt(process.env.GEMINI_VERIFICATION_TIMEOUT_MS || '10000', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeInitialLookbackDays: parseInt(process.env.SCRAPE_INITIAL_LOOKBACK_DAYS || '7', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeSkipRecentHours: parseInt(process.env.SCRAPE_SKIP_RECENT_HOURS || '12', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeBackoffGapMultiplier: parseFloat(process.env.SCRAPE_BACKOFF_GAP_MULTIPLIER || '1'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeBackoffMaxDays: parseInt(process.env.SCRAPE_BACKOFF_MAX_DAYS || '3', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scraperMonthlyBudgetUsd: parseFloat(process.env.SCRAPER_MONTHLY_BUDGET_USD || '5.00'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scraperPricePerThousandItemsUsd: parseFloat(process.env.SCRAPER_PRICE_PER_1000_ITEMS_USD || '2.70'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scraperCapacityThresholdRatio: parseFloat(process.env.SCRAPER_CAPACITY_THRESHOLD_RATIO || '0.9'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scraperUsageCycleDays: parseInt(process.env.SCRAPER_USAGE_CYCLE_DAYS || '30', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    queueNotificationThresholdDays: parseInt(process.env.QUEUE_NOTIFICATION_THRESHOLD_DAYS || '3', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    queueNotificationThresholdCount: parseInt(process.env.QUEUE_NOTIFICATION_THRESHOLD_COUNT || '3', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    queueNotificationCooldownDays: parseInt(process.env.QUEUE_NOTIFICATION_COOLDOWN_DAYS || '7', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scraperProviderAlertThresholdDays: parseInt(process.env.SCRAPER_PROVIDER_ALERT_THRESHOLD_DAYS || '2', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scraperProviderAlertCooldownDays: parseInt(process.env.SCRAPER_PROVIDER_ALERT_COOLDOWN_DAYS || '3', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    locationInferenceConfidenceThreshold: parseFloat(process.env.LOCATION_INFERENCE_CONFIDENCE_THRESHOLD || '0.5'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataApiToken: process.env.BRIGHTDATA_API_TOKEN,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataDatasetId: process.env.BRIGHTDATA_DATASET_ID || 'gd_lk5ns7kz21pck8jpis',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataProfileDatasetId: process.env.BRIGHTDATA_PROFILE_DATASET_ID || 'gd_l1vikfch901nx3by4',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    postScraperProviderOrder: process.env.POST_SCRAPER_PROVIDER_ORDER,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    profileScraperProviderOrder: process.env.PROFILE_SCRAPER_PROVIDER_ORDER,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataWebhookBaseUrl: process.env.BRIGHTDATA_WEBHOOK_BASE_URL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataJobTimeoutMinutes: parseInt(process.env.BRIGHTDATA_JOB_TIMEOUT_MINUTES || '180', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataPricePerThousandItemsUsd: parseFloat(process.env.BRIGHTDATA_PRICE_PER_1000_ITEMS_USD || '1.50'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataMonthlyBudgetUsd: parseFloat(process.env.BRIGHTDATA_MONTHLY_BUDGET_USD || '7.50'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataWebhookSecret: process.env.BRIGHTDATA_WEBHOOK_SECRET,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataWebhookDlqArn: process.env.BRIGHTDATA_WEBHOOK_DLQ_ARN,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    apifyWebhookBaseUrl: process.env.APIFY_WEBHOOK_BASE_URL,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    apifyJobTimeoutMinutes: parseInt(process.env.APIFY_JOB_TIMEOUT_MINUTES || '180', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    unprocessedPayloadRetentionDays: parsePositiveInt(process.env.UNPROCESSED_PAYLOAD_RETENTION_DAYS, 'UNPROCESSED_PAYLOAD_RETENTION_DAYS', 30),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    scrapeInProgressTimeoutHours: process.env.SCRAPE_IN_PROGRESS_TIMEOUT_HOURS || '3',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    accountScrapeStaleDays: process.env.ACCOUNT_SCRAPE_STALE_DAYS || '3',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    accountInactiveAfterDays: process.env.ACCOUNT_INACTIVE_AFTER_DAYS || '30',
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    systemGeminiApiKey: process.env.SYSTEM_GEMINI_API_KEY,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    postMediaBucketName: process.env.POST_MEDIA_BUCKET_NAME,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    postMediaCdnDomain: process.env.POST_MEDIA_CDN_DOMAIN,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    postMediaDistributionId: process.env.POST_MEDIA_DISTRIBUTION_ID,
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    accountClassificationClaimTtlMinutes: parseInt(process.env.ACCOUNT_CLASSIFICATION_CLAIM_TTL_MINUTES || '30', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    jobAttemptDeadlineMs: parsePositiveInt(process.env.JOB_ATTEMPT_DEADLINE_MS, 'JOB_ATTEMPT_DEADLINE_MS', 150000),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    jobWorkerClaimTtlMinutes: parsePositiveInt(process.env.JOB_WORKER_CLAIM_TTL_MINUTES, 'JOB_WORKER_CLAIM_TTL_MINUTES', 5),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataSnapshotMaxWaitMinutes: parsePositiveInt(process.env.BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES, 'BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES', 480),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    reextractRefreshBudgetMs: parsePositiveInt(process.env.REEXTRACT_REFRESH_BUDGET_MS, 'REEXTRACT_REFRESH_BUDGET_MS', 120000),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    maxConcurrentJobsPerUser: parsePositiveInt(process.env.MAX_CONCURRENT_JOBS_PER_USER, 'MAX_CONCURRENT_JOBS_PER_USER', 3),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    maxQueuedJobsPerUser: parsePositiveInt(process.env.MAX_QUEUED_JOBS_PER_USER, 'MAX_QUEUED_JOBS_PER_USER', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    jobQueueMaxWaitMinutes: parsePositiveInt(process.env.JOB_QUEUE_MAX_WAIT_MINUTES, 'JOB_QUEUE_MAX_WAIT_MINUTES', 30),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    jobsHistoryRetentionDays: parsePositiveInt(process.env.JOBS_HISTORY_RETENTION_DAYS, 'JOBS_HISTORY_RETENTION_DAYS', 30),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    jobNotifyWindowMinutes: parsePositiveInt(process.env.JOB_NOTIFY_WINDOW_MINUTES, 'JOB_NOTIFY_WINDOW_MINUTES', 10),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    jobNotifyGraceSeconds: parsePositiveInt(process.env.JOB_NOTIFY_GRACE_SECONDS, 'JOB_NOTIFY_GRACE_SECONDS', 45),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    jobNotifyMaxAgeMinutes: parsePositiveInt(process.env.JOB_NOTIFY_MAX_AGE_MINUTES, 'JOB_NOTIFY_MAX_AGE_MINUTES', 60),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    maxSubscribedAccountsFreeUser: parsePositiveInt(process.env.MAX_SUBSCRIBED_ACCOUNTS_FREE_USER, 'MAX_SUBSCRIBED_ACCOUNTS_FREE_USER', 5),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    maxScoutFiltersFreeUser: parsePositiveInt(process.env.MAX_SCOUT_FILTERS_FREE_USER, 'MAX_SCOUT_FILTERS_FREE_USER', 3),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    faceBlurMinRemainingTimeMs: parseNonNegativeInt(process.env.FACE_BLUR_MIN_REMAINING_TIME_MS, 'FACE_BLUR_MIN_REMAINING_TIME_MS', 60000),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    blurFacesBeforeAi: parseBooleanDefaultOn(process.env.BLUR_FACES_BEFORE_AI, 'BLUR_FACES_BEFORE_AI'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    apifyScrapingConfirmed: parseBooleanDefaultOn(process.env.APIFY_SCRAPING_CONFIRMED, 'APIFY_SCRAPING_CONFIRMED'),
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    brightdataScrapingConfirmed: parseBooleanDefaultOn(process.env.BRIGHTDATA_SCRAPING_CONFIRMED, 'BRIGHTDATA_SCRAPING_CONFIRMED'),
  };

  // Ensure required Bright Data variables are present (webhook base URL is set post-deploy by CDK)
  // For local dev without CDK, skip this check if BRIGHTDATA_WEBHOOK_BASE_URL is not set
  // assertBrightDataEnv(env);

  return env;
}
