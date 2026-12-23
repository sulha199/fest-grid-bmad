/**
 * Story 11.16 (part 2, old Story 11.20's neighbour) -- clears the pins of the ACTIVE schedules whose place is online only. A data script
 * through the Story 0.55 harness:
 *
 *   npx tsx scripts/run-data-script.ts src/lib/data-scripts/clear-online-only-pins.ts          (dry run; DATABASE_URL = the `backup_ro` URL)
 *   ... --apply --expect-plan <fingerprint> --rollback-dir <a folder outside the repository>   (needs DATA_SCRIPT_WRITER_DATABASE_URL)
 *   ... --restore <rollback-file> [--apply]
 *
 * Rules:
 *  - Active schedules only (Story 0.55 selector, one `now`); the pins of past schedules stay. Soft-deleted and merged events are never read.
 *  - "Online only" is `isOnlineOnlyPlace(text, keywords)` of the text the pin comes from (Story 11.9's predicate, never a word list of its own).
 *  - A pin is four columns and they move together: `location_details`, `latitude`, `longitude` -> NULL, `location_resolution` -> 'online'.
 *    The list query's nearby filter reads `latitude` and `longitude`, so nulling only the details (the POC SQL did) would leave a pin.
 *  - A schedule whose place an applied correction names (a moderator's hand) is never written (counted `protected`).
 *  - Nothing else is written: not the text, the keywords, the time zone, the dates or any flag.
 *  - The plan prints counts only: the number of active online-only pins next to the 72 of 2026-11-24.
 *
 * This module's own imports open no database connection (the runner imports it before any refusal check).
 */
import { events, schedules } from '@festgrid/database';
import { isOnlineOnlyPlace } from '@festgrid/domain/events';
import type { DataScriptDefinition, PlannedChange } from './data-script-harness.js';
import { selectPinRows, sourceGuardOf } from '../pin-repair/select-pin-rows.js';

/** The count of 2026-11-24 the dry run is read against. */
export const ONLINE_PIN_REFERENCE_COUNT = 72;

export interface ClearOnlineCoverage {
  activeSchedules: number;
  activePinned: number;
  onlineOnlyPins: number;
  protectedRows: number;
  unguardableRows: number;
}

export function printClearOnlineCoverage(coverage: ClearOnlineCoverage, log: (line: string) => void = console.log): void {
  log(`active online-only pins: ${coverage.onlineOnlyPins} (2026-11-24 reference: ${ONLINE_PIN_REFERENCE_COUNT})`);
  log(`active schedules: ${coverage.activeSchedules}, with a pin: ${coverage.activePinned}`);
  log(`online-only pins left alone as protected by a correction: ${coverage.protectedRows}, unreadable (unguardable): ${coverage.unguardableRows}`);
}

export const definition: DataScriptDefinition = {
  name: 'clear-online-only-pins',
  tables: { schedules },
  readTables: { events },
  async plan(executor, { now }) {
    const selection = await selectPinRows(executor, { now });
    const changes: PlannedChange[] = [];
    const coverage: ClearOnlineCoverage = {
      activeSchedules: selection.activeSchedules,
      activePinned: selection.rows.length,
      onlineOnlyPins: 0,
      protectedRows: 0,
      unguardableRows: 0,
    };
    for (const row of selection.rows) {
      if (!row.source || !isOnlineOnlyPlace(row.source.text, row.source.keywords)) continue;
      coverage.onlineOnlyPins += 1;
      if (row.unguardable) {
        coverage.unguardableRows += 1;
        continue;
      }
      if (row.protectedByCorrection) {
        coverage.protectedRows += 1;
        continue;
      }
      changes.push({
        kind: 'update',
        table: 'schedules',
        id: row.scheduleId,
        before: { locationDetails: row.storedDetails, latitude: row.latitude, longitude: row.longitude, locationResolution: row.locationResolution },
        after: { locationDetails: null, latitude: null, longitude: null, locationResolution: 'online' },
        guard: { location: row.scheduleLocation, locationKeywords: row.scheduleLocationKeywords },
        sourceGuard: sourceGuardOf(row),
        outcome: 'cleared',
      });
    }
    changes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    printClearOnlineCoverage(coverage);
    return changes;
  },
};

export default definition;
