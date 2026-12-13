// POC (2026-12-13, merge POC stage 1; NEW file): analysis of private/merge-slide-tier-runs.jsonl (arm M) against the baselines. Offline, no model call.
//   node merge-slide-tier-analyze.mjs [--runs private/merge-slide-tier-runs.jsonl]
// P1 covers vs 11.13 (slide-map-runs-prod.jsonl + slide-cover.mjs); P2 promo lists, P3 positive control, P4 no invented price (tier-options.mjs decideTiersPerEvent);
// P5 mechanics. Aggregates and generic ids only on stdout (C1..C4, K1..K4, E1..En): never captions, names or urls.
import { readFileSync, existsSync } from 'node:fs';
import { decideCovers } from './slide-cover.mjs';
import { decideTiersPerEvent, amountOf } from './tier-options.mjs';
const L = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const argv = process.argv.slice(2);
const RUNS = argv.includes('--runs') ? argv[argv.indexOf('--runs') + 1] : 'private/merge-slide-tier-runs.jsonl';
const PIDS = { C1: 'Df9JOHkoCST', C2: 'DfzUk-8msPo', C3: 'Df7DJodEoR6', C4: 'Df6RcryoKou', K1: 'Df1Fz2AoBZb', K2: 'Df4iDb9nyWl', K3: 'Dfzv2zKGmJI', K4: 'Df6zNtvEv0b' };
const names = JSON.parse(readFileSync('private/slide-map-names-prod.json', 'utf8'));
const longRows = new Map(L('private/long-carousel-runs.jsonl').map((r) => [r.pid, r]));
const baseSlide = L('private/slide-map-runs-prod.jsonl').filter((r) => r.ok);
const runsAll = L(RUNS);
const ok = runsAll.filter((r) => r.ok);
const fails = runsAll.filter((r) => !r.ok);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f0 = (x) => (Number.isFinite(x) ? Math.round(x) : 'n/a');
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
const runsOf = (id) => ok.filter((r) => r.id === id).sort((a, b) => a.run - b.run);
const evNames = (id) => (id[0] === 'C' ? names[PIDS[id]] : longRows.get(PIDS[id]).prices.map((p) => String(p.name)));
const cover = (c) => (c.slide === null ? 'post' : String(c.slide));

console.log(`runs file: ${ok.length} ok lines, ${fails.length} failed attempts (${runsAll.length} attempts in all)`);

// ---------- P1 covers
console.log('\n== P1 covers (C1-C4), cover per event: slide number or "post" (no dedicated slide), E1..En = order in the event list');
const base = {}; // id -> {perRun: [[covers]], agree}
for (const id of ['C1', 'C2', 'C3', 'C4']) {
  const ev = evNames(id);
  const rows = baseSlide.filter((r) => r.id === PIDS[id]);
  const vecs = rows.map((r) => decideCovers(r.slides, ev, { maxEventsOnSlide: 1 }).map(cover));
  base[id] = { vecs, agree: vecs.length > 0 && vecs.every((v) => v.join() === vecs[0].join()), ev };
}
const p1 = {};
for (const id of ['C1', 'C2', 'C3', 'C4']) {
  const ev = base[id].ev, b = base[id].vecs[0];
  const rs = runsOf(id);
  const vecs = rs.map((r) => decideCovers(r.slides, ev, { maxEventsOnSlide: 1 }).map(cover));
  const identical = vecs.length > 0 && vecs.every((v) => v.join() === vecs[0].join());
  const perEvent = ev.map((_, i) => vecs.filter((v) => v[i] === b[i]).length);
  const eventsOk = perEvent.filter((n) => n >= 3).length;
  p1[id] = { runs: vecs.length, identical, allEventsOk: vecs.length > 0 && eventsOk === ev.length };
  console.log(`${id}: events ${ev.length}; baseline runs ${base[id].vecs.length}, agree with each other ${base[id].agree}; baseline [${b.map((x, i) => `E${i + 1}=${x}`).join(' ')}]`);
  console.log(`    merged runs ${vecs.length}: identical across runs ${identical}; per event, runs equal to baseline (need >=3 of 4): ${perEvent.map((n, i) => `E${i + 1}=${n}`).join(' ')}`);
  vecs.forEach((v, k) => { const diff = v.map((x, i) => (x === b[i] ? null : `E${i + 1}:${b[i]}->${x}`)).filter(Boolean); if (diff.length) console.log(`    run ${rs[k].run} differs: ${diff.join(' ')}`); });
  if (id === 'C3' || id === 'C2') { // slide rows per merged run, for the by-eye check (event indexes only)
    rs.forEach((r) => console.log(`    run ${r.run} slides: ${[...r.slides].sort((a, b) => a.slide - b.slide).map((s) => `${s.slide}:${s.events.map((e) => 'E' + (ev.indexOf(e) + 1)).join(',') || '-'}`).join(' ')}`));
  }
}
const p1ok = Object.values(p1).filter((x) => x.runs === 4 && x.allEventsOk).length, p1stab = Object.values(p1).filter((x) => x.runs === 4 && x.identical).length;
console.log(`P1 verdict: posts with every event equal to baseline in >=3 of 4 runs ${p1ok}/4 (need 4/4); posts identical across the 4 runs ${p1stab}/4 (need >=3) -> ${p1ok === 4 && p1stab >= 3 ? 'PASS' : 'NOT PASS (or runs missing)'}`);

// ---------- tiers helpers
const optionsOf = (r) => r.options ?? [];
const tiers = (r, ev) => decideTiersPerEvent(optionsOf(r), ev);
const amts = (os) => os.map((o) => o.price ?? '-').join(' | ');

// ---------- P2 promo lists
console.log('\n== P2 promo lists as negatives (K2-K4, one event each: a mechanism probe, production would not send them to this call)');
let p2emit = 0, p2any = 0, p2n = 0;
for (const id of ['K2', 'K3', 'K4']) {
  const ev = evNames(id), b = longRows.get(PIDS[id]).E.options;
  const bt = decideTiersPerEvent(b, ev);
  console.log(`${id}: baseline (11.18, 1 run, older wording) options ${b.length}, tiers emitted ${bt.some((t) => t.emit)}; baseline amounts: ${amts(b)}`);
  for (const r of runsOf(id)) {
    const t = tiers(r, ev), emit = t.some((x) => x.emit);
    p2n++; if (emit) p2emit++; if (optionsOf(r).length) p2any++;
    console.log(`    run ${r.run}: options ${optionsOf(r).length}, priced ${optionsOf(r).filter((o) => o.price).length}, kinds ${[...new Set(optionsOf(r).map((o) => o.kind))].join('/') || '-'}, tiers emitted ${emit}; amounts: ${amts(optionsOf(r)) || '-'}`);
  }
}
console.log(`P2 verdict: runs emitting tiers ${p2emit}/${p2n} (need 0 of 12); runs with any option ${p2any}/${p2n} -> ${p2n === 12 && p2emit === 0 ? 'PASS' : 'NOT PASS (or runs missing)'}`);

// ---------- P3 positive control
console.log('\n== P3 positive control (K1: real ticket list)');
{
  const id = 'K1', ev = evNames(id), b = longRows.get(PIDS[id]).E.options;
  const festival = b[0]?.event; // the event 11.18 put its 13 options on
  const fIdx = ev.indexOf(festival);
  console.log(`baseline 11.18: options ${b.length}, on E${fIdx + 1}; distinct kinds ${[...new Set(b.map((o) => o.kind))].join('/')}`);
  let emitRuns = 0;
  const rs = runsOf(id);
  for (const r of rs) {
    const t = tiers(r, ev), os = optionsOf(r);
    const per = ev.map((n, i) => `E${i + 1}=${os.filter((o) => o.event === n).length}`).join(' ') + ` GENERAL=${os.filter((o) => o.event === 'GENERAL').length}`;
    const emit = fIdx >= 0 && t[fIdx].emit; if (emit) emitRuns++;
    console.log(`    run ${r.run}: options ${os.length} (${per}); tiers emitted per event ${t.map((x, i) => `E${i + 1}=${x.emit}`).join(' ')}; kinds ${[...new Set(os.map((o) => o.kind))].join('/') || '-'}; distinct amounts on E${fIdx + 1} ${t[fIdx]?.amounts.length}`);
  }
  console.log(`P3 verdict: tiers for the festival event in ${emitRuns}/${rs.length} runs (need 4 of 4) -> ${rs.length === 4 && emitRuns === 4 ? 'PASS' : 'NOT PASS (or runs missing)'}`);
}

// ---------- P4 no invented price
console.log('\n== P4 priced options on C1-C4 (no caption, so no price expected)');
let p4runs = 0, p4priced = 0, p4opts = 0;
for (const id of ['C1', 'C2', 'C3', 'C4']) {
  for (const r of runsOf(id)) {
    const os = optionsOf(r), priced = os.filter((o) => o.price);
    p4runs++; p4opts += os.length; if (priced.length) p4priced++;
    if (os.length) console.log(`    ${id} run ${r.run}: options ${os.length}, priced ${priced.length}${priced.length ? `; amounts: ${amts(priced)}; slide of price to check by eye` : ''}`);
  }
}
console.log(`P4 verdict: runs with a priced option ${p4priced}/${p4runs} (need 0 of 16); runs with any option ${p4opts ? 'yes, ' + p4opts + ' options in all' : 'none'} -> ${p4runs === 16 && p4priced === 0 ? 'PASS' : 'NOT PASS (or runs missing)'}`);

// ---------- P5 mechanics
console.log('\n== P5 mechanics');
const okRuns = ok.length, parsed = ok.filter((r) => r.parsedOk).length, stop = ok.filter((r) => r.finish === 'STOP').length;
console.log(`ok lines ${okRuns}; JSON parsed ${parsed}/${okRuns}; finishReason STOP ${stop}/${okRuns}; other finish: ${JSON.stringify(ok.filter((r) => r.finish !== 'STOP').map((r) => `${r.id}/${r.run}/${r.finish}`))}; request attempts used ${runsAll.length}`);
console.log('post | runs | prompt tokens mean/max | output tokens mean/max | seconds mean/max');
for (const id of Object.keys(PIDS)) {
  const rs = runsOf(id); if (!rs.length) continue;
  const pt = rs.map((r) => r.usage?.promptTokens ?? NaN), ot = rs.map((r) => r.usage?.outputTokens ?? NaN), s = rs.map((r) => r.ms / 1000);
  console.log(`${id} | ${rs.length} | ${f0(mean(pt))}/${f0(Math.max(...pt))} | ${f0(mean(ot))}/${f0(Math.max(...ot))} | ${f1(mean(s))}/${f1(Math.max(...s))}`);
}
const bs = baseSlide;
console.log(`stand-alone slide map (11.13, same 4 C posts, 2 runs): prompt tokens ${Math.min(...bs.filter((r) => [PIDS.C1, PIDS.C2, PIDS.C3, PIDS.C4].includes(r.id)).map((r) => r.usage.promptTokens))}-${Math.max(...bs.filter((r) => [PIDS.C1, PIDS.C2, PIDS.C3, PIDS.C4].includes(r.id)).map((r) => r.usage.promptTokens))}; seconds mean ${f1(mean(bs.map((r) => r.ms / 1000)))} max ${f1(Math.max(...bs.map((r) => r.ms / 1000)))}`);
const allOk = okRuns === 32 && parsed === 32 && stop === 32;
console.log(`P5 verdict: 32 of 32 parsed and STOP -> ${allOk ? 'PASS' : 'NOT PASS (or runs missing)'}`);
