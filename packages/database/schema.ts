import { pgTable, uuid, text, timestamp, boolean, date, time, jsonb, doublePrecision, integer, smallint, bigint, pgEnum, index, unique, uniqueIndex, primaryKey, customType as drizzleCustomType, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { LocationDetails, LocationResolution, EventLink, ScheduleStage, ScheduleStageSource, DatePrecision, DiscoveryBucketBuiltBy, ScoutTimeWindow, ScoutLocationKind, EventType, EventCategory, REGISTRATION_OPTION_TYPES, REGISTRATION_OPTION_SOURCES } from '@festgrid/shared-types';
import type { ProposedEventCorrection, PrizeFact, PromoFact, EventTier } from '@festgrid/domain/events';
import type { ExtractionAuditEventCompleteness } from '@festgrid/domain/events';
import { POST_ACCOUNT_ROLES } from '@festgrid/domain/posts';
import { EVENT_DETAIL_LEVELS } from '@festgrid/domain/events';
import { POST_GROUPING_REASONS, AI_IMAGE_INPUT_VALUES, MANUAL_EXTRACTION_JOB_STATUSES } from '@festgrid/domain/posts';
import type { ManualExtractionRequestPayload } from '@festgrid/domain/posts';
import type { ConsentKind } from '@festgrid/domain/consent';

const generateSlug = () => randomBytes(6).toString('hex');

// Reusable custom jsonb type to avoid double-encoding issues with postgres.js prepare: false
export const customJsonb = <TData>(name: string) =>
  drizzleCustomType<{ data: TData; driverData: unknown }>({
    dataType() {
      return 'jsonb';
    },
    toDriver(val: TData): unknown {
      // Pass raw object instead of stringifying, because postgres.js handles the jsonb formatting
      return val;
    },
    fromDriver(val: unknown): TData {
      // If reading old double-encoded legacy data, it comes back as a string, parse it.
      if (typeof val === 'string') {
        try {
          return JSON.parse(val) as TData;
        } catch {
          return val as TData;
        }
      }
      return val as TData;
    },
  })(name);

// Reusable timestamp columns for future tables to ensure correct timezone handling
export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
};

// UNUSED: no column is backed by this Postgres type (`events.types` is `text[]`) and it does not list ACTIVITY (Story 11.27).
// It is NOT the source of truth: that is `EventType` in @festgrid/shared-types. Do not add values here (drizzle-kit would
// emit an ALTER TYPE migration for nothing). Retirement: backlog IDEA-261221-4o1.
export const eventTypeEnum = pgEnum('event_type', [
  'EXHIBITION', 'COMPETITION', 'FESTIVAL', 'PERFORMANCE', 'WORKSHOP', 
  'SEMINAR', 'MARKET', 'GATHERING', 'PROMOTION', 'FUNDRAISER', 'CIVIC', 'OTHER'
]);

export const userRoleEnum = pgEnum('user_role', ['user', 'moderator']);

export const geolocationQueryTypeEnum = pgEnum('geolocation_query_type', ['GEOCODE', 'REVERSE_GEOCODE', 'PLACE_DETAILS']);

export const instagramOembedStatusEnum = pgEnum('instagram_oembed_status', ['AVAILABLE', 'UNAVAILABLE']);

// AWAITING_APPROVAL and REJECTED added 2026-08-28 (confidence-gated moderation, see AWAITING_APPROVAL doc comment on the table below)
export const defaultLocationChangeStatusEnum = pgEnum('default_location_change_status', ['AWAITING_APPROVAL', 'PENDING_REVIEW', 'ACCEPTED', 'REJECTED', 'REVERTED', 'SUPERSEDED']);

export const defaultLocationChangeSourceEnum = pgEnum('default_location_change_source', ['USER', 'AI_INFERENCE', 'MODERATOR']);

export const scheduleTimezoneStatusEnum = pgEnum('schedule_timezone_status', ['RESOLVED', 'NEEDS_CLARIFICATION']);

export const correctionSourceEnum = pgEnum('correction_source', ['manual', 'ai_assisted']);
// 'awaiting_verification' added 2026-09-07 (Story 3.6k): a UGC correction whose
// free-text fields matched the children's-data keyword filter -- non-performer
// data was applied immediately, but performer names were suppressed pending
// guardian verification (Tier 2, not yet built). Distinct from 'pending' because
// submitCorrection never actually writes 'pending' today; overloading it would
// conflate "not yet processed" with "held specifically for guardian-verification
// reasons" (see Story 4.3a's 'auto_resolved' for the same new-value-over-reuse precedent).
export const correctionStatusEnum = pgEnum('correction_status', ['pending', 'applied', 'rejected', 'awaiting_verification']);
export const brightdataJobStatusEnum = pgEnum('brightdata_job_status', ['PENDING', 'COMPLETED', 'EXPIRED']);

export const scraperRunVendorEnum = pgEnum('scraper_run_vendor', ['APIFY', 'BRIGHTDATA']);
export const scraperRunTriggerModeEnum = pgEnum('scraper_run_trigger_mode', ['SYNC', 'ASYNC']);

export const parserVersionSourceEnum = pgEnum('parser_version_source', ['APIFY', 'BRIGHTDATA', 'GEMINI']);
export const profileLookupPurposeEnum = pgEnum('profile_lookup_purpose', ['LOOKUP', 'CLASSIFICATION']);
export const profileLookupOutcomeEnum = pgEnum('profile_lookup_outcome', ['FOUND', 'NOT_FOUND', 'FAILED', 'TIMED_OUT', 'SKIPPED']);
export const scraperRunStatusEnum = pgEnum('scraper_run_status', ['PENDING', 'SUCCEEDED', 'FAILED', 'TIMED_OUT', 'ABORTED']);

// Story 4.2b -- values come from the closed domain vocabulary (same pattern as ai_image_input).
export const manualExtractionJobStatusEnum = pgEnum('manual_extraction_job_status', MANUAL_EXTRACTION_JOB_STATUSES);

export const imageStorageOptInSourceEnum = pgEnum('image_storage_opt_in_source', ['MODERATOR', 'ACCOUNT_OWNER']);

export const accountTypeEnum = pgEnum('account_type', ['ORGANIZER_VENUE_EVENT', 'PERSONAL', 'CURATOR_GUIDE']);
export const accountTypeStatusEnum = pgEnum('account_type_status', ['CONFIRMED', 'AWAITING_APPROVAL']);

export const postAccountRoleEnum = pgEnum('post_account_role', POST_ACCOUNT_ROLES);

// Story 3.6r / AD-30 Rule 1.
export const eventDetailLevelEnum = pgEnum('event_detail_level', EVENT_DETAIL_LEVELS);
export const postGroupingReasonEnum = pgEnum('post_grouping_reason', POST_GROUPING_REASONS);

// Story 12.1 / AD-55 Rule 1 -- built from the shared closed lists, so the Postgres enums, the TypeScript unions and the GraphQL enums line up
// (an alignment test pins all of them).
export const registrationOptionTypeEnum = pgEnum('registration_option_type', REGISTRATION_OPTION_TYPES);
export const registrationOptionSourceEnum = pgEnum('registration_option_source', REGISTRATION_OPTION_SOURCES);

// Story 12.4 / AD-57 Rule 1 -- HOST is a host blocklist entry, LINK the kill switch of one public id (`ro_...` or `el_...`). The GraphQL
// enum `OutboundLinkBlockKind` has the same two values (an alignment test pins both).
export const outboundLinkBlockKindEnum = pgEnum('outbound_link_block_kind', ['HOST', 'LINK']);

// Story 13.1 / AD-63: event groups. `ACTIVITY` here is a group kind, not `EventType.ACTIVITY` and not `events.activity_type` (AD-63 Rule 14).
export const eventGroupKindEnum = pgEnum('event_group_kind', ['SERIES', 'PROGRAMME', 'ACTIVITY']);
export const eventGroupStatusEnum = pgEnum('event_group_status', ['ACTIVE', 'DISSOLVED']);

export const brightdataPendingJobs = pgTable('brightdata_pending_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  profileId: uuid('profile_id').references(() => socialMediaAccountProfiles.id, { onDelete: 'cascade' }).notNull(),
  snapshotId: text('snapshot_id').notNull().unique(),
  webhookToken: text('webhook_token').notNull().unique(),
  status: brightdataJobStatusEnum('status').default('PENDING').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  scraperActorRunId: uuid('scraper_actor_run_id').references(() => scraperActorRuns.id),
  ...timestamps,
}, (t) => ({
  statusExpiresIdx: index('idx_brightdata_pending_jobs_status_expires').on(t.status, t.expiresAt)
}));

export const apifyJobStatusEnum = pgEnum('apify_job_status', ['PENDING', 'COMPLETED', 'EXPIRED']);

export const apifyPendingJobs = pgTable('apify_pending_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  profileId: uuid('profile_id').references(() => socialMediaAccountProfiles.id, { onDelete: 'cascade' }).notNull(),
  runId: text('run_id').notNull().unique(),
  webhookToken: text('webhook_token').notNull().unique(),
  status: apifyJobStatusEnum('status').default('PENDING').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  scraperActorRunId: uuid('scraper_actor_run_id').references(() => scraperActorRuns.id),
  ...timestamps,
}, (t) => ({
  statusExpiresIdx: index('idx_apify_pending_jobs_status_expires').on(t.status, t.expiresAt)
}));

export const reportReasonEnum = pgEnum('report_reason', ['cancelled', 'dangerous', 'personal']);
export const reportStatusEnum = pgEnum('report_status', ['pending', 'upheld', 'dismissed']);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').unique().notNull(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  role: userRoleEnum('role').default('user').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // Soft delete support
  timezone: text('timezone'),
  lastQuotaWarningEmailSentAt: timestamp('last_quota_warning_email_sent_at', { withTimezone: true }),
  ...timestamps,
});

export const userSettings = pgTable('user_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).unique().notNull(),
  // Default changed 7 -> 0 (2026-09-14): hide a past event as soon as it ends, no grace
  // window, matching DEFAULT_HIDE_PAST_EVENTS_AFTER_DAYS in
  // packages/domain/src/events/buildDefaultEventVisibilityConditions.ts — keep the two in
  // sync. See migration 0056 for the matching backfill of existing untouched-default rows
  // (0056 was skipped on prod by journal ordering; 0086 re-applies it, BUG-095).
  hidePastEventsAfterDays: integer('hide_past_events_after_days').default(0).notNull(),
  pushNotificationsEnabled: boolean('push_notifications_enabled').default(true).notNull(),
  // Story 10.13 (notify when a job finishes): the Jobs badge watermark. DEFAULT now() fills every existing row with the migration time.
  jobsLastOpenedAt: timestamp('jobs_last_opened_at', { withTimezone: true }).defaultNow().notNull(),
  // When this user was last sent a job notice group (a push or, for a moderator, the mail of the same group): the merge-window state.
  lastJobPushAt: timestamp('last_job_push_at', { withTimezone: true }),
  // Story 15.2 (AD-68, PRD FR151/FR152): Personalized Discovery settings. `keep_view_history` defaults true; since Story 17.1 `personalization_enabled`
  // defaults FALSE (AD-68: personalization is opt-in), also for a user with no row at all: the one reader is readDiscoverySettings
  // (apps/backend/src/lib/user-settings), whose DISCOVERY_SETTINGS_DEFAULTS mirrors these two defaults. It becomes true only through the one
  // transaction function of lib/discovery/personalization-controls.ts, which records the consent (user_consents).
  personalizationEnabled: boolean('personalization_enabled').default(false).notNull(),
  keepViewHistory: boolean('keep_view_history').default(true).notNull(),
  ...timestamps,
});

export const userLocations = pgTable('user_locations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  // Radius in meters
  radius: integer('radius').notNull(),
  locationDetails: jsonb('location_details').$type<LocationDetails>().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // Soft delete support
  ...timestamps,
}, (t) => ({
  activeIdx: index('idx_user_locations_active').on(t.userId).where(sql`deleted_at IS NULL`),
}));

export const socialMediaAccountProfiles = pgTable('social_media_account_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: text('account_id').notNull(),
  platform: text('platform').notNull(),
  username: text('username').notNull(),
  displayName: text('display_name').notNull(),
  profileImageUrl: text('profile_image_url'),
  description: text('description'),
  lastPostDate: timestamp('last_post_date', { withTimezone: true }),
  lastScrapedAt: timestamp('last_scraped_at', { withTimezone: true }),
  // Set once a scrape of this profile's own timeline has delivered a post (the "seeding" scrape: newest 30
  // posts, none older than 30 days). Null means the profile is only known from other accounts' scrapes
  // (co-author links), so its scrape cursor must not start after those posts -- see resolveScrapeCursor.
  // Migration 0088 backfills it from last_scraped_at for profiles already being scraped.
  historySeededAt: timestamp('history_seeded_at', { withTimezone: true }),
  scrapeTriggeredAt: timestamp('scrape_triggered_at', { withTimezone: true }),
  defaultLocation: jsonb('default_location').$type<LocationDetails>(),
  accountType: accountTypeEnum('account_type'),
  accountTypeStatus: accountTypeStatusEnum('account_type_status'),
  accountTypeConfidenceScore: doublePrecision('account_type_confidence_score'),
  isImageStorageOptedIn: boolean('is_image_storage_opted_in').default(false).notNull(),
  imageStorageOptInSource: imageStorageOptInSourceEnum('image_storage_opt_in_source'),
  firstSeen: timestamp('first_seen', { withTimezone: true }),
  lastSeen: timestamp('last_seen', { withTimezone: true }),
  discoverySource: jsonb('discovery_source').$type<{ vendor: string; runId?: string }>(),
  isVerifiedForDiscovery: boolean('is_verified_for_discovery').default(true).notNull(),
  // Story 3.16 -- atomic, TTL-bounded claim marking "a classify-then-maybe-trigger-scrape
  // attempt is currently in flight for this account." Null means unclaimed. Mirrors
  // posts.queuedForExtractionAt (Story 3.6z) exactly: set to now() on a successful claim,
  // reclaimable after a TTL so a crashed/timed-out attempt doesn't permanently strand the
  // account -- see claim-ttl.ts and subscribe-to-account.ts for the full design. No default,
  // no backfill -- every existing row is correctly null/unclaimed. No index: every read/write
  // is scoped by socialMediaAccountProfiles.id (primary key).
  classificationClaimedAt: timestamp('classification_claimed_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  platformAccountIdUnq: unique().on(t.platform, t.accountId),
}));

export const scraperProviderUsage = pgTable('scraper_provider_usage', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: text('provider').notNull().unique(),
  itemsUsedThisCycle: integer('items_used_this_cycle').default(0).notNull(),
  usageCycleResetAt: timestamp('usage_cycle_reset_at', { withTimezone: true }).defaultNow().notNull(),
  // Story 10.2 (IDEA-101): set when a provider reports its monthly cap used up (Apify's 403 "Monthly usage hard limit
  // exceeded"), to the END of the current usage cycle, so every caller skips the provider without a refused call until the
  // cycle rolls over. Null means "not known to be exhausted"; it clears itself because it is a time, not a flag.
  capacityExhaustedUntil: timestamp('capacity_exhausted_until', { withTimezone: true }),
  ...timestamps,
});

// Tracks per-provider trigger health (consecutive full-failure days + alert cooldown) --
// a distinct concern from scraperProviderUsage's cost/item-volume tracking above
// (Story 3.4q).
export const scraperProviderHealth = pgTable('scraper_provider_health', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: text('provider').notNull().unique(),
  consecutiveFailureDays: integer('consecutive_failure_days').default(0).notNull(),
  lastFailureReason: text('last_failure_reason'),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  lastAlertSentAt: timestamp('last_alert_sent_at', { withTimezone: true }),
  ...timestamps,
});

// One row per EventBridge daily batch-scrape invocation (IDEA-013) -- an append-only
// per-cycle audit record so we can tell 'the cron fired and found 0 targets' apart from
// 'the cron never fired'. The EventBridge branch of apps/backend/src/lambdas/scraper.ts
// inserts a row at the start of a batch and completes it at the end (startedAt -> a
// completion row records targetsFound plus how many dispatches succeeded/failed), in the
// same additive-observability shape as scraperProviderHealth's recordProviderHealthCheck.
// Purely observability -- no reads/writes elsewhere -- so it is deliberately NOT a
// soft-delete table (AD-8 exempts append-only log/audit tables like this one).
export const scraperBatchRuns = pgTable('scraper_batch_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  targetsFound: integer('targets_found').default(0).notNull(),
  dispatchedSucceeded: integer('dispatched_succeeded').default(0).notNull(),
  dispatchedFailed: integer('dispatched_failed').default(0).notNull(),
  // Targets no async vendor took that were enqueued onto the scraping queue instead -- a working
  // fallback, not a failure. Counted in neither dispatched_succeeded nor dispatched_failed.
  dispatchedQueued: integer('dispatched_queued').default(0).notNull(),
  // Why a cycle found no targets (e.g. every subscribed profile was scraped since the cutoff), so a
  // 0-target row can be told apart from "nobody is subscribed". Null on any cycle that had targets.
  noTargetsReason: text('no_targets_reason'),
  ...timestamps,
}, (t) => ({
  startedAtIdx: index('idx_scraper_batch_runs_started_at').on(t.startedAt),
}));

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  accountId: uuid('account_id').references(() => socialMediaAccountProfiles.id).notNull(),
  isNewlyAdded: boolean('is_newly_added').default(true).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  activeIdx: index('idx_subscriptions_active').on(t.userId).where(sql`deleted_at IS NULL`),
}));

export const geolocationCache = pgTable('geolocation_cache', {
  id: uuid('id').defaultRandom().primaryKey(),
  cacheKey: text('cache_key').unique().notNull(),
  queryType: geolocationQueryTypeEnum('query_type').notNull(),
  result: jsonb('result').notNull(),
  ...timestamps,
});

// Bounded-TTL cache for Instagram's tokenless oEmbed endpoint (Story 3.7e). Both AVAILABLE and
// UNAVAILABLE results are cached (an UNAVAILABLE result, e.g. a deleted post, is just as reusable
// within the TTL window as an AVAILABLE one) -- see apps/backend/src/lib/instagram-oembed/adapter.ts.
export const instagramOembedCache = pgTable('instagram_oembed_cache', {
  id: uuid('id').defaultRandom().primaryKey(),
  postUrl: text('post_url').unique().notNull(),
  status: instagramOembedStatusEnum('status').notNull(),
  html: text('html'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  ...timestamps,
}, (t) => ({
  expiresAtIdx: index('idx_instagram_oembed_cache_expires_at').on(t.expiresAt),
}));

export const apiKeys = pgTable('api_keys', {
  id: uuid('id').defaultRandom().primaryKey(),
  // Soft delete enabled: no cascade delete to preserve audit trails
  userId: uuid('user_id').references(() => users.id).notNull(),
  keyEncrypted: text('key_encrypted').notNull(),
  keyLast4: text('key_last4').notNull(),
  provider: text('provider').notNull(),
  isValid: boolean('is_valid').default(true).notNull(),
  invalidAttempts: integer('invalid_attempts').default(0).notNull(),
  usageCount: integer('usage_count').default(0).notNull(),
  usageCycleResetAt: timestamp('usage_cycle_reset_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // Soft delete support
  ...timestamps,
}, (t) => ({
  activeIdx: index('idx_api_keys_active').on(t.userId).where(sql`deleted_at IS NULL`),
}));

export const posts = pgTable('posts', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').references(() => socialMediaAccountProfiles.id).notNull(),
  platform: text('platform').notNull(),
  content: text('content'),
  imageUrl: text('image_url'),
  videoUrl: text('video_url'),
  postUrl: text('post_url').notNull(),
  originalPostUrl: text('original_post_url'),
  // Platform-native post id and real permalink type ('p', 'reel', 'reels', ...), captured once at
  // scrape-time from postUrl/originalPostUrl (insert only, no backfill -- AD-16 Rule 2). Powers Story
  // 3.7g's event slug construction and Story 3.7h's DB-free oEmbed lookup. Null when unparseable.
  platformPostId: text('platform_post_id'),
  platformPostType: text('platform_post_type'),
  isExtracted: boolean('is_extracted').default(false).notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
  scraperActorRunId: uuid('scraper_actor_run_id').references(() => scraperActorRuns.id),
  locationName: text('location_name'),
  ownerDisplayName: text('owner_display_name'),
  ownerUsername: text('owner_username'),
  durableImageUrl: text('durable_image_url'),
  imageUrlExpiresAt: timestamp('image_url_expires_at', { withTimezone: true }),
  // Story 3.6n / AD-28 -- face-blurred, consent-INDEPENDENT durable thumbnail. Populated for
  // opted-in and non-opted-in accounts alike (unlike durableImageUrl above, which stays
  // opted-in-only, unblurred, full-resolution and is completely unchanged by this column).
  // No index: nothing queries this column directly, only ever read via the events->posts join
  // Story 3.6n2 adds.
  durableThumbnailUrl: text('durable_thumbnail_url'),
  // Hashtags from the scraper adapter (Instagram/Apify today); powers #-prefixed hashtag search (added 2026-08-28)
  hashtags: text('hashtags').array(),
  // Image URLs of every slide in a carousel/Sidecar post (excluding the cover in image_url).
  // Nullable jsonb array, populated at persistence time (insert only, no backfill). Extraction-time
  // input for Story 3.6l's multi-image AI request -- never displayed in any UI. No index: nothing
  // queries by this column.
  additionalImageUrls: jsonb('additional_image_urls').$type<string[]>(),
  // Story 3.6r / AD-30 Rule 1 — post-level facts product UI reads, populated by Story 3.6s's
  // multi-event extraction payload (groupingReason/extractedEventCount). groupingRationale is
  // deliberately never persisted (AD-30 Rule 5).
  groupingReason: postGroupingReasonEnum('grouping_reason'),
  // AI-extracted short post headline/title (esp. roundup posts); heads the event-detail
  // Related Events group. Null when none extracted. Insert/update at extraction only, no backfill.
  title: text('title'),
  extractedEventCount: integer('extracted_event_count'),
  // Story 3.6z — atomic, TTL-bounded claim marking "an enqueuePostForProcessing attempt is
  // currently in flight for this post." Null means unclaimed. Set to now() on a successful
  // claim and cleared back to null only on a send-time failure (never on a downstream Gemini
  // failure, which deliberately holds the claim until it expires -- see enqueue-post-for-processing.ts
  // and claim-ttl.ts for the full design). No default, no backfill -- every existing row is
  // correctly null/unclaimed. No index: every read/write is scoped by posts.id (primary key).
  queuedForExtractionAt: timestamp('queued_for_extraction_at', { withTimezone: true }),
  // PRD 3.10 (2026-10-16) -- set by the AI processor when it begins a post, so the manual extract
  // screen can tell QUEUED (claim made, processing not started) from EXTRACTING (processing started
  // at or after the latest claim). Observational only: nothing gates on it, and a re-enqueue makes the
  // new queued_for_extraction_at newer than it, which reads as QUEUED again. No index, no backfill.
  extractionStartedAt: timestamp('extraction_started_at', { withTimezone: true }),
  // AD-52 Rule 4 -- the post-level attempt ledger. A failed extraction job writes all four in one update that
  // also releases the claim (queued_for_extraction_at = null); a successful extraction clears them. `attempts`
  // counts failed jobs, not in-call retries. `failure_reason` is the retry situation of the last failure and
  // drives the derived ATTEMPT_FAILED status. `next_attempt_at` set = a retry is due then; null with a reason =
  // given up. `first_failure_at` anchors the 24 hour retry window. No backfill: every existing row is clean.
  extractionAttempts: integer('extraction_attempts').default(0).notNull(),
  extractionFailureReason: text('extraction_failure_reason'),
  extractionNextAttemptAt: timestamp('extraction_next_attempt_at', { withTimezone: true }),
  extractionFirstFailureAt: timestamp('extraction_first_failure_at', { withTimezone: true }),
  // AD-47 Rule 1 -- the persisted cursor of a stepped extraction (an `ExtractionCursor` from @festgrid/domain/posts,
  // validated on read, never trusted); null when no chain is in flight. It holds image links, so it is never exposed
  // through GraphQL, and never a caption (AD-40). A non-null cursor is a claim of any age (AD-47 Rule 5a). Written
  // only through lib/posts/extraction-cursor-store.ts, with a raw `::text::jsonb` cast: the driver would otherwise
  // store a JSON string (the double-encoding seen on older jsonb columns).
  extractionCursor: jsonb('extraction_cursor'),
  // AD-50 Rule 1 -- true means "will not be finished": a chain ended with slides unread (the bound, the kill switch,
  // spent attempts, a changed slide count, a truncated leaf). A pending cursor means "still being finished".
  extractionPartial: boolean('extraction_partial').default(false).notNull(),
  ...timestamps,
}, (t) => ({
  accountIdIdx: index('account_id_idx').on(t.accountId),
  publishedAtIdx: index('published_at_idx').on(t.publishedAt),
  postUrlUnq: unique().on(t.postUrl),
  scraperActorRunIdIdx: index('idx_posts_scraper_actor_run_id').on(t.scraperActorRunId),
  // AD-52 Rule 5 -- the resume pass reads only posts with a retry due; the partial index keeps that read tiny.
  extractionNextAttemptIdx: index('idx_posts_extraction_next_attempt_at')
    .on(t.extractionNextAttemptAt)
    .where(sql`extraction_next_attempt_at IS NOT NULL`),
  // GIN, not the default btree: hashtag search is array-containment (&&) on an exact value, not
  // equality. The installed drizzle-kit (0.21.4) doesn't serialize `.using()` into its
  // snapshot/generated SQL (same class of gap as AD-8 rule 3's WHERE-clause drop) -- the actual
  // migration hand-adds `USING gin`; this builder call only documents intent for drizzle-orm's
  // own runtime/type-checking, it does not by itself produce the GIN index.
  hashtagsIdx: index('post_hashtags_idx').on(t.hashtags).using(sql`gin`),
  // Story 3.6x / AD-30 Rule 11 -- partial unique index enforcing that (platform, platformPostType,
  // platformPostId) identifies at most one post. NULLs are distinct in Postgres, so the
  // overwhelming majority of pre-AD-16 historical rows (never backfilled) never collide. Same
  // drizzle-kit (0.21.4) WHERE-clause-drop gap as AD-8 rule 3/hashtagsIdx's GIN gap above -- this
  // builder call only documents intent for drizzle-orm's own runtime/type-checking; the actual
  // partial-unique-index SQL is hand-added to the generated migration file.
  platformPostIdentityIdx: uniqueIndex('posts_platform_post_identity_idx')
    .on(t.platform, t.platformPostType, t.platformPostId)
    .where(sql`platform_post_id IS NOT NULL AND platform_post_type IS NOT NULL`),
}));

export const scraperActorRuns = pgTable('scraper_actor_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  vendor: scraperRunVendorEnum('vendor').notNull(),
  triggerMode: scraperRunTriggerModeEnum('trigger_mode').notNull(),
  profileId: uuid('profile_id').references(() => socialMediaAccountProfiles.id, { onDelete: 'cascade' }).notNull(),
  runId: text('run_id').notNull(),
  status: scraperRunStatusEnum('status').default('PENDING').notNull(),
  rawInput: jsonb('raw_input').notNull(),
  rawOutput: jsonb('raw_output'),
  itemCount: integer('item_count'),
  // What the vendor itself reported for a finished Bright Data snapshot (its free progress report), kept apart
  // from item_count (what reached us): records delivered, error records, and the error-code counts
  // (`{"dead_page":1}`). Null when the report was not read. The success rate is records / (records + errors).
  recordsReported: integer('records_reported'),
  errorsReported: integer('errors_reported'),
  errorCodes: jsonb('error_codes').$type<Record<string, number>>(),
  // Posts this run delivered that did not exist before (item_count minus re-deliveries of known posts).
  // Null when the run was not processed by an async result handler. A run that delivered posts but no new
  // one is an "empty" run for the scrape backoff.
  newPosts: integer('new_posts'),
  // Post ids the request excluded (Bright Data `posts_to_not_include`); null when it excluded none or the run is not Bright Data.
  excludedPostCount: integer('excluded_post_count'),
  errorMessage: text('error_message'),
  pendingJobId: uuid('pending_job_id'),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  vendorRunIdUnq: unique().on(t.vendor, t.runId),
  profileIdIdx: index('idx_scraper_actor_runs_profile_id').on(t.profileId),
  vendorStatusIdx: index('idx_scraper_actor_runs_vendor_status').on(t.vendor, t.status),
  createdAtIdx: index('idx_scraper_actor_runs_created_at').on(t.createdAt),
}));

// One row per adapter the profile scraper chain considered for one profile fetch (2026-10-31). A profile lookup
// happens before any profile row exists and leaves no scraper_actor_runs row, so a failed or slow lookup used to
// leave no trace: nothing could say how often Apify's profile lookup times out (the claim "30%" could only be
// estimated from classification review rows). `handle` is the public platform handle asked for, never a user id.
export const profileLookupAttempts = pgTable('profile_lookup_attempts', {
  id: uuid('id').defaultRandom().primaryKey(),
  purpose: profileLookupPurposeEnum('purpose').notNull(),
  handle: text('handle').notNull(),
  vendor: scraperRunVendorEnum('vendor').notNull(),
  outcome: profileLookupOutcomeEnum('outcome').notNull(),
  // The time this adapter was allowed (what was left of the caller's budget when it started).
  budgetMs: integer('budget_ms').notNull(),
  // Null for SKIPPED: the adapter was never started.
  durationMs: integer('duration_ms'),
  errorMessage: text('error_message'),
  ...timestamps,
}, (t) => ({
  createdAtIdx: index('idx_profile_lookup_attempts_created_at').on(t.createdAt),
  vendorOutcomeIdx: index('idx_profile_lookup_attempts_vendor_outcome').on(t.vendor, t.outcome),
}));

export const postAccountAssociations = pgTable('post_account_associations', {
  id: uuid('id').defaultRandom().primaryKey(),
  postId: uuid('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
  accountId: uuid('account_id').references(() => socialMediaAccountProfiles.id).notNull(),
  role: postAccountRoleEnum('role').notNull(),
  scraperActorRunId: uuid('scraper_actor_run_id').references(() => scraperActorRuns.id),
  ...timestamps,
}, (t) => ({
  postAccountRoleUnq: unique().on(t.postId, t.accountId, t.role),
  // Partial unique indexes -- drizzle-kit 0.21.4 drops the WHERE predicate from generated
  // migration SQL (same gap as schedules.oneMainPerEventIdx / AD-8 rule 3). These builder
  // calls document intent only; the migration hand-adds the real DDL.
  onePublisherPerPostIdx: uniqueIndex('idx_post_account_associations_one_publisher_per_post')
    .on(t.postId)
    .where(sql`role IN ('PUBLISHER', 'PUBLISHER_UNKNOWN')`),
  // The one-SCRAPING_SOURCE-per-post partial unique index was dropped (migration 0105, owner decision 2026-11-26,
  // AD-25 Rule 2): every account whose scrape returned a post is linked to it. Only the publisher index remains.
  accountIdPostIdIdx: index('idx_post_account_associations_account_id_post_id').on(t.accountId, t.postId),
}));

export const events = pgTable('events', {
  id: uuid('id').defaultRandom().primaryKey(),
  // $defaultFn(generateSlug) (legacy hex) is now exercised only as the no-resolvable-platform-
  // post fallback (AD-16 Rule 4) -- the primary, platform-derivable slug (e.g. `ig_p_FakePost07`)
  // is built explicitly by buildEventInsertValues() (Story 3.7g) from the source post's
  // platformPostId/platformPostType before insert, in which case Drizzle never calls this
  // $defaultFn at all. Unchanged: still the only slug generator for events with no resolvable
  // source post, and existing hex-slugged events are never backfilled (AC3).
  slug: text('slug').$defaultFn(generateSlug).unique().notNull(),
  eventName: text('event_name').notNull(),
  // Drizzle doesn't perfectly support enum arrays, so this is a text array. The source of truth for the values is
  // `EventType` in @festgrid/shared-types, NOT `eventTypeEnum` (unused, see its comment; Story 11.27).
  types: text('types').array(),
  // Expect values from EventCategory (@festgrid/shared-types) -- never backed by a pgEnum;
  // the event_category Postgres type was retired as unused (Story 0.53, AD-44 Rule 6/8).
  categories: text('categories').array(),
  // High-level summary of location (e.g. "Chicago, IL"). Specific coordinates are in schedules[n].locationDetails
  location: text('location').notNull(),
  // Place names for searching `location` (most specific first), from the extraction; null when it gave none. Slice 1 of the
  // location-keywords feature only stores them; the geocoder and the map link read them in slice 2.
  locationKeywords: text('location_keywords').array(),
  // Organizer name, NOT a reference to users.id
  organizerName: text('organizer_name'),
  contactInfo: text('contact_info'),
  hasPrivateContact: boolean('has_private_contact').default(false).notNull(),
  description: text('description'),
  confidenceScore: doublePrecision('confidence_score'),
  // Story 0.37 — additional links mentioned in the source post (ticketing/RSVP/merch/
  // linktree/etc.), array of objects so it mirrors the locationDetails/proposedData typed-
  // jsonb-array precedent below, not contactInfo's plain text() column.
  links: jsonb('links').$type<EventLink[]>(),
  // Story 11.3 (AD-59, AD-60) -- all nullable, no default: NULL = the post did not say / not composed yet.
  // prizes/promos/inclusions: NULL and {} mean the same to the highlight composer (11.7).
  // Story 11.4 (migration 0110): typed items {kind, value, ...} as jsonb (was text[]). TRAP: like `links`, a value written through Drizzle is
  // stored as a jsonb STRING holding the array, so raw SQL must unwrap with `#>> '{}'` first and readers accept both (`readPrizeFacts`).
  prizes: jsonb('prizes').$type<PrizeFact[]>(),
  promos: jsonb('promos').$type<PromoFact[]>(),
  inclusions: text('inclusions').array(),
  // NULL = the post did not say; false would claim the entry is known to be paid.
  isFree: boolean('is_free'),
  // Composed highlight line: text, no length limit, no CHECK (AD-59). highlightRulesVersion NULL = none composed.
  highlight: text('highlight'),
  highlightRulesVersion: integer('highlight_rules_version'),
  // Matching inputs only, never displayed and never exposed through GraphQL (AD-60, ratchet 11.18z).
  // activityType is plain text, not a pgEnum: the closed list lives in the domain package (11.8/11.10).
  coreEventName: text('core_event_name'),
  activityType: text('activity_type'),
  // Story 13.1 / AD-63 Rule 5: the group an event belongs to (at most one). Written ONLY by the group writer
  // (`apps/backend/src/lib/event-groups/event-group-writer.ts`, pinned by a ratchet). `series_key` and `group_detection_state` are matching
  // inputs: never displayed, never exposed through GraphQL (AD-63 Rule 8). `group_detection_state` is `EVALUATED | DETACHED`, plain text.
  groupId: uuid('group_id').references((): AnyPgColumn => eventGroups.id, { onDelete: 'set null' }),
  seriesKey: text('series_key'),
  groupDetectionState: text('group_detection_state'),
  // Event tiers (AD-60 Rule 3, PRD 4.23): jsonb array of `EventTier`, written when an event has two or more (renamed from `price_tiers` by
  // migration 0110). TRAP: like `links`, a value written through Drizzle is stored as a jsonb STRING holding the array, so raw SQL must
  // unwrap with `#>> '{}'` first (`readStoredEventTiers` accepts both). `lowConfidence` is a key inside each tier object, not a column.
  eventTiers: jsonb('event_tiers').$type<EventTier[]>(),
  // Matching inputs from the post-extraction call (AD-60, Story 11.4), never displayed and never exposed through GraphQL. Text with a CHECK
  // on the closed list (shared-types REGISTRATION_AUDIENCES / PARTICIPATION_MODES) added by hand in 0110, not Postgres enums; NULL = unknown.
  registrationAudience: text('registration_audience'),
  participationMode: text('participation_mode'),
  sourceSocialMediaAccountId: text('source_social_media_account_id'),
  // Story 3.6r / AD-30 — events.postId is kept as the PRIMARY-post pointer; it is no longer
  // 1:1 with posts (its unique() below is dropped in favor of postIdExtractionOrdinalUnq).
  // The canonical many-to-many link lives in eventPosts.
  postId: uuid('post_id').references(() => posts.id, { onDelete: 'set null' }),
  // This event's index within its PRIMARY post's extraction (existing rows backfill to 0).
  // Nullable so a null postId can carry a null ordinal (enforced together by the hand-written
  // CHECK in the migration SQL -- see migrations/0065_*.sql).
  extractionOrdinal: smallint('extraction_ordinal'),
  detailLevel: eventDetailLevelEnum('detail_level').default('full').notNull(),
  // Self-referencing FK -- requires the lazy, return-type-annotated callback form because a
  // plain `references(() => events.id, ...)` would try to reference this very table object
  // while it is still being constructed (TDZ/circular-reference issue, not a style choice).
  mergedIntoEventId: uuid('merged_into_event_id').references((): AnyPgColumn => events.id, { onDelete: 'set null' }),
  // AD-30 Rule 10 -- the single notification marker; set by one notify helper and nowhere else.
  notifiedAt: timestamp('notified_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }), // Soft delete support
  ...timestamps,
}, (t) => ({
  nameIdx: index('event_name_idx').on(t.eventName).where(sql`deleted_at IS NULL`),
  typesIdx: index('event_types_idx').on(t.types).where(sql`deleted_at IS NULL`),
  categoriesIdx: index('event_categories_idx').on(t.categories).where(sql`deleted_at IS NULL`),
  locationIdx: index('event_location_idx').on(t.location).where(sql`deleted_at IS NULL`),
  // AC6/Task 10 decides whether this stays once the new composite unique index below exists --
  // left in place until the EXPLAIN evidence says otherwise.
  postIdIdx: index('event_post_id_idx').on(t.postId).where(sql`deleted_at IS NULL`),
  // Story 3.6r / AD-30 Rule 1 -- replaces the old 1:1 postIdUnq. Full (non-partial, no
  // `.where()`), unconditional on deletedAt (a soft-deleted event is not recreated by
  // re-extraction) -- backs ingestion idempotency on (postId, extractionOrdinal).
  postIdExtractionOrdinalUnq: unique().on(t.postId, t.extractionOrdinal),
}));

// Story 13.1 / AD-63 Rule 5 -- an event group: a link between different events, never a merge. Members are `events.group_id`; the ACTIVITY
// anchor (`anchor_event_id`) is NOT a member. `anchor_event_id` is ON DELETE SET NULL, which closes a foreign-key cycle with
// `events.group_id` that `getTablesInDeleteOrder` skips by name. `source` is plain text (closed list `EVENT_GROUP_SOURCES` in
// `packages/domain`, so Story 13.3 can add `SPLIT` without a migration). Nothing is ever deleted by a moderator: a dissolve sets `status`.
// Row level security is enabled by the migration (server-only table, no policy). The partial queue index is written by hand in the
// migration (drizzle-kit drops the WHERE).
export const eventGroups = pgTable('event_groups', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  kind: eventGroupKindEnum('kind').notNull(),
  anchorEventId: uuid('anchor_event_id').references((): AnyPgColumn => events.id, { onDelete: 'set null' }),
  windowStartDate: date('window_start_date'),
  windowEndDate: date('window_end_date'),
  confidence: doublePrecision('confidence').notNull(),
  source: text('source').notNull(),
  status: eventGroupStatusEnum('status').default('ACTIVE').notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id),
  ...timestamps,
}, (t) => ({
  anchorEventIdIdx: index('idx_event_groups_anchor_event_id').on(t.anchorEventId),
}));

// Story 3.6r / AD-30 Rule 1 -- the many-to-many event<->post link table. events.postId stays
// the PRIMARY-post pointer (see events table above); this table is the full link set, read by
// the (not-yet-wired) account-feed union matching (AD-31 Rule 4) and Query.relatedEventIds
// (AD-30 Rule 11), never by the Query.events/eventBySlug hot path (AD-30 Rule 4). This is this
// file's first composite primary key -- no prior table has one to copy from.
export const eventPosts = pgTable('event_posts', {
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  postId: uuid('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
  // Nullable -- a manually-created link (future feature, not built by this story) may carry a
  // null ordinal; Postgres treats NULLs as distinct in the unique index below, so manual links
  // never collide with each other or with an extraction-derived ordinal.
  extractionOrdinal: smallint('extraction_ordinal'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.eventId, t.postId] }),
  postIdEventIdIdx: index('idx_event_posts_post_id_event_id').on(t.postId, t.eventId),
  postIdOrdinalUnq: unique().on(t.postId, t.extractionOrdinal),
}));

// Story 3.6r / AD-30 Rule 1 -- old slugs, so a primary-post change (Story 3.6v) can redirect
// visitors from a stale slug to the event's current one. No index on eventId yet -- AD-30 Rule
// 1 only specifies `slug unique, event_id FK cascade`; a lookup index is added when the actual
// redirect/alias-write path (Story 3.6v) needs one (matching idx_favorites_event_id's
// add-the-index-when-the-query-needs-it precedent).
export const eventSlugAliases = pgTable('event_slug_aliases', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  ...timestamps,
}, (t) => ({
  // Story 3.6v -- the lookup index this table's own prior doc comment deferred to "when the
  // actual redirect/alias-write path needs one." Needed by the re-slug-on-promotion path to
  // check "does this event already have alias rows" (the AD-16 Rule 10 R-O-R reclaim case).
  eventIdIdx: index('idx_event_slug_aliases_event_id').on(t.eventId),
}));

// Story 12.1 / AD-55 Rule 1 -- how a person can register for an event, apart from the schedules (own retention, own reads). 12.1 writes
// only `type = 'LINK'` rows; `phone_e164` exists for Story 12.8 and is never written before it. NO price column (Epic 11 / Story 12.7 own
// prices) and NO `deleted_at`: the only deletion is a hard delete (AD-8 amendment), by the FK cascade when the event is permanently
// deleted. "url or phone present" is enforced in code (a CHECK would be hand-written SQL). Row level security is enabled by the migration
// (server-only table, no policy). Postgres treats NULL urls as distinct, so the unique index constrains link rows only; phone uniqueness
// is Story 12.8's.
export const registrationOptions = pgTable('registration_options', {
  id: uuid('id').defaultRandom().primaryKey(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  type: registrationOptionTypeEnum('type').notNull(),
  label: text('label'),
  url: text('url'),
  phoneE164: text('phone_e164'),
  source: registrationOptionSourceEnum('source').notNull(),
  lowConfidence: boolean('low_confidence').default(false).notNull(),
  ...timestamps,
}, (t) => ({
  eventIdIdx: index('idx_registration_options_event_id').on(t.eventId),
  eventTypeUrlUnq: uniqueIndex('registration_options_event_type_url_unq').on(t.eventId, t.type, t.url),
  // Story 12.8: the same number is never stored twice for one event and type. NULLs are distinct, so `LINK` rows (phone_e164 NULL) are
  // unaffected; no partial index (drizzle-kit drops the WHERE).
  eventTypePhoneUnq: uniqueIndex('registration_options_event_type_phone_unq').on(t.eventId, t.type, t.phoneE164),
}));

// Story 12.4 / AD-57 Rule 1 -- the host blocklist and the per-link kill switch of `/go/`, one soft-delete table (AD-8, no exception).
// Exactly one of `host` (kind HOST: a normalized host, a block covers its subdomains) and `target_id` (kind LINK: a public id) is set per
// row; that rule is enforced in code, because a CHECK would be hand-written SQL. Postgres treats NULLs as distinct, so a single unique
// index over (kind, host, target_id) would accept duplicates: there is one unique index per column pair instead, and each constrains only
// its own kind. No partial index (drizzle-kit drops the WHERE). `created_by_user_id` is set by the server from the moderator, never an
// argument. Row level security is enabled by the migration (server-only table, no policy). `mergeEvents` never writes this table.
export const outboundLinkBlocks = pgTable('outbound_link_blocks', {
  id: uuid('id').defaultRandom().primaryKey(),
  kind: outboundLinkBlockKindEnum('kind').notNull(),
  host: text('host'),
  targetId: text('target_id'),
  reason: text('reason').notNull(),
  createdByUserId: uuid('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  kindHostUnq: uniqueIndex('outbound_link_blocks_kind_host_unq').on(t.kind, t.host),
  kindTargetUnq: uniqueIndex('outbound_link_blocks_kind_target_unq').on(t.kind, t.targetId),
}));

// Story 3.6w -- the suggestion's own review lifecycle. Closed vocabulary, declared once per the
// correctionStatusEnum/reportStatusEnum convention.
// `expired` (IDEA-107): closed by the system because an event of the pair is deleted or merged, or
// both are over. It records no judgement -- unlike `rejected` it does not say "not a duplicate".
export const suggestedEventMatchStatusEnum = pgEnum('suggested_event_match_status', ['pending', 'accepted', 'rejected', 'expired']);
// Who made a dedup decision: a human (the moderator UI, or a script an operator runs) or the AI reviewer
// skill (AD-30 Rule 9's AI path, `_bmad-output/specs/ai-dedup-review/DESIGN.md`). Only the shared
// resolve/merge functions write it, and a GraphQL client can never set it.
export const resolutionSourceEnum = pgEnum('resolution_source', ['moderator', 'ai_skill']);

// Story 3.6v / AD-30 Rule 7 -- mid-confidence match suggestions queued for moderator review
// (Story 3.6w's own scope to read/approve/reject). One row per (eventId, candidateEventId) pair,
// matching the eventPosts/postAccountAssociations link-table precedent -- not folded into an
// existing table, since a "mid"-confidence event is a real, fully-formed event row in its own
// right, and this row is metadata about a relationship between two existing events.
export const eventMatchCandidates = pgTable('event_match_candidates', {
  id: uuid('id').defaultRandom().primaryKey(),
  // The newly-inserted, mid-confidence event.
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  // The existing event it may duplicate.
  candidateEventId: uuid('candidate_event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  score: doublePrecision('score').notNull(),
  // The post that produced the match, for moderator context (Story 3.6w).
  postId: uuid('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
  // Story 3.6w -- mirrors the reports/defaultLocationChangeRequests resolved-row precedent
  // exactly (same three-column shape, same semantics).
  status: suggestedEventMatchStatusEnum('status').default('pending').notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedByModeratorId: uuid('resolved_by_moderator_id').references(() => users.id),
  // NULL while pending or expired (no one resolved it); set whenever a person or the AI reviewer accepts or rejects.
  resolvedVia: resolutionSourceEnum('resolved_via'),
  // Why it was resolved (spec-dedup-decision-clues). `resolution_clues` holds codes of the closed list in
  // `packages/domain/src/events/dedup-decision-clues.ts`, as plain text so a new clue needs no migration; NULL when none
  // were recorded (older rows, or the resolver chose none). `resolution_note` is the moderator's free text (at most
  // 200 characters), written only by the in-app resolution and NEVER printed to a log, issue, report or Actions output.
  // Both are cleared with `resolved_via` when an undone merge returns the pair to pending.
  resolutionClues: text('resolution_clues').array(),
  resolutionNote: text('resolution_note'),
  ...timestamps,
}, (t) => ({
  // AC8 -- idempotent re-run (SQS redelivery) never duplicates a suggestion row.
  eventCandidateUnq: unique().on(t.eventId, t.candidateEventId),
  // Story 3.6w's future moderator-facing read path lists suggestions by candidate/target event.
  candidateEventIdIdx: index('idx_event_match_candidates_candidate_event_id').on(t.candidateEventId),
  // Story 3.6w (AC5) -- the moderator list's own read pattern always filters `status = 'pending'`.
  // A plain btree is sufficient at this table's expected low row volume -- no partial-index
  // precedent to match here, since eventMatchCandidates has no deletedAt column to scope against.
  statusIdx: index('idx_event_match_candidates_status').on(t.status),
}));

// Story 3.6w / AD-30 Rule 9 -- the merge journal: every repointed/deduplicated row id a merge
// touches, plus enough of each side's prior state to reverse it (AC2/AC7's undo window). `
// suggestionId` is nullable -- null for a future direct/manual merge (AC10/IDEA-061), always set
// for this story's own suggested-match-driven path. No `relations()` helper, matching the
// eventPosts/eventMatchCandidates link/journal-table precedent.
export const eventMerges = pgTable('event_merges', {
  id: uuid('id').defaultRandom().primaryKey(),
  winnerEventId: uuid('winner_event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  loserEventId: uuid('loser_event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  suggestionId: uuid('suggestion_id').references(() => eventMatchCandidates.id, { onDelete: 'set null' }),
  performedByModeratorId: uuid('performed_by_moderator_id').references(() => users.id).notNull(),
  performedVia: resolutionSourceEnum('performed_via').default('moderator').notNull(),
  loserPriorSlug: text('loser_prior_slug').notNull(),
  winnerNotifiedAtChanged: boolean('winner_notified_at_changed').default(false).notNull(),
  winnerPriorNotifiedAt: timestamp('winner_prior_notified_at', { withTimezone: true }),
  loserPriorNotifiedAt: timestamp('loser_prior_notified_at', { withTimezone: true }),
  repointedFavoriteIds: jsonb('repointed_favorite_ids').$type<string[]>().default([]).notNull(),
  dedupedFavoriteIds: jsonb('deduped_favorite_ids').$type<string[]>().default([]).notNull(),
  repointedCalendarAdditionIds: jsonb('repointed_calendar_addition_ids')
    .$type<Array<{ id: string; previousScheduleId: string }>>().default([]).notNull(),
  dedupedCalendarAdditionIds: jsonb('deduped_calendar_addition_ids').$type<string[]>().default([]).notNull(),
  repointedReportIds: jsonb('repointed_report_ids').$type<string[]>().default([]).notNull(),
  repointedEventPostIds: jsonb('repointed_event_post_ids').$type<string[]>().default([]).notNull(),
  repointedAliasIds: jsonb('repointed_alias_ids').$type<string[]>().default([]).notNull(),
  // Story 12.1 -- ids only, never a URL, label or number (a phone option is personal data). Undo moves them back and tolerates a row that no longer exists.
  repointedRegistrationOptionIds: jsonb('repointed_registration_option_ids').$type<string[]>().default([]).notNull(),
  // Story 11.35 -- ids only: the schedule rows the merge copied onto the winner (step 3). Undo deletes the ones still `month` and referenced by nothing; a journal row from before this column has [] and leaves its copies, as before.
  copiedScheduleIds: jsonb('copied_schedule_ids').$type<string[]>().default([]).notNull(),
  // Story 13.1 / AD-63 Rule 9 -- the loser's group, ids only and NO foreign key (like the other journal columns): `mergeEvents` clears the loser's
  // `group_id` and undo puts it back only while that group is still ACTIVE.
  loserPriorGroupId: uuid('loser_prior_group_id'),
  ...timestamps,
  undoneAt: timestamp('undone_at', { withTimezone: true }),
});

// BUG-059 / spec-profile-identity-unification -- audit trail for merging a "twin" profile (a second
// social_media_account_profiles row for the same platform account) into its survivor. Mirrors the
// event_merges precedent: the full twin row and every id repointed per table are kept so a merge can
// be reversed by a script. survivor_id has no cascade (the survivor outlives the merge); the twin row
// itself is deleted and lives on only as twin_snapshot.
export const accountProfileMerges = pgTable('account_profile_merges', {
  id: uuid('id').defaultRandom().primaryKey(),
  survivorId: uuid('survivor_id').references(() => socialMediaAccountProfiles.id).notNull(),
  twinAccountId: text('twin_account_id').notNull(),
  twinSnapshot: jsonb('twin_snapshot').$type<Record<string, unknown>>().notNull(),
  performedBy: text('performed_by').notNull(),
  evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull(),
  repointed: jsonb('repointed').$type<Record<string, unknown>>().notNull(),
  ...timestamps,
  undoneAt: timestamp('undone_at', { withTimezone: true }),
}, (t) => ({
  survivorIdx: index('idx_account_profile_merges_survivor').on(t.survivorId),
}));

// BUG-081 -- audit record for scripts/repair-rewritten-profile-usernames.ts: one row per repaired profile,
// holding the name fields as they were (`before`), as written (`after`) and the evidence the choice rested on.
// Written in the same transaction as the repair, so a repair either leaves a row or never happened. The
// profile row outlives the repair (no cascade), and `before` is enough to put the old values back by hand.
export const accountProfileRepairs = pgTable('account_profile_repairs', {
  id: uuid('id').defaultRandom().primaryKey(),
  profileId: uuid('profile_id').references(() => socialMediaAccountProfiles.id).notNull(),
  repairKind: text('repair_kind').notNull(),
  before: jsonb('before').$type<Record<string, unknown>>().notNull(),
  after: jsonb('after').$type<Record<string, unknown>>().notNull(),
  evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull(),
  performedBy: text('performed_by').notNull(),
  ...timestamps,
}, (t) => ({
  profileIdx: index('idx_account_profile_repairs_profile').on(t.profileId),
}));

// Story 3.6p / AD-29 Rule 3 -- records why actualFaceDetectionCount is null (Story 3.6n/3.6o's
// eventual backfill), so a null is never misread as "detection ran and found zero faces."
export const extractionAuditFaceDetectionSkippedReasonEnum = pgEnum('extraction_audit_face_detection_skipped_reason', [
  'no_face_reported',
  'event_relevance_gate',
]);

// Story 3.21 / AD-29 Rule 7 -- which image shape the AI actually received for this attempt.
// Existing rows (inserted before this column existed) default to 'original_mode_off', an
// accurate description of what those rows' extraction attempts actually saw (the pre-AI blur
// feature did not exist yet).
export const extractionAuditAiImageInputEnum = pgEnum('extraction_audit_ai_image_input', AI_IMAGE_INPUT_VALUES);

// Story 3.6p / AD-29 -- one row per Gemini extraction attempt (process-ai-job.ts), holding
// every self-reported extraction-quality signal plus ground truth where available. Write-once
// from process-ai-job.ts (this story); actualFaceDetectionCount/faceDetectionSkippedReason are
// the only columns ever backfilled later, from the SAME Lambda invocation/extraction attempt
// that inserted the row (never a second attempt) -- Story 3.6n backfills 'no_face_reported'
// and the real count, Story 3.6o backfills 'event_relevance_gate' (ownership split confirmed
// with the user 2026-10-03; this story never writes either column itself, only returns the
// row's id -- see Task 2). Never joined into any client-facing resolver (AD-29 Rule 5) -- enforced by
// extraction-audit-logs-no-hotpath-import.test.ts. One row per ATTEMPT, not per event
// (AD-29 Rule 6's shape decision, confirmed with the user at this story's creation) --
// eventsCompleteness holds the per-event data Story 3.6s moved off the payload root.
export const extractionAuditLogs = pgTable('extraction_audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  postId: uuid('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
  geminiModel: text('gemini_model').notNull(),
  isEvent: boolean('is_event').notNull(),
  // Post-level self-reported face-signal pre-filter (Story 3.6m, AD-28 Rule 1). Null when
  // absent from the Gemini response -- never coerced to false.
  hasFaceImage: boolean('has_face_image'),
  faceImageCount: integer('face_image_count'),
  // Ground truth for the face pre-filter, backfilled by Story 3.6n/3.6o -- NOT written by
  // this story. Null means "not backfilled yet," disambiguated from "ran, found zero" by the
  // skip-reason column (AD-29 Rule 3).
  actualFaceDetectionCount: integer('actual_face_detection_count'),
  faceDetectionSkippedReason: extractionAuditFaceDetectionSkippedReasonEnum('face_detection_skipped_reason'),
  // Story 3.21 / AD-29 Rule 7 -- which image shape the AI actually saw for this attempt. Known
  // at insert time (unlike actualFaceDetectionCount/faceDetectionSkippedReason above, which are
  // genuine async backfills) -- always written by writeExtractionAuditLog, never backfilled.
  aiImageInput: extractionAuditAiImageInputEnum('ai_image_input').notNull().default('original_mode_off'),
  // Post-level grouping self-report (Story 3.6s, AD-30 Rule 5). minEventCount is the model's
  // own best-effort count; actualEventCount is the post-truncation count of events actually
  // kept (events.length after Story 3.6s's cap) -- known synchronously within this same
  // extraction attempt, unlike the face-detection pair above which is a genuine async backfill.
  minEventCount: integer('min_event_count'),
  actualEventCount: integer('actual_event_count').notNull(),
  groupingReason: postGroupingReasonEnum('grouping_reason'),
  // Per-event completeness (Story 3.6l's minScheduleCount/expectedScheduleNames, plus
  // confidenceScore -- all three moved off the payload root onto GeminiEventPayload by Story
  // 3.6s). AD-29 Rule 6 explicitly leaves this shape to this story; chosen shape is one jsonb
  // array entry per extracted event (AskUserQuestion, this story's creation), empty for a
  // non-event or zero-event attempt.
  eventsCompleteness: jsonb('events_completeness').$type<ExtractionAuditEventCompleteness[]>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  postIdIdx: index('idx_extraction_audit_logs_post_id').on(t.postId),
}));

export const schedules = pgTable('schedules', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').$defaultFn(generateSlug).unique().notNull(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  isMainSchedule: boolean('is_main_schedule').default(true).notNull(),
  // Split into date and time to support incomplete extracted data from posters (where time might be missing)
  eventStartDate: date('event_start_date').notNull(),
  eventEndDate: date('event_end_date'),
  eventStartTime: time('event_start_time'),
  eventEndTime: time('event_end_time'),
  title: text('title'),
  performers: text('performers').array(),
  location: text('location'),
  // Place names for searching `location` (most specific first); null when the extraction gave none.
  locationKeywords: text('location_keywords').array(),
  // Kept as text to support free-form extracted data from posters (e.g., "$10-$20" or "Free before 9 PM")
  ticketPrice: text('ticket_price'),
  locationDetails: jsonb('location_details').$type<LocationDetails>(),
  // How `locationDetails` was found: kw1/kw2 (keywords ladder step), fb1/fb2 (text ladder), none, skipped; null = never attempted.
  locationResolution: text('location_resolution').$type<LocationResolution>(),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  timezone: text('timezone'),
  timezoneStatus: scheduleTimezoneStatusEnum('timezone_status'),
  // Story 1.3k / AD-19 / BUG-026 (PRD §4.4) — the weekdays a recurring schedule actually occurs
  // on within its [eventStartDate, eventEndDate] span. Nullable; absent/null means "every day in
  // the span applies" (legacy-compatible default, no backfill needed). Free-form text array
  // matching the `events.types`/`events.categories` convention ("expect values from the
  // DayOfWeek enum", not a strict Postgres enum type) rather than a DB-level enum constraint.
  applicableDaysOfWeek: text('applicable_days_of_week').array(),
  // Story 11.3 / AD-58 Rules 1 and 4. text + CHECK on the closed list (migration 0106), not a Postgres enum. Written by 11.4 (stage,
  // stage_source) only while `STAGE_WRITES_ENABLED` is on (it ships off, so a new row keeps the defaults) and by 11.13 (is_display).
  stage: text('stage').$type<ScheduleStage>().default('event').notNull(),
  stageSource: text('stage_source').$type<ScheduleStageSource>().default('default').notNull(),
  isDisplay: boolean('is_display').default(true).notNull(),
  // Story 11.33 / AD-58 planned amendment 1. text + CHECK on the closed list (migration 0112), like `stage`. A `month` row runs from the
  // first to the last day of one month, both times null; only the extraction of Story 11.34 writes it, every other writer leaves `day`.
  // The three generated display columns and their indexes do not read this column.
  datePrecision: text('date_precision').$type<DatePrecision>().default('day').notNull(),
  // The next three are GENERATED ALWAYS ... STORED by the hand-edited migration 0106 (AD-58 Rule 3); drizzle-orm 0.30.10 has no
  // generated-column builder, so they are declared here as plain columns (owner decision, Option A) so they can be read like any
  // other `schedules` column (the AD-17 field map takes PgColumn). They are NEVER written: Postgres refuses any value, even NULL
  // (a source-scan ratchet fails a write path that names them). Do NOT "fix" the SQL from this declaration, and do not
  // `drizzle-kit generate` over it expecting the generation to be kept. Expressions (real column names):
  //   display_start_date = CASE WHEN is_display THEN (CASE WHEN stage = 'registration' THEN COALESCE(event_end_date, event_start_date) ELSE event_start_date END) END
  //   display_end_date   = CASE WHEN is_display AND stage <> 'registration' THEN event_end_date END
  //   display_is_dummy   = is_display AND stage NOT IN ('event', 'other')
  // A later migration that changes event_start_date, event_end_date, stage or is_display must DROP the three display columns and
  // schedule_display_date_idx first and re-create them in the same migration (Postgres refuses to alter a column they read).
  displayStartDate: date('display_start_date'),
  displayEndDate: date('display_end_date'),
  displayIsDummy: boolean('display_is_dummy'),
  ...timestamps,
}, (t) => ({
  // schedule_display_date_idx (migration 0106, hand-written, not declared here): ON schedules
  // (event_id, COALESCE(display_end_date, display_start_date), display_start_date) WHERE is_display -- an expression index plus
  // WHERE, which drizzle-kit 0.21.4 cannot express (same gap as eventDateIdx below).
  performersIdx: index('schedule_performers_idx').on(t.performers),
  locationIdx: index('schedule_location_idx').on(t.location),
  coordinatesIdx: index('schedule_coordinates_idx').on(t.latitude, t.longitude),
  // Story 2.7 — next-upcoming display/sort selection reads (resolvers.ts's Query.events
  // ORDER BY subquery). The column list below is a builder-level approximation only:
  // drizzle-kit 0.21.4's index() builder cannot express an expression index (same class of
  // gap as post_hashtags_idx's GIN/`.where()` hand-edits above). The index as actually
  // created in the database (migration 0055_fix_schedule_event_date_idx.sql) is
  // ("event_id", (COALESCE("event_end_date", "event_start_date")), "event_start_date",
  // "event_start_time") — confirmed via EXPLAIN ANALYZE at ~30k-event volume to push the
  // query's COALESCE filter into an Index Cond (not a post-scan Filter), cutting execution
  // time ~40% vs. the plain (event_id, event_start_date, event_end_date) shape this builder
  // call alone would generate. Do not `drizzle-kit generate` over this — it will not detect
  // or preserve the expression index.
  eventDateIdx: index('schedule_event_date_idx').on(t.eventId, t.eventStartDate, t.eventEndDate),
  // Story 0.36 AC3 — enforces at most one isMainSchedule=true row per event. Builder-level
  // approximation only: drizzle-kit 0.21.4's index() builder drops the WHERE predicate from
  // generated migration SQL (same class of gap as eventDateIdx/idx_favorites_active above).
  // The index as actually created in the database (migration NNNN_*.sql) is a partial unique
  // index — CREATE UNIQUE INDEX idx_schedules_one_main_per_event ON schedules (event_id)
  // WHERE is_main_schedule = true — see that migration file for the real DB-enforced shape.
  oneMainPerEventIdx: uniqueIndex('idx_schedules_one_main_per_event').on(t.eventId).where(sql`is_main_schedule = true`),
}));

export const favorites = pgTable('favorites', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  unq: unique().on(t.userId, t.eventId),
  activeIdx: index('idx_favorites_active').on(t.userId).where(sql`deleted_at IS NULL`),
  // Story 1.3j (AC5, BUG-034) — eventId-leading partial index so Story 1.3j's per-row
  // correlated subqueries (`favoriteCount`, and `isFavorited`/`isAddedToCalendar` EXISTS when
  // driven via the items select) scan only the matching soft-live rows instead of the whole
  // table once per output row. Builder-level approximation only: drizzle-kit 0.21.4 drops the
  // WHERE predicate from generated migration SQL (same class of gap as `idx_favorites_active`
  // and migration 0057), so the index as actually created in the DB is hand-edited in
  // migration 0060_*.sql to append `WHERE deleted_at IS NULL`.
  eventIdIdx: index('idx_favorites_event_id').on(t.eventId).where(sql`deleted_at IS NULL`),
}));

// Story 15.2 (AD-64, AD-66 rule 7, AD-67, AD-68): the Personalized Discovery tables. Server-only (RLS on, no policy, migration 0114) and
// no `deleted_at` on any of them: derived or log-like data, deleted for real (AD-68 rule 6, outside AD-8). The CHECK constraints and the
// one-anonymous-row partial unique index are hand-written in migration 0114 (drizzle-kit drops them); they are not repeated here.

/** AD-64: the stored discovery lists of one user, or of everyone who is not signed in (the one row whose `user_id` is null). */
export const discoveryBuckets = pgTable('discovery_buckets', {
  id: uuid('id').defaultRandom().primaryKey(),
  // Null = the anonymous (shared) bucket. A unique constraint lets any number of null rows in, so migration 0119 adds the partial unique
  // index `discovery_buckets_one_shared_per_area_idx` (one row per `area_key` where user_id IS NULL). The one-shared-row index of 0114
  // stays until a later release drops it (the previous API's ON CONFLICT needs it), so today there is at most one shared row in all.
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).unique(),
  // CHECK on each of the three lists, in the migration: at most 2,000 ids in a shared row, 600 in a user's row.
  anytimeIds: uuid('anytime_ids').array().notNull().default(sql`'{}'::uuid[]`),
  todayIds: uuid('today_ids').array().notNull().default(sql`'{}'::uuid[]`),
  next7Ids: uuid('next7_ids').array().notNull().default(sql`'{}'::uuid[]`),
  // The day the lists were built for (Asia/Jakarta for the anonymous row, the viewer's day for a user).
  forDay: date('for_day', { mode: 'string' }).notNull(),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull(),
  // AD-67 rule 3: only the daily run writes it.
  dailyRunAt: timestamp('daily_run_at', { withTimezone: true }),
  // CHECK (built_by IN ('DAILY','ON_DEMAND','INLINE')): DISCOVERY_BUCKET_BUILT_BY in @festgrid/shared-types.
  builtBy: text('built_by').$type<DiscoveryBucketBuiltBy>().notNull(),
  algoVersion: integer('algo_version').notNull(),
  // The area a shared row is for; only 'all' today (multi-city, IDEA-261230-ig4). Migration 0119 adds the one-shared-row-per-area index.
  areaKey: text('area_key').notNull().default('all'),
  // Shared row only: the ids of its lists' candidates that start within 3 days of `for_day`, worked out by the build.
  soonIds: uuid('soon_ids').array().notNull().default(sql`'{}'::uuid[]`),
  // New ids beyond free room each list (anytime, today, next 7 days) has taken on `for_day`, over all builds of that day.
  dayAdded: integer('day_added').array().notNull().default(sql`'{0,0,0}'::integer[]`),
  ...timestamps,
});

/** AD-66 rules 6 and 7, AD-67: one row per user: open days, reset marks, the discovered record and the rebuild counters. */
export const userDiscoveryState = pgTable('user_discovery_state', {
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).primaryKey(),
  // The days (not the count) the user opened Discovery; CHECK (cardinality(open_days) <= 7).
  openDays: date('open_days', { mode: 'string' }).array().notNull().default(sql`'{}'::date[]`),
  lastOpenedAt: timestamp('last_opened_at', { withTimezone: true }),
  resetAt: timestamp('reset_at', { withTimezone: true }),
  inputsChangedAt: timestamp('inputs_changed_at', { withTimezone: true }),
  // AD-66 rule 7: the newest 2,000 ids, one set for all three lists; CHECK (cardinality(discovered_ids) <= 2000).
  discoveredIds: uuid('discovered_ids').array().notNull().default(sql`'{}'::uuid[]`),
  // Rebuild counters (AD-67). The meaning of each day column is fixed by the story that writes it.
  lastOnDemandBuildAt: timestamp('last_on_demand_build_at', { withTimezone: true }),
  onDemandDay: date('on_demand_day', { mode: 'string' }),
  onDemandCount: integer('on_demand_count').default(0).notNull(),
  dailyRunFailureDay: date('daily_run_failure_day', { mode: 'string' }),
  dailyRunFailureCount: integer('daily_run_failure_count').default(0).notNull(),
  ...timestamps,
});

/** AD-68: the events a user viewed (owner-only, kept 90 days by the daily sweep, or not at all when `keep_view_history` is off). */
export const eventViews = pgTable('event_views', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  lastViewedAt: timestamp('last_viewed_at', { withTimezone: true }).defaultNow().notNull(),
  // CHECK (read_level BETWEEN 0 AND 2), in the migration.
  readLevel: smallint('read_level').default(0).notNull(),
  ...timestamps,
}, (t) => ({
  unq: unique('event_views_user_id_event_id_unique').on(t.userId, t.eventId),
  // The History page order (Story 15.3). Builder-level approximation: the DESC ordering is hand-written in migration 0114.
  historyIdx: index('idx_event_views_user_history').on(t.userId, t.lastViewedAt, t.eventId),
  // The 90-day delete of the daily sweep never scans the table.
  lastViewedIdx: index('idx_event_views_last_viewed_at').on(t.lastViewedAt),
  // The cascade of a permanent event delete finds its rows without scanning the log (as idx_favorites_event_id, BUG-034).
  eventIdIdx: index('idx_event_views_event_id').on(t.eventId),
}));

/** AD-68: the events a user marked "Not interested" (owner-only; inserted or deleted, never updated). */
export const eventNotInterested = pgTable('event_not_interested', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  unq: unique('event_not_interested_user_id_event_id_unique').on(t.userId, t.eventId),
  // The "3 marks in 7 days" rule of AD-64 rule 8 reads it at build time.
  userCreatedIdx: index('idx_event_not_interested_user_created').on(t.userId, t.createdAt),
  // The cascade of a permanent event delete finds its rows without a scan.
  eventIdIdx: index('idx_event_not_interested_event_id').on(t.eventId),
}));

// Story 16.1 (Epic 16 Scout, AD-73 rule 6, AD-74 rule 4; scout-shared-contracts.md 3.1 and 3.2): the Scout filter table and the
// "coming soon" interest table. Server-only (RLS on, no policy, migration 0115). The CHECK constraints, the two partial indexes of
// `scout_filters` and row level security are hand-written in migration 0115; drizzle-kit 0.21 drops them. The CHECKs and row level
// security are not repeated here; the two partial indexes are declared below as builder-level approximations (their `WHERE` is in 0115).

/** AD-73 rule 6: one saved Scout filter (five parts, one column group each; no JSON). Soft delete (AD-8), hard delete 30 days later (Story 16.6). */
export const scoutFilters = pgTable('scout_filters', {
  id: uuid('id').defaultRandom().primaryKey(),
  // Never returned by an API.
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  // The user's highest position + 1, deleted rows counted, set under the user lock by Story 16.6. CHECK (position >= 1); no unique key.
  position: integer('position').notNull(),
  // [] = not filled. No CHECK: the GraphQL enums guard the values (as in `events`).
  types: text('types').array().$type<EventType[]>().notNull().default(sql`'{}'::text[]`),
  categories: text('categories').array().$type<EventCategory[]>().notNull().default(sql`'{}'::text[]`),
  // CHECK (keyword is null or 1 to 100 characters).
  keyword: text('keyword'),
  // Null = Anytime. CHECK against SCOUT_TIME_WINDOWS.
  timeWindow: text('time_window').$type<ScoutTimeWindow>(),
  // Null = everywhere. `scout_filters_location_check` fixes which of the next columns each kind fills (SCOUT_LOCATION_KINDS);
  // CURRENT_POSITION stores a radius and nothing else (a place picked by hand is stored, never the device position).
  locationKind: text('location_kind').$type<ScoutLocationKind>(),
  // The row of a deleted saved location is removed: the filter stays, with its kind and a null id.
  savedLocationId: uuid('saved_location_id').references(() => userLocations.id, { onDelete: 'set null' }),
  placeLabel: text('place_label'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  // Metres, 1,000 to 50,000 (CHECK).
  radiusMeters: integer('radius_meters'),
  // Keeps its value while the filter is deleted, so an undo restores the bell.
  notificationRequested: boolean('notification_requested').default(false).notNull(),
  // Soft delete. Partial indexes `idx_scout_filters_active` and `idx_scout_filters_deleted` are hand-written in migration 0115.
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  // The writer sets `updatedAt` itself (no `$onUpdate` anywhere in this schema).
  ...timestamps,
}, (t) => ({
  // Builder-level approximations: the `WHERE` of each is hand-written in migration 0115.
  activeIdx: index('idx_scout_filters_active').on(t.userId, t.position).where(sql`deleted_at IS NULL`),
  deletedIdx: index('idx_scout_filters_deleted').on(t.deletedAt).where(sql`deleted_at IS NOT NULL`),
}));

/** AD-74 rule 4: a user's interest in a "coming soon" feature. Hard delete, no `updated_at`, no `deleted_at`. */
export const featureInterests = pgTable('feature_interests', {
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  // CHECK (length 1 to 64) only: the closed list of ids is code (COMING_SOON_FEATURES), so a new feature needs no migration.
  featureId: text('feature_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.featureId] }),
}));

// Story 16.3 (Epic 16 Scout, AD-71; scout-shared-contracts.md 3.3): the change counter of the event catalogue. One row per writing
// transaction that changed what the event list shows, folded into the base row (xact_id 0) by the 5-minute sweep. The application only
// runs `sum(n)` and the fold in SQL (lib/events/catalogue-version.ts); it never reads `xact_id` (a bigint would lose precision past 2^53).
// Hand-written in migration 0116 (drizzle-kit 0.21 drops them): ENABLE ROW LEVEL SECURITY with no policy (server-only), the base row
// (0, 0), the function public.record_event_catalogue_change() (SECURITY DEFINER, empty search_path) with its REVOKE, and the five
// triggers on events, schedules and posts. The column lists of the three UPDATE triggers are CATALOGUE_CHANGE_COLUMNS in code.
export const eventCatalogueChanges = pgTable('event_catalogue_changes', {
  // 0 is the base row; every other row is a transaction id (pg_current_xact_id, 64 bits).
  xactId: bigint('xact_id', { mode: 'number' }).primaryKey(),
  n: bigint('n', { mode: 'number' }).notNull().default(1),
});

// Story 17.1 (AD-76, AD-68; Epic 17): the consent record. Server-only (RLS on, no policy). The CHECK constraints, the `WHERE` of the unique index
// and row level security are hand-written in the Story 17.1 migration (drizzle-kit 0.21 drops them); the unique index is declared below as a
// builder-level approximation, as `scoutFilters` does. Only `apps/backend/src/lib/consent/consent-store.ts` writes this table.

/**
 * AD-76 rule 3: one row per accepted kind (`TERMS`, `PERSONALIZATION`) and legal version. History is kept: a withdrawal sets `withdrawn_at`, a new
 * acceptance adds a row. No `created_at`/`updated_at` and no soft delete: `accepted_at` and `withdrawn_at` are the record; the table lives as long
 * as the account (both FKs cascade). Never returned by an API (the API answers two booleans).
 */
export const userConsents = pgTable('user_consents', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  // CHECK (kind IN ('TERMS','PERSONALIZATION')), mirrored by CONSENT_KINDS in packages/domain.
  kind: text('kind').$type<ConsentKind>().notNull(),
  // CHECK (legal_version >= 1). The version of the legal documents (CURRENT_LEGAL_VERSION) the user accepted.
  legalVersion: integer('legal_version').notNull(),
  // The writer passes the request time; the default is a safety net.
  acceptedAt: timestamp('accepted_at', { withTimezone: true }).defaultNow().notNull(),
  withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
}, (t) => ({
  // Builder-level approximations: the `WHERE` of the unique index is hand-written in the migration.
  activeUniqueIdx: uniqueIndex('user_consents_user_kind_version_active_idx').on(t.userId, t.kind, t.legalVersion).where(sql`withdrawn_at IS NULL`),
  userIdx: index('idx_user_consents_user_id').on(t.userId),
}));

export const calendarAdditions = pgTable('calendar_additions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  scheduleId: uuid('schedule_id').references(() => schedules.id, { onDelete: 'cascade' }).notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  unq: unique().on(t.userId, t.scheduleId),
  activeIdx: index('idx_calendar_additions_active').on(t.userId, t.scheduleId).where(sql`deleted_at IS NULL`),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  schedules: many(schedules),
  favorites: many(favorites),
  calendarAdditions: many(calendarAdditions),
  post: one(posts, {
    fields: [events.postId],
    references: [posts.id],
  }),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  accountProfile: one(socialMediaAccountProfiles, {
    fields: [posts.accountId],
    references: [socialMediaAccountProfiles.id],
  }),
  events: many(events),
}));

export const schedulesRelations = relations(schedules, ({ one, many }) => ({
  event: one(events, {
    fields: [schedules.eventId],
    references: [events.id],
  }),
  calendarAdditions: many(calendarAdditions),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  userLocations: many(userLocations),
  subscriptions: many(subscriptions),
  apiKeys: many(apiKeys),
  favorites: many(favorites),
  calendarAdditions: many(calendarAdditions),
  userSettings: one(userSettings, { fields: [users.id], references: [userSettings.userId] }),
  fcmTokens: many(fcmTokens),
  aiEventFilters: many(aiEventFilters),
}));

export const favoritesRelations = relations(favorites, ({ one }) => ({
  user: one(users, {
    fields: [favorites.userId],
    references: [users.id],
  }),
  event: one(events, {
    fields: [favorites.eventId],
    references: [events.id],
  }),
}));

export const calendarAdditionsRelations = relations(calendarAdditions, ({ one }) => ({
  user: one(users, {
    fields: [calendarAdditions.userId],
    references: [users.id],
  }),
  event: one(events, {
    fields: [calendarAdditions.eventId],
    references: [events.id],
  }),
  schedule: one(schedules, {
    fields: [calendarAdditions.scheduleId],
    references: [schedules.id],
  }),
}));

export const userLocationsRelations = relations(userLocations, ({ one }) => ({
  user: one(users, {
    fields: [userLocations.userId],
    references: [users.id],
  }),
}));

export const userSettingsRelations = relations(userSettings, ({ one }) => ({
  user: one(users, {
    fields: [userSettings.userId],
    references: [users.id],
  }),
}));

export const socialMediaAccountProfilesRelations = relations(socialMediaAccountProfiles, ({ many }) => ({
  subscriptions: many(subscriptions),
  posts: many(posts),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
  accountProfile: one(socialMediaAccountProfiles, {
    fields: [subscriptions.accountId],
    references: [socialMediaAccountProfiles.id],
  }),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  user: one(users, {
    fields: [apiKeys.userId],
    references: [users.id],
  }),
}));

export const fcmTokens = pgTable('fcm_tokens', {
  token: text('token').primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  ...timestamps,
}, (t) => ({
  userIdIdx: index('idx_fcm_tokens_user_id').on(t.userId),
}));

export const fcmTokensRelations = relations(fcmTokens, ({ one }) => ({
  user: one(users, {
    fields: [fcmTokens.userId],
    references: [users.id],
  }),
}));

export const defaultLocationChangeRequests = pgTable('default_location_change_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').references(() => socialMediaAccountProfiles.id).notNull(),
  changedByUserId: uuid('changed_by_user_id').references(() => users.id),
  previousLocation: jsonb('previous_location').$type<LocationDetails>(),
  newLocation: jsonb('new_location').$type<LocationDetails>().notNull(),
  status: defaultLocationChangeStatusEnum('status').default('PENDING_REVIEW').notNull(),
  changeSource: defaultLocationChangeSourceEnum('change_source').default('USER').notNull(),
  // Populated only when changeSource is AI_INFERENCE; gates AWAITING_APPROVAL vs immediate apply (added 2026-08-28)
  confidenceScore: doublePrecision('confidence_score'),
  reviewedByModeratorId: uuid('reviewed_by_moderator_id').references(() => users.id),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  accountStatusIdx: index('idx_default_location_change_requests_account_status').on(t.accountId, t.status),
}));

export const defaultLocationChangeRequestsRelations = relations(defaultLocationChangeRequests, ({ one }) => ({
  accountProfile: one(socialMediaAccountProfiles, {
    fields: [defaultLocationChangeRequests.accountId],
    references: [socialMediaAccountProfiles.id],
  }),
  changedByUser: one(users, {
    fields: [defaultLocationChangeRequests.changedByUserId],
    references: [users.id],
  }),
  reviewedByModerator: one(users, {
    fields: [defaultLocationChangeRequests.reviewedByModeratorId],
    references: [users.id],
  }),
}));

export const accountTypeClassificationReviews = pgTable('account_type_classification_reviews', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').references(() => socialMediaAccountProfiles.id).notNull(),
  proposedAccountType: accountTypeEnum('proposed_account_type'), // null if classification failed before producing any answer
  confidenceScore: doublePrecision('confidence_score'),
  failureReason: text('failure_reason'), // populated only when AWAITING_APPROVAL is due to a hard failure, not low confidence
  resolvedAccountType: accountTypeEnum('resolved_account_type'), // set by moderator
  reviewedByModeratorId: uuid('reviewed_by_moderator_id').references(() => users.id),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  accountIdx: index('idx_account_type_classification_reviews_account').on(t.accountId),
}));

export const accountTypeClassificationReviewsRelations = relations(accountTypeClassificationReviews, ({ one }) => ({
  accountProfile: one(socialMediaAccountProfiles, {
    fields: [accountTypeClassificationReviews.accountId],
    references: [socialMediaAccountProfiles.id],
  }),
  reviewedByModerator: one(users, {
    fields: [accountTypeClassificationReviews.reviewedByModeratorId],
    references: [users.id],
  }),
}));

export const corrections = pgTable('corrections', {
  id: uuid('id').defaultRandom().primaryKey(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  submittedByUserId: uuid('submitted_by_user_id').references(() => users.id).notNull(),
  proposedData: jsonb('proposed_data').$type<ProposedEventCorrection>().notNull(),
  source: correctionSourceEnum('source').notNull(),
  status: correctionStatusEnum('status').default('pending').notNull(),
  // Added 2026-09-07 (Story 3.6k): audit-trail-only record of the submitter's
  // declaration checkbox ("I confirm I have parent/guardian permission if this
  // includes a minor"). Does NOT by itself unlock performer-name display or
  // change the keyword-match outcome -- FestDaily cannot verify the submitter
  // is actually the parent. Sibling-audit-column precedent: reports.moderatorIgnored.
  guardianPermissionConfirmed: boolean('guardian_permission_confirmed').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (t) => ({
  eventIdIdx: index('idx_corrections_event_id').on(t.eventId),
}));

export const correctionsRelations = relations(corrections, ({ one }) => ({
  event: one(events, {
    fields: [corrections.eventId],
    references: [events.id],
  }),
  submittedByUser: one(users, {
    fields: [corrections.submittedByUserId],
    references: [users.id],
  }),
}));

export const reports = pgTable('reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  reporterUserId: uuid('reporter_user_id').references(() => users.id).notNull(),
  reason: reportReasonEnum('reason').notNull(),
  details: text('details'),
  status: reportStatusEnum('status').default('pending').notNull(),
  moderatorIgnored: boolean('moderator_ignored').default(false).notNull(),
  resolvedByModeratorId: uuid('resolved_by_moderator_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (t) => ({
  reportsEventIdx: index('idx_reports_event_id').on(t.eventId),
  reportsEventReasonIdx: index('idx_reports_event_reason').on(t.eventId, t.reason),
}));

export const reportsRelations = relations(reports, ({ one }) => ({
  event: one(events, {
    fields: [reports.eventId],
    references: [events.id],
  }),
  reporterUser: one(users, {
    fields: [reports.reporterUserId],
    references: [users.id],
  }),
  resolvedByModerator: one(users, {
    fields: [reports.resolvedByModeratorId],
    references: [users.id],
  }),
}));

export const accountVotes = pgTable('account_votes', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  accountId: uuid('account_id').references(() => socialMediaAccountProfiles.id).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  userAccountUniqueIdx: uniqueIndex('idx_account_votes_user_account').on(t.userId, t.accountId),
  activeUserVotesIdx: index('idx_account_votes_active_user').on(t.userId).where(sql`deleted_at IS NULL`),
  activeAccountVotesIdx: index('idx_account_votes_active_account').on(t.accountId).where(sql`deleted_at IS NULL`),
}));

export const accountVotesRelations = relations(accountVotes, ({ one }) => ({
  user: one(users, {
    fields: [accountVotes.userId],
    references: [users.id],
  }),
  accountProfile: one(socialMediaAccountProfiles, {
    fields: [accountVotes.accountId],
    references: [socialMediaAccountProfiles.id],
  }),
}));

export const widgetDisplayModeEnum = pgEnum('widget_display_mode', ['CARD', 'CALENDAR']);
export const widgetThemeEnum = pgEnum('widget_theme', ['DARK', 'LIGHT']);

export const widgets = pgTable('widgets', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id').references(() => users.id).notNull(),
  filters: jsonb('filters').notNull(),
  displayMode: widgetDisplayModeEnum('display_mode').default('CARD').notNull(),
  theme: widgetThemeEnum('theme').default('LIGHT').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  activeIdx: index('idx_widgets_active').on(t.ownerUserId).where(sql`deleted_at IS NULL`),
}));

export const widgetsRelations = relations(widgets, ({ one }) => ({
  owner: one(users, {
    fields: [widgets.ownerUserId],
    references: [users.id],
  }),
}));

export const embedDomains = pgTable('embed_domains', {
  id: uuid('id').defaultRandom().primaryKey(),
  widgetId: uuid('widget_id').references(() => widgets.id).notNull(),
  pattern: text('pattern').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  activeIdx: index('idx_embed_domains_active').on(t.widgetId).where(sql`deleted_at IS NULL`),
  patternUnqIdx: uniqueIndex('idx_embed_domains_pattern_widget').on(t.widgetId, t.pattern),
}));

export const embedDomainsRelations = relations(embedDomains, ({ one }) => ({
  widget: one(widgets, {
    fields: [embedDomains.widgetId],
    references: [widgets.id],
  }),
}));

export const unprocessedScraperPayloads = pgTable('unprocessed_scraper_payloads', {
  id: uuid('id').defaultRandom().primaryKey(),
  rawPayload: customJsonb<unknown>('raw_payload').notNull(),
  validationError: customJsonb<unknown>('validation_error').notNull(),
  context: customJsonb<unknown>('context').notNull(),
  scraperActorRunId: uuid('scraper_actor_run_id').references(() => scraperActorRuns.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  idxCreatedDesc: index('idx_unprocessed_payloads_created_desc')
    .on(t.createdAt)
    .desc()
    .where(sql`deleted_at IS NULL`),
  idxSourceGin: index('idx_unprocessed_payloads_source')
    .on(t.context)
    .where(sql`deleted_at IS NULL`),
  idxCleanup: index('idx_unprocessed_payloads_cleanup')
    .on(t.createdAt)
    .where(sql`deleted_at IS NULL`),
  scraperActorRunIdIdx: index('idx_unprocessed_payloads_scraper_actor_run_id').on(t.scraperActorRunId),
}));

export const parserVersionRegistry = pgTable('parser_version_registry', {
  id: uuid('id').defaultRandom().primaryKey(),
  version: text('version').notNull().unique(),
  description: text('description'),
  sourceFile: text('source_file'),
  // Nullable: this table has historically only ever been populated by the dev/test
  // seed script (never in production), so an unknown/legacy row without a source is
  // possible -- see migration 0046 for the real production data this backfills.
  source: parserVersionSourceEnum('source'),
  deployedAt: timestamp('deployed_at', { withTimezone: true }).defaultNow().notNull(),
  isActive: boolean('is_active').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  idxVersion: uniqueIndex('idx_parser_versions_version').on(t.version),
  idxActive: index('idx_parser_versions_active').on(t.isActive, t.version),
}));

export const aiEventFilters = pgTable('ai_event_filters', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id').references(() => users.id).notNull(),
  prompt: text('prompt').notNull(),
  resolvedFilter: jsonb('resolved_filter').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  activeIdx: index('idx_ai_event_filters_active').on(t.ownerUserId).where(sql`deleted_at IS NULL`),
}));

export const aiEventFiltersRelations = relations(aiEventFilters, ({ one }) => ({
  owner: one(users, {
    fields: [aiEventFilters.ownerUserId],
    references: [users.id],
  }),
}));

// Story 4.2b -- one row per manual ("AI-Assisted Correction") extraction request. Created by the
// API Lambda after its synchronous pre-checks, claimed + completed by the AI Lambda, polled by the
// requesting user via `Query.extractionJob`. No `posts`/`events` rows are ever written for it.
export const manualExtractionJobs = pgTable('manual_extraction_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  sourceUrl: text('source_url').notNull(),
  requestPayload: jsonb('request_payload').$type<ManualExtractionRequestPayload>().notNull(),
  status: manualExtractionJobStatusEnum('status').default('PENDING').notNull(),
  resultData: jsonb('result_data'),
  // Stored as text (not a PG enum) so a new GraphQL ExtractionErrorCode never needs a migration.
  errorCode: text('error_code'),
  errorMessage: text('error_message'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  userCreatedAtIdx: index('idx_manual_extraction_jobs_user_created_at').on(t.requestedByUserId, t.createdAt),
  statusCreatedAtIdx: index('idx_manual_extraction_jobs_status_created_at').on(t.status, t.createdAt),
}));

// Story 0.i2a (AD-32 Rule 2) -- a per-credential lease row for the guarded vendor-call wrapper
// (apps/backend/src/lib/vendor-gateway/guarded-call.ts). Deliberately minimal: no id/uuid, no
// timestamps(), no soft delete -- this is a lease row, not a domain entity. A Postgres advisory
// lock is NOT used here (unsafe under this project's mandated Supabase transaction-mode pooler,
// see incident 2026-08-27 / docs/infrastructure/3-database.md) -- this table + an atomic
// INSERT ... ON CONFLICT DO UPDATE ... WHERE locked_until < now() is the safe substitute.
export const vendorCallLocks = pgTable('vendor_call_locks', {
  lockKey: text('lock_key').primaryKey(),
  lockedUntil: timestamp('locked_until', { withTimezone: true }).notNull(),
});

// Story 9.8 -- per-user request-volume guard for resolvePromptToEventFilter, distinct from and
// additive to vendorCallLocks' per-key lock/timeout/backoff mechanism above (AC4). One row per
// user (userId is itself the primary key, mirroring vendorCallLocks' lockKey-as-primary-key
// shape) -- there is exactly one active window per user at a time, so this table has no
// independent identity of its own.
export const promptFilterRateLimits = pgTable('prompt_filter_rate_limits', {
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).primaryKey(),
  requestCount: integer('request_count').default(0).notNull(),
  windowStartAt: timestamp('window_start_at', { withTimezone: true }).defaultNow().notNull(),
  ...timestamps,
});

// One fixed window of alert-email sends per named channel (2026-11-07). `Mutation.reportSystemError` is public (no
// session, so no per-user key) and every call used to email the alert address: this table is what lets it send at
// most N emails per window and log the rest. `key` names the channel, so one channel's flood cannot use up another's
// budget. Server-only, like prompt_filter_rate_limits: RLS on, no policy (migration 0084).
export const alertEmailRateLimits = pgTable('alert_email_rate_limits', {
  key: text('key').primaryKey(),
  sendCount: integer('send_count').default(0).notNull(),
  windowStartAt: timestamp('window_start_at', { withTimezone: true }).defaultNow().notNull(),
  ...timestamps,
});

// ---------------------------------------------------------------------------------------------------------------
// Background vendor jobs (Epic 10, Story 10.1a; PRD 3.18 and 4.21; Architecture Spine AD-53).
//
// ONE job record for every long-running, vendor-backed action. It REFERENCES the four vendor-run tables
// (apify_pending_jobs, brightdata_pending_jobs, scraper_actor_runs, vendor_call_locks) and replaces none of them;
// `manual_extraction_jobs` is untouched (moving it onto this table is Story 10.9's decision, OI-4).
// No `deletedAt`: these are append-only lifecycle records, like scraper_actor_runs and profile_lookup_attempts.
// ---------------------------------------------------------------------------------------------------------------

// PRD 4.21 JobStatus. QUEUED holds no place (waiting for one), RUNNING is the only status that holds a place,
// WAITING holds none (waiting for a later time or for a result from elsewhere), FR117 and FR121.
export const jobStatusEnum = pgEnum('job_status', [
  'QUEUED', 'RUNNING', 'WAITING', 'SUCCEEDED', 'SUCCEEDED_WITH_LIMITS', 'FAILED', 'EXPIRED',
]);

// FR130: a user job is started by a person and has an owner; a system job is started by the platform and has none.
export const jobTriggerEnum = pgEnum('job_trigger', ['USER', 'SYSTEM']);

// PRD 4.21 JobAttempt.outcome.
export const jobAttemptOutcomeEnum = pgEnum('job_attempt_outcome', [
  'SUCCEEDED', 'FAILED', 'EMPTY', 'TIMED_OUT', 'OVER_QUOTA', 'SKIPPED',
]);

export const jobs = pgTable('jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  // `type`, `reason_code` and `phase` are deliberately text, not enums: every adoption story adds a job type and
  // PRD 4.21 says the reason codes are "extended by the story that adds a job type", so a new value never needs a
  // migration (the same reasoning as manual_extraction_jobs.error_code).
  type: text('type').notNull(),
  // Required for a USER job, absent for a SYSTEM job: CHECK jobs_user_job_has_owner (FR130), added in migration
  // 0097 as hand-written SQL because drizzle-kit 0.21 does not emit CHECK constraints (so it is not declared here).
  ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'cascade' }),
  trigger: jobTriggerEnum('trigger').notNull(),
  // Normalized identity of the work (a post URL, a handle, the sorted post ids). The key for reuse (Story 10.3).
  inputKey: text('input_key').notNull(),
  // The type-specific input a handler needs (for example the selected post ids). Never a vendor token or a caption.
  input: jsonb('input'),
  status: jobStatusEnum('status').default('QUEUED').notNull(),
  phase: text('phase'),
  reasonCode: text('reason_code'),
  errorMessage: text('error_message'),
  resultData: jsonb('result_data'),
  // The bound on the WHOLE job (FR117), from its type's `maxDurationMs`; one run of a handler is capped separately.
  deadlineAt: timestamp('deadline_at', { withTimezone: true }).notNull(),
  completedAfterDeadline: boolean('completed_after_deadline').default(false).notNull(),
  // The worker's claim (AD-41 Rule 3 shape): a dedicated timestamp, so a stale claim from a crashed Lambda is
  // distinguishable from a fresh one by TTL, and the sweep has something concrete to clear.
  workerClaimedAt: timestamp('worker_claimed_at', { withTimezone: true }),
  // "This job may run now" (FR121: it holds one of its owner's places from here). Null while a QUEUED job waits for a
  // place; set at admission, by `promoteQueuedJobs`, and at insert for a SYSTEM job and a follower (Story 10.3).
  admittedAt: timestamp('admitted_at', { withTimezone: true }),
  // When a job began waiting for a place; the queue is ordered by it, oldest first, and the sweep expires a job that
  // waited too long (JOB_QUEUE_MAX_WAIT_MINUTES). Set on a QUEUED start and on re-admission of a WAITING job.
  queuedSince: timestamp('queued_since', { withTimezone: true }),
  // FR120 sharing: a follower points at the first user's job (the leader) and takes its outcome when it ends. Set null if
  // the leader row is deleted; the 5-minute sweep then settles the orphaned follower.
  leaderJobId: uuid('leader_job_id').references((): AnyPgColumn => jobs.id, { onDelete: 'set null' }),
  // When a WAITING job's next step is due (a scheduled retry); null when it waits for an event.
  resumeAt: timestamp('resume_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  // Story 10.13: "the owner has been told, or no longer needs telling" (pushed, skipped on purpose, or seen in the app).
  ownerNotifiedAt: timestamp('owner_notified_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  ownerCreatedAtIdx: index('idx_jobs_owner_created_at').on(t.ownerUserId, t.createdAt),
  statusDeadlineIdx: index('idx_jobs_status_deadline').on(t.status, t.deadlineAt),
  leaderIdx: index('idx_jobs_leader').on(t.leaderJobId),
  // Two partial indexes cannot be declared here (drizzle-kit 0.21 drops the WHERE clause), so they live in migration
  // 0100 as hand-written SQL: `uq_jobs_open_input` (one open job per owner, type and input key: the reuse backstop,
  // FR120) and `idx_jobs_queue` (a user's waiting jobs in queue order).
}));

// Story 10.5 (FR119) -- a vendor snapshot that outlived its job's budget, linked to the job so a result that arrives later is still
// collected by the 5-minute job sweep and the job finished "completed after deadline". The claim (PENDING to COLLECTING, one
// conditional UPDATE) makes a duplicate delivery a no-op; COLLECTED is written only after the handler ran and the job was settled,
// and a link stuck COLLECTING (a Lambda killed mid-way) is put back to PENDING by the sweep. Plain words only: no caption, URL or vendor error. RLS on, no policy
// (migration enables it, like jobs and job_attempts).
export const jobVendorSnapshotStatusEnum = pgEnum('job_vendor_snapshot_status', ['PENDING', 'COLLECTING', 'COLLECTED', 'GAVE_UP']);

export const jobVendorSnapshots = pgTable('job_vendor_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'cascade' }).notNull(),
  provider: scraperRunVendorEnum('provider').notNull(),
  snapshotId: text('snapshot_id').notNull().unique(),
  status: jobVendorSnapshotStatusEnum('status').default('PENDING').notNull(),
  // The latest the sweep waits for the snapshot (BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES after it started); past it the link is given up.
  waitUntil: timestamp('wait_until', { withTimezone: true }).notNull(),
  collectedAt: timestamp('collected_at', { withTimezone: true }),
  ...timestamps,
}, (t) => ({
  statusWaitUntilIdx: index('idx_job_vendor_snapshots_status_wait_until').on(t.status, t.waitUntil),
  jobIdIdx: index('idx_job_vendor_snapshots_job_id').on(t.jobId),
}));

// One row per provider a job considered (PRD 4.21 JobAttempt), written by the provider chain (Story 10.2). `provider`
// reuses scraper_run_vendor ('APIFY' | 'BRIGHTDATA'): PRD 4.21 spells the second one 'BRIGHT_DATA', mapped at the
// GraphQL boundary (Story 10.4), never in the database.
export const jobAttempts = pgTable('job_attempts', {
  id: uuid('id').defaultRandom().primaryKey(),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'cascade' }).notNull(),
  provider: scraperRunVendorEnum('provider').notNull(),
  outcome: jobAttemptOutcomeEnum('outcome').notNull(),
  budgetMs: integer('budget_ms').notNull(),
  elapsedMs: integer('elapsed_ms').notNull(),
  reasonCode: text('reason_code'),
  // Set only once the attempt actually dispatched a vendor call that produced a scraper_actor_runs row.
  scraperActorRunId: uuid('scraper_actor_run_id').references(() => scraperActorRuns.id),
  ...timestamps,
}, (t) => ({
  jobIdIdx: index('idx_job_attempts_job_id').on(t.jobId),
}));

