import { test } from 'node:test';
import assert from 'node:assert';
import { deriveCoreEventName } from './derive-core-event-name.js';

const derive = (name: string | null | undefined) => deriveCoreEventName(name);

test('each cue sets its activity type and is removed from the name (made-up names)', () => {
  const table: Array<[string, string, string]> = [
    ['Zeta Run Race Pack Collection', 'Zeta Run', 'RACE_PACK_COLLECTION'],
    ['Zeta Run Racepack', 'Zeta Run', 'RACE_PACK_COLLECTION'],
    ['Pengambilan Race Pack Zeta Run', 'Zeta Run', 'RACE_PACK_COLLECTION'],
    ['Zeta Run Technical Meeting', 'Zeta Run', 'TECHNICAL_MEETING'],
    ['Zeta Run Awarding', 'Zeta Run', 'AWARDING'],
    ['Zeta Run Announcement', 'Zeta Run', 'ANNOUNCEMENT'],
    ['Pengumuman Zeta Run', 'Zeta Run', 'ANNOUNCEMENT'],
    ['Zeta Run Registration', 'Zeta Run', 'REGISTRATION'],
    ['Pendaftaran Zeta Run', 'Zeta Run', 'REGISTRATION'],
    ['Zeta Run Bib Transfer', 'Zeta Run', 'OTHER'],
  ];
  for (const [name, core, type] of table) {
    assert.deepStrictEqual(derive(name), { coreEventName: core, activityType: type }, name);
  }
});

test('two cues: the first listed type wins and both words are removed', () => {
  assert.deepStrictEqual(derive('Zeta Run Registration Race Pack'), { coreEventName: 'Zeta Run', activityType: 'RACE_PACK_COLLECTION' });
  assert.deepStrictEqual(derive('Zeta Run Awarding Announcement'), { coreEventName: 'Zeta Run', activityType: 'AWARDING' });
});

test('no cue: the whole name and no type (never NONE)', () => {
  assert.deepStrictEqual(derive('Zeta Run 2026'), { coreEventName: 'Zeta Run 2026', activityType: null });
});

test('a name that is only cue words has no core name but keeps the type', () => {
  assert.deepStrictEqual(derive('Race Pack Collection'), { coreEventName: null, activityType: 'RACE_PACK_COLLECTION' });
});

test('day numbers and one trailing parenthesis are removed and set no type', () => {
  assert.deepStrictEqual(derive('Zeta Fest Day 2'), { coreEventName: 'Zeta Fest', activityType: null });
  assert.deepStrictEqual(derive('Zeta Fest Hari 3'), { coreEventName: 'Zeta Fest', activityType: null });
  assert.deepStrictEqual(derive('Race Pack (Day 1)'), { coreEventName: null, activityType: 'RACE_PACK_COLLECTION' });
  assert.deepStrictEqual(derive('Zeta Fest Day 2 (Hall B)'), { coreEventName: 'Zeta Fest', activityType: null });
});

test('review 2026-12-18: no cue keeps a trailing parenthesis; bare rpc and early bird are no cues', () => {
  assert.deepStrictEqual(derive('Zeta Run (5K)'), { coreEventName: 'Zeta Run (5K)', activityType: null });
  assert.deepStrictEqual(derive('Zeta Run (10K)'), { coreEventName: 'Zeta Run (10K)', activityType: null });
  assert.deepStrictEqual(derive('RPC Fun Run'), { coreEventName: 'RPC Fun Run', activityType: null });
  assert.deepStrictEqual(derive('Early Bird Festival'), { coreEventName: 'Early Bird Festival', activityType: null });
});

test('case-insensitive, whole words only, separators trimmed', () => {
  assert.deepStrictEqual(derive('ZETA RUN - RACE PACK'), { coreEventName: 'ZETA RUN', activityType: 'RACE_PACK_COLLECTION' });
  assert.deepStrictEqual(derive(': | Zeta Run / Awarding ,'), { coreEventName: 'Zeta Run', activityType: 'AWARDING' });
  assert.deepStrictEqual(derive('Surpcard Fest'), { coreEventName: 'Surpcard Fest', activityType: null });
  assert.deepStrictEqual(derive('Preregistrations'), { coreEventName: 'Preregistrations', activityType: null });
});

test('the 120-character cap, a lone surrogate, blank and non-string input', () => {
  assert.strictEqual(derive('A'.repeat(200)).coreEventName?.length, 120);
  assert.strictEqual(derive('Zeta \ud83d Run').coreEventName, 'Zeta Run'.replace('Zeta Run', 'Zeta  Run'.replace('  ', ' ')));
  assert.deepStrictEqual(derive('   '), { coreEventName: null, activityType: null });
  assert.deepStrictEqual(derive(null), { coreEventName: null, activityType: null });
  assert.deepStrictEqual(derive(undefined), { coreEventName: null, activityType: null });
});
