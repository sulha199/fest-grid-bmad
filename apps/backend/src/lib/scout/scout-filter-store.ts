import { and, asc, count, eq, isNotNull, sql } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { scoutFilters, userLocations } from '@festgrid/database';
import { evaluateScoutFilterCap, ScoutFilterCapReachedError } from '@festgrid/domain/scout';
import type { FeatureInterestChange, ScoutFilterParts } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';
import { lockUserRow, type DbTransaction } from '../subscriptions/subscription-cap.js';
import { scoutFilterPartsToColumns, type ScoutFilterDbRow, type ScoutFilterRow } from './map-scout-filter.js';
import { syncScoutNotificationInterest } from './sync-notification-interest.js';

/**
 * Story 16.6 (AD-73 rules 6 to 8, contracts 7.2). The ONLY writer of `scout_filters` (the bell column `notification_requested` is written by `setScoutFilterNotification` below, Story 16.11).
 * Every message below is a fixed sentence: none holds a keyword, label, coordinate, id or any client string (contracts 7.1).
 * Inside a transaction the statements run one after another, never `Promise.all` (the API's `db` is one connection).
 */

/** The filter is not the caller's, does not exist, or (for an update) is deleted: one answer for all three. */
export class ScoutFilterNotFoundError extends Error {
  constructor() {
    super('Scout filter not found');
    this.name = 'ScoutFilterNotFoundError';
  }
}

/** The saved location of the input is not the caller's, is deleted or does not exist. */
export class ScoutFilterLocationNotFoundError extends Error {
  constructor() {
    super('Saved location not found');
    this.name = 'ScoutFilterLocationNotFoundError';
  }
}

/** Delete of a deleted filter, restore of an active one. */
export class ScoutFilterStateTransitionError extends Error {
  constructor(readonly reason: 'ALREADY_DELETED' | 'ALREADY_ACTIVE') {
    super(reason === 'ALREADY_DELETED' ? 'Scout filter is already deleted' : 'Scout filter is already active');
    this.name = 'ScoutFilterStateTransitionError';
  }
}

/** The user row is gone (a deleted account): refuse, write nothing. */
export class ScoutFilterUserGoneError extends Error {
  constructor() {
    super('Cannot change Scout filters: the account does not exist');
    this.name = 'ScoutFilterUserGoneError';
  }
}

// A client id that is not a UUID can never match a row; Postgres would throw 22P02 (an internal error carrying the client string, and an
// aborted transaction), so the shape is checked before any statement and the answer is the same NOT_FOUND as for an unknown id.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `db` or a transaction: reads that only need a connection. */
type Executor = typeof db | DbTransaction;

/**
 * The caller's ACTIVE filters by `position` then `id`, in ONE statement. The LEFT JOIN on the user's active `user_locations` row tells
 * whether a saved location is still there, so "the location is gone" needs no second statement (the join condition keeps the filter).
 */
export async function listScoutFilters(userId: string, executor: Executor = db): Promise<ScoutFilterRow[]> {
  const rows = await executor
    .select({ row: scoutFilters, activeSavedLocationId: userLocations.id })
    .from(scoutFilters)
    .leftJoin(userLocations, and(eq(userLocations.id, scoutFilters.savedLocationId), eq(userLocations.userId, scoutFilters.userId), activeOnly(userLocations)))
    .where(and(eq(scoutFilters.userId, userId), activeOnly(scoutFilters)))
    .orderBy(asc(scoutFilters.position), asc(scoutFilters.id));
  return rows;
}

async function countActiveFilters(tx: DbTransaction, userId: string): Promise<number> {
  const [row] = await tx.select({ value: count() }).from(scoutFilters).where(and(eq(scoutFilters.userId, userId), activeOnly(scoutFilters)));
  return row?.value ?? 0;
}

/** The cap rule of 16.4, applied to a count taken under the user lock. Throws the typed error the resolver maps. */
async function assertUnderCap(tx: DbTransaction, userId: string, role: 'user' | 'moderator'): Promise<void> {
  const activeCount = await countActiveFilters(tx, userId);
  const cap = loadBackendEnv().maxScoutFiltersFreeUser;
  const decision = evaluateScoutFilterCap({ isModerator: role === 'moderator', activeCount, cap });
  if (!decision.allowed) throw new ScoutFilterCapReachedError(decision.activeCount, decision.cap);
}

/** The id of the caller's own ACTIVE saved location, or a `ScoutFilterLocationNotFoundError`. */
async function assertOwnActiveLocation(executor: Executor, userId: string, locationId: string): Promise<void> {
  if (!UUID_PATTERN.test(locationId)) throw new ScoutFilterLocationNotFoundError();
  const [found] = await executor
    .select({ id: userLocations.id })
    .from(userLocations)
    .where(and(eq(userLocations.id, locationId), eq(userLocations.userId, userId), activeOnly(userLocations)));
  if (!found) throw new ScoutFilterLocationNotFoundError();
}

function savedLocationIdOf(parts: ScoutFilterParts): string | null {
  return parts.location !== null && parts.location.kind === 'SAVED_LOCATION' ? parts.location.locationPreferenceId : null;
}

/**
 * Create (AC 4, 6, 7). `database` is for a test that needs a second connection (the app's `db` is `max: 1`, so two calls on it never overlap). `parts` are already normalized and valid (the resolver did that before any statement). One transaction that
 * starts with `lockUserRow`: cap, then saved location (a user over the cap sees the cap error first, owner 2026-12-29), then the
 * position (the user's highest + 1, deleted rows counted; no rows: 1), then the insert.
 */
export async function createScoutFilter({ userId, parts, database = db }: { userId: string; parts: ScoutFilterParts; database?: typeof db }): Promise<ScoutFilterRow> {
  return database.transaction(async (tx) => {
    const user = await lockUserRow(tx, userId);
    if (!user) throw new ScoutFilterUserGoneError();
    await assertUnderCap(tx, userId, user.role);
    const savedLocationId = savedLocationIdOf(parts);
    if (savedLocationId !== null) await assertOwnActiveLocation(tx, userId, savedLocationId);
    const [top] = await tx
      .select({ value: sql<number>`coalesce(max(${scoutFilters.position}), 0)` })
      .from(scoutFilters)
      .where(eq(scoutFilters.userId, userId));
    const position = Number(top?.value ?? 0) + 1;
    const [row] = await tx
      .insert(scoutFilters)
      .values({ userId, position, ...scoutFilterPartsToColumns(parts) })
      .returning();
    return { row, activeSavedLocationId: row.savedLocationId };
  });
}

/**
 * Update (AC 5, 6): replaces all five parts (every location column the kind does not use becomes NULL, so the CHECK holds). Never
 * touches `position`, `notification_requested`, `deleted_at` or `created_at`. No lock and not counted against the cap. A filter that
 * is not the caller's, is deleted or does not exist gives `ScoutFilterNotFoundError` and writes nothing.
 */
export async function updateScoutFilter({ userId, id, parts, database = db }: { userId: string; id: string; parts: ScoutFilterParts; database?: typeof db }): Promise<ScoutFilterRow> {
  if (!UUID_PATTERN.test(id)) throw new ScoutFilterNotFoundError();
  const savedLocationId = savedLocationIdOf(parts);
  if (savedLocationId !== null) await assertOwnActiveLocation(database, userId, savedLocationId);
  const [row] = await database
    .update(scoutFilters)
    .set({ ...scoutFilterPartsToColumns(parts), updatedAt: new Date() })
    .where(and(eq(scoutFilters.id, id), eq(scoutFilters.userId, userId), activeOnly(scoutFilters)))
    .returning();
  if (!row) throw new ScoutFilterNotFoundError();
  return { row, activeSavedLocationId: savedLocationId };
}

/**
 * Delete or restore (AC 7, 8). One transaction that starts with `lockUserRow`. DELETE of a deleted filter and RESTORE of an active one
 * are state errors; RESTORE runs the cap first. The filter returns to its place (`position` is not touched) with its bell value
 * (`notification_requested` is not touched). `interestChange` is the answer of `syncScoutNotificationInterest` (Story 16.11), called after the UPDATE.
 */
export async function changeScoutFilterDeletion({
  userId,
  id,
  action,
  database = db,
}: {
  userId: string;
  id: string;
  action: 'DELETE' | 'RESTORE';
  database?: typeof db;
}): Promise<{ row: ScoutFilterDbRow; activeSavedLocationId: string | null; interestChange: FeatureInterestChange }> {
  if (!UUID_PATTERN.test(id)) throw new ScoutFilterNotFoundError();
  return database.transaction(async (tx) => {
    const user = await lockUserRow(tx, userId);
    if (!user) throw new ScoutFilterUserGoneError();
    const [found] = await tx
      .select({ row: scoutFilters, activeSavedLocationId: userLocations.id })
      .from(scoutFilters)
      .leftJoin(userLocations, and(eq(userLocations.id, scoutFilters.savedLocationId), eq(userLocations.userId, scoutFilters.userId), activeOnly(userLocations)))
      .where(and(eq(scoutFilters.id, id), eq(scoutFilters.userId, userId)));
    if (!found) throw new ScoutFilterNotFoundError();
    const isDeleted = found.row.deletedAt !== null;
    if (action === 'DELETE' && isDeleted) throw new ScoutFilterStateTransitionError('ALREADY_DELETED');
    if (action === 'RESTORE' && !isDeleted) throw new ScoutFilterStateTransitionError('ALREADY_ACTIVE');
    if (action === 'RESTORE') await assertUnderCap(tx, userId, user.role);
    const now = new Date();
    const [row] = await tx
      .update(scoutFilters)
      .set({ deletedAt: action === 'DELETE' ? now : null, updatedAt: now })
      // The state predicate does not rely on the lock alone: the daily sweep takes no user lock and may delete the row after the read.
      .where(and(eq(scoutFilters.id, id), eq(scoutFilters.userId, userId), action === 'DELETE' ? activeOnly(scoutFilters) : isNotNull(scoutFilters.deletedAt)))
      .returning();
    if (!row) throw new ScoutFilterNotFoundError();
    // Story 16.11: the entry follows the active bells; a refusal above rolled everything back, so the entry is then unchanged.
    const interestChange = await syncScoutNotificationInterest(tx, userId);
    return { row, activeSavedLocationId: found.activeSavedLocationId, interestChange };
  });
}

/**
 * The bell (Story 16.11, AD-74 rule 5, contracts 7.1). One transaction that starts with `lockUserRow`. Reads the caller's ACTIVE filter
 * (a foreign, unknown, deleted or non-UUID id is one `ScoutFilterNotFoundError`, and nothing is written, not even to `feature_interests`),
 * sets `notification_requested` only when the value differs (an equal value writes no row, so `updatedAt` stays), then ALWAYS syncs the
 * entry, so it equals the truth whatever it was. Nothing is sent: the bell only records a request (PRO feature, not built).
 */
export async function setScoutFilterNotification({
  userId,
  id,
  requested,
  database = db,
}: {
  userId: string;
  id: string;
  requested: boolean;
  database?: typeof db;
}): Promise<{ row: ScoutFilterDbRow; activeSavedLocationId: string | null; interestChange: FeatureInterestChange }> {
  if (!UUID_PATTERN.test(id)) throw new ScoutFilterNotFoundError();
  return database.transaction(async (tx) => {
    const user = await lockUserRow(tx, userId);
    if (!user) throw new ScoutFilterUserGoneError();
    const [found] = await tx
      .select({ row: scoutFilters, activeSavedLocationId: userLocations.id })
      .from(scoutFilters)
      .leftJoin(userLocations, and(eq(userLocations.id, scoutFilters.savedLocationId), eq(userLocations.userId, scoutFilters.userId), activeOnly(userLocations)))
      .where(and(eq(scoutFilters.id, id), eq(scoutFilters.userId, userId), activeOnly(scoutFilters)));
    if (!found) throw new ScoutFilterNotFoundError();
    let row = found.row;
    if (row.notificationRequested !== requested) {
      const [updated] = await tx
        .update(scoutFilters)
        .set({ notificationRequested: requested, updatedAt: new Date() })
        // The daily sweep takes no user lock and may remove the row after the read: keep the state predicate.
        .where(and(eq(scoutFilters.id, id), eq(scoutFilters.userId, userId), activeOnly(scoutFilters)))
        .returning();
      if (!updated) throw new ScoutFilterNotFoundError();
      row = updated;
    }
    const interestChange = await syncScoutNotificationInterest(tx, userId);
    return { row, activeSavedLocationId: found.activeSavedLocationId, interestChange };
  });
}
