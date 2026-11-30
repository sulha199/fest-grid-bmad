import { test } from 'node:test';
import assert from 'node:assert';
import { classifyEventStages, classifyStage, TITLE_RULE_STAGES } from './classify-stage.js';

test('a null, undefined, empty or whitespace title is the default event', () => {
  assert.strictEqual(classifyStage({ title: null, startDate: null, endDate: null }), 'event');
  assert.strictEqual(classifyStage({ title: undefined as unknown as null, startDate: null, endDate: null }), 'event');
  assert.strictEqual(classifyStage({ title: '', startDate: '2026-12-01', endDate: null }), 'event');
  assert.strictEqual(classifyStage({ title: '   ', startDate: '2026-12-01', endDate: null }), 'event');
});

test('start date: null, empty or whitespace is not one date', () => {
  for (const startDate of [null, '', '   ']) {
    assert.deepStrictEqual(classifyEventStages([{ title: 'Presale 2', startDate, endDate: null }]), ['registration']);
    assert.deepStrictEqual(classifyEventStages([{ title: 'Presale 2', startDate, endDate: startDate }]), ['registration']);
  }
});

test('end date: null, empty, same day, same day with a time suffix are one date; another day is not', () => {
  const start = '2026-12-01';
  const stageFor = (startDate: string, endDate: string | null) => classifyEventStages([{ title: 'Presale 2', startDate, endDate }])[0];
  assert.strictEqual(stageFor(start, null), 'event');
  assert.strictEqual(stageFor(start, ''), 'event');
  assert.strictEqual(stageFor(start, '   '), 'event');
  assert.strictEqual(stageFor(start, '2026-12-01'), 'event');
  assert.strictEqual(stageFor('2026-12-01T20:00:00Z', '2026-12-01'), 'event');
  assert.strictEqual(stageFor(start, '2026-12-02'), 'registration');
  assert.strictEqual(stageFor(start, '2026-12-01T20:00:00Z'), 'event');
});

test('classifyEventStages: a null or empty title is event and blocks the promotion of a ticket-sale row', () => {
  const one = { startDate: '2026-12-01', endDate: null };
  assert.deepStrictEqual(classifyEventStages([{ title: null, ...one }]), ['event']);
  assert.deepStrictEqual(classifyEventStages([{ title: 'Presale 2', ...one }, { title: null, ...one }]), ['registration', 'event']);
  assert.deepStrictEqual(classifyEventStages([{ title: undefined as unknown as null, ...one }, { title: '', ...one }]), ['event', 'event']);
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
