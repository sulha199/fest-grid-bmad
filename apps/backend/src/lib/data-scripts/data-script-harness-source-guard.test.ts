import test from 'node:test';
import assert from 'node:assert/strict';
import { events, schedules } from '@festgrid/database';
import { planFingerprint, prepareChanges, type DataScriptDefinition, type PlannedUpdate } from './data-script-harness.js';
import { parseRollbackFile, serializeRollbackFile } from './rollback-file.js';

/** Story 11.16 review round 2 -- the additive `sourceGuard` of a planned update (a row of another table the value was computed from). No database. */
const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const SCHEDULE_ID = '22222222-2222-4222-8222-222222222222';
const base: PlannedUpdate = {
  table: 'schedules',
  id: SCHEDULE_ID,
  before: { latitude: -7 },
  after: { latitude: -6 },
  guard: { location: null },
  sourceGuard: { table: 'events', id: EVENT_ID, guard: { location: 'Gedung Fiktif', locationKeywords: ['Gedung Fiktif', 'Kota Contohan'] } },
};
const declared: DataScriptDefinition = { name: 'x', tables: { schedules }, readTables: { events }, plan: async () => [] };
const undeclared: DataScriptDefinition = { name: 'x', tables: { schedules }, plan: async () => [] };

test('a source guard names a declared readTables table, an id and checkable columns', () => {
  assert.equal(prepareChanges(declared, [base]).changes.length, 1);
  assert.throws(() => prepareChanges(undeclared, [base]), /did not declare in readTables/);
  assert.throws(() => prepareChanges(declared, [{ ...base, sourceGuard: { ...base.sourceGuard!, id: '' } }]), /without an id/);
  assert.throws(() => prepareChanges(declared, [{ ...base, sourceGuard: { ...base.sourceGuard!, guard: { nope: 1 } } }]), /not a column of the parent table/);
});

test('the source guard is part of the plan fingerprint and of the rollback file, and a file without one parses as before', () => {
  const withGuard = prepareChanges(declared, [base]).changes;
  const without = prepareChanges(declared, [{ ...base, sourceGuard: undefined }]).changes;
  assert.notEqual(planFingerprint('x', 'apply', 't', withGuard), planFingerprint('x', 'apply', 't', without));
  const file = { version: 2 as const, script: 'x', kind: 'apply' as const, createdAt: '2033-01-01T00:00:00.000Z', target: 'abcd1234', changes: [] };
  assert.deepEqual(parseRollbackFile(serializeRollbackFile(file)).changes, []);
});
