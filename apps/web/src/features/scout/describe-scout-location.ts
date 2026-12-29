import type { ScoutFilterLocation } from '@festgrid/shared-types';

/** Translated texts, built by the caller from `useTranslations('ScoutFilterEditor')`: the function writes no English. */
export interface ScoutLocationTextLabels {
  everywhere: string;
  currentPosition: string;
  savedGone: string;
  saved: string;
  /** `{km} km` with an ICU number: the caller formats it with the active locale. */
  radius: (km: number) => string;
  /** Joins the name and the radius, " · " in both languages. */
  separator?: string;
}

export interface DescribeScoutLocationInput {
  location: ScoutFilterLocation | null;
  /** The user's saved places once loaded; `null` while the list has not loaded. */
  savedLocations: { id: string; name: string }[] | null;
}

/**
 * Story 16.8 (AC 11): the place part of a filter's text. Story 16.10's `describe-scout-filter.ts` calls this function and does not
 * write a second one. Pure: no clock, no data access.
 */
export function describeScoutLocation({ location, savedLocations }: DescribeScoutLocationInput, labels: ScoutLocationTextLabels): string {
  const join = (name: string, radiusMeters: number) => `${name}${labels.separator ?? ' · '}${labels.radius(radiusMeters / 1000)}`;
  if (!location) return labels.everywhere;
  switch (location.kind) {
    case 'CURRENT_POSITION':
      return join(labels.currentPosition, location.radiusMeters);
    case 'PICKED_PLACE':
      return join(location.label, location.radiusMeters);
    case 'SAVED_LOCATION': {
      if (location.locationPreferenceId === null) return labels.savedGone;
      if (savedLocations === null) return join(labels.saved, location.radiusMeters);
      const found = savedLocations.find((l) => l.id === location.locationPreferenceId);
      return found ? join(found.name, location.radiusMeters) : labels.savedGone;
    }
  }
}

/** True when a saved place is known to be gone (a null id, or an id missing from the loaded list). */
export function isScoutSavedLocationGone(location: ScoutFilterLocation | null, savedLocations: { id: string }[] | null): boolean {
  if (!location || location.kind !== 'SAVED_LOCATION') return false;
  if (location.locationPreferenceId === null) return true;
  return savedLocations !== null && !savedLocations.some((l) => l.id === location.locationPreferenceId);
}
