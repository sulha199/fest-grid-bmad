import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventCategory, EventType } from '@festgrid/shared-types';
import type { Coordinates, ScoutFilterParts } from '@festgrid/shared-types';
import { isGroupCondition } from '../query/queryDsl.js';
import type { QueryCondition } from '../query/queryDsl.js';
import { buildKeywordCondition, buildLocationCondition } from '../events/buildEventsQueryCondition.js';
import {
  buildScoutCondition,
  findScoutFilterProblem,
  SCOUT_CONDITION_FIELDS,
} from './build-scout-condition.js';
import type { ScoutPlaces } from './build-scout-condition.js';

const NOW = new Date('2026-12-25T07:00:00Z'); // Friday 14:00 in Asia/Jakarta
const TZ = 'Asia/Jakarta';
const HOME: Coordinates = { latitude: -6.2, longitude: 106.8 };
const DEVICE: Coordinates = { latitude: -6.3, longitude: 106.9 };
const places = (over: Partial<ScoutPlaces> = {}): ScoutPlaces => ({
  devicePosition: DEVICE,
  savedLocations: new Map([['loc-home', HOME]]),
  ...over,
});
const empty: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };
const filter = (over: Partial<ScoutFilterParts>): ScoutFilterParts => ({ ...empty, ...over });
const build = (filters: ScoutFilterParts[], p: ScoutPlaces = places()) => buildScoutCondition({ filters, places: p, now: NOW, timezone: TZ });
// A loose view of a condition tree, so a test can walk it without casting at every step.
interface Tree { field?: string; operator: string; conditions: Tree[] }
const tree = (condition: unknown): Tree => condition as Tree;

// Copy of the example of scout-shared-contracts.md 6.3.
const WORKED_EXAMPLE = {
  operator: 'and',
  conditions: [
    {
      operator: 'or',
      conditions: [
        {
          operator: 'and',
          conditions: [
            { field: 'types', operator: 'in', value: ['PERFORMANCE'] },
            { field: 'categories', operator: 'in', value: ['MUSIC'] },
            {
              operator: 'and',
              conditions: [
                { field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2026-12-26', to: '2026-12-27' } },
                { field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now: '2026-12-25T14:00:00', today: '2026-12-25' } },
              ],
            },
            { field: 'scheduleCoordinates', operator: 'withinRadius', value: { latitude: -6.2, longitude: 106.8, radiusKm: 10 } },
          ],
        },
        {
          operator: 'and',
          conditions: [
            { field: 'types', operator: 'in', value: ['EXHIBITION', 'WORKSHOP'] },
            { field: 'categories', operator: 'in', value: ['ARTS_AND_CULTURE'] },
          ],
        },
      ],
    },
    { field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now: '2026-12-25T14:00:00', today: '2026-12-25' } },
  ],
};

const filterOne = filter({
  types: [EventType.PERFORMANCE],
  categories: [EventCategory.MUSIC],
  time: 'THIS_WEEKEND',
  location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 10_000 },
});
const filterTwo = filter({ types: [EventType.EXHIBITION, EventType.WORKSHOP], categories: [EventCategory.ARTS_AND_CULTURE] });

// Test-local copy of the `collectExactDates` closure inside `Query.events` (apps/backend/src/schema/resolvers.ts):
// descend `and` groups only, collect an `overlaps` on `scheduleDateRange` with `from === to`.
function collectExactDates(condition: QueryCondition, found: string[] = []): string[] {
  if (isGroupCondition(condition)) {
    if (condition.operator === 'and') condition.conditions.forEach((child) => collectExactDates(child, found));
    return found;
  }
  if (condition.field === 'scheduleDateRange' && condition.operator === 'overlaps' && condition.value.from === condition.value.to) {
    found.push(condition.value.from);
  }
  return found;
}

function collectFields(condition: QueryCondition, found = new Set<string>()): Set<string> {
  if (isGroupCondition(condition)) condition.conditions.forEach((child) => collectFields(child, found));
  else found.add(condition.field);
  return found;
}

describe('buildScoutCondition (AC 1)', () => {
  it('builds the worked example of contracts 6.3 exactly', () => {
    assert.deepEqual(build([filterOne, filterTwo]), WORKED_EXAMPLE);
  });

  it('keeps the or group for one filter, and a single TODAY filter does not look like a calendar date', () => {
    const condition = build([filter({ time: 'TODAY' })]);
    const first = tree(condition).conditions[0];
    assert.equal(first.operator, 'or');
    assert.equal(first.conditions.length, 1);
    assert.equal(first.conditions[0].operator, 'and');
    // The `or` hides the exact date from the walker, so `Query.events` keeps its list order.
    assert.deepEqual(collectExactDates(condition as QueryCondition), []);
    // Without the `or` the same window WOULD be found (the walker is not blind).
    assert.deepEqual(collectExactDates({ operator: 'and', conditions: [{ field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2026-12-25', to: '2026-12-25' } }] }), ['2026-12-25']);
    assert.deepEqual(collectExactDates({ field: 'types', operator: 'in', value: [] }), []);
  });

  it('orders a group types, categories, keyword, time, location', () => {
    const condition = build([filter({
      types: [EventType.WORKSHOP], categories: [EventCategory.MUSIC], keyword: '#jazz', time: 'TODAY',
      location: { kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: HOME, radiusMeters: 2000 },
    })]);
    const group = tree(condition).conditions[0].conditions[0].conditions;
    assert.deepEqual(group.map((c) => c.field ?? c.operator), ['types', 'categories', 'hashtags', 'and', 'scheduleCoordinates']);
  });

  it('compiles a hashtag keyword and a plain keyword through buildKeywordCondition', () => {
    const group = (keyword: string) =>
      tree(build([filter({ keyword })])).conditions[0].conditions[0].conditions;
    assert.deepEqual(group('#Jazz'), [{ field: 'hashtags', operator: 'in', value: ['jazz'] }]);
    assert.deepEqual(group(' 100% '), [buildKeywordCondition('100%')]);
    assert.deepEqual(group('batik'), [{
      operator: 'or',
      conditions: [
        { field: 'eventName', operator: 'contains', value: 'batik' },
        { field: 'performers', operator: 'contains', value: 'batik' },
        { field: 'location', operator: 'contains', value: 'batik' },
      ],
    }]);
  });

  it('returns null for no filter and for none usable', () => {
    assert.equal(build([]), null);
    assert.equal(build([filter({ keyword: '#' }), empty]), null);
  });

  it('sends the saved location as coordinates, equal to a picked place at the same point; radiusKm is metres / 1000', () => {
    const viaSaved = build([filter({ location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 1500 } })]);
    const viaPicked = build([filter({ location: { kind: 'PICKED_PLACE', label: 'x', coordinates: HOME, radiusMeters: 1500 } })]);
    assert.deepEqual(viaSaved, viaPicked);
    const leaf = buildLocationCondition({ coordinates: { lat: HOME.latitude, lng: HOME.longitude }, radiusMeters: 1500 });
    assert.deepEqual(leaf, { field: 'scheduleCoordinates', operator: 'withinRadius', value: { latitude: -6.2, longitude: 106.8, radiusKm: 1.5 } });
    assert.ok(JSON.stringify(viaSaved).includes('"radiusKm":1.5'));
    assert.ok(!JSON.stringify(viaSaved).includes('loc-home'));
  });

  it('reads the device position from places', () => {
    const condition = build([filter({ location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } })]);
    assert.ok(JSON.stringify(condition).includes('"latitude":-6.3,"longitude":106.9,"radiusKm":5'));
  });

  it('uses the zone for every day and for notEnded', () => {
    const condition = buildScoutCondition({ filters: [filter({ time: 'THIS_MONTH' })], places: places(), now: new Date('2026-12-31T17:00:00Z'), timezone: TZ });
    assert.deepEqual(tree(condition).conditions[1], { field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now: '2027-01-01T00:00:00', today: '2027-01-01' } });
  });
});

describe('findScoutFilterProblem and leaving a filter out (AC 2)', () => {
  it('is null for a usable filter', () => {
    assert.equal(findScoutFilterProblem(filterOne, places()), null);
    assert.equal(findScoutFilterProblem(filterTwo, places({ devicePosition: null })), null);
  });

  it('DEVICE_POSITION_MISSING for a device filter without a position', () => {
    const f = filter({ types: [EventType.WORKSHOP], location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } });
    assert.equal(findScoutFilterProblem(f, places({ devicePosition: null })), 'DEVICE_POSITION_MISSING');
    assert.equal(findScoutFilterProblem(f, places()), null);
  });

  it('SAVED_LOCATION_MISSING for a null, blank, unknown or soft-deleted (not in the map) id', () => {
    for (const locationPreferenceId of [null, '', '  ', 'loc-deleted', undefined as unknown as string]) {
      const f = filter({ types: [EventType.WORKSHOP], location: { kind: 'SAVED_LOCATION', locationPreferenceId, radiusMeters: 5000 } });
      assert.equal(findScoutFilterProblem(f, places()), 'SAVED_LOCATION_MISSING', String(locationPreferenceId));
    }
  });

  it('NOTHING_TO_MATCH for an empty filter, a broken keyword, an unknown time and any validation issue', () => {
    assert.equal(findScoutFilterProblem(empty, places()), 'NOTHING_TO_MATCH');
    assert.equal(findScoutFilterProblem(filter({ keyword: '#' }), places()), 'NOTHING_TO_MATCH');
    assert.equal(findScoutFilterProblem(filter({ keyword: '%' }), places()), 'NOTHING_TO_MATCH');
    assert.equal(findScoutFilterProblem(filter({ types: [EventType.WORKSHOP], time: 'NEXT_YEAR' as never }), places()), 'NOTHING_TO_MATCH');
    assert.equal(findScoutFilterProblem(filter({ types: [EventType.WORKSHOP], time: 'UPCOMING' as never }), places()), 'NOTHING_TO_MATCH');
    assert.equal(findScoutFilterProblem(filter({ location: { kind: 'CURRENT_POSITION', radiusMeters: 5 } }), places()), 'NOTHING_TO_MATCH');
    assert.equal(findScoutFilterProblem(filter({ location: { kind: 'PICKED_PLACE', label: '', coordinates: HOME, radiusMeters: 5000 } }), places()), 'NOTHING_TO_MATCH');
  });

  it('NOTHING_TO_MATCH for a location a runtime value made unreadable', () => {
    const noCoordinates = filter({ types: [EventType.WORKSHOP], location: { kind: 'PICKED_PLACE', label: 'x', radiusMeters: 5000 } as never });
    assert.equal(findScoutFilterProblem(noCoordinates, places()), 'NOTHING_TO_MATCH');
    const unknownKind = filter({ types: [EventType.WORKSHOP], location: { kind: 'ANYWHERE', coordinates: HOME, radiusMeters: 5000 } as never });
    assert.equal(findScoutFilterProblem(unknownKind, places()), 'NOTHING_TO_MATCH');
  });

  it('checks the location problems before NOTHING_TO_MATCH', () => {
    const f = filter({ keyword: '#', location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } });
    assert.equal(findScoutFilterProblem(f, places({ devicePosition: null })), 'DEVICE_POSITION_MISSING');
    assert.equal(findScoutFilterProblem(f, places()), 'NOTHING_TO_MATCH');
  });

  it('leaves a broken filter out whole among usable ones, never widening it', () => {
    const broken = filter({ types: [EventType.FESTIVAL], keyword: '#' }); // valid type, broken keyword
    const condition = build([broken, filterTwo]);
    assert.deepEqual(condition, build([filterTwo]));
    assert.ok(!JSON.stringify(condition).includes('FESTIVAL')); // the valid part did not survive alone
    assert.ok(!JSON.stringify(condition).includes('hashtags'));
    // The only filter with a valid type and a broken keyword gives null, not a type-only list.
    assert.equal(build([broken]), null);
  });

  it('leaves a filter on a soft-deleted saved location out, and null when it was the only one', () => {
    const gone = filter({ types: [EventType.WORKSHOP], location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-deleted', radiusMeters: 5000 } });
    assert.deepEqual(build([gone, filterTwo]), build([filterTwo]));
    assert.equal(build([gone]), null);
  });

  it('does not treat a device position that is still being captured as a problem for other filters', () => {
    assert.deepEqual(build([filterOne, filterTwo], places({ devicePosition: null })), WORKED_EXAMPLE);
  });
});

describe('SCOUT_CONDITION_FIELDS (AC 9)', () => {
  const full = filter({
    types: [EventType.WORKSHOP], categories: [EventCategory.MUSIC], keyword: '#jazz', time: 'THIS_WEEKEND',
    location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 5000 },
  });

  it('lists the nine fields of contracts 6.3', () => {
    assert.deepEqual([...SCOUT_CONDITION_FIELDS].sort(), [
      'categories', 'eventName', 'hashtags', 'location', 'performers', 'scheduleCoordinates', 'scheduleDateRange', 'scheduleEndedBoundary', 'types',
    ]);
  });

  it('equals the fields found by walking a condition that uses every part and both keyword forms (both directions)', () => {
    const found = new Set<string>();
    for (const keyword of ['#jazz', 'batik']) {
      collectFields(build([{ ...full, keyword }]) as QueryCondition, found);
    }
    for (const field of found) assert.ok((SCOUT_CONDITION_FIELDS as readonly string[]).includes(field), `unlisted field ${field}`);
    for (const field of SCOUT_CONDITION_FIELDS) assert.ok(found.has(field), `field never produced: ${field}`);
  });
});
