import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { buildActiveEventCondition } from '@festgrid/graphql-select';
import { db } from '../../db/client.js';
import { events, schedules } from '@festgrid/database';
import { HIGHLIGHT_RULES_VERSION } from '@festgrid/domain';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';
import { recomputeStaleHighlights, HIGHLIGHT_RECOMPUTE_BATCH, HIGHLIGHT_RECOMPUTE_BUDGET_MS, HIGHLIGHT_RECOMPUTE_MAX_FAILURES } from './recompute-stale-highlights.js';

// Made-up fixtures. 2090 is active at any real "now"; 2001 is long past.
const eventIds: string[] = [];
const POC_TEXT = 'Penampil: Band A, Band B +1';

async function makeEvent(startDate: string, over: Partial<typeof events.$inferInsert>) {
  const [event] = await db
    .insert(events)
    .values({ eventName: `Recompute Fixture ${Math.random().toString(36).slice(2)}`, location: 'Nowhere', hasPrivateContact: false, types: ['PERFORMANCE'], ...over })
    .returning();
  eventIds.push(event.id);
  await db.insert(schedules).values({ eventId: event.id, eventStartDate: startDate, isMainSchedule: true, performers: ['Band A', 'Band B', 'Band C'] });
  return event;
}

async function read(ids: string[]) {
  const rows = await db.select().from(events).where(inArray(events.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

test.after(async () => {
  if (eventIds.length > 0) await db.delete(events).where(inArray(events.id, eventIds));
});

test('the batch cap is a named constant of 100', () => {
  assert.strictEqual(HIGHLIGHT_RECOMPUTE_BATCH, 100);
});

test('recomputeStaleHighlights: an active event with an older version is rewritten into the count format and counted', async () => {
  const stale = await makeEvent('2090-01-10', { highlight: POC_TEXT, highlightRulesVersion: HIGHLIGHT_RULES_VERSION - 1 });
  const count = await recomputeStaleHighlights();
  assert.ok(count >= 1);
  const row = (await read([stale.id])).get(stale.id)!;
  assert.strictEqual(row.highlight, 'Penampil (3): Band A, Band B, Band C');
  assert.strictEqual(row.highlightRulesVersion, HIGHLIGHT_RULES_VERSION);
});

test('recomputeStaleHighlights: a past event with an older version keeps its stored text', async () => {
  const past = await makeEvent('2001-01-10', { highlight: POC_TEXT, highlightRulesVersion: HIGHLIGHT_RULES_VERSION - 1 });
  await recomputeStaleHighlights();
  const row = (await read([past.id])).get(past.id)!;
  assert.strictEqual(row.highlight, POC_TEXT);
  assert.strictEqual(row.highlightRulesVersion, HIGHLIGHT_RULES_VERSION - 1);
});

test('recomputeStaleHighlights: an active event with a NULL version is left unchanged (the first fill is Story 11.11)', async () => {
  const fresh = await makeEvent('2090-02-10', { highlight: null, highlightRulesVersion: null });
  await recomputeStaleHighlights();
  const row = (await read([fresh.id])).get(fresh.id)!;
  assert.strictEqual(row.highlight, null);
  assert.strictEqual(row.highlightRulesVersion, null);
});

test('recomputeStaleHighlights: an active event at the current version is not touched', async () => {
  const current = await makeEvent('2090-03-10', { highlight: 'kept as stored', highlightRulesVersion: HIGHLIGHT_RULES_VERSION });
  await recomputeStaleHighlights();
  assert.strictEqual((await read([current.id])).get(current.id)!.highlight, 'kept as stored');
});

test('recomputeStaleHighlights: the batch cap limits one run and the next run continues', async () => {
  const fixtures = [];
  for (const day of ['04', '05', '06']) fixtures.push(await makeEvent(`2090-04-${day}`, { highlight: POC_TEXT, highlightRulesVersion: 0 }));
  const ids = fixtures.map((f) => f.id);
  const doneCount = async () => [...(await read(ids)).values()].filter((r) => r.highlightRulesVersion === HIGHLIGHT_RULES_VERSION).length;
  // The run's cap is shared with any other stale active row of the database, so assert on the fixtures only and loop to completion.
  const first = await recomputeStaleHighlights({ batch: 2 });
  // Three fixtures are stale, so the cap of 2 is reached: exactly two events are refreshed (a run that refreshed nothing would give 0).
  assert.strictEqual(first, 2);
  const afterFirst = await doneCount();
  assert.ok(afterFirst <= 2, 'at most two of the three fixtures were refreshed by the capped run');
  const second = await recomputeStaleHighlights({ batch: 1 });
  assert.strictEqual(second, 1, 'the next run continues with the next stale event, again exactly its cap');
  for (let i = 0; i < 5 && (await doneCount()) < 3; i += 1) await recomputeStaleHighlights({ batch: 2 });
  assert.strictEqual(await doneCount(), 3);
});

test('recomputeStaleHighlights: a failing event is logged and the others still run', async () => {
  const good = await makeEvent('2090-05-01', { highlight: POC_TEXT, highlightRulesVersion: 0 });
  const original = db.transaction.bind(db);
  let calls = 0;
  const mutable = db as unknown as { transaction: typeof db.transaction };
  mutable.transaction = ((fn: Parameters<typeof db.transaction>[0], cfg?: Parameters<typeof db.transaction>[1]) => {
    calls += 1;
    if (calls === 1) return Promise.reject(new Error('blip'));
    return original(fn, cfg);
  }) as typeof db.transaction;
  const errors: unknown[][] = [];
  const realError = console.error;
  console.error = (...args: unknown[]) => { errors.push(args); };
  try {
    await recomputeStaleHighlights();
  } finally {
    mutable.transaction = original as typeof db.transaction;
    console.error = realError;
  }
  assert.ok(errors.length >= 1);
  // The first event failed (whichever it was); the run did not throw. A second run completes the fixture.
  await recomputeStaleHighlights();
  assert.strictEqual((await read([good.id])).get(good.id)!.highlightRulesVersion, HIGHLIGHT_RULES_VERSION);
});

test('recomputeStaleHighlights: a soft-deleted event is not touched', async () => {
  const gone = await makeEvent('2090-06-01', { highlight: POC_TEXT, highlightRulesVersion: 0 });
  await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, gone.id));
  await recomputeStaleHighlights();
  assert.strictEqual((await read([gone.id])).get(gone.id)!.highlightRulesVersion, 0);
});

test('recomputeStaleHighlights: a failing event does not use up the batch: the next stale event is still refreshed (no starvation)', async () => {
  const fixtures = [];
  for (const day of ['01', '02']) fixtures.push(await makeEvent(`2090-07-${day}`, { highlight: POC_TEXT, highlightRulesVersion: 0 }));
  const original = db.transaction.bind(db);
  let calls = 0;
  const mutable = db as unknown as { transaction: typeof db.transaction };
  mutable.transaction = ((fn: Parameters<typeof db.transaction>[0], cfg?: Parameters<typeof db.transaction>[1]) => {
    calls += 1;
    if (calls === 1) return Promise.reject(new Error('poison'));
    return original(fn, cfg);
  }) as typeof db.transaction;
  const realError = console.error;
  console.error = () => {};
  let count: number;
  try {
    count = await recomputeStaleHighlights({ batch: 1, pageSize: 1 });
  } finally {
    mutable.transaction = original as typeof db.transaction;
    console.error = realError;
  }
  assert.strictEqual(count, 1, 'the failure did not count toward the batch of 1: one event was still refreshed');
  assert.strictEqual(calls, 2, 'one failed attempt, then one success');
});

test('recomputeStaleHighlights: the failure cap stops a run that only fails', async () => {
  await makeEvent('2090-07-10', { highlight: POC_TEXT, highlightRulesVersion: 0 });
  const original = db.transaction.bind(db);
  let calls = 0;
  const mutable = db as unknown as { transaction: typeof db.transaction };
  mutable.transaction = (() => {
    calls += 1;
    return Promise.reject(new Error('all fail'));
  }) as typeof db.transaction;
  const realError = console.error;
  console.error = () => {};
  try {
    assert.strictEqual(await recomputeStaleHighlights({ maxFailures: 1, pageSize: 1 }), 0);
  } finally {
    mutable.transaction = original as typeof db.transaction;
    console.error = realError;
  }
  assert.strictEqual(calls, 1);
});

test('recomputeStaleHighlights: the time budget stops the run before the next event', async () => {
  const fixture = await makeEvent('2090-07-20', { highlight: POC_TEXT, highlightRulesVersion: 0 });
  let reads = 0;
  // The first read sets the deadline; every later read is past it.
  const clock = () => (reads++ === 0 ? 0 : 1_000_000);
  assert.strictEqual(await recomputeStaleHighlights({ budgetMs: 1000, clock }), 0);
  assert.strictEqual((await read([fixture.id])).get(fixture.id)!.highlightRulesVersion, 0, 'nothing was refreshed after the deadline');
  assert.ok(HIGHLIGHT_RECOMPUTE_BUDGET_MS > 0 && HIGHLIGHT_RECOMPUTE_MAX_FAILURES > 0);
});

// AC 14, last sentence: `buildActiveEventCondition` reads REAL schedule dates, so it still counts an event whose only flagged row is a
// dummy date, or whose rows are all blocked (vendor-only), as active. Both are therefore stale-recomputed like any other active event.
async function makeEventWithRows(over: Partial<typeof events.$inferInsert>, rows: Array<Partial<typeof schedules.$inferInsert> & { eventStartDate: string }>) {
  const [event] = await db
    .insert(events)
    .values({ eventName: `Recompute Fixture ${Math.random().toString(36).slice(2)}`, location: 'Nowhere', hasPrivateContact: false, ...over })
    .returning();
  eventIds.push(event.id);
  await db.insert(schedules).values(rows.map((row) => ({ eventId: event.id, isMainSchedule: false, ...row })));
  await refreshEventDerivedFields(db, event.id);
  return event;
}

async function isActive(id: string): Promise<boolean> {
  const rows = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.id, id), buildActiveEventCondition(new Date().toISOString(), events)));
  return rows.length === 1;
}

test('buildActiveEventCondition: an event whose only flagged row is a dummy date is still active, and its stale highlight is recomputed', async () => {
  const competition = await makeEventWithRows(
    { types: ['COMPETITION'], highlight: POC_TEXT, highlightRulesVersion: 0 },
    [{ eventStartDate: '2090-08-01', eventEndDate: '2090-08-10', stage: 'registration', title: 'Pendaftaran' }]
  );
  const [row] = await db.select().from(schedules).where(eq(schedules.eventId, competition.id));
  assert.strictEqual(row.isDisplay, true);
  assert.strictEqual(row.displayIsDummy, true, 'the only flagged row is the dummy registration-end date');
  assert.strictEqual(await isActive(competition.id), true);
  await recomputeStaleHighlights();
  assert.strictEqual((await read([competition.id])).get(competition.id)!.highlightRulesVersion, HIGHLIGHT_RULES_VERSION);
});

test('buildActiveEventCondition: an event whose rows are all blocked (no flagged row) is still active, and its stale highlight is recomputed', async () => {
  const vendorOnly = await makeEventWithRows(
    { types: ['PERFORMANCE'], highlight: POC_TEXT, highlightRulesVersion: 0 },
    [
      { eventStartDate: '2090-09-01', eventEndDate: '2090-09-10', stage: 'registration', title: 'Pendaftaran tenant' },
      { eventStartDate: '2090-09-02', eventEndDate: '2090-09-11', stage: 'registration', title: 'Daftar booth UMKM' },
    ]
  );
  const rows = await db.select().from(schedules).where(eq(schedules.eventId, vendorOnly.id));
  assert.deepStrictEqual(rows.map((r) => r.isDisplay), [false, false]);
  assert.strictEqual(await isActive(vendorOnly.id), true);
  await recomputeStaleHighlights();
  assert.strictEqual((await read([vendorOnly.id])).get(vendorOnly.id)!.highlightRulesVersion, HIGHLIGHT_RULES_VERSION);
});
