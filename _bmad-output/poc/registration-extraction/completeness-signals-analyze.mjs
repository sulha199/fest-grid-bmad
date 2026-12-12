// Offline: do the model's self-reported completeness signals flag a call that LOST events? (no model call, no network)
//   node completeness-signals-analyze.mjs [--runs private/rc-gate-runs.jsonl] [--posts private/rc-gate-posts.json] [--raw private/rc-raw]
//                                         [--out out/completeness-signals-summary.json] [--detail]
// Collapsed call = an OK call (arm A or RC) with fewer events than the post's reference count (most frequent event count among the OK A calls,
// tie: the stored count; same rule as rc-gate-analyze.mjs). Signals are read from the raw answers the harness saved (one file per
// post-arm-run-attempt). Output is aggregates only; --detail adds short post numbers (#n), never real post ids.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const runsFile = arg('--runs', 'private/rc-gate-runs.jsonl'), postsFile = arg('--posts', 'private/rc-gate-posts.json'), rawDir = arg('--raw', 'private/rc-raw');
const outFile = arg('--out', 'out/completeness-signals-summary.json'), detail = a.includes('--detail');
const posts = JSON.parse(readFileSync(postsFile, 'utf8'));
const lines = readFileSync(runsFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const ok = lines.filter((l) => l.ok && (l.arm === 'A' || l.arm === 'RC') && posts.includes(l.pid));

// reference count per post
const ref = {};
for (const pid of posts) {
  const A = ok.filter((l) => l.pid === pid && l.arm === 'A');
  const freq = new Map(); for (const l of A) freq.set(l.events, (freq.get(l.events) ?? 0) + 1);
  let r = null, best = 0, tie = false;
  for (const [k, v] of freq) { if (v > best) { best = v; r = k; tie = false; } else if (v === best) tie = true; }
  ref[pid] = tie || r === null ? (A[0] ?? ok.find((l) => l.pid === pid))?.storedEvents ?? null : r;
}

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const calls = [];
let missingRaw = 0;
for (const l of ok) {
  let j;
  try { j = JSON.parse(readFileSync(`${rawDir}/${l.pid}-${l.arm}-${l.run}-${l.attempt}.json`, 'utf8')); } catch { missingRaw++; continue; }
  const ev = Array.isArray(j.events) ? j.events : [];
  const n = ev.length;
  const minEv = num(j.minEventCount);
  const claimed = num(j.claimedItemCount);
  const skipped = Array.isArray(j.skippedItems) ? j.skippedItems.length : 0;
  const schedGap = Math.max(0, ...ev.map((e) => (num(e.minScheduleCount) ?? 0) - (e.schedules?.length ?? 0)));
  const namesGap = Math.max(0, ...ev.map((e) => (Array.isArray(e.expectedScheduleNames) ? e.expectedScheduleNames.length : 0) - (e.schedules?.length ?? 0)));
  const schedAsked = ev.filter((e) => num(e.minScheduleCount) !== null).length, namesAsked = ev.filter((e) => Array.isArray(e.expectedScheduleNames) && e.expectedScheduleNames.length).length;
  const minConf = ev.length ? Math.min(...ev.map((e) => num(e.confidenceScore) ?? 1)) : 1;
  calls.push({
    pid: l.pid, arm: l.arm, n, ref: ref[l.pid], collapsed: n < ref[l.pid], grouping: j.groupingReason ?? null,
    postGap: minEv === null ? 0 : Math.max(0, minEv - n), minEventCountPresent: minEv !== null,
    claimedGap: claimed === null ? 0 : Math.max(0, claimed - n), skipped, moreItemsLikely: j.moreItemsLikely === true,
    schedGap, namesGap, minConf, schedAsked, namesAsked, schedAskedAll: ev.length > 0 && schedAsked === ev.length,
  });
}

const auc = (pos, neg, f) => { // probability that a collapsed call scores higher than a normal one (ties count half)
  if (!pos.length || !neg.length) return null;
  let s = 0; for (const p of pos) for (const q of neg) { const x = f(p), y = f(q); s += x > y ? 1 : x === y ? 0.5 : 0; }
  return +(s / (pos.length * neg.length)).toFixed(2);
};
const sets = { 'all gate calls': calls, 'posts with reference >= 2 events': calls.filter((c) => c.ref >= 2) };
const rules = {
  'minEventCount above events kept': (c) => c.postGap > 0,
  'skippedItems not empty': (c) => c.skipped > 0,
  'claimedItemCount above events kept': (c) => c.claimedGap > 0,
  'moreItemsLikely true': (c) => c.moreItemsLikely,
  'an event: minScheduleCount above its schedules': (c) => c.schedGap > 0,
  'an event: expectedScheduleNames longer than its schedules': (c) => c.namesGap > 0,
  'an event: confidenceScore below 0.90': (c) => c.minConf < 0.9,
  'an event: confidenceScore below 0.95': (c) => c.minConf < 0.95,
};
const scores = {
  'minEventCount - events': (c) => c.postGap,
  'lowest confidenceScore (lower = riskier)': (c) => -c.minConf,
  'max(minScheduleCount - schedules)': (c) => c.schedGap,
  'max(expectedScheduleNames - schedules)': (c) => c.namesGap,
};
const summary = { generated: new Date().toISOString().slice(0, 10), models: [...new Set(lines.map((l) => l.model))], callsAnalysed: calls.length, missingRaw, sets: {} };
console.log(`models ${summary.models.join(', ')}; OK gate calls ${ok.length}; raw answers read ${calls.length}; missing raw ${missingRaw}`);
for (const [name, set] of Object.entries(sets)) {
  const pos = set.filter((c) => c.collapsed), neg = set.filter((c) => !c.collapsed);
  const postsWithCollapse = new Set(pos.map((c) => c.pid)).size;
  console.log(`\n== ${name}: ${set.length} calls, ${pos.length} lost events (in ${postsWithCollapse} post${postsWithCollapse === 1 ? '' : 's'}), ${neg.length} did not`);
  const rows = [];
  for (const [rn, f] of Object.entries(rules)) {
    const tp = pos.filter(f).length, fp = neg.filter(f).length;
    rows.push({ signal: rn, flagged_collapsed: `${tp}/${pos.length}`, flagged_normal: `${fp}/${neg.length}`, precision: tp + fp ? +(tp / (tp + fp)).toFixed(2) : null });
  }
  const anyRule = (c) => c.postGap > 0 || c.skipped > 0 || c.schedGap > 0 || c.namesGap > 0;
  const tp = pos.filter(anyRule).length, fp = neg.filter(anyRule).length;
  rows.push({ signal: 'ANY of: minEventCount, skippedItems, minScheduleCount, expectedScheduleNames', flagged_collapsed: `${tp}/${pos.length}`, flagged_normal: `${fp}/${neg.length}`, precision: tp + fp ? +(tp / (tp + fp)).toFixed(2) : null });
  console.table(rows);
  const aucs = Object.fromEntries(Object.entries(scores).map(([k, f]) => [k, auc(pos, neg, f)]));
  console.log('AUC (0.5 = no better than chance):', aucs);
  const present = { minEventCount_present_on_collapsed: `${pos.filter((c) => c.minEventCountPresent).length}/${pos.length}`, minEventCount_present_on_normal: `${neg.filter((c) => c.minEventCountPresent).length}/${neg.length}` };
  console.log('minEventCount returned:', present);
  const rate = (s, f) => `${s.filter(f).length}/${s.length}`;
  const filled = { 'minScheduleCount on every event of the call (collapsed)': rate(pos, (c) => c.schedAskedAll), 'minScheduleCount on every event of the call (normal)': rate(neg, (c) => c.schedAskedAll), 'expectedScheduleNames on some event (collapsed)': rate(pos, (c) => c.namesAsked > 0), 'expectedScheduleNames on some event (normal)': rate(neg, (c) => c.namesAsked > 0) };
  console.log('how often the fields are returned:', filled);
  const grp = (s) => { const m = {}; for (const c of s) m[c.grouping] = (m[c.grouping] ?? 0) + 1; return m; };
  console.log('groupingReason on collapsed:', grp(pos), '| on normal:', grp(neg));
  if (detail) {
    const byPost = {}; for (const c of set) { const k = posts.indexOf(c.pid) + 1; byPost[k] ??= { calls: 0, collapsed: 0 }; byPost[k].calls++; if (c.collapsed) byPost[k].collapsed++; }
    console.log('per post (#n):', byPost);
  }
  summary.sets[name] = { calls: set.length, collapsed: pos.length, postsWithCollapse, rules: rows, auc: aucs, minEventCountReturned: present, fieldsReturned: filled, groupingOnCollapsed: grp(pos), groupingOnNormal: grp(neg) };
}
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(summary, null, 2));
console.log(`\nwritten ${outFile}`);
