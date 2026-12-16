import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { events, schedules } from '@festgrid/database';
import { HIGHLIGHT_RULES_VERSION } from '@festgrid/domain';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';
import { readPrizeFacts, readPromoFacts } from '@festgrid/domain';
import { buildDisplayFlagInput, buildHighlightFacts, sortStoredSchedules } from './event-derived-fields-input.js';

// Made-up names and dates only. Far-future dates keep the fixtures out of any real list.
const eventIds: string[] = [];

async function makeEvent(overrides: Partial<typeof events.$inferInsert> = {}) {
  const [event] = await db
    .insert(events)
    .values({ eventName: `Refresh Fixture ${Math.random().toString(36).slice(2)}`, location: 'Nowhere', hasPrivateContact: false, ...overrides })
    .returning();
  eventIds.push(event.id);
  return event;
}

async function addSchedule(eventId: string, values: Partial<typeof schedules.$inferInsert> & { eventStartDate: string }) {
  const [row] = await db.insert(schedules).values({ eventId, isMainSchedule: false, ...values }).returning();
  return row;
}

async function readSchedules(eventId: string) {
  return db.select().from(schedules).where(eq(schedules.eventId, eventId));
}

test.after(async () => {
  if (eventIds.length > 0) await db.delete(events).where(inArray(events.id, eventIds));
});

test('refreshEventDerivedFields: a three-row event flags the event row, the others not, and one row is main', async () => {
  const event = await makeEvent({ types: ['SEMINAR'] });
  const reg = await addSchedule(event.id, { eventStartDate: '2090-01-01', eventEndDate: '2090-01-20', title: 'Pendaftaran', stage: 'registration' });
  const day = await addSchedule(event.id, { eventStartDate: '2090-02-10', title: 'Hari acara', stage: 'event', performers: ['Rina Test'] });
  const announce = await addSchedule(event.id, { eventStartDate: '2090-02-20', title: 'Pengumuman', stage: 'announcement' });

  const result = await refreshEventDerivedFields(db, event.id);

  const byId = new Map((await readSchedules(event.id)).map((r) => [r.id, r]));
  assert.strictEqual(byId.get(day.id)?.isDisplay, true);
  assert.strictEqual(byId.get(reg.id)?.isDisplay, false);
  assert.strictEqual(byId.get(announce.id)?.isDisplay, false);
  assert.deepStrictEqual([...byId.values()].filter((r) => r.isMainSchedule).map((r) => r.id), [day.id]);
  assert.strictEqual(byId.get(reg.id)?.displayStartDate, null);
  assert.strictEqual(byId.get(day.id)?.displayStartDate, '2090-02-10');
  assert.strictEqual(result.found, true);
  assert.ok(result.schedulesChanged >= 2);
  const [stored] = await db.select().from(events).where(eq(events.id, event.id));
  assert.strictEqual(stored.highlight, 'Pembicara: Rina Test');
  assert.strictEqual(stored.highlightRulesVersion, HIGHLIGHT_RULES_VERSION);
});

test('refreshEventDerivedFields: it is idempotent, the second call writes nothing', async () => {
  const event = await makeEvent({ types: ['PERFORMANCE'] });
  await addSchedule(event.id, { eventStartDate: '2090-03-01', title: 'Konser', performers: ['Band A', 'Band B'], isMainSchedule: true });
  const first = await refreshEventDerivedFields(db, event.id);
  assert.strictEqual(first.highlightChanged, true);
  const second = await refreshEventDerivedFields(db, event.id);
  assert.deepStrictEqual(second, { found: true, schedulesChanged: 0, highlightChanged: false });
  const [stored] = await db.select().from(events).where(eq(events.id, event.id));
  assert.strictEqual(stored.highlight, 'Penampil (2): Band A, Band B');
});

test('refreshEventDerivedFields: a changed main row does not violate the one-main-per-event index', async () => {
  const event = await makeEvent({});
  const later = await addSchedule(event.id, { eventStartDate: '2090-05-10', stage: 'event', isMainSchedule: true });
  const earlier = await addSchedule(event.id, { eventStartDate: '2090-05-01', stage: 'event' });
  await refreshEventDerivedFields(db, event.id);
  const rows = new Map((await readSchedules(event.id)).map((r) => [r.id, r]));
  assert.strictEqual(rows.get(earlier.id)?.isMainSchedule, true);
  assert.strictEqual(rows.get(later.id)?.isMainSchedule, false);
  assert.strictEqual(rows.get(later.id)?.isDisplay, true, 'several flagged rows stay flagged, only one is main');
});

test('refreshEventDerivedFields: a vendor-only event has no flagged row and still one main row', async () => {
  const event = await makeEvent({});
  await addSchedule(event.id, { eventStartDate: '2090-06-01', title: 'Pendaftaran tenant', stage: 'registration' });
  await addSchedule(event.id, { eventStartDate: '2090-06-02', title: 'Daftar booth UMKM', stage: 'registration' });
  await refreshEventDerivedFields(db, event.id);
  const rows = await readSchedules(event.id);
  assert.deepStrictEqual(rows.map((r) => r.isDisplay), [false, false]);
  assert.strictEqual(rows.filter((r) => r.isMainSchedule).length, 1);
  assert.ok(rows.every((r) => r.displayStartDate === null));
});

test('refreshEventDerivedFields: a stage set by UPDATE is picked up by the next refresh', async () => {
  const event = await makeEvent({ types: ['COMPETITION'] });
  const window = await addSchedule(event.id, { eventStartDate: '2090-07-01', eventEndDate: '2090-07-15', title: 'Pendaftaran lomba', stage: 'event' });
  await refreshEventDerivedFields(db, event.id);
  assert.strictEqual((await readSchedules(event.id))[0].displayStartDate, '2090-07-01');
  await db.update(schedules).set({ stage: 'registration' }).where(eq(schedules.id, window.id));
  await refreshEventDerivedFields(db, event.id);
  const [row] = await readSchedules(event.id);
  assert.strictEqual(row.isDisplay, true, 'a competition with only a registration window shows its end as a dummy date (rule 3)');
  assert.strictEqual(row.displayStartDate, '2090-07-15');
  assert.strictEqual(row.displayIsDummy, true);
});

test('refreshEventDerivedFields: an event with NULL prizes, promos, inclusions and is_free composes without error', async () => {
  const event = await makeEvent({ prizes: null, promos: null, inclusions: null, isFree: null });
  await addSchedule(event.id, { eventStartDate: '2090-08-01', stage: 'event' });
  const result = await refreshEventDerivedFields(db, event.id);
  assert.strictEqual(result.found, true);
  const [stored] = await db.select().from(events).where(eq(events.id, event.id));
  assert.strictEqual(stored.highlight, null);
  assert.strictEqual(stored.highlightRulesVersion, HIGHLIGHT_RULES_VERSION, 'the version is stored also when the composed highlight is null');
});

test('refreshEventDerivedFields: an event without schedules and an unknown id are safe', async () => {
  const event = await makeEvent({});
  assert.deepStrictEqual(await refreshEventDerivedFields(db, event.id), { found: true, schedulesChanged: 0, highlightChanged: true });
  assert.deepStrictEqual(await refreshEventDerivedFields(db, '00000000-0000-4000-8000-000000000000'), { found: false, schedulesChanged: 0, highlightChanged: false });
});

test('refreshEventDerivedFields: a stored OTHER prize composes as an OTHER fact', async () => {
  const event = await makeEvent({ prizes: [{ kind: 'OTHER', value: 'Rp 5 juta' }], types: ['COMPETITION'] });
  await addSchedule(event.id, { eventStartDate: '2090-09-01', stage: 'event' });
  await refreshEventDerivedFields(db, event.id);
  const [stored] = await db.select().from(events).where(eq(events.id, event.id));
  // `OTHER` prizes are not allowed to headline a competition (its ladder ranks MONEY, ITEM, SCHOLARSHIP only).
  assert.strictEqual(stored.highlight, null);
});

test('stored-row readers: NULL and empty arrays are none; programme items are the named counting rows; an absent audience and absent tiers read as unknown and none (Story 11.4 Task 7.2)', () => {
  assert.deepStrictEqual(readPrizeFacts(null), []);
  assert.deepStrictEqual(readPrizeFacts([]), []);
  assert.deepStrictEqual(readPrizeFacts(['A']), [{ kind: 'OTHER', value: 'A' }]);
  assert.deepStrictEqual(readPromoFacts(null), []);
  assert.deepStrictEqual(readPromoFacts(['10%']), [{ kind: 'OTHER', value: '10%' }]);

  const event = { types: null, activityType: null, prizes: null, promos: null, inclusions: null, isFree: null };
  const row = (id: string, over: Partial<Parameters<typeof buildDisplayFlagInput>[1][number]> = {}) => ({
    id,
    stage: 'event' as const,
    title: null,
    eventStartDate: '2090-01-01',
    eventEndDate: null,
    eventStartTime: null,
    performers: null,
    ticketPrice: null,
    ...over,
  });
  const input = buildDisplayFlagInput(event, [row('a')]);
  assert.deepStrictEqual(input.types, []);
  assert.strictEqual(input.registrationAudience, null);

  const facts = buildHighlightFacts(event, [
    row('a', { title: 'Opening', performers: ['  Rina  ', ''], ticketPrice: 'Rp 10.000' }),
    row('b', { title: '  ', ticketPrice: ' ' }),
    row('c', { stage: 'registration', title: 'Pendaftaran', eventStartDate: '2089-12-01' }),
  ]);
  assert.deepStrictEqual(facts.performers, ['Rina']);
  assert.deepStrictEqual(facts.ticketPrices, ['Rp 10.000']);
  assert.deepStrictEqual(facts.programmeItems, [{ title: 'Opening', startDate: '2090-01-01', hasSpeakers: true }]);
  assert.deepStrictEqual(facts.tiers, []);
  assert.deepStrictEqual(facts.inclusions, []);
});

test('sortStoredSchedules orders by date, then time with nulls last, then id', () => {
  const r = (id: string, d: string, t: string | null) => ({ id, stage: 'event' as const, title: null, eventStartDate: d, eventEndDate: null, eventStartTime: t, performers: null, ticketPrice: null });
  const sorted = sortStoredSchedules([r('c', '2090-01-02', null), r('b', '2090-01-01', null), r('a2', '2090-01-01', '10:00:00'), r('a1', '2090-01-01', '10:00:00')]);
  assert.deepStrictEqual(sorted.map((x) => x.id), ['a1', 'a2', 'b', 'c']);
});

test('refreshEventDerivedFields: two concurrent refreshes of one event serialize on the event row and both succeed (code review 2026-12-13)', async () => {
  const event = await makeEvent({ types: ['SEMINAR'] });
  await addSchedule(event.id, { eventStartDate: '2090-05-10', title: 'Hari A', stage: 'event' });
  await addSchedule(event.id, { eventStartDate: '2090-05-20', title: 'Hari B', stage: 'event' });
  const results = await Promise.all([
    db.transaction((tx) => refreshEventDerivedFields(tx, event.id)),
    db.transaction((tx) => refreshEventDerivedFields(tx, event.id)),
    db.transaction((tx) => refreshEventDerivedFields(tx, event.id)),
  ]);
  assert.ok(results.every((r) => r.found));
  const rows = await readSchedules(event.id);
  assert.strictEqual(rows.filter((r) => r.isMainSchedule).length, 1, 'exactly one main row');
  assert.strictEqual(rows.find((r) => r.isMainSchedule)?.eventStartDate, '2090-05-10');
  assert.ok(rows.every((r) => r.isDisplay));
});

test('buildDisplayFlagInput: rows reach the flag function in the same order as the facts (date, time, id)', () => {
  const base = { stage: 'event' as const, title: null, eventEndDate: null, performers: null, ticketPrice: null };
  const input = buildDisplayFlagInput(
    { types: [], activityType: null, prizes: null, promos: null, inclusions: null, isFree: null },
    [
      { ...base, id: 'b', eventStartDate: '2090-01-02', eventStartTime: null },
      { ...base, id: 'a', eventStartDate: '2090-01-02', eventStartTime: '10:00:00' },
      { ...base, id: 'c', eventStartDate: '2090-01-01', eventStartTime: null },
    ]
  );
  assert.deepStrictEqual(input.rows.map((r) => r.id), ['c', 'a', 'b']);
});
