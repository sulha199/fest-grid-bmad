import { JSONSchemaType } from 'ajv';
import { EventType, EventCategory } from '@festgrid/shared-types';
import { GeminiExtractionPayload, GeminiEventPayload, GeminiSchedulePayload, DayOfWeek } from '@festgrid/domain';
import { POST_GROUPING_REASONS, POST_PLAN_SLIDE_ROLES } from '@festgrid/domain/posts';
import {
  ACTIVITY_TYPES,
  EVENT_TIER_AUDIENCES,
  EVENT_TIER_KINDS,
  type EventTier,
  type PrizeFact,
  type PromoFact,
} from '@festgrid/domain';
import { PARTICIPATION_MODES, REGISTRATION_AUDIENCES, DATE_PRECISIONS } from '@festgrid/shared-types';

// Story 11.4: the typed facts of the frozen main prompt (RC). The enums are NOT enforced here (the model-facing schema already holds them
// and a stray value must not reject a whole payload): `readPrizeFacts` / `readPromoFacts` turn an unknown kind into `OTHER`.
const prizeItemSchema: JSONSchemaType<PrizeFact> = {
  type: 'object',
  properties: { kind: { type: 'string' }, value: { type: 'string' }, isTotal: { type: 'boolean', nullable: true } },
  required: ['kind', 'value'],
  additionalProperties: false
};
const promoItemSchema: JSONSchemaType<PromoFact> = {
  type: 'object',
  properties: { kind: { type: 'string' }, value: { type: 'string' }, conditions: { type: 'string', nullable: true } },
  required: ['kind', 'value'],
  additionalProperties: false
};
// The tiers the post-extraction call decided; present in a preview's raw events so Apply writes what ingestion would.
const eventTierSchema: JSONSchemaType<EventTier> = {
  type: 'object',
  properties: {
    label: { type: 'string' },
    kind: { type: 'string', enum: [...EVENT_TIER_KINDS] },
    audience: { type: 'string', enum: [...EVENT_TIER_AUDIENCES] },
    conditions: { type: 'string', nullable: true },
    price: { type: 'number', nullable: true },
    startDate: { type: 'string', nullable: true },
    endDate: { type: 'string', nullable: true },
    lowConfidence: { type: 'boolean' }
  },
  required: ['label', 'kind', 'audience', 'lowConfidence'],
  additionalProperties: false
};

export const geminiScheduleSchema: JSONSchemaType<GeminiSchedulePayload> = {
  type: 'object',
  properties: {
    isMainSchedule: { type: 'boolean' },
    // Story 11.4: the model's stage; any string is accepted here and the stage guard validates it (a stray value must not drop the payload).
    stage: { type: 'string', nullable: true },
    eventStartDate: { type: 'string' },
    eventEndDate: { type: 'string', nullable: true },
    eventStartTime: { type: 'string', nullable: true },
    eventEndTime: { type: 'string', nullable: true },
    title: { type: 'string', nullable: true },
    performers: {
      type: 'array',
      items: { type: 'string' },
      nullable: true
    },
    location: { type: 'string', nullable: true },
    // Place names for searching `location`, most specific first; normalized later by `normalizeLocationKeywords` (packages/domain).
    locationKeywords: { type: 'array', items: { type: 'string' }, nullable: true },
    locationCountryCode: { type: 'string', nullable: true },
    ticketPrice: { type: 'string', nullable: true },
    // Story 3.6s (BUG-026) — reuses the existing DayOfWeek enum (packages/domain) as the
    // allowed-values source, matching the Gemini-facing schema's own enum list.
    applicableDaysOfWeek: {
      type: 'array',
      items: { type: 'string', enum: Object.values(DayOfWeek) },
      nullable: true
    },
    // Story 11.34 (AD-61, AD-44 Rule 2): the model marks a month-only date `month`; absent or null means `day`. `applyMonthPrecision` (domain) normalises it.
    datePrecision: { type: 'string', enum: [...DATE_PRECISIONS, null], nullable: true }
  },
  required: ['isMainSchedule', 'eventStartDate'],
  additionalProperties: false
};

// Story 3.6s — mirrors today's (pre-3.6s) extractedEventSchema's per-event fields, now nested
// under the post-level `events` array, plus the new `organizerHandle`. `additionalProperties:
// false` stays load-bearing here (same pattern as geminiScheduleSchema): a real Gemini response
// carrying an undeclared per-event field is silently dropped unless declared here in the same
// change as the Gemini-side schema (build-gemini-request.ts).
export const geminiEventSchema: JSONSchemaType<GeminiEventPayload> = {
  type: 'object',
  properties: {
    eventName: { type: 'string' },
    types: {
      type: 'array',
      items: { type: 'string', enum: Object.values(EventType) }
    },
    categories: {
      type: 'array',
      items: { type: 'string', enum: Object.values(EventCategory) }
    },
    schedules: {
      type: 'array',
      items: geminiScheduleSchema
    },
    location: { type: 'string', nullable: true },
    locationKeywords: { type: 'array', items: { type: 'string' }, nullable: true },
    locationCountryCode: { type: 'string', nullable: true },
    organizerName: { type: 'string', nullable: true },
    contactInfo: { type: 'string', nullable: true },
    hasPrivateContact: { type: 'boolean', nullable: true },
    description: { type: 'string', nullable: true },
    // Story 0.37 — additional links mentioned in the source content ({url, label?}[]).
    // Nested array-of-objects (mirrors geminiScheduleSchema), not a flat-string field.
    links: {
      type: 'array',
      nullable: true,
      maxItems: 10,
      items: {
        type: 'object',
        properties: {
          url: { type: 'string' },
          label: { type: 'string', nullable: true }
        },
        required: ['url'],
        additionalProperties: false
      }
    },
    confidenceScore: { type: 'number', minimum: 0, maximum: 1 },
    // Story 3.6l — model-self-reported completeness signal, logging-only, never persisted.
    minScheduleCount: { type: 'number', nullable: true },
    expectedScheduleNames: { type: 'array', items: { type: 'string' }, nullable: true },
    // Story 3.6s (AD-30 Rule 5) — the @handle tagged for this specific item.
    organizerHandle: { type: 'string', nullable: true },
    // Story 11.4: typed facts of the frozen main prompt.
    prizes: { type: 'array', items: prizeItemSchema, nullable: true },
    promos: { type: 'array', items: promoItemSchema, nullable: true },
    inclusions: { type: 'array', items: { type: 'string' }, nullable: true },
    isFree: { type: 'boolean', nullable: true },
    // Story 11.4: the post-extraction call's results, set by code after the main call (never by the main model); carried by the
    // re-extract preview to Apply. Matching inputs only, never exposed through GraphQL (AD-60).
    coreEventName: { type: 'string', nullable: true },
    activityType: { type: 'string', enum: [...ACTIVITY_TYPES], nullable: true },
    registrationAudience: { type: 'string', enum: [...REGISTRATION_AUDIENCES], nullable: true },
    participationMode: { type: 'string', enum: [...PARTICIPATION_MODES], nullable: true },
    eventTiers: { type: 'array', items: eventTierSchema, nullable: true }
  },
  required: ['eventName', 'types', 'categories', 'schedules', 'confidenceScore'],
  additionalProperties: false
};

export const extractedEventSchema: JSONSchemaType<GeminiExtractionPayload> = {
  type: 'object',
  properties: {
    isEvent: { type: 'boolean' },
    // Story 3.6s — deliberately NO `maxItems` here (unlike the Gemini-facing schema in
    // build-gemini-request.ts): if the model ever ignores the prompt's cap instruction and
    // returns far more events than configured, a strict AJV `maxItems` would reject the ENTIRE
    // payload, losing all of that real extracted data to the existing `if (!isValid) return`
    // failure path. The actual enforcement point is a code-level truncation in
    // process-ai-job.ts, which keeps the first N events and logs a warning -- this mirrors this
    // codebase's established best-effort-degrade philosophy (image-fetch/location-resolution/
    // backfill failures all degrade gracefully) rather than a new hard-fail mode.
    events: {
      type: 'array',
      items: geminiEventSchema
    },
    // Story 3.6s (AD-30 Rule 5) — nullable/not required: forcing a meaningless grouping
    // classification on a non-event post (isEvent: false) has no value.
    groupingReason: { type: 'string', enum: [...POST_GROUPING_REASONS], nullable: true },
    groupingRationale: { type: 'string', nullable: true },
    // Short post-level headline/title (persisted to posts.title; heads the Related Events group).
    postTitle: { type: 'string', nullable: true },
    minEventCount: { type: 'number', nullable: true },
    skippedItems: { type: 'array', items: { type: 'string' }, nullable: true },
    // Story 3.6m (AD-28 Rule 1) — load-bearing: additionalProperties is false below, so a real
    // Gemini response carrying these fields (once the prompt asks for them, build-gemini-
    // request.ts) would fail AJV validation and be silently dropped unless this mirrors that
    // schema's addition in the same change. Nullable/not required — logging-only in this story.
    hasFaceImage: { type: 'boolean', nullable: true },
    faceImageCount: { type: 'number', nullable: true },
    // AD-46 Rule 2: the advisory post plan. Load-bearing like the two above: additionalProperties is false, so a
    // response carrying these fields would be dropped unless this mirrors the model-facing schema.
    claimedItemCount: { type: 'number', nullable: true },
    slideRoles: { type: 'array', items: { type: 'string', enum: [...POST_PLAN_SLIDE_ROLES] }, nullable: true },
    itemsPerListSlide: { type: 'number', nullable: true },
    dateRangeCovered: { type: 'string', nullable: true },
    moreItemsLikely: { type: 'boolean', nullable: true }
  },
  required: ['isEvent', 'events'],
  additionalProperties: false
};
