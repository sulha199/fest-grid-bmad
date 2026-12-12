// POC (2026-12-11, v4 of the second call = v3 plus per-event participationMode; NEW file, v3 untouched). Original v3 header follows.
// POC (2026-12-11, v3 of the second call; NEW file, v2 untouched): v2 plus the owner decisions: tier kind VARIANT, audience VENDOR/SPONSOR, unpriced variants, registrationAudience. Original header of v2 follows.
// POC (Story 11.8): final wording of the "second call", the text-only call that runs after the main extraction. NEW file; nothing existing is edited.
//   arm S: single-event post. ONE request returns { locations, options, coreEventName, activityType }
//          (location prompt of merge-call.ts + tier prompt variant C of tier-call.ts with the price-text sentence of tier-input.ts + core-name.ts SYSTEM)
//   arm X: multi-event post. ONE request returns { locations, events: [{ event, coreEventName, activityType }] } (no options part: prices stay in tier-call-event.ts)
//   arm C: the core-name-only set (private/core-name-set.jsonl): the arm S request with no location and no price, output in the field names core-name-analyze.mjs reads
//   npx tsx merge-call-v2.ts --arm S|X|C [--runs 1] [--limit N] [--only id,id] [--set <jsonl for arm C>] [--spacing 4200] [--out private/merge-v2-runs.jsonl] --max-requests N
//   npx tsx merge-call-v2.ts --arm S --dry-run     builds every request offline: no Gemini call, no quota, no API key needed. It also writes
//                                                  private/prompts/M2-S.* and M2-X.* (gitignored).
// Output (gitignored): one line per request ATTEMPT (a failed attempt and its retry are two lines). Resumable by (arm|id|run) among ok lines of the same model.
// Every attempt, a retry included, claims one claimCall() and counts toward --max-requests. A daily-quota 429, the budget or --max-requests ends the run with exit code 3.
// Console output: counts, sizes and short generic ids only (never captions, names, phone numbers or keys).
import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { callGeminiGenerateContent, GeminiRateLimitedError, GeminiInvalidKeyError, GeminiUnknownError } from '../../../apps/backend/src/lib/ai-gateway/gemini-client.ts';
import { loadBackendEnv } from '../../../apps/backend/src/env.ts';
import { claimCall, readCounter, BUDGET, ptDay } from './quota-budget.mjs';
const AUDIENCES = ['PUBLIC', 'STUDENT', 'CHILD', 'MEMBER', 'LOCAL_RESIDENT', 'GROUP', 'VENDOR', 'SPONSOR', 'OTHER'];
const KINDS = ['VARIANT', 'TIME_WINDOW', 'OTHER'];
const REG_AUDIENCES = ['PUBLIC', 'VENDOR', 'SPONSOR', 'MIXED'];
const PARTICIPATION = ['compete', 'move', 'enjoy', 'learn', 'spend', 'other'];

const flags = new Set(['dry-run']);
const args: Record<string, string> = {};
for (let i = 2; i < process.argv.length; i++) {
  const x = process.argv[i];
  if (!x.startsWith('--')) continue;
  if (flags.has(x.slice(2))) args[x.slice(2)] = 'true'; else args[x.slice(2)] = process.argv[++i];
}
const arm = String(args.arm ?? '').toUpperCase();
if (!['S', 'X', 'C'].includes(arm)) { console.error('--arm S|X|C is required'); process.exit(2); }
const runs = Number(args.runs ?? 1), spacing = Number(args.spacing ?? 4200), limit = Number(args.limit ?? 0);
const dry = args['dry-run'] === 'true';
const maxRequests = Number(args['max-requests'] ?? NaN);
if (!dry && !(maxRequests > 0)) { console.error('--max-requests N (a hard stop, retries included) is required'); process.exit(2); }
const OUT = args.out ?? (arm === 'C' ? 'private/merge-v4-corename-runs.jsonl' : 'private/merge-v4-runs.jsonl');
const only = args.only ? new Set(args.only.split(',').map((s) => s.trim()).filter(Boolean)) : null;
const NL = String.fromCharCode(10);

const env = loadBackendEnv();
const key = env.systemGeminiApiKey;
if (!key && !dry) { console.error('no SYSTEM_GEMINI_API_KEY in .env'); process.exit(2); }
const MODEL = env.geminiModel; // written explicitly on every request and every output line, as ab-rc.ts does

// ---- the production location prompt, copied verbatim from merge-call.ts (home country: ID)
const LOC_SYSTEM = 'For each item, give locationKeywords: 1 to 5 short place names that let someone find the location on a map, ordered from the MOST specific to the most general: ' +
  'first the place as named (venue, building, market, village), then its district, then its city or regency, then optionally the province. ' +
  'Use the location text first; when it does not state the wider area, you may take it from the event name, the hashtags or eventArea, but never invent a place those do not support. ' +
  'Each keyword is ONE place name, never a sentence, never a summary of several places (no "various locations", "berbagai lokasi"). ' +
  'Also give countryCode: the ISO 3166-1 alpha-2 code of the country the place is in. Most places are in the country with code "ID", but give the real country for a place elsewhere, and null when you cannot tell. ' +
  'Return every id.';
const LOC_ITEM = { type: 'OBJECT', properties: { id: { type: 'STRING' }, locationKeywords: { type: 'ARRAY', items: { type: 'STRING' } }, countryCode: { type: 'STRING', nullable: true } }, required: ['id', 'locationKeywords'] };

// ---- tier prompt, single-event shape: SYSTEM of tier-call.ts copied verbatim, then the same replacements that make its variant C
const TIER_BASE = `You read ONE social media post about an event and list every priced option a person can choose to attend or take part, exactly as the post states it.
Return one entry per distinct option; return an empty list when the post states no price. A single price with no named option is still ONE entry (a later step decides what to do with it). Never compute, convert, round or invent a price, and never split one price into several options.
For each entry:
- label: the option's name as written ("UMUM 5K", "Early bird", "VIP", "Mahasiswa"), at most 5 words; "Tiket" when the post names none.
- kind: CATEGORY when options differ by what you take part in (distance, class, seat class, package size); TIME_WINDOW when they differ by when you buy (early bird, presale, batch 1, regular, on the day); OTHER otherwise.
- audience: who may take this option. PUBLIC when the post puts no restriction on who can take it (this is the default); STUDENT (pelajar, mahasiswa, a named school or campus); CHILD (an age group under 18, "anak", "kids", a school grade); MEMBER (members, holders of a card, followers, a community); LOCAL_RESIDENT (a city, region or ID card of a place); GROUP (a team, group, pair or family price); OTHER when the post states a restriction that is none of these. Use OTHER, not PUBLIC, when you are unsure whether a restriction applies.
- conditions: a short copy of the condition stated for this option ("khusus pelajar", "KTP DIY", "minimal 10 orang", "wajib order di venue", "10 pendaftar pertama"), at most 80 characters; leave absent when none.
- price: the price exactly as written ("Rp 200.000", "IDR 35K / group", "Gratis"); absent when the post gives no price for this option.
- opensOn and closesOn: YYYY-MM-DD, only when the post states the sales period of this option.
- evidence: the exact source text (at most 120 characters) this entry is based on.
A discount or promotion is not an option: only a price someone actually pays. A fee for taking part (registration, entry, ticket, per team) is an option. Never write a phone number, email address or personal name into any field.`;
const TIER_C = TIER_BASE
  .replace(/- price: .*\n/, '- price: only the amount as written, with its currency or unit ("Rp 200.000", "IDR 35K", "Gratis"), at most 20 characters and nothing after the amount (no words, no per-unit text: put "per team" in conditions); absent when the post gives no price for this option.\n')
  .replace(/- evidence: .*\n/, '');
if (TIER_C.includes('evidence') || !TIER_C.includes('at most 20 characters')) throw new Error('tier variant C derivation failed');
// the price-text sentence: the "strings" source sentence of tier-input.ts, copied verbatim, added right after the first sentence
const STRINGS_SENTENCE = 'You are given the post caption and, for some events, the price text that an earlier step read from the whole post, including its images. The price text counts as stated by the post. Split it into its options.';
const FIRST = 'exactly as the post states it.';
const FIRST_END = TIER_C.indexOf(FIRST) + FIRST.length;
if (FIRST_END < FIRST.length) throw new Error('first sentence of the tier prompt not found');
const TIER_S0 = TIER_C.slice(0, FIRST_END) + ' ' + STRINGS_SENTENCE + TIER_C.slice(FIRST_END);
const sub = (t: string, a: string, b: string) => { if (!t.includes(a)) throw new Error('v3 tier text: not found: ' + a.slice(0, 60)); return t.replace(a, b); };
let TIER_S = TIER_S0;
TIER_S = sub(TIER_S, 'list every priced option a person can choose to attend or take part, exactly as the post states it.', 'list every option a person can choose to attend or take part (or, for a call to vendors or sponsors, to join as a tenant or a sponsor), exactly as the post states it.');
TIER_S = sub(TIER_S, 'return an empty list when the post states no price.', 'return an empty list when the post states no price and names fewer than two options. Two or more named variants of one activity (distances, packages, booth or stand sizes, time windows) are options even when the post states no price for them; a list of different activities or programme items is not.');
TIER_S = sub(TIER_S, 'CATEGORY when options differ by what you take part in (distance, class, seat class, package size)', 'VARIANT when options differ by what you take part in (distance, class, seat class, package size, booth or stand size)');
TIER_S = sub(TIER_S, 'GROUP (a team, group, pair or family price); OTHER when', 'GROUP (a team, group, pair or family price); VENDOR (a fee or slot for tenants, vendors, exhibitors or booth holders); SPONSOR (a sponsorship package or partner slot); OTHER when');
TIER_S = sub(TIER_S, 'A fee for taking part (registration, entry, ticket, per team) is an option.', 'A fee for taking part (registration, entry, ticket, per team) is an option, and so is a booth, tenant or sponsorship fee.');
const REG_S = 'Return registrationAudience: whom the post asks to sign up, apply or take part, judged from its call to action and not from the event itself. PUBLIC when it invites visitors or participants to attend or register, or has no sign-up call (this is the default; a post that only mentions vendors or sponsors in passing, or promotes a vendor\'s own product, is PUBLIC). VENDOR when it asks tenants, vendors, exhibitors, sellers, UMKM or brands to apply for a booth or stand. SPONSOR when it asks sponsors or partners to join. MIXED when it addresses visitors or participants and also asks vendors or sponsors, or asks both vendors and sponsors.';
const PM_S = 'Return participationMode: what the people who come to or take part in this event DO, judged from the event itself and not from the post\'s tone. compete: they compete to win or to be ranked or judged (contests, tournaments, battles, auditions, championships, an elite race with prize money). move: they take part by moving or making something together for the experience and not to win (fun runs, rides, walks, exercise sessions, a run or ride with distance categories, timing or finisher medals). enjoy: they watch or enjoy it (concerts, shows, exhibitions, screenings, festivals, a fair with many things). learn: they receive knowledge or a skill (talks, seminars, workshops, classes). spend: they buy or redeem offers (promotions, bazaars, markets, sales, discounts, openings with deals). other: none of these, or you cannot tell. Use compete only when winning or ranking is the point; a fun run or ride that has prizes or a timer is still move.';
const PM_X = PM_S.replace('Return participationMode:', 'For each event of the list also return participationMode:');
const REG_X = REG_S.replace('Return registrationAudience:', 'For each event of the list also return registrationAudience:');
const OPTION_C = { type: 'OBJECT', properties: { label: { type: 'STRING' }, kind: { type: 'STRING', enum: [...KINDS] }, audience: { type: 'STRING', enum: [...AUDIENCES] }, conditions: { type: 'STRING' }, price: { type: 'STRING' }, opensOn: { type: 'STRING' }, closesOn: { type: 'STRING' } }, required: ['label', 'kind', 'audience'] };

// ---- core name prompt: SYSTEM of core-name.ts copied verbatim, then adapted
const CORE_BASE = `You are given the name of one event as extracted from a social media post, and the post's caption (it may be empty).
Return core_event_name: the name of the main event that stands on its own, without any activity, phase or side-programme words. Remove such parts as race pack collection, RPC, registration, ticket sale, early bird, technical meeting, BIB transfer, awarding, winner announcement, "Day 2", and a side activity held inside a bigger event ("Zumba ... at <event>", "<event> - Music Performance"). Keep what is part of the official name of the main event: the series or brand name, a number or edition, the year, and a distance class only when it is a different event. Copy the words as written; do not translate, expand or invent. When the name is already the main event, return it unchanged.
Also return activity_type: NONE when the name is the main event itself, otherwise RACE_PACK_COLLECTION, REGISTRATION, TECHNICAL_MEETING, AWARDING, ANNOUNCEMENT, SIDE_ACTIVITY or OTHER.
Never write a phone number, email address or personal name into any field.`;
const ACTIVITY_TYPES = ['NONE', 'RACE_PACK_COLLECTION', 'REGISTRATION', 'TECHNICAL_MEETING', 'AWARDING', 'ANNOUNCEMENT', 'SIDE_ACTIVITY', 'OTHER']; // enum of core-name.ts SCHEMA
// arm S: "one event as extracted" -> "the name of the event"; the two field names are the camelCase names of this call's schema
const rename = (s: string) => s.replace(/core_event_name/g, 'coreEventName').replace(/activity_type/g, 'activityType');
const CORE_S = rename(CORE_BASE.replace('the name of one event as extracted from a social media post', 'the name of the event'));
// arm X: the same text for a list of events: one entry per event of the list
const CORE_X = rename(CORE_BASE
  .replace('the name of one event as extracted from a social media post', 'the names of the events of this post, as extracted from it')
  .replace('Return core_event_name:', 'Return one entry for each event of the list, with event (the event name copied exactly from the list of events) and coreEventName:'));
if (!CORE_S.includes('the name of the event,') || !CORE_X.includes('Return one entry for each event')) throw new Error('core name adaptation failed');

const S_SYSTEM = `You read ONE social media post that announces ONE event, and return ONE JSON object with five independent parts.${NL}${NL}PART "locations" - the items listed under "Location items":${NL}${LOC_SYSTEM}${NL}${NL}PART "options" - the options of the post:${NL}${TIER_S}${NL}${NL}PART "event naming" - coreEventName and activityType:${NL}${CORE_S}${NL}${NL}PART "registration audience" - registrationAudience:${NL}${REG_S}${NL}${NL}PART "participation mode" - participationMode:${NL}${PM_S}${NL}${NL}The five parts do not depend on each other: return an empty list for a part that has nothing, and for activityType return NONE when the name is the main event itself.`;
const X_SYSTEM = `You read ONE social media post that announces several events, and return ONE JSON object with two independent parts.${NL}${NL}PART "locations" - the items listed under "Location items":${NL}${LOC_SYSTEM}${NL}${NL}PART "events" - the naming of each event of the post, listed under "Events of this post":${NL}${CORE_X}${NL}${REG_X}${NL}${PM_X}${NL}${NL}The two parts do not depend on each other: return an empty list for a part that has nothing. Return one entry in events for every event of the list, and for activityType return NONE when the name is the main event itself.`;
const S_SCHEMA = { type: 'OBJECT', properties: { locations: { type: 'ARRAY', items: LOC_ITEM }, options: { type: 'ARRAY', items: OPTION_C }, coreEventName: { type: 'STRING' }, activityType: { type: 'STRING', enum: ACTIVITY_TYPES }, registrationAudience: { type: 'STRING', enum: REG_AUDIENCES }, participationMode: { type: 'STRING', enum: PARTICIPATION } }, required: ['locations', 'options', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode'] };
const xSchema = (names: string[]) => ({ type: 'OBJECT', properties: { locations: { type: 'ARRAY', items: LOC_ITEM }, events: { type: 'ARRAY', items: { type: 'OBJECT', properties: { event: { type: 'STRING', enum: [...new Set(names)] }, coreEventName: { type: 'STRING' }, activityType: { type: 'STRING', enum: ACTIVITY_TYPES }, registrationAudience: { type: 'STRING', enum: REG_AUDIENCES }, participationMode: { type: 'STRING', enum: PARTICIPATION } }, required: ['event', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode'] } } }, required: ['locations', 'events'] });

// ---- inputs
const readJsonl = (f: string): any[] => readFileSync(f, 'utf8').trim().split(NL).filter(Boolean).map((l) => JSON.parse(l));
const hashtagsOf = (t: string) => [...new Set((t.match(/#[\p{L}\p{N}_]+/gu) ?? []))].slice(0, 12);
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const asArray = (v: any): any[] => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } } return Array.isArray(v) ? v : []; };
const namesOf = (r: any): string[] => asArray(r.event_names).map(String);
const pricesOf = (r: any): string[] => asArray(r.ticket_prices).map((p) => String(p ?? '').trim()).filter(Boolean);

type Item = { id: string; caption: string; names: string[]; prices: string[]; locLines: string[]; n?: number };
type Req = { item: Item; run: number; request: any };
const locLinesFor = (r: any, locRows: any[]): string[] | null => { // exactly as merge-call.ts builds them
  const evs = locRows.filter((l) => l.post_id === r.post_id);
  if (!evs.length) return null;
  const entries = new Map<string, { text: string; event: string; area: string }>();
  for (const e of evs) {
    const sch = [...new Set<string>((e.schedules ?? []).map((s: any) => String(s.location ?? '').trim()).filter(Boolean))];
    for (const t of sch.length ? sch : [String(e.location ?? '').trim()].filter(Boolean)) { const k = norm(t); if (!entries.has(k)) entries.set(k, { text: t, event: e.event, area: String(e.location ?? '').trim() }); }
  }
  const sent = [...entries.values()].slice(0, 80);
  const tags = hashtagsOf(r.caption ?? '');
  return sent.map((e, i) => JSON.stringify({ id: `s${i}`, location: e.text, event: e.event, eventArea: e.area, hashtags: tags }));
};

let items: Item[] = [];
if (arm === 'C') {
  items = readJsonl(args.set ?? 'private/core-name-set.jsonl').map((r, i) => ({ id: String(i + 1), n: i + 1, caption: String(r.caption ?? '').slice(0, 3000), names: [String(r.name)], prices: [], locLines: [] }));
} else {
  const sample = readJsonl(args.sample ?? 'private/v3-sample.jsonl');
  const locRows = readJsonl(args.locs ?? 'private/v3-locations.jsonl');
  const inC = args.inc === 'true' ? new Set(readJsonl('private/tier-call-runs-C.jsonl').filter((j) => j.ok).map((j) => j.id)) : null;
  for (const r of sample) {
    const names = namesOf(r);
    if (arm === 'S' ? names.length !== 1 || (inC && !inC.has(r.sampleId)) : names.length < 2) continue;
    const locLines = locLinesFor(r, locRows);
    if (!locLines) continue;
    items.push({ id: r.sampleId, caption: r.caption ?? '', names, prices: pricesOf(r), locLines });
  }
}
if (only) items = items.filter((x) => only.has(x.id));
if (limit) items = items.slice(0, limit);

const buildRequest = (it: Item): any => {
  const locMax = Math.min(8192, 2048 + 200 * it.locLines.length);
  const locBlock = `Location items (one JSON per line):${NL}${it.locLines.join(NL) || '(none)'}`;
  if (arm === 'X') {
    const body = `Post caption:${NL}"${it.caption}"${NL}${NL}Events of this post:${NL}${it.names.map((n, i) => `${i + 1}. ${n}`).join(NL)}${NL}${NL}${locBlock}`;
    return { contents: body, systemInstruction: X_SYSTEM, responseSchema: xSchema(it.names), responseMimeType: 'application/json', maxOutputTokens: locMax + 600, model: MODEL };
  }
  const price = it.prices.length ? `Price text stored for this event: ${it.prices.join('; ')}${NL}${NL}` : '';
  const body = `Post caption:${NL}"${it.caption}"${NL}${NL}Event name:${NL}${it.names[0]}${NL}${NL}${price}${locBlock}`;
  return { contents: body, systemInstruction: S_SYSTEM, responseSchema: S_SCHEMA, responseMimeType: 'application/json', maxOutputTokens: arm === 'C' ? 1024 : locMax + 1500, model: MODEL };
};

const planned: Req[] = [];
for (let run = 1; run <= runs; run++) for (const item of items) planned.push({ item, run, request: buildRequest(item) });

// ---- dry run: sizes only
if (dry) {
  mkdirSync('private/prompts', { recursive: true });
  writeFileSync('private/prompts/M4-S.system.txt', S_SYSTEM); writeFileSync('private/prompts/M4-S.schema.json', JSON.stringify(S_SCHEMA, null, 1));
  writeFileSync('private/prompts/M4-X.system.txt', X_SYSTEM); writeFileSync('private/prompts/M4-X.schema.json', JSON.stringify(xSchema(['<event name 1>', '<event name 2>']), null, 1));
  const first = planned[0]?.request;
  const chars = planned.map((p) => String(p.request.contents).length);
  console.log(`DRY RUN (no Gemini call, no quota claimed, no key needed); model ${MODEL}`);
  console.log(`arm ${arm}: posts/events selected ${items.length}; runs ${runs}; requests ${planned.length}; out ${OUT}`);
  if (first) {
    console.log(`first request: system ${String(first.systemInstruction).length} chars, schema ${JSON.stringify(first.responseSchema).length} chars, user content ${String(first.contents).length} chars, maxOutputTokens ${first.maxOutputTokens}`);
    console.log(`user content chars over all requests: min ${Math.min(...chars)}, avg ${Math.round(chars.reduce((a, b) => a + b, 0) / chars.length)}, max ${Math.max(...chars)}; with a location item ${items.filter((i) => i.locLines.length).length}; with a stored price text ${items.filter((i) => i.prices.length).length}`);
    console.log(`maxOutputTokens over all requests: min ${Math.min(...planned.map((p) => p.request.maxOutputTokens))}, max ${Math.max(...planned.map((p) => p.request.maxOutputTokens))}`);
  }
  console.log('wrote private/prompts/M4-S.system.txt, M2-S.schema.json, M2-X.system.txt, M2-X.schema.json');
  process.exit(0);
}

// ---- quota pre-flight
const counter = readCounter();
console.log(`model ${MODEL}; arm ${arm}; items ${items.length}; runs ${runs}; planned requests ${planned.length}; max-requests ${maxRequests}`);
console.log(`quota counter: Pacific day ${counter.day} (today ${ptDay()}), used ${counter.n} of ${BUDGET}, remaining ${BUDGET - counter.n}`);
if (BUDGET - counter.n < Math.min(planned.length, maxRequests)) { console.error(`stopping: only ${BUDGET - counter.n} requests left in today's budget, need up to ${Math.min(planned.length, maxRequests)}`); process.exit(4); }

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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const done = new Set<string>();
if (existsSync(OUT)) for (const j of readJsonl(OUT)) if (j.ok && j.model === MODEL) done.add(`${j.arm}|${j.id}|${j.run}`);

let requests = 0, okCount = 0, failed = 0, stopReason: string | null = null;
outer:
for (const p of planned) {
  const it = p.item;
  if (done.has(`${arm}|${it.id}|${p.run}`)) continue;
  for (let attempt = 1; ; attempt++) {
    if (requests >= maxRequests) { stopReason = `--max-requests ${maxRequests} reached`; break outer; }
    if (!claimCall().ok) { stopReason = `daily budget ${BUDGET} reached`; break outer; }
    requests++;
    const t0 = Date.now();
    try {
      const res = await callGeminiGenerateContent(key!, p.request as any);
      let parsed: any = null; try { parsed = JSON.parse(res.text as string); } catch { /* bad json */ }
      const line: any = { ok: true, arm, id: it.id, run: p.run, attempt, ms: Date.now() - t0, usage: res.usage, finish: res.finishReason, parsedOk: !!parsed, maxOutputTokens: p.request.maxOutputTokens, locStrings: it.locLines.length, events: it.names.length, result: parsed, model: MODEL };
      if (arm === 'C') Object.assign(line, { n: it.n, core: parsed?.coreEventName ?? null, activity: parsed?.activityType ?? null }); // the field names core-name-analyze.mjs reads
      appendFileSync(OUT, JSON.stringify(line) + NL);
      okCount++;
      console.log(`${arm} run ${p.run} ${it.id} ok ${res.finishReason} out ${res.usage?.outputTokens ?? '?'}/${p.request.maxOutputTokens}`);
      break;
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      const status = httpStatus(err);
      const daily = status === 429 && /per ?day|PerDay|daily/i.test(msg);
      const transient = !daily && (status === 429 || status === 503 || /503|UNAVAILABLE|high demand|overloaded|fetch failed|ECONNRESET|ETIMEDOUT|network/i.test(msg));
      const willRetry = transient && attempt < 5;
      appendFileSync(OUT, JSON.stringify({ ok: false, arm, id: it.id, run: p.run, attempt, http: status, error: mask(msg), daily, transient, willRetry, ms: Date.now() - t0, model: MODEL }) + NL);
      console.log(`${arm} ${it.id} attempt ${attempt} failed (http ${status ?? '?'}${daily ? ', DAILY QUOTA' : ''}${willRetry ? ', will retry' : ''})`);
      if (daily) { stopReason = 'daily quota exhausted (429)'; break outer; }
      if (!willRetry) { failed++; break; }
      await sleep(((Number(/retry in ([\d.]+)s/i.exec(msg)?.[1]) || 20 * attempt) + 2) * 1000);
    }
  }
  await sleep(spacing);
}
console.log(`model ${MODEL}; arm ${arm}; requests used ${requests}; ok ${okCount}; failed ${failed}${stopReason ? `; STOPPED: ${stopReason}` : ''}; counter now ${readCounter().n} of ${BUDGET}`);
if (stopReason) process.exit(3);
console.log('done');
