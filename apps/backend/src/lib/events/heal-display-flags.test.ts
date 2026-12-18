import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { HEAL_DISPLAY_FLAGS_BATCH, HEAL_DISPLAY_FLAGS_BUDGET_MS, HEAL_DISPLAY_FLAGS_FAILURE_COOLDOWN_MS, HEAL_DISPLAY_FLAGS_MAX_FAILURES, findDisplayFlagDrift, healDisplayFlags, resetHealDisplayFlagsFailures } from './heal-display-flags.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';

// Story 11.11 -- the healing step and the one definition of drift. Local database, made-up fixtures (2090 is active at any real "now", 2001 is past).
assertLocalDatabase();

const eventIds: string[] = [];
const names = new Map<string, string>();

async function makeEvent(key: string, start: string, rows: Array<{ title: string; stage: 'event' | 'registration'; isDisplay: boolean; main?: boolean }>): Promise<string> {
  const [event] = await db.insert(events).values({ eventName: `Heal Fixture ${key}`, location: 'Nowhere', types: ['PERFORMANCE'] }).returning({ id: events.id });
  eventIds.push(event.id);
  names.set(key, event.id);
  for (const [i, row] of rows.entries()) {
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: start, title: row.title, stage: row.stage, isDisplay: row.isDisplay, isMainSchedule: row.main ?? i === 0 });
  }
  return event.id;
}
const idOf = (key: string) => names.get(key) as string;
const flagsOf = async (key: string) => (await db.select({ d: schedules.isDisplay, m: schedules.isMainSchedule }).from(schedules).where(eq(schedules.eventId, idOf(key)))).map((r) => [r.d, r.m]);

test.before(async () => {
  await makeEvent('drifted', '2090-01-10', [{ title: 'Konser Satu', stage: 'event', isDisplay: false }]);
  await makeEvent('drifted2', '2090-01-11', [{ title: 'Konser Dua', stage: 'event', isDisplay: false }]);
  await makeEvent('clean', '2090-01-12', [{ title: 'Konser Bersih', stage: 'event', isDisplay: true }]);
  await makeEvent('past', '2001-01-10', [{ title: 'Konser Lama', stage: 'event', isDisplay: false }]);
  // A vendor-only event: no row is flagged, and stored that way it is not drift.
  await makeEvent('vendor', '2090-01-13', [{ title: 'Tenant Registration', stage: 'registration', isDisplay: false }]);
});
test.after(async () => {
  if (eventIds.length > 0) await db.delete(events).where(inArray(events.id, eventIds));
});

test('the bounds are named constants', () => {
  assert.strictEqual(HEAL_DISPLAY_FLAGS_BATCH, 100);
  assert.strictEqual(HEAL_DISPLAY_FLAGS_MAX_FAILURES, 20);
  assert.strictEqual(HEAL_DISPLAY_FLAGS_BUDGET_MS, 60_000);
});

test('findDisplayFlagDrift: names drifted events with kind, row count and write time; clean, vendor-only and unknown ids are not drift', async () => {
  const drift = await findDisplayFlagDrift(db, [idOf('drifted'), idOf('clean'), idOf('vendor'), idOf('past'), '00000000-0000-4000-8000-000000000000']);
  assert.deepStrictEqual(drift.map((d) => [d.eventId, d.kinds, d.rows]), [
    [idOf('drifted'), ['is_display'], 1],
    [idOf('past'), ['is_display'], 1],
  ]);
  assert.ok(drift[0].latestScheduleWriteAt instanceof Date);
  assert.deepStrictEqual(await findDisplayFlagDrift(db, []), []);
});

test('healDisplayFlags: a drifted active event is repaired and counted; clean, vendor-only and past events are not touched', async () => {
  const cleanBefore = (await db.select().from(schedules).where(eq(schedules.eventId, idOf('clean'))))[0];
  const pastBefore = await flagsOf('past');
  const repaired = await healDisplayFlags({ batch: 10_000 });
  assert.ok(repaired >= 2);
  assert.deepStrictEqual(await flagsOf('drifted'), [[true, true]]);
  assert.deepStrictEqual(await flagsOf('drifted2'), [[true, true]]);
  assert.deepStrictEqual(await flagsOf('past'), pastBefore, 'a past event is never swept');
  assert.deepStrictEqual(await flagsOf('vendor'), [[false, true]]);
  const cleanAfter = (await db.select().from(schedules).where(eq(schedules.eventId, idOf('clean'))))[0];
  assert.deepStrictEqual(cleanAfter, cleanBefore, 'an event with no drift is not written');
  const [event] = await db.select({ v: events.highlightRulesVersion }).from(events).where(eq(events.id, idOf('clean')));
  assert.strictEqual(event.v, null);
  // Nothing of the fixtures is left to repair (the count of AC 11 is 0 for them), and a second run repairs none of them.
  assert.deepStrictEqual(await findDisplayFlagDrift(db, [idOf('drifted'), idOf('drifted2'), idOf('clean'), idOf('vendor')]), []);
});

test('healDisplayFlags: the batch cap, the failure cap and the time budget stop the run', async () => {
  for (const key of ['drifted', 'drifted2']) await db.update(schedules).set({ isDisplay: false }).where(eq(schedules.eventId, idOf(key)));
  const repairedIds: string[] = [];
  const repair = async (executor: Parameters<typeof refreshEventDerivedFields>[0], id: string) => {
    repairedIds.push(id);
    return refreshEventDerivedFields(executor, id);
  };
  assert.strictEqual(await healDisplayFlags({ batch: 0, repair }), 0, 'a batch of 0 repairs nothing');
  assert.strictEqual(await healDisplayFlags({ maxFailures: 0, repair }), 0, 'no failures allowed: the run does not start');
  let tick = 0;
  assert.strictEqual(await healDisplayFlags({ budgetMs: 10, clock: () => (tick += 100), repair }), 0, 'an exhausted budget stops before the first event');
  assert.deepStrictEqual(repairedIds, []);
  const one = await healDisplayFlags({ batch: 1, repair });
  assert.strictEqual(one, 1);
  assert.strictEqual(repairedIds.length, 1);
  await healDisplayFlags({ batch: 10_000 }); // leave the fixtures healed
});

test('healDisplayFlags: a failing event is stepped over and never hides a later one', async () => {
  for (const key of ['drifted', 'drifted2']) await db.update(schedules).set({ isDisplay: false }).where(eq(schedules.eventId, idOf(key)));
  const errors: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    const first = [idOf('drifted'), idOf('drifted2')].sort()[0];
    const repair = async (executor: Parameters<typeof refreshEventDerivedFields>[0], id: string) => {
      if (id === first) throw new Error('boom');
      return refreshEventDerivedFields(executor, id);
    };
    const repaired = await healDisplayFlags({ batch: 10_000, maxFailures: 5, repair });
    assert.ok(repaired >= 1);
    const second = [idOf('drifted'), idOf('drifted2')].sort()[1];
    const rows = await db.select({ d: schedules.isDisplay }).from(schedules).where(inArray(schedules.eventId, [first, second]));
    assert.deepStrictEqual(rows.map((r) => r.d).sort(), [false, true], 'the failing event is left as it was, the later one is repaired');
    assert.ok(errors.some((args) => String(args[0]).includes(first)));
  } finally {
    console.error = original;
  }

  // Review 2026-12-18: the failed event is remembered, so the next run steps over it without spending the failure budget.
  const first = [idOf('drifted'), idOf('drifted2')].sort()[0];
  const attempted: string[] = [];
  const spy = async (executor: Parameters<typeof refreshEventDerivedFields>[0], id: string) => {
    attempted.push(id);
    return refreshEventDerivedFields(executor, id);
  };
  await healDisplayFlags({ batch: 10_000, maxFailures: 1, repair: spy });
  assert.ok(!attempted.includes(first), 'an event that failed a moment ago is skipped');
  // After the cooldown (a clock far ahead) it is tried again.
  await healDisplayFlags({ batch: 10_000, repair: spy, clock: () => Date.now() + HEAL_DISPLAY_FLAGS_FAILURE_COOLDOWN_MS + 1 });
  assert.ok(attempted.includes(first), 'after the cooldown it is tried again');
  resetHealDisplayFlagsFailures();
  await healDisplayFlags({ batch: 10_000 });
});
