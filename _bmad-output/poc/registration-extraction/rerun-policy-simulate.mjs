// Offline: what would a second look at the event count buy? Re-uses the OK calls of the gate (no model call, no network).
//   node rerun-policy-simulate.mjs [--runs private/rc-gate-runs.jsonl] [--posts private/rc-gate-posts.json] [--raw private/rc-raw] [--arm A|RC|both] [--ref mode|stored]
//                                  [--out out/rerun-policy-summary.json] [--detail]
// Reference count per post = most frequent event count among the OK A calls (tie: the stored count), as in rc-gate-analyze.mjs.
// --ref stored uses the event count stored in production for the post instead (a second view: the mode of A hides a post on which A loses events every time).
// A policy turns the calls of one post and arm into ONE final event count; every combination of calls that the policy could have drawn is
// enumerated (equal weights), so the figures are exact for these 8 runs per cell and do not depend on a random seed.
// Reported per policy: share of final counts below the reference (lost), above it (extra), exact, and the average number of extraction calls.
// Policies (n = the event count of a call):
//   single              one call (today)
//   max2                two calls, take the larger count
//   max3                three calls, take the largest
//   median3             three calls, take the middle count (majority vote when two agree)
//   2-then-3            two calls; if they differ run a third and take the median of the three; else done
//   rerun-if-lt2        a second call only when the first returned fewer than 2 events or said groupingReason single-event; keep the larger count
// A count that is above the reference is NOT known to be wrong (the reference is the most frequent answer, not the truth): "extra" is shown so the
// risk of the max rules can be judged, nothing here decides which count is true.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const runsFile = arg('--runs', 'private/rc-gate-runs.jsonl'), postsFile = arg('--posts', 'private/rc-gate-posts.json'), rawDir = arg('--raw', 'private/rc-raw');
const refMode = arg('--ref', 'mode'), armSel = arg('--arm', 'both'), outFile = arg('--out', 'out/rerun-policy-summary.json'), detail = a.includes('--detail');
const posts = JSON.parse(readFileSync(postsFile, 'utf8'));
const lines = readFileSync(runsFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const ok = lines.filter((l) => l.ok && (l.arm === 'A' || l.arm === 'RC') && posts.includes(l.pid));
const median = (xs) => [...xs].sort((p, q) => p - q)[Math.floor(xs.length / 2)];

const ref = {}; const stored = {};
for (const pid of posts) {
  const A = ok.filter((l) => l.pid === pid && l.arm === 'A');
  const freq = new Map(); for (const l of A) freq.set(l.events, (freq.get(l.events) ?? 0) + 1);
  let r = null, best = 0, tie = false;
  for (const [k, v] of freq) { if (v > best) { best = v; r = k; tie = false; } else if (v === best) tie = true; }
  stored[pid] = (A[0] ?? ok.find((l) => l.pid === pid))?.storedEvents ?? null;
  ref[pid] = tie || r === null ? stored[pid] : r;
}
if (refMode === 'stored') for (const pid of posts) ref[pid] = stored[pid];
const cells = {}; // pid|arm -> [{n, single}]
for (const l of ok) {
  let j; try { j = JSON.parse(readFileSync(`${rawDir}/${l.pid}-${l.arm}-${l.run}-${l.attempt}.json`, 'utf8')); } catch { continue; }
  (cells[`${l.pid}|${l.arm}`] ??= []).push({ n: l.events, single: l.events < 2 || j.groupingReason === 'single-event' });
}
const combos = (xs, k) => (k === 0 ? [[]] : xs.flatMap((x, i) => combos(xs.slice(i + 1), k - 1).map((rest) => [x, ...rest])));
const policies = {
  'single (today)': (xs) => xs.map((x) => ({ w: 1, calls: 1, n: x.n })),
  'max2': (xs) => combos(xs, 2).map((c) => ({ w: 1, calls: 2, n: Math.max(...c.map((x) => x.n)) })),
  'max3': (xs) => combos(xs, 3).map((c) => ({ w: 1, calls: 3, n: Math.max(...c.map((x) => x.n)) })),
  'median3': (xs) => combos(xs, 3).map((c) => ({ w: 1, calls: 3, n: median(c.map((x) => x.n)) })),
  '2-then-3': (xs) => combos(xs, 3).flatMap((c) => {
    // the first two calls are drawn at random, the third is the remaining draw: expand each triple into its 3 ordered "first two" choices
    return [[0, 1, 2], [0, 2, 1], [1, 2, 0]].map(([i, j, k]) => {
      const p = c[i].n, q = c[j].n;
      return p === q ? { w: 1, calls: 2, n: p } : { w: 1, calls: 3, n: median([p, q, c[k].n]) };
    });
  }),
  'rerun-if-lt2-or-single-event, keep larger': (xs) => combos(xs, 2).flatMap((c) => [[c[0], c[1]], [c[1], c[0]]].map(([f, s]) => (f.single ? { w: 1, calls: 2, n: Math.max(f.n, s.n) } : { w: 1, calls: 1, n: f.n }))),
};
function evaluate(pid, arm, f) {
  const xs = cells[`${pid}|${arm}`] ?? [];
  const need = f === policies['max3'] || f === policies['median3'] || f === policies['2-then-3'] ? 3 : f === policies['single (today)'] ? 1 : 2;
  if (xs.length < need) return null;
  const outs = f(xs); const tw = outs.reduce((s, o) => s + o.w, 0);
  const share = (cond) => outs.filter(cond).reduce((s, o) => s + o.w, 0) / tw;
  return { lost: share((o) => o.n < ref[pid]), extra: share((o) => o.n > ref[pid]), exact: share((o) => o.n === ref[pid]), calls: outs.reduce((s, o) => s + o.w * o.calls, 0) / tw };
}
const arms = armSel === 'both' ? ['A', 'RC'] : [armSel];
const summary = { generated: new Date().toISOString().slice(0, 10), models: [...new Set(lines.map((l) => l.model))], gatePosts: posts.length, calls: ok.length, results: {} };
summary.reference = refMode;
console.log(`models ${summary.models.join(', ')}; OK gate calls ${ok.length}; reference = ${refMode === 'stored' ? 'stored production count' : 'most frequent A count'}`);
const multi = posts.filter((p) => ref[p] >= 2);
for (const arm of arms) {
  console.log(`\n== arm ${arm}; per-post average over the ${multi.length} posts whose reference is 2 events or more (equal weight per post)`);
  const rows = []; summary.results[arm] = {};
  for (const [name, f] of Object.entries(policies)) {
    const per = multi.map((p) => evaluate(p, arm, f)).filter(Boolean);
    const avg = (k) => +(per.reduce((s, x) => s + x[k], 0) / per.length).toFixed(3);
    const row = { policy: name, posts: per.length, lost: avg('lost'), extra: avg('extra'), exact: avg('exact'), calls_per_post: +avg('calls').toFixed(2) };
    rows.push(row); summary.results[arm][name] = row;
  }
  console.table(rows);
  if (detail) {
    const wp = {}; for (const p of multi) { wp[`#${posts.indexOf(p) + 1} (ref ${ref[p]})`] = Object.fromEntries(Object.entries(policies).map(([n, f]) => { const e = evaluate(p, arm, f); return [n, e ? `lost ${e.lost.toFixed(2)} extra ${e.extra.toFixed(2)}` : 'n/a']; })); }
    console.log('per post:'); console.dir(wp, { depth: 3 });
  }
}
// single-event posts: does a max rule invent events?
const single = posts.filter((p) => ref[p] < 2);
for (const arm of arms) {
  const per = single.map((p) => evaluate(p, arm, policies['max2'])).filter(Boolean);
  if (per.length) console.log(`posts whose reference is one event (${single.length}), arm ${arm}: max2 gives a count above the reference in ${(per.reduce((s, x) => s + x.extra, 0) / per.length * 100).toFixed(0)}% of the draws (average over posts)`);
}
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(summary, null, 2));
console.log(`\nwritten ${outFile}`);
