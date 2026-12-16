import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  ROLLBACK_FILE_VERSION,
  RollbackFileError,
  appliedFilePath,
  canonicalize,
  decodeValue,
  encodeValue,
  parseAppliedFile,
  parseRollbackFile,
  rollbackFileName,
  serializeAppliedFile,
  serializeRollbackFile,
  writeRollbackFileToDisk,
  type RollbackFile,
} from './rollback-file.js';

test('encodeValue and decodeValue', async (t) => {
  await t.test('round-trip null, booleans, numbers, strings, arrays, plain objects and Date', () => {
    const value = { a: null, b: [1, 'x', true], c: { d: new Date('2033-01-02T03:04:05.678Z') } };
    const decoded = decodeValue(encodeValue(value, 'x.y')) as typeof value;
    assert.deepStrictEqual(decoded, value);
    assert.ok(decoded.c.d instanceof Date);
  });

  await t.test('rejects unsupported values with a message that names the column and never the value', () => {
    const secret = 'secret-value-marker';
    for (const value of [undefined, () => secret, 10n, Symbol(secret), NaN, Infinity, new Date('nope'), new Map([[secret, 1]]), { $date: secret }]) {
      assert.throws(
        () => encodeValue(value, 'events.name'),
        (error: Error) => error instanceof RollbackFileError && error.message.includes('events.name') && !error.message.includes(secret)
      );
    }
  });

  await t.test('canonicalize ignores key order and tells different values apart', () => {
    assert.strictEqual(canonicalize({ a: 1, b: [2] }), canonicalize({ b: [2], a: 1 }));
    assert.notStrictEqual(canonicalize({ a: 1 }), canonicalize({ a: '1' }));
    assert.notStrictEqual(canonicalize(null), canonicalize('null'));
  });
});

test('parseRollbackFile and serializeRollbackFile', async (t) => {
  const file: RollbackFile = {
    version: ROLLBACK_FILE_VERSION,
    script: 's',
    kind: 'apply',
    createdAt: '2033-01-01T00:00:00.000Z',
    target: 'abcd1234',
    changes: [{ table: 'schedules', id: 'id-1', columns: { title: { before: 'a', after: null } } }],
  };

  await t.test('a serialized file parses back to the same content', () => {
    assert.deepStrictEqual(parseRollbackFile(serializeRollbackFile(file)), file);
  });

  await t.test('malformed files are refused, and the message never echoes file content', () => {
    const marker = 'content-marker-xyz';
    const bad = [
      '{ nope',
      JSON.stringify([]),
      JSON.stringify({ ...file, version: 3 }),
      JSON.stringify({ ...file, version: 0 }),
      JSON.stringify({ ...file, script: '' }),
      JSON.stringify({ ...file, kind: marker }),
      JSON.stringify({ ...file, changes: 'x' }),
      JSON.stringify({ ...file, target: undefined }),
      JSON.stringify({ ...file, changes: [{ ...file.changes[0], guard: marker }] }),
      JSON.stringify({ ...file, changes: [{ ...file.changes[0], outcome: 3 }] }),
      JSON.stringify({ ...file, changes: [{ table: 'schedules', id: marker }] }),
      JSON.stringify({ ...file, changes: [{ table: 'schedules', id: 'i', columns: {} }] }),
      JSON.stringify({ ...file, changes: [{ table: 'schedules', id: 'i', columns: { c: { before: marker } } }] }),
    ];
    for (const text of bad) {
      assert.throws(() => parseRollbackFile(text), (error: Error) => error instanceof RollbackFileError && !error.message.includes(marker));
    }
  });
});

test('guard columns, outcome labels and the applied-rows file round trip', () => {
  const file: RollbackFile = {
    version: ROLLBACK_FILE_VERSION,
    script: 's',
    kind: 'apply',
    createdAt: '2033-01-01T00:00:00.000Z',
    target: 'abcd1234',
    changes: [{ table: 't', id: 'i', columns: { c: { before: 1, after: 2 } }, guard: { g: 'x' }, outcome: 'replaced' }],
  };
  assert.deepStrictEqual(parseRollbackFile(serializeRollbackFile(file)), file);
  const applied = { version: ROLLBACK_FILE_VERSION as typeof ROLLBACK_FILE_VERSION, script: 's', target: 'abcd1234', createdAt: '2033-01-01T00:00:00.000Z', applied: ['t:i'], skipped: ['t:j'] };
  assert.deepStrictEqual(parseAppliedFile(serializeAppliedFile(applied)), applied);
  for (const text of ['{', '[]', '{"version":1,"applied":[1],"skipped":[]}', '{"version":1,"applied":[],"skipped":[]}']) assert.throws(() => parseAppliedFile(text), RollbackFileError);
  assert.strictEqual(appliedFilePath('dir/a.json'), 'dir/a.applied.json');
});

test('rollbackFileName', () => {
  const name = rollbackFileName('my script/../x', 'restore', new Date('2033-03-10T17:30:00.123Z'));
  assert.strictEqual(name, 'my-script-..-x-restore-2033-03-10T173000-123Z.json');
  assert.ok(!name.includes('/'));
  assert.strictEqual(rollbackFileName('///', 'apply', new Date(0)).startsWith('script-apply-'), true);
});

test('writeRollbackFileToDisk writes mode 0600, creates the directory, and never overwrites', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rollback-file-test-'));
  try {
    const target = path.join(root, 'nested', 'dir', 'f.json');
    await writeRollbackFileToDisk(target, 'one');
    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'one');
    // Windows has no POSIX modes (the file takes the folder's permissions there).
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(target).mode & 0o777, 0o600);
    await assert.rejects(writeRollbackFileToDisk(target, 'two'));
    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'one');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rollback file version 2 (Story 12.1b): inserts, and version 1 still reads', async (t) => {
  const marker = 'insert-marker-xyz';
  const insert = {
    kind: 'insert' as const,
    table: 'registration_options',
    id: '11111111-1111-5111-8111-111111111111',
    values: { eventId: 'e', type: 'LINK', label: null, url: 'u', source: 'IMAGE', lowConfidence: true },
    parent: { table: 'events', id: 'e', guard: { links: [{ url: 'u' }] } },
    outcome: 'new-event',
  };
  const update = { table: 'schedules', id: 'id-1', columns: { title: { before: 'a', after: 'b' } } };
  const base = { script: 's', kind: 'apply' as const, createdAt: '2033-01-01T00:00:00.000Z', target: 'abcd1234' };

  await t.test('a version 1 file made by the old writer still parses and keeps its version', () => {
    const text = JSON.stringify({ version: 1, ...base, changes: [update] });
    const parsed = parseRollbackFile(text);
    assert.strictEqual(parsed.version, 1);
    assert.deepStrictEqual(parsed.changes, [update]);
    const applied = parseAppliedFile(JSON.stringify({ version: 1, script: 's', target: 't', createdAt: 'c', applied: [], skipped: [] }));
    assert.strictEqual(applied.version, 1);
  });

  await t.test('version 2 round trips updates only, inserts only, and mixed', () => {
    for (const changes of [[update], [insert], [update, insert], [insert, { ...insert, id: 'x', parent: undefined, outcome: undefined }]]) {
      const file: RollbackFile = { version: ROLLBACK_FILE_VERSION, ...base, changes: changes as RollbackFile['changes'] };
      assert.strictEqual(ROLLBACK_FILE_VERSION, 2);
      assert.deepStrictEqual(parseRollbackFile(serializeRollbackFile(file)), JSON.parse(JSON.stringify(file)));
    }
  });

  await t.test('malformed insert entries are refused without echoing a value', () => {
    const bad = [
      { ...insert, values: undefined },
      { ...insert, values: {} },
      { ...insert, values: marker },
      { ...insert, kind: marker },
      { ...insert, parent: marker },
      { ...insert, parent: { table: 'events', id: 'e', guard: marker } },
      { ...insert, outcome: 5 },
    ];
    for (const entry of bad) {
      assert.throws(
        () => parseRollbackFile(JSON.stringify({ version: 2, ...base, changes: [entry] })),
        (error: Error) => error instanceof RollbackFileError && !error.message.includes(marker)
      );
    }
    // A version 1 file cannot hold an insert.
    assert.throws(() => parseRollbackFile(JSON.stringify({ version: 1, ...base, changes: [insert] })), RollbackFileError);
  });

  await t.test('encodeValue still refuses a "$date" key in a value to be written', () => {
    assert.throws(() => encodeValue({ $date: marker }, 'registration_options.label'), (error: Error) => !error.message.includes(marker));
  });
});
