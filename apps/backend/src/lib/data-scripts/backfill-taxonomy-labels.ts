/**
 * Story 11.29 -- adds the newer types and categories (`ACTIVITY`, `PUBLIC_SERVICE`, `PARENTING`, `NATURE_AND_ADVENTURE`) to active events
 * from a hand-labelled list (owner, 2026-12-30: no model re-reads a post). A data script through the Story 0.55 harness:
 *
 *   TAXONOMY_LABELS_FILE=<file> npx tsx scripts/run-data-script.ts src/lib/data-scripts/backfill-taxonomy-labels.ts   (dry run; DATABASE_URL = `backup_ro`)
 *   ... --apply --expect-plan <fingerprint> --rollback-dir <a folder outside the repository>                        (needs DATA_SCRIPT_WRITER_DATABASE_URL)
 *   ... --restore <rollback-file> [--apply]
 *
 * The labels file is JSON: an array of `{ id, group, typesNow, categoriesNow, types, categories }` (other keys are ignored). Only the
 * DIFFERENCE between the `...Now` lists and the labelled lists is used, and it is applied to the CURRENT stored values, so a value written
 * since the labelling is kept and a second run plans nothing. The file holds real event data: keep it outside git (a `private` folder).
 *
 * Rules:
 *  - Only these differences are accepted; anything else refuses the whole run: adding one of the four values above, and replacing
 *    `COMPETITION` by `ACTIVITY` (group G1), `FAMILY_AND_KIDS` by `PARENTING` (G2) or `SCIENCE_AND_ENGINEERING` by `NATURE_AND_ADVENTURE` (G3).
 *  - A replacement takes the removed value's place; when the stored list no longer holds the removed value, the new value is simply added.
 *    An addition goes before `OTHER`; an event keeps at most 6 categories besides `OTHER`. An entry may name several groups (`G1G3`).
 *  - The highlight is composed from the schedule rows read at plan time; the per-row guard covers the event row only, so compare after an apply.
 *  - Active events only; an event with a user or moderator correction that is applied or awaiting verification is left alone (both have
 *    already changed the stored event).
 *  - Written: `events.types`, `events.categories`, `events.highlight`, `events.highlight_rules_version`. No schedule row is written: the
 *    `healDisplayFlags` sweep brings the flags to the rule.
 *  - The reports hold counts only.
 *
 * This module imports nothing that opens a database connection (not `db/client.js`): the runner imports the definition before any refusal check.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, asc, inArray } from 'drizzle-orm';
import { corrections, events, schedules } from '@festgrid/database';
import { HIGHLIGHT_RULES_VERSION, composeHighlight } from '@festgrid/domain';
import { EventCategory, EventType } from '@festgrid/shared-types';
import type { DataScriptDefinition, PlannedChange } from './data-script-harness.js';
import { selectActiveEventIds } from './active-selector.js';
import { jsonbOf } from './backfill-active-events-reread.js';
import { buildHighlightFacts, sortStoredSchedules, type StoredScheduleFacts } from '../events/event-derived-fields-input.js';

export const LABELS_ENV_VAR = 'TAXONOMY_LABELS_FILE';
const MAX_REAL_CATEGORIES = 6;
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');

const ADDABLE_TYPES: readonly string[] = [EventType.ACTIVITY, EventType.PUBLIC_SERVICE];
const ADDABLE_CATEGORIES: readonly string[] = [EventCategory.PARENTING, EventCategory.NATURE_AND_ADVENTURE];
/** removed value -> the only value that may take its place, and the group the entry must name. */
const TYPE_REPLACEMENTS: Record<string, { by: string; group: string }> = {
  [EventType.COMPETITION]: { by: EventType.ACTIVITY, group: 'G1' },
};
const CATEGORY_REPLACEMENTS: Record<string, { by: string; group: string }> = {
  [EventCategory.FAMILY_AND_KIDS]: { by: EventCategory.PARENTING, group: 'G2' },
  [EventCategory.SCIENCE_AND_ENGINEERING]: { by: EventCategory.NATURE_AND_ADVENTURE, group: 'G3' },
};

export interface ValueChange {
  add: string[];
  /** removed value -> the value that takes its place. */
  replace: Record<string, string>;
}

export interface TaxonomyLabel {
  id: string;
  types: ValueChange;
  categories: ValueChange;
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/** The difference of one list, checked against what may be added and replaced; a message (never a value) when it is not allowed. */
function changeOf(now: string[], labelled: string[], addable: readonly string[], replacements: Record<string, { by: string; group: string }>, group: string): ValueChange | string {
  const added = [...new Set(labelled.filter((value) => !now.includes(value)))];
  const removed = [...new Set(now.filter((value) => !labelled.includes(value)))];
  if (added.some((value) => !addable.includes(value))) return 'adds a value that may not be added';
  const replace: Record<string, string> = {};
  for (const value of removed) {
    const rule = Object.prototype.hasOwnProperty.call(replacements, value) ? replacements[value] : undefined;
    if (!rule || !group.includes(rule.group) || !labelled.includes(rule.by)) return 'removes a value the write rule does not allow';
    replace[value] = rule.by;
  }
  return { add: added.filter((value) => !Object.values(replace).includes(value)), replace };
}

/** The whole file or nothing: one bad entry refuses the run. */
export function parseTaxonomyLabels(text: string): TaxonomyLabel[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Refused: the labels file is not JSON.');
  }
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('Refused: the labels file must be a non-empty array.');
  const seen = new Set<string>();
  return raw.map((entry, index) => {
    const bad = (why: string): never => {
      throw new Error(`Refused: labels entry ${index + 1} ${why}.`);
    };
    const e = (entry ?? {}) as Record<string, unknown>;
    if (typeof e.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(e.id)) bad('has no event id');
    if (typeof e.group !== 'string' || !/^(G[1-4])+$/.test(e.group)) bad('has no group');
    if (!isStringList(e.types) || !isStringList(e.typesNow) || !isStringList(e.categories) || !isStringList(e.categoriesNow)) bad('lacks a list');
    const id = (e.id as string).toLowerCase();
    if (seen.has(id)) bad('repeats an event');
    seen.add(id);
    const known = (values: unknown, allowed: readonly string[]) => (values as string[]).every((value) => allowed.includes(value));
    if (!known(e.types, Object.values(EventType)) || !known(e.typesNow, Object.values(EventType))) bad('holds an unknown type');
    if (!known(e.categories, Object.values(EventCategory)) || !known(e.categoriesNow, Object.values(EventCategory))) bad('holds an unknown category');
    const types = changeOf(e.typesNow as string[], e.types as string[], ADDABLE_TYPES, TYPE_REPLACEMENTS, e.group as string);
    if (typeof types === 'string') return bad(types);
    const categories = changeOf(e.categoriesNow as string[], e.categories as string[], ADDABLE_CATEGORIES, CATEGORY_REPLACEMENTS, e.group as string);
    if (typeof categories === 'string') return bad(categories);
    return { id, types, categories };
  });
}

/** Applies one change to the stored list. `skippedAtCap` counts additions left out because the list already holds `max` values besides `OTHER`. */
export function applyValueChange(stored: readonly string[], change: ValueChange, max: number | null): { values: string[]; skippedAtCap: number } {
  let values = [...stored];
  let skippedAtCap = 0;
  const append: string[] = [...change.add];
  for (const [removed, by] of Object.entries(change.replace)) {
    const at = values.indexOf(removed);
    if (at === -1) append.push(by);
    else if (values.includes(by)) values = values.filter((value) => value !== removed);
    else values[at] = by;
  }
  for (const value of append) {
    if (values.includes(value)) continue;
    if (max !== null && values.filter((v) => v !== 'OTHER').length >= max) {
      skippedAtCap += 1;
      continue;
    }
    const other = values.indexOf('OTHER');
    values.splice(other === -1 ? values.length : other, 0, value);
  }
  return { values, skippedAtCap };
}

/** The labels file holds real event data: outside the repository, or under a git-ignored `private` folder. */
export function labelsFileAllowed(file: string, repoRoot: string = REPO_ROOT): boolean {
  const relative = path.relative(repoRoot, path.resolve(file));
  const inside = relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  return !inside || relative.split(path.sep).includes('private');
}

function readLabels(env: NodeJS.ProcessEnv = process.env): TaxonomyLabel[] {
  const configured = env[LABELS_ENV_VAR];
  if (!configured || configured.trim() === '') throw new Error(`Refused: set ${LABELS_ENV_VAR} to the labels file.`);
  const file = path.resolve(configured);
  if (!labelsFileAllowed(file)) throw new Error('Refused: the labels file must be outside the repository or in a private folder.');
  if (!fs.existsSync(file)) throw new Error('Refused: the labels file does not exist.');
  return parseTaxonomyLabels(fs.readFileSync(file, 'utf8'));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

export const definition: DataScriptDefinition = {
  name: 'backfill-taxonomy-labels',
  tables: { events },
  async plan(executor, { now }) {
    const labels = readLabels();
    const ids = labels.map((label) => label.id);
    const active = new Set(await selectActiveEventIds(executor, { now }));
    const corrected = new Set(
      (await executor.select({ eventId: corrections.eventId }).from(corrections).where(and(inArray(corrections.eventId, ids), inArray(corrections.status, ['applied', 'awaiting_verification'])))).map(
        (row) => row.eventId,
      ),
    );
    const eventRows = await executor
      .select({
        id: events.id,
        eventName: events.eventName,
        types: events.types,
        categories: events.categories,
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
      .where(inArray(events.id, ids));
    const scheduleRows: Array<StoredScheduleFacts & { eventId: string }> = await executor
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
      })
      .from(schedules)
      .where(inArray(schedules.eventId, ids))
      .orderBy(asc(schedules.eventStartDate), asc(schedules.id));
    const byId = new Map(eventRows.map((row) => [row.id, row]));

    const counts: Record<string, number> = {};
    const bump = (key: string, by = 1) => {
      counts[key] = (counts[key] ?? 0) + by;
    };
    const changes: PlannedChange[] = [];
    for (const label of [...labels].sort((a, b) => a.id.localeCompare(b.id))) {
      const event = byId.get(label.id);
      if (!event || !active.has(label.id)) {
        bump('skipped: not an active event');
        continue;
      }
      if (corrected.has(label.id)) {
        bump('skipped: moderator correction');
        continue;
      }
      const prizes = jsonbOf(event.prizes);
      const promos = jsonbOf(event.promos);
      const tiers = jsonbOf(event.eventTiers);
      if (!prizes.usable || !promos.usable || !tiers.usable) {
        bump('skipped: unreadable stored value');
        continue;
      }
      const storedTypes = event.types ?? [];
      const storedCategories = event.categories ?? [];
      const types = applyValueChange(storedTypes, label.types, null);
      const categories = applyValueChange(storedCategories, label.categories, MAX_REAL_CATEGORIES);
      if (categories.skippedAtCap > 0) bump('category additions skipped at the cap', categories.skippedAtCap);
      const typesChanged = !sameList(storedTypes, types.values);
      const categoriesChanged = !sameList(storedCategories, categories.values);
      if (!typesChanged && !categoriesChanged) {
        bump('unchanged');
        continue;
      }
      for (const value of types.values.filter((v) => !storedTypes.includes(v))) bump(`added ${value}`);
      for (const value of categories.values.filter((v) => !storedCategories.includes(v))) bump(`added ${value}`);
      for (const value of [...storedTypes.filter((v) => !types.values.includes(v)), ...storedCategories.filter((v) => !categories.values.includes(v))]) bump(`removed ${value}`);

      const rows = sortStoredSchedules(scheduleRows.filter((row) => row.eventId === label.id));
      const highlight = composeHighlight(buildHighlightFacts({ ...event, types: types.values }, rows), 'card');

      const current: Record<string, unknown> = {
        eventName: event.eventName,
        types: event.types,
        categories: event.categories,
        activityType: event.activityType,
        prizes: prizes.value,
        promos: promos.value,
        inclusions: event.inclusions,
        isFree: event.isFree,
        registrationAudience: event.registrationAudience,
        eventTiers: tiers.value,
        highlight: event.highlight,
        highlightRulesVersion: event.highlightRulesVersion,
      };
      const after: Record<string, unknown> = {};
      if (typesChanged) after.types = types.values;
      if (categoriesChanged) after.categories = categories.values;
      if (highlight !== event.highlight) after.highlight = highlight;
      if (event.highlightRulesVersion !== HIGHLIGHT_RULES_VERSION) after.highlightRulesVersion = HIGHLIGHT_RULES_VERSION;
      const replaced = Object.keys(label.types.replace).length + Object.keys(label.categories.replace).length > 0;
      changes.push({
        kind: 'update',
        table: 'events',
        id: label.id,
        before: Object.fromEntries(Object.keys(after).map((key) => [key, current[key]])),
        after,
        guard: Object.fromEntries(Object.entries(current).filter(([key]) => !(key in after))),
        outcome: replaced ? 'replaced' : 'added',
      });
    }
    console.log(`labels read: ${labels.length}, events to change: ${changes.length}`);
    for (const [key, value] of Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))) console.log(`${key}: ${value}`);
    return changes;
  },
};
