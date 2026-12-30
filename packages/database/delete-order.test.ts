import { test, expect, vi } from 'vitest';
import { getTableConfig, pgTable, PgTable, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { is } from 'drizzle-orm';
import * as schema from './schema';
import { getTablesInDeleteOrder } from './delete-order';

test('getTablesInDeleteOrder returns all tables except excluded ones', () => {
  const allTables: PgTable[] = [];
  const schemaRecord = schema as Record<string, unknown>;
  for (const key in schemaRecord) {
    const value = schemaRecord[key];
    if (is(value, PgTable)) {
      allTables.push(value as PgTable);
    }
  }

  const expectedLength = allTables.length; // 26 currently

  const ordered = getTablesInDeleteOrder();
  expect(ordered.length).toBe(expectedLength);

  const orderedExclude = getTablesInDeleteOrder(['reports']);
  expect(orderedExclude.length).toBe(expectedLength - 1);
  expect(orderedExclude.find(t => getTableConfig(t).name === 'reports')).toBeUndefined();
});

test('getTablesInDeleteOrder produces a valid FK deletion order', () => {
  const ordered = getTablesInDeleteOrder();

  for (let i = 0; i < ordered.length; i++) {
    const table = ordered[i];
    const config = getTableConfig(table);

    for (const fk of config.foreignKeys) {
      const referencedTable = fk.reference().foreignTable;
      const referencedName = getTableConfig(referencedTable as PgTable).name;

      // Story 3.6r -- events.mergedIntoEventId is a self-referencing FK (events -> events); a
      // table trivially appears at its own index, so the "child before parent" ordering
      // assertion below is meaningless for a self-edge (skip it, matching getTablesInDeleteOrder
      // itself skipping self-edges when building the graph).
      if (referencedName === config.name) {
        continue;
      }

      // Story 13.1 -- event_groups.anchor_event_id -> events is the ON DELETE SET NULL side of a cycle with events.group_id; the sort skips it.
      if (config.name === 'event_groups' && referencedName === 'events' && fk.reference().columns.some((c) => c.name === 'anchor_event_id')) {
        continue;
      }

      const referencedIndex = ordered.findIndex(t => getTableConfig(t).name === referencedName);

      // The referencing table (child) must appear before the referenced table (parent)
      expect(i).toBeLessThan(referencedIndex);
    }
  }
});
test('registration_options (Story 12.1) is deleted before events', () => {
  const names = getTablesInDeleteOrder().map((t) => getTableConfig(t).name);
  expect(names.indexOf('registration_options')).toBeGreaterThanOrEqual(0);
  expect(names.indexOf('registration_options')).toBeLessThan(names.indexOf('events'));
});

test('events and event_groups (Story 13.1) form a foreign-key cycle that the sort breaks at the anchor edge', () => {
  const names = getTablesInDeleteOrder().map((t) => getTableConfig(t).name);
  // events.group_id -> event_groups orders the delete: events first. event_groups.anchor_event_id (ON DELETE SET NULL) is skipped.
  expect(names.indexOf('events')).toBeLessThan(names.indexOf('event_groups'));
  const groups = getTableConfig(schema.eventGroups);
  const anchor = groups.foreignKeys.find((fk) => fk.reference().columns.some((c) => c.name === 'anchor_event_id'));
  expect(anchor?.onDelete).toBe('set null');
});

test('any other foreign-key cycle still throws', async () => {
  // The skip is the named anchor edge only: a second cycle must still be refused.
  vi.resetModules();
  vi.doMock('./schema', () => {
    type Column = AnyPgColumn;
    const tables: { a?: { id: Column }; b?: { id: Column } } = {};
    const cycleA = pgTable('cycle_a_test', { id: uuid('id').primaryKey(), bId: uuid('b_id').references((): Column => tables.b!.id) });
    const cycleB = pgTable('cycle_b_test', { id: uuid('id').primaryKey(), aId: uuid('a_id').references((): Column => tables.a!.id) });
    tables.a = cycleA;
    tables.b = cycleB;
    return { cycleA, cycleB };
  });
  const { getTablesInDeleteOrder: mocked } = await import('./delete-order.js');
  expect(() => mocked()).toThrow(/Cycle detected/);
  vi.doUnmock('./schema');
  vi.resetModules();
});
