// Story 16.9 (AC 9, 10, 16, 20; scout-shared-contracts.md 5; AD-72 rules 5 to 8): the rules of the Scout list kept on
// the device. Pure: no clock (the caller passes `now`), no browser, no storage. The hook only calls them.
import type { Coordinates, ScoutFilterParts } from '@festgrid/shared-types';
import { SCOUT_CHECK_MIN_INTERVAL_MS, SCOUT_POSITION_MAX_AGE_MS } from './config.js';
import { findScoutFilterProblem } from './build-scout-condition.js';
import type { ScoutFilterProblem, ScoutPlaces } from './build-scout-condition.js';
import { hasDeviceMoved } from './scout-list-key.js';

/**
 * A position the list may use: both numbers finite, latitude -90 to 90, longitude -180 to 180. Anything else (a
 * `NaN`, an out-of-range value, a missing field, `null`) counts as MISSING, so it never reaches a condition or a request.
 */
export function isUsableCoordinates(value: unknown): value is Coordinates {
  if (typeof value !== 'object' || value === null) return false;
  const { latitude, longitude } = value as { latitude?: unknown; longitude?: unknown };
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export type ScoutEntryResult = 'VALID' | 'OTHER_ACCOUNT' | 'OTHER_FILTERS' | 'OTHER_DAY';

/**
 * Whether the list held (on the device or in memory) belongs to this account, these filters and this viewer day.
 * The first difference wins, in the order account, filters, day. A changed `catalogueVersion` is NOT a difference
 * here: it is the check of AD-72 rule 6.
 */
export function evaluateScoutEntry(args: {
  entry: { userId: string; filtersHash: string; day: string };
  userId: string;
  filtersHash: string;
  day: string;
}): ScoutEntryResult {
  if (args.entry.userId !== args.userId) return 'OTHER_ACCOUNT';
  if (args.entry.filtersHash !== args.filtersHash) return 'OTHER_FILTERS';
  if (args.entry.day !== args.day) return 'OTHER_DAY';
  return 'VALID';
}

/**
 * `true` when no check ran yet, or the last successful one is at least `SCOUT_CHECK_MIN_INTERVAL_MS` old (exactly that old counts). A clock
 * that moved back since the check (`now` before it) is checkable: the age cannot be known, and a list must not stay unchecked until the clock
 * catches up.
 */
export function canCheckScoutList(args: { lastCheckedAt: number | null; now: number }): boolean {
  if (args.lastCheckedAt === null) return true;
  if (args.now < args.lastCheckedAt) return true;
  return args.now - args.lastCheckedAt >= SCOUT_CHECK_MIN_INTERVAL_MS;
}

/**
 * `true` only when a position was captured, it is MORE than `SCOUT_POSITION_MAX_AGE_MS` old, and the browser permission
 * is already `granted` (asking again then never prompts). A clock that went backwards (negative age) is not old.
 */
export function shouldRefreshDevicePosition(args: {
  capturedAt: number | null;
  now: number;
  permission: 'granted' | 'denied' | 'prompt' | 'unsupported';
}): boolean {
  if (args.permission !== 'granted' || args.capturedAt === null) return false;
  return args.now - args.capturedAt > SCOUT_POSITION_MAX_AGE_MS;
}

/** `true` once the wait for the device position has lasted `waitMs` (exactly that long counts). */
export function isScoutPositionWaitOver(args: { waitStartedAt: number; now: number; waitMs: number }): boolean {
  return args.now - args.waitStartedAt >= args.waitMs;
}

export type ScoutDevicePermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface ScoutListInputs<F extends ScoutFilterParts & { id: string }> {
  places: ScoutPlaces;
  problems: Map<string, ScoutFilterProblem>;
  /** The filters that take part, in the order handed in. */
  usable: F[];
  /** A filter that is usable except for the device position, which may still come. */
  needsDevice: boolean;
}

/**
 * Which filters take part, which have a problem, and whether the device position is still awaited (AC 9, 16). Every position passes
 * `isUsableCoordinates` first: one that does not counts as MISSING and never reaches a condition or a request. A missing device position is
 * only awaited when the permission can still give one (not `denied`, not `unsupported`) and the filter has no other problem; once `waitOver`
 * it is reported as `DEVICE_POSITION_MISSING`.
 */
export function deriveScoutListInputs<F extends ScoutFilterParts & { id: string }>(args: {
  filters: readonly F[];
  savedLocations: ScoutPlaces['savedLocations'];
  coordinate: unknown;
  permission: ScoutDevicePermission;
  waitOver: boolean;
}): ScoutListInputs<F> {
  const devicePosition: Coordinates | null = isUsableCoordinates(args.coordinate) ? args.coordinate : null;
  const savedLocations = new Map([...args.savedLocations].filter(([, point]) => isUsableCoordinates(point)));
  const places: ScoutPlaces = { devicePosition, savedLocations };
  // Does the filter lack only the device position? Asked with a made-up position.
  const probe: ScoutPlaces = { devicePosition: { latitude: 0, longitude: 0 }, savedLocations };
  const canWait = args.permission !== 'denied' && args.permission !== 'unsupported';
  const problems = new Map<string, ScoutFilterProblem>();
  const usable: F[] = [];
  let needsDevice = false;
  for (const filter of args.filters) {
    const problem = findScoutFilterProblem(filter, places);
    if (problem === null) {
      usable.push(filter);
    } else if (problem === 'DEVICE_POSITION_MISSING' && canWait && findScoutFilterProblem(filter, probe) === null) {
      needsDevice = true;
      if (args.waitOver) problems.set(filter.id, problem);
    } else {
      problems.set(filter.id, problem);
    }
  }
  return { places, problems, usable, needsDevice };
}

/**
 * The card to keep in place when a replacement swaps in (AC 13): the topmost visible card if the new list has it, else the first card AFTER it
 * in the old list that the new list has, else none (`null`, also with no top card or one the old list never held).
 */
export function pickScoutAnchor(top: string | null, oldIds: readonly string[], newIds: readonly string[]): string | null {
  if (top === null) return null;
  const fresh = new Set(newIds);
  if (fresh.has(top)) return top;
  const at = oldIds.indexOf(top);
  if (at < 0) return null;
  return oldIds.slice(at + 1).find((id) => fresh.has(id)) ?? null;
}

/**
 * Whether the list held in memory is still THIS list (AC 10): same account, filters and viewer day (`evaluateScoutEntry`), and, when it was
 * built with a device position, a device that did not move far (`hasDeviceMoved`, handed the usable filters only). One rule for the first
 * render and for the check, so the two cannot disagree.
 */
export function isHeldScoutListCurrent(args: {
  held: { userId: string | null; filtersHash: string | null; day: string | null; devicePosition: Coordinates | null };
  userId: string;
  filtersHash: string;
  day: string;
  devicePosition: Coordinates | null;
  usableFilters: readonly ScoutFilterParts[];
}): boolean {
  const { held } = args;
  if (held.userId === null) return false;
  const verdict = evaluateScoutEntry({
    entry: { userId: held.userId, filtersHash: held.filtersHash ?? '', day: held.day ?? '' },
    userId: args.userId,
    filtersHash: args.filtersHash,
    day: args.day,
  });
  if (verdict !== 'VALID') return false;
  if (held.devicePosition === null) return true;
  return args.devicePosition !== null && !hasDeviceMoved({ from: held.devicePosition, to: args.devicePosition, filters: args.usableFilters });
}
