import test from 'node:test';
import * as assert from 'node:assert';
import { activityPairs, distanceToSpan, formatActivity, isLogisticsByName } from './measure-event-group-activity-window.js';
import type { SeriesEvent } from './measure-event-group-series-gaps.js';

// Epic 13 local POC, step 4: fictional rows, pure functions (the reader is covered by the step 3 test).
function fake(id: string, over: Partial<SeriesEvent>): SeriesEvent {
  return { id, name: id, key: 'zorbel run', stub: false, postId: `post-${id}`, accountId: 'a', url: null, createdAt: new Date('2090-01-01'), start: '2090-03-10', end: '2090-03-11', place: null, activity: null, ...over };
}

test('the distance is 0 inside the span, negative before it and positive after it', () => {
  assert.deepStrictEqual(['2090-03-08', '2090-03-10', '2090-03-11', '2090-03-20'].map((d) => distanceToSpan(d, '2090-03-10', '2090-03-11')), [-2, 0, 0, 9]);
});

test('takes the nearest main event of the same account with a contained key and no activity type', () => {
  const list = [
    fake('main', {}),
    fake('far', { start: '2090-09-01', end: '2090-09-01', activity: 'NONE' }),
    fake('other-account', { accountId: 'b', start: '2090-03-08', end: '2090-03-08' }),
    fake('stub-main', { stub: true, start: '2090-03-08', end: '2090-03-08' }),
    fake('side', { activity: 'SIDE_ACTIVITY', start: '2090-03-08', end: '2090-03-08' }),
    fake('pack', { activity: 'RACE_PACK_COLLECTION', key: 'zorbel run race pack', start: '2090-03-08' }),
    fake('lonely', { activity: 'AWARDING', key: 'quillon cup' }),
    fake('stub-pack', { activity: 'RACE_PACK_COLLECTION', stub: true }),
  ];
  assert.deepStrictEqual(activityPairs(list).map((p) => [p.activity.id, p.main.id, p.distance, p.candidates]), [['pack', 'main', -2, 2]]);
  const lines = formatActivity(list);
  assert.strictEqual(lines[0], 'RACE_PACK_COLLECTION: 2 events (stubs 1, no date 0), with a main candidate 1');
  assert.strictEqual(lines[5], 'pairs (nearest candidate): 1; same post 0; more than one candidate 1');
  assert.match(lines[6], /1-7 before: 1, inside: 0/);
});

test('by name, a logistics event without a type pairs with a main event that does not read as logistics', () => {
  const list = [
    fake('main', { name: 'Zorbel Run' }),
    fake('tm', { name: 'Zorbel Run Technical Meeting', key: 'zorbel run technical meeting', start: '2090-03-08', end: '2090-03-08' }),
    fake('rpc', { name: 'Zorbel Run Racepack Collection', key: 'zorbel run racepack collection', start: '2090-03-09', end: '2090-03-09' }),
  ];
  assert.deepStrictEqual(activityPairs(list, isLogisticsByName).map((p) => [p.activity.id, p.main.id, p.distance]), [['tm', 'main', -2], ['rpc', 'main', -1]]);
});
