import { asc, eq } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { HIGHLIGHT_RULES_VERSION, composeHighlight, computeDisplayFlags } from '@festgrid/domain';
import type { DbExecutor } from './set-event-primary-post.js';
import { buildDisplayFlagInput, buildHighlightFacts, type StoredScheduleFacts } from './event-derived-fields-input.js';

/**
 * Story 11.13 (AD-58 Rule 2, AD-59 Rule 3): the ONE writer of `schedules.is_display`, `schedules.is_main_schedule`, `events.highlight` and
 * `events.highlight_rules_version`. Every path that writes `schedules` calls it in its own transaction, after the schedule writes, and the
 * 5-minute recompute step calls it for stale events, so all of them agree. It reads the STORED event and schedule rows (never the
 * in-flight message), runs `computeDisplayFlags` and `composeHighlight(..., 'card')`, and writes only what differs; a second call writes
 * nothing. It never writes `display_*` (generated), `stage`, `stage_source`, `activity_type` or any fact column.
 */
export interface RefreshEventDerivedFieldsResult {
  /** The event row exists. */
  found: boolean;
  /** Schedule rows whose `is_display` or `is_main_schedule` changed. */
  schedulesChanged: number;
  /** The event's `highlight` text or rules version changed. */
  highlightChanged: boolean;
}

export async function refreshEventDerivedFields(executor: DbExecutor, eventId: string): Promise<RefreshEventDerivedFieldsResult> {
  const [event] = await executor
    .select({
      types: events.types,
      activityType: events.activityType,
      prizes: events.prizes,
      promos: events.promos,
      inclusions: events.inclusions,
      isFree: events.isFree,
      registrationAudience: events.registrationAudience,
      eventTiers: events.eventTiers,
      highlight: events.highlight,
      highlightRulesVersion: events.highlightRulesVersion,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1)
    // Code review 2026-12-13: the event row is locked for the rest of the caller's transaction, so two refreshes of one event (ingestion,
    // enrich, merge, correction, the sweep) run one after the other and the second reads what the first wrote. Without a lock both could
    // swap the main row from different snapshots and trip `idx_schedules_one_main_per_event`, or store a stale highlight.
    .for('update');
  if (!event) return { found: false, schedulesChanged: 0, highlightChanged: false };

  const rows = await executor
    .select({
      id: schedules.id,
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
    })
    .from(schedules)
    .where(eq(schedules.eventId, eventId))
    .orderBy(asc(schedules.eventStartDate), asc(schedules.id));

  const stored: StoredScheduleFacts[] = rows;
  const flags = computeDisplayFlags(buildDisplayFlagInput(event, stored));
  const storedById = new Map(rows.map((r) => [r.id, r]));
  const changes = flags.filter((f) => {
    const row = storedById.get(f.id);
    return row !== undefined && (row.isDisplay !== f.isDisplay || row.isMainSchedule !== f.isMainSchedule);
  });
  // The partial unique index (one main row per event) checks each row as it is updated: rows that stop being main go first.
  const ordered = [...changes.filter((f) => !f.isMainSchedule), ...changes.filter((f) => f.isMainSchedule)];
  for (const change of ordered) {
    await executor
      .update(schedules)
      .set({ isDisplay: change.isDisplay, isMainSchedule: change.isMainSchedule })
      .where(eq(schedules.id, change.id));
  }

  const highlight = composeHighlight(buildHighlightFacts(event, stored), 'card');
  const highlightChanged = event.highlight !== highlight || event.highlightRulesVersion !== HIGHLIGHT_RULES_VERSION;
  if (highlightChanged) {
    await executor.update(events).set({ highlight, highlightRulesVersion: HIGHLIGHT_RULES_VERSION }).where(eq(events.id, eventId));
  }

  return { found: true, schedulesChanged: ordered.length, highlightChanged };
}
