// POC (2026-12-13, merge POC STAGE 2; NEW file, a sibling of merge-slide-tier.ts, nothing existing edited): same arm M on 7 re-scraped posts T1..T9 (T7, T8 dropped: not_found).
//   Inputs = the STORED production names and caption of private/sample.jsonl (the same inputs as the text-only baseline tier-call-event-v3-runs.jsonl). Output private/merge-slide-tier-s2-runs.jsonl.
//   Arm M (stage 1 text follows): = the per-event tier call v3 with the slide map merged in, images in ONE call.
//   System = the v3 system text (private/prompts/M3-T.system.txt, fingerprint b1c3e3ce67c8617f, checked) + one appended paragraph for slides.
//   Schema = the v3 `options` array PLUS `slides` [{ slide, events }]. Input parts as slide-map.ts: events + caption, then "Slide N" + image (first 6).
//   npx tsx merge-slide-tier-s2.ts --dry-run                                  offline: builds all requests, writes private/prompts/M5-merged-s2.*, no model call, no key needed
//   npx tsx merge-slide-tier-s2.ts --runs 4 --max-requests 45 [--only T2] [--spacing 4200] [--out private/merge-slide-tier-s2-runs.jsonl]
// Output (gitignored): one line per request ATTEMPT; resumable by (id|run) among ok lines. Every attempt claims claimCall() and counts toward --max-requests.
// Console output: counts and generic ids only (T1..T9), never captions, names, urls or keys.
import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { callGeminiGenerateContent } from '../../../apps/backend/src/lib/ai-gateway/gemini-client.ts';
import { loadBackendEnv } from '../../../apps/backend/src/env.ts';
import { claimCall, readCounter, BUDGET } from './quota-budget.mjs';

const AUDIENCES = ['PUBLIC', 'STUDENT', 'CHILD', 'MEMBER', 'LOCAL_RESIDENT', 'GROUP', 'VENDOR', 'SPONSOR', 'OTHER'];
const KINDS = ['VARIANT', 'TIME_WINDOW', 'OTHER'];
const GENERAL = 'GENERAL';
const BASE_FINGERPRINT = 'b1c3e3ce67c8617f';
const MAX_IMAGES = 6;

// `--flag` without a value is a boolean flag (tier-call-event-v3.ts reads `--dry-run` as undefined: do not reuse its parser)
const flags = new Set(['dry-run']);
const args: Record<string, string> = {};
for (let i = 2; i < process.argv.length; i++) { const x = process.argv[i]; if (!x.startsWith('--')) continue; if (flags.has(x.slice(2))) args[x.slice(2)] = 'true'; else args[x.slice(2)] = process.argv[++i]; }
const dry = args['dry-run'] === 'true';
const runs = Number(args.runs ?? 4), spacing = Number(args.spacing ?? 4200);
const maxRequests = Number(args['max-requests'] ?? NaN);
if (!dry && !(maxRequests > 0)) { console.error('--max-requests N (a hard stop, retries included) is required'); process.exit(2); }
const OUT = args.out ?? 'private/merge-slide-tier-s2-runs.jsonl';
const only = args.only ? new Set(args.only.split(',').map((s) => s.trim()).filter(Boolean)) : null;
const NL = String.fromCharCode(10);
const h = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const readJsonl = (f: string) => readFileSync(f, 'utf8').trim().split(NL).filter(Boolean).map((l) => JSON.parse(l));

const env = loadBackendEnv();
const key = env.systemGeminiApiKey;
if (!key && !dry) { console.error('no SYSTEM_GEMINI_API_KEY in .env'); process.exit(2); }
const MODEL = env.geminiModel; // written explicitly on every request and every output line, as merge-call-v4.ts does

// ---- system text: the v3 text UNCHANGED + one slide paragraph
const V3 = readFileSync('private/prompts/M3-T.system.txt', 'utf8');
if (h(V3) !== BASE_FINGERPRINT) { console.error(`stop: v3 system fingerprint ${h(V3)} is not ${BASE_FINGERPRINT}`); process.exit(2); }
const SLIDE_PARA = `You are also given the post's images, each introduced by a line "Slide N". For every slide say which of the listed events that slide shows or announces (its name, date, poster or details). A slide that shows none of the events (sponsors, rules, thanks) gets an empty list. Use the event names exactly as listed. Do not guess: list an event only when the slide itself shows it.`;
const SYSTEM = V3 + NL + SLIDE_PARA;

const schemaFor = (ev: string[]) => ({ type: 'OBJECT', properties: {
  options: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    event: { type: 'STRING', enum: [...ev, GENERAL] }, label: { type: 'STRING' }, kind: { type: 'STRING', enum: [...KINDS] }, audience: { type: 'STRING', enum: [...AUDIENCES] },
    conditions: { type: 'STRING' }, price: { type: 'STRING' }, opensOn: { type: 'STRING' }, closesOn: { type: 'STRING' } }, required: ['event', 'label', 'kind', 'audience'] } },
  slides: { type: 'ARRAY', items: { type: 'OBJECT', properties: { slide: { type: 'INTEGER' }, events: { type: 'ARRAY', items: { type: 'STRING', enum: ev } } }, required: ['slide', 'events'] } },
}, required: ['options', 'slides'] });

// ---- data: 7 posts (T7 and T8 came back not_found from the scrape and are dropped)
const PIDS: Record<string, string> = { T1: 'DeeME3DAcRk', T2: 'DfWjrm1IAc0', T3: 'Dd8pCo4FL39', T4: 'DfPdYDLRMUQ', T5: 'DeeAONmFE4r', T6: 'DftN9AjkeBX', T9: 'DfjbOyUE37h' };
const sample = new Map<string, any>(readJsonl('private/sample.jsonl').map((r) => [r.platform_post_id, r]));
const sniff = (b: Buffer) => (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : 'image/jpeg');

type Item = { id: string; pid: string; names: string[]; caption: string; images: { slide: number; mime: string; bytes: number; data: string }[] };
const items: Item[] = [];
for (const id of Object.keys(PIDS)) {
  const pid = PIDS[id];
  const row = sample.get(pid);
  if (!row) { console.error(`stop: no sample row for ${id}`); process.exit(2); }
  const names: string[] = typeof row.event_names === 'string' ? JSON.parse(row.event_names) : row.event_names;
  if (!names?.length || names.length !== Number(row.n_events)) { console.error(`stop: ${id} name count ${names?.length} != n_events ${row.n_events}`); process.exit(2); }
  const images: Item['images'] = [];
  for (let i = 0; i < MAX_IMAGES; i++) { const f = `private/img/${pid}-${i}.jpg`; if (!existsSync(f)) break; const b = readFileSync(f); images.push({ slide: i + 1, mime: sniff(b), bytes: b.length, data: b.toString('base64') }); }
  if (!images.length) { console.error(`stop: no images for ${id}`); process.exit(2); }
  items.push({ id, pid, names, caption: String(row.caption ?? ''), images });
}

const buildRequest = (it: Item) => {
  const head = `Events of this post:${NL}${it.names.map((n, i) => `${i + 1}. ${n}`).join(NL)}${NL}${NL}Post caption:${NL}"${it.caption}"`;
  const parts: any[] = [{ text: head }, ...it.images.flatMap((m) => [{ text: `Slide ${m.slide}` }, { inlineData: { mimeType: m.mime, data: m.data } }])];
  return { contents: parts, systemInstruction: SYSTEM, responseSchema: schemaFor(it.names), responseMimeType: 'application/json', maxOutputTokens: 4500, model: MODEL };
};
type Req = { item: Item; run: number; request: any };
const selected = items.filter((i) => !only || only.has(i.id));
const planned: Req[] = [];
for (let run = 1; run <= runs; run++) for (const item of selected) planned.push({ item, run, request: buildRequest(item) });

// ---- dry run: offline
if (dry) {
  mkdirSync('private/prompts', { recursive: true });
  writeFileSync('private/prompts/M5-merged-s2.system.txt', SYSTEM);
  writeFileSync('private/prompts/M5-merged-s2.schema.json', JSON.stringify(schemaFor(['<event name 1>', '<event name 2>']), null, 1));
  console.log(`DRY RUN (no Gemini call, no quota claimed, no key needed); model ${MODEL}`);
  console.log(`base v3 system fingerprint ${h(V3)} (expected ${BASE_FINGERPRINT}): ${h(V3) === BASE_FINGERPRINT ? 'OK' : 'MISMATCH'}; v3 text unchanged as prefix of M5: ${SYSTEM.startsWith(V3)}`);
  console.log(`M5 system ${SYSTEM.length} chars (v3 ${V3.length} + paragraph ${SLIDE_PARA.length + 1}); fingerprint ${h(SYSTEM)}+${h(JSON.stringify(schemaFor(['<event name 1>', '<event name 2>']), null, 1))}`);
  console.log(`requests planned: ${planned.length} (${selected.length} posts x ${runs} runs); maxOutputTokens 4500; out ${OUT}`);
  for (const it of selected) {
    const r = buildRequest(it);
    console.log(`  ${it.id}: events ${it.names.length}, images ${it.images.length} (${(it.images.reduce((a, m) => a + m.bytes, 0) / 1024).toFixed(0)} KB), caption chars ${it.caption.length}, parts ${r.contents.length}, schema chars ${JSON.stringify(r.responseSchema).length}`);
  }
  console.log(`quota counter today: ${readCounter().n} of ${BUDGET}`);
  console.log('wrote private/prompts/M5-merged-s2.system.txt, M5-merged-s2.schema.json');
  process.exit(0);
}

// ---- real run
const counter = readCounter();
console.log(`model ${MODEL}; posts ${selected.length}; runs ${runs}; planned ${planned.length}; max-requests ${maxRequests}; quota counter ${counter.n} of ${BUDGET}`);
if (BUDGET - counter.n < Math.min(planned.length, maxRequests)) { console.error(`stopping: only ${BUDGET - counter.n} requests left in today's budget`); process.exit(4); }
const mask = (s: string) => s.replace(/AIza[0-9A-Za-z_-]{20,}/g, '<key>').slice(0, 300);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const done = new Set<string>();
if (existsSync(OUT)) for (const j of readJsonl(OUT)) if (j.ok && j.model === MODEL) done.add(`${j.id}|${j.run}`);

let requests = 0, okCount = 0, failed = 0, stopReason: string | null = null;
outer:
for (const p of planned) {
  const it = p.item;
  if (done.has(`${it.id}|${p.run}`)) continue;
  for (let attempt = 1; ; attempt++) {
    if (requests >= maxRequests) { stopReason = `--max-requests ${maxRequests} reached`; break outer; }
    if (!claimCall().ok) { stopReason = `daily budget ${BUDGET} reached`; break outer; }
    requests++;
    const t0 = Date.now();
    try {
      const res = await callGeminiGenerateContent(key!, p.request as any);
      let parsed: any = null; try { parsed = JSON.parse(res.text as string); } catch { /* bad json */ }
      appendFileSync(OUT, JSON.stringify({ ok: true, id: it.id, run: p.run, attempt, ms: Date.now() - t0, usage: res.usage, finish: res.finishReason, parsedOk: !!parsed, events: it.names, images: it.images.length, options: parsed?.options ?? [], slides: parsed?.slides ?? [], model: MODEL }) + NL);
      okCount++;
      console.log(`${it.id} run ${p.run} ok ${res.finishReason} options ${parsed?.options?.length ?? '?'} slides ${parsed?.slides?.length ?? '?'} tokens in ${res.usage?.promptTokens ?? '?'} out ${res.usage?.outputTokens ?? '?'}`);
      break;
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      const daily = /per ?day|PerDay|daily|exceeded your current quota/i.test(msg);
      const transient = !daily && /503|UNAVAILABLE|high demand|overloaded|fetch failed|ECONNRESET|ETIMEDOUT|429|Rate|network/i.test(msg);
      const willRetry = transient && attempt < 5;
      appendFileSync(OUT, JSON.stringify({ ok: false, id: it.id, run: p.run, attempt, error: mask(msg), daily, transient, willRetry, ms: Date.now() - t0, model: MODEL }) + NL);
      console.log(`${it.id} run ${p.run} attempt ${attempt} failed${daily ? ' (DAILY QUOTA)' : ''}${willRetry ? ', will retry' : ''}`);
      if (daily) { stopReason = 'daily quota exhausted'; break outer; }
      if (!willRetry) { failed++; break; }
      await sleep(((Number(/retry in ([\d.]+)s/i.exec(msg)?.[1]) || 20 * attempt) + 2) * 1000);
    }
  }
  await sleep(spacing);
}
console.log(`model ${MODEL}; requests used ${requests}; ok ${okCount}; failed ${failed}${stopReason ? `; STOPPED: ${stopReason}` : ''}; counter now ${readCounter().n} of ${BUDGET}`);
if (stopReason) process.exit(3);
console.log('done');
