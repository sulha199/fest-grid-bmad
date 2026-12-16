import test from 'node:test';
import * as assert from 'node:assert';
import { eq, like, sql } from 'drizzle-orm';
import { events } from '@festgrid/database';
import { buildEventInsertValues, decideEventTiers, transformGeminiResponseToEventInfo, type GeminiEventPayload } from '@festgrid/domain';
import { db } from '../../db/client.js';

/**
 * Story 11.4, review round 3, patch 2: model text that reaches a stored value must hold no lone UTF-16 surrogate.
 *
 * Real Postgres (the local one of `scripts/cloud-db-setup.sh`). What the database really does, measured here and not assumed:
 *  - a value written to a `jsonb` column through Drizzle is stored as a jsonb STRING holding the array (the `links` trap), so a lone
 *    surrogate is written as the six plain characters `\ud83d` and the INSERT itself is accepted;
 *  - the stored text then poisons every raw SQL cast `(column #>> '{}')::jsonb` (the shape Story 11.11 and the dedup match query use):
 *    Postgres refuses the whole statement with "invalid input syntax for type json";
 *  - `text` and `text[]` accept it and keep U+FFFD instead.
 * The fixture is swept first (an interrupted run) and deleted afterwards (the row-count ratchet). Fictional strings only.
 */
const PREFIX = 'extracted-text-write-path ';
const HIGH = '\ud83d';
const LOW = '\ude00';

const context = { postId: 'post-1', sourceSocialMediaAccountId: 'account-1', resolvedScheduleLocations: new Map() };

function dirtyPayload(): GeminiEventPayload {
  return {
    eventName: 'Event A',
    types: ['COMPETITION'],
    categories: ['OTHER'],
    location: 'Venue A',
    confidenceScore: 0.9,
    schedules: [{ isMainSchedule: true, eventStartDate: '2034-05-01', title: 'Race Day' }],
    prizes: [{ kind: 'ITEM', value: `Sepeda${HIGH} gunung` }, { kind: 'MONEY', value: `${LOW}Rp 1 juta`, isTotal: true }, { kind: 'ITEM', value: HIGH }],
    promos: [{ kind: 'OTHER', value: `Diskon${LOW}`, conditions: `Kode${HIGH} A` }],
    inclusions: [`Medali${HIGH}`, 'Jersey 🏅', `${LOW}`],
    links: [
      { url: 'https://example.com/tiket', label: `Tiket${HIGH} Early` },
      { url: `https://example.com/x${LOW}y`, label: 'Bad url' },
    ],
    coreEventName: `Fun${HIGH} Run`,
    locationKeywords: [`Sleman${HIGH}`, `${LOW}Gamping`],
    eventTiers: decideEventTiers(
      [
        { event: 'GENERAL', label: `Early${HIGH} Bird`, kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 'Rp 100.000', conditions: `sampai${LOW} 1 Mei` },
        { event: 'GENERAL', label: `${'x'.repeat(5000)}`, kind: 'OTHER', audience: 'PUBLIC' },
      ],
      'Event A',
      ['Event A'],
      'Early Bird Rp 100.000'
    ),
  } as unknown as GeminiEventPayload;
}

test('extracted model text survives the real columns: Drizzle write, read back, and the raw jsonb cast (Story 11.4 round 3, patch 2)', async (t) => {
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const created: string[] = [];
  async function createEvent(name: string): Promise<string> {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    created.push(event.id);
    return event.id;
  }
  t.after(async () => {
    await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  });

  await t.test('control: a raw lone surrogate is accepted by the write and poisons the raw jsonb cast (why the helper exists)', async () => {
    const id = await createEvent('control');
    await db.update(events).set({ prizes: [{ kind: 'ITEM', value: `a${HIGH}b` }] }).where(eq(events.id, id));
    await assert.rejects(
      () => db.execute(sql`SELECT (${events.prizes} #>> '{}')::jsonb FROM events WHERE id = ${id}`),
      (error: unknown) => /invalid input syntax for type json/i.test(`${(error as Error).message} ${((error as { cause?: Error }).cause?.message) ?? ''}`)
    );
  });

  await t.test('the transform output is stored whole, reads back as written, and every raw cast works', async () => {
    const message = transformGeminiResponseToEventInfo(dirtyPayload(), context);
    const { event } = buildEventInsertValues(message, null);
    const id = await createEvent('clean');
    await db
      .update(events)
      .set({
        prizes: event.prizes,
        promos: event.promos,
        eventTiers: event.eventTiers,
        links: event.links,
        inclusions: event.inclusions,
        coreEventName: event.coreEventName,
        locationKeywords: event.locationKeywords,
      })
      .where(eq(events.id, id));

    // What the model's text became (the lone halves are gone, whole emoji stay, the 5,000-character label is cut at 80).
    assert.deepStrictEqual(event.prizes, [{ kind: 'ITEM', value: 'Sepeda gunung' }, { kind: 'MONEY', value: 'Rp 1 juta', isTotal: true }]);
    assert.deepStrictEqual(event.promos, [{ kind: 'OTHER', value: 'Diskon', conditions: 'Kode A' }]);
    // The main call's links: the label is cleaned, a link whose URL holds a lone surrogate is dropped.
    assert.deepStrictEqual(event.links, [{ url: 'https://example.com/tiket', label: 'Tiket Early' }]);
    assert.deepStrictEqual(event.inclusions, ['Medali', 'Jersey 🏅']);
    assert.strictEqual(event.coreEventName, 'Fun Run');
    assert.deepStrictEqual(event.locationKeywords, ['Sleman', 'Gamping']);
    assert.deepStrictEqual(
      (event.eventTiers ?? []).map((tier) => [tier.label.length, tier.conditions ?? null]),
      [[10, 'sampai 1 Mei'], [80, null]]
    );

    // Read back through Drizzle: the same values.
    const [row] = await db.select().from(events).where(eq(events.id, id));
    assert.deepStrictEqual(row.prizes, event.prizes);
    assert.deepStrictEqual(row.promos, event.promos);
    assert.deepStrictEqual(row.eventTiers, event.eventTiers);
    assert.deepStrictEqual(row.links, event.links);
    assert.deepStrictEqual(row.inclusions, event.inclusions);
    assert.strictEqual(row.coreEventName, 'Fun Run');
    assert.deepStrictEqual(row.locationKeywords, ['Sleman', 'Gamping']);

    // The raw cast that refuses a poisoned value now works, and the unwrapped text carries no `\ud8xx` escape.
    const raw = await db.execute(sql`
      SELECT (prizes #>> '{}')::jsonb AS prizes, (promos #>> '{}')::jsonb AS promos, (event_tiers #>> '{}')::jsonb AS tiers, (links #>> '{}')::jsonb AS links,
             prizes #>> '{}' AS prizes_text, event_tiers #>> '{}' AS tiers_text
      FROM events WHERE id = ${id}`);
    assert.deepStrictEqual(raw[0].prizes, event.prizes);
    assert.deepStrictEqual(raw[0].promos, event.promos);
    assert.deepStrictEqual(raw[0].tiers, event.eventTiers);
    assert.deepStrictEqual(raw[0].links, event.links);
    assert.ok(!/\\ud[89a-f][0-9a-f]{2}/i.test(`${raw[0].prizes_text}${raw[0].tiers_text}`));
    // `text` and `text[]` keep no U+FFFD (what the database writes in place of a lone surrogate).
    assert.ok(!`${row.coreEventName}${row.inclusions}${row.locationKeywords}`.includes('�'));
  });
});
