import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  socialMediaAccountProfiles,
  posts,
  events,
  eventPosts,
  eventMatchCandidates,
  eventSlugAliases,
  schedules,
  postAccountAssociations,
} from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import type { EventInsertValues, ScheduleInsertValues } from '@festgrid/domain/events';
import { areNamesAutoLinkable, DATE_WINDOW_DAYS, decideMatchTier, hasSharedEventLink, minScheduleDayDifference, normalizeEventLinkUrl } from '@festgrid/domain/events';
import { insertEventWithPrimaryPost } from './set-event-primary-post.js';
import { buildCoreNameRowsQuery, findMatchingEventWithClue, resolveOrganizerMatch, type MatchResult } from './match-event-to-existing.js';

// Story 11.30: the core-name clue against local Postgres. Fictional names, accounts and fixed dates only; every row a test creates is deleted in `t.after`.
// Names are letters only (a digit would be a number token the contradiction rule reads), made unique per run by a letter tag.
const TAG = Date.now()
  .toString(36)
  .replace(/\d/g, (digit) => 'qrstuvwxyz'[Number(digit)]!);
const UNRELATED_POST_ID = randomUUID();

test('findMatchingEventWithClue: the core-name clue (Story 11.30)', async (t) => {
  const suffix = `${Date.now()}-cn`;
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-cn-main-' + suffix, platform: 'instagram', displayName: 'CN Organizer', username: 'cn_organizer_' + suffix, accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED' })
    .returning();

  const [otherAccount] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-cn-other-' + suffix, platform: 'instagram', displayName: 'CN Other', username: 'cn_other_' + suffix, accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED' })
    .returning();

  const postIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    const written = postIds.length > 0 ? await db.select({ id: events.id }).from(events).where(inArray(events.postId, postIds)) : [];
    const allEventIds = Array.from(new Set([...eventIds, ...written.map((e) => e.id)]));
    if (allEventIds.length > 0) {
      await db.delete(eventMatchCandidates).where(or(inArray(eventMatchCandidates.eventId, allEventIds), inArray(eventMatchCandidates.candidateEventId, allEventIds)));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, allEventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, allEventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, allEventIds));
      await db.delete(events).where(inArray(events.id, allEventIds));
    }
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [account.id, otherAccount.id]));
  });

  async function makeStoredEvent(opts: {
    tag: string;
    eventName: string;
    startDate: string;
    coreEventName?: string | null;
    activityType?: string | null;
    location?: string | null;
    links?: { url: string }[] | null;
    scheduleDates?: string[];
    detailLevel?: 'stub' | 'full';
    ownerAccountId?: string;
  }) {
    const [post] = await db
      .insert(posts)
      .values({ accountId: opts.ownerAccountId ?? account.id, platform: 'instagram', postUrl: `https://instagram.example/p/cn-${opts.tag}-${suffix}`, publishedAt: new Date('2032-01-01T00:00:00Z') })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: opts.ownerAccountId ?? account.id, role: 'PUBLISHER' });
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: opts.eventName,
      location: 'Stored Location',
      hasPrivateContact: false,
      postId: post.id,
      sourceSocialMediaAccountId: opts.ownerAccountId ?? account.id,
      coreEventName: opts.coreEventName ?? null,
      ...(opts.detailLevel ? { detailLevel: opts.detailLevel } : {}),
      activityType: opts.activityType ?? null,
      links: opts.links ?? null,
    } as never);
    if (!inserted) throw new Error('expected insert to succeed');
    eventIds.push(inserted.id);
    for (const [index, date] of (opts.scheduleDates ?? [opts.startDate]).entries()) {
      await db.insert(schedules).values({ eventId: inserted.id, eventStartDate: date, isMainSchedule: index === 0, location: opts.location === undefined ? 'Harbor Hall' : opts.location });
    }
    return inserted;
  }

  const newEvent = (overrides: Partial<EventInsertValues> = {}): EventInsertValues =>
    ({
      postId: 'unused',
      sourceSocialMediaAccountId: account.accountId,
      eventName: `Opening Speeches Welcome ${TAG}`,
      coreEventName: `Harbor Lights ${TAG}`,
      activityType: null,
      types: [],
      categories: [],
      location: 'Harbor Hall',
      hasPrivateContact: false,
      ...overrides,
    }) as EventInsertValues;
  const schedule = (date: string, overrides: Partial<ScheduleInsertValues> = {}): ScheduleInsertValues => ({ isMainSchedule: true, eventStartDate: date, location: 'Harbor Hall', ...overrides });
  const dayRows = (date: string): ScheduleInsertValues[] => [{ isMainSchedule: true, eventStartDate: date }];
  const source = (overrides: Record<string, unknown> = {}) => ({ postId: UNRELATED_POST_ID, accountId: account.id as string | undefined, groupingReason: null, ...overrides });
  const run = (event: EventInsertValues, dates: string[], on: boolean, placeOverride?: string | null, extra: { source?: Record<string, unknown>; organizerHandle?: string } = {}) =>
    // A real transaction, as in ingestion: the shadow's savepoint needs one.
    db.transaction((tx) =>
      findMatchingEventWithClue(tx as unknown as typeof db, event, dates.map((d) => schedule(d, placeOverride === undefined ? {} : { location: placeOverride })), source(extra.source) as never, extra.organizerHandle, { coreNameClueOn: on })
    );
  const rawSimilarity = async (a: string, b: string) => Number(((await db.execute(sql`SELECT similarity(${a}, ${b}) AS s`)) as unknown as Array<{ s: number }>)[0]!.s);

  // --- the eight cases of AC 10 ----------------------------------------------------------------------
  await t.test('programme siblings: same account, day, place and core, different raw words: at most mid (D1), admitted by the core leg alone', async () => {
    const name = `Closing Gala Dinner Showcase Evening ${TAG}`;
    const stored = await makeStoredEvent({ tag: 'p1', eventName: name, coreEventName: `Harbor Lights ${TAG}`, startDate: '2032-03-10' });
    const incoming = newEvent();
    assert.ok((await rawSimilarity(name, incoming.eventName)) <= 0.3, 'fixture: the raw names are not trigram-similar');

    const off = await run(incoming, ['2032-03-10'], false);
    assert.strictEqual(off.match, null, 'switch off: today finds nothing');
    assert.strictEqual(off.clue.coreNameClue, 'off');
    assert.strictEqual(off.clue.shadowTier, 'mid');
    assert.strictEqual(off.clue.shadowCandidateEventId, stored.id);
    assert.strictEqual(off.clue.coreAdmitted, true);
    assert.strictEqual(off.clue.coreLift, true);
    assert.strictEqual(off.clue.coreGate, null);

    const on = await run(incoming, ['2032-03-10'], true);
    assert.strictEqual(on.match?.candidate.id, stored.id);
    assert.strictEqual(on.match?.tier, 'mid', 'never high, even with account, day and place equal');
    assert.strictEqual(on.clue.coreNameClue, 'on');
    assert.strictEqual(on.clue.shadowTier, 'mid');
    assert.strictEqual(on.clue.shadowCandidateEventId, null);
  });

  await t.test('a daily series: "Day 1" against "Day 2" with the same core: no lift, code contradiction', async () => {
    await makeStoredEvent({ tag: 'p2', eventName: `Harbor Lights ${TAG} Day 2`, coreEventName: `Harbor Lights ${TAG}`, startDate: '2032-04-10' });
    const result = await run(newEvent({ eventName: `Harbor Lights ${TAG} Day 1` }), ['2032-04-10'], true);
    assert.strictEqual(result.clue.coreGate, 'contradiction');
    assert.strictEqual(result.clue.coreLift, false);
    const off = await run(newEvent({ eventName: `Harbor Lights ${TAG} Day 1` }), ['2032-04-10'], false);
    assert.strictEqual(off.clue.coreGate, 'contradiction');
    assert.strictEqual(off.clue.coreLift, false);
    // The clue changes nothing: with the switch on the decision is today's (what today's rules say about this pair, unchanged).
    assert.strictEqual(result.match?.tier, off.match?.tier);
    assert.strictEqual(result.match?.score, off.match?.score);
  });

  await t.test('morning and evening sessions (bracket qualifiers): no lift', async () => {
    await makeStoredEvent({ tag: 'p3', eventName: `Sunrise Open ${TAG} (Evening)`, coreEventName: `Sunrise Open ${TAG} (Evening)`, startDate: '2032-05-10' });
    const incoming = newEvent({ eventName: `Sunrise Open ${TAG} (Morning)`, coreEventName: `Sunrise Open ${TAG} (Morning)` });
    const off = await run(incoming, ['2032-05-10'], false);
    assert.strictEqual(off.clue.coreGate, 'contradiction');
    assert.strictEqual(off.clue.coreLift, false);
    const on = await run(incoming, ['2032-05-10'], true);
    assert.strictEqual(on.match?.tier, off.match?.tier, 'the clue changes nothing for this pair');
    assert.strictEqual(on.match?.score, off.match?.score);
  });

  await t.test('a generic one-word core: no lift, code short-core', async () => {
    const name = `Grand Closing Dinner Showcase Evening ${TAG}`;
    await makeStoredEvent({ tag: 'p4', eventName: name, coreEventName: 'Festival', startDate: '2032-06-10' });
    const incoming = newEvent({ coreEventName: 'Festival' });
    const on = await run(incoming, ['2032-06-10'], true);
    assert.strictEqual(on.match, null, 'a one-word core admits and lifts nothing');
    const off = await run(incoming, ['2032-06-10'], false);
    assert.strictEqual(off.clue.coreGate, 'short-core');
    assert.strictEqual(off.clue.coreLift, false);
  });

  await t.test('an activity mismatch: REGISTRATION against NONE: no lift, code activity-mismatch', async () => {
    await makeStoredEvent({ tag: 'p5', eventName: `Grand Closing Gala Showcase Evening Mixed ${TAG}`, coreEventName: `Lantern Parade ${TAG}`, activityType: 'NONE', startDate: '2032-07-10' });
    const incoming = newEvent({ eventName: `Opening Speeches Welcome Lantern ${TAG}`, coreEventName: `Lantern Parade ${TAG}`, activityType: 'REGISTRATION' });
    const off = await run(incoming, ['2032-07-10'], false);
    assert.strictEqual(off.clue.coreGate, 'activity-mismatch');
    assert.strictEqual(off.clue.coreLift, false);
    assert.strictEqual((await run(incoming, ['2032-07-10'], true)).match, null);
  });

  await t.test('a case-variant activity type stays compatible: the clue applies', async () => {
    const stored = await makeStoredEvent({ tag: 'p6', eventName: `Grand Closing Gala Showcase Evening Mixed ${TAG}`, coreEventName: `Kite Meetup ${TAG}`, activityType: 'REGISTRATION', startDate: '2032-08-10' });
    const incoming = newEvent({ eventName: `Opening Speeches Welcome Kite ${TAG}`, coreEventName: `Kite Meetup ${TAG}`, activityType: 'registration' });
    const on = await run(incoming, ['2032-08-10'], true);
    assert.strictEqual(on.match?.candidate.id, stored.id);
    assert.strictEqual(on.match?.tier, 'mid');
    assert.strictEqual(on.clue.coreGate, null);
  });

  await t.test('null and empty cores fall back to the raw name: the decision equals today\'s', async () => {
    const name = `Meadow Picnic Social ${TAG}`;
    await makeStoredEvent({ tag: 'p7', eventName: name, coreEventName: null, startDate: '2032-09-10' });
    for (const core of [null, '', '   ']) {
      const incoming = newEvent({ eventName: name, coreEventName: core });
      const off = await run(incoming, ['2032-09-10'], false);
      const on = await run(incoming, ['2032-09-10'], true);
      assert.ok(off.match, 'today finds the pair');
      assert.strictEqual(on.match?.candidate.id, off.match.candidate.id);
      assert.strictEqual(on.match?.tier, off.match.tier);
      assert.strictEqual(on.match?.score, off.match.score);
      assert.strictEqual(off.clue.coreLift, false);
      assert.strictEqual(on.clue.coreLift, false);
    }
  });

  await t.test('a shared-link candidate 30 days away: no lift, code outside-window', async () => {
    const url = `https://tickets.example/${TAG}-deadline`;
    await makeStoredEvent({ tag: 'p8', eventName: `Grand Closing Gala Showcase Evening Mixed ${TAG}`, coreEventName: `Orchard Run ${TAG}`, links: [{ url }], startDate: '2032-12-10' });
    const incoming = newEvent({ eventName: `Opening Speeches Welcome Orchard ${TAG}`, coreEventName: `Orchard Run ${TAG}`, links: [{ url, type: 'registration' }] as never });
    const off = await run(incoming, ['2032-11-10'], false, null);
    assert.strictEqual(off.clue.coreGate, 'outside-window');
    assert.strictEqual(off.clue.coreLift, false);
    // The shared link admits the pair at the date step, but the names do not match today and the clue is refused by its window gate: nothing is found.
    const on = await run(incoming, ['2032-11-10'], true, null);
    assert.strictEqual(on.match, null);
    assert.strictEqual(on.clue.coreGate, 'outside-window');
  });

  // --- the ratchet of AC 2 -----------------------------------------------------------------------------
  // The fixtures below each find a match today (non-null on both sides), through the paths the refactor moved: the plain name leg,
  // the shared-link admission, the stub repeat, the organizer handle, and a displaced candidate (more than 20 admitted).
  const ratchetBase = `Ferry Night Market ${TAG}`;
  await makeStoredEvent({ tag: 'rt-plain', eventName: `Meadow Picnic Social ${TAG}`, coreEventName: null, startDate: '2034-02-10' });
  const linkUrl = `https://tickets.example/${TAG}-ratchet`;
  await makeStoredEvent({ tag: 'rt-link', eventName: `Ratchet Link Parade ${TAG}`, coreEventName: null, links: [{ url: linkUrl }], startDate: '2034-03-10' });
  await makeStoredEvent({ tag: 'rt-stub', eventName: `Pebble Beach Cleanup ${TAG}`, coreEventName: null, detailLevel: 'stub', ownerAccountId: otherAccount.id, startDate: '2034-05-10' });
  await makeStoredEvent({ tag: 'rt-handle', eventName: `Handle Gathering Evening ${TAG}`, coreEventName: null, startDate: '2034-06-10' });
  for (let i = 0; i < 21; i++) {
    await makeStoredEvent({ tag: `rt-many${i}`, eventName: `${ratchetBase} ${'x'.repeat(i)}`, coreEventName: null, startDate: '2034-07-10' });
  }

  await t.test('switch off: the used decision equals a test-local copy of today\'s query and decideMatchTier, field by field', async () => {
    const cases: Array<{ label: string; incoming: EventInsertValues; dates: string[]; extra?: { source?: Record<string, unknown>; organizerHandle?: string }; expectMatch: boolean }> = [
      { label: 'plain name leg', incoming: newEvent({ eventName: `Meadow Picnic Social ${TAG}`, coreEventName: null }), dates: ['2034-02-10'], expectMatch: true },
      { label: 'shared link 31 days away', incoming: newEvent({ eventName: `Ratchet Link Parade ${TAG}`, coreEventName: null, links: [{ url: linkUrl, type: 'registration' }] as never }), dates: ['2034-04-10'], expectMatch: true },
      { label: 'stub repeat from another account', incoming: newEvent({ eventName: `Pebble Beach Cleanup ${TAG}`, coreEventName: null }), dates: ['2034-05-10'], extra: { source: { accountId: otherAccount.id, isStub: true } }, expectMatch: true },
      { label: 'organizer handle of a curator-sourced item', incoming: newEvent({ eventName: `Handle Gathering Evening ${TAG}`, coreEventName: null }), dates: ['2034-06-10'], extra: { source: { accountId: undefined }, organizerHandle: `@${account.username!.toUpperCase()}` }, expectMatch: true },
      { label: 'displaced candidate (21 admitted, 20 kept)', incoming: newEvent({ eventName: ratchetBase, coreEventName: null }), dates: ['2034-07-10'], expectMatch: true },
      { label: 'no candidate', incoming: newEvent({ eventName: `Nothing Similar Anywhere ${TAG}`, coreEventName: null }), dates: ['2034-02-10'], expectMatch: false },
    ];
    for (const { label, incoming, dates, extra, expectMatch } of cases) {
      const handleAccountId = extra?.organizerHandle ? account.id : null;
      const reference = await referenceTodayMatch(incoming, dates.map((d) => schedule(d)), { sourceAccountId: extra?.source && 'accountId' in extra.source ? (extra.source.accountId as string | undefined) : account.id, isStub: Boolean(extra?.source?.isStub), handleAccountId });
      const actual = (await run(incoming, dates, false, undefined, extra)).match;
      assert.strictEqual(actual !== null, expectMatch, `${label}: a match is expected: ${expectMatch}`);
      assert.deepStrictEqual(summarize(actual), summarize(reference), label);
    }
  });

  function summarize(match: MatchResult | null) {
    return match === null ? null : { id: match.candidate.id, score: match.score, tier: match.tier, signals: match.signals };
  }

  async function referenceTodayMatch(
    incoming: EventInsertValues,
    newSchedules: ScheduleInsertValues[],
    ctx: { sourceAccountId: string | undefined; isStub: boolean; handleAccountId: string | null }
  ): Promise<MatchResult | null> {
    // A copy of today's candidate query (date window or shared-link window, same-source guard, limit 20) and today's single `decideMatchTier` call.
    const usable = newSchedules.map((s) => s.eventStartDate).filter((d): d is string => Boolean(d));
    const conditions = usable.map((d) => sql`${schedules.eventStartDate} BETWEEN (${d}::date - INTERVAL '2 days') AND (${d}::date + INTERVAL '2 days')`);
    const newLinkUrls = Array.from(new Set((incoming.links ?? []).map((link) => link.url).filter((url): url is string => Boolean(url)).map(normalizeEventLinkUrl)));
    if (newLinkUrls.length > 0) {
      conditions.push(
        sql`(${or(...usable.map((d) => sql`${schedules.eventStartDate} BETWEEN (${d}::date - INTERVAL '90 days') AND (${d}::date + INTERVAL '90 days')`))} AND EXISTS (
          SELECT 1 FROM jsonb_path_query(
            CASE WHEN jsonb_typeof(${events.links}) = 'array' THEN ${events.links}
                 WHEN jsonb_typeof(${events.links}) = 'string' AND (${events.links} #>> '{}') LIKE '[%' THEN (${events.links} #>> '{}')::jsonb
                 ELSE '[]'::jsonb END, '$[*].url') AS link_url(value)
          WHERE regexp_replace(split_part(lower(btrim(link_url.value #>> '{}')), '?', 1), '/$', '') IN (${sql.join(newLinkUrls.map((url) => sql`${url}`), sql`, `)})))`
      );
    }
    const rows = await db
      .select({ eventId: events.id, nameSim: sql<number>`similarity(${events.eventName}, ${incoming.eventName})` })
      .from(events)
      .innerJoin(schedules, eq(schedules.eventId, events.id))
      .where(and(activeOnly(events), isNull(events.mergedIntoEventId), sql`${events.eventName} % ${incoming.eventName}`, sql`similarity(${events.eventName}, ${incoming.eventName}) > 0.3`, or(...conditions), sql`NOT EXISTS (SELECT 1 FROM event_posts ep_self WHERE ep_self.event_id = ${events.id} AND ep_self.post_id = ${UNRELATED_POST_ID})`))
      .orderBy(desc(sql`similarity(${events.eventName}, ${incoming.eventName})`), asc(events.createdAt), asc(events.id))
      .limit(20);
    const rank = { low: 0, mid: 1, high: 2 } as const;
    const seen = new Map<string, number>();
    for (const row of rows) if (!seen.has(row.eventId) || row.nameSim > seen.get(row.eventId)!) seen.set(row.eventId, row.nameSim);
    let best: MatchResult | null = null;
    for (const [eventId, nameSimilarity] of seen) {
      const [candidate] = await db.select().from(events).where(eq(events.id, eventId));
      const candidateSchedules = await db.select().from(schedules).where(eq(schedules.eventId, eventId)).orderBy(asc(schedules.eventStartDate));
      const organizerMatch = await resolveOrganizerMatch(db, eventId, ctx.sourceAccountId, ctx.handleAccountId);
      const d = decideMatchTier({
        organizerMatch,
        sharedLink: hasSharedEventLink(incoming.links, candidate!.links),
        nameSimilarity,
        minDayDiff: minScheduleDayDifference(newSchedules, candidateSchedules),
        newEventName: incoming.eventName,
        candidateEventName: candidate!.eventName,
        newVenues: newSchedules,
        candidateVenues: candidateSchedules,
        windowDays: DATE_WINDOW_DAYS,
        newIsStub: ctx.isStub,
        candidateIsStub: candidate!.detailLevel === 'stub',
      });
      if (!best || rank[d.tier] > rank[best.tier] || (d.tier === best.tier && d.score > best.score)) {
        best = {
          candidate: candidate!,
          score: d.score,
          tier: d.tier,
          signals: {
            scoredTier: d.scoredTier, promotedByRule: d.promotedByRule, promotionRule: d.promotionRule, stubRepeat: d.stubRepeat, nameSimilarity,
            minDayDiff: minScheduleDayDifference(newSchedules, candidateSchedules), organizerMatch, sharedLink: hasSharedEventLink(incoming.links, candidate!.links),
            venueMatch: d.venueMatch, venueConflict: d.venueConflict, racePackLink: false, windowDays: DATE_WINDOW_DAYS,
          },
        };
      }
    }
    return best;
  }

  // --- the shadow failure (AC 3) -----------------------------------------------------------------------
  await t.test('a forced shadow failure is caught, logged as shadow-error, and leaves the result and the transaction intact', async () => {
    const incoming = newEvent({ eventName: `Meadow Picnic Social ${TAG}`, coreEventName: null });
    const expected = (await run(incoming, ['2032-09-10'], false)).match;
    assert.ok(expected);
    await db.transaction(async (tx) => {
      let broke = false;
      const wrap = (inner: typeof db): typeof db =>
        new Proxy(inner, {
          get(target, prop, receiver) {
            if (prop === 'select') {
              return (fields: Record<string, unknown>) => {
                if (fields && 'coreSim' in fields) {
                  broke = true;
                  // A real failing statement: it aborts the Postgres transaction, so only the nested savepoint can recover it.
                  return (target.select as (f?: unknown) => unknown).call(target, { ...fields, rawSim: sql`1 / 0` });
                }
                return (target.select as (f?: unknown) => unknown).call(target, fields);
              };
            }
            if (prop === 'transaction') {
              return (fn: (nested: typeof db) => Promise<unknown>) => (target.transaction as (f: unknown) => Promise<unknown>).call(target, (nested: typeof db) => fn(wrap(nested)));
            }
            const value = Reflect.get(target, prop, receiver);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
      const failing = wrap(tx as unknown as typeof db);
      const result = await findMatchingEventWithClue(failing, incoming, [schedule('2032-09-10')], source(), undefined, { coreNameClueOn: false });
      assert.ok(broke, 'the failure was injected');
      assert.strictEqual(result.clue.coreGate, 'shadow-error');
      // The match used is today's: the line keeps its tier and carries no clue numbers, so a failed shadow is not read as "the clue would lose a match".
      assert.strictEqual(result.clue.shadowTier, expected.tier);
      assert.strictEqual(result.clue.coreNameSimilarity, null);
      assert.strictEqual(result.clue.coreLift, false);
      assert.strictEqual(result.match?.candidate.id, expected.candidate.id);
      assert.strictEqual(result.match?.tier, expected.tier);
      assert.strictEqual(result.match?.score, expected.score);
      // The transaction still works after the failure.
      const [alive] = (await tx.execute(sql`SELECT 1 AS ok`)) as unknown as Array<{ ok: number }>;
      assert.strictEqual(alive!.ok, 1);
    });
  });

  // --- the query shape and the per-event limit (AC 4) ---------------------------------------------------
  await t.test('the with-clue query keeps bare indexed columns left of % on both legs, and the core-only query has no raw leg', async () => {
    const operators = (text: string) => [...text.matchAll(/(.{12}) % \$\d+/g)].map((m) => m[1]!);
    const both = buildCoreNameRowsQuery(db, newEvent(), dayRows('2032-03-10'), source() as never, true)!.toSQL().sql;
    const coreOnly = buildCoreNameRowsQuery(db, newEvent(), dayRows('2032-03-10'), source() as never, false)!.toSQL().sql;
    for (const text of [both, coreOnly]) {
      const lefts = operators(text);
      assert.ok(lefts.length > 0);
      for (const left of lefts) assert.ok(left.endsWith('"'), `the operand left of % is a bare quoted column, got "${left}"`);
      assert.ok(!/\)\s% \$\d+/.test(text), 'no `)` directly left of %: no function or expression wraps the column');
    }
    // The raw leg is `event_name % $`; the null-core fallback inside the core condition is the other `event_name %`. Both legs: two; core leg only: one.
    const rawLeg = /"events"\."event_name" % \$\d+/g;
    const coreLeg = /"events"\."core_event_name" % \$\d+/g;
    assert.strictEqual((both.match(rawLeg) ?? []).length, 2, 'raw leg plus the null-core fallback');
    assert.strictEqual((coreOnly.match(rawLeg) ?? []).length, 1, 'only the null-core fallback');
    assert.strictEqual((both.match(coreLeg) ?? []).length, 1);
    assert.strictEqual((coreOnly.match(coreLeg) ?? []).length, 1);
    assert.match(both, /group by/i);
    assert.match(both, /limit \$/i);
    assert.strictEqual(buildCoreNameRowsQuery(db, newEvent({ eventName: '', coreEventName: '' }), dayRows('2032-03-10'), source() as never, true), null);
  });

  await t.test('the limit of 20 counts events, not event-by-schedule rows', async () => {
    const crowd = `Lakeside Vigil Crowd ${TAG}`;
    const many = await makeStoredEvent({ tag: 'lim0', eventName: `${crowd} Alpha`, coreEventName: `${crowd} Alpha`, startDate: '2033-01-10', scheduleDates: Array.from({ length: 25 }, () => '2033-01-10') });
    const others: string[] = [];
    for (let i = 1; i <= 3; i++) others.push((await makeStoredEvent({ tag: `lim${i}`, eventName: `${crowd} Beta${'x'.repeat(i)}`, coreEventName: `${crowd} Beta${'x'.repeat(i)}`, startDate: '2033-01-10' })).id);
    const found = await buildCoreNameRowsQuery(db, newEvent({ eventName: crowd, coreEventName: crowd }), dayRows('2033-01-10'), source() as never, true)!;
    const ids = found.map((row) => row.eventId);
    assert.strictEqual(new Set(ids).size, ids.length, 'one row per event');
    assert.ok(ids.includes(many.id));
    for (const id of others) assert.ok(ids.includes(id), 'a one-schedule event is not crowded out by an event with 25 schedules');
  });

  // --- D1 and the indirect case at the database level --------------------------------------------------
  await t.test('indirect case (AC 5): raw leg admits the pair, the raw names pass areNamesAutoLinkable, today is low, the clue gives mid', async () => {
    const core = `Quarry Lanterns ${TAG}`;
    const storedName = `${core} (Opening Weekend Special Programme Tickets Now)`;
    // Same account, two days apart (date proximity 0): today scores 0.4 + raw / 2 * 0.25, which is below 0.45 for a raw similarity under 0.4.
    const stored = await makeStoredEvent({ tag: 'ind', eventName: storedName, coreEventName: core, startDate: '2033-02-10', location: null });
    const incoming = newEvent({ eventName: core, coreEventName: core });
    const raw = await rawSimilarity(storedName, core);
    assert.ok(raw > 0.3 && raw < 0.4, `fixture: the raw leg admits the pair (above 0.3) and today stays low (under 0.4), got ${raw}`);
    assert.strictEqual(areNamesAutoLinkable(core, storedName, raw), true, 'fixture: the raw names are equal once the bracket text is dropped');
    const off = await run(incoming, ['2033-02-12'], false, null);
    const on = await run(incoming, ['2033-02-12'], true, null);
    assert.strictEqual(off.match?.candidate.id, stored.id, 'today finds the pair through the raw leg');
    assert.strictEqual(off.match?.tier, 'low');
    assert.strictEqual(off.clue.shadowTier, 'mid');
    assert.strictEqual(off.clue.coreLift, true);
    assert.strictEqual(on.match?.candidate.id, stored.id);
    assert.strictEqual(on.match?.tier, 'mid', 'the clue lifts at most to mid (D1)');
  });

  await t.test('more than 20 admitted candidates: core-only admissions never push out today\'s candidate (AC 1, 4)', async () => {
    const date = '2034-01-10';
    const decoyCore = `Dune Lanterns ${TAG}`;
    const incoming = newEvent({ eventName: `Dune Lanterns Procession ${TAG}`, coreEventName: decoyCore });
    const decoyIds: string[] = [];
    // 21 core-only admissions (same core, REGISTRATION against the incoming main event: the race-pack shape, the gate `activity-mismatch`), older than the target.
    for (let i = 0; i < 21; i++) {
      const name = `Grand Closing Gala Showcase Evening Mixed${String.fromCharCode(97 + i)} ${TAG}`;
      decoyIds.push((await makeStoredEvent({ tag: `crowd${i}`, eventName: name, coreEventName: decoyCore, activityType: 'REGISTRATION', startDate: date })).id);
    }
    const target = await makeStoredEvent({ tag: 'crowd-target', eventName: incoming.eventName, coreEventName: null, startDate: date });
    assert.ok((await rawSimilarity(`Grand Closing Gala Showcase Evening Mixedu ${TAG}`, incoming.eventName)) <= 0.3, 'fixture: the decoys are core-only');

    const rows = await buildCoreNameRowsQuery(db, incoming, dayRows(date), source() as never, true)!;
    assert.strictEqual(rows.length, 20, 'the limit is full');
    assert.ok(rows.some((row) => row.eventId === target.id), 'today\'s candidate keeps its slot');

    const off = await run(incoming, [date], false);
    const on = await run(incoming, [date], true);
    assert.strictEqual(off.match?.candidate.id, target.id);
    assert.strictEqual(on.match?.candidate.id, target.id, 'the used decision is not worse than today\'s');
    assert.strictEqual(on.match?.tier, off.match?.tier);
    assert.strictEqual(on.match?.score, off.match?.score);
    // The shadow sees the same 20 events as the switch-on query: it does not report a lift today's own candidate rules out.
    assert.strictEqual(off.clue.shadowCandidateEventId, null);
    assert.strictEqual(off.clue.coreLift, false);
    assert.strictEqual(off.clue.shadowTier, off.match?.tier);
    assert.ok(decoyIds.length === 21);
  });
});
