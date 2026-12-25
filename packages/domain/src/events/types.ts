import { EventType, EventCategory, LocationDetails, LocationResolution, EventLink } from '@festgrid/shared-types';
import { type PostGroupingReason } from '../posts/types.js';
import type { RegistrationOptionDraft } from './select-registration-options.js';
import type { PrizeFact, PromoFact } from './highlight-facts.js';
import type { EventTier } from './event-tiers.js';
import type { ActivityType } from './extraction-facts.js';
import type { ParticipationModeValue, RegistrationAudienceValue, ScheduleStage, DatePrecision } from '@festgrid/shared-types';

/** Story 11.4: where a written stage came from by an extraction (a person's stage is never written by the extraction). */
export type ExtractionStageSource = 'model' | 'rule_v2';

// Closed set for events.detail_level (Architecture Spine AD-30 Rule 1, Story 3.6r). A 'stub'
// event is created from a roundup item with no readable date/location (3.6s); every event
// shipped before this story is 'full' (the column's own NOT NULL DEFAULT 'full').
export const EVENT_DETAIL_LEVELS = ['stub', 'full'] as const;
export type EventDetailLevel = (typeof EVENT_DETAIL_LEVELS)[number];

export interface GeminiSchedulePayload {
  isMainSchedule: boolean;
  /** Story 11.4: the model's stage as returned (the frozen schema lists six values; the stage guard validates). Absent on older payloads. */
  stage?: string;
  eventStartDate: string;
  eventEndDate?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  title?: string;
  performers?: string[];
  location?: string;
  /** Place names to search for, most specific first (venue, area, city). Optional; see `normalizeLocationKeywords`. */
  locationKeywords?: string[];
  /** ISO-2 country of `location`, set by the keywords generator for the geocoder. Carried in the re-extract preview's raw events to Apply; never stored on events or schedules and not on the message. */
  locationCountryCode?: string;
  ticketPrice?: string;
  // Story 3.6s (BUG-026) — populated only when the source text states the schedule recurs on
  // specific weekdays within a date span. Reuses the existing DayOfWeek enum values
  // (packages/domain/src/events/buildEventsQueryCondition.ts) as its allowed-values source.
  applicableDaysOfWeek?: string[];
  /** Story 11.34: `month` when the source gives only a month (the model's optional field; absent, `null` and `day` all mean a day row). `applyMonthPrecision` normalises it. */
  datePrecision?: DatePrecision | null;
}

// Story 3.6s — the fields that used to be flat on GeminiExtractionPayload now live on this
// per-event interface. One GeminiExtractionPayload may carry several of these (AD-30 Rule 5).
export interface GeminiEventPayload {
  eventName: string;
  types: string[];
  categories: string[];
  schedules: GeminiSchedulePayload[];
  location?: string;
  /** Place names to search for, most specific first (venue, area, city). Optional; see `normalizeLocationKeywords`. */
  locationKeywords?: string[];
  /** ISO-2 country of `location`, set by the keywords generator for the geocoder. Carried in the re-extract preview's raw events to Apply; never stored on events or schedules and not on the message. */
  locationCountryCode?: string;
  organizerName?: string;
  contactInfo?: string;
  hasPrivateContact?: boolean;
  description?: string;
  confidenceScore: number;
  // Story 0.37 — any explicit additional links found in the source content.
  links?: EventLink[];
  // Story 3.6l — model-self-reported completeness signal, logging-only, never persisted
  // (absent from ExtractedEventMessage/EventInsertValues/schedules and any DB-facing type).
  minScheduleCount?: number;
  expectedScheduleNames?: string[];
  // Story 3.6s (AD-30 Rule 5) — the @handle tagged for this specific item, captured at
  // extraction time because a CURATOR_GUIDE post's caption is nulled after extraction
  // (Story 3.4o). Not read by anything in this story; carried for Story 3.6v's matching pass.
  organizerHandle?: string;
  // Story 11.4: the typed facts of the frozen main prompt (RC) and the post-extraction call's results. All optional: a payload without
  // them (an older queue message, a preview made before the deploy) stays valid.
  prizes?: PrizeFact[];
  promos?: PromoFact[];
  inclusions?: string[];
  isFree?: boolean;
  /** Matching inputs only; never exposed through GraphQL (AD-60). Carried in the re-extract preview's raw events to Apply. */
  coreEventName?: string | null;
  activityType?: ActivityType | null;
  registrationAudience?: RegistrationAudienceValue | null;
  participationMode?: ParticipationModeValue | null;
  /** Tiers decided by `decideEventTiers` (two or more); carried to Apply by the preview. */
  eventTiers?: EventTier[];
}

export interface GeminiExtractionPayload {
  isEvent: boolean;
  events: GeminiEventPayload[];
  // Story 3.6s (AD-30 Rule 5) — the post-level grouping decision. Optional/not persisted-from-
  // here: posts.grouping_reason (Story 3.6r) is populated by a later story's ingestion step,
  // not by this payload type directly.
  groupingReason?: PostGroupingReason;
  /** Short post-level headline/title (best-effort; roundup posts especially). */
  postTitle?: string | null;
  // Story 3.6s — one-sentence model self-explanation of the grouping decision, for debugging
  // only. Deliberately never read by any downstream code in this story and never persisted —
  // do not add it to ExtractedEventMessage or any DB-facing type (AD-30 Rule 5).
  groupingRationale?: string;
  // Story 3.6s — model's own best-effort count of distinct events it believes the content
  // describes, mirroring minScheduleCount's existing self-report/logging-only pattern.
  minEventCount?: number;
  // Story 3.6s — brief human-readable reason per roundup item skipped for missing a readable
  // date or location (e.g. "Jakarta Fun Run — no date stated"). Logging-only.
  skippedItems?: string[];
  // Story 3.6m (AD-28 Rule 1) — model self-reported, once for the whole post, pre-filter signal
  // for Story 3.6n's face-detection/blur pass: whether any provided image shows a visible
  // person. Logging-only in this story (processAiJob) — never added to ExtractedEventMessage,
  // EventInsertValues, or any other DB-facing/persisted type, and never exposed via GraphQL.
  // Actual persistence into extraction_audit_logs is Story 3.6p's scope (AD-29).
  hasFaceImage?: boolean;
  // Story 3.6m — advisory/best-effort count of distinct people visible across the provided
  // image(s), never trusted as an exact count. Same logging-only scope as hasFaceImage above.
  faceImageCount?: number;
  // AD-46 Rule 2 (cursor extraction): the advisory post plan of a multi-slide post, all optional and never persisted.
  // It informs the continue decision (density, the "known partial" note) and is never the decision itself.
  /** The item count the post claims to list ("203 events in 2027" gives 203). */
  claimedItemCount?: number;
  /** One role per provided image, in order (`POST_PLAN_SLIDE_ROLES`). */
  slideRoles?: string[];
  /** The typical number of items on a list slide. */
  itemsPerListSlide?: number;
  /** The date span the items cover, "YYYY-MM-DD..YYYY-MM-DD". */
  dateRangeCovered?: string;
  /** More items likely continue on slides that were not provided. */
  moreItemsLikely?: boolean;
}

// Story 3.6p — one entry per extracted event inside an extraction_audit_logs row's
// eventsCompleteness jsonb array (AD-29 Rule 6's shape decision for this table).
export interface ExtractionAuditEventCompleteness {
  // Position of this event within THIS extraction attempt's raw events[] array (0-based,
  // Gemini's own per-event response order, post-truncation) -- NOT the same value as the
  // deterministic extractionOrdinal assigned later by assignExtractionOrdinals()/persisted
  // as events.extraction_ordinal (Story 3.6t). Correlating an entry here back to its
  // eventually-ingested events row by position is not reliable across the two orderings and
  // is explicitly out of scope for this story -- see Dev Notes.
  eventIndex: number;
  minScheduleCount: number | null;
  expectedScheduleNames: string[] | null;
  confidenceScore: number;
  // Extraction-time count (event.schedules.length in the AJV-accepted payload), NOT the
  // DB-persisted count -- confirmed with the user at this story's creation; see Dev Notes
  // "Design Decisions Confirmed With The User" for the two cases where this can diverge from
  // the literal ground truth Architecture Spine AD-29 Rule 2 describes.
  actualScheduleCount: number;
}

export type ScheduleTimezoneStatus = 'RESOLVED' | 'NEEDS_CLARIFICATION';

export interface ScheduleTimezoneResolution {
  timezone?: string;
  timezoneStatus: ScheduleTimezoneStatus;
}

export interface ExtractedScheduleMessage {
  isMainSchedule: boolean;
  /** Story 11.4: written only while the stage switch is on (AC 19); absent means "keep the default". */
  stage?: ScheduleStage;
  stageSource?: ExtractionStageSource;
  eventStartDate: string;
  eventEndDate?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  title?: string;
  performers?: string[];
  location?: string;
  /** Place names to search for, most specific first (venue, area, city). Optional; see `normalizeLocationKeywords`. */
  locationKeywords?: string[];
  ticketPrice?: string;
  locationDetails?: LocationDetails;
  /** How `locationDetails` was found (ladder step, none, skipped); absent when the schedule was never looked up. */
  locationResolution?: LocationResolution;
  timezone?: string;
  timezoneStatus?: ScheduleTimezoneStatus;
  // Story 3.6s (BUG-026) — threaded through from GeminiSchedulePayload. Mapping into
  // ScheduleInsertValues is explicitly Story 3.6t's job, not this story's.
  applicableDaysOfWeek?: string[];
  /** Story 11.34: present only for a `month` row (an absent key keeps an old-shape message identical, and a day row is never marked). */
  datePrecision?: DatePrecision;
}

export interface ExtractedEventMessage {
  postId: string;
  sourceSocialMediaAccountId: string;
  eventName: string;
  types: EventType[];
  categories: EventCategory[];
  schedules: ExtractedScheduleMessage[];
  location?: string;
  /** Place names to search for, most specific first (venue, area, city). Optional; see `normalizeLocationKeywords`. */
  locationKeywords?: string[];
  organizerName?: string;
  contactInfo?: string;
  hasPrivateContact?: boolean;
  description?: string;
  confidenceScore: number;
  // Story 0.37 — sanitized via sanitizeEventLinks before reaching this message shape.
  links?: EventLink[];
  /**
   * Story 12.1 (AD-55) -- the registration links picked from `links` by `selectRegistrationOptions`, written to `registration_options`
   * in the event's own transaction. Story 12.8: also the phone options (`PHONE`/`WHATSAPP`, E.164 in `phoneE164`, only for a post with
   * exactly one event); the number rides this message to the ingestor, so `DataIngestionQueueDlq` keeps a failed message for 1 day. Absent
   * when there are none, and on a `DataIngestionQueue` message enqueued before the deploy: ingestion treats absence as "none".
   */
  registrationOptions?: RegistrationOptionDraft[];
  // Story 3.6s (AD-30 Rule 5) — threaded through from GeminiEventPayload.organizerHandle for
  // Story 3.6v's matching pass to read later. Not read by anything in this story. Mapping into
  // EventInsertValues is explicitly Story 3.6t's job, not this story's.
  organizerHandle?: string;
  // Story 3.6t — optional for backward compatibility: a DataIngestionQueue message enqueued
  // before this story's deploy has no such field at all. processIngestionJob/
  // insertEventWithPrimaryPost already treat its absence as ordinal 0 (AC2).
  extractionOrdinal?: number;
  // Story 11.4: facts and post-extraction results; absent keys mean "none" so a queue message enqueued before the deploy stays valid.
  prizes?: PrizeFact[];
  promos?: PromoFact[];
  inclusions?: string[];
  /** `true` only with a free cue in the caption (gate item 1); never `false`. */
  isFree?: true;
  coreEventName?: string;
  activityType?: ActivityType;
  registrationAudience?: RegistrationAudienceValue;
  participationMode?: ParticipationModeValue;
  eventTiers?: EventTier[];
}

// Story 3.7g — a plain, DB/ORM-decoupled shape describing the fields of a `posts` row that
// `buildEventInsertValues()` needs to derive a platform-prefixed slug. Deliberately NOT
// `typeof posts.$inferSelect` (or any other Drizzle-derived type): packages/domain is imported
// directly by apps/web as well as apps/backend, so per project-context.md's Code Organization
// rule it must stay free of any dependency on @festgrid/database's Drizzle schema types.
export interface EventSourcePostIdentity {
  platform: string;
  platformPostId: string | null;
  platformPostType: string | null;
}

export interface EventInsertValues {
  postId: string;
  sourceSocialMediaAccountId: string;
  eventName: string;
  types: string[];
  categories: string[];
  location: string;
  /** Search keywords for `location` (most specific first); null when the extraction gave none. */
  locationKeywords?: string[] | null;
  organizerName?: string | null;
  contactInfo?: string | null;
  hasPrivateContact: boolean;
  description?: string | null;
  confidenceScore?: number | null;
  links?: EventLink[] | null;
  // Story 3.7g — present only when a platform-derivable slug was built from the source post's
  // platformPostId/platformPostType (e.g. `ig_p_Cx9uWttkSN`); omitted otherwise so Drizzle's
  // `events.slug` `$defaultFn` (legacy hex) fires on insert. Never set to `undefined` explicitly
  // — the key must be physically absent for the fallback to engage (see
  // build-event-insert-values.ts for why).
  slug?: string;
  // Story 3.6t — threaded through unconditionally from the message (never conditionally
  // omitted like `slug`): insertEventWithPrimaryPost always recomputes/overwrites this at its
  // own DB-write boundary, so the undefined-vs-absent-key distinction doesn't matter here.
  extractionOrdinal?: number;
  // Story 3.6t — present only when the caller (process-ingestion-job.ts) has already resolved
  // the stub/full decision; omitted otherwise so the DB's own DEFAULT 'full' fires, mirroring
  // the existing `slug?:` omit-the-key pattern.
  detailLevel?: EventDetailLevel;
  // Story 11.4: the columns the extraction now fills. `null` = the post did not say.
  prizes?: PrizeFact[] | null;
  promos?: PromoFact[] | null;
  inclusions?: string[] | null;
  isFree?: boolean | null;
  coreEventName?: string | null;
  activityType?: string | null;
  registrationAudience?: RegistrationAudienceValue | null;
  participationMode?: ParticipationModeValue | null;
  eventTiers?: EventTier[] | null;
}

export interface ScheduleInsertValues {
  eventId?: string; // set after event insert
  isMainSchedule: boolean;
  /** Story 11.4: present only when the extraction decided a stage (switch on); omitted so the column defaults (`event`, `default`) fire. */
  stage?: ScheduleStage;
  stageSource?: ExtractionStageSource;
  /** Story 11.33: omitted so the column defaults to `day`; carries `month` only for a copy of a stored `month` row or a month row of the extraction (Story 11.34, `applyMonthPrecision`). */
  datePrecision?: DatePrecision;
  eventStartDate: string;
  eventEndDate?: string | null;
  eventStartTime?: string | null;
  eventEndTime?: string | null;
  title?: string | null;
  performers?: string[] | null;
  location?: string | null;
  /** Search keywords for `location` (most specific first); null when the extraction gave none. */
  locationKeywords?: string[] | null;
  ticketPrice?: string | null;
  locationDetails?: LocationDetails | null;
  /** How `locationDetails` was found; null when no lookup was attempted. */
  locationResolution?: LocationResolution | null;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string | null;
  timezoneStatus?: ScheduleTimezoneStatus | null;
  // Story 3.6t — mapped through from ExtractedScheduleMessage.applicableDaysOfWeek (BUG-026,
  // shipped on the message by Story 3.6s but explicitly left unmapped to this type until now).
  applicableDaysOfWeek?: string[] | null;
}

export interface ProposedScheduleCorrection {
  id?: string;
  isMainSchedule: boolean;
  eventStartDate: string;
  eventEndDate?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  title?: string;
  performers?: string[];
  location?: string;
  ticketPrice?: string;
}

export interface ProposedEventCorrection {
  eventName: string;
  types: EventType[];
  categories: EventCategory[];
  location: string;
  organizerName?: string;
  contactInfo?: string;
  description?: string;
  schedules: ProposedScheduleCorrection[];
  // Story 4.10 — additive, optional. Three-state semantics on the write path
  // (submitCorrection, apps/backend/src/schema/resolvers.ts): omitted = leave the event's
  // existing `links` column unchanged; `[]` = clear it; non-empty array = full replace.
  links?: EventLink[];
}
