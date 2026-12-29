import { test } from 'node:test';
import assert from 'node:assert';
import {
  HIGHLIGHT_KINDS,
  HIGHLIGHT_RULES_VERSION,
  TYPE_PRECEDENCE,
  TYPE_RULES,
  composeHighlight,
  composeHighlightEntries,
  parseAmount,
  ruleTypeOf,
} from './compose-highlight.js';
import type { HighlightFacts } from './highlight-facts.js';

// All names, titles and values here are made up.
const facts = (o: Partial<HighlightFacts> = {}): HighlightFacts => ({
  types: [],
  prizes: [],
  promos: [],
  inclusions: [],
  isFree: null,
  performers: [],
  ticketPrices: [],
  tiers: [],
  programmeItems: [],
  ...o,
});
const card = (o: Partial<HighlightFacts>) => composeHighlight(facts(o), 'card');
const detail = (o: Partial<HighlightFacts>) => composeHighlight(facts(o), 'detail');

test('the rules version starts at 1', () => {
  assert.strictEqual(HIGHLIGHT_RULES_VERSION, 1);
});

test('parseAmount reads common Indonesian forms', () => {
  assert.strictEqual(parseAmount('Rp 50.000.000'), 50000000);
  assert.strictEqual(parseAmount('50 juta'), 50000000);
  assert.strictEqual(parseAmount('10jt'), 10000000);
  assert.strictEqual(parseAmount('100rb'), 100000);
  assert.strictEqual(parseAmount('5 ribu'), 5000);
  assert.strictEqual(parseAmount('5k'), 5000);
  assert.strictEqual(parseAmount('Rp1,5 juta'), 1500000);
  assert.strictEqual(parseAmount('2 miliar'), 2e9);
  assert.strictEqual(parseAmount('3m'), 3e9);
  assert.strictEqual(parseAmount('1,500'), 1500);
  assert.strictEqual(parseAmount('hadiah'), null);
});

test('every precedence entry has a rule row; precedence picks the rule type', () => {
  for (const t of TYPE_PRECEDENCE) assert.ok(t in TYPE_RULES, t);
  for (const t of Object.keys(TYPE_RULES)) assert.ok((TYPE_PRECEDENCE as readonly string[]).includes(t), t);
  assert.strictEqual(ruleTypeOf(['PERFORMANCE', 'PROMOTION']), 'PROMOTION');
  assert.strictEqual(ruleTypeOf(['FESTIVAL', 'COMPETITION']), 'COMPETITION');
  assert.strictEqual(ruleTypeOf(['GATHERING', 'FESTIVAL']), 'FESTIVAL');
  assert.strictEqual(ruleTypeOf([]), 'OTHER');
  assert.strictEqual(ruleTypeOf(['UNKNOWN']), 'OTHER');
});

// ---- per type
test('COMPETITION: total prize pool first; a doorprize alone does not headline it', () => {
  const e = facts({ types: ['COMPETITION'], prizes: [{ kind: 'MONEY', value: 'Rp 10.000.000', isTotal: true }, { kind: 'ITEM', value: 'Trofi' }], promos: [{ kind: 'PERCENT_OFF', value: '10%' }] });
  assert.deepStrictEqual(composeHighlight(e, 'detail'), ['Total hadiah: Rp 10.000.000', 'Diskon: 10%']);
  assert.strictEqual(card({ types: ['COMPETITION'], prizes: [{ kind: 'DOORPRIZE', value: 'Sepeda' }], inclusions: ['Jersey', 'Medali', 'Voucher kuliner'] }), 'Peserta dapat: Voucher kuliner');
});

test('COMPETITION: free registration wording beats inclusions; what every participant gets is no highlight', () => {
  assert.deepStrictEqual(detail({ types: ['COMPETITION'], isFree: true, inclusions: ['Jersey'] }), ['Pendaftaran gratis']);
  assert.strictEqual(card({ types: ['COMPETITION'], inclusions: ['Jersey', 'Medali', 'Snack'] }), null);
  assert.strictEqual(card({ types: ['COMPETITION'], inclusions: ['medali', 'refreshment'] }), null);
  assert.strictEqual(card({ types: ['COMPETITION'], inclusions: ['minuman'] }), null);
  assert.strictEqual(card({ types: ['WORKSHOP'], inclusions: ['Snack', 'Sertifikat'] }), 'Sudah termasuk (2): Snack, Sertifikat');
});

test('PERFORMANCE: every performer in the list with the count; a promo comes before free and prizes', () => {
  const e = facts({ types: ['PERFORMANCE'], performers: ['Band A', 'Band B', 'Band C', 'Band D'], prizes: [{ kind: 'MONEY', value: 'Rp 5.000.000' }] });
  assert.deepStrictEqual(composeHighlight(e, 'detail'), ['Penampil (4): Band A, Band B, Band C, Band D', 'Hadiah: Rp 5.000.000']);
  assert.strictEqual(card({ types: ['PERFORMANCE'], performers: ['Band A'] }), 'Penampil: Band A');
  assert.strictEqual(card({ types: ['PERFORMANCE'], promos: [{ kind: 'PERCENT_OFF', value: '20%' }], isFree: true }), 'Diskon: 20%');
});

test('FESTIVAL: lineup wording; free entry beats a promo', () => {
  assert.strictEqual(card({ types: ['FESTIVAL'], performers: ['A', 'B', 'C', 'D'] }), 'Lineup (4): A, B, C, D');
  assert.strictEqual(card({ types: ['FESTIVAL'], isFree: true, promos: [{ kind: 'PERCENT_OFF', value: '20%' }] }), 'Gratis masuk');
});

test('SEMINAR: speakers first; without speakers the take-home (certificate) leads', () => {
  assert.strictEqual(card({ types: ['SEMINAR'], performers: ['Dr. Rina'] }), 'Pembicara: Dr. Rina');
  assert.strictEqual(card({ types: ['SEMINAR'], prizes: [{ kind: 'CERTIFICATE', value: 'e-sertifikat' }] }), 'Dapat: e-sertifikat');
  assert.strictEqual(card({ types: ['SEMINAR'], prizes: [{ kind: 'CERTIFICATE', value: 'Nasional' }] }), 'Dapat: sertifikat Nasional');
  assert.strictEqual(card({ types: ['SEMINAR'], inclusions: ['Seminar kit', 'Snack'] }), 'Dapat (2): Seminar kit, Snack');
});

test('WORKSHOP: what you take home leads; instructor second', () => {
  assert.deepStrictEqual(detail({ types: ['WORKSHOP'], inclusions: ['Bahan', 'Sertifikat'], performers: ['Mia'] }), ['Sudah termasuk (2): Bahan, Sertifikat', 'Instruktur: Mia']);
  assert.strictEqual(card({ types: ['WORKSHOP'], performers: ['Mia'] }), 'Instruktur: Mia');
});

test('PROMOTION: discount first; a written label is not doubled; buy-get and free item keep their value', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: '50%' }] }), 'Diskon: 50%');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: 'Diskon 50%' }] }), 'Diskon 50%');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'BUY_GET', value: 'Beli 1 Gratis 1' }] }), 'Promo: Beli 1 Gratis 1');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'AMOUNT_OFF', value: 'Rp 25.000' , conditions: 'Potongan pembelian pertama' }, { kind: 'PERCENT_OFF', value: '20%' }] }), 'Diskon: 20%');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'FREE_ITEM', value: 'Tumbler' }] }), 'Gratis: Tumbler');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'CASHBACK', value: '20%' }, { kind: 'BUNDLE', value: 'Paket 2 hari' }] }), 'Cashback: 20%');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'FREE_ITEM', value: 'Tumbler' }, { kind: 'AMOUNT_OFF', value: 'Rp 25.000', conditions: 'Potongan' }] }), 'Potongan: Rp 25.000');
});

test('PROMOTION: a promo with the same label lists every value with the count', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: '50%' }, { kind: 'PERCENT_OFF', value: '20%' }] }), 'Diskon (2): 50%, 20%');
});

test('PROMOTION: a performer is the last resort, after promo, price, prize, take-home items and free entry', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], performers: ['DJ X'] }), 'Bintang tamu: DJ X');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: '20%' }], performers: ['DJ X'] }), 'Diskon: 20%');
});

test('MARKET: free entry first, then promo, then a doorprize', () => {
  assert.strictEqual(card({ types: ['MARKET'], isFree: true, prizes: [{ kind: 'DOORPRIZE', value: 'Sepeda' }] }), 'Gratis masuk');
  assert.strictEqual(card({ types: ['MARKET'], prizes: [{ kind: 'DOORPRIZE', value: 'Sepeda' }], performers: ['Band X'] }), 'Doorprize: Sepeda');
});

test('EXHIBITION, CIVIC and GATHERING: free first, then the people', () => {
  assert.strictEqual(card({ types: ['EXHIBITION'], isFree: true, performers: ['Sari'] }), 'Gratis masuk');
  assert.strictEqual(card({ types: ['EXHIBITION'], performers: ['Sari'] }), 'Seniman: Sari');
  assert.strictEqual(card({ types: ['CIVIC'], performers: ['Walikota'] }), 'Narasumber: Walikota');
  assert.strictEqual(card({ types: ['GATHERING'], isFree: true }), 'Gratis masuk');
});

test('OTHER and no type use the default ladder', () => {
  assert.strictEqual(card({ prizes: [{ kind: 'MONEY', value: 'Rp 1.000.000' }] }), 'Hadiah: Rp 1.000.000');
  assert.strictEqual(card({}), null);
  assert.deepStrictEqual(detail({}), []);
});

test('prize labels per kind, and a scholarship, a doorprize and an item are named', () => {
  assert.strictEqual(card({ prizes: [{ kind: 'SCHOLARSHIP', value: 'S1' }] }), 'Beasiswa: S1');
  assert.strictEqual(card({ prizes: [{ kind: 'DOORPRIZE', value: 'Sepeda' }] }), 'Doorprize: Sepeda');
  assert.strictEqual(card({ prizes: [{ kind: 'ITEM', value: 'Sepeda' }] }), 'Hadiah: Sepeda');
  assert.strictEqual(card({ prizes: [{ kind: 'MONEY', value: 'Rp 1 juta', isTotal: true }] }), 'Total hadiah: Rp 1 juta');
});

test('prize ranking: total first, then rank, then amount; kinds without a label stay out of the list', () => {
  const prizes = [
    { kind: 'ITEM', value: 'Trofi' },
    { kind: 'ITEM', value: 'Rp 5 juta' },
    { kind: 'ITEM', value: 'Rp 2 juta' },
  ] as const;
  assert.strictEqual(card({ prizes: [...prizes] }), 'Hadiah (3): Rp 5 juta, Rp 2 juta, Trofi');
  assert.strictEqual(card({ prizes: [...prizes].reverse() }), 'Hadiah (3): Rp 5 juta, Rp 2 juta, Trofi');
  assert.strictEqual(card({ prizes: [{ kind: 'DOORPRIZE', value: 'Sepeda' }, { kind: 'MONEY', value: 'Rp 5 juta' }] }), 'Hadiah: Rp 5 juta');
  assert.strictEqual(card({ prizes: [{ kind: 'ITEM', value: 'Trofi' }, { kind: 'MONEY', value: 'Rp 1 juta' }, { kind: 'MONEY', value: 'Rp 9 juta' }] }), 'Hadiah (3): Rp 9 juta, Rp 1 juta, Trofi');
});

test('prize ranking tolerates values without an amount in any order', () => {
  const names = ['Trofi', 'Piala', 'Sepeda'];
  for (const order of [names, [...names].reverse(), [names[1], names[2], names[0]]]) {
    const result = card({ prizes: order.map((value) => ({ kind: 'ITEM' as const, value })) });
    assert.ok(result?.startsWith('Hadiah (3): '));
  }
  assert.strictEqual(card({ prizes: [{ kind: 'ITEM', value: 'Rp 5 juta' }, { kind: 'ITEM', value: 'Trofi' }] }), 'Hadiah (2): Rp 5 juta, Trofi');
  assert.strictEqual(card({ prizes: [{ kind: 'ITEM', value: 'Trofi' }, { kind: 'ITEM', value: 'Rp 5 juta' }] }), 'Hadiah (2): Rp 5 juta, Trofi');
});

// ---- shared guards
test('a vague prize is never a highlight', () => {
  assert.strictEqual(card({ prizes: [{ kind: 'OTHER', value: 'hadiah menarik' }, { kind: 'DOORPRIZE', value: 'Jutaan rupiah' }, { kind: 'MONEY', value: '--' }] }), null);
});

test('free is dropped when a ticket price is stated, and never composed from a missing flag', () => {
  assert.strictEqual(card({ isFree: true, ticketPrices: ['Rp 25.000'] }), null);
  assert.strictEqual(card({ isFree: true, ticketPrices: ['Gratis'] }), 'Gratis');
  assert.strictEqual(card({ isFree: true, ticketPrices: ['  '] }), 'Gratis');
  assert.strictEqual(card({ isFree: null }), null);
  assert.strictEqual(card({ isFree: false }), null);
});

test('no item is skipped or cut for length', () => {
  const long = 'x'.repeat(60);
  assert.strictEqual(card({ inclusions: [long] }), `Termasuk: ${long}`);
  assert.strictEqual(card({ inclusions: ['Jersey eksklusif', 'Medali finisher', 'Goodie bag premium'] }), 'Termasuk (3): Jersey eksklusif, Medali finisher, Goodie bag premium');
  const name = 'Nama Penampil Yang Sangat Panjang Sekali Dua Tiga';
  assert.strictEqual(card({ types: ['PERFORMANCE'], performers: [name] }), `Penampil: ${name}`);
  assert.ok(card({ types: ['SEMINAR'], performers: ['A', 'B', 'C'] })?.includes('(3)'));
});

test('promo guard: a bare price is not a promo (batch fee, category fee, group fee)', () => {
  assert.strictEqual(card({ types: ['COMPETITION'], promos: [{ kind: 'AMOUNT_OFF', value: 'Rp55.000,00', conditions: 'Umum (Batch 2)' }] }), null);
  assert.strictEqual(card({ types: ['COMPETITION'], promos: [{ kind: 'OTHER', value: 'Rp160.000' }] }), null);
  assert.strictEqual(card({ types: ['PERFORMANCE'], promos: [{ kind: 'OTHER', value: 'IDR 35K / GROUP' }] }), null);
  assert.strictEqual(card({ types: ['COMPETITION'], promos: [{ kind: 'AMOUNT_OFF', value: 'Rp175.000', conditions: 'Regular Sale' }] }), null);
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: 'diskon buku' }] }), null);
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: '--' }] }), null);
});

test('a real offer keeps its cue: percent, potongan, buy-get, free item', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'AMOUNT_OFF', value: 'Rp 25.000', conditions: 'Potongan Rp 25.000 untuk pembelian pertama' }] }), 'Potongan: Rp 25.000');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'BUNDLE', value: 'Paket 2 hari' }] }), null);
});

test('free entry delivered as a promo becomes the free fact, with the type wording', () => {
  assert.strictEqual(card({ types: ['MARKET'], promos: [{ kind: 'OTHER', value: 'FREE ENTRY for Audience!' }] }), 'Gratis masuk');
  assert.strictEqual(card({ types: ['EXHIBITION'], promos: [{ kind: 'OTHER', value: 'Masuk gratis' }] }), 'Gratis masuk');
  assert.strictEqual(card({ types: ['PERFORMANCE'], isFree: false, promos: [{ kind: 'OTHER', value: 'Free entry' }] }), null);
  assert.strictEqual(card({ types: ['MARKET'], promos: [{ kind: 'OTHER', value: 'FREE ENTRY' }], ticketPrices: ['IDR 35K'] }), null);
});

test('early-bird and limited-quota wording counts as an offer cue', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'OTHER', value: 'EARLY BIRD IDR 99,999', conditions: 'EARLY BIRD IDR 99,999 nett/pax' }] }), 'Promo: EARLY BIRD IDR 99,999');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'AMOUNT_OFF', value: 'HTM 98K', conditions: 'HTM spesial 98K untuk 10 pendaftar pertama' }] }), 'Potongan: HTM 98K');
});

test('a price-style promo with an early-bird cue in the ticket price is worded as early bird', () => {
  const e = { types: ['PROMOTION'], ticketPrices: ['IDR 99,999 nett/pax (Early Bird)'], promos: [{ kind: 'AMOUNT_OFF' as const, value: 'IDR 99,999 nett/pax', conditions: 'Now to December 15th Only IDR 99,999 nett/pax' }] };
  assert.strictEqual(card(e), 'Early bird: IDR 99,999 nett/pax');
  const early = { types: ['PROMOTION'], promos: [{ kind: 'AMOUNT_OFF' as const, value: 'Rp 99.000', conditions: 'early bird only' }] };
  assert.strictEqual(card(early), 'Early bird: Rp 99.000');
});

test('a PROMOTION-typed post with a stated window and a price-style promo shows it as a promo', () => {
  const e = { types: ['PROMOTION'], promos: [{ kind: 'AMOUNT_OFF' as const, value: 'IDR 99,999 nett/pax', conditions: 'Now to December 15th Only IDR 99,999 nett/pax' }] };
  assert.strictEqual(card(e), 'Promo: IDR 99,999 nett/pax');
});

test('a promotion window with an ordinary promo and a ticket cue that does not match the value', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], ticketPrices: ['Rp 88.888 (Early Bird)'], promos: [{ kind: 'OTHER', value: 'Rp 12.345', conditions: '' }] }), null);
  assert.strictEqual(card({ types: ['PROMOTION'], ticketPrices: ['Rp 88.888'], promos: [{ kind: 'OTHER', value: 'Rp 88.888' }] }), null);
});

test('a price hook of a PROMOTION event becomes the highlight; a bare price is not a hook; the hook is only for PROMOTION', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'OTHER', value: 'Mulai dari 22K' }] }), 'Mulai dari 22K');
  assert.strictEqual(card({ types: ['PROMOTION'], ticketPrices: ['Cuma Rp11.000'] }), 'Hanya Rp11.000');
  assert.strictEqual(card({ types: ['PROMOTION'], ticketPrices: ['Rp10.000 ALL DAY'] }), 'Mulai dari Rp10.000');
  assert.strictEqual(card({ types: ['PROMOTION'], ticketPrices: ['Rp 50.000'] }), null);
  assert.strictEqual(card({ types: ['SEMINAR'], ticketPrices: ['Mulai dari Rp 50.000'] }), null);
  assert.strictEqual(card({ types: ['PROMOTION'], ticketPrices: ['Mulai dari Gratis'] }), null);
});

test('a real discount still wins over a price hook', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: '50%' }], ticketPrices: ['Mulai dari 22K'] }), 'Diskon: 50%');
});

test('degrees after the first comma are always removed, also when the name fits', () => {
  assert.strictEqual(card({ types: ['SEMINAR'], performers: ['Ust. Budi Santoso, M.Ag., Ph.D.'] }), 'Pembicara: Ust. Budi Santoso');
  assert.strictEqual(card({ types: ['SEMINAR'], performers: ['Dr. H. Faisal Pratama, S.Ag., M.Ag.', 'Sunaryo', 'Hasan Wijaya'] }), 'Pembicara (3): Dr. H. Faisal Pratama, Sunaryo, Hasan Wijaya');
  assert.strictEqual(card({ types: ['SEMINAR'], performers: ['Siti Rahmah, S.Psi'] }), 'Pembicara: Siti Rahmah');
  assert.strictEqual(card({ types: ['SEMINAR'], performers: ['Ab, Cd'] }), 'Pembicara: Ab, Cd');
  assert.strictEqual(card({ types: ['SEMINAR'], performers: ['Budi Santoso, Jakarta Selatan'] }), 'Pembicara: Budi Santoso, Jakarta Selatan');
});

// ---- list format
test('list format: one value no count, equal values one value, no composed text has + and a digit', () => {
  assert.strictEqual(card({ types: ['PERFORMANCE'], performers: ['Band A', 'Band A'] }), 'Penampil: Band A');
  assert.strictEqual(card({ inclusions: ['Kaos'] }), 'Termasuk: Kaos');
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: '50%' }] }), 'Diskon: 50%');
  const many = detail({ types: ['PERFORMANCE'], performers: ['A', 'B', 'C', 'D', 'E', 'F'], inclusions: ['x', 'y', 'z', 'w'] });
  for (const item of many) assert.ok(!/\+\d/.test(item), item);
  assert.strictEqual(many[0], 'Penampil (6): A, B, C, D, E, F');
});

test('list format: a label word at the start of a value is dropped only from the values that start with it', () => {
  assert.strictEqual(card({ prizes: [{ kind: 'MONEY', value: 'Hadiah Rp5 juta' }] }), 'Hadiah Rp5 juta');
  assert.strictEqual(card({ prizes: [{ kind: 'MONEY', value: 'Hadiah Rp5 juta' }, { kind: 'MONEY', value: 'Hadiah Rp3 juta' }] }), 'Hadiah (2): Rp5 juta, Rp3 juta');
  assert.strictEqual(card({ prizes: [{ kind: 'MONEY', value: 'Hadiah Rp5 juta' }, { kind: 'MONEY', value: 'Rp3 juta' }] }), 'Hadiah (2): Rp5 juta, Rp3 juta');
  assert.strictEqual(card({ prizes: [{ kind: 'MONEY', value: 'Hadiah' }, { kind: 'MONEY', value: 'Rp3 juta' }] }), 'Hadiah (2): Rp3 juta, Hadiah');
  assert.strictEqual(card({ prizes: [{ kind: 'MONEY', value: 'Hadiah Rp5 juta' }, { kind: 'MONEY', value: 'Rp5 juta' }] }), 'Hadiah: Rp5 juta');
  assert.strictEqual(card({ types: ['SEMINAR'], performers: ['Pembicara: Rina', 'Sari'] }), 'Pembicara (2): Rina, Sari');
});

test('a price hook and free entry never carry a count', () => {
  assert.strictEqual(card({ types: ['PROMOTION'], promos: [{ kind: 'OTHER', value: 'Mulai dari 22K' }, { kind: 'OTHER', value: 'Mulai dari 30K' }] }), 'Mulai dari 22K');
  assert.strictEqual(card({ types: ['FESTIVAL'], isFree: true }), 'Gratis masuk');
});

// ---- ladder head
test('ladder head: two or more variant tiers form the tier list first', () => {
  const tiers = [
    { label: '3K', kind: 'VARIANT' as const, audience: 'PUBLIC' },
    { label: '5K', kind: 'VARIANT' as const, audience: 'PUBLIC' },
    { label: '10K', kind: 'VARIANT' as const, audience: 'PUBLIC' },
  ];
  const e = facts({ types: ['COMPETITION'], tiers, prizes: [{ kind: 'MONEY', value: 'Rp 1 juta' }] });
  assert.deepStrictEqual(composeHighlight(e, 'detail'), ['Pilihan (3): 3K, 5K, 10K', 'Hadiah: Rp 1 juta']);
  assert.strictEqual(composeHighlight(e, 'card'), 'Pilihan (3): 3K, 5K, 10K');
});

test('ladder head: one variant tier, time-window tiers, other tiers, vendor and sponsor tiers never form an item', () => {
  const v = (label: string, audience = 'PUBLIC') => ({ label, kind: 'VARIANT' as const, audience });
  assert.strictEqual(card({ tiers: [v('3K')] }), null);
  assert.strictEqual(card({ tiers: [v('3K'), v('5K', 'VENDOR')] }), null);
  assert.strictEqual(card({ tiers: [v('3K'), v('5K', 'SPONSOR')] }), null);
  assert.strictEqual(card({ tiers: [{ label: 'Early', kind: 'TIME_WINDOW', audience: 'PUBLIC' }, { label: 'Late', kind: 'TIME_WINDOW', audience: 'PUBLIC' }] }), null);
  assert.strictEqual(card({ tiers: [{ label: 'A', kind: 'OTHER', audience: 'PUBLIC' }, { label: 'B', kind: 'OTHER', audience: 'PUBLIC' }] }), null);
  assert.strictEqual(card({ tiers: [v('3K'), v('3K')] }), 'Pilihan: 3K');
});

const item = (title: string, startDate: string, hasSpeakers = false) => ({ title, startDate, hasSpeakers });

test('ladder head: three named items within 7 days form the programme item, in date order', () => {
  const programmeItems = [item('Opening Concert', '2027-03-03'), item('Talk Show', '2027-03-01'), item('Closing Night', '2027-03-08')];
  assert.deepStrictEqual(detail({ programmeItems }), ['Program (3): Talk Show, Opening Concert, Closing Night']);
});

test('ladder head: three items 9 days apart form nothing; two without speakers form nothing; two with speakers do', () => {
  assert.strictEqual(card({ programmeItems: [item('A', '2027-03-01'), item('B', '2027-03-05'), item('C', '2027-03-10')] }), null);
  assert.strictEqual(card({ programmeItems: [item('A', '2027-03-01'), item('B', '2027-03-02')] }), null);
  assert.strictEqual(card({ programmeItems: [item('A', '2027-03-01', true), item('B', '2027-03-02')] }), null);
  assert.strictEqual(card({ programmeItems: [item('Panel A', '2027-03-01', true), item('Panel B', '2027-03-02', true)] }), 'Program (2): Panel A, Panel B');
  assert.strictEqual(card({ programmeItems: [item('Panel A', '2027-03-01', true), item('Panel B', '2027-03-20', true)] }), null);
  assert.strictEqual(card({ programmeItems: [item('Panel A', '2027-03-01', true)] }), null);
  assert.strictEqual(card({ programmeItems: [] }), null);
});

test('ladder head: the 7-day window decides which items are "such items"; an item far outside it is not named (AC 7(b))', () => {
  // Three items in one week plus one 20 days later: the three form the item, the far one is left out.
  assert.strictEqual(
    card({ programmeItems: [item('A', '2027-03-01'), item('B', '2027-03-03'), item('C', '2027-03-06'), item('D', '2027-03-21')] }),
    'Program (3): A, B, C'
  );
  // Two speaker items within a week plus a far third (no speakers): the two form the item.
  assert.strictEqual(
    card({ programmeItems: [item('Panel A', '2027-03-01', true), item('Panel B', '2027-03-04', true), item('Closing', '2027-03-25')] }),
    'Program (2): Panel A, Panel B'
  );
  // A far first item does not hide the later cluster, and the larger window wins over a smaller qualifying one.
  assert.strictEqual(
    card({ programmeItems: [item('Early', '2027-02-01'), item('P', '2027-03-01', true), item('Q', '2027-03-02', true), item('R', '2027-03-20'), item('S', '2027-03-21'), item('T', '2027-03-22')] }),
    'Program (3): R, S, T'
  );
  // Two windows of the same size: the earliest wins.
  assert.strictEqual(
    card({ programmeItems: [item('A', '2027-03-01'), item('B', '2027-03-02'), item('C', '2027-03-03'), item('D', '2027-04-01'), item('E', '2027-04-02'), item('F', '2027-04-03')] }),
    'Program (3): A, B, C'
  );
});

test('ladder head: day and session labels are removed, an item left empty is not named, same date keeps input order', () => {
  const programmeItems = [item('Day 1 - Opening', '2027-03-01'), item('Hari ke-2: Seminar', '2027-03-01'), item('Sesi 3', '2027-03-01'), item('Closing Session 4', '2027-03-02')];
  assert.strictEqual(card({ programmeItems }), 'Program (3): Opening, Seminar, Closing');
});

test('ladder head: tier list comes before the programme item when both apply', () => {
  const tiers = [{ label: '3K', kind: 'VARIANT' as const, audience: 'PUBLIC' }, { label: '5K', kind: 'VARIANT' as const, audience: 'PUBLIC' }];
  const programmeItems = [item('Panel A', '2027-03-01', true), item('Panel B', '2027-03-02', true)];
  assert.deepStrictEqual(detail({ tiers, programmeItems, types: ['SEMINAR'], performers: ['Rina'] }), ['Pilihan (2): 3K, 5K', 'Program (2): Panel A, Panel B', 'Pembicara: Rina']);
});

// ---- card equals the first detail item
test('property: for every fact set, card equals the first detail item or null', () => {
  const typeSets = [[], ['COMPETITION'], ['PROMOTION'], ['SEMINAR'], ['WORKSHOP'], ['MARKET'], ['PERFORMANCE', 'FESTIVAL'], ['CIVIC']];
  const performerSets = [[], ['Band A'], ['A', 'B', 'C']];
  const prizeSets = [[], [{ kind: 'MONEY' as const, value: 'Rp 5 juta', isTotal: true }], [{ kind: 'CERTIFICATE' as const, value: 'e-sertifikat' }]];
  const promoSets = [[], [{ kind: 'PERCENT_OFF' as const, value: '20%' }], [{ kind: 'OTHER' as const, value: 'Mulai dari 22K' }]];
  const inclusionSets = [[], ['Kaos'], ['Bahan', 'Sertifikat']];
  const freeFlags = [null, true, false];
  const priceSets = [[], ['Gratis'], ['Rp 50.000']];
  const tierSets = [[], [{ label: '3K', kind: 'VARIANT' as const, audience: 'PUBLIC' }, { label: '5K', kind: 'VARIANT' as const, audience: 'PUBLIC' }]];
  const programmeSets = [[], [item('A', '2027-03-01', true), item('B', '2027-03-02', true)]];
  let count = 0;
  for (const types of typeSets)
    for (const performers of performerSets)
      for (const prizes of prizeSets)
        for (const promos of promoSets)
          for (const inclusions of inclusionSets)
            for (const isFree of freeFlags)
              for (const ticketPrices of priceSets)
                for (const tiers of tierSets)
                  for (const programmeItems of programmeSets) {
                    const f = facts({ types, performers, prizes, promos, inclusions, isFree, ticketPrices, tiers, programmeItems });
                    assert.strictEqual(composeHighlight(f, 'card'), composeHighlight(f, 'detail')[0] ?? null);
                    count += 1;
                  }
  assert.ok(count > 1000);
});

test('a NULL-facts event composes without error', () => {
  assert.strictEqual(card({ isFree: null, prizes: [], promos: [], inclusions: [] }), null);
});

test('the overload with a union mode returns the card text or the list', () => {
  const mode = 'card' as 'card' | 'detail';
  assert.strictEqual(composeHighlight(facts({ isFree: true, types: ['MARKET'] }), mode), 'Gratis masuk');
});

test('parseAmount: a dot or comma with one or two digits before a unit is a decimal point (code review 2026-12-13)', () => {
  assert.strictEqual(parseAmount('1.5 juta'), 1500000);
  assert.strictEqual(parseAmount('2.5 jt'), 2500000);
  assert.strictEqual(parseAmount('10.50 juta'), 10500000);
  assert.strictEqual(parseAmount('1.500 ribu'), 1500000, 'three digits after the dot are a thousands separator');
});

test('a price that says free but names another amount is a price, not free (code review 2026-12-13)', () => {
  // `isFree` alone says free; a stated price beside it contradicts it and the free wording is not used.
  const withPrice = (price: string) => card({ types: ['FESTIVAL'], isFree: true, ticketPrices: [price] });
  assert.strictEqual(withPrice('Gratis'), 'Gratis masuk');
  assert.strictEqual(withPrice('Rp 0'), 'Gratis masuk');
  assert.notStrictEqual(withPrice('0.5 USD'), 'Gratis masuk');
  assert.notStrictEqual(withPrice('Rp 0 - 50.000'), 'Gratis masuk');
});

test('a promo is ranked by the first amount it names, not by every digit joined (code review 2026-12-13)', () => {
  const result = card({
    types: ['PROMOTION'],
    promos: [
      { kind: 'PERCENT_OFF', value: '50% off min. belanja 100K' },
      { kind: 'PERCENT_OFF', value: '60%' },
    ],
  });
  assert.strictEqual(result, 'Diskon (2): 60%, 50% off min. belanja 100K', 'the 60% promo ranks first (60 > 50, never 50100)');
  // Two promos with no number rank 0 and 0: composing must not throw (the amount of a promo without a number is 0).
  assert.doesNotThrow(() => card({ types: ['PROMOTION'], promos: [{ kind: 'PERCENT_OFF', value: 'diskon' }, { kind: 'PERCENT_OFF', value: 'potongan' }] }));
});

// Story 11.25, Task 12 (owner decision HA): the kind of each detail item.
test('composeHighlightEntries: texts and order equal composeHighlight detail for every event type', () => {
  const rich = {
    prizes: [{ kind: 'MONEY' as const, value: 'Rp 5 juta' }],
    promos: [{ kind: 'PERCENT_OFF' as const, value: '20% off' }],
    inclusions: ['Kaos'],
    isFree: true,
    performers: ['Alpha Band'],
    ticketPrices: ['Mulai dari Rp 50.000'],
  };
  for (const type of Object.keys(TYPE_RULES)) {
    const e = facts({ types: [type], ...rich });
    assert.deepStrictEqual(composeHighlightEntries(e).map((x) => x.text), composeHighlight(e, 'detail'), type);
  }
  const tiers = [
    { label: '3K', kind: 'VARIANT' as const, audience: 'PUBLIC' },
    { label: '5K', kind: 'VARIANT' as const, audience: 'PUBLIC' },
  ];
  const item = (title: string, startDate: string) => ({ title, startDate, hasSpeakers: false });
  const e = facts({ types: ['COMPETITION'], tiers, programmeItems: [item('Sesi A', '2027-03-01'), item('Sesi B', '2027-03-02'), item('Sesi C', '2027-03-03')], ...rich });
  assert.deepStrictEqual(composeHighlightEntries(e).map((x) => x.text), composeHighlight(e, 'detail'));
});

test('composeHighlightEntries: the kind follows the ladder head and the rung', () => {
  const tiers = [
    { label: '3K', kind: 'VARIANT' as const, audience: 'PUBLIC' },
    { label: '5K', kind: 'VARIANT' as const, audience: 'PUBLIC' },
  ];
  const item = (title: string, startDate: string) => ({ title, startDate, hasSpeakers: false });
  const e = facts({
    types: ['COMPETITION'],
    tiers,
    programmeItems: [item('Sesi A', '2027-03-01'), item('Sesi B', '2027-03-02'), item('Sesi C', '2027-03-03')],
    prizes: [{ kind: 'MONEY', value: 'Rp 1 juta' }],
    isFree: true,
    promos: [{ kind: 'PERCENT_OFF', value: '10% off' }],
    inclusions: ['Voucher'],
  });
  assert.deepStrictEqual(composeHighlightEntries(e).map((x) => x.kind), ['TIERS', 'PROGRAMME', 'PRIZE', 'FREE', 'INCLUSIONS', 'PROMO']);
  const perf = facts({ types: ['PERFORMANCE'], performers: ['Alpha Band'], ticketPrices: ['Mulai dari Rp 50.000'], inclusions: ['Kaos'] });
  assert.deepStrictEqual(composeHighlightEntries(perf).map((x) => x.kind), ['PERFORMERS', 'INCLUSIONS']);
  const hook = facts({ types: ['PROMOTION'], promos: [{ kind: 'OTHER', value: 'Mulai dari Rp 25.000' }] });
  assert.ok(composeHighlightEntries(hook).some((x) => x.kind === 'PRICE_HOOK'));
  assert.deepStrictEqual(composeHighlightEntries(facts()), []);
  assert.deepStrictEqual([...HIGHLIGHT_KINDS], ['TIERS', 'PROGRAMME', 'PRIZE', 'PERFORMERS', 'PROMO', 'FREE', 'PRICE_HOOK', 'INCLUSIONS']);
});

// ---- Story 11.27: the ACTIVITY row (fictional fixtures)
const PIN_FACTS: Partial<HighlightFacts> = {
  prizes: [{ kind: 'MONEY', value: 'Rp 10.000.000', isTotal: true }, { kind: 'DOORPRIZE', value: 'Sepeda' }, { kind: 'ITEM', value: 'Trofi' }],
  promos: [{ kind: 'PERCENT_OFF', value: '20%' }],
  inclusions: ['Jersey', 'Voucher kuliner'],
  isFree: true,
  performers: ['Mia', 'Ari'],
};
const PINNED_OUTPUT: Record<string, { card: string; detail: string[] }> = {
  PROMOTION: { card: 'Diskon: 20%', detail: ['Diskon: 20%', 'Total hadiah: Rp 10.000.000', 'Gratis (2): Jersey, Voucher kuliner', 'Gratis', 'Bintang tamu (2): Mia, Ari'] },
  COMPETITION: { card: 'Total hadiah: Rp 10.000.000', detail: ['Total hadiah: Rp 10.000.000', 'Pendaftaran gratis', 'Peserta dapat: Voucher kuliner', 'Diskon: 20%'] },
  PERFORMANCE: { card: 'Penampil (2): Mia, Ari', detail: ['Penampil (2): Mia, Ari', 'Diskon: 20%', 'Gratis masuk', 'Total hadiah: Rp 10.000.000', 'Termasuk (2): Jersey, Voucher kuliner'] },
  SEMINAR: { card: 'Pembicara (2): Mia, Ari', detail: ['Pembicara (2): Mia, Ari', 'Dapat (2): Jersey, Voucher kuliner', 'Gratis', 'Diskon: 20%', 'Total hadiah: Rp 10.000.000'] },
  WORKSHOP: { card: 'Sudah termasuk (2): Jersey, Voucher kuliner', detail: ['Sudah termasuk (2): Jersey, Voucher kuliner', 'Instruktur (2): Mia, Ari', 'Gratis', 'Diskon: 20%', 'Doorprize: Sepeda'] },
  FUNDRAISER: { card: 'Penampil (2): Mia, Ari', detail: ['Penampil (2): Mia, Ari', 'Total hadiah: Rp 10.000.000', 'Termasuk (2): Jersey, Voucher kuliner', 'Diskon: 20%', 'Gratis masuk'] },
  FESTIVAL: { card: 'Lineup (2): Mia, Ari', detail: ['Lineup (2): Mia, Ari', 'Gratis masuk', 'Diskon: 20%', 'Total hadiah: Rp 10.000.000', 'Termasuk (2): Jersey, Voucher kuliner'] },
  EXHIBITION: { card: 'Gratis masuk', detail: ['Gratis masuk', 'Seniman (2): Mia, Ari', 'Diskon: 20%', 'Termasuk (2): Jersey, Voucher kuliner', 'Doorprize: Sepeda'] },
  MARKET: { card: 'Gratis masuk', detail: ['Gratis masuk', 'Diskon: 20%', 'Total hadiah: Rp 10.000.000', 'Hiburan (2): Mia, Ari', 'Termasuk (2): Jersey, Voucher kuliner'] },
  CIVIC: { card: 'Gratis', detail: ['Gratis', 'Narasumber (2): Mia, Ari', 'Dapat (2): Jersey, Voucher kuliner'] },
  GATHERING: { card: 'Gratis masuk', detail: ['Gratis masuk', 'Bersama (2): Mia, Ari', 'Total hadiah: Rp 10.000.000', 'Diskon: 20%', 'Termasuk (2): Jersey, Voucher kuliner'] },
  OTHER: { card: 'Total hadiah: Rp 10.000.000', detail: ['Total hadiah: Rp 10.000.000', 'Diskon: 20%', 'Penampil (2): Mia, Ari', 'Gratis', 'Termasuk (2): Jersey, Voucher kuliner'] },
};

test('Story 11.27: every type that existed before ACTIVITY composes the same output (pinned)', () => {
  for (const [type, expected] of Object.entries(PINNED_OUTPUT)) {
    assert.strictEqual(card({ ...PIN_FACTS, types: [type] }), expected.card, `${type} card`);
    assert.deepStrictEqual(detail({ ...PIN_FACTS, types: [type] }), expected.detail, `${type} detail`);
  }
  // ACTIVITY (Story 11.27) and PUBLIC_SERVICE (Story 11.39) are the two types this table does not pin; each has its own tests.
  assert.strictEqual(Object.keys(PINNED_OUTPUT).length, TYPE_PRECEDENCE.length - 2);
});

test('Story 11.27: ACTIVITY precedence sits after COMPETITION and before PERFORMANCE', () => {
  assert.deepStrictEqual([...TYPE_PRECEDENCE], ['PROMOTION', 'COMPETITION', 'ACTIVITY', 'PERFORMANCE', 'SEMINAR', 'WORKSHOP', 'FUNDRAISER', 'FESTIVAL', 'EXHIBITION', 'MARKET', 'CIVIC', 'GATHERING', 'PUBLIC_SERVICE', 'OTHER']);
  assert.strictEqual(ruleTypeOf(['ACTIVITY', 'PERFORMANCE']), 'ACTIVITY');
  assert.strictEqual(ruleTypeOf(['ACTIVITY', 'COMPETITION']), 'COMPETITION');
  assert.strictEqual(ruleTypeOf(['ACTIVITY', 'PROMOTION']), 'PROMOTION');
  assert.deepStrictEqual(TYPE_RULES.ACTIVITY, { ladder: ['inclusions', 'prize', 'free', 'promo', 'performers'], people: 'Bersama', free: 'Gratis', includes: 'Peserta dapat', prizeRank: { DOORPRIZE: 4, ITEM: 3, MONEY: 2 } });
});

test('Story 11.27 ACTIVITY: what participants receive leads, then doorprize, then free', () => {
  assert.strictEqual(card({ types: ['ACTIVITY'], inclusions: ['Jersey', 'Medali'], isFree: true }), 'Peserta dapat (2): Jersey, Medali');
  assert.deepStrictEqual(detail({ types: ['ACTIVITY'], inclusions: ['Jersey'], prizes: [{ kind: 'DOORPRIZE', value: 'Sepeda' }], isFree: true, performers: ['Instruktur Mia'] }), ['Peserta dapat: Jersey', 'Doorprize: Sepeda', 'Gratis', 'Bersama: Instruktur Mia']);
});

test('Story 11.27 ACTIVITY: only a doorprize; free; nothing', () => {
  assert.strictEqual(card({ types: ['ACTIVITY'], prizes: [{ kind: 'DOORPRIZE', value: 'Sepeda' }] }), 'Doorprize: Sepeda');
  assert.strictEqual(card({ types: ['ACTIVITY'], isFree: true }), 'Gratis');
  assert.strictEqual(card({ types: ['ACTIVITY'] }), null);
});

test('Story 11.27: typed ACTIVITY and COMPETITION, the competition row wins', () => {
  const both: Partial<HighlightFacts> = { types: ['ACTIVITY', 'COMPETITION'], inclusions: ['Jersey', 'Voucher kuliner'], prizes: [{ kind: 'MONEY', value: 'Rp 5.000.000', isTotal: true }] };
  assert.deepStrictEqual(detail(both), detail({ ...both, types: ['COMPETITION'] }));
  assert.strictEqual(card(both), 'Total hadiah: Rp 5.000.000');
});

// ---- Story 11.39: PUBLIC_SERVICE (gate A-1: ladder free, inclusions; precedence right before OTHER)
// Recorded from the composer as it was BEFORE Story 11.39, for every type that existed: [card, detail, card with no prize, promo or free flag].
const RECORDED_BEFORE_11_39: Record<string, [string | null, string[], string | null]> = {
  PROMOTION: ['Diskon: 20%', ['Diskon: 20%', 'Hadiah: Rp 1.000.000', 'Gratis: Kaos', 'Gratis', 'Bintang tamu: Band X'], 'Gratis: Kaos'],
  COMPETITION: ['Hadiah: Rp 1.000.000', ['Hadiah: Rp 1.000.000', 'Pendaftaran gratis', 'Diskon: 20%'], null],
  ACTIVITY: ['Peserta dapat: Kaos', ['Peserta dapat: Kaos', 'Hadiah: Rp 1.000.000', 'Gratis', 'Diskon: 20%', 'Bersama: Band X'], 'Peserta dapat: Kaos'],
  PERFORMANCE: ['Penampil: Band X', ['Penampil: Band X', 'Diskon: 20%', 'Gratis masuk', 'Hadiah: Rp 1.000.000', 'Termasuk: Kaos'], 'Penampil: Band X'],
  SEMINAR: ['Pembicara: Band X', ['Pembicara: Band X', 'Dapat: Kaos', 'Gratis', 'Diskon: 20%', 'Hadiah: Rp 1.000.000'], 'Pembicara: Band X'],
  WORKSHOP: ['Sudah termasuk: Kaos', ['Sudah termasuk: Kaos', 'Instruktur: Band X', 'Gratis', 'Diskon: 20%'], 'Sudah termasuk: Kaos'],
  FUNDRAISER: ['Penampil: Band X', ['Penampil: Band X', 'Hadiah: Rp 1.000.000', 'Termasuk: Kaos', 'Diskon: 20%', 'Gratis masuk'], 'Penampil: Band X'],
  FESTIVAL: ['Lineup: Band X', ['Lineup: Band X', 'Gratis masuk', 'Diskon: 20%', 'Hadiah: Rp 1.000.000', 'Termasuk: Kaos'], 'Lineup: Band X'],
  EXHIBITION: ['Gratis masuk', ['Gratis masuk', 'Seniman: Band X', 'Diskon: 20%', 'Termasuk: Kaos'], 'Seniman: Band X'],
  MARKET: ['Gratis masuk', ['Gratis masuk', 'Diskon: 20%', 'Hadiah: Rp 1.000.000', 'Hiburan: Band X', 'Termasuk: Kaos'], 'Hiburan: Band X'],
  CIVIC: ['Gratis', ['Gratis', 'Narasumber: Band X', 'Dapat: Kaos'], 'Narasumber: Band X'],
  GATHERING: ['Gratis masuk', ['Gratis masuk', 'Bersama: Band X', 'Hadiah: Rp 1.000.000', 'Diskon: 20%', 'Termasuk: Kaos'], 'Bersama: Band X'],
  OTHER: ['Hadiah: Rp 1.000.000', ['Hadiah: Rp 1.000.000', 'Diskon: 20%', 'Penampil: Band X', 'Gratis', 'Termasuk: Kaos'], 'Penampil: Band X'],
  "NONE": ['Hadiah: Rp 1.000.000', ['Hadiah: Rp 1.000.000', 'Diskon: 20%', 'Penampil: Band X', 'Gratis', 'Termasuk: Kaos'], 'Penampil: Band X'],
};
const RICH = { prizes: [{ kind: 'MONEY' as const, value: 'Rp 1.000.000' }], promos: [{ kind: 'PERCENT_OFF' as const, value: '20%' }], inclusions: ['Kaos'], isFree: true, performers: ['Band X'] };

test('PUBLIC_SERVICE changes the output of no existing type (every type pinned to its recorded output)', () => {
  assert.deepStrictEqual(new Set(Object.keys(RECORDED_BEFORE_11_39)), new Set([...TYPE_PRECEDENCE.filter((t) => t !== 'PUBLIC_SERVICE'), 'NONE']));
  for (const [type, [cardOut, detailOut, bareOut]] of Object.entries(RECORDED_BEFORE_11_39)) {
    const types = type === 'NONE' ? [] : [type];
    assert.strictEqual(card({ ...RICH, types }), cardOut, type);
    assert.deepStrictEqual(detail({ ...RICH, types }), detailOut, type);
    assert.strictEqual(card({ inclusions: ['Kaos'], performers: ['Band X'], types }), bareOut, type);
  }
});

test('PUBLIC_SERVICE: the row is free, then what is included; no prize or performer headlines a notice', () => {
  assert.strictEqual(TYPE_PRECEDENCE.at(-1), 'OTHER');
  assert.strictEqual(TYPE_PRECEDENCE.at(-2), 'PUBLIC_SERVICE');
  assert.strictEqual(card({ types: ['PUBLIC_SERVICE'], isFree: true, inclusions: ['Layanan A'] }), 'Gratis');
  assert.strictEqual(card({ types: ['PUBLIC_SERVICE'], inclusions: ['Layanan A'] }), 'Termasuk: Layanan A');
  assert.strictEqual(card({ types: ['PUBLIC_SERVICE'], prizes: [{ kind: 'MONEY', value: 'Rp 1.000.000' }], performers: ['Tokoh X'] }), null);
  assert.deepStrictEqual(detail({ types: ['PUBLIC_SERVICE'], isFree: true, inclusions: ['Layanan A'] }), ['Gratis', 'Termasuk: Layanan A']);
});

test('PUBLIC_SERVICE together with another type: PROMOTION wins (the promotion row), OTHER loses (the new row wins)', () => {
  assert.strictEqual(ruleTypeOf(['PROMOTION', 'PUBLIC_SERVICE']), 'PROMOTION');
  assert.strictEqual(ruleTypeOf(['PUBLIC_SERVICE', 'PROMOTION']), 'PROMOTION');
  assert.strictEqual(ruleTypeOf(['OTHER', 'PUBLIC_SERVICE']), 'PUBLIC_SERVICE');
  assert.strictEqual(ruleTypeOf(['CIVIC', 'PUBLIC_SERVICE']), 'CIVIC');
  assert.strictEqual(card({ types: ['PROMOTION', 'PUBLIC_SERVICE'], promos: [{ kind: 'PERCENT_OFF', value: '20%' }], isFree: true }), 'Diskon: 20%');
  assert.strictEqual(card({ types: ['OTHER', 'PUBLIC_SERVICE'], isFree: true, prizes: [] }), 'Gratis');
});
