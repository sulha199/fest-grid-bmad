import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { events, schedules, eventMatchCandidates, posts, socialMediaAccountProfiles } from '@festgrid/database';
import { evaluateBacklogRow, evaluateStoredPair } from './drain-match-backlog.js';

// Story 11.35 (AC 6, 14): the stored-pair evaluation calls the rule-M helper, reports its fields whatever the mode, and uses its tier
// only when the mode acts. Fictional August 2096 data only.
test('evaluateStoredPair and rule M (Story 11.35)', async (t) => {
  const suffix = Date.now() + '-dmr';
  const eventIds: string[] = [];
  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: 'acc-dmr-' + suffix, platform: 'instagram', displayName: 'DMR', username: 'dmr_' + suffix }).returning();
  const [post] = await db.insert(posts).values({ accountId: profile.id, platform: 'instagram', postUrl: 'https://example.com/p/dmr-' + suffix, publishedAt: new Date('2096-01-01T00:00:00Z') }).returning();
  t.after(async () => {
    await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, eventIds));
    await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
    await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  async function make(name: string, row: { start: string; end: string | null; precision: 'day' | 'month'; location?: string }, detailLevel: 'stub' | 'full') {
    const [event] = await db.insert(events).values({ eventName: `${name} ${suffix}`, coreEventName: name, location: 'Nowhere', detailLevel }).returning();
    eventIds.push(event.id);
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: row.start, eventEndDate: row.end, datePrecision: row.precision, location: row.location ?? null });
    return event;
  }
  const MONTH = { start: '2096-08-01', end: '2096-08-31', precision: 'month' as const };
  const DAY = { start: '2096-08-14', end: null, precision: 'day' as const };

  // M1: the new event is dated, the candidate is the month placeholder; the same place on both sides.
  const placeholder = await make('Lanterna Harbor Night Run', { ...MONTH, location: 'Pier Hall' }, 'stub');
  const dated = await make('Lanterna Harbor Night Run', { ...DAY, location: 'Pier Hall' }, 'full');
  // A name-only pair: no place on either side.
  const placeholderNoPlace = await make('Quarry Moon Trail Fest', MONTH, 'stub');
  const datedNoPlace = await make('Quarry Moon Trail Fest', DAY, 'full');
  // A pair that no month case describes (two dated events of one name a month apart: not rule M).
  const farDay = await make('Quarry Moon Trail Fest', { start: '2096-10-14', end: null, precision: 'day' }, 'full');

  await t.test('monthTodayTier is the tier the decision used before rule M (the clue included when it is on), and with the mode off it is the decision', async () => {
    for (const clue of [false, true]) {
      for (const [newer, older] of [[dated, placeholder], [datedNoPlace, placeholderNoPlace]] as const) {
        const result = await evaluateStoredPair(db, newer, older, false, { coreNameClueOn: clue, monthPlaceholderMode: 'off' });
        assert.strictEqual(result.monthTodayTier, clue ? result.withClueTier : result.todayTier, `clue ${clue}`);
        assert.strictEqual(result.monthTodayTier, result.decision.tier, `clue ${clue}: the mode off decides with today's used tier`);
        assert.strictEqual(result.monthTier, 'mid');
      }
    }
  });
  await t.test('the mode off reports rule M but keeps today\'s tier (low), with the lift still reported', async () => {
    const result = await evaluateStoredPair(db, dated, placeholder, false, { coreNameClueOn: false, monthPlaceholderMode: 'off' });
    assert.strictEqual(result.monthCase, 'm1');
    assert.strictEqual(result.monthGate, null);
    assert.strictEqual(result.monthPlaceAnchor, true);
    assert.strictEqual(result.monthNameOnly, false);
    assert.strictEqual(result.monthLift, true, 'a lift is reported whatever the mode');
    assert.strictEqual(result.monthTier, 'mid');
    assert.strictEqual(result.monthMode, 'off');
    assert.strictEqual(result.todayTier, 'low');
    assert.strictEqual(result.decision.tier, 'low', 'the decision used is identical to today');
  });

  await t.test('place: a pair with a place anchor acts at mid, never high; the score stays today\'s', async () => {
    const off = await evaluateStoredPair(db, dated, placeholder, false, { coreNameClueOn: false, monthPlaceholderMode: 'off' });
    const result = await evaluateStoredPair(db, dated, placeholder, false, { coreNameClueOn: false, monthPlaceholderMode: 'place' });
    assert.strictEqual(result.decision.tier, 'mid');
    assert.strictEqual(result.decision.score, off.decision.score);
    assert.strictEqual(result.monthLift, true);
  });

  await t.test('place leaves a name-only pair at today\'s tier; all lets it act', async () => {
    const place = await evaluateStoredPair(db, datedNoPlace, placeholderNoPlace, false, { coreNameClueOn: false, monthPlaceholderMode: 'place' });
    assert.strictEqual(place.monthNameOnly, true);
    assert.strictEqual(place.monthPlaceAnchor, false);
    assert.strictEqual(place.monthLift, true);
    assert.strictEqual(place.decision.tier, 'low');
    const all = await evaluateStoredPair(db, datedNoPlace, placeholderNoPlace, false, { coreNameClueOn: false, monthPlaceholderMode: 'all' });
    assert.strictEqual(all.decision.tier, 'mid');
  });

  await t.test('a pair no month case describes reports no case and no lift', async () => {
    const result = await evaluateStoredPair(db, farDay, datedNoPlace, false, { coreNameClueOn: false, monthPlaceholderMode: 'all' });
    assert.strictEqual(result.monthCase, null);
    assert.strictEqual(result.monthLift, false);
    assert.strictEqual(result.decision.tier, 'low');
  });

  await t.test('the mode is read from the process environment when the option is absent (the same way the clue is)', async () => {
    const original = process.env.DEDUP_MONTH_PLACEHOLDER;
    try {
      process.env.DEDUP_MONTH_PLACEHOLDER = 'all';
      const result = await evaluateStoredPair(db, datedNoPlace, placeholderNoPlace, false, { coreNameClueOn: false });
      assert.strictEqual(result.monthMode, 'all');
      assert.strictEqual(result.decision.tier, 'mid');
      process.env.DEDUP_MONTH_PLACEHOLDER = 'bogus';
      assert.strictEqual((await evaluateStoredPair(db, datedNoPlace, placeholderNoPlace, false, { coreNameClueOn: false })).monthMode, 'off');
    } finally {
      if (original === undefined) delete process.env.DEDUP_MONTH_PLACEHOLDER;
      else process.env.DEDUP_MONTH_PLACEHOLDER = original;
    }
  });

  await t.test('evaluateBacklogRow carries the same fields for a pending suggestion', async () => {
    const [suggestion] = await db.insert(eventMatchCandidates).values({ eventId: dated.id, candidateEventId: placeholder.id, score: 0.5, postId: post.id }).returning();
    const result = await evaluateBacklogRow(db, suggestion);
    assert.strictEqual(result.kind, 'evaluated');
    if (result.kind === 'evaluated') assert.strictEqual(result.monthCase, 'm1');
  });
});
