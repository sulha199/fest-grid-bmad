// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadExceptions, validateExceptions } from './exceptions';

const valid = {
  name: 'nickname ahead of API',
  direction: 'head-documents-vs-base-schema',
  document: 'apps/web/src/features/events/queries.graphql',
  message: 'Cannot query field "nickname" on type "Event".',
  reason: 'Behind a feature flag until the API deploys',
  source: 'PR 300',
};

describe('validateExceptions', () => {
  it('accepts an empty list and a complete entry', () => {
    expect(validateExceptions([])).toEqual([]);
    expect(validateExceptions([valid])).toEqual([valid]);
  });

  it('rejects a blank reason', () => {
    expect(() => validateExceptions([{ ...valid, reason: '  ' }])).toThrow(/"reason"/);
  });

  it('rejects a blank source', () => {
    expect(() => validateExceptions([{ ...valid, source: '' }])).toThrow(/"source"/);
  });

  it('rejects an unknown key', () => {
    expect(() => validateExceptions([{ ...valid, extra: 1 }])).toThrow(/unknown key "extra"/);
  });

  it('rejects an unknown direction', () => {
    expect(() => validateExceptions([{ ...valid, direction: 'sideways' }])).toThrow(/unknown direction "sideways"/);
  });

  it('rejects a value that is not a list or an entry that is not an object', () => {
    expect(() => validateExceptions({})).toThrow(/array/);
    expect(() => validateExceptions(['x'])).toThrow(/must be an object/);
  });
});

describe('loadExceptions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skew-exceptions-'));

  it('loads a file, and fails clearly on a missing or malformed one', () => {
    const file = join(dir, 'e.json');
    writeFileSync(file, JSON.stringify([valid]));
    expect(loadExceptions(file)).toEqual([valid]);
    expect(() => loadExceptions(join(dir, 'missing.json'))).toThrow(/Cannot read/);
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{not json');
    expect(() => loadExceptions(bad)).toThrow(/not valid JSON/);
    rmSync(dir, { recursive: true, force: true });
  });
});
