import { orderEventTiersForDisplay, resolveScheduleTimezone } from '@festgrid/domain/events';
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

/** "Rp 150.000" (id) or "Rp 150,000" (en): rupiah have no cents, so no fraction digits. */
export function formatRupiah(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'IDR', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(amount);
}

/**
 * `YYYY-MM-DD` of the instant in the zone: the event's own zone when a schedule has a RESOLVED one (as the API's `fromPrice` does), else the viewer's.
 * With no RESOLVED zone the API falls back to Asia/Jakarta (`DEFAULT_VIEWER_TIMEZONE`) and the web to the viewer's zone (the root's recorded decision),
 * so for a few hours a day the section and "Mulai dari" can differ for such an event.
 */
export function todayIsoInZone(nowMs: number, timeZone: string): string {
  // `timeZone` is always a valid IANA name (`resolveScheduleTimezone` or `resolveViewerTimezone` validate it).
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
}

/** The schedule fields the zone choice reads. */
export interface TierZoneSchedule {
  id?: string | null;
  stage?: string | null;
  isDisplay?: boolean | null;
  isMainSchedule?: boolean | null;
  eventStartDate?: string | null;
  timezone?: string | null;
  timezoneStatus?: string | null;
}

/**
 * The event's own zone, chosen the way the API chooses the zone of `fromPrice` (`fromPriceTimezone` in `resolvers.ts`: only a RESOLVED zone, the
 * display row first, then the `event` stage, then the main schedule, then the earliest date, then the id), so "ended" here and the "from" line
 * agree whenever a schedule has a RESOLVED zone. `undefined` when none has: the caller then uses the viewer's zone, while the API's
 * `resolveFromPriceToday` falls back to Asia/Jakarta, so the two can differ for a few hours a day for such an event (recorded decision, not a bug).
 */
export function pickEventTierZone(schedules: readonly TierZoneSchedule[] | null | undefined): string | undefined {
  const usable = (schedules ?? []).filter((s) => resolveScheduleTimezone(s) !== undefined);
  usable.sort(
    (a, b) =>
      Number(!!b.isDisplay) - Number(!!a.isDisplay) ||
      Number(b.stage === 'event') - Number(a.stage === 'event') ||
      Number(!!b.isMainSchedule) - Number(!!a.isMainSchedule) ||
      (a.eventStartDate ?? '9999-12-31').localeCompare(b.eventStartDate ?? '9999-12-31') ||
      (a.id ?? '').localeCompare(b.id ?? ''),
  );
  return resolveScheduleTimezone(usable[0]);
}

/**
 * Builds the props of the "Harga" section from the served tiers: the domain order and groups, the price text in the UI locale, the "from"
 * line from the API's `fromPrice` (never recomputed). `null` when the event has no tier (the section is omitted). `todayISO` is a real date: the caller holds the section until it is known.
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
      priceText: typeof tier.price !== 'number' ? null : tier.price === 0 ? labels.pricesFree : formatRupiah(tier.price, locale),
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
