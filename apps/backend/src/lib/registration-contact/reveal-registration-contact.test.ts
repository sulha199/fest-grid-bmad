import test from 'node:test';
import * as assert from 'node:assert';
import { inArray } from 'drizzle-orm';
import { events, outboundLinkBlocks, registrationOptions, schedules, users } from '@festgrid/database';
import { toEventLinkPublicId, toRegistrationOptionPublicId } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import type { ClientIp } from '../client-ip/resolve-client-ip.js';
import { revealRegistrationContact } from './reveal-registration-contact.js';

// Story 12.10 (AC 1, 2): the reveal on the real local database. Fictitious numbers, fictitious names, a stub budget (the real limiter has its
// own test file) and a fixed clock, so nothing depends on the real time. Every row this file creates is deleted at the end.

const SUFFIX = `${Date.now()}-reveal`;
const NOW = new Date('2099-06-03T12:00:00Z');
const CLIENT_IP: ClientIp = { address: '192.0.2.20', source: 'proxy' };
let slots = 0;
let slotAllowed = true;
let retryAfterSeconds: number | null = 42;
const take = async () => {
  slots += 1;
  return slotAllowed ? ({ allowed: true } as const) : ({ allowed: false, retryAfterSeconds } as const);
};
let numberCounter = 0;
const fictitiousNumber = () => `+62800${String(2000000 + numberCounter++).padStart(7, '0')}`;

test('revealRegistrationContact', async (t) => {
  const eventIds: string[] = [];
  const blockIds: string[] = [];
  const [moderator] = await db.insert(users).values({ email: `reveal-${SUFFIX}@example.com`, name: 'RV', role: 'moderator' }).returning();

  async function createEvent(opts: { end: string; deleted?: boolean; mergedInto?: string } = { end: '2099-06-10' }) {
    const [event] = await db
      .insert(events)
      .values({
        eventName: `reveal ${SUFFIX}`,
        location: 'Test City',
        deletedAt: opts.deleted ? new Date('2099-01-01T00:00:00Z') : null,
        mergedIntoEventId: opts.mergedInto ?? null
      })
      .returning();
    eventIds.push(event.id);
    await db.insert(schedules).values({ eventId: event.id, isMainSchedule: true, eventStartDate: '2099-05-01', eventEndDate: opts.end });
    return event.id;
  }
  async function addOption(eventId: string, values: Partial<typeof registrationOptions.$inferInsert> & { type: 'LINK' | 'WHATSAPP' | 'PHONE' }) {
    const [row] = await db.insert(registrationOptions).values({ eventId, source: 'CAPTION', ...values }).returning();
    return toRegistrationOptionPublicId(row.id);
  }
  const reveal = (id: string, clientIp: ClientIp = CLIENT_IP) => revealRegistrationContact(id, clientIp, { take, clock: () => NOW });
  const assertUnavailable = async (id: string) => {
    slots = 0;
    assert.deepStrictEqual(await reveal(id), { outcome: 'UNAVAILABLE', phoneE164: null, retryAfterSeconds: null }, id);
    assert.strictEqual(slots, 0, `no slot for ${id}`);
  };

  t.beforeEach(() => {
    slots = 0;
    slotAllowed = true;
  });
  t.after(async () => {
    if (blockIds.length) await db.delete(outboundLinkBlocks).where(inArray(outboundLinkBlocks.id, blockIds));
    await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(users).where(inArray(users.id, [moderator.id]));
  });

  const liveId = await createEvent({ end: '2099-06-10' });

  await t.test('a WHATSAPP and a PHONE option are REVEALED with the stored E.164 number, one slot each', async () => {
    const wa = fictitiousNumber();
    const phone = fictitiousNumber();
    assert.deepStrictEqual(await reveal(await addOption(liveId, { type: 'WHATSAPP', phoneE164: wa })), { outcome: 'REVEALED', phoneE164: wa, retryAfterSeconds: null });
    assert.deepStrictEqual(await reveal(await addOption(liveId, { type: 'PHONE', phoneE164: phone })), { outcome: 'REVEALED', phoneE164: phone, retryAfterSeconds: null });
    assert.strictEqual(slots, 2);
  });

  await t.test('a repeat of the same option spends one slot again (nothing is cached)', async () => {
    const id = await addOption(liveId, { type: 'PHONE', phoneE164: fictitiousNumber() });
    await reveal(id);
    await reveal(id);
    assert.strictEqual(slots, 2);
  });

  await t.test('over budget the answer is RATE_LIMITED and carries no number', async () => {
    slotAllowed = false;
    assert.deepStrictEqual(await reveal(await addOption(liveId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() })), {
      outcome: 'RATE_LIMITED',
      phoneE164: null,
      retryAfterSeconds: 42
    });
  });

  await t.test('over budget with no wait the limiter can name: RATE_LIMITED carries a null retryAfterSeconds, never an invented value', async () => {
    slotAllowed = false;
    retryAfterSeconds = null;
    try {
      assert.deepStrictEqual(await reveal(await addOption(liveId, { type: 'PHONE', phoneE164: fictitiousNumber() })), {
        outcome: 'RATE_LIMITED',
        phoneE164: null,
        retryAfterSeconds: null
      });
    } finally {
      retryAfterSeconds = 42;
    }
  });

  await t.test('a LINK option, an event link id, an unknown, a malformed, a bare uuid, an upper-case and a URL id are UNAVAILABLE with no slot', async () => {
    const linkOption = await addOption(liveId, { type: 'LINK', url: 'https://forms.example.test/x' });
    const phoneOption = await addOption(liveId, { type: 'PHONE', phoneE164: fictitiousNumber() });
    await assertUnavailable(linkOption);
    await assertUnavailable(toEventLinkPublicId(liveId, 'A'.repeat(22)));
    await assertUnavailable('ro_11111111-1111-4111-8111-111111111111');
    await assertUnavailable('ro_not-a-uuid');
    await assertUnavailable(phoneOption.slice(3));
    await assertUnavailable(`ro_${phoneOption.slice(3).toUpperCase()}`);
    await assertUnavailable('https://example.test/x');
    await assertUnavailable('');
  });

  await t.test('a null number, a soft-deleted event and a merged event are UNAVAILABLE with no slot', async () => {
    await assertUnavailable(await addOption(liveId, { type: 'PHONE', phoneE164: null }));
    await assertUnavailable(await addOption(await createEvent({ end: '2099-06-10', deleted: true }), { type: 'PHONE', phoneE164: fictitiousNumber() }));
    await assertUnavailable(await addOption(await createEvent({ end: '2099-06-10', mergedInto: liveId }), { type: 'PHONE', phoneE164: fictitiousNumber() }));
  });

  await t.test('retention: an event that ended today or yesterday is kept, one that ended two days ago is refused (fixed now)', async () => {
    for (const [end, kept] of [['2099-06-03', true], ['2099-06-02', true], ['2099-06-01', false]] as const) {
      const id = await addOption(await createEvent({ end }), { type: 'WHATSAPP', phoneE164: fictitiousNumber() });
      slots = 0;
      const result = await reveal(id);
      assert.strictEqual(result.outcome, kept ? 'REVEALED' : 'UNAVAILABLE', end);
      assert.strictEqual(slots, kept ? 1 : 0, end);
    }
  });

  await t.test('a kill-switched id is UNAVAILABLE with no slot; a deleted entry no longer applies', async () => {
    const id = await addOption(liveId, { type: 'PHONE', phoneE164: fictitiousNumber() });
    const [row] = await db.insert(outboundLinkBlocks).values({ kind: 'LINK', targetId: id, reason: 'test', createdByUserId: moderator.id }).returning();
    blockIds.push(row.id);
    await assertUnavailable(id);
    await assertUnavailable(`ro_${id.slice(3).toUpperCase()}`);
    await db.update(outboundLinkBlocks).set({ deletedAt: new Date('2099-01-01T00:00:00Z') }).where(inArray(outboundLinkBlocks.id, [row.id]));
    assert.strictEqual((await reveal(id)).outcome, 'REVEALED');
  });

  await t.test('a host block on wa.me refuses a WHATSAPP option (as /go/ does) with no slot, and leaves a PHONE option alone', async () => {
    const wa = await addOption(liveId, { type: 'WHATSAPP', phoneE164: fictitiousNumber() });
    const phone = await addOption(liveId, { type: 'PHONE', phoneE164: fictitiousNumber() });
    const [row] = await db.insert(outboundLinkBlocks).values({ kind: 'HOST', host: 'wa.me', reason: 'test', createdByUserId: moderator.id }).returning();
    blockIds.push(row.id);
    try {
      await assertUnavailable(wa);
      assert.strictEqual((await reveal(phone)).outcome, 'REVEALED');
    } finally {
      await db.delete(outboundLinkBlocks).where(inArray(outboundLinkBlocks.id, [row.id]));
    }
    assert.strictEqual((await reveal(wa)).outcome, 'REVEALED');
  });

  await t.test('a stored value that is not an E.164 number is UNAVAILABLE with no slot, as /go/ refuses it', async () => {
    await assertUnavailable(await addOption(liveId, { type: 'PHONE', phoneE164: '0812-malformed' }));
    await assertUnavailable(await addOption(liveId, { type: 'WHATSAPP', phoneE164: '+0123' }));
  });

  await t.test('every refusal looks alike (no oracle)', async () => {
    const killed = await addOption(liveId, { type: 'LINK', url: 'https://forms.example.test/y' });
    assert.deepStrictEqual(await reveal(killed), await reveal('ro_22222222-2222-4222-8222-222222222222'));
  });

  await t.test('a limiter database error throws SERVICE_UNAVAILABLE: no number, no IP, and not RATE_LIMITED', async () => {
    const number = fictitiousNumber();
    const id = await addOption(liveId, { type: 'PHONE', phoneE164: number });
    const failing = async () => {
      throw new Error(`connection lost for 192.0.2.20 ${number}`);
    };
    const originalError = console.error;
    const logged: string[] = [];
    console.error = (...args: unknown[]) => void logged.push(JSON.stringify(args));
    try {
      await assert.rejects(
        revealRegistrationContact(id, CLIENT_IP, { take: failing as never, clock: () => NOW }),
        (error: any) => error.extensions?.code === 'SERVICE_UNAVAILABLE' && !error.message.includes(number) && !error.message.includes('192.0.2.20')
      );
    } finally {
      console.error = originalError;
    }
    assert.ok(!logged.join('').includes(number.slice(1)) && !logged.join('').includes('192.0.2.20'));
  });
});
