import {
  ExtractedEventMessage,
  EventInsertValues,
  EventSourcePostIdentity,
  ScheduleInsertValues,
  ExtractedScheduleMessage,
  EventDetailLevel,
} from './types.js';
import { getPlatformSlug } from '../scraper/platform-registry.js';
import { normalizeOvernightEndDate } from './normalize-overnight-end-date.js';
import { repairScheduleEndDate } from './repair-schedule-end-date.js';
import { normalizeExtractedTime } from './normalize-extracted-time.js';
import { LOCATION_NOT_SPECIFIED } from './unfilled.js';
import { normalizeLocationKeywords } from './normalize-location-keywords.js';
import { ScrapablePlatform } from '../subscriptions/platforms.js';

export function buildEventInsertValues(
  message: ExtractedEventMessage,
  sourcePost: EventSourcePostIdentity | null,
  detailLevel?: EventDetailLevel
): {
  event: EventInsertValues;
  schedules: ScheduleInsertValues[];
} {
  const event: EventInsertValues = {
    postId: message.postId,
    sourceSocialMediaAccountId: message.sourceSocialMediaAccountId,
    eventName: message.eventName,
    types: message.types || [],
    categories: message.categories || [],
    location: message.location ?? LOCATION_NOT_SPECIFIED,
    locationKeywords: normalizeLocationKeywords(message.locationKeywords) ?? null,
    organizerName: message.organizerName || null,
    contactInfo: message.contactInfo || null,
    hasPrivateContact: message.hasPrivateContact ?? false,
    description: message.description || null,
    confidenceScore: message.confidenceScore ?? null,
    links: message.links ?? null,
  };

  // Story 11.4: the facts and post-extraction results, only when the message carries them (an absent key leaves the column NULL).
  if (message.prizes) event.prizes = message.prizes;
  if (message.promos) event.promos = message.promos;
  if (message.inclusions) event.inclusions = message.inclusions;
  if (message.isFree !== undefined) event.isFree = message.isFree;
  if (message.coreEventName !== undefined) event.coreEventName = message.coreEventName;
  if (message.activityType !== undefined) event.activityType = message.activityType;
  if (message.registrationAudience !== undefined) event.registrationAudience = message.registrationAudience;
  if (message.participationMode !== undefined) event.participationMode = message.participationMode;
  if (message.eventTiers) event.eventTiers = message.eventTiers;

  // Story 3.6t — unconditional, unlike `slug`: insertEventWithPrimaryPost always recomputes and
  // overwrites extractionOrdinal at its own DB-write boundary before the real insert, so passing
  // `undefined` through here (a pre-deploy message, AC2) is harmless and needs no special-casing.
  event.extractionOrdinal = message.extractionOrdinal;

  // Story 3.6t — conditional, like `slug`: an omitted detailLevel must leave the key physically
  // absent so Drizzle's events.detail_level DEFAULT 'full' fires, never an explicit 'full' write.
  if (detailLevel !== undefined) {
    event.detailLevel = detailLevel;
  }

  const slug = buildPlatformPrefixedSlug(sourcePost, message.extractionOrdinal);
  if (slug !== undefined) {
    event.slug = slug;
  }

  const schedules: ScheduleInsertValues[] = (message.schedules || []).map((s: ExtractedScheduleMessage) => {
    // The model sometimes writes times the Indonesian way ("20.10:00"), which Postgres rejects and
    // which would fail the whole ingestion message. Normalize first, so the overnight rule and the
    // later time comparisons see valid HH:MM:SS (or null), never the raw string.
    const eventStartTime = normalizeExtractedTime(s.eventStartTime);
    const eventEndTime = normalizeExtractedTime(s.eventEndTime);
    return {
      // Story 11.4 (AC 6, 19): present only when the message carries a stage (the switch is on); absent keeps the column defaults.
      ...(s.stage !== undefined ? { stage: s.stage, stageSource: s.stageSource } : {}),
      // Story 11.13 (AD-58 Rule 2): the model's `isMainSchedule` is ignored. `refreshEventDerivedFields` (backend) sets the one main row
      // and `is_display` after the insert, when the schedule ids exist.
      isMainSchedule: false,
      // Story 11.34: a copy of the message's value, only when present, so the key stays physically absent for a day row and the column default (`day`) fires.
      ...(s.datePrecision !== undefined ? { datePrecision: s.datePrecision } : {}),
      eventStartDate: s.eventStartDate,
      // An overnight event ("21:00 - 02:00", no end date) is stored with the next day as its end
      // date, the shape the correction validator already requires -- see normalizeOvernightEndDate.
      // An end date before the start is repaired first (also for a message already queued): see repairScheduleEndDate.
      eventEndDate:
        normalizeOvernightEndDate(s.eventStartDate, eventStartTime, repairScheduleEndDate(s.eventStartDate, s.eventEndDate), eventEndTime) || null,
      eventStartTime,
      eventEndTime,
      title: s.title || null,
      performers: s.performers || null,
      location: s.location || null,
      locationKeywords: normalizeLocationKeywords(s.locationKeywords) ?? null,
      ticketPrice: s.ticketPrice || null,
      locationDetails: s.locationDetails || null,
      locationResolution: s.locationResolution ?? null,
      latitude: s.locationDetails?.coordinates?.latitude ?? null,
      longitude: s.locationDetails?.coordinates?.longitude ?? null,
      timezone: s.timezone || null,
      timezoneStatus: s.timezoneStatus || null,
      // Story 3.6t (BUG-026) — mapped through from ExtractedScheduleMessage.applicableDaysOfWeek.
      applicableDaysOfWeek: s.applicableDaysOfWeek ?? null,
    };
  });

  return { event, schedules };
}

/**
 * Builds the platform-prefixed event slug (e.g. `ig_p_FakePost07`, or `ig_p_FakePost07~2` for
 * ordinal 2) from the source post's identity, per Architecture Spine AD-16 Rules 1/3/4/8-9.
 *
 * Returns `undefined` — never a guessed/placeholder value — whenever the slug can't be derived:
 * no source post row (`sourcePost` is `null`), the post's `platformPostId`/`platformPostType`
 * are null (unparseable at scrape time, or pre-3.7f data), or the post's `platform` doesn't
 * resolve via `getPlatformSlug()` (unsupported/unrecognized platform). The caller
 * (`buildEventInsertValues`) treats `undefined` as "omit the `slug` key," which lets Drizzle's
 * existing `events.slug` `$defaultFn` (legacy hex) fire unchanged (AC2). The ordinal suffix never
 * fires on top of this fallback path, since it is appended only when a base slug was built.
 *
 * Story 3.6t (AD-16 Rule 9, amended 2026-10-01): the ordinal suffix separator is `~`, not `-`.
 * Instagram shortcodes are base64url and can themselves contain `-`, so a `-`-suffixed slug
 * would be ambiguous between "post X, ordinal N" and "post X-N, ordinal 0" (e.g. `ig_p_FakePost045`
 * vs. `ig_p_FakePost045~2`). `.` is unusable because `apps/web/src/middleware.ts`'s matcher skips
 * any path containing a dot.
 *
 * Story 3.22 — exported (previously private, single-caller) so the legacy-event-slugs backfill
 * script's `reslugLegacyEvents` can compute the exact same slug for an already-stored event
 * being re-keyed, passing that event's own already-stored `extractionOrdinal` through unchanged.
 * Second caller, zero behavior change.
 */
export function buildPlatformPrefixedSlug(
  sourcePost: EventSourcePostIdentity | null,
  extractionOrdinal?: number
): string | undefined {
  if (sourcePost === null || sourcePost.platformPostId === null || sourcePost.platformPostType === null) {
    return undefined;
  }

  const platformSlug = getPlatformSlug(sourcePost.platform as ScrapablePlatform);
  if (!platformSlug) {
    return undefined;
  }

  const base = `${platformSlug}_${sourcePost.platformPostType}_${sourcePost.platformPostId}`;
  return extractionOrdinal !== undefined && extractionOrdinal > 0 ? `${base}~${extractionOrdinal}` : base;
}
