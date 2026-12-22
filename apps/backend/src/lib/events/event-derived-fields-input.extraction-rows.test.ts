import test from 'node:test';
import * as assert from 'node:assert';
import { buildStoredRowsForExtraction } from './event-derived-fields-input.js';

// Story 11.2 (AC 16): the stored-shaped rows of an extraction that is not stored yet, shared by the moderator preview and the replay gate.
// Made-up names and dates only.

test('buildStoredRowsForExtraction: the position stands in for the id, defaults are filled, a row with no start date is dropped', () => {
  const { event, rows } = buildStoredRowsForExtraction(
    ['PERFORMANCE'],
    [{ title: 'Show A', eventStartDate: '2090-02-01', performers: ['Band A'], ticketPrice: 'Rp 50.000' }, { title: 'No date' }, { eventStartDate: '2090-02-03', stage: 'registration' }],
    { activityType: 'NONE', isFree: true, prizes: [{ kind: 'MONEY', value: 'Rp 1' }], eventTiers: [{ label: 'A' }] }
  );
  assert.deepStrictEqual(rows.map((r) => r.id), ['0000', '0002']);
  assert.deepStrictEqual(rows[0], { id: '0000', stage: 'event', title: 'Show A', eventStartDate: '2090-02-01', eventEndDate: null, eventStartTime: null, performers: ['Band A'], ticketPrice: 'Rp 50.000' });
  assert.strictEqual(rows[1]!.stage, 'registration');
  assert.deepStrictEqual([event.types, event.activityType, event.isFree, event.inclusions, event.registrationAudience], [['PERFORMANCE'], 'NONE', true, null, null]);
  assert.deepStrictEqual(event.eventTiers, [{ label: 'A' }]);
});

test('buildStoredRowsForExtraction: no types, no facts and no schedules are safe', () => {
  const { event, rows } = buildStoredRowsForExtraction(undefined, []);
  assert.deepStrictEqual(rows, []);
  assert.deepStrictEqual(event, { types: null, activityType: null, prizes: null, promos: null, inclusions: null, isFree: null, registrationAudience: null, eventTiers: null });
});
