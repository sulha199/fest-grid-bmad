import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { HIGHLIGHT_KINDS } from '@festgrid/domain';

// Story 11.25 (Task 12, review round 2026-12-18): `HighlightEntry.kind` is a non-null enum, so a kind the composer can emit but the
// schema does not list is a runtime serialization error that nulls the whole Event. The two lists must stay equal, in the same order.
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const sdl = fs.readFileSync(path.join(schemaDir, 'events.graphql'), 'utf8');

test('the GraphQL enum HighlightKind lists exactly the domain HIGHLIGHT_KINDS, in order', () => {
  const match = /enum HighlightKind \{([^}]*)\}/.exec(sdl);
  assert.ok(match, 'enum HighlightKind exists in events.graphql');
  const values = match![1].split(/\s+/).filter(Boolean);
  assert.deepStrictEqual(values, [...HIGHLIGHT_KINDS]);
});
