// Story 16.1 (Epic 16 Scout, AD-73 rule 6; scout-shared-contracts.md 4.1). Type-only import from './index' (extensionless, erased at
// build time: a value import would make a runtime cycle with index.ts; same pattern as event-category-definitions.ts).
import type { Coordinates, EventType, EventCategory } from './index';

/** The closed list of `scout_filters.time_window` (CHECK `scout_filters_time_window_check`, plain `text`, never a Postgres enum). */
export const SCOUT_TIME_WINDOWS = ['TODAY', 'NEXT_7_DAYS', 'THIS_WEEKEND', 'THIS_MONTH'] as const;
export type ScoutTimeWindow = (typeof SCOUT_TIME_WINDOWS)[number];

/** The closed list of `scout_filters.location_kind` (CHECK `scout_filters_location_check`). */
export const SCOUT_LOCATION_KINDS = ['CURRENT_POSITION', 'SAVED_LOCATION', 'PICKED_PLACE'] as const;
export type ScoutLocationKind = (typeof SCOUT_LOCATION_KINDS)[number];

export type ScoutFilterLocation =
  | { kind: 'CURRENT_POSITION'; radiusMeters: number }
  | { kind: 'SAVED_LOCATION'; locationPreferenceId: string | null; radiusMeters: number } // null: the location row is gone
  | { kind: 'PICKED_PLACE'; label: string; coordinates: Coordinates; radiusMeters: number };

/** The five parts: what the editor edits, a write sends and the builder reads. */
export interface ScoutFilterParts {
  types: EventType[]; // [] = not filled
  categories: EventCategory[]; // [] = not filled
  keyword: string | null;
  time: ScoutTimeWindow | null; // null = Anytime
  location: ScoutFilterLocation | null; // null = everywhere
}

export interface ScoutFilter extends ScoutFilterParts {
  id: string;
  position: number;
  notificationRequested: boolean;
  createdAt: string;
  updatedAt: string;
}
