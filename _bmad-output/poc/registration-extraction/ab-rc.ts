// POC replay harness for the release-candidate gate (W2; live Gemini, real posts with their images, no database writes, nothing under apps/ or
// packages/ changed). Interleaved replay of any gate arms (A production, RC, RC8, RC-stage, RC-facts; see arms-rc-split.ts): per run, per post, the
// arm order is rotated so time-of-day and quota effects spread evenly. One output line per REQUEST (a failed attempt and its retry are two lines) in
// private/rc-runs.jsonl; the raw model text goes to private/rc-raw/ (gitignored, never printed). Every line carries the model name, written explicitly.
//   npx tsx ab-rc.ts --posts private/rc-smoke-posts.json --rows private/rc-live-now.jsonl --arms A,RC --runs 2 --max-requests 14
//   --dry-run builds every request offline (no Gemini call, nothing counted) and prints its size.
// Pacing and the daily count come from quota-budget.mjs (one replay process at a time). Every attempt, a retry included, counts toward
// --max-requests. A 429 that names the DAILY quota stops the whole run at once.
import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildGeminiExtractionRequest } from '../../../apps/backend/src/lib/ai-processor/build-gemini-request.ts';
import { callGeminiGenerateContent, GeminiRateLimitedError, GeminiInvalidKeyError, GeminiUnknownError } from '../../../apps/backend/src/lib/ai-gateway/gemini-client.ts';
import { loadBackendEnv } from '../../../apps/backend/src/env.ts';
import { claimCall, readCounter, BUDGET, ptDay } from './quota-budget.mjs';
import { gateArmRequest, GATE_ARMS, type GateArm } from './arms-rc-split.ts';
import { RC_STAGES } from './arms-rc.ts';
import { STAGES as POC_STAGES } from './arms-placement.ts';

const flags = new Set(['dry-run', 'resume']);
const args: Record<string, string> = {};
for (let i = 2; i < process.argv.length; i++) {
  const x = process.argv[i];
  if (!x.startsWith('--')) continue;
  if (flags.has(x.slice(2))) args[x.slice(2)] = 'true'; else args[x.slice(2)] = process.argv[++i];
}
const arms = (args.arms ?? 'A,RC').split(',') as GateArm[];
for (const a of arms) if (!GATE_ARMS.includes(a)) { console.error(`unknown arm ${a}; known: ${GATE_ARMS.join(', ')}`); process.exit(2); }
const runs = Number(args.runs ?? 1);
const dry = args['dry-run'] === 'true';
const maxRequests = Number(args['max-requests'] ?? NaN);
if (!args.posts) { console.error('--posts <file with a JSON array of post ids (or one id per line)> is required'); process.exit(2); }
if (!dry && !(maxRequests > 0)) { console.error('--max-requests N (a hard stop, retries included) is required'); process.exit(2); }
const OUT = args.out ?? 'private/rc-runs.jsonl';
const RAW_DIR = 'private/rc-raw';
const rowFiles = (args.rows ?? 'private/live-posts.jsonl,private/rc-live-now.jsonl,private/rc-fresh-posts.jsonl').split(',').filter((f) => existsSync(f));

const env = loadBackendEnv();
const key = env.systemGeminiApiKey;
if (!key && !dry) { console.error('no SYSTEM_GEMINI_API_KEY in .env'); process.exit(2); }
const MODEL = env.geminiModel; // written explicitly on every request and every output line (owner decision R5)

// ---- posts
const postsRaw = readFileSync(args.posts, 'utf8').trim();
const wantedPids: string[] = postsRaw.startsWith('[') ? JSON.parse(postsRaw) : postsRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const rowByPid = new Map<string, any>();
for (const f of rowFiles) for (const l of readFileSync(f, 'utf8').trim().split('\n').filter(Boolean)) { const r = JSON.parse(l); rowByPid.set(r.pid, r); }
const missing = wantedPids.filter((p) => !rowByPid.has(p));
if (missing.length) { console.error(`post ids not found in ${rowFiles.join(', ')}: ${missing.join(', ')}`); process.exit(2); }

// ---- quota pre-flight
const planned = wantedPids.length * arms.length * runs;
const counter = readCounter();
const remaining = BUDGET - counter.n;
console.log(`model ${MODEL}; arms ${arms.join(',')}; posts ${wantedPids.length}; runs ${runs}; planned requests ${planned}; max-requests ${dry ? 'n/a (dry run)' : maxRequests}`);
console.log(`quota counter: Pacific day ${counter.day} (today ${ptDay()}), used ${counter.n} of ${BUDGET}, remaining ${remaining}`);
if (!dry) {
  if (remaining < Math.min(planned, maxRequests)) { console.error(`stopping: only ${remaining} requests left in today's budget, need up to ${Math.min(planned, maxRequests)}`); process.exit(4); }
}

// ---- build each post's request once (images read once)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const maxImages = args['max-images'] ? Number(args['max-images']) : 1 + env.maxCarouselImages; // production cap: cover + MAX_CAROUSEL_IMAGES slides; --max-images overrides it for the image-cap probe
type Built = { request: any; imagesAvailable: number; imagesSent: number; imageSource: string; row: any };
async function buildPost(pid: string): Promise<Built> {
  const p = rowByPid.get(pid);
  let extra: string[] = [];
  try { extra = typeof p.addl === 'string' ? JSON.parse(p.addl) : Array.isArray(p.addl) ? p.addl : []; } catch { extra = []; }
  const message = { postId: `rc-${pid}`, accountId: 'poc', content: p.content ?? '', postUrl: p.url ?? '', publishedAt: p.published, ownerDisplayName: p.owner } as any;
  const quiet = async <T>(fn: () => Promise<T>) => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; try { return await fn(); } finally { console.error = e; console.log = l; } };

  // 1. local copies of the images (private/img/<pid>-<i>.jpg), de-duplicated by content
  const files: Buffer[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 12 && files.length < maxImages; i++) {
    const f = `private/img/${pid}-${i}.jpg`;
    if (!existsSync(f)) continue;
    const b = readFileSync(f);
    const h = createHash('sha1').update(b).digest('hex');
    if (seen.has(h)) continue;
    seen.add(h); files.push(b);
  }
  if (files.length) {
    const built = await quiet(() => buildGeminiExtractionRequest(message));
    const text = typeof built.request.contents === 'string' ? built.request.contents : built.request.contents[0].text;
    built.request.contents = [{ text }, ...files.map((b) => ({ inlineData: { mimeType: 'image/jpeg', data: b.toString('base64') } }))];
    return { request: built.request, imagesAvailable: 1 + extra.length, imagesSent: files.length, imageSource: 'local-files', row: p };
  }
  // 2. no local copy: let the production builder fetch the stored links (an expired link falls back to caption only, as in production)
  const built = await quiet(() => buildGeminiExtractionRequest({ ...message, imageUrl: p.image, additionalImageUrls: extra }));
  return { request: built.request, imagesAvailable: built.imagesAvailable, imagesSent: built.imagesSent, imageSource: p.image ? 'fetched' : 'caption-only', row: p };
}
const built = new Map<string, Built>();
for (const pid of wantedPids) {
  const b = await buildPost(pid);
  built.set(pid, b);
  console.log(`post ${pid}: images sent ${b.imagesSent} of ${b.imagesAvailable} (${b.imageSource}), stored event count ${b.row.n ?? 'null'}`);
}
if (dry) {
  for (const pid of wantedPids) for (const arm of arms) {
    const r = gateArmRequest(arm, built.get(pid)!.request);
    console.log(`dry ${pid} ${arm}: system ${r.systemInstruction.length} chars, schema ${JSON.stringify(r.responseSchema).length} chars, maxOutputTokens ${r.maxOutputTokens}`);
  }
  process.exit(0);
}

// ---- result summary of one parsed answer (counts only)
function summarize(arm: GateArm, parsed: any) {
  const evs: any[] = parsed ? (parsed.isEvent === false ? [] : parsed.events ?? []) : [];
  const scheds = evs.map((e) => (Array.isArray(e.schedules) ? e.schedules : []));
  const rows = scheds.flat();
  const hasStageArm = arm === 'RC' || arm === 'RC8' || arm === 'RC-stage' || arm === 'RC8-stage';
  const validStages: readonly string[] = arm === 'RC8' || arm === 'RC8-stage' ? POC_STAGES : RC_STAGES; // eight values for the RC8 arms
  const hasFactsArm = arm === 'RC' || arm === 'RC8' || arm === 'RC-facts';
  const stageDist: Record<string, number> = {};
  for (const s of rows) { const k = s.stage === undefined || s.stage === null ? 'MISSING' : String(s.stage); stageDist[k] = (stageDist[k] ?? 0) + 1; }
  const stageValid = rows.filter((s) => validStages.includes(s.stage)).length;
  const nonEmpty = (v: any) => Array.isArray(v) && v.length > 0;
  return {
    events: evs.length,
    schedules: rows.length,
    schedulesPerEvent: scheds.map((s) => s.length),
    isEvent: parsed ? parsed.isEvent !== false : null,
    grouping: parsed?.groupingReason ?? null,
    stageOnAll: hasStageArm ? rows.length > 0 && rows.every((s) => s.stage !== undefined && s.stage !== null && s.stage !== '') : null,
    stageRows: hasStageArm ? rows.filter((s) => s.stage !== undefined && s.stage !== null && s.stage !== '').length : null,
    stageValid: hasStageArm ? stageValid : null,
    stageDist: hasStageArm ? stageDist : null,
    factsPresent: hasFactsArm ? evs.some((e) => nonEmpty(e.prizes) || nonEmpty(e.promos) || nonEmpty(e.inclusions) || typeof e.isFree === 'boolean') : null,
    factsEvents: hasFactsArm ? { prizes: evs.filter((e) => nonEmpty(e.prizes)).length, promos: evs.filter((e) => nonEmpty(e.promos)).length, inclusions: evs.filter((e) => nonEmpty(e.inclusions)).length, isFree: evs.filter((e) => typeof e.isFree === 'boolean').length } : null,
    performersRows: rows.filter((s) => nonEmpty(s.performers)).length,
  };
}
const mask = (s: string) => s.replace(/AIza[0-9A-Za-z_-]{20,}/g, '<key>').slice(0, 300);
function httpStatus(e: any): number | null {
  if (e instanceof GeminiRateLimitedError) return 429;
  const o = e instanceof GeminiUnknownError ? e.originalError : e;
  const s = o?.status ?? o?.statusCode ?? o?.status_code;
  if (typeof s === 'number') return s;
  if (e instanceof GeminiInvalidKeyError) return /403/.test(String(e.message)) ? 403 : 401;
  const m = /\b([45]\d\d)\b/.exec(String(e?.message ?? ''));
  return m ? Number(m[1]) : null;
}

// ---- replay
mkdirSync(RAW_DIR, { recursive: true });
const done = new Set<string>();
if (args.resume && existsSync(OUT)) for (const l of readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean)) { const j = JSON.parse(l); if (j.ok && j.model === MODEL) done.add(`${j.pid}|${j.arm}|${j.run}`); }
const lines: any[] = [];
let requests = 0, stopReason: string | null = null;
const write = (o: any) => { lines.push(o); appendFileSync(OUT, JSON.stringify(o) + '\n'); };

outer:
for (let run = 1; run <= runs; run++) {
  const k = (run - 1) % arms.length;
  const order = arms.slice(k).concat(arms.slice(0, k));
  for (const pid of wantedPids) {
    const b = built.get(pid)!;
    for (const arm of order) {
      if (done.has(`${pid}|${arm}|${run}`)) continue;
      const req = { ...gateArmRequest(arm, b.request), model: MODEL };
      for (let attempt = 1; ; attempt++) {
        if (requests >= maxRequests) { stopReason = `--max-requests ${maxRequests} reached`; break outer; }
        const claim = claimCall();
        if (!claim.ok) { stopReason = `daily budget ${BUDGET} reached`; break outer; }
        requests++;
        const t0 = Date.now();
        const base = { model: MODEL, arm, pid, run, attempt, requestNo: requests, maxOutputTokens: req.maxOutputTokens, imagesSent: b.imagesSent, imagesAvailable: b.imagesAvailable, imageSource: b.imageSource, storedEvents: b.row.n ?? null };
        try {
          const res = await callGeminiGenerateContent(key!, req as any);
          const ms = Date.now() - t0;
          let parsed: any = null, parseError: string | null = null;
          try { parsed = JSON.parse(res.text); } catch (e: any) { parseError = String(e?.message ?? e).slice(0, 80); }
          const outTok = res.usage?.outputTokens ?? null;
          const capHit = res.finishReason === 'MAX_TOKENS' || (outTok !== null && outTok >= req.maxOutputTokens * 0.99);
          writeFileSync(`${RAW_DIR}/${pid}-${arm}-${run}-${attempt}.json`, res.text);
          write({ ok: parsed !== null, ...base, http: 200, parseError, ...summarize(arm, parsed), finish: res.finishReason ?? null, blockReason: res.blockReason ?? null, capHit, promptTokens: res.usage?.promptTokens ?? null, outputTokens: outTok, thinkingTokens: res.usage?.thinkingTokens ?? null, ms });
          break;
        } catch (e: any) {
          const msg = String(e?.message ?? e);
          const status = httpStatus(e);
          const daily = status === 429 && /per ?day|PerDay|daily/i.test(msg);
          const transient = !daily && (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || /UNAVAILABLE|high demand|overloaded|fetch failed|ECONNRESET|ETIMEDOUT/i.test(msg));
          const willRetry = transient && attempt <= 3;
          write({ ok: false, ...base, http: status, error: mask(msg), daily, transient, willRetry, ms: Date.now() - t0 });
          console.log(`${pid} ${arm}#${run} attempt ${attempt} failed (http ${status ?? '?'}${daily ? ', DAILY QUOTA' : ''}${willRetry ? ', will retry' : ''})`);
          if (daily) { stopReason = 'daily quota exhausted (429)'; break outer; }
          if (!willRetry) break;
          const wait = (Number(/retry in ([\d.]+)s/i.exec(msg)?.[1]) || 20 * attempt) + 2;
          await sleep(wait * 1000);
        }
      }
    }
  }
}

// ---- summary (no captions; ids and counts only)
console.log(`\nmodel ${MODEL}; requests used ${requests}${stopReason ? `; STOPPED: ${stopReason}` : ''}; counter now ${readCounter().n} of ${BUDGET} (Pacific day ${readCounter().day})`);
const f = (v: any) => (v === null || v === undefined ? '-' : String(v));
console.table(lines.map((l) => ({
  post: l.pid, arm: l.arm, run: l.run, try: l.attempt, ok: l.ok, http: l.http, events: f(l.events), sched: f(l.schedules), perEv: l.schedulesPerEvent ? l.schedulesPerEvent.join('/') : '-',
  stage: l.stageOnAll === null || l.stageOnAll === undefined ? '-' : l.stageOnAll ? `all(${l.stageRows})` : `no(${l.stageRows}/${l.schedules})`, facts: f(l.factsPresent), cap: f(l.capHit), finish: f(l.finish), tokIn: f(l.promptTokens), tokOut: f(l.outputTokens), ms: l.ms,
})));
const agg = new Map<string, any[]>();
for (const l of lines) { const a = agg.get(l.arm) ?? []; a.push(l); agg.set(l.arm, a); }
console.log('\nPER ARM (final attempts)');
console.table([...agg.entries()].map(([arm, ls]) => {
  const ok = ls.filter((l) => l.ok);
  const avg = (key: string) => (ok.length ? Math.round(ok.reduce((s, l) => s + (l[key] ?? 0), 0) / ok.length) : null);
  return { arm, requests: ls.length, ok: ok.length, failed: ls.length - ok.length, capHits: ls.filter((l) => l.capHit).length, avgEvents: ok.length ? +(ok.reduce((s, l) => s + l.events, 0) / ok.length).toFixed(2) : null, avgSchedules: ok.length ? +(ok.reduce((s, l) => s + l.schedules, 0) / ok.length).toFixed(2) : null, avgTokIn: avg('promptTokens'), avgTokOut: avg('outputTokens'), avgMs: avg('ms') };
}));
if (stopReason) process.exit(3);
