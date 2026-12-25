import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq } from 'drizzle-orm';
import { apiKeys, fcmTokens, socialMediaAccountProfiles, subscriptions, users } from '@festgrid/database';
import { db } from '../db/client.js';
import { resolvers } from './resolvers.js';

// Following an account and adding a Gemini API key are for moderators only (owner, 2026-12-25). The UI hides both, so
// these cases call the API directly, as a plain user could. Removing your own follow or key stays open to you.

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((file) => file.endsWith('.graphql'))
  .map((file) => fs.readFileSync(path.join(schemaDir, file), 'utf8'))
  .join('\n');

let mockUser: { userId: string; role: 'user' | 'moderator' } | null = null;
const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers: resolvers as never }),
  context: () => ({ user: mockUser }) as never,
});

async function gql(query: string, variables: Record<string, unknown> = {}) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json() as Promise<{ data?: any; errors?: { extensions?: { code?: string } }[] }>;
}

const SUBSCRIBE = `mutation S($input: SubscribeToAccountInput!) { subscribeToAccount(input: $input) { alreadySubscribed } }`;
const REMOVE = `mutation R($id: ID!, $action: SoftDeleteAction!) { removeSubscription(id: $id, action: $action) { id } }`;
const CREATE_KEY = `mutation C($input: CreateApiKeyInput!) { createApiKey(input: $input) { id } }`;
const DELETE_KEY = `mutation D($id: ID!, $action: SoftDeleteAction!) { deleteApiKey(id: $id, action: $action) { id } }`;
const SCRAPE = `mutation T($accountId: ID!) { triggerAccountScrape(accountId: $accountId) { triggered } }`;
const SELECT_POSTS = `mutation P($postIds: [ID!]!) { selectPostsForExtraction(postIds: $postIds) { id } }`;
const REGISTER_TOKEN = `mutation F($token: String!) { registerFcmToken(token: $token) }`;
const UNREGISTER_TOKEN = `mutation U($token: String!) { unregisterFcmToken(token: $token) }`;

test('follow and API key mutations are moderator-only', async (t) => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const [plainUser] = await db.insert(users).values({ email: `modonly-${suffix}@example.test` }).returning();
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: `modonly-${suffix}`,
      platform: 'instagram',
      username: `modonly-${suffix}`,
      displayName: 'Moderator only',
      accountType: 'PERSONAL',
      accountTypeStatus: 'CONFIRMED',
    })
    .returning();
  const followInput = { platform: 'instagram', accountId: profile.accountId, username: profile.username, displayName: 'Moderator only' };

  t.after(async () => {
    await db.delete(subscriptions).where(eq(subscriptions.userId, plainUser.id));
    await db.delete(apiKeys).where(eq(apiKeys.userId, plainUser.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
    await db.delete(users).where(eq(users.id, plainUser.id));
    mockUser = null;
  });

  await t.test('a plain user cannot follow, and no row is written', async () => {
    mockUser = { userId: plainUser.id, role: 'user' };
    const body = await gql(SUBSCRIBE, { input: followInput });
    assert.equal(body.errors?.[0]?.extensions?.code, 'FORBIDDEN');
    const rows = await db.select().from(subscriptions).where(eq(subscriptions.userId, plainUser.id));
    assert.equal(rows.length, 0);
  });

  await t.test('a plain user can unfollow their own row, and cannot restore it', async () => {
    mockUser = { userId: plainUser.id, role: 'user' };
    const [row] = await db.insert(subscriptions).values({ userId: plainUser.id, accountId: profile.id }).returning();

    assert.ok(!(await gql(REMOVE, { id: row.id, action: 'DELETE' })).errors);

    const restore = await gql(REMOVE, { id: row.id, action: 'RESTORE' });
    assert.equal(restore.errors?.[0]?.extensions?.code, 'FORBIDDEN');
    const [after] = await db.select().from(subscriptions).where(eq(subscriptions.id, row.id));
    assert.notEqual(after.deletedAt, null);
  });

  await t.test('a plain user cannot add an API key, and no row is written', async () => {
    mockUser = { userId: plainUser.id, role: 'user' };
    // FORBIDDEN is answered before the key is looked at, so no verification call is made and nothing is encrypted.
    const body = await gql(CREATE_KEY, { input: { provider: 'gemini', key: `AIza-${suffix}` } });
    assert.equal(body.errors?.[0]?.extensions?.code, 'FORBIDDEN');
    const rows = await db.select().from(apiKeys).where(eq(apiKeys.userId, plainUser.id));
    assert.equal(rows.length, 0);
  });

  await t.test('a plain user can remove their own API key, and cannot restore it', async () => {
    mockUser = { userId: plainUser.id, role: 'user' };
    const [key] = await db
      .insert(apiKeys)
      .values({ userId: plainUser.id, provider: 'gemini', keyEncrypted: 'not-a-real-ciphertext', keyLast4: '0000' })
      .returning();

    assert.ok(!(await gql(DELETE_KEY, { id: key.id, action: 'DELETE' })).errors);

    const restore = await gql(DELETE_KEY, { id: key.id, action: 'RESTORE' });
    assert.equal(restore.errors?.[0]?.extensions?.code, 'FORBIDDEN');
    const [after] = await db.select().from(apiKeys).where(eq(apiKeys.id, key.id));
    assert.notEqual(after.deletedAt, null);
  });

  await t.test('a plain user with an old follow cannot start a scrape or choose posts by hand', async () => {
    mockUser = { userId: plainUser.id, role: 'user' };
    await db.delete(subscriptions).where(eq(subscriptions.userId, plainUser.id));
    await db.insert(subscriptions).values({ userId: plainUser.id, accountId: profile.id });

    assert.equal((await gql(SCRAPE, { accountId: profile.id })).errors?.[0]?.extensions?.code, 'FORBIDDEN');
    assert.equal((await gql(SELECT_POSTS, { postIds: [profile.id] })).errors?.[0]?.extensions?.code, 'FORBIDDEN');
  });

  await t.test('a plain user cannot turn push on, and may still turn it off', async () => {
    mockUser = { userId: plainUser.id, role: 'user' };
    const token = `modonly-token-${suffix}`;
    assert.equal((await gql(REGISTER_TOKEN, { token })).errors?.[0]?.extensions?.code, 'FORBIDDEN');
    assert.equal((await db.select().from(fcmTokens).where(eq(fcmTokens.token, token))).length, 0);
    assert.ok(!(await gql(UNREGISTER_TOKEN, { token })).errors);
  });
});
