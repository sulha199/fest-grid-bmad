import test from 'node:test';
import * as assert from 'node:assert';
import { EventCategory, EventType } from '@festgrid/shared-types';
import { EVENT_CATEGORY_GOLDEN_CORPUS } from './event-category-golden-corpus.fixtures.js';

/**
 * Story 11.39 (AC 8): the OFFLINE structure test of the golden corpus (the live eval itself is opt-in and never a CI gate, AD-44 Rule 10). It
 * checks the shape only: ids are unique, every category and type named is a member of its enum, and the four type-axis fixtures are present.
 */
const types = new Set<string>(Object.values(EventType));
const categories = new Set<string>(Object.values(EventCategory));

test('fixture ids are unique and every fixture has a caption and a rationale', () => {
  const ids = EVENT_CATEGORY_GOLDEN_CORPUS.map((f) => f.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  for (const f of EVENT_CATEGORY_GOLDEN_CORPUS) {
    assert.ok(f.caption.trim() !== '' && f.rationale.trim() !== '', f.id);
  }
});

test('every category and type a fixture names is a member of its enum', () => {
  for (const f of EVENT_CATEGORY_GOLDEN_CORPUS) {
    for (const c of [...f.expected, ...f.mustNotInclude]) assert.ok(categories.has(c), `${f.id}: ${c}`);
    for (const t of [...(f.expectedTypes ?? []), ...(f.mustNotIncludeTypes ?? [])]) assert.ok(types.has(t), `${f.id}: ${t}`);
  }
});

test('no fixture expects and forbids the same type or category', () => {
  for (const f of EVENT_CATEGORY_GOLDEN_CORPUS) {
    assert.deepStrictEqual(f.expected.filter((c) => f.mustNotInclude.includes(c)), [], f.id);
    assert.deepStrictEqual((f.expectedTypes ?? []).filter((t) => (f.mustNotIncludeTypes ?? []).includes(t)), [], f.id);
  }
});

test('the four Story 11.39 type-axis fixtures are present with the expected types', () => {
  const byId = new Map(EVENT_CATEGORY_GOLDEN_CORPUS.map((f) => [f.id, f]));
  assert.deepStrictEqual(byId.get('22-sim-service-notice')?.expectedTypes, [EventType.PUBLIC_SERVICE]);
  assert.deepStrictEqual(byId.get('23-road-closure-notice')?.expectedTypes, [EventType.PUBLIC_SERVICE]);
  assert.deepStrictEqual(byId.get('24-vehicle-tax-discount')?.expectedTypes, [EventType.PROMOTION, EventType.PUBLIC_SERVICE]);
  assert.deepStrictEqual(byId.get('25-town-hall')?.expectedTypes, [EventType.CIVIC]);
  assert.deepStrictEqual(byId.get('25-town-hall')?.mustNotIncludeTypes, [EventType.PUBLIC_SERVICE]);
});

test('the fixtures that existed before Story 11.39 have no type axis (their second call is not run)', () => {
  const withAxis = EVENT_CATEGORY_GOLDEN_CORPUS.filter((f) => f.expectedTypes || f.mustNotIncludeTypes).map((f) => f.id);
  assert.deepStrictEqual(withAxis, ['22-sim-service-notice', '23-road-closure-notice', '24-vehicle-tax-discount', '25-town-hall']);
});
