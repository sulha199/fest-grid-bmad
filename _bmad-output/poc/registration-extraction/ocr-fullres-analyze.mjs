// POC (2026-12-13, OCR session; NEW file): Part 4 analysis. Run with: npx tsx ocr-fullres-analyze.mjs
// Same detector as Part 1 (registration cue required; recap suppression off). Counts and timings only on stdout; per-key detail goes to private/fullres-detail.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { detectRegistrationPhones } from './detect-phones.ts';
const detect = (text, opts) => detectRegistrationPhones(text, { suppressRecap: false, ...opts });
const rows = readFileSync('private/fullres-ocr.jsonl', 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const align = JSON.parse(readFileSync('private/fullres-align.json', 'utf8')).filter((a) => a.status === 'checked');
const alignedKeys = new Set(align.map((a) => a.key));
const by = new Map(); // key|set|pass -> row
for (const r of rows) by.set(`${r.key}|${r.set}|${r.pass}`, r);
const keys = [...alignedKeys];
const nums = (text, opts) => new Set(detect(text, opts).map((p) => p.e164 ?? p.number ?? JSON.stringify(p)));
const arms = { A: ['A'], B: ['B'], C: ['B', 'Cbin', 'Cinv'] };
const found = (key, set, arm, opts) => { const s = new Set(); for (const p of arms[arm]) for (const n of nums(by.get(`${key}|${set}|${p}`)?.text ?? '', opts)) s.add(n); return s.size > 0; };
const pct = (a, b) => `${a} of ${b} (${Math.round((100 * a) / b)}%)`;
const detail = {};
for (const opts of [undefined, { requireCue: false }]) {
  console.log(opts ? '--- cue gate dropped (secondary) ---' : '--- detector as in Part 1 (cue required) ---');
  for (const set of ['cached', 'full']) {
    const line = [];
    for (const arm of ['A', 'B', 'C']) { const f = keys.filter((k) => found(k, set, arm, opts)); line.push(`${arm} ${pct(f.length, keys.length)}`); (detail[`${opts ? 'nocue' : 'cue'}|${set}|${arm}`] = f); }
    console.log(`${set.padEnd(6)} recall: ${line.join('; ')}`);
  }
  // by group
  for (const grp of ['recallFlagged', 'recallCaptionDetected']) {
    const ks = keys.filter((k) => align.find((a) => a.key === k).grp === grp);
    const l = []; for (const set of ['cached', 'full']) for (const arm of ['A', 'B', 'C']) l.push(`${set[0]}${arm} ${ks.filter((k) => found(k, set, arm, opts)).length}/${ks.length}`);
    console.log(`  ${grp}: ${l.join('  ')}`);
  }
  // best arm full-res: union over any arm
  const anyFull = keys.filter((k) => ['A', 'B', 'C'].some((arm) => found(k, 'full', arm, opts)));
  const anyCached = keys.filter((k) => ['A', 'B', 'C'].some((arm) => found(k, 'cached', arm, opts)));
  console.log(`  any arm: cached ${pct(anyCached.length, keys.length)}; full-res ${pct(anyFull.length, keys.length)}`);
}
// Earlier Part 1 reference on the same keys: raw cached (4-worker run) and the earlier upscale arm
const prevRaw = readFileSync('private/ocr-text.jsonl', 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const prevPre = readFileSync('private/ocr-text-pre.jsonl', 'utf8').split('\n').filter(Boolean).map(JSON.parse);
const txtRaw = new Map(), txtPre = new Map();
for (const r of prevRaw) txtRaw.set(`${r.pid}|${r.slide}`, r.text);
for (const r of prevPre) txtPre.set(`${r.pid}|${r.slide}`, r.text);
const prevFound = keys.filter((k) => detect(txtRaw.get(k) ?? '').length > 0 || detect(txtPre.get(k) ?? '').length > 0);
console.log(`earlier runs (raw or upscale arm) on the same ${keys.length} keys: ${pct(prevFound.length, keys.length)}`);
const newHits = keys.filter((k) => !prevFound.includes(k) && ['A', 'B', 'C'].some((arm) => found(k, 'full', arm) || found(k, 'cached', arm)));
console.log(`new hits (found in this run on some arm/set, not found by the earlier raw or upscale run): ${newHits.length}`);
writeFileSync('private/fullres-newhits.json', JSON.stringify(newHits.map((k) => ({ key: k, fullArms: ['A', 'B', 'C'].filter((a) => found(k, 'full', a)), cachedArms: ['A', 'B', 'C'].filter((a) => found(k, 'cached', a)) })), null, 1));
// sizes
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const set of ['cached', 'full']) { const L = keys.map((k) => { const r = by.get(`${k}|${set}|B`); return Math.max(r.w, r.h); }); console.log(`${set} long side: median ${med(L)}, min ${Math.min(...L)}, max ${Math.max(...L)}`); }
// timing (s)
const st = (a) => { const s = a.slice().sort((x, y) => x - y); return `n ${s.length} mean ${(s.reduce((x, y) => x + y, 0) / s.length / 1000).toFixed(2)} median ${(s[Math.floor(s.length / 2)] / 1000).toFixed(2)} p90 ${(s[Math.min(s.length - 1, Math.floor(0.9 * s.length))] / 1000).toFixed(2)} max ${(s[s.length - 1] / 1000).toFixed(2)}`; };
for (const set of ['cached', 'full']) {
  const g = (p) => keys.map((k) => by.get(`${k}|${set}|${p}`).ms);
  console.log(`time ${set} A: ${st(g('A'))}`);
  console.log(`time ${set} B: ${st(g('B'))}`);
  console.log(`time ${set} C: ${st(keys.map((k) => ['B', 'Cbin', 'Cinv'].reduce((s, p) => s + by.get(`${k}|${set}|${p}`).ms, 0)))}`);
}
writeFileSync('private/fullres-detail.json', JSON.stringify(detail, null, 1));
