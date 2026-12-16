// POC (2026-12-13, merge POC STAGE 3; NEW file, sibling of merge-slide-tier.ts and merge-slide-tier-s2.ts, nothing existing edited):
//   arm M2 = arm M (tier v3 text + slide paragraph, schema options + slides) with ONE extra sentence inserted directly AFTER the v3 text and BEFORE the slide paragraph,
//   so a price list for products or services (menu, salon list, promo bundle, food package) is not read as an option. 13 posts: C3, C4, K1-K4 (stage 1 inputs) and T1-T6, T9 (stage 2 inputs).
//   npx tsx merge-slide-tier-s3.ts --dry-run                                   offline: builds all requests, writes private/prompts/M6-merged-w2.*, no model call, no key needed
//   npx tsx merge-slide-tier-s3.ts --runs 3 --max-requests 60 [--only T6] [--wording w2|w3|m] [--spacing 4200] [--out private/merge-slide-tier-s3-runs.jsonl]
//   --wording m rebuilds arm M exactly (no sentence): used only to check that M2 = M + the sentence.
// Output (gitignored): one line per request ATTEMPT; resumable by (id|run) among ok lines. Every attempt claims claimCall() and counts toward --max-requests.
// Console output: counts and generic ids only, never captions, names, urls or keys.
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
const runs = Number(args.runs ?? 3), spacing = Number(args.spacing ?? 4200);
const maxRequests = Number(args['max-requests'] ?? NaN);
if (!dry && !(maxRequests > 0)) { console.error('--max-requests N (a hard stop, retries included) is required'); process.exit(2); }
const WORDING = args.wording ?? 'w2';
if (!['w2', 'w3', 'm'].includes(WORDING)) { console.error('--wording must be w2, w3 or m'); process.exit(2); }
const OUT = args.out ?? (WORDING === 'w3' ? 'private/merge-slide-tier-s3b-runs.jsonl' : 'private/merge-slide-tier-s3-runs.jsonl');
const PROMPT_TAG = WORDING === 'w3' ? 'M7-merged-w3' : 'M6-merged-w2';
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
const W2_SENTENCE = `A price list for products or services shown on a slide or poster (a menu, a salon or shop price list, a promo bundle, a food package) is not an option, even when every line has a price; only what a person pays to attend, take part, enter or join (entry, ticket, registration, class or workshop seat, booth or sponsorship slot) is.`;
// stage 3b (w3): the owner-approved replacement sentence, same position, not to be reworded
const W3_SENTENCE = `A price list for products or services shown on a slide or poster (a menu, a salon or shop price list, a promo bundle, a food package) is not an option, even when every line has a price. This does not remove free entry or named variants without a price: entry, tickets, registration, class or workshop seats, booth or sponsorship slots, and variants such as distances or package sizes of what a person attends or takes part in stay options, with or without a price.`;
const SENTENCE = WORDING === 'w3' ? W3_SENTENCE : W2_SENTENCE;
const SYSTEM_M = V3 + NL + SLIDE_PARA;
const SYSTEM = WORDING === 'm' ? SYSTEM_M : V3 + NL + SENTENCE + NL + SLIDE_PARA;

const schemaFor = (ev: string[]) => ({ type: 'OBJECT', properties: {
  options: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
    event: { type: 'STRING', enum: [...ev, GENERAL] }, label: { type: 'STRING' }, kind: { type: 'STRING', enum: [...KINDS] }, audience: { type: 'STRING', enum: [...AUDIENCES] },
    conditions: { type: 'STRING' }, price: { type: 'STRING' }, opensOn: { type: 'STRING' }, closesOn: { type: 'STRING' } }, required: ['event', 'label', 'kind', 'audience'] } },
  slides: { type: 'ARRAY', items: { type: 'OBJECT', properties: { slide: { type: 'INTEGER' }, events: { type: 'ARRAY', items: { type: 'STRING', enum: ev } } }, required: ['slide', 'events'] } },
}, required: ['options', 'slides'] });

// ---- data: 13 posts (C and K inputs as stage 1; T inputs as stage 2)
const PIDS: Record<string, string> = { T6: 'DftN9AjkeBX', T9: 'DfjbOyUE37h', T1: 'DeeME3DAcRk', T2: 'DfWjrm1IAc0', T3: 'Dd8pCo4FL39', T4: 'DfPdYDLRMUQ', T5: 'DeeAONmFE4r', K1: 'Df1Fz2AoBZb', K2: 'Df4iDb9nyWl', K3: 'Dfzv2zKGmJI', K4: 'Df6zNtvEv0b', C3: 'Df7DJodEoR6', C4: 'Df6RcryoKou' };
const live = new Map<string, any>(readJsonl('private/live-posts.jsonl').map((r) => [r.pid, r]));
const cNames: Record<string, string[]> = JSON.parse(readFileSync('private/slide-map-names-prod.json', 'utf8'));
const kRows = new Map<string, any>(readJsonl('private/long-carousel-runs.jsonl').map((r) => [r.pid, r]));
const sample = new Map<string, any>(readJsonl('private/sample.jsonl').map((r) => [r.platform_post_id, r]));
const sniff = (b: Buffer) => (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : 'image/jpeg');

type Item = { id: string; pid: string; names: string[]; caption: string; images: { slide: number; mime: string; bytes: number; data: string }[] };
const items: Item[] = [];
for (const id of Object.keys(PIDS)) {
  const pid = PIDS[id];
  let names: string[], caption: string;
  if (id[0] === 'T') {
    const row = sample.get(pid);
    if (!row) { console.error(`stop: no sample row for ${id}`); process.exit(2); }
    names = typeof row.event_names === 'string' ? JSON.parse(row.event_names) : row.event_names;
    if (!names?.length || names.length !== Number(row.n_events)) { console.error(`stop: ${id} name count ${names?.length} != n_events ${row.n_events}`); process.exit(2); }
    caption = String(row.caption ?? '');
  } else {
    names = id[0] === 'C' ? (cNames[pid] ?? []) : (kRows.get(pid)?.prices ?? []).map((p: any) => String(p.name));
    if (!names.length) { console.error(`stop: no event names for ${id}`); process.exit(2); }
    if (!live.has(pid)) { console.error(`stop: no live post row for ${id}`); process.exit(2); }
    caption = String(live.get(pid).content ?? '');
  }
  const images: Item['images'] = [];
  for (let i = 0; i < MAX_IMAGES; i++) { const f = `private/img/${pid}-${i}.jpg`; if (!existsSync(f)) break; const b = readFileSync(f); images.push({ slide: i + 1, mime: sniff(b), bytes: b.length, data: b.toString('base64') }); }
  if (!images.length) { console.error(`stop: no images for ${id}`); process.exit(2); }
  items.push({ id, pid, names, caption, images });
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
  const schemaProbe = JSON.stringify(schemaFor(['<event name 1>', '<event name 2>']), null, 1);
  writeFileSync(`private/prompts/${PROMPT_TAG}.system.txt`, SYSTEM);
  writeFileSync(`private/prompts/${PROMPT_TAG}.schema.json`, schemaProbe);
  console.log(`DRY RUN (no Gemini call, no quota claimed, no key needed); model ${MODEL}; wording ${WORDING}; flag parser: dry-run read as boolean ${dry}`);
  console.log(`base v3 system fingerprint ${h(V3)} (expected ${BASE_FINGERPRINT}): ${h(V3) === BASE_FINGERPRINT ? 'OK' : 'MISMATCH'}; v3 text unchanged as prefix: ${SYSTEM.startsWith(V3)}`);
  const m5 = existsSync('private/prompts/M5-merged.system.txt') ? readFileSync('private/prompts/M5-merged.system.txt', 'utf8') : null;
  const withoutSentence = SYSTEM.replace(SENTENCE + NL, '');
  console.log(`arm M text (stage 1 file M5-merged.system.txt) fingerprint ${m5 ? h(m5) : 'n/a'}; rebuilt arm M ${h(SYSTEM_M)}; text minus the sentence equals arm M: ${withoutSentence === SYSTEM_M} and equals the M5 file: ${m5 === withoutSentence}; sentence occurs ${SYSTEM.split(SENTENCE).length - 1} time(s); order v3 < sentence < slide paragraph: ${SYSTEM.indexOf(V3) === 0 && SYSTEM.indexOf(SENTENCE) === V3.length + 1 && SYSTEM.indexOf(SLIDE_PARA) === V3.length + 1 + SENTENCE.length + 1}`);
  console.log(`M2 system ${SYSTEM.length} chars (v3 ${V3.length} + sentence ${SENTENCE.length + 1} + paragraph ${SLIDE_PARA.length + 1}); fingerprint system ${h(SYSTEM)} + schema ${h(schemaProbe)}`);
  console.log(`requests planned: ${planned.length} (${selected.length} posts x ${runs} runs); maxOutputTokens 4500; out ${OUT}`);
  for (const it of selected) {
    const r = buildRequest(it);
    console.log(`  ${it.id}: events ${it.names.length}, images ${it.images.length} (${(it.images.reduce((a, m) => a + m.bytes, 0) / 1024).toFixed(0)} KB), caption chars ${it.caption.length}, parts ${r.contents.length}, schema chars ${JSON.stringify(r.responseSchema).length}, system matches ${r.systemInstruction === SYSTEM}`);
  }
  console.log(`quota counter today: ${readCounter().n} of ${BUDGET}`);
  console.log(`wrote private/prompts/${PROMPT_TAG}.system.txt, ${PROMPT_TAG}.schema.json`);
  process.exit(0);
}

// ---- real run
const counter = readCounter();
console.log(`model ${MODEL}; wording ${WORDING}; posts ${selected.length}; runs ${runs}; planned ${planned.length}; max-requests ${maxRequests}; quota counter ${counter.n} of ${BUDGET}`);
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
      appendFileSync(OUT, JSON.stringify({ ok: true, id: it.id, run: p.run, attempt, ms: Date.now() - t0, usage: res.usage, finish: res.finishReason, parsedOk: !!parsed, wording: WORDING, events: it.names, images: it.images.length, options: parsed?.options ?? [], slides: parsed?.slides ?? [], model: MODEL }) + NL);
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
