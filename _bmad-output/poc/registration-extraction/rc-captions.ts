// POC (W3): text-only replay of the RC main extraction call over the fresh caption set (private/captions-set4.jsonl, ids U01..U60), so the highlight
// composer can be scored on typed facts that come from RC itself (rc-prompt-spec.md; rcArmRequest('RC', ...) in arms-rc.ts). Throwaway POC code: nothing
// under apps/ or packages/ changes, no database, no image (caption only). One request per caption and run, built like ab-rc.ts builds the RC arm request
// but without images. Scored offline by rc-captions-analyze.mjs.
//   npx tsx rc-captions.ts --dry-run                              builds every request offline: no Gemini call, no quota claimed, no API key needed
//   npx tsx rc-captions.ts --runs 1 --max-requests 70             live replay (needs --max-requests; retries count toward it)
// Flags: --runs 1 --limit N --only U01,U02 --out private/rc-captions-runs.jsonl --raw-dir private/rc-captions-raw --spacing 4200 --captions <file>
//        --resume (skip an (id,run) already ok for the same model) --dry-run --max-requests N
// Output: one line per REQUEST (a failed attempt and its retry are two lines). The raw model text goes to --raw-dir (gitignored), never to the console.
// The console prints short ids (U07), counts and token numbers only: no caption text, no key.
// Exit codes: 0 done, 2 bad arguments, 3 stopped (daily 429 or the budget or --max-requests), 4 not enough budget left at the start.
import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { buildGeminiExtractionRequest } from '../../../apps/backend/src/lib/ai-processor/build-gemini-request.ts';
import { callGeminiGenerateContent, GeminiRateLimitedError, GeminiInvalidKeyError, GeminiUnknownError } from '../../../apps/backend/src/lib/ai-gateway/gemini-client.ts';
import { loadBackendEnv } from '../../../apps/backend/src/env.ts';
import { rcArmRequest } from './arms-rc.ts';

const flags = new Set(['dry-run', 'resume']);
const args: Record<string, string> = {};
for (let i = 2; i < process.argv.length; i++) {
  const x = process.argv[i];
  if (!x.startsWith('--')) continue;
  if (flags.has(x.slice(2))) args[x.slice(2)] = 'true'; else args[x.slice(2)] = process.argv[++i];
}
const dry = args['dry-run'] === 'true';
const runs = Number(args.runs ?? 1);
const limit = args.limit ? Number(args.limit) : null;
const maxRequests = Number(args['max-requests'] ?? NaN);
const OUT = args.out ?? 'private/rc-captions-runs.jsonl';
const RAW_DIR = args['raw-dir'] ?? 'private/rc-captions-raw';
const CAPTIONS = args.captions ?? 'private/captions-set4.jsonl';
const MAX_ATTEMPTS = 5;
if (!(runs >= 1)) { console.error('--runs must be a number >= 1'); process.exit(2); }
if (!dry && !(maxRequests > 0)) { console.error('--max-requests N (a hard stop, retries included) is required for a live run'); process.exit(2); }
// quota-budget.mjs reads the pacing from the environment when it is loaded, so --spacing must be set before the (dynamic) import below.
// 4,000 ms is the free-tier limit of 15 requests per minute, so a smaller value is raised to it.
const spacing = Math.max(4000, Number(args.spacing ?? 4200));
process.env.GEMINI_MIN_GAP_MS = String(spacing);
const { claimCall, readCounter, BUDGET, ptDay } = await import('./quota-budget.mjs');

const env = loadBackendEnv();
const key = env.systemGeminiApiKey;
if (!key && !dry) { console.error('no SYSTEM_GEMINI_API_KEY in .env'); process.exit(2); }
const MODEL = env.geminiModel; // written explicitly on every request and every output line (owner decision R5)

// ---- captions (private: never printed)
if (!existsSync(CAPTIONS)) { console.error(`captions file not found: ${CAPTIONS}`); process.exit(2); }
let rows: any[] = readFileSync(CAPTIONS, 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
if (args.only) { const want = new Set(args.only.split(',').map((s) => s.trim()).filter(Boolean)); rows = rows.filter((r) => want.has(r.id)); const miss = [...want].filter((id) => !rows.some((r) => r.id === id)); if (miss.length) { console.error(`ids not found in the captions file: ${miss.join(', ')}`); process.exit(2); } }
if (limit) rows = rows.slice(0, limit);
if (!rows.length) { console.error('no captions selected'); process.exit(2); }

// ---- the minimum the builder needs. Text only: no imageUrl, no additionalImageUrls, so `contents` stays the plain caption string (no blur, no fetch).
//   postId     required by the type, only used in log lines of the builder: neutral `rcc-<short id>`
//   accountId  required by the type, not read by the request: 'poc' (as in ab-highlight.ts captions mode)
//   content    the caption
//   publishedAt required (the builder takes its first 10 characters as the publish date in the prompt): the stored published_at of the caption
//   postUrl    not read by the request: ''
//   ownerDisplayName / ownerUsername: OPTIONAL. The set has no account name (the SQL that produced it did not select it) and the row files have no entry
//              for these post ids, so the "Account Name Metadata" line is absent here (the same as ab-highlight.ts captions mode). Production sends it
//              for a real post. A caption row may carry an `owner` field; it is then passed through.
const quiet = async <T>(fn: () => Promise<T>) => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; try { return await fn(); } finally { console.error = e; console.log = l; } };
type Built = { id: string; request: any; captionChars: number };
const built: Built[] = [];
for (const r of rows) {
  const message = { postId: `rcc-${r.id}`, accountId: 'poc', content: r.caption ?? '', postUrl: '', publishedAt: r.published_at, ownerDisplayName: r.owner } as any;
  const b = await quiet(() => buildGeminiExtractionRequest(message));
  if (typeof b.request.contents !== 'string') throw new Error(`request for ${r.id} is not text only (contents is not a string)`);
  built.push({ id: r.id, request: rcArmRequest('RC', b.request), captionChars: String(r.caption ?? '').length });
}

// ---- resume
const done = new Set<string>();
if (args.resume && existsSync(OUT)) for (const l of readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean)) { const j = JSON.parse(l); if (j.ok && j.model === MODEL) done.add(`${j.id}|${j.run}`); }
const pending = built.flatMap((b) => Array.from({ length: runs }, (_, i) => ({ b, run: i + 1 }))).filter((x) => !done.has(`${x.b.id}|${x.run}`));

console.log(`model ${MODEL}; arm RC (text only); captions ${built.length}; runs ${runs}; requests planned ${pending.length}${done.size ? ` (${done.size} already ok, skipped)` : ''}; max-requests ${dry ? 'n/a (dry run)' : maxRequests}; spacing ${spacing} ms`);
if (dry) {
  const first = built[0];
  const r = first.request;
  const sysChars = (x: any) => x.systemInstruction.length;
  const schemaChars = (x: any) => JSON.stringify(x.responseSchema).length;
  console.log(`dry: requests that a live run would send ${pending.length} (${built.length} captions x ${runs} run(s)); no Gemini call, no quota claimed, no key used`);
  console.log(`dry: first request (${first.id}): system ${sysChars(r)} chars, schema ${schemaChars(r)} chars, caption ${first.captionChars} chars, contents ${r.contents.length} chars (the caption itself unless an owner name is given), maxOutputTokens ${r.maxOutputTokens}`);
  const sys = new Set(built.map((b) => sysChars(b.request))), sch = new Set(built.map((b) => schemaChars(b.request)));
  console.log(`dry: system chars identical across captions ${sys.size === 1}, schema chars identical ${sch.size === 1}, evidence in schema ${JSON.stringify(r.responseSchema).includes('"evidence"')}, stage enum values ${JSON.stringify(r.responseSchema.properties.events.items.properties.schedules.items.properties.stage.enum.length)}`);
  console.log(`dry: caption chars over all ${built.length}: min ${Math.min(...built.map((b) => b.captionChars))}, max ${Math.max(...built.map((b) => b.captionChars))}, total ${built.reduce((s, b) => s + b.captionChars, 0)}; account-name line present ${rows.filter((x) => x.owner).length} of ${rows.length}`);
  process.exit(0);
}

// ---- quota pre-flight
const counter = readCounter();
const remaining = BUDGET - counter.n;
console.log(`quota counter: Pacific day ${counter.day} (today ${ptDay()}), used ${counter.n} of ${BUDGET}, remaining ${remaining}`);
if (remaining < Math.min(pending.length, maxRequests)) { console.error(`stopping: only ${remaining} requests left in today's budget, need up to ${Math.min(pending.length, maxRequests)}`); process.exit(4); }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
let requests = 0, stopReason: string | null = null;
const lines: any[] = [];
const write = (o: any) => { lines.push(o); appendFileSync(OUT, JSON.stringify(o) + '\n'); };

outer:
for (const { b, run } of pending.sort((x, y) => x.run - y.run || built.indexOf(x.b) - built.indexOf(y.b))) {
  const req = { ...b.request, model: MODEL };
  for (let attempt = 1; ; attempt++) {
    if (requests >= maxRequests) { stopReason = `--max-requests ${maxRequests} reached`; break outer; }
    const claim = claimCall();
    if (!claim.ok) { stopReason = `daily budget ${BUDGET} reached`; break outer; }
    requests++;
    const t0 = Date.now();
    const base = { id: b.id, run, attempt, model: MODEL, requestNo: requests, maxOutputTokens: req.maxOutputTokens };
    try {
      const res = await callGeminiGenerateContent(key!, req as any);
      const ms = Date.now() - t0;
      let parsed: any = null, parseError: string | null = null;
      try { parsed = JSON.parse(res.text); } catch (e: any) { parseError = String(e?.message ?? e).slice(0, 80); }
      const outTok = res.usage?.outputTokens ?? null;
      const capHit = res.finishReason === 'MAX_TOKENS' || (outTok !== null && outTok >= req.maxOutputTokens * 0.99);
      writeFileSync(`${RAW_DIR}/${b.id}-${run}-${attempt}.json`, res.text ?? '');
      write({ ok: parsed !== null, ...base, ms, http: 200, finish: res.finishReason ?? null, capHit, promptTokens: res.usage?.promptTokens ?? null, outputTokens: outTok, thinkingTokens: res.usage?.thinkingTokens ?? null, blockReason: res.blockReason ?? null, parseError, result: parsed });
      const evs = parsed ? (parsed.isEvent === false ? 0 : (parsed.events ?? []).length) : null;
      console.log(`${b.id}#${run} attempt ${attempt} ${parsed ? 'ok' : 'PARSE FAILED'} events=${evs ?? '-'} finish=${res.finishReason ?? '-'} tokens ${res.usage?.promptTokens ?? '-'}/${outTok ?? '-'}${capHit ? ' CAP HIT' : ''}`);
      break;
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      const status = httpStatus(e);
      const daily = status === 429 && /per ?day|PerDay|daily/i.test(msg);
      // retry only: 503, UNAVAILABLE, high demand / overloaded, network errors, a 429 that is not the daily quota
      const transient = !daily && (status === 429 || status === 503 || /UNAVAILABLE|high demand|overloaded|fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up/i.test(msg));
      const willRetry = transient && attempt < MAX_ATTEMPTS;
      write({ ok: false, ...base, ms: Date.now() - t0, http: status, finish: null, capHit: false, promptTokens: null, outputTokens: null, parseError: null, result: null, error: mask(msg), daily, transient, willRetry });
      console.log(`${b.id}#${run} attempt ${attempt} failed (http ${status ?? '?'}${daily ? ', DAILY QUOTA' : ''}${willRetry ? ', will retry' : ''})`);
      if (daily) { stopReason = 'daily quota exhausted (429)'; break outer; }
      if (!willRetry) break;
      const wait = (Number(/retry in ([\d.]+)s/i.exec(msg)?.[1]) || 20 * attempt) + 2;
      await sleep(wait * 1000);
    }
  }
}

// ---- summary (ids and counts only)
const okLines = lines.filter((l) => l.ok);
const avg = (k: string) => (okLines.length ? Math.round(okLines.reduce((s, l) => s + (l[k] ?? 0), 0) / okLines.length) : null);
console.log(`\nmodel ${MODEL}; requests used ${requests}${stopReason ? `; STOPPED: ${stopReason}` : ''}; counter now ${readCounter().n} of ${BUDGET} (Pacific day ${readCounter().day})`);
console.log(`lines ${lines.length}, ok ${okLines.length}, failed ${lines.length - okLines.length}, cap hits ${lines.filter((l) => l.capHit).length}, avg tokens in ${avg('promptTokens')} out ${avg('outputTokens')}`);
if (stopReason) process.exit(3);
