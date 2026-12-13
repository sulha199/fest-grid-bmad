// POC (2026-12-13, merge POC stage 2; NEW file): analysis of private/merge-slide-tier-s2-runs.jsonl (arm M on T1..T9) against the text-only tier call v3 (arm T). Offline, no model call.
//   node merge-slide-tier-s2-analyze.mjs [--runs private/merge-slide-tier-s2-runs.jsonl] [--detail]
// Q1 wrong event (M vs T signature per event, 11.12 code check), Q2 no price, Q3 covers, Q4 mechanics.
// Stdout: generic ids (T1..T9, E1..En) and amounts only, never captions, names or urls. --detail adds option audience/kind per run for the by-eye check.
import { readFileSync, existsSync } from 'node:fs';
import { decideCovers } from './slide-cover.mjs';
import { decideTiersPerEvent, amountOf } from './tier-options.mjs';
const L = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const argv = process.argv.slice(2);
const RUNS = argv.includes('--runs') ? argv[argv.indexOf('--runs') + 1] : 'private/merge-slide-tier-s2-runs.jsonl';
const DETAIL = argv.includes('--detail');
const PIDS = { T1: 'DeeME3DAcRk', T2: 'DfWjrm1IAc0', T3: 'Dd8pCo4FL39', T4: 'DfPdYDLRMUQ', T5: 'DeeAONmFE4r', T6: 'DftN9AjkeBX', T9: 'DfjbOyUE37h' };
const SAMPLE = { T1: 'S01', T2: 'S03', T3: 'S04', T4: 'S05', T5: 'S06', T6: 'S07', T9: 'S60' };
const IDS = Object.keys(PIDS);
const sample = new Map(L('private/sample.jsonl').map((r) => [r.platform_post_id, r]));
const tAll = L('private/tier-call-event-v3-runs.jsonl').filter((r) => r.ok && r.parsedOk);
const runsAll = L(RUNS), ok = runsAll.filter((r) => r.ok), fails = runsAll.filter((r) => !r.ok);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f0 = (x) => (Number.isFinite(x) ? Math.round(x) : 'n/a');
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
const runsOf = (id) => ok.filter((r) => r.id === id).sort((a, b) => a.run - b.run);
const tRuns = (id) => tAll.filter((r) => r.id === SAMPLE[id]).sort((a, b) => a.run - b.run);
const names = (id) => { const e = sample.get(PIDS[id]).event_names; return typeof e === 'string' ? JSON.parse(e) : e; };
const caption = (id) => String(sample.get(PIDS[id]).caption ?? '');
const cover = (c) => (c.slide === null ? 'post' : String(c.slide));

// signature of the options per event: own options -> sorted amounts ('?' = no amount); GENERAL options listed apart
const sigOf = (options, ev) => {
  const amt = (o) => { const a = amountOf(o.price); return a === null ? '?' : String(a); };
  const own = ev.map((n) => (options ?? []).filter((o) => o.event === n).map(amt).sort().join(','));
  const gen = (options ?? []).filter((o) => o.event === 'GENERAL' || !ev.includes(o.event)).map(amt).sort().join(',');
  return { own, gen };
};
const sigStr = (s) => s.own.map((x, i) => `E${i + 1}[${x || '-'}]`).join(' ') + (s.gen ? ` G[${s.gen}]` : '');
const sameSig = (a, b) => a.gen === b.gen && a.own.join('|') === b.own.join('|');

console.log(`runs file: ${ok.length} ok lines, ${fails.length} failed attempts (${runsAll.length} attempts in all)`);

// ---------- Q1
console.log('\n== Q1 wrong event: M (4 runs) vs T (text only, 2 runs) per event, amounts per own option, G = GENERAL options');
let mRuns = 0, mDiff = 0, ttPairs = 0, ttDiff = 0, codeFlags = 0;
for (const id of IDS) {
  const ev = names(id), ts = tRuns(id), ms = runsOf(id);
  const tSigs = ts.map((r) => sigOf(r.options, ev));
  if (tSigs.length === 2) { ttPairs++; if (!sameSig(tSigs[0], tSigs[1])) ttDiff++; }
  console.log(`${id} (${ev.length} events): T run1 ${tSigs[0] ? sigStr(tSigs[0]) : 'n/a'}${tSigs.length === 2 ? `; T run2 ${sameSig(tSigs[0], tSigs[1]) ? 'same' : sigStr(tSigs[1])}` : ''}`);
  for (const r of ms) {
    const s = sigOf(r.options, ev); mRuns++;
    const diffs = tSigs.every((t) => !sameSig(s, t)); if (diffs) mDiff++;
    // 11.12 code check: an event whose own options equal another event's (non-empty), an event without options while others have
    const nonEmpty = s.own.filter(Boolean);
    const dupe = nonEmpty.length !== new Set(nonEmpty).size;
    const gap = nonEmpty.length > 0 && nonEmpty.length < ev.length && !s.gen;
    if (dupe || gap) codeFlags++;
    console.log(`    M run ${r.run}: ${sigStr(s)}${diffs ? '  <-- differs from both T runs' : ''}${dupe ? '  [code check: identical options on two events]' : ''}${gap ? '  [code check: event without options while others have]' : ''}`);
    if (DETAIL && r.options.length) console.log(`       options: ${r.options.map((o) => `E${ev.indexOf(o.event) + 1 || 'G'}/${o.kind}/${o.audience}/${o.price ?? '-'}`).join(' ; ')}`);
  }
}
console.log(`Q1 counts: M runs ${mRuns}; M runs whose signature differs from BOTH T runs ${mDiff} (each to be opened by eye, classes a/b/c/d); runs flagged by the 11.12 code check ${codeFlags}; T-vs-T pairs ${ttPairs}, disagreeing ${ttDiff}`);

// ---------- Q2
console.log('\n== Q2 no price (T3, T5, T9 no price in caption; T1 free): tiers emitted and priced options; amounts checked against the caption text');
for (const id of ['T3', 'T5', 'T9', 'T1']) {
  const ev = names(id), cap = caption(id);
  for (const r of runsOf(id)) {
    const t = decideTiersPerEvent(r.options, ev), emitN = t.filter((x) => x.emit).length, priced = r.options.filter((o) => o.price);
    const inCap = (o) => { const a = amountOf(o.price); if (a === null) return 'unreadable'; if (a === 0) return 'free'; const d = String(a), k = String(a / 1000); return cap.replace(/[.\s,]/g, '').includes(d) || new RegExp(`\\b${k}\\s?(k|rb|ribu)\\b`, 'i').test(cap) ? 'in caption' : 'NOT in caption'; };
    console.log(`${id} run ${r.run}: options ${r.options.length}, priced ${priced.length}, events with tiers emitted ${emitN}${priced.length ? `; amounts ${priced.map((o) => `${o.price} (${inCap(o)})`).join(' | ')}` : ''}`);
  }
}

// ---------- Q3
console.log('\n== Q3 covers: decideCovers(maxEventsOnSlide 1) per run, cover per event = slide number or "post"');
let stable = 0;
for (const id of IDS) {
  const ev = names(id), rs = runsOf(id);
  const vecs = rs.map((r) => decideCovers(r.slides, ev, { maxEventsOnSlide: 1 }).map(cover));
  const identical = vecs.length > 0 && vecs.every((v) => v.join() === vecs[0].join());
  if (identical && vecs.length === 4) stable++;
  console.log(`${id}: ${vecs.length} runs, identical ${identical}; ${vecs.map((v, i) => `run${rs[i].run}[${v.map((x, k) => `E${k + 1}=${x}`).join(' ')}]`).join(' ')}`);
  if (!identical || DETAIL) rs.forEach((r) => console.log(`    run ${r.run} slides: ${[...r.slides].sort((a, b) => a.slide - b.slide).map((s) => `${s.slide}:${s.events.map((e) => 'E' + (ev.indexOf(e) + 1)).join(',') || '-'}`).join(' ')}`));
}
console.log(`Q3 count: posts identical across 4 runs ${stable}/${IDS.length} (rule: at least 8 of 9; 7 posts here, so 6 of 7 is the proportional bar)`);

// ---------- Q4
console.log('\n== Q4 mechanics');
const parsed = ok.filter((r) => r.parsedOk).length, stop = ok.filter((r) => r.finish === 'STOP').length;
console.log(`ok lines ${ok.length}; JSON parsed ${parsed}/${ok.length}; finishReason STOP ${stop}/${ok.length}; other finish: ${JSON.stringify(ok.filter((r) => r.finish !== 'STOP').map((r) => `${r.id}/${r.run}/${r.finish}`))}; attempts used ${runsAll.length} (failed ${fails.length}: ${JSON.stringify(fails.reduce((a, r) => ((a[/503|UNAVAILABLE|high demand/i.test(r.error) ? '503' : 'other'] = (a[/503|UNAVAILABLE|high demand/i.test(r.error) ? '503' : 'other'] || 0) + 1), a), {}))})`);
console.log('post | images | runs | prompt tokens mean/max | output tokens mean/max | seconds mean/max');
for (const id of IDS) {
  const rs = runsOf(id); if (!rs.length) continue;
  const pt = rs.map((r) => r.usage?.promptTokens ?? NaN), ot = rs.map((r) => r.usage?.outputTokens ?? NaN), s = rs.map((r) => r.ms / 1000);
  console.log(`${id} | ${rs[0].images} | ${rs.length} | ${f0(mean(pt))}/${f0(Math.max(...pt))} | ${f0(mean(ot))}/${f0(Math.max(...ot))} | ${f1(mean(s))}/${f1(Math.max(...s))}`);
}
