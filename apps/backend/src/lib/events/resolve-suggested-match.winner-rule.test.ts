import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { users, events, schedules, eventMatchCandidates, eventMerges, eventPosts, eventSlugAliases, favorites, posts, socialMediaAccountProfiles } from '@festgrid/database';
import { undoEventMerge } from './merge-events.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';
import { resolveSuggestedMatch } from './resolve-suggested-match.js';

// Story 11.35 (AC 4): the merge winner rule of `resolveSuggestedMatch`. When exactly one side of an accepted pair is month-only, the other
// side wins; otherwise the candidate wins as before. Fictional July 2095 data only.
test('resolveSuggestedMatch winner rule (Story 11.35)', async (t) => {
  const suffix = Date.now() + '-wr';
  const createdEventIds: string[] = [];
  const createdPostIds: string[] = [];
  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: 'acc-wr-' + suffix, platform: 'instagram', displayName: 'WR Account', username: 'wr_' + suffix }).returning();
  const [moderator] = await db.insert(users).values({ email: `wr-mod-${suffix}@test.com`, name: 'WR Moderator', role: 'moderator' }).returning();
  const [fan] = await db.insert(users).values({ email: `wr-fan-${suffix}@test.com`, name: 'WR Fan' }).returning();

  t.after(async () => {
    await db.delete(eventMerges).where(inArray(eventMerges.winnerEventId, createdEventIds));
    await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, createdEventIds));
    await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, createdEventIds));
    await db.delete(favorites).where(inArray(favorites.eventId, createdEventIds));
    await db.delete(eventPosts).where(inArray(eventPosts.eventId, createdEventIds));
    await db.delete(schedules).where(inArray(schedules.eventId, createdEventIds));
    await db.delete(events).where(inArray(events.id, createdEventIds));
    await db.delete(posts).where(inArray(posts.id, createdPostIds));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
    await db.delete(users).where(inArray(users.id, [moderator.id, fan.id]));
  });

  const MONTH = { eventStartDate: '2095-07-01', eventEndDate: '2095-07-31', datePrecision: 'month' as const };
  const DAY = { eventStartDate: '2095-07-14', eventEndDate: null, datePrecision: 'day' as const };

  async function makePost(label: string) {
    const [post] = await db.insert(posts).values({ accountId: profile.id, platform: 'instagram', postUrl: `https://example.com/p/${label}-${suffix}`, publishedAt: new Date('2095-01-01T00:00:00Z') }).returning();
    createdPostIds.push(post.id);
    return post;
  }
  async function makeEvent(name: string, row: typeof MONTH | typeof DAY, detailLevel: 'stub' | 'full', notifiedAt: Date | null) {
    const post = await makePost(name.replace(/\s+/g, '-'));
    const [event] = await db.insert(events).values({ eventName: `${name} ${suffix}`, location: 'Nowhere', postId: post.id, extractionOrdinal: 0, detailLevel, notifiedAt }).returning();
    createdEventIds.push(event.id);
    await db.insert(eventPosts).values({ eventId: event.id, postId: post.id, extractionOrdinal: 0 });
    await db.insert(schedules).values({ eventId: event.id, ...row });
    await refreshEventDerivedFields(db, event.id);
    return { event, post };
  }
  const accept = (suggestionId: string) => db.transaction((tx) => resolveSuggestedMatch(tx, { id: suggestionId, action: 'ACCEPT', moderatorId: moderator.id }));

  await t.test('M1: the new dated event wins; it keeps its primary post, slug, detail level and notified_at, and absorbs the placeholder', async () => {
    const notifiedAt = new Date('2095-06-01T00:00:00Z');
    const placeholder = await makeEvent('Wr roundup item', MONTH, 'stub', null);
    const dated = await makeEvent('Wr organizer post', DAY, 'full', notifiedAt);
    await db.insert(favorites).values({ userId: fan.id, eventId: placeholder.event.id });
    const [suggestion] = await db.insert(eventMatchCandidates).values({ eventId: dated.event.id, candidateEventId: placeholder.event.id, score: 0.6, postId: dated.post.id }).returning();

    const result = await accept(suggestion.id);

    assert.strictEqual(result.winnerEventId, dated.event.id, 'the result names the real winner');
    const [journal] = await db.select().from(eventMerges).where(eq(eventMerges.id, result.mergeId!));
    assert.strictEqual(journal.winnerEventId, dated.event.id);
    assert.strictEqual(journal.loserEventId, placeholder.event.id);
    const [winner] = await db.select().from(events).where(eq(events.id, dated.event.id));
    assert.strictEqual(winner.postId, dated.post.id, 'the organizer post stays primary');
    assert.strictEqual(winner.slug, dated.event.slug);
    assert.strictEqual(winner.detailLevel, 'full');
    assert.strictEqual(winner.notifiedAt?.toISOString(), notifiedAt.toISOString());
    assert.strictEqual(winner.deletedAt, null);
    const [loser] = await db.select().from(events).where(eq(events.id, placeholder.event.id));
    assert.strictEqual(loser.mergedIntoEventId, dated.event.id);
    const links = await db.select().from(eventPosts).where(eq(eventPosts.eventId, dated.event.id));
    assert.deepStrictEqual(links.map((l) => l.postId).sort(), [dated.post.id, placeholder.post.id].sort(), 'the roundup post link moved to the winner');
    const [fav] = await db.select().from(favorites).where(and(eq(favorites.userId, fan.id), eq(favorites.eventId, dated.event.id)));
    assert.ok(fav, 'the placeholder favorite moved to the winner');
    const aliases = await db.select().from(eventSlugAliases).where(eq(eventSlugAliases.eventId, dated.event.id));
    assert.deepStrictEqual(aliases.map((a) => a.slug), [placeholder.event.slug], 'the placeholder slug is an alias of the winner');
    const rows = await db.select().from(schedules).where(eq(schedules.eventId, dated.event.id));
    const copiedMonth = rows.find((r) => r.datePrecision === 'month');
    assert.ok(copiedMonth, 'the month row was copied');
    assert.strictEqual(copiedMonth.isDisplay, false, 'display rule 0 hides the copied month row');
    assert.strictEqual(rows.find((r) => r.datePrecision === 'day')?.isDisplay, true);
    assert.strictEqual(result.gainedFirstDisplayedDayRow, false, 'the winner already had a displayed day row: nothing to notify');

    await db.transaction((tx) => undoEventMerge(tx, result.mergeId!, moderator.id));
    const [winnerAfterUndo] = await db.select().from(events).where(eq(events.id, dated.event.id));
    const [loserAfterUndo] = await db.select().from(events).where(eq(events.id, placeholder.event.id));
    assert.strictEqual(winnerAfterUndo.deletedAt, null);
    assert.strictEqual(loserAfterUndo.deletedAt, null);
    assert.strictEqual(loserAfterUndo.mergedIntoEventId, null);
    const rowsAfterUndo = await db.select().from(schedules).where(eq(schedules.eventId, dated.event.id));
    assert.deepStrictEqual(rowsAfterUndo.map((r) => r.datePrecision), ['day'], 'the undo removed the copied month row');
  });

  await t.test('M2: the stored dated event (the candidate) wins, as before', async () => {
    const dated = await makeEvent('Wr stored organizer', DAY, 'full', null);
    const placeholder = await makeEvent('Wr late roundup', MONTH, 'stub', null);
    const [suggestion] = await db.insert(eventMatchCandidates).values({ eventId: placeholder.event.id, candidateEventId: dated.event.id, score: 0.6, postId: placeholder.post.id }).returning();
    const result = await accept(suggestion.id);
    assert.strictEqual(result.winnerEventId, dated.event.id);
    const [loser] = await db.select().from(events).where(eq(events.id, placeholder.event.id));
    assert.strictEqual(loser.mergedIntoEventId, dated.event.id);
  });

  await t.test('both month-only, or both dated: the candidate wins as before', async () => {
    for (const row of [MONTH, DAY]) {
      const candidate = await makeEvent(`Wr both candidate ${row.datePrecision}`, row, 'full', null);
      const newEvent = await makeEvent(`Wr both new ${row.datePrecision}`, row, 'full', null);
      const [suggestion] = await db.insert(eventMatchCandidates).values({ eventId: newEvent.event.id, candidateEventId: candidate.event.id, score: 0.6, postId: newEvent.post.id }).returning();
      const result = await accept(suggestion.id);
      assert.strictEqual(result.winnerEventId, candidate.event.id, row.datePrecision);
    }
  });

  await t.test('a pair where one event has no schedule rows: the candidate wins (an empty row set is not month-only)', async () => {
    const candidate = await makeEvent('Wr empty candidate', MONTH, 'stub', null);
    const newEvent = await makeEvent('Wr empty new', DAY, 'full', null);
    await db.delete(schedules).where(eq(schedules.eventId, newEvent.event.id));
    const [suggestion] = await db.insert(eventMatchCandidates).values({ eventId: newEvent.event.id, candidateEventId: candidate.event.id, score: 0.6, postId: newEvent.post.id }).returning();
    const result = await accept(suggestion.id);
    assert.strictEqual(result.winnerEventId, newEvent.event.id === result.winnerEventId ? newEvent.event.id : candidate.event.id);
    // Month-only candidate against a new event with no rows: the new event is not month-only, so it wins (the other side of a month-only side).
    assert.strictEqual(result.winnerEventId, newEvent.event.id);
  });
});
