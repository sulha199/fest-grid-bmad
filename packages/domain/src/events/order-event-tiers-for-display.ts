/**
 * Story 12.6 Part B (owner gate, 2026-12-24): the order and the groups of the "Harga" (price) section of the event page. Pure, no React, no DB.
 *
 * Groups, in this order: `active` (every audience except `VENDOR` and `SPONSOR`, not ended), `vendor` (`VENDOR` and `SPONSOR`, not ended),
 * `ended` (`endDate` before `todayISO`, whatever the audience). Inside `active` and `vendor`: a tier with a price first, cheapest first
 * (ties keep the served order), then the tiers without a price in the served order. `ended` keeps the served order. The input is never mutated.
 * "Ended" is the same test as `computeDisplayFromPrice`: a `YYYY-MM-DD` `endDate` before today; a tier ending today is not ended.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type EventTierDisplayGroup = 'active' | 'vendor' | 'ended';

export interface EventTierDisplayRow<T> {
  tier: T;
  group: EventTierDisplayGroup;
}

/** `audience` is a plain string so that a caller's own enum (the generated GraphQL one) fits without a cast. */
type TierLike = { audience: string; price?: number | null; endDate?: string | null };

const GROUP_RANK: Record<EventTierDisplayGroup, number> = { active: 0, vendor: 1, ended: 2 };

function groupOf(tier: TierLike, todayISO: string): EventTierDisplayGroup {
  if (typeof tier.endDate === 'string' && ISO_DATE_RE.test(tier.endDate) && tier.endDate < todayISO) return 'ended';
  return tier.audience === 'VENDOR' || tier.audience === 'SPONSOR' ? 'vendor' : 'active';
}

function hasPrice(tier: TierLike): boolean {
  return typeof tier.price === 'number';
}

export function orderEventTiersForDisplay<T extends TierLike>(tiers: readonly T[] | null | undefined, todayISO: string): EventTierDisplayRow<T>[] {
  const rows = (tiers ?? []).map((tier, index) => ({ tier, group: groupOf(tier, todayISO), index }));
  rows.sort((a, b) => {
    if (a.group !== b.group) return GROUP_RANK[a.group] - GROUP_RANK[b.group];
    if (a.group !== 'ended') {
      const aPriced = hasPrice(a.tier);
      const bPriced = hasPrice(b.tier);
      if (aPriced !== bPriced) return Number(bPriced) - Number(aPriced);
      const byPrice = (a.tier.price ?? 0) - (b.tier.price ?? 0);
      if (byPrice !== 0) return byPrice;
    }
    return a.index - b.index;
  });
  return rows.map(({ tier, group }) => ({ tier, group }));
}
