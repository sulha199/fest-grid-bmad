import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DISCOVERY_CONFIG } from './config.js';

test('DEFAULT_DISCOVERY_CONFIG is deeply frozen: a consumer cannot change the ranking in place', () => {
  assert.throws(() => {
    DEFAULT_DISCOVERY_CONFIG.points.FAVORITE = 99;
  }, TypeError);
  assert.throws(() => {
    (DEFAULT_DISCOVERY_CONFIG.slotsBuild as string[]).push('X');
  }, TypeError);
  assert.equal(Object.isFrozen(DEFAULT_DISCOVERY_CONFIG), true);
});
