// POC (2026-12-13, OCR session; NEW file): Part 1 analysis. Run with tsx (it imports detect-phones.ts):
//   npx tsx ocr-phone-analyze.mjs analyze   counts, gain, flagged cross-check, pre-processing delta; writes private/ocr-phone-per-post.json (counts only per post)
//                                           and private/ocr-eye-sample.json (pid + slide of the images to look at by eye; no numbers)
//   npx tsx ocr-phone-analyze.mjs eye       joins private/ocr-eye-results.json (my yes/no per image) with the detector -> precision / recall counts
// Phone numbers are held in memory only. The console prints counts, ratios and generic ids. Nothing here prints a number, a name or a caption.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { detectRegistrationPhones } from './detect-phones.ts';
import { seeded } from './ocr-phone-poc.mjs';

const readJsonl = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const FRESH = ['DeeME3DAcRk', 'DfWjrm1IAc0', 'Dd8pCo4FL39', 'DfPdYDLRMUQ', 'DeeAONmFE4r', 'DftN9AjkeBX', 'DfjbOyUE37h'];
const live = readJsonl('private/live-posts.jsonl');
const sampleRows = new Map(readJsonl('private/sample.jsonl').map((r) => [r.platform_post_id, r]));
const captionOf = new Map(live.map((r) => [r.pid, String(r.content ?? '')]));
for (const p of FRESH) captionOf.set(p, String(sampleRows.get(p)?.caption ?? ''));
const idOf = new Map(live.map((r) => [r.pid, r.id]));
const allCaps = new Map(readJsonl('private/all-captions.jsonl').map((r) => [r.post_id, r]));

// OCR text per post: slides sorted
const ocr = new Map();
for (const r of readJsonl('private/ocr-text.jsonl')) { if (!ocr.has(r.pid)) ocr.set(r.pid, new Map()); ocr.get(r.pid).set(r.slide, r.text); }
const pids = [...captionOf.keys()];

// Secondary arm: repair the usual OCR confusions inside digit-like runs (O->0, I/l/| -> 1) before the same detector.
const fixDigits = (t) => t.replace(/[0-9OoIl|][0-9OoIl|\s.\-()]{7,}[0-9OoIl|]/g, (m) => (m.replace(/\D/g, '').length >= 6 ? m.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1') : m));
const SEP = '\n\n'; // a blank line: not a number break for PHONE_RE (it only spans space, dash, dot, paren), and the detector's line windows treat it as a line change

const detect = (text, opts) => detectRegistrationPhones(text, { suppressRecap: false, ...opts }); // recap suppression is for captions; a poster is not a recap caption
const slideDetect = (post, fix = false, opts) => { // [{slide, phones}]
  const out = [];
  for (const [slide, text] of [...(ocr.get(post) ?? new Map())].sort((a, b) => a[0] - b[0])) out.push({ slide, phones: detect(fix ? fixDigits(text) : text, opts) });
  return out;
};
const postDetect = (post, fix = false, opts) => {
  const slides = [...(ocr.get(post) ?? new Map())].sort((a, b) => a[0] - b[0]).map(([, t]) => (fix ? fixDigits(t) : t));
  return detect(slides.join(SEP), opts);
};
const capDetect = (post) => detectRegistrationPhones(captionOf.get(post) ?? '');
const mode = process.argv[2] ?? 'analyze';

if (mode === 'analyze') {
  const missing = pids.filter((p) => !ocr.has(p));
  console.log(`posts ${pids.length} (live ${live.length} + fresh ${FRESH.length}); posts with OCR text ${pids.length - missing.length}; images ${[...ocr.values()].reduce((a, m) => a + m.size, 0)}`);
  const per = {};
  const stat = { postsOcrAny: 0, postsOcrReg: 0, postsCapAny: 0, postsCapReg: 0, ocrOnlyAny: 0, ocrOnlyReg: 0, ocrAlsoCap: 0, capOnly: 0, ocrFixOnlyAny: 0, postsAnyNumberNoCue: 0 };
  const flaggedNoCap = []; // live posts the AI flagged with no phone in the caption
  for (const p of pids) {
    const o = postDetect(p), c = capDetect(p);
    const oSet = new Set(o.map((x) => x.e164)), cSet = new Set(c.map((x) => x.e164));
    const oReg = o.filter((x) => x.role === 'reg'), cReg = c.filter((x) => x.role === 'reg');
    const oNew = [...oSet].filter((x) => !cSet.has(x));
    const oNewReg = oReg.filter((x) => !cSet.has(x.e164));
    const ofix = postDetect(p, true); const ofixNew = ofix.filter((x) => !cSet.has(x.e164)).length;
    const anyNoCue = postDetect(p, false, { requireCue: false });
    per[p] = { ocrNumbers: oSet.size, ocrReg: oReg.length, capNumbers: cSet.size, capReg: cReg.length, ocrAlsoInCaption: [...oSet].filter((x) => cSet.has(x)).length, ocrOnly: oNew.length, ocrOnlyReg: oNewReg.length, ocrFixOnly: ofixNew, noCueNumbers: anyNoCue.length, slidesWithHit: slideDetect(p).filter((s) => s.phones.length).map((s) => s.slide) };
    if (oSet.size) stat.postsOcrAny++; if (oReg.length) stat.postsOcrReg++; if (cSet.size) stat.postsCapAny++; if (cReg.length) stat.postsCapReg++;
    if (oNew.length) stat.ocrOnlyAny++; if (oNewReg.length) stat.ocrOnlyReg++; if (oSet.size && [...oSet].some((x) => cSet.has(x))) stat.ocrAlsoCap++;
    if (cSet.size && !oSet.size) stat.capOnly++; if (ofixNew && !oNew.length) stat.ocrFixOnlyAny++; if (anyNoCue.length) stat.postsAnyNumberNoCue++;
    const row = allCaps.get(idOf.get(p));
    if (row?.flag && !cSet.size) flaggedNoCap.push(p);
  }
  writeFileSync('private/ocr-phone-per-post.json', JSON.stringify(per, null, 1));
  const liveP = live.map((r) => r.pid);
  const liveStat = (f) => liveP.filter(f).length;
  console.log('ALL 555 posts (live 548 + 7 fresh):', JSON.stringify(stat));
  console.log('LIVE 548 only: caption detector any', liveStat((p) => per[p].capNumbers), 'reg', liveStat((p) => per[p].capReg), '| OCR any', liveStat((p) => per[p].ocrNumbers), 'reg', liveStat((p) => per[p].ocrReg), '| OCR finds a number the caption lacks: any', liveStat((p) => per[p].ocrOnly), 'reg', liveStat((p) => per[p].ocrOnlyReg), `(${(100 * liveStat((p) => per[p].ocrOnly) / 548).toFixed(1)}% / ${(100 * liveStat((p) => per[p].ocrOnlyReg) / 548).toFixed(1)}% of 548)`, '| same number also in caption', liveStat((p) => per[p].ocrAlsoInCaption > 0), '| fix-digits arm adds', liveStat((p) => per[p].ocrFixOnly > 0 && !per[p].ocrOnly), 'posts', '| digit-run with no cue (any role)', liveStat((p) => per[p].noCueNumbers > 0));
  const aiFlagged = live.filter((r) => allCaps.get(r.id)?.flag).length;
  const inCaps = live.filter((r) => allCaps.has(r.id)).length;
  console.log(`cross-check: live posts also in the 2,992 caption set ${inCaps}; AI-flagged (has_private_contact) among them ${aiFlagged}; flagged with NO caption phone ${flaggedNoCap.length}; of those OCR finds a phone ${flaggedNoCap.filter((p) => per[p].ocrNumbers).length} (reg ${flaggedNoCap.filter((p) => per[p].ocrReg).length}); any digit-run no cue ${flaggedNoCap.filter((p) => per[p].noCueNumbers).length}`);

  // images of OCR hits (per-slide detector); eye samples
  const hitImgs = [];
  for (const p of pids) for (const s of slideDetect(p)) if (s.phones.length) hitImgs.push({ pid: p, slide: s.slide });
  const hitPosts = new Set(hitImgs.map((h) => h.pid));
  const postOnlyHits = pids.filter((p) => per[p].ocrNumbers && !per[p].slidesWithHit.length); // found only on the concatenation (cue on another slide)
  console.log(`hit images (per slide) ${hitImgs.length} in ${hitPosts.size} posts; posts hit only via the concatenation ${postOnlyHits.length}`);
  const hitSample = hitImgs.length <= 60 ? hitImgs : seeded(hitImgs, 4242).slice(0, 60);
  const liveSet = new Set(liveP);
  const imgsOf = (p) => [...(ocr.get(p)?.keys() ?? [])].sort((a, b) => a - b).map((slide) => ({ pid: p, slide }));
  const flagPool = flaggedNoCap.filter((p) => liveSet.has(p)).map((p) => seeded(imgsOf(p), 11 + p.length)[0]).filter(Boolean);
  const A = seeded(flagPool, 99).slice(0, 40);
  let topUp = 0;
  if (A.length < 40) {
    const used = new Set(A.map((x) => `${x.pid}|${x.slide}`));
    const rest = seeded(liveP.flatMap(imgsOf).filter((x) => !used.has(`${x.pid}|${x.slide}`) && !(per[x.pid].capNumbers)), 5).slice(0, 40 - A.length);
    topUp = rest.length; A.push(...rest);
  }
  const capHitPosts = liveP.filter((p) => per[p].capNumbers);
  const B = seeded(capHitPosts.map((p) => seeded(imgsOf(p), 31 + p.length)[0]).filter(Boolean), 77).slice(0, 20);
  writeFileSync('private/ocr-eye-sample.json', JSON.stringify({ hits: hitSample, hitsTotal: hitImgs.length, recallFlagged: A, recallFlaggedTopUp: topUp, recallCaptionDetected: B }, null, 1));
  console.log(`eye sample written: precision images ${hitSample.length} of ${hitImgs.length}; recall flagged-pool ${A.length - topUp} + top-up ${topUp}; recall caption-detected ${B.length}`);

  // pre-processing arm on the 150-image sample
  if (existsSync('private/ocr-text-pre.jsonl')) {
    const pre = readJsonl('private/ocr-text-pre.jsonl');
    const key = (r) => `${r.pid}|${r.slide}`;
    const rawBy = new Map([...ocr].flatMap(([pid, m]) => [...m].map(([slide, text]) => [`${pid}|${slide}`, text])));
    const cnt = { n: 0, rawImgs: 0, preImgs: 0, rawNums: new Set(), preNums: new Set(), rawAny: 0, preAny: 0, rawDigits: 0, preDigits: 0, rawChars: 0, preChars: 0 };
    for (const r of pre) {
      const raw = rawBy.get(key(r)); if (raw === undefined) continue; cnt.n++;
      const a = detect(raw), b = detect(r.text);
      if (a.length) cnt.rawImgs++; if (b.length) cnt.preImgs++;
      a.forEach((x) => cnt.rawNums.add(`${r.pid}|${x.e164}`)); b.forEach((x) => cnt.preNums.add(`${r.pid}|${x.e164}`));
      if (detect(raw, { requireCue: false }).length) cnt.rawAny++; if (detect(r.text, { requireCue: false }).length) cnt.preAny++;
      cnt.rawChars += raw.length; cnt.preChars += r.text.length;
    }
    const onlyPre = [...cnt.preNums].filter((x) => !cnt.rawNums.has(x)).length, onlyRaw = [...cnt.rawNums].filter((x) => !cnt.preNums.has(x)).length;
    console.log(`pre-processing arm: images ${cnt.n}; images with a detected phone raw ${cnt.rawImgs} vs pre ${cnt.preImgs}; distinct (post,number) raw ${cnt.rawNums.size} vs pre ${cnt.preNums.size} (only in pre ${onlyPre}, only in raw ${onlyRaw}); images with any digit-run (no cue) raw ${cnt.rawAny} vs pre ${cnt.preAny}; chars raw ${cnt.rawChars} vs pre ${cnt.preChars}`);
    const preMs = pre.map((r) => r.ms).filter((x) => x); void preMs;
  }
}

if (mode === 'eye') {
  const sample = JSON.parse(readFileSync('private/ocr-eye-sample.json', 'utf8'));
  const res = JSON.parse(readFileSync('private/ocr-eye-results.json', 'utf8')); // { hits: {"pid|slide": {printed, contact}}, recallFlagged: {"pid|slide": {printed}}, recallCaptionDetected: {...} }
  const found = (pid, slide) => detect(ocr.get(pid)?.get(slide) ?? '').length > 0;
  const foundAny = (pid, slide) => detect(ocr.get(pid)?.get(slide) ?? '', { requireCue: false }).length > 0;
  // precision
  const rows = sample.hits.map((h) => res.hits?.[`${h.pid}|${h.slide}`]).filter(Boolean);
  const yes = rows.filter((r) => r.printed === 'yes' || r.printed === 'partly');
  const real = rows.filter((r) => (r.printed === 'yes' || r.printed === 'partly') && r.contact === 'yes');
  console.log(`PRECISION: checked ${rows.length} of ${sample.hits.length} hit images (hit images in total ${sample.hitsTotal}); number printed (yes or partly) ${yes.length}; printed AND registration/contact ${real.length}; printed but not a contact (donation, sponsor, shop) ${yes.length - real.length}; nothing printed ${rows.length - yes.length}`);
  console.log(`  precision (printed, any kind) ${(100 * yes.length / Math.max(1, rows.length)).toFixed(1)}%; precision (printed registration/contact) ${(100 * real.length / Math.max(1, rows.length)).toFixed(1)}%`);
  for (const k of ['recallFlagged', 'recallCaptionDetected']) {
    const list = sample[k]; const r = list.map((x) => ({ x, v: res[k]?.[`${x.pid}|${x.slide}`] })).filter((a) => a.v);
    const printed = r.filter((a) => a.v.printed === 'yes'), partly = r.filter((a) => a.v.printed === 'partly');
    const fnd = printed.filter((a) => found(a.x.pid, a.x.slide)), fndAny = printed.filter((a) => foundAny(a.x.pid, a.x.slide));
    const fp = r.filter((a) => a.v.printed === 'no' && found(a.x.pid, a.x.slide));
    console.log(`RECALL ${k}: checked ${r.length}; number printed yes ${printed.length}, partly ${partly.length}, no ${r.length - printed.length - partly.length}; of printed-yes OCR+detector found ${fnd.length} (${(100 * fnd.length / Math.max(1, printed.length)).toFixed(0)}%), digit-run found without cue ${fndAny.length - fnd.length} more; partly found ${partly.filter((a) => found(a.x.pid, a.x.slide)).length}; detector fired where nothing printed ${fp.length}`);
  }
  const all = ['recallFlagged', 'recallCaptionDetected'].flatMap((k) => sample[k].map((x) => ({ x, v: res[k]?.[`${x.pid}|${x.slide}`] })).filter((a) => a.v && a.v.printed === 'yes'));
  const fa = all.filter((a) => found(a.x.pid, a.x.slide));
  console.log(`RECALL pooled (60 images): printed-yes ${all.length}, found ${fa.length} = ${(100 * fa.length / Math.max(1, all.length)).toFixed(0)}%`);
}

if (mode === 'diag') { // why did printed numbers go unfound? counts only
  const sample = JSON.parse(readFileSync('private/ocr-eye-sample.json', 'utf8'));
  const res = JSON.parse(readFileSync('private/ocr-eye-results.json', 'utf8'));
  const loose = /(?:\+?62|0)[\s.\-]?8[\d\sOolI|.\-]{7,14}/; // a phone-shaped run even with OCR confusions
  const cat = { found: 0, foundNoCueOnly: 0, phoneShapedButRejected: 0, noPhoneShapeInText: 0 };
  const imgs = [];
  for (const k of ['recallFlagged', 'recallCaptionDetected']) for (const x of sample[k]) { const v = res[k]?.[`${x.pid}|${x.slide}`]; if (v?.printed === 'yes') imgs.push(x); }
  for (const x of imgs) {
    const t = ocr.get(x.pid)?.get(x.slide) ?? '';
    if (detect(t).length) cat.found++;
    else if (detect(t, { requireCue: false }).length) cat.foundNoCueOnly++;
    else if (loose.test(t.normalize('NFKC'))) cat.phoneShapedButRejected++;
    else cat.noPhoneShapeInText++;
  }
  console.log('printed-yes images', imgs.length, JSON.stringify(cat));
  const chars = imgs.map((x) => (ocr.get(x.pid)?.get(x.slide) ?? '').length).sort((a, b) => a - b);
  console.log('OCR chars on those images: min', chars[0], 'median', chars[chars.length >> 1], 'max', chars[chars.length - 1]);
  // small images are the other suspect: share of printed-yes images whose long side <= 640
  const raw = readJsonl('private/ocr-text.jsonl'); const dim = new Map(raw.map((r) => [`${r.pid}|${r.slide}`, Math.max(r.w, r.h)]));
  const small = imgs.filter((x) => (dim.get(`${x.pid}|${x.slide}`) ?? 0) <= 640);
  const smallFound = small.filter((x) => detect(ocr.get(x.pid)?.get(x.slide) ?? '').length).length;
  console.log(`long side <= 640 px: ${small.length} of ${imgs.length} printed-yes images, found ${smallFound}; larger: ${imgs.length - small.length}, found ${imgs.length - small.length ? imgs.filter((x) => (dim.get(`${x.pid}|${x.slide}`) ?? 0) > 640 && detect(ocr.get(x.pid)?.get(x.slide) ?? '').length).length : 0}`);
}

if (mode === 'recall-pre') { // post-hoc (not pre-registered): upscaled arm on the 60 by-eye recall images; counts only
  const sample = JSON.parse(readFileSync('private/ocr-eye-sample.json', 'utf8'));
  const res = JSON.parse(readFileSync('private/ocr-eye-results.json', 'utf8'));
  const pre = new Map(readJsonl('private/ocr-text-pre.jsonl').map((r) => [`${r.pid}|${r.slide}`, r.text]));
  const rows = [];
  for (const k of ['recallFlagged', 'recallCaptionDetected']) for (const x of sample[k]) { const v = res[k]?.[`${x.pid}|${x.slide}`]; if (v) rows.push({ k, x, printed: v.printed === 'yes' }); }
  const P = rows.filter((r) => r.printed), N = rows.filter((r) => !r.printed);
  const hit = (r, arm) => detect(arm === 'raw' ? (ocr.get(r.x.pid)?.get(r.x.slide) ?? '') : (pre.get(`${r.x.pid}|${r.x.slide}`) ?? '')).length > 0;
  const hitAny = (r, arm) => detect(arm === 'raw' ? (ocr.get(r.x.pid)?.get(r.x.slide) ?? '') : (pre.get(`${r.x.pid}|${r.x.slide}`) ?? ''), { requireCue: false }).length > 0;
  const rawF = P.filter((r) => hit(r, 'raw')).length, preF = P.filter((r) => hit(r, 'pre')).length, both = P.filter((r) => hit(r, 'raw') || hit(r, 'pre')).length;
  console.log(`printed-yes images ${P.length}: found raw ${rawF}, upscaled ${preF}, either ${both}; found without the cue gate raw ${P.filter((r) => hitAny(r, 'raw')).length}, upscaled ${P.filter((r) => hitAny(r, 'pre')).length}, either ${P.filter((r) => hitAny(r, 'raw') || hitAny(r, 'pre')).length}`);
  console.log(`no-number images ${N.length}: detector fired raw ${N.filter((r) => hit(r, 'raw')).length}, upscaled ${N.filter((r) => hit(r, 'pre')).length}`);
}
