// Story 16.9 (AC 9, 10, 16, 20; scout-shared-contracts.md 5; AD-72 rules 5 to 8): the rules of the Scout list kept on
// the device. Pure: no clock (the caller passes `now`), no browser, no storage. The hook only calls them.
import type { Coordinates } from '@festgrid/shared-types';
import { SCOUT_CHECK_MIN_INTERVAL_MS, SCOUT_POSITION_MAX_AGE_MS } from './config.js';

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

/** `true` when no check ran yet, or the last successful one is at least `SCOUT_CHECK_MIN_INTERVAL_MS` old (exactly that old counts). */
export function canCheckScoutList(args: { lastCheckedAt: number | null; now: number }): boolean {
  if (args.lastCheckedAt === null) return true;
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
