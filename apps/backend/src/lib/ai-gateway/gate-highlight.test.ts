import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import { deriveCardLines } from './gate-highlight.js';

// Invented events only. The card line is the first entry of the production composer's ladder, derived with no database.
const schedule = (date: string, extra: object = {}) => ({ isMainSchedule: true, eventStartDate: date, ...extra });
const event = (name: string, types: string[], schedules: object[], extra: object = {}): GeminiEventPayload =>
  ({ eventName: name, types, categories: ['OTHER'], schedules, confidenceScore: 0.9, ...extra }) as unknown as GeminiEventPayload;

test('a prize, performers, a free entry and a tier list each produce their own card kind', () => {
  const lines = deriveCardLines(
    [
      event('Event A', ['COMPETITION'], [schedule('2026-12-10')], { prizes: [{ kind: 'MONEY', value: 'Rp 5.000.000', isTotal: true }] }),
      event('Event B', ['PERFORMANCE'], [schedule('2026-12-11', { performers: ['Band X'] })]),
    ],
    { caption: 'made up', stageWrites: false }
  );
  assert.deepEqual(lines, [
    { kind: 'PRIZE', text: 'Total hadiah: Rp 5.000.000' },
    { kind: 'PERFORMERS', text: 'Penampil: Band X' },
  ]);
  const tiers = [{ label: 'Early', kind: 'VARIANT', audience: 'PUBLIC', lowConfidence: false }, { label: 'Regular', kind: 'VARIANT', audience: 'PUBLIC', lowConfidence: false }];
  assert.deepEqual(deriveCardLines([event('Event C', ['PERFORMANCE'], [schedule('2026-12-12')], { eventTiers: tiers })], { caption: 'x', stageWrites: true }), [{ kind: 'TIERS', text: 'Pilihan (2): Early, Regular' }]);
});

test('"is free" counts only with a free cue in the caption (as in production), and an event with no facts shows no card', () => {
  const free = event('Event D', ['FESTIVAL'], [schedule('2026-12-14')], { isFree: true });
  assert.deepEqual(deriveCardLines([free], { caption: 'Event D, gratis for everyone', stageWrites: true }), [{ kind: 'FREE', text: 'Gratis masuk' }]);
  assert.deepEqual(deriveCardLines([free], { caption: 'no cue here', stageWrites: true }), [null]);
  assert.deepEqual(deriveCardLines([], { caption: 'x', stageWrites: true }), []);
});
