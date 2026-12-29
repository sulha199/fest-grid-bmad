import { test } from 'node:test';
import assert from 'node:assert';
import { EventType } from '@festgrid/shared-types';
import { applyPublicServiceToTypes } from './apply-public-service-to-types.js';

const { PUBLIC_SERVICE, PROMOTION, OTHER, CIVIC } = EventType;

test('true adds PUBLIC_SERVICE at the end and removes no type', () => {
  assert.deepStrictEqual(applyPublicServiceToTypes([PROMOTION], true), [PROMOTION, PUBLIC_SERVICE]);
  assert.deepStrictEqual(applyPublicServiceToTypes([CIVIC, PROMOTION], true), [CIVIC, PROMOTION, PUBLIC_SERVICE]);
  assert.deepStrictEqual(applyPublicServiceToTypes([], true), [PUBLIC_SERVICE]);
});

test('OTHER stays when the type is added (append, no reorder)', () => {
  assert.deepStrictEqual(applyPublicServiceToTypes([OTHER], true), [OTHER, PUBLIC_SERVICE]);
});

test('the type is never duplicated', () => {
  assert.deepStrictEqual(applyPublicServiceToTypes([PUBLIC_SERVICE], true), [PUBLIC_SERVICE]);
  assert.deepStrictEqual(applyPublicServiceToTypes([PROMOTION, PUBLIC_SERVICE], true), [PROMOTION, PUBLIC_SERVICE]);
});

test('false, null, undefined and any non-boolean return the types unchanged', () => {
  for (const value of [false, null, undefined, 'true', 'false', 1, 0, {}, []]) {
    assert.deepStrictEqual(applyPublicServiceToTypes([PROMOTION], value), [PROMOTION]);
  }
  assert.deepStrictEqual(applyPublicServiceToTypes([], undefined), []);
});

test('a type already present is kept when the answer is false (the function only adds)', () => {
  assert.deepStrictEqual(applyPublicServiceToTypes([PUBLIC_SERVICE], false), [PUBLIC_SERVICE]);
});

test('the input is never mutated and the result is a new array', () => {
  const input = Object.freeze([PROMOTION]);
  const added = applyPublicServiceToTypes(input, true);
  const kept = applyPublicServiceToTypes(input, false);
  const present = applyPublicServiceToTypes(Object.freeze([PUBLIC_SERVICE]), true);
  assert.deepStrictEqual(input, [PROMOTION]);
  assert.notStrictEqual(kept, input);
  assert.notStrictEqual(added, input);
  assert.deepStrictEqual(present, [PUBLIC_SERVICE]);
});
