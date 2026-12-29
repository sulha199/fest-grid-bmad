import type { scoutFilters } from '@festgrid/database';
import type { EventCategory, EventType, ScoutFilterLocation, ScoutFilterParts, ScoutLocationKind, ScoutTimeWindow } from '@festgrid/shared-types';
import type { ScoutFilter, ScoutFilterInput } from '../../generated/resolvers-types.js';

/**
 * Story 16.6 (contracts 7.2): the ONLY place that maps a `scout_filters` row <-> `ScoutFilterParts` <-> the GraphQL types.
 * Pure: no database, no clock. A coordinate is `{ lat, lng }` in GraphQL and `{ latitude, longitude }` in the shared types and the columns.
 */

export type ScoutFilterDbRow = typeof scoutFilters.$inferSelect;

/** A stored row plus the id of the saved location **if that location is still active** (null when its row is gone or soft-deleted). */
export interface ScoutFilterRow {
  row: ScoutFilterDbRow;
  activeSavedLocationId: string | null;
}

/** The columns a write sets. Every column of the five parts is always present, so a column the kind does not use is written as NULL. */
export interface ScoutFilterColumns {
  types: ScoutFilterParts['types'];
  categories: ScoutFilterParts['categories'];
  keyword: string | null;
  timeWindow: ScoutTimeWindow | null;
  locationKind: ScoutLocationKind | null;
  savedLocationId: string | null;
  placeLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number | null;
}

/** GraphQL input -> parts. A `null` or missing list is `[]`; a `null` part is "not filled". */
export function scoutFilterInputToParts(input: ScoutFilterInput): ScoutFilterParts {
  const loc = input.location;
  let location: ScoutFilterLocation | null = null;
  if (loc) {
    // Only the fields the client filled are copied, so the shared validator sees the shape that was sent.
    const base: Record<string, unknown> = { kind: loc.kind, radiusMeters: loc.radiusMeters };
    if (loc.locationPreferenceId != null) base.locationPreferenceId = loc.locationPreferenceId;
    if (loc.label != null) base.label = loc.label;
    if (loc.coordinates != null) base.coordinates = { latitude: loc.coordinates.lat, longitude: loc.coordinates.lng };
    location = base as unknown as ScoutFilterLocation;
  }
  return {
    // The generated GraphQL enums are string unions; the shared types are TypeScript enums with the same strings (contracts 7.1, "Codegen").
    types: [...(input.types ?? [])] as unknown as EventType[],
    categories: [...(input.categories ?? [])] as unknown as EventCategory[],
    keyword: input.keyword ?? null,
    time: input.time ?? null,
    location,
  };
}

/** Parts -> the column set of an insert or an update (all ten columns, `NULL` where the kind does not use one). */
export function scoutFilterPartsToColumns(parts: ScoutFilterParts): ScoutFilterColumns {
  const columns: ScoutFilterColumns = {
    types: parts.types,
    categories: parts.categories,
    keyword: parts.keyword,
    timeWindow: parts.time,
    locationKind: null,
    savedLocationId: null,
    placeLabel: null,
    latitude: null,
    longitude: null,
    radiusMeters: null,
  };
  const location = parts.location;
  if (location === null) return columns;
  columns.locationKind = location.kind;
  columns.radiusMeters = location.radiusMeters;
  if (location.kind === 'SAVED_LOCATION') {
    columns.savedLocationId = location.locationPreferenceId;
  } else if (location.kind === 'PICKED_PLACE') {
    columns.placeLabel = location.label;
    columns.latitude = location.coordinates.latitude;
    columns.longitude = location.coordinates.longitude;
  }
  return columns;
}

/** Row -> GraphQL `ScoutFilter`. `locationPreferenceId` is `null` when the saved location is gone (hard- or soft-deleted). */
export function scoutFilterRowToGraphQL({ row, activeSavedLocationId }: ScoutFilterRow): ScoutFilter {
  let location: ScoutFilter['location'] = null;
  if (row.locationKind !== null && row.radiusMeters !== null) {
    location = { kind: row.locationKind, radiusMeters: row.radiusMeters };
    if (row.locationKind === 'SAVED_LOCATION') {
      location.locationPreferenceId = row.savedLocationId !== null && row.savedLocationId === activeSavedLocationId ? row.savedLocationId : null;
    } else if (row.locationKind === 'PICKED_PLACE') {
      location.label = row.placeLabel;
      location.coordinates = row.latitude !== null && row.longitude !== null ? { lat: row.latitude, lng: row.longitude } : null;
    }
  }
  return {
    id: row.id,
    position: row.position,
    types: row.types as unknown as ScoutFilter['types'],
    categories: row.categories as unknown as ScoutFilter['categories'],
    keyword: row.keyword,
    time: row.timeWindow,
    location,
    notificationRequested: row.notificationRequested,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}
