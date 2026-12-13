// POC (2026-12-13, OCR session; NEW file): Part 4 full-res recall re-test. 1 worker, run pinned to one core from outside (ocr-fullres-run.ps1).
// Arms (fixed by the supervising session before running): A raw; B grayscale+normalise+resize to 2000 px long side+sharpen; C = B plus a binarised pass (threshold 128 on B)
// and an inverted pass (negate of B), numbers = union. Every arm is run on the cached image and on the full-res image of the same slide.
// Output: private/fullres-ocr.jsonl rows {grp,key,set,pass,ms,w,h,text}; pass in A | B | Cbin | Cinv. ms includes the sharp step; Cbin/Cinv ms includes deriving from the B buffer.
// Console: counts and timings only.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
const OPTS = { langPath: 'private/tessdata', cachePath: 'private/tessdata', gzip: false };
const keys = JSON.parse(readFileSync('private/fullres-keys.json', 'utf8')).filter(([, k]) => existsSync(`private/img-fullres/${k.split('|')[0]}-${Number(k.split('|')[1]) - 1}.jpg`));
const OUT = 'private/fullres-ocr.jsonl';
writeFileSync(OUT, '');
const worker = await createWorker(['eng', 'ind'], 1, OPTS);
const prepB = (file) => sharp(file).rotate().greyscale().normalise().resize({ width: 2000, height: 2000, fit: 'inside' }).sharpen().png().toBuffer();
async function ocr(input) { const { data } = await worker.recognize(input); return data.text; }
const t00 = performance.now();
for (const [grp, key] of keys) {
  const [pid, slide] = key.split('|'); const i = Number(slide) - 1;
  for (const set of ['cached', 'full']) {
    const file = set === 'cached' ? `private/img/${pid}-${i}.jpg` : `private/img-fullres/${pid}-${i}.jpg`;
    const md = await sharp(file).rotate().metadata();
    const w = md.width, h = md.height;
    let t;
    const row = (pass, ms, text) => appendFileSync(OUT, JSON.stringify({ grp, key, set, pass, ms: Math.round(ms), w, h, text }) + '\n');
    // A: raw file straight to tesseract (jpeg buffer)
    t = performance.now(); const rawBuf = readFileSync(file); const ta = await ocr(rawBuf); const msA = performance.now() - t;
    // B
    t = performance.now(); const b = await prepB(file); const tb = await ocr(b); const msB = performance.now() - t;
    // Cbin, Cinv derived from B buffer
    t = performance.now(); const bin = await sharp(b).threshold(128).png().toBuffer(); const tbin = await ocr(bin); const msBin = performance.now() - t;
    t = performance.now(); const inv = await sharp(b).negate().png().toBuffer(); const tinv = await ocr(inv); const msInv = performance.now() - t;
    row('A', msA, ta); row('B', msB, tb); row('Cbin', msBin, tbin); row('Cinv', msInv, tinv);
  }
  console.log(`key done, elapsed ${Math.round((performance.now() - t00) / 1000)} s`);
}
console.log(`finished ${keys.length} keys in ${Math.round((performance.now() - t00) / 1000)} s; peak RSS ${Math.round(process.resourceUsage().maxRSS / 1024)} MB`);
await worker.terminate();
