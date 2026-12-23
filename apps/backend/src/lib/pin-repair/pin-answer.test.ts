import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { LocationDetails } from '@festgrid/shared-types';
import {
  DEFAULT_PIN_ANSWERS_DIR,
  PIN_ANSWER_FORMAT,
  answerPath,
  buildPinQueryTuple,
  parsePinAnswer,
  pinAnswersDir,
  insideRepositoryOutsidePrivate,
  pinAnswersDirAllowed,
  pinQueryKey,
  readPinAnswer,
  readPinAnswers,
  serializePinAnswer,
  writePinAnswer,
  type PinAnswer,
} from './pin-answer.js';

// Made-up places only.
const DETAILS: LocationDetails = { coordinates: { latitude: -7.123456, longitude: 110.654321 }, city: 'Kota Contohan', formattedAddress: 'Gedung Fiktif' };
const DEFAULT_LOCATION: LocationDetails = { coordinates: { latitude: -7.11111111, longitude: 110.22222222 }, countryCode: 'id' };

function row(text: string | null, keywords: string[] | null = null, accountDefaultLocation: LocationDetails | null = null) {
  return { source: text === null ? null : { text, keywords, from: 'schedule' as const }, accountDefaultLocation };
}

test('buildPinQueryTuple', async (t) => {
  await t.test('has no tuple for a row without text', () => {
    assert.equal(buildPinQueryTuple(row(null), 'ID'), null);
  });

  await t.test('normalizes the text and the keywords and rounds the proximity to four decimals', () => {
    const tuple = buildPinQueryTuple(row('  Gedung   FIKTIF ', ['Gedung Fiktif', 'Kota Contohan'], DEFAULT_LOCATION), 'ID');
    assert.deepEqual(tuple, {
      text: 'gedung fiktif',
      keywords: ['gedung fiktif', 'kota contohan'],
      hintCode: 'ID',
      hintSource: 'platform',
      proximity: { latitude: -7.1111, longitude: 110.2222 },
    });
  });

  await t.test('drops a proximity point whose country is not the hint', () => {
    const polish = { ...DEFAULT_LOCATION, countryCode: 'pl' };
    assert.equal(buildPinQueryTuple(row('x', null, polish), 'ID')?.proximity, null);
  });

  await t.test('has no hint code when the platform default is empty', () => {
    const tuple = buildPinQueryTuple(row('x'), null);
    assert.equal(tuple?.hintCode, null);
    assert.equal(tuple?.keywords, null);
  });
});

test('pinQueryKey: same text and proximity share a key; another proximity or hint is another key', () => {
  const a = buildPinQueryTuple(row('Gedung Fiktif', null, DEFAULT_LOCATION), 'ID')!;
  const same = buildPinQueryTuple(row('gedung  fiktif', null, { ...DEFAULT_LOCATION, coordinates: { latitude: -7.111104, longitude: 110.222204 } }), 'ID')!;
  const far = buildPinQueryTuple(row('Gedung Fiktif', null, { ...DEFAULT_LOCATION, coordinates: { latitude: -6, longitude: 107 } }), 'ID')!;
  const noBias = buildPinQueryTuple(row('Gedung Fiktif'), 'ID')!;
  assert.equal(pinQueryKey(a), pinQueryKey(same));
  assert.notEqual(pinQueryKey(a), pinQueryKey(far));
  assert.notEqual(pinQueryKey(a), pinQueryKey(noBias));
  assert.match(pinQueryKey(a), /^[0-9a-f]{64}$/);
  assert.ok(!pinQueryKey(a).includes('gedung'));
});

test('answer files', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-answer-'));
  const key = 'a'.repeat(64);
  const found: PinAnswer = { format: PIN_ANSWER_FORMAT, key, resolution: 'kw1', details: DETAILS };

  await t.test('canonical form: the same content gives the same bytes whatever the key order', () => {
    const shuffled = { details: { formattedAddress: DETAILS.formattedAddress, city: DETAILS.city, coordinates: { longitude: 110.654321, latitude: -7.123456 } }, resolution: 'kw1', key, format: PIN_ANSWER_FORMAT } as PinAnswer;
    assert.equal(serializePinAnswer(shuffled), serializePinAnswer(found));
    assert.ok(serializePinAnswer(found).endsWith('\n'));
  });

  await t.test('writes atomically, reads it back, names the file by the key only', () => {
    writePinAnswer(dir, found);
    assert.deepEqual(fs.readdirSync(dir), [`${key}.json`]);
    assert.deepEqual(readPinAnswer(dir, key), found);
    assert.equal(answerPath(dir, key), path.join(dir, `${key}.json`));
  });

  await t.test('none and skipped carry no details; skipped is stored as skipped', () => {
    const none: PinAnswer = { format: PIN_ANSWER_FORMAT, key: 'b'.repeat(64), resolution: 'none' };
    const skipped: PinAnswer = { format: PIN_ANSWER_FORMAT, key: 'c'.repeat(64), resolution: 'skipped' };
    writePinAnswer(dir, none);
    writePinAnswer(dir, skipped);
    assert.equal(readPinAnswer(dir, none.key)?.resolution, 'none');
    assert.equal(readPinAnswer(dir, skipped.key)?.resolution, 'skipped');
  });

  await t.test('refuses a key that is not a hash', () => {
    assert.throws(() => answerPath(dir, '../escape'));
    assert.throws(() => writePinAnswer(dir, { ...found, key: 'Gedung Fiktif' }));
  });

  await t.test('skips and counts a malformed, truncated, wrong-version or mismatched file', () => {
    const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-answer-bad-'));
    writePinAnswer(bad, found);
    fs.writeFileSync(path.join(bad, `${'d'.repeat(64)}.json`), '{"format":"pin-answer-v1","key":"dd');
    fs.writeFileSync(path.join(bad, `${'e'.repeat(64)}.json`), JSON.stringify({ ...found, key: 'e'.repeat(64), format: 'pin-answer-v0' }));
    fs.writeFileSync(path.join(bad, `${'f'.repeat(64)}.json`), JSON.stringify(found));
    fs.writeFileSync(path.join(bad, 'not-a-key.json'), JSON.stringify(found));
    fs.writeFileSync(path.join(bad, `${'1'.repeat(64)}.json`), JSON.stringify({ format: PIN_ANSWER_FORMAT, key: '1'.repeat(64), resolution: 'kw1' }));
    fs.writeFileSync(path.join(bad, `${'2'.repeat(64)}.json`), JSON.stringify({ format: PIN_ANSWER_FORMAT, key: '2'.repeat(64), resolution: 'none', details: DETAILS }));
    fs.writeFileSync(path.join(bad, `${'3'.repeat(64)}.json`), JSON.stringify({ format: PIN_ANSWER_FORMAT, key: '3'.repeat(64), resolution: 'kw1', details: { coordinates: { latitude: 99, longitude: 0 } } }));
    fs.writeFileSync(path.join(bad, `${'4'.repeat(64)}.json`), JSON.stringify({ format: PIN_ANSWER_FORMAT, key: '4'.repeat(64), resolution: 'bogus' }));
    fs.writeFileSync(path.join(bad, `${'5'.repeat(64)}.json`), '[]');
    fs.writeFileSync(path.join(bad, 'readme.txt'), 'ignored');
    const read = readPinAnswers(bad);
    assert.deepEqual([...read.answers.keys()], [key]);
    assert.equal(read.malformed, 9);
    assert.equal(readPinAnswer(bad, 'd'.repeat(64)), null);
    assert.equal(readPinAnswer(bad, '9'.repeat(64)), null);
    fs.rmSync(bad, { recursive: true, force: true });
  });

  await t.test('a missing folder reads as empty', () => {
    assert.deepEqual(readPinAnswers(path.join(dir, 'nope')), { answers: new Map(), malformed: 0 });
  });

  await t.test('parsePinAnswer rejects unparsable text and a wrong expected key', () => {
    assert.equal(parsePinAnswer('nope', key), null);
    assert.equal(parsePinAnswer(serializePinAnswer(found), 'z'.repeat(64)), null);
  });

  fs.rmSync(dir, { recursive: true, force: true });
});

test('the answers folder is outside the repository, a private folder, or the git-ignored default', () => {
  const repo = path.join(os.tmpdir(), 'fake-repo');
  assert.equal(pinAnswersDirAllowed(path.join(os.tmpdir(), 'elsewhere'), repo), true);
  assert.equal(pinAnswersDirAllowed(path.join(repo, 'private', 'x'), repo), true);
  assert.equal(pinAnswersDirAllowed(path.join(repo, 'apps', 'backend', '.pin-repair-answers'), repo), true);
  assert.equal(pinAnswersDirAllowed(path.join(repo, 'apps', 'backend', 'src'), repo), false);
  // Review patch: a segment named `private` somewhere else in the repository is not the git-ignored `<repo>/private/` folder.
  assert.equal(pinAnswersDirAllowed(path.join(repo, 'apps', 'backend', 'src', 'private'), repo), false);
  assert.equal(pinAnswersDirAllowed(path.join(repo, 'packages', 'private', 'x'), repo), false);
  assert.equal(pinAnswersDirAllowed(path.join(repo, 'apps', 'backend', '.pin-repair-answers', 'sub'), repo), false, 'the default itself, not below it');
  assert.equal(pinAnswersDirAllowed(path.join(repo, 'private'), repo), true);
  assert.equal(pinAnswersDir({}), DEFAULT_PIN_ANSWERS_DIR);
  const fresh = path.join(os.tmpdir(), `pin-answers-not-yet-${process.pid}`); // a name that does not exist: an existing file of that name would be refused
  assert.equal(pinAnswersDir({ PIN_REPAIR_ANSWERS_DIR: fresh }), fresh);
  assert.throws(() => pinAnswersDir({ PIN_REPAIR_ANSWERS_DIR: path.join(__dirname, 'inside') }), /Refused/);
});

test('the answers folder is judged by its real path: a link out of private into the repository is refused, a link out of the repository is outside (review patch)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-repo-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-outside-'));
  try {
    fs.mkdirSync(path.join(root, 'private'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    let linked = true;
    try {
      fs.symlinkSync(path.join(root, 'src'), path.join(root, 'private', 'into-src'), 'junction');
      fs.symlinkSync(outside, path.join(root, 'link-out'), 'junction');
    } catch {
      linked = false; // no permission to link on this machine
    }
    if (linked) {
      assert.equal(pinAnswersDirAllowed(path.join(root, 'private', 'into-src'), root), false);
      assert.equal(pinAnswersDirAllowed(path.join(root, 'link-out'), root), true);
    }
    assert.equal(insideRepositoryOutsidePrivate(path.join(root, 'src', 'x'), root), true);
    assert.equal(insideRepositoryOutsidePrivate(path.join(root, 'private', 'x'), root), false);
    assert.equal(insideRepositoryOutsidePrivate(path.join(outside, 'x'), root), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('details of an answer are validated: only the provider fields, of the right type and size (review patch)', () => {
  const key = pinQueryKey(buildPinQueryTuple(row('Gedung Satu'), 'ID')!);
  const parse = (details: unknown) => parsePinAnswer(JSON.stringify({ format: PIN_ANSWER_FORMAT, key, resolution: 'kw1', details }), key);
  assert.ok(parse(DETAILS));
  assert.ok(parse({ ...DETAILS, confidence: 1, matchType: 'full_match', countryCode: 'id', provider: 'GEOAPIFY' }));
  assert.deepEqual(parse({ ...DETAILS, injected: 'x' })?.details, DETAILS, 'an unknown field is stripped, the answer is kept (review round 2)');
  assert.ok(!('injected' in (parse({ ...DETAILS, injected: 'x', coordinates: { ...DETAILS.coordinates, extra: 1 } })?.details ?? {})), 'never reaches the stored details');
  assert.equal(parse({ ...DETAILS, injected: 'x', city: 5 }), null, 'a known field of another type still refuses');
  assert.equal(parse({ ...DETAILS, city: 5 }), null, 'string field of another type');
  assert.equal(parse({ ...DETAILS, confidence: 'high' }), null);
  assert.equal(parse({ ...DETAILS, confidence: null }), null);
  assert.equal(parse({ ...DETAILS, formattedAddress: 'x'.repeat(501) }), null, 'a huge value');
  assert.equal(parse({ ...DETAILS, placeName: 'x'.repeat(500), placeId: 'x'.repeat(500), formattedAddress: 'x'.repeat(500), city: 'x'.repeat(500), province: 'x'.repeat(500), adminArea: 'x'.repeat(500), venueType: 'x'.repeat(500), matchType: 'x'.repeat(500) }), null, 'a huge object');
  assert.equal(parse([]), null);
  assert.equal(parse(null), null);
  assert.equal(parse({ coordinates: 'x' }), null);
});

test('cityRejected is optional, a boolean, and kept only when true (review patch)', () => {
  const key = pinQueryKey(buildPinQueryTuple(row('Gedung Satu'), 'ID')!);
  const parse = (extra: Record<string, unknown>) => parsePinAnswer(JSON.stringify({ format: PIN_ANSWER_FORMAT, key, resolution: 'none', ...extra }), key);
  assert.equal(parse({ cityRejected: true })?.cityRejected, true);
  assert.equal(parse({ cityRejected: false })?.cityRejected, undefined);
  assert.equal(parse({})?.cityRejected, undefined);
  assert.equal(parse({ cityRejected: 'yes' }), null);
  assert.match(serializePinAnswer({ format: PIN_ANSWER_FORMAT, key, resolution: 'none', cityRejected: true }), /"cityRejected":true/);
});

test('an answers path that is a file is refused; a dangling link into the repository is judged by its target; an oversized or linked answer file is not read (review round 2)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-repo-'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-answers-'));
  try {
    const asFile = path.join(dir, 'a-file');
    fs.writeFileSync(asFile, 'x');
    assert.throws(() => pinAnswersDir({ PIN_REPAIR_ANSWERS_DIR: asFile }), /not a folder/);

    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    let linked = true;
    try {
      fs.symlinkSync(path.join(root, 'src', 'not-yet'), path.join(dir, 'dangling'), 'junction');
    } catch {
      linked = false; // no permission to link on this machine
    }
    if (linked) assert.equal(pinAnswersDirAllowed(path.join(dir, 'dangling'), root), false, 'a link to a missing place inside the repository');

    const key = '4'.repeat(64);
    const good = JSON.stringify({ format: PIN_ANSWER_FORMAT, key, resolution: 'none' });
    fs.writeFileSync(path.join(dir, `${key}.json`), `${good}${' '.repeat(20000)}`);
    fs.mkdirSync(path.join(dir, `${'5'.repeat(64)}.json`));
    const read = readPinAnswers(dir);
    assert.equal(read.answers.size, 0, 'too large, and a folder named like a file');
    assert.equal(read.malformed, 2);
    assert.equal(readPinAnswer(dir, key), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
