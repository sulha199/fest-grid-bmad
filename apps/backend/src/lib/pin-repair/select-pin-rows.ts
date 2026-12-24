/**
 * Story 11.16 (Task 3) -- the rows both pin-repair definitions share: the ACTIVE schedules (Story 0.55 selector, one `now`) that carry a
 * pin, each with the text and keywords the pin came from, the primary post and its account, and whether an applied correction protects
 * the schedule's place (Design Decision 3). Read only, through the executor it is given; it imports no connection.
 *
 * A pin is four columns: `location_details`, `latitude`, `longitude`, `location_resolution`. Past schedules, soft-deleted and merged
 * events are never returned (the selector). Counts and ids only are ever printed from here; never a text.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { corrections, events, posts, schedules } from '@festgrid/database';
import { isOnlineOnlyPlace, isUnfilledValue, LOCATION_NOT_SPECIFIED } from '@festgrid/domain/events';
import { shouldInheritAccountDefaultLocation } from '@festgrid/domain/geolocation';
import type { Coordinates, LocationDetails, LocationResolution } from '@festgrid/shared-types';
import { resolveDecidingAccount, type DecidingAccount } from '../ai-processor/resolve-deciding-account.js';
import { selectActiveScheduleIds } from '../data-scripts/active-selector.js';
import { jsonbOf } from '../data-scripts/backfill-active-events-reread.js';
import { getProtectedFields, type DbExecutor } from '../events/set-event-primary-post.js';
import { cleanDetails } from './pin-answer.js';

const BATCH_SIZE = 200;
/**
 * Fields an applied correction can name that mean "a person set this place". An applied correction naming any of them protects EVERY
 * schedule of its event (owner, 2026-12-23), whether it names a schedule id or not and whether it sits on the event or on a schedule entry.
 */
export const PLACE_FIELDS = ['location', 'locationKeywords', 'locationDetails', 'latitude', 'longitude'] as const;

export interface PinRow {
  scheduleId: string;
  eventId: string;
  /** The event's primary post (`events.postId`), null when it was deleted. */
  postId: string | null;
  /** `posts.account_id` of the primary post (the fallback of the deciding account; the lookup is biased by the DECIDING account's default, `accountDefaultLocation`). */
  postAccountId: string | null;
  /** The deciding account (Story 11.19: the post's verified publisher, else `posts.account_id`); null when not read or not found. */
  decidingAccount: DecidingAccount | null;
  /** The deciding account could not be read (a database error): the row is `unresolved`, never decided as if it had no account. */
  decidingAccountUnreadable: boolean;
  /** The deciding account's stored default location (the proximity bias, as in production), when it has coordinates. */
  accountDefaultLocation: LocationDetails | null;
  /** The text the pin comes from: the schedule's own, else the event's; null when neither is filled. */
  source: { text: string; keywords: string[] | null; from: 'schedule' | 'event' } | null;
  storedDetails: LocationDetails | null;
  latitude: number | null;
  longitude: number | null;
  locationResolution: LocationResolution | null;
  /** The schedule's own columns the value is computed from (the guard). */
  scheduleLocation: string | null;
  scheduleLocationKeywords: string[] | null;
  /** The event's own text and keywords (read for every row; the pin comes from them when the schedule has no text of its own). */
  eventLocation: string | null;
  eventLocationKeywords: string[] | null;
  /** `location_details` could not be read as an object: counted, never planned. */
  unguardable: boolean;
  protectedByCorrection: boolean;
}

export interface PinRowSelection {
  rows: PinRow[];
  activeSchedules: number;
  /** Active schedules with a null resolution and no pin: nothing to do for either script. */
  nullResolutionWithoutPin: number;
}

/** The rows a geocoder lookup is needed for: never attempted, with text, not online only, not protected, readable. One rule for the dry run and the operator script. */
export function needsPinLookup(row: PinRow): boolean {
  return (
    row.locationResolution === null &&
    !row.unguardable &&
    !row.protectedByCorrection &&
    !row.decidingAccountUnreadable &&
    row.source !== null &&
    !isOnlineOnlyPlace(row.source.text, row.source.keywords)
  );
}

/**
 * The apply-time check of the text a pin was computed from, beyond the schedule's own columns (Story 11.16 review 2 and 3): unless the
 * schedule has text of its own, the pin is decided by the EVENT's text or by the lack of any text, so the update is also guarded on the event row it
 * read (`PlannedUpdate.sourceGuard`): its `location` and `location_keywords`. A row with NO text (inherit or clear) is guarded on those staying as
 * read (empty or the placeholder), so a text enrichment sets between plan and apply skips the row. A schedule-sourced row needs none (its own
 * `location` and `locationKeywords` are in the ordinary guard).
 */
export function sourceGuardOf(row: Pick<PinRow, 'source' | 'eventId' | 'eventLocation' | 'eventLocationKeywords'>): { table: string; id: string; guard: Record<string, unknown> } | undefined {
  if (row.source?.from === 'schedule') return undefined;
  return { table: 'events', id: row.eventId, guard: { location: row.eventLocation, locationKeywords: row.eventLocationKeywords } };
}

export function storedCoordinatesOf(row: Pick<PinRow, 'storedDetails' | 'latitude' | 'longitude'>): Coordinates | null {
  if (row.latitude !== null && row.longitude !== null) return { latitude: row.latitude, longitude: row.longitude };
  return row.storedDetails?.coordinates ?? null;
}

function asDetails(raw: unknown): { usable: boolean; value: LocationDetails | null } {
  const parsed = jsonbOf(raw);
  if (!parsed.usable) return { usable: false, value: null };
  return { usable: true, value: parsed.value as LocationDetails | null };
}

function keywordsOrNull(value: string[] | null): string[] | null {
  return value && value.length > 0 ? value : null;
}

export interface SelectPinRowsOptions {
  now: Date;
  /** Read the deciding account of every never-attempted row (the re-geocode needs it; the clearing script does not). */
  withDecidingAccount?: boolean;
}

function namesPlace(protection: Awaited<ReturnType<typeof getProtectedFields>>): boolean {
  const named = (fields: ReadonlySet<string> | undefined) => PLACE_FIELDS.some((field) => fields?.has(field));
  // A correction nobody can read may have named the place: protect (never overwrite on a guess).
  return protection.unreadable || named(protection.event) || named(protection.unscoped) || [...protection.byScheduleId.values()].some(named);
}

async function readDecidingAccount(executor: DbExecutor, postId: string, postAccountId: string): Promise<{ account: DecidingAccount | null; unreadable: boolean }> {
  // One nested transaction (a savepoint) per read. A failed query inside the plan's one read-only transaction would otherwise abort it for
  // every later read, and the driver (postgres.js) re-throws the first failed query of a transaction at its end even when the caller handled
  // it. In a nested transaction the failure is rolled back to the savepoint and stays inside it: the row is then `unresolved`, the others are
  // read as usual.
  type Nested = { transaction: <T>(work: (tx: DbExecutor) => Promise<T>) => Promise<T> };
  try {
    const account = await (executor as unknown as Nested).transaction((nested) => resolveDecidingAccount(postId, postAccountId, nested, { strict: true }));
    return { account, unreadable: false };
  } catch {
    return { account: null, unreadable: true };
  }
}

export async function selectPinRows(executor: DbExecutor, options: SelectPinRowsOptions): Promise<PinRowSelection> {
  const ids = await selectActiveScheduleIds(executor, { now: options.now });
  const rows: PinRow[] = [];
  let nullResolutionWithoutPin = 0;
  const protectionOfEvent = new Map<string, Awaited<ReturnType<typeof getProtectedFields>> | null>();
  const decidingByPost = new Map<string, { account: DecidingAccount | null; unreadable: boolean }>();

  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    const batch = ids.slice(start, start + BATCH_SIZE);
    const found = await executor
      .select({
        scheduleId: schedules.id,
        eventId: schedules.eventId,
        scheduleLocation: schedules.location,
        scheduleKeywords: schedules.locationKeywords,
        locationDetails: schedules.locationDetails,
        latitude: schedules.latitude,
        longitude: schedules.longitude,
        locationResolution: schedules.locationResolution,
        eventLocation: events.location,
        eventKeywords: events.locationKeywords,
        postId: events.postId,
        postAccountId: posts.accountId,
      })
      .from(schedules)
      .innerJoin(events, eq(events.id, schedules.eventId))
      .leftJoin(posts, eq(posts.id, events.postId))
      .where(inArray(schedules.id, batch));

    // Events with at least one applied correction are the only ones whose protection is read (one query per batch).
    const eventIds = [...new Set(found.map((row) => row.eventId))];
    const withCorrections = new Set(
      eventIds.length
        ? (await executor.select({ eventId: corrections.eventId }).from(corrections).where(and(inArray(corrections.eventId, eventIds), eq(corrections.status, 'applied')))).map((row) => row.eventId)
        : [],
    );
    for (const eventId of withCorrections) {
      if (!protectionOfEvent.has(eventId)) protectionOfEvent.set(eventId, await getProtectedFields(executor, eventId));
    }

    for (const row of found) {
      const details = asDetails(row.locationDetails);
      // A pin held only in the coordinate columns counts: the nearby filter reads them whatever `location_details` says.
      const hasPin = details.value !== null || !details.usable || row.latitude !== null || row.longitude !== null;
      if (!hasPin) {
        if (row.locationResolution === null) nullResolutionWithoutPin += 1;
        continue;
      }
      let source: PinRow['source'] = null;
      if (!isUnfilledValue(row.scheduleLocation, [LOCATION_NOT_SPECIFIED])) {
        source = { text: row.scheduleLocation as string, keywords: keywordsOrNull(row.scheduleKeywords), from: 'schedule' };
      } else if (!isUnfilledValue(row.eventLocation, [LOCATION_NOT_SPECIFIED])) {
        source = { text: row.eventLocation, keywords: keywordsOrNull(row.eventKeywords), from: 'event' };
      }
      const protection = protectionOfEvent.get(row.eventId) ?? null;
      const protectedByCorrection = !!protection && namesPlace(protection);
      let decidingAccount: DecidingAccount | null = null;
      let decidingAccountUnreadable = false;
      if (options.withDecidingAccount && row.locationResolution === null && row.postId && row.postAccountId) {
        const cached = decidingByPost.get(row.postId);
        const read = cached ?? (await readDecidingAccount(executor, row.postId, row.postAccountId));
        decidingByPost.set(row.postId, read);
        decidingAccount = read.account;
        decidingAccountUnreadable = read.unreadable;
      }
      // The account default is read in either stored form (jsonb object or the double-encoded string) and passes the same shape and range
      // check as an answer's details (`cleanDetails`) once, here: the proximity bias AND the inherit decision use this one value, and an
      // unreadable or out-of-range default is no default.
      const accountParsed = asDetails(decidingAccount?.defaultLocation ?? null);
      // The bias is the default of a CONFIRMED organizer/venue deciding account only (owner decision 2026-12-23, as the live path).
      const accountDefault =
        accountParsed.value && shouldInheritAccountDefaultLocation(decidingAccount) ? cleanDetails(accountParsed.value) : null;
      if (decidingAccount) decidingAccount = { ...decidingAccount, defaultLocation: accountDefault };
      rows.push({
        scheduleId: row.scheduleId,
        eventId: row.eventId,
        postId: row.postId,
        postAccountId: row.postAccountId,
        decidingAccount,
        decidingAccountUnreadable,
        accountDefaultLocation: accountDefault,
        source,
        storedDetails: details.value,
        latitude: row.latitude,
        longitude: row.longitude,
        locationResolution: row.locationResolution,
        scheduleLocation: row.scheduleLocation,
        scheduleLocationKeywords: row.scheduleKeywords,
        eventLocation: row.eventLocation,
        eventLocationKeywords: row.eventKeywords,
        unguardable: !details.usable,
        protectedByCorrection,
      });
    }
  }
  return { rows, activeSchedules: ids.length, nullResolutionWithoutPin };
}
