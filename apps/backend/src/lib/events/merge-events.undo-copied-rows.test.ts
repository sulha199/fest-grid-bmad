import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { events, schedules, eventMerges, eventSlugAliases, eventMatchCandidates, calendarAdditions, favorites, reports, eventPosts, registrationOptions, users } from '@festgrid/database';
import { mergeEvents, undoEventMerge } from './merge-events.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';

// Story 11.35 (AC 4, 10, owner answer 1): the merge journal records the schedule rows it copies onto the winner, and an undo removes
// the copied `month` rows that nothing references (a copied `day` row stays, Story 3.6w). Fictional June 2094 data only.
test('undoEventMerge removes the month rows a merge copied (Story 11.35)', async (t) => {
  const suffix = Date.now() + '-ucr';
  const [moderator] = await db.insert(users).values({ email: `ucr-mod-${suffix}@example.com`, name: 'Mod', role: 'moderator' }).returning();
  const [visitor] = await db.insert(users).values({ email: `ucr-user-${suffix}@example.com`, name: 'Visitor' }).returning();
  const createdEventIds: string[] = [];
  t.after(async () => {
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
    await db.delete(users).where(inArray(users.id, [moderator.id, visitor.id]));
  });

  async function make(name: string, rows: { start: string; end: string | null; precision: 'day' | 'month' }[]) {
    const [event] = await db.insert(events).values({ eventName: `${name} ${suffix}`, location: 'Nowhere' }).returning();
    createdEventIds.push(event.id);
    await db.insert(schedules).values(rows.map((r) => ({ eventId: event.id, eventStartDate: r.start, eventEndDate: r.end, datePrecision: r.precision })));
    await refreshEventDerivedFields(db, event.id);
    return event;
  }
  const rowsOf = async (eventId: string) =>
    (await db.select().from(schedules).where(eq(schedules.eventId, eventId))).sort((a, b) => a.datePrecision.localeCompare(b.datePrecision));
  const MONTH = { start: '2094-06-01', end: '2094-06-30', precision: 'month' as const };
  const DAY = { start: '2094-06-14', end: null, precision: 'day' as const };

  await t.test('merge, then undo: the copied month row is removed and both events are restored', async () => {
    const winner = await make('Ucr dated winner', [DAY]);
    const loser = await make('Ucr placeholder', [MONTH]);
    const { merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    const afterMerge = await rowsOf(winner.id);
    assert.deepStrictEqual(afterMerge.map((r) => r.datePrecision), ['day', 'month']);
    const copied = afterMerge.find((r) => r.datePrecision === 'month')!;
    assert.deepStrictEqual(merge.copiedScheduleIds, [copied.id], 'the journal names the copied row');
    const [journal] = await db.select().from(eventMerges).where(eq(eventMerges.id, merge.id));
    assert.deepStrictEqual(journal.copiedScheduleIds, [copied.id]);

    const restored = await undoEventMerge(db, merge.id, moderator.id);
    assert.strictEqual(restored.id, loser.id);
    assert.strictEqual(restored.deletedAt, null);
    assert.strictEqual(restored.mergedIntoEventId, null);
    assert.deepStrictEqual((await rowsOf(winner.id)).map((r) => r.datePrecision), ['day'], 'the copied month row is gone');
    assert.deepStrictEqual((await rowsOf(loser.id)).map((r) => r.datePrecision), ['month'], 'the placeholder keeps its own row');
    const [winnerAfter] = await db.select().from(events).where(eq(events.id, winner.id));
    assert.strictEqual(winnerAfter.deletedAt, null);
  });

  await t.test('a copied month row that a calendar addition references is kept', async () => {
    const winner = await make('Ucr referenced winner', [DAY]);
    const loser = await make('Ucr referenced placeholder', [MONTH]);
    const { merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    const copied = (await rowsOf(winner.id)).find((r) => r.datePrecision === 'month')!;
    await db.insert(calendarAdditions).values({ userId: visitor.id, eventId: winner.id, scheduleId: copied.id, deletedAt: new Date() });
    await undoEventMerge(db, merge.id, moderator.id);
    assert.deepStrictEqual((await rowsOf(winner.id)).map((r) => r.datePrecision), ['day', 'month'], 'a soft-deleted addition still counts as a reference');
  });

  await t.test('a journal row from before the column ([]) leaves its copies, as before', async () => {
    const winner = await make('Ucr old winner', [DAY]);
    const loser = await make('Ucr old placeholder', [MONTH]);
    const { merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    await db.update(eventMerges).set({ copiedScheduleIds: [] }).where(eq(eventMerges.id, merge.id));
    await undoEventMerge(db, merge.id, moderator.id);
    assert.deepStrictEqual((await rowsOf(winner.id)).map((r) => r.datePrecision), ['day', 'month']);
  });

  await t.test('a copied day row stays (Story 3.6w), and a merge with no copy journals []', async () => {
    const dayWinner = await make('Ucr day winner', [{ start: '2094-06-20', end: null, precision: 'day' }]);
    const dayLoser = await make('Ucr day loser', [{ start: '2094-06-21', end: null, precision: 'day' }]);
    const { merge: copyMerge } = await mergeEvents(db, dayWinner.id, dayLoser.id, moderator.id, null);
    assert.strictEqual(copyMerge.copiedScheduleIds.length, 1);
    await undoEventMerge(db, copyMerge.id, moderator.id);
    assert.strictEqual((await rowsOf(dayWinner.id)).length, 2, 'the copied day row is left');

    const sameWinner = await make('Ucr same winner', [MONTH]);
    const sameLoser = await make('Ucr same loser', [MONTH]);
    const { merge: noCopy } = await mergeEvents(db, sameWinner.id, sameLoser.id, moderator.id, null);
    assert.deepStrictEqual(noCopy.copiedScheduleIds, []);
    await undoEventMerge(db, noCopy.id, moderator.id);
    assert.strictEqual((await rowsOf(sameWinner.id)).length, 1);
  });

  await t.test('a copied month row that was edited to a day row, or is already gone, is left without an error', async () => {
    const winner = await make('Ucr edited winner', [DAY]);
    const loser = await make('Ucr edited placeholder', [MONTH]);
    const { merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    const copied = (await rowsOf(winner.id)).find((r) => r.datePrecision === 'month')!;
    await db.update(schedules).set({ datePrecision: 'day', eventStartDate: '2094-06-25', eventEndDate: null }).where(eq(schedules.id, copied.id));
    await undoEventMerge(db, merge.id, moderator.id);
    assert.strictEqual((await rowsOf(winner.id)).length, 2);

    const winner2 = await make('Ucr gone winner', [DAY]);
    const loser2 = await make('Ucr gone placeholder', [MONTH]);
    const { merge: merge2 } = await mergeEvents(db, winner2.id, loser2.id, moderator.id, null);
    const copied2 = (await rowsOf(winner2.id)).find((r) => r.datePrecision === 'month')!;
    await db.delete(schedules).where(eq(schedules.id, copied2.id));
    await undoEventMerge(db, merge2.id, moderator.id);
    assert.strictEqual((await rowsOf(winner2.id)).length, 1);
  });
});
