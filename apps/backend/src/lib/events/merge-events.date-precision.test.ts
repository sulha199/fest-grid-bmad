import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { events, schedules, eventMerges, eventSlugAliases, eventMatchCandidates, calendarAdditions, favorites, reports, eventPosts, registrationOptions, users } from '@festgrid/database';
import { mergeEvents, undoEventMerge } from './merge-events.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';

// Story 11.33 (AC 8, 9): a merge copies a loser's `month` row as a `month` row (never a guessed first-of-month `day`), matches rows by start
// date AND precision, and reports whether the winner gained its first displayed `day` row. Fictional May 2093 data only.
test('mergeEvents keeps the date precision of the rows it copies (Story 11.33)', async (t) => {
  const suffix = Date.now() + '-mdp';
  const [moderator] = await db.insert(users).values({ email: `mdp-mod-${suffix}@example.com`, name: 'Mod', role: 'moderator' }).returning();
  const createdEventIds: string[] = [];
  t.after(async () => {
    // Every table a merge or its undo writes for an event of this file, by the ids this file created (testing.md: the row-count ratchet).
    await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, createdEventIds));
    await db.delete(eventMerges).where(inArray(eventMerges.winnerEventId, createdEventIds));
    await db.delete(eventMerges).where(inArray(eventMerges.loserEventId, createdEventIds));
    await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, createdEventIds));
    await db.delete(calendarAdditions).where(inArray(calendarAdditions.eventId, createdEventIds));
    await db.delete(favorites).where(inArray(favorites.eventId, createdEventIds));
    await db.delete(reports).where(inArray(reports.eventId, createdEventIds));
    await db.delete(eventPosts).where(inArray(eventPosts.eventId, createdEventIds));
    await db.delete(registrationOptions).where(inArray(registrationOptions.eventId, createdEventIds));
    await db.delete(schedules).where(inArray(schedules.eventId, createdEventIds));
    await db.delete(events).where(inArray(events.id, createdEventIds));
    await db.delete(users).where(eq(users.id, moderator.id));
  });

  async function make(name: string, rows: { start: string; end: string | null; precision: 'day' | 'month' }[]) {
    const [event] = await db.insert(events).values({ eventName: `${name} ${suffix}`, location: 'Nowhere' }).returning();
    createdEventIds.push(event.id);
    await db.insert(schedules).values(rows.map((r) => ({ eventId: event.id, eventStartDate: r.start, eventEndDate: r.end, datePrecision: r.precision })));
    await refreshEventDerivedFields(db, event.id);
    return event;
  }
  const rowsOf = async (eventId: string) => (await db.select().from(schedules).where(eq(schedules.eventId, eventId))).sort((a, b) => a.datePrecision.localeCompare(b.datePrecision));

  await t.test('a month row copied onto a winner stays month, and a day row on the same start date is a different row', async () => {
    const winner = await make('Mdp winner', [{ start: '2093-05-01', end: null, precision: 'day' }]);
    const loser = await make('Mdp loser', [{ start: '2093-05-01', end: '2093-05-31', precision: 'month' }]);
    const { gainedFirstDisplayedDayRow } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    const rows = await rowsOf(winner.id);
    assert.deepStrictEqual(rows.map((r) => [r.eventStartDate, r.eventEndDate, r.datePrecision]), [['2093-05-01', null, 'day'], ['2093-05-01', '2093-05-31', 'month']]);
    assert.strictEqual(gainedFirstDisplayedDayRow, false, 'the winner already had a day row');
  });

  await t.test('two month rows of one month are one row (mapped, not copied)', async () => {
    const winner = await make('Mdp winner two', [{ start: '2093-06-01', end: '2093-06-30', precision: 'month' }]);
    const loser = await make('Mdp loser two', [{ start: '2093-06-01', end: '2093-06-30', precision: 'month' }]);
    await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    assert.strictEqual((await rowsOf(winner.id)).length, 1);
  });

  await t.test('a month-only winner that receives a day row gains its first displayed day row; undo restores both events', async () => {
    const winner = await make('Mdp winner three', [{ start: '2093-07-01', end: '2093-07-31', precision: 'month' }]);
    const loser = await make('Mdp loser three', [{ start: '2093-07-14', end: null, precision: 'day' }]);
    const { gainedFirstDisplayedDayRow, merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    assert.strictEqual(gainedFirstDisplayedDayRow, true);
    const restored = await undoEventMerge(db, merge.id, moderator.id);
    assert.strictEqual(restored.deletedAt, null);
    assert.strictEqual(restored.mergedIntoEventId, null);
    // Owner decision (2026-12-23): the undo does not remove copied schedule rows in part A (Story 11.35 owns that clause of AC 9).
  });
});
