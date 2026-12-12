// Offline scorer for the formal RC gate (six stage values; no model call). Rule R4 v2 (rc-gate-plan.md section 6) applied to RC.
// RC calls of 2026-12-10: the interleave run (5 posts, private/rc-interleave-runs.jsonl) plus the formal run (6 posts, private/rc-formal-gate-runs.jsonl).
// A comes from the earlier gate file (2026-12-08, cross-day: not controlled for model drift); the earlier RC calls of 2026-12-08 are shown as a reference only.
//   node rc-formal-gate-analyze.mjs [--detail]
import { readFileSync, existsSync } from 'node:fs';
const detail = process.argv.includes('--detail');
const truth = JSON.parse(readFileSync('private/rc-gate-truth.json', 'utf8')).counts;
const rd = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const base = rd('private/rc-gate-runs.jsonl');
const today = [...rd('private/rc-interleave-runs.jsonl').filter((l) => l.arm === 'RC'), ...rd('private/rc-formal-gate-runs.jsonl').filter((l) => l.arm === 'RC')];
const ok = (rows, pid, arm) => rows.filter((l) => l.ok && l.pid === pid && l.arm === arm);
const posts = Object.keys(truth); const tab = []; const T = { A: [0, 0, 0, 0], RC: [0, 0, 0, 0], RC0812: [0, 0, 0, 0] }; // fewer, n, more, exact
let perPostFail = 0;
const cnt = (xs, t) => [xs.filter((l) => l.events > 0 && l.events < t).length, xs.length, xs.filter((l) => l.events > t).length, xs.filter((l) => l.events === t).length];
posts.forEach((pid, i) => {
  const t = truth[pid]; const A = ok(base, pid, 'A'), RC = ok(today, pid, 'RC'), R0 = ok(base, pid, 'RC');
  const [af, an, am, ae] = cnt(A, t), [rf, rn, rm, re] = cnt(RC, t), [zf, zn, zm, ze] = cnt(R0, t);
  const pass = rn === 0 ? null : rf <= af + 1; if (pass === false) perPostFail++;
  T.A = T.A.map((v, k) => v + [af, an, am, ae][k]); T.RC = T.RC.map((v, k) => v + [rf, rn, rm, re][k]); T.RC0812 = T.RC0812.map((v, k) => v + [zf, zn, zm, ze][k]);
  tab.push({ post: detail ? pid : `#${i + 1}`, verified: t, A_ok: an, A_fewer: af, RC_ok: rn, RC_fewer: rf, RC_more: rm, RC0812_ok: zn, RC0812_fewer: zf, post_rule: pass === null ? 'no data' : pass ? 'ok' : 'FAIL' });
});
console.table(tab);
const rate = (n, d) => (d ? (n / d).toFixed(3) : 'n/a');
console.log(`fewer than verified (zero-event answers counted apart): A ${T.A[0]}/${T.A[1]} (${rate(T.A[0], T.A[1])}), RC today ${T.RC[0]}/${T.RC[1]} (${rate(T.RC[0], T.RC[1])}), RC 2026-12-08 ${T.RC0812[0]}/${T.RC0812[1]} (${rate(T.RC0812[0], T.RC0812[1])})`);
console.log(`more than verified: A ${T.A[2]}, RC today ${T.RC[2]}, RC 12-08 ${T.RC0812[2]}; exact: A ${rate(T.A[3], T.A[1])}, RC today ${rate(T.RC[3], T.RC[1])}, RC 12-08 ${rate(T.RC0812[3], T.RC0812[1])}`);
const okRC = today.filter((l) => l.ok); const zero = okRC.filter((l) => l.events === 0).length;
const cap = today.filter((l) => l.capHit).length, perr = today.filter((l) => l.parseError).length, failed = today.filter((l) => !l.ok);
const withRows = okRC.filter((l) => l.events > 0);
const noStage = withRows.filter((l) => l.stageOnAll !== true).length, badStage = withRows.filter((l) => l.stageValid !== l.stageRows).length;
const finish = {}; for (const l of today) { const k = l.ok ? (l.finish ?? 'ok') : `http ${l.http ?? '?'}`; finish[k] = (finish[k] ?? 0) + 1; }
const avg = (k) => Math.round(okRC.map((l) => l[k]).filter((x) => typeof x === 'number').reduce((s, x, _, a) => s + x / a.length, 0));
console.log(`models: ${[...new Set(today.map((l) => l.model))].join(', ')}; RC requests today ${today.length} (ok ${okRC.length}); outcomes ${JSON.stringify(finish)}; zero-event OK answers ${zero}; tokens per OK call: prompt ${avg('promptTokens')}, output ${avg('outputTokens')}`);
const sd = {}; for (const l of okRC) for (const [k, v] of Object.entries(l.stageDist ?? {})) sd[k] = (sd[k] ?? 0) + v; console.log('stage values seen', JSON.stringify(sd));
console.log(`(1) per-post: ${perPostFail} failures -> ${perPostFail === 0 ? 'PASS' : 'FAIL'}`);
console.log(`(2) pooled: RC ${T.RC[0]} vs A ${T.A[0]} -> ${T.RC[0] <= T.A[0] ? 'PASS' : 'FAIL'} (OK calls: RC ${T.RC[1]}, A ${T.A[1]}; rates ${rate(T.RC[0], T.RC[1])} vs ${rate(T.A[0], T.A[1])})`);
console.log(`(3) output-cap hits: ${cap} -> ${cap === 0 ? 'PASS' : 'FAIL'}; (4) stage missing on a row: ${noStage}, value outside the six: ${badStage} -> ${noStage + badStage === 0 ? 'PASS' : 'FAIL'}; (5) parse errors: ${perr} -> ${perr === 0 ? 'PASS' : 'FAIL'}`);
const empty = posts.filter((p) => ok(today, p, 'RC').length === 0).length;
const gate = perPostFail === 0 && T.RC[0] <= T.A[0] && cap === 0 && noStage + badStage === 0 && perr === 0 && empty === 0;
console.log(`GATE (RC six stage values, R4 v2, verified reference): ${gate ? 'PASS' : 'FAIL'}${empty ? ` (${empty} posts without an OK RC call today: incomplete)` : ''}`);
