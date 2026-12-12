// POC offline scorer: can the model's core event name link events of one group? Reads private/core-name-group-set.jsonl, private/group-core-runs.jsonl
// (merge-call-v2.ts --arm C --set ...) and the gold labels private/core-name-group-gold.mjs (written before the run). Prints counts only; the
// misses and false links with real names go to private/core-name-group-detail.txt.
//   node core-name-group-analyze.mjs [--runs private/group-core-runs.jsonl]
import { readFileSync, writeFileSync } from 'node:fs';
import { POSTS, PAIRS } from './private/core-name-group-gold.mjs';
const ri = process.argv.indexOf('--runs'); const RUNS = ri > 0 ? process.argv[ri + 1] : 'private/group-core-runs.jsonl';
const set = readFileSync('private/core-name-group-set.jsonl', 'utf8').trim().split('\n').map((l, i) => ({ n: i + 1, ...JSON.parse(l) }));
const runs = readFileSync(RUNS, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.ok && r.result);
const first = new Map(); for (const r of runs) if (!first.has(r.id)) first.set(r.id, r);
const core = (it) => first.get(String(it.n))?.result?.coreEventName ?? null;
const act = (it) => first.get(String(it.n))?.result?.activityType ?? null;
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\b(19|20)\d\d\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const lev = (a, b) => { const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n); let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; };
const ratio = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);
const wordsOf = (s) => norm(s).split(' ').filter(Boolean);
const subsetWords = (a, b) => { const A = wordsOf(a), B = new Set(wordsOf(b)); const C = new Set(A); const sm = A.length <= B.size ? [A, B] : [wordsOf(b), new Set(A)]; return sm[0].length >= 2 && sm[0].every((w) => sm[1].has(w)); };
const MEASURES = {
  'exact (normalised)': (a, b) => norm(a) === norm(b) && norm(a).length > 0,
  'similarity >= 0.85': (a, b) => ratio(norm(a), norm(b)) >= 0.85,
  'one name inside the other (2+ words)': (a, b) => norm(a) === norm(b) || subsetWords(a, b),
};
const missing = set.filter((it) => core(it) === null).length;
const byId = new Map(set.map((it) => [it.id, it]));
const xmap = new Map(JSON.parse(readFileSync('private/core-name-group-pairs.json', 'utf8')).map((p) => [p.id, p]));
const pairs = [];
// set P: every pair inside a post
const postGroups = new Map(); for (const it of set) if (it.role === 'P') { if (!postGroups.has(it.tag)) postGroups.set(it.tag, []); postGroups.get(it.tag).push(it); }
for (const [tag, ev] of postGroups) { const [label, unsure] = POSTS[tag]; for (let i = 0; i < ev.length; i++) for (let j = i + 1; j < ev.length; j++) pairs.push({ id: `${tag}:${i + 1}${j + 1}`, a: ev[i], b: ev[j], label, unsure: !!unsure, set: 'P' }); }
for (const [x, [label, unsure]] of Object.entries(PAIRS)) pairs.push({ id: x, a: byId.get(xmap.get(x).a), b: byId.get(xmap.get(x).b), label, unsure: !!unsure, set: 'X' });
console.log(`events ${set.length}, with a core name ${set.length - missing}; pairs ${pairs.length} (set P ${pairs.filter((p) => p.set === 'P').length}, set X ${pairs.filter((p) => p.set === 'X').length}); unsure pairs ${pairs.filter((p) => p.unsure).length}`);
const detail = [];
const rows = [];
for (const [src, f] of [['raw name', (it) => it.name], ['core name', core]]) for (const [mn, m] of Object.entries(MEASURES)) {
  for (const scope of ['all', 'P-set', 'X-set']) {
    const use = pairs.filter((p) => !p.unsure && (scope === 'all' || p.set === scope[0]) && f(p.a) && f(p.b));
    const link = (p) => m(f(p.a), f(p.b));
    const cnt = (lab) => { const s = use.filter((p) => p.label === lab); return { n: s.length, linked: s.filter(link).length }; };
    const P = cnt('P'), G = cnt('G'), N = cnt('N');
    rows.push({ source: src, measure: mn, scope, 'same-family linked': `${P.linked}/${P.n}`, 'programme linked (bad)': `${G.linked}/${G.n}`, 'unrelated linked (bad)': `${N.linked}/${N.n}`, precision: (P.linked / Math.max(1, P.linked + G.linked + N.linked)).toFixed(2), recall: (P.linked / Math.max(1, P.n)).toFixed(2) });
    if (src === 'core name' && scope === 'all') for (const p of pairs.filter((q) => !q.unsure)) { const l = link(p); if ((p.label === 'P') !== l) detail.push(`${mn} | ${p.id} gold ${p.label} ${l ? 'LINKED' : 'MISSED'} | "${p.a.name}" -> "${core(p.a)}" | "${p.b.name}" -> "${core(p.b)}"`); }
  }
}
console.table(rows.filter((r) => r.scope === 'all'));
console.table(rows.filter((r) => r.scope !== 'all' && r.source === 'core name'));
// unsure pairs, core name, similarity measure
const un = pairs.filter((p) => p.unsure && core(p.a) && core(p.b));
console.log(`unsure pairs: ${un.length}; linked by core name (similarity >= 0.85): ${un.filter((p) => MEASURES['similarity >= 0.85'](core(p.a), core(p.b))).length}`);
// series vs programme decision inside one post: same core name + same dates and place => programme or duplicate, else series
const sameDay = (a, b) => a.dates === b.dates; const samePlace = (a, b) => (a.loc ?? '') === (b.loc ?? '');
const inPost = pairs.filter((p) => p.set === 'P' && !p.unsure && core(p.a) && core(p.b) && MEASURES['similarity >= 0.85'](core(p.a), core(p.b)));
const kind = (p) => (sameDay(p.a, p.b) && samePlace(p.a, p.b) ? 'programme-or-duplicate' : 'series');
console.log('same-post pairs with equal core name (confident labels), kind by dates and place:', JSON.stringify(inPost.map((p) => `${p.label}:${kind(p)}`).reduce((a, k) => ((a[k] = (a[k] ?? 0) + 1), a), {})));
// activity types
console.log('activityType counts:', JSON.stringify([...first.values()].reduce((a, r) => ((a[r.result.activityType] = (a[r.result.activityType] ?? 0) + 1), a), {})));
// stability (second run on the same ids)
const again = new Map(); for (const r of runs) if (first.get(r.id) !== r) again.set(r.id, r);
if (again.size) { let same = 0; for (const [id, r] of again) if (norm(r.result.coreEventName) === norm(first.get(id).result.coreEventName)) same++; console.log(`stability: ${same}/${again.size} repeats give the same core name`); }
writeFileSync('private/core-name-group-detail.txt', detail.join('\n'));

// ---- group decision rules on the linked pairs (core name), scored against the gold labels
{
  const ACTIVITY_OF = new Set(['RACE_PACK_COLLECTION', 'REGISTRATION', 'TECHNICAL_MEETING', 'AWARDING', 'ANNOUNCEMENT', 'SIDE_ACTIVITY']);
  const kindOf = (p) => (ACTIVITY_OF.has(act(p.a)) || ACTIVITY_OF.has(act(p.b)) ? 'activity-of-event' : p.a.dates === p.b.dates && (p.a.loc ?? '') === (p.b.loc ?? '') ? 'programme-or-duplicate' : 'series');
  const conf = pairs.filter((p) => !p.unsure && core(p.a) && core(p.b));
  for (const [mn, m, label] of [['exact (normalised)', MEASURES['exact (normalised)'], 'COLLAPSE rule (exact core name; FR133 collapses only the same promo name)'], ['one name inside the other (2+ words)', MEASURES['one name inside the other (2+ words)'], 'PART-OF link rule (core name inside the other; shows a "part of" link, never hides)']]) {
    const linked = conf.filter((p) => m(core(p.a), core(p.b)));
    const tab = {}; for (const p of linked) { const k = kindOf(p); tab[k] = tab[k] ?? { P: 0, G: 0, N: 0 }; tab[k][p.label]++; }
    console.log(`\n${label}: linked ${linked.length} of ${conf.length} confident pairs (gold P ${conf.filter((p) => p.label === 'P').length}); kind -> gold counts`, JSON.stringify(tab));
    const miss = conf.filter((p) => p.label === 'P' && !m(core(p.a), core(p.b))).length;
    console.log(`  same-family pairs not linked: ${miss}`);
  }
}
