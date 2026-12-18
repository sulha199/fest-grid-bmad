/**
 * Story 11.15 -- the answer file of the layer 2 re-read: one JSON file per post, facts only. NEVER a caption, a URL or an image (a fixed
 * schema with no free-text field for them; an unknown key makes the file invalid). Written by the reader script, read by the data script
 * `backfill-active-events-reread`. Node-only: no Lambda imports this folder (a ratchet test pins it).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ACTIVITY_TYPES, EVENT_TIER_AUDIENCES, EVENT_TIER_KINDS, PRIZE_KINDS, PROMO_KINDS } from '@festgrid/domain';
import type { ActivityType, EventTier, PrizeFact, PromoFact } from '@festgrid/domain';
import { compileValidator } from '../../validation/validate.js';

export const LAYER2_ANSWER_FORMAT = 1;

export interface Layer2AnswerSchedule {
  eventStartDate: string | null;
  title: string | null;
  performers: string[];
}

export interface Layer2AnswerEvent {
  /** Pairing keys only (name and dates pair the extracted event to a stored one; they are never written). */
  eventName: string;
  startDates: string[];
  coreEventName: string | null;
  activityType: ActivityType | null;
  prizes: PrizeFact[];
  promos: PromoFact[];
  inclusions: string[];
  isFree: true | null;
  eventTiers: EventTier[];
  schedules: Layer2AnswerSchedule[];
}

export interface Layer2Answer {
  format: typeof LAYER2_ANSWER_FORMAT;
  postId: string;
  /** ISO time of the read (the caller's clock). */
  readAt: string;
  read: {
    caption: boolean;
    imagesRead: number;
    imagesAvailable: number;
    /** The children's-data keyword filter matched the caption: no performers were kept. */
    childrensData: boolean;
    curator: boolean;
    /** Slides beyond the carousel cap were not read. */
    partial: boolean;
  };
  events: Layer2AnswerEvent[];
}

const str = { type: 'string' } as const;
const nullableStr = { type: ['string', 'null'] } as const;
/** Caps: an answer file is hand-editable and resumable, so its values are bounded like the data they are written into. */
const shortStr = { type: 'string', maxLength: 200 } as const;
const nameStr = { type: 'string', maxLength: 300 } as const;

const answerSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['format', 'postId', 'readAt', 'read', 'events'],
  properties: {
    format: { const: LAYER2_ANSWER_FORMAT },
    postId: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' },
    readAt: str,
    read: {
      type: 'object',
      additionalProperties: false,
      required: ['caption', 'imagesRead', 'imagesAvailable', 'childrensData', 'curator', 'partial'],
      properties: {
        caption: { type: 'boolean' },
        imagesRead: { type: 'integer', minimum: 0 },
        imagesAvailable: { type: 'integer', minimum: 0 },
        childrensData: { type: 'boolean' },
        curator: { type: 'boolean' },
        partial: { type: 'boolean' },
      },
    },
    events: {
      type: 'array',
      maxItems: 50,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['eventName', 'startDates', 'coreEventName', 'activityType', 'prizes', 'promos', 'inclusions', 'isFree', 'eventTiers', 'schedules'],
        properties: {
          eventName: nameStr,
          startDates: { type: 'array', items: str },
          coreEventName: { type: ['string', 'null'], maxLength: 120 },
          activityType: { enum: [...ACTIVITY_TYPES, null] },
          prizes: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, required: ['kind', 'value'], properties: { kind: { enum: [...PRIZE_KINDS] }, value: shortStr, isTotal: { type: 'boolean' } } },
          },
          promos: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, required: ['kind', 'value'], properties: { kind: { enum: [...PROMO_KINDS] }, value: shortStr, conditions: { type: 'string', maxLength: 500 } } },
          },
          inclusions: { type: 'array', maxItems: 30, items: shortStr },
          isFree: { enum: [true, null] },
          eventTiers: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['label', 'kind', 'audience', 'lowConfidence'],
              properties: {
                label: shortStr,
                kind: { enum: [...EVENT_TIER_KINDS] },
                audience: { enum: [...EVENT_TIER_AUDIENCES] },
                conditions: { type: 'string', maxLength: 500 },
                price: { type: 'number' },
                startDate: str,
                endDate: str,
                lowConfidence: { type: 'boolean' },
              },
            },
          },
          schedules: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['eventStartDate', 'title', 'performers'],
              properties: { eventStartDate: nullableStr, title: nullableStr, performers: { type: 'array', maxItems: 50, items: nameStr } },
            },
          },
        },
      },
    },
  },
} as const;

const validate = compileValidator<Layer2Answer>(answerSchema as never);

export function isLayer2Answer(value: unknown): value is Layer2Answer {
  return validate(value) === true;
}

/** The same value always gives the same bytes: object keys sorted at every level, two-space indent, one trailing newline. */
export function canonicalAnswerJson(answer: Layer2Answer): string {
  const sort = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sort);
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([key, inner]) => [key, sort(inner)]),
      );
    }
    return value;
  };
  return `${JSON.stringify(sort(answer), null, 2)}\n`;
}

export function answerFileName(postId: string): string {
  return `${postId}.json`;
}

/** Writes one answer atomically (a temp file in the same folder, then a rename). Throws before writing when the answer is invalid. */
export function writeAnswer(dir: string, answer: Layer2Answer): string {
  if (!isLayer2Answer(answer)) throw new Error('layer2 answer is not valid');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, answerFileName(answer.postId));
  const temp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, canonicalAnswerJson(answer), { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temp, target);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
  return target;
}

export interface ReadAnswersResult {
  /** Sorted by post id. */
  answers: Layer2Answer[];
  /** Files that were not valid (wrong version, truncated, unknown key, name not matching the post id). Counted, never read as valid. */
  malformed: number;
}

export function readOneAnswer(dir: string, postId: string): Layer2Answer | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(dir, answerFileName(postId)), 'utf8'));
    return isLayer2Answer(parsed) && parsed.postId === postId ? parsed : null;
  } catch {
    return null;
  }
}

export function readAnswers(dir: string): ReadAnswersResult {
  if (!fs.existsSync(dir)) return { answers: [], malformed: 0 };
  const answers: Layer2Answer[] = [];
  let malformed = 0;
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()) {
    const postId = name.slice(0, -'.json'.length);
    const answer = readOneAnswer(dir, postId);
    if (answer) answers.push(answer);
    else malformed += 1;
  }
  return { answers, malformed };
}
