// Offline scorer for the dedicated counting call (count-call.ts) and for "count first, re-extract when the count is higher" (no model call, no network).
//   node count-call-analyze.mjs [--count private/count-call-runs.jsonl] [--runs private/rc-gate-runs.jsonl] [--posts private/rc-gate-posts.json]
//                               [--out out/count-call-summary.json] [--detail]
// Part 1, the counting call alone: per post, how often its count equals the reference (most frequent A extraction count, tie: stored) and the
//   stored production count; stability (share of the most frequent count); how often it is HIGHER than a stored extraction call.
// Part 2, the trigger, simulated against the stored gate runs of arm A and of arm RC: first extraction n1 (one draw), one counting call c (one draw),
//   if c > n1 a second extraction n2 (another draw of the same arm and post) and the final count is max(n1, n2); else n1. Every combination is
//   enumerated with equal weights (exact, no seed). Reported: share of final counts below the reference and below the stored count, share above the
//   reference, and the average number of calls per post (1 extraction + 1 counting + the second extraction when triggered).
// Short post numbers (#n) only; no ids, names or captions are printed.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const countFile = arg('--count', 'private/count-call-runs.jsonl'), runsFile = arg('--runs', 'private/rc-gate-runs.jsonl'), postsFile = arg('--posts', 'private/rc-gate-posts.json');
const outFile = arg('--out', 'out/count-call-summary.json'), detail = a.includes('--detail');
if (!existsSync(countFile)) { console.error(`no ${countFile}: the counting call has not been run`); process.exit(2); }
const posts = JSON.parse(readFileSync(postsFile, 'utf8'));
const rd = (f) => readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const ext = rd(runsFile).filter((l) => l.ok && (l.arm === 'A' || l.arm === 'RC') && posts.includes(l.pid));
const cnt = rd(countFile).filter((l) => l.ok && Number.isInteger(l.eventCount) && posts.includes(l.pid));
const all = rd(countFile);
const models = [...new Set(all.map((l) => l.model))];

const ref = {}, stored = {};
for (const pid of posts) {
  const A = ext.filter((l) => l.pid === pid && l.arm === 'A');
  const freq = new Map(); for (const l of A) freq.set(l.events, (freq.get(l.events) ?? 0) + 1);
  let r = null, best = 0, tie = false;
  for (const [k, v] of freq) { if (v > best) { best = v; r = k; tie = false; } else if (v === best) tie = true; }
  stored[pid] = (A[0] ?? ext.find((l) => l.pid === pid))?.storedEvents ?? null;
  ref[pid] = tie || r === null ? stored[pid] : r;
}
const mode = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m.entries()].sort((p, q) => q[1] - p[1])[0]; };
console.log(`models ${models.join(', ')}; counting requests ${all.length} (OK ${all.filter((l) => l.ok).length}); cap hits ${all.filter((l) => l.capHit).length}; parse errors ${all.filter((l) => l.parseError).length}`);
const toks = cnt.filter((l) => l.promptTokens); if (toks.length) console.log(`average per counting call: ${Math.round(toks.reduce((s, l) => s + l.promptTokens, 0) / toks.length)} prompt tokens, ${Math.round(toks.reduce((s, l) => s + (l.outputTokens ?? 0), 0) / toks.length)} output tokens (A extraction on the same posts: ${Math.round(ext.filter((l) => l.arm === 'A' && l.promptTokens).reduce((s, l) => s + l.promptTokens, 0) / Math.max(1, ext.filter((l) => l.arm === 'A' && l.promptTokens).length))} prompt, ${Math.round(ext.filter((l) => l.arm === 'A' && l.outputTokens).reduce((s, l) => s + l.outputTokens, 0) / Math.max(1, ext.filter((l) => l.arm === 'A' && l.outputTokens).length))} output)`);

// ---- part 1
const rows = [];
const summary = { generated: new Date().toISOString().slice(0, 10), models, countingRequests: all.length, part1: [], part2: {} };
posts.forEach((pid, i) => {
  const cs = cnt.filter((l) => l.pid === pid).map((l) => l.eventCount);
  if (!cs.length) return;
  const [m, mc] = mode(cs);
  const row = { post: detail ? pid : `#${i + 1}`, stored: stored[pid], ref: ref[pid], calls: cs.length, counts: [...new Set(cs)].sort().map((c) => `${c}x${cs.filter((x) => x === c).length}`).join(' '), eqRef: `${cs.filter((c) => c === ref[pid]).length}/${cs.length}`, eqStored: `${cs.filter((c) => c === stored[pid]).length}/${cs.length}`, modeShare: +(mc / cs.length).toFixed(2) };
  rows.push(row); summary.part1.push(row);
});
console.table(rows);
const pool = (f) => { const xs = cnt.filter((l) => posts.includes(l.pid)); return `${xs.filter(f).length}/${xs.length}`; };
console.log(`counting call equals the reference: ${pool((l) => l.eventCount === ref[l.pid])}; equals the stored count: ${pool((l) => l.eventCount === stored[l.pid])}; below the stored count: ${pool((l) => l.eventCount < stored[l.pid])}; above it: ${pool((l) => l.eventCount > stored[l.pid])}`);

// ---- part 2
const ex = (pid, arm) => ext.filter((l) => l.pid === pid && l.arm === arm).map((l) => l.events);
const ref2 = (mode_) => (mode_ === 'stored' ? stored : ref);
for (const arm of ['A', 'RC']) {
  const out = {};
  for (const rm of ['mode', 'stored']) {
    const R = ref2(rm);
    const per = [];
    for (const pid of posts) {
      if (!(R[pid] >= 2)) continue;
      const E = ex(pid, arm), C = cnt.filter((l) => l.pid === pid).map((l) => l.eventCount);
      if (E.length < 2 || !C.length) continue;
      // exact expectation: first extraction i and counting call c are uniform; each re-extraction is uniform over the not yet used extraction calls
      let lost = 0, extra = 0, calls = 0, baseLost = 0, lost2 = 0, extra2 = 0, calls2 = 0;
      const n = E.length, nc = C.length;
      for (let i = 0; i < n; i++) {
        if (E[i] < R[pid]) baseLost += 1 / n;
        for (const c of C) {
          const w = 1 / (n * nc);
          if (c <= E[i]) { calls += 2 * w; calls2 += 2 * w; if (E[i] < R[pid]) { lost += w; lost2 += w; } if (E[i] > R[pid]) { extra += w; extra2 += w; } continue; }
          // variant 1: one second extraction
          for (let j = 0; j < n; j++) {
            if (j === i) continue;
            const wj = w / (n - 1); const f = Math.max(E[i], E[j]);
            calls += 3 * wj; if (f < R[pid]) lost += wj; if (f > R[pid]) extra += wj;
            // variant 2: at most 2 more extractions, stop as soon as one reaches the count; final = the largest count seen
            if (E[j] >= c || n < 3) { calls2 += 3 * wj; if (f < R[pid]) lost2 += wj; if (f > R[pid]) extra2 += wj; continue; }
            for (let k = 0; k < n; k++) {
              if (k === i || k === j) continue;
              const wk = wj / (n - 2); const g = Math.max(E[i], E[j], E[k]);
              calls2 += 4 * wk; if (g < R[pid]) lost2 += wk; if (g > R[pid]) extra2 += wk;
            }
          }
        }
      }
      per.push({ lost, extra, calls, baseLost, lost2, extra2, calls2 });
    }
    const avg = (k) => +(per.reduce((s, x) => s + x[k], 0) / Math.max(1, per.length)).toFixed(3);
    out[rm] = { posts: per.length, oneExtraction_lost: avg('baseLost'), countThenReextract_lost: avg('lost'), countThenReextract_extra: avg('extra'), calls_per_post: +avg('calls').toFixed(2), upTo2Reextractions_lost: avg('lost2'), upTo2Reextractions_extra: avg('extra2'), upTo2_calls_per_post: +avg('calls2').toFixed(2) };
  }
  console.log(`\n== arm ${arm}: count first, re-extract when the count is higher (posts with reference >= 2 events, equal weight per post)`);
  console.table(out);
  summary.part2[arm] = out;
}
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(summary, null, 2));
console.log(`written ${outFile}`);
