import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { eq } from 'drizzle-orm';
import { resolvers } from './resolvers.js';
import { db } from '../db/client.js';
import { corrections, events, registrationOptions, schedules, users } from '@festgrid/database';

// Story 12.1 (AC7) -- a correction that sets `links` removes the registration options made from a link that is no longer listed, and never
// adds one; a correction that omits `links` changes nothing. Own fixtures; real resolver through yoga.

import { snapshotUserBudgetKeys, deleteUserBudgetRowsCreatedSince } from '../lib/test-support/user-budget-cleanup.js';
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let mockUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: mockUser }) as any });

test('submitCorrection and registration options (Story 12.1)', async (t) => {
  const userBudgetBefore = await snapshotUserBudgetKeys(); // Story 17.3: submitCorrection spends a per-user slot
  const suffix = Date.now() + '-corr-ro';
  const [user] = await db.insert(users).values({ email: `corr-ro-${suffix}@example.com`, name: 'Corr RO' }).returning();
  const [event] = await db.insert(events).values({ eventName: 'Corr RO ' + suffix, location: 'Nowhere' }).returning();
  const [schedule] = await db.insert(schedules).values({ eventId: event.id, eventStartDate: '2026-08-11', isMainSchedule: true }).returning();
  mockUser = { userId: user.id, role: user.role };

  t.after(async () => {
    mockUser = null;
    await deleteUserBudgetRowsCreatedSince(userBudgetBefore);
    await db.delete(corrections).where(eq(corrections.eventId, event.id));
    await db.delete(events).where(eq(events.id, event.id)); // cascades schedules' and options' rows via their own FKs
    await db.delete(users).where(eq(users.id, user.id));
  });

  const optionUrls = async () =>
    (await db.select().from(registrationOptions).where(eq(registrationOptions.eventId, event.id))).map((r) => `${r.source}:${r.url}`).sort();

  async function submit(extra: Record<string, unknown>) {
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation S($eventId: ID!, $proposedData: ProposedEventCorrectionInput!, $source: CorrectionSource!) {
          submitCorrection(eventId: $eventId, proposedData: $proposedData, source: $source) { id status validationErrors { field message } }
        }`,
        variables: {
          eventId: event.id,
          source: 'manual',
          proposedData: {
            eventName: 'Corr RO ' + suffix,
            types: ['FESTIVAL'],
            categories: ['MUSIC'],
            location: 'Nowhere',
            schedules: [{ id: schedule.id, isMainSchedule: true, eventStartDate: '2026-08-11' }],
            ...extra,
          },
        },
      }),
    });
    const body = await response.json();
    assert.ok(!body.errors, JSON.stringify(body.errors));
    assert.strictEqual(body.data.submitCorrection.status, 'applied', JSON.stringify(body.data.submitCorrection.validationErrors));
  }

  await db.insert(registrationOptions).values([
    { eventId: event.id, type: 'LINK', url: 'https://forms.gle/stay', source: 'CAPTION' },
    { eventId: event.id, type: 'LINK', url: 'https://forms.gle/go', source: 'IMAGE', lowConfidence: true },
    { eventId: event.id, type: 'LINK', url: 'https://forms.gle/qr', source: 'QR' },
  ]);

  await t.test('a correction that omits links changes nothing', async () => {
    await submit({});
    assert.strictEqual((await optionUrls()).length, 3);
  });

  await t.test('links replaced: the unlisted option goes, the listed one stays, a new link adds nothing, a QR option survives', async () => {
    await submit({ links: [{ url: 'https://forms.gle/stay' }, { url: 'https://tiket.com/added-by-a-user', label: 'Tiket' }] });
    assert.deepStrictEqual(await optionUrls(), ['CAPTION:https://forms.gle/stay', 'QR:https://forms.gle/qr']);
    const [row] = await db.select({ links: events.links }).from(events).where(eq(events.id, event.id));
    assert.strictEqual(row.links?.length, 2, 'events.links keeps its three-state behaviour');
  });

  await t.test('links: [] removes every remaining LINK CAPTION/IMAGE option and still keeps QR', async () => {
    await submit({ links: [] });
    assert.deepStrictEqual(await optionUrls(), ['QR:https://forms.gle/qr']);
  });
});
