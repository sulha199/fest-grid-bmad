import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { QueryCondition } from '../query/queryDsl.js';
import { buildEventsQueryCondition } from './buildEventsQueryCondition.js';
import { buildFeedQueryCondition } from './buildFeedQueryCondition.js';
import { buildAccountEventsQueryCondition } from './buildAccountEventsQueryCondition.js';
import { buildHeaderTimeCondition } from './header-time.js';
import { scopeFilterCondition } from './scope-filter-condition.js';
import type { FilterNode } from '../ai-event-filters/filter-node.js';

// Story 18.2 (AC 8, 9): `headerTime` in the three list builders, in every branch. A fixed clock and zone.
const NOW = new Date('2027-01-02T05:00:00Z');
const ZONE = 'UTC';
const TOMORROW = buildHeaderTimeCondition('TOMORROW', NOW, ZONE);
const TODAY = buildHeaderTimeCondition('TODAY', NOW, ZONE);
const KEYWORD: QueryCondition = { field: 'textSearch', operator: 'contains', value: 'jazz' };
const EXPRESSION: FilterNode = { field: 'keyword', value: 'batik' };

describe('headerTime in buildEventsQueryCondition', () => {
  it('top-level branch: ANDed after search and the manual temporal filter', () => {
    assert.deepEqual(buildEventsQueryCondition({ search: 'jazz', headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE }), {
      operator: 'and',
      conditions: [KEYWORD, TOMORROW],
    });
    const both = buildEventsQueryCondition({ temporalFilter: 'UPCOMING', headerTime: 'TODAY', currentDate: NOW, timezone: ZONE }) as { conditions: QueryCondition[] };
    assert.equal(both.conditions.length, 2);
    assert.deepEqual(both.conditions[1], TODAY);
  });

  it('top-level branch: no header value adds nothing, and a null one is the same', () => {
    assert.equal(buildEventsQueryCondition({ currentDate: NOW, timezone: ZONE }), undefined);
    assert.equal(buildEventsQueryCondition({ headerTime: null, currentDate: NOW, timezone: ZONE }), undefined);
  });

  it('flat filter branch: a set header value replaces filter.temporalFilter; without it the filter value stays', () => {
    const replaced = buildEventsQueryCondition({ filter: { temporalFilter: 'UPCOMING' }, headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE });
    assert.deepEqual(replaced, { operator: 'and', conditions: [TOMORROW] });
    const kept = buildEventsQueryCondition({ filter: { temporalFilter: 'TODAY' }, currentDate: NOW, timezone: ZONE }) as { conditions: QueryCondition[] };
    assert.equal((kept.conditions[0] as { operator: string }).operator, 'and');
    const alone = buildEventsQueryCondition({ filter: {}, headerTime: '2027-03-05', currentDate: NOW, timezone: ZONE });
    assert.deepEqual(alone, { operator: 'and', conditions: [buildHeaderTimeCondition('2027-03-05', NOW, ZONE)] });
  });

  it('expression branch: ANDed onto the compiled expression like the manual temporal filter', () => {
    const plain = buildEventsQueryCondition({ expression: EXPRESSION, currentDate: NOW, timezone: ZONE }) as QueryCondition;
    const withHeader = buildEventsQueryCondition({ expression: EXPRESSION, search: 'jazz', headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE });
    assert.deepEqual(withHeader, scopeFilterCondition([KEYWORD, TOMORROW], plain));
    const headerOnly = buildEventsQueryCondition({ expression: EXPRESSION, headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE });
    assert.deepEqual(headerOnly, scopeFilterCondition([TOMORROW], plain));
  });

  it('uses the real clock when no currentDate is given (a date far in the future is still a one-child or)', () => {
    const result = buildEventsQueryCondition({ expression: EXPRESSION, headerTime: '2999-01-01' }) as { conditions: QueryCondition[] };
    assert.ok(JSON.stringify(result).includes('"from":"2999-01-01"'));
  });
});

describe('headerTime in buildFeedQueryCondition (three branches)', () => {
  const base = { field: 'isFromSubscribedAccount', operator: 'eq', value: true };
  it('plain branch', () => {
    assert.deepEqual(buildFeedQueryCondition({ search: 'jazz', headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE }), {
      operator: 'and',
      conditions: [base, KEYWORD, TOMORROW],
    });
  });
  it('filter branch: the header value replaces the filter value', () => {
    assert.deepEqual(buildFeedQueryCondition({ filter: { temporalFilter: 'UPCOMING' }, headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE }), {
      operator: 'and',
      conditions: [base, TOMORROW],
    });
  });
  it('expression branch', () => {
    const inner = buildEventsQueryCondition({ expression: EXPRESSION, headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE }) as QueryCondition;
    assert.deepEqual(buildFeedQueryCondition({ expression: EXPRESSION, headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE }), scopeFilterCondition([base as QueryCondition], inner));
  });
});

describe('headerTime in buildAccountEventsQueryCondition (both branches)', () => {
  const profile = { field: 'socialMediaAccountProfileId', operator: 'in', value: ['p1'] };
  it('plain branch', () => {
    assert.deepEqual(buildAccountEventsQueryCondition({ search: 'jazz', types: [], categories: [], profileId: 'p1', headerTime: 'TOMORROW', currentDate: NOW, timezone: ZONE }), {
      operator: 'and',
      conditions: [profile, KEYWORD, TOMORROW],
    });
  });
  it('expression branch', () => {
    const inner = buildEventsQueryCondition({ expression: EXPRESSION, search: '', headerTime: 'TODAY', currentDate: NOW, timezone: ZONE }) as QueryCondition;
    assert.deepEqual(
      buildAccountEventsQueryCondition({ search: '', types: [], categories: [], profileId: 'p1', expression: EXPRESSION, headerTime: 'TODAY', currentDate: NOW, timezone: ZONE }),
      scopeFilterCondition([profile as QueryCondition], inner)
    );
  });
});

describe('the AI filter keyword node (Story 18.2, AC 1)', () => {
  it('compiles to the single textSearch leaf', async () => {
    const { compileFilterNodeToQueryCondition } = await import('../ai-event-filters/compile-filter-node.js');
    assert.deepEqual(compileFilterNodeToQueryCondition({ field: 'keyword', value: 'jazz' }, { currentDate: NOW, timezone: ZONE }), KEYWORD);
  });
});
