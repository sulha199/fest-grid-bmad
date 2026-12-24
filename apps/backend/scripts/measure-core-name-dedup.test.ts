import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { eq, inArray, and } from 'drizzle-orm';
import {
  eventMatchCandidates,
  eventMerges,
  eventPosts,
  events,
  postAccountAssociations,
  posts,
  schedules,
  socialMediaAccountProfiles,
  users,
} from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { buildEventAccountMatchCondition } from '../src/lib/events/event-account-match.js';
import { DedupReviewRoleError } from '../src/lib/events/dedup-review-errors.js';
import { assertRoleBypassesRls, runInReadOnlyTransaction } from '../src/lib/events/dedup-review-export.js';
import * as M from './measure-core-name-dedup.js';

// Story 11.32: the read-only core-name measurement. Pure tests need no database; the integration test uses the local database with fictional
// fixtures dated 2090 and a fixed `now` of 2090-06-05, so no real row can enter a count that the test asserts exactly.
assertLocalDatabase();

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const NOW = new Date('2090-06-05T00:00:00.000Z');
const MARK = 'zqmark';

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Helpers                                                                                                                         */
/* ------------------------------------------------------------------------------------------------------------------------------ */

function sched(start: string, over: Partial<M.MeasureSchedule> = {}): M.MeasureSchedule {
  return { eventStartDate: start, eventEndDate: null, stage: 'event', location: null, latitude: null, longitude: null, ...over };
}

function row(over: Partial<M.MeasureEventRow> = {}): M.MeasureEventRow {
  return {
    id: 'id',
    name: 'Name',
    core: null,
    activityType: null,
    createdAt: new Date('2090-06-01T00:00:00Z'),
    links: null,
    primaryPostId: null,
    postIds: [],
    accountIds: [],
    schedules: [sched('2090-06-10')],
    ...over,
  };
}

function fakePair(id: string, type: 'REGISTRATION' | 'ANNOUNCEMENT'): M.MeasuredPair {
  return {
    a: row({ id: `a-${id}`, activityType: type }),
    m: row({ id: `m-${id}` }),
    cls: 'EXACT',
    aType: type,
    account: 'SAME_ACCOUNT',
    post: 'DIFFERENT_POSTS',
    gap: '0-2',
    position: 'OVERLAP',
    place: 'VENUE_MATCH',
    redundant: 'NO',
  };
}

function lab(label: M.Label, position = 'OVERLAP', place = 'VENUE_MATCH', redundant = 'NO'): M.LabelledPair {
  return { index: 0, label, position, place, redundant };
}

function many(count: number, label: M.Label, position = 'OVERLAP', place = 'VENUE_MATCH', redundant = 'NO'): M.LabelledPair[] {
  return Array.from({ length: count }, () => lab(label, position, place, redundant));
}

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Pure tests                                                                                                                      */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('classifyActivityValue prints only the eight closed values and plain variants (AC 8)', () => {
  assert.strictEqual(M.classifyActivityValue(null), 'null');
  assert.strictEqual(M.classifyActivityValue(''), 'blank');
  assert.strictEqual(M.classifyActivityValue('   '), 'blank');
  for (const value of ['NONE', 'RACE_PACK_COLLECTION', 'REGISTRATION', 'TECHNICAL_MEETING', 'AWARDING', 'ANNOUNCEMENT', 'SIDE_ACTIVITY', 'OTHER']) {
    assert.strictEqual(M.classifyActivityValue(value), value);
  }
  assert.strictEqual(M.classifyActivityValue('registration'), 'variant of REGISTRATION: registration');
  assert.strictEqual(M.classifyActivityValue(' ANNOUNCEMENT '), 'variant of ANNOUNCEMENT: (spelling not printed)');
  assert.strictEqual(M.classifyActivityValue('MYSTERY'), 'other (not printed)');
  assert.strictEqual(M.classifyActivityValue('a secret, with $ymbols'), 'other (not printed)');
});

test('measureCoreContent: E1, E2, tokens, fill rate on two bases, the gate and the 80% line', () => {
  const active = [
    row({ id: '1', name: 'Fun Run 2090', core: 'Fun Run' }), // E2 only (the year is dropped)
    row({ id: '2', name: 'Alpha Cup', core: ' alpha  cup ' }), // E1 (and so E2)
    row({ id: '3', name: 'Other Name', core: 'Solo' }), // one token
    row({ id: '4', core: null }),
    row({ id: '5', core: '   ' }),
    row({ id: '6', name: 'x', core: 'Totally Different' }),
  ];
  const m = M.measureCoreContent(active, [], NOW);
  assert.deepStrictEqual([m.active, m.blankCore, m.nonBlankCore, m.e1, m.e2, m.coresUnderTwoTokens], [6, 2, 4, 1, 2, 1]);
  assert.strictEqual(m.e2SharePercent, 50);
  assert.strictEqual(m.e2LowBenefit, false);

  const high = M.measureCoreContent([row({ name: 'A B', core: 'a b' }), row({ name: 'C D', core: 'c d' }), row({ name: 'E F', core: 'e f' }), row({ name: 'G H', core: 'g h' }), row({ name: 'I J', core: 'x y' })], [], NOW);
  assert.strictEqual(high.e2LowBenefit, false); // exactly 80% is not above 80%
  const higher = M.measureCoreContent([row({ name: 'A B', core: 'a b' })], [], NOW);
  assert.strictEqual(higher.e2LowBenefit, true);
  assert.ok(M.formatCoreContent(higher).join('\n').includes('expected benefit on old events is low'));

  assert.strictEqual(M.gateOf({ total: 1000, blank: 101 }), 'FAIL'); // 89.9% filled
  assert.strictEqual(M.gateOf({ total: 10, blank: 1 }), 'PASS'); // exactly 90%
  assert.strictEqual(M.gateOf({ total: 0, blank: 0 }), 'NO DATA');

  const created = (iso: string, core: string | null) => ({ createdAt: new Date(iso), core });
  const live = [created('2090-06-04T00:00:00Z', 'x y'), created('2090-06-04T00:00:00Z', null), created('2090-05-01T00:00:00Z', null)];
  const m2 = M.measureCoreContent([], live, NOW);
  assert.deepStrictEqual(m2.recentLive, { total: 2, blank: 1 });
  assert.deepStrictEqual(m2.sinceLive, { total: 3, blank: 2 });
  assert.strictEqual(m2.gate, 'FAIL');
  assert.strictEqual(M.measureCoreContent([], [created('2090-05-01T00:00:00Z', null)], NOW).gate, 'NO DATA');
});

test('measureCoreContent: the activity distribution counts every spelling and never prints an unknown value', () => {
  const types: Array<string | null> = [null, '', 'REGISTRATION', 'registration', ' ANNOUNCEMENT ', 'MYSTERY', 'a secret, with $ymbols', 'NONE'];
  const m = M.measureCoreContent(types.map((activityType, i) => row({ id: String(i), activityType })), [], NOW);
  const text = M.formatCoreContent(m).join('\n');
  assert.ok(!text.includes('MYSTERY') && !text.includes('secret'));
  assert.deepStrictEqual(Object.fromEntries(m.activityActive), {
    NONE: 1,
    REGISTRATION: 1,
    blank: 1,
    null: 1,
    'other (not printed)': 2,
    'variant of ANNOUNCEMENT: (spelling not printed)': 1,
    'variant of REGISTRATION: registration': 1,
  });
});

test('relationship columns: gap buckets, date position, place, redundancy, account and post', () => {
  for (const [days, bucket] of [[0, '0-2'], [2, '0-2'], [3, '3-14'], [14, '3-14'], [15, '15-90'], [90, '15-90'], [91, 'over-90']] as const) {
    assert.strictEqual(M.gapBucketOf(days), bucket);
  }
  const span = (start: string, end?: string) => [sched(start, { eventEndDate: end ?? null })];
  assert.strictEqual(M.positionOf(span('2090-06-01', '2090-06-03'), span('2090-06-06', '2090-06-10')), 'BEFORE');
  assert.strictEqual(M.positionOf(span('2090-06-01', '2090-06-04'), span('2090-06-06', '2090-06-10')), 'OVERLAP'); // exactly 2 days
  assert.strictEqual(M.positionOf(span('2090-06-13'), span('2090-06-06', '2090-06-10')), 'AFTER');
  assert.strictEqual(M.positionOf(span('2090-06-12'), span('2090-06-06', '2090-06-10')), 'OVERLAP'); // exactly 2 days
  assert.strictEqual(M.positionOf(span('2090-06-07'), span('2090-06-06', '2090-06-10')), 'OVERLAP');
  assert.strictEqual(M.positionOf([sched('2090-06-01'), sched('2090-06-20', { eventEndDate: '2090-06-22' })], span('2090-06-06')), 'OVERLAP'); // multi-schedule span

  const at = (location: string | null, latitude: number | null = null, longitude: number | null = null) => [sched('2090-06-10', { location, latitude, longitude })];
  assert.strictEqual(M.placeOf(at('Harbor Hall'), at(' harbor hall ')), 'VENUE_MATCH');
  assert.strictEqual(M.placeOf(at(null, -6.2, 106.8), at(null, -6.2005, 106.8)), 'VENUE_MATCH'); // about 55 m
  assert.strictEqual(M.placeOf(at('Harbor Hall'), at('Other Park')), 'DIFFERENT');
  assert.strictEqual(M.placeOf(at(null, -6.2, 106.8), at(null, -7.2, 106.8)), 'DIFFERENT');
  assert.strictEqual(M.placeOf(at('Harbor Hall'), at(null)), 'UNKNOWN');
  assert.strictEqual(M.placeOf([], at('Harbor Hall')), 'UNKNOWN');

  const a = [sched('2090-06-10', { eventEndDate: '2090-06-11' })];
  const stage = (stageName: string, start: string, end?: string) => [sched(start, { stage: stageName, eventEndDate: end ?? null })];
  assert.strictEqual(M.redundantOf('REGISTRATION', a, stage('registration', '2090-06-10')), 'YES');
  assert.strictEqual(M.redundantOf('ANNOUNCEMENT', a, stage('announcement', '2090-06-10')), 'YES');
  assert.strictEqual(M.redundantOf('REGISTRATION', a, stage('announcement', '2090-06-10')), 'NO');
  assert.strictEqual(M.redundantOf('REGISTRATION', a, stage('registration', '2090-06-08')), 'YES'); // exactly 2 days before
  assert.strictEqual(M.redundantOf('REGISTRATION', a, stage('registration', '2090-06-07')), 'NO');
  assert.strictEqual(M.redundantOf('REGISTRATION', a, stage('registration', '2090-06-13')), 'YES');
  assert.strictEqual(M.redundantOf('REGISTRATION', a, stage('registration', '2090-06-14')), 'NO');
  assert.strictEqual(M.redundantOf('AWARDING', a, stage('registration', '2090-06-10')), 'NO');

  const link = (url: string) => JSON.stringify([{ url }]); // the jsonb string trap (BUG-063)
  const base = { accountIds: ['x'], links: link('https://example.test/r?a=1') };
  assert.strictEqual(M.accountRelationOf(row({ ...base }), row({ accountIds: ['x'], links: null })), 'SAME_ACCOUNT');
  assert.strictEqual(M.accountRelationOf(row({ ...base }), row({ accountIds: ['y'], links: [{ url: 'HTTPS://example.test/r/' }] })), 'SHARED_LINK');
  assert.strictEqual(M.accountRelationOf(row({ ...base }), row({ accountIds: ['x'], links: link('https://example.test/r') })), 'BOTH');
  assert.strictEqual(M.accountRelationOf(row({ ...base }), row({ accountIds: ['y'], links: null })), 'NEITHER');
  assert.strictEqual(M.accountRelationOf(row({ accountIds: [] }), row({ accountIds: [] })), 'NEITHER');
  assert.strictEqual(M.postRelationOf(row({ postIds: ['p1', 'p2'] }), row({ postIds: ['p2'] })), 'SAME_POST');
  assert.strictEqual(M.postRelationOf(row({ postIds: ['p1'] }), row({ postIds: ['p2'] })), 'DIFFERENT_POSTS');
});

test('buildPairs: EXACT needs two tokens, NEAR is above 0.5, the window is 120 days, and the counts follow', () => {
  const a = row({ id: 'a1', name: 'Harbor Run 2090', core: 'Harbor Run', activityType: 'REGISTRATION', schedules: [sched('2090-06-10')], accountIds: ['x'], postIds: ['p1'] });
  const mExact = row({ id: 'm1', name: 'Harbor Run (Main)', core: null, schedules: [sched('2090-06-20')], accountIds: ['x'], postIds: ['p2'] }); // key from the raw name: core vs raw mix
  const mFar = row({ id: 'm2', name: 'Harbor Run', schedules: [sched('2090-10-08')] }); // 120 days: inside
  const mTooFar = row({ id: 'm3', name: 'Harbor Run', schedules: [sched('2090-10-09')] }); // 121 days: outside
  const mNear = row({ id: 'm4', name: 'Harbor Cup Gamma', schedules: [sched('2090-06-10')] });
  const sims = new Map([['m4', 0.51]]);
  const pairs = M.buildPairs([a], [mExact, mFar, mTooFar, mNear], (_x, m) => sims.get(m.id) ?? 0);
  assert.deepStrictEqual(pairs.map((p) => `${p.m.id}:${p.cls}`), ['m1:EXACT', 'm2:EXACT', 'm4:NEAR']);
  assert.strictEqual(M.buildPairs([a], [mNear], () => 0.5).length, 0);

  const solo = row({ id: 'a2', name: 'Solo', activityType: 'ANNOUNCEMENT' });
  const soloMain = row({ id: 'm5', name: 'Solo' });
  assert.deepStrictEqual(M.buildPairs([solo], [soloMain], () => 1).map((p) => p.cls), ['NEAR']); // one token: never EXACT

  const counts = M.countPairs(pairs);
  assert.strictEqual(counts.eligible, 1); // m1: same account, different posts
  assert.strictEqual(counts.samePostExact, 0);
  assert.strictEqual(counts.eligibleAEventsWithMany, 0);
  const awarding = row({ id: 'a3', name: 'Harbor Run', activityType: 'awarding ' });
  const other = M.countPairs(M.buildPairs([awarding], [mExact], () => 0));
  assert.deepStrictEqual(other.otherTypes, [['AWARDING EXACT', 1]]);
  const unknownType = row({ id: 'a4', name: 'Harbor Run', activityType: 'MYSTERY' });
  assert.strictEqual(M.buildPairs([unknownType], [mExact], () => 1).length, 0);
});

test('drawSample: all when fewer than 20, otherwise 20 balanced by type, deterministic by seed', () => {
  const make = (reg: number, ann: number) => [
    ...Array.from({ length: reg }, (_, i) => fakePair(`r${i}`, 'REGISTRATION')),
    ...Array.from({ length: ann }, (_, i) => fakePair(`n${i}`, 'ANNOUNCEMENT')),
  ];
  for (const total of [0, 4, 5, 10, 19]) assert.strictEqual(M.drawSample(make(total, 0), 1).length, total);
  const typeCount = (sample: M.MeasuredPair[], type: string) => sample.filter((p) => p.aType === type).length;
  const twenty = M.drawSample(make(20, 0), 1);
  assert.strictEqual(twenty.length, 20);
  const forty = M.drawSample(make(20, 20), 1);
  assert.deepStrictEqual([forty.length, typeCount(forty, 'REGISTRATION'), typeCount(forty, 'ANNOUNCEMENT')], [20, 10, 10]);
  const skewed = M.drawSample(make(30, 3), 1);
  assert.deepStrictEqual([skewed.length, typeCount(skewed, 'REGISTRATION'), typeCount(skewed, 'ANNOUNCEMENT')], [20, 17, 3]);
  const skewedOther = M.drawSample(make(3, 30), 1);
  assert.deepStrictEqual([skewedOther.length, typeCount(skewedOther, 'REGISTRATION'), typeCount(skewedOther, 'ANNOUNCEMENT')], [20, 3, 17]);
  const mixed = M.drawSample(make(12, 8), 1);
  assert.deepStrictEqual([mixed.length, typeCount(mixed, 'REGISTRATION'), typeCount(mixed, 'ANNOUNCEMENT')], [20, 12, 8]);

  const input = make(25, 25);
  const ids = (sample: M.MeasuredPair[]) => sample.map((p) => p.a.id);
  assert.deepStrictEqual(ids(M.drawSample(input, 7)), ids(M.drawSample([...input].reverse(), 7))); // the input order does not matter
  assert.notDeepStrictEqual(ids(M.drawSample(input, 7)), ids(M.drawSample(input, 8)));
  const all = new Set(input.map((p) => p.a.id));
  assert.ok(M.drawSample(input, 7).every((p) => all.has(p.a.id)));
  assert.strictEqual(new Set(ids(M.drawSample(input, 7))).size, 20);
});

test('decideD2Route: every branch, boundary and the order of the rule', () => {
  const route = (labelled: M.LabelledPair[], eligible = 50) => M.decideD2Route(labelled, eligible).route;
  assert.strictEqual(route(many(10, 'SAME'), 4), 'NOT MATERIAL');
  assert.strictEqual(route(many(10, 'SAME'), 5), 'MERGE');
  assert.strictEqual(route(many(10, 'UNRELATED'), 4), 'NOT MATERIAL'); // wins over everything
  assert.strictEqual(route([], 4), 'NOT MATERIAL');
  assert.strictEqual(route([], 10), 'NO ROUTE');
  assert.strictEqual(route(many(5, 'UNSURE'), 10), 'NO ROUTE');
  // the floor of 5 decidable labels (owner, 2026-12-24): n = 4 no route, n = 5 routes; NOT MATERIAL still wins first
  assert.strictEqual(route([...many(1, 'SAME'), ...many(4, 'UNSURE')], 10), 'NO ROUTE');
  assert.strictEqual(route(many(4, 'SAME'), 10), 'NO ROUTE');
  assert.strictEqual(route([...many(4, 'UNRELATED'), ...many(6, 'UNSURE')], 10), 'NO ROUTE'); // not LEAVE SEPARATE below the floor
  assert.strictEqual(route(many(5, 'SAME'), 10), 'MERGE');
  assert.strictEqual(route(many(4, 'SAME'), 4), 'NOT MATERIAL');
  assert.ok(M.formatRoute(M.decideD2Route(many(4, 'SAME'), 10), 10).join('\n').includes('floor 5'));
  assert.ok(!M.formatRoute(M.decideD2Route(many(4, 'SAME'), 10), 10).join('\n').includes('ROUTE: MERGE'));
  // LEAVE SEPARATE at exactly 30%, not at 29%
  assert.strictEqual(route([...many(3, 'UNRELATED'), ...many(7, 'SAME')]), 'LEAVE SEPARATE');
  assert.strictEqual(route([...many(29, 'UNRELATED'), ...many(71, 'SAME')]), 'NO SEPARATING COLUMN'); // not LEAVE SEPARATE at 29%
  assert.strictEqual(route([...many(3, 'UNRELATED'), ...many(5, 'ACTIVITY'), ...many(2, 'SAME')]), 'LEAVE SEPARATE'); // also LINK: the order decides
  // MERGE at exactly 80% with no UNRELATED, not with one UNRELATED, not at 79%
  assert.strictEqual(route([...many(8, 'SAME'), ...many(2, 'ACTIVITY')]), 'MERGE');
  assert.strictEqual(route([...many(79, 'SAME'), ...many(21, 'ACTIVITY')]), 'NO SEPARATING COLUMN'); // not MERGE at 79%
  assert.strictEqual(route([...many(89, 'SAME'), ...many(1, 'UNRELATED'), ...many(10, 'ACTIVITY')]), 'NO SEPARATING COLUMN'); // one UNRELATED blocks MERGE
  // UNSURE does not count in n
  assert.strictEqual(route([...many(8, 'SAME'), ...many(2, 'UNSURE')]), 'MERGE');
  assert.strictEqual(M.decideD2Route([...many(8, 'SAME'), ...many(2, 'UNSURE')], 50).n, 8);
  // LINK at exactly 50% ACTIVITY
  assert.strictEqual(route([...many(5, 'ACTIVITY'), ...many(5, 'SAME')]), 'LINK');
  assert.strictEqual(route([...many(49, 'ACTIVITY'), ...many(51, 'SAME')]), 'NO SEPARATING COLUMN'); // not LINK at 49%

  // BOTH: the first column with a qualifying class (at least 5 labels, SAME at least 80%, no UNRELATED) is the split
  const byPosition = M.decideD2Route([...many(6, 'SAME', 'BEFORE'), ...many(6, 'SAME', 'OVERLAP'), ...many(8, 'ACTIVITY', 'OVERLAP')], 50);
  assert.strictEqual(byPosition.route, 'BOTH');
  assert.strictEqual(byPosition.splitColumn, 'a_position');
  assert.deepStrictEqual(byPosition.table.filter((r) => r.column === 'a_position').map((r) => [r.value, r.route]), [['BEFORE', 'MERGE'], ['OVERLAP', 'LINK']]);
  const byPlace = M.decideD2Route([...many(5, 'SAME', 'OVERLAP', 'VENUE_MATCH'), ...many(7, 'SAME', 'OVERLAP', 'DIFFERENT'), ...many(8, 'ACTIVITY', 'OVERLAP', 'DIFFERENT')], 50);
  assert.strictEqual(byPlace.splitColumn, 'place'); // a class of exactly 5 is enough
  const byRedundant = M.decideD2Route([...many(5, 'SAME', 'OVERLAP', 'VENUE_MATCH', 'YES'), ...many(7, 'SAME'), ...many(8, 'ACTIVITY')], 50);
  assert.strictEqual(byRedundant.splitColumn, 'redundant');
  const tooSmall = M.decideD2Route([...many(4, 'SAME', 'BEFORE'), ...many(8, 'SAME', 'OVERLAP'), ...many(8, 'ACTIVITY', 'OVERLAP')], 50);
  assert.strictEqual(tooSmall.route, 'NO SEPARATING COLUMN'); // a class of 4 is too small
  const withUnrelated = M.decideD2Route([...many(5, 'SAME', 'BEFORE'), ...many(1, 'UNRELATED', 'BEFORE'), ...many(6, 'SAME', 'OVERLAP'), ...many(8, 'ACTIVITY', 'OVERLAP')], 50);
  assert.strictEqual(withUnrelated.route, 'NO SEPARATING COLUMN'); // a class with one UNRELATED is rejected
  const text = M.formatRoute(tooSmall, 50).join('\n');
  assert.ok(text.includes('No column separates'));
  assert.ok(M.formatRoute(M.decideD2Route([], 10), 10).join('\n').includes('NO ROUTE: no decidable labels'));
});

test('the printed document changes are the Section 7 table, verbatim', () => {
  const proposal = fs.readFileSync(path.join(REPO_ROOT, '_bmad-output', 'planning-artifacts', 'sprint-change-proposal-2026-12-23-dedup-core-name-clue.md'), 'utf8');
  for (const [name, cells] of Object.entries(M.ROUTE_DOCUMENT_CHANGES)) {
    for (const [column, text] of Object.entries(cells)) {
      assert.ok(proposal.includes(text), `${name} ${column} is not in the proposal`);
    }
  }
  const merge = M.formatRoute(M.decideD2Route(many(10, 'SAME'), 50), 50).join('\n');
  assert.ok(merge.includes(M.ROUTE_DOCUMENT_CHANGES.MERGE.ad30) && merge.includes(M.ROUTE_DOCUMENT_CHANGES.MERGE.followUp));
});

test('--include-ended is a TEST switch: argument rules, header marker, and no route (owner, 2026-12-24)', () => {
  assert.deepStrictEqual(M.parseArgs(['counts', '--include-ended']), { mode: 'counts', includeEnded: true });
  assert.deepStrictEqual(M.parseArgs(['counts']), { mode: 'counts', includeEnded: false });
  assert.deepStrictEqual(M.parseArgs(['sample', '--seed', '7', '--include-ended', '--out', 'x']), { mode: 'sample', seed: 7, out: 'x', includeEnded: true });
  assert.throws(() => M.parseArgs(['route', '--labels', 'a', '--scores', 'b', '--include-ended']), /only for counts and sample/);
  assert.throws(() => M.parseArgs(['counts', '--include-ended', '--include-ended']), /repeated/);
  const pair = fakePair('1', 'REGISTRATION');
  const normal = M.buildSampleFiles([pair], { url: new Map(), matcher: new Map() }, { seed: 1, eligible: 1, generated: NOW });
  const test = M.buildSampleFiles([pair], { url: new Map(), matcher: new Map() }, { seed: 1, eligible: 1, generated: NOW, includeEnded: true });
  assert.ok(!normal.scores.split('\n')[0].includes('scope='));
  assert.ok(test.scores.split('\n')[0].endsWith(' scope=ended-included'));
  assert.strictEqual(M.parseScoresFile(normal.scores).includeEnded, false);
  assert.strictEqual(M.parseScoresFile(test.scores).includeEnded, true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'core-name-test-'));
  try {
    const labels = path.join(dir, 'l.tsv');
    const scores = path.join(dir, 's.tsv');
    fs.writeFileSync(labels, test.labels.replace(/\n$/, '').split('\n').map((l, i) => (i === 0 ? l : `${l}SAME`)).join('\n'));
    fs.writeFileSync(scores, test.scores);
    const out = M.runRoute({ labels, scores }, '/nonexistent-repo-root').join('\n');
    assert.ok(out.includes('TEST RUN') && out.includes('NO ROUTE') && !/^ROUTE:/m.test(out));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the sample files, their parsers and the directory rule (AC 2, AC 3)', () => {
  const pair = fakePair('1', 'REGISTRATION');
  pair.a.name = `${MARK}\tName\nWith\rBreaks`;
  const sample = [pair, fakePair('2', 'ANNOUNCEMENT')];
  const info = { url: new Map([['a-1', `https://example.test/p/${MARK}-1`]]), matcher: new Map([[M.candidateKey(pair.a, pair.m), 'rejected']]) };
  const files = M.buildSampleFiles(sample, info, { seed: 42, eligible: 2, generated: NOW });
  const labelLines = files.labels.replace(/\n$/, '').split('\n');
  assert.deepStrictEqual(labelLines[0].split('\t'), ['index', 'a_post_url', 'a_event_name', 'm_post_url', 'm_event_name', 'label']);
  assert.strictEqual(labelLines.length, 3);
  assert.ok(labelLines.every((line) => line.split('\t').length === 6));
  assert.ok(labelLines[1].includes(`${MARK} Name With Breaks`) && labelLines[1].includes('(no post)'));
  for (const token of ['EXACT', 'NEAR', 'SAME_ACCOUNT', 'REGISTRATION', 'ANNOUNCEMENT', '2090', 'a-1', 'rejected']) assert.ok(!files.labels.includes(token), token);
  const scoreLines = files.scores.replace(/\n$/, '').split('\n');
  assert.strictEqual(scoreLines[0], '# seed=42 eligible=2 sampled=2 generated=2090-06-05T00:00:00.000Z');
  assert.deepStrictEqual(scoreLines[1].split('\t'), [...M.SCORES_HEADER]);
  assert.ok(scoreLines[2].endsWith('\trejected') && scoreLines[3].endsWith('\tnone'));
  assert.ok(!files.scores.includes('https://'));

  const scores = M.parseScoresFile(files.scores);
  assert.deepStrictEqual([scores.seed, scores.eligible, scores.sampled, scores.rows.length], [42, 2, 2, 2]);
  const filled = (labels: string[]) => files.labels.replace(/\n$/, '').split('\n').map((line, i) => (i === 0 ? line : `${line}${labels[i - 1]}`)).join('\r\n');
  const parsed = M.parseLabelsFile(filled(['same', 'UNSURE']));
  assert.deepStrictEqual([...parsed.entries()], [[1, 'SAME'], [2, 'UNSURE']]);
  assert.strictEqual(M.joinLabels(parsed, scores).length, 2);

  assert.throws(() => M.parseLabelsFile(filled(['', 'SAME'])), /row 1 is blank/);
  assert.throws(() => M.parseLabelsFile(filled(['SAME', 'MAYBE'])), (error: Error) => /row 2/.test(error.message) && !error.message.includes('https://'));
  assert.throws(() => M.parseLabelsFile(`${filled(['SAME', 'SAME'])}\r\n2\ta\tb\tc\td\tSAME`), /appears twice/);
  assert.throws(() => M.parseLabelsFile(filled(['SAME', 'SAME']).replace('a_post_url', 'url')), /header/);
  assert.throws(() => M.joinLabels(new Map([[1, 'SAME']]), scores), /no label/);
  assert.throws(() => M.joinLabels(new Map([[1, 'SAME'], [2, 'SAME'], [3, 'SAME']]), scores), /not in the scores file/);
  assert.throws(() => M.parseScoresFile(files.scores.replace('sampled=2', 'sampled=3')), /row count/);
  assert.throws(() => M.parseScoresFile(files.scores.replace('# seed', '# sed')), /first line/);
  // review patches (2026-12-24): header consistency, byte order mark, negative seed
  assert.throws(() => M.parseScoresFile(files.scores.replace('eligible=2 sampled=2', 'eligible=1 sampled=2')), /inconsistent/);
  assert.throws(() => M.parseScoresFile(files.scores.replace('eligible=2 sampled=2', 'eligible=30 sampled=2')), /inconsistent/);
  assert.strictEqual(M.parseScoresFile(`\uFEFF${files.scores}`).sampled, 2);
  assert.strictEqual(M.parseLabelsFile(`\uFEFF${filled(['SAME', 'ACTIVITY'])}`).get(2), 'ACTIVITY');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm32-files-'));
  try {
    assert.ok(M.isAllowedOutputDirectory(tmp, REPO_ROOT));
    assert.ok(M.isAllowedOutputDirectory(path.join(REPO_ROOT, 'private', 'x', 'y'), REPO_ROOT));
    assert.ok(!M.isAllowedOutputDirectory(path.join(REPO_ROOT, 'apps', 'backend', 'scripts', 'zz-m32'), REPO_ROOT));
    assert.ok(!M.isAllowedOutputDirectory(REPO_ROOT, REPO_ROOT));
    assert.ok(!M.isAllowedOutputDirectory(path.join(REPO_ROOT, 'docs', 'private-ish'), REPO_ROOT));
    assert.ok(!M.isAllowedOutputDirectory(path.join(REPO_ROOT, '..x', 'o'), REPO_ROOT)); // a repository folder named like '..x' is inside the repository
    assert.ok(!M.isAllowedOutputDirectory(path.join(REPO_ROOT, '..cache'), REPO_ROOT));
    // a failed second write leaves no orphan labels file
    const half = path.join(tmp, 'half');
    fs.mkdirSync(half);
    fs.symlinkSync(path.join(half, 'nowhere'), path.join(half, M.SCORES_FILE)); // a dangling link: existsSync is false, the wx write fails
    assert.throws(() => M.writeSampleFiles(half, files, REPO_ROOT));
    assert.ok(!fs.existsSync(path.join(half, M.LABELS_FILE)));
    const out = path.join(tmp, 'nested');
    const shas = M.writeSampleFiles(out, files, REPO_ROOT);
    const sha = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(path.join(out, file))).digest('hex');
    assert.strictEqual(shas.labelsSha, sha(M.LABELS_FILE));
    assert.strictEqual(shas.scoresSha, sha(M.SCORES_FILE));
    assert.throws(() => M.writeSampleFiles(out, files, REPO_ROOT), M.RefusalError); // never overwritten
    const refused = path.join(REPO_ROOT, 'apps', 'backend', 'scripts', 'zz-m32-not-written');
    assert.throws(() => M.writeSampleFiles(refused, files, REPO_ROOT), M.RefusalError);
    assert.ok(!fs.existsSync(refused));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('argument validation and refusals happen before any connection; failures print a class and a code only (AC 5, AC 6)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm32-args-'));
  try {
    const run = async (argv: string[], env: Record<string, string | undefined>, readOnly?: M.RunIO['readOnly']) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = await M.runMeasure({
        argv,
        env,
        now: () => NOW,
        log: (l) => out.push(l),
        error: (l) => err.push(l),
        repoRoot: REPO_ROOT,
        readOnly:
          readOnly ??
          (async () => {
            throw new Error('a connection was opened');
          }),
      });
      return { code, out, err };
    };
    const env = { DATABASE_URL: 'postgres://u:p@localhost/db' };
    const bad: Array<[string[], Record<string, string | undefined>]> = [
      [[], env],
      [['bogus'], env],
      [['counts', '--extra', '1'], env],
      [['counts'], {}],
      [['counts'], { DATABASE_URL: '  ' }],
      [['sample', '--out', tmp], env],
      [['sample', '--seed', 'x', '--out', tmp], env],
      [['sample', '--seed', '1.5', '--out', tmp], env],
      [['sample', '--seed', '-5', '--out', tmp], env],
      [['sample', '--seed', '4294967296', '--out', tmp], env],
      [['sample', '--seed', '1'], env],
      [['sample', '--seed', '1', '--out', path.join(REPO_ROOT, 'apps')], env],
      [['sample', '--seed', '1', '--out', tmp, '--seed', '2'], env],
      [['route', '--labels', 'a'], env],
    ];
    for (const [argv, e] of bad) {
      const result = await run(argv, e);
      assert.strictEqual(result.code, 2, argv.join(' '));
      assert.ok(!result.err.join('').includes('connection was opened'));
    }
    const rls = await run(['counts'], env, async () => {
      throw new DedupReviewRoleError(`secret-${MARK}`);
    });
    assert.strictEqual(rls.code, 2);
    assert.ok(rls.err.join('').includes('row level security') && !rls.err.join('').includes(MARK) && rls.out.length === 0);
    const failure = await run(['counts'], env, async () => {
      throw Object.assign(new Error(`secret ${MARK} postgres://u:p@host`), { code: '42P01' });
    });
    assert.strictEqual(failure.code, 1);
    assert.ok(failure.err.join('').includes('42P01') && !failure.err.join('').includes(MARK) && !failure.err.join('').includes('postgres://'));
    // route mode needs no DATABASE_URL and reads only files
    const missing = await run(['route', '--labels', path.join(tmp, 'none.tsv'), '--scores', path.join(tmp, 'none2.tsv')], {});
    assert.strictEqual(missing.code, 1);
    const inRepo = await run(['route', '--labels', path.join(REPO_ROOT, 'apps', 'a.tsv'), '--scores', path.join(REPO_ROOT, 'apps', 'b.tsv')], {});
    assert.strictEqual(inRepo.code, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the route mode runs end to end on files and prints the decision (AC 3)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm32-route-'));
  try {
    const sample = Array.from({ length: 10 }, (_, i) => fakePair(String(i), i % 2 === 0 ? 'REGISTRATION' : 'ANNOUNCEMENT'));
    const files = M.buildSampleFiles(sample, { url: new Map(), matcher: new Map() }, { seed: 1, eligible: 10, generated: NOW });
    const labels = files.labels
      .replace(/\n$/, '')
      .split('\n')
      .map((line, i) => (i === 0 ? line : `${line}${i <= 8 ? 'SAME' : 'ACTIVITY'}`))
      .join('\n');
    fs.writeFileSync(path.join(tmp, M.LABELS_FILE), labels);
    fs.writeFileSync(path.join(tmp, M.SCORES_FILE), files.scores);
    const out: string[] = [];
    const errs: string[] = [];
    const code = await M.runMeasure({
      argv: ['route', '--labels', path.join(tmp, M.LABELS_FILE), '--scores', path.join(tmp, M.SCORES_FILE)],
      env: {},
      now: () => NOW,
      log: (l) => out.push(l),
      error: (l) => errs.push(l),
      repoRoot: REPO_ROOT,
      readOnly: async () => {
        throw new Error('no connection expected');
      },
    });
    assert.strictEqual(code, 0);
    assert.ok(out.join('\n').includes('ROUTE: MERGE'));
    assert.ok(out.join('\n').includes('SAME 8, ACTIVITY 2, UNRELATED 0'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the script holds no write statement, no writer import and no top-level database client import (AC 10)', () => {
  const source = fs.readFileSync(path.join(__dirname, 'measure-core-name-dedup.ts'), 'utf8');
  assert.ok(!/(db|tx|executor)\.(insert|update|delete)\(/.test(source) && !/\.(insert|update|delete)\(/.test(source.replace(/createHash\('sha256'\)\.update\(/g, '')));
  assert.ok(!/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+(TABLE|INDEX)|ALTER\s+TABLE|TRUNCATE)\b/i.test(source));
  assert.ok(!/merge-events|resolve-suggested-match|enrichAndPromote|mergeEvents/.test(source));
  assert.ok(!/^import .*db\/client/m.test(source));
  assert.ok(!/^import .*dedup-review-export/m.test(source));
  assert.ok(!source.includes('.env.local') && !/dotenv/.test(source));
  assert.ok(!/match-event-to-existing|match-scoring/.test(source));
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Integration test: the readers, the pairing and the three modes on the local database                                           */
/* ------------------------------------------------------------------------------------------------------------------------------ */

interface Def {
  key: string;
  id: string;
  created: string;
  type: string | null;
  core: string | null;
  deleted: boolean;
  mergedInto: boolean;
  scheds: string[];
}

test('integration: readers, pairing, counts, sample and the privacy of the output', async (t) => {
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

  async function account(n: string): Promise<string> {
    const [r] = await db
      .insert(socialMediaAccountProfiles)
      .values({ accountId: `acc-m32-${n}-${suffix}`, platform: 'instagram', username: `m32_${n}_${suffix}`, displayName: 'Fixture' })
      .returning({ id: socialMediaAccountProfiles.id });
    created.accounts.push(r.id);
    return r.id;
  }
  async function post(accountId: string, key: string): Promise<{ id: string; url: string }> {
    const url = `https://example.test/p/${MARK}-${key}-${suffix}`;
    const [r] = await db
      .insert(posts)
      .values({ accountId, platform: 'instagram', postUrl: url, content: 'Fixture caption', publishedAt: new Date('2090-05-01T00:00:00Z') })
      .returning({ id: posts.id });
    created.posts.push(r.id);
    await db.insert(postAccountAssociations).values({ postId: r.id, accountId, role: 'PUBLISHER' });
    return { id: r.id, url };
  }
  const defs = new Map<string, Def>();
  async function ev(o: {
    key: string;
    name: string;
    core?: string | null;
    type?: string | null;
    created?: string;
    post?: { id: string } | null;
    ordinal?: number;
    extraPosts?: string[];
    scheds?: Array<{ start: string; end?: string; stage?: string; location?: string }>;
    links?: string[];
    deleted?: boolean;
    mergedInto?: string;
  }): Promise<string> {
    const createdAt = o.created ?? '2090-06-03T00:00:00Z';
    const [r] = await db
      .insert(events)
      .values({
        eventName: o.name,
        coreEventName: o.core ?? null,
        activityType: o.type ?? null,
        createdAt: new Date(createdAt),
        location: 'Fixture place',
        postId: o.post?.id ?? null,
        extractionOrdinal: o.post ? (o.ordinal ?? 0) : null,
        links: o.links ? o.links.map((url) => ({ url })) : null,
        deletedAt: o.deleted ? new Date('2090-06-01T00:00:00Z') : null,
        mergedIntoEventId: o.mergedInto ?? null,
      })
      .returning({ id: events.id });
    created.events.push(r.id);
    const postIds = [...(o.post ? [o.post.id] : []), ...(o.extraPosts ?? [])];
    for (const postId of postIds) await db.insert(eventPosts).values({ eventId: r.id, postId, extractionOrdinal: o.ordinal ?? 0 });
    const scheds = o.scheds ?? [];
    for (const [i, s] of scheds.entries()) {
      await db.insert(schedules).values({ eventId: r.id, eventStartDate: s.start, eventEndDate: s.end ?? null, stage: (s.stage ?? 'event') as 'event', location: s.location ?? null, isMainSchedule: i === 0 });
    }
    defs.set(o.key, { key: o.key, id: r.id, created: createdAt, type: o.type ?? null, core: o.core ?? null, deleted: o.deleted ?? false, mergedInto: Boolean(o.mergedInto), scheds: scheds.map((s) => s.end ?? s.start) });
    return r.id;
  }

  const before = await M.readLedger(db, NOW);
  const accX = await account('x');
  const accY = await account('y');
  const accZ = await account('z');
  const pMain = await post(accX, 'main');
  const pReg = await post(accX, 'reg');
  const pAnn = await post(accY, 'ann');
  const pNeither = await post(accZ, 'neither');
  const pNear = await post(accX, 'near');
  const pOther = await post(accX, 'other');

  const CORE = `${MARK} Harbor Run Alpha`;
  const mainId = await ev({
    key: 'main',
    name: `${MARK} Harbor Run 2090`,
    core: CORE,
    post: pMain,
    scheds: [{ start: '2090-06-12', end: '2090-06-13', location: 'Harbor Hall' }, { start: '2090-06-08', stage: 'registration', location: 'Harbor Hall' }],
    links: ['https://example.test/reg/zq?x=1'],
  });
  await ev({ key: 'reg', name: `${MARK} Registration Alpha`, core: CORE, type: 'REGISTRATION', created: '2090-06-04T00:00:00Z', post: pReg, scheds: [{ start: '2090-06-08', end: '2090-06-09', stage: 'registration', location: 'Harbor Hall' }] });
  await ev({ key: 'ann', name: `${MARK} Announcement Alpha`, core: CORE, type: ' announcement ', post: pAnn, scheds: [{ start: '2090-07-20', stage: 'announcement' }], links: ['https://example.test/reg/zq/'] });
  await ev({ key: 'samePost', name: `${MARK} Same Post`, core: CORE, type: 'REGISTRATION', post: pMain, ordinal: 1, scheds: [{ start: '2090-06-09' }] });
  await ev({ key: 'neither', name: `${MARK} Neither`, core: CORE, type: 'REGISTRATION', post: pNeither, scheds: [{ start: '2090-06-09' }] });
  await ev({ key: 'near', name: `${MARK} Ride Alpha`, core: `${CORE} Ride`, type: 'ANNOUNCEMENT', post: pNear, scheds: [{ start: '2090-06-09' }] });
  await ev({ key: 'far', name: `${MARK} Far`, core: `${MARK} Harbor Cup Gamma Night`, type: 'REGISTRATION', post: pOther, ordinal: 1, scheds: [{ start: '2090-06-09' }] });
  await ev({ key: 'solo', name: `${MARK} Solo Reg`, core: `${MARK}solo`, type: 'REGISTRATION', scheds: [{ start: '2090-06-09' }] });
  await ev({ key: 'soloMain', name: `${MARK} Solo Main`, core: `${MARK}solo`, type: 'NONE', scheds: [{ start: '2090-06-10' }] });
  await ev({ key: 'outsideMain', name: `${MARK} Outside`, core: CORE, type: ' none ', scheds: [{ start: '2091-01-01' }] });
  await ev({ key: 'deletedMain', name: `${MARK} Deleted`, core: CORE, deleted: true, scheds: [{ start: '2090-06-10' }] });
  await ev({ key: 'mergedMain', name: `${MARK} Merged`, core: CORE, mergedInto: mainId, scheds: [{ start: '2090-06-10' }] });
  await ev({ key: 'awarding', name: `${MARK} Awarding`, core: CORE, type: 'AWARDING', scheds: [{ start: '2090-06-14' }] });
  await ev({ key: 'pastA', name: `${MARK} Past A`, core: CORE, type: 'REGISTRATION', scheds: [{ start: '2001-01-05' }] });
  await ev({ key: 'pastSchedA', name: `${MARK} Old Edition Reg`, core: `${MARK} Old Edition`, type: 'REGISTRATION', scheds: [{ start: '2090-06-09' }, { start: '2001-01-05' }] });
  await ev({ key: 'mainPast', name: `${MARK} Old Edition`, core: `${MARK} Old Edition`, scheds: [{ start: '2001-01-10' }] });
  await ev({ key: 'blank1', name: 'Qwx Blank One', core: null, created: '2090-06-02T00:00:00Z', scheds: [{ start: '2090-06-20' }] });
  await ev({ key: 'blank2', name: 'Qwx Blank Two', core: '  ', created: '2090-06-02T00:00:00Z', type: 'mystery value', scheds: [{ start: '2090-06-20' }] });
  await ev({ key: 'blank3', name: 'Qwx Blank Three', core: null, created: '2090-06-02T00:00:00Z', scheds: [{ start: '2001-02-01' }] });
  await ev({ key: 'blank4', name: 'Qwx Blank Four', core: null, created: '2090-06-02T00:00:00Z', deleted: true, scheds: [{ start: '2090-06-20' }] });
  await ev({ key: 'oldFilled', name: 'Qwx Old Filled', core: 'Qwx Old Filled Core', created: '2090-05-01T00:00:00Z', scheds: [{ start: '2090-06-20' }] });

  // a pair that only `--include-ended` can produce: both events are over, and they share an account
  await ev({ key: 'endedA', name: `${MARK} Ended Reg`, core: `${MARK} Velvet Kite Marathon`, type: 'REGISTRATION', post: await post(accY, 'ended-a'), scheds: [{ start: '2001-01-05' }] });
  await ev({ key: 'endedMain', name: `${MARK} Ended Main`, core: `${MARK} Velvet Kite Marathon`, post: await post(accY, 'ended-main'), scheds: [{ start: '2001-01-10' }] });

  const idOf = (key: string) => defs.get(key)!.id;
  const keyOf = new Map([...defs.values()].map((d) => [d.id, d.key]));

  await t.test('the active and live selections follow the soft-delete and merge rules (M1 base)', async () => {
    const active = await M.readActiveEvents(db, NOW);
    const expectedActive = [...defs.values()].filter((d) => !d.deleted && d.scheds.some((end) => end >= '2090-06-05')).map((d) => d.key).sort();
    assert.deepStrictEqual(active.map((r) => keyOf.get(r.id)).sort(), expectedActive);
    assert.ok(!expectedActive.includes('pastA') && !expectedActive.includes('blank3') && !expectedActive.includes('deletedMain'));

    const live = await M.readLiveRecentCores(db, NOW);
    const recent = M.measureCoreContent(
      active.map((r) => ({ ...r, postIds: [], accountIds: [], schedules: [] })),
      live,
      NOW
    );
    const liveDefs = [...defs.values()].filter((d) => !d.deleted && !d.mergedInto && d.created >= '2090-05-29');
    assert.strictEqual(recent.recentLive.total, liveDefs.length);
    assert.strictEqual(recent.recentLive.blank, liveDefs.filter((d) => d.core === null || d.core.trim() === '').length);
    assert.ok(liveDefs.some((d) => d.key === 'blank3') && !liveDefs.some((d) => d.key === 'blank4'));
    assert.strictEqual(recent.gate, M.gateOf(recent.recentLive));
    assert.ok(recent.recentActive.total < recent.recentLive.total); // a past-only live event counts on the live base only
  });

  await t.test('the pairs: the right sets, the classes and every relationship column', async () => {
    const run = await db.transaction((tx) => M.loadPairing(tx, NOW), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    const mine = run.pairs.filter((p) => keyOf.has(p.a.id));
    const summary = (p: M.MeasuredPair) => `${keyOf.get(p.a.id)}>${keyOf.get(p.m.id)}`;
    assert.deepStrictEqual(mine.map(summary).sort(), ['ann>main', 'near>main', 'neither>main', 'pastSchedA>mainPast', 'reg>main', 'samePost>main', 'solo>soloMain', 'awarding>main'].sort());
    const byName = new Map(mine.map((p) => [summary(p), p]));
    const reg = byName.get('reg>main')!;
    assert.deepStrictEqual([reg.cls, reg.aType, reg.account, reg.post, reg.gap, reg.position, reg.place, reg.redundant], ['EXACT', 'REGISTRATION', 'SAME_ACCOUNT', 'DIFFERENT_POSTS', '0-2', 'OVERLAP', 'VENUE_MATCH', 'YES']);
    const ann = byName.get('ann>main')!;
    assert.deepStrictEqual([ann.cls, ann.aType, ann.account, ann.post, ann.gap, ann.position, ann.place, ann.redundant], ['EXACT', 'ANNOUNCEMENT', 'SHARED_LINK', 'DIFFERENT_POSTS', '15-90', 'AFTER', 'UNKNOWN', 'NO']);
    const same = byName.get('samePost>main')!;
    assert.deepStrictEqual([same.cls, same.account, same.post], ['EXACT', 'SAME_ACCOUNT', 'SAME_POST']);
    assert.strictEqual(byName.get('neither>main')!.account, 'NEITHER');
    assert.strictEqual(byName.get('near>main')!.cls, 'NEAR');
    assert.strictEqual(byName.get('solo>soloMain')!.cls, 'NEAR');
    assert.strictEqual(byName.get('awarding>main')!.aType, 'AWARDING');
    assert.strictEqual(byName.get('pastSchedA>mainPast')!.cls, 'EXACT'); // a main event that is live but no longer active still counts as M

    const counts = M.countPairs(mine);
    assert.deepStrictEqual([counts.eligible, counts.samePostExact, counts.eligibleAEventsWithMany], [2, 1, 0]);
    assert.deepStrictEqual(counts.otherTypes, [['AWARDING EXACT', 1]]);
  });

  await t.test('TEST run: --include-ended adds the ended registration and announcement events to the pair base only', async () => {
    const normal = await db.transaction((tx) => M.loadPairing(tx, NOW), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    const withEnded = await db.transaction((tx) => M.loadPairing(tx, NOW, true), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    const names = (run: M.PairingRun) => new Set(run.pairs.filter((p) => keyOf.has(p.a.id)).map((p) => keyOf.get(p.a.id)));
    assert.ok(!names(normal).has('pastA'));
    assert.ok(names(withEnded).has('pastSchedA') && names(withEnded).has('reg'));
    for (const key of names(normal)) assert.ok(names(withEnded).has(key), key); // the other activity types stay (their totals must not drop to 0)
    const normalKeys = new Set(normal.pairs.map((p) => M.candidateKey(p.a, p.m)));
    const added = withEnded.pairs.filter((p) => !normalKeys.has(M.candidateKey(p.a, p.m)));
    assert.ok(added.every((p) => p.aType === 'REGISTRATION' || p.aType === 'ANNOUNCEMENT')); // only these two gain ended events
    assert.ok(!names(normal).has('endedA'));
    assert.ok(added.some((p) => keyOf.get(p.a.id) === 'endedA' && keyOf.get(p.m.id) === 'endedMain'));
    const ended = await db.transaction((tx) => M.readLiveActivityEvents(tx), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    const endedKeys = ended.map((r) => keyOf.get(r.id)).filter(Boolean);
    assert.ok(endedKeys.includes('pastA') && !endedKeys.includes('deletedMain') && !endedKeys.includes('mergedMain'));
  });

  await t.test('the bulk account read equals buildEventAccountMatchCondition on the fixtures', async () => {
    const base = await db.select({ id: events.id, name: events.eventName, core: events.coreEventName, activityType: events.activityType, createdAt: events.createdAt, links: events.links, primaryPostId: events.postId }).from(events).where(inArray(events.id, created.events));
    const hydrated = await M.hydrateEvents(db, base);
    for (const e of hydrated) {
      for (const acc of [accX, accY, accZ]) {
        const [hit] = await db.select({ id: events.id }).from(events).where(and(eq(events.id, e.id), buildEventAccountMatchCondition(acc)));
        assert.strictEqual(e.accountIds.includes(acc), Boolean(hit), `${keyOf.get(e.id)} / ${acc}`);
      }
    }
  });

  await t.test('the ledger: windows, statuses, merges not undone, and the already-merged registration and announcement events', async () => {
    const [user] = await db.insert(users).values({ email: `m32-${suffix}@example.test`, name: 'Fixture', role: 'moderator' }).returning({ id: users.id });
    created.users.push(user.id);
    const regId = idOf('reg');
    const candidateRows = [
      { key: 'reg', at: '2090-05-26T00:00:00Z', status: 'rejected' as const, via: null },
      { key: 'samePost', at: '2090-04-06T00:00:00Z', status: 'accepted' as const, via: 'ai_skill' as const },
      { key: 'neither', at: '2090-02-24T00:00:00Z', status: 'pending' as const, via: null },
    ];
    for (const c of candidateRows) {
      await db.insert(eventMatchCandidates).values({ eventId: idOf(c.key), candidateEventId: mainId, postId: pReg.id, score: 0.9, status: c.status, resolvedVia: c.via, createdAt: new Date(c.at) });
    }
    const loser = (key: string, type: string | null) => ev({ key, name: `Qwx ${key}`, type, deleted: true, mergedInto: mainId });
    const merge = async (loserId: string, at: string, undone = false, winner = mainId) => {
      await db.insert(eventMerges).values({ winnerEventId: winner, loserEventId: loserId, performedByModeratorId: user.id, loserPriorSlug: `m32-${loserId}`, createdAt: new Date(at), undoneAt: undone ? new Date('2090-06-01T00:00:00Z') : null });
    };
    await merge(await loser('loserReg', 'REGISTRATION'), '2090-01-01T00:00:00Z');
    await merge(await loser('loserVariant', 'registration'), '2090-01-01T00:00:00Z');
    await merge(await loser('loserAnn', ' ANNOUNCEMENT '), '2090-04-10T00:00:00Z');
    await merge(await loser('loserUndone', 'REGISTRATION'), '2090-05-30T00:00:00Z', true);
    const winnerReg = await ev({ key: 'winnerReg', name: 'Qwx winnerReg', type: 'REGISTRATION' });
    await merge(await loser('loserNone', 'NONE'), '2090-05-30T00:00:00Z', false, winnerReg);
    await merge(await loser('loserRace', 'RACE_PACK_COLLECTION'), '2090-05-30T00:00:00Z');
    await merge(await loser('loserNull', null), '2090-05-30T00:00:00Z');
    const twice = await loser('loserTwice', 'REGISTRATION');
    await merge(twice, '2090-05-30T00:00:00Z');
    await merge(twice, '2090-05-31T00:00:00Z');
    const afterUndone = await loser('loserAfterUndone', 'ANNOUNCEMENT');
    await merge(afterUndone, '2090-05-30T00:00:00Z', true);
    await merge(afterUndone, '2090-05-31T00:00:00Z');

    const after = await M.readLedger(db, NOW);
    const count = (ledger: M.LedgerCounts, type: string) => ledger.mergedAway.find((r) => r.type === type)?.n ?? 0;
    assert.strictEqual(count(after, 'REGISTRATION') - count(before, 'REGISTRATION'), 3); // loserReg, loserVariant, loserTwice (once)
    assert.strictEqual(count(after, 'ANNOUNCEMENT') - count(before, 'ANNOUNCEMENT'), 2); // loserAnn, loserAfterUndone
    assert.deepStrictEqual(after.mergedAway.map((r) => r.type).sort(), ['ANNOUNCEMENT', 'REGISTRATION']);
    const suggestions = (windowDays: number) => after.suggestions.filter((r) => r.windowDays === windowDays).map((r) => `${r.status}/${r.resolvedVia}:${r.n}`).sort();
    assert.deepStrictEqual(suggestions(30), ['rejected/none:1']);
    assert.deepStrictEqual(suggestions(90), ['accepted/ai_skill:1', 'rejected/none:1']);
    assert.deepStrictEqual(after.merges, [{ windowDays: 30, n: 6 }, { windowDays: 90, n: 7 }]);
    const text = M.formatLedger(after).join('\n');
    assert.ok(text.includes('REGISTRATION:') && text.includes('ANNOUNCEMENT:'));
  });

  await t.test('counts, sample and route through runMeasure: counts only on stdout, names and URLs only in the files, read only (AC 2, 5, 10)', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm32-run-'));
    try {
      const io = (argv: string[], out: string[], err: string[]): M.RunIO => ({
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
      const countsOut: string[] = [];
      const countsErr: string[] = [];
      assert.strictEqual(await M.runMeasure(io(['counts'], countsOut, countsErr)), 0, countsErr.join('\n'));
      const counts = countsOut.join('\n');
      assert.ok(counts.includes('fill-rate gate') && counts.includes('eligible pairs (EXACT, account not NEITHER, DIFFERENT_POSTS): 2'));
      assert.ok(counts.includes('AWARDING: active events 1, EXACT pairs 1, NEAR pairs 0'));
      assert.ok(counts.includes('variant of REGISTRATION') === false && counts.includes('other (not printed)'));
      assert.ok(!counts.includes('mystery') && !counts.includes(MARK) && !counts.includes('Qwx') && !counts.includes('https://') && !counts.includes(suffix));
      assert.ok(!counts.includes('matcher'));

      const out: string[] = [];
      const err: string[] = [];
      assert.strictEqual(await M.runMeasure(io(['sample', '--seed', '7', '--out', tmp], out, err)), 0, err.join('\n'));
      const printed = out.join('\n');
      assert.ok(!printed.includes(MARK) && !printed.includes('https://') && !printed.includes(suffix));
      const labels = fs.readFileSync(path.join(tmp, M.LABELS_FILE), 'utf8');
      const scores = fs.readFileSync(path.join(tmp, M.SCORES_FILE), 'utf8');
      assert.ok(printed.includes(crypto.createHash('sha256').update(labels).digest('hex')) && printed.includes(crypto.createHash('sha256').update(scores).digest('hex')));
      assert.ok(printed.includes('seed: 7') && printed.includes('eligible pairs: 2, sampled: 2'));
      assert.strictEqual(labels.replace(/\n$/, '').split('\n').length, 3);
      assert.ok(labels.includes(pReg.url) && labels.includes(pAnn.url) && labels.includes(pMain.url) && labels.includes(`${MARK} Registration Alpha`));
      assert.ok(!labels.includes('rejected') && !labels.includes('EXACT'));
      assert.ok(scores.startsWith('# seed=7 eligible=2 sampled=2 generated=2090-06-05T00:00:00.000Z'));
      assert.ok(scores.includes(idOf('reg')) && !scores.includes('https://') && !scores.includes(MARK));
      const regLine = scores.split('\n').find((line) => line.includes(idOf('reg')))!;
      const annLine = scores.split('\n').find((line) => line.includes(idOf('ann')))!;
      assert.ok(regLine.endsWith('\trejected') && annLine.endsWith('\tnone')); // the matcher row is read in the sample step only

      const again: string[] = [];
      assert.strictEqual(await M.runMeasure(io(['sample', '--seed', '7', '--out', tmp], [], again)), 2); // wx: never overwritten
      assert.ok(again.join('').includes('already exists'));

      // the TEST switch reaches `counts` and `sample`; M1 stays on the active base
      const testCounts: string[] = [];
      assert.strictEqual(await M.runMeasure(io(['counts', '--include-ended'], testCounts, [])), 0);
      const upToPairs = (lines: string[]) => lines.slice(lines.indexOf('M1 core-name content'), lines.findIndex((l) => l.startsWith('M2 ')));
      assert.ok(testCounts[0].startsWith('TEST RUN') && upToPairs(countsOut).length > 0);
      assert.deepStrictEqual(upToPairs(testCounts), upToPairs(countsOut));
      assert.ok(testCounts.join('\n').includes('eligible pairs (EXACT, account not NEITHER, DIFFERENT_POSTS): 3'));
      const testOut: string[] = [];
      assert.strictEqual(await M.runMeasure(io(['sample', '--seed', '7', '--out', tmp, '--include-ended'], testOut, [])), 0);
      const testScores = fs.readFileSync(path.join(tmp, M.TEST_SCORES_FILE), 'utf8');
      assert.ok(testScores.split('\n')[0].endsWith(' scope=ended-included') && testScores.includes(idOf('endedA')) && !scores.includes(idOf('endedA')));
      assert.ok(testOut[0].startsWith('TEST RUN') && testOut.join('\n').includes(`${M.TEST_LABELS_FILE} sha256:`));
      const testFilled = fs.readFileSync(path.join(tmp, M.TEST_LABELS_FILE), 'utf8').replace(/\n$/, '').split('\n').map((line, i) => (i === 0 ? line : `${line}SAME`)).join('\n');
      fs.writeFileSync(path.join(tmp, 'test-filled.tsv'), testFilled);
      const testRoute: string[] = [];
      assert.strictEqual(await M.runMeasure(io(['route', '--labels', path.join(tmp, 'test-filled.tsv'), '--scores', path.join(tmp, M.TEST_SCORES_FILE)], testRoute, [])), 0);
      assert.ok(testRoute.join('\n').includes('NO ROUTE') && !/^ROUTE:/m.test(testRoute.join('\n')));

      // route over the written files: eligible 2 is below 5, so NOT MATERIAL whatever the labels are
      const filled = labels.replace(/\n$/, '').split('\n').map((line, i) => (i === 0 ? line : `${line}SAME`)).join('\n');
      fs.writeFileSync(path.join(tmp, 'filled.tsv'), filled);
      const routeOut: string[] = [];
      assert.strictEqual(await M.runMeasure({ ...io([], routeOut, []), argv: ['route', '--labels', path.join(tmp, 'filled.tsv'), '--scores', path.join(tmp, M.SCORES_FILE)] }), 0);
      assert.ok(routeOut.join('\n').includes('ROUTE: NOT MATERIAL'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  await t.test('a write inside the read-only transaction fails (AC 10)', async () => {
    await assert.rejects(
      runInReadOnlyTransaction(db, async (executor) => {
        await executor.update(schedules).set({ location: 'x' }).where(eq(schedules.eventId, idOf('main')));
      })
    );
  });
});
