// Offline scorer for the RC vs RC8 interleave run (same day, same key, arms alternated per post and run).
// Reads private/rc-interleave-runs.jsonl and private/rc-gate-truth.json; prints counts only (post ids, no captions).
import { readFileSync } from 'node:fs';
const truth = JSON.parse(readFileSync('private/rc-gate-truth.json', 'utf8')).counts;
const lines = readFileSync('private/rc-interleave-runs.jsonl', 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const pids = [...new Set(lines.map((l) => l.pid))];
const arms = ['RC', 'RC8'];
const tot = { RC: { n: 0, fewer: 0, more: 0, exact: 0, zero: 0, cap: 0, parse: 0 }, RC8: { n: 0, fewer: 0, more: 0, exact: 0, zero: 0, cap: 0, parse: 0 } };
const rows = [];
for (const pid of pids) {
  const row = { post: pid, verified: truth[pid] };
  for (const arm of arms) {
    const all = lines.filter((l) => l.pid === pid && l.arm === arm);
    const ok = all.filter((l) => l.ok);
    const c = { n: ok.length, fewer: 0, more: 0, exact: 0, zero: 0 };
    for (const l of ok) { if (l.events === 0) c.zero++; else if (l.events < truth[pid]) c.fewer++; else if (l.events > truth[pid]) c.more++; else c.exact++; }
    const cap = all.filter((l) => l.capHit).length, parse = all.filter((l) => l.parseError).length;
    for (const k of ['n', 'fewer', 'more', 'exact', 'zero']) tot[arm][k] += c[k];
    tot[arm].cap += cap; tot[arm].parse += parse;
    row[arm] = `${c.fewer} fewer / ${c.exact} exact / ${c.more} more (${c.n} ok${c.zero ? `, ${c.zero} zero` : ''}${cap ? `, ${cap} cap` : ''})`;
    row[arm + ' events'] = ok.map((l) => l.events).join(',');
  }
  rows.push(row);
}
console.table(rows);
for (const a of arms) console.log(a, tot[a], 'fewer rate', (tot[a].fewer / tot[a].n).toFixed(3), 'exact rate', (tot[a].exact / tot[a].n).toFixed(3));
// exact one-sided Fisher on pooled fewer vs not-fewer (RC8 worse than RC)
function lg(n) { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; }
const lc = (n, k) => lg(n) - lg(k) - lg(n - k);
const a = tot.RC8.fewer, b = tot.RC8.n - a, c = tot.RC.fewer, d = tot.RC.n - c, N = a + b + c + d, r1 = a + b, c1 = a + c;
let p = 0; for (let x = a; x <= Math.min(r1, c1); x++) { if (r1 - x < 0 || c1 - x < 0 || N - r1 - c1 + x < 0) continue; p += Math.exp(lc(r1, x) + lc(N - r1, c1 - x) - lc(N, c1)); }
console.log(`one-sided Fisher p (RC8 more "fewer" than RC), pooled: ${p.toFixed(4)}`);
