import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { LAYER2_ANSWER_FORMAT, canonicalAnswerJson, isLayer2Answer, readAnswers, readOneAnswer, writeAnswer, type Layer2Answer } from './layer2-answer.js';

// Made-up fixtures only.
const POST_A = '00000000-0000-4000-8000-00000000000a';
const POST_B = '00000000-0000-4000-8000-00000000000b';

function answer(postId = POST_A): Layer2Answer {
  return {
    format: LAYER2_ANSWER_FORMAT,
    postId,
    readAt: '2031-01-01T00:00:00.000Z',
    read: { caption: true, imagesRead: 1, imagesAvailable: 2, childrensData: false, curator: false, partial: true },
    events: [
      {
        eventName: 'Fictional Fest',
        startDates: ['2031-02-01'],
        coreEventName: 'Fictional Fest',
        activityType: 'NONE',
        prizes: [{ kind: 'OTHER', value: 'Trophy', isTotal: false }],
        promos: [{ kind: 'OTHER', value: 'Promo', conditions: 'Code' }],
        inclusions: ['Medal'],
        isFree: true,
        eventTiers: [{ label: 'Early', kind: 'VARIANT', audience: 'PUBLIC', price: 10, lowConfidence: false }],
        schedules: [{ eventStartDate: '2031-02-01', title: null, performers: ['Alpha'] }],
      },
    ],
  };
}

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'layer2-answer-test-'));
}

test('a valid answer round trips and the bytes are canonical', () => {
  const dir = tempDir();
  try {
    writeAnswer(dir, answer());
    assert.deepEqual(readOneAnswer(dir, POST_A), answer());
    const reordered = Object.fromEntries(Object.entries(answer()).reverse()) as unknown as Layer2Answer;
    assert.equal(canonicalAnswerJson(reordered), canonicalAnswerJson(answer()));
    assert.deepEqual(fs.readdirSync(dir), [`${POST_A}.json`], 'no temp file is left');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an unknown key, a wrong version and a bad post id are refused', () => {
  assert.equal(isLayer2Answer({ ...answer(), caption: 'x' }), false);
  assert.equal(isLayer2Answer({ ...answer(), format: 2 }), false);
  assert.equal(isLayer2Answer({ ...answer(), postId: '../x' }), false);
  const withUrl = answer();
  (withUrl.events[0] as unknown as Record<string, unknown>).url = 'https://example.invalid';
  assert.equal(isLayer2Answer(withUrl), false);
});

test('writeAnswer refuses an invalid answer and writes nothing', () => {
  const dir = tempDir();
  try {
    assert.throws(() => writeAnswer(dir, { ...answer(), format: 9 } as never));
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed write leaves no partial file', () => {
  const dir = tempDir();
  try {
    fs.mkdirSync(path.join(dir, `${POST_A}.json`)); // the rename target is a directory: the rename fails
    assert.throws(() => writeAnswer(dir, answer()));
    assert.deepEqual(fs.readdirSync(dir), [`${POST_A}.json`]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('readAnswers sorts by post id and counts truncated, wrong-version and mismatched files', () => {
  const dir = tempDir();
  try {
    writeAnswer(dir, answer(POST_B));
    writeAnswer(dir, answer(POST_A));
    fs.writeFileSync(path.join(dir, '00000000-0000-4000-8000-00000000000c.json'), '{"format":1,');
    fs.writeFileSync(path.join(dir, '00000000-0000-4000-8000-00000000000d.json'), JSON.stringify({ ...answer(), format: 2 }));
    fs.writeFileSync(path.join(dir, '00000000-0000-4000-8000-00000000000e.json'), canonicalAnswerJson(answer(POST_A)));
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'ignored');
    const result = readAnswers(dir);
    assert.deepEqual(result.answers.map((a) => a.postId), [POST_A, POST_B]);
    assert.equal(result.malformed, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing folder reads as empty', () => {
  assert.deepEqual(readAnswers(path.join(os.tmpdir(), 'layer2-answer-test-does-not-exist')), { answers: [], malformed: 0 });
});

test('values outside the domain enums and caps are refused', () => {
  const bad = (change: (a: Layer2Answer) => void): boolean => {
    const copy = JSON.parse(JSON.stringify(answer())) as Layer2Answer;
    change(copy);
    return isLayer2Answer(copy);
  };
  assert.equal(bad(() => undefined), true);
  assert.equal(bad((a) => { (a.events[0] as { activityType: string }).activityType = 'BOGUS'; }), false);
  assert.equal(bad((a) => { (a.events[0].prizes[0] as { kind: string }).kind = 'ZZZ'; }), false);
  assert.equal(bad((a) => { (a.events[0].promos[0] as { kind: string }).kind = 'ZZZ'; }), false);
  assert.equal(bad((a) => { (a.events[0].eventTiers[0] as { kind: string }).kind = '??'; }), false);
  assert.equal(bad((a) => { (a.events[0].eventTiers[0] as { audience: string }).audience = '??'; }), false);
  assert.equal(bad((a) => { a.events[0].coreEventName = 'x'.repeat(121); }), false);
  assert.equal(bad((a) => { a.events[0].inclusions = ['x'.repeat(201)]; }), false);
  assert.equal(bad((a) => { a.events[0].schedules[0].performers = Array.from({ length: 51 }, () => 'P'); }), false);
});
