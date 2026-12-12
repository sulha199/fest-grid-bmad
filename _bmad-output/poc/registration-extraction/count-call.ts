// POC: a dedicated COUNTING call (live Gemini, real posts with their images, no database writes, nothing under apps/ or packages/ changed).
// Question (owner, 2026-12-08/09): would one cheap call that only counts the events of a post (same images, same grouping rules as production, tiny
// output) tell us when the full extraction lost events, and could it be the trigger for a second extraction? This script only measures the counting
// call itself; the trigger is simulated offline against the stored gate runs (count-call-analyze.mjs).
//   npx tsx count-call.ts --posts private/rc-gate-posts.json --rows private/rc-live-now.jsonl,private/rc-gate-now.jsonl --runs 8 --max-requests 115 --out private/count-call-runs.jsonl
//   --dry-run builds every request offline (no Gemini call, nothing counted) and prints its size; --resume skips post/run pairs already OK in --out.
// v2 (2026-12-09): the task text names promotions as events. v1 answered isEvent false 8 of 8 times on a promo-packages post that the full extraction treats as an event (type PROMOTION); v1 results are kept in private/count-call-runs.jsonl.
// The prompt = the production GROUPING DECISION text (cut from the production system instruction at run time, so it is the live wording) + a counting
// task. The model returns the names of the distinct events and their number. Model name from the backend env, written on every line (owner decision R5).
import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildGeminiExtractionRequest } from '../../../apps/backend/src/lib/ai-processor/build-gemini-request.ts';
import { callGeminiGenerateContent, GeminiRateLimitedError, GeminiInvalidKeyError, GeminiUnknownError } from '../../../apps/backend/src/lib/ai-gateway/gemini-client.ts';
import { loadBackendEnv } from '../../../apps/backend/src/env.ts';
import { claimCall, readCounter, BUDGET, ptDay } from './quota-budget.mjs';

const flags = new Set(['dry-run', 'resume']);
const args: Record<string, string> = {};
for (let i = 2; i < process.argv.length; i++) {
  const x = process.argv[i];
  if (!x.startsWith('--')) continue;
  if (flags.has(x.slice(2))) args[x.slice(2)] = 'true'; else args[x.slice(2)] = process.argv[++i];
}
const runs = Number(args.runs ?? 1);
const dry = args['dry-run'] === 'true';
const maxRequests = Number(args['max-requests'] ?? NaN);
if (!args.posts) { console.error('--posts <JSON array of post ids> is required'); process.exit(2); }
if (!dry && !(maxRequests > 0)) { console.error('--max-requests N (a hard stop, retries included) is required'); process.exit(2); }
const OUT = args.out ?? 'private/count-call-runs.jsonl';
const RAW_DIR = args['raw-dir'] ?? 'private/count-raw';
const rowFiles = (args.rows ?? 'private/rc-live-now.jsonl,private/rc-gate-now.jsonl').split(',').filter((f) => existsSync(f));
const COUNT_MAX_OUTPUT = 1024;

const env = loadBackendEnv();
const key = env.systemGeminiApiKey;
if (!key && !dry) { console.error('no SYSTEM_GEMINI_API_KEY in .env'); process.exit(2); }
const MODEL = env.geminiModel;

const postsRaw = readFileSync(args.posts, 'utf8').trim();
const wantedPids: string[] = postsRaw.startsWith('[') ? JSON.parse(postsRaw) : postsRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const rowByPid = new Map<string, any>();
for (const f of rowFiles) for (const l of readFileSync(f, 'utf8').trim().split('\n').filter(Boolean)) { const r = JSON.parse(l); rowByPid.set(r.pid, r); }
const missing = wantedPids.filter((p) => !rowByPid.has(p));
if (missing.length) { console.error(`post ids not found in ${rowFiles.join(', ')}: ${missing.join(', ')}`); process.exit(2); }

const planned = wantedPids.length * runs;
const counter = readCounter();
const remaining = BUDGET - counter.n;
console.log(`model ${MODEL}; counting call; posts ${wantedPids.length}; runs ${runs}; planned requests ${planned}; max-requests ${dry ? 'n/a (dry run)' : maxRequests}`);
console.log(`quota counter: Pacific day ${counter.day} (today ${ptDay()}), used ${counter.n} of ${BUDGET}, remaining ${remaining}`);
if (!dry && remaining < Math.min(planned, maxRequests)) { console.error(`stopping: only ${remaining} requests left in today's budget, need up to ${Math.min(planned, maxRequests)}`); process.exit(4); }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const maxImages = 1 + env.maxCarouselImages;

const COUNT_TASK = `YOUR TASK IN THIS CALL: do NOT extract any event details. Only apply the GROUPING DECISION above and count. List one short name for each distinct event the post describes or advertises (the same units that the GROUPING DECISION would put into the events array: one entry per event, not per schedule), then give their number. As in the full extraction, a promotion, sale, discount campaign, giveaway or similar occasion with a date or period counts as an event here (the full extraction gives such posts the event type PROMOTION), and one separately named offer or package counts as one entry. If the post advertises nothing of that kind, return isEvent false, an empty list and 0. Read every provided image and the caption; a list, a poster grid or several slides can hold more events than the caption names. Do not invent events and do not skip an item because it is hard to read.`;
const countSchema = {
  type: 'OBJECT',
  properties: {
    isEvent: { type: 'BOOLEAN' },
    eventNames: { type: 'ARRAY', items: { type: 'STRING' } },
    eventCount: { type: 'INTEGER' },
  },
  required: ['isEvent', 'eventNames', 'eventCount'],
};

type Built = { request: any; imagesAvailable: number; imagesSent: number; imageSource: string; row: any; system: string };
async function buildPost(pid: string): Promise<Built> {
  const p = rowByPid.get(pid);
  let extra: string[] = [];
  try { extra = typeof p.addl === 'string' ? JSON.parse(p.addl) : Array.isArray(p.addl) ? p.addl : []; } catch { extra = []; }
  const message = { postId: `cc-${pid}`, accountId: 'poc', content: p.content ?? '', postUrl: p.url ?? '', publishedAt: p.published, ownerDisplayName: p.owner } as any;
  const quiet = async <T>(fn: () => Promise<T>) => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; try { return await fn(); } finally { console.error = e; console.log = l; } };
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
  let built: any, imagesAvailable: number, imagesSent: number, imageSource: string;
  if (files.length) {
    built = await quiet(() => buildGeminiExtractionRequest(message));
    const text = typeof built.request.contents === 'string' ? built.request.contents : built.request.contents[0].text;
    built.request.contents = [{ text }, ...files.map((b) => ({ inlineData: { mimeType: 'image/jpeg', data: b.toString('base64') } }))];
    imagesAvailable = 1 + extra.length; imagesSent = files.length; imageSource = 'local-files';
  } else {
    built = await quiet(() => buildGeminiExtractionRequest({ ...message, imageUrl: p.image, additionalImageUrls: extra }));
    imagesAvailable = built.imagesAvailable; imagesSent = built.imagesSent; imageSource = p.image ? 'fetched' : 'caption-only';
  }
  // the live production grouping text, cut from the production system instruction
  const full: string = built.request.systemInstruction;
  const i0 = full.indexOf('0. GROUPING DECISION');
  const i1 = full.indexOf('ROUNDUP HANDLING:');
  if (i0 < 0 || i1 < i0) throw new Error('production prompt anchor moved (GROUPING DECISION / ROUNDUP HANDLING): update count-call.ts');
  const grouping = full.slice(i0, i1).trimEnd();
  const roundup = full.slice(i1, full.indexOf('\n\n', i1) > 0 ? full.indexOf('\n\n', i1) : undefined).trimEnd();
  const system = `You are an expert event information extraction system. You will read a social media post (caption and/or images such as an event poster) and decide how many distinct events it describes.\n\n${grouping}\n\n${roundup}\n\n${COUNT_TASK}`;
  return { request: built.request, imagesAvailable, imagesSent, imageSource, row: p, system };
}
const requestFor = (b: Built) => ({ ...b.request, systemInstruction: b.system, responseSchema: countSchema, maxOutputTokens: COUNT_MAX_OUTPUT, model: MODEL });

const built = new Map<string, Built>();
for (const pid of wantedPids) {
  const b = await buildPost(pid);
  built.set(pid, b);
  console.log(`post ${pid}: images sent ${b.imagesSent} of ${b.imagesAvailable} (${b.imageSource}), stored event count ${b.row.n ?? 'null'}`);
}
if (dry) {
  for (const pid of wantedPids) { const r = requestFor(built.get(pid)!); console.log(`dry ${pid}: system ${r.systemInstruction.length} chars, schema ${JSON.stringify(r.responseSchema).length} chars, maxOutputTokens ${r.maxOutputTokens}`); }
  mkdirSync('private/prompts', { recursive: true });
  const first = built.get(wantedPids[0])!;
  writeFileSync('private/prompts/count-call.system.txt', first.system);
  writeFileSync('private/prompts/count-call.schema.json', JSON.stringify(countSchema, null, 2));
  console.log('wrote private/prompts/count-call.{system.txt,schema.json}');
  process.exit(0);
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

mkdirSync(RAW_DIR, { recursive: true });
const done = new Set<string>();
if (args.resume && existsSync(OUT)) for (const l of readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean)) { const j = JSON.parse(l); if (j.ok && j.model === MODEL) done.add(`${j.pid}|${j.run}`); }
const lines: any[] = [];
let requests = 0, stopReason: string | null = null;
const write = (o: any) => { lines.push(o); appendFileSync(OUT, JSON.stringify(o) + '\n'); };

outer:
for (let run = 1; run <= runs; run++) {
  for (const pid of wantedPids) {
    if (done.has(`${pid}|${run}`)) continue;
    const b = built.get(pid)!;
    const req = requestFor(b);
    for (let attempt = 1; ; attempt++) {
      if (requests >= maxRequests) { stopReason = `--max-requests ${maxRequests} reached`; break outer; }
      const claim = claimCall();
      if (!claim.ok) { stopReason = `daily budget ${BUDGET} reached`; break outer; }
      requests++;
      const t0 = Date.now();
      const base = { model: MODEL, call: 'count', pid, run, attempt, requestNo: requests, maxOutputTokens: COUNT_MAX_OUTPUT, imagesSent: b.imagesSent, imagesAvailable: b.imagesAvailable, imageSource: b.imageSource, storedEvents: b.row.n ?? null };
      try {
        const res = await callGeminiGenerateContent(key!, req as any);
        const ms = Date.now() - t0;
        let parsed: any = null, parseError: string | null = null;
        try { parsed = JSON.parse(res.text); } catch (e: any) { parseError = String(e?.message ?? e).slice(0, 80); }
        const outTok = res.usage?.outputTokens ?? null;
        const capHit = res.finishReason === 'MAX_TOKENS' || (outTok !== null && outTok >= COUNT_MAX_OUTPUT * 0.99);
        writeFileSync(`${RAW_DIR}/${pid}-count-${run}-${attempt}.json`, res.text);
        const names: string[] = Array.isArray(parsed?.eventNames) ? parsed.eventNames : [];
        write({ ok: parsed !== null, ...base, http: 200, parseError, isEvent: parsed ? parsed.isEvent !== false : null, eventCount: Number.isInteger(parsed?.eventCount) ? parsed.eventCount : null, namesListed: names.length, countMatchesList: parsed ? parsed.eventCount === names.length : null, finish: res.finishReason ?? null, blockReason: res.blockReason ?? null, capHit, promptTokens: res.usage?.promptTokens ?? null, outputTokens: outTok, ms });
        break;
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        const status = httpStatus(e);
        const daily = status === 429 && /per ?day|PerDay|daily/i.test(msg);
        const transient = !daily && (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || /UNAVAILABLE|high demand|overloaded|fetch failed|ECONNRESET|ETIMEDOUT/i.test(msg));
        const willRetry = transient && attempt <= 3;
        write({ ok: false, ...base, http: status, error: mask(msg), daily, transient, willRetry, ms: Date.now() - t0 });
        console.log(`${pid} count#${run} attempt ${attempt} failed (http ${status ?? '?'}${daily ? ', DAILY QUOTA' : ''}${willRetry ? ', will retry' : ''})`);
        if (daily) { stopReason = 'daily quota exhausted (429)'; break outer; }
        if (!willRetry) break;
        const wait = (Number(/retry in ([\d.]+)s/i.exec(msg)?.[1]) || 20 * attempt) + 2;
        await sleep(wait * 1000);
      }
    }
  }
}
console.log(`\nmodel ${MODEL}; requests used ${requests}${stopReason ? `; STOPPED: ${stopReason}` : ''}; counter now ${readCounter().n} of ${BUDGET} (Pacific day ${readCounter().day})`);
const ok = lines.filter((l) => l.ok);
console.log(`ok ${ok.length} of ${lines.length} lines; cap hits ${lines.filter((l) => l.capHit).length}; parse errors ${lines.filter((l) => l.parseError).length}`);
