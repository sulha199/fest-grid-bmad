import { isOnlineOnlyPlace } from './normalize-location-keywords.js';
import { isUnfilledValue, LOCATION_NOT_SPECIFIED } from './unfilled.js';

// Story 12.5, row 1 added by Story 12.5a. Pure: no React, no clock (the caller precomputes `timeState`). Extension point, as a comment
// only: row 3 (Join online) is deferred and is not a placeholder here.

export type EventActionTimeState = 'ENDED' | 'LIVE' | 'STARTS_SOON' | 'UPCOMING';
export type EventPrimaryAction = 'REGISTER' | 'DIRECTIONS' | 'ADD_TO_CALENDAR';
export type EventIconAction = 'FAVORITE' | 'CALENDAR' | 'SHARE';

export interface ResolvedEventActions {
  primary: EventPrimaryAction | null;
  icons: EventIconAction[];
  /** false only when the event has ended: no bar and no footer are rendered (owner, 2026-12-05). */
  stickyBar: boolean;
}

export interface ResolveEventActionsInput {
  timeState: EventActionTimeState;
  hasPlace: boolean;
  canAddToCalendar: boolean;
  /** At least one registration option of type LINK exists (Story 12.5a). Defaults to false (also while the read is pending or failed). */
  hasRegisterOption?: boolean;
}

/**
 * First match wins. See the handoff's state table (rows 1, 2, 4 and 5). An ended event has no bar and no Register (row 5 first); Register
 * stays when the registration window has closed (owner deviation 2026-12-04, kept for Story 12.5a).
 */
export function resolveEventActions({ timeState, hasPlace, canAddToCalendar, hasRegisterOption = false }: ResolveEventActionsInput): ResolvedEventActions {
  if (timeState === 'ENDED') {
    return { primary: null, icons: ['FAVORITE', 'SHARE'], stickyBar: false };
  }
  if (hasRegisterOption) {
    return {
      primary: 'REGISTER',
      icons: canAddToCalendar ? ['FAVORITE', 'CALENDAR', 'SHARE'] : ['FAVORITE', 'SHARE'],
      stickyBar: true,
    };
  }
  if ((timeState === 'LIVE' || timeState === 'STARTS_SOON') && hasPlace) {
    return {
      primary: 'DIRECTIONS',
      icons: canAddToCalendar ? ['FAVORITE', 'CALENDAR', 'SHARE'] : ['FAVORITE', 'SHARE'],
      stickyBar: true,
    };
  }
  if (canAddToCalendar) {
    return { primary: 'ADD_TO_CALENDAR', icons: ['FAVORITE', 'SHARE'], stickyBar: true };
  }
  return { primary: null, icons: ['FAVORITE', 'SHARE'], stickyBar: true };
}

export interface DirectionsPlaceInput {
  location?: string | null;
  locationKeywords?: readonly string[] | null;
  schedules: ReadonlyArray<{ location?: string | null; locationKeywords?: readonly string[] | null }>;
}

export interface DirectionsPlace {
  name: string;
  keywords: readonly string[] | null;
}

function isRealPlace(name: string | null | undefined, keywords: readonly string[] | null | undefined): name is string {
  return !isUnfilledValue(name, [LOCATION_NOT_SPECIFIED]) && !isOnlineOnlyPlace(name, keywords);
}

/** The event's own place, else the first schedule's own place; never an unfilled or online-only one. */
export function pickDirectionsPlace({ location, locationKeywords, schedules }: DirectionsPlaceInput): DirectionsPlace | null {
  if (isRealPlace(location, locationKeywords)) {
    return { name: location, keywords: locationKeywords ?? null };
  }
  for (const schedule of schedules) {
    // An empty list on the schedule carries no keywords: fall back to the event's own (it may say online-only).
    const keywords = schedule.locationKeywords?.length ? schedule.locationKeywords : locationKeywords;
    if (isRealPlace(schedule.location, keywords)) {
      return { name: schedule.location, keywords: keywords ?? null };
    }
  }
  return null;
}
