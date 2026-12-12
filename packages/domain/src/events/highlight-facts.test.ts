import { test } from 'node:test';
import assert from 'node:assert';
import { HIGHLIGHT_PROGRAMME_LABEL, HIGHLIGHT_TIER_LABEL, cleanProgrammeItemName } from './highlight-facts.js';

test('the two list labels are the ones the owner chose', () => {
  assert.strictEqual(HIGHLIGHT_TIER_LABEL, 'Pilihan');
  assert.strictEqual(HIGHLIGHT_PROGRAMME_LABEL, 'Program');
});

test('cleanProgrammeItemName removes a leading or trailing sequence label and its separator', () => {
  const cases: Array<[string, string]> = [
    ['Day 3 - Opening Concert', 'Opening Concert'],
    ['Opening Concert Day 3', 'Opening Concert'],
    ['Opening Concert - Day 3', 'Opening Concert'],
    ['Hari ke-2: Seminar', 'Seminar'],
    ['Hari ke 2 Seminar', 'Seminar'],
    ['Hari 1 | Workshop', 'Workshop'],
    ['Sesi 4. Panel', 'Panel'],
    ['Panel (Sesi 4)', 'Panel'],
    ['Session 1: Keynote', 'Keynote'],
    ['Keynote #2', 'Keynote'],
    ['#2 Keynote', 'Keynote'],
    ['Day 1 - Sesi 2 - Keynote', 'Keynote'],
    ['  Plain   name ', 'Plain name'],
    ['Day 3', ''],
    ['', ''],
    ['Today 3', 'Today 3'],
  ];
  for (const [input, expected] of cases) assert.strictEqual(cleanProgrammeItemName(input), expected, input);
});
