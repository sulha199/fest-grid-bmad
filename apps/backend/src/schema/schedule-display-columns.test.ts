import test from 'node:test';
import crypto from 'node:crypto';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import { resolvers } from './resolvers.js';
import * as fs from 'fs';
import * as path from 'path';
import { db } from '../db/client.js';
import { events, schedules } from '@festgrid/database';
import type { ScheduleStage, ScheduleStageSource } from '@festgrid/shared-types';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { readPrizeFacts, readPromoFacts } from '@festgrid/domain';

/**
 * Story 11.3 (AD-58 Rules 1, 3, 4; AD-59; AD-60). Migration 0106 adds `schedules.stage`, `stage_source`, `is_display`, the three
 * GENERATED display columns, the partial index `schedule_display_date_idx`, nine nullable `events` columns and the trigram index
 * `idx_events_core_event_name_trgm`. Nothing reads or writes them yet, so the point of this suite is "no change in behaviour":
 * the list and the rows read back as the real dates say, and the database itself refuses a write to a generated column.
 *
 * Real Postgres, the Yoga harness of `events-past-cutoff-timezone.test.ts`. Fixtures live in 2034 with a prefix, are swept first
 * (an interrupted run) and deleted in `after` (the row-count ratchet). No user is acted as, so no `user_settings` row appears.
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const files = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql'));
const typeDefs = files.map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');

const schema = createSchema({
  typeDefs: `
    ${typeDefs}
    type Query {
      health: Boolean
    }
  `,
  resolvers: resolvers as any,
});

const yoga = createYoga({ schema, context: () => ({ user: null, clientIp: { address: null, source: 'none' } }) as any });

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const result = await response.json();
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  return result.data as T;
}

const PREFIX = 'sched-display-cols ';

// `schedules.slug` is filled by the application (`$defaultFn`), so a raw INSERT has to name one.
const newSlug = () => crypto.randomUUID().slice(0, 12);

/** Strip casts, parentheses and whitespace so the check does not depend on one Postgres version's deparser. */
function normalizeSql(text: string): string {
  return text.replace(/::[a-z_]+(\[\])?/g, '').replace(/[()\s]+/g, ' ').trim();
}

/** A statement Postgres must refuse because it names a generated column; the message names the column rule. */
async function assertRefused(run: () => Promise<unknown>, pattern: RegExp, label: string): Promise<void> {
  await assert.rejects(run, (error: unknown) => {
    const text = `${(error as Error).message} ${((error as { cause?: Error }).cause?.message) ?? ''}`;
    assert.match(text, pattern, label);
    return true;
  });
}

// `Record<..., true>` makes a missing or an extra value a compile error; the keys are the runtime list the CHECKs are pinned to.
const STAGES: Record<ScheduleStage, true> = { event: true, registration: true, submission: true, announcement: true, preparation: true, other: true };
const STAGE_SOURCES: Record<ScheduleStageSource, true> = { default: true, model: true, rule_v2: true, moderator: true };

test('schedules and events columns of migration 0106 (Story 11.3)', async (t) => {
  const createdEventIds: string[] = [];
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));

  async function createEvent(name: string): Promise<string> {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    createdEventIds.push(event.id);
    return event.id;
  }


  t.after(async () => {
    await db.delete(events).where(inArray(events.id, createdEventIds));
  });

  await t.test('schedules: stage, stage_source and is_display are NOT NULL with the decided defaults', async () => {
    const rows = await db.execute(sql`
      SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'schedules' AND column_name IN ('stage', 'stage_source', 'is_display') ORDER BY column_name`);
    assert.deepStrictEqual(
      Array.from(rows).map((r) => [r.column_name, r.data_type, r.is_nullable, r.column_default]),
      [
        ['is_display', 'boolean', 'NO', 'true'],
        ['stage', 'text', 'NO', "'event'::text"],
        ['stage_source', 'text', 'NO', "'default'::text"],
      ]
    );
  });

  await t.test('a new schedule that names none of them reads back event, default, displayed', async () => {
    const eventId = await createEvent('defaults');
    const [row] = await db.insert(schedules).values({ eventId, eventStartDate: '2034-05-01', isMainSchedule: true }).returning();
    assert.strictEqual(row.stage, 'event');
    assert.strictEqual(row.stageSource, 'default');
    assert.strictEqual(row.isDisplay, true);
    // Existing rows: Postgres applies the NOT NULL DEFAULT definitions checked above to them. No whole-table count here:
    // it is not evidence (CI migrates first, then seeds) and fails once 11.4 writes a stage.
  });

  await t.test('a value outside the closed lists is refused by the database (unhappy path)', async () => {
    const eventId = await createEvent('check refused');
    await assertRefused(
      () => db.execute(sql`INSERT INTO schedules (slug, event_id, event_start_date, is_main_schedule, stage) VALUES (${newSlug()}, ${eventId}, '2034-05-01', true, 'bogus')`),
      /schedules_stage_check|check constraint/i,
      'stage outside the list'
    );
    await assertRefused(
      () => db.execute(sql`INSERT INTO schedules (slug, event_id, event_start_date, is_main_schedule, stage_source) VALUES (${newSlug()}, ${eventId}, '2034-05-01', true, 'bogus')`),
      /schedules_stage_source_check|check constraint/i,
      'stage_source outside the list'
    );
    await assertRefused(
      () => db.execute(sql`INSERT INTO schedules (slug, event_id, event_start_date, is_main_schedule, stage) VALUES (${newSlug()}, ${eventId}, '2034-05-01', true, NULL)`),
      /not-null|null value/i,
      'stage NULL'
    );
  });

  await t.test('the CHECK lists are pinned to ScheduleStage and ScheduleStageSource', async () => {
    const rows = await db.execute(sql`
      SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname IN ('schedules_stage_check', 'schedules_stage_source_check')`);
    const listOf = (name: string): string[] => {
      const def = Array.from(rows).find((r) => r.conname === name)?.def as string | undefined;
      assert.ok(def, `constraint ${name} exists`);
      return [...def.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
    };
    assert.deepStrictEqual(listOf('schedules_stage_check'), Object.keys(STAGES).sort());
    assert.deepStrictEqual(listOf('schedules_stage_source_check'), Object.keys(STAGE_SOURCES).sort());
  });

  await t.test('display_* are GENERATED ALWAYS columns with the AD-58 Rule 3 expressions', async () => {
    const rows = await db.execute(sql`
      SELECT column_name, data_type, is_generated, generation_expression FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'schedules' AND column_name LIKE 'display\\_%' ORDER BY column_name`);
    const byName = new Map(Array.from(rows).map((r) => [r.column_name as string, r]));
    assert.deepStrictEqual([...byName.keys()], ['display_end_date', 'display_is_dummy', 'display_start_date']);
    for (const r of byName.values()) assert.strictEqual(r.is_generated, 'ALWAYS');
    assert.strictEqual(byName.get('display_start_date')!.data_type, 'date');
    assert.strictEqual(byName.get('display_end_date')!.data_type, 'date');
    assert.strictEqual(byName.get('display_is_dummy')!.data_type, 'boolean');
    assert.strictEqual(
      normalizeSql(byName.get('display_start_date')!.generation_expression as string),
      normalizeSql(`CASE WHEN is_display THEN (CASE WHEN stage = 'registration' THEN COALESCE(event_end_date, event_start_date) ELSE event_start_date END) ELSE NULL END`)
    );
    assert.strictEqual(
      normalizeSql(byName.get('display_end_date')!.generation_expression as string),
      normalizeSql(`CASE WHEN (is_display AND stage <> 'registration') THEN event_end_date ELSE NULL END`)
    );
    assert.strictEqual(
      normalizeSql(byName.get('display_is_dummy')!.generation_expression as string),
      normalizeSql(`is_display AND stage <> ALL (ARRAY['event', 'other'])`)
    );
  });

  await t.test('the three generated columns refuse every write that names a value; omitting them or DEFAULT works', async () => {
    const eventId = await createEvent('generated writes');
    // Postgres 16 wording: "cannot insert a non-DEFAULT value into column ..." and "column ... can only be updated to DEFAULT".
    const refused = /cannot insert a non-DEFAULT value into column|can only be updated to DEFAULT/;
    await assertRefused(
      () => db.execute(sql`INSERT INTO schedules (slug, event_id, event_start_date, is_main_schedule, display_start_date) VALUES (${newSlug()}, ${eventId}, '2034-05-01', true, '2034-05-01')`),
      refused,
      'insert with a value'
    );
    await assertRefused(
      () => db.execute(sql`INSERT INTO schedules (slug, event_id, event_start_date, is_main_schedule, display_is_dummy) VALUES (${newSlug()}, ${eventId}, '2034-05-01', true, NULL)`),
      refused,
      'insert with an explicit NULL'
    );
    // Through Drizzle too: an explicit null is a parameter, not `default`, so a spread of a selected row would fail the same way.
    await assertRefused(
      () => db.insert(schedules).values({ eventId, eventStartDate: '2034-05-01', isMainSchedule: true, displayEndDate: null }),
      refused,
      'drizzle insert with null'
    );
    const [ok] = await db.insert(schedules).values({ eventId, eventStartDate: '2034-05-02', isMainSchedule: true }).returning();
    await assertRefused(
      () => db.execute(sql`UPDATE schedules SET display_end_date = '2034-05-09' WHERE id = ${ok.id}`),
      refused,
      'update with a value'
    );
    // The DEFAULT keyword is the one accepted spelling.
    await db.execute(sql`UPDATE schedules SET display_end_date = DEFAULT WHERE id = ${ok.id}`);
    await db.execute(sql`
      INSERT INTO schedules (slug, event_id, event_start_date, is_main_schedule, display_start_date, display_end_date, display_is_dummy)
      VALUES (${newSlug()}, ${eventId}, '2034-05-03', false, DEFAULT, DEFAULT, DEFAULT)`);
    const read = await db.select().from(schedules).where(eq(schedules.eventId, eventId));
    assert.strictEqual(read.length, 2);
    for (const r of read) assert.strictEqual(r.displayStartDate, r.eventStartDate);
  });

  await t.test('fixture 1: a registration window with the default stage is listed and ordered as the real dates give, displayed as they are', async () => {
    // Real dates decide the order (next upcoming start date): C 04-01, A 05-01 (its registration window), B 06-01.
    const a = await createEvent('A registration window and event day');
    const b = await createEvent('B single day');
    const c = await createEvent('C single day');
    await db.insert(schedules).values([
      { eventId: a, title: 'Registration', eventStartDate: '2034-05-01', eventEndDate: '2034-05-20', isMainSchedule: true },
      { eventId: a, title: 'Event day', eventStartDate: '2034-07-10', isMainSchedule: false },
      { eventId: b, eventStartDate: '2034-06-01', isMainSchedule: true },
      { eventId: c, eventStartDate: '2034-04-01', isMainSchedule: true },
    ]);

    const data = await gql<{ events: { items: { id: string; schedules: { eventStartDate: string }[] }[] } }>(
      `query Events($query: EventQueryConditionInput) { events(query: $query, limit: 1000) { items { id schedules { eventStartDate } } } }`,
      { query: { field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2034-03-01', to: '2034-08-31' } } }
    );
    const ours = data.events.items.filter((item) => [a, b, c].includes(item.id));
    assert.deepStrictEqual(ours.map((item) => item.id), [c, a, b], 'listed and ordered as the real dates give');
    assert.deepStrictEqual(
      ours.find((item) => item.id === a)!.schedules.map((s) => s.eventStartDate).sort(),
      ['2034-05-01', '2034-07-10']
    );

    const rows = await db.select().from(schedules).where(inArray(schedules.eventId, [a, b, c]));
    assert.strictEqual(rows.length, 4);
    for (const row of rows) {
      assert.strictEqual(row.stage, 'event');
      assert.strictEqual(row.isDisplay, true);
      assert.strictEqual(row.displayStartDate, row.eventStartDate);
      assert.strictEqual(row.displayEndDate, row.eventEndDate);
      assert.strictEqual(row.displayIsDummy, false);
    }
  });

  await t.test('fixture 2: the generated values for every stage, set by UPDATE, and for a row that is not displayed', async () => {
    const eventId = await createEvent('stages');
    const cases: { name: string; stage: ScheduleStage; start: string; end: string | null; isDisplay?: boolean; expect: { start: string | null; end: string | null; dummy: boolean } }[] = [
      { name: 'registration with an end date', stage: 'registration', start: '2034-05-01', end: '2034-05-20', expect: { start: '2034-05-20', end: null, dummy: true } },
      { name: 'registration without an end date', stage: 'registration', start: '2034-05-02', end: null, expect: { start: '2034-05-02', end: null, dummy: true } },
      { name: 'submission', stage: 'submission', start: '2034-05-03', end: '2034-05-04', expect: { start: '2034-05-03', end: '2034-05-04', dummy: true } },
      { name: 'announcement', stage: 'announcement', start: '2034-05-05', end: '2034-05-06', expect: { start: '2034-05-05', end: '2034-05-06', dummy: true } },
      { name: 'preparation', stage: 'preparation', start: '2034-05-07', end: null, expect: { start: '2034-05-07', end: null, dummy: true } },
      { name: 'other', stage: 'other', start: '2034-05-08', end: '2034-05-09', expect: { start: '2034-05-08', end: '2034-05-09', dummy: false } },
      { name: 'event', stage: 'event', start: '2034-05-10', end: '2034-05-11', expect: { start: '2034-05-10', end: '2034-05-11', dummy: false } },
      { name: 'registration, not displayed', stage: 'registration', start: '2034-05-12', end: '2034-05-13', isDisplay: false, expect: { start: null, end: null, dummy: false } },
      { name: 'preparation, not displayed', stage: 'preparation', start: '2034-05-14', end: null, isDisplay: false, expect: { start: null, end: null, dummy: false } },
      { name: 'event, not displayed', stage: 'event', start: '2034-05-15', end: '2034-05-16', isDisplay: false, expect: { start: null, end: null, dummy: false } },
      { name: 'other, not displayed', stage: 'other', start: '2034-05-17', end: '2034-05-18', isDisplay: false, expect: { start: null, end: null, dummy: false } },
      { name: 'submission, not displayed', stage: 'submission', start: '2034-05-19', end: '2034-05-20', isDisplay: false, expect: { start: null, end: null, dummy: false } },
    ];
    const ids: string[] = [];
    for (const [i, c] of cases.entries()) {
      const [row] = await db.insert(schedules).values({ eventId, title: c.name, eventStartDate: c.start, eventEndDate: c.end, isMainSchedule: i === 0 }).returning();
      ids.push(row.id);
      // The columns are writable (no production code writes them before Story 11.4), so a plain UPDATE sets them.
      await db.update(schedules).set({ stage: c.stage, isDisplay: c.isDisplay ?? true }).where(eq(schedules.id, row.id));
    }
    for (const [i, c] of cases.entries()) {
      const [row] = await db.select().from(schedules).where(eq(schedules.id, ids[i]));
      assert.deepStrictEqual(
        { start: row.displayStartDate, end: row.displayEndDate, dummy: row.displayIsDummy },
        c.expect,
        c.name
      );
    }
    // Changing a real date recomputes the stored values by itself (the overnight end-date backfill relies on it).
    await db.update(schedules).set({ eventEndDate: '2034-05-25' }).where(eq(schedules.id, ids[0]));
    const [moved] = await db.select().from(schedules).where(eq(schedules.id, ids[0]));
    assert.strictEqual(moved.displayStartDate, '2034-05-25');
  });

  await t.test('schedule_display_date_idx is the partial expression index of AD-58 and valid', async () => {
    const rows = await db.execute(sql`
      SELECT i.indisvalid, pg_get_indexdef(i.indexrelid) AS def FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relname = 'schedule_display_date_idx'`);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].indisvalid, true);
    assert.strictEqual(
      normalizeSql((rows[0].def as string).replace(/^.* USING /, '')),
      normalizeSql(`btree (event_id, COALESCE(display_end_date, display_start_date), display_start_date) WHERE is_display`)
    );
  });

  await t.test('events: the nine new columns are nullable with no default and no length limit', async () => {
    const rows = await db.execute(sql`
      SELECT column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'events'
        AND column_name IN ('prizes','promos','inclusions','is_free','highlight','highlight_rules_version','core_event_name','activity_type','event_tiers')
      ORDER BY column_name`);
    assert.deepStrictEqual(
      Array.from(rows).map((r) => [r.column_name, r.udt_name]),
      [
        ['activity_type', 'text'], ['core_event_name', 'text'], ['event_tiers', 'jsonb'], ['highlight', 'text'], ['highlight_rules_version', 'int4'],
        ['inclusions', '_text'], ['is_free', 'bool'], ['prizes', 'jsonb'], ['promos', 'jsonb'],
      ]
    );
    for (const r of rows) {
      assert.strictEqual(r.is_nullable, 'YES', String(r.column_name));
      assert.strictEqual(r.column_default, null, String(r.column_name));
      assert.strictEqual(r.character_maximum_length, null, `${String(r.column_name)} has no length limit`);
    }
    // Existing rows: Postgres applies these column definitions (nullable, no default) to them, so they read NULL. No
    // whole-table count here: it is not evidence (CI migrates first, then seeds) and fails once 11.7 writes a highlight.
  });

  await t.test('events: a 5,000-character highlight is stored whole, and the new columns round trip', async () => {
    const eventId = await createEvent('events columns');
    const highlight = 'h'.repeat(5000);
    await db.update(events).set({
      highlight, highlightRulesVersion: 1, isFree: false, prizes: [{ kind: 'ITEM', value: 'a' }, { kind: 'MONEY', value: 'b' }], promos: [], inclusions: ['c'], coreEventName: 'core', activityType: 'run',
    }).where(eq(events.id, eventId));
    const [row] = await db.select().from(events).where(eq(events.id, eventId));
    assert.strictEqual(row.highlight!.length, 5000);
    assert.strictEqual(row.highlight, highlight);
    assert.strictEqual(row.isFree, false);
    assert.deepStrictEqual([row.prizes, row.promos, row.inclusions], [[{ kind: 'ITEM', value: 'a' }, { kind: 'MONEY', value: 'b' }], [], ['c']]);
    assert.strictEqual(row.coreEventName, 'core');
    assert.strictEqual(row.activityType, 'run');
    assert.strictEqual(row.highlightRulesVersion, 1);
  });

  await t.test('events.event_tiers: records the jsonb form a Drizzle write leaves (the `links` trap), for 11.8 and 11.13', async () => {
    const eventId = await createEvent('price tiers');
    await db.update(events).set({ eventTiers: [{ label: 'Early', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 100000, lowConfidence: false }] }).where(eq(events.id, eventId));
    const rows = await db.execute(sql`SELECT jsonb_typeof(event_tiers) AS form, event_tiers #>> '{}' AS unwrapped FROM events WHERE id = ${eventId}`);
    // Fact, not a rule to fix here: Drizzle with postgres.js stores the array as a jsonb STRING, so raw SQL must unwrap with #>> '{}'.
    assert.strictEqual(rows[0].form, 'string');
    assert.deepStrictEqual(JSON.parse(rows[0].unwrapped as string), [{ label: 'Early', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 100000, lowConfidence: false }]);
  });

  await t.test('events.registration_audience and participation_mode: the CHECK lists hold, NULL is allowed (Story 11.4, 0110)', async () => {
    const eventId = await createEvent('audience mode');
    await db.update(events).set({ registrationAudience: 'MIXED', participationMode: 'move' }).where(eq(events.id, eventId));
    await assert.rejects(() => db.update(events).set({ registrationAudience: 'NOPE' }).where(eq(events.id, eventId)), /events_registration_audience_check|check/i);
    await assert.rejects(() => db.update(events).set({ participationMode: 'MOVE' }).where(eq(events.id, eventId)), /events_participation_mode_check|check/i);
    await db.update(events).set({ registrationAudience: null, participationMode: null }).where(eq(events.id, eventId));
    const [row] = await db.select().from(events).where(eq(events.id, eventId));
    assert.deepStrictEqual([row.registrationAudience, row.participationMode], [null, null]);
  });

  await t.test('events.prizes and promos: typed items read back through readPrizeFacts / readPromoFacts in both stored forms (0110)', async () => {
    const eventId = await createEvent('typed facts');
    await db.update(events).set({ prizes: [{ kind: 'MONEY', value: 'Rp 1 juta', isTotal: true }], promos: [{ kind: 'PERCENT_OFF', value: '20%' }] }).where(eq(events.id, eventId));
    const [row] = await db.select().from(events).where(eq(events.id, eventId));
    assert.deepStrictEqual(readPrizeFacts(row.prizes), [{ kind: 'MONEY', value: 'Rp 1 juta', isTotal: true }]);
    assert.deepStrictEqual(readPromoFacts(row.promos), [{ kind: 'PERCENT_OFF', value: '20%' }]);
    // The migration's own conversion produces a real jsonb array (not the Drizzle string form); the reader accepts it too.
    await db.execute(sql`UPDATE events SET prizes = '[{"kind":"OTHER","value":"Trophy"}]'::jsonb WHERE id = ${eventId}`);
    const [converted] = await db.select().from(events).where(eq(events.id, eventId));
    assert.deepStrictEqual(readPrizeFacts(converted.prizes), [{ kind: 'OTHER', value: 'Trophy' }]);
  });

  await t.test('idx_events_core_event_name_trgm is a valid partial GIN trigram index on core_event_name', async () => {
    const rows = await db.execute(sql`
      SELECT i.indisvalid, pg_get_indexdef(i.indexrelid) AS def FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relname = 'idx_events_core_event_name_trgm'`);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].indisvalid, true);
    const def = normalizeSql(rows[0].def as string);
    assert.ok(def.includes('USING gin core_event_name gin_trgm_ops'), def);
    assert.ok(def.endsWith('WHERE deleted_at IS NULL'), def);
    // Same shape as the 0065 index it copies.
    const sibling = await db.execute(sql`SELECT indexdef FROM pg_indexes WHERE indexname = 'idx_events_event_name_trgm'`);
    const siblingDef = normalizeSql(sibling[0].indexdef as string);
    assert.ok(siblingDef.includes('USING gin event_name gin_trgm_ops') && siblingDef.endsWith('WHERE deleted_at IS NULL'), siblingDef);
  });
});
