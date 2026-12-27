import type { GeminiEventPayload } from '@festgrid/domain';
import {
  TIER_CALL_GENERAL_EVENT,
  applyParticipationModeToTypes,
  applyPublicServiceToTypes,
  decideEventTiers,
  normalizeCountryCode,
  normalizeLocationKeywords,
  normalizeLocationText,
  normalizePublicService,
  readEventNaming,
  type TierCallOption,
} from '@festgrid/domain';
import type { GeminiCallRequest, GeminiCallResult } from '../ai-gateway/gemini-client.js';
import {
  POST_CALL_S_SYSTEM,
  POST_CALL_TIER_SYSTEM,
  POST_CALL_X_SYSTEM,
  buildPostCallSchemaS,
  buildPostCallSchemaTier,
  buildPostCallSchemaX,
  postCallMaxOutputTokens,
} from './post-extraction-prompts.js';

/*
 * Story 11.4 (AD-60, AD-32, AD-52) -- the post-extraction call: the best-effort text-only requests that run after the main extraction.
 * Arm S (a post with one event) returns locations, options, coreEventName, activityType, registrationAudience, participationMode and (Story
 * 11.39) publicService; arm X (two or more events) returns locations plus the per-event naming, audience, mode and publicService; the per-event tier call (multi-event posts only, never on
 * the stepped path) returns the options of every event. It replaces `generate-location-keywords.ts`. The prompts are FROZEN
 * (post-extraction-prompts.ts, fingerprint ratchet) except through the replay gate: Story 11.39 added the publicService part
 * and its fingerprints are recorded only after the owner's gate passes; this file holds only the request shape, the validation of each part and the
 * application of the validated parts.
 *
 * Contract: it never throws; each part (locations, naming/audience/mode, tiers) is validated alone, so a failed, timed-out or unusable part
 * leaves the others and the extraction (AD-52); one log line per call with counts only (no caption, name or URL). Mutates the events.
 */

/** Owner 2026-12-14 (gate item 12): each request of the post-extraction call gets this long, the tier call included. */
export const POST_EXTRACTION_CALL_TIMEOUT_MS = 20_000;
/** More distinct location strings than this in one call are left without keywords (a roundup step already has a per-call event cap). */
export const MAX_LOCATION_STRINGS_PER_CALL = 80;

export type PostExtractionGeminiCall = (
  request: GeminiCallRequest & { provider: 'gemini'; subscriberUserIds: string[] }
) => Promise<Pick<GeminiCallResult, 'text'>>;

export interface PostExtractionContext {
  /** The gateway call, injected so each caller keeps its own seam (and its own key policy): AD-32. */
  callGemini: PostExtractionGeminiCall;
  subscriberUserIds: string[];
  /** The caption while the caller still has it. */
  sourceText?: string;
  /** The stepped path (AD-46) asks for no tier request and discards the `options` of an arm S answer (owner 2026-12-14, gate item 10). */
  stepped?: boolean;
  timeoutMs?: number;
  /** For the log line only. */
  postId?: string;
  /**
   * Story 11.15 (layer 2 re-read): the price strings STORED for each event (one list per event, same order as `events`). When given, they
   * replace the model's own schedule prices in the "Price text stored for this event" line of arm S, so the tier input is the stored price
   * string. Omitted (every production caller), the request is byte-identical to before.
   */
  storedPriceTexts?: ReadonlyArray<readonly string[]>;
}

export type PostExtractionPartOutcome = 'ok' | 'partial' | 'failed' | 'none' | 'off';

export interface PostExtractionResult {
  arm: 'S' | 'X' | null;
  /** Requests made (the main call is not counted). */
  requests: number;
  locations: PostExtractionPartOutcome;
  naming: PostExtractionPartOutcome;
  tiers: PostExtractionPartOutcome;
}

/** One normalized form of a location text, for batching. */
function locationStringKey(text: string): string {
  return normalizeLocationText(text);
}

interface Holder {
  locationKeywords?: string[];
  locationCountryCode?: string;
}

interface Entry {
  text: string;
  eventName: string;
  eventArea: string | null;
  holders: Holder[];
}

function collectEntries(events: GeminiEventPayload[]): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  const add = (text: string | undefined, holder: Holder, event: GeminiEventPayload) => {
    if (typeof text !== 'string' || text.trim() === '') return;
    const key = locationStringKey(text);
    const existing = entries.get(key);
    if (existing) {
      existing.holders.push(holder);
      return;
    }
    const area = typeof event.location === 'string' && event.location.trim() !== '' && locationStringKey(event.location) !== key ? event.location.trim() : null;
    entries.set(key, { text: text.trim(), eventName: event.eventName, eventArea: area, holders: [holder] });
  };
  // Production's input (owner answer 2026-12-13): the event-level location AND every schedule location are sent.
  for (const event of events) {
    add(event.location, event, event);
    for (const schedule of event.schedules ?? []) add(schedule.location, schedule, event);
  }
  return entries;
}

function applyTo(entry: Entry, keywords: string[] | undefined, countryCode: string | undefined): void {
  for (const holder of entry.holders) {
    // A null or empty value (the validator allows null) counts as not set; each holder gets its own copy of the list.
    if (keywords && !(holder.locationKeywords && holder.locationKeywords.length > 0)) holder.locationKeywords = [...keywords];
    if (countryCode && !holder.locationCountryCode) holder.locationCountryCode = countryCode;
  }
}

/**
 * A string the model gave no country for takes the country most of the call's other strings share: a post is almost always
 * about one country. Needs at least two coded strings and a code held by more than half of them.
 */
function fillCountryFromConsensus(sent: ReadonlyArray<[string, Entry]>): void {
  // Only the strings that were sent: one past the cap got no keywords and must not get a country alone.
  const entries = sent.map(([, entry]) => entry);
  const counts = new Map<string, number>();
  let coded = 0;
  for (const entry of entries) {
    const code = entry.holders.find((holder) => holder.locationCountryCode !== undefined)?.locationCountryCode;
    if (code) {
      coded++;
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }
  if (coded < 2) return;
  const [topCode, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topCount * 2 <= coded) return;
  for (const entry of entries) applyTo(entry, undefined, topCode);
}

function hashtagsOf(sourceText: string | undefined): string[] {
  if (!sourceText) return [];
  const tags = sourceText.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return [...new Set(tags)].slice(0, 12);
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`post-extraction request timed out after ${timeoutMs} ms`);
      error.name = 'TimeoutError';
      reject(error);
    }, timeoutMs);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * What a failure log line may say (AC 15, counts only): the error class name, never its message. A `JSON.parse` message quotes a
 * snippet of the model's text and a gateway error body can echo the request, and both can hold caption or event-name fragments.
 */
function failureReason(error: unknown): string {
  return error instanceof Error ? error.name.slice(0, 40) : typeof error;
}

const NL = '\n';

/** The location block of the user content, as the gated run sent it. */
function locationBlock(lines: string[]): string {
  return `Location items (one JSON per line):${NL}${lines.join(NL) || '(none)'}`;
}

function distinctPrices(event: GeminiEventPayload): string[] {
  const prices: string[] = [];
  for (const schedule of event.schedules ?? []) {
    const price = typeof schedule.ticketPrice === 'string' ? schedule.ticketPrice.trim() : '';
    if (price !== '' && !prices.includes(price)) prices.push(price);
  }
  return prices;
}

function distinctTexts(texts: readonly string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (trimmed !== '' && !out.includes(trimmed)) out.push(trimmed);
  }
  return out;
}

async function ask(context: PostExtractionContext, request: Omit<GeminiCallRequest, 'provider' | 'subscriberUserIds'>): Promise<unknown> {
  const result = await withTimeout(
    context.callGemini({ ...request, responseMimeType: 'application/json', provider: 'gemini', subscriberUserIds: context.subscriberUserIds }),
    context.timeoutMs ?? POST_EXTRACTION_CALL_TIMEOUT_MS
  );
  return JSON.parse(typeof result.text === 'string' ? result.text : '');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Applies a `locations` answer to the entries it names; an id that was not sent is ignored. Returns how many strings got something. */
function applyLocations(answer: unknown, sent: Array<[string, Entry]>): number | null {
  if (!Array.isArray(answer)) return null;
  const byId = new Map(sent.map(([, entry], index) => [`s${index}`, entry]));
  const done = new Set<string>();
  let answered = 0;
  for (const item of answer) {
    const row = asRecord(item);
    if (!row) continue;
    const { id, locationKeywords, countryCode } = row;
    if (typeof id !== 'string' || done.has(id)) continue;
    const entry = byId.get(id);
    if (!entry) continue;
    done.add(id);
    const keywords = normalizeLocationKeywords(locationKeywords);
    const code = normalizeCountryCode(countryCode);
    if (keywords || code) answered++;
    applyTo(entry, keywords, code);
  }
  return answered;
}

function setNaming(event: GeminiEventPayload, raw: unknown): boolean {
  const naming = readEventNaming(raw);
  if (naming.coreEventName !== null) event.coreEventName = naming.coreEventName;
  if (naming.activityType !== null) event.activityType = naming.activityType;
  if (naming.registrationAudience !== null) event.registrationAudience = naming.registrationAudience;
  if (naming.participationMode !== null) {
    event.participationMode = naming.participationMode;
    // Story 11.27: ACTIVITY comes from the mode, not from the main prompt.
    event.types = applyParticipationModeToTypes(event.types ?? [], naming.participationMode);
  }
  // Story 11.39: `publicService` adds PUBLIC_SERVICE to the types and removes none. It is independent of the four naming fields (a
  // missing or malformed value leaves the types and does not change the outcome below) and, being a matching input (AD-60 Rule 5),
  // is applied here and goes no further: no payload field, no column.
  if (normalizePublicService(asRecord(raw)?.publicService) === true) event.types = applyPublicServiceToTypes(event.types ?? [], true);
  return Object.values(naming).some((value) => value !== null);
}

function setTiers(event: GeminiEventPayload, options: readonly TierCallOption[], names: readonly string[], caption: string | undefined): number {
  const tiers = decideEventTiers(options, event.eventName, names, caption);
  if (tiers.length > 0) event.eventTiers = tiers;
  return tiers.length;
}

function tierOptions(answer: unknown): TierCallOption[] | null {
  const options = asRecord(answer)?.options;
  if (!Array.isArray(options)) return null;
  return options.filter((item): item is TierCallOption => asRecord(item) !== null);
}

/**
 * Fills, on the events in place: `locationKeywords` and the transient `locationCountryCode` on every location (event and schedule),
 * `coreEventName`, `activityType`, `registrationAudience`, `participationMode` and, for two or more tiers, `eventTiers`.
 */
export async function runPostExtractionCall(events: GeminiEventPayload[], context: PostExtractionContext): Promise<PostExtractionResult> {
  const label = context.postId ? `post=${context.postId}` : 'post=unknown';
  const result: PostExtractionResult = { arm: null, requests: 0, locations: 'none', naming: 'none', tiers: 'none' };
  try {
    if (events.length === 0) return result;
    const arm = events.length === 1 ? 'S' : 'X';
    result.arm = arm;
    const caption = context.sourceText ?? '';
    const entries = collectEntries(events);
    const sent = [...entries].slice(0, MAX_LOCATION_STRINGS_PER_CALL);
    const hashtags = hashtagsOf(context.sourceText);
    const lines = sent.map(([, entry], index) =>
      JSON.stringify({ id: `s${index}`, location: entry.text, event: entry.eventName, eventArea: entry.eventArea, hashtags })
    );
    const names = events.map((event) => event.eventName);
    const hasLocations = entries.size > 0;
    result.locations = hasLocations ? 'failed' : 'none';
    result.naming = 'failed';
    result.tiers = context.stepped ? 'off' : 'failed';

    const armSPrices = context.storedPriceTexts ? distinctTexts(context.storedPriceTexts[0] ?? []) : distinctPrices(events[0]);

    // -- the second call (arm S or X)
    let answer: Record<string, unknown> | null = null;
    result.requests++;
    try {
      const raw =
        arm === 'S'
          ? await ask(context, {
              contents:
                `Post caption:${NL}"${caption}"${NL}${NL}Event name:${NL}${names[0]}${NL}${NL}` +
                (armSPrices.length > 0 ? `Price text stored for this event: ${armSPrices.join('; ')}${NL}${NL}` : '') +
                locationBlock(lines),
              systemInstruction: POST_CALL_S_SYSTEM,
              responseSchema: buildPostCallSchemaS(),
              maxOutputTokens: postCallMaxOutputTokens('S', sent.length),
            })
          : await ask(context, {
              contents:
                `Post caption:${NL}"${caption}"${NL}${NL}Events of this post:${NL}${names.map((name, i) => `${i + 1}. ${name}`).join(NL)}${NL}${NL}` +
                locationBlock(lines),
              systemInstruction: POST_CALL_X_SYSTEM,
              responseSchema: buildPostCallSchemaX(names),
              maxOutputTokens: postCallMaxOutputTokens('X', sent.length),
            });
      answer = asRecord(raw);
    } catch (error) {
      console.warn(`[postExtractionCall] ${label} arm=${arm} outcome=failed reason=${failureReason(error)}`);
    }

    if (answer) {
      // Part 1: locations.
      if (hasLocations) {
        const answered = applyLocations(answer.locations, sent);
        fillCountryFromConsensus(sent);
        result.locations = answered === null || answered === 0 ? 'failed' : answered < entries.size ? 'partial' : 'ok';
      }
      // Part 2: naming, audience and mode (and, for arm S, the options).
      if (arm === 'S') {
        result.naming = setNaming(events[0], answer) ? 'ok' : 'failed';
        if (!context.stepped) {
          const options = tierOptions({ options: answer.options });
          if (options === null) result.tiers = 'failed';
          else {
            result.tiers = setTiers(events[0], options.map((option) => ({ ...option, event: TIER_CALL_GENERAL_EVENT })), names, caption) > 0 ? 'ok' : 'none';
          }
        }
      } else if (Array.isArray(answer.events)) {
        const remaining = events.map((event, index) => ({ event, index }));
        let named = 0;
        for (const item of answer.events) {
          const row = asRecord(item);
          if (!row || typeof row.event !== 'string') continue;
          const at = remaining.findIndex((candidate) => candidate.event.eventName === row.event);
          if (at < 0) continue;
          const [{ event }] = remaining.splice(at, 1);
          if (setNaming(event, row)) named++;
        }
        result.naming = named === 0 ? 'failed' : named < events.length ? 'partial' : 'ok';
      }
    }

    // -- the per-event tier call (arm X only, never on the stepped path)
    if (arm === 'X' && !context.stepped) {
      result.requests++;
      try {
        const raw = await ask(context, {
          contents: `Events of this post:${NL}${names.map((name, i) => `${i + 1}. ${name}`).join(NL)}${NL}${NL}Post caption:${NL}"${caption}"`,
          systemInstruction: POST_CALL_TIER_SYSTEM,
          responseSchema: buildPostCallSchemaTier(names),
          maxOutputTokens: postCallMaxOutputTokens('tier', 0),
        });
        const options = tierOptions(raw);
        if (options === null) result.tiers = 'failed';
        else {
          const written = events.map((event) => setTiers(event, options, names, caption)).filter((count) => count > 0).length;
          result.tiers = written === 0 ? 'none' : 'ok';
        }
      } catch (error) {
        console.warn(`[postExtractionCall] ${label} arm=X tier outcome=failed reason=${failureReason(error)}`);
      }
    }

    console.info(
      `[postExtractionCall] ${label} arm=${arm} requests=${result.requests} events=${events.length} locations=${result.locations} ` +
        `naming=${result.naming} tiers=${result.tiers} strings=${entries.size} sent=${sent.length}`
    );
    return result;
  } catch (error) {
    // Defensive: a bug here must never fail an extraction.
    console.warn(`[postExtractionCall] ${label} outcome=failed reason=${failureReason(error)}`);
    return result;
  }
}
