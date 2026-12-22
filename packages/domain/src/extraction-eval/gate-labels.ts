import { HIGHLIGHT_KINDS, type HighlightKind } from '../events/compose-highlight.js';

/*
 * Story 11.2 (AC 11): the gate's own labels, written BEFORE any model output is read, in `<postId>/gate.json` beside the eval's
 * `label.json`. One entry per labelled event, in the label's order. Never real data in this repository.
 */

/** The card line a labelled event may show: nothing at all, or one of the acceptable kinds that contains every fragment. */
export type GateHighlightLabel = 'none' | { kinds: HighlightKind[]; mustContain?: string[] };

export interface GateEventLabel {
  highlight: GateHighlightLabel;
  /** The labelled tier labels of the event (multi-event posts), when the labeller wrote them. */
  tiers?: string[];
  /** `none`, `single-product` (a price on one product is not a ticket price) or the digits of a ticket price visible only on an image. */
  ticketPriceInImage: string;
}

export interface GateLabel {
  events: GateEventLabel[];
  /** Private: only the private detailed report prints it, beside the post's index. */
  postUrl?: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function checkHighlight(raw: unknown, where: string, errors: string[]): void {
  if (raw === 'none') return;
  if (!isObject(raw)) return void errors.push(`${where}.highlight must be "none" or an object with kinds`);
  if (!Array.isArray(raw.kinds) || raw.kinds.length === 0 || !raw.kinds.every((k) => HIGHLIGHT_KINDS.includes(k as HighlightKind))) {
    errors.push(`${where}.highlight.kinds must be a non-empty list of known highlight kinds`);
  }
  if (raw.mustContain !== undefined && !(isStringArray(raw.mustContain) && raw.mustContain.every((f) => f.trim() !== ''))) {
    errors.push(`${where}.highlight.mustContain must be a list of non-empty strings`);
  }
}

/**
 * Validate one `gate.json` read from JSON. `expectedEventCount` is the number of events of the post's `label.json`: the two files must
 * agree. Throws one error listing every problem and naming the source; the offending value is never quoted.
 */
export function parseGateLabel(raw: unknown, source: string, expectedEventCount: number): GateLabel {
  if (!isObject(raw)) throw new Error(`${source}: gate label must be a JSON object`);
  const errors: string[] = [];
  if (!Array.isArray(raw.events)) errors.push('events must be an array');
  else {
    if (raw.events.length !== expectedEventCount) errors.push(`events must have one entry per event of label.json (${expectedEventCount})`);
    raw.events.forEach((event: unknown, i) => {
      const where = `events[${i}]`;
      if (!isObject(event)) return void errors.push(`${where} must be an object`);
      checkHighlight(event.highlight, where, errors);
      if (event.tiers !== undefined && !isStringArray(event.tiers)) errors.push(`${where}.tiers must be an array of strings`);
      const price = event.ticketPriceInImage;
      if (typeof price !== 'string' || !(price === 'none' || price === 'single-product' || /^\d+$/.test(price))) {
        errors.push(`${where}.ticketPriceInImage must be "none", "single-product" or the digits of a price`);
      }
    });
  }
  if (raw.postUrl !== undefined && typeof raw.postUrl !== 'string') errors.push('postUrl must be a string');
  if (errors.length > 0) throw new Error(`${source}: invalid gate label: ${errors.join('; ')}`);
  return raw as unknown as GateLabel;
}

/** The digits of a labelled image ticket price, or null (`none`, `single-product`). */
export function labelledTicketDigits(label: GateEventLabel): string | null {
  return /^\d+$/.test(label.ticketPriceInImage) ? label.ticketPriceInImage : null;
}
