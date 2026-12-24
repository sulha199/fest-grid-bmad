import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { eq, inArray } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { users, events, schedules, eventMatchCandidates, eventMerges, eventSlugAliases, posts, socialMediaAccountProfiles, postAccountAssociations } from '@festgrid/database';
import { normalizeMonthSchedule } from '@festgrid/domain/events';
import { refreshEventDerivedFields } from '../lib/events/refresh-event-derived-fields.js';
import { sendEventNotificationsSeam, setSendEventNotificationsSeam } from '../lib/notifications/send-event-notifications.js';

/**
 * Story 11.33 (AC 7, AC 8), the moderator accept path: `resolveSuggestedEventMatch` notifies the merge winner post-commit, once, only when
 * the merge took a month-only organizer event to its first displayed `day` row. The send is a test seam; fictional May 2093 data.
 */
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: string } | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any });

async function gqlCall(query: string, variables?: Record<string, unknown>) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}

test('moderator accept notifies the winner only for a month-only to first-day-row transition (Story 11.33)', async (t) => {
  const suffix = Date.now() + '-rsn';
  const originalSeam = sendEventNotificationsSeam;
  const sent: string[] = [];
  setSendEventNotificationsSeam(async (event) => {
    sent.push(event.id);
    return { firebaseInitFailed: false };
  });

  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-rsn-' + suffix, platform: 'instagram', displayName: 'RSN Organizer', username: 'rsn_' + suffix })
    .returning();
  const [post] = await db
    .insert(posts)
    .values({ accountId: account.id, platform: 'instagram', postUrl: 'https://instagram.example/p/rsn-' + suffix, publishedAt: new Date('2093-01-01T00:00:00Z') })
    .returning();
  await db.insert(postAccountAssociations).values({ postId: post.id, accountId: account.id, role: 'PUBLISHER' });
  const [moderator] = await db.insert(users).values({ email: `rsn-mod-${suffix}@example.com`, name: 'Moderator', role: 'moderator' }).returning();
  const createdEventIds: string[] = [];
  let ordinal = 0; // (post_id, extraction_ordinal) is unique, and a post id needs an ordinal

  t.after(async () => {
    setSendEventNotificationsSeam(originalSeam);
    mockUser = null;
    if (createdEventIds.length > 0) {
      await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, createdEventIds));
      await db.delete(eventMerges).where(inArray(eventMerges.winnerEventId, createdEventIds));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, createdEventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, createdEventIds));
      await db.delete(events).where(inArray(events.id, createdEventIds));
    }
    await db.delete(postAccountAssociations).where(eq(postAccountAssociations.postId, post.id));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
    await db.delete(users).where(eq(users.id, moderator.id));
  });

  async function make(name: string, rows: { start: string; end: string | null; precision: 'day' | 'month' }[], withPost = false) {
    const [event] = await db
      .insert(events)
      .values({ eventName: `${name} ${suffix}`, location: 'Nowhere', ...(withPost ? { postId: post.id, extractionOrdinal: ordinal++ } : {}) })
      .returning();
    createdEventIds.push(event.id);
    if (rows.length > 0) {
      await db.insert(schedules).values(rows.map((r) => ({ eventId: event.id, isMainSchedule: false, eventStartDate: r.start, eventEndDate: r.end, datePrecision: r.precision })));
    }
    await refreshEventDerivedFields(db, event.id);
    return event;
  }
  // A whole month through the production function (never a hand-typed last day: `isWholeMonthRange` would reject 05-01..05-28).
  const month = (m = '05') => {
    const whole = normalizeMonthSchedule(`2093-${m}-15`);
    return { start: whole.startDate, end: whole.endDate, precision: 'month' as const };
  };
  const day = (date: string) => ({ start: date, end: null, precision: 'day' as const });

  /** The suggestion pairs `loser` (eventId) with `winner` (candidateEventId); ACCEPT merges the loser into the winner. */
  async function accept(winnerId: string, loserId: string) {
    const [suggestion] = await db.insert(eventMatchCandidates).values({ eventId: loserId, candidateEventId: winnerId, score: 0.6, postId: post.id }).returning();
    mockUser = { userId: moderator.id, role: 'moderator' };
    sent.length = 0;
    const result = await gqlCall(`mutation($id: ID!) { resolveSuggestedEventMatch(id: $id, action: ACCEPT) { mergeId } }`, { id: suggestion.id });
    assert.ok(!result.errors, JSON.stringify(result.errors));
    return [...sent];
  }
  const notifiedAt = async (id: string) => (await db.select({ at: events.notifiedAt }).from(events).where(eq(events.id, id)))[0].at;

  await t.test('a month-only organizer event that receives a dated roundup row notifies once (the winner is claimed)', async () => {
    const winner = await make('Rsn teaser', [month()], true);
    const loser = await make('Rsn dated', [day('2093-05-20')]);
    assert.deepStrictEqual(await accept(winner.id, loser.id), [winner.id]);
    assert.notStrictEqual(await notifiedAt(winner.id), null, 'notified_at claimed by notifyNewEvent');
  });

  await t.test('a dated winner that absorbs a month placeholder is a merge, not a first day row: nothing is sent', async () => {
    const winner = await make('Rsn dated winner', [day('2093-06-20')], true);
    const loser = await make('Rsn placeholder', [month('06')]);
    assert.deepStrictEqual(await accept(winner.id, loser.id), []);
    assert.strictEqual(await notifiedAt(winner.id), null);
    const rows = await db.select().from(schedules).where(eq(schedules.eventId, winner.id));
    assert.deepStrictEqual(rows.map((r) => r.datePrecision).sort(), ['day', 'month'], 'the placeholder row was copied as month');
  });

  await t.test('a month-only winner that receives another month row, or a winner with no rows at all, sends nothing', async () => {
    const monthWinner = await make('Rsn month winner', [month('07')], true);
    const monthLoser = await make('Rsn month loser', [month('08')]);
    assert.deepStrictEqual(await accept(monthWinner.id, monthLoser.id), []);
    const emptyWinner = await make('Rsn empty winner', [], true);
    const dayLoser = await make('Rsn day loser', [day('2093-09-10')]);
    assert.deepStrictEqual(await accept(emptyWinner.id, dayLoser.id), [], 'no month row before: not a month teaser');
  });

  await t.test('a month-only winner without a primary post, or already notified, sends nothing even with a first day row', async () => {
    const noPost = await make('Rsn no post', [month('10')]);
    const loserA = await make('Rsn loser A', [day('2093-10-12')]);
    assert.deepStrictEqual(await accept(noPost.id, loserA.id), []);
    const notified = await make('Rsn notified', [month('11')], true);
    await db.update(events).set({ notifiedAt: new Date('2093-05-02T00:00:00Z') }).where(eq(events.id, notified.id));
    const loserB = await make('Rsn loser B', [day('2093-11-12')]);
    assert.deepStrictEqual(await accept(notified.id, loserB.id), []);
  });
});
