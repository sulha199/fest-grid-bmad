import { labelledTicketDigits, type GateEventLabel } from './gate-labels.js';
import { matchEvents } from './match-events.js';
import { normalizeText } from './normalize.js';
import type { LabelledEvent, ScorableEvent } from './types.js';

/*
 * Story 11.2 (AC 19 c): the items every release reports and does not gate. Counts only; nothing here sees a caption.
 */

/** The numbers of a price text with thousand separators removed: "Rp 150.000 - 250.000" gives 150000 and 250000. */
export function priceNumbers(text: string): string[] {
  return (text.replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1').match(/\d+/g) ?? []).map((n) => n.replace(/^0+(?=\d)/, ''));
}

export interface TicketPriceItem {
  /** Labelled ticket prices that are visible only on an image. */
  labelled: number;
  /** Of those, the ones no schedule price of the matched model event carries. */
  missed: number;
}

/** Item (1): image ticket prices missed. An unmatched labelled event misses its price. A price on one product (`single-product`) is no ticket price. */
export function missedTicketPrices(gate: readonly GateEventLabel[], labelled: readonly LabelledEvent[], model: readonly ScorableEvent[]): TicketPriceItem {
  const { matches } = matchEvents([...labelled], [...model]);
  const item: TicketPriceItem = { labelled: 0, missed: 0 };
  gate.forEach((label, index) => {
    const digits = labelledTicketDigits(label);
    if (digits === null) return;
    item.labelled += 1;
    const match = matches.find((m) => m.labelled === index);
    const prices = match === undefined ? [] : (model[match.model]!.schedules ?? []).flatMap((s) => priceNumbers(s.ticketPrice ?? ''));
    if (!prices.includes(digits.replace(/^0+(?=\d)/, ''))) item.missed += 1;
  });
  return item;
}

export interface TierItem {
  /** Labelled events that carry tier labels. */
  labelledEvents: number;
  eventsWithError: number;
  missing: number;
  extra: number;
}

export interface ModelEventTiers {
  /** The tier labels the second call produced for this model event. */
  tierLabels: string[];
}

/** Item (2): events with a missing or extra tier against the `tiers` labels (only events whose label lists tiers are checked). */
export function tierDifferences(gate: readonly GateEventLabel[], labelled: readonly LabelledEvent[], model: ReadonlyArray<ScorableEvent & ModelEventTiers>): TierItem {
  const { matches } = matchEvents([...labelled], [...model]);
  const item: TierItem = { labelledEvents: 0, eventsWithError: 0, missing: 0, extra: 0 };
  gate.forEach((label, index) => {
    if (label.tiers === undefined) return;
    item.labelledEvents += 1;
    const match = matches.find((m) => m.labelled === index);
    const produced = new Set((match === undefined ? [] : model[match.model]!.tierLabels).map(normalizeText));
    const wanted = new Set(label.tiers.map(normalizeText));
    const missing = [...wanted].filter((t) => !produced.has(t)).length;
    const extra = [...produced].filter((t) => !wanted.has(t)).length;
    item.missing += missing;
    item.extra += extra;
    if (missing + extra > 0) item.eventsWithError += 1;
  });
  return item;
}

/** One run's set of values as a comparable text. */
const signature = (values: readonly string[]): string => [...new Set(values.map(normalizeText))].sort().join('|');

/** Posts whose set of values (performers, prize kinds) is not the same in every answered run: `perPostRuns[post][run]` is one run's list. */
export function countVaryingPosts(perPostRuns: ReadonlyArray<ReadonlyArray<readonly string[]>>): number {
  return perPostRuns.filter((runs) => new Set(runs.map(signature)).size > 1).length;
}
