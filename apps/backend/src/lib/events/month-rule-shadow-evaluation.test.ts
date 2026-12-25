import test from 'node:test';
import * as assert from 'node:assert';
import { inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { events, schedules } from '@festgrid/database';
import { evaluateStoredPair } from './drain-match-backlog.js';
import { evaluateMonthRuleShadow, formatMonthRuleShadowReport, MONTH_SHADOW_PAIR_CAP } from './month-rule-shadow-evaluation.js';

// Story 11.35 (AC 7): the read-only evaluation mode. Fictional names, a far-off year; every row a test creates is deleted in `t.after`.
const TAG = Date.now().toString(36).replace(/\d/g, (digit) => 'qrstuvwxyz'[Number(digit)]!);

test('evaluateMonthRuleShadow', async (t) => {
  const eventIds: string[] = [];
  t.after(async () => {
    await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
    await db.delete(events).where(inArray(events.id, eventIds));
  });
  async function store(name: string, row: { start: string; end: string | null; precision: 'day' | 'month'; location?: string }, detailLevel: 'stub' | 'full' = 'full') {
    const [event] = await db.insert(events).values({ eventName: name, coreEventName: name, location: 'Nowhere', detailLevel }).returning();
    eventIds.push(event.id);
    await db.insert(schedules).values({ eventId: event.id, eventStartDate: row.start, eventEndDate: row.end, datePrecision: row.precision, location: row.location ?? null });
    return event;
  }
  const MONTH = { start: '2097-05-01', end: '2097-05-31', precision: 'month' as const };

  // M1 with a place anchor, stored oldest first: the month placeholder, then the dated event.
  const placeholder = await store(`Cedar Ridge Night Run ${TAG}`, { ...MONTH, location: 'Ridge Hall' }, 'stub');
  const dated = await store(`Cedar Ridge Night Run ${TAG}`, { start: '2097-05-14', end: null, precision: 'day', location: 'Ridge Hall' });
  // M3: two roundups of one month and one name, no place (a name-only pair).
  const roundupA = await store(`Willow Bay Craft Fair ${TAG}`, MONTH, 'stub');
  const roundupB = await store(`Willow Bay Craft Fair ${TAG}`, MONTH, 'stub');
  // Same name, another month: no case.
  await store(`Willow Bay Craft Fair ${TAG}`, { start: '2097-08-01', end: '2097-08-31', precision: 'month' }, 'stub');
  // A venue conflict: gate shown, not lifted.
  const conflictA = await store(`Granite Pier Regatta ${TAG}`, { ...MONTH, location: 'North Stadium Arena' }, 'stub');
  const conflictB = await store(`Granite Pier Regatta ${TAG}`, { start: '2097-05-20', end: null, precision: 'day', location: 'Quarry Convention Centre' });

  const report = await evaluateMonthRuleShadow(db);
  const mine = new Set([placeholder.id, dated.id, roundupA.id, roundupB.id, conflictA.id, conflictB.id]);
  const liftedMine = report.lifted.filter((pair) => mine.has(pair.newEventId) && mine.has(pair.candidateEventId));

  await t.test('lists the lifted pairs by event id and code only, the newer event as new', () => {
    const m1 = liftedMine.find((pair) => pair.newEventId === dated.id);
    assert.deepStrictEqual(m1 && [m1.candidateEventId, m1.monthCase, m1.placeAnchor, m1.nameOnly, m1.todayTier, m1.monthTier], [placeholder.id, 'm1', true, false, 'low', 'mid']);
    const m3 = liftedMine.find((pair) => pair.newEventId === roundupB.id);
    assert.ok(m3 && m3.candidateEventId === roundupA.id && m3.monthCase === 'm3' && !m3.placeAnchor && m3.nameOnly && m3.monthTier === 'mid');
    assert.strictEqual(liftedMine.length, 2, 'the venue-conflict pair and the other-month pair are not lifted');
  });

  await t.test('counts by case, gate and tier change, and the gate of the refused pair is named', () => {
    assert.ok((report.byCase.m1 ?? 0) >= 2 && (report.byCase.m3 ?? 0) >= 1);
    assert.ok((report.byGate['venue-conflict'] ?? 0) >= 1);
    assert.ok((report.byGate.none ?? 0) >= 2);
    assert.ok(Object.keys(report.byTierChange).some((key) => key.endsWith('->mid')));
    assert.strictEqual(report.capped, false);
    assert.strictEqual(report.cap, MONTH_SHADOW_PAIR_CAP);
  });

  await t.test('the printed report holds counts, codes and event ids only: no event name', () => {
    const text = formatMonthRuleShadowReport(report).join('\n');
    assert.ok(text.includes(`new ${dated.id} -> existing ${placeholder.id}: m1, low -> mid, place anchor`));
    assert.ok(!text.includes(TAG), 'no event name or core name is printed');
    assert.ok(!text.includes('Ridge Hall'));
  });

  await t.test('the tier change reads the tier the decision used (the core-name clue included), not the clue-free one', async () => {
    // A pair the clue already made `mid`: the clue-free tier is `low`, the used one `mid`. Counted `mid->mid`, never `low->mid`, and not "lifted by rule M".
    const withClue: typeof evaluateStoredPair = async (...args) => ({
      ...(await evaluateStoredPair(...args)),
      todayTier: 'low',
      withClueTier: 'mid',
      monthTodayTier: 'mid',
      monthLift: true,
      monthTier: 'mid',
    });
    const clueReport = await evaluateMonthRuleShadow(db, { evaluate: withClue });
    assert.ok((clueReport.byTierChange['mid->mid'] ?? 0) >= 2);
    assert.strictEqual(clueReport.byTierChange['low->mid'] ?? 0, 0);
    assert.strictEqual(clueReport.lifted.length, 0, 'a pair already mid with the clue is not a rule-M lift');
  });

  await t.test('the pair cap is reported when it is reached', async () => {
    const capped = await evaluateMonthRuleShadow(db, { cap: 1 });
    assert.strictEqual(capped.pairs, 1);
    assert.strictEqual(capped.capped, true);
    assert.match(formatMonthRuleShadowReport(capped).join('\n'), /capped at 1/);
  });
});
