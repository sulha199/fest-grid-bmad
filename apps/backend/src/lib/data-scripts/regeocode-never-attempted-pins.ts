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
import { events, schedules } from '@festgrid/database';
import { decidePinRepair, isLocationTrustworthy, type PinRepairDecision, type PinRepairOutcomeLabel } from '@festgrid/domain/geolocation';
import { isOnlineOnlyPlace } from '@festgrid/domain/events';
import type { LocationDetails } from '@festgrid/shared-types';
import { parseCountryCode } from '../../env.js';
import type { DataScriptDefinition, PlannedChange, PlannedUpdate } from './data-script-harness.js';
import { buildPinQueryTuple, pinAnswersDir, pinQueryKey, readPinAnswers } from '../pin-repair/pin-answer.js';
import { needsPinLookup, selectPinRows, sourceGuardOf, storedCoordinatesOf, type PinRow } from '../pin-repair/select-pin-rows.js';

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
  /** Rows with text that need a lookup and have no answer (a different `DEFAULT_COUNTRY_CODE` or proximity changes every key). */
  tuplesWithoutAnswer: number;
  /** `cleared` outcomes whose answer says a keyword step was rejected for naming another city (AC 2): shown apart from "found nothing". */
  clearedAfterCityRejection: number;
  /** Rows whose answer records a city rejection, whatever the final outcome. */
  rowsWithCityRejection: number;
  /** Written answers whose details the read-time trust check would hide from visitors (still written, as production stores them). */
  answersNotTrustworthy: number;
  /** Rows left unresolved because the deciding account could not be read. */
  decidingAccountUnreadable: number;
  countryHint: string | null;
  outcomes: Record<PinRepairOutcomeLabel, number>;
}

export function printRegeocodeCoverage(coverage: RegeocodeCoverage, log: (line: string) => void = console.log): void {
  const labels: PinRepairOutcomeLabel[] = ['replaced', 'cleared', 'unchanged', 'inherited', 'unresolved', 'protected', 'online-left-to-part-2'];
  log(`outcomes: ${labels.map((label) => `${label}=${coverage.outcomes[label]}`).join(' ')}`);
  log(`never-attempted pins selected: ${coverage.selectedRows} (active schedules: ${coverage.activeSchedules}), outside an Indonesia box (approximate): ${coverage.outsideIndonesiaBox}`);
  log(`rows with text: ${coverage.rowsWithText}, distinct texts: ${coverage.distinctTexts}, distinct query tuples: ${coverage.distinctTuples}, rows without text: ${coverage.rowsWithoutText}`);
  log(`null-resolution rows without a pin: ${coverage.nullResolutionWithoutPin} (nothing to do)`);
  log(`answers read: ${coverage.answersRead}, malformed: ${coverage.answersMalformed}, unreadable stored pins (unguardable): ${coverage.unguardableRows}`);
  log(`rows whose answer records a city rejection (a keyword step named another city; a later step may still have placed the pin): ${coverage.rowsWithCityRejection}, of which cleared: ${coverage.clearedAfterCityRejection}`);
  log(`answers whose pin visitors would not see (low confidence, written as production stores them): ${coverage.answersNotTrustworthy}; deciding account unreadable (left unresolved): ${coverage.decidingAccountUnreadable}`);
  log(`query tuples without an answer: ${coverage.tuplesWithoutAnswer} (country hint ${coverage.countryHint ?? 'none'})`);
  if (coverage.tuplesWithoutAnswer > 0) {
    log('WARNING: some tuples have no answer. Run pin-repair-geocode.ts --geocode first, with the same DEFAULT_COUNTRY_CODE as this run: another value changes every tuple key.');
  }
}

function emptyOutcomes(): Record<PinRepairOutcomeLabel, number> {
  return { replaced: 0, cleared: 0, unchanged: 0, inherited: 0, unresolved: 0, protected: 0, 'online-left-to-part-2': 0 };
}

export const definition: DataScriptDefinition = {
  name: 'regeocode-never-attempted-pins',
  tables: { schedules },
  readTables: { events },
  async plan(executor, { now }) {
    const folder = pinAnswersDir();
    const { answers, malformed } = readPinAnswers(folder);
    const defaultCountryCode = parseCountryCode(process.env.DEFAULT_COUNTRY_CODE, 'ID');
    const selection = await selectPinRows(executor, { now, withDecidingAccount: true });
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
      tuplesWithoutAnswer: 0,
      clearedAfterCityRejection: 0,
      rowsWithCityRejection: 0,
      answersNotTrustworthy: 0,
      decidingAccountUnreadable: 0,
      countryHint: defaultCountryCode,
      outcomes: emptyOutcomes(),
    };
    const texts = new Set<string>();
    const tuples = new Set<string>();
    const missing = new Set<string>();
    const trustChecked = new Set<string>();
    const changes: PlannedChange[] = [];

    for (const row of rows) {
      const point = storedCoordinatesOf(row);
      if (point && isOutsideIndonesiaBox(point.latitude, point.longitude)) coverage.outsideIndonesiaBox += 1;
      if (row.unguardable) {
        coverage.unguardableRows += 1;
        continue;
      }
      const tuple = buildPinQueryTuple(row, defaultCountryCode);
      coverage.rowsWithText += tuple ? 1 : 0;
      coverage.rowsWithoutText += tuple ? 0 : 1;
      const onlineOnly = row.source !== null && isOnlineOnlyPlace(row.source.text, row.source.keywords);
      if (row.decidingAccountUnreadable && !row.protectedByCorrection && !onlineOnly) {
        // A database error is not "no account": the row is left alone and counted, never decided as if it had no deciding account. A protected
        // or online-only row needs no account to be decided, so it keeps its own label (`protected`, `online-left-to-part-2`) below.
        coverage.decidingAccountUnreadable += 1;
        coverage.outcomes.unresolved += 1;
        continue;
      }
      // The lookup counts are the ones the operator script uses (`needsPinLookup`): online-only, protected and unguardable rows are not looked up.
      const key = tuple ? pinQueryKey(tuple) : null;
      if (tuple && key && needsPinLookup(row)) {
        texts.add(tuple.text);
        tuples.add(key);
      }
      const answer = key ? answers.get(key) : undefined;
      // A `skipped` answer ("could not look") is no answer: after an outage the warning must say so.
      if (tuple && key && needsPinLookup(row) && (!answer || answer.resolution === 'skipped')) missing.add(key);
      if (answer?.details && key && !trustChecked.has(key)) {
        trustChecked.add(key);
        if (!isLocationTrustworthy(answer.details)) coverage.answersNotTrustworthy += 1;
      }
      const decision: PinRepairDecision = decidePinRepair({
        protectedByCorrection: row.protectedByCorrection,
        source: row.source ? { text: row.source.text, keywords: row.source.keywords } : null,
        storedCoordinates: point,
        ladder: answer ? { resolution: answer.resolution, details: answer.details } : null,
        decidingAccount: row.decidingAccount,
      });
      if (answer?.cityRejected) {
        coverage.rowsWithCityRejection += 1;
        if (decision.outcome === 'cleared') coverage.clearedAfterCityRejection += 1;
      }
      coverage.outcomes[decision.outcome] += 1;
      if (!decision.after) continue;
      changes.push(planOf(row, decision as Extract<PinRepairDecision, { after: object }>));
    }
    coverage.distinctTexts = texts.size;
    coverage.distinctTuples = tuples.size;
    coverage.tuplesWithoutAnswer = missing.size;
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
    sourceGuard: sourceGuardOf(row),
    outcome: decision.outcome,
  };
}

export default definition;
