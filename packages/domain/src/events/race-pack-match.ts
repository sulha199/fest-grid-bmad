import { ACTIVITY_TYPE_NONE, ACTIVITY_TYPE_RACE_PACK_COLLECTION } from './extraction-facts.js';

/**
 * Story 11.10 (AD-30 Rule 7, planned amendment): pure helpers of the race-pack matcher. A race-pack pickup post is searched
 * against main events (null or `NONE` activity) with a wider date window; the SQL and the write stay in `apps/backend`.
 * Matching inputs only: nothing here is displayed (AD-60 rule 5).
 */

/** The `activityType` of a pickup post (one source: the closed list of `extraction-facts.ts`). */
export const RACE_PACK_ACTIVITY_TYPE = ACTIVITY_TYPE_RACE_PACK_COLLECTION;

/**
 * Days each way a race-pack candidate may be apart from the pickup (owner approved 7 on 2026-12-16: an assumption, not measured on real
 * data). Race-pack candidates only: `DATE_WINDOW_DAYS` (2) is shared with the backlog drain and the AI reviewer and is not changed.
 */
export const RACE_PACK_DATE_WINDOW_DAYS = 7;

/** Event fields a race-pack link never writes onto the main event, even when empty there (gate item 2). */
export const RACE_PACK_NEVER_WRITTEN_FIELDS = ['activityType', 'coreEventName', 'location'] as const;

/** True when the new event is a race-pack pickup. */
export function isRacePackEvent(activityType: string | null | undefined): boolean {
  return activityType === RACE_PACK_ACTIVITY_TYPE;
}

/** True when a stored event may be the main event of a pickup: no activity type, or `NONE`. Anything else (another pickup too) is not. */
export function isRacePackMainCandidate(activityType: string | null | undefined): boolean {
  return activityType == null || activityType === ACTIVITY_TYPE_NONE;
}

/** The name the race-pack search compares: the trimmed core name, else the raw event name (trimmed), else empty. */
export function selectRacePackNameInput(event: { coreEventName?: string | null; eventName?: string | null }): string {
  const core = event.coreEventName?.trim();
  if (core) return core;
  return event.eventName?.trim() ?? '';
}
