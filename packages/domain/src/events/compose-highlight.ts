import {
  HIGHLIGHT_PROGRAMME_LABEL,
  HIGHLIGHT_TIER_LABEL,
  cleanProgrammeItemName,
  type HighlightFacts,
  type PrizeFact,
  type PrizeKind,
  type PromoFact,
} from './highlight-facts.js';

/**
 * Story 11.13 (AD-59, FR135, old Story 11.7): the card highlight and the detail list composed in code from typed facts. Port of the POC
 * `compose-highlight.mjs` with these changes: no length rule (nothing is skipped or cut for length), no `+N` suffix (a list is
 * `<Label> (<count>): <every value>`), degrees after the first comma of a name are always removed, the caption guard is dropped (a caption
 * is not available at recompute time), and a ladder head (tier list, programme items) comes before the type ladder. Pure and dependency-free.
 */

/** Stored with `events.highlight_rules_version`; bump it when the wording or the ladders change so the sweep recomputes active events. */
export const HIGHLIGHT_RULES_VERSION = 1;

/** The most a programme item list may span: the latest start date minus the earliest, in days. */
const PROGRAMME_WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;

type RungName = 'prize' | 'performers' | 'promo' | 'free' | 'priceHook' | 'inclusions';

interface TypeRule {
  ladder: readonly RungName[];
  people: string;
  free: string;
  includes: string;
  skipCommonPerks?: boolean;
  prizeRank: Partial<Record<PrizeKind, number>>;
}

const clean = (s: string | null | undefined): string => String(s ?? '').replace(/\s+/g, ' ').trim();
const hasAmountOrName = (v: string): boolean => /\d/.test(v) || /[A-Za-z]{3,}/.test(v);
const unique = (values: readonly string[]): string[] => [...new Set(values)];
const VAGUE = /(menarik|melimpah|banyak|jutaan|ribuan|berhadiah|surprise|mystery|^\s*(hadiah|doorprize|prize|reward)s?\s+(eksklusif|exclusive)\s*$)/i;

/** "Rp 50.000.000", "50 juta", "10jt", "100rb", "Rp1,5 juta": a number of rupiah or null. */
export function parseAmount(text: string): number | null {
  const t = String(text).toLowerCase().replace(/rp\.?\s*/g, '').trim();
  const m = /(\d+(?:[.,]\d+)*)\s*(juta|jt|ribu|rb|k|miliar|m)?\b/.exec(t);
  if (!m) return null;
  const unit = m[2];
  // With a unit, a single separator followed by one or two digits is a decimal point ("1.5 juta", "1,5 juta", "2.5 jt"); otherwise the
  // dots are thousands separators ("50.000 rb" is not a case that occurs, "1.500 ribu" is 1,500 thousand).
  const decimal = unit && /^\d+[.,]\d{1,2}$/.test(m[1]);
  const n = decimal ? m[1].replace(',', '.') : unit ? m[1].replace(/\./g, '').replace(',', '.') : m[1].replace(/\./g, '').replace(/,/g, '');
  let v = parseFloat(n);
  if (unit === 'juta' || unit === 'jt') v *= 1e6;
  else if (unit === 'ribu' || unit === 'rb' || unit === 'k') v *= 1e3;
  else if (unit === 'miliar' || unit === 'm') v *= 1e9;
  return v;
}

/**
 * The rules, one row per event type. ladder = the rungs in order. people = how performers are named for this type. free = the wording when
 * the event is free. includes = the label of the "what you receive" list. prizeRank = which prize kinds may headline this type.
 */
export const TYPE_RULES = {
  PROMOTION: { ladder: ['promo', 'priceHook', 'prize', 'inclusions', 'free', 'performers'], people: 'Bintang tamu', free: 'Gratis', includes: 'Gratis', prizeRank: { ITEM: 3, MONEY: 2, DOORPRIZE: 3 } },
  COMPETITION: { ladder: ['prize', 'free', 'inclusions', 'promo'], people: 'Juri', free: 'Pendaftaran gratis', includes: 'Peserta dapat', skipCommonPerks: true, prizeRank: { MONEY: 4, ITEM: 3, SCHOLARSHIP: 3 } },
  ACTIVITY: { ladder: ['inclusions', 'prize', 'free', 'promo', 'performers'], people: 'Bersama', free: 'Gratis', includes: 'Peserta dapat', prizeRank: { DOORPRIZE: 4, ITEM: 3, MONEY: 2 } },
  PERFORMANCE: { ladder: ['performers', 'promo', 'free', 'prize', 'inclusions'], people: 'Penampil', free: 'Gratis masuk', includes: 'Termasuk', prizeRank: { MONEY: 2, ITEM: 2, DOORPRIZE: 3 } },
  SEMINAR: { ladder: ['performers', 'inclusions', 'free', 'promo', 'prize'], people: 'Pembicara', free: 'Gratis', includes: 'Dapat', prizeRank: { CERTIFICATE: 3, SCHOLARSHIP: 3, ITEM: 2, DOORPRIZE: 2, MONEY: 1 } },
  WORKSHOP: { ladder: ['inclusions', 'performers', 'free', 'promo', 'prize'], people: 'Instruktur', free: 'Gratis', includes: 'Sudah termasuk', prizeRank: { CERTIFICATE: 3, ITEM: 2, DOORPRIZE: 2 } },
  FUNDRAISER: { ladder: ['performers', 'prize', 'inclusions', 'promo', 'free'], people: 'Penampil', free: 'Gratis masuk', includes: 'Termasuk', prizeRank: { ITEM: 3, MONEY: 2, DOORPRIZE: 2 } },
  FESTIVAL: { ladder: ['performers', 'free', 'promo', 'prize', 'inclusions'], people: 'Lineup', free: 'Gratis masuk', includes: 'Termasuk', prizeRank: { MONEY: 2, ITEM: 2, DOORPRIZE: 3 } },
  EXHIBITION: { ladder: ['free', 'performers', 'promo', 'inclusions', 'prize'], people: 'Seniman', free: 'Gratis masuk', includes: 'Termasuk', prizeRank: { DOORPRIZE: 2, ITEM: 2 } },
  MARKET: { ladder: ['free', 'promo', 'prize', 'performers', 'inclusions'], people: 'Hiburan', free: 'Gratis masuk', includes: 'Termasuk', prizeRank: { DOORPRIZE: 4, ITEM: 3, MONEY: 2 } },
  CIVIC: { ladder: ['free', 'performers', 'inclusions'], people: 'Narasumber', free: 'Gratis', includes: 'Dapat', prizeRank: {} },
  GATHERING: { ladder: ['free', 'performers', 'prize', 'promo', 'inclusions'], people: 'Bersama', free: 'Gratis masuk', includes: 'Termasuk', prizeRank: { DOORPRIZE: 4, ITEM: 3, MONEY: 2 } },
  // Story 11.39 (owner, 2026-12-27, gate A-1): a notice of a public service. No prize headlines it; "Pelaksana" (organiser) replaces the performers copy.
  PUBLIC_SERVICE: { ladder: ['free', 'inclusions'], people: 'Pelaksana', free: 'Gratis', includes: 'Termasuk', prizeRank: {} },
  OTHER: { ladder: ['prize', 'promo', 'performers', 'free', 'inclusions'], people: 'Penampil', free: 'Gratis', includes: 'Termasuk', prizeRank: { MONEY: 4, ITEM: 3, SCHOLARSHIP: 3, DOORPRIZE: 2, CERTIFICATE: 1 } },
} as const satisfies Record<string, TypeRule>;

export type HighlightRuleType = keyof typeof TYPE_RULES;

/** First of these present in an event's types decides its rule row (an event can carry several types). */
export const TYPE_PRECEDENCE: readonly HighlightRuleType[] = ['PROMOTION', 'COMPETITION', 'ACTIVITY', 'PERFORMANCE', 'SEMINAR', 'WORKSHOP', 'FUNDRAISER', 'FESTIVAL', 'EXHIBITION', 'MARKET', 'CIVIC', 'GATHERING', 'PUBLIC_SERVICE', 'OTHER'];

export function ruleTypeOf(types: readonly string[]): HighlightRuleType {
  return TYPE_PRECEDENCE.find((t) => types.includes(t)) ?? 'OTHER';
}

// A promo needs a discount cue somewhere in its own text. A bare amount is a price (a batch fee, a category fee), not an offer.
const DISCOUNT_CUE = /(%|persen|diskon|disc\b|discount|potongan|potong\b|hemat|\boff\b|cashback|cash back|promo|voucher|bonus|\bbeli\b|\bbuy\b|\bbogo\b|\bgratis\b|\bfree\b|\bdapat\b|\bget\b|spesial|special|early ?bird|pre-?sale|flash sale|pendaftar pertama|first \d+|terbatas)/i;
// "FREE ENTRY for Audience!" or "Masuk gratis" delivered as a promo is the isFree fact, not a discount.
const FREE_ENTRY = /^\s*(free|gratis)\s*(entry|entrance|admission|masuk|tiket|ticket|registration|pendaftaran)\b|\b(masuk|entry|entrance|admission)\s+(gratis|free)\b/i;
const EARLY = /(early ?bird|pre-?sale|pre-?order|flash sale|super ?early)/i;
const PRICE_STYLE = /(\bonly\b|\bhanya\b|\bcuma\b|seharga|\bjadi\b|menjadi|\bprice\b|\bharga\b|early ?bird|pre-?sale)/i;
const PRICE_HOOK = /(mulai dari|\bmulai\b|starting (at|from)|starts? from|\bfrom\b|\bcuma\b|\bhanya\b|\bonly\b|\bcukup\b|all day)/i;
const ONLY_WORD = /(\bcuma\b|\bhanya\b|\bonly\b|\bcukup\b)/i;
const AMOUNT_TOKEN = /((?:rp|idr)\s*\.?\s*\d[\d.,]*(?:\s*(?:k|rb|ribu|jt|juta)\b)?|\d[\d.,]*\s*(?:k|rb|ribu|jt|juta)\b)/i;
// What a participant gets in every race or contest is not what makes this one stand out. Applied to COMPETITION only.
const COMMON_PERK = /\b(jersey|kaos|t-?shirt|tshirt|medali|medal|bib|nomor dada|race ?kit|racepack|snack|refreshment|makanan ringan|makan ringan|konsumsi|minuman|minum|air mineral|sertifikat|e-?sertifikat|certificate|e-?certificate|goodie ?bag|totebag|tote bag)\b/i;
const CERTIFICATE_WORD = /sertifikat|certificate/i;
const FREE_PRICE_START = /^\s*(gratis|free|0|rp\.?\s*0)(?![\d.,]*\d)\b/i;
/** A price that says free and names no other amount: "0.5 USD" and "Rp 0 - 50.000" are priced. */
const isFreePrice = (price: string): boolean => FREE_PRICE_START.test(price) && !/[1-9]/.test(price);

const promoText = (p: PromoFact): string => `${p.value} ${p.conditions ?? ''}`;
const isFreeEntryPromo = (p: PromoFact): boolean => FREE_ENTRY.test(clean(p.value));
const digitsOnly = (s: string): string => s.replace(/\D/g, '');

// An early-bird price may sit in the ticket price of the same event; a PROMOTION post with a stated condition is an offer too.
const ticketCue = (p: PromoFact, f: HighlightFacts): boolean =>
  f.ticketPrices.some((price) => EARLY.test(price) && digitsOnly(p.value).length >= 3 && digitsOnly(price).includes(digitsOnly(p.value)));
const promotionWindow = (p: PromoFact, f: HighlightFacts): boolean => f.types.includes('PROMOTION') && clean(p.conditions) !== '';
// A promo with no figure in it ("diskon buku") is a mention, not an offer, unless it names a free item, a buy-get or a bundle.
const hasFigureOrItem = (p: PromoFact): boolean => /\d/.test(p.value) || p.kind === 'BUY_GET' || p.kind === 'FREE_ITEM' || p.kind === 'BUNDLE';
const realPromo = (p: PromoFact, f: HighlightFacts): boolean =>
  hasAmountOrName(clean(p.value)) &&
  hasFigureOrItem(p) &&
  !isFreeEntryPromo(p) &&
  (p.kind === 'BUY_GET' || p.kind === 'FREE_ITEM' || DISCOUNT_CUE.test(promoText(p)) || ticketCue(p, f) || promotionWindow(p, f));
// A promo whose value is a price ("Only IDR 99,999") is a special price, not an amount taken off.
const priceStyle = (p: PromoFact, f: HighlightFacts): boolean => /^\s*(rp|idr)/i.test(clean(p.value)) && (PRICE_STYLE.test(promoText(p)) || ticketCue(p, f));

// "Dr. H. Faisal Pratama, S.Ag., M.Ag." -> "Dr. H. Faisal Pratama": what follows the first comma is dropped when it looks like degrees.
const stripDegrees = (n: string): string => {
  const i = n.indexOf(',');
  if (i < 3) return n;
  const rest = n.slice(i + 1);
  return /^[\sA-Za-z.,]{1,32}$/.test(rest) && rest.includes('.') ? n.slice(0, i).trim() : n;
};

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const startsWithLabel = (value: string, label: string): boolean => new RegExp(`^${escapeRe(label)}(?=\\s|:|$)`, 'i').test(value);
const dropLabel = (value: string, label: string): string => {
  const rest = value.replace(new RegExp(`^${escapeRe(label)}\\s*:?\\s*`, 'i'), '');
  return rest === '' ? value : rest;
};

/**
 * One list item. Values are cleaned and de-duplicated. One value: `<Label>: <value>` (a value that already starts with the label stays
 * as written); two or more: `<Label> (<count>): <every value>`, the label word dropped only from the values that start with it.
 */
function formatList(label: string, rawValues: readonly string[]): string | null {
  const values = unique(rawValues.map(clean).filter(Boolean));
  if (values.length === 0) return null;
  if (values.length === 1) return startsWithLabel(values[0], label) ? values[0] : `${label}: ${values[0]}`;
  const stripped = unique(values.map((v) => (startsWithLabel(v, label) ? dropLabel(v, label) : v)));
  if (stripped.length === 1) return `${label}: ${stripped[0]}`;
  return `${label} (${stripped.length}): ${stripped.join(', ')}`;
}

const prizeLabelOf = (p: PrizeFact): string =>
  p.kind === 'CERTIFICATE' ? 'Dapat' : p.kind === 'MONEY' ? (p.isTotal ? 'Total hadiah' : 'Hadiah') : p.kind === 'SCHOLARSHIP' ? 'Beasiswa' : p.kind === 'DOORPRIZE' ? 'Doorprize' : 'Hadiah';

const PROMO_RANK: Record<PromoFact['kind'], number> = { PERCENT_OFF: 5, BUY_GET: 4, AMOUNT_OFF: 3, FREE_ITEM: 3, BUNDLE: 2, CASHBACK: 2, OTHER: 1 };
const PROMO_KIND_LABEL: Record<PromoFact['kind'], string> = { PERCENT_OFF: 'Diskon', AMOUNT_OFF: 'Potongan', FREE_ITEM: 'Gratis', CASHBACK: 'Cashback', BUNDLE: 'Paket', BUY_GET: 'Promo', OTHER: 'Promo' };
const promoLabelOf = (p: PromoFact, f: HighlightFacts): string =>
  priceStyle(p, f) ? (EARLY.test(promoText(p)) || ticketCue(p, f) ? 'Early bird' : 'Promo') : PROMO_KIND_LABEL[p.kind];
/** The first amount named in the promo value ("50% off 100K" is 50, never 50100). */
const promoAmount = (p: PromoFact): number => parseFloat((/\d+(?:[.,]\d+)*/.exec(p.value)?.[0] ?? '').replace(/[.,]/g, '')) || 0;

type Rung = (f: HighlightFacts, rule: TypeRule) => string | null;

const RUNGS: Record<RungName, Rung> = {
  prize: (f, rule) => {
    const eligible = f.prizes
      .map((prize) => ({ prize, rank: rule.prizeRank[prize.kind] ?? 0, total: prize.isTotal ? 1 : 0, amount: parseAmount(prize.value) ?? 0 }))
      .filter(({ prize, rank }) => rank > 0 && hasAmountOrName(clean(prize.value)) && !VAGUE.test(clean(prize.value)));
    if (eligible.length === 0) return null;
    const ranked = [...eligible].sort((a, b) => b.total - a.total || b.rank - a.rank || b.amount - a.amount).map(({ prize }) => prize);
    const label = prizeLabelOf(ranked[0]);
    const group = ranked.filter((p) => prizeLabelOf(p) === label);
    return formatList(label, group.map((p) => (p.kind === 'CERTIFICATE' && !CERTIFICATE_WORD.test(p.value) ? `sertifikat ${clean(p.value)}` : p.value)));
  },
  performers: (f, rule) => formatList(rule.people, f.performers.map((name) => stripDegrees(clean(name)))),
  promo: (f) => {
    const real = f.promos.filter((p) => realPromo(p, f));
    if (real.length === 0) return null;
    const ranked = [...real].sort((a, b) => PROMO_RANK[b.kind] - PROMO_RANK[a.kind] || promoAmount(b) - promoAmount(a));
    const label = promoLabelOf(ranked[0], f);
    return formatList(label, ranked.filter((p) => promoLabelOf(p, f) === label).map((p) => p.value));
  },
  free: (f, rule) => {
    const isFree = f.isFree ?? (f.promos.some(isFreeEntryPromo) ? true : null);
    if (isFree !== true) return null;
    const priced = f.ticketPrices.some((price) => clean(price) !== '' && !isFreePrice(price)); // a stated price elsewhere contradicts "free"
    return priced ? null : rule.free;
  },
  priceHook: (f) => {
    const sources = [...f.promos.map((p) => ({ value: clean(p.value), text: promoText(p) })), ...f.ticketPrices.map((price) => ({ value: clean(price), text: clean(price) }))];
    for (const s of sources) {
      const amount = AMOUNT_TOKEN.exec(s.value)?.[0];
      if (amount && PRICE_HOOK.test(s.text)) return `${ONLY_WORD.test(s.text) ? 'Hanya' : 'Mulai dari'} ${amount.trim()}`;
    }
    return null;
  },
  inclusions: (f, rule) => {
    const skip = (rule as TypeRule).skipCommonPerks === true;
    return formatList(rule.includes, f.inclusions.map(clean).filter((x) => x !== '' && !VAGUE.test(x) && !(skip && COMMON_PERK.test(x))));
  },
};

function daysBetween(earlier: string, later: string): number {
  return (Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / DAY_MS;
}

/** The tier list: two or more `VARIANT` tiers whose audience is not `VENDOR` or `SPONSOR`. */
function tierItem(f: HighlightFacts): string | null {
  const variants = f.tiers.filter((t) => t.kind === 'VARIANT' && t.audience !== 'VENDOR' && t.audience !== 'SPONSOR');
  return variants.length >= 2 ? formatList(HIGHLIGHT_TIER_LABEL, variants.map((t) => t.label)) : null;
}

/**
 * The programme items: three or more named items within about 7 days of each other, or two or more such items with speakers. "Such items" are
 * the items of one 7-day window (latest start minus earliest at most 7 days); items outside the window are not named. When several windows
 * qualify, the one with the most items wins, the earliest on a tie.
 */
function programmeItem(f: HighlightFacts): string | null {
  const named = f.programmeItems
    .map((item, index) => ({ name: cleanProgrammeItemName(item.title), startDate: item.startDate, hasSpeakers: item.hasSpeakers, index }))
    .filter((item) => item.name !== '')
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.index - b.index);
  let best: typeof named = [];
  for (let first = 0; first < named.length; first += 1) {
    const window = named.filter((item, position) => position >= first && daysBetween(named[first].startDate, item.startDate) <= PROGRAMME_WINDOW_DAYS);
    const speakerCount = window.filter((item) => item.hasSpeakers).length;
    const qualifies = window.length >= 3 || (window.length >= 2 && speakerCount >= 2);
    if (qualifies && window.length > best.length) best = window;
  }
  return best.length === 0 ? null : formatList(HIGHLIGHT_PROGRAMME_LABEL, best.map((item) => item.name));
}

/** The kind of one highlight entry: the ladder head (`TIERS`, `PROGRAMME`) or the rung that produced it. Story 11.25, Task 12 (owner decision HA). */
export type HighlightKind = 'TIERS' | 'PROGRAMME' | 'PRIZE' | 'PERFORMERS' | 'PROMO' | 'FREE' | 'PRICE_HOOK' | 'INCLUSIONS';

/** Every kind, in a stable order (the GraphQL enum `HighlightKind` lists the same values). */
export const HIGHLIGHT_KINDS: readonly HighlightKind[] = ['TIERS', 'PROGRAMME', 'PRIZE', 'PERFORMERS', 'PROMO', 'FREE', 'PRICE_HOOK', 'INCLUSIONS'];

export interface HighlightEntry {
  kind: HighlightKind;
  text: string;
}

const RUNG_KIND: Record<RungName, HighlightKind> = {
  prize: 'PRIZE',
  performers: 'PERFORMERS',
  promo: 'PROMO',
  free: 'FREE',
  priceHook: 'PRICE_HOOK',
  inclusions: 'INCLUSIONS',
};

/**
 * The detail list with the kind of each item: one entry per ladder rung that has content (the ladder head first: tier list, then programme
 * items, then the type ladder). The texts and their order are exactly those of `composeHighlight(facts, 'detail')`, which is derived from this.
 */
export function composeHighlightEntries(facts: HighlightFacts): HighlightEntry[] {
  const rule: TypeRule = TYPE_RULES[ruleTypeOf(facts.types)];
  const candidates: { kind: HighlightKind; text: string | null }[] = [
    { kind: 'TIERS', text: tierItem(facts) },
    { kind: 'PROGRAMME', text: programmeItem(facts) },
    ...rule.ladder.map((name) => ({ kind: RUNG_KIND[name], text: RUNGS[name](facts, rule) })),
  ];
  return candidates.filter((c): c is HighlightEntry => c.text !== null);
}

/**
 * `composeHighlight(facts, 'detail')` returns the ordered list of one item per ladder rung that has content (the ladder head first: tier
 * list, then programme items, then the type ladder). `composeHighlight(facts, 'card')` returns the first of that list whole, or null.
 */
export function composeHighlight(facts: HighlightFacts, mode: 'detail'): string[];
export function composeHighlight(facts: HighlightFacts, mode: 'card'): string | null;
export function composeHighlight(facts: HighlightFacts, mode: 'card' | 'detail'): string | null | string[];
export function composeHighlight(facts: HighlightFacts, mode: 'card' | 'detail'): string | null | string[] {
  const items = composeHighlightEntries(facts).map((entry) => entry.text);
  return mode === 'detail' ? items : (items[0] ?? null);
}
