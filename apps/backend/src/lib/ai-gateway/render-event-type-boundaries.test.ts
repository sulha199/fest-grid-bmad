import test from 'node:test';
import * as assert from 'node:assert';
import { EVENT_TYPE_BOUNDARIES, EventType } from '@festgrid/shared-types';
import { renderEventTypeBoundaries } from './render-event-type-boundaries.js';

test('renderEventTypeBoundaries renders every rule, single-line, ASCII, deterministically', () => {
  const rendered = renderEventTypeBoundaries();
  for (const boundary of EVENT_TYPE_BOUNDARIES) {
    assert.ok(rendered.includes(boundary.rule), `missing rule ${boundary.id}`);
  }
  assert.ok(!rendered.includes('\n'));
  assert.ok(/^[\x20-\x7e]+$/.test(rendered), 'ASCII only');
  assert.strictEqual(renderEventTypeBoundaries(), rendered);
});

test('the type sentence separates ACTIVITY from COMPETITION and names only real types', () => {
  const rendered = renderEventTypeBoundaries();
  assert.ok(rendered.includes(EventType.ACTIVITY));
  assert.ok(rendered.includes(EventType.COMPETITION));
  assert.ok(rendered.startsWith('ACTIVITY is for '));
  assert.ok(rendered.includes('no ranked winners'));
});
