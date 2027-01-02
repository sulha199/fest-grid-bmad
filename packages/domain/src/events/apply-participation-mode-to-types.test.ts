import { test } from 'node:test';
import assert from 'node:assert';
import { EventType } from '@festgrid/shared-types';
import { applyParticipationModeToTypes } from './apply-participation-mode-to-types.js';

const { ACTIVITY, COMPETITION, MARKET } = EventType;

test('move makes the event ACTIVITY and removes COMPETITION, keeping the other types', () => {
  assert.deepStrictEqual(applyParticipationModeToTypes([COMPETITION, MARKET], 'move'), [MARKET, ACTIVITY]);
  assert.deepStrictEqual(applyParticipationModeToTypes([], 'move'), [ACTIVITY]);
  assert.deepStrictEqual(applyParticipationModeToTypes([ACTIVITY], 'move'), [ACTIVITY]);
});

test('compete makes the event COMPETITION and never ACTIVITY', () => {
  assert.deepStrictEqual(applyParticipationModeToTypes([ACTIVITY], 'compete'), [COMPETITION]);
  assert.deepStrictEqual(applyParticipationModeToTypes([COMPETITION], 'compete'), [COMPETITION]);
});

test('any other mode, or none, leaves the types as they are', () => {
  for (const mode of ['enjoy', 'learn', 'spend', 'other', undefined, null]) {
    assert.deepStrictEqual(applyParticipationModeToTypes([COMPETITION], mode), [COMPETITION]);
  }
});
