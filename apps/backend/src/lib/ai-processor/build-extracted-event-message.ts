import type { ExtractedEventMessage, GeminiEventPayload, RegistrationOptionDraft } from '@festgrid/domain';
import { countNonEventModelStages, transformGeminiResponseToEventInfo } from '@festgrid/domain/events';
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
  const { sourceSocialMediaAccountId, defaultLocation, inheritedDefaultLocation, resolvedScheduleLocations, resolvedScheduleResolutions } = await resolveAccountAndLocations(
    context.accountId,
    event.schedules,
    event.location,
    {
      event: { locationKeywords: event.locationKeywords, locationCountryCode: event.locationCountryCode },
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
    stageWritesEnabled,
    isFreeChecked: context.isFreeChecked,
  });

  // With the switch off the model's stages are dropped; the count is what a switch-on would have written (one log line per post).
  const discardedStages = stageWritesEnabled ? 0 : countNonEventModelStages(event.schedules);

  return { eventMessage, defaultLocation, discardedStages };
}
