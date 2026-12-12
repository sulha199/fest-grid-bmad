// Offline simulation of the counting-call trigger against VERIFIED counts (no model call, no network). Owner decision 3 (2026-12-10): scored next to the RC8 gate, not part of it.
//   node rc8-count-trigger.mjs [--count private/count-call-v2-runs.jsonl] [--base private/rc-gate-runs.jsonl] [--rc8 private/rc8-gate-runs.jsonl] [--truth private/rc-gate-truth.json]
// Per post and arm: first extraction n (one draw of that arm's OK calls), one counting call c (one draw of the v2 counting runs); while c > current max and fewer than K re-extractions
// were made, draw another extraction and keep the largest. Exact enumeration with equal weights. K = 0 (no trigger), 1, 2. Short post numbers only.
import { readFileSync } from 'node:fs';
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const rd = (f) => readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const truth = JSON.parse(readFileSync(arg('--truth', 'private/rc-gate-truth.json'), 'utf8')).counts;
const base = rd(arg('--base', 'private/rc-gate-runs.jsonl')), rc8 = rd(arg('--rc8', 'private/rc8-gate-runs.jsonl')), cnt = rd(arg('--count', 'private/count-call-v2-runs.jsonl')).filter((l) => l.ok && Number.isInteger(l.eventCount));
const posts = Object.keys(truth);
const draws = (rows, pid, arm) => rows.filter((l) => l.ok && l.pid === pid && l.arm === arm).map((l) => l.events);
// distribution of the final max after the trigger, given counting value c: returns Map(count -> prob) and expected calls
function final(ext, c, K) {
  const p = new Map(); for (const n of ext) p.set(n, (p.get(n) ?? 0) + 1 / ext.length);
  let state = new Map(p), calls = 1, expRe = 0;
  for (let k = 0; k < K; k++) {
    const next = new Map(); let pTrig = 0;
    for (const [m, pm] of state) {
      if (c > m) { pTrig += pm; for (const [n, pn] of p) { const f = Math.max(m, n); next.set(f, (next.get(f) ?? 0) + pm * pn); } } else next.set(m, (next.get(m) ?? 0) + pm);
    }
    expRe += pTrig; state = next;
  }
  return { state, extra: expRe };
}
const out = {};
for (const arm of ['A', 'RC', 'RC8']) {
  for (const K of [0, 1, 2]) {
    let below = 0, above = 0, exact = 0, n = 0, calls = 0;
    for (const pid of posts) {
      const ext = draws(arm === 'RC8' ? rc8 : base, pid, arm); const cs = cnt.filter((l) => l.pid === pid).map((l) => l.eventCount);
      if (!ext.length || !cs.length) continue;
      const t = truth[pid]; let pb = 0, pa = 0, pe = 0, ex = 0;
      for (const c of cs) { const { state, extra } = final(ext, c, K); for (const [m, pm] of state) { if (m < t) pb += pm / cs.length; else if (m > t) pa += pm / cs.length; else pe += pm / cs.length; } ex += extra / cs.length; }
      below += pb; above += pa; exact += pe; calls += K === 0 ? 1 : 2 + ex; n += 1;
    }
    out[`${arm} K=${K}`] = { posts: n, belowVerified: +(below / n).toFixed(3), aboveVerified: +(above / n).toFixed(3), exact: +(exact / n).toFixed(3), callsPerPost: +(calls / n).toFixed(2) };
  }
}
console.table(out);
console.log('belowVerified = share of final counts under the verified count (post-weighted, each post equal); callsPerPost counts the extraction plus the counting call plus triggered re-extractions (K=0: 1 call).');
