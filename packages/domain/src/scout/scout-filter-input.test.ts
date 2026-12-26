import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventCategory, EventType } from '@festgrid/shared-types';
import type { ScoutFilterParts } from '@festgrid/shared-types';
import {
  keywordHasLetterOrDigit,
  normalizeScoutFilterParts,
  validateScoutFilterParts,
} from './scout-filter-input.js';

const base: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };
const withKeyword = (keyword: string | null): ScoutFilterParts => ({ ...base, keyword });
const withLocation = (location: unknown): ScoutFilterParts => ({ ...base, location: location as ScoutFilterParts['location'] });
const picked = (over: Record<string, unknown> = {}) => ({
  kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: { latitude: -6.2, longitude: 106.8 }, radiusMeters: 5000, ...over,
});

describe('keywordHasLetterOrDigit (AC 3)', () => {
  it('needs a letter or digit after the leading #', () => {
    for (const keyword of ['#', '# ', '%', '_', '%%', '#%', '#_ ', '   ']) {
      assert.equal(keywordHasLetterOrDigit(keyword), false, JSON.stringify(keyword));
    }
    for (const keyword of ['100%', '#tag', '#Jazz', 'jazz', '#7', 'café', '音楽', ' #x ']) {
      assert.equal(keywordHasLetterOrDigit(keyword), true, JSON.stringify(keyword));
    }
  });
});

describe('normalizeScoutFilterParts (AC 5)', () => {
  it('trims the keyword and turns an empty one into null', () => {
    assert.equal(normalizeScoutFilterParts(withKeyword('  jazz  ')).keyword, 'jazz');
    assert.equal(normalizeScoutFilterParts(withKeyword('   ')).keyword, null);
    assert.equal(normalizeScoutFilterParts(withKeyword('')).keyword, null);
    assert.equal(normalizeScoutFilterParts(withKeyword(null)).keyword, null);
  });

  it('removes repeats from types and categories, keeping the first occurrence order', () => {
    const out = normalizeScoutFilterParts({
      ...base,
      types: [EventType.WORKSHOP, EventType.PERFORMANCE, EventType.WORKSHOP],
      categories: [EventCategory.MUSIC, EventCategory.MUSIC, EventCategory.ARTS_AND_CULTURE],
    });
    assert.deepEqual(out.types, [EventType.WORKSHOP, EventType.PERFORMANCE]);
    assert.deepEqual(out.categories, [EventCategory.MUSIC, EventCategory.ARTS_AND_CULTURE]);
  });

  it('trims the label of a picked place and leaves other locations alone', () => {
    const out = normalizeScoutFilterParts(withLocation(picked({ label: '  Example Hall ' })));
    assert.equal((out.location as { label: string }).label, 'Example Hall');
    assert.deepEqual(normalizeScoutFilterParts(withLocation({ kind: 'CURRENT_POSITION', radiusMeters: 2000 })).location, { kind: 'CURRENT_POSITION', radiusMeters: 2000 });
    assert.equal(normalizeScoutFilterParts(base).location, null);
  });

  it('keeps a label that is not text as it is, so validation can reject it', () => {
    const out = normalizeScoutFilterParts(withLocation(picked({ label: 5 })));
    assert.equal((out.location as unknown as { label: unknown }).label, 5);
  });

  it('returns a new object, never changes its argument and is idempotent', () => {
    const input: ScoutFilterParts = {
      types: [EventType.WORKSHOP, EventType.WORKSHOP],
      categories: [],
      keyword: ' x ',
      time: 'TODAY',
      location: picked({ label: ' A ' }) as ScoutFilterParts['location'],
    };
    const snapshot = structuredClone(input);
    const once = normalizeScoutFilterParts(input);
    assert.deepEqual(input, snapshot);
    assert.notEqual(once, input);
    assert.notEqual(once.location, input.location);
    assert.notEqual(once.types, input.types);
    assert.deepEqual(normalizeScoutFilterParts(once), once);
  });
});

describe('validateScoutFilterParts (AC 5)', () => {
  it('returns [] for a filter that can be saved, one part is enough', () => {
    assert.deepEqual(validateScoutFilterParts({ ...base, types: [EventType.WORKSHOP] }), []);
    assert.deepEqual(validateScoutFilterParts({ ...base, categories: [EventCategory.MUSIC] }), []);
    assert.deepEqual(validateScoutFilterParts(withKeyword('jazz')), []);
    assert.deepEqual(validateScoutFilterParts({ ...base, time: 'THIS_MONTH' }), []);
    assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'CURRENT_POSITION', radiusMeters: 1000 })), []);
    assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 50000 })), []);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked())), []);
  });

  it('reports EMPTY_FILTER when nothing is filled, also for a blank keyword', () => {
    assert.deepEqual(validateScoutFilterParts(base), ['EMPTY_FILTER']);
    assert.deepEqual(validateScoutFilterParts(withKeyword('   ')), ['EMPTY_FILTER']);
  });

  it('normalizes first: a caller that did not normalize gets the same answer', () => {
    assert.deepEqual(validateScoutFilterParts(withKeyword(' jazz ')), []);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: '  ' }))), ['PLACE_INVALID']);
  });

  it('reports KEYWORD_INVALID for a keyword with no letter or digit', () => {
    for (const keyword of ['#', '# ', '%', '_', '%%']) {
      assert.deepEqual(validateScoutFilterParts(withKeyword(keyword)), ['KEYWORD_INVALID'], keyword);
    }
    assert.deepEqual(validateScoutFilterParts(withKeyword('100%')), []);
    assert.deepEqual(validateScoutFilterParts(withKeyword('#tag')), []);
  });

  it('reports KEYWORD_TOO_LONG above 100 code points (an emoji counts once)', () => {
    assert.deepEqual(validateScoutFilterParts(withKeyword('a'.repeat(100))), []);
    assert.deepEqual(validateScoutFilterParts(withKeyword('a'.repeat(101))), ['KEYWORD_TOO_LONG']);
    assert.deepEqual(validateScoutFilterParts(withKeyword('a' + '😀'.repeat(99))), []);
    assert.deepEqual(validateScoutFilterParts(withKeyword('a' + '😀'.repeat(100))), ['KEYWORD_TOO_LONG']);
  });

  it('reports both keyword issues, in the order of the list', () => {
    assert.deepEqual(validateScoutFilterParts(withKeyword('%'.repeat(101))), ['KEYWORD_INVALID', 'KEYWORD_TOO_LONG']);
  });

  it('reports RADIUS_OUT_OF_RANGE outside 1000..50000 or not an integer, whatever the kind', () => {
    for (const radiusMeters of [999, 50001, 1500.5, NaN, Infinity, 0, -1000]) {
      assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'CURRENT_POSITION', radiusMeters })), ['RADIUS_OUT_OF_RANGE'], String(radiusMeters));
      assert.deepEqual(validateScoutFilterParts(withLocation(picked({ radiusMeters }))), ['RADIUS_OUT_OF_RANGE'], String(radiusMeters));
    }
    for (const radiusMeters of [1000, 1001, 50000]) {
      assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'CURRENT_POSITION', radiusMeters })), []);
    }
    assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'CURRENT_POSITION', radiusMeters: '5000' })), ['RADIUS_OUT_OF_RANGE']);
  });

  it('reports PLACE_INVALID for a bad label (0, 200, 201 code points) or bad coordinates', () => {
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: '' }))), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: 'a' }))), []);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: 'a'.repeat(200) }))), []);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: 'a'.repeat(201) }))), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: '😀'.repeat(200) }))), []);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: '😀'.repeat(201) }))), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ label: 7 }))), ['PLACE_INVALID']);
    const at = (latitude: unknown, longitude: unknown) => withLocation(picked({ coordinates: { latitude, longitude } }));
    assert.deepEqual(validateScoutFilterParts(at(90, 180)), []);
    assert.deepEqual(validateScoutFilterParts(at(-90, -180)), []);
    assert.deepEqual(validateScoutFilterParts(at(90.01, 0)), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(at(-90.01, 0)), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(at(0, 180.01)), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(at(0, -180.01)), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(at(NaN, 0)), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(at(0, Infinity)), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(at('1', 0)), ['PLACE_INVALID']);
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ coordinates: undefined }))), ['PLACE_INVALID']);
  });

  it('reports LOCATION_SHAPE_INVALID for an unknown kind, a field the kind must not carry, or a saved location without an id', () => {
    assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'ANYWHERE', radiusMeters: 5000 })), ['LOCATION_SHAPE_INVALID']);
    for (const extra of [{ locationPreferenceId: 'x' }, { label: 'x' }, { coordinates: { latitude: 0, longitude: 0 } }]) {
      assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'CURRENT_POSITION', radiusMeters: 5000, ...extra })), ['LOCATION_SHAPE_INVALID']);
    }
    assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'CURRENT_POSITION', radiusMeters: 5000, label: null, coordinates: undefined, locationPreferenceId: null })), []);
    for (const extra of [{ label: 'x' }, { coordinates: { latitude: 0, longitude: 0 } }]) {
      assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-1', radiusMeters: 5000, ...extra })), ['LOCATION_SHAPE_INVALID']);
    }
    for (const locationPreferenceId of [null, '', '   ', undefined, 5]) {
      assert.deepEqual(validateScoutFilterParts(withLocation({ kind: 'SAVED_LOCATION', locationPreferenceId, radiusMeters: 5000 })), ['LOCATION_SHAPE_INVALID']);
    }
    assert.deepEqual(validateScoutFilterParts(withLocation(picked({ locationPreferenceId: 'loc-1' }))), ['LOCATION_SHAPE_INVALID']);
  });

  it('reports several issues in the order of the ScoutFilterIssue list and never LOCATION_NOT_FOUND', () => {
    const issues = validateScoutFilterParts({
      ...withKeyword('#'),
      location: picked({ label: '', radiusMeters: 5, locationPreferenceId: 'x' }) as ScoutFilterParts['location'],
    });
    assert.deepEqual(issues, ['KEYWORD_INVALID', 'RADIUS_OUT_OF_RANGE', 'PLACE_INVALID', 'LOCATION_SHAPE_INVALID']);
    assert.ok(!issues.includes('LOCATION_NOT_FOUND'));
  });
});
