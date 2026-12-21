import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLObjectType } from 'graphql';
import { inArray } from 'drizzle-orm';
import { events, registrationOptions, schedules } from '@festgrid/database';
import { toRegistrationOptionPublicId } from '@festgrid/domain/events';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { resetClientIpSecretLogForTests } from '../lib/client-ip/client-ip-hash.js';
import {
  deleteRegistrationContactBudgetRowsCreatedSince,
  snapshotRegistrationContactBudgetKeys
} from '../lib/test-support/registration-contact-budget-cleanup.js';

// Story 12.10 (AC 1, 3, 4, 5, 9) -- the reveal, the changed `resolveOutboundLink` and the descriptor's `whatsAppMessage` through the real
// schema and the real limiter on the local database. Fictitious names and numbers, documentation addresses, a made-up secret.

const SECRET = 'made-up-registration-contact-hmac-9876543210';
const NUMBER = '+62800998877';
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let address = '192.0.2.50';
const yoga = createYoga({ schema, context: () => ({ user: null, clientIp: { address, source: 'proxy' } }) as any });
const gql = async (query: string, variables: Record<string, unknown> = {}) =>
  (await yoga.fetch('http://localhost/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables })
  })).json() as Promise<any>;

test('registration contact through GraphQL', async (t) => {
  const before = await snapshotRegistrationContactBudgetKeys();
  const saved = ['CLIENT_IP_HMAC_SECRET', 'REGISTRATION_CONTACT_BUDGET_TIERS'].map((name) => [name, process.env[name]] as const);
  process.env.CLIENT_IP_HMAC_SECRET = SECRET;
  process.env.REGISTRATION_CONTACT_BUDGET_TIERS = '3/60';
  resetClientIpSecretLogForTests();
  const [event] = await db.insert(events).values({ eventName: "Fun Run Contoh", location: 'Test City' }).returning();
  await db.insert(schedules).values({ eventId: event.id, isMainSchedule: true, eventStartDate: '2099-06-01', eventEndDate: '2099-06-02' });
  const [wa] = await db.insert(registrationOptions).values({ eventId: event.id, type: 'WHATSAPP', source: 'CAPTION', phoneE164: NUMBER }).returning();
  const [phone] = await db.insert(registrationOptions).values({ eventId: event.id, type: 'PHONE', source: 'CAPTION', phoneE164: '+62800998866' }).returning();
  const [link] = await db.insert(registrationOptions).values({ eventId: event.id, type: 'LINK', source: 'CAPTION', url: 'https://forms.example.test/rc' }).returning();
  const waId = toRegistrationOptionPublicId(wa.id);
  const phoneId = toRegistrationOptionPublicId(phone.id);
  t.after(async () => {
    await db.delete(events).where(inArray(events.id, [event.id]));
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    resetClientIpSecretLogForTests();
    await deleteRegistrationContactBudgetRowsCreatedSince(before);
  });

  const descriptors = async (locale?: string) =>
    (await gql(`query($e: ID!){ registrationOptions(eventId: $e){ id type whatsAppMessage${locale ? `(locale: ${locale})` : ''} } }`, { e: event.id })).data.registrationOptions as Array<{ id: string; type: string; whatsAppMessage: string | null }>;
  const redirectText = async (id: string, locale?: string) => {
    const result = (await gql(`query($id: ID!, $l: RegistrationMessageLocale){ resolveOutboundLink(id: $id, locale: $l){ outcome url } }`, { id, l: locale ?? null })).data.resolveOutboundLink;
    return result.outcome === 'REDIRECT' ? new URL(result.url).searchParams.get('text') : result;
  };

  await t.test('the descriptor message equals the decoded text of the /go/ link for both locales, and holds no number', async () => {
    for (const locale of ['EN', 'ID'] as const) {
      const message = (await descriptors(locale)).find((d) => d.id === waId)?.whatsAppMessage;
      assert.ok(message && message.includes('Fun Run Contoh'), locale);
      assert.strictEqual(await redirectText(waId, locale), message, locale);
      assert.ok(!message.includes('998877'));
    }
    assert.strictEqual((await descriptors()).find((d) => d.id === waId)?.whatsAppMessage, await redirectText(waId));
  });

  await t.test('the message is null for a PHONE and a LINK option, and the read still holds no number or URL', async () => {
    const read = await descriptors('EN');
    assert.strictEqual(read.find((d) => d.id === phoneId)?.whatsAppMessage, null);
    assert.strictEqual(read.find((d) => d.id === toRegistrationOptionPublicId(link.id))?.whatsAppMessage, null);
    const text = JSON.stringify(read) + JSON.stringify((await gql(`query($e: ID!){ registrationOptions(eventId: $e){ id type maskedPhone destinationHost } }`, { e: event.id })));
    assert.ok(!text.includes('99887') && !text.includes('wa.me') && !text.includes('forms.example.test/rc'));
  });

  await t.test('the reveal and /go/ share one bucket: 3 slots, then RATE_LIMITED for both; another IP is unaffected', async () => {
    address = '192.0.2.51';
    const reveal = async (id: string) => (await gql('mutation($id: ID!){ revealRegistrationContact(optionId: $id){ outcome phoneE164 retryAfterSeconds } }', { id })).data.revealRegistrationContact;
    assert.deepStrictEqual(await reveal(waId), { outcome: 'REVEALED', phoneE164: NUMBER, retryAfterSeconds: null });
    assert.deepStrictEqual(await reveal(phoneId), { outcome: 'REVEALED', phoneE164: '+62800998866', retryAfterSeconds: null });
    assert.strictEqual((await gql('query($id: ID!){ resolveOutboundLink(id: $id){ outcome } }', { id: phoneId })).data.resolveOutboundLink.outcome, 'REDIRECT');
    // The window opened a moment ago (real clock): the wait is the hour minus that moment; a window of an hour cannot move by minutes here.
    const limited = await reveal(waId);
    assert.deepStrictEqual({ ...limited, retryAfterSeconds: null }, { outcome: 'RATE_LIMITED', phoneE164: null, retryAfterSeconds: null });
    assert.ok(limited.retryAfterSeconds >= 3500 && limited.retryAfterSeconds <= 3600, String(limited.retryAfterSeconds));
    const limitedLink = (await gql('query($id: ID!){ resolveOutboundLink(id: $id){ outcome url retryAfterSeconds } }', { id: waId })).data.resolveOutboundLink;
    assert.deepStrictEqual({ ...limitedLink, retryAfterSeconds: null }, { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: null });
    assert.ok(limitedLink.retryAfterSeconds >= 3500 && limitedLink.retryAfterSeconds <= 3600, String(limitedLink.retryAfterSeconds));
    // A LINK option is not number-carrying: no slot, no limit.
    assert.strictEqual((await gql('query($id: ID!){ resolveOutboundLink(id: $id){ outcome } }', { id: toRegistrationOptionPublicId(link.id) })).data.resolveOutboundLink.outcome, 'REDIRECT');
    address = '192.0.2.52';
    assert.strictEqual((await reveal(waId)).outcome, 'REVEALED');
  });

  await t.test('REDIRECT and UNAVAILABLE carry a null retryAfterSeconds', async () => {
    address = '192.0.2.53';
    const read = async (id: string) =>
      (await gql('query($id: ID!){ resolveOutboundLink(id: $id){ outcome retryAfterSeconds } }', { id })).data.resolveOutboundLink;
    assert.deepStrictEqual(await read(toRegistrationOptionPublicId(link.id)), { outcome: 'REDIRECT', retryAfterSeconds: null });
    assert.deepStrictEqual(await read('not-an-id'), { outcome: 'UNAVAILABLE', retryAfterSeconds: null });
    const unknown = (await gql('mutation($id: ID!){ revealRegistrationContact(optionId: $id){ outcome phoneE164 retryAfterSeconds } }', { id: 'not-an-id' })).data.revealRegistrationContact;
    assert.deepStrictEqual(unknown, { outcome: 'UNAVAILABLE', phoneE164: null, retryAfterSeconds: null });
  });

  await t.test('the mutation takes only the option id, and its result has no user identifier', () => {
    const field = (schema.getMutationType() as GraphQLObjectType).getFields().revealRegistrationContact;
    assert.deepStrictEqual(field.args.map((a) => a.name), ['optionId']);
    assert.strictEqual(String(field.type), 'RegistrationContactReveal!');
  });
});
