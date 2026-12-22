/**
 * Story 11.16 (part 3, old Story 11.21) -- re-geocodes the pins of ACTIVE schedules that today's path never attempted (`location_resolution`
 * is NULL). The geocoder is NOT called here (the harness plan is read only and must be deterministic): the lookups are done beforehand by
 * `scripts/pin-repair-geocode.ts`, which writes one answer file per distinct query tuple into the answers folder (`PIN_REPAIR_ANSWERS_DIR`,
 * default the git-ignored `apps/backend/.pin-repair-answers`). This definition only READS that folder. A data script through the Story 0.55 harness:
 *
 *   npx tsx scripts/run-data-script.ts src/lib/data-scripts/regeocode-never-attempted-pins.ts       (dry run; DATABASE_URL = the `backup_ro` URL)
 *   ... --apply --expect-plan <fingerprint> --rollback-dir <a folder outside the repository>        (needs DATA_SCRIPT_WRITER_DATABASE_URL)
 *   ... --restore <rollback-file> [--apply]
 *
 * Rules (AC 6 to 8, Decisions 3 to 9 of the story):
 *  - Active schedules only, one `now`; a past schedule is never read or written. Only a schedule that has a pin and no resolution is selected.
 *  - With text (its own, else the event's): the answer for its query tuple decides (`decidePinRepair`): found -> `replaced` / `unchanged`
 *    (written with the fresh details and the resolution), nothing found -> `cleared` (resolution `none`, Q9), "could not look" or no answer
 *    yet -> `unresolved` (never written: an outage is not "found nothing").
 *  - Without text: the Story 11.19 rule through the primary post's deciding account: a confirmed organizer or venue lends its stored default
 *    (`inherited`, resolution `account_default`), every other case clears the pin and the resolution stays null.
 *  - An online-only place belongs to `clear-online-only-pins` (counted `online-left-to-part-2`); a schedule whose place an applied correction names
 *    is never overwritten (counted `protected`).
 *  - A pin is four columns that move together (`location_details`, `latitude`, `longitude`, `location_resolution`). Nothing else is written.
 *  - The plan prints counts only, by outcome, before any apply.
 *
 * This module's own imports open no database connection (the runner imports it before any refusal check).
 */
import { schedules } from '@festgrid/database';
import { decidePinRepair, type PinRepairDecision, type PinRepairOutcomeLabel } from '@festgrid/domain/geolocation';
import type { LocationDetails } from '@festgrid/shared-types';
import { parseCountryCode } from '../../env.js';
import type { DataScriptDefinition, PlannedChange, PlannedUpdate } from './data-script-harness.js';
import { resolveDecidingAccount, type DecidingAccount } from '../ai-processor/resolve-deciding-account.js';
import { buildPinQueryTuple, pinAnswersDir, pinQueryKey, readPinAnswers } from '../pin-repair/pin-answer.js';
import { selectPinRows, storedCoordinatesOf, type PinRow } from '../pin-repair/select-pin-rows.js';

/** An approximate box around Indonesia, as the 2026-11-26 counts took it. */
const INDONESIA_BOX = { south: -11.5, north: 6.5, west: 94.5, east: 141.5 };

export function isOutsideIndonesiaBox(latitude: number, longitude: number): boolean {
  return latitude < INDONESIA_BOX.south || latitude > INDONESIA_BOX.north || longitude < INDONESIA_BOX.west || longitude > INDONESIA_BOX.east;
}

export interface RegeocodeCoverage {
  activeSchedules: number;
  selectedRows: number;
  rowsWithText: number;
  rowsWithoutText: number;
  distinctTexts: number;
  distinctTuples: number;
  outsideIndonesiaBox: number;
  nullResolutionWithoutPin: number;
  unguardableRows: number;
  answersRead: number;
  answersMalformed: number;
  outcomes: Record<PinRepairOutcomeLabel, number>;
}

export function printRegeocodeCoverage(coverage: RegeocodeCoverage, log: (line: string) => void = console.log): void {
  const labels: PinRepairOutcomeLabel[] = ['replaced', 'cleared', 'unchanged', 'inherited', 'unresolved', 'protected', 'online-left-to-part-2'];
  log(`outcomes: ${labels.map((label) => `${label}=${coverage.outcomes[label]}`).join(' ')}`);
  log(`never-attempted pins selected: ${coverage.selectedRows} (active schedules: ${coverage.activeSchedules}), outside an Indonesia box (approximate): ${coverage.outsideIndonesiaBox}`);
  log(`rows with text: ${coverage.rowsWithText}, distinct texts: ${coverage.distinctTexts}, distinct query tuples: ${coverage.distinctTuples}, rows without text: ${coverage.rowsWithoutText}`);
  log(`null-resolution rows without a pin: ${coverage.nullResolutionWithoutPin} (nothing to do)`);
  log(`answers read: ${coverage.answersRead}, malformed: ${coverage.answersMalformed}, unreadable stored pins (unguardable): ${coverage.unguardableRows}`);
}

function emptyOutcomes(): Record<PinRepairOutcomeLabel, number> {
  return { replaced: 0, cleared: 0, unchanged: 0, inherited: 0, unresolved: 0, protected: 0, 'online-left-to-part-2': 0 };
}

export const definition: DataScriptDefinition = {
  name: 'regeocode-never-attempted-pins',
  tables: { schedules },
  async plan(executor, { now }) {
    const folder = pinAnswersDir();
    const { answers, malformed } = readPinAnswers(folder);
    const defaultCountryCode = parseCountryCode(process.env.DEFAULT_COUNTRY_CODE, 'ID');
    const selection = await selectPinRows(executor, { now });
    const rows = selection.rows.filter((row) => row.locationResolution === null);
    const coverage: RegeocodeCoverage = {
      activeSchedules: selection.activeSchedules,
      selectedRows: rows.length,
      rowsWithText: 0,
      rowsWithoutText: 0,
      distinctTexts: 0,
      distinctTuples: 0,
      outsideIndonesiaBox: 0,
      nullResolutionWithoutPin: selection.nullResolutionWithoutPin,
      unguardableRows: 0,
      answersRead: answers.size,
      answersMalformed: malformed,
      outcomes: emptyOutcomes(),
    };
    const texts = new Set<string>();
    const tuples = new Set<string>();
    const deciding = new Map<string, DecidingAccount | null>();
    const changes: PlannedChange[] = [];

    for (const row of rows) {
      const point = storedCoordinatesOf(row);
      if (point && isOutsideIndonesiaBox(point.latitude, point.longitude)) coverage.outsideIndonesiaBox += 1;
      if (row.unguardable) {
        coverage.unguardableRows += 1;
        continue;
      }
      const tuple = buildPinQueryTuple(row, defaultCountryCode);
      if (tuple) {
        coverage.rowsWithText += 1;
        texts.add(tuple.text);
        tuples.add(pinQueryKey(tuple));
      } else {
        coverage.rowsWithoutText += 1;
      }

      let decidingAccount: DecidingAccount | null = null;
      if (!row.source && !row.protectedByCorrection && row.postId && row.postAccountId) {
        const cacheKey = `${row.postId}`;
        if (!deciding.has(cacheKey)) deciding.set(cacheKey, await resolveDecidingAccount(row.postId, row.postAccountId, executor));
        decidingAccount = deciding.get(cacheKey) ?? null;
      }
      const answer = tuple ? answers.get(pinQueryKey(tuple)) : undefined;
      const decision: PinRepairDecision = decidePinRepair({
        protectedByCorrection: row.protectedByCorrection,
        source: row.source ? { text: row.source.text, keywords: row.source.keywords } : null,
        storedCoordinates: point,
        ladder: answer ? { resolution: answer.resolution, details: answer.details } : null,
        decidingAccount,
      });
      coverage.outcomes[decision.outcome] += 1;
      if (!decision.after) continue;
      changes.push(planOf(row, decision as Extract<PinRepairDecision, { after: object }>));
    }
    coverage.distinctTexts = texts.size;
    coverage.distinctTuples = tuples.size;
    changes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    printRegeocodeCoverage(coverage);
    return changes;
  },
};

function planOf(row: PinRow, decision: Extract<PinRepairDecision, { after: object }>): PlannedUpdate {
  const after: Record<string, unknown> = { ...decision.after };
  return {
    kind: 'update',
    table: 'schedules',
    id: row.scheduleId,
    before: { locationDetails: row.storedDetails as LocationDetails | null, latitude: row.latitude, longitude: row.longitude, locationResolution: row.locationResolution },
    after,
    guard: { location: row.scheduleLocation, locationKeywords: row.scheduleLocationKeywords },
    outcome: decision.outcome,
  };
}

export default definition;
