import { EventType, EventCategory, LocationDetails, LocationResolution } from '@festgrid/shared-types';
import { GeminiEventPayload, ExtractedEventMessage, ExtractedScheduleMessage, ScheduleTimezoneResolution } from './types.js';
import { matchesChildrensDataKeywordFilter } from './matches-childrens-data-keyword-filter.js';
import { sanitizeEventLinks } from './sanitize-event-links.js';
import { selectRegistrationOptions, type RegistrationOptionDraft } from './select-registration-options.js';
import { selectRegistrationPhones } from './select-registration-phones.js';
import { selectQrRegistrationOptions } from './select-qr-registration-options.js';
import { scrubExtractedEvent } from './scrub-event-payload.js';
import type { DetectedRegistrationPhone } from '../contact/detect-registration-phones.js';
import { normalizeLocationKeywords } from './normalize-location-keywords.js';
import {
  guardScheduleStages,
  normalizeActivityType,
  normalizeCoreEventName,
  normalizeParticipationMode,
  normalizeRegistrationAudience,
  captionHasFreeCue,
  readPrizeFacts,
  readPromoFacts,
  boundExtractedFacts,
} from './extraction-facts.js';
import { readStoredEventTiers } from './event-tiers.js';

// Story 3.6s — retyped from GeminiExtractionPayload (now the post-level wrapper carrying
// `events[]`) to GeminiEventPayload (one event's worth of fields). The caller
// (process-ai-job.ts) now calls this function once per extracted event, which is what makes
// AC4's "per event" guard requirement (timezone/private-contact/performer-leakage) hold -- this
// function's own logic is otherwise unchanged (see Task 6.2's no-shared-mutable-state test).
export function transformGeminiResponseToEventInfo(
  rawPayload: GeminiEventPayload,
  context: {
    postId: string;
    sourceSocialMediaAccountId: string;
    /**
     * The account default location the event INHERITS (Story 11.19): set only when the deciding account is a confirmed organizer
     * or venue (`shouldInheritAccountDefaultLocation`). Never pass an account's plain default: a curator's home city is not the
     * event's place.
     */
    inheritedDefaultLocation?: LocationDetails;
    resolvedScheduleLocations: Map<number, LocationDetails>;
    /** How each geocoded schedule was resolved (`LocationResolution`), by schedule index; optional. */
    resolvedScheduleResolutions?: Map<number, LocationResolution>;
    scheduleTimezoneResolutions?: Map<number, ScheduleTimezoneResolution>;
    sourcePostText?: string;
    /**
     * The children's-data keyword filter's verdict for the whole post, when the caller no longer has
     * the caption (the moderator re-extract Apply runs after the caption was blanked, so the preview
     * records the verdict while it still had it). Wins over `sourcePostText` when present.
     */
    childrensDataMatch?: boolean;
    /**
     * The registration options already decided for this event (Story 12.1), when the caller no longer has the caption (the moderator
     * re-extract Apply: the preview computed them while the caption existed). Wins over the rule when present, including `[]`: an
     * empty list means "none", never "recompute from a caption that is gone".
     */
    registrationOptions?: RegistrationOptionDraft[];
    /**
     * Story 11.4 (AC 19): the stage switch. Stages are carried (`stage`, `stageSource`) only when `true`; absent or `false` drops every
     * model stage and skips the stage guard, so the schedule columns keep their defaults. Never defaulted on here: the caller reads
     * `env.stageWritesEnabled`.
     */
    stageWritesEnabled?: boolean;
    /**
     * Story 11.4 (AC 9): `true` only for the moderator re-extract Apply, which runs after the caption was blanked and carries the `isFree`
     * value the preview already checked against the caption. Every other caller leaves it unset, so a missing caption is no free cue.
     */
    isFreeChecked?: boolean;
    /**
     * Story 12.8: the numbers `detectRegistrationPhones` found in the post caption (the caller runs the detector once per post, so this
     * file never loads the phone library, which stays backend-only). Absent means "none found / no caption". They are removed from
     * `contactInfo` and, under D4, become phone options.
     */
    detectedPhones?: readonly DetectedRegistrationPhone[];
    /**
     * Story 12.8 (D4): how many events the post yields after the per-post cap. Phone options are attached only when it is exactly 1;
     * absent (the stepped extraction path, which cannot know the final count) attaches none.
     */
    postEventCount?: number;
    /**
     * Story 12.2: the raw strings the QR decoder read from the post's images (the caller decoded them once per post). Never logged or
     * stored: only a usable URL becomes an option, and only when `postEventCount` is 1. Absent means "not decoded".
     */
    decodedQrPayloads?: readonly string[];
  }
): ExtractedEventMessage {
  // 0. Story 12.8: every free-text field passes the contact scrub before the message is built; `contactInfo` keeps office numbers and
  // loses the registration numbers found in the same post (they live only in their option, FR133).
  const phones = selectRegistrationPhones(context.detectedPhones ?? [], { postEventCount: context.postEventCount });
  const payload = scrubExtractedEvent(rawPayload, phones.detectedE164);
  // 1. Filter valid types and categories, fallback to OTHER if empty
  const validTypes = payload.types.filter((t): t is EventType =>
    Object.values(EventType).includes(t as EventType)
  );
  const types = validTypes.length > 0 ? validTypes : [EventType.OTHER];

  const validCategories = payload.categories.filter((c): c is EventCategory =>
    Object.values(EventCategory).includes(c as EventCategory)
  );
  // Story 0.52 (AD-44 Rule 2), amended by Story 0.54 (AD-44 Rule 2, [AMENDED 2026-10-24]):
  // valid-category filter (above), then dedupe (preserving first occurrence / model order) so a
  // repeated category can never displace a distinct one past the cap below nor silently empty
  // out an all-duplicate-OTHER list, then split into "real" categories and whether OTHER was
  // present, then truncate "real" to the first 6 (in model order) -- OTHER never counts against
  // this safety cap and is never dropped, only appended last when present -- then empty-fallback
  // last. This supersedes the old cap-4/OTHER-exclusive rule: OTHER is now non-exclusive (kept
  // alongside real categories, moved to the end) and the cap is a safety cap of 6, not a forced
  // truncation of ordinary multi-subject posts.
  const categoriesDeduped: EventCategory[] = Array.from(new Set(validCategories));
  const hasOther = categoriesDeduped.includes(EventCategory.OTHER);
  const realCategories = categoriesDeduped.filter((c) => c !== EventCategory.OTHER).slice(0, 6);
  let categories: EventCategory[] = hasOther ? [...realCategories, EventCategory.OTHER] : realCategories;
  if (categories.length === 0) {
    categories = [EventCategory.OTHER];
  }

  // 2. Resolve top-level location
  const location = payload.location || (context.inheritedDefaultLocation
    ? (context.inheritedDefaultLocation.formattedAddress ?? context.inheritedDefaultLocation.placeName)
    : undefined);

  const eventKeywords = payload.location?.trim() ? normalizeLocationKeywords(payload.locationKeywords) : undefined;

  // 3. Map schedules, attaching resolved schedule locations and timezone resolutions.
  // Discard-at-classification enforcement (Story 3.6k, AC1): when the raw scraped
  // post text matches the children's-data keyword filter, performers are suppressed
  // entirely for every schedule of the resulting event -- the pipeline itself never
  // writes individual performer names for a matched post, independent of whatever
  // Gemini extracted.
  const childrensDataMatch = context.childrensDataMatch ?? matchesChildrensDataKeywordFilter(context.sourcePostText);
  // Story 11.4: the stage of each row (switch on only): the model's valid value, else the title rule (the stage guard, AD-58 Rule 1).
  const stages = context.stageWritesEnabled
    ? guardScheduleStages(payload.schedules.map((sch) => ({ title: sch.title ?? null, startDate: sch.eventStartDate, endDate: sch.eventEndDate ?? null, stage: sch.stage })))
    : null;
  const schedules: ExtractedScheduleMessage[] = payload.schedules.map((sch, i) => {
    const locationDetails = context.resolvedScheduleLocations.get(i);
    const locationResolution = context.resolvedScheduleResolutions?.get(i);
    const timezoneResolution = context.scheduleTimezoneResolutions?.get(i);
    // Only next to a location text of its own (like the event's): a list must describe the text it sits next to.
    const scheduleKeywords = sch.location?.trim() ? normalizeLocationKeywords(sch.locationKeywords) : undefined;
    return {
      isMainSchedule: sch.isMainSchedule,
      ...(stages ? { stage: stages[i].stage, stageSource: stages[i].stageSource } : {}),
      eventStartDate: sch.eventStartDate,
      eventEndDate: sch.eventEndDate,
      eventStartTime: sch.eventStartTime,
      eventEndTime: sch.eventEndTime,
      title: sch.title,
      performers: childrensDataMatch ? undefined : sch.performers,
      location: sch.location,
      // Present only when the model gave usable keywords: an absent key keeps an old-shape message identical to before.
      ...(scheduleKeywords ? { locationKeywords: scheduleKeywords } : {}),
      ticketPrice: sch.ticketPrice,
      applicableDaysOfWeek: sch.applicableDaysOfWeek,
      // Story 11.34: a copy of the value, only for a `month` row (`applyMonthPrecision` is the one writer); an absent key keeps an old-shape message identical.
      ...(sch.datePrecision === 'month' ? { datePrecision: sch.datePrecision } : {}),
      locationDetails,
      // Present only when a lookup was attempted: an absent key keeps an old-shape message identical to before.
      ...(locationResolution ? { locationResolution } : {}),
      timezone: timezoneResolution?.timezone,
      timezoneStatus: timezoneResolution?.timezoneStatus
    };
  });

  // 4. Discard-at-classification enforcement (AC2): a private-contact classification
  // always wins over whatever contactInfo the prompt/schema separation returned --
  // never trust that separation alone, since a model response is not contractually
  // bound to honor it. The raw private value is never passed through.
  const contactInfo = payload.hasPrivateContact === true ? undefined : payload.contactInfo;

  // 5. Sanitize any raw links Gemini extracted (Story 0.37, AC2): drops non-http(s) URLs,
  // trims/discards empty labels, and caps at 10 entries.
  const links = sanitizeEventLinks(payload.links);

  // 6. Registration options (Story 12.1, AD-55): picked by the one domain rule from every sanitized link; the caption decides `source`.
  // Present only when there is at least one (absent-not-empty, so an old-shape message stays identical).
  // Story 12.2: decoded QR links come last (after the caption links and the phones), one-event posts only, and never when an override is given.
  const pickedLinks = context.registrationOptions ? [] : selectRegistrationOptions(links, context.sourcePostText);
  const registrationOptions: RegistrationOptionDraft[] =
    context.registrationOptions ?? [
      ...pickedLinks,
      ...phones.drafts,
      ...selectQrRegistrationOptions(context.decodedQrPayloads ?? [], {
        postEventCount: context.postEventCount,
        links,
        existing: pickedLinks
      })
    ];

  // Story 11.4: typed facts and the post-extraction call's results; absent-not-empty, so an old-shape message stays identical.
  const { prizes, promos, inclusions } = boundExtractedFacts({
    prizes: readPrizeFacts(payload.prizes),
    promos: readPromoFacts(payload.promos),
    inclusions: (payload.inclusions ?? []).map((item) => (typeof item === 'string' ? item.trim() : '')).filter((item) => item !== ''),
  });
  // `isFree` (gate item 1): `true` is kept only on a free cue in the caption. The one exception is the re-extract Apply, which has no
  // caption and says so with `isFreeChecked: true` (the preview already checked the value). A missing caption on any other path is no
  // cue (an image-only or cleared post). `false` and absent are never stored.
  const isFree = payload.isFree === true && (context.isFreeChecked === true || captionHasFreeCue(context.sourcePostText));
  const coreEventName = normalizeCoreEventName(payload.coreEventName);
  const activityType = normalizeActivityType(payload.activityType);
  const registrationAudience = normalizeRegistrationAudience(payload.registrationAudience);
  const participationMode = normalizeParticipationMode(payload.participationMode);
  const eventTiers = readStoredEventTiers(payload.eventTiers);

  return {
    postId: context.postId,
    sourceSocialMediaAccountId: context.sourceSocialMediaAccountId,
    eventName: payload.eventName,
    types,
    categories,
    schedules,
    location,
    // The model's own keywords only: an event whose location fell back to the account's default has none (the default has
    // its own place name), and a keyword list must describe the text it sits next to.
    ...(eventKeywords ? { locationKeywords: eventKeywords } : {}),
    organizerName: payload.organizerName,
    contactInfo,
    hasPrivateContact: payload.hasPrivateContact,
    description: payload.description,
    confidenceScore: payload.confidenceScore,
    links,
    ...(registrationOptions.length > 0 ? { registrationOptions } : {}),
    organizerHandle: payload.organizerHandle,
    ...(prizes.length > 0 ? { prizes } : {}),
    ...(promos.length > 0 ? { promos } : {}),
    ...(inclusions.length > 0 ? { inclusions } : {}),
    ...(isFree ? { isFree: true as const } : {}),
    ...(coreEventName ? { coreEventName } : {}),
    ...(activityType ? { activityType } : {}),
    ...(registrationAudience ? { registrationAudience } : {}),
    ...(participationMode ? { participationMode } : {}),
    ...(eventTiers.length >= 2 ? { eventTiers } : {})
  };
}
