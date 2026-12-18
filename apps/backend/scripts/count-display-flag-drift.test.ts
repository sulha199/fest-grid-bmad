import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { countDisplayFlagDrift, formatDriftReport } from './count-display-flag-drift.js';

// Story 11.11 (AC 11): the read-only drift count. Local database, made-up fixtures (2090 is active at any real "now").
assertLocalDatabase();

const eventIds: string[] = [];
async function makeEvent(name: string, isDisplay: boolean): Promise<string> {
  const [event] = await db.insert(events).values({ eventName: `Drift Count Fixture ${name}`, location: 'Nowhere' }).returning({ id: events.id });
  eventIds.push(event.id);
  await db.insert(schedules).values({ eventId: event.id, eventStartDate: '2090-02-01', title: 'Konser', stage: 'event', isDisplay, isMainSchedule: true });
  return event.id;
}
test.after(async () => {
  if (eventIds.length > 0) await db.delete(events).where(inArray(events.id, eventIds));
});

test('the count finds the drifted fixture and not the clean one; the output has counts and ids only; a write in the count transaction fails', async () => {
  const clean = await makeEvent('clean', true);
  const drifted = await makeEvent('drifted', false);
  const report = await db.transaction(async (tx) => countDisplayFlagDrift(tx, new Date()), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  assert.ok(report.eventsScanned >= 2);
  assert.ok(report.drift.some((d) => d.eventId === drifted));
  assert.ok(!report.drift.some((d) => d.eventId === clean));
  const text = formatDriftReport({ eventsScanned: report.eventsScanned, drift: report.drift.filter((d) => d.eventId === drifted) }).join('\n');
  assert.match(text, /drifted events: 1, drifted schedule rows: 1/);
  assert.match(text, /is_display=1 is_main_schedule=0/);
  assert.ok(text.includes(drifted) && !text.includes('Drift Count Fixture') && !text.includes('Konser'));
  assert.ok(text.includes('drift found'));

  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.update(schedules).set({ isDisplay: true }).where(eq(schedules.eventId, drifted));
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' }),
  );
});

test('a clean report says nothing about drift, and a long list is capped at 50 ids', () => {
  assert.deepStrictEqual(formatDriftReport({ eventsScanned: 3, drift: [] }), [
    'active events scanned: 3',
    'drifted events: 0, drifted schedule rows: 0',
    'drifted events by kind: is_display=0 is_main_schedule=0',
  ]);
  const many = Array.from({ length: 60 }, (_, i) => ({ eventId: `id-${i}`, kinds: ['is_main_schedule' as const], rows: 1, latestScheduleWriteAt: null }));
  const lines = formatDriftReport({ eventsScanned: 60, drift: many });
  assert.ok(lines.includes('  ... and 10 more'));
  assert.strictEqual(lines.filter((l) => l.startsWith('  id-')).length, 50);
  assert.ok(lines.some((l) => l.includes('latest-schedule-write=none')));
});

test('the script opens its database connection only when run, never on import', () => {
  const source = fs.readFileSync(path.join(__dirname, 'count-display-flag-drift.ts'), 'utf8');
  assert.ok(!/^import .*db\/client/m.test(source));
});
