// Story 16.7 (AC 12): the label of a place a Scout user picked by hand. Pure; the web wrapper of the Scout
// location dialog is its only caller. A label that passes here passes `validateScoutFilterParts`.
import type { Coordinates } from '@festgrid/shared-types';
import { SCOUT_PLACE_LABEL_MAX_LENGTH } from './config.js';

export interface PickedPlaceLabelInput {
  formattedAddress?: string | null;
  placeName?: string | null;
  coordinates: Coordinates;
}

/**
 * The trimmed address, else the trimmed place name, else `"-6.2088, 106.8456"` (four decimals), cut to
 * `SCOUT_PLACE_LABEL_MAX_LENGTH` code points (an emoji is one; a surrogate pair is never split). Never empty.
 */
export function buildPickedPlaceLabel({ formattedAddress, placeName, coordinates }: PickedPlaceLabelInput): string {
  const text =
    formattedAddress?.trim() ||
    placeName?.trim() ||
    `${coordinates.latitude.toFixed(4)}, ${coordinates.longitude.toFixed(4)}`;
  return [...text].slice(0, SCOUT_PLACE_LABEL_MAX_LENGTH).join('').trim();
}
