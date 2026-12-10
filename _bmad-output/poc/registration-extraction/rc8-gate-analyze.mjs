// Offline scorer for the RC8 re-gate (no model call, no network). Reference = verified event count per post (R4 v2, owner decision 2026-12-10),
// not the most frequent A count.  node rc8-gate-analyze.mjs [--rc8 private/rc8-gate-runs.jsonl] [--base private/rc-gate-runs.jsonl] [--truth private/rc-gate-truth.json] [--detail]
// A and RC (six stage values) come from the earlier gate file (same model, run on 2026-12-08); RC8 from the re-gate file. Aggregates only; post numbers, not ids, unless --detail.
// Pass rule R4 v2: (1) per post RC8 calls with fewer events than the verified count <= A's + 1; (2) pooled RC8 <= pooled A; (3) zero output-cap hits (RC8 requests);
// (4) stage present on every schedule row of every RC8 call, all values among the eight; (5) no parse errors. More-than-verified, exact and zero-event counts are reported, not gated.
import { readFileSync, existsSync } from 'node:fs';
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const detail = a.includes('--detail');
const truth = JSON.parse(readFileSync(arg('--truth', 'private/rc-gate-truth.json'), 'utf8')).counts;
const rd = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const base = rd(arg('--base', 'private/rc-gate-runs.jsonl')), rc8 = rd(arg('--rc8', 'private/rc8-gate-runs.jsonl'));
const okOf = (rows, pid, arm) => rows.filter((l) => l.ok && l.pid === pid && l.arm === arm);
const posts = Object.keys(truth); const tab = []; const tot = { A: 0, RC: 0, RC8: 0, A_n: 0, RC_n: 0, RC8_n: 0, A_more: 0, RC_more: 0, RC8_more: 0, A_exact: 0, RC_exact: 0, RC8_exact: 0 };
let perPostFail = 0;
posts.forEach((pid, i) => {
  const t = truth[pid]; const A = okOf(base, pid, 'A'), RC = okOf(base, pid, 'RC'), R8 = okOf(rc8, pid, 'RC8');
  const f = (xs) => xs.filter((l) => l.events < t).length, m = (xs) => xs.filter((l) => l.events > t).length, e = (xs) => xs.filter((l) => l.events === t).length;
  const pass = R8.length === 0 ? null : f(R8) <= f(A) + 1;
  if (pass === false) perPostFail++;
  for (const [k, xs] of [['A', A], ['RC', RC], ['RC8', R8]]) { tot[k] += f(xs); tot[k + '_n'] += xs.length; tot[k + '_more'] += m(xs); tot[k + '_exact'] += e(xs); }
  tab.push({ post: detail ? pid : `#${i + 1}`, verified: t, A_ok: A.length, A_fewer: f(A), RC_ok: RC.length, RC_fewer: f(RC), RC8_ok: R8.length, RC8_fewer: f(R8), RC8_more: m(R8), post_rule: pass === null ? 'no data' : pass ? 'ok' : 'FAIL' });
});
console.table(tab);
const rate = (n, d) => (d ? (n / d).toFixed(3) : 'n/a');
console.log(`pooled fewer than verified: A ${tot.A}/${tot.A_n} (${rate(tot.A, tot.A_n)}), RC ${tot.RC}/${tot.RC_n} (${rate(tot.RC, tot.RC_n)}), RC8 ${tot.RC8}/${tot.RC8_n} (${rate(tot.RC8, tot.RC8_n)})`);
console.log(`more than verified: A ${tot.A_more}, RC ${tot.RC_more}, RC8 ${tot.RC8_more}; exact: A ${rate(tot.A_exact, tot.A_n)}, RC ${rate(tot.RC_exact, tot.RC_n)}, RC8 ${rate(tot.RC8_exact, tot.RC8_n)}`);
const r8ok = rc8.filter((l) => l.ok && l.arm === 'RC8'); const failed = rc8.filter((l) => !l.ok);
const cap = rc8.filter((l) => l.capHit).length, perr = rc8.filter((l) => l.parseError).length;
const noStage = r8ok.filter((l) => l.stageOnAll !== true).length, badStage = r8ok.filter((l) => l.stageValid !== l.stageRows).length;
const finish = {}; for (const l of rc8) { const k = l.ok ? (l.finish ?? 'ok') : `http ${l.http ?? '?'}${l.blockReason ? ' ' + l.blockReason : ''}`; finish[k] = (finish[k] ?? 0) + 1; }
const avg = (k) => { const xs = r8ok.map((l) => l[k]).filter((x) => typeof x === 'number'); return xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null; };
console.log(`models: ${[...new Set(rc8.map((l) => l.model))].join(', ')}; RC8 requests ${rc8.length} (ok ${r8ok.length}, failed attempts ${failed.length}); outcomes ${JSON.stringify(finish)}`);
console.log(`tokens per OK RC8 call: prompt ${avg('promptTokens')}, output ${avg('outputTokens')}, thinking ${avg('thinkingTokens')}`);
const stageDist = {}; for (const l of r8ok) for (const [k, v] of Object.entries(l.stageDist ?? {})) stageDist[k] = (stageDist[k] ?? 0) + v; console.log('stage values seen', JSON.stringify(stageDist));
console.log(`(1) per-post rule failures: ${perPostFail} -> ${perPostFail === 0 ? 'PASS' : 'FAIL'}`);
console.log(`(2) pooled: RC8 ${tot.RC8} vs A ${tot.A} -> ${tot.RC8 <= tot.A ? 'PASS' : 'FAIL'}  (note: A has ${tot.A_n} OK calls, RC8 ${tot.RC8_n}; compare rates above if they differ)`);
console.log(`(3) output-cap hits: ${cap} -> ${cap === 0 ? 'PASS' : 'FAIL'}; (4) RC8 calls without stage on every row: ${noStage}, with a value outside the eight: ${badStage} -> ${noStage + badStage === 0 ? 'PASS' : 'FAIL'}; (5) parse errors: ${perr} -> ${perr === 0 ? 'PASS' : 'FAIL'}`);
const empty = posts.filter((p) => okOf(rc8, p, 'RC8').length === 0).length;
const gate = perPostFail === 0 && tot.RC8 <= tot.A && cap === 0 && noStage + badStage === 0 && perr === 0 && empty === 0;
console.log(`GATE (RC8 re-gate, verified reference): ${gate ? 'PASS' : 'FAIL'}${empty ? ` (${empty} posts with no OK RC8 call: incomplete)` : ''}`);
