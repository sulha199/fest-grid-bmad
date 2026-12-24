/**
 * Story 12.6 Part B (owner gate answer 2026-12-24): the "from" price SHOWN beside the registration buttons. A separate display rule:
 * `computeFromPrice` (event-tiers.ts, `PUBLIC` only) stays as it is because the extraction merge still uses it. Pure, derived, never stored.
 */

import type { EventTier } from './event-tiers.js';

/**
 * The lowest positive price among every tier except `VENDOR` and `SPONSOR`, skipping a tier whose `endDate` is before `todayISO` (a tier that
 * ends today still counts; a tier with no end date counts). A free or unpriced tier never sets it. `null` when no tier qualifies.
 * `todayISO` is a `YYYY-MM-DD` date in the event's own timezone; dates compare as strings.
 */
export function computeDisplayFromPrice(
  tiers: readonly Pick<EventTier, 'audience' | 'price' | 'endDate'>[] | null | undefined,
  todayISO: string,
): number | null {
  let lowest: number | null = null;
  for (const tier of tiers ?? []) {
    if (tier.audience === 'VENDOR' || tier.audience === 'SPONSOR') continue;
    if (typeof tier.price !== 'number' || !(tier.price > 0)) continue;
    if (typeof tier.endDate === 'string' && tier.endDate < todayISO) continue;
    if (lowest === null || tier.price < lowest) lowest = tier.price;
  }
  return lowest;
}
