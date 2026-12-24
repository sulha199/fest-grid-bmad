/**
 * Story 11.11 -- backfill the ACTIVE events from what is already stored: the stage of every schedule row (title rule v2), the display
 * flags, the card highlight, the core event name and activity type (code rule), and the tiers split out of stored price strings. No
 * re-scrape and no Gemini call. A data script through the Story 0.55 harness; run it from the operator's machine:
 *
 *   npx tsx scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events.ts          (dry run; DATABASE_URL = the `backup_ro` URL)
 *   ... --apply --expect-plan <fingerprint> --rollback-dir <a folder outside the repository>   (needs DATA_SCRIPT_WRITER_DATABASE_URL)
 *   ... --restore <rollback-file> [--apply]
 *
 * What it does and does not do:
 *  - Active events only (`selectActiveEventIds`, the one definition of "active"); a past event is neither read nor written. The unit is
 *    the event: all its rows are staged together (`classifyEventStages`), also a row that has ended already.
 *  - A row whose `stage_source` is `model`, `moderator` or `rule_v2` keeps its stage; a stage of another source also blocks the
 *    ticket-sale promotion. A `default` row gets the rule's stage and `rule_v2`.
 *  - `core_event_name`, `activity_type` and `event_tiers` are filled only where empty and never replaced or united (FR142: no tier merge).
 *  - The four derived columns (`is_display`, `is_main_schedule`, `highlight`, `highlight_rules_version`) are PLANNED here with the same
 *    pure functions `refreshEventDerivedFields` uses (the harness cannot call it), then written as ordinary guarded updates. A parity
 *    test proves that after the apply `refreshEventDerivedFields` writes nothing. The derived-fields-writers ratchets do not match this
 *    file (it returns plan objects and runs no `.update(...)`), so it needs no allowlist entry.
 *  - Never written: `ticket_price`, `registration_audience`, `participation_mode`, `prizes`, `promos`, `inclusions`, `is_free`, dates,
 *    titles. `STAGE_WRITES_ENABLED` and `TIER_MERGE_ENABLED` are neither read nor changed.
 *  - The plan prints a coverage report (counts only) with `console.log`: the harness has no report hook.
 *
 * The harness limit: a guard checks the row's own columns, so a flag computed from a sibling row edited after the plan is not seen; the
 * healing step of the 5-minute sweep repairs that drift for the display flags. A changed row's guard also holds its `ticket_price`
 * (the tiers and the highlight read it). Still unguarded, and not repaired by the sweep: the tiers and highlight of an event whose OTHER
 * rows' prices or performers were edited between the plan and the apply (a window of minutes on an owner-run, one-off apply: run the dry
 * run and the apply back to back).
 *
 * This module imports nothing that opens a database connection (not `db/client.js`): the runner imports the definition before any refusal check.
 */
import { asc, inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import {
  HIGHLIGHT_RULES_VERSION,
  classifyEventStages,
  composeHighlight,
  computeDisplayFlags,
  decideBackfillTiers,
  deriveCoreEventName,
  readStoredEventTiers,
} from '@festgrid/domain';
import type { DataScriptDefinition, PlannedChange, PlannedUpdate } from './data-script-harness.js';
import { selectActiveEventIds } from './active-selector.js';
import { buildDisplayFlagInput, buildHighlightFacts, sortStoredSchedules, type StoredScheduleFacts } from '../events/event-derived-fields-input.js';

const BATCH_SIZE = 200;

interface ScheduleRow extends StoredScheduleFacts {
  eventId: string;
  stageSource: string;
  isDisplay: boolean;
  isMainSchedule: boolean;
}

export interface BackfillCoverage {
  eventsScanned: number;
  coreNameBefore: number;
  coreNameAfter: number;
  /** Still empty after the run because the code rule found no name (the event is writable). */
  coreNameLeftEmpty: number;
  /** Still empty because the event holds a stored jsonb form the guard cannot hold, so it was not filled at all. */
  coreNameSkippedUnguardable: number;
  activityTypesWritten: Record<string, number>;
  eventsStaged: number;
  eventsTiered: number;
  eventsFlagged: number;
  scheduleRowsByOutcome: Record<string, number>;
  eventRowsByOutcome: Record<string, number>;
}

function isBlank(value: string | null | undefined): boolean {
  return value === null || value === undefined || value.trim() === '';
}

/** A jsonb column as the harness wants it (null, an array or an object): the double-encoded string is parsed. `usable` is false for anything else. */
function jsonbOf(raw: unknown): { usable: boolean; value: unknown } {
  if (raw === null || raw === undefined) return { usable: true, value: null };
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return { usable: false, value: null };
    }
  }
  return typeof value === 'object' && value !== null ? { usable: true, value } : { usable: false, value: null };
}

function bump(counts: Record<string, number>, key: string, by = 1): void {
  counts[key] = (counts[key] ?? 0) + by;
}

export function printCoverage(coverage: BackfillCoverage, log: (line: string) => void = console.log): void {
  const sorted = (counts: Record<string, number>) => Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(' ') || 'none';
  log(`active events scanned: ${coverage.eventsScanned}`);
  log(`core_event_name filled: before ${coverage.coreNameBefore}, after ${coverage.coreNameAfter}, left empty ${coverage.coreNameLeftEmpty}, skipped as unguardable ${coverage.coreNameSkippedUnguardable}`);
  log(`activity types written: ${sorted(coverage.activityTypesWritten)}`);
  log(`events staged: ${coverage.eventsStaged}, tiered: ${coverage.eventsTiered}, with changed flags: ${coverage.eventsFlagged}`);
  log(`schedule rows to change by outcome: ${sorted(coverage.scheduleRowsByOutcome)}`);
  log(`events to change by outcome: ${sorted(coverage.eventRowsByOutcome)}`);
}

export const definition: DataScriptDefinition = {
  name: 'backfill-active-events',
  tables: { schedules, events },
  async plan(executor, { now }) {
    const eventIds = await selectActiveEventIds(executor, { now });
    const changes: PlannedChange[] = [];
    const coverage: BackfillCoverage = {
      eventsScanned: eventIds.length,
      coreNameBefore: 0,
      coreNameAfter: 0,
      coreNameLeftEmpty: 0,
      coreNameSkippedUnguardable: 0,
      activityTypesWritten: {},
      eventsStaged: 0,
      eventsTiered: 0,
      eventsFlagged: 0,
      scheduleRowsByOutcome: {},
      eventRowsByOutcome: {},
    };

    for (let start = 0; start < eventIds.length; start += BATCH_SIZE) {
      const batch = eventIds.slice(start, start + BATCH_SIZE);
      const eventRows = await executor
        .select({
          id: events.id,
          eventName: events.eventName,
          types: events.types,
          activityType: events.activityType,
          coreEventName: events.coreEventName,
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
        .where(inArray(events.id, batch));
      const scheduleRows: ScheduleRow[] = await executor
        .select({
          id: schedules.id,
          eventId: schedules.eventId,
          stage: schedules.stage,
          datePrecision: schedules.datePrecision,
          stageSource: schedules.stageSource,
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
        .where(inArray(schedules.eventId, batch))
        .orderBy(asc(schedules.eventStartDate), asc(schedules.id));
      const rowsOf = new Map<string, ScheduleRow[]>();
      for (const row of scheduleRows) {
        const list = rowsOf.get(row.eventId) ?? [];
        list.push(row);
        rowsOf.set(row.eventId, list);
      }
      const byId = new Map(eventRows.map((row) => [row.id, row]));

      for (const eventId of batch) {
        const event = byId.get(eventId);
        if (!event) continue;
        const rows = sortStoredSchedules(rowsOf.get(eventId) ?? []);
        if (!isBlank(event.coreEventName)) coverage.coreNameBefore += 1;

        // 1. Stages: the `default` rows together, the others kept.
        const defaultRows = rows.filter((r) => r.stageSource === 'default');
        const otherStages = rows.filter((r) => r.stageSource !== 'default').map((r) => r.stage);
        const classified = classifyEventStages(
          defaultRows.map((r) => ({ title: r.title, startDate: r.eventStartDate, endDate: r.eventEndDate })),
          otherStages,
        );
        const plannedStage = new Map(defaultRows.map((r, i) => [r.id, classified[i]]));
        const plannedRows: ScheduleRow[] = rows.map((r) =>
          r.stageSource === 'default' ? { ...r, stage: plannedStage.get(r.id) ?? r.stage, stageSource: 'rule_v2' } : r,
        );

        // 2. Core name and activity type, each only where empty. An event whose `prizes`, `promos` or `event_tiers` holds a form the harness
        // cannot guard gets no event-level update, so its schedule flags are planned from its STORED facts (never from values nobody writes).
        const prizes = jsonbOf(event.prizes);
        const promos = jsonbOf(event.promos);
        const tiersJson = jsonbOf(event.eventTiers);
        const unguardable = !prizes.usable || !promos.usable || !tiersJson.usable;
        const derived = deriveCoreEventName(event.eventName);
        const coreEventName = !unguardable && isBlank(event.coreEventName) ? derived.coreEventName : event.coreEventName;
        const activityType = !unguardable && event.activityType === null ? derived.activityType : event.activityType;
        if (!isBlank(coreEventName)) coverage.coreNameAfter += 1;
        else if (unguardable) coverage.coreNameSkippedUnguardable += 1;
        else coverage.coreNameLeftEmpty += 1;

        // 3. Tiers: only where none are stored, and only when the stored value is a form the harness can guard.
        let plannedTiers: unknown = tiersJson.value;
        let tiersChanged = false;
        // "Empty" means null or an empty array: a stored array of entries `readStoredEventTiers` cannot read is somebody's data, never replaced.
        const storedTiersEmpty = tiersJson.value === null || (Array.isArray(tiersJson.value) && tiersJson.value.length === 0);
        if (!unguardable && storedTiersEmpty && readStoredEventTiers(event.eventTiers).length === 0) {
          const tiers = decideBackfillTiers(rows.map((r) => r.ticketPrice));
          if (tiers.length >= 2) {
            plannedTiers = tiers;
            tiersChanged = true;
          }
        }

        // 4. Derived columns, on the planned state.
        const plannedEvent = { ...event, coreEventName, activityType, eventTiers: tiersChanged ? plannedTiers : event.eventTiers };
        const flags = computeDisplayFlags(buildDisplayFlagInput(plannedEvent, plannedRows));
        const flagOf = new Map(flags.map((f) => [f.id, f]));
        const highlight = composeHighlight(buildHighlightFacts(plannedEvent, plannedRows), 'card');

        // 5. Schedule updates.
        const scheduleUpdates: Array<{ update: PlannedUpdate; becomesMain: boolean; stopsBeingMain: boolean }> = [];
        for (const [i, row] of rows.entries()) {
          const planned = plannedRows[i];
          const flag = flagOf.get(row.id);
          const after: Record<string, unknown> = {};
          if (planned.stage !== row.stage) after.stage = planned.stage;
          if (planned.stageSource !== row.stageSource) after.stageSource = planned.stageSource;
          if (flag && flag.isDisplay !== row.isDisplay) after.isDisplay = flag.isDisplay;
          if (flag && flag.isMainSchedule !== row.isMainSchedule) after.isMainSchedule = flag.isMainSchedule;
          const keys = Object.keys(after);
          if (keys.length === 0) continue;
          const current: Record<string, unknown> = { stage: row.stage, stageSource: row.stageSource, isDisplay: row.isDisplay, isMainSchedule: row.isMainSchedule };
          const guardable: Record<string, unknown> = { stage: row.stage, stageSource: row.stageSource, title: row.title, eventStartDate: row.eventStartDate, eventEndDate: row.eventEndDate, ticketPrice: row.ticketPrice };
          const staged = 'stageSource' in after;
          scheduleUpdates.push({
            update: {
              kind: 'update',
              table: 'schedules',
              id: row.id,
              before: Object.fromEntries(keys.map((k) => [k, current[k]])),
              after,
              guard: Object.fromEntries(Object.entries(guardable).filter(([k]) => !keys.includes(k))),
              outcome: staged ? 'staged' : 'flags-only',
            },
            becomesMain: after.isMainSchedule === true,
            stopsBeingMain: after.isMainSchedule === false,
          });
          bump(coverage.scheduleRowsByOutcome, staged ? 'staged' : 'flags-only');
        }
        // The partial unique index checks per row: rows that stop being main first, the row that becomes main last.
        const ordered = [
          ...scheduleUpdates.filter((u) => u.stopsBeingMain),
          ...scheduleUpdates.filter((u) => !u.stopsBeingMain && !u.becomesMain),
          ...scheduleUpdates.filter((u) => u.becomesMain),
        ];
        for (const { update } of ordered) changes.push(update);
        if (plannedRows.some((r, i) => r.stageSource !== rows[i].stageSource)) coverage.eventsStaged += 1;
        if (scheduleUpdates.some((u) => 'isDisplay' in u.update.after || 'isMainSchedule' in u.update.after)) coverage.eventsFlagged += 1;

        // 6. Event update.
        if (unguardable) continue; // a stored form the guard cannot hold: the healing step still repairs the flags
        const eventAfter: Record<string, unknown> = {};
        const current: Record<string, unknown> = {
          coreEventName: event.coreEventName,
          activityType: event.activityType,
          eventTiers: tiersJson.value,
          highlight: event.highlight,
          highlightRulesVersion: event.highlightRulesVersion,
        };
        if (coreEventName !== event.coreEventName) eventAfter.coreEventName = coreEventName;
        if (activityType !== event.activityType) eventAfter.activityType = activityType;
        if (tiersChanged) eventAfter.eventTiers = plannedTiers;
        if (highlight !== event.highlight) eventAfter.highlight = highlight;
        if (event.highlightRulesVersion !== HIGHLIGHT_RULES_VERSION) eventAfter.highlightRulesVersion = HIGHLIGHT_RULES_VERSION;
        const eventKeys = Object.keys(eventAfter);
        if (eventKeys.length === 0) continue;
        const guardable: Record<string, unknown> = {
          eventName: event.eventName,
          types: event.types,
          prizes: prizes.value,
          promos: promos.value,
          inclusions: event.inclusions,
          isFree: event.isFree,
          registrationAudience: event.registrationAudience,
          ...current,
        };
        const facts = 'coreEventName' in eventAfter || 'activityType' in eventAfter || 'eventTiers' in eventAfter;
        if (tiersChanged) coverage.eventsTiered += 1;
        if ('activityType' in eventAfter && activityType !== null) bump(coverage.activityTypesWritten, String(activityType));
        bump(coverage.eventRowsByOutcome, facts ? 'facts-filled' : 'highlight-only');
        changes.push({
          kind: 'update',
          table: 'events',
          id: eventId,
          before: Object.fromEntries(eventKeys.map((k) => [k, current[k]])),
          after: eventAfter,
          guard: Object.fromEntries(Object.entries(guardable).filter(([k]) => !eventKeys.includes(k))),
          outcome: facts ? 'facts-filled' : 'highlight-only',
        });
      }
    }
    printCoverage(coverage);
    return changes;
  },
};
