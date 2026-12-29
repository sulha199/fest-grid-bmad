import test from 'node:test';
import * as assert from 'node:assert';
import { createSchema, createYoga } from 'graphql-yoga';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, like } from 'drizzle-orm';
import {
  users, posts, events, schedules, corrections, apiKeys, manualExtractionJobs, socialMediaAccountProfiles, vendorCallLocks, alertEmailRateLimits,
} from '@festgrid/database';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import '../lib/scraper/register-adapters.js';
import { setInvokeAiProcessor, invokeAiProcessor } from '../lib/aws/invoke-ai-processor.js';
import { claimPostUrlScrape } from '../lib/scraper/post-url-scrape-lease.js';
import { takeUserBudget } from '../lib/rate-limit/user-budget.js';
import { EXTRACT_FROM_URL_LIMIT, EXTRACT_FROM_URL_OPERATION, SUBMIT_CORRECTION_OPERATION } from '../lib/rate-limit/user-action-limits.js';
import { snapshotUserBudgetKeys, deleteUserBudgetRowsCreatedSince } from '../lib/test-support/user-budget-cleanup.js';

// Story 17.3 (D5, D7): the per-user caps on `extractEventDataFromUrl` (5 job starts a day) and `submitCorrection` (10 submissions a day),
// moderators exempt, through the real Yoga harness on the real test database. The AI Lambda invoke is stubbed (it is the job start).
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs.readdirSync(schemaDir).filter((f) => f.endsWith('.graphql')).map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\ntype Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: { userId: string; role: 'user' | 'moderator' } | null = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser, clientIp: { address: null, source: 'none' } }) as any });

async function gql(query: string, variables: Record<string, unknown>) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json() as Promise<any>;
}

const EXTRACT = `mutation E($url: String!) { extractEventDataFromUrl(url: $url) { jobId errorCode errorMessage } }`;
const CORRECT = `mutation C($eventId: ID!, $proposedData: ProposedEventCorrectionInput!) {
  submitCorrection(eventId: $eventId, proposedData: $proposedData, source: manual) { id status }
}`;

test('per-user caps on extractEventDataFromUrl and submitCorrection (Story 17.3)', async (t) => {
  const budgetBefore = await snapshotUserBudgetKeys();
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const originalInvoke = invokeAiProcessor;
  const originalFn = process.env.AI_PROCESSOR_FUNCTION_NAME;
  process.env.AI_PROCESSOR_FUNCTION_NAME = 'mock-ai-processor-fn';
  let invoked = 0;
  setInvokeAiProcessor(async () => { invoked += 1; });

  const userIds: string[] = [];
  const makeUser = async (label: string, role: 'user' | 'moderator' = 'user') => {
    const [user] = await db.insert(users).values({ email: `caps-173-${label}-${run}@example.com`, name: `Caps ${label}`, role }).returning();
    userIds.push(user.id);
    return { userId: user.id, role };
  };
  const profileId = randomUUID();
  await db.insert(socialMediaAccountProfiles).values({ id: profileId, platform: 'instagram', accountId: `caps-173-${run}`, username: `caps173${run}`, displayName: 'Caps' });
  const postUrl = `https://www.instagram.com/p/caps173${run}/`;
  const [storedPost] = await db.insert(posts).values({ accountId: profileId, platform: 'instagram', content: 'A stored post.', postUrl, publishedAt: new Date() }).returning();
  const clearedUrl = `https://www.instagram.com/p/caps173c${run}/`;
  const [clearedPost] = await db.insert(posts).values({ accountId: profileId, platform: 'instagram', content: null, postUrl: clearedUrl, publishedAt: new Date() }).returning();
  const [event] = await db.insert(events).values({ eventName: `Caps 17.3 ${run}`, location: 'Nowhere' }).returning();
  await db.insert(schedules).values({ eventId: event.id, eventStartDate: '2036-03-12', isMainSchedule: true });
  const keyIds: string[] = [];
  const lockKeysTouched: string[] = [];

  t.after(async () => {
    mockUser = null;
    setInvokeAiProcessor(originalInvoke);
    if (originalFn === undefined) delete process.env.AI_PROCESSOR_FUNCTION_NAME;
    else process.env.AI_PROCESSOR_FUNCTION_NAME = originalFn;
    await deleteUserBudgetRowsCreatedSince(budgetBefore);
    await db.delete(manualExtractionJobs).where(inArray(manualExtractionJobs.requestedByUserId, userIds));
    await db.delete(corrections).where(eq(corrections.eventId, event.id));
    if (lockKeysTouched.length > 0) await db.delete(vendorCallLocks).where(inArray(vendorCallLocks.lockKey, lockKeysTouched));
    if (keyIds.length > 0) await db.delete(apiKeys).where(inArray(apiKeys.id, keyIds));
    await db.delete(events).where(eq(events.id, event.id));
    await db.delete(posts).where(inArray(posts.id, [storedPost.id, clearedPost.id]));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profileId));
    await db.delete(users).where(inArray(users.id, userIds));
  });

  const budgetRowsOf = async (operation: string, userId: string) =>
    db.select().from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, `user-limit:${operation}:${userId}`));
  const jobsOf = async (userId: string) => db.select().from(manualExtractionJobs).where(eq(manualExtractionJobs.requestedByUserId, userId));

  await t.test('extract: five job starts, the sixth is RATE_LIMITED and starts nothing; a second user and a moderator are unaffected', async () => {
    const a = await makeUser('ex-a');
    const b = await makeUser('ex-b');
    const mod = await makeUser('ex-mod', 'moderator');
    mockUser = a;
    invoked = 0;
    for (let i = 0; i < 5; i += 1) {
      const result = await gql(EXTRACT, { url: postUrl });
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.ok(result.data.extractEventDataFromUrl.jobId, `call ${i + 1} starts a job`);
    }
    const sixth = await gql(EXTRACT, { url: postUrl });
    assert.strictEqual(sixth.data.extractEventDataFromUrl.errorCode, 'RATE_LIMITED');
    assert.match(sixth.data.extractEventDataFromUrl.errorMessage, /daily limit/);
    assert.strictEqual(invoked, 5, 'nothing was started by the sixth call');
    assert.strictEqual((await jobsOf(a.userId)).length, 5, 'no sixth job row');

    mockUser = b;
    assert.ok((await gql(EXTRACT, { url: postUrl })).data.extractEventDataFromUrl.jobId, 'another user has its own budget');
    mockUser = mod;
    for (let i = 0; i < 6; i += 1) assert.ok((await gql(EXTRACT, { url: postUrl })).data.extractEventDataFromUrl.jobId, `moderator call ${i + 1}`);
    assert.strictEqual((await budgetRowsOf(EXTRACT_FROM_URL_OPERATION, mod.userId)).length, 0, 'a moderator takes no slot');
  });

  await t.test('extract: refusals before the slot spend nothing; over the cap a new post claims no lease and runs no scrape', async () => {
    const c = await makeUser('ex-c');
    mockUser = c;
    assert.strictEqual((await gql(EXTRACT, { url: clearedUrl })).data.extractEventDataFromUrl.errorCode, 'EXTRACTION_FAILED', 'cleared caption');
    assert.strictEqual((await gql(EXTRACT, { url: 'https://example.com/not-a-post' })).data.extractEventDataFromUrl.errorCode, 'UNSUPPORTED_PLATFORM');
    const newUrl = `https://www.instagram.com/p/caps173n${run}/`;
    assert.strictEqual((await gql(EXTRACT, { url: newUrl })).data.extractEventDataFromUrl.errorCode, 'NO_API_KEY');
    assert.strictEqual((await budgetRowsOf(EXTRACT_FROM_URL_OPERATION, c.userId)).length, 0, 'no refusal before the slot spent one');

    // A user with a key and a spent budget: the new-post path refuses before the lease.
    const [key] = await db.insert(apiKeys).values({ userId: c.userId, provider: 'gemini', keyEncrypted: 'mock-encrypted-key', keyLast4: '1234', isValid: true, invalidAttempts: 0 }).returning();
    keyIds.push(key.id);
    for (let i = 0; i < EXTRACT_FROM_URL_LIMIT.maxRequests; i += 1) {
      assert.ok((await takeUserBudget({ operation: EXTRACT_FROM_URL_OPERATION, userId: c.userId, limits: EXTRACT_FROM_URL_LIMIT })).allowed);
    }
    assert.strictEqual((await gql(EXTRACT, { url: newUrl })).data.extractEventDataFromUrl.errorCode, 'RATE_LIMITED');
    const lease = await claimPostUrlScrape(newUrl);
    assert.ok(lease, 'the refused call claimed no lease');
    await lease!.release();
    lockKeysTouched.push(`gemini:key:${key.id}`);
  });

  await t.test('extract: a limiter error propagates and starts nothing', async () => {
    mockUser = { userId: 'not-a-uuid', role: 'user' };
    invoked = 0;
    const result = await gql(EXTRACT, { url: postUrl });
    assert.ok(result.errors, 'an error, not a silent allow');
    assert.strictEqual(invoked, 0);
  });

  await t.test('corrections: ten submissions (rejected ones count) are answered, the eleventh is RATE_LIMITED and writes nothing', async () => {
    const a = await makeUser('co-a');
    const b = await makeUser('co-b');
    const mod = await makeUser('co-mod', 'moderator');
    // An empty event name is rejected by validation: a `rejected` row, no event change.
    const vars = { eventId: event.id, proposedData: { eventName: '', types: ['FESTIVAL'], categories: ['MUSIC'], location: 'Nowhere', schedules: [{ isMainSchedule: true, eventStartDate: '2036-03-12' }] } };
    const countFor = async (userId: string) => (await db.select().from(corrections).where(and(eq(corrections.eventId, event.id), eq(corrections.submittedByUserId, userId)))).length;
    mockUser = a;
    for (let i = 0; i < 10; i += 1) {
      const result = await gql(CORRECT, vars);
      assert.ok(!result.errors, `call ${i + 1}: ${JSON.stringify(result.errors)}`);
      assert.strictEqual(result.data.submitCorrection.status, 'rejected');
    }
    const eleventh = await gql(CORRECT, vars);
    assert.strictEqual(eleventh.errors?.[0]?.extensions?.code, 'RATE_LIMITED');
    assert.strictEqual(await countFor(a.userId), 10, 'the eleventh wrote no corrections row');

    mockUser = b;
    assert.ok(!(await gql(CORRECT, vars)).errors, 'another user has its own budget');
    mockUser = mod;
    for (let i = 0; i < 11; i += 1) assert.ok(!(await gql(CORRECT, vars)).errors, `moderator call ${i + 1}`);
    assert.strictEqual((await budgetRowsOf(SUBMIT_CORRECTION_OPERATION, mod.userId)).length, 0);
    assert.strictEqual((await budgetRowsOf(EXTRACT_FROM_URL_OPERATION, a.userId)).length, 0, 'the budgets of the two operations never share a row');
  });

  await t.test('corrections: a limiter error propagates and nothing is written', async () => {
    mockUser = { userId: 'not-a-uuid', role: 'user' };
    const before = (await db.select().from(corrections).where(eq(corrections.eventId, event.id))).length;
    const result = await gql(CORRECT, { eventId: event.id, proposedData: { eventName: 'x', types: ['FESTIVAL'], categories: ['MUSIC'], location: 'Nowhere', schedules: [{ isMainSchedule: true, eventStartDate: '2036-03-12' }] } });
    assert.ok(result.errors);
    assert.strictEqual((await db.select().from(corrections).where(eq(corrections.eventId, event.id))).length, before);
  });
});
