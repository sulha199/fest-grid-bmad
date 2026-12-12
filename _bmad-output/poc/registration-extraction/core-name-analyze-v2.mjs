// POC (Story 11.8): core-name-analyze.mjs with a configurable runs file; the scoring is copied unchanged.
//   node core-name-analyze-v2.mjs [--runs private/merge-v2-corename-runs.jsonl] [--detail]
// Reads the output of `merge-call-v2.ts --arm C` (fields n, run, ok, core, activity, as core-name.ts writes them). Writes out/core-name-v2-summary.json (aggregates only)
// and prints the pair precision/recall next to the separate-call baseline of out/core-name-summary.json (written by core-name-analyze.mjs).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const NL = String.fromCharCode(10);
const detail = process.argv.includes('--detail');
const ri = process.argv.indexOf('--runs');
const RUNS = ri > 0 ? process.argv[ri + 1] : 'private/merge-v2-corename-runs.jsonl';
const items = readFileSync('private/core-name-set.jsonl', 'utf8').trim().split(NL).map((l, i) => ({ n: i + 1, ...JSON.parse(l) }));
if (!existsSync(RUNS) || !readFileSync(RUNS, 'utf8').trim()) {
  console.log(`no results yet: ${RUNS} is missing or empty. Run merge-call-v2.ts --arm C (without --dry-run) first; nothing to analyse.`);
  process.exit(0);
}
const runs = readFileSync(RUNS, 'utf8').trim().split(NL).filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.ok);
if (!runs.length) { console.log(`${RUNS} holds no ok result; nothing to analyse.`); process.exit(0); }

// gold groups (index = line number of core-name-set.jsonl)
const GROUPS = {
  erafone: [3, 10, 12, 18, 27, 31, 32, 33, 37, 39, 42, 43, 44, 46, 47, 50, 51, 54, 55, 59, 63, 67, 68, 69, 70, 71, 72, 73, 74],
  lingkarMerapi: [2, 5, 6, 9, 16, 22, 23, 26, 29, 60, 77, 84],
  plnElectric: [1, 17, 20], biosferun: [11, 24, 25, 36, 40, 45, 49], k24: [14, 19, 34, 35, 52, 57, 58, 61, 62, 64, 66],
  runPalestine: [13, 38, 53], kulinerun: [8, 28, 56], sembada: [15, 30], runHas: [48, 65, 75, 76],
};
const goldOf = new Map(items.map((i) => [i.n, `single-${i.n}`]));
for (const [g, ns] of Object.entries(GROUPS)) for (const n of ns) goldOf.set(n, g);

const norm = (s) => String(s ?? '').toLowerCase().replace(/\b20\d\d\b/g, ' ').replace(/\b(yogyakarta|jogja|series|chapter)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
const ACTIVITY = /(race\s?pack( collection)?|racepack( collection)?|\brpc\b|registration|pendaftaran|early\s?bird|technical meeting|bib transfer|awarding|announcement|day\s?\d+|- music performance|- e-waste exchange|healt.*$|\(.*?\))/gi;
const rule = (s) => String(s ?? '').replace(ACTIVITY, ' ');

function score(keyOf) {
  let tp = 0, fp = 0, fn = 0;
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
    const x = items[a], y = items[b];
    const gold = goldOf.get(x.n) === goldOf.get(y.n);
    const kx = keyOf(x), ky = keyOf(y);
    const pred = !!kx && kx === ky;
    if (pred && gold) tp++; else if (pred) fp++; else if (gold) fn++;
  }
  // does each activity event (race pack and friends) find at least one event of its own series, and no event of another?
  let found = 0, wrong = 0, total = 0;
  for (const x of items.filter((i) => i.role === 'activity' && !String(goldOf.get(i.n)).startsWith('single'))) {
    total++;
    const same = items.filter((y) => y.n !== x.n && y.role !== 'activity' && keyOf(y) && keyOf(y) === keyOf(x));
    if (same.some((y) => goldOf.get(y.n) === goldOf.get(x.n))) found++;
    if (same.some((y) => goldOf.get(y.n) !== goldOf.get(x.n))) wrong++;
  }
  return { precision: +(tp / Math.max(1, tp + fp)).toFixed(3), recall: +(tp / Math.max(1, tp + fn)).toFixed(3), tp, fp, fn, activityFindsItsMain: `${found}/${total}`, activityMatchesAWrongSeries: wrong };
}

const first = new Map(runs.filter((r) => r.run === 1).map((r) => [r.n, r]));
const out = {
  notes: 'aggregates only', runsFile: RUNS, models: [...new Set(runs.map((r) => r.model).filter(Boolean))], events: items.length, eventsAnswered: first.size, calls: runs.length,
  rawName: score((i) => norm(i.name)),
  codeRule: score((i) => norm(rule(i.name))),
  llmCore: score((i) => norm(first.get(i.n)?.core)),
};
const second = runs.filter((r) => r.run === 2);
out.stability = { repeated: second.length, sameCore: second.filter((r) => norm(r.core) === norm(first.get(r.n)?.core)).length, sameActivity: second.filter((r) => r.activity === first.get(r.n)?.activity).length };
out.activityTypes = runs.filter((r) => r.run === 1).reduce((a, r) => ((a[r.activity] = (a[r.activity] ?? 0) + 1), a), {});
const controls = items.filter((i) => i.role === 'control' && i.n !== 84);
out.controlsUnchanged = `${controls.filter((i) => norm(first.get(i.n)?.core) === norm(i.name)).length}/${controls.length}`;
mkdirSync('out', { recursive: true }); writeFileSync('out/core-name-v2-summary.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));

// pair precision/recall next to the separate-call baseline
const fmt = (s) => `precision ${s.precision}, recall ${s.recall} (tp ${s.tp}, fp ${s.fp}, fn ${s.fn}), activity finds its main ${s.activityFindsItsMain}, wrong series ${s.activityMatchesAWrongSeries}`;
console.log(`${NL}pair scores, core name inside the merged call (${RUNS}): ${fmt(out.llmCore)}`);
if (existsSync('out/core-name-summary.json')) {
  const base = JSON.parse(readFileSync('out/core-name-summary.json', 'utf8'));
  console.log(`pair scores, separate core-name call (out/core-name-summary.json):  ${fmt(base.llmCore)}`);
  console.log(`controls unchanged: merged ${out.controlsUnchanged}, separate ${base.controlsUnchanged}`);
} else console.log('out/core-name-summary.json not found: run core-name-analyze.mjs for the separate-call baseline');
if (out.eventsAnswered < items.length) console.log(`note: only ${out.eventsAnswered} of ${items.length} events have a run-1 answer; the pair scores are not comparable until every event is answered`);

if (detail) {
  for (const i of items.filter((x) => x.role !== 'candidate')) console.log(`${i.n} ${i.role.slice(0, 4)} | activity ${first.get(i.n)?.activity} | core equals name: ${norm(first.get(i.n)?.core) === norm(i.name)}`); // no names printed (public repo)
  const keys = {}; for (const i of items) { const k = norm(first.get(i.n)?.core); (keys[goldOf.get(i.n)] = keys[goldOf.get(i.n)] || new Set()).add(k); }
  console.log('distinct LLM keys per gold group:', Object.entries(keys).filter(([g]) => !g.startsWith('single')).map(([g, s]) => `${g}:${s.size}`).join(' '));
}
