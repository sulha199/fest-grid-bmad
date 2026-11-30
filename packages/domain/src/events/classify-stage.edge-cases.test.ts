import { test } from 'node:test';
import assert from 'node:assert';
import { classifyStage, TITLE_RULE_STAGES } from './classify-stage.js';

test('a null, undefined, empty or whitespace title is the default event', () => {
  assert.strictEqual(classifyStage({ title: null, startDate: null, endDate: null }), 'event');
  assert.strictEqual(classifyStage({ title: undefined as unknown as null, startDate: null, endDate: null }), 'event');
  assert.strictEqual(classifyStage({ title: '', startDate: '2026-12-01', endDate: null }), 'event');
  assert.strictEqual(classifyStage({ title: '   ', startDate: '2026-12-01', endDate: null }), 'event');
});

test('start date: null, empty or whitespace is not one date', () => {
  for (const startDate of [null, '', '   ']) {
    assert.strictEqual(classifyStage({ title: 'Presale 2', startDate, endDate: null }), 'registration');
    assert.strictEqual(classifyStage({ title: 'Presale 2', startDate, endDate: startDate }), 'registration');
  }
});

test('end date: null, empty, same day, same day with a time suffix are one date; another day is not', () => {
  const start = '2026-12-01';
  assert.strictEqual(classifyStage({ title: 'Presale 2', startDate: start, endDate: null }), 'event');
  assert.strictEqual(classifyStage({ title: 'Presale 2', startDate: start, endDate: '' }), 'event');
  assert.strictEqual(classifyStage({ title: 'Presale 2', startDate: start, endDate: '   ' }), 'event');
  assert.strictEqual(classifyStage({ title: 'Presale 2', startDate: start, endDate: '2026-12-01' }), 'event');
  assert.strictEqual(classifyStage({ title: 'Presale 2', startDate: '2026-12-01T20:00:00Z', endDate: '2026-12-01' }), 'event');
  assert.strictEqual(classifyStage({ title: 'Presale 2', startDate: start, endDate: '2026-12-02' }), 'registration');
  assert.strictEqual(classifyStage({ title: 'Presale 2', startDate: start, endDate: '2026-12-01T20:00:00Z' }), 'event');
});

test('the dates never change a title the rule does not call registration', () => {
  for (const [startDate, endDate] of [
    [null, null],
    ['2026-12-01', null],
    ['2026-12-01', '2026-12-05'],
  ] as const) {
    assert.strictEqual(classifyStage({ title: 'Webinar', startDate, endDate }), 'event');
    assert.strictEqual(classifyStage({ title: 'Race Collection', startDate, endDate }), 'preparation');
    assert.strictEqual(classifyStage({ title: 'Winner Announcement', startDate, endDate }), 'announcement');
    assert.strictEqual(classifyStage({ title: 'Open Call', startDate, endDate }), 'submission');
  }
});

test('the function never returns "other" and TITLE_RULE_STAGES holds the five values', () => {
  assert.deepStrictEqual([...TITLE_RULE_STAGES], ['event', 'registration', 'submission', 'announcement', 'preparation']);
  assert.ok(!(TITLE_RULE_STAGES as readonly string[]).includes('other'));
  for (const title of [null, '', 'Presale', 'Check-in', 'Pengumuman', 'Open Call', 'Konser']) {
    assert.ok(TITLE_RULE_STAGES.includes(classifyStage({ title, startDate: null, endDate: null })));
  }
});
