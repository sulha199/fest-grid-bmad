import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'fs';
import * as path from 'path';
import { createSchema, createYoga } from 'graphql-yoga';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as dbSchema from '@festgrid/database';
import { loadBackendEnv } from '../../env.js';
import { and, eq, inArray } from 'drizzle-orm';
import { eventMerges, eventSlugAliases, events, registrationOptions, schedules, users } from '@festgrid/database';
import type { PhoneRegistrationOptionDraft } from '@festgrid/domain/events';
import { toRegistrationOptionPublicId } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { resolvers } from '../../schema/resolvers.js';
import { resolveOutboundLink } from '../outbound-links/resolve-outbound-link.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { MAX_IDS_PER_STATEMENT, deleteExpiredRegistrationPhones } from './delete-expired-registration-phones.js';
import { mergeEvents, undoEventMerge } from './merge-events.js';
import {
  deleteRegistrationPhonesNotListed,
  deleteRegistrationPhonesOfEvent,
  insertRegistrationOptions,
  unionRegistrationOptions,
} from './registration-options.js';

// Story 12.8 (AC 2, 9, 10) -- real-database tests of the phone rows: write, union, merge and undo, takedown, cascade, the retention sweep with
// a fixed `now`, the public read and `/go/`. Every number is fictional (+62 8xx, belonging to no one); no number is logged or asserted in a message.
assertLocalDatabase();

const N1 = '+6281200000001';
const N2 = '+6281200000002';
const N3 = '+6281200000003';

const phone = (e164: string, over: Partial<PhoneRegistrationOptionDraft> = {}): PhoneRegistrationOptionDraft => ({
  type: 'PHONE',
  phoneE164: e164,
  url: null,
  label: 'Register',
  source: 'CAPTION',
  lowConfidence: false,
  ...over,
});

const schemaDir = path.resolve(process.cwd(), 'src/schema');
const typeDefs = fs
  .readdirSync(schemaDir)
  .filter((f) => f.endsWith('.graphql'))
  .map((f) => fs.readFileSync(path.join(schemaDir, f), 'utf8'))
  .join('\n');
const schema = createSchema({ typeDefs: `${typeDefs}\n type Query { health: Boolean }`, resolvers: resolvers as any });
let currentUser: any = null;
const yoga = createYoga({ schema, context: () => ({ user: currentUser, clientIp: { address: null, source: 'none' } }) as any });
async function gql(query: string, variables?: Record<string, unknown>) {
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}

test('registration phones on the database', async (t) => {
  const suffix = `${Date.now()}-rp`;
  const eventIds: string[] = [];
  const [moderator] = await db.insert(users).values({ email: `rp-mod-${suffix}@example.com`, name: 'RP Moderator', role: 'moderator' }).returning();

  async function makeEvent(name: string, spec?: { start: string; end: string | null }, over: Partial<typeof events.$inferInsert> = {}) {
    const [row] = await db.insert(events).values({ eventName: `${name} ${suffix}`, location: 'Nowhere', ...over }).returning();
    eventIds.push(row.id);
    if (spec) {
      await db.insert(schedules).values({ eventId: row.id, isMainSchedule: true, eventStartDate: spec.start, eventEndDate: spec.end });
    }
    return row;
  }
  const optionsOf = (eventId: string) => db.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId));

  t.after(async () => {
    await db.delete(eventMerges).where(inArray(eventMerges.winnerEventId, eventIds));
    await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, eventIds));
    await db.delete(events).where(inArray(events.id, eventIds)); // the FK cascade removes the options
    await db.delete(users).where(eq(users.id, moderator.id));
  });

  await t.test('insert writes E.164, type, closed label, no URL; drops a draft without a valid number; is idempotent; the unique index rejects a duplicate', async () => {
    const event = await makeEvent('Insert');
    const drafts = [phone(N1), phone(N1, { type: 'WHATSAPP', label: 'Contact' }), { ...phone(N2), phoneE164: 'not-a-number' }, { ...phone(N2), phoneE164: '' }];
    await insertRegistrationOptions(db, event.id, drafts);
    await insertRegistrationOptions(db, event.id, drafts);
    const rows = await optionsOf(event.id);
    assert.strictEqual(rows.length, 2, 'one row per type for the same number; number-less drafts ignored');
    assert.ok(rows.every((r) => r.phoneE164 === N1 && r.url === null && r.source === 'CAPTION' && r.lowConfidence === false));
    assert.deepStrictEqual(rows.map((r) => `${r.type}:${r.label}`).sort(), ['PHONE:Register', 'WHATSAPP:Contact']);
    await assert.rejects(db.insert(registrationOptions).values({ eventId: event.id, type: 'PHONE', phoneE164: N1, source: 'CAPTION' }));
  });

  await t.test('union adds a new number, never a second row for the same number, and is idempotent', async () => {
    const event = await makeEvent('Union');
    await insertRegistrationOptions(db, event.id, [phone(N1)]);
    const incoming = [phone(N1, { label: 'Contact' }), phone(N2), phone(N2)];
    await unionRegistrationOptions(db, event.id, incoming);
    await unionRegistrationOptions(db, event.id, incoming);
    const rows = await optionsOf(event.id);
    assert.deepStrictEqual(rows.map((r) => r.phoneE164).sort(), [N1, N2]);
    assert.strictEqual(rows.find((r) => r.phoneE164 === N1)?.label, 'Register', 'an existing row is left as it is');
  });

  await t.test('deleteRegistrationPhonesNotListed deletes unlisted CAPTION phones only; takedown helper deletes every phone and no link or QR', async () => {
    const event = await makeEvent('NotListed');
    await insertRegistrationOptions(db, event.id, [phone(N1), phone(N2), phone(N3, { type: 'WHATSAPP' })]);
    await db.insert(registrationOptions).values([
      { eventId: event.id, type: 'LINK', url: 'https://forms.example.test/x', source: 'CAPTION' },
      { eventId: event.id, type: 'LINK', url: 'https://forms.example.test/qr', source: 'QR' },
    ]);
    await deleteRegistrationPhonesNotListed(db, event.id, [{ type: 'PHONE', phoneE164: N1 }]);
    assert.deepStrictEqual((await optionsOf(event.id)).filter((r) => r.phoneE164 !== null).map((r) => r.phoneE164), [N1]);
    await deleteRegistrationPhonesNotListed(db, event.id, []);
    assert.strictEqual((await optionsOf(event.id)).filter((r) => r.phoneE164 !== null).length, 0);
    assert.strictEqual((await optionsOf(event.id)).length, 2, 'links and QR rows stay');

    await insertRegistrationOptions(db, event.id, [phone(N1)]);
    await deleteRegistrationPhonesOfEvent(db, event.id);
    assert.deepStrictEqual((await optionsOf(event.id)).map((r) => r.type).sort(), ['LINK', 'LINK']);
  });

  await t.test('merge: a loser phone the winner already has stays on the loser, another moves; the journal holds ids only; undo tolerates a swept row', async () => {
    const winner = await makeEvent('Merge Winner');
    const loser = await makeEvent('Merge Loser');
    await insertRegistrationOptions(db, winner.id, [phone(N1)]);
    await insertRegistrationOptions(db, loser.id, [phone(N1), phone(N2), phone(N3, { type: 'WHATSAPP' })]);
    const loserRows = await optionsOf(loser.id);
    const duplicate = loserRows.find((r) => r.phoneE164 === N1)!;
    const moving = loserRows.filter((r) => r.id !== duplicate.id);

    const { merge } = await mergeEvents(db, winner.id, loser.id, moderator.id, null);
    assert.deepStrictEqual([...merge.repointedRegistrationOptionIds].sort(), moving.map((r) => r.id).sort());
    assert.ok(!JSON.stringify(merge.repointedRegistrationOptionIds).includes('+62'), 'no number in the journal');
    assert.strictEqual((await optionsOf(winner.id)).length, 3);
    assert.deepStrictEqual((await optionsOf(loser.id)).map((r) => r.id), [duplicate.id]);

    await db.delete(registrationOptions).where(eq(registrationOptions.id, moving[0].id)); // the sweep already deleted it
    await undoEventMerge(db, merge.id, moderator.id);
    assert.deepStrictEqual((await optionsOf(loser.id)).map((r) => r.id).sort(), [duplicate.id, moving[1].id].sort());
  });

  await t.test('permanent delete cascades to a phone row', async () => {
    const event = await makeEvent('Cascade');
    await insertRegistrationOptions(db, event.id, [phone(N1)]);
    await db.delete(events).where(eq(events.id, event.id));
    assert.strictEqual((await optionsOf(event.id)).length, 0);
  });

  await t.test('takedown (restoreEvent DELETE) hard-deletes the phones in the same step; a restore does not bring them back; links stay', async () => {
    const event = await makeEvent('Takedown');
    await insertRegistrationOptions(db, event.id, [phone(N1), phone(N2, { type: 'WHATSAPP' })]);
    await db.insert(registrationOptions).values({ eventId: event.id, type: 'LINK', url: 'https://forms.example.test/t', source: 'CAPTION' });
    currentUser = { id: moderator.id, role: 'moderator', email: moderator.email };
    const mutation = `mutation M($id: ID!, $action: SoftDeleteAction!) { restoreEvent(id: $id, action: $action) { id } }`;
    const removed = await gql(mutation, { id: event.id, action: 'DELETE' });
    assert.ok(!removed.errors, JSON.stringify(removed.errors));
    assert.deepStrictEqual((await optionsOf(event.id)).map((r) => r.type), ['LINK']);
    const restored = await gql(mutation, { id: event.id, action: 'RESTORE' });
    assert.ok(!restored.errors, JSON.stringify(restored.errors));
    assert.deepStrictEqual((await optionsOf(event.id)).map((r) => r.type), ['LINK']);
    currentUser = null;
  });

  await t.test('sweep boundary matrix with a fixed now: only past-retention, no-schedule, soft-deleted-past and number-less phone rows go; a LINK never', async () => {
    // now = 2033-03-11T02:00Z; with no resolved zone the cutoff is 2033-03-10: an event that ended 03-10 is kept, one that ended 03-09 is not.
    const now = new Date('2033-03-11T02:00:00.000Z');
    const endsToday = await makeEvent('Sweep today', { start: '2033-03-10', end: '2033-03-10' });
    const endedTwoDaysAgo = await makeEvent('Sweep old', { start: '2033-03-09', end: '2033-03-09' });
    const future = await makeEvent('Sweep future', { start: '2033-06-01', end: '2033-06-02' });
    const noSchedule = await makeEvent('Sweep none');
    const softDeletedOld = await makeEvent('Sweep deleted', { start: '2033-03-01', end: '2033-03-01' }, { deletedAt: new Date('2033-03-02T00:00:00Z') });
    const linkOnly = await makeEvent('Sweep link', { start: '2033-03-01', end: '2033-03-01' });
    for (const event of [endsToday, endedTwoDaysAgo, future, noSchedule, softDeletedOld]) {
      await insertRegistrationOptions(db, event.id, [phone(N1), phone(N2, { type: 'WHATSAPP' })]);
    }
    await db.insert(registrationOptions).values({ eventId: linkOnly.id, type: 'LINK', url: 'https://forms.example.test/l', source: 'CAPTION' });
    await db.insert(registrationOptions).values({ eventId: future.id, type: 'PHONE', phoneE164: null, source: 'CAPTION' }); // a rollout leftover

    // Scoped to this test's events: the sweep must not touch phone rows other test files create in the shared database, and the count is exact.
    const scope = [endsToday, endedTwoDaysAgo, future, noSchedule, softDeletedOld, linkOnly].map((event) => event.id);
    const deleted = await deleteExpiredRegistrationPhones({ now, eventIds: scope });
    assert.strictEqual(deleted, 7, 'old (2) + no schedule (2) + soft-deleted past retention (2) + the number-less row (1)');
    assert.strictEqual((await optionsOf(endsToday.id)).length, 2);
    assert.strictEqual((await optionsOf(future.id)).length, 2, 'the number-less row is gone, the real ones stay');
    assert.ok((await optionsOf(future.id)).every((r) => r.phoneE164 !== null));
    for (const gone of [endedTwoDaysAgo, noSchedule, softDeletedOld]) {
      assert.strictEqual((await optionsOf(gone.id)).length, 0);
    }
    assert.strictEqual((await optionsOf(linkOnly.id)).length, 1, 'a LINK row is never swept');
    assert.strictEqual(await deleteExpiredRegistrationPhones({ now, eventIds: scope }), 0, 'idempotent');
  });

  await t.test('sweep: an empty eventIds list sweeps nothing and does not throw; a backlog above one batch drains in one run (review round 3)', async () => {
    const now = new Date('2033-03-11T02:00:00.000Z');
    assert.strictEqual(await deleteExpiredRegistrationPhones({ now, eventIds: [] }), 0);
    const backlog = await makeEvent('Sweep backlog', { start: '2033-03-01', end: '2033-03-01' });
    const rows = Array.from({ length: MAX_IDS_PER_STATEMENT + 1 }, (_, i) => ({
      eventId: backlog.id,
      type: 'PHONE' as const,
      phoneE164: `+62812${String(i).padStart(8, '0')}`,
      source: 'CAPTION' as const,
    }));
    await db.insert(registrationOptions).values(rows);
    assert.strictEqual(await deleteExpiredRegistrationPhones({ now, eventIds: [backlog.id] }), MAX_IDS_PER_STATEMENT + 1);
    assert.strictEqual((await optionsOf(backlog.id)).length, 0);
  });

  await t.test('sweep uses the schedule\'s own resolved time zone: "ended yesterday" is kept until the end of that zone\'s today; two days ago goes', async () => {
    // now = 2033-03-11T02:00Z is 2033-03-10 18:00 in Los Angeles (cutoff 03-09) and 2033-03-11 09:00 in Jakarta (cutoff 03-10).
    const now = new Date('2033-03-11T02:00:00.000Z');
    const zoned = async (name: string, end: string, timezone: string) => {
      const event = await makeEvent(name);
      await db.insert(schedules).values({ eventId: event.id, isMainSchedule: true, eventStartDate: end, eventEndDate: end, timezone, timezoneStatus: 'RESOLVED' });
      await insertRegistrationOptions(db, event.id, [phone(N1)]);
      return event;
    };
    const laYesterday = await zoned('Zone LA kept', '2033-03-09', 'America/Los_Angeles');
    const laTwoDays = await zoned('Zone LA gone', '2033-03-08', 'America/Los_Angeles');
    const jakartaYesterday = await zoned('Zone JKT kept', '2033-03-10', 'Asia/Jakarta');
    const jakartaTwoDays = await zoned('Zone JKT gone', '2033-03-09', 'Asia/Jakarta');
    const deleted = await deleteExpiredRegistrationPhones({
      now,
      eventIds: [laYesterday, laTwoDays, jakartaYesterday, jakartaTwoDays].map((event) => event.id),
    });
    assert.strictEqual(deleted, 2);
    assert.strictEqual((await optionsOf(laYesterday.id)).length, 1);
    assert.strictEqual((await optionsOf(jakartaYesterday.id)).length, 1);
    for (const gone of [laTwoDays, jakartaTwoDays]) {
      assert.strictEqual((await optionsOf(gone.id)).length, 0);
    }
  });

  await t.test('sweep re-checks retention at delete time: a row a merge is repointing to a live event is not deleted (review round 2)', async () => {
    const now = new Date('2033-03-11T02:00:00.000Z');
    const expiredLoser = await makeEvent('Race loser', { start: '2033-03-01', end: '2033-03-01' });
    const liveWinner = await makeEvent('Race winner', { start: '2033-06-01', end: '2033-06-02' });
    await insertRegistrationOptions(db, expiredLoser.id, [phone(N1)]);
    const [row] = await optionsOf(expiredLoser.id);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const lockedFlag = new Promise<void>((resolve) => (locked = resolve));
    // What `mergeEvents` does to a loser row: repoints it to the winner, in a transaction that is still open while the sweep runs.
    // A second connection: the app's `db` holds one, so its own transaction would just make the sweep wait.
    const second = postgres(loadBackendEnv().databaseUrl as string, { max: 1, prepare: false });
    const secondDb = drizzle(second, { schema: dbSchema });
    const repoint = secondDb.transaction(async (tx) => {
      await tx.update(registrationOptions).set({ eventId: liveWinner.id }).where(eq(registrationOptions.id, row.id));
      locked();
      await gate;
    });
    await lockedFlag;
    const sweep = deleteExpiredRegistrationPhones({ now, eventIds: [expiredLoser.id, liveWinner.id] });
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await repoint;
    await sweep;
    await second.end();
    assert.deepStrictEqual((await optionsOf(liveWinner.id)).map((r) => r.id), [row.id], 'the live event keeps its phone');
  });

  await t.test('replaceCaptionPhones semantics (documented): the delete is per event, not per post, and a union does not cap at 5 (review round 2)', async () => {
    const event = await makeEvent('Replace');
    await insertRegistrationOptions(db, event.id, [phone(N1)]); // supplied by the primary post A
    await unionRegistrationOptions(db, event.id, [phone(N2)]); // a repost B enriched the event
    await deleteRegistrationPhonesNotListed(db, event.id, [{ type: 'PHONE', phoneE164: N1 }]); // Apply on A: its caption lists N1 only
    assert.deepStrictEqual((await optionsOf(event.id)).map((r) => r.phoneE164), [N1], 'the number a repost added goes too (AC 8: the event\'s CAPTION phones that are no longer found)');

    const many = Array.from({ length: 7 }, (_, i) => phone(`+628120000010${i}`));
    await unionRegistrationOptions(db, event.id, many);
    assert.strictEqual((await optionsOf(event.id)).length, 8, 'the cap of 5 is per post (selectRegistrationPhones); the union across reposts adds no cap');
  });

  await t.test('the public read hides a number past retention before the sweep runs, and /go/ reaches a phone option only after one budget slot (Story 12.10)', async () => {
    const past = await makeEvent('Read past', { start: '2001-06-01', end: '2001-06-02' });
    const upcoming = await makeEvent('Read upcoming', { start: '2099-06-01', end: '2099-06-02' });
    await insertRegistrationOptions(db, past.id, [phone(N1)]);
    await insertRegistrationOptions(db, upcoming.id, [phone(N2), phone(N3, { type: 'WHATSAPP' })]);
    const query = `query R($id: ID!) { registrationOptions(eventId: $id) { id type maskedPhone } }`;
    const pastRead = await gql(query, { id: past.id });
    assert.deepStrictEqual(pastRead.data.registrationOptions, []);
    const upcomingRead = await gql(query, { id: upcoming.id });
    assert.strictEqual(upcomingRead.data.registrationOptions.length, 2);
    assert.ok(upcomingRead.data.registrationOptions.every((o: { maskedPhone: string }) => /^\+62 8\*\* \*{4} \d{2}$/.test(o.maskedPhone)));
    assert.ok(!JSON.stringify(upcomingRead).includes('81200000'), 'no number in the response');

    // Story 12.10 lifted the Story 12.4 refusal together with the budget: a stub slot stands for the limiter here (its own test is real).
    let slotsTaken = 0;
    const take = async () => {
      slotsTaken += 1;
      return { allowed: true } as const;
    };
    for (const row of await optionsOf(upcoming.id)) {
      const resolved = await resolveOutboundLink(toRegistrationOptionPublicId(row.id), { clientIp: { address: '192.0.2.11', source: 'proxy' } }, { take });
      assert.strictEqual(resolved.outcome, 'REDIRECT');
    }
    assert.strictEqual(slotsTaken, 2, 'every number-carrying redirect took one slot');
    // The past event's number is hidden by retention for /go/ too, with no slot.
    for (const row of await optionsOf(past.id)) {
      assert.deepStrictEqual(await resolveOutboundLink(toRegistrationOptionPublicId(row.id), { clientIp: { address: null, source: 'none' } }, { take }), { outcome: 'UNAVAILABLE', url: null, retryAfterSeconds: null });
    }
    assert.strictEqual(slotsTaken, 2);
  });
});
