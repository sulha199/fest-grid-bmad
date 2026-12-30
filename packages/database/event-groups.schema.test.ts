import { test, expect } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { eventGroups, eventMerges, events } from './schema';

// Story 13.1 part A (AD-63): the shape of the group tables. The migration itself is applied by the backend's database tests.

test('event_groups has the columns of AD-63 and the anchor is nullable and set-null on delete', () => {
  const config = getTableConfig(eventGroups);
  const names = config.columns.map((c) => c.name);
  expect(names).toEqual(
    expect.arrayContaining([
      'id', 'name', 'kind', 'anchor_event_id', 'window_start_date', 'window_end_date', 'confidence', 'source', 'status',
      'reviewed_at', 'reviewed_by_user_id', 'created_at', 'updated_at',
    ]),
  );
  expect(eventGroups.anchorEventId.notNull).toBe(false);
  expect(eventGroups.status.default).toBe('ACTIVE');
  expect(eventGroups.kind.enumValues).toEqual(['SERIES', 'PROGRAMME', 'ACTIVITY']);
  expect(eventGroups.status.enumValues).toEqual(['ACTIVE', 'DISSOLVED']);
  expect(config.foreignKeys.find((fk) => fk.reference().columns[0].name === 'anchor_event_id')?.onDelete).toBe('set null');
});

test('events carries three nullable group columns and event_merges a journal column with no foreign key', () => {
  for (const column of [events.groupId, events.seriesKey, events.groupDetectionState]) expect(column.notNull).toBe(false);
  expect(getTableConfig(events).foreignKeys.find((fk) => fk.reference().columns[0].name === 'group_id')?.onDelete).toBe('set null');
  expect(eventMerges.loserPriorGroupId.notNull).toBe(false);
  expect(getTableConfig(eventMerges).foreignKeys.some((fk) => fk.reference().columns[0].name === 'loser_prior_group_id')).toBe(false);
});
