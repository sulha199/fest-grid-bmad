import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  LAYER2_ANSWER_FORMAT,
  answersDirAllowed,
  canonicalAnswerJson,
  clampAnswer,
  defaultAnswersDir,
  insideRepositoryUnprotected,
  isInsideRepository,
  isLayer2Answer,
  readAnswers,
  readOneAnswer,
  readSkipMarker,
  writeAnswer,
  writeSkipMarker,
  type Layer2Answer,
} from './layer2-answer.js';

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

test('clampAnswer cuts every over-cap string and list so the answer is valid again, and changes nothing else', () => {
  const big = answer();
  const event = big.events[0];
  event.eventName = 'N'.repeat(400);
  event.coreEventName = 'C'.repeat(200);
  event.prizes[0].value = 'P'.repeat(300);
  event.promos[0].conditions = 'Q'.repeat(900);
  event.inclusions = Array.from({ length: 40 }, () => 'I'.repeat(250));
  event.eventTiers[0].label = 'L'.repeat(300);
  event.eventTiers[0].conditions = 'K'.repeat(900);
  event.schedules[0].performers = Array.from({ length: 70 }, () => 'B'.repeat(400));
  assert.equal(isLayer2Answer(big), false);
  const clamped = clampAnswer(big);
  assert.equal(isLayer2Answer(clamped), true);
  assert.equal(clamped.events[0].inclusions.length, 30);
  assert.equal(clamped.events[0].schedules[0].performers.length, 50);
  assert.deepEqual(clampAnswer(answer()), answer(), 'an answer inside the caps is unchanged');
  const many = { ...answer(), events: Array.from({ length: 60 }, () => answer().events[0]) };
  assert.equal(clampAnswer(many).events.length, 50);
});

test('clampAnswer cuts on code points: an emoji across the cap never leaves a lone surrogate', () => {
  const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  const smile = '\u{1F600}';
  const big = answer();
  const event = big.events[0];
  // 199 letters then an emoji (2 UTF-16 units, 1 code point): a unit cut at 200 would end in a lone high surrogate.
  event.prizes[0].value = `${'P'.repeat(199)}${smile}${'P'.repeat(5)}`;
  event.promos[0].conditions = `${'Q'.repeat(499)}${smile}${'Q'.repeat(5)}`;
  event.eventTiers[0].label = `${'L'.repeat(199)}${smile}${'L'.repeat(5)}`;
  event.inclusions = [`${'I'.repeat(199)}${smile}${smile}`];
  event.schedules[0].performers = [`${'B'.repeat(299)}${smile}${smile}`];
  event.eventName = `${'N'.repeat(299)}${smile}${smile}`;
  const clamped = clampAnswer(big);
  assert.equal(isLayer2Answer(clamped), true);
  assert.equal(lone.test(JSON.stringify(clamped)), false, 'no lone surrogate in any value');
  assert.equal(canonicalAnswerJson(clamped).includes('\\ud83d"'), false, 'no escaped lone high surrogate in the file');
  assert.equal(Array.from(clamped.events[0].prizes[0].value).length, 200);
  assert.equal(clamped.events[0].prizes[0].value.endsWith(smile), true, 'the emoji at the boundary is kept whole');
  assert.equal(clamped.events[0].inclusions[0].endsWith(smile), true);
  assert.equal(Array.from(clamped.events[0].eventName).length, 300);
});

test('a stale temp file of an earlier run cannot make the write fail', () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, `${POST_A}.json.${process.pid}.tmp`), 'stale');
  assert.doesNotThrow(() => writeAnswer(dir, answer()));
  assert.equal(readOneAnswer(dir, POST_A)?.postId, POST_A);
});

test('the default answers folder is one place, never the working directory; a first segment of two dots is still inside the repository', () => {
  const root = path.join(os.tmpdir(), 'repo-root-fixture');
  assert.equal(defaultAnswersDir({}, root), path.join(root, 'apps', 'backend', '.layer2-answers'));
  assert.equal(defaultAnswersDir({ LAYER2_ANSWERS_DIR: ' ' }, root), path.join(root, 'apps', 'backend', '.layer2-answers'));
  assert.equal(defaultAnswersDir({ LAYER2_ANSWERS_DIR: path.join(os.tmpdir(), 'elsewhere') }, root), path.join(os.tmpdir(), 'elsewhere'));
  assert.equal(isInsideRepository(path.join(root, '..x', 'a'), root), true, 'a folder named ..x is inside');
  assert.equal(isInsideRepository(path.join(root, '..', 'sibling'), root), false);
  assert.equal(isInsideRepository(root, root), false);
  assert.equal(answersDirAllowed(path.join(root, '..x'), root), false);
  assert.equal(answersDirAllowed(path.join(root, 'src', 'answers'), root), false);
  assert.equal(answersDirAllowed(path.join(root, 'apps', 'backend', '.layer2-answers'), root), true);
  assert.equal(answersDirAllowed(path.join(root, 'x', 'private', 'a'), root), true);
  assert.equal(answersDirAllowed(path.join(root, '..', 'outside'), root), true);
  assert.equal(insideRepositoryUnprotected(path.join(root, '..x', 'file.tsv'), root), true);
  assert.equal(insideRepositoryUnprotected(path.join(root, 'private', 'file.tsv'), root), false);
  assert.equal(insideRepositoryUnprotected(path.join(root, '..', 'file.tsv'), root), false);
});

test('a skip marker is read back, is not an answer, and a damaged one reads as none', () => {
  const dir = tempDir();
  writeSkipMarker(dir, POST_A, 'no-input', '2031-01-01T00:00:00.000Z');
  assert.equal(readSkipMarker(dir, POST_A), 'no-input');
  assert.equal(readSkipMarker(dir, POST_B), null);
  assert.deepEqual(readAnswers(dir), { answers: [], malformed: 0 }, 'a marker is not an answer file');
  fs.writeFileSync(path.join(dir, `${POST_B}.skip`), '{"postId":"other","reason":"no-input"}');
  assert.equal(readSkipMarker(dir, POST_B), null);
  fs.writeFileSync(path.join(dir, `${POST_B}.skip`), 'not json');
  assert.equal(readSkipMarker(dir, POST_B), null);
});
