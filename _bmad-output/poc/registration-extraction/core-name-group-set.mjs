// POC: builds the evaluation set for "can the core event name detect event groups?" from the read-only prod export (private/prod-events-captions.jsonl).
// Selection is by a fixed hash order, not by reading names. Writes private/core-name-group-set.jsonl (one event per line: the input of merge-call-v2.ts --arm C --set)
// and private/group-gold-sheet.txt (names, dates, places for hand labelling; private, real names).
//   node core-name-group-set.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const h = (s) => createHash('sha256').update(s).digest('hex');
const rows = readFileSync('private/prod-events-captions.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const byEvent = new Map(); for (const r of rows) if (!byEvent.has(r.event_id)) byEvent.set(r.event_id, r);
const events = [...byEvent.values()].filter((e) => e.name && (e.caption ?? '').length > 40);
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['dan', 'di', 'the', 'of', 'and', 'for', 'yang', 'untuk', 'dengan', 'in', 'with', 'by', 'ke', 'dari', '2025', '2026', '2027']);
const toks = (s) => new Set(norm(s).split(' ').filter((w) => w.length >= 2 && !STOP.has(w)));
const jac = (a, b) => { const A = toks(a), B = toks(b); let i = 0; for (const w of A) if (B.has(w)) i++; const u = A.size + B.size - i; return u ? i / u : 0; };
const dayN = (d) => (d ? Date.parse(String(d).slice(0, 10)) / 864e5 : NaN);

// Set P: posts with 2 to 7 events
const perPost = new Map(); for (const e of events) { if (!perPost.has(e.post_id)) perPost.set(e.post_id, []); perPost.get(e.post_id).push(e); }
const postsP = [...perPost.entries()].filter(([, v]) => v.length >= 2 && v.length <= 7).sort((a, b) => h(a[0]).localeCompare(h(b[0]))).slice(0, 20);

// Set X: pairs of events of one account in different posts, non-overlapping dates, gap 1..120 days
const perAcc = new Map(); for (const e of events) { if (!perAcc.has(e.account_id)) perAcc.set(e.account_id, []); perAcc.get(e.account_id).push(e); }
const hi = [], lo = [], neg = [];
for (const list of perAcc.values()) {
  if (list.length > 80) continue; // skip aggregator-style accounts with huge lists; keeps the pair count small
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]; if (a.post_id === b.post_id) continue;
    const gap = Math.abs(dayN(a.d0) - dayN(b.d0)); if (!(gap >= 1 && gap <= 120)) continue;
    if (!(dayN(a.d1 ?? a.d0) < dayN(b.d0) || dayN(b.d1 ?? b.d0) < dayN(a.d0))) continue;
    const J = jac(a.name, b.name); const p = { a, b, J, key: h(a.event_id + b.event_id) };
    if (J >= 0.5) hi.push(p); else if (J >= 0.25) lo.push(p); else if (J < 0.12) neg.push(p);
  }
}
const take = (arr, n) => arr.sort((x, y) => x.key.localeCompare(y.key)).slice(0, n);
const pairs = [...take(hi, 25).map((p) => ({ ...p, stratum: 'hi' })), ...take(lo, 25).map((p) => ({ ...p, stratum: 'lo' })), ...take(neg, 10).map((p) => ({ ...p, stratum: 'neg' }))];

const used = new Map(); const add = (e, set, tag) => { if (!used.has(e.event_id)) used.set(e.event_id, { ...e, set, tag }); };
postsP.forEach(([pid, v], i) => v.forEach((e) => add(e, 'P', `P${String(i + 1).padStart(2, '0')}`)));
pairs.forEach((p, i) => { add(p.a, 'X', `X${String(i + 1).padStart(2, '0')}a`); add(p.b, 'X', `X${String(i + 1).padStart(2, '0')}b`); });
const set = [...used.values()];
writeFileSync('private/core-name-group-set.jsonl', set.map((e) => JSON.stringify({ role: e.set, id: e.event_id, tag: e.tag, name: e.name, caption: e.caption, post_id: e.post_id, account_id: e.account_id, dates: `${e.d0}..${e.d1}`, loc: e.loc })).join('\n') + '\n');
let sheet = 'SET P: events of one post (label each event with a series code; same code = same activity; mark the post as umbrella or not)\n';
postsP.forEach(([pid, v], i) => { sheet += `\nP${String(i + 1).padStart(2, '0')}\n`; v.forEach((e, k) => { sheet += `  ${String.fromCharCode(97 + k)}. ${e.name} | ${e.d0}..${e.d1} | ${e.loc ?? '-'}\n`; }); });
sheet += '\nSET X: pairs (S series / D duplicate / N different)\n';
pairs.forEach((p, i) => { sheet += `X${String(i + 1).padStart(2, '0')} [${p.stratum} J=${p.J.toFixed(2)}]\n   a. ${p.a.name} | ${p.a.d0}..${p.a.d1} | ${p.a.loc ?? '-'}\n   b. ${p.b.name} | ${p.b.d0}..${p.b.d1} | ${p.b.loc ?? '-'}\n`; });
writeFileSync('private/group-gold-sheet.txt', sheet);
writeFileSync('private/core-name-group-pairs.json', JSON.stringify(pairs.map((p, i) => ({ id: 'X' + String(i + 1).padStart(2, '0'), a: p.a.event_id, b: p.b.event_id }))));
console.log(`events ${events.length}; set P posts ${postsP.length} events ${postsP.reduce((s, [, v]) => s + v.length, 0)}; set X candidates hi ${hi.length} lo ${lo.length} neg ${neg.length}, pairs taken ${pairs.length}; unique events in set ${set.length}`);
