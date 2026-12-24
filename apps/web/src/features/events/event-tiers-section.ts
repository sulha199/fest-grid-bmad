import { orderEventTiersForDisplay } from '@festgrid/domain/events';
import type { EventTiersSectionProps, EventTiersSectionLabels } from '@festgrid/ui';

/** The tier as the event query serves it (Story 12.6 Part B). */
export interface ServedEventTier {
  label: string;
  audience: string;
  conditions?: string | null;
  price?: number | null;
  endDate?: string | null;
  lowConfidence: boolean;
}

/** "Rp 150.000" (id) or "Rp150,000" (en): rupiah have no cents, so no fraction digits. */
export function formatRupiah(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'IDR', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(amount);
}

/** `YYYY-MM-DD` of the instant in the zone (the zone of the viewer; the API's `fromPrice` uses the event's own zone, so the two can differ for a few hours around midnight). */
export function todayIsoInZone(nowMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
}

/** Before the clock and the zone settle nothing counts as ended: the string sorts before every real date. */
export const NO_TODAY = '0000-00-00';

/**
 * Builds the props of the "Harga" section from the served tiers: the domain order and groups, the price text in the UI locale, the "from"
 * line from the API's `fromPrice` (never recomputed). `null` when the event has no tier (the section is omitted).
 */
export function buildEventTiersSection(
  tiers: readonly ServedEventTier[] | null | undefined,
  fromPrice: number | null | undefined,
  todayISO: string,
  locale: string,
  labels: EventTiersSectionLabels,
  fromPriceText: (price: string) => string,
): EventTiersSectionProps | null {
  if (!tiers || tiers.length === 0) return null;
  const indexed = tiers.map((tier, index) => ({ ...tier, index }));
  const ordered = orderEventTiersForDisplay(indexed, todayISO);
  return {
    rows: ordered.map(({ tier, group }) => ({
      id: String(tier.index),
      label: tier.label,
      conditions: tier.conditions?.trim() || null,
      priceText: typeof tier.price === 'number' ? formatRupiah(tier.price, locale) : null,
      lowConfidence: tier.lowConfidence,
      group,
    })),
    fromPriceText: buildFromPriceText(fromPrice, locale, fromPriceText),
    labels,
  };
}

/** "From Rp 50,000" for the sheet header and the side card, or null without a `fromPrice`. */
export function buildFromPriceText(fromPrice: number | null | undefined, locale: string, fromPriceText: (price: string) => string): string | null {
  return typeof fromPrice === 'number' && fromPrice > 0 ? fromPriceText(formatRupiah(fromPrice, locale)) : null;
}
