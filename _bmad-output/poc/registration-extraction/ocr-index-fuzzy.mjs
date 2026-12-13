// POC (2026-12-13, OCR session; NEW file): Part 2. Can OCR text + fuzzy name matching say which slide shows which event (a hint for the slide index)?
//   node ocr-index-fuzzy.mjs --tune            only the FIRST 3 carousels (file order of slide-map-names-prod.json): the one place thresholds are looked at
//   node ocr-index-fuzzy.mjs                   all posts, thresholds frozen (see CONFIG); also writes private/ocr-index-fuzzy-detail.json (event names stay in private/)
// Reference = the model's slide maps: the 6 carousels of findings 11.13 (private/slide-map-runs-prod.jsonl, 2 runs, first 6 slides), the 7 fresh posts T1-T6, T9 (private/merge-slide-tier-s2-runs.jsonl,
// stage 2) and, as an EXTRA set, the 4 long carousels K1-K4 of stage 1 (private/merge-slide-tier-runs.jsonl). A slide-event pair is "stable" when it is in more than half of the ok runs.
// Console: post index, E-numbers and slide numbers only. No names, captions or URLs.
import { readFileSync, writeFileSync } from 'node:fs';
import { decideCovers } from './slide-cover.mjs';

const readJsonl = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const TUNE = process.argv.includes('--tune');
const MAX_SLIDE = 6; // the model maps read the first 6 images

// ---- CONFIG (frozen after the --tune pass on the first 3 carousels; changes are listed in the findings draft)
const CONFIG = { minWordLen: 3, ratio: 0.6, editShort: 0, editMid: 1, editLong: 2, midFrom: 5, longFrom: 9, concat: 3, abbreviations: true };
const allowed = (len) => (len >= CONFIG.longFrom ? CONFIG.editLong : len >= CONFIG.midFrom ? CONFIG.editMid : CONFIG.editShort);

// ---- normalisation
const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const toks = (s) => norm(s).split(' ').filter(Boolean);
function lev(a, b, max) { // Levenshtein with early exit above max
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let rowMin = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); rowMin = Math.min(rowMin, cur[j]); }
    if (rowMin > max) return max + 1; prev = cur;
  }
  return prev[b.length];
}

// ---- abbreviation rule (short list, justified in the findings: 11.20 saw "DRAWING MS" against "Men's Singles"): sex word + discipline word on a name -> one unit that
// is also satisfied by the 2-letter code. Everything else is plain words.
const SEX = { m: ['mens', 'men', 'boys', 'putra', 'male'], w: ['womens', 'women', 'girls', 'putri', 'female'] };
const DISC = { s: ['singles', 'single', 'tunggal'], d: ['doubles', 'double', 'ganda'] };
const MIXED = ['mixed', 'campuran'];

/** units of an event name: [{ alts: [[word,...],...] }] ; a unit is matched when ANY alternative has all its words matched. */
function unitsOf(name, others) {
  const ws = toks(name).filter((w) => w.length >= CONFIG.minWordLen && !/^20\d\d$/.test(w));
  const otherSets = others.map((o) => new Set(toks(o)));
  // distinctive = not in every other name (with a single event: all words)
  const distinct = ws.filter((w) => !(others.length > 0 && otherSets.every((s) => s.has(w))));
  const use = distinct.length ? distinct : ws;
  const units = []; const used = new Set();
  if (CONFIG.abbreviations) {
    for (const sx of ['m', 'w']) for (const dc of ['s', 'd']) {
      const a = use.find((w) => SEX[sx].includes(w)), b = use.find((w) => DISC[dc].includes(w));
      if (a && b) { units.push({ alts: [[a, b], [sx + dc]] }); used.add(a); used.add(b); }
    }
    const mx = use.find((w) => MIXED.includes(w)), dd = use.find((w) => DISC.d.includes(w));
    if (mx && dd && !used.has(dd)) { units.push({ alts: [[mx, dd], ['xd'], ['md']] }); used.add(mx); used.add(dd); }
  }
  for (const w of use) if (!used.has(w)) units.push({ alts: [[w]] });
  return units;
}

/** candidate tokens of a slide: single tokens and joins of up to CONFIG.concat neighbours (merges OCR splits such as "seh at"). */
function candidates(text) {
  const t = toks(text); const out = new Set(t);
  for (let n = 2; n <= CONFIG.concat; n++) for (let i = 0; i + n <= t.length; i++) out.add(t.slice(i, i + n).join(''));
  return [...out];
}
const wordHit = (w, cands) => { const a = allowed(w.length); return cands.some((c) => c === w || (a > 0 && Math.abs(c.length - w.length) <= a && lev(w, c, a) <= a)); };
function eventScore(units, cands) {
  if (!units.length) return 0;
  const hit = units.filter((u) => u.alts.some((alt) => alt.every((w) => wordHit(w, cands)))).length;
  return hit / units.length;
}

// ---- reference posts
const ocr = new Map();
for (const r of readJsonl('private/ocr-text.jsonl')) { if (!ocr.has(r.pid)) ocr.set(r.pid, new Map()); ocr.get(r.pid).set(r.slide, r.text); }
const stable = (rows) => { // rows: ok runs of one post -> { events, slides:[{slide,events}] } with pairs in > half of the runs
  const events = rows[0].events; const cnt = new Map();
  for (const r of rows) for (const s of r.slides) for (const e of s.events) cnt.set(`${s.slide}|${e}`, (cnt.get(`${s.slide}|${e}`) ?? 0) + 1);
  const slides = new Map();
  for (const [k, c] of cnt) if (c > rows.length / 2) { const [s, e] = [Number(k.split('|')[0]), k.slice(k.indexOf('|') + 1)]; slides.set(s, [...(slides.get(s) ?? []), e]); }
  const unstable = [...cnt.values()].filter((c) => c <= rows.length / 2 && c > 0).length;
  return { events, slides: [...slides].map(([slide, events]) => ({ slide, events })), runs: rows.length, unstablePairs: unstable };
};
const groupBy = (rows, key) => { const m = new Map(); for (const r of rows) m.set(r[key], [...(m.get(r[key]) ?? []), r]); return m; };
const PIDS_S1 = { C1: 'Df9JOHkoCST', C2: 'DfzUk-8msPo', C3: 'Df7DJodEoR6', C4: 'Df6RcryoKou', K1: 'Df1Fz2AoBZb', K2: 'Df4iDb9nyWl', K3: 'Dfzv2zKGmJI', K4: 'Df6zNtvEv0b' };
const PIDS_S2 = { T1: 'DeeME3DAcRk', T2: 'DfWjrm1IAc0', T3: 'Dd8pCo4FL39', T4: 'DfPdYDLRMUQ', T5: 'DeeAONmFE4r', T6: 'DftN9AjkeBX', T9: 'DfjbOyUE37h' };
const refs = [];
const g11 = groupBy(readJsonl('private/slide-map-runs-prod.jsonl').filter((r) => r.ok), 'id'); // id = pid
const order = Object.keys(JSON.parse(readFileSync('private/slide-map-names-prod.json', 'utf8'))); // file order = the "first 3 carousels"
order.forEach((pid, i) => refs.push({ label: `A${i + 1}`, set: '11.13', pid, ...stable(g11.get(pid)) }));
if (!TUNE) {
  const g2 = groupBy(readJsonl('private/merge-slide-tier-s2-runs.jsonl').filter((r) => r.ok), 'id');
  for (const [id, pid] of Object.entries(PIDS_S2)) refs.push({ label: id, set: 'stage2', pid, ...stable(g2.get(id)) });
  const g1 = groupBy(readJsonl('private/merge-slide-tier-runs.jsonl').filter((r) => r.ok), 'id');
  for (const id of ['K1', 'K2', 'K3', 'K4']) refs.push({ label: id, set: 'extra-K', pid: PIDS_S1[id], ...stable(g1.get(id)) });
}
const use = TUNE ? refs.slice(0, 3) : refs;

// ---- match + compare
const detail = {}; const sum = { posts: 0, multi: 0, evWithModelCover: 0, evOcrFound: 0, evOcrWrongSlide: 0, evOcrMissed: 0, evOcrCoverWhereModelNone: 0, falsePairs: 0, ocrPairs: 0, modelPairs: 0, agreedPairs: 0, dedModel: 0, dedOcrAgree: 0, dedOcrFalse: 0 };
const bySet = {};
for (const ref of use) {
  const { events, label, pid } = ref;
  const unitsPer = events.map((n, i) => unitsOf(n, events.filter((_, j) => j !== i)));
  const slides = []; // OCR map
  const scores = [];
  for (let s = 1; s <= MAX_SLIDE; s++) {
    const text = ocr.get(pid)?.get(s); if (text === undefined) continue;
    const c = candidates(text);
    const sc = events.map((_, i) => eventScore(unitsPer[i], c));
    scores.push({ slide: s, sc });
    slides.push({ slide: s, events: events.filter((_, i) => sc[i] >= CONFIG.ratio) });
  }
  const modelMap = ref.slides.filter((x) => x.slide <= MAX_SLIDE && ocr.get(pid)?.has(x.slide));
  const covModel = decideCovers(modelMap, events), covOcr = decideCovers(slides, events);
  const mSet = new Map(modelMap.map((x) => [x.slide, new Set(x.events)])); const oSet = new Map(slides.map((x) => [x.slide, new Set(x.events)]));
  const rec = { label, set: ref.set, events: events.length, slidesOcr: slides.length, modelRuns: ref.runs, unstablePairs: ref.unstablePairs, perEvent: [], disagreements: [] };
  let pairsO = 0, pairsM = 0, pairsAgree = 0;
  for (const [s, evs] of oSet) for (const e of evs) { pairsO++; if (mSet.get(s)?.has(e)) pairsAgree++; else rec.disagreements.push({ slide: s, event: events.indexOf(e) + 1, kind: 'ocr-only' }); }
  for (const [s, evs] of mSet) for (const e of evs) { pairsM++; if (!oSet.get(s)?.has(e)) rec.disagreements.push({ slide: s, event: events.indexOf(e) + 1, kind: 'model-only' }); }
  const dedM = (e) => [...mSet].filter(([, evs]) => evs.has(e) && evs.size === 1).map(([s]) => s);
  const dedO = (e) => [...oSet].filter(([, evs]) => evs.has(e) && evs.size === 1).map(([s]) => s);
  events.forEach((e, i) => {
    const m = covModel[i].slide, o = covOcr[i].slide; const dm = dedM(e), dO = dedO(e);
    const status = m == null ? (o == null ? 'none-none' : 'ocr-cover-model-none') : o == null ? 'missed' : dm.includes(o) ? 'found' : 'wrong-slide';
    rec.perEvent.push({ event: i + 1, modelCover: m, ocrCover: o, modelDedicated: dm, ocrDedicated: dO, status });
    if (m != null) { sum.evWithModelCover++; if (status === 'found') sum.evOcrFound++; else if (status === 'wrong-slide') sum.evOcrWrongSlide++; else sum.evOcrMissed++; }
    else if (o != null) sum.evOcrCoverWhereModelNone++;
    sum.dedModel += dm.length; sum.dedOcrAgree += dO.filter((x) => dm.includes(x)).length; sum.dedOcrFalse += dO.filter((x) => !dm.includes(x)).length;
  });
  sum.posts++; if (events.length > 1) sum.multi++; sum.ocrPairs += pairsO; sum.modelPairs += pairsM; sum.agreedPairs += pairsAgree; sum.falsePairs += pairsO - pairsAgree;
  const b = (bySet[ref.set] ??= { posts: 0, evWithModelCover: 0, found: 0, wrong: 0, missed: 0, ocrDedFalse: 0 });
  b.posts++; rec.perEvent.forEach((p) => { if (p.modelCover != null) { b.evWithModelCover++; if (p.status === 'found') b.found++; else if (p.status === 'wrong-slide') b.wrong++; else b.missed++; } });
  b.ocrDedFalse += rec.perEvent.reduce((a, p) => a + p.ocrDedicated.filter((x) => !p.modelDedicated.includes(x)).length, 0);
  rec.scores = scores.map((x) => ({ slide: x.slide, sc: x.sc.map((v) => Math.round(v * 100) / 100) }));
  detail[pid] = rec;
  console.log(`${label} (${ref.set}) events ${events.length}, slides OCR'd ${slides.length}, model runs ${ref.runs}, unstable pairs ${ref.unstablePairs}`);
  console.log('   per event [model cover -> OCR cover, status]:', rec.perEvent.map((p) => `E${p.event}:${p.modelCover ?? '-'}->${p.ocrCover ?? '-'} ${p.status}`).join(' | '));
  console.log(`   slide-event pairs: model ${pairsM}, OCR ${pairsO}, agreed ${pairsAgree}, OCR-only ${pairsO - pairsAgree}, model-only ${pairsM - pairsAgree}`);
  if (rec.disagreements.length) console.log('   disagreements:', rec.disagreements.map((d) => `${d.kind} E${d.event}@slide${d.slide}`).join(', '));
}
console.log(TUNE ? 'TUNE (first 3 carousels only)' : 'ALL posts (thresholds frozen)', JSON.stringify(CONFIG));
console.log('summary', JSON.stringify(sum));
console.log('by set', JSON.stringify(bySet));
if (!TUNE) writeFileSync('private/ocr-index-fuzzy-detail.json', JSON.stringify({ config: CONFIG, sum, bySet, detail }, null, 1));
