import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLObjectType } from 'graphql';
import { inArray, sql } from 'drizzle-orm';
import { events, outboundLinkBlocks, registrationOptions, schedules, users } from '@festgrid/database';
import { toEventLinkPublicId, toRegistrationOptionPublicId } from '@festgrid/domain/events';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { deriveEventLinkHash } from '../lib/outbound-links/event-link-hash.js';
import { resolveOutboundLink } from '../lib/outbound-links/resolve-outbound-link.js';

// Story 12.4 (AC 1 to 5, 8, 9) -- `resolveOutboundLink` on the real local database. Fictitious `example.test` hosts, fictitious numbers,
// a fixed fake secret set in this test only. Past events are fixtures in 2001 so nothing depends on the real clock.

const SECRET = 'test-only-fictitious-secret-0123456789';
const SUFFIX = `${Date.now()}-ol-resolve`;
const getSecret = (): string | null => SECRET;
const noSecret = () => null;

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

  const resolve = (id: string, secret = getSecret) => resolveOutboundLink(id, { getSecret: secret });
  const assertUnavailable = async (id: string, secret = getSecret) =>
    assert.deepStrictEqual(await resolve(id, secret), { outcome: 'UNAVAILABLE', url: null }, id);

  t.after(async () => {
    if (blockIds.length) await db.delete(outboundLinkBlocks).where(inArray(outboundLinkBlocks.id, blockIds));
    await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(users).where(inArray(users.id, [moderator.id]));
  });

  const pastId = await createEvent('past', { past: true });
  const futureId = await createEvent('future');

  await t.test('an option of a past event resolves (no retention rule)', async () => {
    const id = await addOption(pastId, { type: 'LINK', url: 'https://forms.example.test/past-marker' });
    assert.deepStrictEqual(await resolve(id), { outcome: 'REDIRECT', url: 'https://forms.example.test/past-marker' });
  });

  await t.test('a stored http option redirects to https (scheme only)', async () => {
    const id = await addOption(futureId, { type: 'LINK', url: 'http://forms.example.test:80/a/b?x=1#f' });
    assert.deepStrictEqual(await resolve(id), { outcome: 'REDIRECT', url: 'https://forms.example.test/a/b?x=1#f' });
  });

  await t.test('options of a soft-deleted and of a merged event are UNAVAILABLE', async () => {
    const deletedId = await createEvent('deleted', { deleted: true });
    const mergedId = await createEvent('merged', { mergedInto: futureId });
    await assertUnavailable(await addOption(deletedId, { type: 'LINK', url: 'https://forms.example.test/d' }));
    await assertUnavailable(await addOption(mergedId, { type: 'LINK', url: 'https://forms.example.test/m' }));
  });

  await t.test('a WHATSAPP option, a PHONE option and a LINK option with a number are UNAVAILABLE (each its own check)', async () => {
    await assertUnavailable(await addOption(futureId, { type: 'WHATSAPP', url: 'https://forms.example.test/w' }));
    await assertUnavailable(await addOption(futureId, { type: 'PHONE', phoneE164: '+6280012345678' }));
    await assertUnavailable(await addOption(futureId, { type: 'LINK', url: 'https://forms.example.test/p', phoneE164: '+6280012345679' }));
  });

  await t.test('an option with url null is UNAVAILABLE', async () => {
    await assertUnavailable(await addOption(futureId, { type: 'LINK', url: null }));
  });

  await t.test('a LINK option whose own url is on a number host is UNAVAILABLE even with phone_e164 null', async () => {
    for (const [i, url] of ['https://wa.me/6280012345678', 'https://m.wa.me/6280012345678', 'https://api.whatsapp.com/send?phone=6280012345678', 'tel:+6280012345678'].entries()) {
      await assertUnavailable(await addOption(pastId, { type: 'LINK', url: `${url}${url.startsWith('tel') ? '' : `#n${i}`}` }));
    }
  });

  await t.test('an event link of a past event resolves and no row is written anywhere', async () => {
    const url = 'https://form.example.test/past-link-marker';
    const eventId = await createEvent('past link', { past: true, links: [{ url, label: 'Daftar' }] });
    const id = toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url));
    const before = await counts();
    assert.deepStrictEqual(await resolve(id), { outcome: 'REDIRECT', url });
    assert.deepStrictEqual(await counts(), before);
  });

  await t.test('an event link over 2000 bytes still resolves (it is not an option)', async () => {
    const url = `https://form.example.test/${'a'.repeat(2100)}`;
    const eventId = await createEvent('long link', { links: [{ url }] });
    assert.deepStrictEqual(await resolve(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url))), { outcome: 'REDIRECT', url });
  });

  await t.test('a double-encoded events.links row (BUG-063) resolves and gives the same id as the array form', async () => {
    const url = 'https://form.example.test/double-encoded';
    const eventId = await createEvent('double', { links: [] });
    await db.execute(sql`update events set links = to_jsonb(${JSON.stringify([{ url }])}::text) where id = ${eventId}`);
    const raw = await db.execute(sql`select jsonb_typeof(links) as t from events where id = ${eventId}`);
    assert.strictEqual((raw as any)[0].t, 'string');
    assert.deepStrictEqual(await resolve(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, url))), { outcome: 'REDIRECT', url });
  });

  await t.test('an event link on a number host is UNAVAILABLE; a stored http event link redirects to https and keeps its stored-url id', async () => {
    const wa = 'https://wa.me/6280012345678';
    const http = 'http://form.example.test/h';
    const eventId = await createEvent('numbers', { links: [{ url: wa }, { url: http }] });
    await assertUnavailable(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, wa)));
    assert.deepStrictEqual(await resolve(toEventLinkPublicId(eventId, deriveEventLinkHash(SECRET, eventId, http))), {
      outcome: 'REDIRECT',
      url: 'https://form.example.test/h'
    });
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

  await t.test('through GraphQL with no session: the field takes exactly one argument, id, and the type has exactly outcome and url', async () => {
    const field = (schema.getQueryType() as GraphQLObjectType).getFields().resolveOutboundLink;
    assert.deepStrictEqual(field.args.map((a) => a.name), ['id']);
    assert.strictEqual(String(field.args[0].type), 'ID!');
    assert.deepStrictEqual(Object.keys((schema.getType('OutboundLinkResolution') as GraphQLObjectType).getFields()).sort(), ['outcome', 'url']);
    const optionId = await addOption(futureId, { type: 'LINK', url: 'https://forms.example.test/gql' });
    const call = async (id: string) =>
      (await yoga.fetch('http://localhost/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: 'query($id: ID!){ resolveOutboundLink(id: $id){ outcome url } }', variables: { id } })
      })).json();
    assert.deepStrictEqual((await call(optionId)).data.resolveOutboundLink, { outcome: 'REDIRECT', url: 'https://forms.example.test/gql' });
    assert.deepStrictEqual((await call('https://example.test/x')).data.resolveOutboundLink, { outcome: 'UNAVAILABLE', url: null });
  });
});
