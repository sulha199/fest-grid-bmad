// Story 16.4 (AC 3, 5; scout-shared-contracts.md 5): the one rule set for the five parts of a Scout
// filter, used by the editor (Save button) and by the server. Pure: no clock, no database.
import type { ScoutFilterParts, ScoutLocationKind } from '@festgrid/shared-types';
import { validateRadiusMeters } from '../user-locations/validateLocationInput.js';
import { SCOUT_KEYWORD_MAX_LENGTH, SCOUT_PLACE_LABEL_MAX_LENGTH } from './config.js';

export type ScoutFilterIssue =
  | 'EMPTY_FILTER'
  | 'KEYWORD_INVALID'
  | 'KEYWORD_TOO_LONG'
  | 'RADIUS_OUT_OF_RANGE'
  | 'PLACE_INVALID'
  | 'LOCATION_SHAPE_INVALID'
  | 'LOCATION_NOT_FOUND'; // only from the server, never returned here

/**
 * What a location of each kind must not carry (mirrors the DB CHECK `scout_filters_location_check`).
 * Keyed by `ScoutLocationKind`, so the compiler fails here when a kind is added to `SCOUT_LOCATION_KINDS`.
 * (The list itself is not imported as a value: Node's ESM loader cannot see the names `shared-types`
 * re-exports from `scout.ts` when it reads that package as CommonJS, so only its types are used here.)
 */
const FORBIDDEN_LOCATION_FIELDS: Record<ScoutLocationKind, readonly string[]> = {
  CURRENT_POSITION: ['locationPreferenceId', 'label', 'coordinates'],
  SAVED_LOCATION: ['label', 'coordinates'],
  PICKED_PLACE: ['locationPreferenceId'],
};

/** Length in code points: the database checks use `char_length`, not UTF-16 units. */
function countCodePoints(text: string): number {
  return [...text].length;
}

function dedupe<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

/**
 * The one definition of "a keyword has something to search": at least one letter or digit (Unicode
 * `\p{L}` or `\p{N}`) after its leading `#`, if it has one. `#` alone compiles to nothing, and `%` or
 * `_` alone would match every event because `contains` is an unescaped `ILIKE` (G1-5, G1-6).
 */
export function keywordHasLetterOrDigit(keyword: string): boolean {
  const trimmed = keyword.trim();
  const body = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  return /[\p{L}\p{N}]/u.test(body);
}

/** Trims the keyword and the picked place's label, turns `''` into `null`, removes repeats in the two arrays (first occurrence wins). Returns a new object. */
export function normalizeScoutFilterParts(parts: ScoutFilterParts): ScoutFilterParts {
  const keyword = parts.keyword === null ? null : parts.keyword.trim() || null;
  const location =
    parts.location !== null && parts.location.kind === 'PICKED_PLACE' && typeof parts.location.label === 'string'
      ? { ...parts.location, label: parts.location.label.trim() }
      : parts.location === null
        ? null
        : { ...parts.location };
  return {
    types: dedupe(parts.types),
    categories: dedupe(parts.categories),
    keyword,
    time: parts.time,
    location,
  };
}

function isRadiusValid(radius: unknown): boolean {
  if (!Number.isInteger(radius)) return false; // the column is `integer`
  try {
    validateRadiusMeters(radius as number); // the bounds are not written a second time
    return true;
  } catch {
    return false;
  }
}

function isCoordinateInRange(value: unknown, limit: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function isPlaceValid(location: Record<string, unknown>): boolean {
  const labelLength = typeof location.label === 'string' ? countCodePoints(location.label) : 0;
  if (labelLength < 1 || labelLength > SCOUT_PLACE_LABEL_MAX_LENGTH) return false;
  const coordinates = (location.coordinates ?? {}) as Record<string, unknown>;
  return isCoordinateInRange(coordinates.latitude, 90) && isCoordinateInRange(coordinates.longitude, 180);
}

function isShapeInvalid(location: Record<string, unknown>): boolean {
  const kind = location.kind as ScoutLocationKind;
  if (!Object.hasOwn(FORBIDDEN_LOCATION_FIELDS, kind)) return true;
  if (FORBIDDEN_LOCATION_FIELDS[kind].some((field) => location[field] != null)) return true;
  // A write needs the id of the saved location; `null` is a stored state ("the row is gone"), not a state to write.
  const id = location.locationPreferenceId;
  return kind === 'SAVED_LOCATION' && (typeof id !== 'string' || id.trim() === '');
}

/** `[]` means the parts can be saved. Normalizes first, so a caller that did not normalize gets the same answer. Issues come in the order of `ScoutFilterIssue`. */
export function validateScoutFilterParts(parts: ScoutFilterParts): ScoutFilterIssue[] {
  const normalized = normalizeScoutFilterParts(parts);
  const issues: ScoutFilterIssue[] = [];
  const { keyword, location } = normalized;

  if (
    normalized.types.length === 0 &&
    normalized.categories.length === 0 &&
    keyword === null &&
    normalized.time === null &&
    location === null
  ) {
    issues.push('EMPTY_FILTER');
  }
  if (keyword !== null) {
    if (!keywordHasLetterOrDigit(keyword)) issues.push('KEYWORD_INVALID');
    if (countCodePoints(keyword) > SCOUT_KEYWORD_MAX_LENGTH) issues.push('KEYWORD_TOO_LONG');
  }
  if (location !== null) {
    const record = location as unknown as Record<string, unknown>;
    if (!isRadiusValid(record.radiusMeters)) issues.push('RADIUS_OUT_OF_RANGE');
    if (record.kind === 'PICKED_PLACE' && !isPlaceValid(record)) issues.push('PLACE_INVALID');
    if (isShapeInvalid(record)) issues.push('LOCATION_SHAPE_INVALID');
  }
  return issues;
}
