/** Which block of the list a tier belongs to (the domain rule `orderEventTiersForDisplay` decides it). */
export type EventTierRowGroup = 'active' | 'vendor' | 'ended';

/** One tier as the section draws it. Text is formatted by the caller (price in the UI locale); no descriptor or API field names here. */
export interface EventTierRowProps {
  /** Stable key (the tier's position in the served list). */
  id: string;
  label: string;
  conditions: string | null;
  /** The formatted price ("Rp 150.000"); null shows the label only. */
  priceText: string | null;
  lowConfidence: boolean;
  group: EventTierRowGroup;
}

/** Own label type; every key equals its locale key in `EventDetailsPage` (the parity ratchet in `mapper.test.ts`). */
export interface EventTiersSectionLabels {
  /** The section heading ("Price"), also the visible badge. */
  pricesHeading: string;
  /** The caption above the first vendor or sponsor row. */
  pricesVendorGroup: string;
  /** The caption above the first ended row. */
  pricesEndedGroup: string;
  /** The word on an ended row's badge. */
  pricesEndedBadge: string;
  /** The chip of a tier whose price is 0 ("Free" / "Gratis"). */
  pricesFree: string;
  /** The dashed mark of a tier whose price was read from the image. */
  pricesLowConfidenceMark: string;
  /** "Show all prices (5)". */
  pricesShowAll: (count: number) => string;
  pricesShowLess: string;
}

export interface EventTiersSectionProps {
  /** Already ordered by the caller (`orderEventTiersForDisplay`). The section draws nothing for an empty list. */
  rows: readonly EventTierRowProps[];
  /** "From Rp 50,000" (the API's `fromPrice`, formatted by the caller, never recomputed); no line when null or absent. */
  fromPriceText?: string | null;
  labels: EventTiersSectionLabels;
  /** How many rows show while collapsed; with this many rows or fewer there is no toggle. Default 2 (owner, 2026-12-24). */
  collapsedCount?: number;
}
