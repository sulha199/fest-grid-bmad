import { describe, expect, it } from 'vitest';
import { buildEventTiersSection, buildFromPriceText, formatRupiah, todayIsoInZone, pickEventTierZone, type ServedEventTier } from './event-tiers-section';

const labels = {
  pricesHeading: 'Price',
  pricesVendorGroup: 'V',
  pricesEndedGroup: 'E',
  pricesEndedBadge: 'B',
  pricesFree: 'F',
  pricesLowConfidenceMark: 'M',
  pricesShowAll: (n: number) => `All ${n}`,
  pricesShowLess: 'Less',
};
const tier = (over: Partial<ServedEventTier>): ServedEventTier => ({ label: 'T', audience: 'PUBLIC', conditions: null, price: null, endDate: null, lowConfidence: false, ...over });
const from = (price: string) => `From ${price}`;

describe('event-tiers-section', () => {
  it('formats rupiah with no cents in each locale', () => {
    expect(formatRupiah(150000, 'id').replace(/\s/g, ' ')).toBe('Rp 150.000');
    expect(formatRupiah(150000, 'en').replace(/\s/g, ' ')).toBe('Rp 150,000');
  });

  it('today in the zone: the date changes with the zone', () => {
    const at = Date.parse('2026-12-24T20:00:00Z');
    expect(todayIsoInZone(at, 'UTC')).toBe('2026-12-24');
    expect(todayIsoInZone(at, 'Asia/Jakarta')).toBe('2026-12-25');
  });

  it('null for no tiers (the section is omitted)', () => {
    expect(buildEventTiersSection(null, null, '2026-12-24', 'en', labels, from)).toBeNull();
    expect(buildEventTiersSection([], 5, '2026-12-24', 'en', labels, from)).toBeNull();
  });

  it('orders by the domain rule, formats prices, trims conditions, and takes the "from" line from the served value only', () => {
    const section = buildEventTiersSection(
      [
        tier({ label: 'Old', price: 1000, endDate: '2026-01-01' }),
        tier({ label: 'Booth', audience: 'VENDOR', price: 5 }),
        tier({ label: 'Plain' }),
        tier({ label: 'Dear', price: 90000, conditions: '  one table  ', lowConfidence: true }),
        tier({ label: 'Cheap', price: 25000 }),
      ],
      99999,
      '2026-12-24',
      'en',
      labels,
      from,
    )!;
    expect(section.rows.map((r) => `${r.group}:${r.label}`)).toEqual(['active:Cheap', 'active:Dear', 'active:Plain', 'vendor:Booth', 'ended:Old']);
    expect(section.rows[0].priceText?.replace(/\s/g, ' ')).toBe('Rp 25,000');
    expect(section.rows[1]).toMatchObject({ conditions: 'one table', lowConfidence: true });
    expect(section.rows[2].priceText).toBeNull();
    expect(section.fromPriceText?.replace(/\s/g, ' ')).toBe('From Rp 99,999');
    expect(new Set(section.rows.map((r) => r.id)).size).toBe(5);
  });

  it('a price of 0 is the "Free" chip, sorts with the priced rows by price, and the "from" line stays the served value', () => {
    const section = buildEventTiersSection([tier({ label: 'Paid', price: 5000 }), tier({ label: 'Free entry', price: 0 })], 5000, '2026-12-24', 'en', labels, from)!;
    expect(section.rows.map((r) => [r.label, r.priceText?.replace(/\s/g, ' ')])).toEqual([['Free entry', 'F'], ['Paid', 'Rp 5,000']]);
    expect(section.fromPriceText?.replace(/\s/g, ' ')).toBe('From Rp 5,000');
  });

  it('the event zone is chosen like the API does: resolved only, display row, event stage, main schedule, earliest date, id', () => {
    const s = (over: object) => ({ id: 'b', stage: 'other', isDisplay: false, isMainSchedule: false, eventStartDate: '2026-12-01', timezone: 'Asia/Jayapura', timezoneStatus: 'RESOLVED', ...over });
    expect(pickEventTierZone(null)).toBeUndefined();
    expect(pickEventTierZone([s({ timezoneStatus: 'NEEDS_CLARIFICATION' }), s({ timezone: 'Not/AZone' })])).toBeUndefined();
    expect(pickEventTierZone([s({ timezone: 'Asia/Jakarta' }), s({ timezone: 'Asia/Makassar', isDisplay: true })])).toBe('Asia/Makassar');
    expect(pickEventTierZone([s({ timezone: 'Asia/Jakarta' }), s({ timezone: 'Asia/Makassar', stage: 'event' })])).toBe('Asia/Makassar');
    expect(pickEventTierZone([s({ timezone: 'Asia/Jakarta' }), s({ timezone: 'Asia/Makassar', isMainSchedule: true })])).toBe('Asia/Makassar');
    expect(pickEventTierZone([s({ timezone: 'Asia/Jakarta' }), s({ timezone: 'Asia/Makassar', eventStartDate: '2026-11-01' })])).toBe('Asia/Makassar');
    expect(pickEventTierZone([s({ id: 'z', timezone: 'Asia/Jakarta' }), s({ id: 'a', timezone: 'Asia/Makassar' })])).toBe('Asia/Makassar');
    expect(pickEventTierZone([s({ id: null, eventStartDate: null, timezone: 'Asia/Jakarta' })])).toBe('Asia/Jakarta');
  });

  it('no "from" line for a null, zero or negative served price', () => {
    for (const value of [null, undefined, 0, -3]) expect(buildFromPriceText(value, 'en', from)).toBeNull();
    expect(buildFromPriceText(1500, 'id', from)?.replace(/\s/g, ' ')).toBe('From Rp 1.500');
  });
});
