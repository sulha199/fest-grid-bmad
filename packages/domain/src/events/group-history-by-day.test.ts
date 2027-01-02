import { describe, it } from 'node:test';
import assert from 'node:assert';
import { groupHistoryByDay, localDayOf } from './group-history-by-day.js';

const item = (id: string, lastViewedAt: string | null | undefined) => ({ id, lastViewedAt });
const ids = (groups: { key: string; kind: string; date: string | null; items: { id: string }[] }[]) =>
  groups.map((g) => ({ key: g.key, kind: g.kind, date: g.date, ids: g.items.map((i) => i.id) }));

// 2026-12-26 10:00 in Jakarta (UTC+7) is 03:00 UTC.
const NOW = new Date('2026-12-26T03:00:00.000Z');
const JAKARTA = 'Asia/Jakarta';

describe('localDayOf', () => {
  it('uses the viewer zone, not UTC', () => {
    assert.strictEqual(localDayOf(new Date('2026-12-25T18:00:00.000Z'), JAKARTA), '2026-12-26');
    assert.strictEqual(localDayOf(new Date('2026-12-25T18:00:00.000Z'), 'UTC'), '2026-12-25');
  });

  it('is null for an invalid time', () => {
    assert.strictEqual(localDayOf(new Date('nope'), JAKARTA), null);
  });

  it('falls back to UTC for an unknown zone name', () => {
    assert.strictEqual(localDayOf(new Date('2026-12-25T18:00:00.000Z'), 'Not/AZone'), '2026-12-25');
  });
});

describe('groupHistoryByDay', () => {
  it('returns no group for no items', () => {
    assert.deepStrictEqual(groupHistoryByDay([], NOW, JAKARTA), []);
  });

  it('returns no group when now is invalid', () => {
    assert.deepStrictEqual(groupHistoryByDay([item('a', '2026-12-26T01:00:00.000Z')], new Date('x'), JAKARTA), []);
  });

  it('puts today, this week and older dates in that order and keeps the item order', () => {
    const groups = groupHistoryByDay(
      [
        item('a', '2026-12-26T02:00:00.000Z'), // today
        item('b', '2026-12-26T00:30:00.000Z'), // today
        item('c', '2026-12-24T05:00:00.000Z'), // 2 days ago
        item('d', '2026-12-20T05:00:00.000Z'), // 6 days ago
        item('e', '2026-12-19T05:00:00.000Z'), // 7 days ago: its own date
        item('f', '2026-12-19T01:00:00.000Z'), // same date as e
        item('g', '2026-11-30T05:00:00.000Z'),
      ],
      NOW,
      JAKARTA,
    );
    assert.deepStrictEqual(ids(groups), [
      { key: 'today', kind: 'today', date: null, ids: ['a', 'b'] },
      { key: 'thisWeek', kind: 'thisWeek', date: null, ids: ['c', 'd'] },
      { key: '2026-12-19', kind: 'date', date: '2026-12-19', ids: ['e', 'f'] },
      { key: '2026-11-30', kind: 'date', date: '2026-11-30', ids: ['g'] },
    ]);
  });

  it('draws the local-day boundary in the viewer zone (a view just before local midnight is yesterday)', () => {
    // 16:59:59.999 UTC on the 25th is 23:59:59.999 in Jakarta on the 25th; 17:00:00.000 UTC is 00:00 on the 26th.
    const groups = groupHistoryByDay(
      [item('after', '2026-12-25T17:00:00.000Z'), item('before', '2026-12-25T16:59:59.999Z')],
      NOW,
      JAKARTA,
    );
    assert.deepStrictEqual(ids(groups), [
      { key: 'today', kind: 'today', date: null, ids: ['after'] },
      { key: 'thisWeek', kind: 'thisWeek', date: null, ids: ['before'] },
    ]);
  });

  it('gives the same view another bucket in another zone', () => {
    const view = [item('x', '2026-12-25T18:00:00.000Z')];
    assert.strictEqual(groupHistoryByDay(view, NOW, JAKARTA)[0].kind, 'today');
    assert.strictEqual(groupHistoryByDay(view, NOW, 'UTC')[0].kind, 'thisWeek'); // in UTC the view is the 25th and now the 26th
  });

  it('week rule: day 6 back is this week, day 7 back is a dated group (month and year boundaries)', () => {
    const now = new Date('2027-01-03T05:00:00.000Z'); // 12:00 on 3 Jan in Jakarta
    const groups = groupHistoryByDay(
      [item('six', '2026-12-28T05:00:00.000Z'), item('seven', '2026-12-27T05:00:00.000Z')],
      now,
      JAKARTA,
    );
    assert.deepStrictEqual(ids(groups), [
      { key: 'thisWeek', kind: 'thisWeek', date: null, ids: ['six'] },
      { key: '2026-12-27', kind: 'date', date: '2026-12-27', ids: ['seven'] },
    ]);
  });

  it('counts a daylight-saving day as one day (New York, clocks back on 2026-11-01)', () => {
    const now = new Date('2026-11-02T15:00:00.000Z'); // 10:00 on 2 Nov in New York
    const groups = groupHistoryByDay(
      [item('a', '2026-11-02T06:00:00.000Z'), item('b', '2026-11-01T12:00:00.000Z'), item('c', '2026-10-26T12:00:00.000Z')],
      now,
      'America/New_York',
    );
    assert.deepStrictEqual(ids(groups).map((g) => g.kind), ['today', 'thisWeek', 'date']);
  });

  it('treats a view after the viewer today (clock skew) as today', () => {
    const groups = groupHistoryByDay([item('future', '2026-12-27T20:00:00.000Z')], NOW, JAKARTA);
    assert.deepStrictEqual(ids(groups), [{ key: 'today', kind: 'today', date: null, ids: ['future'] }]);
  });

  it('leaves out an item with no valid view time', () => {
    const groups = groupHistoryByDay(
      [item('none', null), item('bad', 'garbage'), item('ok', '2026-12-26T01:00:00.000Z'), { id: 'undef', lastViewedAt: undefined }],
      NOW,
      JAKARTA,
    );
    assert.deepStrictEqual(ids(groups), [{ key: 'today', kind: 'today', date: null, ids: ['ok'] }]);
  });

  it('starts a new group when the bucket repeats after another (an out-of-order list is not reordered)', () => {
    const groups = groupHistoryByDay(
      [item('a', '2026-12-26T01:00:00.000Z'), item('b', '2026-12-24T01:00:00.000Z'), item('c', '2026-12-26T02:00:00.000Z')],
      NOW,
      JAKARTA,
    );
    assert.deepStrictEqual(groups.map((g) => g.key), ['today', 'thisWeek', 'today']);
  });
});
