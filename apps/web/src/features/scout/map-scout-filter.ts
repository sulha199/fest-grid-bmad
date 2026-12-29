import type {
  Coordinates,
  EventCategory,
  EventType,
  ScoutFilter,
  ScoutFilterLocation,
  ScoutFilterParts,
  ScoutTimeWindow,
} from '@festgrid/shared-types';
import {
  EventCategory as GeneratedEventCategory,
  EventType as GeneratedEventType,
  ScoutLocationKind as GeneratedLocationKind,
  ScoutTimeWindow as GeneratedTimeWindow,
  type ScoutFilterFieldsFragment,
  type ScoutFilterInput,
} from '@/generated/graphql';

/**
 * Story 16.8 (contracts 8.1): the only file that turns generated Scout types into `ScoutFilter` / `ScoutFilterParts` and
 * `ScoutFilterParts` into `ScoutFilterInput`. The generated GraphQL enums are TypeScript enums, not assignable to the shared
 * unions: they are mapped by string value. `{ lat, lng }` here is `{ latitude, longitude }` in the shared types.
 */

type GeneratedLocation = NonNullable<ScoutFilterFieldsFragment['location']>;

// A fixed text: a thrown error never carries part of a filter.
const BROKEN_PLACE_MESSAGE = 'A stored Scout filter place has no label or coordinates';
const UNKNOWN_KIND_MESSAGE = 'A stored Scout filter has an unknown place kind';
const UNKNOWN_TIME_MESSAGE = 'A stored Scout filter has an unknown time window';

function fromGeneratedLocation(location: GeneratedLocation): ScoutFilterLocation {
  const radiusMeters = location.radiusMeters;
  switch (location.kind) {
    case GeneratedLocationKind.CurrentPosition:
      return { kind: 'CURRENT_POSITION', radiusMeters };
    case GeneratedLocationKind.SavedLocation:
      return { kind: 'SAVED_LOCATION', locationPreferenceId: location.locationPreferenceId ?? null, radiusMeters };
    case GeneratedLocationKind.PickedPlace: {
      // The database CHECK forbids a picked place without them.
      if (typeof location.label !== 'string' || !location.coordinates) throw new Error(BROKEN_PLACE_MESSAGE);
      const coordinates: Coordinates = { latitude: location.coordinates.lat, longitude: location.coordinates.lng };
      return { kind: 'PICKED_PLACE', label: location.label, coordinates, radiusMeters };
    }
    // Deploy skew (a kind this web does not know): fail closed, never an `undefined` location that reads as "everywhere".
    default:
      throw new Error(UNKNOWN_KIND_MESSAGE);
  }
}

const KNOWN_TIME_VALUES: readonly string[] = Object.values(GeneratedTimeWindow);

function readTime(time: string): ScoutTimeWindow {
  if (!KNOWN_TIME_VALUES.includes(time)) throw new Error(UNKNOWN_TIME_MESSAGE);
  return time as unknown as ScoutTimeWindow;
}

/** The five parts of a stored filter, by string value (the generated enums are not the shared unions). */
export function mapScoutFilterParts(raw: Pick<ScoutFilterFieldsFragment, 'types' | 'categories' | 'keyword' | 'time' | 'location'>): ScoutFilterParts {
  return {
    types: (raw.types ?? []).map((type) => type as unknown as EventType),
    categories: (raw.categories ?? []).map((category) => category as unknown as EventCategory),
    keyword: raw.keyword ?? null,
    time: raw.time ? readTime(raw.time) : null,
    location: raw.location ? fromGeneratedLocation(raw.location) : null,
  };
}

export function mapScoutFilter(raw: ScoutFilterFieldsFragment): ScoutFilter {
  return {
    id: raw.id,
    position: raw.position,
    ...mapScoutFilterParts(raw),
    notificationRequested: raw.notificationRequested,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

const TIME_BY_VALUE: Record<ScoutTimeWindow, GeneratedTimeWindow> = {
  TODAY: GeneratedTimeWindow.Today,
  NEXT_7_DAYS: GeneratedTimeWindow.Next_7Days,
  THIS_WEEKEND: GeneratedTimeWindow.ThisWeekend,
  THIS_MONTH: GeneratedTimeWindow.ThisMonth,
};

/** What a write sends: `[]` for an empty list and `null` for the other empty parts, never `undefined`. */
export function toScoutFilterInput(parts: ScoutFilterParts): ScoutFilterInput {
  const location = parts.location;
  let locationInput: ScoutFilterInput['location'] = null;
  if (location) {
    switch (location.kind) {
      case 'CURRENT_POSITION':
        locationInput = { kind: GeneratedLocationKind.CurrentPosition, radiusMeters: location.radiusMeters };
        break;
      case 'SAVED_LOCATION':
        locationInput = {
          kind: GeneratedLocationKind.SavedLocation,
          radiusMeters: location.radiusMeters,
          locationPreferenceId: location.locationPreferenceId,
        };
        break;
      case 'PICKED_PLACE':
        locationInput = {
          kind: GeneratedLocationKind.PickedPlace,
          radiusMeters: location.radiusMeters,
          label: location.label,
          coordinates: { lat: location.coordinates.latitude, lng: location.coordinates.longitude },
        };
        break;
    }
  }
  return {
    types: parts.types.map((type) => type as unknown as GeneratedEventType),
    categories: parts.categories.map((category) => category as unknown as GeneratedEventCategory),
    keyword: parts.keyword,
    time: parts.time ? TIME_BY_VALUE[parts.time] : null,
    location: locationInput,
  };
}
