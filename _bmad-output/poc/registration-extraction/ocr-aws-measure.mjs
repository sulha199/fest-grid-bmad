// POC (2026-12-13, OCR session; NEW file): Part 3 (AWS). Cold start, per-image and per-post-of-6 time, peak RSS of the OCR step, run on a CPU-pinned process
// so the numbers can be read against a Lambda with about 1 or 2 vCPU. Start it pinned from outside (see ocr-aws-run.ps1); it does not pin itself.
//   node ocr-aws-measure.mjs --workers 1|2 --scale none|1500 --out private/aws-<name>.json [--nA 30] [--posts 6]
// Set A = nA random images (seed 777, the same draw as the earlier cost run); set B = `posts` carousels that have >= 6 slides, slides 1..6 each (a "post of 6").
// Times include the sharp resize when --scale 1500. Output is private/ only; the console prints a one-line summary (no names, numbers or captions).
import { readFileSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { listImages, seeded } from './ocr-phone-poc.mjs';
import sharp from 'sharp';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const W = Number(arg('workers', 1)), scale = arg('scale', 'none'), out = arg('out', `private/aws-test.json`);
const nA = Number(arg('nA', 30)), nPosts = Number(arg('posts', 6));
const uptimeAtStartMs = process.uptime() * 1000; // node boot until this line
const tImport0 = performance.now();
const { createWorker } = await import('tesseract.js');
const importMs = performance.now() - tImport0;

const OPTS = { langPath: 'private/tessdata', cachePath: 'private/tessdata', gzip: false };
const tW0 = performance.now();
const workers = await Promise.all(Array.from({ length: W }, () => createWorker(['eng', 'ind'], 1, OPTS)));
const workerInitMs = performance.now() - tW0; // wall until ALL workers are ready (created in parallel)
const readyAfterProcessStartMs = process.uptime() * 1000;
const rssAfterInitMB = process.resourceUsage().maxRSS / 1024;

const input = async (file) => (scale === '1500' ? sharp(file).rotate().resize({ width: 1500, height: 1500, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer() : file);
const one = async (w, it) => { const t = performance.now(); const { data } = await w.recognize(await input(it.file)); return { ms: performance.now() - t, chars: data.text.length }; };
const stats = (a) => { const s = [...a].sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))]; return { n: s.length, mean: a.reduce((x, y) => x + y, 0) / a.length, median: q(0.5), p90: q(0.9), max: s[s.length - 1] }; };

const all = listImages();
const setA = seeded(all, 777).slice(0, nA);
const byPost = new Map(); for (const it of all) byPost.set(it.pid, [...(byPost.get(it.pid) ?? []), it]);
const longPosts = seeded([...byPost.entries()].filter(([, v]) => v.length >= 6).map(([k]) => k), 4711).slice(0, nPosts);
const cpu0 = process.cpuUsage(); const wall0 = performance.now();

// run a list of images over the W workers in parallel (round robin); returns wall ms and per-image service times
async function runList(list) {
  const t = performance.now(); const times = [];
  await Promise.all(workers.map(async (w, k) => { for (let i = k; i < list.length; i += W) times.push((await one(w, list[i])).ms); }));
  return { wall: performance.now() - t, times };
}
const A = await runList(setA);
const postWalls = [], postImgTimes = [];
for (const pid of longPosts) { const r = await runList(byPost.get(pid).slice(0, 6)); postWalls.push(r.wall); postImgTimes.push(...r.times); }
const wallMs = performance.now() - wall0, cpu = process.cpuUsage(cpu0);
await Promise.all(workers.map((w) => w.terminate()));
const ru = process.resourceUsage();
const dir = 'private/tessdata';
const result = {
  config: { workers: W, scale, affinityNote: 'pinned from outside; cpuToWallRatio below shows how many cores were actually busy' },
  cold: { nodeBootMs: uptimeAtStartMs, importTesseractMs: importMs, workerInitMs, readyAfterProcessStartMs, langDataBytes: readdirSync(dir).filter((f) => f.endsWith('.traineddata')).map((f) => [f, statSync(`${dir}/${f}`).size]) },
  setA: { imageService: stats(A.times), wallTotalMs: A.wall, wallPerImageMs: A.wall / setA.length },
  setB: { posts: longPosts.length, images: postImgTimes.length, imageService: stats(postImgTimes), postWall: stats(postWalls) },
  cpuToWallRatio: (cpu.user + cpu.system) / 1000 / wallMs,
  peakRssMB: ru.maxRSS / 1024, rssAfterInitMB,
};
writeFileSync(out, JSON.stringify(result, null, 1));
const f = (x) => (x / 1000).toFixed(2);
console.log(`workers ${W} scale ${scale}: ready ${f(readyAfterProcessStartMs)} s after process start (init ${f(workerInitMs)} s); A mean ${f(result.setA.imageService.mean)} p90 ${f(result.setA.imageService.p90)} max ${f(result.setA.imageService.max)} s; post-of-6 mean ${f(result.setB.postWall.mean)} max ${f(result.setB.postWall.max)} s; cpu/wall ${result.cpuToWallRatio.toFixed(2)}; peak RSS ${result.peakRssMB.toFixed(0)} MB`);
