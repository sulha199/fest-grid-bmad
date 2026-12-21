import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLObjectType } from 'graphql';
import { inArray, sql } from 'drizzle-orm';
import { events, outboundLinkBlocks, registrationOptions, schedules, users } from '@festgrid/database';
import { destinationCarriesPhoneNumber, toEventLinkPublicId, toRegistrationOptionPublicId } from '@festgrid/domain/events';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { deriveEventLinkHash } from '../lib/outbound-links/event-link-hash.js';
import { resolveOutboundLink } from '../lib/outbound-links/resolve-outbound-link.js';
import type { ClientIp } from '../lib/client-ip/resolve-client-ip.js';

// Story 12.4 (AC 1 to 5, 8, 9) -- `resolveOutboundLink` on the real local database. Fictitious `example.test` hosts, fictitious numbers,
// a fixed fake secret set in this test only. Past events are fixtures in 2001 so nothing depends on the real clock.

const SECRET = 'test-only-fictitious-secret-0123456789';
const SUFFIX = `${Date.now()}-ol-resolve`;
const getSecret = (): string | null => SECRET;
const noSecret = () => null;
// Story 12.10: the budget is a stub here (every call counts slots in `slots`), so no row is written; the real limiter has its own test file.
const CLIENT_IP: ClientIp = { address: '192.0.2.10', source: 'proxy' };
let slots = 0;
let slotAllowed = true;
let retryAfterSeconds: number | null = 42;
let numberCounter = 0;
// A fresh fictitious number per call: a registration option is unique per event, type and number.
const fictitiousNumber = () => `+62800${String(1000000 + numberCounter++).padStart(7, '0')}`;
const take = async () => {
  slots += 1;
  return slotAllowed ? ({ allowed: true } as const) : ({ allowed: false, retryAfterSeconds } as const);
};

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
const yoga = createYoga({ schema, context: () => ({ user: null, clientIp: { address: null, source: 'none' } }) as any });

async function counts() {
  const rows = async (table: any) => (await db.select({ n: sql<number>`count(*)::int` }).from(table))[0].n;
  return [await rows(registrationOptions), await rows(outboundLinkBlocks), await rows(events), await rows(schedules)];
}

test('resolveOutboundLink', async (t) => {
  const eventIds: string[] = [];
  const blockIds: string[] = [];
  const [moderator] = await db.insert(users).values({ email: `ol-resolve-${SUFFIX}@example.com`, name: 'OL', role: 'moderator' }).returning();

  async function createEvent(name: string, opts: { links?: unknown; deleted?: boolean; mergedInto?: string; past?: boolean } = {}) {
    const [event] = await db
      .insert(events)
      .values({
        eventName: `${name} ${SUFFIX}`,
        location: 'Test City',
        links: (opts.links ?? []) as any,
        deletedAt: opts.deleted ? new Date('2099-01-01T00:00:00Z') : null,
        mergedIntoEventId: opts.mergedInto ?? null
      })
      .returning();
    eventIds.push(event.id);
    await db.insert(schedules).values({
      eventId: event.id,
      isMainSchedule: true,
      eventStartDate: opts.past ? '2001-06-01' : '2099-06-01',
      eventEndDate: opts.past ? '2001-06-02' : '2099-06-02'
    });
    return event.id;
  }

  async function addOption(eventId: string, values: Partial<typeof registrationOptions.$inferInsert> & { type: 'LINK' | 'WHATSAPP' | 'PHONE' }) {
    const [row] = await db.insert(registrationOptions).values({ eventId, source: 'CAPTION', ...values }).returning();
    return toRegistrationOptionPublicId(row.id);
  }

  async function block(values: { kind: 'HOST' | 'LINK'; host?: string; targetId?: string; deleted?: boolean }) {
    const [row] = await db
      .insert(outboundLinkBlocks)
      .values({
        kind: values.kind,
        host: values.host ?? null,
        targetId: values.targetId ?? null,
        reason: 'test',
        createdByUserId: moderator.id,
        deletedAt: values.deleted ? new Date('2099-01-01T00:00:00Z') : null
      })
      .returning();
    blockIds.push(row.id);
    return row.id;
  }

  const resolve = (id: string, secret = getSecret, locale?: 'EN' | 'ID') =>
    resolveOutboundLink(id, { clientIp: CLIENT_IP, locale }, { getSecret: secret, take });
  const assertUnavailable = async (id: string, secret = getSecret) =>
    assert.deepStrictEqual(await resolve(id, secret), { outcome: 'UNAVAILABLE', url: null, retryAfterSeconds: null }, id);

  t.beforeEach(() => {
    slots = 0;
    slotAllowed = true;
  });

  t.after(async () => {
    if (blockIds.length) await db.delete(outboundLinkBlocks).where(inArray(outboundLinkBlocks.id, blockIds));
    await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(users).where(inArray(users.id, [moderator.id]));
  });

  const pastId = await createEvent('past', { past: true });
  const futureId = await createEvent('future');

  await t.test('an option of a past event resolves (no retention rule)', async () => {
    const id = await addOption(pastId, { type: 'LINK', url: 'https://forms.example.test/past-marker' });
    assert.deepStrictEqual(await resolve(id), { outcome: 'REDIRECT', url: 'https://forms.example.test/past-marker', retryAfterSeconds: null });
  });

  await t.test('a stored http option redirects to https (scheme only)', async () => {
    const id = await addOption(futureId, { type: 'LINK', url: 'http://forms.example.test:80/a/b?x=1#f' });
    assert.deepStrictEqual(await resolve(id), { outcome: 'REDIRECT', url: 'https://forms.example.test/a/b?x=1#f', retryAfterSeconds: null });
  });

  await t.test('options of a soft-deleted and of a merged event are UNAVAILABLE', async () => {
    const deletedId = await createEvent('deleted', { deleted: true });
    const mergedId = await createEvent('merged', { mergedInto: futureId });
    await assertUnavailable(await addOption(deletedId, { type: 'LINK', url: 'https://forms.example.test/d' }));
    await assertUnavailable(await addOption(mergedId, { type: 'LINK', url: 'https://forms.example.test/m' }));
  });

  await t.test('a WHATSAPP option and a PHONE option resolve from phone_e164 only, each after one slot (Story 12.10 lifts the refusal with the budget)', async () => {
    const wa = await addOption(futureId, { type: 'WHATSAPP', phoneE164: '+6280012345678', url: 'https://evil.example.test/not-used' });
    const waResult = await resolve(wa);
    assert.strictEqual(waResult.outcome, 'REDIRECT');
    assert.ok(waResult.url?.startsWith('https://wa.me/6280012345678?text='));
    assert.ok(!waResult.url?.includes('evil.example.test'), 'a stored url is never used for a number-carrying option');
    assert.strictEqual(slots, 1);
    const phone = await addOption(futureId, { type: 'PHONE', phoneE164: '+6280012345679' });
    assert.deepStrictEqual(await resolve(phone), { outcome: 'REDIRECT', url: 'tel:+6280012345679', retryAfterSeconds: null });
    assert.strictEqual(slots, 2);
  });

  await t.test('a WHATSAPP or PHONE option with no number is UNAVAILABLE and spends no slot, whatever its stored url', async () => {
    await assertUnavailable(await addOption(futureId, { type: 'WHATSAPP', url: 'https://forms.example.test/w' }));
    await assertUnavailable(await addOption(futureId, { type: 'PHONE', phoneE164: null, url: null }));
    assert.strictEqual(slots, 0);
  });

  await t.test('a number-carrying option past retention is UNAVAILABLE and spends no slot (an ordinary LINK option past retention still resolves, see above)', async () => {
    await assertUnavailable(await addOption(pastId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() }));
    await assertUnavailable(await addOption(pastId, { type: 'PHONE', phoneE164: fictitiousNumber() }));
    assert.strictEqual(slots, 0);
  });

  await t.test('a LINK option on an ordinary host takes no slot', async () => {
    assert.strictEqual((await resolve(await addOption(futureId, { type: 'LINK', url: 'https://forms.example.test/no-slot' }))).outcome, 'REDIRECT');
    assert.strictEqual(slots, 0);
  });

  await t.test('over budget a number-carrying destination answers RATE_LIMITED with no url', async () => {
    slotAllowed = false;
    const wa = await addOption(futureId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() });
    assert.deepStrictEqual(await resolve(wa), { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: 42 });
    assert.deepStrictEqual(await resolve(await addOption(futureId, { type: 'PHONE', phoneE164: fictitiousNumber() })), { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: 42 });
    // An ordinary link is never rate limited by this budget.
    assert.strictEqual((await resolve(await addOption(futureId, { type: 'LINK', url: 'https://forms.example.test/free' }))).outcome, 'REDIRECT');
  });

  await t.test('over budget with no wait the limiter can name: RATE_LIMITED carries a null retryAfterSeconds, never an invented value', async () => {
    slotAllowed = false;
    retryAfterSeconds = null;
    try {
      const wa = await addOption(futureId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() });
      assert.deepStrictEqual(await resolve(wa), { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: null });
    } finally {
      retryAfterSeconds = 42;
    }
  });

  await t.test('the locale picks the message language; the default is ID', async () => {
    const wa = await addOption(futureId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() });
    const text = async (locale?: 'EN' | 'ID') => new URL((await resolve(wa, getSecret, locale)).url as string).searchParams.get('text');
    assert.match((await text('EN')) as string, /^Hello, I would like to register/);
    assert.match((await text('ID')) as string, /^Halo, saya ingin mendaftar/);
    assert.strictEqual(await text(), await text('ID'));
  });

  await t.test('a blocked host and a kill switch on a number-carrying option are UNAVAILABLE and spend no slot', async () => {
    const hostBlock = await block({ kind: 'HOST', host: 'wa.me' });
    const wa = await addOption(futureId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() });
    await assertUnavailable(wa);
    await db.update(outboundLinkBlocks).set({ deletedAt: new Date('2099-01-01T00:00:00Z') }).where(inArray(outboundLinkBlocks.id, [hostBlock]));
    assert.strictEqual((await resolve(wa)).outcome, 'REDIRECT');
    slots = 0;
    await block({ kind: 'LINK', targetId: wa });
    await assertUnavailable(wa);
    await assertUnavailable(`ro_${wa.slice(3).toUpperCase()}`);
    assert.strictEqual(slots, 0);
  });

  await t.test('a limiter database error throws SERVICE_UNAVAILABLE (never RATE_LIMITED, no number in the error)', async () => {
    const wa = await addOption(futureId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() });
    const failing = async () => {
      throw new Error('connection to 10.0.0.1 lost, +6280012345678');
    };
    const originalError = console.error;
    const logged: string[] = [];
    console.error = (...args: unknown[]) => void logged.push(JSON.stringify(args));
    try {
      await assert.rejects(
        resolveOutboundLink(wa, { clientIp: CLIENT_IP }, { take: failing as never }),
        (error: any) => error.extensions?.code === 'SERVICE_UNAVAILABLE' && !/6280012345678|10\.0\.0\.1/.test(error.message)
      );
    } finally {
      console.error = originalError;
    }
    assert.ok(!logged.join('').match(/6280012345678|10\.0\.0\.1/), 'nothing sensitive is logged');
  });

  await t.test('an option with url null is UNAVAILABLE', async () => {
    await assertUnavailable(await addOption(futureId, { type: 'LINK', url: null }));
  });

  await t.test('a LINK option whose own url is on a number host takes one slot first (the same rule as every number-carrying destination)', async () => {
    for (const [i, url] of ['https://wa.me/6280012345678', 'https://m.wa.me/6280012345678', 'https://api.whatsapp.com/send?phone=6280012345678', 'https://whatsapp.com//send?phone=6280012345678', 'tel:+6280012345678'].entries()) {
      slots = 0;
      const stored = `${url}${url.startsWith('tel') ? '' : `#n${i}`}`;
      const id = await addOption(futureId, { type: 'LINK', url: stored });
      assert.strictEqual((await resolve(id)).outcome, 'REDIRECT', url);
      assert.strictEqual(slots, 1, url);
      // Past retention the same number-carrying LINK option is gated on its destination, not on phone_e164 (review of Story 12.10 part A).
      slots = 0;
      await assertUnavailable(await addOption(pastId, { type: 'LINK', url: stored }));
      assert.strictEqual(slots, 0, `${url} past retention`);
      slotAllowed = false;
      assert.deepStrictEqual(await resolve(id), { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: 42 }, url);
      slotAllowed = true;
    }
  });

  await t.test('an event link of a past event resolves and no row is written anywhere', async () => {
    const url = 'https://form.example.test/past-link-marker';
    const eventId = await createEvent('past link', { past: true, links: [{ url, label: 'Daftar' }] });
    const id = toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url));
    const before = await counts();
    assert.deepStrictEqual(await resolve(id), { outcome: 'REDIRECT', url, retryAfterSeconds: null });
    assert.deepStrictEqual(await counts(), before);
  });

  await t.test('an event link over 2000 bytes still resolves (it is not an option)', async () => {
    const url = `https://form.example.test/${'a'.repeat(2100)}`;
    const eventId = await createEvent('long link', { links: [{ url }] });
    assert.deepStrictEqual(await resolve(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url))), { outcome: 'REDIRECT', url, retryAfterSeconds: null });
  });

  await t.test('a double-encoded events.links row (BUG-063) resolves and gives the same id as the array form', async () => {
    const url = 'https://form.example.test/double-encoded';
    const eventId = await createEvent('double', { links: [] });
    await db.execute(sql`update events set links = to_jsonb(${JSON.stringify([{ url }])}::text) where id = ${eventId}`);
    const raw = await db.execute(sql`select jsonb_typeof(links) as t from events where id = ${eventId}`);
    assert.strictEqual((raw as any)[0].t, 'string');
    assert.deepStrictEqual(await resolve(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url))), { outcome: 'REDIRECT', url, retryAfterSeconds: null });
  });

  await t.test('an event link on a number host takes one slot; a stored http event link redirects to https and keeps its stored-url id', async () => {
    const wa = 'https://wa.me/6280012345678';
    const http = 'http://form.example.test/h';
    const eventId = await createEvent('numbers', { links: [{ url: wa }, { url: http }] });
    assert.strictEqual((await resolve(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, wa)))).outcome, 'REDIRECT');
    assert.strictEqual(slots, 1);
    slots = 0;
    assert.deepStrictEqual(await resolve(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, http))), {
      outcome: 'REDIRECT',
      url: 'https://form.example.test/h',
      retryAfterSeconds: null
    });
    assert.strictEqual(slots, 0);
    // The id is derived from the stored (http) URL, not the upgraded one.
    await assertUnavailable(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, 'https://form.example.test/h')));
  });

  await t.test('a stored userinfo, javascript: or ftp: event link is UNAVAILABLE', async () => {
    const urls = ['https://user:pw@form.example.test/', 'https://example.test@evil.test/', 'javascript:alert(1)', 'ftp://form.example.test/x'];
    const eventId = await createEvent('bad schemes', { links: urls.map((url) => ({ url })) });
    for (const url of urls) {
      await assertUnavailable(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url)));
    }
  });

  await t.test('event links of a soft-deleted and of a merged event are UNAVAILABLE', async () => {
    const url = 'https://form.example.test/gone';
    const deletedId = await createEvent('el deleted', { deleted: true, links: [{ url }] });
    const mergedId = await createEvent('el merged', { mergedInto: futureId, links: [{ url }] });
    await assertUnavailable(toEventLinkPublicId(deletedId, deriveEventLinkHash(SECRET, deletedId, url)));
    await assertUnavailable(toEventLinkPublicId(mergedId, deriveEventLinkHash(SECRET, mergedId, url)));
  });

  await t.test('a tampered hash, another event id and an unknown event are UNAVAILABLE with no error', async () => {
    const url = 'https://form.example.test/tamper';
    const eventId = await createEvent('tamper', { links: [{ url }] });
    const hash = deriveEventLinkHash(SECRET, eventId, url);
    const tampered = hash.slice(0, 21) + (hash.endsWith('A') ? 'B' : 'A');
    await assertUnavailable(toEventLinkPublicId(eventId, tampered));
    await assertUnavailable(toEventLinkPublicId(futureId, hash));
    await assertUnavailable(toEventLinkPublicId('11111111-1111-4111-8111-111111111111', hash));
  });

  await t.test('a URL, a bare uuid, an empty string and an unknown prefix as the id are UNAVAILABLE', async () => {
    for (const id of ['https://example.test/x', futureId, '', 'xx_abc', `ro_${futureId.toUpperCase()}`]) {
      await assertUnavailable(id);
    }
  });

  await t.test('an upper-case option id does not evade a kill switch and is UNAVAILABLE', async () => {
    const optionId = await addOption(pastId, { type: 'LINK', url: 'https://killed.example.test/a' });
    await block({ kind: 'LINK', targetId: optionId });
    await assertUnavailable(optionId);
    await assertUnavailable(`ro_${optionId.slice(3).toUpperCase()}`);
  });

  await t.test('a blocked host, and a subdomain of it, is UNAVAILABLE for a past event too; look-alikes are not', async () => {
    const blockId = await block({ kind: 'HOST', host: 'blocked.example.test' });
    const ids = {
      same: await addOption(pastId, { type: 'LINK', url: 'https://blocked.example.test/a' }),
      sub: await addOption(pastId, { type: 'LINK', url: 'https://form.blocked.example.test/a' }),
      http: await addOption(pastId, { type: 'LINK', url: 'http://blocked.example.test/b' }),
      lookalike: await addOption(pastId, { type: 'LINK', url: 'https://notblocked.example.test/a' }),
      other: await addOption(pastId, { type: 'LINK', url: 'https://blocked.example.test.evil.test/a' })
    };
    await assertUnavailable(ids.same);
    await assertUnavailable(ids.sub);
    await assertUnavailable(ids.http);
    assert.strictEqual((await resolve(ids.lookalike)).outcome, 'REDIRECT');
    assert.strictEqual((await resolve(ids.other)).outcome, 'REDIRECT');
    // A soft-deleted block no longer applies; restoring it applies it again.
    await db.update(outboundLinkBlocks).set({ deletedAt: new Date('2099-01-01T00:00:00Z') }).where(inArray(outboundLinkBlocks.id, [blockId]));
    assert.strictEqual((await resolve(ids.same)).outcome, 'REDIRECT');
    await db.update(outboundLinkBlocks).set({ deletedAt: null }).where(inArray(outboundLinkBlocks.id, [blockId]));
    await assertUnavailable(ids.same);
  });

  await t.test('a kill-switched ro_ id and a kill-switched el_ id are UNAVAILABLE; a deleted entry no longer applies', async () => {
    const optionId = await addOption(pastId, { type: 'LINK', url: 'https://forms.example.test/kill-ro' });
    const url = 'https://form.example.test/kill-el';
    const eventId = await createEvent('kill el', { past: true, links: [{ url }] });
    const linkId = toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url));
    assert.strictEqual((await resolve(optionId)).outcome, 'REDIRECT');
    assert.strictEqual((await resolve(linkId)).outcome, 'REDIRECT');
    await block({ kind: 'LINK', targetId: optionId });
    const elBlock = await block({ kind: 'LINK', targetId: linkId });
    await assertUnavailable(optionId);
    await assertUnavailable(linkId);
    await db.update(outboundLinkBlocks).set({ deletedAt: new Date('2099-01-01T00:00:00Z') }).where(inArray(outboundLinkBlocks.id, [elBlock]));
    assert.strictEqual((await resolve(linkId)).outcome, 'REDIRECT');
  });

  await t.test('the answer for "unknown" and for "blocked" is identical (no oracle)', async () => {
    const blockedId = await addOption(pastId, { type: 'LINK', url: 'https://blocked.example.test/oracle' });
    assert.deepStrictEqual(await resolve(blockedId), await resolve(`ro_${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}`));
  });

  await t.test('with the secret missing an el_ id is UNAVAILABLE and an ro_ id still resolves', async () => {
    const url = 'https://form.example.test/no-secret';
    const eventId = await createEvent('no secret', { links: [{ url }] });
    await assertUnavailable(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url)), noSecret);
    const optionId = await addOption(futureId, { type: 'LINK', url: 'https://forms.example.test/no-secret-ro' });
    assert.strictEqual((await resolve(optionId, noSecret)).outcome, 'REDIRECT');
  });

  await t.test('property: over the whole matrix, no REDIRECT to a number-carrying destination happens without a slot having been taken', async () => {
    const wa = 'https://wa.me/6280012345678';
    const eventId = await createEvent('property', { links: [{ url: wa }, { url: 'https://form.example.test/prop' }] });
    const ids = [
      await addOption(futureId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() }),
      await addOption(futureId, { type: 'PHONE', phoneE164: fictitiousNumber() }),
      await addOption(futureId, { type: 'LINK', url: 'tel:+6280012345600' }),
      await addOption(futureId, { type: 'LINK', url: 'https://api.whatsapp.com/%73end?phone=6280012345600' }),
      await addOption(futureId, { type: 'LINK', url: 'https://whatsapp.com//send?phone=6280012345600' }),
      await addOption(futureId, { type: 'LINK', url: 'https://forms.example.test/prop' }),
      toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, wa)),
      toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, 'https://form.example.test/prop'))
    ];
    for (const allowed of [true, false]) {
      slotAllowed = allowed;
      for (const id of ids) {
        slots = 0;
        const result = await resolve(id);
        const url = String((result as { url: string | null }).url);
        if (result.outcome === 'REDIRECT' && destinationCarriesPhoneNumber(result.url)) {
          assert.ok(allowed && slots === 1, `${id} redirected to a number without a slot`);
        }
        if (!allowed && destinationCarriesPhoneNumber(url)) assert.fail(`${id} leaked a number over budget`);
      }
    }
  });

  await t.test('through GraphQL with no session: the field takes the id and a closed locale, and the type has exactly outcome, url and retryAfterSeconds', async () => {
    const field = (schema.getQueryType() as GraphQLObjectType).getFields().resolveOutboundLink;
    assert.deepStrictEqual(field.args.map((a) => a.name), ['id', 'locale']);
    assert.strictEqual(String(field.args[0].type), 'ID!');
    assert.strictEqual(String(field.args[1].type), 'RegistrationMessageLocale');
    assert.deepStrictEqual(Object.keys((schema.getType('OutboundLinkResolution') as GraphQLObjectType).getFields()).sort(), ['outcome', 'retryAfterSeconds', 'url']);
    const optionId = await addOption(futureId, { type: 'LINK', url: 'https://forms.example.test/gql' });
    const call = async (id: string) =>
      (await yoga.fetch('http://localhost/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: 'query($id: ID!){ resolveOutboundLink(id: $id){ outcome url retryAfterSeconds } }', variables: { id } })
      })).json();
    assert.deepStrictEqual((await call(optionId)).data.resolveOutboundLink, { outcome: 'REDIRECT', url: 'https://forms.example.test/gql', retryAfterSeconds: null });
    assert.deepStrictEqual((await call('https://example.test/x')).data.resolveOutboundLink, { outcome: 'UNAVAILABLE', url: null, retryAfterSeconds: null });
  });
});
