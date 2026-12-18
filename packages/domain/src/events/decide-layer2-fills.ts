import { readStoredEventTiers, type EventTier } from './event-tiers.js';
import type { ActivityType } from './extraction-facts.js';
import type { PrizeFact, PromoFact } from './highlight-facts.js';

/**
 * Story 11.15: the "only where empty, never replaced, never united" decision for the event-level facts a layer 2 re-read can fill. Pure.
 * `stored` holds the CURRENT stored values (jsonb in either stored form, BUG-063); `answer` holds what the re-read found. A stored value of
 * any of these fields stays, including a stored `NONE` activity type, a name the layer-1 code rule wrote and any stored tier (FR142, AD-62).
 */

export const LAYER2_EVENT_FIELDS = ['coreEventName', 'activityType', 'prizes', 'promos', 'inclusions', 'isFree', 'eventTiers'] as const;
export type Layer2EventField = (typeof LAYER2_EVENT_FIELDS)[number];

export interface Layer2StoredEvent {
  coreEventName: string | null;
  activityType: string | null;
  prizes: unknown;
  promos: unknown;
  inclusions: readonly string[] | null;
  isFree: boolean | null;
  eventTiers: unknown;
  /** True when any schedule row of the event holds a ticket price. Blocks the `is_free` fill. */
  hasTicketPrice?: boolean;
}

export interface Layer2AnswerFacts {
  coreEventName: string | null;
  activityType: ActivityType | null;
  prizes: readonly PrizeFact[];
  promos: readonly PromoFact[];
  inclusions: readonly string[];
  /** `true` only when the read gated it on the caption's free cue (`decideIsFree`). */
  isFree: true | null;
  eventTiers: readonly EventTier[];
}

export interface Layer2Fills {
  coreEventName?: string;
  activityType?: ActivityType;
  prizes?: PrizeFact[];
  promos?: PromoFact[];
  inclusions?: string[];
  isFree?: true;
  eventTiers?: EventTier[];
}

export interface Layer2FillDecision {
  fills: Layer2Fills;
  /** Fields where the answer had a value but the stored one stays. */
  keptStored: Layer2EventField[];
}

/**
 * A jsonb list is empty when it is null (a stored SQL NULL or the JSON text `"null"`), an array of no items or an object with no keys (the
 * schema treats NULL and `{}` alike for these columns), in either stored form. An unreadable string is somebody's data: not empty.
 */
function isEmptyJsonList(stored: unknown): boolean {
  if (stored === null || stored === undefined) return true;
  let value = stored;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return false;
    }
  }
  if (value === null) return true;
  if (Array.isArray(value)) return value.length === 0;
  return typeof value === 'object' && Object.keys(value).length === 0;
}

export function decideLayer2Fills(stored: Layer2StoredEvent, answer: Layer2AnswerFacts): Layer2FillDecision {
  const fills: Layer2Fills = {};
  const keptStored: Layer2EventField[] = [];
  const decide = (field: Layer2EventField, hasAnswer: boolean, storedEmpty: boolean, fill: () => void): void => {
    if (!hasAnswer) return;
    if (storedEmpty) fill();
    else keptStored.push(field);
  };

  decide('coreEventName', answer.coreEventName !== null && answer.coreEventName.trim() !== '', stored.coreEventName === null || stored.coreEventName.trim() === '', () => {
    fills.coreEventName = answer.coreEventName as string;
  });
  decide('activityType', answer.activityType !== null, stored.activityType === null, () => {
    fills.activityType = answer.activityType as ActivityType;
  });
  decide('prizes', answer.prizes.length > 0, isEmptyJsonList(stored.prizes), () => {
    fills.prizes = [...answer.prizes];
  });
  decide('promos', answer.promos.length > 0, isEmptyJsonList(stored.promos), () => {
    fills.promos = [...answer.promos];
  });
  decide('inclusions', answer.inclusions.length > 0, stored.inclusions === null || stored.inclusions.every((item) => item.trim() === ''), () => {
    fills.inclusions = [...answer.inclusions];
  });
  // Tiers: two or more only; any stored tier (or a stored array of entries nobody can read) blocks the fill. No merge.
  const storedTiers = readStoredEventTiers(stored.eventTiers);
  const tiersFillable = answer.eventTiers.length >= 2 && isEmptyJsonList(stored.eventTiers) && storedTiers.length === 0;
  // `is_free` is never filled for an event that says it costs something: a stored ticket price, or two or more paid tiers (stored, or filled by this decision).
  const priceSpeaks = priceBlocksIsFree({ hasTicketPrice: stored.hasTicketPrice, tiers: tiersFillable ? answer.eventTiers : storedTiers });
  decide('isFree', answer.isFree === true && !priceSpeaks, stored.isFree === null, () => {
    fills.isFree = true;
  });
  decide('eventTiers', answer.eventTiers.length >= 2, tiersFillable, () => {
    fills.eventTiers = [...answer.eventTiers];
  });
  return { fills, keptStored };
}

/**
 * True when what the event says about price contradicts "free": a stored ticket price on any schedule row, or two or more paid tiers (a
 * price above 0; a free tier of a paid event does not make it free, and a free-looking caption cue such as "free parking" is not enough).
 */
export function priceBlocksIsFree(input: { hasTicketPrice?: boolean; tiers: readonly EventTier[] }): boolean {
  return input.hasTicketPrice === true || input.tiers.filter((tier) => typeof tier.price === 'number' && tier.price > 0).length >= 2;
}
