// POC: "read, then structure" in two calls (live Gemini, real posts with their images, no database writes, nothing under apps/ or packages/ changed).
// Owner idea (2026-12-09): call 1 only READS the post (caption + slides) and passes raw text on; call 2 turns that text into the structured result
// WITHOUT seeing the post or its images. This script measures both variants of the idea on the gate posts:
//   stage read       call 1: images + caption in. Out: per-slide transcription (images only, the caption is never copied), the post's grouping reason
//                    and a list of events (short name + slide numbers). One call per post and run.
//   stage structure  call 2: TEXT ONLY (caption block as production builds it + the slide transcription). Out: the full RC8 schema (eight stage values).
//                    --variant V1  the event list of call 1 is given to call 2 ("call 1 decides single or several events")
//                    --variant V2  the event list is NOT given (call 2 decides the grouping itself from the text)
//   Call 2 of run r uses the call 1 answer of the same run r, so V1 and V2 see exactly the same transcription.
// Deviation from the owner's wording, on purpose: call 1 returns slide texts plus an event list with slide numbers instead of a raw text copy per event,
// to avoid copying text twice (copy fields are what ran away in the past, F11.7); the caption is already text and is passed by code.
//   npx tsx read-structure.ts --stage read --posts private/rc-gate-posts.json --runs 4 --max-requests 58 --out private/rs-read-runs.jsonl
//   npx tsx read-structure.ts --stage structure --variant V1 --runs 4 --max-requests 58 --out private/rs-v1-runs.jsonl
//   --dry-run builds every request offline (no Gemini call, nothing counted); --resume skips post/run pairs already OK in --out.
// Pacing and the daily count come from quota-budget.mjs (one process at a time). Model from the backend env, written on every line (decision R5).
import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildGeminiExtractionRequest } from '../../../apps/backend/src/lib/ai-processor/build-gemini-request.ts';
import { callGeminiGenerateContent, GeminiRateLimitedError, GeminiInvalidKeyError, GeminiUnknownError } from '../../../apps/backend/src/lib/ai-gateway/gemini-client.ts';
import { loadBackendEnv } from '../../../apps/backend/src/env.ts';
import { claimCall, readCounter, BUDGET, ptDay } from './quota-budget.mjs';
import { rcArmRequest } from './arms-rc.ts';
import { STAGES as POC_STAGES } from './arms-placement.ts';

const flags = new Set(['dry-run', 'resume']);
const args: Record<string, string> = {};
for (let i = 2; i < process.argv.length; i++) {
  const x = process.argv[i];
  if (!x.startsWith('--')) continue;
  if (flags.has(x.slice(2))) args[x.slice(2)] = 'true'; else args[x.slice(2)] = process.argv[++i];
}
const stage = args.stage;
if (stage !== 'read' && stage !== 'structure') { console.error('--stage read|structure is required'); process.exit(2); }
const variant = args.variant ?? '';
if (stage === 'structure' && variant !== 'V1' && variant !== 'V2') { console.error('--variant V1|V2 is required for --stage structure'); process.exit(2); }
const runs = Number(args.runs ?? 1);
const dry = args['dry-run'] === 'true';
const maxRequests = Number(args['max-requests'] ?? NaN);
if (!dry && !(maxRequests > 0)) { console.error('--max-requests N (a hard stop, retries included) is required'); process.exit(2); }
const POSTS = args.posts ?? 'private/rc-gate-posts.json';
const READ_OUT = args['read-out'] ?? 'private/rs-read-runs.jsonl';
const READ_RAW = args['read-raw-dir'] ?? 'private/rs-read-raw';
const OUT = args.out ?? (stage === 'read' ? READ_OUT : `private/rs-${variant.toLowerCase()}-runs.jsonl`);
const RAW_DIR = args['raw-dir'] ?? (stage === 'read' ? READ_RAW : `private/rs-${variant.toLowerCase()}-raw`);
const rowFiles = (args.rows ?? 'private/rc-live-now.jsonl,private/rc-gate-now.jsonl').split(',').filter((f) => existsSync(f));
const READ_MAX_OUTPUT = 4096, STRUCT_MAX_OUTPUT = 8192;

const env = loadBackendEnv();
const key = env.systemGeminiApiKey;
if (!key && !dry) { console.error('no SYSTEM_GEMINI_API_KEY in .env'); process.exit(2); }
const MODEL = env.geminiModel;

const wantedPids: string[] = JSON.parse(readFileSync(POSTS, 'utf8'));
const rowByPid = new Map<string, any>();
for (const f of rowFiles) for (const l of readFileSync(f, 'utf8').trim().split('\n').filter(Boolean)) { const r = JSON.parse(l); rowByPid.set(r.pid, r); }
const missing = wantedPids.filter((p) => !rowByPid.has(p));
if (missing.length) { console.error(`post ids not found: ${missing.join(', ')}`); process.exit(2); }

const planned = wantedPids.length * runs;
const counter = readCounter();
const remaining = BUDGET - counter.n;
console.log(`model ${MODEL}; stage ${stage}${variant ? ' ' + variant : ''}; posts ${wantedPids.length}; runs ${runs}; planned requests ${planned}; max-requests ${dry ? 'n/a (dry run)' : maxRequests}`);
console.log(`quota counter: Pacific day ${counter.day} (today ${ptDay()}), used ${counter.n} of ${BUDGET}, remaining ${remaining}`);
if (!dry && remaining < Math.min(planned, maxRequests)) { console.error(`stopping: only ${remaining} requests left in today's budget, need up to ${Math.min(planned, maxRequests)}`); process.exit(4); }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const maxImages = 1 + env.maxCarouselImages;
const GROUPING_REASONS = ['single-event', 'program-lineup', 'dependent-stages', 'separate-events', 'roundup'];

const READ_TASK = `YOUR TASK IN THIS CALL IS ONLY TO READ THE POST, NOT TO EXTRACT STRUCTURED DATA.
Part 1 (slides): for each attached image, in order (slide 1 is the first attached image), copy the text that is relevant to events exactly as printed, in reading order: event names, dates, days, times, venues and addresses, ticket prices, prizes and offers, speakers and performers, registration instructions and contacts. Keep the original language; do not translate, summarize, correct or interpret. If a slide is a table or schedule grid, write one line per row and separate the cells of a row with " | ", repeating the row or column heading that each value belongs to, so that no value loses its date or its venue. Skip purely decorative text and logos. If an image has no event-relevant text, write "(no event text)". Keep each slide under 1500 characters: if a slide holds more, keep names, dates, times and venues first and end with "(more text omitted)". The caption is already available as text and must NOT be copied.
Part 2 (events): apply the GROUPING DECISION above to the caption and the images together and list one entry per event (the same units that would go into the events array, not one per schedule): a short name and the numbers of the slides on which that event appears (an empty list when it appears only in the caption). Also give the groupingReason. A promotion, sale, discount campaign, giveaway or similar occasion with a date or period counts as an event, and one separately named offer or package counts as one entry. If the post advertises nothing of that kind, return an empty events list. Do not invent events.`;
const readSchema = {
  type: 'OBJECT',
  properties: {
    groupingReason: { type: 'STRING', enum: GROUPING_REASONS },
    slides: { type: 'ARRAY', items: { type: 'OBJECT', properties: { slide: { type: 'INTEGER' }, text: { type: 'STRING' } }, required: ['slide', 'text'] } },
    events: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, slides: { type: 'ARRAY', items: { type: 'INTEGER' } } }, required: ['name', 'slides'] } },
  },
  required: ['groupingReason', 'slides', 'events'],
};

type Built = { request: any; text: string; files: Buffer[]; imagesAvailable: number; imagesSent: number; imageSource: string; row: any; readSystem: string; structRequest: any };
async function buildPost(pid: string): Promise<Built> {
  const p = rowByPid.get(pid);
  let extra: string[] = [];
  try { extra = typeof p.addl === 'string' ? JSON.parse(p.addl) : Array.isArray(p.addl) ? p.addl : []; } catch { extra = []; }
  const message = { postId: `rs-${pid}`, accountId: 'poc', content: p.content ?? '', postUrl: p.url ?? '', publishedAt: p.published, ownerDisplayName: p.owner } as any;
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
  if (!files.length) throw new Error(`no local images for ${pid}: this experiment needs images`);
  const built = await quiet(() => buildGeminiExtractionRequest(message));
  const text: string = typeof built.request.contents === 'string' ? built.request.contents : built.request.contents[0].text;
  const full: string = built.request.systemInstruction;
  const i0 = full.indexOf('0. GROUPING DECISION'), i1 = full.indexOf('ROUNDUP HANDLING:');
  if (i0 < 0 || i1 < i0) throw new Error('production prompt anchor moved (GROUPING DECISION / ROUNDUP HANDLING): update read-structure.ts');
  const grouping = full.slice(i0, i1).trimEnd();
  const roundup = full.slice(i1, full.indexOf('\n\n', i1) > 0 ? full.indexOf('\n\n', i1) : undefined).trimEnd();
  const readSystem = `You are an expert reader of social media posts for an event-listing app. You will see a caption and attached images (such as event posters or schedule grids).\n\n${grouping}\n\n${roundup}\n\n${READ_TASK}`;
  return { request: built.request, text, files, imagesAvailable: 1 + extra.length, imagesSent: files.length, imageSource: 'local-files', row: p, readSystem, structRequest: rcArmRequest('RC8', built.request) };
}
const built = new Map<string, Built>();
for (const pid of wantedPids) {
  const b = await buildPost(pid);
  built.set(pid, b);
  console.log(`post ${pid}: images sent ${b.imagesSent} of ${b.imagesAvailable}, stored event count ${b.row.n ?? 'null'}`);
}

const readRequest = (b: Built) => {
  const intro = `${b.text}\n\n${b.files.length} image${b.files.length === 1 ? ' is' : 's are'} attached after this text, in slide order (slide 1 is the first).`;
  return { ...b.request, systemInstruction: b.readSystem, contents: [{ text: intro }, ...b.files.map((f) => ({ inlineData: { mimeType: 'image/jpeg', data: f.toString('base64') } }))], responseSchema: readSchema, maxOutputTokens: READ_MAX_OUTPUT, model: MODEL };
};
function structRequest(b: Built, read: any) {
  const slides = (Array.isArray(read.slides) ? read.slides : []).map((s: any) => `[slide ${s.slide}]\n${String(s.text ?? '').trim()}`).join('\n\n');
  let text = `${b.text}\n\nNO IMAGES ARE ATTACHED TO THIS REQUEST. The text printed on the post's ${b.files.length === 1 ? 'image was' : 'images was'} transcribed slide by slide, in slide order, below. Treat the transcription exactly as you would treat the images: the same rules apply, the slides are sequential pages of one post, and a table row keeps its cells together.\n\nSLIDE TRANSCRIPTION:\n${slides || '(no slide text)'}`;
  if (variant === 'V1') {
    const evs = (Array.isArray(read.events) ? read.events : []).map((e: any, i: number) => `${i + 1}. ${e.name}${Array.isArray(e.slides) && e.slides.length ? ` (slides ${e.slides.join(', ')})` : ' (caption only)'}`).join('\n');
    text += `\n\nA first reading of the post already identified its events (grouping reason: ${read.groupingReason}):\n${evs || '(no events)'}\nPut exactly these events into the events array, one entry each, unless an item turns out to be a duplicate or not an event.`;
  }
  const r = b.structRequest;
  return { ...r, contents: [{ text }], maxOutputTokens: STRUCT_MAX_OUTPUT, model: MODEL };
}

const okRead = new Map<string, any>(); // pid|run -> parsed call 1 answer
if (stage === 'structure') {
  if (!existsSync(READ_OUT)) { console.error(`no ${READ_OUT}: run --stage read first`); process.exit(2); }
  for (const l of readFileSync(READ_OUT, 'utf8').trim().split('\n').filter(Boolean)) {
    const j = JSON.parse(l);
    if (!j.ok) continue;
    try { okRead.set(`${j.pid}|${j.run}`, JSON.parse(readFileSync(`${READ_RAW}/${j.pid}-${j.run}-${j.attempt}.json`, 'utf8'))); } catch { /* skip */ }
  }
  console.log(`call 1 answers available: ${okRead.size}`);
}

if (dry) {
  mkdirSync('private/prompts', { recursive: true });
  const first = built.get(wantedPids[0])!;
  if (stage === 'read') {
    for (const pid of wantedPids) { const r = readRequest(built.get(pid)!); console.log(`dry ${pid}: system ${r.systemInstruction.length} chars, schema ${JSON.stringify(r.responseSchema).length} chars, images ${built.get(pid)!.files.length}, maxOutputTokens ${r.maxOutputTokens}`); }
    writeFileSync('private/prompts/rs-read.system.txt', first.readSystem);
    console.log('wrote private/prompts/rs-read.system.txt');
  } else {
    const sample = [...okRead.entries()][0];
    if (sample) { const [k, read] = sample; const b = built.get(k.split('|')[0])!; const r = structRequest(b, read); console.log(`dry ${variant}: system ${r.systemInstruction.length} chars, contents ${r.contents[0].text.length} chars, schema ${JSON.stringify(r.responseSchema).length} chars, maxOutputTokens ${r.maxOutputTokens}`); writeFileSync(`private/prompts/rs-${variant}.contents.txt`, r.contents[0].text); }
  }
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
function summarizeRead(parsed: any) {
  const slides: any[] = Array.isArray(parsed?.slides) ? parsed.slides : [];
  const evs: any[] = Array.isArray(parsed?.events) ? parsed.events : [];
  return { grouping: parsed?.groupingReason ?? null, slidesReturned: slides.length, slideChars: slides.map((s) => String(s.text ?? '').length), omittedMarkers: slides.filter((s) => /\(more text omitted\)/.test(String(s.text ?? ''))).length, eventsListed: evs.length };
}
function summarizeStruct(parsed: any) {
  const evs: any[] = parsed ? (parsed.isEvent === false ? [] : parsed.events ?? []) : [];
  const scheds = evs.map((e) => (Array.isArray(e.schedules) ? e.schedules : []));
  const rows = scheds.flat();
  const valid: readonly string[] = POC_STAGES;
  return { events: evs.length, schedules: rows.length, schedulesPerEvent: scheds.map((s) => s.length), isEvent: parsed ? parsed.isEvent !== false : null, grouping: parsed?.groupingReason ?? null, stageOnAll: rows.length > 0 && rows.every((s) => s.stage), stageRows: rows.filter((s) => s.stage).length, stageValid: rows.filter((s) => valid.includes(s.stage)).length };
}

mkdirSync(RAW_DIR, { recursive: true });
const done = new Set<string>();
if (args.resume && existsSync(OUT)) for (const l of readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean)) { const j = JSON.parse(l); if (j.ok && j.model === MODEL) done.add(`${j.pid}|${j.run}`); }
const lines: any[] = [];
let requests = 0, stopReason: string | null = null;
const write = (o: any) => { lines.push(o); appendFileSync(OUT, JSON.stringify(o) + '\n'); };
const cap = stage === 'read' ? READ_MAX_OUTPUT : STRUCT_MAX_OUTPUT;

outer:
for (let run = 1; run <= runs; run++) {
  for (const pid of wantedPids) {
    if (done.has(`${pid}|${run}`)) continue;
    const b = built.get(pid)!;
    let req: any;
    if (stage === 'read') req = readRequest(b);
    else { const read = okRead.get(`${pid}|${run}`); if (!read) { console.log(`${pid} run ${run}: no call 1 answer, skipped`); continue; } req = structRequest(b, read); }
    for (let attempt = 1; ; attempt++) {
      if (requests >= maxRequests) { stopReason = `--max-requests ${maxRequests} reached`; break outer; }
      const claim = claimCall();
      if (!claim.ok) { stopReason = `daily budget ${BUDGET} reached`; break outer; }
      requests++;
      const t0 = Date.now();
      const base = { model: MODEL, call: stage === 'read' ? 'read' : `structure-${variant}`, arm: stage === 'read' ? 'READ' : `RS-${variant}`, pid, run, attempt, requestNo: requests, maxOutputTokens: cap, imagesSent: stage === 'read' ? b.imagesSent : 0, storedEvents: b.row.n ?? null };
      try {
        const res = await callGeminiGenerateContent(key!, req as any);
        const ms = Date.now() - t0;
        let parsed: any = null, parseError: string | null = null;
        try { parsed = JSON.parse(res.text); } catch (e: any) { parseError = String(e?.message ?? e).slice(0, 80); }
        const outTok = res.usage?.outputTokens ?? null;
        const capHit = res.finishReason === 'MAX_TOKENS' || (outTok !== null && outTok >= cap * 0.99);
        writeFileSync(`${RAW_DIR}/${pid}-${run}-${attempt}.json`, res.text);
        write({ ok: parsed !== null, ...base, http: 200, parseError, ...(stage === 'read' ? summarizeRead(parsed) : summarizeStruct(parsed)), finish: res.finishReason ?? null, blockReason: res.blockReason ?? null, capHit, promptTokens: res.usage?.promptTokens ?? null, outputTokens: outTok, ms });
        break;
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        const status = httpStatus(e);
        const daily = status === 429 && /per ?day|PerDay|daily/i.test(msg);
        const transient = !daily && (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || /UNAVAILABLE|high demand|overloaded|fetch failed|ECONNRESET|ETIMEDOUT/i.test(msg));
        const willRetry = transient && attempt <= 3;
        write({ ok: false, ...base, http: status, error: mask(msg), daily, transient, willRetry, ms: Date.now() - t0 });
        console.log(`${pid} ${base.call}#${run} attempt ${attempt} failed (http ${status ?? '?'}${daily ? ', DAILY QUOTA' : ''}${willRetry ? ', will retry' : ''})`);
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
