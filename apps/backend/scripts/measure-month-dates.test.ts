import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { eventMatchCandidates, eventMerges, eventPosts, events, postAccountAssociations, posts, schedules, socialMediaAccountProfiles, users } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { DedupReviewRoleError } from '../src/lib/events/dedup-review-errors.js';
import { assertRoleBypassesRls, runInReadOnlyTransaction } from '../src/lib/events/dedup-review-export.js';
import { RefusalError, UsageError, isAllowedOutputDirectory } from './measure-core-name-dedup.js';
import * as M from './measure-month-dates.js';

// Story 11.36: the read-only month-date measurement. Pure tests need no database; the integration test uses the local database with
// fictional fixtures (active ones dated 2090, past ones 2020) and a fixed `now` of 2090-06-05, so no real row can change an exact count
// that the test asserts: the exact counts are taken over the fixture rows only.
assertLocalDatabase();

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const NOW = new Date('2090-06-05T00:00:00.000Z');
const MARK = 'zqmark';

function sched(start: string, over: Partial<M.MonthSchedule> = {}): M.MonthSchedule {
  return { start, end: null, precision: 'day', startTime: null, stage: 'event', location: null, latitude: null, longitude: null, ...over };
}

function row(over: Partial<M.MonthEventRow> = {}): M.MonthEventRow {
  return {
    id: 'id',
    name: 'Name',
    core: null,
    createdAt: new Date('2090-06-01T00:00:00Z'),
    sourceKind: 'other',
    active: true,
    primaryPostId: null,
    postIds: [],
    schedules: [sched('2090-06-10')],
    ...over,
  };
}

const get = (rows: M.CountRow[], key: string) => {
  const found = rows.find((r) => r.key === key)!;
  return [found.rows, found.events];
};

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Pure tests                                                                                                                      */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('source kind, name key, token buckets and the four name rules (R1 to R4 boundaries)', () => {
  assert.strictEqual(M.sourceKindOf('roundup', 'stub'), 'roundup');
  assert.strictEqual(M.sourceKindOf('roundup', 'full'), 'roundup');
  assert.strictEqual(M.sourceKindOf(null, 'stub'), 'curator');
  assert.strictEqual(M.sourceKindOf('other_reason', 'stub'), 'curator');
  assert.strictEqual(M.sourceKindOf(null, 'full'), 'other');
  assert.strictEqual(M.sourceKindOf(undefined, undefined), 'other');

  assert.strictEqual(M.nameKey({ name: 'Alpha Beta', core: null }), M.nameKey({ name: 'Alpha Beta', core: '' }));
  assert.strictEqual(M.nameKey({ name: 'Alpha Beta', core: '   ' }), M.nameKey({ name: 'Alpha Beta', core: null }));
  assert.strictEqual(M.nameKey({ name: 'x', core: 'Alpha Beta Gamma' }), M.nameKey({ name: 'Alpha Beta Gamma', core: null }));
  assert.deepStrictEqual(M.tokensOf(''), []);
  assert.deepStrictEqual(M.tokensOf('  a   b '), ['a', 'b']);
  assert.strictEqual(M.tokensOf(M.nameKey({ name: '2090', core: null })).length, 0);

  assert.deepStrictEqual([0, 1, 2, 3, 9].map(M.tokenBucket), ['0', '1', '2', '3+', '3+']);
  assert.deepStrictEqual([0, 1, 2, 3, 9].map(M.strataOf), ['0-1', '0-1', '2', '3+', '3+']);

  // [tokens, own location] -> [R1, R2, R3, R4]
  const grid: Array<[number, boolean, boolean[]]> = [
    [0, false, [false, false, false, false]],
    [0, true, [false, true, true, false]],
    [1, false, [false, false, false, false]],
    [1, true, [false, true, true, false]],
    [2, false, [true, true, false, false]],
    [2, true, [true, true, true, true]],
    [3, false, [true, true, true, false]],
    [3, true, [true, true, true, true]],
  ];
  for (const [tokens, own, expected] of grid) {
    assert.deepStrictEqual(M.RULES.map((rule) => M.passesNameRule(rule, tokens, own)), expected, `${tokens} ${own}`);
  }
  assert.deepStrictEqual(M.TIE_ORDER, ['R2', 'R1', 'R4', 'R3']);
  assert.strictEqual(M.hasOwnLocation(row({ schedules: [sched('2090-06-01', { location: '   ' }), sched('2090-06-02')] })), false);
  assert.strictEqual(M.hasOwnLocation(row({ schedules: [sched('2090-06-01', { location: '   ' }), sched('2090-06-02', { location: 'Hall' })] })), true);
  assert.strictEqual(M.isGeocoded(row({ schedules: [sched('2090-06-01', { latitude: 1 })] })), false);
  assert.strictEqual(M.isGeocoded(row({ schedules: [sched('2090-06-01', { latitude: 1, longitude: 2 })] })), true);
});

test('classifyMonthRange: 31, 30, 29 and 28 day months, one day off, multi month, a single day and a null end', () => {
  assert.strictEqual(M.classifyMonthRange('2090-01-01', '2090-01-31'), 'single');
  assert.strictEqual(M.classifyMonthRange('2090-04-01', '2090-04-30'), 'single');
  assert.strictEqual(M.classifyMonthRange('2092-02-01', '2092-02-29'), 'single'); // leap February
  assert.strictEqual(M.classifyMonthRange('2090-02-01', '2090-02-28'), 'single');
  assert.strictEqual(M.classifyMonthRange('2092-02-01', '2092-02-28'), null); // a leap February that ends one day early
  assert.strictEqual(M.classifyMonthRange('2090-04-01', '2090-04-29'), null);
  assert.strictEqual(M.classifyMonthRange('2090-04-02', '2090-04-30'), null);
  assert.strictEqual(M.classifyMonthRange('2090-04-01', '2090-05-01'), null); // one day late
  assert.strictEqual(M.classifyMonthRange('2090-04-01', '2090-05-31'), 'multi');
  assert.strictEqual(M.classifyMonthRange('2090-12-01', '2091-01-31'), 'multi'); // across a year
  assert.strictEqual(M.classifyMonthRange('2090-04-01', '2090-05-30'), null);
  assert.strictEqual(M.classifyMonthRange('2090-04-02', '2090-05-31'), null);
  assert.strictEqual(M.classifyMonthRange('2090-04-01', '2090-04-01'), null);
  assert.strictEqual(M.classifyMonthRange('2090-04-01', null), null);
});

test('D1: rows and distinct events, split by state, source, stage and start time; multi month counted apart', () => {
  const rows = [
    row({ id: 'a', sourceKind: 'roundup', active: true, schedules: [sched('2090-01-01', { end: '2090-01-31' }), sched('2090-02-01', { end: '2090-02-28', startTime: '10:00:00', stage: 'registration' })] }),
    row({ id: 'b', sourceKind: 'curator', active: false, schedules: [sched('2020-02-01', { end: '2020-02-29', stage: 'other' })] }),
    row({
      id: 'c',
      sourceKind: 'other',
      schedules: [sched('2090-04-01', { end: '2090-04-29' }), sched('2090-04-02', { end: '2090-04-30' }), sched('2090-04-01', { end: '2090-05-31' }), sched('2090-04-01'), sched('2090-04-01', { end: null })],
    }),
  ];
  const d1 = M.countWholeMonthRows(rows);
  assert.deepStrictEqual(get(d1.single, 'total'), [3, 2]);
  assert.deepStrictEqual(get(d1.single, 'state=active'), [2, 1]);
  assert.deepStrictEqual(get(d1.single, 'state=past'), [1, 1]);
  assert.deepStrictEqual([get(d1.single, 'source=roundup'), get(d1.single, 'source=curator'), get(d1.single, 'source=other')], [[2, 1], [1, 1], [0, 0]]);
  assert.deepStrictEqual([get(d1.single, 'stage=event'), get(d1.single, 'stage=registration'), get(d1.single, 'stage=other'), get(d1.single, 'stage=submission')], [[1, 1], [1, 1], [1, 1], [0, 0]]);
  assert.deepStrictEqual([get(d1.single, 'start time=with'), get(d1.single, 'start time=without')], [[1, 1], [2, 2]]);
  assert.deepStrictEqual(get(d1.multi, 'total'), [1, 1]);
  assert.deepStrictEqual(get(d1.multi, 'source=other'), [1, 1]);
  assert.deepStrictEqual(get(d1.multi, 'state=active'), [1, 1]);
  // all six stages and every key are always present, so the output shape does not depend on the data
  assert.strictEqual(d1.single.length, 3 + 3 + 6 + 2);
  assert.deepStrictEqual(M.countWholeMonthRows([]).single.map((r) => r.rows).filter((n) => n !== 0), []);
  // two rows of one event: two rows, one event
  const two = M.countWholeMonthRows([row({ id: 'z', schedules: [sched('2090-01-01', { end: '2090-01-31' }), sched('2090-02-01', { end: '2090-02-28' })] })]);
  assert.deepStrictEqual(get(two.single, 'total'), [2, 1]);
});

test('D1 and D6: a row already marked month is counted apart, not as a whole-month row stored as day', () => {
  const month = (start: string, end: string) => sched(start, { end, precision: 'month' });
  const rows = [
    row({ id: 'asDay', sourceKind: 'roundup', schedules: [sched('2090-06-01', { end: '2090-06-30' })] }),
    row({ id: 'marked', schedules: [month('2090-07-01', '2090-07-31'), month('2090-08-01', '2090-08-31')] }),
    row({ id: 'both', schedules: [sched('2090-06-01', { end: '2090-06-30' }), month('2090-09-01', '2090-09-30')] }),
    row({ id: 'markedPast', active: false, schedules: [month('2020-03-01', '2020-03-31')] }),
    ...Array.from({ length: 97 }, (_, i) => row({ id: `n${i}` })),
  ];
  const d1 = M.countWholeMonthRows(rows);
  assert.deepStrictEqual(get(d1.single, 'total'), [2, 2]);
  assert.deepStrictEqual([get(d1.marked, 'total'), get(d1.marked, 'state=active'), get(d1.marked, 'state=past')], [[4, 3], [3, 2], [1, 1]]);
  const m = M.measure(rows, new Map(), [], 0);
  assert.deepStrictEqual([m.d6.d1ActiveEvents, m.d6.sharePercent, m.d6.above], [2, 2, true]);
  assert.deepStrictEqual([m.d6WithMarked.d1ActiveEvents, m.d6WithMarked.sharePercent], [3, 3]); // 'both' counts once
  const text = M.formatMeasurement(m).join('\n');
  assert.ok(text.includes('rows already marked month (not counted above)'));
  assert.ok(text.includes('D6 with the events already marked month added: 3.0%'));
  assert.ok(text.includes('AD-63 note threshold: 1%: look-alikes only above; with marked month events above'));
  // the two verdicts differ when only marked events pass the line
  const onlyMarked = M.measure([row({ id: 'm', schedules: [month('2090-07-01', '2090-07-31')] })], new Map(), [], 0);
  assert.deepStrictEqual([onlyMarked.d6.above, onlyMarked.d6WithMarked.above], [false, true]);
});

test('D2: day of month, the filters, both bases, the excess on day 1 (positive, zero mean, negative)', () => {
  const day = (start: string, over: Partial<M.MonthSchedule> = {}) => sched(start, over);
  const rows = [
    row({
      id: 'r1',
      sourceKind: 'roundup',
      schedules: [day('2090-06-01'), day('2090-06-01', { end: '2090-06-01' }), day('2090-06-02'), day('2090-06-28'), day('2090-06-29'), day('2090-06-30'), day('2090-07-31'), day('2090-06-01', { startTime: '10:00:00' }), day('2090-06-01', { end: '2090-06-03' })],
    }),
    row({ id: 'c1', sourceKind: 'curator', active: false, schedules: [day('2020-03-01')] }),
    row({ id: 'o1', sourceKind: 'other', schedules: [day('2090-06-01')] }),
  ];
  const all = M.countFirstDayExcess(rows, false);
  const active = M.countFirstDayExcess(rows, true);
  assert.deepStrictEqual([1, 2, 28, 29, 30, 31, 3].map((d) => all.byDay[d]), [3, 1, 1, 1, 1, 1, 0]);
  assert.deepStrictEqual([1, 2, 28].map((d) => active.byDay[d]), [2, 1, 1]);
  assert.ok(Math.abs(all.mean - 2 / 27) < 1e-9 && Math.abs(all.excess - (3 - 2 / 27)) < 1e-9);
  assert.ok(Math.abs(active.excess - (2 - 2 / 27)) < 1e-9);
  const zeroMean = M.countFirstDayExcess([row({ sourceKind: 'roundup', schedules: [day('2090-06-01')] })], false);
  assert.deepStrictEqual([zeroMean.mean, zeroMean.excess], [0, 1]);
  const negative = M.countFirstDayExcess([row({ sourceKind: 'curator', schedules: Array.from({ length: 27 }, (_, i) => day(`2090-06-${String(i + 2).padStart(2, '0')}`)) })], false);
  assert.deepStrictEqual([negative.mean, negative.excess], [1, -1]);
  assert.ok(M.formatMeasurement(M.measure(rows, new Map(), [], 0)).join('\n').includes('a lower bound'));
});

test('D3: token buckets, own location, geocoded, the fallback to the raw name, and the events each rule drops', () => {
  const r = (id: string, over: Partial<M.MonthEventRow>) => row({ id, sourceKind: 'roundup', ...over });
  const rows = [
    r('t0', { name: '2090' }),
    r('t1own', { name: 'Alpha', schedules: [sched('2090-06-10', { location: 'Hall' })] }),
    r('t1blank', { name: 'Alpha', schedules: [sched('2090-06-10', { location: '   ', latitude: 1 })] }),
    r('t2geo', { name: 'Alpha Beta', schedules: [sched('2090-06-10', { latitude: 1, longitude: 2 })] }),
    r('t3own', { name: 'Alpha Beta Gamma', schedules: [sched('2090-06-10', { location: 'Hall', latitude: 1, longitude: 2 })] }),
    r('core3', { name: 'x', core: 'Alpha Beta Gamma' }),
    r('coreblank', { name: 'Alpha Beta', core: '  ' }),
    row({ id: 'cp', sourceKind: 'curator', active: false, name: 'Alpha' }),
    row({ id: 'ot', sourceKind: 'other', name: 'Alpha' }),
  ];
  const active = M.countNameQuality(rows, true);
  const all = M.countNameQuality(rows, false);
  const drop = (q: M.NameQuality, kind: string, rule: string) => q.drops.find((d) => d.kind === kind && d.rule === rule)!.n;
  const cell = (q: M.NameQuality, kind: string, tokens: string, own: boolean, geo: boolean) => q.cells.find((c) => c.kind === kind && c.tokens === tokens && c.ownLocation === own && c.geocoded === geo)!.n;
  assert.deepStrictEqual(active.events, [{ kind: 'roundup', n: 7 }, { kind: 'curator', n: 0 }]);
  assert.deepStrictEqual(all.events, [{ kind: 'roundup', n: 7 }, { kind: 'curator', n: 1 }]);
  assert.deepStrictEqual(M.RULES.map((rule) => drop(active, 'roundup', rule)), [3, 2, 4, 6]);
  assert.deepStrictEqual(M.RULES.map((rule) => drop(all, 'curator', rule)), [1, 1, 1, 1]);
  assert.deepStrictEqual(M.RULES.map((rule) => drop(active, 'curator', rule)), [0, 0, 0, 0]);
  assert.deepStrictEqual(
    [cell(active, 'roundup', '0', false, false), cell(active, 'roundup', '1', true, false), cell(active, 'roundup', '1', false, false), cell(active, 'roundup', '2', false, true), cell(active, 'roundup', '2', false, false), cell(active, 'roundup', '3+', true, true), cell(active, 'roundup', '3+', false, false)],
    [1, 1, 1, 1, 1, 1, 1]
  );
  assert.strictEqual(active.cells.length, 2 * 4 * 2 * 2);
  assert.strictEqual(active.cells.reduce((sum, c) => sum + c.n, 0), 7); // the `other` event is never counted
});

test('nameRelationOf: EQUAL, contiguous CONTAINMENT, one token, non contiguous, the year and bracket cases', () => {
  const key = (name: string) => M.nameKey({ name, core: null });
  assert.strictEqual(M.nameRelationOf(key('Harbor Fest Night'), key('harbor  fest night')), 'EQUAL');
  assert.strictEqual(M.nameRelationOf(key('Harbor Fest Night'), key('Harbor Fest Night 2090')), 'EQUAL');
  assert.strictEqual(M.nameRelationOf(key('Harbor Fest Night'), key('Harbor Fest Night Jakarta')), 'CONTAINMENT');
  assert.strictEqual(M.nameRelationOf(key('Harbor Fest Night Jakarta'), key('Harbor Fest Night')), 'CONTAINMENT');
  assert.strictEqual(M.nameRelationOf(key('Jakarta Harbor Fest'), key('Big Jakarta Harbor Fest')), 'CONTAINMENT');
  assert.strictEqual(M.nameRelationOf(key('Harbor Fest Night'), key('Harbor Big Fest Night')), null); // not contiguous
  assert.strictEqual(M.nameRelationOf(key('Harbor'), key('Harbor Fest Night')), null); // a one-token shorter name
  assert.strictEqual(M.nameRelationOf(key('Harbor'), key('Harbor')), null); // equal but one token
  assert.strictEqual(M.nameRelationOf('', ''), null);
  assert.strictEqual(M.nameRelationOf(key('Harbor Fest Night'), key('Night Fest Harbor')), null);
});

function pairFixture() {
  const proxy = row({
    id: 'p1',
    name: 'Harbor Fest Night',
    sourceKind: 'roundup',
    primaryPostId: 'post-p',
    createdAt: new Date('2090-06-01T00:00:00Z'),
    schedules: [sched('2090-06-01', { end: '2090-06-30', location: 'Harbor Hall' })],
  });
  const dated = (id: string, over: Partial<M.MonthEventRow> = {}) =>
    row({ id, name: 'Harbor Fest Night', primaryPostId: `post-${id}`, createdAt: new Date('2090-06-02T00:00:00Z'), schedules: [sched('2090-06-14')], ...over });
  const rows = [
    proxy,
    dated('d-late', { schedules: [sched('2090-06-14', { location: ' harbor HALL ' })] }), // D4, anchor by equal text
    dated('d-early', { name: 'Harbor Fest Night Jakarta', createdAt: new Date('2090-05-30T00:00:00Z') }), // D5, containment, no anchor
    dated('d-tie', { createdAt: new Date('2090-06-01T00:00:00Z') }), // same instant, smaller id -> the dated event counts as earlier: D5
    dated('z-tie', { createdAt: new Date('2090-06-01T00:00:00Z') }), // same instant, larger id: D4
    dated('d-out', { schedules: [sched('2090-07-02')] }), // outside the month
    dated('d-samepost', { primaryPostId: 'post-p' }), // the proxy's post
    dated('d-linkedpost', { postIds: ['post-p'] }), // linked to the proxy's post
    dated('d-onetoken', { name: 'Harbor' }),
    dated('d-noncontig', { name: 'Harbor Big Fest Night' }),
    dated('d-year', { name: 'Harbor Fest Night 2090' }), // normalises equal
    dated('d-wholemonth', { schedules: [sched('2090-06-01', { end: '2090-06-30' })] }), // its only schedule in the month is a whole-month row
    dated('d-dayone', { sourceKind: 'curator', schedules: [sched('2090-06-01')] }), // a curator day-1 row is not a dated schedule
    dated('d-dayone-other', { schedules: [sched('2090-06-01')] }), // an `other` source day-1 row is a dated schedule
    dated('d-geo', { schedules: [sched('2090-06-14', { latitude: -6.2, longitude: 106.8 })] }),
  ];
  proxy.schedules[0].latitude = -6.2001;
  proxy.schedules[0].longitude = 106.8001;
  return rows;
}

test('D4 and D5: proxies, the case by created_at with the id as tie-break, exclusions, name relation and place anchor', () => {
  const rows = pairFixture();
  const proxies = M.findMonthProxies(rows);
  assert.deepStrictEqual(
    proxies.map((p) => `${p.row.id}|${p.month}`),
    ['d-dayone|2090-06', 'd-wholemonth|2090-06', 'p1|2090-06']
  );
  const pairs = M.buildMonthPairs(proxies, rows).filter((p) => p.a.id === 'p1');
  const by = new Map(pairs.map((p) => [p.b.id, p]));
  assert.deepStrictEqual(
    [...by.keys()].sort(),
    ['d-dayone-other', 'd-early', 'd-geo', 'd-late', 'd-tie', 'd-year', 'z-tie'].sort()
  );
  assert.strictEqual(by.get('d-late')!.case, 'D4');
  assert.strictEqual(by.get('d-late')!.anchor, true);
  assert.strictEqual(by.get('d-late')!.relation, 'EQUAL');
  assert.strictEqual(by.get('d-early')!.case, 'D5');
  assert.strictEqual(by.get('d-early')!.relation, 'CONTAINMENT');
  assert.strictEqual(by.get('d-early')!.anchor, false);
  assert.strictEqual(by.get('d-tie')!.case, 'D5');
  assert.strictEqual(by.get('z-tie')!.case, 'D4');
  assert.strictEqual(by.get('d-year')!.relation, 'EQUAL');
  assert.strictEqual(by.get('d-geo')!.anchor, true); // coordinates within the venue radius
  assert.strictEqual(by.get('d-dayone-other')!.anchor, false); // no location text and no coordinates on the dated side
});

test('place anchor: equal text, the same place spelled two ways, coordinates, none', () => {
  const a = row({ schedules: [sched('2090-06-01', { location: 'Food Court, Level 3, Y Mall' })] });
  assert.strictEqual(M.placeAnchorOf(a, row({ schedules: [sched('2090-06-02', { location: 'food court, level 3, y mall' })] })), true);
  assert.strictEqual(M.placeAnchorOf(a, row({ schedules: [sched('2090-06-02', { location: 'Food Court, Lantai 5, Y Mall' })] })), true); // venueTextsSamePlace
  assert.strictEqual(M.placeAnchorOf(a, row({ schedules: [sched('2090-06-02', { location: 'Another Place' })] })), false);
  assert.strictEqual(M.placeAnchorOf(a, row({ schedules: [sched('2090-06-02')] })), false);
  const geoA = row({ schedules: [sched('2090-06-01', { latitude: -6.2, longitude: 106.8 })] });
  assert.strictEqual(M.placeAnchorOf(geoA, row({ schedules: [sched('2090-06-02', { latitude: -6.2005, longitude: 106.8 })] })), true);
  assert.strictEqual(M.placeAnchorOf(geoA, row({ schedules: [sched('2090-06-02', { latitude: -6.3, longitude: 106.8 })] })), false);
});

test('D4 and D5: a proxy with two months, a pair two proxy rows would produce, and the ledger counts', () => {
  const both = row({ id: 'pm', name: 'Delta Gamma Show', sourceKind: 'roundup', schedules: [sched('2090-08-01', { end: '2090-08-31' }), sched('2090-09-01', { end: '2090-09-30' }), sched('2090-08-01')], primaryPostId: 'pm-post' });
  const dated = row({ id: 'dm', name: 'Delta Gamma Show', primaryPostId: 'dm-post', createdAt: new Date('2090-06-02T00:00:00Z'), schedules: [sched('2090-08-05'), sched('2090-09-05')] });
  const proxies = M.findMonthProxies([both, dated]);
  assert.strictEqual(proxies.filter((p) => p.row.id === 'pm').length, 2); // two months; the day-1 row of August is the same proxy as its whole-month row
  const pairs = M.buildMonthPairs(proxies, [both, dated]);
  assert.strictEqual(pairs.filter((p) => p.a.id === 'pm' && p.b.id === 'dm').length, 1);
  assert.strictEqual(pairs[0].case, 'D4'); // the proxy (2090-06-01) was created before the dated event (2090-06-02)
});

test('D4 and D5: two events that are both month proxies and both have a dated day are one pair, not two (review round 1)', () => {
  const x = row({ id: 'x1', name: 'Echo Delta Show', sourceKind: 'roundup', createdAt: new Date('2090-06-01T00:00:00Z'), primaryPostId: 'xp', schedules: [sched('2090-06-01', { end: '2090-06-30' }), sched('2090-06-12')] });
  const y = row({ id: 'y1', name: 'Echo Delta Show', sourceKind: 'roundup', createdAt: new Date('2090-06-02T00:00:00Z'), primaryPostId: 'yp', schedules: [sched('2090-06-01', { end: '2090-06-30' }), sched('2090-06-15')] });
  const pairs = M.buildMonthPairs(M.findMonthProxies([x, y]), [x, y]);
  assert.strictEqual(pairs.length, 1);
  assert.deepStrictEqual([pairs[0].a.id, pairs[0].b.id, pairs[0].case], ['x1', 'y1', 'D4']); // the lower proxy id keeps the pair
});

test('D2 stage split and the D6 clamp: a negative day 1 excess counts as 0 (owner decision, review round 1)', () => {
  const rows = [
    row({ id: 'r1', sourceKind: 'roundup', schedules: [sched('2090-06-01', { stage: 'registration' }), sched('2090-07-01'), sched('2090-07-09')] }),
    row({ id: 'c1', sourceKind: 'curator', schedules: [sched('2090-08-01', { stage: 'registration' })] }),
    row({ id: 'o1', sourceKind: 'other', schedules: [sched('2090-08-01', { stage: 'submission' })] }), // not a roundup or curator row
  ];
  const d2 = M.countFirstDayExcess(rows, false);
  const byStage = Object.fromEntries(d2.day1ByStage);
  assert.deepStrictEqual([byStage.registration, byStage.event, byStage.submission], [2, 1, 0]); // only roundup and curator rows count; the 07-09 row is not day 1
  assert.ok(M.formatMeasurement(M.measure(rows, new Map(), [], 0)).join('\n').includes('day 1 rows by stage:'));
  const negative = M.countShare(100, 1, -5);
  assert.deepStrictEqual([negative.numerator, negative.sharePercent, negative.above], [1, 1, false]);
  const printed = M.formatMeasurement(M.measure([row({ id: 'only', sourceKind: 'curator', schedules: Array.from({ length: 27 }, (_, i) => sched(`2090-06-${String(i + 2).padStart(2, '0')}`)) })], new Map(), [], 0)).join('\n');
  assert.ok(printed.includes('a negative day 1 excess is counted as 0'));
});

test('TSV cells: a text a spreadsheet would run as a formula gets an apostrophe; other line breaks become spaces', () => {
  const ev = M.eventCandidates([row({ id: 'f1', sourceKind: 'roundup', name: '=SUM(A1)', schedules: [sched('2090-06-10')] }), row({ id: 'f2', sourceKind: 'roundup', name: `Plain Name`, schedules: [sched('2090-06-10')] })]);
  const files = M.buildSampleFiles(ev, [], new Map(), new Map(), { seed: 1, generated: NOW });
  const names = files.eventsLabels.split('\n').slice(1, 3).map((l) => l.split('\t')[2]).sort();
  assert.deepStrictEqual(names, ["'=SUM(A1)", 'Plain Name']);
  assert.strictEqual(M.parseCountsFile(files.counts).events.length, 2); // numbers and flags are untouched
});

test('suggestion and merge reading of the ledger, and countPairs by case, anchor, relation, suggestion and merge', () => {
  const t = (iso: string) => new Date(iso);
  assert.strictEqual(M.suggestionOf(undefined), 'none');
  assert.strictEqual(M.suggestionOf({ suggestions: [], merges: [] }), 'none');
  assert.strictEqual(M.suggestionOf({ suggestions: [{ status: 'pending', createdAt: t('2090-01-01') }, { status: 'rejected', createdAt: t('2090-02-01') }], merges: [] }), 'rejected');
  assert.strictEqual(M.suggestionOf({ suggestions: [{ status: 'weird text', createdAt: t('2090-01-01') }], merges: [] }), 'other'); // never printed
  assert.strictEqual(M.mergeOf(undefined), 'none');
  assert.strictEqual(M.mergeOf({ suggestions: [], merges: [{ undone: true }] }), 'undone');
  assert.strictEqual(M.mergeOf({ suggestions: [], merges: [{ undone: true }, { undone: false }] }), 'merged');
  assert.strictEqual(M.pairLedgerKey('b', 'a'), M.pairLedgerKey('a', 'b'));

  const pair = (a: string, b: string, c: 'D4' | 'D5', relation: M.NameRelation, anchor: boolean): M.MonthPair => ({ a: row({ id: a }), b: row({ id: b }), month: '2090-06', case: c, relation, anchor });
  const pairs = [pair('a1', 'b1', 'D4', 'EQUAL', true), pair('a2', 'b2', 'D4', 'CONTAINMENT', false), pair('a3', 'b3', 'D5', 'EQUAL', false)];
  const ledger: M.Ledger = new Map([
    [M.pairLedgerKey('b1', 'a1'), { suggestions: [{ status: 'accepted', createdAt: t('2090-01-01') }], merges: [{ undone: false }] }],
    [M.pairLedgerKey('a3', 'b3'), { suggestions: [{ status: 'pending', createdAt: t('2090-01-01') }], merges: [{ undone: true }] }],
  ]);
  const c = M.countPairs(pairs, ledger);
  assert.strictEqual(c.total, 3);
  assert.deepStrictEqual(Object.fromEntries(c.byCase), { D4: 2, D5: 1 });
  assert.deepStrictEqual(Object.fromEntries(c.byCaseAnchor), { 'D4 anchor=yes': 1, 'D4 anchor=no': 1, 'D5 anchor=yes': 0, 'D5 anchor=no': 1 });
  assert.deepStrictEqual(Object.fromEntries(c.byCaseRelation), { 'D4 EQUAL': 1, 'D4 CONTAINMENT': 1, 'D5 EQUAL': 1, 'D5 CONTAINMENT': 0 });
  assert.deepStrictEqual(Object.fromEntries(c.bySuggestion), { 'suggestion none': 1, 'suggestion pending': 1, 'suggestion accepted': 1, 'suggestion rejected': 0, 'suggestion expired': 0 });
  assert.deepStrictEqual(Object.fromEntries(c.byMerge), { 'merge merged': 1, 'merge undone': 1, 'merge none': 1 });
});

test('D6: the two terms, the share, an event counted by both terms, the 1% line (above, exactly 1%, below), zero active events', () => {
  const above = M.countShare(100, 1, 0.5);
  assert.deepStrictEqual([above.numerator, above.sharePercent, above.above], [1.5, 1.5, true]);
  const exactly = M.countShare(100, 1, 0);
  assert.deepStrictEqual([exactly.sharePercent, exactly.above], [1, false]); // exactly 1% is not above
  assert.strictEqual(M.countShare(1000, 5, 4.9).above, false);
  const none = M.countShare(0, 3, 2);
  assert.deepStrictEqual([none.sharePercent, none.above], [null, false]);
  // an event with both a whole-month row and a day-1 row is counted by both terms, printed beside the share
  const rows = [
    row({ id: 'both', sourceKind: 'roundup', schedules: [sched('2090-06-01', { end: '2090-06-30' }), sched('2090-07-01')] }),
    ...Array.from({ length: 98 }, (_, i) => row({ id: `n${i}`, sourceKind: 'other' })),
    row({ id: 'gone', active: false, sourceKind: 'other' }),
  ];
  const m = M.measure(rows, new Map(), [], 0);
  assert.strictEqual(m.activeEvents, 99);
  assert.deepStrictEqual([m.d6.d1ActiveEvents, m.d6.d2ActiveExcess], [1, 1 - 0 / 27]);
  const text = M.formatMeasurement(m).join('\n');
  assert.ok(text.includes('AD-63 note threshold: 1%: look-alikes only above') && text.includes('whole-month row stored as day 1 + day 1 excess on the active base 1.0, over 99 active events'));
  assert.ok(M.formatMeasurement(M.measure([], new Map(), [], 0)).join('\n').includes('D6 share of month-only look-alikes among active events: n/a'));
});

function candidatesOf(counts: Record<M.Stratum, number>): M.EventCandidate[] {
  const out: M.EventCandidate[] = [];
  const nameFor = { '0-1': 'Alpha', '2': 'Alpha Beta', '3+': 'Alpha Beta Gamma' };
  for (const s of M.STRATA) {
    for (let i = 0; i < counts[s]; i += 1) out.push(...M.eventCandidates([row({ id: `${s}-${String(i).padStart(3, '0')}`, sourceKind: 'roundup', name: nameFor[s] })]));
  }
  return out;
}

test('event sample: fewer than 30 gives all, 30 or more gives 30 balanced by stratum, one stratum short gives its places away, deterministic', () => {
  const ids = (sample: M.EventCandidate[]) => sample.map((c) => c.row.id);
  const stratumCounts = (sample: M.EventCandidate[]) => Object.fromEntries(M.STRATA.map((s) => [s, sample.filter((c) => c.stratum === s).length]));
  assert.strictEqual(M.drawEventSample([], 1).length, 0);
  const small = candidatesOf({ '0-1': 5, '2': 5, '3+': 5 });
  assert.deepStrictEqual(ids(M.drawEventSample(small, 3)).sort(), ids(small).sort());
  const nine = candidatesOf({ '0-1': 10, '2': 10, '3+': 9 });
  assert.strictEqual(M.drawEventSample(nine, 3).length, 29);
  const exactly30 = candidatesOf({ '0-1': 10, '2': 10, '3+': 10 });
  assert.deepStrictEqual(stratumCounts(M.drawEventSample(exactly30, 3)), { '0-1': 10, '2': 10, '3+': 10 });
  const plenty = candidatesOf({ '0-1': 40, '2': 40, '3+': 40 });
  assert.deepStrictEqual(stratumCounts(M.drawEventSample(plenty, 3)), { '0-1': 10, '2': 10, '3+': 10 });
  assert.deepStrictEqual(stratumCounts(M.drawEventSample(candidatesOf({ '0-1': 0, '2': 40, '3+': 40 }), 3)), { '0-1': 0, '2': 20, '3+': 10 }); // gives to 2 first
  assert.deepStrictEqual(stratumCounts(M.drawEventSample(candidatesOf({ '0-1': 3, '2': 40, '3+': 40 }), 3)), { '0-1': 3, '2': 17, '3+': 10 });
  assert.deepStrictEqual(stratumCounts(M.drawEventSample(candidatesOf({ '0-1': 40, '2': 40, '3+': 2 }), 3)), { '0-1': 18, '2': 10, '3+': 2 });
  assert.deepStrictEqual(stratumCounts(M.drawEventSample(candidatesOf({ '0-1': 40, '2': 1, '3+': 2 }), 3)), { '0-1': 27, '2': 1, '3+': 2 });
  assert.deepStrictEqual(ids(M.drawEventSample(plenty, 5)), ids(M.drawEventSample([...plenty].reverse(), 5))); // a pure function of the sorted candidates and the seed
  assert.notDeepStrictEqual(ids(M.drawEventSample(plenty, 5)), ids(M.drawEventSample(plenty, 6)));
  const sample = M.drawEventSample(plenty, 5);
  assert.strictEqual(new Set(ids(sample)).size, 30);
  assert.ok(ids(sample).every((id) => ids(plenty).includes(id)));
  assert.notDeepStrictEqual(ids(sample).slice(0, 10).map((id) => id.split('-')[0]), Array(10).fill('0')); // shuffled: the order carries no stratum
  // only active roundup or curator events are candidates
  const mixed = M.eventCandidates([row({ id: 'a', sourceKind: 'other' }), row({ id: 'b', sourceKind: 'curator', active: false }), row({ id: 'c', sourceKind: 'curator' }), row({ id: 'd', sourceKind: 'roundup' })]);
  assert.deepStrictEqual(mixed.map((c) => c.row.id), ['c', 'd']);
});

function pairsOf(d4: number, d5: number): M.MonthPair[] {
  const make = (c: 'D4' | 'D5', i: number): M.MonthPair => ({ a: row({ id: `${c}-a${String(i).padStart(3, '0')}` }), b: row({ id: `${c}-b${i}` }), month: '2090-06', case: c, relation: 'EQUAL', anchor: false });
  return [...Array.from({ length: d4 }, (_, i) => make('D4', i)), ...Array.from({ length: d5 }, (_, i) => make('D5', i))];
}

test('pair sample: fewer than 20 gives all, 20 or more gives 20 (10 and 10, one case gives its places to the other), a pair never twice', () => {
  const caseCounts = (s: M.MonthPair[]) => [s.filter((p) => p.case === 'D4').length, s.filter((p) => p.case === 'D5').length];
  assert.strictEqual(M.drawPairSample([], 1).length, 0);
  assert.strictEqual(M.drawPairSample(pairsOf(10, 9), 1).length, 19);
  assert.deepStrictEqual(caseCounts(M.drawPairSample(pairsOf(10, 10), 1)), [10, 10]);
  assert.deepStrictEqual(caseCounts(M.drawPairSample(pairsOf(50, 50), 1)), [10, 10]);
  assert.deepStrictEqual(caseCounts(M.drawPairSample(pairsOf(50, 4), 1)), [16, 4]);
  assert.deepStrictEqual(caseCounts(M.drawPairSample(pairsOf(3, 50), 1)), [3, 17]);
  assert.deepStrictEqual(caseCounts(M.drawPairSample(pairsOf(50, 0), 1)), [20, 0]);
  assert.deepStrictEqual(caseCounts(M.drawPairSample(pairsOf(0, 50), 1)), [0, 20]);
  const all = pairsOf(50, 50);
  const a = M.drawPairSample(all, 9);
  assert.deepStrictEqual(a.map((p) => p.a.id), M.drawPairSample([...all].reverse(), 9).map((p) => p.a.id));
  assert.notDeepStrictEqual(a.map((p) => p.a.id), M.drawPairSample(all, 10).map((p) => p.a.id));
  assert.strictEqual(new Set(a.map((p) => `${p.a.id}|${p.b.id}`)).size, 20);
});

test('sample files: columns, no stratum, case or id in the labels files, tabs and newlines become spaces, the counts file has both blocks', () => {
  const ev = M.eventCandidates([row({ id: 'e1', sourceKind: 'roundup', name: `${MARK}\tName\nTwo`, schedules: [sched('2090-06-10', { location: 'Hall', latitude: 1, longitude: 2 })] })]);
  const p: M.MonthPair = { a: row({ id: 'pa', name: `${MARK} A` }), b: row({ id: 'pb', name: `${MARK} B` }), month: '2090-06', case: 'D5', relation: 'CONTAINMENT', anchor: true };
  const ledger: M.Ledger = new Map([[M.pairLedgerKey('pa', 'pb'), { suggestions: [{ status: 'rejected', createdAt: NOW }], merges: [{ undone: true }] }]]);
  const files = M.buildSampleFiles(ev, [p], new Map([['e1', `https://example.test/p/${MARK}-1`], ['pa', 'https://example.test/p/a']]), ledger, { seed: 7, generated: NOW });
  const eventLines = files.eventsLabels.replace(/\n$/, '').split('\n');
  assert.deepStrictEqual(eventLines[0].split('\t'), ['index', 'post_url', 'event_name', 'label']);
  assert.deepStrictEqual(eventLines[1].split('\t'), ['1', `https://example.test/p/${MARK}-1`, `${MARK} Name Two`, '']);
  const pairLines = files.pairsLabels.replace(/\n$/, '').split('\n');
  assert.deepStrictEqual(pairLines[0].split('\t'), ['index', 'a_post_url', 'a_event_name', 'b_post_url', 'b_event_name', 'label']);
  assert.deepStrictEqual(pairLines[1].split('\t'), ['1', 'https://example.test/p/a', `${MARK} A`, '(no post)', `${MARK} B`, '']);
  for (const text of [files.eventsLabels, files.pairsLabels]) {
    assert.ok(!/roundup|curator|D4|D5|CONTAINMENT|EQUAL|rejected|stratum|e1\t|\bpa\b/.test(text.replace(MARK, '')), 'no stratum, case, id or ledger word');
  }
  const counts = files.counts.replace(/\n$/, '').split('\n');
  assert.strictEqual(counts[0], '# seed=7 events=1 pairs=1 generated=2090-06-05T00:00:00.000Z');
  assert.deepStrictEqual(counts.slice(1, 4), ['# events', M.EVENTS_COUNTS_HEADER.join('\t'), '1\te1\troundup\t3\tyes\tyes\t3+']);
  assert.deepStrictEqual(counts.slice(4), ['# pairs', M.PAIRS_COUNTS_HEADER.join('\t'), '1\tpa\tpb\tD5\tCONTAINMENT\tyes\trejected\tundone']);
  const parsed = M.parseCountsFile(files.counts);
  assert.deepStrictEqual([parsed.seed, parsed.events.length, parsed.pairs.length], [7, 1, 1]);
  assert.deepStrictEqual(parsed.events[0], { index: 1, sourceKind: 'roundup', tokens: 3, ownLocation: true, geocoded: true, stratum: '3+' });
  assert.deepStrictEqual(parsed.pairs[0], { index: 1, case: 'D5', relation: 'CONTAINMENT', anchor: true });
  // a header-only run (zero sampled) is valid end to end
  const empty = M.buildSampleFiles([], [], new Map(), new Map(), { seed: 0, generated: NOW });
  assert.deepStrictEqual(M.parseCountsFile(empty.counts), { seed: 0, events: [], pairs: [] });
  assert.strictEqual(M.parseEventLabels(empty.eventsLabels).size, 0);
  assert.strictEqual(M.parsePairLabels(empty.pairsLabels).size, 0);
});

test('writeSampleFiles: the directory rule, wx, cleanup of earlier files, the sha256 of each file', () => {
  const files = M.buildSampleFiles([], [], new Map(), new Map(), { seed: 1, generated: NOW });
  const sha = (text: string) => crypto.createHash('sha256').update(text).digest('hex');
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'm36-out-'));
  const insideRepo = path.join(REPO_ROOT, '_bmad-output', 'm36-test-refused');
  const privateDir = path.join(REPO_ROOT, 'private', `m36-test-${Date.now()}`);
  const dotted = path.join(REPO_ROOT, '..x');
  try {
    const shas = M.writeSampleFiles(outside, files, REPO_ROOT);
    assert.strictEqual(shas.eventsLabelsSha, sha(fs.readFileSync(path.join(outside, M.EVENTS_LABELS_FILE), 'utf8')));
    assert.strictEqual(shas.pairsLabelsSha, sha(fs.readFileSync(path.join(outside, M.PAIRS_LABELS_FILE), 'utf8')));
    assert.strictEqual(shas.countsSha, sha(fs.readFileSync(path.join(outside, M.COUNTS_FILE), 'utf8')));
    assert.throws(() => M.writeSampleFiles(outside, files, REPO_ROOT), /already exists/); // never overwritten
    fs.rmSync(path.join(outside, M.COUNTS_FILE));
    assert.throws(() => M.writeSampleFiles(outside, files, REPO_ROOT), /already exists/); // any one of the three refuses
    fs.rmSync(path.join(outside, M.EVENTS_LABELS_FILE));
    assert.throws(() => M.writeSampleFiles(outside, files, REPO_ROOT), /already exists/);

    assert.throws(() => M.writeSampleFiles(insideRepo, files, REPO_ROOT), /outside the repository or inside a folder named private/);
    assert.strictEqual(fs.existsSync(insideRepo), false); // nothing written
    assert.throws(() => M.writeSampleFiles(REPO_ROOT, files, REPO_ROOT), /outside the repository/);
    M.writeSampleFiles(privateDir, files, REPO_ROOT);
    assert.ok(fs.existsSync(path.join(privateDir, M.COUNTS_FILE)));
    assert.strictEqual(isAllowedOutputDirectory(dotted, REPO_ROOT), false); // a folder named `..x` INSIDE the repository is not "outside" it
    assert.strictEqual(isAllowedOutputDirectory(path.join(path.dirname(REPO_ROOT), '..x'), REPO_ROOT), true); // a sibling named `..x` is outside
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
    fs.rmSync(privateDir, { recursive: true, force: true });
  }

  // a failure on the last file removes the two earlier ones
  const failing = fs.mkdtempSync(path.join(os.tmpdir(), 'm36-fail-'));
  try {
    let calls = 0;
    const flaky = ((...args: Parameters<typeof fs.writeFileSync>) => {
      calls += 1;
      if (calls === 3) throw new Error('disk full');
      return fs.writeFileSync(...args);
    }) as typeof fs.writeFileSync;
    assert.throws(() => M.writeSampleFiles(failing, files, REPO_ROOT, flaky), /disk full/);
    assert.deepStrictEqual(fs.readdirSync(failing), []);
    M.writeSampleFiles(failing, files, REPO_ROOT); // a rerun is not blocked by an orphan
  } finally {
    fs.rmSync(failing, { recursive: true, force: true });
  }
});

test('decideNameRule: n below 10, the boundary at 10, UNSURE excluded, the 1 in 10 limit, the winner, every tie, no rule meets the limit', () => {
  // tokens/own pairs that each rule drops: [0,no] all; [1,own] R1,R4; [2,no] R3,R4; [2,own] none; [3,no] R4 only
  const ev = (label: M.EventLabel, tokens: number, own: boolean): M.LabelledEvent => ({ label, sourceKind: 'roundup', tokens, ownLocation: own, stratum: M.strataOf(tokens) });
  const rep = (n: number, label: M.EventLabel, tokens: number, own: boolean) => Array.from({ length: n }, () => ev(label, tokens, own));

  assert.deepStrictEqual([M.decideNameRule([]).chosen, M.decideNameRule([]).reason, M.decideNameRule([]).n], ['R2', 'few-labels', 0]); // an empty file: n = 0
  const nine = [...rep(5, 'NOT AN EVENT', 0, false), ...rep(4, 'EVENT', 2, true)];
  assert.deepStrictEqual([M.decideNameRule(nine).chosen, M.decideNameRule(nine).reason], ['R2', 'few-labels']);
  const nineWithUnsure = [...nine, ...rep(5, 'UNSURE', 0, false)];
  const d9 = M.decideNameRule(nineWithUnsure);
  assert.deepStrictEqual([d9.n, d9.unsureCount, d9.reason], [9, 5, 'few-labels']);
  const ten = [...rep(6, 'NOT AN EVENT', 0, false), ...rep(4, 'EVENT', 2, true)];
  const d10 = M.decideNameRule(ten);
  assert.deepStrictEqual([d10.n, d10.reason], [10, 'most-dropped']);
  assert.strictEqual(d10.chosen, 'R2'); // all four meet the limit and drop 6; the tie goes to R2

  // the limit: R1 drops EVENT items with 1 token + own (R2 passes them). 10 EVENT labels: 1 drop is inside, 2 outside
  const limitInside = [...rep(9, 'EVENT', 2, true), ...rep(1, 'EVENT', 1, true), ...rep(5, 'NOT AN EVENT', 0, false), ...rep(2, 'NOT AN EVENT', 1, true)];
  const inside = M.decideNameRule(limitInside);
  assert.deepStrictEqual(inside.table.find((r) => r.rule === 'R1'), { rule: 'R1', notEventDropped: 7, eventDropped: 1, meetsLimit: true });
  assert.deepStrictEqual(inside.table.find((r) => r.rule === 'R2'), { rule: 'R2', notEventDropped: 5, eventDropped: 0, meetsLimit: true });
  assert.strictEqual(inside.chosen, 'R1'); // drops the most NOT AN EVENT items and meets the limit
  const outside = M.decideNameRule([...rep(8, 'EVENT', 2, true), ...rep(2, 'EVENT', 1, true), ...rep(5, 'NOT AN EVENT', 0, false), ...rep(2, 'NOT AN EVENT', 1, true)]);
  assert.strictEqual(outside.table.find((r) => r.rule === 'R1')!.meetsLimit, false); // 2 of 10 EVENT items
  assert.strictEqual(outside.table.find((r) => r.rule === 'R4')!.meetsLimit, false);
  assert.strictEqual(outside.chosen, 'R2'); // the rule that drops more but breaks the limit loses to one that meets it
  assert.strictEqual(outside.table.find((r) => r.rule === 'R3')!.meetsLimit, true);

  // ties: R2 over R1, R1 over R4, R4 over R3. Build data where only the named pair meets the limit and drops the same count.
  const tieR1R4 = M.decideNameRule([...rep(10, 'EVENT', 2, true), ...rep(5, 'NOT AN EVENT', 0, false), ...rep(1, 'NOT AN EVENT', 1, false)]);
  assert.deepStrictEqual(tieR1R4.table.map((r) => r.notEventDropped), [6, 6, 6, 6]);
  assert.strictEqual(tieR1R4.chosen, 'R2');
  const noR2 = M.decideNameRule([...rep(10, 'EVENT', 3, false), ...rep(3, 'NOT AN EVENT', 0, true), ...rep(3, 'NOT AN EVENT', 2, false)]);
  // EVENT (3 tokens, no location) is dropped by R4 only; the table is R1 3, R2 0, R3 3, R4 6 and R4 breaks the limit
  assert.deepStrictEqual(noR2.table.map((r) => r.eventDropped), [0, 0, 0, 10]);
  assert.deepStrictEqual(noR2.table.map((r) => r.notEventDropped), [3, 0, 3, 6]);
  assert.strictEqual(noR2.chosen, 'R1'); // R1 and R3 tie on 3; the simpler one (R1) wins; R2 drops fewer; R4 breaks the limit
  const noRule = M.decideNameRule([...rep(10, 'EVENT', 0, false), ...rep(3, 'NOT AN EVENT', 0, false)]);
  assert.deepStrictEqual([noRule.chosen, noRule.reason], [null, 'no-rule-meets-limit']);
  const none = M.formatDecision(noRule, [], []).join('\n');
  assert.ok(none.includes('NO RULE MEETS THE LIMIT') && none.includes("R2 is the proposal's default, NOT chosen by the data") && !/NAME RULE:/.test(none));
  const zeroEvent = M.decideNameRule(rep(10, 'NOT AN EVENT', 0, false));
  assert.strictEqual(zeroEvent.chosen, 'R2'); // zero EVENT labels: every rule meets the limit, all drop 10, R2 wins the tie
  assert.ok(zeroEvent.table.every((r) => r.meetsLimit));

  // review round 1: no rule drops a NOT AN EVENT item: R2 by the tie order, reported as no evidence, never as a data-driven choice
  const noEvidence = M.decideNameRule(rep(10, 'EVENT', 2, true).concat(rep(2, 'NOT AN EVENT', 3, true)));
  assert.deepStrictEqual([noEvidence.chosen, noEvidence.reason], ['R2', 'no-evidence']);
  const noEvidenceText = M.formatDecision(noEvidence, [], []).join('\n');
  assert.ok(noEvidenceText.includes('no rule dropped a NOT AN EVENT item') && noEvidenceText.includes('population-weighted view: not available'));
});

test('weightedRuleView and the per-stratum lines: each stratum is scaled to its population; a stratum with no decided label is left out', () => {
  const ev = (label: M.EventLabel, tokens: number, own: boolean): M.LabelledEvent => ({ label, sourceKind: 'roundup', tokens, ownLocation: own, stratum: M.strataOf(tokens) });
  // stratum 0-1: 2 labelled (1 EVENT, 1 NOT AN EVENT), population 100; stratum 2: 2 labelled EVENT, population 100; stratum 3+: nothing labelled, population 50
  const labelled = [ev('EVENT', 1, true), ev('NOT AN EVENT', 0, false), ev('EVENT', 2, false), ev('EVENT', 2, true), ev('UNSURE', 3, false)];
  const view = M.weightedRuleView(labelled, { '0-1': 100, '2': 100, '3+': 50 });
  assert.deepStrictEqual([view.covered, view.frame], [200, 250]);
  const r1 = view.rows.find((r) => r.rule === 'R1')!; // R1 drops tokens < 2: the whole of stratum 0-1 (both items)
  // weights: stratum 0-1 100 / 2 = 50 per label, stratum 2 100 / 2 = 50 per label. dropped 2 x 50 = 100 of 200; EVENT lost 1 x 50 of (1 + 2) x 50
  assert.deepStrictEqual([r1.droppedPercent, r1.eventLostPercent], [50, 33.3]);
  const text = M.formatDecision(M.decideNameRule(labelled), labelled, [], { '0-1': 100, '2': 100, '3+': 50 }).join('\n');
  assert.ok(text.includes('rules by stratum') && text.includes('stratum 0-1') && text.includes('population-weighted view (frame 250 events, 200 in strata'));
  assert.deepStrictEqual(M.weightedRuleView([], { '0-1': 1, '2': 1, '3+': 1 }).rows.map((r) => r.droppedPercent), [null, null, null, null]);
});

test('parseCountsFile reads the optional strata; checkSampleOutput refuses early; decide refuses an unreadable file and prints the sha256 of what it read', () => {
  const withStrata = M.buildSampleFiles([], [], new Map(), new Map(), { seed: 2, generated: NOW, strata: { '0-1': 4, '2': 5, '3+': 6 } });
  assert.ok(withStrata.counts.startsWith('# seed=2 events=0 pairs=0 generated=2090-06-05T00:00:00.000Z strata=4,5,6\n'));
  assert.deepStrictEqual(M.parseCountsFile(withStrata.counts).strata, { '0-1': 4, '2': 5, '3+': 6 });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm36-chk-'));
  try {
    assert.doesNotThrow(() => M.checkSampleOutput(dir, REPO_ROOT));
    assert.throws(() => M.checkSampleOutput(path.join(REPO_ROOT, '_bmad-output', 'm36-test-refused'), REPO_ROOT), /outside the repository/);
    const file = path.join(dir, 'a-file');
    fs.writeFileSync(file, 'x');
    assert.throws(() => M.checkSampleOutput(file, REPO_ROOT), /not a directory/);
    M.writeSampleFiles(dir, withStrata, REPO_ROOT);
    assert.throws(() => M.checkSampleOutput(dir, REPO_ROOT), /already exists/);

    const counts = path.join(dir, M.COUNTS_FILE);
    const refusedRead = () => M.runDecide({ eventsLabels: path.join(dir, 'missing.tsv'), pairsLabels: path.join(dir, M.PAIRS_LABELS_FILE), countsFile: counts }, REPO_ROOT);
    assert.throws(refusedRead, (e: unknown) => e instanceof RefusalError && /could not be read/.test((e as Error).message));
    const lines = M.runDecide({ eventsLabels: path.join(dir, M.EVENTS_LABELS_FILE), pairsLabels: path.join(dir, M.PAIRS_LABELS_FILE), countsFile: counts }, REPO_ROOT);
    const sha = (name: string) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name), 'utf8')).digest('hex');
    for (const name of [M.EVENTS_LABELS_FILE, M.PAIRS_LABELS_FILE, M.COUNTS_FILE]) assert.ok(lines.includes(`${name} read, sha256: ${sha(name)}`), name);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('decideNameRule: the winner is the rule that drops the most NOT AN EVENT items among those meeting the limit', () => {
  const ev = (label: M.EventLabel, tokens: number, own: boolean): M.LabelledEvent => ({ label, sourceKind: 'curator', tokens, ownLocation: own, stratum: M.strataOf(tokens) });
  const rep = (n: number, label: M.EventLabel, tokens: number, own: boolean) => Array.from({ length: n }, () => ev(label, tokens, own));
  // NOT AN EVENT items of 2 tokens without location: dropped by R3 and R4 only. EVENT items of 3 tokens without location: dropped by R4 only.
  const d = M.decideNameRule([...rep(10, 'EVENT', 3, false), ...rep(4, 'NOT AN EVENT', 2, false), ...rep(1, 'NOT AN EVENT', 0, false)]);
  assert.deepStrictEqual(d.table.map((r) => [r.rule, r.notEventDropped, r.eventDropped, r.meetsLimit]), [['R1', 1, 0, true], ['R2', 1, 0, true], ['R3', 5, 0, true], ['R4', 5, 10, false]]);
  assert.strictEqual(d.chosen, 'R3');
  // R4 beats R3 on a tie when both meet the limit and R2 and R1 drop fewer
  const t = M.decideNameRule([...rep(10, 'EVENT', 2, true), ...rep(3, 'NOT AN EVENT', 3, false), ...rep(3, 'NOT AN EVENT', 0, false)]);
  assert.deepStrictEqual(t.table.map((r) => r.notEventDropped), [3, 3, 3, 6]);
  assert.strictEqual(t.chosen, 'R4');
  const r4r3 = M.decideNameRule([...rep(10, 'EVENT', 2, true), ...rep(4, 'NOT AN EVENT', 2, false), ...rep(1, 'NOT AN EVENT', 1, true)]);
  // R3 drops [2,no] (4); R4 drops [2,no] and [1,own] (5); R1 drops [1,own] (1); R2 drops 0
  assert.deepStrictEqual(r4r3.table.map((r) => r.notEventDropped), [1, 0, 4, 5]);
  assert.strictEqual(r4r3.chosen, 'R4');
  const text = M.formatDecision(d, [ev('EVENT', 3, false), ev('NOT AN EVENT', 0, false), ev('UNSURE', 2, true)], [{ label: 'SAME', case: 'D4', anchor: true }]).join('\n');
  assert.ok(text.includes('NAME RULE: R3') && text.includes('stratum 0-1: 0 / 1 / 0') && text.includes('source curator: 1 / 1 / 1') && text.includes('D4 place anchor=yes: SAME 1, DIFFERENT 0, UNSURE 0'));
});

test('parsers: blank, unknown, repeated or missing labels and indexes, wrong header, byte order mark, spelling variants, Windows line endings', () => {
  const header = M.EVENTS_LABELS_HEADER.join('\t');
  const line = (index: number | string, label: string) => `${index}\thttps://example.test/p/${MARK}\t${MARK} Name\t${label}`;
  const text = (...rows: string[]) => [header, ...rows].join('\n');
  assert.deepStrictEqual([...M.parseEventLabels(text(line(1, 'EVENT'), line(2, 'not an event'), line(3, 'NOT_AN_EVENT'), line(4, 'Not  An  Event'), line(5, 'not-an-event'), line(6, ' unsure ')))], [
    [1, 'EVENT'], [2, 'NOT AN EVENT'], [3, 'NOT AN EVENT'], [4, 'NOT AN EVENT'], [5, 'NOT AN EVENT'], [6, 'UNSURE'],
  ]);
  assert.strictEqual(M.parseEventLabels(`﻿${text(line(1, 'EVENT'))}`).size, 1);
  assert.strictEqual(M.parseEventLabels(text(line(1, 'EVENT'), line(2, 'EVENT')).replace(/\n/g, '\r\n') + '\r\n').size, 2);
  assert.strictEqual(M.parseEventLabels(`${text(line(1, 'EVENT'))}\n\n\n`).size, 1);
  const refused = (fn: () => unknown, pattern: RegExp) => assert.throws(fn, (error: Error) => pattern.test(error.message) && !error.message.includes('https://') && !error.message.includes(MARK));
  refused(() => M.parseEventLabels(text(line(1, ''))), /label of events row 1 is blank/);
  refused(() => M.parseEventLabels(text(line(1, 'EVENT'), line(2, 'MAYBE'))), /label of events row 2/);
  refused(() => M.parseEventLabels(text(line(1, 'EVENT'), line(1, 'EVENT'))), /index 1 appears twice/);
  refused(() => M.parseEventLabels(text(line('x', 'EVENT'))), /no valid index/);
  refused(() => M.parseEventLabels(text(line(0, 'EVENT'))), /no valid index/);
  refused(() => M.parseEventLabels(text(`1\ta\tb`)), /does not have the expected columns/);
  refused(() => M.parseEventLabels(text(`1\ta\tb\tEVENT\textra`)), /does not have the expected columns/);
  refused(() => M.parseEventLabels(['index\tpost_url\tname\tlabel', line(1, 'EVENT')].join('\n')), /header/);
  refused(() => M.parseEventLabels(''), /header/);
  refused(() => M.parsePairLabels(text(line(1, 'SAME'))), /header/);
  const pairHeader = M.PAIRS_LABELS_HEADER.join('\t');
  const pairLine = (index: number, label: string) => `${index}\tu1\tn1\tu2\tn2\t${label}`;
  assert.deepStrictEqual([...M.parsePairLabels([pairHeader, pairLine(1, 'same'), pairLine(2, 'Different'), pairLine(3, 'UNSURE')].join('\n'))], [[1, 'SAME'], [2, 'DIFFERENT'], [3, 'UNSURE']]);
  refused(() => M.parsePairLabels([pairHeader, pairLine(1, 'EVENT')].join('\n')), /label of pairs row 1/);

  const good = M.buildSampleFiles(M.eventCandidates([row({ id: 'e1', sourceKind: 'roundup' })]), [], new Map(), new Map(), { seed: 1, generated: NOW }).counts;
  assert.strictEqual(M.parseCountsFile(good).events.length, 1);
  refused(() => M.parseCountsFile(good.replace('events=1', 'events=2')), /does not match its rows/);
  refused(() => M.parseCountsFile(good.replace('# seed=1', '# seed=x')), /first line/);
  refused(() => M.parseCountsFile(good.replace('# pairs', '# pairz')), /blocks or headers/);
  refused(() => M.parseCountsFile(good.replace('source_kind', 'kind')), /blocks or headers/);
  refused(() => M.parseCountsFile(good.replace('\troundup\t', '\tmystery\t')), /events row 1 is malformed/);
  refused(() => M.parseCountsFile(good.replace('\tyes\n', '\tmaybe\n').replace('\tno\t', '\tmaybe\t')), /flag that is not yes or no|malformed/);
  const twice = good.replace(/\n# pairs/, '\n1\te1\troundup\t0\tno\tno\t0-1\n# pairs').replace('events=1', 'events=2');
  refused(() => M.parseCountsFile(twice), /index 1 appears twice/);
});

test('arguments: validated before any connection, the seed range, unknown modes and flags', () => {
  assert.deepStrictEqual(M.parseArgs(['counts']), { mode: 'counts' });
  assert.deepStrictEqual(M.parseArgs(['sample', '--seed', '0', '--out', 'x']), { mode: 'sample', seed: 0, out: 'x' });
  assert.strictEqual((M.parseArgs(['sample', '--out', 'x', '--seed', '4294967295']) as { seed: number }).seed, 4294967295);
  assert.deepStrictEqual(M.parseArgs(['decide', '--events-labels', 'a', '--pairs-labels', 'b', '--counts-file', 'c']), { mode: 'decide', eventsLabels: 'a', pairsLabels: 'b', countsFile: 'c' });
  for (const bad of [[], ['mystery'], ['counts', '--x'], ['counts', '--include-ended'], ['sample', '--out', 'x'], ['sample', '--seed', '1'], ['sample', '--seed', '-1', '--out', 'x'], ['sample', '--seed', '4294967296', '--out', 'x'], ['sample', '--seed', '1.5', '--out', 'x'], ['sample', '--seed', '1', '--seed', '2', '--out', 'x'], ['sample', '--seed', '1', '--out'], ['decide', '--events-labels', 'a'], ['toString']]) {
    assert.throws(() => M.parseArgs(bad), UsageError, bad.join(' '));
  }
});

test('runMonthDates: refusals exit 2 before any connection, the RLS refusal prints a fixed message and no counts, a database failure prints class and state only', async () => {
  let connections = 0;
  const base = (argv: string[], env: Record<string, string | undefined>, out: string[], err: string[], readOnly?: M.RunIO['readOnly']): M.RunIO => ({
    argv,
    env,
    now: () => NOW,
    log: (l) => out.push(l),
    error: (l) => err.push(l),
    repoRoot: REPO_ROOT,
    readOnly: readOnly ?? (async () => {
      connections += 1;
      throw new Error('should not connect');
    }),
  });
  const run = async (argv: string[], env: Record<string, string | undefined>, readOnly?: M.RunIO['readOnly']) => {
    const out: string[] = [];
    const err: string[] = [];
    return { code: await M.runMonthDates(base(argv, env, out, err, readOnly)), out, err };
  };
  assert.strictEqual((await run(['counts'], {})).code, 2);
  assert.strictEqual((await run(['counts'], { DATABASE_URL: '  ' })).code, 2);
  assert.strictEqual((await run(['mystery'], { DATABASE_URL: 'postgres://x' })).code, 2);
  assert.strictEqual((await run(['sample', '--out', os.tmpdir()], { DATABASE_URL: 'postgres://x' })).code, 2);
  assert.strictEqual((await run(['sample', '--seed', '-1', '--out', os.tmpdir()], { DATABASE_URL: 'postgres://x' })).code, 2);
  assert.strictEqual((await run(['sample', '--seed', '4294967296', '--out', os.tmpdir()], { DATABASE_URL: 'postgres://x' })).code, 2);
  const insideRepo = await run(['sample', '--seed', '1', '--out', path.join(REPO_ROOT, 'apps')], { DATABASE_URL: 'postgres://x' });
  assert.strictEqual(insideRepo.code, 2);
  assert.ok(insideRepo.err.join('').includes('outside the repository or inside a folder named private'));
  assert.strictEqual(connections, 0);

  // the RLS refusal: a stub executor answering `bypass: false`
  const rls = await run(['counts'], { DATABASE_URL: 'postgres://x' }, async (_url, work) => {
    const stub = { execute: async () => [{ bypass: false }] } as never;
    await assertRoleBypassesRls(stub);
    return work(stub);
  });
  assert.strictEqual(rls.code, 2);
  assert.deepStrictEqual(rls.out, []);
  assert.ok(rls.err.join('').startsWith('Refused: the database role cannot bypass row level security'));
  assert.ok(new DedupReviewRoleError('x') instanceof Error);

  // a database failure: the class and SQLSTATE only, never the driver text
  const failed = await run(['counts'], { DATABASE_URL: 'postgres://x' }, async () => {
    throw Object.assign(new Error(`relation "${MARK}" does not exist`), { code: '42P01' });
  });
  assert.strictEqual(failed.code, 1);
  assert.ok(failed.err.join('').includes('42P01') && !failed.err.join('').includes(MARK));
  assert.deepStrictEqual(failed.out, []);
});

test('decide through runMonthDates over written files; a file inside the repository is refused; a mismatch of indexes is refused naming the index only', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm36-decide-'));
  try {
    const candidates = candidatesOf({ '0-1': 4, '2': 4, '3+': 4 });
    const pair = pairsOf(2, 2)[0];
    const files = M.buildSampleFiles(candidates, [pair], new Map(), new Map(), { seed: 3, generated: NOW });
    const fill = (text: string, label: string) => text.replace(/\n$/, '').split('\n').map((l, i) => (i === 0 ? l : `${l}${label}`)).join('\n');
    const write = (name: string, text: string) => {
      fs.writeFileSync(path.join(tmp, name), text);
      return path.join(tmp, name);
    };
    const counts = write('c.tsv', files.counts);
    const strata = new Map(M.parseCountsFile(files.counts).events.map((e) => [e.index, e.stratum]));
    const eventsFilled = files.eventsLabels
      .replace(/\n$/, '')
      .split('\n')
      .map((l, i) => (i === 0 ? l : `${l}${strata.get(i) === '0-1' ? 'NOT AN EVENT' : 'EVENT'}`))
      .join('\n');
    const ev = write('e.tsv', eventsFilled);
    const pr = write('p.tsv', fill(files.pairsLabels, 'SAME'));
    const io = (argv: string[], out: string[], err: string[]): M.RunIO => ({ argv, env: {}, now: () => NOW, log: (l) => out.push(l), error: (l) => err.push(l), repoRoot: REPO_ROOT, readOnly: async () => { throw new Error('no connection'); } });
    const out: string[] = [];
    const err: string[] = [];
    assert.strictEqual(await M.runMonthDates(io(['decide', '--events-labels', ev, '--pairs-labels', pr, '--counts-file', counts], out, err)), 0, err.join('\n'));
    const text = out.join('\n');
    assert.ok(text.includes('event labels: EVENT 8, NOT AN EVENT 4, UNSURE 0; n (without UNSURE) = 12'), text);
    assert.ok(text.includes('NAME RULE: R2') && text.includes('pair labels') && !text.includes('https://'));
    // a label row missing: the index is named, no URL
    const short = write('short.tsv', eventsFilled.split('\n').slice(0, -1).join('\n'));
    const bad: string[] = [];
    assert.strictEqual(await M.runMonthDates(io(['decide', '--events-labels', short, '--pairs-labels', pr, '--counts-file', counts], [], bad)), 2);
    assert.ok(/events row 12 has no label/.test(bad.join('')));
    // an extra index
    const extra = write('extra.tsv', `${eventsFilled}\n99\tu\tn\tEVENT`);
    const bad2: string[] = [];
    assert.strictEqual(await M.runMonthDates(io(['decide', '--events-labels', extra, '--pairs-labels', pr, '--counts-file', counts], [], bad2)), 2);
    assert.ok(/index 99 is not in the counts file/.test(bad2.join('')));
    // a labels file inside the repository (outside private/) is refused before it is read
    const bad3: string[] = [];
    assert.strictEqual(await M.runMonthDates(io(['decide', '--events-labels', path.join(REPO_ROOT, 'package.json'), '--pairs-labels', pr, '--counts-file', counts], [], bad3)), 2);
    assert.ok(bad3.join('').includes('outside the repository or inside a folder named private'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('source scan: no write statement, no writer import, no top-level client import, no .env.local, the precision column is only read', () => {
  const source = fs.readFileSync(path.join(__dirname, 'measure-month-dates.ts'), 'utf8');
  const code = source
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join('\n');
  assert.ok(!/\.(insert|delete)\(|\.update\([A-Za-z]+\)\s*\.set\(/.test(code), 'no builder write');
  assert.ok(!/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+|ALTER\s+TABLE|TRUNCATE)\b/i.test(code), 'no SQL write or DDL');
  assert.ok(!/resolve-suggested-match|merge-events|resolveSuggestedMatch|mergeEvents/.test(code), 'no writer import');
  assert.ok(!/from '\.\.\/src\/db\/client/.test(code) && !/^import .*\/db\/client/m.test(code), 'no top-level database client import');
  assert.ok(!/\.env\.local|dotenv/.test(code), 'no .env.local read');
  assert.ok(code.includes('precision: schedules.datePrecision'), 'the precision column is read (owner decision 2026-12-25)');
  assert.ok(!/date_precision\s*=|datePrecision\s*:/.test(code), 'and never written');
  assert.ok(!/isNull\(events\.deletedAt\)/.test(code), 'soft delete only through activeOnly');
  assert.ok(/require\.main === module/.test(code) && /openProductionConnection/.test(code));
  for (const forbidden of ['normalizeEventNameForMatch', 'hasVenueMatch', 'venueTextsSamePlace', 'isWholeMonthRange', 'buildActiveEventCondition']) assert.ok(code.includes(forbidden), forbidden);
  assert.ok(!/similarity\(/.test(code));
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Integration on the local database                                                                                                */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('integration: the readers, every count, both samples, decide, privacy and the read-only proof', async (t) => {
  const suffix = String(Date.now());
  const created = { events: [] as string[], posts: [] as string[], accounts: [] as string[], users: [] as string[] };
  t.after(async () => {
    if (created.events.length > 0) {
      await db.delete(eventMerges).where(inArray(eventMerges.loserEventId, created.events));
      await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, created.events));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, created.events));
      await db.delete(schedules).where(inArray(schedules.eventId, created.events));
      await db.delete(events).where(inArray(events.id, created.events));
    }
    if (created.posts.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, created.posts));
      await db.delete(posts).where(inArray(posts.id, created.posts));
    }
    if (created.users.length > 0) await db.delete(users).where(inArray(users.id, created.users));
    if (created.accounts.length > 0) await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, created.accounts));
  });

  const [acc] = await db.insert(socialMediaAccountProfiles).values({ accountId: `acc-m36-${suffix}`, platform: 'instagram', username: `m36_${suffix}`, displayName: 'Fixture' }).returning({ id: socialMediaAccountProfiles.id });
  created.accounts.push(acc.id);
  async function post(key: string, groupingReason: 'roundup' | null, publishedAt = '2090-05-01T00:00:00Z'): Promise<{ id: string; url: string }> {
    const url = `https://example.test/p/${MARK}-${key}-${suffix}`;
    const [r] = await db
      .insert(posts)
      .values({ accountId: acc.id, platform: 'instagram', postUrl: url, content: 'Fixture caption', publishedAt: new Date(publishedAt), groupingReason })
      .returning({ id: posts.id });
    created.posts.push(r.id);
    await db.insert(postAccountAssociations).values({ postId: r.id, accountId: acc.id, role: 'PUBLISHER' });
    return { id: r.id, url };
  }
  const idOf = new Map<string, string>();
  async function ev(o: {
    key: string;
    name: string;
    core?: string | null;
    created?: string;
    post?: { id: string } | null;
    extraPosts?: Array<{ id: string }>;
    ordinal?: number;
    detail?: 'stub' | 'full';
    scheds: Array<{ start: string; end?: string; precision?: 'month'; time?: string; stage?: string; location?: string; lat?: number; lng?: number }>;
    deleted?: boolean;
    mergedInto?: string;
  }): Promise<string> {
    const [r] = await db
      .insert(events)
      .values({
        eventName: o.name,
        coreEventName: o.core ?? null,
        createdAt: new Date(o.created ?? '2090-06-03T00:00:00Z'),
        location: 'Fixture place',
        postId: o.post?.id ?? null,
        extractionOrdinal: o.post ? (o.ordinal ?? 0) : null,
        detailLevel: o.detail ?? 'full',
        deletedAt: o.deleted ? new Date('2090-06-01T00:00:00Z') : null,
        mergedIntoEventId: o.mergedInto ?? null,
      })
      .returning({ id: events.id });
    created.events.push(r.id);
    idOf.set(o.key, r.id);
    for (const p of [...(o.post ? [o.post] : []), ...(o.extraPosts ?? [])]) await db.insert(eventPosts).values({ eventId: r.id, postId: p.id, extractionOrdinal: o.ordinal ?? 0 });
    for (const [i, s] of o.scheds.entries()) {
      await db.insert(schedules).values({
        eventId: r.id,
        eventStartDate: s.start,
        eventEndDate: s.end ?? null,
        datePrecision: s.precision ?? 'day',
        eventStartTime: s.time ?? null,
        stage: (s.stage ?? 'event') as 'event',
        location: s.location ?? null,
        latitude: s.lat ?? null,
        longitude: s.lng ?? null,
        isMainSchedule: i === 0,
      });
    }
    return r.id;
  }

  const pRound = await post('round', 'roundup');
  const pRound2 = await post('round2', 'roundup');
  const pCur = await post('cur', null);
  const pFull = await post('full', null, '2090-05-02T00:00:00Z');
  const pLinked = await post('linked', null, '2090-04-01T00:00:00Z');
  const pLinked2 = await post('linked2', null, '2090-03-01T00:00:00Z');

  await ev({ key: 'proxyRound', name: `${MARK} Harbor Fest Night`, post: pRound, detail: 'stub', created: '2090-06-01T00:00:00Z', scheds: [{ start: '2090-06-01', end: '2090-06-30', location: 'Harbor Hall' }, { start: '2090-07-01' }] });
  await ev({ key: 'datedLate', name: `${MARK} Harbor Fest Night`, post: pFull, created: '2090-06-02T00:00:00Z', scheds: [{ start: '2090-06-14', location: 'harbor hall' }] });
  await ev({ key: 'datedEarly', name: `${MARK} Harbor Fest Night Jakarta`, extraPosts: [pLinked2, pLinked], created: '2090-05-30T00:00:00Z', scheds: [{ start: '2090-06-20' }] });
  await ev({ key: 'sharedPost', name: `${MARK} Harbor Fest Night`, post: pRound, ordinal: 1, created: '2090-06-02T00:00:00Z', scheds: [{ start: '2090-06-15' }] });
  await ev({ key: 'cur', name: `${MARK} Solo`, post: pCur, detail: 'stub', scheds: [{ start: '2090-06-01', end: '2090-06-01' }, { start: '2090-06-28' }] });
  await ev({ key: 'pastCur', name: `${MARK} Old Roundup Item`, post: pRound2, detail: 'stub', created: '2020-02-02T00:00:00Z', scheds: [{ start: '2020-03-01', end: '2020-03-31', time: '10:00:00', stage: 'registration' }] });
  await ev({ key: 'multi', name: `${MARK} Long Season`, detail: 'full', scheds: [{ start: '2090-08-01', end: '2090-09-30' }] });
  await ev({ key: 'deleted', name: `${MARK} Harbor Fest Night`, deleted: true, scheds: [{ start: '2090-06-16' }, { start: '2090-06-01', end: '2090-06-30' }] });
  const mergedInto = idOf.get('datedLate')!;
  await ev({ key: 'merged', name: `${MARK} Harbor Fest Night`, mergedInto, scheds: [{ start: '2090-06-17' }, { start: '2090-06-01', end: '2090-06-30' }] });
  await ev({ key: 'markedMonth', name: `${MARK} Marked Calendar Item`, scheds: [{ start: '2090-10-01', end: '2090-10-31', precision: 'month' }] });
  await ev({ key: 'noSchedule', name: `${MARK} No Schedule`, scheds: [] });

  const [user] = await db.insert(users).values({ email: `m36-${suffix}@example.test`, name: 'Fixture', role: 'moderator' }).returning({ id: users.id });
  created.users.push(user.id);
  await db.insert(eventMatchCandidates).values({ eventId: idOf.get('datedLate')!, candidateEventId: idOf.get('proxyRound')!, postId: pFull.id, score: 0.4, status: 'rejected', createdAt: new Date('2090-06-03T00:00:00Z') });
  await db.insert(eventMatchCandidates).values({ eventId: idOf.get('proxyRound')!, candidateEventId: idOf.get('datedEarly')!, postId: pRound.id, score: 0.4, status: 'pending', createdAt: new Date('2090-06-03T00:00:00Z') });
  await db.insert(eventMerges).values({ winnerEventId: idOf.get('datedEarly')!, loserEventId: idOf.get('proxyRound')!, performedByModeratorId: user.id, loserPriorSlug: `m36-a-${suffix}`, undoneAt: new Date('2090-06-04T00:00:00Z') });

  const ours = new Set(idOf.values());
  const readOurs = async (): Promise<M.MonthEventRow[]> => (await runInReadOnlyTransaction(db, (executor) => M.readLiveEvents(executor, NOW))).filter((r) => ours.has(r.id));

  await t.test('readLiveEvents: live set, source kind, active flag, schedules, post links', async () => {
    const rows = await readOurs();
    const byKey = (key: string) => rows.find((r) => r.id === idOf.get(key))!;
    assert.strictEqual(rows.length, 9); // the deleted and the merged event are not read; the one with no schedule is live
    assert.ok(!rows.some((r) => r.id === idOf.get('deleted') || r.id === idOf.get('merged')));
    assert.strictEqual(byKey('proxyRound').sourceKind, 'roundup');
    assert.strictEqual(byKey('cur').sourceKind, 'curator');
    assert.strictEqual(byKey('datedLate').sourceKind, 'other');
    assert.strictEqual(byKey('pastCur').sourceKind, 'roundup');
    assert.strictEqual(byKey('multi').sourceKind, 'other');
    assert.deepStrictEqual(['proxyRound', 'datedLate', 'cur', 'pastCur', 'noSchedule'].map((k) => byKey(k).active), [true, true, true, false, false]);
    assert.deepStrictEqual(byKey('proxyRound').schedules.map((s) => [s.start, s.end]).sort(), [['2090-06-01', '2090-06-30'], ['2090-07-01', null]]);
    assert.deepStrictEqual([byKey('pastCur').schedules[0].startTime, byKey('pastCur').schedules[0].stage], ['10:00:00', 'registration']);
    assert.deepStrictEqual(byKey('datedEarly').postIds.sort(), [pLinked.id, pLinked2.id].sort());
    assert.strictEqual(byKey('proxyRound').primaryPostId, pRound.id);
    assert.strictEqual(byKey('datedLate').schedules[0].location, 'harbor hall');
    assert.deepStrictEqual([byKey('markedMonth').schedules[0].precision, byKey('datedLate').schedules[0].precision], ['month', 'day']);
  });

  await t.test('the counts over the fixture rows (D1 to D6, D4 and D5, the ledger) and the whole run', async () => {
    const rows = await readOurs();
    const d1 = M.countWholeMonthRows(rows);
    assert.deepStrictEqual(get(d1.single, 'total'), [2, 2]); // proxyRound June, pastCur March
    assert.deepStrictEqual([get(d1.single, 'state=active'), get(d1.single, 'state=past'), get(d1.single, 'start time=with')], [[1, 1], [1, 1], [1, 1]]);
    assert.deepStrictEqual(get(d1.multi, 'total'), [1, 1]);
    assert.deepStrictEqual(get(d1.marked, 'total'), [1, 1]); // markedMonth October, not in the single-month table
    const d2 = M.countFirstDayExcess(rows, false);
    assert.deepStrictEqual([d2.byDay[1], d2.byDay[28]], [2, 1]); // proxyRound 07-01, cur 06-01 (end = start); the whole-month row is not a day row
    const proxies = M.findMonthProxies(rows);
    const pairs = M.buildMonthPairs(proxies, rows);
    const from = pairs.filter((p) => p.a.id === idOf.get('proxyRound') && p.month === '2090-06');
    assert.deepStrictEqual(from.map((p) => [p.b.id === idOf.get('datedLate') ? 'late' : p.b.id === idOf.get('datedEarly') ? 'early' : 'other', p.case, p.relation, p.anchor]).sort(), [
      ['early', 'D5', 'CONTAINMENT', false],
      ['late', 'D4', 'EQUAL', true],
    ]);
    assert.ok(!from.some((p) => p.b.id === idOf.get('sharedPost'))); // the same roundup post: excluded by the shared-post test through event_posts
    const ledger = await runInReadOnlyTransaction(db, (executor) => M.readLedger(executor, pairs));
    const late = ledger.get(M.pairLedgerKey(idOf.get('proxyRound')!, idOf.get('datedLate')!))!; // a suggestion written in the other direction
    assert.strictEqual(M.suggestionOf(late), 'rejected');
    const early = ledger.get(M.pairLedgerKey(idOf.get('proxyRound')!, idOf.get('datedEarly')!))!;
    assert.deepStrictEqual([M.suggestionOf(early), M.mergeOf(early)], ['pending', 'undone']);
    const urls = await runInReadOnlyTransaction(db, (executor) => M.readPostUrls(executor, rows));
    assert.strictEqual(urls.get(idOf.get('proxyRound')!), pRound.url);
    assert.strictEqual(urls.get(idOf.get('datedEarly')!), pLinked2.url); // the oldest linked post by published_at
    assert.strictEqual(urls.get(idOf.get('noSchedule')!), '(no post)');
    // the printed measurement equals the pure formatting of the rows read: the reader changes no number
    const out: string[] = [];
    const err: string[] = [];
    const io = (argv: string[]): M.RunIO => ({
      argv,
      env: { DATABASE_URL: process.env.DATABASE_URL },
      now: () => NOW,
      log: (l) => out.push(l),
      error: (l) => err.push(l),
      repoRoot: REPO_ROOT,
      readOnly: (_url, work) =>
        runInReadOnlyTransaction(db, async (executor) => {
          await assertRoleBypassesRls(executor);
          return work(executor);
        }),
    });
    assert.strictEqual(await M.runMonthDates(io(['counts'])), 0, err.join('\n'));
    const printed = out.join('\n');
    assert.ok(printed.includes('D1 whole-month rows') && printed.includes('AD-63 note threshold'));
    assert.ok(!printed.includes(MARK) && !printed.includes('https://') && !printed.includes(suffix) && !printed.includes(idOf.get('proxyRound')!));
    for (const id of ours) assert.ok(!printed.includes(id));
  });

  await t.test('sample and decide through runMonthDates: counts only on stdout, names and URLs only in the files, wx, the hashes, the decision', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm36-run-'));
    try {
      const out: string[] = [];
      const err: string[] = [];
      const io = (argv: string[]): M.RunIO => ({
        argv,
        env: { DATABASE_URL: process.env.DATABASE_URL },
        now: () => NOW,
        log: (l) => out.push(l),
        error: (l) => err.push(l),
        repoRoot: REPO_ROOT,
        readOnly: (_url, work) =>
          runInReadOnlyTransaction(db, async (executor) => {
            await assertRoleBypassesRls(executor);
            return work(executor);
          }),
      });
      assert.strictEqual(await M.runMonthDates(io(['sample', '--seed', '7', '--out', tmp])), 0, err.join('\n'));
      const printed = out.join('\n');
      assert.ok(!printed.includes(MARK) && !printed.includes('https://') && !printed.includes(suffix));
      const read = (name: string) => fs.readFileSync(path.join(tmp, name), 'utf8');
      const sha = (text: string) => crypto.createHash('sha256').update(text).digest('hex');
      for (const name of [M.EVENTS_LABELS_FILE, M.PAIRS_LABELS_FILE, M.COUNTS_FILE]) assert.ok(printed.includes(sha(read(name))), name);
      assert.ok(printed.includes('seed: 7'));
      const eventsText = read(M.EVENTS_LABELS_FILE);
      const pairsText = read(M.PAIRS_LABELS_FILE);
      const countsText = read(M.COUNTS_FILE);
      // AC 2: only the seed, the sample sizes and the hashes are printed before labelling; no candidate total (review round 1)
      assert.ok(/sampled events: \d+; sampled pairs: \d+/.test(printed) && !/candidates/.test(printed));
      assert.ok(!countsText.includes('https://') && !countsText.includes(MARK));
      assert.ok(/ strata=\d+,\d+,\d+\n/.test(countsText));

      // what the files hold is asserted over the fixture rows only: the real run draws from every local active roundup or curator event,
      // so whether a fixture is sampled there depends on the local data (review round 1)
      const fixtureRows = await readOurs();
      const fixturePairs = M.buildMonthPairs(M.findMonthProxies(fixtureRows), fixtureRows);
      const fixtureLedger = await runInReadOnlyTransaction(db, (executor) => M.readLedger(executor, fixturePairs));
      const fixtureUrls = await runInReadOnlyTransaction(db, (executor) => M.readPostUrls(executor, fixtureRows));
      const fixtureFiles = M.buildSampleFiles(M.drawEventSample(M.eventCandidates(fixtureRows), 7), M.drawPairSample(fixturePairs, 7), fixtureUrls, fixtureLedger, { seed: 7, generated: NOW });
      assert.ok(fixtureFiles.eventsLabels.includes(pRound.url) && fixtureFiles.eventsLabels.includes(`${MARK} Solo`));
      assert.ok(fixtureFiles.pairsLabels.includes(pRound.url) && fixtureFiles.pairsLabels.includes(pFull.url) && fixtureFiles.pairsLabels.includes(pLinked2.url));
      assert.ok(fixtureFiles.counts.includes(idOf.get('proxyRound')!) && fixtureFiles.counts.includes('rejected') && fixtureFiles.counts.includes('undone'));

      const again: string[] = [];
      out.length = 0;
      err.length = 0;
      assert.strictEqual(await M.runMonthDates(io(['sample', '--seed', '7', '--out', tmp])), 2);
      again.push(...err);
      assert.ok(again.join('').includes('already exists'));

      // decide over the written files: label every row, then read the decision
      const fill = (text: string, label: (i: number) => string) =>
        text
          .replace(/\n$/, '')
          .split('\n')
          .map((l, i) => (i === 0 ? l : `${l}${label(i)}`))
          .join('\n');
      fs.writeFileSync(path.join(tmp, 'e.tsv'), fill(eventsText, (i) => (i % 2 === 0 ? 'EVENT' : 'NOT AN EVENT')));
      fs.writeFileSync(path.join(tmp, 'p.tsv'), fill(pairsText, (i) => (i % 2 === 0 ? 'SAME' : 'UNSURE')));
      out.length = 0;
      err.length = 0;
      assert.strictEqual(await M.runMonthDates(io(['decide', '--events-labels', path.join(tmp, 'e.tsv'), '--pairs-labels', path.join(tmp, 'p.tsv'), '--counts-file', path.join(tmp, M.COUNTS_FILE)])), 0, err.join('\n'));
      assert.ok(out.join('\n').includes('pair labels') && !out.join('\n').includes('https://') && !out.join('\n').includes(MARK));
      assert.ok(out.join('\n').includes(`${M.COUNTS_FILE} read, sha256: ${sha(countsText)}`)); // decide prints the hash of the counts file it read
      out.length = 0;
      err.length = 0;
      assert.strictEqual(await M.runMonthDates(io(['decide', '--events-labels', path.join(tmp, 'nope.tsv'), '--pairs-labels', path.join(tmp, 'p.tsv'), '--counts-file', path.join(tmp, M.COUNTS_FILE)])), 2);
      assert.ok(err.join('').includes('could not be read'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  await t.test('a write inside the read-only transaction fails', async () => {
    // 25006 = read_only_sql_transaction: the proof must fail for that reason, not for any other
    await assert.rejects(
      runInReadOnlyTransaction(db, async (executor) => {
        await executor.update(schedules).set({ location: 'x' }).where(eq(schedules.eventId, idOf.get('proxyRound')!));
      }),
      (error: unknown) => /read-only transaction/i.test(String((error as Error)?.message ?? error)) || JSON.stringify(error, Object.getOwnPropertyNames(error as object)).includes('25006')
    );
  });
});
