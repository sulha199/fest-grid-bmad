// POC (2026-12-13, OCR session; NEW file, nothing existing edited): OCR every cached slide (first 10 per post) of the 548 live posts + the 7 fresh stage-2 posts.
// Offline: tesseract.js with local language files (private/tessdata, no download), no Gemini, no network. Output is private/ only; the console prints counts only.
//   node ocr-phone-poc.mjs --mode main [--workers 4]        OCR all images, resumable -> private/ocr-text.jsonl  (pid, slide (1-based), ms, w, h, text)
//   node ocr-phone-poc.mjs --mode pre  [--workers 3] [--n 150]   same 150-image sample with grayscale+normalise+upscale(long side ~2000) -> private/ocr-text-pre.jsonl
//   node ocr-phone-poc.mjs --mode cost --scale none|1500 [--n 30]   ONE worker, sequential, per-image ms + peak RSS -> private/ocr-cost-<scale>.json
import { readFileSync, appendFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { createWorker, createScheduler } from 'tesseract.js';
import sharp from 'sharp';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const mode = arg('mode', 'main');
const nWorkers = Number(arg('workers', 4));
const MAX_SLIDES = 10;
const FRESH = ['DeeME3DAcRk', 'DfWjrm1IAc0', 'Dd8pCo4FL39', 'DfPdYDLRMUQ', 'DeeAONmFE4r', 'DftN9AjkeBX', 'DfjbOyUE37h'];
const readJsonl = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

export function listImages() {
  const live = readJsonl('private/live-posts.jsonl').map((r) => r.pid);
  const pids = [...new Set([...live, ...FRESH])];
  const have = new Set(readdirSync('private/img'));
  const out = [];
  for (const pid of pids) for (let i = 0; i < MAX_SLIDES; i++) { if (!have.has(`${pid}-${i}.jpg`)) break; out.push({ pid, slide: i + 1, file: `private/img/${pid}-${i}.jpg` }); }
  return out;
}

// deterministic shuffle (mulberry32) so the "150 / 30 image" samples are reproducible
export function seeded(arr, seed) {
  let s = seed >>> 0; const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a;
}

const OPTS = { langPath: 'private/tessdata', cachePath: 'private/tessdata', gzip: false };
const mkWorker = () => createWorker(['eng', 'ind'], 1, OPTS);
const preprocess = async (file) => sharp(file).rotate().greyscale().normalise().resize({ width: 2000, height: 2000, fit: 'inside', withoutReduction: false }).sharpen().png().toBuffer();
const downscale1500 = async (file) => sharp(file).rotate().resize({ width: 1500, height: 1500, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer();
const sizeOf = async (file) => { const m = await sharp(file).metadata(); return { w: m.width, h: m.height }; };

async function runPool(items, outFile, input) {
  const done = new Set(existsSync(outFile) ? readJsonl(outFile).map((r) => `${r.pid}|${r.slide}`) : []);
  const todo = items.filter((i) => !done.has(`${i.pid}|${i.slide}`));
  console.log(`${mode}: ${items.length} images, already done ${items.length - todo.length}, to do ${todo.length}, workers ${nWorkers}`);
  if (!todo.length) return;
  const sched = createScheduler();
  for (let k = 0; k < nWorkers; k++) sched.addWorker(await mkWorker());
  let n = 0, maxRss = 0; const t0 = Date.now();
  await Promise.all(todo.map(async (it) => {
    const t = Date.now();
    try {
      const { w, h } = await sizeOf(it.file);
      const { data } = await sched.addJob('recognize', await input(it.file));
      appendFileSync(outFile, JSON.stringify({ pid: it.pid, slide: it.slide, ms: Date.now() - t, w, h, text: data.text }) + '\n');
    } catch (e) { appendFileSync(outFile + '.err', JSON.stringify({ pid: it.pid, slide: it.slide, err: String(e?.message ?? e).slice(0, 200) }) + '\n'); }
    n++; maxRss = Math.max(maxRss, process.memoryUsage().rss);
    if (n % 50 === 0) console.log(`  ${n}/${todo.length} ${((Date.now() - t0) / 1000).toFixed(0)}s rss ${(maxRss / 1e6).toFixed(0)} MB`);
  }));
  await sched.terminate();
  console.log(`done ${n} images in ${((Date.now() - t0) / 1000).toFixed(0)} s wall; main-process peak RSS ${(maxRss / 1e6).toFixed(0)} MB`);
}

if (process.argv[1].endsWith('ocr-phone-poc.mjs')) {
  const all = listImages();
  if (mode === 'main') await runPool(all, 'private/ocr-text.jsonl', async (f) => f);
  else if (mode === 'pre') {
    const n = Number(arg('n', 150));
    await runPool(seeded(all, 20261213).slice(0, n), 'private/ocr-text-pre.jsonl', preprocess);
  } else if (mode === 'recall') { // post-hoc: the 60 recall images of the by-eye sample, pre-processed arm, appended to ocr-text-pre.jsonl
    const smp = JSON.parse(readFileSync('private/ocr-eye-sample.json', 'utf8'));
    const want = new Set([...smp.recallFlagged, ...smp.recallCaptionDetected].map((x) => `${x.pid}|${x.slide}`));
    await runPool(all.filter((i) => want.has(`${i.pid}|${i.slide}`)), 'private/ocr-text-pre.jsonl', preprocess);
  } else if (mode === 'cost') {
    const scale = arg('scale', 'none'); const n = Number(arg('n', 30));
    const sample = seeded(all, 777).slice(0, n);
    const worker = await mkWorker();
    const rows = [];
    for (const it of sample) {
      const { w, h } = await sizeOf(it.file);
      const buf = scale === '1500' ? await downscale1500(it.file) : it.file;
      const t = Date.now();
      const { data } = await worker.recognize(buf);
      rows.push({ pid: it.pid, slide: it.slide, w, h, ms: Date.now() - t, chars: data.text.length });
    }
    await worker.terminate();
    const ru = process.resourceUsage();
    const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
    const sum = { scale, images: rows.length, meanMs: ms.reduce((a, b) => a + b, 0) / ms.length, medianMs: ms[ms.length >> 1], p90Ms: ms[Math.floor(ms.length * 0.9)], maxMs: ms[ms.length - 1], peakRssMB: ru.maxRSS / 1024, chars: rows.reduce((a, r) => a + r.chars, 0) };
    writeFileSync(`private/ocr-cost-${scale}.json`, JSON.stringify({ sum, rows }, null, 1));
    console.log(JSON.stringify(sum));
  }
}
