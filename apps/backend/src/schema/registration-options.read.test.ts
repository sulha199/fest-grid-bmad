import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLObjectType, getNamedType } from 'graphql';
import { inArray } from 'drizzle-orm';
import { events, registrationOptions, schedules } from '@festgrid/database';
import { DESTINATION_KINDS, LINK_HUB_HOSTS, LINK_SHORTENER_HOSTS, parseRegistrationOptionPublicId } from '@festgrid/domain/events';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';

// Story 12.3 (AC 1, 2, 4, 6, 7, 8, 9) -- `Query.registrationOptions` through Yoga with no session. Fictitious URLs on `example.test` with marker
// paths, fictitious numbers, fixtures in 2001 (past) and 2099 (future) so no boundary depends on the real clock.

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
const yoga = createYoga({ schema, context: () => ({ user: null, clientIp: { address: null, source: 'none' } }) as any });

const QUERY = `query($eventId: ID!) { registrationOptions(eventId: $eventId) { id type label destinationHost destinationKind maskedPhone lowConfidence } }`;
const SUFFIX = `${Date.now()}-ro-read`;
const URL_MARKERS = ['secret-path-marker', 'query-marker', 'https://', 'forms.example.test/'];
const PHONE_DIGITS = '6280012345678';

async function read(eventId: string): Promise<{ data?: { registrationOptions: any[] }; errors?: unknown[]; raw: string }> {
  const response = await yoga.fetch('http://localhost/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: QUERY, variables: { eventId } })
  });
  const raw = await response.text();
  return { ...JSON.parse(raw), raw };
}

test('Query.registrationOptions', async (t) => {
  const eventIds: string[] = [];

  async function createEvent(
    name: string,
    opts: { start?: string | null; end?: string | null; deleted?: boolean; mergedInto?: string } = {}
  ) {
    const [event] = await db
      .insert(events)
      .values({
        eventName: `${name} ${SUFFIX}`,
        location: 'Test City',
        deletedAt: opts.deleted ? new Date('2099-01-01T00:00:00Z') : null,
        mergedIntoEventId: opts.mergedInto ?? null
      })
      .returning();
    eventIds.push(event.id);
    if (opts.start !== null) {
      await db.insert(schedules).values({
        eventId: event.id,
        isMainSchedule: true,
        eventStartDate: opts.start ?? '2099-06-01',
        eventEndDate: opts.end === undefined ? '2099-06-02' : opts.end
      });
    }
    return event.id;
  }

  async function addOption(
    eventId: string,
    values: Partial<typeof registrationOptions.$inferInsert> & { type: 'LINK' | 'WHATSAPP' | 'PHONE' | 'FILE' | 'CONTACT' }
  ) {
    const [row] = await db
      .insert(registrationOptions)
      .values({ eventId, source: 'CAPTION', ...values })
      .returning();
    return row;
  }

  t.after(async () => {
    await db.delete(events).where(inArray(events.id, eventIds));
  });

  const futureId = await createEvent('future');
  const link = await addOption(futureId, {
    type: 'LINK',
    url: 'https://www.forms.example.test/secret-path-marker?token=query-marker',
    label: 'Daftar di sini',
    lowConfidence: true,
    createdAt: new Date('2099-01-01T00:00:01Z')
  });
  const phone = await addOption(futureId, {
    type: 'PHONE',
    phoneE164: `+${PHONE_DIGITS}`,
    label: 'Panitia',
    createdAt: new Date('2099-01-01T00:00:02Z')
  });

  await t.test('an anonymous caller gets the options of a future event, with exactly the seven fields', async () => {
    const result = await read(futureId);
    assert.strictEqual(result.errors, undefined);
    const options = result.data!.registrationOptions;
    assert.strictEqual(options.length, 2);
    for (const option of options) {
      assert.deepStrictEqual(Object.keys(option).sort(), ['destinationHost', 'destinationKind', 'id', 'label', 'lowConfidence', 'maskedPhone', 'type']);
    }
  });

  await t.test('a LINK row gives its host without www., and lowConfidence passes through', async () => {
    const [first] = (await read(futureId)).data!.registrationOptions;
    assert.strictEqual(first.type, 'LINK');
    assert.strictEqual(first.destinationHost, 'forms.example.test');
    assert.strictEqual(first.maskedPhone, null);
    assert.strictEqual(first.label, 'Daftar di sini');
    assert.strictEqual(first.lowConfidence, true);
  });

  // Story 12.2 (AC 8): a decoded QR link reads like any link: the host and lowConfidence, no URL, and no field names the source.
  await t.test('a QR row gives its host and lowConfidence true, and no URL, path or source', async () => {
    const qrEventId = await createEvent('qr-row');
    await addOption(qrEventId, { type: 'LINK', url: 'https://www.qr-forms.example.test/qr-path-marker?qr-token=query-marker', source: 'QR', lowConfidence: true });
    const result = await read(qrEventId);
    assert.strictEqual(result.errors, undefined);
    const [option] = result.data!.registrationOptions;
    assert.strictEqual(option.destinationHost, 'qr-forms.example.test');
    assert.strictEqual(option.lowConfidence, true);
    assert.strictEqual(option.label, null);
    assert.deepStrictEqual(Object.keys(option).sort(), ['destinationHost', 'destinationKind', 'id', 'label', 'lowConfidence', 'maskedPhone', 'type']);
    assert.ok(!result.raw.includes('qr-path-marker') && !result.raw.includes('qr-token') && !/"QR"/.test(result.raw), 'no URL part and no source in the response');
  });

  await t.test('a PHONE row on a future event gives a masked phone and no host', async () => {
    const second = (await read(futureId)).data!.registrationOptions[1];
    assert.strictEqual(second.type, 'PHONE');
    assert.strictEqual(second.maskedPhone, '+62 8** **** 78');
    assert.strictEqual(second.destinationHost, null);
  });

  await t.test('the serialized response holds no URL path, query, scheme-host-path or phone digits', async () => {
    const { raw } = await read(futureId);
    for (const marker of [...URL_MARKERS, PHONE_DIGITS, '80012345678', '+6280012345678']) {
      assert.ok(!raw.includes(marker), marker);
    }
  });

  await t.test('the id has the ro_ form and parses back to the row uuid; ordering is created_at then id', async () => {
    const options = (await read(futureId)).data!.registrationOptions;
    assert.deepStrictEqual(
      options.map((o) => parseRegistrationOptionPublicId(o.id)),
      [link.id, phone.id]
    );
    assert.ok(options.every((o) => /^ro_/.test(o.id)));
  });

  await t.test('past event: number rows are hidden, link and file rows stay', async () => {
    const pastId = await createEvent('past', { start: '2001-06-01', end: '2001-06-02' });
    await addOption(pastId, { type: 'LINK', url: 'https://forms.example.test/past-marker', createdAt: new Date('2001-01-01T00:00:01Z') });
    await addOption(pastId, { type: 'FILE', label: 'Brosur', createdAt: new Date('2001-01-01T00:00:02Z') });
    await addOption(pastId, { type: 'PHONE', phoneE164: '+6280099988877', createdAt: new Date('2001-01-01T00:00:03Z') });
    await addOption(pastId, { type: 'WHATSAPP', phoneE164: '+6280011122233', createdAt: new Date('2001-01-01T00:00:04Z') });
    const result = await read(pastId);
    assert.strictEqual(result.errors, undefined);
    assert.deepStrictEqual(
      result.data!.registrationOptions.map((o) => o.type),
      ['LINK', 'FILE']
    );
  });

  await t.test('a number row on an event with no schedule is not returned (fail closed), a link row is', async () => {
    const noScheduleId = await createEvent('no schedule', { start: null });
    await addOption(noScheduleId, { type: 'PHONE', phoneE164: '+6280033344455', createdAt: new Date('2099-01-01T00:00:01Z') });
    await addOption(noScheduleId, { type: 'LINK', url: 'https://forms.example.test/ns', createdAt: new Date('2099-01-01T00:00:02Z') });
    const options = (await read(noScheduleId)).data!.registrationOptions;
    assert.deepStrictEqual(options.map((o) => o.type), ['LINK']);
  });

  await t.test('a malformed id, an unknown uuid, a deleted event and a merged event give [] with no error', async () => {
    const deletedId = await createEvent('deleted', { deleted: true });
    await addOption(deletedId, { type: 'LINK', url: 'https://forms.example.test/d' });
    const mergedId = await createEvent('merged', { mergedInto: futureId });
    await addOption(mergedId, { type: 'LINK', url: 'https://forms.example.test/m' });
    for (const id of ['not-a-uuid', '', '00000000-0000-4000-8000-000000000000', deletedId, mergedId]) {
      const result = await read(id);
      assert.strictEqual(result.errors, undefined, id);
      assert.deepStrictEqual(result.data!.registrationOptions, [], id);
    }
  });

  await t.test('unsafe labels (URL, bare domain, digit run) give null and a clean label is kept', async () => {
    const labelsId = await createEvent('labels');
    const labels = ['Buka https://forms.example.test/x', 'wa.me/628000000000', 'Hubungi 0800 1234 5678', '  Beli tiket  '];
    for (const [i, label] of labels.entries()) {
      await addOption(labelsId, { type: 'LINK', url: `https://forms.example.test/l${i}`, label, createdAt: new Date(`2099-01-01T00:00:0${i + 1}Z`) });
    }
    const result = await read(labelsId);
    assert.deepStrictEqual(result.data!.registrationOptions.map((o) => o.label), [null, null, null, 'Beli tiket']);
    for (const bad of ['wa.me', '628000000000', '1234 5678']) {
      assert.ok(!result.raw.includes(bad), bad);
    }
  });

  await t.test('at most 20 options are returned', async () => {
    const manyId = await createEvent('many');
    await db.insert(registrationOptions).values(
      Array.from({ length: 23 }, (_, i) => ({
        eventId: manyId,
        type: 'LINK' as const,
        source: 'CAPTION' as const,
        url: `https://forms.example.test/many-${i}`,
        createdAt: new Date(Date.UTC(2099, 0, 1, 0, 0, i))
      }))
    );
    assert.strictEqual((await read(manyId)).data!.registrationOptions.length, 20);
  });

  await t.test('an unparsable stored URL gives host null, never the raw string', async () => {
    const badUrlId = await createEvent('bad url');
    await addOption(badUrlId, { type: 'LINK', url: 'not a url raw-marker' });
    const result = await read(badUrlId);
    assert.strictEqual(result.data!.registrationOptions[0].destinationHost, null);
    assert.ok(!result.raw.includes('raw-marker'));
  });

  await t.test('destinationKind: a shortener row is SHORTENER, a hub row LINK_HUB, an example host and a PHONE row DIRECT', async () => {
    const kindsId = await createEvent('kinds');
    await addOption(kindsId, { type: 'LINK', url: `https://${LINK_SHORTENER_HOSTS[0]}/secret-path-marker`, createdAt: new Date('2099-01-01T00:00:01Z') });
    await addOption(kindsId, { type: 'LINK', url: `https://${LINK_HUB_HOSTS[0]}/some-name-marker`, createdAt: new Date('2099-01-01T00:00:02Z') });
    await addOption(kindsId, { type: 'LINK', url: 'https://tickets.example.test/secret-path-marker', createdAt: new Date('2099-01-01T00:00:03Z') });
    await addOption(kindsId, { type: 'PHONE', phoneE164: `+${PHONE_DIGITS}`, createdAt: new Date('2099-01-01T00:00:04Z') });
    const result = await read(kindsId);
    assert.strictEqual(result.errors, undefined);
    const options = result.data!.registrationOptions;
    assert.deepStrictEqual(
      options.map((o) => [o.destinationHost, o.destinationKind]),
      [
        [LINK_SHORTENER_HOSTS[0], 'SHORTENER'],
        [LINK_HUB_HOSTS[0], 'LINK_HUB'],
        ['tickets.example.test', 'DIRECT'],
        [null, 'DIRECT']
      ]
    );
    for (const option of options) {
      assert.ok((DESTINATION_KINDS as readonly string[]).includes(option.destinationKind));
    }
    for (const marker of [...URL_MARKERS, PHONE_DIGITS, '80012345678', 'some-name-marker']) {
      assert.ok(!result.raw.includes(marker), marker);
    }
  });

  await t.test('destinationKind is DIRECT for an unparsable stored URL and for a near-miss host', async () => {
    const nearId = await createEvent('near miss');
    await addOption(nearId, { type: 'LINK', url: 'not a url raw-marker', createdAt: new Date('2099-01-01T00:00:01Z') });
    await addOption(nearId, { type: 'LINK', url: `https://not${LINK_SHORTENER_HOSTS[0]}/near-marker`, createdAt: new Date('2099-01-01T00:00:02Z') });
    const options = (await read(nearId)).data!.registrationOptions;
    assert.deepStrictEqual(options.map((o) => o.destinationKind), ['DIRECT', 'DIRECT']);
  });

  await t.test('GraphQL shape: the type has exactly the seven fields plus the number-free whatsAppMessage (Story 12.10) and the query returns a non-null list', () => {
    const type = schema.getType('RegistrationOptionDescriptor') as GraphQLObjectType;
    assert.deepStrictEqual(Object.keys(type.getFields()).sort(), ['destinationHost', 'destinationKind', 'id', 'label', 'lowConfidence', 'maskedPhone', 'type', 'whatsAppMessage']);
    assert.strictEqual(String(type.getFields().destinationKind.type), 'DestinationKind!');
    const field = (schema.getQueryType() as GraphQLObjectType).getFields().registrationOptions;
    assert.strictEqual(String(field.type), '[RegistrationOptionDescriptor!]!');
    assert.strictEqual(String(field.args[0].type), 'ID!');
  });

  await t.test('only Query.registrationOptions returns the descriptor type', () => {
    for (const type of Object.values(schema.getTypeMap())) {
      if (!(type instanceof GraphQLObjectType) || type.name.startsWith('__')) continue;
      for (const [name, f] of Object.entries(type.getFields())) {
        if (getNamedType(f.type).name === 'RegistrationOptionDescriptor') {
          assert.strictEqual(`${type.name}.${name}`, 'Query.registrationOptions');
        }
      }
    }
  });
});
