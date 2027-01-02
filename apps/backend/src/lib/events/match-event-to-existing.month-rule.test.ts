import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, posts, events, eventPosts, eventMatchCandidates, eventSlugAliases, schedules, postAccountAssociations } from '@festgrid/database';
import type { EventInsertValues, ScheduleInsertValues } from '@festgrid/domain/events';
import { insertEventWithPrimaryPost } from './set-event-primary-post.js';
import { findMatchingEventWithClue, type MatchWithClue } from './match-event-to-existing.js';
import { decideMatchTierWithCoreName, type CoreNameMatchInput } from '@festgrid/domain/events';
import { decodeWire, encodeWire, type PortRequest } from '@festgrid/domain/port-contract';
import { beginPortInvocation, RemotePortError, setPortInvoker } from '../ports/remote.js';
import { buildMonthAdmissionQuery, MONTH_ADMISSION_LIMIT, type MonthRuleSwitch } from './month-placeholder-admission.js';

// Story 11.35 (AC 2, 3, 8): rule M (the month-placeholder match) against local Postgres. Fictional names, accounts and fixed dates only; every row a
// test creates is deleted in `t.after`. Names are letters only (a digit would be a number token the contradiction rule reads), unique per run by a letter tag.
const TAG = Date.now()
  .toString(36)
  .replace(/\d/g, (digit) => 'qrstuvwxyz'[Number(digit)]!);
const UNRELATED_POST_ID = randomUUID();

test('findMatchingEventWithClue: rule M, the month-placeholder match (Story 11.35)', async (t) => {
  const suffix = `${Date.now()}-mr`;
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-mr-' + suffix, platform: 'instagram', displayName: 'MR Organizer', username: 'mr_organizer_' + suffix, accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED' })
    .returning();
  const postIds: string[] = [];
  const eventIds: string[] = [];

  t.after(async () => {
    if (eventIds.length > 0) {
      await db.delete(eventMatchCandidates).where(or(inArray(eventMatchCandidates.eventId, eventIds), inArray(eventMatchCandidates.candidateEventId, eventIds)));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, eventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, eventIds));
      await db.delete(events).where(inArray(events.id, eventIds));
    }
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [account.id]));
  });

  let counter = 0;
  async function stored(opts: {
    name: string;
    month?: string; // 'YYYY-MM' stores a whole-month row
    day?: string; // stores a day row
    location?: string | null;
    coreEventName?: string | null;
    activityType?: string | null;
    detailLevel?: 'stub' | 'full';
    country?: string;
  }) {
    const tag = `m${counter++}`;
    const [post] = await db
      .insert(posts)
      .values({ accountId: account.id, platform: 'instagram', postUrl: `https://instagram.example/p/mr-${tag}-${suffix}`, publishedAt: new Date('2033-01-01T00:00:00Z') })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: account.id, role: 'PUBLISHER' });
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: opts.name,
      location: 'Stored Location',
      hasPrivateContact: false,
      postId: post.id,
      sourceSocialMediaAccountId: account.id,
      coreEventName: opts.coreEventName === undefined ? opts.name : opts.coreEventName,
      ...(opts.detailLevel ? { detailLevel: opts.detailLevel } : {}),
      activityType: opts.activityType ?? null,
    } as never);
    if (!inserted) throw new Error('expected insert to succeed');
    eventIds.push(inserted.id);
    const location = opts.location === undefined ? null : opts.location;
    const place = opts.country ? { locationResolution: 'kw1' as const, locationDetails: { coordinates: { latitude: 0, longitude: 0 }, countryCode: opts.country } } : {};
    if (opts.month) {
      const [year, month] = opts.month.split('-').map(Number);
      const last = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
      await db.insert(schedules).values({ eventId: inserted.id, eventStartDate: `${opts.month}-01`, eventEndDate: `${opts.month}-${String(last).padStart(2, '0')}`, datePrecision: 'month', isMainSchedule: true, location, ...place });
    }
    if (opts.day) await db.insert(schedules).values({ eventId: inserted.id, eventStartDate: opts.day, datePrecision: 'day', isMainSchedule: true, location, ...place });
    return inserted;
  }

  const name = (base: string) => `${base} ${TAG}`;
  const newEvent = (base: string, overrides: Partial<EventInsertValues> = {}): EventInsertValues =>
    ({
      postId: 'unused',
      sourceSocialMediaAccountId: account.accountId,
      eventName: name(base),
      coreEventName: name(base),
      activityType: null,
      types: [],
      categories: [],
      location: 'Somewhere',
      hasPrivateContact: false,
      ...overrides,
    }) as EventInsertValues;
  const dayRow = (date: string, location: string | null = null): ScheduleInsertValues[] => [{ isMainSchedule: true, eventStartDate: date, datePrecision: 'day', location }];
  const monthRow = (month: string, location: string | null = null): ScheduleInsertValues[] => {
    const [year, mon] = month.split('-').map(Number);
    const last = new Date(Date.UTC(year!, mon!, 0)).getUTCDate();
    return [{ isMainSchedule: true, eventStartDate: `${month}-01`, eventEndDate: `${month}-${String(last).padStart(2, '0')}`, datePrecision: 'month', location }];
  };
  const source = (overrides: Record<string, unknown> = {}) => ({ postId: UNRELATED_POST_ID, accountId: account.id as string | undefined, groupingReason: null, isStub: false, ...overrides });
  const run = (event: EventInsertValues, rows: ScheduleInsertValues[], mode: MonthRuleSwitch, extra: { clue?: boolean; source?: Record<string, unknown> } = {}): Promise<MatchWithClue> =>
    // A real transaction, as in ingestion: the shadow's savepoint needs one.
    db.transaction((tx) =>
      findMatchingEventWithClue(tx as unknown as typeof db, event, rows, source(extra.source) as never, undefined, { coreNameClueOn: extra.clue ?? false, monthPlaceholderMode: mode })
    );

  // --- M1 ---------------------------------------------------------------------------------------------
  await t.test('M1: a strong name with the same venue is a mid, with a place anchor, and acts under place and all', async () => {
    const placeholder = await stored({ name: name('Cedar Ridge Night Run'), month: '2033-05', location: 'Ridge Hall', detailLevel: 'stub' });
    const incoming = newEvent('Cedar Ridge Night Run');
    const off = await run(incoming, dayRow('2033-05-14', 'Ridge Hall'), 'off');
    assert.strictEqual(off.match, null, 'the switch off: the decision used is today\'s (no candidate)');
    assert.deepStrictEqual(
      [off.month.monthRule, off.month.monthShadowTier, off.month.monthCandidateEventId, off.month.monthGate, off.month.monthNameOnly, off.month.monthPlaceAnchor, off.month.monthRuleSwitch],
      ['m1', 'mid', placeholder.id, null, false, true, 'off']
    );
    for (const mode of ['place', 'all'] as const) {
      const acting = await run(incoming, dayRow('2033-05-14', 'Ridge Hall'), mode);
      assert.strictEqual(acting.match?.candidate.id, placeholder.id, mode);
      assert.strictEqual(acting.match?.tier, 'mid', `${mode}: never high`);
    }
  });

  await t.test('M1: a strong name with no place on either side is name-only: logged under off and place, acts only under all', async () => {
    const placeholder = await stored({ name: name('Willow Bay Craft Fair'), month: '2033-06', detailLevel: 'stub' });
    const incoming = newEvent('Willow Bay Craft Fair');
    const off = await run(incoming, dayRow('2033-06-12'), 'off');
    assert.strictEqual(off.month.monthNameOnly, true);
    assert.strictEqual(off.month.monthPlaceAnchor, false);
    assert.strictEqual(off.month.monthShadowTier, 'mid');
    assert.strictEqual((await run(incoming, dayRow('2033-06-12'), 'place')).match, null, 'place: a name-only pair does not act');
    const all = await run(incoming, dayRow('2033-06-12'), 'all');
    assert.strictEqual(all.match?.candidate.id, placeholder.id);
    assert.strictEqual(all.match?.tier, 'mid');
  });

  await t.test('M1 refusals: venue conflict, 5K against 10K, REGISTRATION against NONE, a one-token core: no lift, each its code', async () => {
    await stored({ name: name('Granite Pier Regatta'), month: '2033-07', location: 'North Stadium Arena', detailLevel: 'stub' });
    const conflict = await run(newEvent('Granite Pier Regatta'), dayRow('2033-07-10', 'Quarry Convention Centre'), 'all');
    assert.strictEqual(conflict.month.monthGate, 'venue-conflict');
    assert.strictEqual(conflict.match, null);

    await stored({ name: name('Amber Cove Run') + ' 5K', month: '2033-07', detailLevel: 'stub' });
    const distance = await run(newEvent('Amber Cove Run', { eventName: name('Amber Cove Run') + ' 10K', coreEventName: name('Amber Cove Run') + ' 10K' }), dayRow('2033-07-11'), 'all');
    assert.strictEqual(distance.month.monthGate, 'contradiction');
    assert.strictEqual(distance.match, null);

    await stored({ name: name('Maple Hollow Pickup'), month: '2033-07', activityType: 'NONE', detailLevel: 'stub' });
    const activity = await run(newEvent('Maple Hollow Pickup', { activityType: 'REGISTRATION' }), dayRow('2033-07-12'), 'all');
    assert.strictEqual(activity.month.monthGate, 'activity-mismatch');
    assert.strictEqual(activity.match, null);

    await stored({ name: `Zephyr${TAG}`, month: '2033-07', detailLevel: 'stub' });
    const short = await run(newEvent('x', { eventName: `Zephyr${TAG}`, coreEventName: `Zephyr${TAG}` }), dayRow('2033-07-13'), 'all');
    assert.strictEqual(short.month.monthGate, 'short-core');
    assert.strictEqual(short.match, null);

    await stored({ name: name('Juniper Basin Parade'), month: '2033-07', detailLevel: 'stub', country: 'MY' });
    const country = await run(newEvent('Juniper Basin Parade'), [{ ...dayRow('2033-07-14')[0]!, locationResolution: 'kw1', locationDetails: { coordinates: { latitude: 0, longitude: 0 }, countryCode: 'ID' } }], 'all');
    assert.strictEqual(country.month.monthGate, 'country-conflict');
  });

  await t.test('M1: another year finds no candidate at all (the admission needs the day inside the stored month)', async () => {
    await stored({ name: name('Silver Fern Gathering'), month: '2034-05', detailLevel: 'stub' });
    const result = await run(newEvent('Silver Fern Gathering'), dayRow('2033-05-14'), 'all');
    assert.strictEqual(result.month.monthRule, null);
    assert.strictEqual(result.month.monthShadowTier, 'none');
    assert.strictEqual(result.match, null);
  });

  await t.test('two placeholders of one name in May and in August: only May is the candidate for a 14 May post', async () => {
    const may = await stored({ name: name('Heron Point Harvest'), month: '2033-05', detailLevel: 'stub' });
    await stored({ name: name('Heron Point Harvest'), month: '2033-08', detailLevel: 'stub' });
    const result = await run(newEvent('Heron Point Harvest'), dayRow('2033-05-14'), 'all');
    assert.strictEqual(result.month.monthCandidateEventId, may.id);
    assert.strictEqual(result.match?.candidate.id, may.id);
  });

  await t.test('two placeholders of one name in the same month: the oldest is the candidate', async () => {
    const oldest = await stored({ name: name('Lantern Quay Festival'), month: '2033-09', detailLevel: 'stub' });
    await stored({ name: name('Lantern Quay Festival'), month: '2033-09', detailLevel: 'stub' });
    const result = await run(newEvent('Lantern Quay Festival'), dayRow('2033-09-14'), 'all');
    assert.strictEqual(result.match?.candidate.id, oldest.id);
    assert.strictEqual(result.month.monthCandidateEventId, oldest.id);
  });

  // --- M2 and M3 ----------------------------------------------------------------------------------------
  await t.test('M2: a new month item against a stored event with a day row in that month is a mid', async () => {
    const dated = await stored({ name: name('Brook Side Jazz Night'), day: '2033-10-08', location: 'Brook Hall' });
    const result = await run(newEvent('Brook Side Jazz Night'), monthRow('2033-10', 'Brook Hall'), 'place', { source: { isStub: true, accountId: undefined } });
    assert.strictEqual(result.month.monthRule, 'm2');
    assert.strictEqual(result.match?.candidate.id, dated.id);
    assert.strictEqual(result.match?.tier, 'mid');
  });

  await t.test('M3: two month items of one name and month: a strong name without a venue is a mid (name-only); with the same venue the stub repeat keeps high', async () => {
    const first = await stored({ name: name('Cobalt Mill Market'), month: '2033-11', detailLevel: 'stub' });
    const off = await run(newEvent('Cobalt Mill Market'), monthRow('2033-11'), 'off', { source: { isStub: true, accountId: undefined } });
    assert.strictEqual(off.month.monthRule, 'm3');
    assert.strictEqual(off.month.monthNameOnly, true);
    assert.notStrictEqual(off.match?.tier, 'high');
    const all = await run(newEvent('Cobalt Mill Market'), monthRow('2033-11'), 'all', { source: { isStub: true, accountId: undefined } });
    assert.strictEqual(all.match?.candidate.id, first.id);
    assert.strictEqual(all.match?.tier, 'mid');

    const placed = await stored({ name: name('Dune Garden Bazaar'), month: '2033-11', location: 'Dune Garden', detailLevel: 'stub' });
    const repeat = await run(newEvent('Dune Garden Bazaar'), monthRow('2033-11', 'Dune Garden'), 'all', { source: { isStub: true, accountId: undefined } });
    assert.strictEqual(repeat.match?.candidate.id, placed.id);
    assert.strictEqual(repeat.match?.tier, 'high', 'the stub repeat of today is unchanged');
    assert.strictEqual(repeat.match?.signals.promotionRule, 'stub-repeat');
  });

  // --- M3 reading, "similar name with a place anchor": the core similarity is measured at ingestion, clue off or on ---------------
  await t.test('M3: a similar (not strong) name with the same venue lifts at ingestion with the core clue off and on, as in the backlog', async () => {
    const placeholder = await stored({ name: name('Heron Cove Harvest Run'), month: '2037-03', location: 'Cove Hall', detailLevel: 'stub' });
    // Not whole-token containment (Run against Day), but one core name away: similar, and the same place. Today's own query finds it (the
    // clue-off candidate query measures no core similarity), so the measurement in the rule-M step is what lets it lift.
    const incoming = newEvent('Heron Cove Harvest Day');
    const stubSource = { isStub: true, accountId: undefined };
    for (const clue of [false, true]) {
      const off = await run(incoming, monthRow('2037-03', 'Cove Hall'), 'off', { clue, source: stubSource });
      assert.strictEqual(off.month.monthRule, 'm3', `clue ${clue}`);
      assert.strictEqual(off.month.monthGate, null, `clue ${clue}: the similar name with a place anchor passes (name-weak without the measurement)`);
      assert.strictEqual(off.month.monthNameOnly, false);
      assert.strictEqual(off.month.monthPlaceAnchor, true);
      assert.strictEqual(off.month.monthShadowTier, 'mid');
      const acting = await run(incoming, monthRow('2037-03', 'Cove Hall'), 'place', { clue, source: stubSource });
      assert.strictEqual(acting.match?.candidate.id, placeholder.id, `clue ${clue}`);
      assert.strictEqual(acting.match?.tier, 'mid');
    }
    // Without the place anchor a similar name is not enough, measured or not.
    const noPlace = await run(incoming, monthRow('2037-03'), 'all', { clue: false, source: stubSource });
    assert.strictEqual(noPlace.month.monthGate, 'name-weak');
  });

  // --- the ratchet: the switch off is today's decision, field by field ------------------------------------
  // Two references. (1) A golden of today's decision over the fixture set, recorded from the code before rule M existed (candidate by name,
  // tier, score, the scored signals): it fails when the restructure of today's path changes any field. (2) The same call with the rule-M
  // admission query failed, picked out by the query's own shape (it is the only query that compares `schedules.date_precision` with a literal), never by call order.
  const failMonthAdmission = (target: typeof db, options: { realSqlError?: boolean; hits?: { count: number } } = {}): typeof db =>
    new Proxy(target, {
      get(inner, prop, receiver) {
        if (prop === 'select') {
          return (fields?: Record<string, unknown>) => {
            // Every builder step is wrapped, so the query is judged by its finished SQL when it is awaited.
            const wrapBuilder = (builder: object): object =>
              new Proxy(builder, {
                get(b, key, r) {
                  if (key === 'then') {
                    const text = (b as { toSQL: () => { sql: string } }).toSQL().sql;
                    if (/"schedules"\."date_precision" = '(month|day)'/.test(text)) {
                      if (options.hits) options.hits.count++;
                      // A real database error inside the savepoint (division by zero) when asked, else a rejection of the awaited query.
                      if (options.realSqlError) return (resolve: (v: unknown) => void, reject: (e: unknown) => void) => target.execute(sql`SELECT 1 / 0`).then(resolve, reject);
                      return (_resolve: unknown, reject: (e: unknown) => void) => reject(new Error('injected: rule-M admission query'));
                    }
                  }
                  const value = Reflect.get(b, key, r);
                  if (typeof value !== 'function') return value;
                  return (...args: unknown[]) => {
                    const out = (value as (...a: unknown[]) => unknown).apply(b, args);
                    return out && typeof out === 'object' && 'toSQL' in out ? wrapBuilder(out) : out;
                  };
                },
              });
            return wrapBuilder((inner.select as (f?: unknown) => object).call(inner, fields));
          };
        }
        if (prop === 'transaction') return (fn: (nested: typeof db) => Promise<unknown>) => (inner.transaction as (f: unknown) => Promise<unknown>).call(inner, (nested: typeof db) => fn(failMonthAdmission(nested, options)));
        const value = Reflect.get(inner, prop, receiver);
        return typeof value === 'function' ? value.bind(inner) : value;
      },
    });
  const pickMatch = async (result: MatchWithClue) => {
    if (!result.match) return null;
    const [candidate] = await db.select({ eventName: events.eventName }).from(events).where(inArray(events.id, [result.match.candidate.id]));
    return { candidate: candidate!.eventName.replace(` ${TAG}`, ''), score: result.match.score, tier: result.match.tier, signals: result.match.signals };
  };

  // Recorded from today's path (the decision before rule M existed): candidate, score, tier, the scored signals. The clue-on column is the same here.
  const sig = (over: Record<string, unknown>) => ({ scoredTier: 'low', promotedByRule: false, promotionRule: null, stubRepeat: false, nameSimilarity: 1, minDayDiff: 0, organizerMatch: false, sharedLink: false, venueMatch: false, venueConflict: false, racePackLink: false, windowDays: 2, ...over });
  const GOLDEN = [
    null,
    { candidate: 'Cobalt Mill Market', score: 0.25, tier: 'low', signals: sig({}) },
    { candidate: 'Dune Garden Bazaar', score: 0.4, tier: 'high', signals: sig({ promotedByRule: true, promotionRule: 'stub-repeat', stubRepeat: true, venueMatch: true }) },
    { candidate: 'Brook Side Jazz Night', score: 0.8, tier: 'high', signals: sig({ scoredTier: 'high', organizerMatch: true, venueMatch: true }) },
    null,
  ];

  await t.test('the switch off: the decision used is today\'s, field by field (golden), with the core clue off and on', async () => {
    const cases: Array<[EventInsertValues, ScheduleInsertValues[], Record<string, unknown>]> = [
      [newEvent('Cedar Ridge Night Run'), dayRow('2033-05-14', 'Ridge Hall'), {}],
      [newEvent('Cobalt Mill Market'), monthRow('2033-11'), { isStub: true, accountId: undefined }],
      [newEvent('Dune Garden Bazaar'), monthRow('2033-11', 'Dune Garden'), { isStub: true, accountId: undefined }],
      [newEvent('Brook Side Jazz Night'), dayRow('2033-10-08', 'Brook Hall'), {}],
      [newEvent('Nothing Like Anything Else'), dayRow('2033-10-08'), {}],
    ];
    let index = 0;
    for (const clue of [false, true]) {
      for (const [event, rows, src] of cases) {
        const off = await run(event, rows, 'off', { clue, source: src });
        const failed = await db.transaction((tx) =>
          findMatchingEventWithClue(failMonthAdmission(tx as unknown as typeof db), event, rows, source(src) as never, undefined, { coreNameClueOn: clue, monthPlaceholderMode: 'off' })
        );
        assert.strictEqual(failed.month.monthGate, 'shadow-error', 'the failure was injected into the rule-M admission query');
        assert.notStrictEqual(failed.clue.coreGate, 'shadow-error', 'the core-name shadow query was not the one failed');
        assert.deepStrictEqual(await pickMatch(off), await pickMatch(failed), `clue ${clue}: ${event.eventName}`);
        assert.deepStrictEqual(await pickMatch(off), GOLDEN[index % GOLDEN.length], `golden, clue ${clue}: ${event.eventName}`);
        index++;
      }
    }
  });

  // --- the shadow failure (AC 2) ---------------------------------------------------------------------------
  await t.test('a failure of the rule-M query is caught, logged as shadow-error, and neither changes the match nor aborts the transaction', async () => {
    await stored({ name: name('Tidal Flat Fireworks'), month: '2033-12', detailLevel: 'stub' });
    await db.transaction(async (tx) => {
      // The rule-M admission query is picked out by its own SQL shape (`failMonthAdmission`), never by call order; the failure is a real database error.
      const hits = { count: 0 };
      const result = await findMatchingEventWithClue(failMonthAdmission(tx as unknown as typeof db, { realSqlError: true, hits }), newEvent('Tidal Flat Fireworks'), dayRow('2033-12-20'), source() as never, undefined, { coreNameClueOn: false, monthPlaceholderMode: 'all' });
      assert.ok(hits.count >= 1, 'the failure was injected into the rule-M admission query');
      assert.notStrictEqual(result.clue.coreGate, 'shadow-error', 'the core-name shadow query was not the one broken');
      assert.strictEqual(result.month.monthGate, 'shadow-error');
      assert.strictEqual(result.month.monthRule, null);
      assert.strictEqual(result.month.monthShadowTier, 'none');
      assert.strictEqual(result.month.monthRuleSwitch, 'all');
      assert.strictEqual(result.match, null, 'the match used is today\'s even with the switch at all');
      const [alive] = (await tx.execute(sql`SELECT 1 AS ok`)) as unknown as Array<{ ok: number }>;
      assert.strictEqual(alive!.ok, 1, 'the ingestion transaction is intact');
    });
  });

  // --- the query shape and the per-event limit (AC 2) --------------------------------------------------------
  await t.test('the admission query keeps bare indexed columns left of %, groups per event and limits events', () => {
    const query = buildMonthAdmissionQuery(db, newEvent('Cedar Ridge Night Run'), [...dayRow('2033-05-14'), ...monthRow('2033-06')], 'post-id')!.toSQL();
    const text = query.sql;
    const lefts = [...text.matchAll(/(.{12}) % \$\d+/g)].map((m) => m[1]!);
    assert.ok(lefts.length >= 2, 'both name legs are present');
    for (const left of lefts) assert.ok(left.endsWith('"'), `the operand left of % is a bare quoted column, got "${left}"`);
    assert.ok(!/\)\s% \$\d+/.test(text), 'no function or expression wraps the column left of %');
    assert.match(text, /group by "events"\."id", "events"\."created_at"/i);
    assert.match(text, /limit \$\d+$/i);
    assert.ok(query.params.includes(MONTH_ADMISSION_LIMIT));
    assert.match(text, /"schedules"\."date_precision" = 'month'/);
    assert.match(text, /"schedules"\."date_precision" = 'day'/);
    assert.match(text, /not exists/i, 'the same-source-post guard');
    assert.match(text, /"events"\."deleted_at" is null/i);
    assert.match(text, /"events"\."merged_into_event_id" is null/i);
    assert.strictEqual(buildMonthAdmissionQuery(db, newEvent('x', { coreEventName: '', eventName: '' }), dayRow('2033-05-14'), 'p'), null, 'no name input, no query');
    assert.strictEqual(buildMonthAdmissionQuery(db, newEvent('Cedar Ridge Night Run'), [{ isMainSchedule: true, eventStartDate: '' }], 'p'), null, 'no dated row, no query');
  });

  await t.test('at most 20 events are admitted, however many schedule rows they have', async () => {
    const rowsWanted = MONTH_ADMISSION_LIMIT + 3;
    for (let i = 0; i < rowsWanted; i++) await stored({ name: name('Orchard Lane Market'), month: '2035-04', detailLevel: 'stub' });
    const query = buildMonthAdmissionQuery(db, newEvent('Orchard Lane Market'), dayRow('2035-04-10'), UNRELATED_POST_ID)!;
    const rows = await query;
    assert.strictEqual(rows.length, MONTH_ADMISSION_LIMIT);
    assert.strictEqual(new Set(rows.map((row) => row.eventId)).size, MONTH_ADMISSION_LIMIT, 'events, not event-by-schedule rows');
  });

  await t.test('the same source post is never a candidate (a sibling of a multi-event post)', async () => {
    const sibling = await stored({ name: name('Reed Marsh Hike'), month: '2036-04', detailLevel: 'stub' });
    const [link] = await db.select({ postId: eventPosts.postId }).from(eventPosts).where(inArray(eventPosts.eventId, [sibling.id]));
    const result = await run(newEvent('Reed Marsh Hike'), dayRow('2036-04-10'), 'all', { source: { postId: link!.postId } });
    assert.strictEqual(result.month.monthRule, null);
    assert.strictEqual(result.match, null);
  });

  await t.test('PORTS_MODE=remote and no month answer: thrown when the rule acts, the shadow outcome when it is off', async (t) => {
    await stored({ name: name('Saffron Wharf Carnival'), month: '2038-04', location: 'Wharf Hall', detailLevel: 'stub' });
    const saved = { mode: process.env.PORTS_MODE, fn: process.env.PORTS_FN };
    t.mock.method(console, 'error', () => {});
    t.after(() => {
      setPortInvoker(undefined);
      for (const [key, value] of [['PORTS_MODE', saved.mode], ['PORTS_FN', saved.fn]] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    process.env.PORTS_MODE = 'remote';
    process.env.PORTS_FN = 'fictional-worker';
    // Pair decisions are answered, the month calls are not.
    setPortInvoker(async (_fn, payload) => {
      const { method, args } = decodeWire(payload) as PortRequest;
      if (method !== 'decidePairs') return { FunctionError: 'Unhandled' };
      return { Payload: Buffer.from(encodeWire({ result: (args[0] as CoreNameMatchInput[]).map((input) => decideMatchTierWithCoreName(input)) })) };
    });
    const incoming = newEvent('Saffron Wharf Carnival');
    for (const mode of ['place', 'all'] as const) {
      await assert.rejects(run(incoming, dayRow('2038-04-14', 'Wharf Hall'), mode), (error) => error instanceof RemotePortError && error.method === 'decideMonthPlaceholders');
    }
    const off = await run(incoming, dayRow('2038-04-14', 'Wharf Hall'), 'off');
    assert.strictEqual(off.month.monthGate, 'shadow-error');

    // Where the calls share a time budget (the API), a call that only feeds the log is not made; without one it still is.
    const methods: string[] = [];
    setPortInvoker(async (_fn, payload) => {
      const { method, args } = decodeWire(payload) as PortRequest;
      methods.push(method);
      if (method !== 'decidePairs') return { FunctionError: 'Unhandled' };
      return { Payload: Buffer.from(encodeWire({ result: (args[0] as CoreNameMatchInput[]).map((input) => decideMatchTierWithCoreName(input)) })) };
    });
    t.after(() => beginPortInvocation({ fn: 'test' }));
    beginPortInvocation({ fn: 'api', budgetMs: 60_000 });
    const budgeted = await run(incoming, dayRow('2038-04-14', 'Wharf Hall'), 'off');
    assert.deepStrictEqual(methods, [] as string[], 'only the log would have read a call here');
    assert.deepStrictEqual([budgeted.month.monthGate, budgeted.month.monthRuleSwitch, budgeted.clue.coreGate], [null, 'off', null]);
    assert.strictEqual(budgeted.match?.candidate.id, off.match?.candidate.id);
    await assert.rejects(run(incoming, dayRow('2038-04-14', 'Wharf Hall'), 'place'), RemotePortError);

    methods.length = 0;
    beginPortInvocation({ fn: 'ingestor' });
    await run(incoming, dayRow('2038-04-14', 'Wharf Hall'), 'off');
    assert.ok(methods.includes('decideMonthPlaceholders'));

    // A stored day event that today's query finds: one deciding call, and the core-name shadow only where nothing is budgeted.
    await stored({ name: name('Saffron Wharf Carnival'), day: '2038-04-14', location: 'Wharf Hall' });
    methods.length = 0;
    await run(incoming, dayRow('2038-04-14', 'Wharf Hall'), 'off');
    assert.strictEqual(methods.filter((method) => method === 'decidePairs').length, 3, 'deciding, core-name shadow, admission');
    methods.length = 0;
    beginPortInvocation({ fn: 'api', budgetMs: 60_000 });
    await run(incoming, dayRow('2038-04-14', 'Wharf Hall'), 'off');
    assert.deepStrictEqual(methods, ['decidePairs'] as string[]);
  });
});
