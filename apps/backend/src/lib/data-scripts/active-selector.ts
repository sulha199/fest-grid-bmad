/**
 * Story 0.55 -- the id-returning selectors of "active" schedules and events for data scripts
 * (Epic 11 backfills, re-geocodes and recomputes). The rule itself is one SQL condition in
 * `@festgrid/graphql-select` (`buildActiveScheduleCondition`, built on the BUG-096 cutoff); this
 * module only runs it. Read only: nothing here writes.
 *
 * A script that runs over several minutes passes ONE `now` for the whole run, so its dry-run list
 * and its apply list agree. Soft-deleted events are excluded, and so are merged events (a merge
 * sets `events.deleted_at`, see `merge-events.ts`), together with all their schedules.
 */
import { and, eq } from 'drizzle-orm';
import { buildActiveEventCondition, buildActiveScheduleCondition, activeOnly } from '@festgrid/graphql-select';
import { events, schedules } from '@festgrid/database';
import type { DbExecutor } from '../events/set-event-primary-post.js';

export interface ActiveSelectorOptions {
  /** The instant "active" is judged at. Defaults to the current instant. */
  now?: Date;
}

/** Ids of the active schedules of live (not soft-deleted, not merged) events, sorted. */
export async function selectActiveScheduleIds(executor: DbExecutor, options: ActiveSelectorOptions = {}): Promise<string[]> {
  const instant = (options.now ?? new Date()).toISOString();
  const rows = await executor
    .select({ id: schedules.id })
    .from(schedules)
    .innerJoin(events, eq(events.id, schedules.eventId))
    .where(
      and(
        activeOnly(events),
        buildActiveScheduleCondition(instant, {
          startDateCol: schedules.eventStartDate,
          endDateCol: schedules.eventEndDate,
          timezoneCol: schedules.timezone,
          timezoneStatusCol: schedules.timezoneStatus,
        })
      )
    );
  return sortedIds(rows);
}

/** Ids of the active events (a live event with at least one active schedule), sorted. */
export async function selectActiveEventIds(executor: DbExecutor, options: ActiveSelectorOptions = {}): Promise<string[]> {
  const instant = (options.now ?? new Date()).toISOString();
  const rows = await executor.select({ id: events.id }).from(events).where(buildActiveEventCondition(instant, events));
  return sortedIds(rows);
}

// Plain code-unit order: stable, and the same for a dry run and an apply (lowercase hex uuids).
function sortedIds(rows: { id: string }[]): string[] {
  return rows.map((row) => row.id).sort();
}
