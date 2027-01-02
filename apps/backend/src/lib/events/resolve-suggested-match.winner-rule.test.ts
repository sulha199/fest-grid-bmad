import test from 'node:test';
import * as assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { users, events, schedules, eventMatchCandidates, eventMerges, eventPosts, eventSlugAliases, favorites, posts, socialMediaAccountProfiles, postAccountAssociations } from '@festgrid/database';
import { undoEventMerge } from './merge-events.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';
import { resolveSuggestedMatch } from './resolve-suggested-match.js';

// Story 11.35 (AC 4): the merge winner rule of `resolveSuggestedMatch`. When exactly one side of an accepted pair is month-only and that side is a stub, the other
// side wins when that month-only side is a stub (its primary post is not organizer-authored, or it has none); a month-only organizer-authored event
// stays the winner as before; otherwise the candidate wins as before (owner, 2026-12-25). Fictional July 2095 data only.
test('resolveSuggestedMatch winner rule (Story 11.35)', async (t) => {
  const suffix = Date.now() + '-wr';
  const createdEventIds: string[] = [];
  const createdPostIds: string[] = [];
  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: 'acc-wr-' + suffix, platform: 'instagram', displayName: 'WR Account', username: 'wr_' + suffix }).returning();
  const [curator] = await db.insert(socialMediaAccountProfiles).values({ accountId: 'acc-wr-cur-' + suffix, platform: 'instagram', displayName: 'WR Curator', username: 'wrcur_' + suffix, accountType: 'CURATOR_GUIDE' }).returning();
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
    await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, createdPostIds));
    await db.delete(posts).where(inArray(posts.id, createdPostIds));
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [profile.id, curator.id]));
    await db.delete(users).where(inArray(users.id, [moderator.id, fan.id]));
  });

  const MONTH = { eventStartDate: '2095-07-01', eventEndDate: '2095-07-31', datePrecision: 'month' as const };
  const DAY = { eventStartDate: '2095-07-14', eventEndDate: null, datePrecision: 'day' as const };

  type Author = 'organizer' | 'curator' | 'none';
  async function makePost(label: string, author: Exclude<Author, 'none'>) {
    const account = author === 'curator' ? curator : profile;
    const [post] = await db.insert(posts).values({ accountId: account.id, platform: 'instagram', postUrl: `https://example.com/p/${label}-${suffix}`, publishedAt: new Date('2095-01-01T00:00:00Z') }).returning();
    createdPostIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: account.id, role: 'PUBLISHER' });
    return post;
  }
  /** `author`: who wrote the primary post (`organizer`, `curator` = a roundup or curator stub) or `none` = no primary post at all. */
  async function makeEvent(name: string, row: typeof MONTH | typeof DAY, author: Author, notifiedAt: Date | null = null) {
    const post = author === 'none' ? null : await makePost(name.replace(/\s+/g, '-'), author);
    const [event] = await db
      .insert(events)
      .values({ eventName: `${name} ${suffix}`, location: 'Nowhere', detailLevel: author === 'organizer' ? 'full' : 'stub', notifiedAt, ...(post ? { postId: post.id, extractionOrdinal: 0 } : {}) })
      .returning();
    createdEventIds.push(event.id);
    if (post) await db.insert(eventPosts).values({ eventId: event.id, postId: post.id, extractionOrdinal: 0 });
    await db.insert(schedules).values({ eventId: event.id, ...row });
    await refreshEventDerivedFields(db, event.id);
    return { event, post };
  }
  const accept = (suggestionId: string) => db.transaction((tx) => resolveSuggestedMatch(tx, { id: suggestionId, action: 'ACCEPT', moderatorId: moderator.id }));

  const suggest = async (newEventId: string, candidateEventId: string, postId: string) =>
    (await db.insert(eventMatchCandidates).values({ eventId: newEventId, candidateEventId, score: 0.6, postId }).returning())[0];

  await t.test('M1, a month-only STUB candidate: the new dated event wins; it keeps its primary post, slug, detail level and notified_at, and absorbs the placeholder', async () => {
    const notifiedAt = new Date('2095-06-01T00:00:00Z');
    const placeholder = await makeEvent('Wr roundup item', MONTH, 'curator');
    const dated = await makeEvent('Wr organizer post', DAY, 'organizer', notifiedAt);
    await db.insert(favorites).values({ userId: fan.id, eventId: placeholder.event.id });
    const suggestion = await suggest(dated.event.id, placeholder.event.id, dated.post!.id);

    const result = await accept(suggestion.id);

    assert.strictEqual(result.winnerEventId, dated.event.id, 'the result names the real winner');
    const [journal] = await db.select().from(eventMerges).where(eq(eventMerges.id, result.mergeId!));
    assert.strictEqual(journal.winnerEventId, dated.event.id);
    assert.strictEqual(journal.loserEventId, placeholder.event.id);
    const [winner] = await db.select().from(events).where(eq(events.id, dated.event.id));
    assert.strictEqual(winner.postId, dated.post!.id, 'the organizer post stays primary');
    assert.strictEqual(winner.slug, dated.event.slug);
    assert.strictEqual(winner.detailLevel, 'full');
    assert.strictEqual(winner.notifiedAt?.toISOString(), notifiedAt.toISOString());
    const [loser] = await db.select().from(events).where(eq(events.id, placeholder.event.id));
    assert.strictEqual(loser.mergedIntoEventId, dated.event.id);
    const links = await db.select().from(eventPosts).where(eq(eventPosts.eventId, dated.event.id));
    assert.deepStrictEqual(links.map((l) => l.postId).sort(), [dated.post!.id, placeholder.post!.id].sort(), 'the roundup post link moved to the winner');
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
    const [loserAfterUndo] = await db.select().from(events).where(eq(events.id, placeholder.event.id));
    assert.strictEqual(loserAfterUndo.deletedAt, null);
    assert.strictEqual(loserAfterUndo.mergedIntoEventId, null);
    const rowsAfterUndo = await db.select().from(schedules).where(eq(schedules.eventId, dated.event.id));
    assert.deepStrictEqual(rowsAfterUndo.map((r) => r.datePrecision), ['day'], 'the undo removed the copied month row');
  });

  await t.test('a month-only stub as the NEW event, a dated candidate (M2): the dated candidate wins', async () => {
    const dated = await makeEvent('Wr stored organizer', DAY, 'organizer');
    const placeholder = await makeEvent('Wr late roundup', MONTH, 'curator');
    const suggestion = await suggest(placeholder.event.id, dated.event.id, placeholder.post!.id);
    const result = await accept(suggestion.id);
    assert.strictEqual(result.winnerEventId, dated.event.id);
    const [loser] = await db.select().from(events).where(eq(events.id, placeholder.event.id));
    assert.strictEqual(loser.mergedIntoEventId, dated.event.id);
  });

  await t.test('a month-only event with NO primary post is a stub: the new dated event wins', async () => {
    const teaser = await makeEvent('Wr no post teaser', MONTH, 'none');
    const dated = await makeEvent('Wr no post dated', DAY, 'organizer');
    const suggestion = await suggest(dated.event.id, teaser.event.id, dated.post!.id);
    assert.strictEqual((await accept(suggestion.id)).winnerEventId, dated.event.id);
  });

  await t.test('a month-only ORGANIZER event stays the winner against a dated roundup stub, receives the date and notifies (Story 11.33); undo leaves the copied day row', async () => {
    const teaser = await makeEvent('Wr organizer teaser', MONTH, 'organizer');
    const roundup = await makeEvent('Wr dated roundup', DAY, 'curator');
    const suggestion = await suggest(roundup.event.id, teaser.event.id, roundup.post!.id);
    const result = await accept(suggestion.id);
    assert.strictEqual(result.winnerEventId, teaser.event.id, 'the organizer-authored month-only event is the winner as today');
    assert.strictEqual(result.gainedFirstDisplayedDayRow, true, 'it gained its first displayed day row: the moderator accept notifies it');
    const [winner] = await db.select().from(events).where(eq(events.id, teaser.event.id));
    assert.strictEqual(winner.postId, teaser.post!.id, 'it keeps its primary post');
    const rows = await db.select().from(schedules).where(eq(schedules.eventId, teaser.event.id));
    assert.deepStrictEqual(rows.map((r) => r.datePrecision).sort(), ['day', 'month']);

    await db.transaction((tx) => undoEventMerge(tx, result.mergeId!, moderator.id));
    const [restored] = await db.select().from(events).where(eq(events.id, roundup.event.id));
    assert.strictEqual(restored.deletedAt, null);
    const rowsAfterUndo = await db.select().from(schedules).where(eq(schedules.eventId, teaser.event.id));
    assert.deepStrictEqual(rowsAfterUndo.map((r) => r.datePrecision).sort(), ['day', 'month'], 'the copied row is a day row: it stays after undo, as Story 3.6w decided');
  });

  await t.test('a month-only organizer event against a dated organizer event: the candidate wins as today, in both directions', async () => {
    const teaser = await makeEvent('Wr both teaser', MONTH, 'organizer');
    const dated = await makeEvent('Wr both dated', DAY, 'organizer');
    const teaserCandidate = await accept((await suggest(dated.event.id, teaser.event.id, dated.post!.id)).id);
    assert.strictEqual(teaserCandidate.winnerEventId, teaser.event.id);
    const teaser2 = await makeEvent('Wr both teaser two', MONTH, 'organizer');
    const dated2 = await makeEvent('Wr both dated two', DAY, 'organizer');
    const datedCandidate = await accept((await suggest(teaser2.event.id, dated2.event.id, teaser2.post!.id)).id);
    assert.strictEqual(datedCandidate.winnerEventId, dated2.event.id);
  });

  await t.test('both month-only, or both dated: the candidate wins as before', async () => {
    for (const row of [MONTH, DAY]) {
      const candidate = await makeEvent(`Wr same candidate ${row.datePrecision}`, row, 'curator');
      const newEvent = await makeEvent(`Wr same new ${row.datePrecision}`, row, 'organizer');
      const result = await accept((await suggest(newEvent.event.id, candidate.event.id, newEvent.post!.id)).id);
      assert.strictEqual(result.winnerEventId, candidate.event.id, row.datePrecision);
    }
  });

  await t.test('a month-only stub candidate against a NEW event with no schedule rows: the candidate wins (a schedule-less event is not "dated")', async () => {
    const candidate = await makeEvent('Wr empty candidate', MONTH, 'curator');
    const newEvent = await makeEvent('Wr empty new', DAY, 'organizer');
    await db.delete(schedules).where(eq(schedules.eventId, newEvent.event.id));
    const result = await accept((await suggest(newEvent.event.id, candidate.event.id, newEvent.post!.id)).id);
    assert.strictEqual(result.winnerEventId, candidate.event.id);
  });
});
