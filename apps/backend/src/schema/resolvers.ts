import { randomUUID } from 'node:crypto';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';
import { readHighlightEntriesForEvents } from '../lib/events/read-highlight-items.js';
import { readCatalogueVersion } from '../lib/events/catalogue-version.js';
import { alias } from 'drizzle-orm/pg-core';
import { Resolvers, type EventFilter, type FilterNode, type UnprocessedPayloadSource } from '../generated/resolvers-types.js';
import { db } from '../db/client.js';
import { events, schedules, posts, users, favorites, calendarAdditions, userLocations, userSettings, fcmTokens, socialMediaAccountProfiles, apiKeys, subscriptions, defaultLocationChangeRequests, corrections, reports, accountVotes, widgets, embedDomains, unprocessedScraperPayloads, parserVersionRegistry, scraperActorRuns, aiEventFilters, accountTypeClassificationReviews, postAccountAssociations, eventPosts, eventSlugAliases, eventMatchCandidates, eventMerges, registrationOptions } from '@festgrid/database';
import { buildOptimizedDrizzleSelect, buildDrizzleWhere, activeOnly, getRequestedFieldNames, buildPastCutoffDateSql, buildEventWithinRetentionCondition } from '@festgrid/graphql-select';
import { requireAuth, requireModerator, type GraphQLContext } from '../lib/auth/context.js';
import { setFeatureInterestRow, listFeatureInterestIds } from '../lib/feature-interests/feature-interest-store.js';
import { assertSettableFeatureId } from '../lib/feature-interests/assert-settable-feature-id.js';
import { ScoutFilterCapReachedError, normalizeScoutFilterParts, validateScoutFilterParts } from '@festgrid/domain/scout';
import { scoutFilterInputToParts, scoutFilterRowToGraphQL } from '../lib/scout/map-scout-filter.js';
import {
  listScoutFilters,
  createScoutFilter as createScoutFilterRow,
  updateScoutFilter as updateScoutFilterRow,
  changeScoutFilterDeletion,
  setScoutFilterNotification as setScoutFilterNotificationRow,
  ScoutFilterNotFoundError,
  ScoutFilterLocationNotFoundError,
  ScoutFilterStateTransitionError,
  ScoutFilterUserGoneError,
} from '../lib/scout/scout-filter-store.js';
import { ScoutNotificationSyncError } from '../lib/scout/sync-notification-interest.js';
import { buildEventAccountMatchCondition } from '../lib/events/event-account-match.js';
import { buildEventFieldMap, buildEventListVisibilityConditions, buildDefaultEventDateOrder, eventListRowProjection, mainSchedulesOnly, flaggedOrNoFlaggedRowSql, pastRowRangeSql } from '../lib/events/event-list-conditions.js';
import { deleteRegistrationPhonesOfEvent, removeLinkOptionsNotListed } from '../lib/events/registration-options.js';
import { eq, ne, count, sql, asc, and, exists, desc, inArray, notInArray, or, lt, gte, lte, isNull, isNotNull, ilike, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { parse as parseTld } from 'tldts';
import { QueryCondition, resolveWithinRadiusConditions, UnknownLocationPreferenceError } from '@festgrid/domain/query';
import { isNotificationOwedAfterWrite } from '../lib/events/event-notification-eligibility.js';
import { notifyNewEvent } from '../lib/events/notify-new-event.js';
import { DATE_PRECISIONS, type DatePrecision } from '@festgrid/shared-types';
import { getScraperAdapter, detectPlatformFromUrl, lookupAccountProfile, buildInstagramPermalink, isScrapableAccountType, computeIsScrapeInProgress } from '@festgrid/domain/scraper';
import { applyPostReextraction, toGraphQLApplySummary } from '../lib/extraction/apply-post-reextraction.js';
import { ACCOUNT_NOT_SCRAPABLE_MESSAGE, SCRAPE_IN_PROGRESS_MESSAGE, isOwnerAccountScrapable } from '../lib/scraper/post-scrape-gate.js';
import { claimPostUrlScrape } from '../lib/scraper/post-url-scrape-lease.js';
import { takeUserBudget } from '../lib/rate-limit/user-budget.js';
import { EXTRACT_FROM_URL_LIMIT, EXTRACT_FROM_URL_OPERATION, SUBMIT_CORRECTION_LIMIT, SUBMIT_CORRECTION_OPERATION } from '../lib/rate-limit/user-action-limits.js';
import { postsAssociatedWithAccount, getPostAccessAccountIds } from '../lib/posts/posts-associated-with-account.js';
import { findProfileByUsername } from '../lib/accounts/find-profile-by-username.js';
import { resolveProfileByUsername } from '../lib/accounts/resolve-profile-by-username.js';
import { postExtractionStatusCondition, withExtractionStatus } from '../lib/posts/post-extraction-status.js';
import { postExtractionProgressByPostId } from '../lib/posts/post-extraction-progress.js';
import { loadAccountActivity, type AccountActivity } from '../lib/accounts/load-account-activity.js';
import type { EventGroupParent, EventParent, SocialMediaAccountProfileParent, SubscriptionParent } from '../lib/graphql-mappers.js';
import { selectApiKey } from '@festgrid/domain/ai-gateway';
import { callGemini, AiGatewayExhaustedError, AiGatewayBusyError } from '../lib/ai-gateway/adapter.js';
import { fetchCandidateKeys } from '../lib/ai-gateway/usage-store.js';
import { checkAndRecordPromptFilterRateLimit } from '../lib/ai-event-filters/prompt-filter-rate-limit-store.js';
import { REPORT_SYSTEM_ERROR_ALERT_KEY, takeAlertEmailBudget } from '../lib/alerts/alert-email-budget-store.js';
import { startManualExtractionJob, getManualExtractionJobStatus } from '../lib/extraction/manual-extraction-job.js';
import { startPostReextractionPreview } from '../lib/extraction/start-post-reextraction-preview.js';
import { assertJobsFilterAllowed, readActiveJobs, readJobById, readMyJobsPage, type JobViewer } from '../lib/job-engine/read-jobs.js';
import { retryJob } from '../lib/job-engine/retry-job.js';
import { acknowledgeJobEnded, countJobsFinishedSinceLastOpened, markJobsOpened } from '../lib/job-engine/job-notice-state.js';
import '../lib/job-engine/register-job-retry-starters.js'; // Story 10.4: the retry starters of the job types the API Lambda can start
import { getReextractPreviewJobStatus } from '../lib/extraction/reextract-preview-job.js';
import { resolveLocationInputMode, validateRadiusMeters, InvalidUserLocationInputError } from '@festgrid/domain/user-locations';
import { validateHidePastEventsAfterDays, InvalidUserSettingsInputError } from '@festgrid/domain/user-settings';
import { isValidIanaTimezone, resolveViewerTimezone, DEFAULT_VIEWER_TIMEZONE } from '@festgrid/domain/users';
import { getOrCreateUserSettings } from '../lib/user-settings/get-or-create-user-settings.js';
import { resolveLocation, getAddressPredictions, resolveAdminRegion } from '../lib/geolocation/adapter.js';
import { resolveInstagramOEmbed } from '../lib/instagram-oembed/adapter.js';
import { GraphQLJSON } from 'graphql-scalars';
import { GraphQLError, type GraphQLResolveInfo } from 'graphql';

// FCM registration tokens are about 160 characters; this cap only stops junk or huge strings becoming primary keys.
const MAX_FCM_TOKEN_LENGTH = 4096;
import { buildEventsQueryCondition, resolveTodayISO, DEFAULT_HIDE_PAST_EVENTS_AFTER_DAYS, validateCorrectionConsistency, ProposedEventCorrection, getCancelledReportWindowCutoff, shouldSoftDeleteFromCancelledReports, DEFAULT_CANCELLED_REPORT_THRESHOLD, DEFAULT_CANCELLED_REPORT_WINDOW_DAYS, resolveServedImageUrl, resolveInstagramEmbedResult, parsePlatformPrefixedEventSlug, sanitizeEventLinks, classifyStage, DedupDecisionClueError, toRegistrationOptionDescriptor, composeWhatsAppMessage, type RegistrationMessageLocale, readStoredEventLinks, toEventLinkPublicId, toSafeRegistrationLabel, getDestinationHost } from '@festgrid/domain/events';
import { resolveOutboundLink } from '../lib/outbound-links/resolve-outbound-link.js';
import { revealRegistrationContact } from '../lib/registration-contact/reveal-registration-contact.js';
import { addOutboundLinkBlock, listOutboundLinkBlocks, setOutboundLinkBlockDeleted, type OutboundLinkBlockRow } from '../lib/outbound-links/outbound-link-blocks.js';
import { deriveEventLinkHash, getLinkIdSecret } from '../lib/outbound-links/event-link-hash.js';
import { transformGeminiResponseToFilterExpression, dropUnsupportedVenueTypes, validateFilterNode, compileFilterNodeToQueryCondition, resolveStoredFilter, flatFilterFromExpression, expressionFromFlatFilter, isFilterGroupNode } from '@festgrid/domain/ai-event-filters';
import type { FilterValidationIssue } from '@festgrid/domain/ai-event-filters';
import type { EventFilterInput } from '@festgrid/domain/events';
import { SUPPORTED_PLATFORMS, SubscriptionCapReachedError, type ScrapablePlatform, type SupportedPlatform } from '@festgrid/domain/subscriptions';
import { ScraperCapacityExceededError, ApifyRequestTimeoutError, isCycleElapsed, matchesChildrensDataKeywordFilter, buildCorrectionClassificationText, resolveScrapeHandle, readStoredEventTiers, computeDisplayFromPrice, type HighlightEntry } from '@festgrid/domain';
import { PostAlreadyExtractedError, PostNotFoundError, PostAlreadyQueuedError, postGroupingReasonToGraphQL, isPostGroupingReason, REEXTRACT_APPLY_WINDOW_MS, type ReextractionPreviewResult } from '@festgrid/domain/posts';
import { subscribeToAccount as subscribeToAccountFn } from '../lib/subscriptions/subscribe-to-account.js';
import { restoreSubscription } from '../lib/subscriptions/restore-subscription.js';
import { verifyAccountProfileForDiscovery } from '../lib/accounts/verify-account-profile-for-discovery.js';
import { triggerScrapeForAccount } from '../lib/scraper/trigger-scrape-for-account.js';
import { decideInitialOrIncrementalNewerThan } from '../lib/scraper/decide-initial-or-incremental-scrape.js';
import { decryptApiKey, encryptApiKey, KmsDecryptionError, KmsEncryptionError } from '../lib/ai-gateway/kms.js';
import { verifyGeminiApiKey } from '../lib/ai-gateway/gemini-client.js';
import { VendorCallTimeoutError } from '../lib/vendor-gateway/guarded-call.js';
import { compileValidator } from '../validation/validate.js';
import { reportSystemErrorSchema } from '../validation/report-system-error.schema.js';
import { proposedEventCorrectionSchema } from '../validation/proposed-event-correction.schema.js';
import { sendTemplatedEmail } from '../lib/email/adapter.js';
import { loadBackendEnv, isDiscoveryPersonalizationOn } from '../env.js';
import {
  readDiscoveryPage, readViewHistoryPage, parseViewHistoryCursor, recordEventView, clearViewHistory, markDiscoveryInputsChanged,
  classifyDiscoveryCall, recordDiscoveryRead, assertViewerInputs, viewerLocation, lookupViewerTimezone, refreshDiscoveryBucket, readDiscoveryInfo, setNotInterested, nextDiscoveryBatch,
  updateSettingsWithPersonalization, resetPersonalization, ConsentRequiredError,
} from '../lib/discovery/index.js';
import { DEFAULT_DISCOVERY_CONFIG } from '@festgrid/domain/discovery';
import { readDiscoverySettings } from '../lib/user-settings/read-discovery-settings.js';
import { acceptConsent, readConsentStatus, LegalVersionMismatchError } from '../lib/consent/accept-consent.js';
import { sendDangerousReportModeratorAlerts } from '../lib/notifications/send-dangerous-report-moderator-alerts.js';
import { enqueuePostForProcessing } from '../lib/posts/enqueue-post-for-processing.js';
import { replayActorRun } from '../lib/scraper/replay-actor-run.js';
import { applyDefaultLocationChange } from '../lib/accounts/apply-default-location-change.js';
import { resolveFilterExpressionAccountIds } from '../lib/ai-event-filters/resolve-filter-expression-account-ids.js';
import { buildFilterExtractionSystemInstruction, buildFilterExtractionResponseSchema } from '../lib/ai-event-filters/build-filter-extraction-request.js';
import {
  EventGroupInvalidInputError,
  EventGroupInvalidStateError,
  EventGroupNotFoundError,
  changeGroupKind,
  detachMember,
  dissolveGroup,
  markGroupReviewed,
  renameGroup,
} from '../lib/event-groups/event-group-writer.js';
import { readEventGroupById, readEventGroupsForReview, type EventGroupReview } from '../lib/event-groups/read-event-groups.js';
import { undoEventMerge as undoEventMergeWrite, EventMergeInvalidStateError, EventMergeNotFoundError, EventMergeAlreadyUndoneError } from '../lib/events/merge-events.js';
import {
  resolveSuggestedMatch,
  SuggestedMatchNotFoundError,
  SuggestedMatchNotPendingError,
  SuggestedMatchInvalidActionError,
} from '../lib/events/resolve-suggested-match.js';

// `post_account_associations.account_id` is a uuid column: comparing it against a non-UUID string
// (e.g. an AI-filter `accountId` the model returned as a handle/name) makes Postgres throw
// "invalid input syntax for type uuid" -> a 500 on every `events` list that carries the filter
// (Favorites, Discovery, ...). Such a value can never equal a real account id, so it is dropped
// before it reaches SQL instead of being cast.
// Story 12.4: the moderator-only shape of a block row (dates as ISO strings).
function toOutboundLinkBlockResponse(row: OutboundLinkBlockRow) {
  return { ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null };
}

// Story 15.4 (AD-65 rule 2): the input limits of `Query.discovery`.
const DISCOVERY_PAGE_LIMIT_MAX = 50;
const DISCOVERY_IDS_MAX = 50;
const DISCOVERY_EXCLUDE_IDS_MAX = 1000;
/** The keys a device sends with its first call: at most this many, each the first 8 hex characters of an event id (FR154). */
const DISCOVERY_SEEN_KEYS_MAX = DEFAULT_DISCOVERY_CONFIG.maxSeenKeys;
const SEEN_KEY_PATTERN = new RegExp(`^[0-9a-f]{${DEFAULT_DISCOVERY_CONFIG.seenKeyLength}}$`, 'i');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Story 12.3 -- the most options one unauthenticated read returns (10 links at most per event, plus phones, a file and a contact).
const REGISTRATION_OPTIONS_READ_LIMIT = 20;

const validateReportSystemError = compileValidator<any>(reportSystemErrorSchema);
const validateProposedEventCorrection = compileValidator<ProposedEventCorrection>(proposedEventCorrectionSchema);

/**
 * Story 9.3 (AC1) -- shared formatter used by every `BAD_USER_INPUT` branch below that rejects an
 * invalid `FilterNodeInput`/`expression` argument, so the message shape is consistent across
 * `Query.events`, `saveAIEventFilter`, `createWidget` and `updateWidget`.
 */
function formatFilterValidationIssues(issues: FilterValidationIssue[]): string {
  return issues.map((i) => `${i.path.join('.')}: ${i.reason}`).join('; ');
}

/**
 * Epic 9 review (P7) -- the legacy flat `resolvedFilter` / `filters` write paths used to store
 * whatever the typed GraphQL input allowed (`radiusMeters: 0`, an unbounded offset, a span with no
 * unit), which `resolveStoredFilter` then had to repair on every read. Reject it up front through
 * the same validator as the expression paths. An empty flat filter ("no filter") stays valid.
 */
function assertValidFlatFilter(filter: unknown): void {
  const expression = expressionFromFlatFilter((filter ?? {}) as EventFilterInput);
  if (isFilterGroupNode(expression) && expression.children.length === 0) {
    return;
  }
  const validation = validateFilterNode(expression);
  if (!validation.valid) {
    throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
      extensions: { code: 'BAD_USER_INPUT' }
    });
  }
}

/**
 * Story 11.33 (AC 7): the post-commit notification of a merge winner that gained its first displayed `day` row. The account is the one
 * of the winner's primary post (`events.post_id`). Best effort: a failure here never fails the moderator's accept.
 */
async function notifyWinnerAfterMerge(winnerEventId: string): Promise<void> {
  try {
    // `gainedFirstDisplayedDayRow: true` is a fact, not a default: the one caller runs this only when `mergeEvents` reported that the winner
    // was month-only before the merge and has a displayed day row after it (`gainedFirstDayRowFromMonth`).
    if (!(await isNotificationOwedAfterWrite(db, winnerEventId, { becameOrganizerAuthored: false, gainedFirstDisplayedDayRow: true }))) return;
    const [winner] = await db
      .select({ id: events.id, slug: events.slug, name: events.eventName, description: events.description, accountId: posts.accountId })
      .from(events)
      .innerJoin(posts, eq(events.postId, posts.id))
      .where(eq(events.id, winnerEventId))
      .limit(1);
    if (!winner) return;
    await notifyNewEvent(db, { id: winner.id, slug: winner.slug, name: winner.name, description: winner.description || '' }, winner.accountId);
  } catch (err) {
    console.error(`[resolveSuggestedEventMatch] Could not notify for event ${winnerEventId}:`, err);
  }
}

/**
 * Story 11.33 (AC 6): a month-only date has no day to put in a calendar, so adding one is refused. `BAD_REQUEST` is the existing code
 * closest to it (adding a code would be a contract change for the web). Called before any `calendar_additions` write.
 */
function assertNoMonthSchedule(rows: ReadonlyArray<{ datePrecision: DatePrecision }>): void {
  if (rows.some((row) => row.datePrecision === 'month')) {
    throw new GraphQLError('A month-only date cannot be added to the calendar.', { extensions: { code: 'BAD_REQUEST' } });
  }
}

/**
 * Story 2.7 — seam for the `Query.events` silent-auth probe. The resolver probes
 * auth via `requireAuth` in a try/catch that swallows only `UNAUTHENTICATED`
 * and re-throws anything else. `requireAuth` today can only ever throw the
 * `UNAUTHENTICATED` shape, so the re-throw branch is unreachable through a real
 * context; this setter lets a regression test inject a non-`UNAUTHENTICATED`
 * error and assert it propagates. Follows the repo's setter-based seam
 * convention (e.g. `setSendSqsMessage`). Defaults to the real `requireAuth`.
 */
// The request's "now". Tests pin it through `context.now` (honored only when NODE_ENV === 'test',
// never exposed as GraphQL input, so a real client cannot influence it) so a time-of-day boundary --
// the TODAY `!ended` rule, the BUG-096 past-event cutoff -- can be asserted deterministically.
function resolveRequestNow(context: GraphQLContext): Date {
  const pinned = (context as GraphQLContext & { now?: Date })?.now;
  return process.env.NODE_ENV === 'test' && pinned instanceof Date ? pinned : new Date();
}

export let eventsAuthProbe = requireAuth;
export function setEventsAuthProbe(fn: typeof requireAuth): void {
  eventsAuthProbe = fn;
}

// Test seam for Part 3's moderator-resolution first-scrape trigger (resolveAccountTypeClassificationReview,
// 2026-10-20) -- lets a test assert "triggered exactly once" / "trigger failure doesn't fail the
// mutation" deterministically without a real Apify/queue round trip. Defaults to the real
// triggerScrapeForAccount; production behavior is unchanged.
export let triggerFirstScrapeAfterModeratorResolutionSeam = triggerScrapeForAccount;
export function setTriggerFirstScrapeAfterModeratorResolutionSeam(fn: typeof triggerScrapeForAccount): void {
  triggerFirstScrapeAfterModeratorResolutionSeam = fn;
}

function formatAjvInstancePath(instancePath: string, missingProperty?: string): string {
  if (!instancePath) {
    return missingProperty || '';
  }
  let path = instancePath.startsWith('/') ? instancePath.slice(1) : instancePath;
  path = path.replace(/\/(\d+)/g, '[$1]');
  path = path.replace(/\//g, '.');
  return path;
}

function formatLocationDetails(details: any): any {
  if (!details) return null;
  return {
    ...details,
    coordinates: {
      lat: details.coordinates.latitude ?? details.coordinates.lat,
      lng: details.coordinates.longitude ?? details.coordinates.lng,
    }
  };
}

function formatApiKey(row: any): any {
  if (!row) return null;
  return {
    ...row,
    maskedKey: '••••' + row.keyLast4,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Story 10.3 (AC7): the typed cap refusal becomes the GraphQL error `SUBSCRIPTION_CAP_REACHED` with the three numbers in
 * `extensions` (the refusal screen and the upgrade call to action are Story 10.3a). Any other error is returned as is.
 */
function toSubscriptionCapGraphQLError(err: unknown): unknown {
  if (err instanceof SubscriptionCapReachedError) {
    return new GraphQLError(err.message, {
      extensions: {
        code: 'SUBSCRIPTION_CAP_REACHED',
        activeCount: err.activeCount,
        reservedCount: err.reservedCount,
        cap: err.cap,
      },
    });
  }
  return err;
}

/**
 * Story 16.6 (contracts 7.1): the Scout filter store's typed refusals become the GraphQL errors of the table. Every message is a fixed
 * sentence (never a part of a filter, a place or an id); numbers and issue codes go in `extensions` only.
 */
function toScoutFilterGraphQLError(err: unknown): unknown {
  if (err instanceof ScoutFilterCapReachedError) {
    return new GraphQLError(err.message, { extensions: { code: 'SCOUT_FILTER_CAP_REACHED', activeCount: err.activeCount, cap: err.cap } });
  }
  if (err instanceof ScoutFilterLocationNotFoundError) {
    return new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND', issues: ['LOCATION_NOT_FOUND'] } });
  }
  if (err instanceof ScoutFilterNotFoundError) {
    return new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
  }
  if (err instanceof ScoutFilterStateTransitionError) {
    return new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
  }
  if (err instanceof ScoutFilterUserGoneError) {
    // The session is valid but the user row is gone (a deleted account): the caller is no longer signed in as anyone.
    return new GraphQLError(err.message, { extensions: { code: 'UNAUTHENTICATED' } });
  }
  if (err instanceof GraphQLError) return err;
  // Any other failure (a driver error: CHECK, FK, a refused character...) carries the failing row in its text. Answer a fixed sentence and
  // log the SQLSTATE code only, never the driver's message, detail or cause (AC 9: no message or log line holds a part of a filter).
  const sqlState = scoutFilterSqlState(err);
  if (err instanceof ScoutNotificationSyncError) console.error('[scoutFilter] bell sync failed: its read returned no boolean row');
  else console.error(`[scoutFilter] database statement failed${sqlState ? ` (SQLSTATE ${sqlState})` : ''}`);
  return new GraphQLError('Scout filter could not be saved', { extensions: { code: 'INTERNAL_SERVER_ERROR' } });
}

/** The five-character SQLSTATE of a driver error (directly or on its `cause`), or `null`; nothing else of the error is read. */
function scoutFilterSqlState(err: unknown): string | null {
  for (const candidate of [err, (err as { cause?: unknown } | null)?.cause]) {
    const code = (candidate as { code?: unknown } | null)?.code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
  }
  return null;
}

/** Postgres refuses U+0000 in a text value (22021) and the shared validator lets it through, so it is refused here before any statement. */
function scoutFilterNulIssues(parts: ReturnType<typeof normalizeScoutFilterParts>): Array<'KEYWORD_INVALID' | 'PLACE_INVALID'> {
  const issues: Array<'KEYWORD_INVALID' | 'PLACE_INVALID'> = [];
  if (parts.keyword !== null && parts.keyword.includes('\u0000')) issues.push('KEYWORD_INVALID');
  const label = parts.location !== null && parts.location.kind === 'PICKED_PLACE' ? parts.location.label : null;
  if (typeof label === 'string' && label.includes('\u0000')) issues.push('PLACE_INVALID');
  return issues;
}

/** Normalizes then validates the five parts of a create or update BEFORE any database statement; `BAD_USER_INPUT` + `issues` when not valid. */
function prepareScoutFilterParts(input: Parameters<typeof scoutFilterInputToParts>[0]) {
  const parts = normalizeScoutFilterParts(scoutFilterInputToParts(input));
  const issues: string[] = [...validateScoutFilterParts(parts)];
  for (const issue of scoutFilterNulIssues(parts)) if (!issues.includes(issue)) issues.push(issue);
  if (issues.length > 0) {
    throw new GraphQLError('Scout filter is not valid', { extensions: { code: 'BAD_USER_INPUT', issues } });
  }
  return parts;
}

function formatSubscription(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    accountId: row.accountId,
    isNewlyAdded: row.isNewlyAdded,
    createdAt: row.createdAt.toISOString(),
  };
}

export function decodeActorRunCursor(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const decoded = parseInt(Buffer.from(cursor, 'base64').toString(), 10);
  if (!Number.isInteger(decoded) || decoded < 0) {
    throw new GraphQLError('Invalid cursor', { extensions: { code: 'BAD_REQUEST' } });
  }
  return decoded;
}

// A cursor names the position AFTER the edge it sits on: `after: <cursor of row i>` resumes at row i + 1,
// because the next page is read with `.offset(<decoded cursor>)`. Encoding the row's own index here (as
// these resolvers used to) made the last row of every page the first row of the next one.
// Every list paged with these cursors must end its ORDER BY in a unique key (the row's `id`): the sort keys
// (`createdAt`, `displayName`) are shared by many rows, and under LIMIT/OFFSET Postgres may break those ties
// differently for each page, so a row can show on two pages or on none. Rows written in one transaction share
// `defaultNow()`. Same rule, and same reason, as `Query.events` (project-context.md, BUG-090).
export function encodeActorRunCursor(positionAfterRow: number): string {
  return Buffer.from(positionAfterRow.toString()).toString('base64');
}

export function endOfUtcDay(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

// Story 1.3j (AC3, AD-17 Rule 2) originated this batching inline inside the `events` list
// resolver only. Story 1.6c (AC1) extracts it into this shared, callable function so
// `event`/`eventBySlug` can reuse the exact same `IN (...)` batched-schedules query/grouping
// shape instead of a separate implementation — this is a regression-neutral refactor: the
// `events` resolver's own output is unchanged by this extraction (see resolvers.test.ts's
// existing `events` schedules assertions, re-run unmodified after this change).
//
// `virtualFields` is optional and caller-supplied so each call site controls exactly which
// computed schedule-level fields (e.g. `isAddedToCalendar`, gated on that caller's own `userId`)
// are added to the batched select — the `events` resolver passes none (its own scope, unchanged
// by this story), while `event`/`eventBySlug` pass an `isAddedToCalendar` entry (Story 1.6c
// Task 2).
async function batchScheduleRowsForEvents({
  eventIds,
  info,
  path,
  virtualFields,
}: {
  eventIds: string[];
  info: GraphQLResolveInfo;
  path: string | string[];
  virtualFields?: Record<string, any>;
}): Promise<Map<string, any[]>> {
  const scheduleRows = await db.select({
    ...buildOptimizedDrizzleSelect(schedules, info, { path, virtualFields }),
    eventId: schedules.eventId,
  }).from(schedules).where(inArray(schedules.eventId, eventIds));

  const schedulesByEvent = new Map<string, any[]>();
  for (const row of scheduleRows) {
    const eventId = (row).eventId;
    const list = schedulesByEvent.get(eventId) ?? [];
    list.push(row);
    schedulesByEvent.set(eventId, list);
  }
  return schedulesByEvent;
}

// Story 12.6 Part B (AD-17 field map): `Event.fromPrice` is derived by a field resolver from the stored tiers and the event's timezone, so the
// select carries both only when `fromPrice` is requested (no extra query per row). The timezone is the first RESOLVED one of the event's
// schedules, the main schedule first; none means the default viewer zone (Asia/Jakarta). `eventTiers` itself is a plain column of `events`.
const EVENT_FIELD_DEPENDENCIES: Record<string, Record<string, PgColumn | SQL>> = {
  fromPrice: {
    eventTiers: events.eventTiers,
    // Only a schedule with a usable zone counts; the display stage (`is_display`) and the `event` stage come before the main-schedule flag, so a
    // race-pack pickup or registration row in another zone cannot win when there is no main schedule.
    fromPriceTimezone: sql`(SELECT s.timezone FROM schedules s WHERE s.event_id = ${events.id} AND s.timezone_status = 'RESOLVED' AND s.timezone IS NOT NULL AND s.timezone <> '' ORDER BY s.is_display DESC, (s.stage = 'event') DESC, s.is_main_schedule DESC, s.event_start_date ASC, s.id ASC LIMIT 1)`,
  },
};
const EVENT_SELECT_OPTIONS = { dependencies: EVENT_FIELD_DEPENDENCIES };

// Story 12.6 Part B: GraphQL `Int` carries only 32-bit signed integers. A stored price outside that (a fraction, or above 2147483647) is shown as
// "no price" instead of failing the whole non-null list. `readStoredEventTiers` stays as it is: the extraction merge uses it.
const GRAPHQL_INT_MAX = 2147483647;
export function toServedEventTiers(stored: unknown) {
  return readStoredEventTiers(stored).map((tier) =>
    typeof tier.price === 'number' && !(Number.isSafeInteger(tier.price) && tier.price >= 0 && tier.price <= GRAPHQL_INT_MAX)
      ? { ...tier, price: undefined }
      : tier,
  );
}

// An empty, invalid or missing stored zone falls back to the default viewer zone (`resolveTodayISO` would use the UTC date for an invalid one).
export function resolveFromPriceToday(now: Date, storedZone: unknown): string {
  const zone = typeof storedZone === 'string' && isValidIanaTimezone(storedZone) ? storedZone : DEFAULT_VIEWER_TIMEZONE;
  return resolveTodayISO(now, zone);
}

// Story 11.13 (AD-59 Rule 1, AD-17): `Event.highlightItems` is resolved from ONE batched read for the rows of the page, and only when the
// field is requested (like `Event.sourcePosts`, never a per-row query). The rows get it pre-populated; the field resolver reads it back.
// Story 11.25 (Task 12): `Event.highlightEntries` comes from the same read and the texts of `highlightItems` are derived from it, so the
// read runs when EITHER field is requested and the two never disagree.
type HighlightRow = { id: string; highlightItems?: string[]; highlightEntries?: HighlightEntry[] };
async function attachHighlightItems(rows: HighlightRow[], requested: boolean): Promise<void> {
  if (!requested || rows.length === 0) return;
  const byEvent = await readHighlightEntriesForEvents(rows.map((row) => row.id));
  for (const row of rows) {
    const entries = byEvent.get(row.id) ?? [];
    row.highlightEntries = entries;
    row.highlightItems = entries.map((entry) => entry.text);
  }
}
const requestsHighlight = (fields: Set<string>): boolean => fields.has('highlightItems') || fields.has('highlightEntries');

// Story 3.6w (AC1) -- `Query.suggestedEventMatches`'s own batched-IN idiom (AD-17): one join
// query over `events`/`posts`/`socialMediaAccountProfiles` keyed by `inArray(events.id, ...)`
// across every `eventId`/`candidateEventId` on the current page, grouped by id in JS, and
// attached to each edge's `event`/`candidateEvent` below -- never a per-row field resolver.
// Mirrors `Report.event`/`restoreEvent`'s own select shape (the same image/post join fields
// `Event.imageUrl` etc. read from their parent) rather than a fresh ad-hoc one.
async function batchEventRowsForIds(eventIds: string[], info: GraphQLResolveInfo, paths: Array<string | string[]>): Promise<Map<string, any>> {
  if (eventIds.length === 0) return new Map();

  const requestedFields = paths.reduce(
    (acc, path) => ({ ...acc, ...buildOptimizedDrizzleSelect(events, info, { path, dependencies: EVENT_FIELD_DEPENDENCIES }) }),
    {} as Record<string, any>
  );

  const rows = await db.select({
    ...requestedFields,
    id: events.id,
    postId: events.postId,
    slug: events.slug,
    imageUrl: posts.imageUrl,
    durableImageUrl: posts.durableImageUrl,
    durableThumbnailUrl: posts.durableThumbnailUrl,
    imageUrlExpiresAt: posts.imageUrlExpiresAt,
    videoUrl: posts.videoUrl,
    sourcePostUrl: posts.postUrl,
    originalPostUrl: posts.originalPostUrl,
    isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
  }).from(events)
    .leftJoin(posts, eq(events.postId, posts.id))
    .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
    .where(inArray(events.id, eventIds));

  const byId = new Map<string, any>();
  for (const row of rows) {
    byId.set((row).id, row);
  }
  return byId;
}


// Story 13.1 (AD-63 Rule 10, 11) -- the moderator event-group reads and actions. The members and anchors of a whole page are loaded by ONE
// batched-IN query (`batchEventRowsForIds`), never a query per group. Nothing here selects the core name, the activity type or the series key.
const EVENT_GROUP_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertEventGroupId(id: string): void {
  if (!EVENT_GROUP_UUID.test(id)) throw new GraphQLError('Event group not found.', { extensions: { code: 'NOT_FOUND' } });
}

function toEventGroupGraphQLError(err: unknown): unknown {
  if (err instanceof EventGroupNotFoundError) return new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
  if (err instanceof EventGroupInvalidInputError) return new GraphQLError(err.message, { extensions: { code: 'BAD_USER_INPUT' } });
  if (err instanceof EventGroupInvalidStateError) return new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
  return err;
}

async function toEventGroupParents(groups: EventGroupReview[], info: GraphQLResolveInfo, base: string[]): Promise<EventGroupParent[]> {
  const eventIds = Array.from(new Set(groups.flatMap((g) => [...g.memberEventIds, ...(g.anchorEventId ? [g.anchorEventId] : [])])));
  const eventsById = await batchEventRowsForIds(eventIds, info, [[...base, 'members'], [...base, 'anchorEvent']]);
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    kind: g.kind,
    status: g.status,
    source: g.source,
    confidence: g.confidence,
    windowStartDate: g.windowStartDate,
    windowEndDate: g.windowEndDate,
    needsReview: g.needsReview,
    reviewedAt: g.reviewedAt,
    createdAt: g.createdAt,
    memberCount: g.memberCount,
    anchorEvent: g.anchorEventId ? (eventsById.get(g.anchorEventId) ?? null) : null,
    members: g.memberEventIds.map((id) => eventsById.get(id)).filter((row) => row !== undefined),
  }));
}

/** Runs one group action in a transaction (the writer takes the caller's executor), then reads the group back for the answer. */
async function runEventGroupAction(info: GraphQLResolveInfo, groupId: string | null, action: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<string>): Promise<EventGroupParent> {
  let id: string;
  try {
    id = await db.transaction(action);
  } catch (err) {
    throw toEventGroupGraphQLError(err);
  }
  const group = await readEventGroupById(db, id ?? groupId!);
  if (!group) throw new GraphQLError('Event group not found.', { extensions: { code: 'NOT_FOUND' } });
  return (await toEventGroupParents([group], info, []))[0];
}

/**
 * One account-activity lookup per Subscription row per request: `isInactive`, `activityState` and
 * `latestPostAt` all read it, and a single query selecting all three would otherwise run three times.
 */
const isSupportedPlatform = (platform: string): platform is SupportedPlatform =>
  (SUPPORTED_PLATFORMS as readonly string[]).includes(platform);

function subscriptionActivity(parent: SubscriptionParent): Promise<AccountActivity> {
  parent.__activity ??= loadAccountActivity(parent.accountId);
  return parent.__activity;
}

// setCalendarAdditions: bounds one call's work (the event-detail dialog lists a few schedules).
const MAX_CALENDAR_ADDITION_CHANGES = 100;

// Story 17.3 (D5, D7): per-user daily caps on the two mutations that cost something or write freely. Moderators are exempt (they re-extract in
// bulk; PRD 3.9.1). The role is the one `requireAuth` returned; the user id is never an argument. A limiter database error propagates.
const EXTRACT_RATE_LIMITED_MESSAGE = 'The daily limit for reading post links is reached. Try again tomorrow.';
const CORRECTION_RATE_LIMITED_MESSAGE = 'The daily limit for submitting corrections is reached. Try again tomorrow.';

/** True when this call may proceed (a moderator always may); a call that may proceed has spent one slot unless it is a moderator's. */
async function takeUserActionSlot(
  authUser: { userId: string; role: 'user' | 'moderator' },
  operation: string,
  limits: { maxRequests: number; windowMinutes: number }
): Promise<boolean> {
  if (authUser.role === 'moderator') return true;
  return (await takeUserBudget({ operation, userId: authUser.userId, limits })).allowed;
}

export const resolvers: Resolvers = {
  JSON: GraphQLJSON,
  Coordinates: {
    // One of the two spellings is always present (see CoordinatesParent).
    lat: (parent) => (parent.lat ?? parent.latitude) as number,
    lng: (parent) => (parent.lng ?? parent.longitude) as number,
  },
  PayloadContext: {
    // context.source is persisted lowercase (see persist-unprocessed-payload.ts) but the
    // UnprocessedPayloadSource enum values are uppercase; normalize on the way out.
    source: (parent) => parent.source?.toUpperCase() as UnprocessedPayloadSource,
  },
  // The GraphQL type is named `Subscription`, which codegen treats as the root subscription type (its
  // fields would need `subscribe`/`resolve`), so these ordinary field resolvers are cast to that slot.
  Subscription: {
    account: async (parent: SubscriptionParent, _args: unknown, _context: GraphQLContext, info: GraphQLResolveInfo) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.accountId));

      const profile = rows[0] as SocialMediaAccountProfileParent | undefined;
      if (!profile) {
        throw new GraphQLError('Profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      if (profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }

      return profile;
    },
    // Posts the user can still select on the manual extract screen: every post the account owns or is
    // associated with that is Pending or Attempt failed (PRD 3.10; a failed post used to read as Pending).
    pendingExtractionCount: async (parent: SubscriptionParent) => {
      const rows = await db.select({ count: count() })
        .from(posts)
        .where(
          and(
            postsAssociatedWithAccount(parent.accountId),
            postExtractionStatusCondition(['PENDING', 'ATTEMPT_FAILED'], loadBackendEnv().postExtractionClaimTtlMinutes)
          )
        );
      return rows[0]?.count ?? 0;
    },
    // The three fields below share one lookup per subscription row within a request.
    isInactive: async (parent: SubscriptionParent) => (await subscriptionActivity(parent)).state === 'INACTIVE',
    activityState: async (parent: SubscriptionParent) => (await subscriptionActivity(parent)).state,
    latestPostAt: async (parent: SubscriptionParent) => {
      const { newestPostAt } = await subscriptionActivity(parent);
      return newestPostAt ? newestPostAt.toISOString() : null;
    },
  } as unknown as Resolvers['Subscription'],
  SocialMediaAccountProfile: {
    hasPendingDefaultLocationReview: async (parent) => {
      const rows = await db.select({ id: defaultLocationChangeRequests.id })
        .from(defaultLocationChangeRequests)
        .where(
          and(
            eq(defaultLocationChangeRequests.accountId, parent.id),
            inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL'])
          )
        )
        .limit(1);
      return rows.length > 0;
    },
    isScrapeInProgress: async (parent) => {
      const rows = await db.select({
        scrapeTriggeredAt: socialMediaAccountProfiles.scrapeTriggeredAt,
        lastScrapedAt: socialMediaAccountProfiles.lastScrapedAt,
      })
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.id))
        .limit(1);

      const profile = rows[0];
      if (!profile || !profile.scrapeTriggeredAt) {
        return false;
      }

      const env = loadBackendEnv();
      return computeIsScrapeInProgress(
        { scrapeTriggeredAt: profile.scrapeTriggeredAt, lastScrapedAt: profile.lastScrapedAt },
        parseInt(env.scrapeInProgressTimeoutHours || '3', 10)
      );
    },
  },
  Mutation: {
    // Story 16.6 (AD-73 rules 6 to 8, contracts 7.1) -- the four Scout filter fields: signed in first, the owner is the session, never an argument.
    createScoutFilter: async (_, { input }, context) => {
      const authUser = requireAuth(context);
      const parts = prepareScoutFilterParts(input);
      try {
        return scoutFilterRowToGraphQL(await createScoutFilterRow({ userId: authUser.userId, parts }));
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    updateScoutFilter: async (_, { id, input }, context) => {
      const authUser = requireAuth(context);
      const parts = prepareScoutFilterParts(input);
      try {
        return scoutFilterRowToGraphQL(await updateScoutFilterRow({ userId: authUser.userId, id, parts }));
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    deleteScoutFilter: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      try {
        const { row, activeSavedLocationId, interestChange } = await changeScoutFilterDeletion({ userId: authUser.userId, id, action });
        return { filter: scoutFilterRowToGraphQL({ row, activeSavedLocationId }), interestChange };
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    // Story 16.11 (AD-74 rule 5, contracts 7.1) -- the bell of one own filter; records the request only, nothing is sent.
    setScoutFilterNotification: async (_, { id, requested }, context) => {
      const authUser = requireAuth(context);
      try {
        const { row, activeSavedLocationId, interestChange } = await setScoutFilterNotificationRow({ userId: authUser.userId, id, requested });
        return { filter: scoutFilterRowToGraphQL({ row, activeSavedLocationId }), interestChange };
      } catch (err) {
        throw toScoutFilterGraphQLError(err);
      }
    },
    // Story 16.5 (AD-74 rules 3 to 5) -- signed in; the user is the session, never an argument. Refuses unknown ids and the bell id. One statement.
    setFeatureInterest: async (_, { featureId, interested }: { featureId: string; interested: boolean }, context) => {
      const authUser = requireAuth(context);
      assertSettableFeatureId(featureId);
      const change = await setFeatureInterestRow(db, { userId: authUser.userId, featureId, interested });
      return { featureId, interested, change };
    },
    // Story 12.10 (AD-7 amendment, AD-55 Rule 3, PRD FR133) -- public, no `requireAuth`: a visitor reveals a number by an action. It reads
    // `context.clientIp` only (the per-IP budget), takes no user argument and returns no user identifier. Never log the result.
    revealRegistrationContact: async (_, { optionId }: { optionId: string }, context) =>
      revealRegistrationContact(optionId, context.clientIp),
    // Story 13.1 (AD-63 Rule 10) -- moderator only; each action is a reversal and never a gate on display. The bodies are in
    // `lib/event-groups/event-group-writer.ts` (the one writer); the moderator is the caller, never an argument.
    detachEventFromGroup: async (_, { eventId }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(eventId);
      return runEventGroupAction(info, null, async (tx) => (await detachMember(tx, eventId, moderator.userId)).group.id);
    },
    renameEventGroup: async (_, { id, name }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await renameGroup(tx, id, name, moderator.userId)).id);
    },
    changeEventGroupKind: async (_, { id, kind }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await changeGroupKind(tx, id, kind, moderator.userId)).id);
    },
    dissolveEventGroup: async (_, { id }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await dissolveGroup(tx, id, moderator.userId)).id);
    },
    markEventGroupReviewed: async (_, { id }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await markGroupReviewed(tx, id, moderator.userId)).id);
    },
    // Story 12.4 (AD-57 Rule 1, owner decision B1) -- moderator only; the creator is the caller, never an argument.
    addOutboundLinkBlock: async (_, { input }, context) => {
      const moderator = requireModerator(context);
      return toOutboundLinkBlockResponse(await addOutboundLinkBlock(input, moderator.userId));
    },
    deleteOutboundLinkBlock: async (_, { id, action }, context) => {
      requireModerator(context);
      return toOutboundLinkBlockResponse(await setOutboundLinkBlockDeleted(id, action));
    },
    retryJob: async (_, { jobId }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      const viewer: JobViewer = { userId: authUser.userId, role: authUser.role };
      return retryJob(viewer, jobId, info);
    },
    markJobsOpened: async (_, __, context): Promise<boolean> => {
      const authUser = requireAuth(context);
      return markJobsOpened(authUser.userId);
    },
    acknowledgeJobEnded: async (_, { jobId }, context): Promise<boolean> => {
      const authUser = requireAuth(context);
      return acknowledgeJobEnded(authUser.userId, jobId);
    },
    resolvePromptToEventFilter: async (_, { prompt }, context) => {
      const authUser = requireAuth(context);

      if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0 || prompt.length > 2000) {
        throw new GraphQLError('Prompt must be between 1 and 2000 characters', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      // Story 9.8 -- per-user request-volume guard, distinct from and additive to callVendor's
      // per-key lock/timeout/backoff (callGemini -> callVendor, Story 0.i2a/0.i2c below). This
      // check bounds how often THIS USER may call this mutation; it never replaces or is replaced
      // by that per-key mechanism. Runs before the candidate-key lookup so a denied request never
      // pays for it.
      const rateLimitAllowed = await checkAndRecordPromptFilterRateLimit(authUser.userId);
      if (!rateLimitAllowed) {
        throw new GraphQLError('You are sending prompts too quickly. Please wait a few minutes and try again.', {
          extensions: { code: 'RATE_LIMITED' }
        });
      }

      // NO_API_KEY Pre-Check (matches extractEventDataFromUrl's established pattern)
      const candidates = await fetchCandidateKeys('gemini', [authUser.userId]);
      const chosenKey = selectApiKey(candidates, 'TIER_1_USER_SPECIFIC');
      if (!chosenKey) {
        throw new GraphQLError('Contribute your own Gemini API key to use this feature.', {
          extensions: { code: 'NO_API_KEY' }
        });
      }

      try {
        const response = await callGemini({
          contents: `Parse this prompt: "${prompt}"`,
          systemInstruction: buildFilterExtractionSystemInstruction(),
          responseMimeType: 'application/json',
          responseSchema: buildFilterExtractionResponseSchema(),
          provider: 'gemini',
          subscriberUserIds: [authUser.userId],
          // Dedicated model: the shared lite GEMINI_MODEL fills this schema with guesses on vague
          // prompts ("exciting events for kids" -> a hallucinated leaf). See GEMINI_FILTER_MODEL.
          model: loadBackendEnv().geminiFilterModel,
        });

        let parsed: any;
        try {
          const rawText = response.text.replace(/^\s*```json/, '').replace(/```\s*$/, '').trim();
          parsed = JSON.parse(rawText);
        } catch (parseError) {
          throw new GraphQLError('Failed to parse AI response.', {
            extensions: { code: 'INTERNAL_SERVER_ERROR' }
          });
        }

        const { expression: transformedExpression, caveats: extractionCaveats } = transformGeminiResponseToFilterExpression(parsed);
        // Venue-type filtering is not supported yet (nothing reliably populates the field): never
        // apply a venueType leaf, report it instead. See the BACKLOG venue-type design item.
        const { expression: rawExpression, caveats: venueCaveats } = dropUnsupportedVenueTypes(transformedExpression);
        const { expression, caveats: accountCaveats } = await resolveFilterExpressionAccountIds(rawExpression, authUser.userId);

        let resolvedFilter: any;
        try {
          resolvedFilter = flatFilterFromExpression(expression);
        } catch {
          // Honest "no flat projection" for a non-flat (OR/NOT-containing) expression -- never a
          // fabricated partial filter, never a 500 (AC4, matching Story 9.3's `resolveStoredFilter`
          // precedent, adapted for this field's non-null GraphQL contract).
          resolvedFilter = {};
        }

        return {
          resolvedFilter: resolvedFilter,
          expression: expression,
          caveats: [...extractionCaveats, ...venueCaveats, ...accountCaveats],
        };
      } catch (err) {
        if (err instanceof AiGatewayExhaustedError) {
          throw new GraphQLError('No available Gemini API key or quota exceeded.', {
            extensions: { code: 'QUOTA_EXHAUSTED' }
          });
        }
        // Temporary key contention, not exhausted quota: a distinct, retryable code.
        if (err instanceof AiGatewayBusyError) {
          throw new GraphQLError('Gemini is temporarily busy. Please try again in a moment.', {
            extensions: { code: 'TEMPORARILY_BUSY' }
          });
        }
        throw err;
      }
    },
    saveAIEventFilter: async (_, { prompt, resolvedFilter, expression }, context) => {
      const authUser = requireAuth(context);

      if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0 || prompt.length > 2000) {
        throw new GraphQLError('Prompt must be between 1 and 2000 characters', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      if ((resolvedFilter == null) === (expression == null)) {
        throw new GraphQLError('Provide exactly one of resolvedFilter or expression.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      let storedValue: any = resolvedFilter;
      if (expression) {
        const validation = validateFilterNode(expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        storedValue = { version: 2, expression: validation.node };
      } else {
        assertValidFlatFilter(resolvedFilter);
      }

      const [inserted] = await db.insert(aiEventFilters).values({
        ownerUserId: authUser.userId,
        prompt: prompt,
        resolvedFilter: storedValue,
      }).returning();

      return {
        ...inserted,
        createdAt: inserted.createdAt.toISOString(),
        updatedAt: inserted.updatedAt.toISOString(),
        deletedAt: inserted.deletedAt ? inserted.deletedAt.toISOString() : null,
      };
    },
    deleteAIEventFilter: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const [existing] = await db.select().from(aiEventFilters)
        .where(and(eq(aiEventFilters.id, id), eq(aiEventFilters.ownerUserId, authUser.userId)));

      if (!existing) {
        throw new GraphQLError('AIEventFilter not found', { extensions: { code: 'NOT_FOUND' } });
      }

      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('AIEventFilter is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(aiEventFilters)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(aiEventFilters.id, id))
          .returning();
        return {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
          deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null,
        };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('AIEventFilter is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(aiEventFilters)
          .set({ deletedAt: null, updatedAt: new Date() })
          .where(eq(aiEventFilters.id, id))
          .returning();
        return {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
          deletedAt: null,
        };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    createApiKey: async (_, { input }, context) => {
      // Keys are managed in Account Settings, which is moderator-only (owner, 2026-12-25).
      const authUser = requireModerator(context);
      const normalizedKey = input.key.trim();
      if (input.provider.toLowerCase() !== 'gemini') {
        throw new GraphQLError('Unsupported provider', { extensions: { code: 'BAD_REQUEST' } });
      }
      if (!normalizedKey) {
        throw new GraphQLError('API key is required', { extensions: { code: 'BAD_REQUEST' } });
      }

      const activeKeys = await db.select().from(apiKeys)
        .where(and(
          eq(apiKeys.userId, authUser.userId),
          eq(apiKeys.provider, input.provider.toLowerCase()),
          activeOnly(apiKeys)
        ));

      for (const existingKey of activeKeys) {
        let plaintext: string;
        try {
          plaintext = await decryptApiKey(existingKey.keyEncrypted);
        } catch (error) {
          // An existing key that cannot be decrypted cannot be compared, so it cannot block this one.
          if (error instanceof KmsDecryptionError) {
            console.error(`[addApiKey] Could not decrypt existing key ${existingKey.id} for the duplicate check:`, error.cause ?? error);
            continue;
          }
          throw error;
        }
        if (plaintext.trim() === normalizedKey) {
          throw new GraphQLError('API key already exists', { extensions: { code: 'DUPLICATE_API_KEY' } });
        }
      }

      // Verify API key before encrypting and inserting
      try {
        const isValid = await verifyGeminiApiKey(normalizedKey);
        if (!isValid) {
          throw new GraphQLError('Invalid Gemini API key', { extensions: { code: 'INVALID_API_KEY' } });
        }
      } catch (err) {
        if (err instanceof GraphQLError && err.extensions?.code === 'INVALID_API_KEY') {
          throw err;
        }
        if (err instanceof VendorCallTimeoutError) {
          throw new GraphQLError('Unable to verify API key: the request timed out. Please try again.', {
            extensions: { code: 'VERIFICATION_TIMEOUT' },
          });
        }
        throw new GraphQLError('Unable to verify API key. Please try again later.', {
          extensions: { code: 'VERIFICATION_FAILED' },
        });
      }

      let keyEncrypted: string;
      try {
        keyEncrypted = await encryptApiKey(normalizedKey);
      } catch (error) {
        // Fail closed: if KMS cannot encrypt the key it is not stored at all.
        if (error instanceof KmsEncryptionError) {
          console.error('[addApiKey] KMS could not encrypt the API key; nothing was stored:', error.cause ?? error);
          throw new GraphQLError('Unable to store the API key securely. Please try again later.', {
            extensions: { code: 'KEY_ENCRYPTION_FAILED' },
          });
        }
        throw error;
      }
      const keyLast4 = normalizedKey.slice(-4);
      const [inserted] = await db.insert(apiKeys).values({
        userId: authUser.userId,
        provider: input.provider.toLowerCase(),
        keyEncrypted,
        keyLast4,
        isValid: true,
        invalidAttempts: 0,
      }).returning();
      return formatApiKey(inserted);
    },
    deleteApiKey: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const existingRows = await db.select().from(apiKeys)
        .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, authUser.userId)));
      
      if (existingRows.length === 0) {
        throw new GraphQLError('ApiKey not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('ApiKey is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(apiKeys)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(apiKeys.id, id))
          .returning();
        return formatApiKey(updated);
      } else if (action === 'RESTORE') {
        // Restoring adds the key back: moderators only, like createApiKey. Removing your own key stays open to you.
        requireModerator(context);
        if (existing.deletedAt === null) {
          throw new GraphQLError('ApiKey is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(apiKeys)
          .set({ deletedAt: null, updatedAt: new Date() })
          .where(eq(apiKeys.id, id))
          .returning();
        return formatApiKey(updated);
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    subscribeToAccount: async (_, { input }, context) => {
      // Only moderators follow accounts (owner, 2026-12-25). Unfollowing stays open to the owner of the row.
      const authUser = requireModerator(context);
      const platform = input.platform.toLowerCase();
      if (!isSupportedPlatform(platform)) {
        throw new GraphQLError('Unsupported platform', { extensions: { code: 'BAD_REQUEST' } });
      }
      try {
        const result = await subscribeToAccountFn({
          userId: authUser.userId,
          platform,
          accountId: input.accountId,
          profile: {
            username: input.username,
            displayName: input.displayName,
          },
        });
        return {
          subscription: formatSubscription(result.subscription),
          alreadySubscribed: result.alreadySubscribed,
        };
      } catch (err) {
        if (err instanceof ScraperCapacityExceededError) {
          throw new GraphQLError(err.message, {
            extensions: { code: 'SCRAPER_CAPACITY_EXCEEDED' },
          });
        }
        throw toSubscriptionCapGraphQLError(err);
      }
    },
    removeSubscription: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const existingRows = await db.select().from(subscriptions)
        .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, authUser.userId)));
      
      if (existingRows.length === 0) {
        throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Subscription is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(subscriptions)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(subscriptions.id, id))
          .returning();
        return formatSubscription(updated);
      } else if (action === 'RESTORE') {
        // Restoring is following again: moderators only, like subscribeToAccount.
        requireModerator(context);
        if (existing.deletedAt === null) {
          throw new GraphQLError('Subscription is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        // Story 10.3: restoring makes a subscription active again, so the cap applies (FR122).
        let restored;
        try {
          restored = await restoreSubscription(authUser.userId, id);
        } catch (err) {
          throw toSubscriptionCapGraphQLError(err);
        }
        if (!restored) {
          throw new GraphQLError('Subscription is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        return formatSubscription(restored);
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    triggerAccountScrape: async (_, { accountId }, context) => {
      // Manual post selection is for moderators only (owner, 2026-12-25).
      const authUser = requireModerator(context);

      // 1. Check that the user has an active subscription to this account
      const activeSubRows = await db.select()
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, authUser.userId),
            eq(subscriptions.accountId, accountId),
            activeOnly(subscriptions)
          )
        )
        .limit(1);

      if (activeSubRows.length === 0) {
        throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
      }

      // 2. Get the account profile
      const profileRows = await db.select()
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId))
        .limit(1);

      if (profileRows.length === 0) {
        throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const profile = profileRows[0];

      // Gate check: same rule as the daily batch and the subscribe-time cascade -- never-classified,
      // or CONFIRMED as an organizer/venue/event or curator/guide (Story 3.4o).
      if (!isScrapableAccountType(profile.accountType, profile.accountTypeStatus)) {
        throw new GraphQLError('Scraping is not allowed for this account type.', {
          extensions: { code: 'FORBIDDEN' },
        });
      }

      // 3. Re-check isScrapeInProgress server-side (shared with Subscription.activityState via
      // computeIsScrapeInProgress -- see AD-34-adjacent decide-initial-or-incremental-scrape.ts
      // for the other half of this shared decision, also used by the moderator-resolution
      // scrape trigger below).
      const env = loadBackendEnv();
      const scrapeInProgressTimeoutHours = parseInt(env.scrapeInProgressTimeoutHours || '3', 10);

      const isScrapeInProgress = computeIsScrapeInProgress(
        { scrapeTriggeredAt: profile.scrapeTriggeredAt, lastScrapedAt: profile.lastScrapedAt },
        scrapeInProgressTimeoutHours
      );

      if (isScrapeInProgress) {
        throw new GraphQLError('Scrape already in progress for this account.', {
          extensions: { code: 'SCRAPE_ALREADY_IN_PROGRESS' },
        });
      }

      // 4. Decide branch: count posts to determine if initial or incremental
      const { isInitialScrape, newerThan } = await decideInitialOrIncrementalNewerThan(accountId);

      // 5. Build ScrapeTarget and trigger the cascade
      const scrapeTarget = {
        profileId: profile.id,
        platform: profile.platform as ScrapablePlatform,
        accountId: profile.accountId,
        username: resolveScrapeHandle(profile),
        isInitialNewSubscription: isInitialScrape,
      };

      try {
        await triggerScrapeForAccount(scrapeTarget, newerThan);
      } catch (err) {
        if (err instanceof ScraperCapacityExceededError) {
          throw new GraphQLError(err.message, {
            extensions: { code: 'SCRAPER_CAPACITY_EXCEEDED' },
          });
        }
        throw err;
      }

      return {
        triggered: true,
        isInitialScrape,
      };
    },
    setAccountDefaultLocation: async (_, { accountId, input, asModeratorCorrection }, context, info) => {
      try {
        const authUser = requireAuth(context);
        // AC15: mirrors editAccountDefaultLocation's AD-11 additive-auth shape exactly --
        // the calling page decides via the explicit asModeratorCorrection intent flag, not
        // an ambient role check. A non-moderator passing the flag still needs the
        // subscription (defense in depth).
        const isModerator = authUser.role === 'moderator' && asModeratorCorrection === true;

        // 1. Look up caller's active subscription to accountId only if not a moderator
        if (!isModerator) {
          const activeSubRows = await db.select()
            .from(subscriptions)
            .where(
              and(
                eq(subscriptions.userId, authUser.userId),
                eq(subscriptions.accountId, accountId),
                activeOnly(subscriptions)
              )
            );

          if (activeSubRows.length === 0) {
            throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
          }
        }

        // 2. Look up the social_media_account_profiles row by id = accountId
        const profileRows = await db.select()
          .from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        if (profileRows.length === 0) {
          throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const profile = profileRows[0];

        // 3. If defaultLocation is already non-null, throw INVALID_STATE_TRANSITION
        if (profile.defaultLocation !== null) {
          throw new GraphQLError('Default location already set', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        // 4. Call resolveLocationInputMode(input)
        const mode = resolveLocationInputMode(input);
        if (!mode) {
          throw new GraphQLError('Address or coordinates required', { extensions: { code: 'BAD_REQUEST' } });
        }

        let resolved;
        if (mode.kind === 'ADDRESS') {
          resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
        } else if (mode.kind === 'PLACE_ID') {
          resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
        } else {
          resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
        }

        // 5. Update social_media_account_profiles set default_location = resolved
        await db.update(socialMediaAccountProfiles)
          .set({
            defaultLocation: resolved,
          })
          .where(eq(socialMediaAccountProfiles.id, accountId));

        // 6. Return the updated profile with defaultLocation formatted via formatLocationDetails
        const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
        const rows = await db.select({
          ...requestedFields,
          id: socialMediaAccountProfiles.id,
        }).from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
        if (updatedProfile && updatedProfile.defaultLocation) {
          updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
        }

        return updatedProfile;
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    editAccountDefaultLocation: async (_, { accountId, input, asModeratorCorrection }, context, info) => {
      try {
        const authUser = requireAuth(context);
        // Which mutation semantics apply is decided by the calling page (via the explicit
        // asModeratorCorrection intent flag), not by the caller's role alone -- a moderator
        // editing their own subscription's default location from /settings/subscriptions
        // (which never passes this flag) still goes through the ordinary subscriber/review
        // flow below. Role is still required as a defense-in-depth check: a non-moderator
        // caller cannot self-grant the moderator path just by passing the flag.
        const isModerator = authUser.role === 'moderator' && asModeratorCorrection === true;

        // 1. Look up caller's active subscription to accountId only if not a moderator
        if (!isModerator) {
          const activeSubRows = await db.select()
            .from(subscriptions)
            .where(
              and(
                eq(subscriptions.userId, authUser.userId),
                eq(subscriptions.accountId, accountId),
                activeOnly(subscriptions)
              )
            );

          if (activeSubRows.length === 0) {
            throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
          }
        }

        // 2. Look up the social_media_account_profiles row by id = accountId
        const profileRows = await db.select()
          .from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        if (profileRows.length === 0) {
          throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const profile = profileRows[0];

        // 3. If defaultLocation is null, throw INVALID_STATE_TRANSITION
        if (profile.defaultLocation === null || profile.defaultLocation === undefined) {
          throw new GraphQLError('No default location set yet', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        const previousLocation = profile.defaultLocation;

        // 4. Call resolveLocationInputMode(input)
        const mode = resolveLocationInputMode(input);
        if (!mode) {
          throw new GraphQLError('Address or coordinates required', { extensions: { code: 'BAD_REQUEST' } });
        }

        let resolved;
        if (mode.kind === 'ADDRESS') {
          resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
        } else if (mode.kind === 'PLACE_ID') {
          resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
        } else {
          resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
        }

        const newLocation = resolved;

        const result = await applyDefaultLocationChange({
          accountId,
          newLocation,
          previousLocation,
          changedByUserId: authUser.userId,
          changeSource: isModerator ? 'MODERATOR' : 'USER',
          accountDisplayName: profile.displayName,
        });

        if (!result.applied) {
          throw new GraphQLError('Failed to apply default location change', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        // 8. Return the updated profile with defaultLocation formatted via formatLocationDetails
        const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
        const rows = await db.select({
          ...requestedFields,
          id: socialMediaAccountProfiles.id,
        }).from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
        if (updatedProfile && updatedProfile.defaultLocation) {
          updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
        }

        return updatedProfile;
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    clearAccountDefaultLocation: async (_, { accountId }, context, info) => {
      // Moderator-only, no subscriber path -- clearing has no subscriber-facing equivalent
      // anywhere in the product (see Story 4.9 Dev Notes). Mirrors setImageStorageOptIn's shape.
      requireModerator(context);

      // 1. Look up the social_media_account_profiles row by id = accountId
      const profileRows = await db.select()
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      if (profileRows.length === 0) {
        throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const profile = profileRows[0];

      // 2. If defaultLocation is already null, throw INVALID_STATE_TRANSITION -- mirrors
      // setAccountDefaultLocation's own symmetric check (its mirror-image).
      if (profile.defaultLocation === null || profile.defaultLocation === undefined) {
        throw new GraphQLError('No default location set yet', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      // 3. Inside one transaction: null the defaultLocation and supersede every still-open
      // defaultLocationChangeRequests row for this account -- mirroring
      // applyDefaultLocationChange's own superseding-transaction pattern (AD-11 rule 3,
      // generalized here to the clear action). Deliberately does NOT call
      // applyDefaultLocationChange() and does NOT insert a new defaultLocationChangeRequests
      // row for the clear itself -- that table's newLocation column is NOT NULL and a clear
      // has no new location value to log (user-confirmed tradeoff, see Story 4.9 Dev Notes).
      await db.transaction(async (tx) => {
        // Conditional on the location still being set: the non-null check above ran outside this
        // transaction, so a concurrent clear (or an edit landing in between) must not be
        // silently overwritten -- no row back means the state changed under us.
        const cleared = await tx.update(socialMediaAccountProfiles)
          .set({ defaultLocation: null, updatedAt: new Date() })
          .where(and(
            eq(socialMediaAccountProfiles.id, accountId),
            isNotNull(socialMediaAccountProfiles.defaultLocation)
          ))
          .returning({ id: socialMediaAccountProfiles.id });

        if (cleared.length === 0) {
          throw new GraphQLError('No default location set yet', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        await tx.update(defaultLocationChangeRequests)
          .set({ status: 'SUPERSEDED' })
          .where(
            and(
              eq(defaultLocationChangeRequests.accountId, accountId),
              inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL'])
            )
          );
      });

      // 4. Return the updated profile with defaultLocation formatted via formatLocationDetails
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
      if (updatedProfile && updatedProfile.defaultLocation) {
        updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
      }

      return updatedProfile;
    },
    setImageStorageOptIn: async (_, { accountId, optedIn }, context, info) => {
      requireModerator(context);

      // 1. Look up the social_media_account_profiles row by id = accountId
      const profileRows = await db.select()
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      if (profileRows.length === 0) {
        throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      // 2. Update isImageStorageOptedIn and imageStorageOptInSource to 'MODERATOR'
      await db.update(socialMediaAccountProfiles)
        .set({
          isImageStorageOptedIn: optedIn,
          imageStorageOptInSource: 'MODERATOR',
          updatedAt: new Date(),
        })
        .where(eq(socialMediaAccountProfiles.id, accountId));

      // 3. Return the updated profile
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
      if (updatedProfile && updatedProfile.defaultLocation) {
        updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
      }

      return updatedProfile;
    },
    createUserLocation: async (_, { input }, context) => {
      try {
        const authUser = requireAuth(context);
        const mode = resolveLocationInputMode(input);
        if (!mode) {
          throw new GraphQLError('Address or coordinates required', { extensions: { code: 'BAD_REQUEST' } });
        }
        validateRadiusMeters(input.radius);

        let resolved;
        if (mode.kind === 'ADDRESS') {
          resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
        } else if (mode.kind === 'PLACE_ID') {
          resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
        } else {
          resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
        }

        // Story 15.5 AC 9 (AD-66 rule 1): the "inputs changed" mark is written in the same transaction as the location.
        const created = await db.transaction(async (tx) => {
          const [row] = await tx.insert(userLocations).values({
            userId: authUser.userId,
            name: input.name,
            latitude: resolved.coordinates.latitude,
            longitude: resolved.coordinates.longitude,
            radius: input.radius,
            locationDetails: resolved,
          }).returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });

        return {
          ...created,
          locationDetails: formatLocationDetails(created.locationDetails),
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    updateUserLocation: async (_, { id, input }, context) => {
      try {
        const authUser = requireAuth(context);
        const existingRows = await db.select().from(userLocations)
          .where(and(eq(userLocations.id, id), eq(userLocations.userId, authUser.userId)));
        
        if (existingRows.length === 0) {
          throw new GraphQLError('Location not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const existing = existingRows[0];
        const mode = resolveLocationInputMode(input);
        let resolvedLatitude = existing.latitude;
        let resolvedLongitude = existing.longitude;
        let resolvedDetails = existing.locationDetails;

        if (mode !== null) {
          let resolved;
          if (mode.kind === 'ADDRESS') {
            resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
          } else if (mode.kind === 'PLACE_ID') {
            resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
          } else {
            resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
          }
          resolvedLatitude = resolved.coordinates.latitude;
          resolvedLongitude = resolved.coordinates.longitude;
          resolvedDetails = resolved;
        }

        if (typeof input.radius === 'number') {
          validateRadiusMeters(input.radius);
        }

        const updated = await db.transaction(async (tx) => {
          const [row] = await tx.update(userLocations)
            .set({
              name: input.name ?? existing.name,
              radius: input.radius ?? existing.radius,
              latitude: resolvedLatitude,
              longitude: resolvedLongitude,
              locationDetails: resolvedDetails,
              updatedAt: new Date(),
            })
            .where(eq(userLocations.id, id))
            .returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });

        return {
          ...updated,
          locationDetails: formatLocationDetails(updated.locationDetails),
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    deleteUserLocation: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const existingRows = await db.select().from(userLocations)
        .where(and(eq(userLocations.id, id), eq(userLocations.userId, authUser.userId)));
      
      if (existingRows.length === 0) {
        throw new GraphQLError('Location not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Location is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx.update(userLocations)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(eq(userLocations.id, id))
            .returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });
        return {
          ...updated,
          locationDetails: formatLocationDetails(updated.locationDetails),
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Location is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx.update(userLocations)
            .set({ deletedAt: null, updatedAt: new Date() })
            .where(eq(userLocations.id, id))
            .returning();
          await markDiscoveryInputsChanged(tx, authUser.userId, resolveRequestNow(context));
          return row;
        });
        return {
          ...updated,
          locationDetails: formatLocationDetails(updated.locationDetails),
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    toggleFavorite: async (_, { eventId }, context) => {
      const authUser = requireAuth(context);
      
      return await db.transaction(async (tx) => {
        const existingRows = await tx.select().from(favorites)
          .where(and(eq(favorites.userId, authUser.userId), eq(favorites.eventId, eventId)));

        if (existingRows.length > 0) {
          const existing = existingRows[0];
          if (existing.deletedAt === null) {
            // Unfavorite: set deletedAt
            await tx.update(favorites)
              .set({ deletedAt: new Date() })
              .where(eq(favorites.id, existing.id));
            const countRows = await tx.select({ count: count() }).from(favorites).where(and(eq(favorites.eventId, eventId), activeOnly(favorites)));
            const favoriteCount = countRows[0]?.count ?? 0;
            return { eventId, isFavorited: false, favoriteCount };
          } else {
            // Re-favorite: clear deletedAt
            await tx.update(favorites)
              .set({ deletedAt: null })
              .where(eq(favorites.id, existing.id));
            const countRows = await tx.select({ count: count() }).from(favorites).where(and(eq(favorites.eventId, eventId), activeOnly(favorites)));
            const favoriteCount = countRows[0]?.count ?? 0;
            return { eventId, isFavorited: true, favoriteCount };
          }
        } else {
          // Insert new
          await tx.insert(favorites).values({
            userId: authUser.userId,
            eventId,
          });
          const countRows = await tx.select({ count: count() }).from(favorites).where(and(eq(favorites.eventId, eventId), activeOnly(favorites)));
          const favoriteCount = countRows[0]?.count ?? 0;
          return { eventId, isFavorited: true, favoriteCount };
        }
      });
    },
    updateUserSettings: async (_, { input }, context) => {
      try {
        const authUser = requireAuth(context);
        if (input.hidePastEventsAfterDays !== undefined && input.hidePastEventsAfterDays !== null) {
          validateHidePastEventsAfterDays(input.hidePastEventsAfterDays);
        }

        // Story 15.10 (AD-68 rule 2): a call that carries `personalizationEnabled` is one transaction in `lib/discovery` (lock, update, delete the
        // bucket on off, mark the change). Any other call keeps the path below unchanged.
        if (input.personalizationEnabled !== undefined && input.personalizationEnabled !== null) {
          const row = await updateSettingsWithPersonalization({
            userId: authUser.userId,
            now: resolveRequestNow(context),
            createRowIfMissing: true,
            fields: {
              hidePastEventsAfterDays: input.hidePastEventsAfterDays,
              pushNotificationsEnabled: input.pushNotificationsEnabled,
              keepViewHistory: input.keepViewHistory,
              personalizationEnabled: input.personalizationEnabled,
              adultConfirmed: input.adultConfirmed,
            },
          });
          return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
        }

        // Ensure settings row exists first (the personalization branch above creates it inside its transaction, after the refusal check)
        await getOrCreateUserSettings(authUser.userId);

        // Update fields if provided
        const updateData: any = {
          updatedAt: new Date(),
        };
        if (input.hidePastEventsAfterDays !== undefined) {
          updateData.hidePastEventsAfterDays = input.hidePastEventsAfterDays;
        }
        if (input.pushNotificationsEnabled !== undefined) {
          updateData.pushNotificationsEnabled = input.pushNotificationsEnabled;
        }
        // Story 15.3 (AD-68): the keep switch only. It deletes nothing and does not set `inputs_changed_at` (contracts section 2.5).
        if (input.keepViewHistory !== undefined && input.keepViewHistory !== null) {
          updateData.keepViewHistory = input.keepViewHistory;
        }

        const [updated] = await db.update(userSettings)
          .set(updateData)
          .where(eq(userSettings.userId, authUser.userId))
          .returning();

        return {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      } catch (err) {
        if (err instanceof InvalidUserSettingsInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        // Story 17.1 (AD-76 rules 3 and 4): personalization on without the 18+ confirmation or a consent. Nothing changed.
        if (err instanceof ConsentRequiredError) {
          throw new GraphQLError(err.message, { extensions: { code: 'CONSENT_REQUIRED' } });
        }
        throw err;
      }
    },
    // Story 17.1 (AD-76): accept the current terms and, when the answer says so, turn personalization on or off, in one transaction.
    acceptConsent: async (_, { input }, context) => {
      const authUser = requireAuth(context);
      try {
        return await acceptConsent({
          userId: authUser.userId,
          now: resolveRequestNow(context),
          legalVersion: input.legalVersion,
          personalization: input.personalization,
          adultConfirmed: input.adultConfirmed,
        });
      } catch (err) {
        if (err instanceof LegalVersionMismatchError) {
          throw new GraphQLError(err.message, { extensions: { code: 'LEGAL_VERSION_MISMATCH' } });
        }
        if (err instanceof ConsentRequiredError) {
          throw new GraphQLError(err.message, { extensions: { code: 'CONSENT_REQUIRED' } });
        }
        throw err;
      }
    },
    // Story 15.3 (AD-68 rules 1 and 3): record one opening of an event. The user id comes only from the context; every input is checked
    // before any database read; the keep switch is read through `readDiscoverySettings` (never creates a row) and ignores the server switch.
    recordEventView: async (_, { eventId, level }, context) => {
      const authUser = requireAuth(context);
      if (!Number.isInteger(level) || level < 0 || level > 2) {
        throw new GraphQLError('level must be 0, 1 or 2.', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      if (!UUID_PATTERN.test(eventId)) {
        throw new GraphQLError('eventId must be a UUID.', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      const settings = await readDiscoverySettings(authUser.userId);
      if (!settings.keepViewHistory) return false;
      return recordEventView({ userId: authUser.userId, eventId: eventId.toLowerCase(), level, now: resolveRequestNow(context) });
    },
    clearViewHistory: async (_, __, context) => {
      const authUser = requireAuth(context);
      return clearViewHistory({ userId: authUser.userId, now: resolveRequestNow(context) });
    },
    // Story 15.5 (AD-66 rule 5): the refresh. The user id comes only from the context; every input is checked before any database read; the
    // function in `lib/discovery` rechecks staleness and builds once only when the row is stale or missing. The location is for that build only.
    refreshDiscoveryBucket: async (_, { timezone: timezoneArg, latitude, longitude }, context) => {
      const authUser = requireAuth(context);
      assertViewerInputs({ timezone: timezoneArg, latitude, longitude });
      const timezone = await lookupViewerTimezone({ userId: authUser.userId, requested: timezoneArg });
      return refreshDiscoveryBucket({ userId: authUser.userId, now: resolveRequestNow(context), timezone, location: viewerLocation({ latitude, longitude }) });
    },
    // Story 15.8 (AD-68 rule 2, AD-69 rule 1): Not interested. Auth first; the user id comes only from the context; the id is checked before any database
    // read; `true` is refused while the server switch is off (the user's own setting is not read); Undo is never blocked.
    setNotInterested: async (_, { eventId, value }, context) => {
      const authUser = requireAuth(context);
      if (!UUID_PATTERN.test(eventId)) {
        throw new GraphQLError('eventId must be a UUID.', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      if (value && !isDiscoveryPersonalizationOn()) {
        throw new GraphQLError('Not available.', { extensions: { code: 'FORBIDDEN' } });
      }
      return setNotInterested({ userId: authUser.userId, eventId: eventId.toLowerCase(), value, now: resolveRequestNow(context) });
    },
    // Story 15.9 (AD-66 rule 8): the next batch. Auth first; the user id comes only from the context; every input is checked before any database read;
    // the function in `lib/discovery` answers `[]` when not available, refused, used up or failed. The ids are lower-cased and de-duplicated here.
    nextDiscoveryBatch: async (_, { list, timezone: timezoneArg, excludeIds, latitude, longitude }, context) => {
      const authUser = requireAuth(context);
      const badInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
      if (excludeIds != null && excludeIds.length > DISCOVERY_EXCLUDE_IDS_MAX) throw badInput(`excludeIds holds at most ${DISCOVERY_EXCLUDE_IDS_MAX} ids.`);
      if ((excludeIds ?? []).some((id) => !UUID_PATTERN.test(id))) throw badInput('excludeIds must be UUIDs.');
      assertViewerInputs({ timezone: timezoneArg, latitude, longitude });
      return nextDiscoveryBatch({
        userId: authUser.userId,
        list,
        now: resolveRequestNow(context),
        requestedTimezone: timezoneArg,
        excludeIds: [...new Set((excludeIds ?? []).map((id) => id.toLowerCase()))],
        location: viewerLocation({ latitude, longitude }),
      });
    },
    // Story 15.10 (AD-68 rule 2, FR153): the reset. Auth first; the user id comes only from the context; no argument; the function in `lib/discovery`
    // runs one transaction. It works whatever the server switch and the user's setting say.
    resetPersonalization: async (_, __, context) => {
      const authUser = requireAuth(context);
      return resetPersonalization({ userId: authUser.userId, now: resolveRequestNow(context) });
    },
    toggleCalendarAddition: async (_, { eventId, scheduleId }, context) => {
      const authUser = requireAuth(context);

      return await db.transaction(async (tx) => {
        const scheduleRows = await tx.select().from(schedules).where(eq(schedules.id, scheduleId));
        if (scheduleRows.length === 0) {
          throw new GraphQLError('Schedule not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const schedule = scheduleRows[0];
        if (schedule.eventId !== eventId) {
          throw new GraphQLError('Event ID mismatch', { extensions: { code: 'BAD_REQUEST' } });
        }
        assertNoMonthSchedule([schedule]);

        const existingRows = await tx.select().from(calendarAdditions)
          .where(and(eq(calendarAdditions.userId, authUser.userId), eq(calendarAdditions.scheduleId, scheduleId)));

        if (existingRows.length > 0) {
          const existing = existingRows[0];
          if (existing.deletedAt === null) {
            // Remove from calendar: set deletedAt
            await tx.update(calendarAdditions)
              .set({ deletedAt: new Date() })
              .where(eq(calendarAdditions.id, existing.id));
            return { eventId, scheduleId, isAddedToCalendar: false };
          } else {
            // Re-add to calendar: clear deletedAt
            await tx.update(calendarAdditions)
              .set({ deletedAt: null })
              .where(eq(calendarAdditions.id, existing.id));
            return { eventId, scheduleId, isAddedToCalendar: true };
          }
        } else {
          // Insert new
          await tx.insert(calendarAdditions).values({
            userId: authUser.userId,
            eventId,
            scheduleId,
          });
          return { eventId, scheduleId, isAddedToCalendar: true };
        }
      });
    },
    setCalendarAdditions: async (_, { eventId, changes }, context) => {
      const authUser = requireAuth(context);

      if (changes.length > MAX_CALENDAR_ADDITION_CHANGES) {
        throw new GraphQLError(`At most ${MAX_CALENDAR_ADDITION_CHANGES} calendar changes per call.`, { extensions: { code: 'BAD_REQUEST' } });
      }

      // A schedule listed twice takes its last entry; Map keeps first-seen insertion order.
      const desired = new Map<string, boolean>();
      for (const change of changes) {
        desired.set(change.scheduleId, change.isAddedToCalendar);
      }
      const scheduleIds = [...desired.keys()];
      if (scheduleIds.length === 0) return [];

      return await db.transaction(async (tx) => {
        const scheduleRows = await tx.select({ id: schedules.id, eventId: schedules.eventId, datePrecision: schedules.datePrecision })
          .from(schedules)
          .where(inArray(schedules.id, scheduleIds));
        if (scheduleRows.length !== scheduleIds.length) {
          throw new GraphQLError('Schedule not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (scheduleRows.some((row) => row.eventId !== eventId)) {
          throw new GraphQLError('Event ID mismatch', { extensions: { code: 'BAD_REQUEST' } });
        }
        // Story 11.33: the whole call is refused, before any write, when one listed schedule is a month row.
        assertNoMonthSchedule(scheduleRows);

        const existingRows = await tx.select().from(calendarAdditions)
          .where(and(eq(calendarAdditions.userId, authUser.userId), inArray(calendarAdditions.scheduleId, scheduleIds)));
        const existingByScheduleId = new Map(existingRows.map((row) => [row.scheduleId, row]));

        const toInsert: { userId: string; eventId: string; scheduleId: string }[] = [];
        const toSoftDeleteIds: string[] = [];
        const toRestoreIds: string[] = [];
        for (const [scheduleId, isAdded] of desired) {
          const existing = existingByScheduleId.get(scheduleId);
          if (!existing) {
            // Removing something never added is a no-op, not a new (deleted) row.
            if (isAdded) toInsert.push({ userId: authUser.userId, eventId, scheduleId });
          } else if (isAdded && existing.deletedAt !== null) {
            toRestoreIds.push(existing.id);
          } else if (!isAdded && existing.deletedAt === null) {
            toSoftDeleteIds.push(existing.id);
          }
        }

        if (toInsert.length > 0) {
          await tx.insert(calendarAdditions).values(toInsert);
        }
        if (toRestoreIds.length > 0) {
          await tx.update(calendarAdditions).set({ deletedAt: null }).where(inArray(calendarAdditions.id, toRestoreIds));
        }
        if (toSoftDeleteIds.length > 0) {
          await tx.update(calendarAdditions).set({ deletedAt: new Date() }).where(inArray(calendarAdditions.id, toSoftDeleteIds));
        }

        return scheduleIds.map((scheduleId) => ({
          eventId,
          scheduleId,
          isAddedToCalendar: desired.get(scheduleId) as boolean,
        }));
      });
    },
    resolveScheduleTimezone: async (_, { scheduleId, timezone }, context) => {
      const authUser = requireAuth(context);

      if (!isValidIanaTimezone(timezone)) {
        throw new GraphQLError('Invalid IANA timezone.', {
          extensions: { code: 'BAD_REQUEST' }
        });
      }

      const scheduleRows = await db.select().from(schedules).where(eq(schedules.id, scheduleId));
      if (scheduleRows.length === 0) {
        throw new GraphQLError('Schedule not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const schedule = scheduleRows[0];
      if (schedule.timezoneStatus !== 'NEEDS_CLARIFICATION') {
        throw new GraphQLError('Schedule timezone is not pending clarification.', {
          extensions: { code: 'INVALID_STATE_TRANSITION' }
        });
      }

      const [updated] = await db.update(schedules)
        .set({
          timezone,
          timezoneStatus: 'RESOLVED',
          updatedAt: new Date(),
        })
        .where(eq(schedules.id, scheduleId))
        .returning();

      return {
        scheduleId: updated.id,
        timezone,
        timezoneStatus: 'RESOLVED' as const,
      };
    },
    registerFcmToken: async (_, { token }, context) => {
      // Turning push on is for moderators only (owner, 2026-12-25). `unregisterFcmToken` stays open: anyone may turn it off.
      const authUser = requireModerator(context);
      if (token.trim().length === 0 || token.length > MAX_FCM_TOKEN_LENGTH) {
        throw new GraphQLError('Invalid FCM token', { extensions: { code: 'BAD_REQUEST' } });
      }
      await db.insert(fcmTokens).values({
        token,
        userId: authUser.userId,
      }).onConflictDoUpdate({
        target: fcmTokens.token,
        set: {
          userId: authUser.userId,
          updatedAt: new Date(),
        },
      });
      return true;
    },
    unregisterFcmToken: async (_, { token }, context) => {
      const authUser = requireAuth(context);
      await db.delete(fcmTokens).where(
        and(
          eq(fcmTokens.token, token),
          eq(fcmTokens.userId, authUser.userId)
        )
      );
      return true;
    },
    updateUserTimezone: async (_, { timezone }, context) => {
      const authUser = requireAuth(context);
      if (!isValidIanaTimezone(timezone)) {
        throw new GraphQLError('Invalid IANA timezone.', {
          extensions: { code: 'BAD_REQUEST' }
        });
      }
      const current = await db.select({ timezone: users.timezone }).from(users)
        .where(eq(users.id, authUser.userId))
        .limit(1);
      if (current[0]?.timezone !== timezone) {
        await db.update(users).set({
          timezone,
          updatedAt: new Date(),
        }).where(eq(users.id, authUser.userId));
      }
      return true;
    },
    reportSystemError: async (_, { input }) => {
      const valid = validateReportSystemError(input);
      if (!valid) {
        throw new GraphQLError('Invalid reportSystemError input', {
          extensions: { code: 'BAD_REQUEST' }
        });
      }

      const env = loadBackendEnv();
      if (env.systemErrorAlertEmail) {
        try {
          // Public mutation: anyone can call it, so the alert address gets at most a fixed number of emails
          // per window. Over the budget, the report goes to the log only (CloudWatch) and the caller still gets
          // `true`: it must not learn the limit, and a failed sign-in still reports without error. A database
          // error here lands in the catch below, which also sends nothing: failing closed keeps a flood that
          // overloads the database from turning into a flood of emails.
          if (await takeAlertEmailBudget(REPORT_SYSTEM_ERROR_ALERT_KEY)) {
            await sendTemplatedEmail('SYSTEM_ERROR_ALERT', env.systemErrorAlertEmail, {
              source: input.source,
              message: input.message,
              context: input.context ?? 'None provided',
              timestamp: new Date().toISOString()
            });
          } else {
            console.error('[reportSystemError] alert email suppressed: budget for this window is spent', input);
          }
        } catch (err) {
          console.error('[reportSystemError] failed to send alert email', err, input);
        }
      } else {
        console.error('[reportSystemError] SYSTEM_ERROR_ALERT_EMAIL not configured; error not alerted', input);
      }

      return true;
    },
    submitCorrection: async (_, { eventId, proposedData: proposedInput, source, guardianPermissionConfirmed }, context) => {
      const authUser = requireAuth(context);
      // Story 17.3 (D7): every call counts, rejected submissions included; nothing is read or written over the cap.
      if (!(await takeUserActionSlot(authUser, SUBMIT_CORRECTION_OPERATION, SUBMIT_CORRECTION_LIMIT))) {
        throw new GraphQLError(CORRECTION_RATE_LIMITED_MESSAGE, { extensions: { code: 'RATE_LIMITED' } });
      }

      // The GraphQL input and the stored ProposedEventCorrection describe the same values but are
      // typed differently (string-literal unions vs enums, null vs undefined). AJV below is the
      // runtime gate, and rejected rows deliberately store the payload as received.
      const proposedData = proposedInput as unknown as ProposedEventCorrection;

      // 1. Look up event
      const eventRows = await db.select().from(events).where(eq(events.id, eventId));
      if (eventRows.length === 0) {
        throw new GraphQLError('Event not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const validationErrors: { field: string; message: string }[] = [];

      // 2. AJV pass
      const valid = validateProposedEventCorrection(proposedData);
      if (!valid && validateProposedEventCorrection.errors) {
        for (const error of validateProposedEventCorrection.errors) {
          const field = formatAjvInstancePath(error.instancePath, error.params?.missingProperty as string);
          validationErrors.push({
            field,
            message: error.message || 'Validation error'
          });
        }
      }

      // 3. Consistency pass (only if AJV passed)
      if (validationErrors.length === 0) {
        const consistencyErrors = validateCorrectionConsistency(proposedData);
        validationErrors.push(...consistencyErrors);
      }

      // 4. Schedule ownership check (only if AJV passed)
      if (validationErrors.length === 0) {
        const ids = proposedData.schedules.map((s) => s.id).filter((id: any): id is string => !!id);
        if (ids.length > 0) {
          const existingSchedules = await db.select()
            .from(schedules)
            .where(and(eq(schedules.eventId, eventId), inArray(schedules.id, ids)));
          const existingIds = new Set(existingSchedules.map((s) => s.id));

          proposedData.schedules.forEach((s, index: number) => {
            if (s.id && !existingIds.has(s.id)) {
              validationErrors.push({
                field: `schedules[${index}].id`,
                message: `Schedule ID "${s.id}" does not belong to this event`,
              });
            }
          });
        }
      }

      // 5. If rejected
      if (validationErrors.length > 0) {
        const [inserted] = await db.insert(corrections)
          .values({
            eventId,
            submittedByUserId: authUser.userId,
            proposedData,
            source,
            status: 'rejected',
            resolvedAt: new Date(),
          })
          .returning();

        return {
          ...inserted,
          createdAt: inserted.createdAt.toISOString(),
          resolvedAt: inserted.resolvedAt ? inserted.resolvedAt.toISOString() : null,
          validationErrors,
        };
      }

      // 6. If applied (inside transaction)
      // Story 3.6k (AC2, AC5): a keyword match against this correction's free-text
      // fields means the non-performer data is still applied immediately, but
      // performer names are suppressed and the correction is held as
      // 'awaiting_verification' rather than 'applied' pending guardian verification.
      const childrensDataMatch = matchesChildrensDataKeywordFilter(buildCorrectionClassificationText(proposedData));

      const correction = await db.transaction(async (tx) => {
        // Update event
        await tx.update(events)
          .set({
            eventName: proposedData.eventName,
            types: proposedData.types,
            categories: proposedData.categories,
            location: proposedData.location,
            // Keywords describe the location text: when the text changes they are cleared (a stale list must never drive a
            // search for the new place); when it is unchanged (ignoring case and surrounding spaces) they stay. Evaluated against
            // the row's old value.
            locationKeywords: sql`CASE WHEN lower(btrim(${events.location})) IS DISTINCT FROM lower(btrim(${proposedData.location})) THEN NULL ELSE ${events.locationKeywords} END`,
            organizerName: proposedData.organizerName || null,
            contactInfo: proposedData.contactInfo || null,
            description: proposedData.description || null,
            // Story 4.10 (AC5): three-state semantics — omitted `links` leaves the column
            // unchanged (protects AI-extracted links from a stale client); `[]` sanitizes to
            // `undefined` and `?? null` clears the column; a non-empty array fully replaces it.
            ...(proposedData.links !== undefined && { links: sanitizeEventLinks(proposedData.links) ?? null }),
            updatedAt: new Date(),
          })
          .where(eq(events.id, eventId));

        // Story 12.1 (AD-55, AC7): a correction that SETS `links` removes the registration options made from a link that is no longer
        // listed, and never adds one (it needs only a signed-in user, so it does not vouch for a link). Omitted `links` changes nothing.
        if (proposedData.links !== undefined) {
          await removeLinkOptionsNotListed(tx, eventId, proposedData.links ?? undefined);
        }

        // Update/insert schedules
        for (const s of proposedData.schedules) {
          // Story 11.13 (AD-58 Rule 2): the input's `isMainSchedule` is accepted for old clients and ignored; the refresh below derives it.
          const fields = {
            eventStartDate: s.eventStartDate,
            eventEndDate: s.eventEndDate || null,
            eventStartTime: s.eventStartTime || null,
            eventEndTime: s.eventEndTime || null,
            title: s.title || null,
            performers: childrensDataMatch ? null : (s.performers || null),
            location: s.location || null,
            ticketPrice: s.ticketPrice || null,
            updatedAt: new Date(),
          };

          if (s.id) {
            await tx.update(schedules)
              .set({
                ...fields,
                // Story 11.33 (AC 11, review rounds): a user who TYPES a date or a time states a day, so the precision becomes `day` only
                // when the start date, the end date, the start time or the end time differs from the stored row (a `month` row stores both
                // times null, so any typed time differs: the invariant "a month row has null times" cannot be broken by a correction). A
                // title or location edit of a `month` row (the form sends back its first and last day) leaves it `month`. A new row gets
                // `day` from the column default.
                datePrecision: sql`CASE WHEN ${schedules.eventStartDate} IS DISTINCT FROM ${fields.eventStartDate}::date OR ${schedules.eventEndDate} IS DISTINCT FROM ${fields.eventEndDate}::date OR ${schedules.eventStartTime} IS DISTINCT FROM ${fields.eventStartTime}::time OR ${schedules.eventEndTime} IS DISTINCT FROM ${fields.eventEndTime}::time THEN ${DATE_PRECISIONS[0]} ELSE ${schedules.datePrecision} END`,
                // Same rule as the event-level keywords above: cleared when this schedule's location text changes.
                locationKeywords: sql`CASE WHEN lower(btrim(${schedules.location})) IS DISTINCT FROM lower(btrim(${s.location || null})) THEN NULL ELSE ${schedules.locationKeywords} END`,
              })
              .where(and(eq(schedules.id, s.id), eq(schedules.eventId, eventId)));
          } else {
            await tx.insert(schedules)
              .values({
                ...fields,
                isMainSchedule: false,
                eventId,
                // Story 11.4 (AC 8, 19; owner 2026-12-14, gate item 8): a NEW row gets the title rule's stage with source `rule_v2`, only
                // while the stage switch is on; with it off the column defaults (`event`, `default`) apply. Existing rows keep their stage.
                ...(loadBackendEnv().stageWritesEnabled
                  ? { stage: classifyStage({ title: fields.title, startDate: fields.eventStartDate, endDate: fields.eventEndDate }), stageSource: 'rule_v2' as const }
                  : {}),
              });
          }
        }

        // Story 11.13: flags, the one main row and the highlight are derived from the stored rows, in this transaction.
        await refreshEventDerivedFields(tx, eventId);

        // Insert applied correction row
        const [inserted] = await tx.insert(corrections)
          .values({
            eventId,
            submittedByUserId: authUser.userId,
            proposedData,
            source,
            status: childrensDataMatch ? 'awaiting_verification' : 'applied',
            guardianPermissionConfirmed: guardianPermissionConfirmed ?? false,
            resolvedAt: new Date(),
          })
          .returning();

        return inserted;
      });

      return {
        ...correction,
        createdAt: correction.createdAt.toISOString(),
        resolvedAt: correction.resolvedAt ? correction.resolvedAt.toISOString() : null,
        validationErrors: [],
      };
    },
    extractEventDataFromUrl: async (_, { url }, context) => {
      const authUser = requireAuth(context);

      // Story 4.2b -- only the synchronous pre-checks run here (same branching, same error codes
      // as Story 4.2a). The Gemini call -- and the pre-AI face blur that must precede it -- runs
      // in the AI Lambda (process-manual-extraction-job.ts), which this mutation hands off to.

      // 1. Dual-lookup posts table
      const existingPostRows = await db
        .select()
        .from(posts)
        .where(or(eq(posts.postUrl, url), eq(posts.originalPostUrl, url)))
        .limit(1);

      if (existingPostRows.length > 0) {
        // Existing-post path
        const post = existingPostRows[0];
        // null = cleared for privacy; '' is a real, empty caption.
        if (post.content == null) {
          return {
            errorCode: 'EXTRACTION_FAILED',
            errorMessage: 'The source post content has been removed for privacy compliance.',
          };
        }
        // Story 17.3 (D5): the job start is the cost; refusals above spend no slot.
        if (!(await takeUserActionSlot(authUser, EXTRACT_FROM_URL_OPERATION, EXTRACT_FROM_URL_LIMIT))) {
          return { errorCode: 'RATE_LIMITED', errorMessage: EXTRACT_RATE_LIMITED_MESSAGE };
        }
        return startManualExtractionJob(authUser.userId, url, {
          message: {
            postId: post.id,
            accountId: post.accountId,
            content: post.content,
            imageUrl: post.imageUrl ?? undefined,
            postUrl: post.postUrl,
            publishedAt: post.publishedAt.toISOString(),
          },
          existingPostAccountId: post.accountId,
        });
      }

      // New-post path
      const platform = detectPlatformFromUrl(url);
      if (!platform) {
        return {
          errorCode: 'UNSUPPORTED_PLATFORM',
          errorMessage: 'This URL is not from a supported platform.',
        };
      }

      // NO_API_KEY Pre-Check
      const candidates = await fetchCandidateKeys('gemini', [authUser.userId]);
      const chosenKey = selectApiKey(candidates, 'TIER_1_USER_SPECIFIC');
      if (!chosenKey) {
        return {
          errorCode: 'NO_API_KEY',
          errorMessage: 'Contribute your own Gemini API key to use this feature.',
        };
      }

      // Story 17.3 (D5): the scrape is the cost; the slot comes before the lease, so a refused call claims nothing.
      if (!(await takeUserActionSlot(authUser, EXTRACT_FROM_URL_OPERATION, EXTRACT_FROM_URL_LIMIT))) {
        return { errorCode: 'RATE_LIMITED', errorMessage: EXTRACT_RATE_LIMITED_MESSAGE };
      }

      // FIND-110 -- one scrape of this URL at a time (shared with the moderator re-extract). A busy
      // lease means another request is fetching it right now; this one does not scrape again.
      const lease = await claimPostUrlScrape(url);
      if (!lease) {
        return {
          errorCode: 'SCRAPE_IN_PROGRESS',
          errorMessage: SCRAPE_IN_PROGRESS_MESSAGE,
        };
      }

      try {
        const adapter = getScraperAdapter(platform);
        let scrapedPost;
        try {
          scrapedPost = await adapter.getPostByUrl(url);
          if (!scrapedPost) {
            return {
              errorCode: 'SCRAPE_FAILED',
              errorMessage: 'Could not retrieve content from the provided URL.',
            };
          }
        } catch (err) {
          console.error(`Failed to scrape post from URL ${url}:`, err);
          return {
            errorCode: 'SCRAPE_FAILED',
            errorMessage: 'Could not retrieve content from the provided URL.',
          };
        }

        // AD-34 -- an unknown URL cannot be gated before the scrape, so the account it returned is
        // looked up now. A known personal / awaiting-classification account refuses the post: no
        // job is started and nothing the scrape returned is kept.
        if (!(await isOwnerAccountScrapable(platform, { username: scrapedPost.ownerUsername, ownerId: scrapedPost.ownerId }))) {
          return {
            errorCode: 'ACCOUNT_NOT_SCRAPABLE',
            errorMessage: ACCOUNT_NOT_SCRAPABLE_MESSAGE,
          };
        }

        return await startManualExtractionJob(authUser.userId, url, {
          message: {
            postId: randomUUID(),
            accountId: '',
            content: scrapedPost.content,
            imageUrl: scrapedPost.imageUrl ?? undefined,
            postUrl: scrapedPost.postUrl,
            publishedAt: scrapedPost.publishedAt,
            // BUG-099 -- the carousel slides after the cover; they were dropped here, so a correction
            // of a multi-slide post read the first image only.
            additionalImageUrls: scrapedPost.additionalImageUrls,
          },
        });
      } finally {
        await lease.release();
      }
    },
    previewPostReextraction: async (_, { postId, url }, context): Promise<any> => {
      const moderator = requireModerator(context);
      if ((postId ? 1 : 0) + (url ? 1 : 0) !== 1) {
        throw new GraphQLError('Provide exactly one of postId or url', { extensions: { code: 'BAD_REQUEST' } });
      }
      return startPostReextractionPreview(moderator.userId, { postId, url });
    },
    applyPostReextraction: async (_, { jobId }, context): Promise<any> => {
      const moderator = requireModerator(context);
      const applied = await applyPostReextraction(moderator.userId, jobId);
      if ('errorCode' in applied) return applied;
      return { summary: toGraphQLApplySummary(applied.summary) };
    },
    submitReport: async (_, { eventId, reason, details }, context): Promise<any> => {
      const authUser = requireAuth(context);
      const [existingEvent] = await db.select().from(events).where(eq(events.id, eventId));
      if (!existingEvent) {
        throw new GraphQLError('Event not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (reason === 'dangerous') {
        const existingReport = await db.select()
          .from(reports)
          .where(and(
            eq(reports.reporterUserId, authUser.userId),
            eq(reports.eventId, eventId),
            eq(reports.reason, 'dangerous'),
            eq(reports.moderatorIgnored, true)
          ));
        if (existingReport.length > 0) {
          throw new GraphQLError('This report has already been reviewed and will not be re-submitted.', {
            extensions: { code: 'REPORT_IGNORED' }
          });
        }
      }
      const [newReport] = await db.insert(reports).values({
        eventId,
        reporterUserId: authUser.userId,
        reason,
        details: details ?? null,
        status: 'pending',
      }).returning();

      if (reason === 'cancelled') {
        const cutoff = getCancelledReportWindowCutoff({ windowDays: DEFAULT_CANCELLED_REPORT_WINDOW_DAYS });
        const countRes = await db.select({
          count: sql<number>`count(distinct ${reports.reporterUserId})`
        })
        .from(reports)
        .where(
          and(
            eq(reports.eventId, eventId),
            eq(reports.reason, 'cancelled'),
            gte(reports.createdAt, cutoff)
          )
        );
        const uniqueCount = Number(countRes[0]?.count ?? 0);
        if (shouldSoftDeleteFromCancelledReports({
          uniqueReporterCount: uniqueCount,
          threshold: DEFAULT_CANCELLED_REPORT_THRESHOLD,
        })) {
          await db.update(events)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(eq(events.id, eventId));
        }
      }

      if (reason === 'dangerous') {
        await sendDangerousReportModeratorAlerts(existingEvent.eventName, existingEvent.id);
      }

      return {
        ...newReport,
        createdAt: newReport.createdAt.toISOString(),
        resolvedAt: newReport.resolvedAt ? newReport.resolvedAt.toISOString() : null,
      };
    },
    resolveReport: async (_, { id, outcome }, context): Promise<any> => {
      const moderator = requireModerator(context);
      const [report] = await db.select().from(reports).where(eq(reports.id, id));
      if (!report) {
        throw new GraphQLError('Report not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (report.status !== 'pending') {
        throw new GraphQLError('Report is already resolved', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }
      const [updated] = await db.update(reports).set({
        status: outcome,
        resolvedByModeratorId: moderator.userId,
        resolvedAt: new Date(),
      }).where(eq(reports.id, id)).returning();
      return {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
      };
    },
    ignoreSubsequentReports: async (_, { reportId }, context): Promise<any> => {
      requireModerator(context);
      const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
      if (!report) {
        throw new GraphQLError('Report not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (report.reason !== 'dangerous') {
        throw new GraphQLError('ignoreSubsequentReports only applies to dangerous-reason reports', {
          extensions: { code: 'BAD_REQUEST' },
        });
      }
      const [updated] = await db.update(reports).set({
        moderatorIgnored: true,
      }).where(eq(reports.id, reportId)).returning();
      return {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
      };
    },
    resolveReportsForEvent: async (_, { eventId }, context): Promise<any> => {
      const moderator = requireModerator(context);
      const [existingEvent] = await db.select().from(events).where(eq(events.id, eventId));
      if (!existingEvent) {
        throw new GraphQLError('Event not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }

      const updatedReports = await db.transaction(async (tx) => {
        if (existingEvent.deletedAt !== null) {
          await tx.update(events)
            .set({ deletedAt: null, updatedAt: new Date() })
            .where(eq(events.id, eventId));
        }

        const rows = await tx.update(reports)
          .set({
            status: 'dismissed',
            resolvedByModeratorId: moderator.userId,
            resolvedAt: new Date(),
          })
          .where(and(eq(reports.eventId, eventId), eq(reports.status, 'pending')))
          .returning();

        return rows;
      });

      return updatedReports.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      }));
    },
    restoreEvent: async (_, { id, action }, context, info) => {
      requireModerator(context);
      const existingRows = await db.select().from(events).where(eq(events.id, id));
      if (existingRows.length === 0) {
        throw new GraphQLError('Event not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Event is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        // Story 12.8 (AC 10): a takedown also hard-deletes the event's registration phones, in the same transaction; a later restore does
        // not bring them back (AD-55 Rule 2: the structured phone lives no longer than the event is visible).
        await db.transaction(async (tx) => {
          await tx.update(events)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(eq(events.id, id));
          await deleteRegistrationPhonesOfEvent(tx, id);
        });
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Event is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        // Story 3.6w (AC9) -- a merged event's restore path is not a plain soft-delete: every
        // favorite/calendar entry/link already repointed to the winner, so un-deleting it
        // through this generic mutation would leave it "active" but empty. Direct the caller to
        // undoEventMerge instead, which reverses the full repoint set.
        if (existing.mergedIntoEventId !== null) {
          throw new GraphQLError('This event was merged into another event. Use undoEventMerge to restore it.', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }
        await db.update(events)
          .set({ deletedAt: null, updatedAt: new Date() })
          .where(eq(events.id, id));
      } else {
        throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
      }

      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const rows = await db.select({
        ...requestedFields,
        id: events.id,
        postId: events.postId,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        durableThumbnailUrl: posts.durableThumbnailUrl,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        videoUrl: posts.videoUrl,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.id, id));

      return (rows[0]) || null;
    },
    // Story 3.6w (AC1, AC3) -- the suggested-match list's Accept/Reject action. The accept/reject
    // logic lives in `resolveSuggestedMatch` (AD-30 Rule 9), the one entry point every caller
    // shares; this resolver only opens the transaction, maps its typed errors to GraphQL codes and
    // shapes the response. ACCEPT merges the suggestion's eventId (the newly-ingested event) and
    // its candidateEventId (the existing event) through `mergeEvents`; the candidate is the winner,
    // except that a dated new event wins against a month-only stub candidate (Story 11.35 winner
    // rule, `chooseWinnerEventId`); REJECT is a recorded
    // dismissal with no merge side effects (AC3). Both run in one transaction with the suggestion
    // row locked, so a concurrent resolve cannot overwrite this one.
    resolveSuggestedEventMatch: async (_, { id, action, clues, note }, context, info) => {
      const moderator = requireModerator(context);

      let mergeId: string | null;
      let resolved: Awaited<ReturnType<typeof resolveSuggestedMatch>>;
      try {
        resolved = await db.transaction((tx) => resolveSuggestedMatch(tx, { id, action, moderatorId: moderator.userId, clues, note }));
        ({ mergeId } = resolved);
      } catch (err) {
        if (err instanceof SuggestedMatchNotFoundError) {
          throw new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
        }
        if (err instanceof SuggestedMatchNotPendingError || err instanceof EventMergeInvalidStateError) {
          throw new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        if (err instanceof SuggestedMatchInvalidActionError || err instanceof DedupDecisionClueError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }

      // Story 11.33 (AD-30 planned amendment 5): after the commit, a merge that gave the winner its first displayed `day` row notifies once
      // (the winner is an organizer-authored month teaser that a dated post just completed). Awaited (FIND-061); never fails the mutation.
      if (resolved.winnerEventId && resolved.gainedFirstDisplayedDayRow) {
        await notifyWinnerAfterMerge(resolved.winnerEventId);
      }

      const [updatedSuggestion] = await db.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.id, id));
      const eventsById = await batchEventRowsForIds(
        [updatedSuggestion.eventId, updatedSuggestion.candidateEventId],
        info,
        [
          ['suggestion', 'event'],
          ['suggestion', 'candidateEvent'],
        ]
      );

      return {
        suggestion: {
          id: updatedSuggestion.id,
          event: eventsById.get(updatedSuggestion.eventId) ?? null,
          candidateEvent: eventsById.get(updatedSuggestion.candidateEventId) ?? null,
          score: updatedSuggestion.score,
          status: updatedSuggestion.status,
          createdAt: updatedSuggestion.createdAt.toISOString(),
        },
        mergeId,
      };
    },
    // Story 3.6w (AC7) -- reverses a merge's full repoint set exactly, via the journal
    // mergeEvents wrote.
    undoEventMerge: async (_, { mergeId }, context, info) => {
      const moderator = requireModerator(context);

      let restoredEventId: string;
      try {
        restoredEventId = await db.transaction(async (tx) => {
          const restored = await undoEventMergeWrite(tx, mergeId, moderator.userId);
          return restored.id;
        });
      } catch (err) {
        if (err instanceof EventMergeNotFoundError) {
          throw new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
        }
        if (err instanceof EventMergeAlreadyUndoneError) {
          throw new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        throw err;
      }

      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const [restoredRow] = await db.select({
        ...requestedFields,
        id: events.id,
        postId: events.postId,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        durableThumbnailUrl: posts.durableThumbnailUrl,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        videoUrl: posts.videoUrl,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.id, restoredEventId));

      return (restoredRow) || null;
    },
    deleteEventPermanently: async (_, { id }, context) => {
      requireModerator(context);
      const existingRows = await db.select().from(events).where(eq(events.id, id));
      if (existingRows.length === 0) {
        throw new GraphQLError('Event not found', { extensions: { code: 'NOT_FOUND' } });
      }
      await db.delete(events).where(eq(events.id, id));
      return true;
    },
    resolveDefaultLocationChange: async (_, { id, action }, context): Promise<any> => {
      const moderator = requireModerator(context);
      
      const [reqRow] = await db.select()
        .from(defaultLocationChangeRequests)
        .where(eq(defaultLocationChangeRequests.id, id));

      if (!reqRow) {
        throw new GraphQLError('DefaultLocationChangeRequest not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }

      if (reqRow.status !== 'PENDING_REVIEW' && reqRow.status !== 'AWAITING_APPROVAL') {
        throw new GraphQLError('DefaultLocationChangeRequest is already resolved', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      if (reqRow.status === 'AWAITING_APPROVAL' && action !== 'APPROVE' && action !== 'REJECT') {
        throw new GraphQLError('An AWAITING_APPROVAL request must be APPROVEd or REJECTed, not ACCEPTed/REVERTed', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }
      if (reqRow.status === 'PENDING_REVIEW' && (action === 'APPROVE' || action === 'REJECT')) {
        throw new GraphQLError('A PENDING_REVIEW request must be ACCEPTed or REVERTed, not APPROVEd/REJECTed', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      const updatedRow = await db.transaction(async (tx) => {
        if (action === 'ACCEPT') {
          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'ACCEPTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();
          return updated;
        } else if (action === 'REVERT') {
          if (reqRow.previousLocation === null && reqRow.changeSource !== 'AI_INFERENCE') {
            throw new GraphQLError('Cannot revert change because previous location was not recorded', {
              extensions: { code: 'BAD_REQUEST' },
            });
          }

          await tx.update(socialMediaAccountProfiles)
            .set({
              defaultLocation: reqRow.previousLocation || null,
            })
            .where(eq(socialMediaAccountProfiles.id, reqRow.accountId));

          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'REVERTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();
          return updated;
        } else if (action === 'APPROVE') {
          // AWAITING_APPROVAL -> ACCEPTED is the one transition that actually applies newLocation
          // for the first time (PENDING_REVIEW's ACCEPTED above just keeps an already-applied value).
          await tx.update(socialMediaAccountProfiles)
            .set({ defaultLocation: reqRow.newLocation })
            .where(
              and(
                eq(socialMediaAccountProfiles.id, reqRow.accountId),
                isNull(socialMediaAccountProfiles.defaultLocation)
              )
            );

          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'ACCEPTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();

          await tx.update(defaultLocationChangeRequests)
            .set({ status: 'SUPERSEDED' })
            .where(
              and(
                eq(defaultLocationChangeRequests.accountId, reqRow.accountId),
                inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL']),
                ne(defaultLocationChangeRequests.id, id)
              )
            );

          return updated;
        } else if (action === 'REJECT') {
          // Never applied -- socialMediaAccountProfiles.defaultLocation is untouched.
          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'REJECTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();
          return updated;
        } else {
          throw new GraphQLError('Invalid action', {
            extensions: { code: 'BAD_REQUEST' },
          });
        }
      });

      return {
        ...updatedRow,
        previousLocation: formatLocationDetails(updatedRow.previousLocation),
        newLocation: formatLocationDetails(updatedRow.newLocation),
        createdAt: updatedRow.createdAt.toISOString(),
        reviewedAt: updatedRow.reviewedAt ? updatedRow.reviewedAt.toISOString() : null,
      };
    },
    resolveAccountTypeClassificationReview: async (_, { id, accountType }, context): Promise<any> => {
      const moderator = requireModerator(context);

      const [reqRow] = await db.select()
        .from(accountTypeClassificationReviews)
        .where(eq(accountTypeClassificationReviews.id, id));

      if (!reqRow) {
        throw new GraphQLError('AccountTypeClassificationReview not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }

      if (reqRow.reviewedAt !== null) {
        throw new GraphQLError('AccountTypeClassificationReview is already resolved', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      const updatedRow = await db.transaction(async (tx) => {
        const [updated] = await tx.update(accountTypeClassificationReviews)
          .set({
            resolvedAccountType: accountType,
            reviewedByModeratorId: moderator.userId,
            reviewedAt: new Date(),
          })
          .where(eq(accountTypeClassificationReviews.id, id))
          .returning();

        await tx.update(socialMediaAccountProfiles)
          .set({
            accountType,
            accountTypeStatus: 'CONFIRMED',
          })
          .where(eq(socialMediaAccountProfiles.id, reqRow.accountId));

        return updated;
      });

      // Part 3 (2026-10-20, infokonsermusik follow-up): today the first scrape after a
      // moderator resolves a classification only happens via a manual trigger or the next daily
      // batch. Start it here, after the resolution transaction has committed, using the same
      // gate (AD-34) and the same target shape/initial-window the subscribe-time cascade uses.
      // A failed trigger must never fail or roll back the resolution -- the daily batch is the
      // backstop -- so this is deliberately outside the transaction above and swallows its own
      // errors.
      if (isScrapableAccountType(accountType, 'CONFIRMED')) {
        try {
          const [refreshedProfile] = await db.select({
            id: socialMediaAccountProfiles.id,
            platform: socialMediaAccountProfiles.platform,
            accountId: socialMediaAccountProfiles.accountId,
            username: socialMediaAccountProfiles.username,
            scrapeTriggeredAt: socialMediaAccountProfiles.scrapeTriggeredAt,
            lastScrapedAt: socialMediaAccountProfiles.lastScrapedAt,
          })
            .from(socialMediaAccountProfiles)
            .where(eq(socialMediaAccountProfiles.id, reqRow.accountId));

          if (refreshedProfile) {
            const env = loadBackendEnv();
            const scrapeInProgressTimeoutHours = parseInt(env.scrapeInProgressTimeoutHours || '3', 10);
            const alreadyInProgress = computeIsScrapeInProgress(
              { scrapeTriggeredAt: refreshedProfile.scrapeTriggeredAt, lastScrapedAt: refreshedProfile.lastScrapedAt },
              scrapeInProgressTimeoutHours
            );

            if (!alreadyInProgress) {
              const { isInitialScrape, newerThan } = await decideInitialOrIncrementalNewerThan(refreshedProfile.id);
              await triggerFirstScrapeAfterModeratorResolutionSeam(
                {
                  profileId: refreshedProfile.id,
                  platform: refreshedProfile.platform as ScrapablePlatform,
                  accountId: refreshedProfile.accountId,
                  username: resolveScrapeHandle(refreshedProfile),
                  isInitialNewSubscription: isInitialScrape,
                },
                newerThan
              );
            }
          }
        } catch (err) {
          console.error(
            `[resolveAccountTypeClassificationReview] Failed to trigger first scrape for account ${reqRow.accountId} after moderator resolution:`,
            err
          );
        }
      }

      return {
        ...updatedRow,
        createdAt: updatedRow.createdAt.toISOString(),
        reviewedAt: updatedRow.reviewedAt ? updatedRow.reviewedAt.toISOString() : null,
      };
    },
    markSubscriptionViewed: async (_, { subscriptionId }, context) => {
      const authUser = requireAuth(context);
      const [updated] = await db.update(subscriptions)
        .set({ isNewlyAdded: false })
        .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, authUser.userId)))
        .returning();
      if (!updated) {
        throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
      }
      return formatSubscription(updated);
    },
    selectPostsForExtraction: async (_, { postIds }, context) => {
      // Manual post selection is for moderators only (owner, 2026-12-25).
      const authUser = requireModerator(context);

      if (postIds.length === 0) {
        return [];
      }

      // Quota check
      const keysRows = await db.select().from(apiKeys)
        .where(and(
          eq(apiKeys.userId, authUser.userId),
          eq(apiKeys.provider, 'gemini'),
          activeOnly(apiKeys)
        ));
      const env = loadBackendEnv();
      const cycleDays = env.apiKeyUsageCycleDays;
      const now = new Date();

      let used = 0;
      for (const row of keysRows) {
        const isElapsed = isCycleElapsed(row.usageCycleResetAt.toISOString(), cycleDays, now);
        used += isElapsed ? 0 : row.usageCount;
      }

      const limit = keysRows.length * env.geminiPostsPerKeyPerCycle;
      const remainingQuota = Math.max(0, limit - used);

      if (postIds.length > remainingQuota) {
        throw new GraphQLError('Selection exceeds remaining API quota', {
          extensions: { code: 'QUOTA_EXHAUSTED' }
        });
      }

      // Security Check: hold active subscriptions for all submitted post accounts
      const submitPosts = await db.select({ id: posts.id, accountId: posts.accountId })
        .from(posts)
        .where(inArray(posts.id, postIds));

      if (submitPosts.length !== postIds.length) {
        throw new GraphQLError('One or more posts not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const activeSubs = await db.select({ accountId: subscriptions.accountId })
        .from(subscriptions)
        .where(and(eq(subscriptions.userId, authUser.userId), activeOnly(subscriptions)));
      
      const subAccountIds = new Set(activeSubs.map(s => s.accountId));
      const postAccessAccountIds = await getPostAccessAccountIds(submitPosts);
      for (const post of submitPosts) {
        const reachableVia = postAccessAccountIds.get(post.id) ?? new Set([post.accountId]);
        if (![...reachableVia].some((id) => subAccountIds.has(id))) {
          throw new GraphQLError('No active subscription to this account', {
            extensions: { code: 'FORBIDDEN' }
          });
        }
      }

      const enqueueResults = await Promise.allSettled(
        // AD-52 Rule 6: a moderator's selection starts a failed post's attempts over.
        postIds.map((id: string) => enqueuePostForProcessing(id, { resetLedger: true }).then(() => id))
      );

      const succeededIds: string[] = [];
      const failures: { postId: string; error: unknown }[] = [];
      enqueueResults.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          succeededIds.push(result.value);
        } else {
          failures.push({ postId: postIds[index], error: result.reason });
        }
      });

      for (const failure of failures) {
        console.error('Failed to enqueue post for extraction', failure);
      }

      if (succeededIds.length === 0) {
        const err = failures[0]?.error;
        if (err instanceof PostAlreadyExtractedError) {
          throw new GraphQLError('Post has already been extracted', { extensions: { code: 'BAD_REQUEST' } });
        }
        if (err instanceof PostNotFoundError) {
          throw new GraphQLError('Post not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (err instanceof PostAlreadyQueuedError) {
          throw new GraphQLError('Post is already queued for extraction', { extensions: { code: 'CONFLICT' } });
        }
        throw err;
      }

      const updatedPosts = await withExtractionStatus(
        await db.select().from(posts).where(inArray(posts.id, succeededIds)),
        loadBackendEnv().postExtractionClaimTtlMinutes
      );
      return updatedPosts.map(p => ({
        ...p,
        publishedAt: p.publishedAt.toISOString(),
        extractionNextAttemptAt: p.extractionNextAttemptAt?.toISOString() ?? null
      }));
    },
    castVote: async (_, { input }, context) => {
      const authUser = requireAuth(context);
      
      let accountId = input.accountId;
      
      if (!accountId) {
        if (!input.platform || !input.handleOrUrl) {
          throw new GraphQLError('accountId or platform + handleOrUrl required', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        const platform = input.platform.toLowerCase();
        if (!isSupportedPlatform(platform)) {
          throw new GraphQLError('Unsupported platform', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        let lookupResult;
        try {
          lookupResult = await lookupAccountProfile(platform, input.handleOrUrl);
        } catch (err) {
          if (err instanceof ApifyRequestTimeoutError) {
            throw new GraphQLError(err.message, { extensions: { code: 'SCRAPE_TIMEOUT' } });
          }
          throw new GraphQLError('Failed to lookup account profile', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        if (!lookupResult) {
          throw new GraphQLError('Account profile lookup failed or account not found on platform', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        // STOPGAP (BUG-059): reuse a profile a user already created from a typed handle instead of
        // adding a numeric-keyed twin for the same platform account.
        const handleKeyedProfile = await findProfileByUsername(
          platform,
          lookupResult.username,
          { handleKeyedOnly: true }
        );
        const [profile] = handleKeyedProfile && handleKeyedProfile.accountId !== lookupResult.accountId
          ? [handleKeyedProfile]
          : await db.insert(socialMediaAccountProfiles)
          .values({
            platform: input.platform.toLowerCase(),
            accountId: lookupResult.accountId,
            username: lookupResult.username,
            displayName: lookupResult.displayName,
            profileImageUrl: lookupResult.profileImageUrl || null,
          })
          .onConflictDoUpdate({
            target: [socialMediaAccountProfiles.platform, socialMediaAccountProfiles.accountId],
            set: {
              username: lookupResult.username,
              displayName: lookupResult.displayName,
              profileImageUrl: lookupResult.profileImageUrl || null,
              updatedAt: new Date(),
            }
          })
          .returning();
          
        accountId = profile.id;
      } else {
        const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, accountId));
        if (!profile) {
          throw new GraphQLError('Social media account profile not found', { extensions: { code: 'NOT_FOUND' } });
        }
      }
      
      const existingVote = await db.select().from(accountVotes)
        .where(and(eq(accountVotes.userId, authUser.userId), eq(accountVotes.accountId, accountId)));

      let voteResult;
      if (existingVote.length > 0) {
        const vote = existingVote[0];
        if (vote.deletedAt !== null) {
          const [updated] = await db.update(accountVotes)
            .set({ deletedAt: null, createdAt: new Date() })
            .where(eq(accountVotes.id, vote.id))
            .returning();
          voteResult = { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
        } else {
          voteResult = { ...vote, createdAt: vote.createdAt.toISOString(), deletedAt: null };
        }
      } else {
        const [newVote] = await db.insert(accountVotes)
          .values({
            userId: authUser.userId,
            accountId: accountId,
          })
          .returning();
        voteResult = { ...newVote, createdAt: newVote.createdAt.toISOString(), deletedAt: null };
      }

      // Casting a vote is a "real demand" signal for discovery (Story 3.17, AC1) -- flip
      // isVerifiedForDiscovery false -> true via the same shared helper subscribeToAccount uses
      // (Story 3.16, AC4). Runs once, after the vote write and on all three outcomes (new vote /
      // reactivated vote / idempotent no-op): the flip is one-way, so it must never be committed
      // for a vote that failed to land. If this call fails after the vote persisted, a retry
      // takes the no-op branch above and re-runs it. The return value isn't needed here
      // (castVote returns the vote row, not the profile).
      await verifyAccountProfileForDiscovery(accountId);

      return voteResult;
    },
    withdrawVote: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      
      const existingVote = await db.select().from(accountVotes)
        .where(and(eq(accountVotes.id, id), eq(accountVotes.userId, authUser.userId)));
        
      if (existingVote.length === 0) {
        throw new GraphQLError('Vote not found', { extensions: { code: 'NOT_FOUND' } });
      }
      
      const vote = existingVote[0];
      if (action === 'DELETE') {
        if (vote.deletedAt !== null) {
          throw new GraphQLError('Vote has already been withdrawn', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(accountVotes)
          .set({ deletedAt: new Date() })
          .where(eq(accountVotes.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
      } else if (action === 'RESTORE') {
        if (vote.deletedAt === null) {
          throw new GraphQLError('Vote is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(accountVotes)
          .set({ deletedAt: null })
          .where(eq(accountVotes.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    createWidget: async (_, { input }, context) => {
      const authUser = requireAuth(context);

      if ((input.filters == null) === (input.expression == null)) {
        throw new GraphQLError('Provide exactly one of filters or expression.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      let storedValue: any = input.filters;
      if (input.expression) {
        const validation = validateFilterNode(input.expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        storedValue = { version: 2, expression: validation.node };
      } else if (typeof input.filters !== 'object' || input.filters === null) {
        throw new GraphQLError('Filters must be a valid JSON object', { extensions: { code: 'BAD_REQUEST' } });
      } else {
        assertValidFlatFilter(input.filters);
      }

      const [inserted] = await db.insert(widgets).values({
        ownerUserId: authUser.userId,
        filters: storedValue,
        displayMode: input.displayMode || 'CARD',
        theme: input.theme || 'LIGHT',
      }).returning();
      return { ...inserted, createdAt: inserted.createdAt.toISOString(), deletedAt: null };
    },
    updateWidget: async (_, { id, input }, context) => {
      const authUser = requireAuth(context);

      const [existing] = await db.select().from(widgets).where(and(eq(widgets.id, id), eq(widgets.ownerUserId, authUser.userId)));
      if (!existing) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }
      if (existing.deletedAt !== null) {
        throw new GraphQLError('Cannot update a deleted widget', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
      }

      // `!= null` (not `!== undefined`) so an explicit `null` -- which generated clients routinely
      // send for an unset optional -- counts as absent, exactly as `createWidget` already treats it.
      if (input.filters != null && input.expression != null) {
        throw new GraphQLError('Provide either filters or expression, not both, in the same call.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }

      const updateFields: any = {};
      if (input.expression != null) {
        const validation = validateFilterNode(input.expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        updateFields.filters = { version: 2, expression: validation.node };
      } else if (input.filters != null) {
        if (typeof input.filters !== 'object') {
          throw new GraphQLError('Filters must be a valid JSON object', { extensions: { code: 'BAD_REQUEST' } });
        }
        assertValidFlatFilter(input.filters);
        updateFields.filters = input.filters;
      }
      if (input.displayMode !== undefined) {
        updateFields.displayMode = input.displayMode;
      }
      if (input.theme !== undefined) {
        updateFields.theme = input.theme;
      }

      const [updated] = await db.update(widgets)
        .set(updateFields)
        .where(eq(widgets.id, id))
        .returning();
      return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
    },
    deleteWidget: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const [existing] = await db.select().from(widgets).where(and(eq(widgets.id, id), eq(widgets.ownerUserId, authUser.userId)));
      if (!existing) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }

      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Widget is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(widgets)
          .set({ deletedAt: new Date() })
          .where(eq(widgets.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Widget is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(widgets)
          .set({ deletedAt: null })
          .where(eq(widgets.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    registerEmbedDomain: async (_, { widgetId, pattern }, context) => {
      const authUser = requireAuth(context);
      
      const [widget] = await db.select().from(widgets).where(and(eq(widgets.id, widgetId), eq(widgets.ownerUserId, authUser.userId), activeOnly(widgets)));
      if (!widget) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }

      let cleanPattern = pattern.toLowerCase().trim().replace(/^https?:\/\//, '').split('/')[0];
      
      const isWildcard = cleanPattern.startsWith('*.');
      if (isWildcard) {
        const suffix = cleanPattern.slice(2);
        if (!suffix || suffix.includes('*')) {
          throw new GraphQLError('Invalid wildcard pattern format', { extensions: { code: 'BAD_REQUEST' } });
        }
        const parsed = parseTld(suffix, { allowPrivateDomains: true });
        const isPublicSuffix = parsed.publicSuffix === suffix;
        const isSharedHostingDomain = parsed.domain === suffix && parsed.publicSuffix && parsed.publicSuffix.includes('.');
        if (isPublicSuffix || parsed.domain === null || isSharedHostingDomain) {
          throw new GraphQLError(`Wildcard suffix "${suffix}" is a public suffix or shared hosting domain and is not allowed.`, { extensions: { code: 'BAD_REQUEST' } });
        }
      } else {
        if (cleanPattern.includes('*')) {
          throw new GraphQLError('Pattern cannot contain wildcards unless it starts with "*."', { extensions: { code: 'BAD_REQUEST' } });
        }
      }

      const [inserted] = await db.insert(embedDomains)
        .values({
          widgetId,
          pattern: cleanPattern,
        })
        .onConflictDoUpdate({
          target: [embedDomains.widgetId, embedDomains.pattern],
          set: {
            deletedAt: null,
          }
        })
        .returning();
      return { ...inserted, createdAt: inserted.createdAt.toISOString(), deletedAt: null };
    },
    deregisterEmbedDomain: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      
      const [existing] = await db.select({
        id: embedDomains.id,
        widgetId: embedDomains.widgetId,
        pattern: embedDomains.pattern,
        deletedAt: embedDomains.deletedAt,
        ownerUserId: widgets.ownerUserId,
      })
      .from(embedDomains)
      .innerJoin(widgets, eq(embedDomains.widgetId, widgets.id))
      .where(and(eq(embedDomains.id, id), eq(widgets.ownerUserId, authUser.userId)));

      if (!existing) {
        throw new GraphQLError('EmbedDomain not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }

      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Embed domain has already been deregistered', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(embedDomains)
          .set({ deletedAt: new Date() })
          .where(eq(embedDomains.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Embed domain is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(embedDomains)
          .set({ deletedAt: null })
          .where(eq(embedDomains.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    reprocessPayload: async (_, { payloadId, parserVersion }, context) => {
      requireModerator(context);

      // Verify payload exists
      const payloadRows = await db
        .select()
        .from(unprocessedScraperPayloads)
        .where(eq(unprocessedScraperPayloads.id, payloadId))
        .limit(1);

      if (!payloadRows.length || payloadRows[0].deletedAt) {
        return { success: false, message: 'Payload not found or already deleted' };
      }
      const payload = payloadRows[0];
      const payloadContext = payload.context as { source?: string; postUrl?: string | null };

      // Verify parser version exists
      const versionRows = await db
        .select()
        .from(parserVersionRegistry)
        .where(eq(parserVersionRegistry.version, parserVersion))
        .limit(1);

      if (!versionRows.length) {
        return { success: false, message: `Parser version ${parserVersion} not found in registry` };
      }
      const registeredVersion = versionRows[0];

      // A version registered for a different provider than this payload's can't
      // meaningfully reprocess it -- the mapping logic it names doesn't apply here.
      if (
        registeredVersion.source &&
        payloadContext.source &&
        registeredVersion.source !== payloadContext.source.toUpperCase()
      ) {
        return {
          success: false,
          message: `Parser version ${parserVersion} is registered for ${registeredVersion.source}, not ${payloadContext.source.toUpperCase()} (this payload's source)`,
        };
      }

      // Reprocessing means re-mapping the *actual* raw vendor output, not this row's
      // own rawPayload -- for a payload that failed AJV validation, rawPayload is
      // already the lossy, post-mapping candidate (see brightdata-record-mapper.ts),
      // not the real raw record, so re-mapping it would just reproduce the same
      // failure. The real raw output lives on the linked scraper_actor_runs row, and
      // replayActorRun already re-maps (with whatever the current mapper code does --
      // there's no per-version mapper to select between) and persists from it.
      if (!payload.scraperActorRunId) {
        return {
          success: false,
          message: 'This payload has no linked actor run to reprocess from (it predates actor-run audit-trail linking); re-scraping the account is the only option',
        };
      }

      const replayResult = await replayActorRun(payload.scraperActorRunId);
      if (!replayResult.success) {
        return { success: false, queueId: payload.scraperActorRunId, message: replayResult.message };
      }

      // A successful replay doesn't guarantee *this* payload's post specifically was
      // the one persisted -- its run may contain other records too -- so check directly
      // rather than trusting the run-level result.
      if (!payloadContext.postUrl) {
        return {
          success: false,
          queueId: payload.scraperActorRunId,
          message: `Actor run replayed (${replayResult.message}) but this payload has no postUrl to verify against`,
        };
      }

      const persistedPost = await db
        .select({ id: posts.id })
        .from(posts)
        .where(eq(posts.postUrl, payloadContext.postUrl))
        .limit(1);

      if (persistedPost.length === 0) {
        return {
          success: false,
          queueId: payload.scraperActorRunId,
          message: `Actor run replayed (${replayResult.message}) but this specific post still was not persisted -- it likely still fails validation`,
        };
      }

      await db
        .update(unprocessedScraperPayloads)
        .set({ deletedAt: new Date() })
        .where(eq(unprocessedScraperPayloads.id, payloadId));

      return {
        success: true,
        queueId: payload.scraperActorRunId,
        message: `Reprocessed successfully: ${replayResult.message}`,
      };
    },
    deleteUnprocessedPayload: async (_, { payloadId }, context) => {
      requireModerator(context);

      const result = await db
        .update(unprocessedScraperPayloads)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(unprocessedScraperPayloads.id, payloadId),
            activeOnly(unprocessedScraperPayloads)
          )
        )
        .returning({ id: unprocessedScraperPayloads.id });

      return result.length > 0;
    },
    replayActorRun: async (_, { actorRunId }, context) => {
      requireModerator(context);
      return replayActorRun(actorRunId);
    },
  },
  Query: {
    // Story 16.6 (AD-73) -- the caller's own ACTIVE filters by position, one SELECT. `limit` is the cap for a user and null for a moderator
    // (the role comes from the session: no extra statement). `[]` for a user with none.
    myScoutFilters: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await listScoutFilters(authUser.userId);
      return { items: rows.map(scoutFilterRowToGraphQL), limit: authUser.role === 'moderator' ? null : loadBackendEnv().maxScoutFiltersFreeUser };
    },
    // Story 16.5 (AD-74) -- the caller's own coming-soon entries, known ids only, in a fixed order. One SELECT.
    myFeatureInterests: async (_, __, context) => {
      const authUser = requireAuth(context);
      return listFeatureInterestIds(db, authUser.userId);
    },
    // Story 12.4 (AD-57 Rule 1, PRD FR132) -- public: the first-party `/go/` route reads it without a session. Takes only an opaque id, never
    // a URL; never says why an id is unavailable; carries no user identifier. Story 12.10: a destination that carries a phone number takes one
    // slot of the per-IP budget (`context.clientIp`) after every other check, and over budget gives RATE_LIMITED; `locale` is a closed value.
    resolveOutboundLink: async (_, { id, locale }: { id: string; locale?: RegistrationMessageLocale }, context) =>
      resolveOutboundLink(id, { clientIp: context.clientIp, locale }),
    // Story 12.4 (readiness G1-2, owner decision G4) -- the raw stored links for the correction dialog, any signed-in user. No existence oracle.
    eventLinksForCorrection: async (_, { eventId }, context) => {
      requireAuth(context);
      if (!UUID_PATTERN.test(eventId)) {
        return [];
      }
      const [row] = await db
        .select({ links: events.links })
        .from(events)
        .where(and(eq(events.id, eventId), activeOnly(events), isNull(events.mergedIntoEventId)))
        .limit(1);
      return row ? readStoredEventLinks(row.links) : [];
    },
    outboundLinkBlocks: async (_, { includeDeleted }, context) => {
      requireModerator(context);
      return (await listOutboundLinkBlocks(includeDeleted === true)).map(toOutboundLinkBlockResponse);
    },
    health: () => true,
    job: async (_, { id }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      return readJobById({ userId: authUser.userId, role: authUser.role }, id, { info });
    },
    myJobs: async (_, { filter, onlyEnded, first, after }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      const viewer: JobViewer = { userId: authUser.userId, role: authUser.role };
      assertJobsFilterAllowed(viewer, filter);
      const offset = decodeActorRunCursor(after);
      const page = await readMyJobsPage(
        viewer,
        { filter, onlyEnded, first, offset },
        { info, path: 'edges.node' },
        { wantsTotal: getRequestedFieldNames(info).has('totalCount') }
      );
      const edges = page.jobs.map((node, idx) => ({ node, cursor: encodeActorRunCursor(offset + idx + 1) }));
      return {
        edges,
        pageInfo: { hasNextPage: page.hasNextPage, endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null },
        totalCount: page.totalCount,
      };
    },
    activeJobs: async (_, { filter, subject, endedWithinMinutes }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      const viewer: JobViewer = { userId: authUser.userId, role: authUser.role };
      assertJobsFilterAllowed(viewer, filter);
      return readActiveJobs(viewer, { filter, subject, endedWithinMinutes }, { info });
    },
    jobsFinishedSinceLastOpened: async (_, __, context): Promise<number> => {
      const authUser = requireAuth(context);
      return countJobsFinishedSinceLastOpened(authUser.userId);
    },
    myAIEventFilters: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(aiEventFilters)
        .where(and(eq(aiEventFilters.ownerUserId, authUser.userId), activeOnly(aiEventFilters)))
        .orderBy(desc(aiEventFilters.createdAt));
      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
      }));
    },
    myReports: async (_, __, context): Promise<any> => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(reports)
        .where(eq(reports.reporterUserId, authUser.userId))
        .orderBy(desc(reports.createdAt));
      return rows.map(r => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      }));
    },
    reportedEvents: async (_, { status, reason }, context): Promise<any> => {
      requireModerator(context);
      const conditions: SQL[] = [];
      if (status) {
        conditions.push(eq(reports.status, status));
      }
      if (reason) {
        conditions.push(eq(reports.reason, reason));
      }
      const rows = await db.select()
        .from(reports)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(reports.createdAt));
      return rows.map(r => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      }));
    },
    moderatorPendingItemCount: async (_, __, context): Promise<number> => {
      requireModerator(context);
      // ONE statement, four scalar subqueries. This used to be four `db.select` calls in a
      // `Promise.all`; on the API's single pooled connection (`max: 1`, transaction pooler,
      // `prepare: false`) four queries in flight at once never returned, so the Lambda ran into
      // its 28 s timeout on most polls of the moderator badge (prod 2026-12-22..24, reproduced
      // against the pooler on 2026-12-24). Keep this a single round trip, or run the queries one
      // after another: never four or more concurrent queries on `db` (see
      // `_bmad-output/project-rules/backend-database.md`, "One connection per Lambda").
      // The last term is Story 3.6w (AC8, PRD amendment 2026-10-02): pending suggested event-match
      // rows (the "Duplicate Events" tab's own list) count toward this same combined total.
      const rows = (await db.execute(sql`
        select (
          (select count(*) from ${reports} where ${reports.status} = 'pending')
          + (select count(*) from ${defaultLocationChangeRequests} where ${defaultLocationChangeRequests.status} in ('PENDING_REVIEW', 'AWAITING_APPROVAL'))
          + (select count(*) from ${accountTypeClassificationReviews} where ${accountTypeClassificationReviews.reviewedAt} is null)
          + (select count(*) from ${eventMatchCandidates} where ${eventMatchCandidates.status} = 'pending')
        )::int as total
      `)) as unknown as Array<{ total: number }>;
      return Number(rows[0]?.total ?? 0);
    },
    pendingDefaultLocationChanges: async (_, __, context): Promise<any> => {
      requireModerator(context);
      const rows = await db.select()
        .from(defaultLocationChangeRequests)
        .where(inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL']))
        .orderBy(asc(defaultLocationChangeRequests.createdAt));

      return rows.map((r) => ({
        ...r,
        previousLocation: formatLocationDetails(r.previousLocation),
        newLocation: formatLocationDetails(r.newLocation),
        createdAt: r.createdAt.toISOString(),
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      }));
    },
    pendingAccountTypeClassificationReviews: async (_, __, context): Promise<any> => {
      requireModerator(context);
      const rows = await db.select()
        .from(accountTypeClassificationReviews)
        .where(isNull(accountTypeClassificationReviews.reviewedAt))
        .orderBy(asc(accountTypeClassificationReviews.createdAt));

      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      }));
    },
    myApiKeys: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(apiKeys)
        .where(and(eq(apiKeys.userId, authUser.userId), activeOnly(apiKeys)))
        .orderBy(desc(apiKeys.createdAt));
      return rows.map(row => formatApiKey(row));
    },
    mySubscriptions: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(subscriptions)
        .where(and(eq(subscriptions.userId, authUser.userId), activeOnly(subscriptions)))
        .orderBy(desc(subscriptions.createdAt));
      return rows.map(row => formatSubscription(row));
    },
    postsByAccount: async (_, { accountId, cursor, limit, onlyUnextracted, statuses }, context) => {
      const authUser = requireAuth(context);

      // Security Scope Check: Caller must have an active subscription to the account
      const subRows = await db.select({ id: subscriptions.id })
        .from(subscriptions)
        .where(and(
          eq(subscriptions.userId, authUser.userId),
          eq(subscriptions.accountId, accountId),
          activeOnly(subscriptions)
        ))
        .limit(1);

      if (subRows.length === 0) {
        throw new GraphQLError('No active subscription to this account', {
          extensions: { code: 'FORBIDDEN' }
        });
      }

      const qLimit = limit ?? 20;
      // Posts owned by the account, plus posts whose scrape ran under it but are stored under a
      // twin profile of the same platform account (see posts-associated-with-account.ts).
      const conditions = [postsAssociatedWithAccount(accountId)];
      // Manual extraction only lists posts still awaiting extraction (PRD 3.10); the filter runs in
      // SQL so cursor pages stay full instead of being thinned out by client-side hiding.
      if (onlyUnextracted) {
        conditions.push(eq(posts.isExtracted, false));
      }
      // PRD 3.10 status filter (multi-select). Omitted or empty means every status.
      const claimTtlMinutes = loadBackendEnv().postExtractionClaimTtlMinutes;
      if (Array.isArray(statuses) && statuses.length > 0) {
        conditions.push(postExtractionStatusCondition(statuses, claimTtlMinutes));
      }
      // Keyset cursor "<publishedAt ISO>|<post id>": id breaks ties between posts sharing a
      // timestamp so a page boundary never skips one. A bare ISO cursor (no "|") is still accepted.
      // The comparison uses typed column helpers: a Date interpolated into a raw sql`` template is
      // rejected by the postgres driver, which made every "next page" request fail.
      if (cursor) {
        const [cursorTime, cursorId] = cursor.split('|');
        const cursorDate = new Date(cursorTime);
        if (Number.isNaN(cursorDate.getTime())) {
          throw new GraphQLError('Invalid cursor', { extensions: { code: 'BAD_REQUEST' } });
        }
        conditions.push(
          cursorId
            ? or(lt(posts.publishedAt, cursorDate), and(eq(posts.publishedAt, cursorDate), lt(posts.id, cursorId)))!
            : lt(posts.publishedAt, cursorDate)
        );
      }

      const postsRows = await db.select()
        .from(posts)
        .where(and(...conditions))
        .orderBy(desc(posts.publishedAt), desc(posts.id))
        .limit(qLimit + 1);

      const hasMore = postsRows.length > qLimit;
      const items = hasMore ? postsRows.slice(0, qLimit) : postsRows;
      const lastItem = items[items.length - 1];
      const nextCursor = hasMore ? `${lastItem.publishedAt.toISOString()}|${lastItem.id}` : null;

      const itemsWithStatus = await withExtractionStatus(items, claimTtlMinutes);
      return {
        items: itemsWithStatus.map(p => ({
          ...p,
          publishedAt: p.publishedAt.toISOString(),
          extractionNextAttemptAt: p.extractionNextAttemptAt?.toISOString() ?? null
        })),
        nextCursor,
        hasMore
      };
    },
    extractionJob: async (_, { id }, context): Promise<any> => {
      const authUser = requireAuth(context);
      const job = await getManualExtractionJobStatus(id, authUser.userId);
      // A re-extract preview (AD-40) is read through `postReextractionPreview`, not as a correction.
      if (!job || job.mode === 'REEXTRACT_PREVIEW') {
        throw new GraphQLError('Extraction job not found', { extensions: { code: 'NOT_FOUND' } });
      }
      return job;
    },
    postReextractionPreview: async (_, { id }, context): Promise<any> => {
      const moderator = requireModerator(context);
      // Story 10.6: a preview lives on the engine job (`reextract-post`) or on a manual job; one read serves both.
      const job = await getReextractPreviewJobStatus(id, moderator.userId);
      if (!job) {
        throw new GraphQLError('Extraction job not found', { extensions: { code: 'NOT_FOUND' } });
      }
      // A correction job is read through `extractionJob`; its id here is a wrong id, in any state.
      if (job.mode !== 'REEXTRACT_PREVIEW') {
        throw new GraphQLError('Extraction job not found', { extensions: { code: 'NOT_FOUND' } });
      }
      const result = job.data as ReextractionPreviewResult | null;
      return {
        status: job.status,
        preview: result
          ? {
              ...result,
              // A job finished before BUG-099 shipped has no image counts: 0 of 0 shows no warning.
              imagesAvailable: result.imagesAvailable ?? 0,
              imagesSent: result.imagesSent ?? 0,
              // AD-40 Apply: offered while the extraction is still kept, unapplied, and young enough.
              applicable:
                job.status === 'SUCCEEDED' &&
                result.postStored &&
                Boolean(result.extracted) &&
                result.extracted!.events.length > 0 &&
                !result.applied &&
                Date.now() - (job.completedAt?.getTime() ?? 0) <= REEXTRACT_APPLY_WINDOW_MS,
              applied: result.applied ? toGraphQLApplySummary(result.applied) : null,
              groupingReason:
                result.groupingReason && isPostGroupingReason(result.groupingReason)
                  ? postGroupingReasonToGraphQL(result.groupingReason)
                  : null,
              // Story 12.1: a preview finished before the registration options existed has no field: served as an empty list.
              events: result.events.map((e) => ({ ...e, registrationOptions: e.registrationOptions ?? [], dedup: { ...e.dedup, tier: e.dedup.tier.toUpperCase() } })),
            }
          : null,
        errorCode: job.errorCode,
        errorMessage: job.errorMessage,
      };
    },
    myExtractionQuota: async (_, __, context) => {
      const authUser = requireAuth(context);

      const keysRows = await db.select().from(apiKeys)
        .where(and(
          eq(apiKeys.userId, authUser.userId),
          eq(apiKeys.provider, 'gemini'),
          activeOnly(apiKeys)
        ));

      const env = loadBackendEnv();
      const cycleDays = env.apiKeyUsageCycleDays;
      const now = new Date();

      let used = 0;
      for (const row of keysRows) {
        const isElapsed = isCycleElapsed(row.usageCycleResetAt.toISOString(), cycleDays, now);
        used += isElapsed ? 0 : row.usageCount;
      }

      const limit = keysRows.length * env.geminiPostsPerKeyPerCycle;
      const remaining = Math.max(0, limit - used);

      return {
        limit,
        used,
        remaining
      };
    },
    socialMediaAccountProfileByUsername: async (_, { platform, username }, context, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const row = await resolveProfileByUsername(platform, username, {
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      });

      const profile = row as SocialMediaAccountProfileParent | undefined;
      if (!profile) return null;

      if (profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }

      return profile;
    },
    mySettings: async (_, __, context) => {
      const authUser = requireAuth(context);
      const settings = await getOrCreateUserSettings(authUser.userId);
      return {
        ...settings,
        createdAt: settings.createdAt.toISOString(),
        updatedAt: settings.updatedAt.toISOString(),
      };
    },
    // Story 17.1 (AD-76 rule 1): what the API says about the caller's consent. The user id comes from the context only.
    myConsentStatus: async (_, __, context) => {
      const authUser = requireAuth(context);
      return readConsentStatus(authUser.userId);
    },
    previewLocation: async (_, { latitude, longitude, placeId }, context) => {
      requireAuth(context);

      const hasCoords = (latitude !== undefined && latitude !== null) && (longitude !== undefined && longitude !== null);
      const hasPlaceId = placeId !== undefined && placeId !== null;
      const hasPartialCoords = (latitude !== undefined && latitude !== null) || (longitude !== undefined && longitude !== null);

      if (hasPlaceId && hasPartialCoords) {
        throw new GraphQLError('Exactly one of coordinates or placeId is required', { extensions: { code: 'BAD_REQUEST' } });
      }
      if (!hasPlaceId && !hasCoords) {
        throw new GraphQLError('Exactly one of coordinates or placeId is required', { extensions: { code: 'BAD_REQUEST' } });
      }

      const resolved = hasPlaceId
        ? await resolveLocation({ kind: 'PLACE_ID', placeId })
        : await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: latitude as number, longitude: longitude as number } });

      return formatLocationDetails(resolved);
    },
    addressAutocomplete: async (_, { input }, context) => {
      requireAuth(context);
      return await getAddressPredictions(input);
    },
    myLocations: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(userLocations)
        .where(and(eq(userLocations.userId, authUser.userId), activeOnly(userLocations)))
        .orderBy(asc(userLocations.createdAt));

      return rows.map(row => ({
        ...row,
        locationDetails: formatLocationDetails(row.locationDetails),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }));
    },
    me: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select({
        id: users.id,
        email: users.email,
        role: users.role,
        timezone: users.timezone,
      }).from(users).where(eq(users.id, authUser.userId));

      if (rows.length === 0) {
        throw new Error('User not found');
      }
      return rows[0];
    },
    rankedVoteAccounts: async (_, { nearMe, locationPreferenceId }, context, info) => {
      const activeSubs = await db.select({ accountId: subscriptions.accountId })
        .from(subscriptions)
        .where(activeOnly(subscriptions));
      const excludedAccountIds = activeSubs.map(s => s.accountId);

      let userId: string | null = null;
      try {
        const authUser = requireAuth(context);
        userId = authUser.userId;
      } catch {
        // Not authenticated
      }

      let locationPref: typeof userLocations.$inferSelect | null = null;
      if (nearMe && locationPreferenceId && userId) {
        const [loc] = await db.select().from(userLocations)
          .where(and(eq(userLocations.id, locationPreferenceId), eq(userLocations.userId, userId), activeOnly(userLocations)));
        if (loc) {
          locationPref = loc;
        }
      }

      const conditions = [activeOnly(accountVotes)];
      if (excludedAccountIds.length > 0) {
        conditions.push(notInArray(accountVotes.accountId, excludedAccountIds));
      }

      let rows;
      if (locationPref) {
        const callerLat = locationPref.latitude;
        const callerLng = locationPref.longitude;
        const callerRadiusKm = locationPref.radius / 1000;

        const distanceSql = sql`6371 * acos(LEAST(1, GREATEST(-1,
          cos(radians(${callerLat})) * cos(radians(${userLocations.latitude})) *
          cos(radians(${userLocations.longitude}) - radians(${callerLng})) +
          sin(radians(${callerLat})) * sin(radians(${userLocations.latitude}))
        )))`;

        const voterWeights = db.select({
          userId: userLocations.userId,
          weight: sql<number>`MAX(CASE WHEN ${distanceSql} <= ${callerRadiusKm} THEN 10 ELSE 1 END)`.as('weight')
        })
        .from(userLocations)
        .where(activeOnly(userLocations))
        .groupBy(userLocations.userId)
        .as('voter_weights');

        rows = await db.select({
          accountId: accountVotes.accountId,
          voteCount: sql<number>`count(${accountVotes.id})::int`,
          weightedScore: sql<number>`SUM(COALESCE(${voterWeights.weight}, 1))::int`,
          userVoteId: userId ? sql<string | null>`MAX(CASE WHEN ${accountVotes.userId} = ${userId} THEN ${accountVotes.id}::text ELSE NULL END)` : sql<string | null>`NULL`,
        })
        .from(accountVotes)
        .leftJoin(voterWeights, eq(accountVotes.userId, voterWeights.userId))
        .where(and(...conditions))
        .groupBy(accountVotes.accountId)
        .orderBy(desc(sql`SUM(COALESCE(${voterWeights.weight}, 1))`), desc(sql`count(${accountVotes.id})`));
      } else {
        rows = await db.select({
          accountId: accountVotes.accountId,
          voteCount: sql<number>`count(${accountVotes.id})::int`,
          userVoteId: userId ? sql<string | null>`MAX(CASE WHEN ${accountVotes.userId} = ${userId} THEN ${accountVotes.id}::text ELSE NULL END)` : sql<string | null>`NULL`,
        })
        .from(accountVotes)
        .where(and(...conditions))
        .groupBy(accountVotes.accountId)
        .orderBy(desc(sql`count(${accountVotes.id})`));
      }

      const result = [];
      for (const row of rows) {
        const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, row.accountId));
        // Demand-gated discovery (Story 3.17, AC1): exclude a profile that hasn't yet earned
        // isVerifiedForDiscovery from this broad ranked-discovery surface.
        if (profile && profile.isVerifiedForDiscovery) {
          if (profile.defaultLocation) {
            profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
          }
          result.push({
            profile: profile,
            voteCount: row.voteCount,
            userVoteId: row.userVoteId,
          });
        }
      }
      return result;
    },
    voteRegionBreakdown: async (_, { accountId }, context) => {
      const votes = await db.select({
        userId: accountVotes.userId,
        latitude: userLocations.latitude,
        longitude: userLocations.longitude,
        locationDetails: userLocations.locationDetails,
      })
      .from(accountVotes)
      .leftJoin(userLocations, and(eq(accountVotes.userId, userLocations.userId), activeOnly(userLocations)))
      .where(and(eq(accountVotes.accountId, accountId), activeOnly(accountVotes)));

      const voterLocationsMap = new Map<string, { latitude: number; longitude: number; city?: string; province?: string }>();
      for (const row of votes) {
        if (row.latitude !== null && row.longitude !== null && !voterLocationsMap.has(row.userId)) {
          const details = row.locationDetails;
          voterLocationsMap.set(row.userId, {
            latitude: row.latitude,
            longitude: row.longitude,
            city: details?.city,
            province: details?.province,
          });
        }
      }

      const bucketsMap = new Map<string, number>();
      for (const [_, loc] of voterLocationsMap.entries()) {
        let city = loc.city;
        let province = loc.province;
        if (!city || !province) {
          const resolved = await resolveAdminRegion({ latitude: loc.latitude, longitude: loc.longitude });
          city = resolved.city;
          province = resolved.province;
        }

        if (city && province && city !== 'Unknown' && province !== 'Unknown') {
          const label = `${city}, ${province}`;
          bucketsMap.set(label, (bucketsMap.get(label) || 0) + 1);
        }
      }

      const result = [];
      for (const [label, count] of bucketsMap.entries()) {
        if (count >= 5) {
          result.push({ label, voterCount: count });
        }
      }

      return result;
    },
    votedAccountSuggestions: async (_, { query }, context) => {
      const authUser = requireAuth(context);

      const activeSubs = await db.select({ accountId: subscriptions.accountId })
        .from(subscriptions)
        .where(activeOnly(subscriptions));
      const excludedAccountIds = activeSubs.map(s => s.accountId);

      const conditions = [activeOnly(accountVotes), eq(socialMediaAccountProfiles.isVerifiedForDiscovery, true)];
      if (excludedAccountIds.length > 0) {
        conditions.push(notInArray(accountVotes.accountId, excludedAccountIds));
      }

      const profileConditions = [];
      if (query) {
        profileConditions.push(
          or(
            ilike(socialMediaAccountProfiles.username, `%${query}%`),
            ilike(socialMediaAccountProfiles.displayName, `%${query}%`),
            ilike(socialMediaAccountProfiles.platform, `%${query}%`)
          )
        );
      }

      const votesQuery = db.select({
        accountId: accountVotes.accountId,
        voteCount: sql<number>`count(${accountVotes.id})::int`,
        userVoteId: sql<string | null>`MAX(CASE WHEN ${accountVotes.userId} = ${authUser.userId} THEN ${accountVotes.id}::text ELSE NULL END)`,
      })
      .from(accountVotes)
      .innerJoin(socialMediaAccountProfiles, eq(accountVotes.accountId, socialMediaAccountProfiles.id))
      .where(and(
        ...conditions,
        ...(profileConditions.length > 0 ? profileConditions : [])
      ))
      .groupBy(accountVotes.accountId)
      .orderBy(desc(sql`count(${accountVotes.id})`));

      const rows = await votesQuery;

      const result = [];
      for (const row of rows) {
        const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, row.accountId));
        if (profile) {
          if (profile.defaultLocation) {
            profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
          }
          result.push({
            profile: profile,
            voteCount: row.voteCount,
            userVoteId: row.userVoteId,
          });
        }
      }
      return result;
    },
    myWidgets: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(widgets).where(and(eq(widgets.ownerUserId, authUser.userId), activeOnly(widgets)));
      return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null }));
    },
    // Public (Story 6.5a AC6): reads only the columns `PublicWidget` exposes, so the owner never leaves the database.
    widgetById: async (_, { id }) => {
      const [row] = await db
        .select({ id: widgets.id, filters: widgets.filters, displayMode: widgets.displayMode, theme: widgets.theme, createdAt: widgets.createdAt })
        .from(widgets)
        .where(and(eq(widgets.id, id), activeOnly(widgets)));
      return row ? { ...row, createdAt: row.createdAt.toISOString() } : null;
    },
    embedDomainsForWidget: async (_, { widgetId }, context) => {
      const authUser = requireAuth(context);
      const [widget] = await db.select().from(widgets).where(and(eq(widgets.id, widgetId), eq(widgets.ownerUserId, authUser.userId), activeOnly(widgets)));
      if (!widget) {
        throw new GraphQLError('Widget not found or unauthorized', { extensions: { code: 'NOT_FOUND' } });
      }
      const rows = await db.select().from(embedDomains).where(and(eq(embedDomains.widgetId, widgetId), activeOnly(embedDomains)));
      return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null }));
    },
    isOriginAllowedForWidget: async (_, { widgetId, origin }) => {
      const cleanOrigin = origin.toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      const activePatterns = await db.select().from(embedDomains).where(and(eq(embedDomains.widgetId, widgetId), activeOnly(embedDomains)));
      
      for (const row of activePatterns) {
        const pattern = row.pattern.toLowerCase();
        if (pattern.startsWith('*.')) {
          const suffix = pattern.slice(2);
          if (cleanOrigin === suffix || cleanOrigin.endsWith('.' + suffix)) {
            return true;
          }
        } else {
          if (pattern === cleanOrigin) {
            return true;
          }
        }
      }
      return false;
    },
    events: async (_, { query, filter, expression, limit, offset, perDayLimit, includeSoftDeleted, includeMyArchived, timezone: timezoneArg, history, historyCursor }, context, info) => {
      // Story 15.3 (AD-68 rule 4): the History read is an early branch; the list path below is untouched. Arguments are checked before any
      // database read, then `requireAuth` (a top-level call, so the auth ratchet keeps `Query.events` optional-auth), then it returns.
      if (history === true || historyCursor != null) {
        const badHistoryInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
        if (history !== true) throw badHistoryInput('historyCursor needs history: true.');
        if (query != null || filter != null || expression != null || perDayLimit != null || includeSoftDeleted != null || includeMyArchived != null
          || (offset != null && offset !== 0)) {
          throw badHistoryInput('history: true takes only limit and historyCursor.');
        }
        const historyLimit = limit ?? DISCOVERY_PAGE_LIMIT_MAX;
        if (!Number.isInteger(historyLimit) || historyLimit < 1 || historyLimit > DISCOVERY_PAGE_LIMIT_MAX) {
          throw badHistoryInput(`limit must be between 1 and ${DISCOVERY_PAGE_LIMIT_MAX}.`);
        }
        const cursor = historyCursor != null ? parseViewHistoryCursor(historyCursor) : null;
        if (historyCursor != null && !cursor) throw badHistoryInput('historyCursor must be <ISO 8601 UTC time>|<event id>.');
        const authUser = requireAuth(context);
        const requestedItemFields = getRequestedFieldNames(info, 'items');
        return readViewHistoryPage({
          userId: authUser.userId,
          now: resolveRequestNow(context),
          limit: historyLimit,
          cursor,
          items: {
            select: (fieldMap) => buildOptimizedDrizzleSelect(events, info, {
              path: 'items',
              dependencies: EVENT_FIELD_DEPENDENCIES,
              virtualFields: {
                isFavorited: fieldMap.isFavorited,
                favoriteCount: fieldMap.favoriteCount,
                isAddedToCalendar: fieldMap.isAddedToCalendar,
              },
            }),
            hydrate: async (items) => {
              if (requestedItemFields.has('schedules') && items.length > 0) {
                const schedulesByEvent = await batchScheduleRowsForEvents({ eventIds: items.map((i) => i.id), info, path: ['items', 'schedules'] });
                for (const item of items) {
                  item.schedules = schedulesByEvent.get(item.id) ?? [];
                }
              }
              await attachHighlightItems(items as HighlightRow[], requestsHighlight(requestedItemFields));
            },
          },
        });
      }
      if (filter && expression) {
        throw new GraphQLError('Provide either the flat filter or the expression, not both.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }
      // Story 11.22 (BUG-097, G1-2): the viewer's zone, sent by the page, decides "today". A
      // non-null value must be a valid IANA zone; null/absent falls back below.
      if (timezoneArg != null && !isValidIanaTimezone(timezoneArg)) {
        throw new GraphQLError('Invalid IANA timezone.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }
      const hasFavoritedEqTrue = (condition: QueryCondition | undefined): boolean => {
        if (!condition) {
          return false;
        }
        if ('conditions' in condition) {
          return condition.conditions.some(hasFavoritedEqTrue);
        }
        return condition.field === 'isFavorited' && condition.operator === 'eq' && condition.value === true;
      };

      const hasWithinRadiusCondition = (condition: QueryCondition | undefined): boolean => {
        if (!condition) return false;
        if ('conditions' in condition) return condition.conditions.some(hasWithinRadiusCondition);
        return condition.operator === 'withinRadius';
      };

      // Story 1.i1h (Task 4.1, AC6) — collects every exact schedule-date pinned by the
      // (already-merged) condition tree, i.e. an `overlaps` on `scheduleDateRange` whose
      // `from === to`. The caller only uses the result when it holds exactly *one* distinct
      // date: the ORDER BY tie-break it enables is only sound when the entire result set
      // provably shares one date, and an ambiguous tree (two different exact dates) must not
      // silently pick one. The week-level fetch's own `{from: weekStart, to: weekEnd}`
      // overlap is deliberately not "exact" and contributes nothing, so that caller's ordering
      // is untouched. Mirrors the `hasWithinRadiusCondition`/`hasFavoritedEqTrue` walkers above.
      const collectExactDates = (condition: QueryCondition | undefined, found: Set<string>): void => {
        if (!condition) return;
        if ('conditions' in condition) {
          // Story 9.3 -- an exact date pinned *inside* a negation is excluded by the filter, not
          // positively pinned by it, so it must never reach the calendar-view ORDER BY tie-break
          // this collector feeds. Reachable now that `Query.events`'s new `expression` argument
          // can produce a `'not'`-operator group wrapping a `dateRange`/`dayOfWeek` leaf.
          // Epic 9 review (P18): the same holds for an `or` -- `OR(dateRange TODAY, keyword jazz)`
          // matches events on other dates, so one branch's exact date does not pin the result set.
          if (condition.operator !== 'and') return;
          for (const child of condition.conditions) {
            collectExactDates(child, found);
          }
          return;
        }
        if (condition.field !== 'scheduleDateRange' || condition.operator !== 'overlaps') {
          return;
        }
        const value = condition.value as { from?: unknown; to?: unknown } | null | undefined;
        if (value && typeof value.from === 'string' && value.from === value.to) {
          found.add(value.from);
        }
      };

      // Create field map for DSL
      // Check auth silently for filter correlations
      let userId: string | null = null;
      try {
        const authUser = eventsAuthProbe(context);
        userId = authUser.userId;
      } catch (err) {
        // Public events query: swallow only UNAUTHENTICATED errors from the
        // silent auth probe. Any other error is a genuine failure and must
        // propagate instead of being hidden.
        if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
          throw err;
        }
      }

      let hidePastEventsAfterDays = DEFAULT_HIDE_PAST_EVENTS_AFTER_DAYS;
      if (userId) {
        const settings = await getOrCreateUserSettings(userId);
        hidePastEventsAfterDays = settings.hidePastEventsAfterDays;
      }

      // The one captured `now` for this request. `buildDefaultEventVisibilityConditions` and the
      // `isPastEvent` expression below both take their cutoff from this instant, in each
      // schedule's own timezone (BUG-096, `buildPastCutoffDateSql`), so they stay complements.
      // Story 0.i5d Task 3: allow tests to pin `now` via `context.now` so the TODAY
      // temporal-filter's `!ended` boundary can be asserted deterministically against the
      // shared `ended-cases` fixture. Only honored in test builds -- never exposed as GraphQL
      // input, so this cannot be influenced by a real client request.
      const now = resolveRequestNow(context);
      const pastCutoff = { instant: now.toISOString(), hidePastEventsAfterDays };

      // Story 11.22 (AC 14): the viewer's zone = the argument; when it is absent, for a signed-in
      // user the stored `users.timezone` (one select, issued ONLY when the argument is absent: no
      // new unconditional secondary query on this hot endpoint); then Asia/Jakarta. The same
      // `resolveViewerTimezone` the pages call, so the order cannot drift.
      let storedTimezone: string | null = null;
      if (timezoneArg == null && userId) {
        const storedRows = await db.select({ timezone: users.timezone }).from(users)
          .where(eq(users.id, userId))
          .limit(1);
        storedTimezone = storedRows[0]?.timezone ?? null;
      }
      const viewerTimezone = resolveViewerTimezone({ requested: timezoneArg, stored: storedTimezone });

      // Story 2.7 — the display/sort key uses the next-upcoming schedule,
      // defined as one whose (end ?? start) date is today or later, counted on the VIEWER's
      // day (Story 11.22; it was the UTC date), picked by the earliest start date, falling back
      // to the main schedule.
      const today = resolveTodayISO(now, viewerTimezone);

      // Story 0.36 AC7: pass the same `now` explicitly so isPastEvent (above) and the
      // default-visibility gate always agree on the same instant within this request,
      // instead of buildDefaultEventVisibilityConditions defaulting to its own new Date().
      const defaultVisibilityConditions = buildEventListVisibilityConditions({ hidePastEventsAfterDays, userId, now });

      let baseQuery = query;
      if (filter) {
        try {
          const filterQuery = buildEventsQueryCondition({ filter, currentDate: now, timezone: viewerTimezone });
          if (filterQuery) {
            if (baseQuery) {
              baseQuery = {
                operator: 'and',
                conditions: [baseQuery, filterQuery],
              };
            } else {
              baseQuery = filterQuery;
            }
          }
        } catch (err) {
          throw new GraphQLError((err as Error).message, { extensions: { code: 'BAD_REQUEST' } });
        }
      }
      if (expression) {
        const validation = validateFilterNode(expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        try {
          const expressionQuery = compileFilterNodeToQueryCondition(validation.node, { currentDate: now, timezone: viewerTimezone });
          if (expressionQuery) {
            if (baseQuery) {
              baseQuery = {
                operator: 'and',
                conditions: [baseQuery, expressionQuery],
              };
            } else {
              baseQuery = expressionQuery;
            }
          }
        } catch (err) {
          throw new GraphQLError((err as Error).message, { extensions: { code: 'BAD_REQUEST' } });
        }
      }

      if (hasWithinRadiusCondition(baseQuery as QueryCondition | undefined) && userId === null) {
        requireAuth(context);
      }

      let resolvedQuery = baseQuery;
      if (userId && hasWithinRadiusCondition(baseQuery as QueryCondition | undefined)) {
        const locationRows = await db.select({
          id: userLocations.id,
          latitude: userLocations.latitude,
          longitude: userLocations.longitude,
        }).from(userLocations).where(eq(userLocations.userId, userId));
        
        const locationsById = new Map(locationRows.map(r => [r.id, { latitude: r.latitude, longitude: r.longitude }]));
        try {
          resolvedQuery = resolveWithinRadiusConditions(baseQuery as QueryCondition, locationsById);
        } catch (err) {
          if (err instanceof UnknownLocationPreferenceError) {
            throw new GraphQLError('Location not found', { extensions: { code: 'NOT_FOUND' } });
          }
          if (err instanceof InvalidUserLocationInputError) {
            throw new GraphQLError((err as Error).message, { extensions: { code: 'BAD_REQUEST' } });
          }
          throw err;
        }
      }

      // The field map of the DSL, shared with `Query.discovery` (Story 15.4, AD-64 rule 1).
      const fieldMap = buildEventFieldMap({ userId, pastCutoff });

      let mergedCondition: QueryCondition;
      let whereClause;
      if (includeMyArchived === true) {
        requireAuth(context);
        const forcedHiddenCondition: QueryCondition = {
          operator: 'or',
          conditions: [
            { field: 'isPastEvent', operator: 'eq', value: true },
            { field: 'isHiddenByModeration', operator: 'eq', value: true },
            { field: 'isReportedByCurrentUser', operator: 'eq', value: true },
          ],
        };
        const forcedConnectionCondition: QueryCondition = {
          operator: 'or',
          conditions: [
            { field: 'isFavorited', operator: 'eq', value: true },
            { field: 'isAddedToCalendar', operator: 'eq', value: true },
            { field: 'isFromSubscribedAccount', operator: 'eq', value: true },
          ],
        };
        const finalCondition: QueryCondition = {
          operator: 'and',
          conditions: [
            ...(resolvedQuery ? [resolvedQuery as QueryCondition] : []),
            forcedHiddenCondition,
            forcedConnectionCondition,
          ],
        };
        mergedCondition = finalCondition;
        whereClause = buildDrizzleWhere(finalCondition, fieldMap);
      } else {
        const finalCondition: QueryCondition = {
          operator: 'and',
          conditions: [
            ...(resolvedQuery ? [resolvedQuery as QueryCondition] : []),
            ...defaultVisibilityConditions,
          ],
        };
        mergedCondition = finalCondition;
        whereClause = buildDrizzleWhere(finalCondition, fieldMap);

        if (includeSoftDeleted === true) {
          requireModerator(context);
        } else {
          whereClause = whereClause ? and(whereClause, activeOnly(events)) : activeOnly(events);
        }
      }
      
      const qLimit = Math.min(limit ?? 1000, 1000);
      const qOffset = offset ?? 0;
      const sortByFavoritedAt = Boolean(userId) && hasFavoritedEqTrue(query as QueryCondition | undefined);

      const requestedFields = buildOptimizedDrizzleSelect(events, info, {
        path: 'items',
        // Story 1.3j (AC1, AD-17 Rule 1) — computed/virtual fields resolved during the
        // parent-row select instead of per-row field resolvers. Each expression is emitted
        // only when its GraphQL field is actually requested. `isFavorited`/`isAddedToCalendar`
        // reuse the exact `fieldMap` EXISTS expressions (previously used only for WHERE
        // filtering); `favoriteCount` is the new correlated-subquery count added above.
        dependencies: EVENT_FIELD_DEPENDENCIES,
        virtualFields: {
          isFavorited: fieldMap.isFavorited,
          favoriteCount: fieldMap.favoriteCount,
          isAddedToCalendar: fieldMap.isAddedToCalendar,
        },
      });
      // Story 16.3 (AD-71 rule 7): the catalogue version, read ONLY when asked, as its own awaited statement placed AFTER every argument
      // check and throw of this resolver (BAD_REQUEST, BAD_USER_INPUT, NOT_FOUND, requireAuth, requireModerator: an invalid request never
      // spends a statement on the single connection) and BEFORE the first statement that reads events, schedules or posts for the list
      // (never in a Promise.all: READ COMMITTED, so the search sees at least what the version counted and the error is always a needless
      // rebuild, never a missed change). A failed read is `null`, the list still returns.
      const catalogueVersion = getRequestedFieldNames(info).has('catalogueVersion') ? await readCatalogueVersion() : null;

      // -----------------------------------------------------------------------------------
      // Story 1.i1h (AC1-AC3, AC5-AC6) — "calendar windowed mode".
      //
      // Triggered by the new optional `perDayLimit` argument, and used only by `apps/web`'s
      // Discovery calendar week fetch (`CalendarView.tsx`). Two things change versus the flat
      // event-first path below:
      //
      // 1. Row granularity becomes *schedule*-first, not event-first. The fairness problem this
      //    fixes (BUG-036) is per-day, and a day is made of schedule occurrences —
      //    `WeeklyCalendarView`'s `dayBuckets` flattens each event's `schedules` into one
      //    calendar card per schedule client-side. The old flat `ORDER BY + LIMIT` over events
      //    let one popular day consume the entire 1000-row budget and silently starve a later
      //    day of the same week.
      // 2. Each day gets its own budget via a SQL window function partitioned on
      //    `schedules.event_start_date` (the first `ROW_NUMBER()`/`OVER (PARTITION BY)` use in
      //    this file — deliberately resolver-local for now; extract only once a second
      //    "fair per-group pagination" need appears, following `resolveWithinRadiusConditions`).
      //
      // Everything above this point (auth, visibility defaults, `includeSoftDeleted`/
      // `includeMyArchived`, the DSL `whereClause`, `fieldMap`) is *shared* with the flat path
      // and unchanged — the two paths diverge only from here down, so a bug in one cannot
      // regress the other by construction.
      // -----------------------------------------------------------------------------------
      if (perDayLimit != null) {
        const safePerDayLimit = Math.max(1, Math.min(Math.floor(perDayLimit), 1000));

        // AC1 (multi-day exemption) — a schedule spanning more than one day is one continuous
        // occurrence, so its per-day segments must never be counted against a day's budget:
        // otherwise a week-long festival could evict a genuinely different single-day event
        // just by existing. Exempt rows are always returned, whatever their rank.
        //
        // BUG-026 note: the "collapsed day-of-week runs" half of AD-23 rule 2 is deliberately
        // NOT implemented here — `Schedule.applicableDaysOfWeek` does not exist in the schema
        // yet (confirmed by full-codebase grep at story-authoring time). Once that column
        // ships, extend this predicate with
        // `OR (schedules.applicable_days_of_week IS NOT NULL AND cardinality(schedules.applicable_days_of_week) > 0)`.
        // Do not build speculative SQL against a column that does not exist.
        // Story 11.13 (AD-58 Rule 3): the calendar reads the DISPLAY dates and only the rows that count (`is_display`), so a day's budget counts flagged rows.
        const isMultiDaySchedule = sql`(${schedules.displayEndDate} IS NOT NULL AND ${schedules.displayEndDate} <> ${schedules.displayStartDate})`;

        // AC1/AC6 — the per-day rank. This ORDER BY is the *same* key the flat path's
        // single-exact-date tie-break uses (Task 4), which is what keeps the windowed fetch's
        // first `perDayLimit` rows of a day and the overflow dialog's own offset-`perDayLimit`
        // continuation of that same day on one consistent ordering.
        //
        // The leading `CASE ... END` is what makes AC1's exemption real rather than nominal: an
        // exempt multi-day occurrence is ranked *after* every single-day one in its partition, so
        // the `rn <= N` cutoff below can never trim a day's single-day budget because a multi-day
        // occurrence happens to start earlier. The exempt row's own `rn` is therefore meaningless
        // (it is included by the `isMultiDay` disjunction, never by its rank) and the outer
        // chronological ORDER BY re-sorts the surviving rows, so this ranking order never leaks
        // into the response order.
        const dayRank = sql<number>`ROW_NUMBER() OVER (
          PARTITION BY ${schedules.displayStartDate}
          ORDER BY
            CASE WHEN ${isMultiDaySchedule} THEN 1 ELSE 0 END ASC,
            ${schedules.eventStartTime} ASC NULLS LAST,
            ${schedules.id} ASC
        )`;

        // Stage 1 — windowed *occurrence identification* only (event id, schedule id, and the
        // window/order keys). Deliberately a narrow projection: spreading the full Event and
        // Schedule column sets into a single flat row here would alias-collide (`id`,
        // `location`, `isAddedToCalendar`, `createdAt`, `updatedAt` all exist on both tables),
        // so the full rows are fetched separately below and zipped back by id — the same
        // two-query shape the flat path already uses for its batched `Event.schedules` select
        // (Story 1.3j AC3). `posts` is joined only because `fieldMap.hashtags` maps to
        // `posts.hashtags` and therefore may appear in `whereClause`.
        const windowedCandidates = db.select({
          // Every projection needs an explicit SQL alias: drizzle aliases a plain column by the
          // column's own SQL name, and showing both `events.id` and `schedules.id` in one subquery
          // select list would render two columns named `id`, making every outer reference
          // ("column reference \"id\" is ambiguous") unresolvable.
          eventId: sql<string>`${events.id}`.as('event_id'),
          scheduleId: sql<string>`${schedules.id}`.as('schedule_id'),
          startDate: sql<string>`${schedules.displayStartDate}`.as('start_date'),
          startTime: sql<string | null>`${schedules.eventStartTime}`.as('start_time'),
          // The two window-computed projections are raw `sql` expressions, and drizzle likewise
          // requires them to be explicitly aliased before an outer query can reference them through
          // the subquery — without `.as(...)` the outer WHERE/ORDER BY below throws "You tried to
          // reference \"dayRank\" field from a subquery, which is a raw SQL field, but it doesn't
          // have an alias declared".
          dayRank: dayRank.as('day_rank'),
          isMultiDay: isMultiDaySchedule.as('is_multi_day'),
        }).from(schedules)
          .innerJoin(events, eq(schedules.eventId, events.id))
          .leftJoin(posts, eq(events.postId, posts.id))
          // Story 11.33 (AC 4, review round 2): `whereClause` matches an EVENT (an `exists` over its rows), but this select lists every
          // displayed row of a matched event, so a `month` row that sits beside the day row of the week would come back as a multi-day,
          // `perDayLimit`-exempt occurrence. A month row is never a calendar occurrence (a week never contains a whole month).
          .where(and(whereClause ?? sql`true`, eq(schedules.isDisplay, true), sql`${schedules.datePrecision} IS DISTINCT FROM 'month'`))
          .as('calendar_window_candidates');

        // The cutoff lives in an outer WHERE because Postgres cannot reference a window
        // function at the same query level that defines it. Exempt (multi-day) rows are never
        // subject to the cutoff — see AC1 above. The outer ORDER BY makes the whole week arrive
        // chronological across days, not merely correctly windowed within each day.
        const dayFairRows = await db.select({
          eventId: windowedCandidates.eventId,
          scheduleId: windowedCandidates.scheduleId,
          startDate: windowedCandidates.startDate,
          startTime: windowedCandidates.startTime,
        }).from(windowedCandidates)
          .where(sql`${windowedCandidates.dayRank} <= ${safePerDayLimit} OR ${windowedCandidates.isMultiDay}`)
          .orderBy(
            sql`${windowedCandidates.startDate} ASC`,
            sql`${windowedCandidates.startTime} ASC NULLS LAST`,
            sql`${windowedCandidates.scheduleId} ASC`
          );

        if (dayFairRows.length === 0) {
          return { items: [], hasMore: false, totalCount: 0, catalogueVersion };
        }

        // Stage 2 — the full Event rows, using the exact same projection the flat path's items
        // query builds, so every `Event` field resolver (`imageUrl`/`durableImageUrl`/
        // `videoUrl`/`sourceSocialMediaAccountProfile`/…) reads the same pre-selected columns
        // in both modes. No ORDER BY/LIMIT/OFFSET here: row order and the per-day budget were
        // already decided by `dayFairRows` above.
        const windowedEventRows = await db.select({
          ...requestedFields,
          id: events.id,
          postId: events.postId,
          imageUrl: posts.imageUrl,
          durableImageUrl: posts.durableImageUrl,
          durableThumbnailUrl: posts.durableThumbnailUrl,
          imageUrlExpiresAt: posts.imageUrlExpiresAt,
          videoUrl: posts.videoUrl,
          sourcePostUrl: posts.postUrl,
          originalPostUrl: posts.originalPostUrl,
          isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
        }).from(events)
          .leftJoin(posts, eq(events.postId, posts.id))
          .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
          .where(inArray(events.id, Array.from(new Set(dayFairRows.map((row) => row.eventId)))));

        const eventRowById = new Map<string, any>();
        for (const row of windowedEventRows) {
          eventRowById.set((row).id as string, row);
        }

        // Stage 3 (AC3 / Task 3.3) — the one matched schedule per occurrence, shaped with the
        // same field-selection helper the flat path's batched schedules query uses. The
        // dot-separated `path` form is Story 1.i1h Task 1's new capability; the array form
        // (`['items', 'schedules']`) remains equivalent.
        //
        // Each item carries exactly one schedule: an event with two schedules that both land in
        // the visible week intentionally appears as two `items` entries (one calendar card per
        // schedule), which is what `WeeklyCalendarView` already renders. No merging of multiple
        // schedules onto one event row is attempted in this branch.
        const wantsSchedules = getRequestedFieldNames(info, 'items').has('schedules');
        const scheduleRowById = new Map<string, any>();
        if (wantsSchedules) {
          const windowedScheduleRows = await db.select({
            ...buildOptimizedDrizzleSelect(schedules, info, { path: 'items.schedules' }),
            id: schedules.id,
            eventId: schedules.eventId,
          }).from(schedules).where(inArray(schedules.id, dayFairRows.map((row) => row.scheduleId)));

          for (const row of windowedScheduleRows) {
            scheduleRowById.set((row).id as string, row);
          }
        }

        // Zip stages 1-3 back into the `Event`-shaped rows the GraphQL layer expects.
        const windowedItems: EventParent[] = [];
        for (const row of dayFairRows) {
          const eventRow = eventRowById.get(row.eventId);
          if (!eventRow) {
            continue;
          }
          const item: EventParent = { ...(eventRow as EventParent) };
          if (wantsSchedules) {
            const scheduleRow = scheduleRowById.get(row.scheduleId);
            // Task 3.4's `Event.schedules` short-circuit reads this resolver-internal marker
            // first. It is never exposed through the GraphQL schema — that field resolver
            // consumes it and the schema only ever sees `schedules`.
            if (scheduleRow) {
              item.__schedulesPreloaded = [scheduleRow];
            }
          }
          windowedItems.push(item);
        }

        // Task 3.5 / AC3 — `hasMore`/`totalCount` are not consumed by windowed mode's only
        // caller (`CalendarView.tsx` destructures `data?.events?.items` only), so they are
        // computed cheaply from the page already in hand rather than paying for a second,
        // expensive COUNT query over the whole week. Do not "fix" this into a real count query
        // while there is still no consumer.
        return {
          items: windowedItems,
          hasMore: false,
          totalCount: windowedItems.length,
          catalogueVersion,
        };
      }



      // Note: to filter on schedules' columns safely with a left join, or sort, we filter schedules in the join or where clause.
      // The AC specifies: "default sort order... is by the event's main schedule's eventStartDate/eventStartTime ascending".
      // Let's ensure we only join main schedules for sorting/filtering.
      // Wait, AC1: "join schedules (filtered isMainSchedule = true) for the default sort key"
      
      const itemsQuery = db.select({
        ...requestedFields,
        ...eventListRowProjection,
      }).from(events)
        .leftJoin(schedules, mainSchedulesOnly)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .$dynamic();

      if (sortByFavoritedAt && userId) {
        itemsQuery.leftJoin(
          favorites,
          and(
            eq(favorites.userId, userId),
            eq(favorites.eventId, events.id),
            activeOnly(favorites)
          )
        );
      }

      if (whereClause) {
        itemsQuery.where(whereClause);
      }

      if (sortByFavoritedAt) {
        itemsQuery.orderBy(desc(favorites.createdAt));
      } else {
        // Story 2.7 — order by the event's next-upcoming schedule date, falling
        // back to its main schedule date, then to its earliest-start schedule
        // date. Keep this chain (upcoming → main → earliest-start) in sync with
        // `packages/domain/src/events/selectDisplaySchedule.ts` (the shared
        // display/sort contract). Story 16.2: the key is one timestamp per
        // schedule (date, then start time; see `buildDefaultEventDateOrder`
        // in event-list-conditions.ts), and the order ends in events.id. The join above is still required for
        // WHERE fields (performers, scheduleLocation, scheduleCoordinates);
        // sorting uses a correlated subquery so it considers every schedule for
        // the event.
        // Story 1.i1h (Task 4.2, AC6), reworked by spec-calendar-unified-banded-grid — when the
        // active condition pins exactly one date, the order is NOT the event-level key below but
        // the pinned-date order that mirrors the windowed path's `dayRank` (see the branch). Two
        // independently offset-paginated calls share that single-date filter (the windowed week
        // fetch's per-day rows, then the calendar's day continuation from `offset: perDayLimit`),
        // so both must walk one sequence or rows duplicate/skip across the two calls.
        //
        // Degenerate case: an event with two distinct same-date schedules cannot express
        // per-schedule position through an event-level ordering. The client merges pages keyed by
        // schedule id, so that narrowing never surfaces as a duplicate card.
        const exactDates = new Set<string>();
        collectExactDates(mergedCondition, exactDates);
        const singleExactDate = exactDates.size === 1 ? [...exactDates][0] : undefined;

        if (singleExactDate !== undefined) {
          // spec-calendar-unified-banded-grid — the day-scoped continuation of a truncated calendar
          // day. It must walk the SAME sequence the windowed week fetch ranked that day by
          // (`dayRank`): single-day occurrences first, by `event_start_time ASC NULLS LAST`, then
          // `schedules.id` — which is the calendar's one ordering (start date, end date, start time,
          // id) restricted to the single-day rows of one date. Multi-day occurrences covering the
          // date were all returned (exempt) by the week fetch already, so they sort LAST here: the
          // week fetch's first `perDayLimit` single-day rows are then exactly the `offset` this
          // call continues from, and nothing is duplicated or skipped. The "matching" schedule of an
          // event is the one overlapping the pinned date.
          //
          // The previous event-level "next upcoming date" key could not express that (it ranks an
          // event by a date unrelated to the pinned one), so the pinned-date path no longer uses it.
          // Same pick in all three keys: among the event's schedules overlapping the date,
          // single-day ones before multi-day ones, then time, then id (mirrors `dayRank`).
          // Story 11.13 (AD-58 Rule 3): s5, s6 and s7 read the DISPLAY dates of the flagged rows (`is_display`).
          itemsQuery.orderBy(sql`
            (SELECT CASE WHEN s5.display_end_date IS NOT NULL AND s5.display_end_date <> s5.display_start_date THEN 1 ELSE 0 END
              FROM schedules s5
              WHERE s5.event_id = ${events.id}
                AND s5.is_display
                AND daterange(s5.display_start_date, COALESCE(s5.display_end_date, s5.display_start_date), '[]')
                    && daterange(${singleExactDate}::date, ${singleExactDate}::date, '[]')
              ORDER BY CASE WHEN s5.display_end_date IS NOT NULL AND s5.display_end_date <> s5.display_start_date THEN 1 ELSE 0 END ASC,
                s5.event_start_time ASC NULLS LAST, s5.id ASC
              LIMIT 1) ASC NULLS LAST,
            (SELECT s6.event_start_time FROM schedules s6
              WHERE s6.event_id = ${events.id}
                AND s6.is_display
                AND daterange(s6.display_start_date, COALESCE(s6.display_end_date, s6.display_start_date), '[]')
                    && daterange(${singleExactDate}::date, ${singleExactDate}::date, '[]')
              ORDER BY CASE WHEN s6.display_end_date IS NOT NULL AND s6.display_end_date <> s6.display_start_date THEN 1 ELSE 0 END ASC,
                s6.event_start_time ASC NULLS LAST, s6.id ASC
              LIMIT 1) ASC NULLS LAST,
            (SELECT s7.id FROM schedules s7
              WHERE s7.event_id = ${events.id}
                AND s7.is_display
                AND daterange(s7.display_start_date, COALESCE(s7.display_end_date, s7.display_start_date), '[]')
                    && daterange(${singleExactDate}::date, ${singleExactDate}::date, '[]')
              ORDER BY CASE WHEN s7.display_end_date IS NOT NULL AND s7.display_end_date <> s7.display_start_date THEN 1 ELSE 0 END ASC,
                s7.event_start_time ASC NULLS LAST, s7.id ASC
              LIMIT 1) ASC
          `);
        } else {
          // The key is a date, and hundreds of events share one, so it alone is not a total order:
          // under LIMIT/OFFSET Postgres may break the ties differently per page, which repeated one
          // card and skipped another while Discovery scrolled (2026-10-30: one pass over 664 rows held
          // 614 distinct events). `events.id` as the last key makes the order total.
          // Story 11.13 (AD-58 Rule 3): the shape (upcoming, main, earliest) and the final `events.id` tie-break are unchanged; every
          // subquery reads the DISPLAY date of the flagged rows (`is_display`). A main row that is not flagged has no display date, so
          // the key falls through to the earliest flagged row.
          // Story 11.33 (AD-58 planned amendment 3): a `month` row sorts by the LAST day of its month (`nextDateSortSql`), so a month-only event
          // never rises above events dated earlier in that month; the pinned-date keys s5 to s7 above need no change (a single-date window
          // excludes a month row).
          itemsQuery.orderBy(buildDefaultEventDateOrder(today));
        }
      }
      itemsQuery.limit(qLimit + 1).offset(qOffset);

      const fetchedItems = (await itemsQuery) as EventParent[];

      const hasMore = fetchedItems.length > qLimit;
      const items = hasMore ? fetchedItems.slice(0, qLimit) : fetchedItems;

      // Story 1.3j (AC3, AD-17 Rule 2) — batch-resolve the `schedules` one-to-many relation as
      // a single `IN (...)` query when requested (instead of one per-row query per Event), then
      // group by eventId and attach to each parent row. The batched rows are pre-populated on
      // the parent so `Event.schedules`'s passthrough (Task 4) reads them without an extra query.
      // Story 1.6c (Task 1) extracted this into the shared `batchScheduleRowsForEvents` helper —
      // this call site's own behavior/output is unchanged by that extraction.
      if (getRequestedFieldNames(info, 'items').has('schedules') && items.length > 0) {
        const schedulesByEvent = await batchScheduleRowsForEvents({
          eventIds: items.map(i => (i).id),
          info,
          path: ['items', 'schedules'],
        });
        for (const item of items) {
          (item).schedules = schedulesByEvent.get((item).id) ?? [];
        }
      }

      // Story 11.13: the detail list, one batched read for the page, only when requested (the shared list documents never request it).
      await attachHighlightItems(items as HighlightRow[], requestsHighlight(getRequestedFieldNames(info, 'items')));

      // Story 1.3j (AC4, FIND-027) — the `totalCount` count query (formerly unconditional) is
      // gated on the field actually being requested, using the same info-driven signal
      // `buildOptimizedDrizzleSelect` applies to `items`. `hasMore` above is computed from the
      // fetched page length, not this query, so gating it off does not affect pagination.
      let totalCount = 0;
      if (getRequestedFieldNames(info).has('totalCount')) {
        const totalCountRes = await db.select({ count: count() })
          .from(events)
          .leftJoin(schedules, mainSchedulesOnly)
          .leftJoin(posts, eq(events.postId, posts.id))
          .where(whereClause);
        totalCount = totalCountRes[0]?.count ?? 0;
      }

      return {
        items: items, // Cast since buildOptimizedDrizzleSelect returns partial shapes
        hasMore,
        totalCount,
        catalogueVersion,
      };
    },
    // Story 15.4 (AD-64, AD-65): the Discovery read. Public with an optional session, like `Query.events` (declared in `PUBLIC_ROOT_FIELDS`, AD-65
    // rule 7; it never calls `requireAuth`, so the ratchet does not take it as optional-auth): the user id comes only from the context, through the same silent probe. Every limit is checked before any database read.
    discovery: async (_, { input, limit, offset, timezone: timezoneArg }, context, info) => {
      const badInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
      const qLimit = limit ?? DISCOVERY_PAGE_LIMIT_MAX;
      if (!Number.isInteger(qLimit) || qLimit < 1 || qLimit > DISCOVERY_PAGE_LIMIT_MAX) {
        throw badInput(`limit must be between 1 and ${DISCOVERY_PAGE_LIMIT_MAX}.`);
      }
      const qOffset = offset ?? 0;
      if (!Number.isInteger(qOffset) || qOffset < 0) throw badInput('offset must be 0 or more.');
      if (input.ids != null && input.ids.length > DISCOVERY_IDS_MAX) throw badInput(`ids holds at most ${DISCOVERY_IDS_MAX} ids.`);
      if (input.excludeIds != null && input.excludeIds.length > DISCOVERY_EXCLUDE_IDS_MAX) throw badInput(`excludeIds holds at most ${DISCOVERY_EXCLUDE_IDS_MAX} ids.`);
      if ([...(input.ids ?? []), ...(input.excludeIds ?? [])].some((id) => !UUID_PATTERN.test(id))) throw badInput('ids and excludeIds must be UUIDs.');
      if (input.seen != null && input.seen.length > DISCOVERY_SEEN_KEYS_MAX) throw badInput(`seen holds at most ${DISCOVERY_SEEN_KEYS_MAX} keys.`);
      if ((input.seen ?? []).some((key) => !SEEN_KEY_PATTERN.test(key))) throw badInput('Each seen key is 8 hexadecimal characters.');
      // Story 15.5 AC 15: the timezone and coordinate checks (same order, codes and messages) live in one helper.
      assertViewerInputs({ timezone: timezoneArg, latitude: input.latitude, longitude: input.longitude });

      let userId: string | null = null;
      try {
        userId = eventsAuthProbe(context).userId;
      } catch (err) {
        // Same silent probe as `Query.events`: only UNAUTHENTICATED is swallowed.
        if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
          throw err;
        }
      }

      const now = resolveRequestNow(context);
      const viewerTimezone = await lookupViewerTimezone({ userId, requested: timezoneArg });
      const requestedItemFields = getRequestedFieldNames(info, 'items');

      const page = await readDiscoveryPage({
        userId,
        input: { list: input.list, ids: input.ids, excludeIds: input.excludeIds, personalized: input.personalized, seen: input.seen },
        limit: qLimit,
        offset: qOffset,
        now,
        timezone: viewerTimezone,
        today: resolveTodayISO(now, viewerTimezone),
        wantsTotalCount: getRequestedFieldNames(info).has('totalCount'),
        location: viewerLocation(input),
        items: {
          select: (fieldMap) => buildOptimizedDrizzleSelect(events, info, {
            path: 'items',
            dependencies: EVENT_FIELD_DEPENDENCIES,
            virtualFields: {
              isFavorited: fieldMap.isFavorited,
              favoriteCount: fieldMap.favoriteCount,
              isAddedToCalendar: fieldMap.isAddedToCalendar,
            },
          }),
          hydrate: async (items) => {
            // The same batched hydration as the list: one `IN` read for the schedules and one for the highlight, only when requested.
            if (requestedItemFields.has('schedules') && items.length > 0) {
              const schedulesByEvent = await batchScheduleRowsForEvents({ eventIds: items.map((i) => i.id), info, path: ['items', 'schedules'] });
              for (const item of items) {
                item.schedules = schedulesByEvent.get(item.id) ?? [];
              }
            }
            await attachHighlightItems(items as HighlightRow[], requestsHighlight(requestedItemFields));
          },
        },
      });
      // Story 15.5 AC 10 (AD-67 rule 7): one record per viewer day, after the read, awaited; it never fails the list (logged inside).
      if (userId) {
        await recordDiscoveryRead({
          userId,
          now,
          timezone: viewerTimezone,
          callKind: classifyDiscoveryCall({ list: input.list, ids: input.ids, excludeIds: input.excludeIds }, qOffset),
          returnedIds: page.items.map((item) => item.id),
          personalizationOn: page.personalizationOn,
        });
      }
      return { items: page.items, hasMore: page.hasMore, totalCount: page.totalCount, discovery: page.discovery };
    },
    event: async (_, { id, includeMyArchived }, context, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const isModerator = context.user?.role === 'moderator';
      
      let condition;
      if (isModerator) {
        condition = eq(events.id, id);
      } else if (includeMyArchived === true) {
        const authUser = requireAuth(context);
        const userId = authUser.userId;
        const personalConnectionCheck = or(
          exists(
            db.select({ id: favorites.id })
              .from(favorites)
              .where(and(
                eq(favorites.userId, userId),
                eq(favorites.eventId, events.id),
                activeOnly(favorites)
              ))
          ),
          exists(
            db.select({ id: calendarAdditions.id })
              .from(calendarAdditions)
              .where(and(
                eq(calendarAdditions.userId, userId),
                eq(calendarAdditions.eventId, events.id),
                activeOnly(calendarAdditions)
              ))
          ),
          // Story 3.18 (AD-31 Rule 4) -- routed through the shared account-match helper instead
          // of a bare innerJoin on `posts.accountId` scoped to `events.postId` (the primary post
          // only). The helper checks every post linked via `event_posts` and any of the four
          // `post_account_associations` roles, so a user subscribed only to a coauthor account
          // keeps their personal connection to a moderator-archived event.
          exists(
            db.select({ id: subscriptions.id })
              .from(subscriptions)
              .where(and(
                eq(subscriptions.userId, userId),
                activeOnly(subscriptions),
                buildEventAccountMatchCondition(subscriptions.accountId)
              ))
          ),
          exists(
            db.select({ id: reports.id })
              .from(reports)
              .where(and(
                eq(reports.reporterUserId, userId),
                eq(reports.eventId, events.id)
              ))
          )
        );
        condition = and(
          eq(events.id, id),
          or(
            activeOnly(events),
            and(
              sql`${events.deletedAt} IS NOT NULL`,
              personalConnectionCheck
            )
          )
        );
      } else {
        condition = and(eq(events.id, id), activeOnly(events));
      }

      const rows = await db.select({
        ...requestedFields,
        id: events.id,
        postId: events.postId,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        durableThumbnailUrl: posts.durableThumbnailUrl,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        videoUrl: posts.videoUrl,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        publishedAt: posts.publishedAt,
        hashtags: posts.hashtags,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(condition);

      const row = (rows[0] as EventParent | undefined) || null;

      // Story 1.6c (AC1, AC6) — reuse Story 1.3j's shared batched-schedules code path (Task 1)
      // instead of a separate per-row query, with a schedule-level `isAddedToCalendar` virtual
      // field mirroring `fieldMap.isAddedToCalendar`'s existing Event-level shape one level down.
      // An `IN (...)` query over a single-element id array is the same query shape as the
      // `events` list resolver's page case, so no resolver-arity special-casing is needed.
      if (row && getRequestedFieldNames(info).has('schedules')) {
        // Silent auth probe — mirrors the `events` list resolver's own userId derivation. This
        // resolver must keep working for anonymous visitors, so auth failure is swallowed here
        // rather than propagated (no `requireAuth()`).
        let userId: string | null = null;
        try {
          const authUser = eventsAuthProbe(context);
          userId = authUser.userId;
        } catch (err) {
          if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
            throw err;
          }
        }

        const schedulesByEvent = await batchScheduleRowsForEvents({
          eventIds: [row.id],
          info,
          path: 'schedules',
          virtualFields: {
            isAddedToCalendar: userId ? exists(
              db.select({ id: calendarAdditions.id })
                .from(calendarAdditions)
                .where(and(
                  eq(calendarAdditions.userId, userId),
                  eq(calendarAdditions.scheduleId, schedules.id),
                  activeOnly(calendarAdditions)
                ))
            ) : sql`false`,
          },
        });
        row.schedules = schedulesByEvent.get(row.id) ?? [];
      }

      // Story 11.13: the detail list, one batched read, only when requested.
      if (row) {
        await attachHighlightItems([row as HighlightRow], requestsHighlight(getRequestedFieldNames(info)));
      }

      return row;
    },
    eventBySlug: async (_, { slug, includeMyArchived }, context, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const isModerator = context.user?.role === 'moderator';

      // Story 3.6v (AC5/AC6) — factored out of the original inline `condition`/select so the
      // alias fallback below (on a slug-lookup miss) can re-run the EXACT same
      // moderator/includeMyArchived/visibility logic keyed on `events.id` instead of
      // `events.slug`, with zero duplicated logic between the two call sites.
      async function selectEventRow(matchClause: SQL) {
        let condition;
        if (isModerator) {
          condition = matchClause;
        } else if (includeMyArchived === true) {
          const authUser = requireAuth(context);
          const userId = authUser.userId;
          const personalConnectionCheck = or(
            exists(
              db.select({ id: favorites.id })
                .from(favorites)
                .where(and(
                  eq(favorites.userId, userId),
                  eq(favorites.eventId, events.id),
                  activeOnly(favorites)
                ))
            ),
            exists(
              db.select({ id: calendarAdditions.id })
                .from(calendarAdditions)
                .where(and(
                  eq(calendarAdditions.userId, userId),
                  eq(calendarAdditions.eventId, events.id),
                  activeOnly(calendarAdditions)
                ))
            ),
            // Story 3.18 (AD-31 Rule 4) -- routed through the shared account-match helper
            // instead of a bare innerJoin on `posts.accountId` scoped to `events.postId` (the
            // primary post only). The helper checks every post linked via `event_posts` and any
            // of the four `post_account_associations` roles, so a user subscribed only to a
            // coauthor account keeps their personal connection to a moderator-archived event.
            exists(
              db.select({ id: subscriptions.id })
                .from(subscriptions)
                .where(and(
                  eq(subscriptions.userId, userId),
                  activeOnly(subscriptions),
                  buildEventAccountMatchCondition(subscriptions.accountId)
                ))
            ),
            exists(
              db.select({ id: reports.id })
                .from(reports)
                .where(and(
                  eq(reports.reporterUserId, userId),
                  eq(reports.eventId, events.id)
                ))
            )
          );
          condition = and(
            matchClause,
            or(
              activeOnly(events),
              and(
                sql`${events.deletedAt} IS NOT NULL`,
                personalConnectionCheck
              )
            )
          );
        } else {
          condition = and(matchClause, activeOnly(events));
        }

        const rows = await db.select({
          ...requestedFields,
          id: events.id,
          postId: events.postId,
          slug: events.slug,
          imageUrl: posts.imageUrl,
          durableImageUrl: posts.durableImageUrl,
          durableThumbnailUrl: posts.durableThumbnailUrl,
          imageUrlExpiresAt: posts.imageUrlExpiresAt,
          videoUrl: posts.videoUrl,
          sourcePostUrl: posts.postUrl,
          originalPostUrl: posts.originalPostUrl,
          publishedAt: posts.publishedAt,
          hashtags: posts.hashtags,
          isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
        }).from(events)
          .leftJoin(posts, eq(events.postId, posts.id))
          .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
          .where(condition);

        return (rows[0] as EventParent | undefined) || null;
      }

      let row = await selectEventRow(eq(events.slug, slug));

      // Story 3.6v (AC5/AC6, Design Decision 1 "Chosen redirect-signal mechanism") — on a direct
      // slug miss, consult `event_slug_aliases` before giving up. A hit re-runs the identical
      // select keyed on the alias's `eventId`, returning the exact same `Event` shape the direct
      // hit above would have returned -- with its own (canonical, different) `slug` field intact.
      // No new GraphQL field, no thrown/caught signal: the caller (Task 7's two route files)
      // detects "this was a redirect" structurally, by the returned event's `slug` disagreeing
      // with the slug it requested. A genuine not-found (alias also misses, or resolves to a row
      // visibility excludes) still returns `null`, unchanged from today. Zero extra query cost
      // on the common direct-hit path -- this only runs when `row` is already null.
      if (!row) {
        const [aliasRow] = await db
          .select({ eventId: eventSlugAliases.eventId })
          .from(eventSlugAliases)
          .where(eq(eventSlugAliases.slug, slug))
          .limit(1);

        if (aliasRow) {
          row = await selectEventRow(eq(events.id, aliasRow.eventId));
        }
      }

      // Story 1.6c (AC1, AC6) — see the identical `event` resolver comment above; this is the
      // same shared batched-schedules code path, reused verbatim for the slug lookup.
      if (row && getRequestedFieldNames(info).has('schedules')) {
        let userId: string | null = null;
        try {
          const authUser = eventsAuthProbe(context);
          userId = authUser.userId;
        } catch (err) {
          if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
            throw err;
          }
        }

        const schedulesByEvent = await batchScheduleRowsForEvents({
          eventIds: [row.id],
          info,
          path: 'schedules',
          virtualFields: {
            isAddedToCalendar: userId ? exists(
              db.select({ id: calendarAdditions.id })
                .from(calendarAdditions)
                .where(and(
                  eq(calendarAdditions.userId, userId),
                  eq(calendarAdditions.scheduleId, schedules.id),
                  activeOnly(calendarAdditions)
                ))
            ) : sql`false`,
          },
        });
        row.schedules = schedulesByEvent.get(row.id) ?? [];
      }

      // Story 11.13: the detail list, one batched read, only when requested.
      if (row) {
        await attachHighlightItems([row as HighlightRow], requestsHighlight(getRequestedFieldNames(info)));
      }

      return row;
    },
    // Story 12.3 (AD-55 Rule 3, PRD FR131) -- public, uncached, never part of `Query.events` or the cached event read. Returns safe
    // descriptors only (host, masked phone, safe label); the URL and the number are selected to derive those and never leave here.
    // A number-carrying option is hidden past "event end + 1 day" (`buildEventWithinRetentionCondition`). Unknown, malformed, deleted
    // and merged events all give [] (no existence oracle). No rate limit: only the reveal (Story 12.10) has one.
    registrationOptions: async (_, { eventId }: { eventId: string }) => {
      if (!UUID_PATTERN.test(eventId)) {
        return [];
      }
      const nowIso = new Date().toISOString();
      const rows = await db
        .select({
          id: registrationOptions.id,
          type: registrationOptions.type,
          label: registrationOptions.label,
          url: registrationOptions.url,
          phoneE164: registrationOptions.phoneE164,
          lowConfidence: registrationOptions.lowConfidence,
          eventName: events.eventName,
        })
        .from(registrationOptions)
        .innerJoin(events, eq(events.id, registrationOptions.eventId))
        .where(and(
          eq(registrationOptions.eventId, eventId),
          activeOnly(events),
          isNull(events.mergedIntoEventId),
          or(isNull(registrationOptions.phoneE164), buildEventWithinRetentionCondition(nowIso, events))
        ))
        .orderBy(asc(registrationOptions.createdAt), asc(registrationOptions.id))
        .limit(REGISTRATION_OPTIONS_READ_LIMIT);
      // Story 12.10: the event name rides on the parent of the descriptor for the `whatsAppMessage` field only (it is not a schema field), and
      // only for a WHATSAPP option that carries a number; the field never carries the number.
      return rows.map((row) => ({
        ...toRegistrationOptionDescriptor(row),
        whatsAppEventName: row.type === 'WHATSAPP' && row.phoneE164 !== null ? row.eventName : null,
      }));
    },
    // Story 3.6u (AC3, AD-30 Rule 11) — a standalone, index-driven read of `event_posts`
    // self-joined on `post_id`, excluding the subject event itself and any soft-deleted/merged
    // candidate, grouped by `post_id` in JS. No new `Query.events` filter, no per-row field
    // resolver (confirmed scoped by the batch readiness report) -- this is an ordinary top-level
    // query reusing the existing `event_posts` PK/index.
    // Story 3.6x (AC2, AD-30 Rule 11) — widened to accept a `postId`-keyed variant alongside the
    // original `eventId`-keyed one (unchanged below). Exactly one of the two must be supplied.
    relatedEventIds: async (_, { eventId, postId }: { eventId?: string | null; postId?: string | null }) => {
      if ((!eventId && !postId) || (eventId && postId)) {
        throw new GraphQLError('Exactly one of eventId or postId must be provided', { extensions: { code: 'BAD_REQUEST' } });
      }

      if (postId) {
        // Simpler, non-self-joined read: no "self" to exclude for a post-keyed lookup, and no
        // grouping-by-post step needed since every row already belongs to the one requested
        // post. Returned as a singleton array (or [] if the post has no linked events).
        const rows = await db.select({
          eventId: eventPosts.eventId,
        }).from(eventPosts)
          .innerJoin(events, eq(events.id, eventPosts.eventId))
          .where(and(
            eq(eventPosts.postId, postId),
            activeOnly(events),
            isNull(events.mergedIntoEventId)
          ));

        if (rows.length === 0) {
          return [];
        }

        const progress = await postExtractionProgressByPostId([postId]);
        return [{ postId, eventIds: rows.map((row) => row.eventId), extractionProgress: progress.get(postId) ?? 'COMPLETE' }];
      }

      const ep1 = alias(eventPosts, 'ep1');
      const rows = await db.select({
        postId: eventPosts.postId,
        eventId: eventPosts.eventId,
      }).from(ep1)
        .innerJoin(eventPosts, eq(eventPosts.postId, ep1.postId))
        .innerJoin(events, eq(events.id, eventPosts.eventId))
        .where(and(
          eq(ep1.eventId, eventId!),
          ne(eventPosts.eventId, eventId!),
          activeOnly(events),
          isNull(events.mergedIntoEventId)
        ));

      const groups = new Map<string, string[]>();
      for (const row of rows) {
        const list = groups.get(row.postId) ?? [];
        list.push(row.eventId);
        groups.set(row.postId, list);
      }

      const progress = await postExtractionProgressByPostId([...groups.keys()]);
      return [...groups.entries()].map(([postId, eventIds]) => ({
        postId,
        eventIds,
        extractionProgress: progress.get(postId) ?? 'COMPLETE',
      }));
    },
    // Story 3.6x (AC1) — backend-only lookup powering the Post Collection Page route's
    // generateMetadata/content fetch. Reuses the existing EventSourcePost type (Story 3.6u);
    // isPrimary/coauthors are hardcoded (meaningless/unused outside an event's own post list) for
    // type-shape completeness only, costing nothing since GraphQL never evaluates an unselected
    // field.
    postByPlatformIdentifiers: async (_, { platform, postType, platformPostId }) => {
      const [row] = await db.select({
        postId: posts.id,
        groupingReason: posts.groupingReason,
        extractedEventCount: posts.extractedEventCount,
        postedAt: posts.publishedAt,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        platformPostId: posts.platformPostId,
        postType: posts.platformPostType,
        accountId: socialMediaAccountProfiles.id,
        accountIdentifier: socialMediaAccountProfiles.accountId,
        accountPlatform: socialMediaAccountProfiles.platform,
        accountDisplayName: socialMediaAccountProfiles.displayName,
        accountUsername: socialMediaAccountProfiles.username,
        accountProfileImageUrl: socialMediaAccountProfiles.profileImageUrl,
      }).from(posts)
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(and(
          eq(posts.platform, platform),
          eq(posts.platformPostType, postType),
          eq(posts.platformPostId, platformPostId)
        ))
        .limit(1);

      if (!row) {
        return null;
      }

      return {
        postId: row.postId,
        isPrimary: false,
        groupingReason: row.groupingReason ? postGroupingReasonToGraphQL(row.groupingReason) : null,
        extractedEventCount: row.extractedEventCount ?? null,
        postedAt: row.postedAt instanceof Date ? row.postedAt.toISOString() : (row.postedAt || null),
        sourcePostUrl: row.sourcePostUrl || null,
        originalPostUrl: row.originalPostUrl || null,
        platformPostId: row.platformPostId || null,
        postType: row.postType || null,
        account: row.accountId ? ({
          id: row.accountId,
          accountId: row.accountIdentifier,
          platform: row.accountPlatform,
          displayName: row.accountDisplayName,
          username: row.accountUsername,
          profileImageUrl: row.accountProfileImageUrl,
        } as SocialMediaAccountProfileParent) : null,
        coauthors: [],
      };
    },
    instagramEmbedBySlug: async (_, { slug }: { slug: string }) => {
      const parsed = parsePlatformPrefixedEventSlug(slug);
      if (!parsed || parsed.platform !== 'instagram') {
        return { status: 'NOT_RESOLVABLE_FROM_SLUG', html: null, durableImageUrl: null };
      }

      const permalink = buildInstagramPermalink(parsed.platformPostType, parsed.platformPostId);
      const adapterResult = await resolveInstagramOEmbed(permalink);

      if (adapterResult.status === 'AVAILABLE') {
        // Happy path stays lookup-free beyond the adapter's own cache check (user-confirmed
        // "Lazy join" design, Dev Notes below) -- AVAILABLE never needs the opt-in/durable
        // fallback data, so no posts/account join runs here.
        return { status: 'AVAILABLE', html: adapterResult.html, durableImageUrl: null };
      }

      // UNAVAILABLE only: now fetch the opt-in-aware fallback data via the one join this
      // story's design intentionally defers to this branch -- events.slug's existing unique
      // index keeps this a single indexed lookup, not a scan.
      const [row] = await db.select({
        durableImageUrl: posts.durableImageUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .innerJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.slug, slug))
        .limit(1);

      const resolved = resolveInstagramEmbedResult({
        adapterResult,
        isImageStorageOptedIn: row?.isImageStorageOptedIn === true,
        durableImageUrl: row?.durableImageUrl ?? null,
      });

      return resolved ?? { status: 'UNAVAILABLE', html: null, durableImageUrl: null };
    },
    queryUnprocessedPayloads: async (_, { filters, first, after }, context) => {
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const conditions = [activeOnly(unprocessedScraperPayloads)];

      if (filters?.source) {
        conditions.push(
          or(
            sql`context->>'source' = ${filters.source.toLowerCase()}`,
            sql`(("context"#>>'{}')::jsonb)->>'source' = ${filters.source.toLowerCase()}`
          )!
        );
      }
      if (filters?.createdAfter) {
        conditions.push(gte(unprocessedScraperPayloads.createdAt, new Date(filters.createdAfter)));
      }
      if (filters?.createdBefore) {
        conditions.push(sql`${unprocessedScraperPayloads.createdAt} <= ${endOfUtcDay(new Date(filters.createdBefore))}`);
      }
      if (filters?.parserVersion) {
        conditions.push(
          or(
            sql`context->>'parserVersion' = ${filters.parserVersion}`,
            sql`(("context"#>>'{}')::jsonb)->>'parserVersion' = ${filters.parserVersion}`
          )!
        );
      }

      const rows = await db
        .select()
        .from(unprocessedScraperPayloads)
        .where(and(...conditions))
        .orderBy(desc(unprocessedScraperPayloads.createdAt), desc(unprocessedScraperPayloads.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const edges = rows.slice(0, first || 10).map((row, idx) => ({
        node: row,
        cursor: encodeActorRunCursor(offset + idx + 1),
      }));

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      const totalCountRows = await db
        .select({ count: count() })
        .from(unprocessedScraperPayloads)
        .where(and(...conditions));

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
        totalCount: totalCountRows[0]?.count || 0,
      };
    },
    parserVersions: async (_, { onlyActive, source }, context) => {
      requireModerator(context);

      const conditions = [];
      if (onlyActive) {
        conditions.push(eq(parserVersionRegistry.isActive, true));
      }
      if (source) {
        conditions.push(eq(parserVersionRegistry.source, source));
      }

      const rows = await db
        .select()
        .from(parserVersionRegistry)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(parserVersionRegistry.deployedAt));

      return rows;
    },
    queryActorRuns: async (_, { filters, first, after }, context) => {
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const conditions = [];

      if (filters?.vendor) {
        conditions.push(eq(scraperActorRuns.vendor, filters.vendor));
      }
      if (filters?.status) {
        conditions.push(eq(scraperActorRuns.status, filters.status));
      }
      if (filters?.profileId) {
        conditions.push(eq(scraperActorRuns.profileId, filters.profileId));
      }
      if (filters?.createdAfter) {
        conditions.push(gte(scraperActorRuns.createdAt, new Date(filters.createdAfter)));
      }
      if (filters?.createdBefore) {
        conditions.push(lte(scraperActorRuns.createdAt, endOfUtcDay(new Date(filters.createdBefore))));
      }

      const rows = await db
        .select()
        .from(scraperActorRuns)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(scraperActorRuns.createdAt), desc(scraperActorRuns.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const edges = rows.slice(0, first || 10).map((row, idx) => ({
        node: row,
        cursor: encodeActorRunCursor(offset + idx + 1),
      }));

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      const totalCountRows = await db
        .select({ count: count() })
        .from(scraperActorRuns)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
        totalCount: totalCountRows[0]?.count || 0,
      };
    },
    queryModeratorAccountProfiles: async (_, { filters, first, after }, context, info) => {
      // Deliberately NOT gated on isVerifiedForDiscovery (Story 3.17): moderators need full
      // visibility into unverified/scrape-discovered profiles, unlike rankedVoteAccounts /
      // votedAccountSuggestions. Do not "fix" this as an oversight.
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const conditions = [];

      if (filters?.search) {
        const searchVal = `%${filters.search}%`;
        conditions.push(
          or(
            ilike(socialMediaAccountProfiles.displayName, searchVal),
            ilike(socialMediaAccountProfiles.username, searchVal),
            ilike(socialMediaAccountProfiles.platform, searchVal)
          )
        );
      }

      const rows = await db
        .select()
        .from(socialMediaAccountProfiles)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(asc(socialMediaAccountProfiles.displayName), asc(socialMediaAccountProfiles.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const edges = rows.slice(0, first || 10).map((row, idx: number) => {
        const node = { ...row };
        if (node.defaultLocation) {
          node.defaultLocation = formatLocationDetails(node.defaultLocation);
        }
        return {
          node,
          cursor: encodeActorRunCursor(offset + idx + 1),
        };
      });

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      const totalCountRows = await db
        .select({ count: count() })
        .from(socialMediaAccountProfiles)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
        totalCount: totalCountRows[0]?.count || 0,
      };
    },
    // Story 13.1 (AD-63 Rule 11) -- moderator only. Two queries for a page of groups (the groups, then all their members), plus one batched
    // event read for the members and anchors of the whole page.
    moderatorEventGroups: async (_, { first, after, needsReview }, context, info) => {
      requireModerator(context);
      const limit = Math.min(Math.max(first ?? 20, 1), 50);
      const offset = decodeActorRunCursor(after);
      const { groups, hasNextPage } = await readEventGroupsForReview(db, { limit, offset, needsReview });
      const parents = await toEventGroupParents(groups, info, ['edges', 'node']);
      const edges = parents.map((node, idx) => ({ node, cursor: encodeActorRunCursor(offset + idx + 1) }));
      return { edges, pageInfo: { hasNextPage, endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null } };
    },
    moderatorEventGroup: async (_, { id }, context, info) => {
      requireModerator(context);
      if (!EVENT_GROUP_UUID.test(id)) return null;
      const group = await readEventGroupById(db, id);
      return group ? (await toEventGroupParents([group], info, []))[0] : null;
    },
    // Story 3.6w (AC1, AC5) -- the "Duplicate Events" tab's own list. Always filtered to
    // status: 'pending', oldest-queued-first (matching pendingDefaultLocationChanges's own
    // ordering) -- there is no current need to list already-accepted/rejected suggestions.
    suggestedEventMatches: async (_, { first, after }, context, info) => {
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const rows = await db
        .select()
        .from(eventMatchCandidates)
        .where(eq(eventMatchCandidates.status, 'pending'))
        .orderBy(asc(eventMatchCandidates.createdAt), asc(eventMatchCandidates.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const pageRows = rows.slice(0, first || 10);

      // Batched-IN event load (AD-17) -- one join query over both eventId/candidateEventId
      // across the whole page, never a per-row field resolver.
      const allEventIds = Array.from(new Set(pageRows.flatMap((r) => [r.eventId, r.candidateEventId])));
      const eventsById = await batchEventRowsForIds(allEventIds, info, [
        ['edges', 'node', 'event'],
        ['edges', 'node', 'candidateEvent'],
      ]);

      const edges = pageRows.map((row, idx) => ({
        node: {
          id: row.id,
          event: eventsById.get(row.eventId) ?? null,
          candidateEvent: eventsById.get(row.candidateEventId) ?? null,
          score: row.score,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
        },
        cursor: encodeActorRunCursor(offset + idx + 1),
      }));

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
      };
    },
  },
  EventGroup: {
    reviewedAt: (parent) => (parent.reviewedAt ? parent.reviewedAt.toISOString() : null),
    createdAt: (parent) => parent.createdAt.toISOString(),
  },
  DiscoveryRefresh: {
    // Story 15.5: answers like a first read with no build; the three aliased selections run one after another (one connection).
    bucket: (refresh, { list }) => readDiscoveryInfo(refresh, list),
  },
  // Story 15.4 (AD-69 rule 1): the server switch as a read-only field; no database access.
  UserSettings: {
    personalizationAvailable: () => isDiscoveryPersonalizationOn(),
  },
  RankedAccountVote: {
    profile: async (parent, _, context, info) => {
      if (parent.profile) {
        return parent.profile;
      }
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, (parent.accountId || parent.profileId) as string));
      
      const profile = rows[0] as SocialMediaAccountProfileParent | undefined;
      if (profile && profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }
      return (profile || null) as SocialMediaAccountProfileParent;
    }
  },
  AccountVote: {
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
    deletedAt: (parent) => parent.deletedAt instanceof Date ? parent.deletedAt.toISOString() : (parent.deletedAt || null),
  },
  EventFilter: {
    // `EventFilter.dayOfWeek` is a list type, but the domain's flat shape deliberately carries a lone
    // weekday as a bare string (the compiler accepts both). graphql-js refuses a scalar for a list
    // field -- "Expected Iterable" -- which failed the whole response for a prompt as ordinary as
    // "events on Fridays". Wrap at the boundary, once, for every place an `EventFilter` is returned
    // (Epic 9 review P5).
    dayOfWeek: (parent) => {
      const value: unknown = parent.dayOfWeek;
      if (value === null || value === undefined) {
        return null;
      }
      return (Array.isArray(value) ? value : [value]) as Exclude<EventFilter['dayOfWeek'], undefined>;
    },
  },
  AIEventFilter: {
    resolvedFilter: (parent) => resolveStoredFilter(parent.resolvedFilter).flatFilter as EventFilter | null,
    expression: (parent) => resolveStoredFilter(parent.resolvedFilter).expression as FilterNode,
  },
  Widget: {
    filters: (parent) => resolveStoredFilter(parent.filters).flatFilter as EventFilter | null,
    expression: (parent) => resolveStoredFilter(parent.filters).expression as FilterNode,
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
    deletedAt: (parent) => parent.deletedAt instanceof Date ? parent.deletedAt.toISOString() : (parent.deletedAt || null),
  },
  PublicWidget: {
    filters: (parent) => resolveStoredFilter(parent.filters).flatFilter as EventFilter | null,
    expression: (parent) => resolveStoredFilter(parent.filters).expression as FilterNode,
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
  },
  EmbedDomain: {
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
    deletedAt: (parent) => parent.deletedAt instanceof Date ? parent.deletedAt.toISOString() : (parent.deletedAt || null),
  },
  DefaultLocationChangeRequest: {
    account: async (parent, _, __, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.accountId));

      const profile = rows[0] as SocialMediaAccountProfileParent | undefined;
      if (profile && profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }

      return (profile || null) as SocialMediaAccountProfileParent;
    }
  },
  AccountTypeClassificationReview: {
    account: async (parent, _, __, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.accountId));

      return (rows[0]) || null;
    }
  },
  Report: {
    event: async (parent, _, __, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const rows = await db.select({
        ...requestedFields,
        id: events.id,
        postId: events.postId,
        slug: events.slug,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        durableThumbnailUrl: posts.durableThumbnailUrl,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        videoUrl: posts.videoUrl,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.id, parent.eventId));
      
      return (rows[0]) || null;
    }
  },
  // Story 12.4 (AD-57 Rule 3) -- the id is derived lazily, so an old document that asks only `links { url label }` never needs the secret.
  RegistrationOptionDescriptor: {
    // Story 12.10 (readiness G1-4): the preview text equals the `text` parameter `/go/` puts in the wa.me link (one domain function).
    whatsAppMessage: (parent: { whatsAppEventName?: string | null }, { locale }: { locale?: RegistrationMessageLocale }) =>
      typeof parent.whatsAppEventName === 'string'
        ? composeWhatsAppMessage({ locale: locale ?? 'ID', eventName: parent.whatsAppEventName })
        : null,
  },
  EventLinkDescriptor: {
    id: (parent) => {
      const secret = getLinkIdSecret();
      if (secret === null || !parent.eventId) {
        throw new GraphQLError('Link ids are unavailable', { extensions: { code: 'LINK_ID_UNAVAILABLE' } });
      }
      return toEventLinkPublicId(parent.eventId, deriveEventLinkHash(secret, parent.eventId, parent.url));
    },
    label: (parent) => toSafeRegistrationLabel(parent.label),
    host: (parent) => getDestinationHost(parent.url) || null,
    // Part C (AC 13): the stored destination stays in the parent only so `id` and `host` can be derived; the public read never returns it.
    url: () => null,
  },
  Event: {
    // Story 12.6 Part B: the stored tiers through the one parser that accepts the jsonb-string form (BUG-063); `coreEventName` is never a field.
    eventTiers: (parent) => toServedEventTiers(parent.eventTiers),
    // Story 12.6 Part B (owner gate 2026-12-24): the display rule, counted from "today" in the event's timezone.
    fromPrice: (parent, _args, context) =>
      computeDisplayFromPrice(toServedEventTiers(parent.eventTiers), resolveFromPriceToday(resolveRequestNow(context), parent.fromPriceTimezone)),
    links: (parent) =>
      parent.links === null || parent.links === undefined
        ? null
        : readStoredEventLinks(parent.links).map((link) => ({ eventId: parent.id, ...link })),
    sourceSocialMediaAccountProfile: async (parent, args, context, info) => {
      if (!parent.postId) {
        return null;
      }
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id
      }).from(socialMediaAccountProfiles)
        .innerJoin(posts, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(posts.id, parent.postId));

      return (rows[0]) || null;
    },
    coauthors: async (parent, args, context, info) => {
      if (!parent.postId) {
        return [];
      }
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id
      }).from(postAccountAssociations)
        .innerJoin(socialMediaAccountProfiles, eq(postAccountAssociations.accountId, socialMediaAccountProfiles.id))
        .where(and(eq(postAccountAssociations.postId, parent.postId), eq(postAccountAssociations.role, 'COAUTHOR')))
        .orderBy(asc(postAccountAssociations.createdAt));

      return rows;
    },
    // Story 3.6u (AC1, AD-30 Rule 11) — every post linked to this event (not just the primary
    // post), primary-first-then-link-order. Follows `batchScheduleRowsForEvents`'s batched-`IN`
    // idiom (AD-17): one query over `event_posts`/`posts` keyed by `inArray(eventPosts.eventId,
    // ...)` (a singleton array here since this field is confined to `getEventBySlug`'s singular
    // lookup, AC1), grouped in JS, plus one batched-`IN` follow-up query for every linked post's
    // own `coauthors` (keyed by `postId`, mirroring `Event.coauthors` above but per-post) --
    // never a per-post-per-field N+1.
    sourcePosts: async (parent, args, context, info) => {
      const linkRows = await db.select({
        postId: eventPosts.postId,
        extractionOrdinal: eventPosts.extractionOrdinal,
        linkCreatedAt: eventPosts.createdAt,
        postedAt: posts.publishedAt,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        groupingReason: posts.groupingReason,
        extractedEventCount: posts.extractedEventCount,
        title: posts.title,
        platformPostId: posts.platformPostId,
        postType: posts.platformPostType,
        accountId: socialMediaAccountProfiles.id,
        accountIdentifier: socialMediaAccountProfiles.accountId,
        accountPlatform: socialMediaAccountProfiles.platform,
        accountDisplayName: socialMediaAccountProfiles.displayName,
        accountUsername: socialMediaAccountProfiles.username,
        accountProfileImageUrl: socialMediaAccountProfiles.profileImageUrl,
      }).from(eventPosts)
        .innerJoin(posts, eq(eventPosts.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(inArray(eventPosts.eventId, [parent.id]));

      if (linkRows.length === 0) {
        return [];
      }

      const postIds = linkRows.map((row) => row.postId);
      const coauthorRows = await db.select({
        postId: postAccountAssociations.postId,
        id: socialMediaAccountProfiles.id,
        accountId: socialMediaAccountProfiles.accountId,
        platform: socialMediaAccountProfiles.platform,
        displayName: socialMediaAccountProfiles.displayName,
        username: socialMediaAccountProfiles.username,
        profileImageUrl: socialMediaAccountProfiles.profileImageUrl,
        createdAt: postAccountAssociations.createdAt,
      }).from(postAccountAssociations)
        .innerJoin(socialMediaAccountProfiles, eq(postAccountAssociations.accountId, socialMediaAccountProfiles.id))
        .where(and(inArray(postAccountAssociations.postId, postIds), eq(postAccountAssociations.role, 'COAUTHOR')))
        .orderBy(asc(postAccountAssociations.createdAt));

      const coauthorsByPost = new Map<string, any[]>();
      for (const row of coauthorRows) {
        const list = coauthorsByPost.get(row.postId) ?? [];
        list.push({
          id: row.id,
          accountId: row.accountId,
          platform: row.platform,
          displayName: row.displayName,
          username: row.username,
          profileImageUrl: row.profileImageUrl,
        });
        coauthorsByPost.set(row.postId, list);
      }

      const primaryFirst = (row: { postId: string }) => (row.postId === parent.postId ? 0 : 1);
      const sorted = [...linkRows].sort((a, b) => {
        const primaryDiff = primaryFirst(a) - primaryFirst(b);
        if (primaryDiff !== 0) return primaryDiff;
        const ordinalA = a.extractionOrdinal ?? Number.MAX_SAFE_INTEGER;
        const ordinalB = b.extractionOrdinal ?? Number.MAX_SAFE_INTEGER;
        if (ordinalA !== ordinalB) return ordinalA - ordinalB;
        const createdAtA = a.linkCreatedAt instanceof Date ? a.linkCreatedAt.getTime() : 0;
        const createdAtB = b.linkCreatedAt instanceof Date ? b.linkCreatedAt.getTime() : 0;
        return createdAtA - createdAtB;
      });

      return sorted.map((row) => ({
        postId: row.postId,
        isPrimary: row.postId === parent.postId,
        groupingReason: row.groupingReason ? postGroupingReasonToGraphQL(row.groupingReason) : null,
        extractedEventCount: row.extractedEventCount ?? null,
        title: row.title || null,
        postedAt: row.postedAt instanceof Date ? row.postedAt.toISOString() : (row.postedAt || null),
        sourcePostUrl: row.sourcePostUrl || null,
        originalPostUrl: row.originalPostUrl || null,
        platformPostId: row.platformPostId || null,
        postType: row.postType || null,
        account: row.accountId ? ({
          id: row.accountId,
          accountId: row.accountIdentifier,
          platform: row.accountPlatform,
          displayName: row.accountDisplayName,
          username: row.accountUsername,
          profileImageUrl: row.accountProfileImageUrl,
        } as SocialMediaAccountProfileParent) : null,
        coauthors: coauthorsByPost.get(row.postId) ?? [],
      }));
    },
    schedules: async (parent, args, context, info) => {
      // Story 1.i1h (Task 3.4) — windowed-mode short-circuit. `Query.events`' windowed
      // (`perDayLimit`) branch is schedule-first, so it pre-populates the exact matched
      // schedule(s) for this row on this resolver-internal marker. Checked *first*, ahead of
      // the Story 1.3j `parent.schedules` passthrough below, because the windowed branch
      // deliberately does not select a `schedules` array column.
      //
      // A strict no-op for every other caller: only rows produced by the windowed branch ever
      // carry this property, so Discovery/Feed/Favorites/My-Calendar/the event-detail page all
      // fall straight through to the existing behaviour. Never exposed through the GraphQL
      // schema.
      if (parent.__schedulesPreloaded) {
        return parent.__schedulesPreloaded;
      }
      // Story 1.3j (AC3, AD-17 Rule 2) — passthrough: read the batched schedules already
      // pre-populated on the parent by the `events` resolver. Fall back to the legacy per-row
      // query only when absent (a defensive path for a caller that reaches this resolver
      // without pre-population; never the expected path once this ships).
      if (parent.schedules !== undefined) {
        return parent.schedules;
      }
      const requestedFields = buildOptimizedDrizzleSelect(schedules, info);
      const rows = await db.select({
        ...requestedFields,
        id: schedules.id
      }).from(schedules).where(eq(schedules.eventId, parent.id));
      return rows;
    },
    imageUrl: (parent) => resolveServedImageUrl({
      imageUrl: parent.imageUrl,
      durableImageUrl: parent.durableImageUrl,
      durableThumbnailUrl: parent.durableThumbnailUrl,
      imageUrlExpiresAt: parent.imageUrlExpiresAt,
      isImageStorageOptedIn: parent.isImageStorageOptedIn === true,
    }),
    durableImageUrl: (parent) => parent.durableImageUrl || null,
    durableThumbnailUrl: (parent) => parent.durableThumbnailUrl || null,
    videoUrl: (parent) => parent.videoUrl || null,
    instagramEmbed: async (parent) => {
      const postUrl = parent.originalPostUrl || parent.sourcePostUrl;
      if (!postUrl) {
        return null;
      }
      const adapterResult = await resolveInstagramOEmbed(postUrl);
      return resolveInstagramEmbedResult({
        adapterResult,
        isImageStorageOptedIn: parent.isImageStorageOptedIn === true,
        durableImageUrl: parent.durableImageUrl,
      });
    },
    sourcePostUrl: (parent) => parent.sourcePostUrl || null,
    originalPostUrl: (parent) => parent.originalPostUrl || null,
    publishedAt: (parent) => parent.publishedAt instanceof Date ? parent.publishedAt.toISOString() : (parent.publishedAt || null),
    isFavorited: async (parent, _, context) => {
      // Story 1.3j (AC1, AD-17 Rule 1) — passthrough: read the value pre-populated on the
      // parent by the `events` resolver's batched select. Fall back to the legacy per-row
      // query (with its anonymous/error → false shape preserved) only when absent.
      if (parent.isFavorited !== undefined) {
        return parent.isFavorited;
      }
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: favorites.id })
          .from(favorites)
          .where(and(
            eq(favorites.userId, authUser.userId),
            eq(favorites.eventId, parent.id),
            activeOnly(favorites)
          ));
        return rows.length > 0;
      } catch {
        return false;
      }
    },
    favoriteCount: async (parent) => {
      // Story 1.3j (AC1, AD-17 Rule 1) — passthrough: read the value pre-populated on the
      // parent by the `events` resolver's batched select. Fall back to the legacy per-row
      // query only when absent.
      if (parent.favoriteCount !== undefined) {
        return parent.favoriteCount;
      }
      const rows = await db.select({ count: count() })
        .from(favorites)
        .where(and(
          eq(favorites.eventId, parent.id),
          activeOnly(favorites)
        ));
      return rows[0]?.count ?? 0;
    },
    isAddedToCalendar: async (parent, _, context) => {
      // Story 1.3j (AC1, AD-17 Rule 1) — passthrough: read the value pre-populated on the
      // parent by the `events` resolver's batched select. Fall back to the legacy per-row
      // query (with its anonymous/error → false shape preserved) only when absent.
      if (parent.isAddedToCalendar !== undefined) {
        return parent.isAddedToCalendar;
      }
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: calendarAdditions.id })
          .from(calendarAdditions)
          .where(and(
            eq(calendarAdditions.userId, authUser.userId),
            eq(calendarAdditions.eventId, parent.id),
            activeOnly(calendarAdditions)
          ));
        return rows.length > 0;
      } catch {
        return false;
      }
    },
    isHiddenForCurrentUser: async (parent, _, context) => {
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: reports.id })
          .from(reports)
          .where(and(eq(reports.reporterUserId, authUser.userId), eq(reports.eventId, parent.id)));
        return rows.length > 0;
      } catch {
        return false;
      }
    },
    // Story 11.13: pre-populated by `attachHighlightItems` when requested; an event row that never went through it has none.
    highlightItems: (parent) => (parent as { highlightItems?: string[] }).highlightItems ?? [],
    highlightEntries: (parent) => (parent as { highlightEntries?: HighlightEntry[] }).highlightEntries ?? [],
    isExpiredForCurrentUser: async (parent, _, context) => {
      try {
        const authUser = requireAuth(context);
        const settings = await getOrCreateUserSettings(authUser.userId);
        const hidePastEventsAfterDays = settings.hidePastEventsAfterDays;

        // Own independent `now()` capture — this is a separate resolver invocation/request,
        // not sharing Query.events' request lifecycle (Story 0.36 AC7 Dev Notes).
        const now = resolveRequestNow(context);
        const pastCutoff = { instant: now.toISOString(), hidePastEventsAfterDays };

        // Negated past-event overlaps check
        const rows = await db.select({ id: schedules.id })
          .from(schedules)
          .where(and(
            eq(schedules.eventId, parent.id),
            flaggedOrNoFlaggedRowSql(parent.id),
            sql`${pastRowRangeSql()} && daterange(${buildPastCutoffDateSql(pastCutoff, schedules.timezone, schedules.timezoneStatus)}, NULL, '[]')`
          ));
        return rows.length === 0;
      } catch {
        return false;
      }
    }
  },
  Schedule: {
    // Story 11.13: the generated column is never NULL in Postgres (`is_display AND stage NOT IN (...)`), but drizzle types it nullable.
    displayIsDummy: (parent) => parent.displayIsDummy ?? false,
    isAddedToCalendar: async (parent, _, context) => {
      // Story 1.6c (AC1) — passthrough: read the value pre-populated on the parent by the
      // batched schedules query (`event`/`eventBySlug`, Task 2). Falls back to the legacy
      // per-schedule query only when absent — mirrors the Event-level passthrough pattern
      // already shipped by Story 1.3j (`Event.isFavorited`/`favoriteCount`/`isAddedToCalendar`).
      // Without this check, Task 2's batched `isAddedToCalendar` virtual field would be computed
      // but silently discarded, and this resolver would still issue one query per schedule.
      if (parent.isAddedToCalendar !== undefined) {
        return parent.isAddedToCalendar;
      }
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: calendarAdditions.id })
          .from(calendarAdditions)
          .where(and(
            eq(calendarAdditions.userId, authUser.userId),
            eq(calendarAdditions.scheduleId, parent.id),
            activeOnly(calendarAdditions)
          ));
        return rows.length > 0;
      } catch {
        return false;
      }
    }
  }
};
