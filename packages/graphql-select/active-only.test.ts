import test from 'node:test';
import * as assert from 'node:assert';
import { activeOnly } from './active-only.js';
import { PgDialect, alias, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { and, eq } from 'drizzle-orm';

const dialect = new PgDialect();

const testTableWithDeletedAt = pgTable('test_table_deleted_at', {
  id: uuid('id'),
  name: text('name'),
  deletedAt: timestamp('deleted_at'),
});

test('activeOnly', async (t) => {
  await t.test('renders the soft-delete predicate on the deleted_at column, with no params', () => {
    const query = dialect.sqlToQuery(activeOnly(testTableWithDeletedAt));
    assert.strictEqual(query.sql, '"test_table_deleted_at"."deleted_at" is null');
    assert.deepStrictEqual(query.params, []);
  });

  await t.test('composes inside and() next to another condition', () => {
    const condition = and(
      activeOnly(testTableWithDeletedAt),
      eq(testTableWithDeletedAt.id, '00000000-0000-0000-0000-000000000123'),
    );
    assert.ok(condition);
    const query = dialect.sqlToQuery(condition);
    assert.strictEqual(
      query.sql,
      '("test_table_deleted_at"."deleted_at" is null and "test_table_deleted_at"."id" = $1)',
    );
    assert.deepStrictEqual(query.params, ['00000000-0000-0000-0000-000000000123']);
  });

  await t.test('qualifies the column with the alias for an aliased table', () => {
    const aliased = alias(testTableWithDeletedAt, 'a');
    const query = dialect.sqlToQuery(activeOnly(aliased));
    assert.strictEqual(query.sql, '"a"."deleted_at" is null');
  });
});
