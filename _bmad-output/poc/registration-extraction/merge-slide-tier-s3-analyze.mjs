// POC (2026-12-13, merge POC stage 3; NEW file): analysis of private/merge-slide-tier-s3-runs.jsonl (arm M2 = arm M + one sentence about price lists) against the arm M runs
// of stage 1 (private/merge-slide-tier-runs.jsonl: C3, C4, K1-K4) and stage 2 (private/merge-slide-tier-s2-runs.jsonl: T1-T6, T9). Offline, no model call.
//   node merge-slide-tier-s3-analyze.mjs [--runs private/merge-slide-tier-s3-runs.jsonl] [--detail]
// R1 fix (T6, T9, K2-K4), R2 no regression (options per event vs the union of the baseline M runs), R3 covers vs baseline M, R4 mechanics.
// Stdout: generic ids (T/K/C + E1..En) , kinds, amounts and label lengths only; --detail also prints option labels (own model output, for the by-eye check), never captions or event names.
import { readFileSync, existsSync } from 'node:fs';
import { decideCovers } from './slide-cover.mjs';
import { decideTiersPerEvent, amountOf } from './tier-options.mjs';
const L = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const argv = process.argv.slice(2);
const RUNS = argv.includes('--runs') ? argv[argv.indexOf('--runs') + 1] : 'private/merge-slide-tier-s3-runs.jsonl';
const DETAIL = argv.includes('--detail');
const IDS = ['T6', 'T9', 'T1', 'T2', 'T3', 'T4', 'T5', 'K1', 'K2', 'K3', 'K4', 'C3', 'C4'];
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f0 = (x) => (Number.isFinite(x) ? Math.round(x) : 'n/a');
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
const cover = (c) => (c.slide === null ? 'post' : String(c.slide));

const all3 = L(RUNS), ok3 = all3.filter((r) => r.ok), fail3 = all3.filter((r) => !r.ok);
const base = [...L('private/merge-slide-tier-runs.jsonl'), ...L('private/merge-slide-tier-s2-runs.jsonl')].filter((r) => r.ok && r.parsedOk);
const runsOf = (rows, id) => rows.filter((r) => r.id === id).sort((a, b) => a.run - b.run);
const evOf = (id) => (runsOf(ok3, id)[0] ?? runsOf(base, id)[0])?.events ?? [];

// signature: per event, sorted "price|label" of its own options; GENERAL separate
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const optKey = (o) => `${o.price ?? '-'}|${norm(o.label)}|${o.kind}|${o.audience}`;
const perEvent = (r) => { const ev = r.events; const own = ev.map((n) => r.options.filter((o) => o.event === n)); const gen = r.options.filter((o) => !ev.includes(o.event)); return { own, gen }; };
const amtStr = (os) => os.map((o) => o.price ?? '-').join(',') || '-';
const sigAmt = (r) => { const p = perEvent(r); return p.own.map((os, i) => `E${i + 1}[${os.map((o) => o.price ?? '-').sort().join(',') || '-'}]`).join(' ') + (p.gen.length ? ` G[${p.gen.map((o) => o.price ?? '-').sort().join(',')}]` : ''); };

console.log(`stage 3 runs file: ${ok3.length} ok lines, ${fail3.length} failed attempts (${all3.length} attempts in all)`);

// ---------- R1
console.log('\n== R1 fix targets and controls (arm M2, 3 runs per post)');
for (const id of ['T6', 'T9']) {
  const ev = evOf(id);
  console.log(`${id}: baseline M (4 runs): ${runsOf(base, id).map((r) => `run${r.run} ${sigAmt(r)}`).join(' | ')}`);
  for (const r of runsOf(ok3, id)) console.log(`    M2 run ${r.run}: options ${r.options.length}; ${sigAmt(r)}${DETAIL ? '  labels: ' + r.options.map((o) => `E${ev.indexOf(o.event) + 1}:${o.label}`).join(' ; ') : ''}`);
}
let kEmit = 0, kN = 0, kAny = 0;
for (const id of ['K2', 'K3', 'K4']) {
  const ev = evOf(id);
  console.log(`${id}: baseline M (4 runs) options ${runsOf(base, id).map((r) => r.options.length).join('/')}; amounts ${runsOf(base, id).map((r) => amtStr(r.options)).join(' | ')}`);
  for (const r of runsOf(ok3, id)) {
    const t = decideTiersPerEvent(r.options, ev), emit = t.some((x) => x.emit); kN++; if (emit) kEmit++; if (r.options.length) kAny++;
    console.log(`    M2 run ${r.run}: options ${r.options.length}, tiers emitted ${emit}; amounts ${amtStr(r.options)}`);
  }
}
console.log(`R1 K2-K4: runs emitting tiers ${kEmit}/${kN} (need 0 of 9); runs with any option ${kAny}/${kN}`);

// ---------- R2
console.log('\n== R2 no regression: per run, options per event (amounts) vs the union of the baseline M runs; "lost" = a baseline-M option key present in ALL 4 baseline runs and absent here; "new" = key present in no baseline run');
for (const id of IDS) {
  const b = runsOf(base, id), rs = runsOf(ok3, id), ev = evOf(id);
  const inAll = (k) => b.length > 0 && b.every((r) => r.options.some((o) => optKey(o) === k));
  const baseKeys = new Set(b.flatMap((r) => r.options.map(optKey)));
  const everyKeys = [...baseKeys].filter(inAll);
  const bCounts = b.map((r) => r.options.length);
  console.log(`${id}: baseline M option counts ${bCounts.join('/')} (min ${Math.min(...bCounts)} max ${Math.max(...bCounts)}); baseline signatures: ${[...new Set(b.map(sigAmt))].map((s, i) => `(${i + 1}) ${s}`).join(' ')}`);
  for (const r of rs) {
    const keys = new Set(r.options.map(optKey));
    const lostAll = everyKeys.filter((k) => !keys.has(k)).length, fresh = [...keys].filter((k) => !baseKeys.has(k)).length;
    const sig = sigAmt(r), sameAsBaseline = b.some((x) => sigAmt(x) === sig);
    console.log(`    M2 run ${r.run}: options ${r.options.length}; ${sig}; signature seen in baseline ${sameAsBaseline}; options present in all baseline runs but missing ${lostAll}/${everyKeys.length}; options with a key never seen in baseline ${fresh}${DETAIL ? '\n       labels: ' + r.options.map((o) => `E${ev.indexOf(o.event) + 1 || 'G'}:${o.price ?? '-'}:${o.label}`).join(' ; ') : ''}`);
  }
}
// explicit checks
console.log('\n-- explicit checks');
{
  const ev = evOf('K1'); const rs = runsOf(ok3, 'K1'); const b = runsOf(base, 'K1');
  const emitIdx = (r) => decideTiersPerEvent(r.options, ev).map((x, i) => (x.emit ? `E${i + 1}` : null)).filter(Boolean).join(',') || '-';
  console.log(`K1 tiers emitted per run: M2 ${rs.map((r) => `run${r.run}:${emitIdx(r)}`).join(' ')}; baseline M ${b.map((r) => `run${r.run}:${emitIdx(r)}`).join(' ')}`);
  console.log(`K1 option counts: M2 ${rs.map((r) => r.options.length).join('/')}; baseline M ${b.map((r) => r.options.length).join('/')}`);
}
{
  const ev = evOf('C4'); const rs = runsOf(ok3, 'C4'), b = runsOf(base, 'C4');
  const free = (r) => r.options.filter((o) => /free|gratis/i.test(`${o.label} ${o.price ?? ''}`) || amountOf(o.price) === 0).length;
  console.log(`C4 free-for-ticket-holders options per run: M2 ${rs.map(free).join('/')}; baseline M ${b.map(free).join('/')}; option counts M2 ${rs.map((r) => r.options.length).join('/')} baseline ${b.map((r) => r.options.length).join('/')}`);
}
{
  const rs = runsOf(ok3, 'C3'), b = runsOf(base, 'C3');
  console.log(`C3 distance options per run: M2 ${rs.map((r) => r.options.length).join('/')}; baseline M ${b.map((r) => r.options.length).join('/')} (baseline range ${Math.min(...b.map((r) => r.options.length))}-${Math.max(...b.map((r) => r.options.length))})`);
}
for (const id of ['T1', 'T2', 'T4']) console.log(`${id} per-event amounts: M2 ${runsOf(ok3, id).map((r) => `run${r.run} ${sigAmt(r)}`).join(' | ')}`);

// ---------- R3 covers
console.log('\n== R3 covers: decideCovers(maxEventsOnSlide 1) per run vs baseline M runs');
let coverDiffRuns = 0, coverRuns = 0;
for (const id of IDS) {
  const ev = evOf(id), b = runsOf(base, id), rs = runsOf(ok3, id);
  const bv = b.map((r) => decideCovers(r.slides, ev, { maxEventsOnSlide: 1 }).map(cover).join(','));
  const bSet = new Set(bv);
  const vs = rs.map((r) => decideCovers(r.slides, ev, { maxEventsOnSlide: 1 }).map(cover));
  let line = `${id}: baseline distinct cover vectors ${bSet.size}${bSet.size > 1 ? ' (baseline itself unstable)' : ''}; `;
  line += vs.map((v, i) => { coverRuns++; const same = bSet.has(v.join(',')); if (!same) coverDiffRuns++; return `run${rs[i].run} ${same ? 'in baseline' : 'NEW'} [${v.map((x, k) => `E${k + 1}=${x}`).join(' ')}]`; }).join('; ');
  console.log(line);
  rs.forEach((r, i) => { if (!bSet.has(vs[i].join(',')) || DETAIL) console.log(`    run ${r.run} slides: ${[...r.slides].sort((a, c) => a.slide - c.slide).map((s) => `${s.slide}:${s.events.map((e) => 'E' + (ev.indexOf(e) + 1)).join(',') || '-'}`).join(' ')}`); });
}
console.log(`R3 count: runs whose cover vector is not among the baseline vectors of that post ${coverDiffRuns}/${coverRuns}`);

// ---------- R4 mechanics
console.log('\n== R4 mechanics');
const parsed = ok3.filter((r) => r.parsedOk).length, stop = ok3.filter((r) => r.finish === 'STOP').length;
console.log(`ok lines ${ok3.length}; JSON parsed ${parsed}/${ok3.length}; finishReason STOP ${stop}/${ok3.length}; other finish: ${JSON.stringify(ok3.filter((r) => r.finish !== 'STOP').map((r) => `${r.id}/${r.run}/${r.finish}`))}; attempts used ${all3.length} (failed ${fail3.length}: ${JSON.stringify(fail3.map((r) => (/503|UNAVAILABLE|high demand/i.test(r.error) ? '503' : 'other')))})`);
console.log('post | images | runs | prompt tokens mean/max | output tokens mean/max | seconds mean/max | baseline M prompt tokens');
for (const id of IDS) {
  const rs = runsOf(ok3, id); if (!rs.length) continue;
  const pt = rs.map((r) => r.usage?.promptTokens ?? NaN), ot = rs.map((r) => r.usage?.outputTokens ?? NaN), s = rs.map((r) => r.ms / 1000);
  const bp = runsOf(base, id)[0]?.usage?.promptTokens;
  console.log(`${id} | ${rs[0].images} | ${rs.length} | ${f0(mean(pt))}/${f0(Math.max(...pt))} | ${f0(mean(ot))}/${f0(Math.max(...ot))} | ${f1(mean(s))}/${f1(Math.max(...s))} | ${bp ?? 'n/a'}`);
}
