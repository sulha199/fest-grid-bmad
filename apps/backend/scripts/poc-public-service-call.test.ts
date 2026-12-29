import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { events, posts, postAccountAssociations, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { DedupReviewRoleError } from '../src/lib/events/dedup-review-errors.js';
import { assertRoleBypassesRls, runInReadOnlyTransaction } from '../src/lib/events/dedup-review-export.js';
import { POST_CALL_S_SYSTEM, POST_CALL_X_SYSTEM, buildPostCallSchemaS, buildPostCallSchemaX, postCallMaxOutputTokens } from '../src/lib/ai-processor/post-extraction-prompts.js';
import { EXTRACTION_FROZEN_MODEL, PLACEHOLDER_EVENT_NAMES } from '../src/lib/ai-processor/extraction-fingerprints.js';
import { fingerprintOf } from '../src/lib/ai-processor/extraction-fingerprint-check.js';
import { RefusalError, UsageError, seededRandom } from './measure-core-name-dedup.js';
import * as P from './poc-public-service-call.js';

// Story 11.38: the read-only public-service measurement. Pure tests need no database; the integration test uses the local database with
// fictional fixtures (a marker string in every caption, name and URL; dates in 2090 and 2020) and a fixed `now`. No test calls Gemini: the
// model is a stub function, and a source scan fails the file if the script imports a client at module load.
assertLocalDatabase();

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const NOW = new Date('2090-06-05T00:00:00.000Z');
const MARK = 'zqmark38';

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Helpers                                                                                                                         */
/* ------------------------------------------------------------------------------------------------------------------------------ */

function postRow(id: string, caption: string, eventNames: string[] = [`Fixture Event ${id}`], types: string[] = []): P.PostRow {
  return { id, url: `https://example.test/p/${MARK}-${id}`, caption, events: eventNames.map((name) => ({ name, types })) };
}

/** A pool: `perGroup` posts that carry the first term of each candidate group in the caption, plus plain posts of each control stratum. */
function pool(o: { perGroup?: number; civic?: number; promotion?: number; other?: number; excluded?: number } = {}): P.PostRow[] {
  const rows: P.PostRow[] = [];
  const sample: Record<string, string> = { sim: 'SIM', road: 'penutupan jalan', tax: 'pajak kendaraan', toll: 'tol', operator: 'Telkomsel', utility: 'PLN' };
  for (const [group, term] of Object.entries(sample)) {
    for (let i = 0; i < (o.perGroup ?? 10); i += 1) rows.push(postRow(`${group}-${String(i).padStart(2, '0')}`, `Fixture notice ${term} number ${i}`));
  }
  for (let i = 0; i < (o.civic ?? 10); i += 1) rows.push(postRow(`civic-${String(i).padStart(2, '0')}`, `Fixture civic gathering ${i}`, undefined, ['CIVIC', 'GATHERING']));
  for (let i = 0; i < (o.promotion ?? 10); i += 1) rows.push(postRow(`promo-${String(i).padStart(2, '0')}`, `Fixture sale ${i}`, undefined, ['PROMOTION']));
  for (let i = 0; i < (o.other ?? 10); i += 1) rows.push(postRow(`other-${String(i).padStart(2, '0')}`, `Fixture concert ${i}`, undefined, ['PERFORMANCE']));
  for (let i = 0; i < (o.excluded ?? 3); i += 1) rows.push(postRow(`excl-${i}`, `Fixture misc ${i}`, undefined, ['OTHER']));
  return rows;
}

const sha = (text: string) => crypto.createHash('sha256').update(text).digest('hex');
const marked = (lines: string[]) => lines.join('\n').includes(MARK);

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Keyword lists                                                                                                                   */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('the two keyword lists hold exactly the owner terms; the G4 list is a subset by construction', () => {
  const terms = (list: readonly P.CueGroup[]) => Object.fromEntries(list.map((g) => [g.group, [...g.terms]]));
  assert.deepStrictEqual(terms(P.PUBLIC_SERVICE_G4_CUES), {
    sim: ['SIM'],
    road: ['penutupan jalan', 'jalan ditutup'],
    tax: ['pajak kendaraan', 'pemutihan pajak'],
    toll: ['tol'],
    operator: ['layanan operator'],
    utility: ['pemadaman'],
  });
  assert.deepStrictEqual(terms(P.PUBLIC_SERVICE_CANDIDATE_CUES), {
    sim: ['SIM', 'simkeliling', 'simkel'],
    road: ['penutupan jalan', 'jalan ditutup', 'rekayasa lalu lintas', 'pembukaan jalan', 'jalan dibuka'],
    tax: ['pajak kendaraan', 'pemutihan pajak', 'samsat', 'samsatkeliling', 'diskon pajak'],
    toll: ['tol'],
    operator: ['layanan operator', 'Telkomsel', 'Indosat', 'IM3', 'XL Axiata', 'Smartfren', 'by.U'],
    utility: ['pemadaman', 'PLN', 'PDAM', 'PGN'],
    service: ['pelayanan', 'paspor', 'imigrasi', 'BPJS', 'disdukcapil', 'satlantas', 'dishub'],
  });
  for (const g of P.PUBLIC_SERVICE_G4_CUES) {
    const wide = P.PUBLIC_SERVICE_CANDIDATE_CUES.find((x) => x.group === g.group)!;
    for (const term of g.terms) assert.ok(wide.terms.includes(term), `${g.group}/${term}`);
  }
  assert.deepStrictEqual(P.PUBLIC_SERVICE_G4_CUES.map((g) => g.group), ['sim', 'road', 'tax', 'toll', 'operator', 'utility'], 'the G4 list does not change');
  const all = P.PUBLIC_SERVICE_CANDIDATE_CUES.flatMap((g) => [...g.terms]);
  assert.ok(!all.some((t) => t.toLowerCase() === 'xl'), 'plain XL is deliberately not a term');
  assert.notStrictEqual(P.cueListSha256(P.PUBLIC_SERVICE_G4_CUES), P.cueListSha256(P.PUBLIC_SERVICE_CANDIDATE_CUES));
  assert.strictEqual(P.cueListSha256(P.PUBLIC_SERVICE_G4_CUES), P.cueListSha256(P.PUBLIC_SERVICE_G4_CUES.map((g) => ({ group: g.group, terms: [...g.terms] }))));
});

test('the cue matcher: whole word, case-insensitive, phrase, XL alone matches nothing, XL Axiata does', () => {
  const groups = (text: string) => P.matchCueGroups(text, P.PUBLIC_SERVICE_CANDIDATE_CUES);
  assert.deepStrictEqual(groups('Layanan SIM keliling'), ['sim']);
  assert.deepStrictEqual(groups('sim card promo'), ['sim']);
  assert.deepStrictEqual(groups('simple simulation'), []);
  assert.deepStrictEqual(groups('Tol Cipali dibuka'), ['toll']);
  // owner, 2026-12-25: road opening and tax discount posts join the candidate list
  assert.deepStrictEqual(groups('Pembukaan jalan baru'), ['road']);
  assert.deepStrictEqual(groups('Jalan dibuka kembali'), ['road']);
  assert.deepStrictEqual(groups('Diskon pajak daerah'), ['tax']);
  assert.deepStrictEqual(P.matchCueGroups('Pembukaan jalan, diskon pajak', P.PUBLIC_SERVICE_G4_CUES), [], 'candidate list only');
  assert.deepStrictEqual(groups('tolong bantu, toleransi'), []);
  assert.deepStrictEqual(groups('Penutupan   jalan Sudirman'), ['road']); // a phrase tolerates any run of spaces
  assert.deepStrictEqual(groups('penutupan, jalan ditutup'), ['road']);
  assert.deepStrictEqual(groups('Kaos ukuran XL tersedia'), []);
  assert.deepStrictEqual(groups('Paket XL Axiata hemat'), ['operator']);
  assert.deepStrictEqual(groups('by.U gratis kuota'), ['operator']);
  assert.deepStrictEqual(groups('by-U gratis'), []);
  assert.deepStrictEqual(groups('Diskon PLN dan Telkomsel'), ['operator', 'utility']);
  assert.deepStrictEqual(groups('Samsat keliling, pemutihan pajak'), ['tax']);
  assert.deepStrictEqual(P.matchCueTerms('SIM dan tol', P.PUBLIC_SERVICE_G4_CUES), [
    { group: 'sim', term: 'SIM' },
    { group: 'toll', term: 'tol' },
  ]);
  assert.deepStrictEqual(P.matchCueGroups('Samsat', P.PUBLIC_SERVICE_G4_CUES), [], 'the G4 list does not hold the candidate extras');
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Draws                                                                                                                           */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('postArm and the shuffled index', () => {
  assert.deepStrictEqual([1, 2, 10].map(P.postArm), ['S', 'X', 'X']);
  const sample = P.drawSample(pool(), 5);
  assert.deepStrictEqual(sample.map((s) => s.index), sample.map((_, i) => i + 1));
  // the order carries no group information: the groups are mixed, not candidates first
  const firstControl = sample.findIndex((s) => s.group === 'control');
  const lastCandidate = sample.map((s) => s.group).lastIndexOf('candidate');
  assert.ok(firstControl < lastCandidate);
});

test('drawCandidates: 40, round robin over the six groups, a post once, seeded and deterministic; a shortfall takes all', () => {
  const rows = pool({ perGroup: 10 });
  const drawn = P.drawCandidates(rows, seededRandom(3));
  assert.strictEqual(drawn.length, 40);
  assert.strictEqual(new Set(drawn.map((d) => d.row.id)).size, 40);
  const per = new Map<string, number>();
  for (const d of drawn) per.set(d.cueGroup, (per.get(d.cueGroup) ?? 0) + 1);
  // 40 over six groups round robin: four groups get 7, two get 6 (the first groups of the order get the extra)
  assert.deepStrictEqual([...per.entries()], [['sim', 7], ['road', 7], ['tax', 7], ['toll', 7], ['operator', 6], ['utility', 6]]);
  assert.deepStrictEqual(P.drawCandidates(rows, seededRandom(3)).map((d) => d.row.id), drawn.map((d) => d.row.id));
  assert.notDeepStrictEqual(P.drawCandidates(rows, seededRandom(4)).map((d) => d.row.id), drawn.map((d) => d.row.id));
  // a short group gives its places to the others
  const uneven = [...pool({ perGroup: 0 }), ...pool({ perGroup: 1 }).filter((r) => r.id.startsWith('sim')), ...Array.from({ length: 20 }, (_, i) => postRow(`toll-x${i}`, `Fixture tol ${i}`))];
  const unevenDrawn = P.drawCandidates(uneven, seededRandom(1));
  assert.strictEqual(unevenDrawn.length, 21);
  // fewer than 40 match: all of them
  assert.strictEqual(P.drawCandidates(pool({ perGroup: 2 }), seededRandom(1)).length, 12);
  // a post that matches two groups is drawn once
  const both = [postRow('both', 'Fixture SIM and tol')];
  assert.deepStrictEqual(P.drawCandidates(both, seededRandom(1)).map((d) => [d.row.id, d.cueGroup]), [['both', 'sim']]);
  // the candidate text includes the stored event names
  assert.strictEqual(P.drawCandidates([postRow('named', 'Fixture plain caption', ['Fixture Samsat Keliling'])], seededRandom(1)).length, 1);
});

test('controlStratumOf and drawControls: no keyword, three strata 7/7/6, the shortfall rule, OTHER excluded', () => {
  assert.strictEqual(P.controlStratumOf(postRow('a', 'x', ['e'], ['CIVIC', 'PROMOTION'])), 'civic');
  assert.strictEqual(P.controlStratumOf(postRow('a', 'x', ['e'], ['PROMOTION', 'FESTIVAL'])), 'promotion');
  assert.strictEqual(P.controlStratumOf(postRow('a', 'x', ['e'], ['FESTIVAL'])), 'other');
  assert.strictEqual(P.controlStratumOf(postRow('a', 'x', ['e'], [])), 'other');
  assert.strictEqual(P.controlStratumOf(postRow('a', 'x', ['e'], ['OTHER'])), null);
  assert.strictEqual(P.controlStratumOf({ id: 'm', url: 'u', caption: 'x', events: [{ name: 'a', types: ['PROMOTION'] }, { name: 'b', types: ['CIVIC'] }] }), 'civic');

  const count = (drawn: Array<{ stratum: string }>) => ({ civic: drawn.filter((d) => d.stratum === 'civic').length, promotion: drawn.filter((d) => d.stratum === 'promotion').length, other: drawn.filter((d) => d.stratum === 'other').length });
  assert.deepStrictEqual(count(P.drawControls(pool(), seededRandom(2))), { civic: 7, promotion: 7, other: 6 });
  // a short stratum gives its places to the others in the order civic, promotion, other
  assert.deepStrictEqual(count(P.drawControls(pool({ civic: 2 }), seededRandom(2))), { civic: 2, promotion: 10, other: 8 });
  assert.deepStrictEqual(count(P.drawControls(pool({ promotion: 0 }), seededRandom(2))), { civic: 10, promotion: 0, other: 10 });
  assert.deepStrictEqual(count(P.drawControls(pool({ other: 1 }), seededRandom(2))), { civic: 10, promotion: 9, other: 1 });
  assert.strictEqual(P.drawControls(pool({ civic: 1, promotion: 1, other: 1 }), seededRandom(2)).length, 3);
  const controls = P.drawControls(pool(), seededRandom(2));
  assert.ok(controls.every((c) => P.matchCueGroups(P.candidateText(c.row), P.PUBLIC_SERVICE_CANDIDATE_CUES).length === 0));
  assert.ok(!controls.some((c) => c.row.id.startsWith('excl')));
  // a post that carries a keyword is never a control, whatever its type
  const keyworded = [...pool({ perGroup: 0, civic: 0, promotion: 0, other: 0 }), postRow('civ-kw', 'Fixture PLN notice', ['e'], ['CIVIC'])];
  assert.strictEqual(P.drawControls(keyworded, seededRandom(1)).length, 0);
});

test('fill: keyword candidates short of 40 are topped up from OTHER-typed then CIVIC-typed posts that match no keyword, never a control', () => {
  const rows = [
    ...pool({ perGroup: 1, civic: 40, promotion: 10, other: 10, excluded: 0 }),
    ...Array.from({ length: 5 }, (_, i) => postRow(`fo-${i}`, `Fixture misc ${i}`, undefined, ['OTHER'])),
    postRow('fo-kw', 'Fixture PLN misc', undefined, ['OTHER']),
  ];
  const sample = P.drawSample(rows, 7);
  const cands = sample.filter((s) => s.group === 'candidate');
  const controls = sample.filter((s) => s.group === 'control');
  assert.strictEqual(cands.length, 40);
  assert.strictEqual(cands.filter((c) => c.stratum === 'keyword').length, 7); // six groups + fo-kw
  const fillOther = cands.filter((c) => c.stratum === 'fill-other');
  const fillCivic = cands.filter((c) => c.stratum === 'fill-civic');
  assert.strictEqual(fillOther.length, 5);
  assert.ok(fillOther.every((c) => c.row.id.startsWith('fo-') && c.cueGroup === 'none'));
  assert.strictEqual(fillCivic.length, 28);
  assert.ok(fillCivic.every((c) => c.row.id.startsWith('civic-') && c.cueGroup === 'none'));
  // the controls keep 7/7/6 and no post is both
  assert.deepStrictEqual(['civic', 'promotion', 'other'].map((k) => controls.filter((c) => c.stratum === k).length), [7, 7, 6]);
  assert.strictEqual(new Set(sample.map((s) => s.row.id)).size, sample.length);
  assert.ok(!cands.some((c) => c.stratum.startsWith('fill') && P.matchCueGroups(P.candidateText(c.row), P.PUBLIC_SERVICE_CANDIDATE_CUES).length > 0));
  // deterministic
  assert.deepStrictEqual(P.drawSample([...rows].reverse(), 7).map((s) => [s.row.id, s.stratum]), sample.map((s) => [s.row.id, s.stratum]));
  // no fill when 40 keyword posts exist
  assert.ok(P.drawSample(pool(), 5).every((s) => !s.stratum.startsWith('fill')));
  // OTHER posts first: with few OTHER posts and plenty of CIVIC, every OTHER post is drawn
  assert.ok(fillOther.length === 5);
});

test('the counts file names why a fill post was drawn and still parses', () => {
  const rows = [...pool({ perGroup: 1, civic: 40, promotion: 10, other: 10, excluded: 0 }), ...Array.from({ length: 3 }, (_, i) => postRow(`fo-${i}`, `Fixture misc ${i}`, undefined, ['OTHER']))];
  const f = P.buildSampleFiles(P.drawSample(rows, 9), { seed: 9, generated: NOW, outOfScope: 0 });
  assert.ok(f.counts.includes('	fill-other	') && f.counts.includes('	fill-civic	'));
  const parsed = P.parseCountsFile(f.counts);
  assert.strictEqual(parsed.candidates, 40);
  assert.strictEqual(parsed.rows.filter((r) => r.stratum === 'fill-other').length, 3);
});

test('drawSample is a pure function of the rows and the seed', () => {
  const rows = pool();
  const a = P.drawSample(rows, 11);
  assert.deepStrictEqual(P.drawSample([...rows].reverse(), 11).map((s) => s.row.id), a.map((s) => s.row.id));
  assert.notDeepStrictEqual(P.drawSample(rows, 12).map((s) => s.row.id), a.map((s) => s.row.id));
  assert.strictEqual(a.filter((s) => s.group === 'candidate').length, 40);
  assert.strictEqual(a.filter((s) => s.group === 'control').length, 20);
  assert.strictEqual(new Set(a.map((s) => s.row.id)).size, 60);
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Wordings and requests                                                                                                           */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('replaceOnce throws when the text matches zero or two places', () => {
  assert.strictEqual(P.replaceOnce('a-b-c', '-b-', '+'), 'a+c');
  assert.throws(() => P.replaceOnce('abc', 'x', 'y'), /matched 0 places/);
  assert.throws(() => P.replaceOnce('abab', 'ab', 'y'), /matched 2 places/);
});

test('arm P is the frozen pre-Story-11.39 text and schema byte for byte; A and B differ only by the listed substitutions; nothing shared is mutated', () => {
  const frozen = { s: JSON.stringify(P.buildFrozenPre1139SchemaS()), x: JSON.stringify(P.buildFrozenPre1139SchemaX(['n1', 'n2'])), sText: P.FROZEN_PRE_11_39_S_SYSTEM, xText: P.FROZEN_PRE_11_39_X_SYSTEM };
  const names = ['Event One', 'Event Two'];
  const pS = P.wordingFor('P', 'S', []);
  const pX = P.wordingFor('P', 'X', names);
  assert.strictEqual(pS.systemInstruction, P.FROZEN_PRE_11_39_S_SYSTEM);
  assert.strictEqual(pX.systemInstruction, P.FROZEN_PRE_11_39_X_SYSTEM);
  assert.deepStrictEqual(pS.responseSchema, P.buildFrozenPre1139SchemaS());
  assert.deepStrictEqual(pX.responseSchema, P.buildFrozenPre1139SchemaX(names));

  // A: undo the listed substitutions and the production text comes back
  const aS = P.wordingFor('A', 'S', []);
  const aX = P.wordingFor('A', 'X', names);
  const partS = aS.systemInstruction.slice(aS.systemInstruction.indexOf('PART "public service"'), aS.systemInstruction.indexOf('The six parts'));
  assert.ok(partS.includes('true when this post is an official notice') && partS.includes('ordinary commercial promotion'));
  assert.strictEqual(aS.systemInstruction.replace(partS, '').replace('with six independent parts.', 'with five independent parts.').replace('The six parts', 'The five parts'), P.FROZEN_PRE_11_39_S_SYSTEM);
  const lineX = aX.systemInstruction.split('\n').find((l) => l.startsWith('For each event of the list also return publicService:'))!;
  assert.ok(lineX.includes('ordinary commercial promotion'));
  assert.strictEqual(aX.systemInstruction.replace(`${lineX}\n`, ''), P.FROZEN_PRE_11_39_X_SYSTEM);
  const schemaAS = JSON.parse(JSON.stringify(aS.responseSchema));
  assert.deepStrictEqual(schemaAS.properties.publicService, { type: 'BOOLEAN' });
  assert.strictEqual(schemaAS.required.at(-1), 'publicService');
  delete schemaAS.properties.publicService;
  schemaAS.required.pop();
  assert.deepStrictEqual(schemaAS, P.buildFrozenPre1139SchemaS());
  const schemaAX = JSON.parse(JSON.stringify(aX.responseSchema));
  assert.deepStrictEqual(schemaAX.properties.events.items.properties.publicService, { type: 'BOOLEAN' });
  assert.ok(schemaAX.properties.events.items.required.includes('publicService'));
  delete schemaAX.properties.events.items.properties.publicService;
  schemaAX.properties.events.items.required.pop();
  assert.deepStrictEqual(schemaAX, P.buildFrozenPre1139SchemaX(names));

  // B: the sentence of the seventh value comes out and the production text comes back; the enum gains `inform` last
  for (const [arm, production, built] of [['S', P.FROZEN_PRE_11_39_S_SYSTEM, P.wordingFor('B', 'S', [])] as const, ['X', P.FROZEN_PRE_11_39_X_SYSTEM, P.wordingFor('B', 'X', names)] as const]) {
    const at = built.systemInstruction.indexOf('inform: it is an official notice');
    assert.ok(at > 0, arm);
    const end = built.systemInstruction.indexOf('other: none of these', at);
    assert.strictEqual(built.systemInstruction.slice(0, at) + built.systemInstruction.slice(end), production, arm);
    const modeOf = (schema: { properties: Record<string, { enum?: string[]; items?: { properties: Record<string, { enum?: string[] }> } }> }) =>
      arm === 'S' ? schema.properties.participationMode.enum : schema.properties.events.items!.properties.participationMode.enum;
    assert.deepStrictEqual(modeOf(built.responseSchema), ['compete', 'move', 'enjoy', 'learn', 'spend', 'other', 'inform'], arm);
    assert.ok(!JSON.stringify(built.responseSchema).includes('publicService'));
  }
  assert.ok(!P.wordingFor('A', 'S', []).systemInstruction.includes('inform:'));

  // no mutation of the frozen constants or of the builders' output
  assert.strictEqual(JSON.stringify(P.buildFrozenPre1139SchemaS()), frozen.s);
  assert.strictEqual(JSON.stringify(P.buildFrozenPre1139SchemaX(['n1', 'n2'])), frozen.x);
  assert.strictEqual(P.FROZEN_PRE_11_39_S_SYSTEM, frozen.sText);
  assert.strictEqual(P.FROZEN_PRE_11_39_X_SYSTEM, frozen.xText);
});

test('the frozen snapshot is the pre-Story-11.39 second call: its two fingerprints are the recorded ones (hashed as the ratchet hashes them)', () => {
  const names = [...PLACEHOLDER_EVENT_NAMES];
  assert.strictEqual(fingerprintOf(P.FROZEN_PRE_11_39_S_SYSTEM, JSON.stringify(P.buildFrozenPre1139SchemaS(), null, 1)), '3bd6da4070ff18cb+159dd9255bc2d937');
  assert.strictEqual(fingerprintOf(P.FROZEN_PRE_11_39_X_SYSTEM, JSON.stringify(P.buildFrozenPre1139SchemaX(names), null, 1)), 'fcab594fe65d8479+198d082ed20a5fa7');
});

test('the three wording hashes of the Story 11.38 record are reproduced from the snapshot', () => {
  const hashes = Object.fromEntries(P.describeWordings().map((w) => [w.wording, w.sha256]));
  assert.deepStrictEqual(hashes, {
    P: '001c8b1563098fa11cae0edb2a85f2781dd1574157f924afa66b7948d660646d',
    A: '354985b3f669a6edbab4c9248fee4d9f2e6763ad540729102bf11e97a017ab40',
    B: '2e28269fed3be09b0f8ca4f894674c7b2497aee8a956a2763c1d994b9cdadd20',
  });
});

test('the production second call of Story 11.39 equals arm A built over the snapshot, byte for byte, text and both schemas', () => {
  const names = [...PLACEHOLDER_EVENT_NAMES];
  const aS = P.wordingFor('A', 'S', []);
  const aX = P.wordingFor('A', 'X', names);
  assert.strictEqual(POST_CALL_S_SYSTEM, aS.systemInstruction);
  assert.strictEqual(POST_CALL_X_SYSTEM, aX.systemInstruction);
  assert.strictEqual(JSON.stringify(buildPostCallSchemaS(), null, 1), JSON.stringify(aS.responseSchema, null, 1));
  assert.strictEqual(JSON.stringify(buildPostCallSchemaX(names), null, 1), JSON.stringify(aX.responseSchema, null, 1));
  // and the new field is the last property and the last required name
  assert.strictEqual(Object.keys(buildPostCallSchemaS().properties).at(-1), 'publicService');
  assert.strictEqual(buildPostCallSchemaS().required.at(-1), 'publicService');
  const item = buildPostCallSchemaX(names).properties.events.items;
  assert.strictEqual(Object.keys(item.properties).at(-1), 'publicService');
  assert.strictEqual(item.required.at(-1), 'publicService');
});

test('buildArmRequest: the production request shape for arm S and arm X, the output cap, the frozen model, no location', () => {
  const s = P.buildArmRequest('A', { caption: 'Fixture caption', eventNames: ['Only Event'] });
  assert.strictEqual(s.contents, 'Post caption:\n"Fixture caption"\n\nEvent name:\nOnly Event\n\nLocation items (one JSON per line):\n(none)');
  assert.strictEqual(s.maxOutputTokens, postCallMaxOutputTokens('S', 0));
  assert.strictEqual(s.model, EXTRACTION_FROZEN_MODEL);
  assert.strictEqual(s.responseMimeType, 'application/json');
  const x = P.buildArmRequest('B', { caption: 'Fixture caption', eventNames: ['One', 'Two', 'Three'] });
  assert.strictEqual(x.contents, 'Post caption:\n"Fixture caption"\n\nEvents of this post:\n1. One\n2. Two\n3. Three\n\nLocation items (one JSON per line):\n(none)');
  assert.strictEqual(x.maxOutputTokens, postCallMaxOutputTokens('X', 0));
  assert.deepStrictEqual(x.responseSchema.properties.events.items.properties.event.enum, ['One', 'Two', 'Three']);
  assert.throws(() => P.buildArmRequest('P', { caption: 'c', eventNames: [] }));
});

test('describeWordings: three distinct, stable hashes', () => {
  const a = P.describeWordings();
  assert.deepStrictEqual(a.map((w) => w.wording), ['P', 'A', 'B']);
  assert.strictEqual(new Set(a.map((w) => w.sha256)).size, 3);
  assert.deepStrictEqual(P.describeWordings(), a);
  assert.ok(a.every((w) => /^[0-9a-f]{64}$/.test(w.sha256)));
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Files and parsers                                                                                                               */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('tsvCell: separators become spaces, a formula prefix is quoted', () => {
  assert.strictEqual(P.tsvCell('a\tb\r\nc d e\u0085f'), 'a b  c d e f');
  assert.strictEqual(P.tsvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.strictEqual(P.tsvCell('+1'), "'+1");
  assert.strictEqual(P.tsvCell('-1'), "'-1");
  assert.strictEqual(P.tsvCell('@x'), "'@x");
  assert.strictEqual(P.tsvCell('a=b'), 'a=b');
});

function files(rows = pool({ perGroup: 3, civic: 4, promotion: 4, other: 4 }), seed = 9) {
  const sample = P.drawSample(rows, seed);
  return { sample, files: P.buildSampleFiles(sample, { seed, generated: NOW, outOfScope: 2 }) };
}

/** Appends a label to every row of a labels file, by index. */
function fillLabels(text: string, label: (index: number) => string): string {
  return text
    .replace(/\n$/, '')
    .split('\n')
    .map((l, i) => (i === 0 ? l : `${l}${label(i)}`))
    .join('\n');
}

test('sample files: the labels file holds only index, URL, names and an empty label; the counts and inputs files hold the rest', () => {
  const { sample, files: f } = files();
  const labelLines = f.labels.replace(/\n$/, '').split('\n'); // not trimEnd: the last row ends with an empty label cell
  assert.strictEqual(labelLines[0], 'index\tpost_url\tevent_names\tlabel');
  assert.strictEqual(labelLines.length, sample.length + 1);
  for (const line of labelLines.slice(1)) {
    const cells = line.split('\t');
    assert.strictEqual(cells.length, 4);
    assert.strictEqual(cells[3], '');
    assert.ok(cells[1].startsWith('https://example.test/p/'));
  }
  for (const word of ['candidate', 'control', 'civic', 'promotion', 'keyword', 'sim', 'S', 'X']) assert.ok(!labelLines.slice(1).some((l) => l.split('\t').slice(2, 3).join('') === word));
  assert.ok(!f.labels.includes('Fixture notice') && !f.labels.includes('Fixture sale'), 'no caption in the labels file');
  assert.ok(!sample.some((s) => f.labels.includes(`\t${s.row.id}\t`)), 'no id in the labels file');
  const counts = f.counts.trimEnd().split('\n');
  assert.ok(/^# seed=9 candidates=\d+ controls=\d+ generated=2090-06-05T00:00:00.000Z out_of_scope_posts=2$/.test(counts[0]));
  assert.strictEqual(counts[1], 'index\tgroup\tstratum\tarm\tevents\tcue_group\tpost_id');
  const inputs = P.parseInputs(f.inputs);
  assert.strictEqual(inputs.length, sample.length);
  assert.ok(inputs.every((i) => i.caption.startsWith('Fixture ')));
  const parsedCounts = P.parseCountsFile(f.counts);
  assert.strictEqual(parsedCounts.rows.length, sample.length);
  assert.strictEqual(parsedCounts.seed, 9);
});

test('writeSampleFiles: wx, an outside or private folder only, an existing file refused, earlier files removed on a failure', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p38-files-'));
  try {
    const { files: f } = files();
    const shas = P.writeSampleFiles(tmp, f, REPO_ROOT);
    assert.deepStrictEqual(shas, { labels: sha(f.labels), inputs: sha(f.inputs), counts: sha(f.counts) });
    assert.strictEqual(fs.readFileSync(path.join(tmp, P.LABELS_FILE), 'utf8'), f.labels);
    assert.throws(() => P.writeSampleFiles(tmp, f, REPO_ROOT), /already exists/);
    // a folder inside the repository outside private/ is refused; one under private/ is allowed
    assert.throws(() => P.checkSampleOutput(path.join(REPO_ROOT, 'apps', 'backend', 'scripts', 'out'), REPO_ROOT), RefusalError);
    assert.doesNotThrow(() => P.checkSampleOutput(path.join(REPO_ROOT, 'private', 'public-service-never-created'), REPO_ROOT));
    // a failure on the third file leaves nothing behind
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'p38-files2-'));
    try {
      let calls = 0;
      assert.throws(
        () =>
          P.writeSampleFiles(tmp2, f, REPO_ROOT, ((file: fs.PathOrFileDescriptor, data: string | NodeJS.ArrayBufferView, options?: fs.WriteFileOptions) => {
            calls += 1;
            if (calls === 3) throw new Error('disk full');
            fs.writeFileSync(file, data, options);
          }) as typeof fs.writeFileSync),
        /disk full/
      );
      assert.deepStrictEqual(fs.readdirSync(tmp2), []);
    } finally {
      fs.rmSync(tmp2, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('parseLabels: a BOM, any case, and a blank, unknown, repeated or malformed row refused naming the index only', () => {
  const head = 'index\tpost_url\tevent_names\tlabel';
  const ok = P.parseLabels(`﻿${head}\r\n1\tu\tn\tpublic_service\r\n2\tu\tn\t Not \r\n3\tu\tn\tUNSURE\r\n`);
  assert.deepStrictEqual([...ok.entries()], [[1, 'PUBLIC_SERVICE'], [2, 'NOT'], [3, 'UNSURE']]);
  assert.throws(() => P.parseLabels(`${head}\n1\tu\tn\t`), /label of index 1 is blank/);
  assert.throws(() => P.parseLabels(`${head}\n1\tu\tn\tSAME`), /label of index 1 is not PUBLIC_SERVICE, NOT or UNSURE/);
  assert.throws(() => P.parseLabels(`${head}\n1\tu\tn\tNOT\n1\tu\tn\tNOT`), /index 1 appears twice/);
  assert.throws(() => P.parseLabels(`${head}\nx\tu\tn\tNOT`), /row 1/);
  assert.throws(() => P.parseLabels(`${head}\n1\tu\tNOT`), /row 1/);
  assert.throws(() => P.parseLabels(`index\turl\tnames\tlabel\n1\tu\tn\tNOT`), /header/);
  assert.throws(() => P.parseLabels(`${head}\n`), /no row/);
  // the message of a bad label never carries the label text
  try {
    P.parseLabels(`${head}\n4\tu\tn\tZQSECRETLABEL`);
    assert.fail('should refuse');
  } catch (error) {
    assert.ok(!String((error as Error).message).includes('ZQSECRETLABEL'));
  }
});

test('parseCountsFile, parseInputs and parseAnswers are strict', () => {
  const { files: f } = files();
  assert.doesNotThrow(() => P.parseCountsFile(f.counts));
  const lines = f.counts.trimEnd().split('\n');
  assert.throws(() => P.parseCountsFile(f.counts.replace('# seed=9', '# seed=x')), /first line/);
  assert.throws(() => P.parseCountsFile(f.counts.replace('index\tgroup', 'idx\tgroup')), /header/);
  assert.throws(() => P.parseCountsFile([lines[0], lines[1], lines[2].replace(/\t(S|X)\t/, '\tZ\t')].join('\n')), /counts row 1/);
  assert.throws(() => P.parseCountsFile([lines[0], lines[1], lines[2], lines[2]].join('\n')), /counts row 2|totals/);
  assert.throws(() => P.parseCountsFile(lines.slice(0, 5).join('\n')), /totals/);

  assert.throws(() => P.parseInputs('not json'), /inputs line 1/);
  assert.throws(() => P.parseInputs('{"index":1,"caption":"c","event_names":["a"],"extra":1}'), /inputs line 1/);
  assert.throws(() => P.parseInputs('{"index":1,"caption":"c","event_names":[]}'), /inputs line 1/);
  assert.throws(() => P.parseInputs('{"index":1,"caption":"c","event_names":["a"]}\n{"index":1,"caption":"c","event_names":["a"]}'), /inputs line 2/);
  assert.throws(() => P.parseInputs(''), /no row/);

  const cell = (over: Partial<P.AnswerCell> = {}): P.AnswerCell => ({
    index: 1, arm: 'A', status: 'ok', eventsSent: 1, eventsReturned: 1, modes: ['enjoy'], flags: [true], finish: 'STOP', tokensIn: 10, tokensOut: 5, tokensThinking: 0, ...over,
  });
  const line = (c: unknown) => JSON.stringify(c);
  assert.strictEqual(P.parseAnswers(`${line(cell())}\n${line(cell({ arm: 'P', flags: [] }))}\n`).length, 2);
  assert.throws(() => P.parseAnswers(`${line(cell())}\n${line(cell())}`), /answers line 2/);
  assert.throws(() => P.parseAnswers(line(cell({ modes: ['dance'] }))), /answers line 1/);
  assert.throws(() => P.parseAnswers(line({ ...cell(), text: 'model text' })), /answers line 1/);
  assert.throws(() => P.parseAnswers(line(cell({ finish: 'a secret sentence' }))), /answers line 1/);
  assert.throws(() => P.parseAnswers(line(cell({ tokensIn: -1 }))), /answers line 1/);
  assert.deepStrictEqual(P.parseAnswers(''), []);
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* The model answer and the run loop (a stub model)                                                                                */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('readModelAnswer: the closed values of each arm; anything else is malformed, never zero', () => {
  const ok = (w: P.Wording, arm: 'S' | 'X', o: unknown) => P.readModelAnswer(w, arm, JSON.stringify(o));
  assert.deepStrictEqual(ok('P', 'S', { participationMode: 'spend' }), { status: 'ok', eventsReturned: 1, modes: ['spend'], flags: [] });
  assert.deepStrictEqual(ok('A', 'S', { participationMode: 'enjoy', publicService: true }), { status: 'ok', eventsReturned: 1, modes: ['enjoy'], flags: [true] });
  assert.strictEqual(ok('A', 'S', { participationMode: 'enjoy' }).status, 'malformed');
  assert.strictEqual(ok('A', 'S', { participationMode: 'enjoy', publicService: 'yes' }).status, 'malformed');
  assert.strictEqual(ok('P', 'S', { participationMode: 'inform' }).status, 'malformed');
  assert.deepStrictEqual(ok('B', 'S', { participationMode: 'inform' }), { status: 'ok', eventsReturned: 1, modes: ['inform'], flags: [] });
  assert.deepStrictEqual(ok('B', 'X', { events: [{ participationMode: 'inform' }, { participationMode: 'learn' }] }), { status: 'ok', eventsReturned: 2, modes: ['inform', 'learn'], flags: [] });
  assert.deepStrictEqual(ok('A', 'X', { events: [{ participationMode: 'move', publicService: false }] }), { status: 'ok', eventsReturned: 1, modes: ['move'], flags: [false] });
  assert.strictEqual(ok('P', 'X', { events: [] }).status, 'malformed');
  assert.strictEqual(ok('P', 'X', { participationMode: 'move' }).status, 'malformed');
  assert.strictEqual(ok('P', 'X', { events: [{ participationMode: 'move' }, { participationMode: 7 }] }).eventsReturned, 2);
  assert.strictEqual(P.readModelAnswer('P', 'S', 'not json').status, 'malformed');
  assert.strictEqual(P.readModelAnswer('P', 'S', '[1]').status, 'malformed');
  assert.strictEqual(P.readModelAnswer('P', 'S', '').status, 'malformed');
});

test('classifyModelError keeps the class name and the status only', () => {
  const rate = Object.assign(new Error('secret body'), { name: 'GeminiRateLimitedError' });
  assert.deepStrictEqual(P.classifyModelError(rate), { name: 'GeminiRateLimitedError', status: 429, transient: true });
  const unavailable = Object.assign(new Error('secret'), { name: 'GeminiUnknownError', originalError: { status: 503 } });
  assert.deepStrictEqual(P.classifyModelError(unavailable), { name: 'GeminiUnknownError', status: 503, transient: true });
  const bad = Object.assign(new Error('secret'), { name: 'GeminiUnknownError', originalError: { status: 400 } });
  assert.deepStrictEqual(P.classifyModelError(bad), { name: 'GeminiUnknownError', status: 400, transient: false });
  assert.deepStrictEqual(P.classifyModelError('text'), { name: 'string', status: null, transient: false });
});

/** A stub model: answers the way the request's schema asks, with a marker in the text so a leak would show. */
function stubModel(o: { positive?: (names: string[], wording: 'P' | 'A' | 'B') => boolean; fail?: (call: number) => unknown } = {}) {
  const requests: P.ModelRequest[] = [];
  const call: P.CallGemini = async (_key, request) => {
    requests.push(request);
    const failure = o.fail?.(requests.length);
    if (failure) throw failure;
    const schema = request.responseSchema;
    const isX = 'events' in schema.properties;
    const itemProps = isX ? schema.properties.events.items.properties : schema.properties;
    const wording: 'P' | 'A' | 'B' = itemProps.publicService ? 'A' : itemProps.participationMode.enum.includes('inform') ? 'B' : 'P';
    const names: string[] = isX ? itemProps.event.enum : [];
    const positive = o.positive?.(names, wording) ?? false;
    const item = (): Record<string, unknown> => ({
      participationMode: wording === 'B' && positive ? 'inform' : 'enjoy',
      ...(wording === 'A' ? { publicService: positive } : {}),
      note: `${MARK} model text that must never be stored`,
    });
    return {
      text: JSON.stringify(isX ? { events: names.map(() => item()) } : item()),
      finishReason: 'STOP',
      usage: { promptTokens: 100, outputTokens: 20, thinkingTokens: 5 },
    };
  };
  return { call, requests };
}

function inputRows(n: number): P.InputRow[] {
  return Array.from({ length: n }, (_, i) => ({ index: i + 1, caption: `${MARK} caption ${i + 1}`, eventNames: i % 3 === 2 ? [`${MARK} A ${i}`, `${MARK} B ${i}`] : [`${MARK} Event ${i}`] }));
}

function runArms(o: Partial<P.RunArmsInput> & { inputs: P.InputRow[]; call: P.CallGemini; lines?: string[]; sleeps?: number[] }) {
  const lines = o.lines ?? [];
  const sleeps = o.sleeps ?? [];
  return P.runArms({
    inputs: o.inputs,
    existing: o.existing ?? [],
    callGemini: o.call,
    apiKey: 'test-key',
    maxRequests: o.maxRequests ?? 1000,
    intervalMs: o.intervalMs ?? 4200,
    ...(o.requestTimeoutMs === undefined ? {} : { requestTimeoutMs: o.requestTimeoutMs }),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => 1_000_000,
    append: (line) => lines.push(line),
  });
}

test('runArms: P, A, B per post in order, three requests per post, no model text stored, tokens kept', async () => {
  const model = stubModel();
  const lines: string[] = [];
  const sleeps: number[] = [];
  const summary = await runArms({ inputs: inputRows(5), call: model.call, lines, sleeps });
  assert.deepStrictEqual(summary, { stopped: 'done', requests: 15, newCells: 15, remainingCells: 0 });
  assert.strictEqual(model.requests.length, 15);
  const cells = P.parseAnswers(lines.join('\n'));
  assert.deepStrictEqual(cells.slice(0, 4).map((c) => `${c.index}${c.arm}`), ['1P', '1A', '1B', '2P']);
  assert.ok(!lines.join('\n').includes(MARK), 'the answers file holds no model text, caption or name');
  assert.ok(!lines.join('\n').includes('must never be stored'));
  assert.deepStrictEqual([cells[0].tokensIn, cells[0].tokensOut, cells[0].tokensThinking, cells[0].finish], [100, 20, 5, 'STOP']);
  assert.strictEqual(cells.find((c) => c.index === 3 && c.arm === 'P')!.eventsReturned, 2); // the third post has two events (arm X)
  assert.ok(sleeps.every((ms) => ms === 4200 || ms > 0));
  // interleaved: the request of a post carries the production arm of that post
  assert.ok(model.requests[0].contents.includes('Event name:') && model.requests[6].contents.includes('Events of this post:'));
});

test('runArms: stops at --max-requests and keeps its cells; a second call continues and skips done cells', async () => {
  const model = stubModel();
  const lines: string[] = [];
  const first = await runArms({ inputs: inputRows(4), call: model.call, maxRequests: 5, lines });
  assert.deepStrictEqual(first, { stopped: 'budget', requests: 5, newCells: 5, remainingCells: 7 });
  const existing = P.parseAnswers(lines.join('\n'));
  assert.strictEqual(existing.length, 5);
  const second = await runArms({ inputs: inputRows(4), existing, call: model.call, lines });
  assert.deepStrictEqual(second, { stopped: 'done', requests: 7, newCells: 7, remainingCells: 0 });
  assert.strictEqual(model.requests.length, 12, 'twelve requests in all: posts times three, none sent twice');
  assert.strictEqual(new Set(P.parseAnswers(lines.join('\n')).map((c) => `${c.index}${c.arm}`)).size, 12);
  const third = await runArms({ inputs: inputRows(4), existing: P.parseAnswers(lines.join('\n')), call: model.call });
  assert.deepStrictEqual(third, { stopped: 'done', requests: 0, newCells: 0, remainingCells: 0 });
});

test('runArms: three 429 or 503 in a row stop the run with the file kept; a success resets the count; a hard error is thrown', async () => {
  const rate = Object.assign(new Error('x'), { name: 'GeminiRateLimitedError' });
  const lines: string[] = [];
  const sleeps: number[] = [];
  const stopped = await runArms({ inputs: inputRows(3), call: stubModel({ fail: (n) => (n >= 3 ? rate : undefined) }).call, lines, sleeps });
  assert.strictEqual(stopped.stopped, 'rate-limit');
  assert.strictEqual(stopped.requests, 5); // two answered, then three failures in a row: every request sent counts against the budget
  assert.strictEqual(stopped.newCells, 2);
  assert.strictEqual(lines.length, 2);
  assert.ok(sleeps.includes(P.TRANSIENT_WAIT_MS));
  // two failures then a success: the count resets and the run completes
  const flaky = await runArms({ inputs: inputRows(2), call: stubModel({ fail: (n) => (n === 2 || n === 3 || n === 6 || n === 7 ? Object.assign(new Error('x'), { name: 'GeminiUnknownError', originalError: { status: 503 } }) : undefined) }).call });
  assert.strictEqual(flaky.stopped, 'done');
  assert.strictEqual(flaky.newCells, 6);
  // a failure that is not a 429 or 503 stops the run loudly and names only the class and the status
  const hard = Object.assign(new Error(`${MARK} body that echoes the caption`), { name: 'GeminiInvalidKeyError', status: 403 });
  await assert.rejects(runArms({ inputs: inputRows(2), call: stubModel({ fail: () => hard }).call }), (error: unknown) => error instanceof P.ModelRunError && !String((error as Error).message).includes(MARK) && /GeminiInvalidKeyError \(HTTP 403\)/.test((error as Error).message));
});

test('runArms: a malformed model answer is recorded as malformed, and the budget counts every request', async () => {
  const lines: string[] = [];
  const bad: P.CallGemini = async () => ({ text: 'not json', finishReason: 'MAX_TOKENS' });
  const summary = await runArms({ inputs: inputRows(1), call: bad, lines });
  assert.strictEqual(summary.newCells, 3);
  const cells = P.parseAnswers(lines.join('\n'));
  assert.ok(cells.every((c) => c.status === 'malformed' && c.finish === 'MAX_TOKENS' && c.eventsReturned === 0 && c.tokensIn === 0));
});

test('summarizeCost: thinking tokens are billed as output; the prices are the caller\'s', () => {
  const cells = P.parseAnswers(
    [
      { index: 1, arm: 'P', status: 'ok', eventsSent: 1, eventsReturned: 1, modes: ['enjoy'], flags: [], finish: 'STOP', tokensIn: 1_000_000, tokensOut: 100_000, tokensThinking: 50_000 },
    ]
      .map((c) => JSON.stringify(c))
      .join('\n')
  );
  const cost = P.summarizeCost(cells, { usdPerMillionInput: 0.5, usdPerMillionOutput: 2 });
  assert.deepStrictEqual([cost.tokensIn, cost.tokensOut, cost.tokensThinking], [1_000_000, 100_000, 50_000]);
  assert.ok(Math.abs(cost.usd - (0.5 + 0.3)) < 1e-9);
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* The decision rule                                                                                                               */
/* ------------------------------------------------------------------------------------------------------------------------------ */

interface Scenario {
  positives: number;
  controls: number;
  hard: number;
  unsure?: number;
  /** How many positives each candidate wording gets right, and how many controls and hard negatives it wrongly flags. */
  a: { tp: number; controlFp: number; hardFp: number };
  b: { tp: number; controlFp: number; hardFp: number };
  /** The first N positives are read as `spend` by arm P. */
  pSpend?: number;
}

function scenario(s: Scenario) {
  let next = 1;
  const rows: P.CountsRow[] = [];
  const labels = new Map<number, P.Label>();
  const add = (group: 'candidate' | 'control', stratum: P.SampleStratum, label: P.Label): number => {
    const index = next++;
    rows.push({ index, group, stratum, arm: 'S', events: 1, cueGroup: group === 'candidate' ? 'sim' : 'none', postId: `id-${index}` });
    labels.set(index, label);
    return index;
  };
  const pos = Array.from({ length: s.positives }, (_, i) => add(i % 2 === 0 ? 'candidate' : 'control', i % 2 === 0 ? 'keyword' : 'other', 'PUBLIC_SERVICE'));
  const strata = ['civic', 'promotion', 'other'] as const;
  const ctrl = Array.from({ length: s.controls }, (_, i) => add('control', strata[i % 3], 'NOT'));
  const hard = Array.from({ length: s.hard }, () => add('candidate', 'keyword', 'NOT'));
  for (let i = 0; i < (s.unsure ?? 0); i += 1) add('candidate', 'keyword', 'UNSURE');
  const answers: P.AnswerCell[] = [];
  const positiveOf = (w: 'A' | 'B', index: number): boolean => {
    const cfg = w === 'A' ? s.a : s.b;
    const at = pos.indexOf(index);
    if (at >= 0) return at < cfg.tp;
    const c = ctrl.indexOf(index);
    if (c >= 0) return c < cfg.controlFp;
    const h = hard.indexOf(index);
    return h >= 0 && h < cfg.hardFp;
  };
  for (const row of rows) {
    if (labels.get(row.index) === 'UNSURE') continue;
    const spend = pos.indexOf(row.index) >= 0 && pos.indexOf(row.index) < (s.pSpend ?? 0);
    const base = { index: row.index, status: 'ok' as const, eventsSent: 1, eventsReturned: 1, finish: 'STOP', tokensIn: 10, tokensOut: 5, tokensThinking: 0 };
    answers.push({ ...base, arm: 'P', modes: [spend ? 'spend' : 'enjoy'], flags: [] });
    answers.push({ ...base, arm: 'A', modes: ['enjoy'], flags: [positiveOf('A', row.index)] });
    answers.push({ ...base, arm: 'B', modes: [positiveOf('B', row.index) ? 'inform' : 'enjoy'], flags: [] });
  }
  const counts: P.CountsFile = { seed: 1, candidates: rows.filter((r) => r.group === 'candidate').length, controls: rows.filter((r) => r.group === 'control').length, rows };
  return { labels, counts, answers };
}

const PASS = { tp: 10, controlFp: 0, hardFp: 0 };
const base: Scenario = { positives: 10, controls: 10, hard: 5, a: PASS, b: PASS };
const verdictOf = (s: Scenario) => {
  const x = scenario(s);
  return P.decide(x.labels, x.counts, x.answers);
};

test('decide: recall 80% exactly passes and one below fails (integer test)', () => {
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, tp: 8 } }).results[0].recallOk, true);
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, tp: 7 } }).results[0].recallOk, false);
  assert.strictEqual(verdictOf({ ...base, positives: 15, a: { ...PASS, tp: 12 } }).results[0].recallOk, true);
  assert.strictEqual(verdictOf({ ...base, positives: 15, a: { ...PASS, tp: 11 } }).results[0].recallOk, false);
});

test('decide: controls 10% and one over; hard negatives 20% and one over; both limits are needed', () => {
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, controlFp: 1 } }).results[0].controlsOk, true);
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, controlFp: 2 } }).results[0].controlsOk, false);
  assert.strictEqual(verdictOf({ ...base, controls: 20, a: { ...PASS, controlFp: 2 } }).results[0].controlsOk, true);
  assert.strictEqual(verdictOf({ ...base, controls: 20, a: { ...PASS, controlFp: 3 } }).results[0].controlsOk, false);
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, hardFp: 1 } }).results[0].hardOk, true);
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, hardFp: 2 } }).results[0].hardOk, false);
  assert.strictEqual(verdictOf({ ...base, hard: 10, a: { ...PASS, hardFp: 2 } }).results[0].hardOk, true);
  assert.strictEqual(verdictOf({ ...base, hard: 10, a: { ...PASS, hardFp: 3 } }).results[0].hardOk, false);
  // the controls limit holds but the hard-negative limit fails: the wording does not qualify, and the reverse
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, hardFp: 2 } }).results[0].qualifies, false);
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, controlFp: 2 } }).results[0].qualifies, false);
  assert.strictEqual(verdictOf({ ...base, a: { tp: 7, controlFp: 0, hardFp: 0 } }).results[0].qualifies, false);
  assert.strictEqual(verdictOf({ ...base, a: { tp: 8, controlFp: 1, hardFp: 1 } }).results[0].qualifies, true);
});

test('decide: both qualify gives A; only B gives B; only A gives A; neither stops and asks', () => {
  assert.strictEqual(verdictOf(base).verdict, 'A');
  assert.strictEqual(verdictOf({ ...base, b: { tp: 10, controlFp: 0, hardFp: 0 }, a: { tp: 8, controlFp: 1, hardFp: 1 } }).verdict, 'A', 'a tie goes to A whatever the margin');
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, tp: 5 } }).verdict, 'B');
  assert.strictEqual(verdictOf({ ...base, a: { ...PASS, controlFp: 3 }, b: { ...PASS, hardFp: 3 } }).verdict, P.VERDICT_NEITHER);
  assert.strictEqual(verdictOf({ ...base, b: { ...PASS, tp: 1 } }).verdict, 'A');
  const neither = P.formatDecision(verdictOf({ ...base, a: { ...PASS, tp: 1 }, b: { ...PASS, tp: 1 } })).join('\n');
  assert.ok(neither.includes('NEITHER QUALIFIES: STOP AND ASK') && neither.includes('Story 11.39 does not start'));
});

test('decide: INSUFFICIENT LABELS at 9 and passing at 10; INCOMPLETE with the missing count; UNSURE in no rate', () => {
  assert.strictEqual(verdictOf({ ...base, positives: 9, a: { ...PASS, tp: 9 }, b: { ...PASS, tp: 9 } }).verdict, P.VERDICT_INSUFFICIENT);
  assert.strictEqual(verdictOf({ ...base, controls: 9 }).verdict, P.VERDICT_INSUFFICIENT);
  assert.strictEqual(verdictOf({ ...base, positives: 10 }).verdict, 'A');
  assert.ok(P.formatDecision(verdictOf({ ...base, positives: 9, a: { ...PASS, tp: 9 }, b: { ...PASS, tp: 9 } })).join('\n').includes('stop and ask'));

  const x = scenario(base);
  const missing = x.answers.filter((c) => !(c.index === 2 && c.arm === 'A') && !(c.index === 3 && c.arm === 'P'));
  const incomplete = P.decide(x.labels, x.counts, missing);
  assert.strictEqual(incomplete.verdict, P.VERDICT_INCOMPLETE);
  assert.strictEqual(incomplete.missingCells, 2);
  assert.ok(P.formatDecision(incomplete).join('\n').includes('2 answer cell(s) are missing'));

  const withUnsure = verdictOf({ ...base, unsure: 7 });
  assert.strictEqual(withUnsure.unsure, 7);
  assert.deepStrictEqual([withUnsure.positives, withUnsure.controls, withUnsure.hardNegatives], [10, 10, 5]);
  assert.strictEqual(withUnsure.verdict, 'A');
  // a label for an index the counts file does not hold is a refusal
  const y = scenario(base);
  y.labels.set(999, 'NOT');
  assert.throws(() => P.decide(y.labels, y.counts, y.answers), RefusalError);
});

test('decide: a control labelled PUBLIC_SERVICE is a positive; a malformed answer is not positive and is counted; the error shares', () => {
  const x = scenario({ ...base, controls: 11, a: { tp: 8, controlFp: 2, hardFp: 1 }, pSpend: 3 });
  // the owner finds a notice among the controls: it becomes a positive, not a control (11 labelled positives now)
  const ctrlIndex = x.counts.rows.find((r) => r.group === 'control' && x.labels.get(r.index) === 'NOT')!.index;
  x.labels.set(ctrlIndex, 'PUBLIC_SERVICE');
  const d = P.decide(x.labels, x.counts, x.answers);
  assert.deepStrictEqual([d.positives, d.controls], [11, 10]); // 11 labelled controls, one of them a positive now
  const a = d.results[0];
  assert.strictEqual(a.positives, 11);
  assert.strictEqual(a.malformed, 0);
  // the 2 false-positive controls: indexes sort by strata; shares by origin add up to the totals
  const byOrigin = a.falsePositivesByOrigin;
  assert.strictEqual(byOrigin['promotion control'] + byOrigin['civic control'] + byOrigin['other control'], a.controlFalsePositives);
  assert.strictEqual(byOrigin['hard negative'], a.hardFalsePositives);
  // the false negatives are split by arm P's `spend`
  assert.strictEqual(a.falseNegativesReadAsSpend + a.falseNegativesOther, a.positives - a.truePositives);
  assert.strictEqual(d.pReadSpend.positives, 3);

  const y = scenario(base);
  const target = y.counts.rows.find((r) => y.labels.get(r.index) === 'PUBLIC_SERVICE')!.index;
  const cell = y.answers.find((c) => c.index === target && c.arm === 'A')!;
  cell.status = 'malformed';
  cell.flags = [];
  cell.modes = [];
  const m = P.decide(y.labels, y.counts, y.answers);
  assert.strictEqual(m.results[0].malformed, 1);
  assert.strictEqual(m.results[0].truePositives, 9);
  assert.ok(P.formatDecision(m).join('\n').includes('not-usable answers 1'));
});

test('formatDecision prints counts only', () => {
  const lines = P.formatDecision(verdictOf({ ...base, a: { tp: 8, controlFp: 1, hardFp: 1 }, pSpend: 4 }));
  const text = lines.join('\n');
  assert.ok(text.includes('wording A: positives 10, true positives 8') && text.includes('wording B:') && text.includes('verdict: A'));
  assert.ok(!text.includes('https://') && !text.includes('id-'));
});

/* Review round 1 answers (owner, 2026-12-25): R1 to R5 */

function breakCells(x: ReturnType<typeof scenario>, wording: 'A' | 'B', pick: (row: P.CountsRow, label: P.Label) => boolean, take: number) {
  let n = 0;
  for (const row of x.counts.rows) {
    if (n >= take || !pick(row, x.labels.get(row.index)!)) continue;
    const cell = x.answers.find((c) => c.index === row.index && c.arm === wording)!;
    cell.status = 'malformed';
    cell.flags = [];
    cell.modes = [];
    cell.eventsReturned = 0;
    n += 1;
  }
}

test('R1: a malformed answer on a post labelled NOT is a false positive, for both limits; on a positive it is a miss', () => {
  // 10 controls with one malformed cell: 1 of 10 is still within 10%; two are over
  const one = scenario(base);
  breakCells(one, 'A', (r, l) => l === 'NOT' && r.group === 'control', 1);
  const a1 = P.decide(one.labels, one.counts, one.answers).results[0];
  assert.deepStrictEqual([a1.controlFalsePositives, a1.controlsOk, a1.malformed], [1, true, 1]);
  const two = scenario(base);
  breakCells(two, 'A', (r, l) => l === 'NOT' && r.group === 'control', 2);
  const a2 = P.decide(two.labels, two.counts, two.answers).results[0];
  assert.deepStrictEqual([a2.controlFalsePositives, a2.controlsOk, a2.qualifies], [2, false, false]);
  // hard negatives: 2 malformed of 5 is 40%, over the 20% limit; the origin share counts them
  const hard = scenario(base);
  breakCells(hard, 'A', (r, l) => l === 'NOT' && r.group === 'candidate', 2);
  const d = P.decide(hard.labels, hard.counts, hard.answers);
  assert.deepStrictEqual([d.results[0].hardFalsePositives, d.results[0].hardOk, d.results[0].falsePositivesByOrigin['hard negative']], [2, false, 2]);
  assert.strictEqual(d.verdict, 'B');
  // the reproduced case of the review: every negative malformed under A no longer qualifies
  const all = scenario(base);
  breakCells(all, 'A', (_r, l) => l === 'NOT', 99);
  assert.strictEqual(P.decide(all.labels, all.counts, all.answers).results[0].qualifies, false);
  // on a positive a malformed cell is a miss (unchanged)
  const miss = scenario(base);
  breakCells(miss, 'A', (_r, l) => l === 'PUBLIC_SERVICE', 3);
  assert.strictEqual(P.decide(miss.labels, miss.counts, miss.answers).results[0].truePositives, 7);
});

test('R2: fewer than 5 hard negatives is INSUFFICIENT LABELS (stop and ask); 5 is enough', () => {
  assert.strictEqual(P.MIN_HARD_NEGATIVES, 5);
  assert.strictEqual(verdictOf({ ...base, hard: 0 }).verdict, P.VERDICT_INSUFFICIENT);
  assert.strictEqual(verdictOf({ ...base, hard: 4 }).verdict, P.VERDICT_INSUFFICIENT);
  assert.strictEqual(verdictOf({ ...base, hard: 5 }).verdict, 'A');
  const text = P.formatDecision(verdictOf({ ...base, hard: 4 })).join('\n');
  assert.ok(text.includes('INSUFFICIENT LABELS') && text.includes('5 hard negatives') && text.includes('stop and ask'));
});

test('R3: decide prints, per wording, the scored posts whose answer returned fewer events than were sent', () => {
  const x = scenario(base);
  // two scored posts: their answers under A return 0 events for the 1 sent; B none
  for (const c of x.answers.filter((a) => a.arm === 'A').slice(0, 2)) c.eventsReturned = 0;
  const d = P.decide(x.labels, x.counts, x.answers);
  assert.deepStrictEqual(d.results.map((r) => r.fewerEventsReturned), [2, 0]);
  const text = P.formatDecision(d).join('\n');
  assert.ok(text.includes('wording A: scored posts that returned fewer events than were sent: 2'));
  assert.ok(text.includes('wording B: scored posts that returned fewer events than were sent: 0'));
});

test('R4: an answers file is tied to its inputs file; a stale or foreign one is refused', async () => {
  const header = P.answersHeaderLine('inputs-text-one');
  assert.strictEqual(P.answersHeaderLine('inputs-text-one'), header);
  assert.notStrictEqual(P.answersHeaderLine('inputs-text-two'), header);
  assert.doesNotThrow(() => P.checkAnswersTie(`${header}\n`, 'inputs-text-one'));
  assert.throws(() => P.checkAnswersTie(`${header}\n`, 'inputs-text-two'), RefusalError);
  assert.throws(() => P.checkAnswersTie('', 'inputs-text-one'), RefusalError, 'an answers file with no header is not tied to anything');
  // the header line is read past by the strict answers parser
  assert.deepStrictEqual(P.parseAnswers(`${header}\n`), []);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p38-tie-'));
  try {
    const rows = pool({ perGroup: 3, civic: 4, promotion: 4, other: 4 });
    const f = P.buildSampleFiles(P.drawSample(rows, 5), { seed: 5, generated: NOW, outOfScope: 0 });
    P.writeSampleFiles(tmp, f, REPO_ROOT);
    const filled = fillLabels(f.labels, () => 'NOT');
    fs.writeFileSync(path.join(tmp, 'labels-filled.tsv'), filled);
    const answers = path.join(tmp, 'answers.jsonl');
    const args = ['run', '--labels', path.join(tmp, 'labels-filled.tsv'), '--inputs', path.join(tmp, P.INPUTS_FILE), '--answers', answers, '--max-requests', '3', '--usd-per-million-input', '0.1', '--usd-per-million-output', '0.4', '--interval-ms', '0'];
    const model = stubModel();
    const env = { [P.API_KEY_VARIABLE]: 'k' };
    const loadCallGemini = async () => model.call;
    let r = pocIo(args, { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 0, r.err.join('\n'));
    assert.strictEqual(model.requests.length, 3);
    assert.strictEqual(fs.readFileSync(answers, 'utf8').split('\n')[0], P.answersHeaderLine(fs.readFileSync(path.join(tmp, P.INPUTS_FILE), 'utf8')));
    // the same files continue
    r = pocIo(args, { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 0, r.err.join('\n'));
    assert.strictEqual(model.requests.length, 6);
    // a second sample (other seed, same folder layout elsewhere) reusing the old answers file is refused, with no request
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'p38-tie2-'));
    try {
      const g = P.buildSampleFiles(P.drawSample(rows, 6), { seed: 6, generated: NOW, outOfScope: 0 });
      P.writeSampleFiles(other, g, REPO_ROOT);
      fs.writeFileSync(path.join(other, 'labels-filled.tsv'), fillLabels(g.labels, () => 'NOT'));
      const foreign = args.map((a) => (a === path.join(tmp, 'labels-filled.tsv') ? path.join(other, 'labels-filled.tsv') : a === path.join(tmp, P.INPUTS_FILE) ? path.join(other, P.INPUTS_FILE) : a));
      r = pocIo(foreign, { env, loadCallGemini });
      assert.strictEqual(await P.runPoc(r.io), 2);
      assert.ok(/not made from this inputs file/.test(r.err.join('')));
      assert.strictEqual(model.requests.length, 6);
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
    // a headerless (old format) file is refused too
    fs.writeFileSync(answers, '\n');
    r = pocIo(args, { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 2);
    assert.strictEqual(model.requests.length, 6);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // decide: a cell whose events sent differs from the counts file's row, or whose index is not in it, is refused
  const x = scenario(base);
  x.answers[0].eventsSent = 3;
  assert.throws(() => P.decide(x.labels, x.counts, x.answers), RefusalError);
  const y = scenario(base);
  y.answers.push({ ...y.answers[0], index: 9999 });
  assert.throws(() => P.decide(y.labels, y.counts, y.answers), RefusalError);
});

test('R5: a request that never answers is aborted after the limit and counts as a transient failure', async () => {
  assert.strictEqual(P.REQUEST_TIMEOUT_MS, 120_000);
  const signals: Array<AbortSignal | undefined> = [];
  const hang: P.CallGemini = (_key, _request, signal) => {
    signals.push(signal);
    return new Promise<P.ModelResult>(() => {});
  };
  const lines: string[] = [];
  const sleeps: number[] = [];
  const summary = await runArms({ inputs: inputRows(2), call: hang, lines, sleeps, requestTimeoutMs: 15, intervalMs: 0 });
  assert.strictEqual(summary.stopped, 'rate-limit');
  assert.deepStrictEqual([summary.requests, summary.newCells, lines.length], [3, 0, 0]);
  assert.ok(signals.length === 3 && signals.every((s) => s && s.aborted), 'each request got a signal, aborted at the limit');
  assert.ok(sleeps.includes(P.TRANSIENT_WAIT_MS));
  // a timeout then a good answer: the run goes on
  let n = 0;
  const model = stubModel();
  const once: P.CallGemini = (key, request, signal) => (++n === 1 ? new Promise<P.ModelResult>(() => {}) : model.call(key, request, signal));
  const ok = await runArms({ inputs: inputRows(1), call: once, requestTimeoutMs: 15, intervalMs: 0 });
  assert.deepStrictEqual([ok.stopped, ok.newCells, ok.requests], ['done', 3, 4]);
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Arguments, exit codes, and the whole flows without a database                                                                    */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('parseArgs: every mode, every refusal; there is no --dry-run', () => {
  assert.deepStrictEqual(P.parseArgs(['plan']), { mode: 'plan' });
  assert.deepStrictEqual(P.parseArgs(['keywords']), { mode: 'keywords' });
  assert.deepStrictEqual(P.parseArgs(['sample', '--seed', '0', '--out', 'x']), { mode: 'sample', seed: 0, out: 'x' });
  assert.deepStrictEqual(P.parseArgs(['--out', 'x', 'sample', '--seed', '4294967295']), { mode: 'sample', seed: 4294967295, out: 'x' });
  assert.deepStrictEqual(P.parseArgs(['decide', '--labels', 'l', '--counts-file', 'c', '--answers', 'a']), { mode: 'decide', labels: 'l', countsFile: 'c', answers: 'a' });
  const run = ['run', '--labels', 'l', '--inputs', 'i', '--answers', 'a', '--max-requests', '90', '--usd-per-million-input', '0.1', '--usd-per-million-output', '0.4'];
  assert.deepStrictEqual(P.parseArgs(run), { mode: 'run', labels: 'l', inputs: 'i', answers: 'a', maxRequests: 90, usdPerMillionInput: 0.1, usdPerMillionOutput: 0.4, intervalMs: 4200 });
  const sha256 = 'A'.repeat(64);
  assert.deepStrictEqual(P.parseArgs([...run, '--interval-ms', '0', '--labels-sha256', sha256]), {
    mode: 'run', labels: 'l', inputs: 'i', answers: 'a', maxRequests: 90, usdPerMillionInput: 0.1, usdPerMillionOutput: 0.4, intervalMs: 0, labelsSha256: 'a'.repeat(64),
  });

  const refused: string[][] = [
    [],
    ['unknown'],
    ['plan', '--dry-run'],
    ['--dry-run'],
    ['run', ...run.slice(1), '--dry-run'],
    ['sample', '--dry-run', '--seed', '1', '--out', 'x'],
    ['plan', 'extra'],
    ['plan', 'keywords'],
    ['plan', '--seed', '1'],
    ['sample', '--seed', '1'],
    ['sample', '--out', 'x'],
    ['sample', '--seed', '1', '--seed', '2', '--out', 'x'],
    ['sample', '--seed', '-1', '--out', 'x'],
    ['sample', '--seed', '4294967296', '--out', 'x'],
    ['sample', '--seed', '1.5', '--out', 'x'],
    ['sample', '--seed', 'abc', '--out', 'x'],
    ['sample', '--seed', '1', '--out'],
    ['sample', '--seed', '1', '--out', 'x', '--labels', 'l'],
    ['decide', '--labels', 'l', '--counts-file', 'c'],
    ['keywords', '--out', 'x'],
    ['run', ...run.slice(1).filter((_, i) => i < 6)], // no --max-requests and no prices
    ['run', ...run.slice(1, 11)], // no prices
    ['run', ...run.slice(1).map((v) => (v === '90' ? '0' : v))],
    ['run', ...run.slice(1).map((v) => (v === '90' ? '100001' : v))],
    ['run', ...run.slice(1).map((v) => (v === '0.1' ? '-1' : v))],
    ['run', ...run.slice(1).map((v) => (v === '0.4' ? 'free' : v))],
    [...run, '--interval-ms', 'x'],
    [...run, '--labels-sha256', 'abc'],
    [...run, '--max-requests', '5'],
  ];
  for (const argv of refused) assert.throws(() => P.parseArgs(argv), UsageError, JSON.stringify(argv));
});

function pocIo(argv: string[], over: Partial<P.PocIO> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const io: P.PocIO = {
    argv,
    env: {},
    now: () => NOW,
    log: (l) => out.push(l),
    error: (l) => err.push(l),
    repoRoot: REPO_ROOT,
    readOnly: async () => {
      throw new Error('no connection expected');
    },
    sleep: async () => undefined,
    ...over,
  };
  return { io, out, err };
}

test('runPoc: every refusal exits 2 before any connection or request; plan is offline', async () => {
  let loaded = 0;
  const loadCallGemini = async () => {
    loaded += 1;
    return stubModel().call;
  };
  const refusals: Array<[string[], Record<string, string>]> = [
    [['unknown'], {}],
    [['plan', '--dry-run'], {}],
    [['sample', '--seed', '1', '--out', path.join(os.tmpdir(), 'p38-never')], {}], // no DATABASE_URL
    [['sample', '--seed', '1', '--out', path.join(REPO_ROOT, 'apps', 'backend', 'scripts', 'out')], { DATABASE_URL: 'postgresql://x' }], // inside the repository
    [['keywords'], {}],
    [['run', '--labels', 'l', '--inputs', 'i', '--answers', 'a', '--max-requests', '5', '--usd-per-million-input', '1', '--usd-per-million-output', '1'], {}], // no key
    [['run', '--labels', 'l', '--inputs', 'i', '--answers', 'a', '--usd-per-million-input', '1', '--usd-per-million-output', '1'], { [P.API_KEY_VARIABLE]: 'k' }], // no --max-requests
    [['run', '--labels', 'l', '--inputs', 'i', '--answers', 'a', '--max-requests', '5'], { [P.API_KEY_VARIABLE]: 'k' }], // no prices
  ];
  for (const [argv, env] of refusals) {
    const { io, err } = pocIo(argv, { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(io), 2, JSON.stringify(argv));
    assert.ok(err.length > 0 && !err.join('').includes(env[P.API_KEY_VARIABLE] ?? 'zz-no-key'));
  }
  assert.strictEqual(loaded, 0, 'no model client was loaded by a refusal');
  const plan = pocIo(['plan'], { loadCallGemini });
  assert.strictEqual(await P.runPoc(plan.io), 0);
  assert.strictEqual(loaded, 0);
  const text = plan.out.join('\n');
  assert.ok(text.includes(`model: ${EXTRACTION_FROZEN_MODEL}`) && /wording P sha256: [0-9a-f]{64}/.test(text) && /wording B sha256: [0-9a-f]{64}/.test(text));
  assert.ok(text.includes(`G4 cue list sha256: ${P.cueListSha256(P.PUBLIC_SERVICE_G4_CUES)}`) && text.includes(`candidate cue list sha256: ${P.cueListSha256(P.PUBLIC_SERVICE_CANDIDATE_CUES)}`));
});

test('run, decide and the privacy of every printed line, end to end with a stub model and fictional files', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p38-run-'));
  try {
    const rows = pool({ perGroup: 3, civic: 4, promotion: 4, other: 4 }).map((r) => ({ ...r, caption: `${MARK} ${r.caption}`, events: r.events.map((e) => ({ ...e, name: `${MARK} ${e.name}` })) }));
    const sample = P.drawSample(rows, 21);
    const f = P.buildSampleFiles(sample, { seed: 21, generated: NOW, outOfScope: 0 });
    P.writeSampleFiles(tmp, f, REPO_ROOT);
    const answers = path.join(tmp, 'answers.jsonl');
    const args = (extra: string[] = []) => ['run', '--labels', path.join(tmp, 'labels-filled.tsv'), '--inputs', path.join(tmp, P.INPUTS_FILE), '--answers', answers, '--max-requests', '1000', '--usd-per-million-input', '0.1', '--usd-per-million-output', '0.4', ...extra];
    const env = { [P.API_KEY_VARIABLE]: 'test-key-never-printed' };

    // a blank label: the run refuses before any request
    const model = stubModel({ positive: (_names, w) => w !== 'P' });
    let loaded = 0;
    const loadCallGemini = async () => {
      loaded += 1;
      return model.call;
    };
    fs.writeFileSync(path.join(tmp, 'labels-filled.tsv'), f.labels);
    let r = pocIo(args(), { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 2);
    assert.ok(/label of index 1 is blank/.test(r.err.join('')) && loaded === 0 && model.requests.length === 0);

    // every label given: 12 positives, the rest NOT (the stub model flags everything under A and B)
    const labelOf = (i: number) => (sample[i - 1].group === 'control' ? 'NOT' : i % 2 === 0 ? 'PUBLIC_SERVICE' : 'NOT');
    const filled = fillLabels(f.labels, labelOf);
    fs.writeFileSync(path.join(tmp, 'labels-filled.tsv'), filled);
    // a wrong --labels-sha256 refuses
    r = pocIo(args(['--labels-sha256', 'a'.repeat(64)]), { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 2);
    assert.ok(/differs from --labels-sha256/.test(r.err.join('')) && model.requests.length === 0);
    // the run, stopped by a small budget, keeps its file
    r = pocIo(args(['--labels-sha256', sha(filled)]).map((a) => (a === '1000' ? '10' : a)), { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 0, r.err.join('\n'));
    assert.strictEqual(model.requests.length, 10);
    assert.ok(r.out.join('\n').includes('stopped: budget'));
    // the second call continues: posts times three in all, none twice
    r = pocIo(args(), { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 0, r.err.join('\n'));
    assert.strictEqual(model.requests.length, sample.length * 3);
    const printed = r.out.join('\n');
    assert.ok(printed.includes('stopped: done') && /cost US\$ \d+\.\d{4}/.test(printed));
    assert.ok(!printed.includes('test-key-never-printed'));
    const answersText = fs.readFileSync(answers, 'utf8');
    assert.strictEqual(P.parseAnswers(answersText).length, sample.length * 3);
    for (const text of [printed, answersText, r.err.join('')]) assert.ok(!text.includes(MARK) && !text.includes('must never be stored'));
    assert.ok(printed.includes(`answers file sha256: ${sha(answersText)}`));
    // the answers folder inside the repository (outside private/) is refused
    r = pocIo(args().map((a) => (a === answers ? path.join(REPO_ROOT, 'apps', 'backend', 'scripts', 'a.jsonl') : a)), { env, loadCallGemini });
    assert.strictEqual(await P.runPoc(r.io), 2);

    // decide over the written files
    fs.writeFileSync(path.join(tmp, 'labels-final.tsv'), filled);
    const decideArgs = ['decide', '--labels', path.join(tmp, 'labels-final.tsv'), '--counts-file', path.join(tmp, P.COUNTS_FILE), '--answers', answers];
    r = pocIo(decideArgs);
    assert.strictEqual(await P.runPoc(r.io), 0, r.err.join('\n'));
    const decided = r.out.join('\n');
    assert.ok(decided.includes(`labels file read, sha256: ${sha(filled)}`) && decided.includes(`counts file read, sha256: ${sha(f.counts)}`) && decided.includes(`answers file read, sha256: ${sha(answersText)}`));
    assert.ok(/INSUFFICIENT LABELS|verdict: /.test(decided));
    assert.ok(!decided.includes(MARK) && !decided.includes('https://'));
    // an unreadable file is a refusal, not a failure
    r = pocIo(['decide', '--labels', path.join(tmp, 'nope'), '--counts-file', path.join(tmp, P.COUNTS_FILE), '--answers', answers]);
    assert.strictEqual(await P.runPoc(r.io), 2);
    assert.ok(r.err.join('').includes('could not be read') && !r.err.join('').includes(tmp));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('runPoc: a role that cannot bypass row level security is refused (exit 2); a failure prints the class and the SQLSTATE only', async () => {
  const roleRefusal = pocIo(['keywords'], {
    env: { DATABASE_URL: 'postgresql://unused' },
    readOnly: async () => {
      throw new DedupReviewRoleError('x');
    },
  });
  assert.strictEqual(await P.runPoc(roleRefusal.io), 2);
  assert.ok(roleRefusal.err.join('').includes('cannot bypass row level security'));
  const failing = pocIo(['keywords'], {
    env: { DATABASE_URL: 'postgresql://unused' },
    readOnly: async () => {
      throw Object.assign(new Error(`${MARK} connection string postgresql://user:secret@host/db`), { code: '57014', name: 'PostgresError' });
    },
  });
  assert.strictEqual(await P.runPoc(failing.io), 1);
  assert.ok(!failing.err.join('').includes(MARK) && !failing.err.join('').includes('secret'));
});

test('source scan: no write statement, no top-level client or connection import, no .env.local, no --dry-run flag, no account table or date precision', () => {
  const source = fs.readFileSync(path.join(__dirname, 'poc-public-service-call.ts'), 'utf8');
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/(^|\s)\/\/.*$/, ''))
    .join('\n');
  assert.ok(!/\.(insert|delete)\(|\.update\((?!text\))/.test(code), 'no write builder (the only update( is the hash)');
  assert.ok(!/\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|TRUNCATE)\b/i.test(code), 'no write SQL');
  const topLevelImports = code.split('\n').filter((l) => /^import /.test(l)).join('\n');
  for (const forbidden of ['postgres', 'drizzle-orm/postgres-js', '@google/genai', 'gemini-client', 'extraction-eval-run', 'dedup-review-export', 'db/client']) {
    assert.ok(!topLevelImports.includes(forbidden), `${forbidden} is imported only dynamically`);
  }
  assert.ok(/await import\('\.\.\/src\/lib\/ai-gateway\/gemini-client\.js'\)/.test(code) && /require\.main === module/.test(code));
  assert.ok(!/\.env\.local/.test(code));
  assert.ok(!/dry-run|dryRun/i.test(code), 'there is no --dry-run');
  assert.ok(!/date_precision|datePrecision|socialMediaAccountProfiles|postAccountAssociations|username|accountId/.test(code), 'no account table, no date precision');
  assert.ok(!/process\.exit\(/.test(code), 'process.exitCode, not process.exit');
  assert.ok(!/localStorage|console\.(log|error)\(\s*(error|caption|row)/.test(code));
  assert.ok(/isNull\(events\.mergedIntoEventId\)/.test(code) && !/isNull\(events\.deletedAt\)/.test(code), 'soft delete only through activeOnly');
  assert.ok(code.includes('buildActiveEventCondition') && code.includes('activeOnly'));
});

/* ------------------------------------------------------------------------------------------------------------------------------ */
/* Integration on the local database                                                                                               */
/* ------------------------------------------------------------------------------------------------------------------------------ */

test('integration: both readers, the sample and keywords flows, privacy, the RLS refusal and the read-only proof', async (t) => {
  const suffix = String(Date.now());
  const created = { events: [] as string[], posts: [] as string[], accounts: [] as string[] };
  t.after(async () => {
    if (created.events.length > 0) {
      await db.delete(schedules).where(inArray(schedules.eventId, created.events));
      await db.delete(events).where(inArray(events.id, created.events));
    }
    if (created.posts.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, created.posts));
      await db.delete(posts).where(inArray(posts.id, created.posts));
    }
    if (created.accounts.length > 0) await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, created.accounts));
  });

  const [acc] = await db.insert(socialMediaAccountProfiles).values({ accountId: `acc-p38-${suffix}`, platform: 'instagram', username: `p38_${suffix}`, displayName: 'Fixture' }).returning({ id: socialMediaAccountProfiles.id });
  created.accounts.push(acc.id);
  async function post(key: string, caption: string | null): Promise<{ id: string; url: string }> {
    const url = `https://example.test/p/${MARK}-${key}-${suffix}`;
    const [r] = await db
      .insert(posts)
      .values({ accountId: acc.id, platform: 'instagram', postUrl: url, content: caption, publishedAt: new Date('2090-05-01T00:00:00Z') })
      .returning({ id: posts.id });
    created.posts.push(r.id);
    await db.insert(postAccountAssociations).values({ postId: r.id, accountId: acc.id, role: 'PUBLISHER' });
    return { id: r.id, url };
  }
  const idOf = new Map<string, string>();
  async function ev(o: { key: string; name: string; post?: { id: string } | null; ordinal?: number; types?: string[]; description?: string; deleted?: boolean; mergedInto?: string; scheds?: Array<{ start: string; end?: string; title?: string }> }): Promise<string> {
    const [r] = await db
      .insert(events)
      .values({
        eventName: o.name,
        location: 'Fixture place',
        description: o.description ?? null,
        types: o.types ?? [],
        postId: o.post?.id ?? null,
        extractionOrdinal: o.post ? (o.ordinal ?? 0) : null,
        deletedAt: o.deleted ? new Date('2090-06-01T00:00:00Z') : null,
        mergedIntoEventId: o.mergedInto ?? null,
      })
      .returning({ id: events.id });
    created.events.push(r.id);
    idOf.set(o.key, r.id);
    for (const [i, s] of (o.scheds ?? [{ start: '2090-06-10' }]).entries()) {
      await db.insert(schedules).values({ eventId: r.id, eventStartDate: s.start, eventEndDate: s.end ?? null, title: s.title ?? null, stage: 'event', isMainSchedule: i === 0 });
    }
    return r.id;
  }

  const pSim = await post('sim', `${MARK} Fixture notice about a SIM service 2090`);
  const pTwo = await post('two', `${MARK} Fixture caption with two events`);
  const pEleven = await post('eleven', `${MARK} Fixture caption with eleven events`);
  const pNull = await post('null', null);
  const pBlank = await post('blank', '   ');
  const pCivic = await post('civic', `${MARK} Fixture civic gathering`);
  const pKeyCaption = await post('keycaption', `${MARK} Fixture caption that says SIM but no stored field does`);

  await ev({ key: 'sim', name: `${MARK} Plain Name`, post: pSim, types: ['PROMOTION'] });
  await ev({ key: 'twoA', name: `${MARK} Two A`, post: pTwo, ordinal: 0, types: ['GATHERING'] });
  await ev({ key: 'twoB', name: `${MARK} Two B`, post: pTwo, ordinal: 1, types: [] });
  await ev({ key: 'twoDeleted', name: `${MARK} Two Deleted`, post: pTwo, ordinal: 2, deleted: true });
  await ev({ key: 'twoMerged', name: `${MARK} Two Merged`, post: pTwo, ordinal: 3, mergedInto: idOf.get('twoA')! });
  for (let i = 0; i < 11; i += 1) await ev({ key: `eleven${i}`, name: `${MARK} Eleven ${i}`, post: pEleven, ordinal: i });
  await ev({ key: 'null', name: `${MARK} Null Caption`, post: pNull });
  await ev({ key: 'blank', name: `${MARK} Blank Caption`, post: pBlank });
  await ev({ key: 'civic', name: `${MARK} Civic`, post: pCivic, types: ['CIVIC'] });
  await ev({ key: 'keyCaption', name: `${MARK} Nothing Here`, post: pKeyCaption });
  // the keywords fixtures: active events dated 2090 (now is 2090-06-05), one past event, one merged, one typed ACTIVITY
  await ev({ key: 'kName', name: `${MARK} Pemadaman listrik malam ini` });
  await ev({ key: 'kDesc', name: `${MARK} Kabar`, description: 'Diskon pajak kendaraan sampai akhir bulan' });
  await ev({ key: 'kTitle', name: `${MARK} Kabar dua`, scheds: [{ start: '2090-06-10', title: 'Layanan operator ditutup' }] });
  await ev({ key: 'kPast', name: `${MARK} SIM lama`, scheds: [{ start: '2020-01-01' }] });
  await ev({ key: 'kMerged', name: `${MARK} SIM merged`, mergedInto: idOf.get('kName')! });
  await ev({ key: 'kActivity', name: `${MARK} Tol terbuka jalan sehat`, types: ['ACTIVITY'] });
  await ev({ key: 'kNone', name: `${MARK} Plain Concert` });

  const readOnly: P.PocIO['readOnly'] = (_url, work) =>
    runInReadOnlyTransaction(db, async (executor) => {
      await assertRoleBypassesRls(executor);
      return work(executor);
    });
  const ourPosts = new Set([pSim.id, pTwo.id, pEleven.id, pNull.id, pBlank.id, pCivic.id, pKeyCaption.id]);
  const ourEvents = new Set(idOf.values());

  await t.test('readPostPopulation: 1 to 10 live events, a stored caption, names and types; the larger post is counted apart', async () => {
    const population = await runInReadOnlyTransaction(db, (executor) => P.readPostPopulation(executor));
    const rows = population.rows.filter((r) => ourPosts.has(r.id));
    assert.deepStrictEqual(rows.map((r) => r.id).sort(), [pSim.id, pTwo.id, pCivic.id, pKeyCaption.id].sort());
    assert.ok(population.outOfScope >= 1, 'the eleven-event post is counted');
    assert.ok(!population.rows.some((r) => r.id === pEleven.id || r.id === pNull.id || r.id === pBlank.id));
    const two = rows.find((r) => r.id === pTwo.id)!;
    assert.deepStrictEqual(two.events.map((e) => e.name), [`${MARK} Two A`, `${MARK} Two B`], 'the deleted and the merged event are not read');
    assert.deepStrictEqual(two.events.map((e) => [...e.types]), [['GATHERING'], []]);
    assert.strictEqual(rows.find((r) => r.id === pSim.id)!.url, pSim.url);
    assert.deepStrictEqual(rows.find((r) => r.id === pCivic.id)!.events[0].types, ['CIVIC']);
  });

  await t.test('the draws over the fixture posts: the SIM post is a candidate, the caption-only keyword counts, the civic post is a control', async () => {
    const population = await runInReadOnlyTransaction(db, (executor) => P.readPostPopulation(executor));
    const rows = population.rows.filter((r) => ourPosts.has(r.id));
    const sample = P.drawSample(rows, 3);
    const group = (id: string) => sample.find((s) => s.row.id === id);
    assert.strictEqual(group(pSim.id)?.group, 'candidate');
    assert.strictEqual(group(pKeyCaption.id)?.group, 'candidate');
    assert.strictEqual(group(pCivic.id)?.group, 'control');
    assert.strictEqual(group(pCivic.id)?.stratum, 'civic');
    assert.strictEqual(group(pTwo.id)?.stratum, 'other');
    const f = P.buildSampleFiles(sample, { seed: 3, generated: NOW, outOfScope: population.outOfScope });
    assert.ok(f.labels.includes(pSim.url) && f.labels.includes(`${MARK} Two A | ${MARK} Two B`));
    assert.ok(f.counts.includes(pTwo.id) && f.inputs.includes('Fixture caption with two events'));
  });

  await t.test('sample through runPoc: counts only on stdout, the three hashes, wx, a second run refused', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p38-sample-'));
    try {
      const run = pocIo(['sample', '--seed', '7', '--out', tmp], { env: { DATABASE_URL: process.env.DATABASE_URL }, readOnly });
      assert.strictEqual(await P.runPoc(run.io), 0, run.err.join('\n'));
      const printed = run.out.join('\n');
      assert.ok(!printed.includes(MARK) && !printed.includes('https://') && !printed.includes(suffix));
      for (const name of [P.LABELS_FILE, P.INPUTS_FILE, P.COUNTS_FILE]) assert.ok(printed.includes(sha(fs.readFileSync(path.join(tmp, name), 'utf8'))), name);
      assert.ok(/seed: 7/.test(printed) && /candidates: \d+; controls: \d+/.test(printed));
      assert.ok(printed.includes(`candidate cue list sha256: ${P.cueListSha256(P.PUBLIC_SERVICE_CANDIDATE_CUES)}`));
      assert.ok(!/out_of_scope|pool|matching/.test(printed), 'no pool or candidate total before labelling');
      const labels = fs.readFileSync(path.join(tmp, P.LABELS_FILE), 'utf8');
      assert.ok(labels.replace(/\n$/, '').split('\n').slice(1).every((l) => l.split('\t').length === 4 && l.endsWith('\t')));
      const again = pocIo(['sample', '--seed', '7', '--out', tmp], { env: { DATABASE_URL: process.env.DATABASE_URL }, readOnly });
      assert.strictEqual(await P.runPoc(again.io), 2);
      assert.ok(again.err.join('').includes('already exists'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  await t.test('readActiveEventTexts and countKeywords: name, description and schedule titles only; active only; the G4-eligible union', async () => {
    const all = await runInReadOnlyTransaction(db, (executor) => P.readActiveEventTexts(executor, NOW));
    const rows = all.filter((r) => ourEvents.has(r.id));
    assert.ok(!rows.some((r) => r.id === idOf.get('kPast') || r.id === idOf.get('kMerged')), 'past and merged events are not read');
    assert.ok(rows.some((r) => r.id === idOf.get('kName')));
    const counts = P.countKeywords(rows);
    assert.strictEqual(counts.union, 4); // kName, kDesc, kTitle, kActivity; the caption-only post matches nothing
    assert.strictEqual(counts.eligibleUnion, 3); // kActivity is typed ACTIVITY
    assert.deepStrictEqual([counts.perGroup.get('utility'), counts.perGroup.get('tax'), counts.perGroup.get('operator'), counts.perGroup.get('toll'), counts.perGroup.get('sim')], [1, 1, 1, 1, 0]);
    assert.strictEqual(counts.perTerm.get('utility/pemadaman'), 1);
    assert.strictEqual(counts.perTerm.get('tax/pajak kendaraan'), 1);
    assert.strictEqual(counts.perTerm.get('operator/layanan operator'), 1);
    const lines = P.formatKeywordCounts(counts);
    assert.strictEqual(lines[0], `G4 cue list sha256: ${P.cueListSha256(P.PUBLIC_SERVICE_G4_CUES)}`);
    assert.ok(lines.some((l) => l.startsWith('union (the size of Story 11.29 group G4): 4')));
  });

  await t.test('keywords through runPoc: counts only, no name, URL or id', async () => {
    const run = pocIo(['keywords'], { env: { DATABASE_URL: process.env.DATABASE_URL }, readOnly });
    assert.strictEqual(await P.runPoc(run.io), 0, run.err.join('\n'));
    const printed = run.out.join('\n');
    assert.ok(printed.includes('G4 cue list sha256:') && /union \(the size of Story 11\.29 group G4\): \d+/.test(printed));
    assert.ok(!printed.includes(MARK) && !printed.includes('https://') && !printed.includes(suffix));
    for (const id of ourEvents) assert.ok(!printed.includes(id));
  });

  await t.test('the RLS refusal with a stub executor', async () => {
    const stub = { execute: async () => [{ bypass: false }] } as never;
    await assert.rejects(assertRoleBypassesRls(stub), DedupReviewRoleError);
  });

  await t.test('a write inside the read-only transaction fails with SQLSTATE 25006', async () => {
    await assert.rejects(
      runInReadOnlyTransaction(db, async (executor) => {
        await executor.update(schedules).set({ location: 'x' }).where(eq(schedules.eventId, idOf.get('sim')!));
      }),
      (error: unknown) => /read-only transaction/i.test(String((error as Error)?.message ?? error)) || JSON.stringify(error, Object.getOwnPropertyNames(error as object)).includes('25006')
    );
  });
});
