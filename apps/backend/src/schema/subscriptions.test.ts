import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import { resolvers } from './resolvers.js';
import * as fs from 'fs';
import * as path from 'path';
import { db } from '../db/client.js';
import { users, apiKeys, subscriptions, socialMediaAccountProfiles, posts, events, eventPosts, schedules, accountTypeClassificationReviews, postAccountAssociations } from '@festgrid/database';
import { eq, inArray } from 'drizzle-orm';
import { snapshotUserSettingsUserIds, deleteUserSettingsCreatedSince } from '../lib/test-support/user-settings-cleanup.js';
import { setCallGeminiGenerateContent, callGeminiGenerateContent } from '../lib/ai-gateway/gemini-client.js';

// Force off regardless of the developer's local .env: without a queue configured (the
// default in this test env), subscribeToAccount would otherwise fire real Apify calls
// for brand-new profiles via the local-dev inline-fallback path.
process.env.SCRAPE_INLINE_FALLBACK_ENABLED = 'false';

// Read all required schema fragments dynamically from the schema directory
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const files = fs.readdirSync(schemaDir).filter(f => f.endsWith('.graphql'));
const typeDefs = files.map(f => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');

const schema = createSchema({
  typeDefs,
  resolvers: resolvers as any
});

let mockUser: any = null;

const yoga = createYoga({
  schema,
  context: () => ({
    user: mockUser,
  }) as any,
});

test('Subscriptions and API Keys resolvers integration', async (t) => {
  let testUser: any;
  let anotherUser: any;
  let createdApiKeyId: string;

  const originalCall = callGeminiGenerateContent;
  const userSettingsBefore = await snapshotUserSettingsUserIds();
  t.after(async () => {
    await deleteUserSettingsCreatedSince(userSettingsBefore);
    setCallGeminiGenerateContent(originalCall);
  });

  // Stub Gemini validation to always succeed in non-verification tests
  setCallGeminiGenerateContent(async () => {
    return { text: 'ok' };
  });

  await t.test('setup - get test users and clear existing data', async () => {
    const seededUsers = await db.select().from(users).limit(2);
    assert.ok(seededUsers.length >= 2, 'Should have at least 2 users for cross-user tests');
    // Following and adding a key are moderator-only, so the acting user of this file is a moderator.
    testUser = { ...seededUsers[0], role: 'moderator' };
    anotherUser = seededUsers[1];

    await db.delete(subscriptions).where(eq(subscriptions.userId, testUser.id));
    await db.delete(subscriptions).where(eq(subscriptions.userId, anotherUser.id));
    await db.delete(apiKeys).where(eq(apiKeys.userId, testUser.id));
    await db.delete(apiKeys).where(eq(apiKeys.userId, anotherUser.id));
  });

  await t.test('1. createApiKey rejects unsupported provider', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation CreateApiKey($input: CreateApiKeyInput!) {
            createApiKey(input: $input) {
              id
              provider
              maskedKey
            }
          }
        `,
        variables: {
          input: {
            provider: 'openai',
            key: 'sk-1234567890'
          }
        }
      })
    });

    const body = await response.json();
    assert.ok(body.errors, 'Should have returned validation errors');
    assert.equal(body.errors[0].extensions?.code, 'BAD_REQUEST');
  });

  await t.test('2. createApiKey persists keyLast4, masks, and returns ApiKey successfully', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation CreateApiKey($input: CreateApiKeyInput!) {
            createApiKey(input: $input) {
              id
              provider
              maskedKey
              isValid
            }
          }
        `,
        variables: {
          input: {
            provider: 'gemini',
            key: 'GEMINI-API-KEY-VALUE-1234'
          }
        }
      })
    });

    const body = await response.json();
    assert.ok(!body.errors, 'Should not have errors: ' + JSON.stringify(body.errors));
    assert.equal(body.data.createApiKey.provider, 'gemini');
    assert.equal(body.data.createApiKey.maskedKey, '••••1234');
    assert.equal(body.data.createApiKey.isValid, true);
    createdApiKeyId = body.data.createApiKey.id;
  });

  await t.test('3. myApiKeys query returns active masked keys of authenticated user only', async () => {
    // Authenticated testUser
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            myApiKeys {
              id
              provider
              maskedKey
              isValid
            }
          }
        `
      })
    });

    const body = await response.json();
    assert.ok(!body.errors);
    assert.equal(body.data.myApiKeys.length, 1);
    assert.equal(body.data.myApiKeys[0].id, createdApiKeyId);
    assert.equal(body.data.myApiKeys[0].maskedKey, '••••1234');

    // Authenticated anotherUser (who has no keys)
    mockUser = { userId: anotherUser.id, role: anotherUser.role };

    const responseAnother = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            myApiKeys {
              id
            }
          }
        `
      })
    });

    const bodyAnother = await responseAnother.json();
    assert.equal(bodyAnother.data.myApiKeys.length, 0);
  });

  await t.test('4. deleteApiKey(DELETE) soft deletes, twice throws INVALID_STATE_TRANSITION', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    // 1st DELETE
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation DeleteApiKey($id: ID!, $action: SoftDeleteAction!) {
            deleteApiKey(id: $id, action: $action) {
              id
              isValid
            }
          }
        `,
        variables: {
          id: createdApiKeyId,
          action: 'DELETE'
        }
      })
    });

    const body = await response.json();
    assert.ok(!body.errors);

    // Verify it's not returned in myApiKeys now
    const responseList = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `{ myApiKeys { id } }`
      })
    });
    const bodyList = await responseList.json();
    assert.equal(bodyList.data.myApiKeys.length, 0);

    // 2nd DELETE (Already deleted) should throw
    const responseFail = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation DeleteApiKey($id: ID!, $action: SoftDeleteAction!) {
            deleteApiKey(id: $id, action: $action) {
              id
            }
          }
        `,
        variables: {
          id: createdApiKeyId,
          action: 'DELETE'
        }
      })
    });
    const bodyFail = await responseFail.json();
    assert.equal(bodyFail.errors[0].extensions?.code, 'INVALID_STATE_TRANSITION');
  });

  await t.test('5. deleteApiKey(RESTORE) brings it back', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation DeleteApiKey($id: ID!, $action: SoftDeleteAction!) {
            deleteApiKey(id: $id, action: $action) {
              id
            }
          }
        `,
        variables: {
          id: createdApiKeyId,
          action: 'RESTORE'
        }
      })
    });

    const body = await response.json();
    assert.ok(!body.errors);

    // Verify it's returned in myApiKeys again
    const responseList = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `{ myApiKeys { id } }`
      })
    });
    const bodyList = await responseList.json();
    assert.equal(bodyList.data.myApiKeys.length, 1);
  });

  await t.test('6. subscribeToAccount mutation rejects unsupported platform', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation SubscribeToAccount($input: SubscribeToAccountInput!) {
            subscribeToAccount(input: $input) {
              subscription {
                id
              }
              alreadySubscribed
            }
          }
        `,
        variables: {
          input: {
            platform: 'tiktok',
            accountId: 'jkt_culinary',
            username: 'jkt_culinary',
            displayName: 'Jakarta Culinary'
          }
        }
      })
    });

    const body = await response.json();
    assert.ok(body.errors);
    assert.equal(body.errors[0].extensions?.code, 'BAD_REQUEST');
  });

  await t.test('7. subscribeToAccount mutation successfully creates profile and subscription', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation SubscribeToAccount($input: SubscribeToAccountInput!) {
            subscribeToAccount(input: $input) {
              subscription {
                id
                accountId
                isNewlyAdded
                createdAt
              }
              alreadySubscribed
            }
          }
        `,
        variables: {
          input: {
            platform: 'instagram',
            accountId: 'jkt_festivals_31',
            username: 'jkt_festivals_31',
            displayName: 'Jakarta Festivals'
          }
        }
      })
    });

    const body = await response.json();
    assert.ok(!body.errors, JSON.stringify(body.errors));
    assert.equal(body.data.subscribeToAccount.alreadySubscribed, false);
    assert.equal(body.data.subscribeToAccount.subscription.isNewlyAdded, true);
    assert.ok(body.data.subscribeToAccount.subscription.id);
  });

  await t.test('8. mySubscriptions query returns subscriptions with account profile', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            mySubscriptions {
              id
              accountId
              isNewlyAdded
              account {
                platform
                displayName
                username
              }
            }
          }
        `
      })
    });

    const body = await response.json();
    assert.ok(!body.errors, JSON.stringify(body.errors));
    assert.equal(body.data.mySubscriptions.length, 1);
    assert.equal(body.data.mySubscriptions[0].account.platform, 'instagram');
    assert.equal(body.data.mySubscriptions[0].account.username, 'jkt_festivals_31');
  });

  await t.test('9. removeSubscription soft-deletes and is idempotency-guarded', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    // Get the subscription ID first
    const getList = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ mySubscriptions { id } }` })
    });
    const listBody = await getList.json();
    const subId = listBody.data.mySubscriptions[0].id;

    // 1st DELETE: soft delete
    const responseDelete = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation RemoveSubscription($id: ID!, $action: SoftDeleteAction!) {
            removeSubscription(id: $id, action: $action) {
              id
            }
          }
        `,
        variables: { id: subId, action: 'DELETE' }
      })
    });
    const deleteBody = await responseDelete.json();
    assert.ok(!deleteBody.errors, JSON.stringify(deleteBody.errors));

    // mySubscriptions should be empty now
    const checkEmpty = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ mySubscriptions { id } }` })
    });
    const emptyBody = await checkEmpty.json();
    assert.equal(emptyBody.data.mySubscriptions.length, 0);

    // 2nd DELETE: throws INVALID_STATE_TRANSITION
    const responseDelete2 = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation RemoveSubscription($id: ID!, $action: SoftDeleteAction!) {
            removeSubscription(id: $id, action: $action) {
              id
            }
          }
        `,
        variables: { id: subId, action: 'DELETE' }
      })
    });
    const deleteBody2 = await responseDelete2.json();
    assert.equal(deleteBody2.errors[0].extensions?.code, 'INVALID_STATE_TRANSITION');

    // RESTORE brings it back
    const responseRestore = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation RemoveSubscription($id: ID!, $action: SoftDeleteAction!) {
            removeSubscription(id: $id, action: $action) {
              id
            }
          }
        `,
        variables: { id: subId, action: 'RESTORE' }
      })
    });
    const restoreBody = await responseRestore.json();
    assert.ok(!restoreBody.errors);

    // mySubscriptions should have 1 item again
    const checkRestored = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ mySubscriptions { id } }` })
    });
    const restoredBody = await checkRestored.json();
    assert.equal(restoredBody.data.mySubscriptions.length, 1);
  });

  await t.test('9b. the subscription cap (Story 10.3): subscribeToAccount and RESTORE are refused with SUBSCRIPTION_CAP_REACHED and the three numbers', async () => {
    // A dedicated plain user: the seeded users the other tests use are in no fixed order and one of them is a moderator,
    // who is exempt from the cap.
    const capSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const [capUser] = await db.insert(users).values({ email: `cap9b-${capSuffix}@example.test` }).returning();
    // Only moderators pass the resolver's role check, and a moderator row is exempt from the cap. A moderator context over
    // a plain user row is the one way to keep the cap's GraphQL error mapping covered: the cap itself reads the row.
    mockUser = { userId: capUser.id, role: 'moderator' };
    const capProfileIds: string[] = [];
    const makeProfile = async (n: number) => {
      const [profile] = await db.insert(socialMediaAccountProfiles).values({
        accountId: `cap9b-${capSuffix}-${n}`,
        platform: 'instagram',
        username: `cap9b-${capSuffix}-${n}`,
        displayName: 'Cap 9b',
        accountType: 'PERSONAL',
        accountTypeStatus: 'CONFIRMED',
      }).returning();
      capProfileIds.push(profile.id);
      return profile;
    };
    const gql = async (query: string, variables: Record<string, unknown>) => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      });
      return response.json();
    };
    try {
      const inserted = [];
      for (let i = 0; i < 5; i += 1) {
        const profile = await makeProfile(i);
        const [sub] = await db.insert(subscriptions).values({ userId: capUser.id, accountId: profile.id }).returning();
        inserted.push(sub);
      }
      const sixth = await makeProfile(5);

      const subscribe = await gql(
        `mutation S($input: SubscribeToAccountInput!) { subscribeToAccount(input: $input) { alreadySubscribed } }`,
        { input: { platform: 'instagram', accountId: sixth.accountId, username: sixth.username, displayName: 'Cap 9b' } }
      );
      assert.equal(subscribe.errors[0].extensions.code, 'SUBSCRIPTION_CAP_REACHED');
      assert.equal(subscribe.errors[0].extensions.activeCount, 5);
      assert.equal(subscribe.errors[0].extensions.reservedCount, 0);
      assert.equal(subscribe.errors[0].extensions.cap, 5);

      // soft-delete one, then a sixth fits again; restoring the deleted one would then exceed the cap
      const remove = `mutation R($id: ID!, $action: SoftDeleteAction!) { removeSubscription(id: $id, action: $action) { id } }`;
      assert.ok(!(await gql(remove, { id: inserted[0].id, action: 'DELETE' })).errors);
      const subscribed = await gql(
        `mutation S($input: SubscribeToAccountInput!) { subscribeToAccount(input: $input) { alreadySubscribed } }`,
        { input: { platform: 'instagram', accountId: sixth.accountId, username: sixth.username, displayName: 'Cap 9b' } }
      );
      assert.ok(!subscribed.errors, JSON.stringify(subscribed.errors));
      const restore = await gql(remove, { id: inserted[0].id, action: 'RESTORE' });
      assert.equal(restore.errors[0].extensions.code, 'SUBSCRIPTION_CAP_REACHED');
      assert.equal(restore.errors[0].extensions.activeCount, 5);
      const [still] = await db.select().from(subscriptions).where(eq(subscriptions.id, inserted[0].id));
      assert.notEqual(still.deletedAt, null, 'a refused restore leaves the subscription deleted');
    } finally {
      await db.delete(subscriptions).where(eq(subscriptions.userId, capUser.id));
      if (capProfileIds.length > 0) {
        await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, capProfileIds));
      }
      await db.delete(users).where(eq(users.id, capUser.id));
    }
  });

  await t.test('10. removeSubscription on another user\'s subscription throws NOT_FOUND', async () => {
    // Authenticated as anotherUser
    mockUser = { userId: anotherUser.id, role: anotherUser.role };

    // Get testUser's subscription ID
    mockUser = { userId: testUser.id, role: testUser.role };
    const getList = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ mySubscriptions { id } }` })
    });
    const listBody = await getList.json();
    const subId = listBody.data.mySubscriptions[0].id;

    // Try to remove it as anotherUser
    mockUser = { userId: anotherUser.id, role: anotherUser.role };
    const responseDelete = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation RemoveSubscription($id: ID!, $action: SoftDeleteAction!) {
            removeSubscription(id: $id, action: $action) {
              id
            }
          }
        `,
        variables: { id: subId, action: 'DELETE' }
      })
    });
    const deleteBody = await responseDelete.json();
    assert.equal(deleteBody.errors[0].extensions?.code, 'NOT_FOUND');
  });

  await t.test('11. unauthenticated query/mutation throws unauthenticated error', async () => {
    mockUser = null;

    const responseQuery = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ mySubscriptions { id } }` })
    });
    const queryBody = await responseQuery.json();
    assert.equal(queryBody.errors[0].message, 'You must be logged in to perform this action.');

    const responseMutation = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation RemoveSubscription($id: ID!, $action: SoftDeleteAction!) {
            removeSubscription(id: $id, action: $action) {
              id
            }
          }
        `,
        variables: { id: 'some-id', action: 'DELETE' }
      })
    });
    const mutationBody = await responseMutation.json();
    assert.equal(mutationBody.errors[0].message, 'You must be logged in to perform this action.');
  });

  await t.test('12. isFromSubscribedAccount query filters events based on subscriptions', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    // Clean up in case of previous failed test run (respect FK order)
    const existingProfiles = await db.select({ id: socialMediaAccountProfiles.id })
      .from(socialMediaAccountProfiles)
      .where(eq(socialMediaAccountProfiles.accountId, 'test_sub_account_1'));
    if (existingProfiles.length > 0) {
      const profileId = existingProfiles[0].id;
      const existingPosts = await db.select({ id: posts.id })
        .from(posts)
        .where(eq(posts.accountId, profileId));
      if (existingPosts.length > 0) {
        const postIds = existingPosts.map(p => p.id);
        for (const pid of postIds) {
          await db.delete(eventPosts).where(eq(eventPosts.postId, pid));
          await db.delete(events).where(eq(events.postId, pid));
          await db.delete(postAccountAssociations).where(eq(postAccountAssociations.postId, pid));
        }
      }
      await db.delete(posts).where(eq(posts.accountId, profileId));
      await db.delete(subscriptions).where(eq(subscriptions.accountId, profileId));
      await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profileId));
    }

    const [profile] = await db.insert(socialMediaAccountProfiles).values({
      platform: 'instagram',
      accountId: 'test_sub_account_1',
      username: 'test_sub_account_1',
      displayName: 'Test Account 1'
    }).returning();

    const [sub] = await db.insert(subscriptions).values({
      userId: testUser.id,
      accountId: profile.id,
    }).returning();

    const [post] = await db.insert(posts).values({
      accountId: profile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/test_post_1',
      content: 'Test Event 1 Content',
      publishedAt: new Date(),
    }).returning();

    const [event] = await db.insert(events).values({
      postId: post.id,
      extractionOrdinal: 0,
      eventName: 'Subscribed Event 1',
      slug: 'subscribed-event-1',
      description: 'Test Event from Subscribed Account',
      location: 'Test Location 1',
      types: ['FESTIVAL'],
      categories: ['MUSIC'],
    }).returning();

    // Story 3.6v (AD-31 Rule 4) -- isFromSubscribedAccount/socialMediaAccountProfileId now
    // match via event_posts (so a promoted event stays matched against every account that
    // posted about it), not a bare events.postId/posts.accountId join. This fixture writes
    // events.postId directly (bypassing insertEventWithPrimaryPost), so the matching
    // event_posts row must be inserted explicitly to keep the AD-30 Rule 2 invariant intact.
    await db.insert(eventPosts).values({ eventId: event.id, postId: post.id, extractionOrdinal: 0 });

    // Story 3.18 (AD-31 Rule 4) -- the legacy posts.accountId matching leg is removed, so this
    // fixture must write a real post_account_associations row for the match to work.
    const [association] = await db.insert(postAccountAssociations).values({
      postId: post.id,
      accountId: profile.id,
      role: 'PUBLISHER',
    }).returning();

    const [schedule] = await db.insert(schedules).values({
      eventId: event.id,
      eventStartDate: new Date().toISOString().slice(0, 10),
      eventEndDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      isMainSchedule: true,
      performers: ['Test Performer'],
    }).returning();

    const responseQuery = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetSubscribedEvents($query: EventQueryConditionInput) {
            events(query: $query) {
              items {
                id
                eventName
              }
              totalCount
            }
          }
        `,
        variables: {
          query: {
            field: 'isFromSubscribedAccount',
            operator: 'eq',
            value: true
          }
        }
      })
    });

    const bodyQuery = await responseQuery.json();
    assert.ok(!bodyQuery.errors, JSON.stringify(bodyQuery.errors));
    assert.strictEqual(bodyQuery.data.events.items.length, 1);
    assert.strictEqual(bodyQuery.data.events.items[0].id, event.id);

    mockUser = null;
    const responseUnauth = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetSubscribedEvents($query: EventQueryConditionInput) {
            events(query: $query) {
              items {
                id
              }
              totalCount
            }
          }
        `,
        variables: {
          query: {
            field: 'isFromSubscribedAccount',
            operator: 'eq',
            value: true
          }
        }
      })
    });

    const bodyUnauth = await responseUnauth.json();
    assert.ok(!bodyUnauth.errors, JSON.stringify(bodyUnauth.errors));
    assert.strictEqual(bodyUnauth.data.events.items.length, 0);

    await db.delete(schedules).where(eq(schedules.id, schedule.id));
    await db.delete(eventPosts).where(eq(eventPosts.eventId, event.id));
    await db.delete(events).where(eq(events.id, event.id));
    await db.delete(postAccountAssociations).where(eq(postAccountAssociations.id, association.id));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(subscriptions).where(eq(subscriptions.id, sub.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  await t.test('13. socialMediaAccountProfileId query filters events based on profile id', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    // Clean up test_sub_account_2 in case of previous failed test run
    const existingProfiles = await db.select({ id: socialMediaAccountProfiles.id })
      .from(socialMediaAccountProfiles)
      .where(eq(socialMediaAccountProfiles.accountId, 'test_sub_account_2'));
    if (existingProfiles.length > 0) {
      const profileId = existingProfiles[0].id;
      const existingPosts = await db.select({ id: posts.id })
        .from(posts)
        .where(eq(posts.accountId, profileId));
      if (existingPosts.length > 0) {
        const postIds = existingPosts.map(p => p.id);
        for (const pid of postIds) {
          await db.delete(eventPosts).where(eq(eventPosts.postId, pid));
          await db.delete(events).where(eq(events.postId, pid));
          await db.delete(postAccountAssociations).where(eq(postAccountAssociations.postId, pid));
        }
      }
      await db.delete(posts).where(eq(posts.accountId, profileId));
      await db.delete(subscriptions).where(eq(subscriptions.accountId, profileId));
      await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profileId));
    }

    const [profile] = await db.insert(socialMediaAccountProfiles).values({
      platform: 'instagram',
      accountId: 'test_sub_account_2',
      username: 'test_sub_account_2',
      displayName: 'Test Account 2'
    }).returning();

    const [sub] = await db.insert(subscriptions).values({
      userId: testUser.id,
      accountId: profile.id,
    }).returning();

    const [post] = await db.insert(posts).values({
      accountId: profile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/test_post_2',
      content: 'Test Event 2 Content',
      publishedAt: new Date(),
    }).returning();

    const [event] = await db.insert(events).values({
      postId: post.id,
      extractionOrdinal: 0,
      eventName: 'Subscribed Event 2',
      slug: 'subscribed-event-2',
      description: 'Test Event from Subscribed Account 2',
      location: 'Test Location 2',
      types: ['FESTIVAL'],
      categories: ['MUSIC'],
    }).returning();

    // Story 3.6v (AD-31 Rule 4) -- see the matching comment on test 12 above.
    await db.insert(eventPosts).values({ eventId: event.id, postId: post.id, extractionOrdinal: 0 });

    // Story 3.18 (AD-31 Rule 4) -- see the matching comment on test 12 above: the legacy
    // posts.accountId matching leg is removed, so this fixture must write a real
    // post_account_associations row for the match to work.
    const [association] = await db.insert(postAccountAssociations).values({
      postId: post.id,
      accountId: profile.id,
      role: 'PUBLISHER',
    }).returning();

    const [schedule] = await db.insert(schedules).values({
      eventId: event.id,
      eventStartDate: new Date().toISOString().slice(0, 10),
      eventEndDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      isMainSchedule: true,
      performers: ['Test Performer 2'],
    }).returning();

    // Query using operator 'eq'
    const responseQueryEq = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetEventsByProfile($query: EventQueryConditionInput) {
            events(query: $query) {
              items {
                id
                eventName
              }
              totalCount
            }
          }
        `,
        variables: {
          query: {
            field: 'socialMediaAccountProfileId',
            operator: 'eq',
            value: profile.id
          }
        }
      })
    });

    const bodyQueryEq = await responseQueryEq.json();
    assert.ok(!bodyQueryEq.errors, JSON.stringify(bodyQueryEq.errors));
    assert.strictEqual(bodyQueryEq.data.events.items.length, 1);
    assert.strictEqual(bodyQueryEq.data.events.items[0].id, event.id);

    // Query using operator 'in'
    const responseQueryIn = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetEventsByProfiles($query: EventQueryConditionInput) {
            events(query: $query) {
              items {
                id
                eventName
              }
              totalCount
            }
          }
        `,
        variables: {
          query: {
            field: 'socialMediaAccountProfileId',
            operator: 'in',
            value: [profile.id]
          }
        }
      })
    });

    const bodyQueryIn = await responseQueryIn.json();
    assert.ok(!bodyQueryIn.errors, JSON.stringify(bodyQueryIn.errors));
    assert.strictEqual(bodyQueryIn.data.events.items.length, 1);
    assert.strictEqual(bodyQueryIn.data.events.items[0].id, event.id);

    await db.delete(schedules).where(eq(schedules.id, schedule.id));
    await db.delete(eventPosts).where(eq(eventPosts.eventId, event.id));
    await db.delete(events).where(eq(events.id, event.id));
    await db.delete(postAccountAssociations).where(eq(postAccountAssociations.id, association.id));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(subscriptions).where(eq(subscriptions.id, sub.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  await t.test('14. mySubscriptions pendingExtractionCount', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };

    // Create a new social media profile
    const [profile] = await db.insert(socialMediaAccountProfiles).values({
      platform: 'instagram',
      accountId: 'test_queue_status_acc',
      username: 'test_queue_status_acc',
      displayName: 'Test Queue Status Acc'
    }).returning();

    // Create active subscription
    const [sub] = await db.insert(subscriptions).values({
      userId: testUser.id,
      accountId: profile.id,
    }).returning();

    // Create 3 posts under this profile (2 unextracted, 1 extracted)
    const [post1] = await db.insert(posts).values({
      accountId: profile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/q_test_post_1',
      content: 'Post 1 Content',
      isExtracted: false,
      publishedAt: new Date(),
    }).returning();

    const [post2] = await db.insert(posts).values({
      accountId: profile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/q_test_post_2',
      content: 'Post 2 Content',
      isExtracted: false,
      publishedAt: new Date(),
    }).returning();

    const [post3] = await db.insert(posts).values({
      accountId: profile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/q_test_post_3',
      content: 'Post 3 Content',
      isExtracted: true,
      publishedAt: new Date(),
    }).returning();

    // Query pendingExtractionCount
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            mySubscriptions {
              id
              pendingExtractionCount
              account {
                displayName
              }
            }
          }
        `
      })
    });

    const body = await response.json();
    assert.ok(!body.errors, JSON.stringify(body.errors));
    
    // Find our specific subscription
    const foundSub = body.data.mySubscriptions.find((s: any) => s.id === sub.id);
    assert.ok(foundSub, 'Should find subscription we just created');
    assert.strictEqual(foundSub.pendingExtractionCount, 2, 'Pending extraction count should be 2');

    // Clean up
    await db.delete(posts).where(eq(posts.accountId, profile.id));
    await db.delete(subscriptions).where(eq(subscriptions.id, sub.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  await t.test('15. Subscription activity state: never scraped, in progress, stale, inactive, active (PRD 3.10, Story 5.4a)', async () => {
    mockUser = { userId: testUser.id, role: testUser.role };
    const day = 24 * 60 * 60 * 1000;
    const stamp = `${Date.now()}-${Math.random()}`;

    const [profile] = await db.insert(socialMediaAccountProfiles).values({
      platform: 'instagram',
      accountId: `activity-${stamp}`,
      username: `activity-${stamp}`,
      displayName: 'Activity Account',
    }).returning();
    const [otherProfile] = await db.insert(socialMediaAccountProfiles).values({
      platform: 'instagram',
      accountId: `activity-other-${stamp}`,
      username: `activity-other-${stamp}`,
      displayName: 'Activity Other Account',
    }).returning();
    const [sub] = await db.insert(subscriptions).values({ userId: testUser.id, accountId: profile.id }).returning();

    const read = async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `query { mySubscriptions { id isInactive activityState latestPostAt } }`
        })
      });
      const body: any = await response.json();
      assert.ok(!body.errors, JSON.stringify(body.errors));
      return body.data.mySubscriptions.find((s: any) => s.id === sub.id);
    };
    const setProfile = (values: Partial<typeof socialMediaAccountProfiles.$inferInsert>) =>
      db.update(socialMediaAccountProfiles).set(values).where(eq(socialMediaAccountProfiles.id, profile.id));

    try {
      // Never scraped: no posts is "not looked at yet", never "inactive" (Story 5.4a AC1).
      let state = await read();
      assert.strictEqual(state.activityState, 'NEVER_SCRAPED');
      assert.strictEqual(state.isInactive, false);
      assert.strictEqual(state.latestPostAt, null);

      // Scrape in flight wins (AC2), including right after a first trigger.
      await setProfile({ scrapeTriggeredAt: new Date(Date.now() - 60 * 1000), lastScrapedAt: null });
      assert.strictEqual((await read()).activityState, 'SCRAPE_IN_PROGRESS');
      assert.strictEqual((await read()).isInactive, false);

      // Scraped just now, no posts at all: genuinely inactive (AC3).
      await setProfile({ scrapeTriggeredAt: null, lastScrapedAt: new Date() });
      state = await read();
      assert.strictEqual(state.activityState, 'INACTIVE');
      assert.strictEqual(state.isInactive, true);

      // Last successful scrape is stale: do not claim inactivity from old information.
      await setProfile({ lastScrapedAt: new Date(Date.now() - 5 * day) });
      state = await read();
      assert.strictEqual(state.activityState, 'SCRAPE_STALE');
      assert.strictEqual(state.isInactive, false);

      // Recently scraped again, and the newest post is old: inactive; the date is reported.
      await setProfile({ lastScrapedAt: new Date() });
      const oldDate = new Date(Date.now() - 40 * day);
      const [oldPost] = await db.insert(posts).values({
        accountId: profile.id, platform: 'instagram', content: 'old', postUrl: `https://instagram.com/p/act-old-${stamp}`, publishedAt: oldDate,
      }).returning();
      state = await read();
      assert.strictEqual(state.activityState, 'INACTIVE');
      assert.strictEqual(state.latestPostAt, oldDate.toISOString());

      // A recent post that the account only co-authored (stored under another profile) keeps it active.
      const recentDate = new Date(Date.now() - 2 * day);
      const [coPost] = await db.insert(posts).values({
        accountId: otherProfile.id, platform: 'instagram', content: 'co', postUrl: `https://instagram.com/p/act-co-${stamp}`, publishedAt: recentDate,
      }).returning();
      await db.insert(postAccountAssociations).values({ postId: coPost.id, accountId: profile.id, role: 'COAUTHOR' });
      state = await read();
      assert.strictEqual(state.activityState, 'ACTIVE');
      assert.strictEqual(state.isInactive, false);
      assert.strictEqual(state.latestPostAt, recentDate.toISOString());

      await db.delete(postAccountAssociations).where(eq(postAccountAssociations.postId, coPost.id));
      await db.delete(posts).where(inArray(posts.id, [oldPost.id, coPost.id]));
    } finally {
      await db.delete(subscriptions).where(eq(subscriptions.id, sub.id));
      await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [profile.id, otherProfile.id]));
    }
  });

  await t.test('triggerAccountScrape mutation tests', async (t) => {
    let testProfile: any;
    let testSubscription: any;

    await t.test('setup - create profile and subscription for trigger tests', async () => {
      const [profile] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'trigger_test_account',
        platform: 'instagram',
        username: 'trigger_test_user',
        displayName: 'Trigger Test Account',
        profileImageUrl: null,
        description: null,
        scrapeTriggeredAt: null,
        lastScrapedAt: null,
      }).returning();
      testProfile = profile;

      const [sub] = await db.insert(subscriptions).values({
        userId: testUser.id,
        accountId: profile.id,
        isNewlyAdded: true,
      }).returning();
      testSubscription = sub;
    });

    await t.test('triggerAccountScrape - non-subscriber caller is rejected', async () => {
      // A moderator, so the refusal below is the subscription check, not the role check.
      mockUser = { userId: anotherUser.id, role: 'moderator' };

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation TriggerAccountScrape($accountId: ID!) {
              triggerAccountScrape(accountId: $accountId) {
                triggered
                isInitialScrape
              }
            }
          `,
          variables: {
            accountId: testProfile.id
          }
        })
      });

      const body = await response.json();
      assert.ok(body.errors, 'Should reject non-subscriber');
      assert.equal(body.errors[0].extensions?.code, 'NOT_FOUND');
    });

    await t.test('triggerAccountScrape - zero posts returns isInitialScrape: true', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };

      // Ensure no posts exist for this account
      await db.delete(posts).where(eq(posts.accountId, testProfile.id));

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation TriggerAccountScrape($accountId: ID!) {
              triggerAccountScrape(accountId: $accountId) {
                triggered
                isInitialScrape
              }
            }
          `,
          variables: {
            accountId: testProfile.id
          }
        })
      });

      const body = await response.json();
      assert.ok(!body.errors, 'Should not have errors: ' + JSON.stringify(body.errors));
      assert.equal(body.data.triggerAccountScrape.triggered, true);
      assert.equal(body.data.triggerAccountScrape.isInitialScrape, true);

      // Verify scrapeTriggeredAt was stamped
      const updated = await db.select()
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, testProfile.id))
        .limit(1);
      assert.ok((updated[0] as any).scrapeTriggeredAt, 'scrapeTriggeredAt should be set');
    });

    await t.test('triggerAccountScrape - has-posts account returns isInitialScrape: false', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };

      // Clear in-progress state left by the previous trigger (no real queue completes it locally)
      await db.update(socialMediaAccountProfiles)
        .set({ scrapeTriggeredAt: null })
        .where(eq(socialMediaAccountProfiles.id, testProfile.id));

      // A profile whose own timeline was scraped (history seeded) with a post is incremental; stored posts alone
      // do not make it so (a co-author-only profile holds posts too), which the next test covers.
      await db.update(socialMediaAccountProfiles)
        .set({ historySeededAt: new Date() })
        .where(eq(socialMediaAccountProfiles.id, testProfile.id));

      // Insert a post so it's not zero-posts
      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/existing_post',
        content: 'Existing Post',
        isExtracted: false,
        publishedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      }).returning();

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation TriggerAccountScrape($accountId: ID!) {
              triggerAccountScrape(accountId: $accountId) {
                triggered
                isInitialScrape
              }
            }
          `,
          variables: {
            accountId: testProfile.id
          }
        })
      });

      const body = await response.json();
      assert.ok(!body.errors, 'Should not have errors: ' + JSON.stringify(body.errors));
      assert.equal(body.data.triggerAccountScrape.triggered, true);
      assert.equal(body.data.triggerAccountScrape.isInitialScrape, false);

      // Clean up
      await db.delete(posts).where(eq(posts.accountId, testProfile.id));
    });

    await t.test('triggerAccountScrape - an unseeded account is initial even when it holds a post (co-author only)', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };

      await db.update(socialMediaAccountProfiles)
        .set({ scrapeTriggeredAt: null, historySeededAt: null })
        .where(eq(socialMediaAccountProfiles.id, testProfile.id));
      await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/coauthored_post',
        content: 'Co-authored Post',
        isExtracted: false,
        publishedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `mutation TriggerAccountScrape($accountId: ID!) { triggerAccountScrape(accountId: $accountId) { triggered isInitialScrape } }`,
          variables: { accountId: testProfile.id }
        })
      });

      const body = await response.json();
      assert.ok(!body.errors, 'Should not have errors: ' + JSON.stringify(body.errors));
      assert.equal(body.data.triggerAccountScrape.isInitialScrape, true);

      await db.delete(posts).where(eq(posts.accountId, testProfile.id));
    });

    await t.test('triggerAccountScrape - isScrapeInProgress resolver returns true after trigger', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };

      // Trigger a scrape
      await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation TriggerAccountScrape($accountId: ID!) {
              triggerAccountScrape(accountId: $accountId) {
                triggered
              }
            }
          `,
          variables: {
            accountId: testProfile.id
          }
        })
      });

      // Query isScrapeInProgress
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              mySubscriptions {
                account {
                  id
                  isScrapeInProgress
                }
              }
            }
          `
        })
      });

      const body = await response.json();
      assert.ok(!body.errors, 'Should not have errors: ' + JSON.stringify(body.errors));
      const foundSub = body.data.mySubscriptions.find((s: any) => s.account.id === testProfile.id);
      assert.ok(foundSub, 'Should find subscription');
      assert.equal(foundSub.account.isScrapeInProgress, true, 'isScrapeInProgress should be true');
    });

    await t.test('triggerAccountScrape - fails with FORBIDDEN if account is classified but not confirmed event/venue', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };

      // Temporarily mark the account as PERSONAL & CONFIRMED (gated/forbidden)
      await db.update(socialMediaAccountProfiles)
        .set({
          accountType: 'PERSONAL',
          accountTypeStatus: 'CONFIRMED',
          scrapeTriggeredAt: null,
        })
        .where(eq(socialMediaAccountProfiles.id, testProfile.id));

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation TriggerAccountScrape($accountId: ID!) {
              triggerAccountScrape(accountId: $accountId) {
                triggered
              }
            }
          `,
          variables: {
            accountId: testProfile.id
          }
        })
      });

      const body = await response.json();
      assert.ok(body.errors, 'Should reject gated account type');
      assert.equal(body.errors[0].extensions?.code, 'FORBIDDEN');

      // Restore to legacy/NULL status so other cleanups work
      await db.update(socialMediaAccountProfiles)
        .set({
          accountType: null,
          accountTypeStatus: null,
        })
        .where(eq(socialMediaAccountProfiles.id, testProfile.id));
    });

    await t.test('triggerAccountScrape - a CONFIRMED CURATOR_GUIDE account is allowed (Story 3.4o)', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };

      await db.update(socialMediaAccountProfiles)
        .set({
          accountType: 'CURATOR_GUIDE',
          accountTypeStatus: 'CONFIRMED',
          scrapeTriggeredAt: null,
        })
        .where(eq(socialMediaAccountProfiles.id, testProfile.id));

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation TriggerAccountScrape($accountId: ID!) {
              triggerAccountScrape(accountId: $accountId) {
                triggered
              }
            }
          `,
          variables: {
            accountId: testProfile.id
          }
        })
      });

      const body = await response.json();
      assert.ok(!body.errors, 'Should not have errors: ' + JSON.stringify(body.errors));
      assert.equal(body.data.triggerAccountScrape.triggered, true);

      // Restore to legacy/NULL status so other cleanups work
      await db.update(socialMediaAccountProfiles)
        .set({
          accountType: null,
          accountTypeStatus: null,
          scrapeTriggeredAt: null,
        })
        .where(eq(socialMediaAccountProfiles.id, testProfile.id));
    });

    await t.test('cleanup - delete trigger test data', async () => {
      await db.delete(posts).where(eq(posts.accountId, testProfile.id));
      await db.delete(subscriptions).where(eq(subscriptions.id, testSubscription.id));
      await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));
    });
  });

  await t.test('cleanup - delete all created test data', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.userId, testUser.id));
    await db.delete(apiKeys).where(eq(apiKeys.userId, testUser.id));

    const jktProfileRows = await db.select({ id: socialMediaAccountProfiles.id })
      .from(socialMediaAccountProfiles)
      .where(eq(socialMediaAccountProfiles.accountId, 'jkt_festivals_31'));
    if (jktProfileRows.length > 0) {
      const ids = jktProfileRows.map(p => p.id);
      await db.delete(accountTypeClassificationReviews).where(inArray(accountTypeClassificationReviews.accountId, ids));
      await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, ids));
    }
  });
});
