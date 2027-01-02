import { and, asc, gt, inArray } from 'drizzle-orm';
import { buildActiveEventCondition } from '@festgrid/graphql-select';
import { events, schedules } from '@festgrid/database';
import { computeDisplayFlags } from '@festgrid/domain';
import { db } from '../../db/client.js';
import type { DbExecutor } from './set-event-primary-post.js';
import { buildDisplayFlagInput, sortStoredSchedules } from './event-derived-fields-input.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';

/**
 * Story 11.11 (absorbs Story 11.12, AD-58 Rule 5): the healing step of the 5-minute `job-engine-sweep`. It recomputes the display flags of
 * every ACTIVE event with `computeDisplayFlags` and, for an event whose stored `is_display` or `is_main_schedule` differs, repairs it
 * through `refreshEventDerivedFields` (the one writer, in its own transaction; it takes the row lock and re-reads, so a race with
 * ingestion is safe). Past events are never read for repair. Database only: no LLM, no new Lambda.
 *
 * Bounds, the same shape as `recomputeStaleHighlights`: at most `HEAL_DISPLAY_FLAGS_BATCH` events REPAIRED per run, read in keyset pages
 * of ids so an event that keeps failing (logged, skipped) is stepped over and never fills the batch; at most
 * `HEAL_DISPLAY_FLAGS_MAX_FAILURES` failures; a time budget checked before each page and each event.
 *
 * `findDisplayFlagDrift` is the ONE definition of "drift" (read only); the read-only count script uses it too.
 */
export const HEAL_DISPLAY_FLAGS_BATCH = 100;
export const HEAL_DISPLAY_FLAGS_MAX_FAILURES = 20;
export const HEAL_DISPLAY_FLAGS_BUDGET_MS = 60_000;
export const HEAL_DISPLAY_FLAGS_PAGE_SIZE = 200;
/**
 * An event whose repair failed is left alone for this long (per warm Lambda), so 20 events that always fail cannot spend the failure budget
 * of every 5-minute run at the lowest ids and starve the rest (code review 2026-12-18). A cold start forgets the list: it costs one run.
 */
export const HEAL_DISPLAY_FLAGS_FAILURE_COOLDOWN_MS = 60 * 60_000;
const recentFailures = new Map<string, number>();

/** Test seam: forget the failures remembered by this process. */
export function resetHealDisplayFlagsFailures(): void {
  recentFailures.clear();
}

export type DisplayFlagDriftKind = 'is_display' | 'is_main_schedule';

export interface DisplayFlagDrift {
  eventId: string;
  /** Schedule rows whose stored flag differs from the computed one, by kind (a row can count in both). */
  kinds: DisplayFlagDriftKind[];
  rows: number;
  /** The newest `updated_at` among the event's schedule rows: a pointer for finding the write path. */
  latestScheduleWriteAt: Date | null;
}

/** Drift of the given events (any ids; the caller decides which are "active"), in the order of `eventIds`. Read only. */
export async function findDisplayFlagDrift(executor: DbExecutor, eventIds: readonly string[]): Promise<DisplayFlagDrift[]> {
  if (eventIds.length === 0) return [];
  const eventRows = await executor
    .select({ id: events.id, types: events.types, activityType: events.activityType, registrationAudience: events.registrationAudience })
    .from(events)
    .where(inArray(events.id, [...eventIds]));
  const scheduleRows = await executor
    .select({
      id: schedules.id,
      eventId: schedules.eventId,
      stage: schedules.stage,
      datePrecision: schedules.datePrecision,
      title: schedules.title,
      eventStartDate: schedules.eventStartDate,
      eventEndDate: schedules.eventEndDate,
      eventStartTime: schedules.eventStartTime,
      performers: schedules.performers,
      ticketPrice: schedules.ticketPrice,
      isDisplay: schedules.isDisplay,
      isMainSchedule: schedules.isMainSchedule,
      updatedAt: schedules.updatedAt,
    })
    .from(schedules)
    .where(inArray(schedules.eventId, [...eventIds]));
  const rowsOf = new Map<string, typeof scheduleRows>();
  for (const row of scheduleRows) {
    const list = rowsOf.get(row.eventId) ?? [];
    list.push(row);
    rowsOf.set(row.eventId, list);
  }
  const eventById = new Map(eventRows.map((row) => [row.id, row]));
  const drifted: DisplayFlagDrift[] = [];
  for (const eventId of eventIds) {
    const event = eventById.get(eventId);
    if (!event) continue;
    const rows = sortStoredSchedules(rowsOf.get(eventId) ?? []);
    const flags = computeDisplayFlags(
      buildDisplayFlagInput({ ...event, prizes: null, promos: null, inclusions: null, isFree: null }, rows),
    );
    const storedById = new Map(rows.map((row) => [row.id, row]));
    const kinds = new Set<DisplayFlagDriftKind>();
    const driftedRows = new Set<string>();
    for (const flag of flags) {
      const row = storedById.get(flag.id);
      if (!row) continue;
      if (row.isDisplay !== flag.isDisplay) {
        kinds.add('is_display');
        driftedRows.add(row.id);
      }
      if (row.isMainSchedule !== flag.isMainSchedule) {
        kinds.add('is_main_schedule');
        driftedRows.add(row.id);
      }
    }
    if (driftedRows.size === 0) continue;
    const latest = rows.reduce<Date | null>((newest, row) => (newest === null || row.updatedAt > newest ? row.updatedAt : newest), null);
    drifted.push({ eventId, kinds: [...kinds].sort(), rows: driftedRows.size, latestScheduleWriteAt: latest });
  }
  return drifted;
}

export interface HealDisplayFlagsOptions {
  /** One instant for the whole run ("active" is judged at it). */
  now?: Date;
  batch?: number;
  pageSize?: number;
  maxFailures?: number;
  budgetMs?: number;
  /** Test seam: the clock of the time budget. */
  clock?: () => number;
  /** Test seam: the repair of one event (defaults to `refreshEventDerivedFields`, the one writer). */
  repair?: (executor: DbExecutor, eventId: string) => Promise<unknown>;
}

/** Returns the number of events repaired. */
export async function healDisplayFlags(options: HealDisplayFlagsOptions = {}): Promise<number> {
  const instant = (options.now ?? new Date()).toISOString();
  const batch = options.batch ?? HEAL_DISPLAY_FLAGS_BATCH;
  const pageSize = options.pageSize ?? HEAL_DISPLAY_FLAGS_PAGE_SIZE;
  const maxFailures = options.maxFailures ?? HEAL_DISPLAY_FLAGS_MAX_FAILURES;
  const clock = options.clock ?? Date.now;
  const repair = options.repair ?? refreshEventDerivedFields;
  const deadline = clock() + (options.budgetMs ?? HEAL_DISPLAY_FLAGS_BUDGET_MS);

  let repaired = 0;
  let rows = 0;
  let failed = 0;
  let cursor: string | null = null;
  outer: while (repaired < batch && failed < maxFailures && clock() < deadline) {
    const page: { id: string }[] = await db
      .select({ id: events.id })
      .from(events)
      .where(and(buildActiveEventCondition(instant, events), cursor === null ? undefined : gt(events.id, cursor)))
      .orderBy(asc(events.id))
      .limit(pageSize);
    if (page.length === 0) break;
    cursor = page[page.length - 1].id;
    let drift: DisplayFlagDrift[];
    try {
      drift = await findDisplayFlagDrift(
        db,
        page.map((p) => p.id),
      );
    } catch (error) {
      failed += 1;
      console.error('[job-engine-sweep] display-flag drift read failed for a page; continuing:', error);
      if (page.length < pageSize) break;
      continue;
    }
    for (const item of drift) {
      if (repaired >= batch || failed >= maxFailures || clock() >= deadline) break outer;
      const failedAt = recentFailures.get(item.eventId);
      if (failedAt !== undefined) {
        if (clock() - failedAt < HEAL_DISPLAY_FLAGS_FAILURE_COOLDOWN_MS) continue;
        recentFailures.delete(item.eventId);
      }
      try {
        await db.transaction(async (tx) => {
          await repair(tx, item.eventId);
        });
        repaired += 1;
        rows += item.rows;
      } catch (error) {
        failed += 1;
        recentFailures.set(item.eventId, clock());
        console.error(`[job-engine-sweep] display-flag repair failed for event ${item.eventId}; continuing:`, error);
      }
    }
    if (page.length < pageSize) break;
  }
  if (repaired > 0) console.log(`[job-engine-sweep] healed ${rows} schedule row(s) of ${repaired} event(s)`);
  return repaired;
}
