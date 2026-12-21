import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLEnumType, GraphQLObjectType, type GraphQLNamedType } from 'graphql';
import { eq } from 'drizzle-orm';
import { DESTINATION_KINDS, REGISTRATION_MESSAGE_LOCALES } from '@festgrid/domain/events';
import { REGISTRATION_OPTION_SOURCES, REGISTRATION_OPTION_TYPES } from '@festgrid/shared-types';
import { registrationOptionSourceEnum, registrationOptionTypeEnum, manualExtractionJobs, users } from '@festgrid/database';
import type { ManualExtractionRequestPayload, ReextractionPreviewResult } from '@festgrid/domain/posts';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';

// Story 12.1 (AC6, AC9) -- the GraphQL side of the registration options: enums aligned with the constants and the Postgres enums, no url or
// phone field in the preview type, and a stored preview from before this story served as an empty list.

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any });

test('registration options in GraphQL', async (t) => {
  const named = (name: string): GraphQLNamedType | undefined => schema.getType(name);

  await t.test('enums, Postgres enums and shared constants hold the same values', () => {
    const type = named('RegistrationOptionType') as GraphQLEnumType;
    const source = named('RegistrationOptionSource') as GraphQLEnumType;
    assert.deepStrictEqual(type.getValues().map((v) => v.name), [...REGISTRATION_OPTION_TYPES]);
    assert.deepStrictEqual(source.getValues().map((v) => v.name), [...REGISTRATION_OPTION_SOURCES]);
    assert.deepStrictEqual([...registrationOptionTypeEnum.enumValues], [...REGISTRATION_OPTION_TYPES]);
    assert.deepStrictEqual([...registrationOptionSourceEnum.enumValues], [...REGISTRATION_OPTION_SOURCES]);
  });

  await t.test('the RegistrationMessageLocale enum holds the values of REGISTRATION_MESSAGE_LOCALES, and the reveal enum is closed (Story 12.10)', () => {
    const locale = named('RegistrationMessageLocale') as GraphQLEnumType;
    assert.deepStrictEqual(locale.getValues().map((v) => v.name), [...REGISTRATION_MESSAGE_LOCALES]);
    const outcome = named('RegistrationContactRevealOutcome') as GraphQLEnumType;
    assert.deepStrictEqual(outcome.getValues().map((v) => v.name), ['REVEALED', 'RATE_LIMITED', 'UNAVAILABLE']);
    const reveal = named('RegistrationContactReveal') as GraphQLObjectType;
    assert.deepStrictEqual(Object.keys(reveal.getFields()).sort(), ['outcome', 'phoneE164', 'retryAfterSeconds']);
    assert.strictEqual(String(reveal.getFields().outcome.type), 'RegistrationContactRevealOutcome!');
  });

  await t.test('the DestinationKind enum holds the values of DESTINATION_KINDS, and the descriptor field is non-null (Story 12.3a)', () => {
    const kind = named('DestinationKind') as GraphQLEnumType;
    assert.deepStrictEqual(kind.getValues().map((v) => v.name), [...DESTINATION_KINDS]);
    const descriptor = named('RegistrationOptionDescriptor') as GraphQLObjectType;
    assert.strictEqual(String(descriptor.getFields().destinationKind.type), 'DestinationKind!');
    const names = Object.keys(descriptor.getFields());
    assert.strictEqual(String(descriptor.getFields().whatsAppMessage.type), 'String');
    for (const forbidden of ['url', 'phone', 'phoneE164', 'source', 'eventId', 'userId']) {
      assert.ok(!names.includes(forbidden), forbidden);
    }
  });

  await t.test('the preview option type has no url and no phone field, only a masked phone', () => {
    const option = named('ReextractionPreviewRegistrationOption') as GraphQLObjectType;
    const fields = Object.keys(option.getFields()).sort();
    assert.deepStrictEqual(fields, ['destinationHost', 'label', 'lowConfidence', 'maskedPhone', 'source', 'type']);
    const eventType = named('ReextractionPreviewEvent') as GraphQLObjectType;
    assert.strictEqual(String(eventType.getFields().registrationOptions.type), '[ReextractionPreviewRegistrationOption!]!');
  });

  await t.test('a stored preview finished before Story 12.1 (no field) resolves to an empty list', async () => {
    const suffix = Date.now() + '-gql-ro';
    const [moderator] = await db.insert(users).values({ email: `gql-ro-${suffix}@example.com`, name: 'GQL RO', role: 'moderator' }).returning();
    const result: ReextractionPreviewResult = {
      groupingReason: null,
      postStored: false,
      rescraped: false,
      imagesAvailable: 1,
      imagesSent: 1,
      events: [
        {
          extractionOrdinal: 0,
          eventName: 'Old preview event',
          alreadyRepresentedBySlug: null,
          isStub: false,
          links: [],
          schedules: [],
          dedup: { tier: 'none', score: null, candidateSlug: null, candidateName: null },
        },
      ],
      extracted: null,
    };
    const payload: ManualExtractionRequestPayload = {
      message: { postId: '00000000-0000-4000-8000-000000000001', accountId: '', content: '', postUrl: 'https://instagram.com/p/old', publishedAt: '2026-10-01T00:00:00Z' },
      mode: 'REEXTRACT_PREVIEW',
      postStored: false,
      rescraped: false,
    };
    const [job] = await db
      .insert(manualExtractionJobs)
      .values({ requestedByUserId: moderator.id, sourceUrl: payload.message.postUrl, requestPayload: payload, status: 'SUCCEEDED', resultData: result, completedAt: new Date() })
      .returning();
    t.after(async () => {
      mockUser = null;
      await db.delete(manualExtractionJobs).where(eq(manualExtractionJobs.id, job.id));
      await db.delete(users).where(eq(users.id, moderator.id));
    });

    mockUser = { userId: moderator.id, role: 'moderator' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query($id: ID!) { postReextractionPreview(id: $id) { preview { events { eventName registrationOptions { type destinationHost maskedPhone } } } } }`,
        variables: { id: job.id },
      }),
    });
    const body = await response.json();
    assert.ok(!body.errors, JSON.stringify(body.errors));
    assert.deepStrictEqual(body.data.postReextractionPreview.preview.events[0].registrationOptions, []);
  });
});
