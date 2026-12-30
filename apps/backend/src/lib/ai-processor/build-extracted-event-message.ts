import type { ExtractedEventMessage, GeminiEventPayload, RegistrationOptionDraft } from '@festgrid/domain';
import { countNonEventModelStages, transformGeminiResponseToEventInfo } from '@festgrid/domain/events';
import { detectRegistrationPhones, scrubContactData, type DetectedRegistrationPhone } from '@festgrid/domain/contact';
import { loadBackendEnv } from '../../env.js';
import type { LocationDetails } from '@festgrid/shared-types';
import { resolveAccountAndLocations } from './resolve-account-and-locations.js';
import type { GeocodeSession } from '../geolocation/geocode-session.js';
import { resolveScheduleTimezones } from './resolve-schedule-timezones.js';

export interface BuildExtractedEventMessageContext {
  postId: string;
  /** The post's account profile uuid (`posts.account_id`), as `ProcessingJobMessage.accountId`. */
  accountId: string;
  subscriberUserIds: string[];
  /** The caption, while the caller still has it (the children's-data filter reads it). */
  sourcePostText?: string;
  /** The filter's verdict, when the caller no longer has the caption (the re-extract Apply). */
  childrensDataMatch?: boolean;
  /**
   * Story 12.1: this event's registration options as the preview computed them while the caption existed (the re-extract Apply has
   * no caption). Wins over the rule when present, including `[]`.
   */
  registrationOptions?: RegistrationOptionDraft[];
  /**
   * Shared by everything one request geocodes: its memo spans events (a place used by many events is looked up once) and its
   * budget bounds the uncached lookups. Omitted = a private, unbudgeted one per event.
   */
  geocodeSession?: GeocodeSession;
  /**
   * Story 12.8 (D4): how many events the post yields after the per-post cap; phone options are attached only when it is exactly 1.
   * Omitted (the stepped extraction path, which cannot know the final count) attaches none.
   */
  postEventCount?: number;
  /**
   * Story 12.2: the raw strings the QR decoder read from the post's images. Attached as options only when `postEventCount` is 1 (the transform
   * decides). Never logged. Omitted = none decoded (the stepped path, the correction job, the Apply: it carries `registrationOptions`).
   */
  decodedQrPayloads?: readonly string[];
  /**
   * Story 12.8: the phones already detected in the caption. Omitted = detect from `sourcePostText` here (the caption exists only on the
   * AI-processor path). Never logged: a number is E.164 data, counts only.
   */
  detectedPhones?: readonly DetectedRegistrationPhone[];
  /** Story 11.4 (AC 19): the stage switch. Omitted = `env.stageWritesEnabled` (unset or not "true" is off). Tests pass it explicitly. */
  stageWritesEnabled?: boolean;
  /** Story 11.4 (AC 9): set only by the re-extract Apply (no caption): the preview already applied the free-cue check to `isFree`. */
  isFreeChecked?: boolean;
}

/**
 * One extracted event -> the `ExtractedEventMessage` ingestion consumes: resolves the schedule
 * locations (geocoding) and timezones, then transforms. Moved out of `processAiJob`'s per-event loop
 * unchanged so the moderator re-extract Apply (AD-40) builds its events exactly as extraction does,
 * with real locations and timezones, instead of a second copy of these three calls.
 */
export async function buildExtractedEventMessage(
  event: GeminiEventPayload,
  context: BuildExtractedEventMessageContext
): Promise<{ eventMessage: ExtractedEventMessage; defaultLocation: LocationDetails | undefined; discardedStages: number }> {
  const stageWritesEnabled = context.stageWritesEnabled ?? loadBackendEnv().stageWritesEnabled;
  // Story 12.8 (AC 4, AD-56): the text sent to the geocoder (an external vendor) and used in `geolocation_cache` keys is scrubbed first, so
  // a number inside a model-written address never leaves for the vendor or lands in the cache. Schedule indexes are kept (the results are
  // keyed by index); the transform below still receives the raw event and scrubs it itself.
  const scrubText = (text: string | undefined): string | undefined => (text === undefined ? text : scrubContactData(text).text);
  const scrubList = (list: string[] | undefined): string[] | undefined => list?.map((item) => scrubContactData(item).text);
  const { sourceSocialMediaAccountId, defaultLocation, inheritedDefaultLocation, resolvedScheduleLocations, resolvedScheduleResolutions } = await resolveAccountAndLocations(
    context.accountId,
    event.schedules.map((schedule) => ({ ...schedule, location: scrubText(schedule.location), locationKeywords: scrubList(schedule.locationKeywords) })),
    scrubText(event.location),
    {
      event: { locationKeywords: scrubList(event.locationKeywords), locationCountryCode: event.locationCountryCode },
      session: context.geocodeSession,
      postId: context.postId,
    }
  );

  const scheduleTimezoneResolutions = await resolveScheduleTimezones(
    event.schedules,
    resolvedScheduleLocations,
    context.subscriberUserIds,
    defaultLocation?.timezone
  );

  // Story 12.8: phones are found in the caption while it exists (deterministic code, no model); with no caption there is nothing to detect.
  const detectedPhones =
    context.detectedPhones ?? (context.sourcePostText !== undefined ? detectRegistrationPhones(context.sourcePostText) : []);

  const eventMessage = transformGeminiResponseToEventInfo(event, {
    postId: context.postId,
    sourceSocialMediaAccountId,
    inheritedDefaultLocation,
    resolvedScheduleLocations,
    resolvedScheduleResolutions,
    scheduleTimezoneResolutions,
    sourcePostText: context.sourcePostText,
    childrensDataMatch: context.childrensDataMatch,
    registrationOptions: context.registrationOptions,
    detectedPhones,
    postEventCount: context.postEventCount,
    decodedQrPayloads: context.decodedQrPayloads,
    stageWritesEnabled,
    isFreeChecked: context.isFreeChecked,
  });

  // With the switch off the model's stages are dropped; the count is what a switch-on would have written (one log line per post).
  const discardedStages = stageWritesEnabled ? 0 : countNonEventModelStages(event.schedules);

  return { eventMessage, defaultLocation, discardedStages };
}
