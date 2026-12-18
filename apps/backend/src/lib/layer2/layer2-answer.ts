/**
 * Story 11.15 -- the answer file of the layer 2 re-read: one JSON file per post, facts only. NEVER a caption, a URL or an image (a fixed
 * schema with no free-text field for them; an unknown key makes the file invalid). Written by the reader script, read by the data script
 * `backfill-active-events-reread`. Node-only: no Lambda imports this folder (a ratchet test pins it).
 */
import { randomBytes } from 'node:crypto';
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
export const ANSWER_CAPS = {
  events: 50,
  eventName: 300,
  coreEventName: 120,
  short: 200,
  conditions: 500,
  inclusions: 30,
  performers: 50,
  performerName: 300,
} as const;
const shortStr = { type: 'string', maxLength: ANSWER_CAPS.short } as const;
const nameStr = { type: 'string', maxLength: ANSWER_CAPS.eventName } as const;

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
      maxItems: ANSWER_CAPS.events,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['eventName', 'startDates', 'coreEventName', 'activityType', 'prizes', 'promos', 'inclusions', 'isFree', 'eventTiers', 'schedules'],
        properties: {
          eventName: nameStr,
          startDates: { type: 'array', items: str },
          coreEventName: { type: ['string', 'null'], maxLength: ANSWER_CAPS.coreEventName },
          activityType: { enum: [...ACTIVITY_TYPES, null] },
          prizes: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, required: ['kind', 'value'], properties: { kind: { enum: [...PRIZE_KINDS] }, value: shortStr, isTotal: { type: 'boolean' } } },
          },
          promos: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, required: ['kind', 'value'], properties: { kind: { enum: [...PROMO_KINDS] }, value: shortStr, conditions: { type: 'string', maxLength: ANSWER_CAPS.conditions } } },
          },
          inclusions: { type: 'array', maxItems: ANSWER_CAPS.inclusions, items: shortStr },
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
                conditions: { type: 'string', maxLength: ANSWER_CAPS.conditions },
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
              properties: { eventStartDate: nullableStr, title: nullableStr, performers: { type: 'array', maxItems: ANSWER_CAPS.performers, items: nameStr } },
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

/**
 * Cuts on CODE POINTS (the schema's `maxLength` counts them too), so an emoji across the cap is kept whole or dropped whole and the value never
 * ends in a lone surrogate, which the database refuses and which would roll back the whole apply.
 */
const cut = (text: string, max: number): string => {
  // Fast path: a string of `max` or fewer UTF-16 units has at most `max` code points.
  if (text.length <= max) return text;
  const points = Array.from(text);
  return points.length > max ? points.slice(0, max).join('') : text;
};

/**
 * The answer with every string and list cut to the caps of the answer file. A model answer that passed the extraction schema can still be
 * longer than the file allows (a very long name, 60 performers); it is cut here, so the paid read is saved rather than lost. Only values
 * over a cap change.
 */
export function clampAnswer(answer: Layer2Answer): Layer2Answer {
  return {
    ...answer,
    events: answer.events.slice(0, ANSWER_CAPS.events).map((event) => ({
      ...event,
      eventName: cut(event.eventName, ANSWER_CAPS.eventName),
      coreEventName: event.coreEventName === null ? null : cut(event.coreEventName, ANSWER_CAPS.coreEventName),
      prizes: event.prizes.map((prize) => ({ ...prize, value: cut(prize.value, ANSWER_CAPS.short) })),
      promos: event.promos.map((promo) => ({ ...promo, value: cut(promo.value, ANSWER_CAPS.short), ...(promo.conditions !== undefined ? { conditions: cut(promo.conditions, ANSWER_CAPS.conditions) } : {}) })),
      inclusions: event.inclusions.slice(0, ANSWER_CAPS.inclusions).map((item) => cut(item, ANSWER_CAPS.short)),
      eventTiers: event.eventTiers.map((tier) => ({ ...tier, label: cut(tier.label, ANSWER_CAPS.short), ...(tier.conditions !== undefined ? { conditions: cut(tier.conditions, ANSWER_CAPS.conditions) } : {}) })),
      schedules: event.schedules.map((schedule) => ({ ...schedule, performers: schedule.performers.slice(0, ANSWER_CAPS.performers).map((name) => cut(name, ANSWER_CAPS.performerName)) })),
    })),
  };
}

/** Writes one answer atomically (a temp file in the same folder, then a rename). Throws before writing when the answer is invalid. */
export function writeAnswer(dir: string, answer: Layer2Answer): string {
  if (!isLayer2Answer(answer)) throw new Error('layer2 answer is not valid');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, answerFileName(answer.postId));
  // A random part: a temp file left by a crashed run (same process id after a restart) can never make the exclusive create fail.
  const temp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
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

// -- where the answers live ---------------------------------------------------------------------------------------------------------------

/** The repository root, found from this file (apps/backend/src/lib/layer2). */
export const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');

/** The one default answers folder, shared by the reader script and the data script: the git-ignored folder in `apps/backend`, never the working directory. */
export function defaultAnswersDir(env: NodeJS.ProcessEnv = process.env, repoRoot: string = REPO_ROOT): string {
  const configured = env.LAYER2_ANSWERS_DIR;
  return configured && configured.trim() !== '' ? path.resolve(configured) : path.join(repoRoot, 'apps', 'backend', '.layer2-answers');
}

/** True when the path lies inside the repository. A first segment that merely STARTS with two dots (`..x`) is inside. */
export function isInsideRepository(target: string, repoRoot: string = REPO_ROOT): boolean {
  const relative = path.relative(repoRoot, path.resolve(target));
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** A file or folder the run may NOT write real names into: inside the repository and not under a git-ignored `private` folder. */
export function insideRepositoryUnprotected(target: string, repoRoot: string = REPO_ROOT): boolean {
  if (!isInsideRepository(target, repoRoot)) return false;
  return !path.relative(repoRoot, path.resolve(target)).split(path.sep).includes('private');
}

/** An answers folder holds real event and performer names: inside the repository only a `private` folder or the git-ignored default is allowed. */
export function answersDirAllowed(dir: string, repoRoot: string = REPO_ROOT): boolean {
  if (!isInsideRepository(dir, repoRoot)) return true;
  const relative = path.relative(repoRoot, path.resolve(dir));
  return relative.split(path.sep).includes('private') || relative === path.join('apps', 'backend', '.layer2-answers');
}

// -- skip markers ---------------------------------------------------------------------------------------------------------------------------

export const SKIP_REASONS = ['no-input', 'invalid-answer', 'scrape-empty', 'scrape-error'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

/**
 * A post whose read cannot give an answer (a scraped pick with no caption and no image, a pick whose scrape returned nothing or threw, or two
 * invalid model answers) leaves a small marker `<postId>.skip` (post id, reason, time; no caption), so a resume does not scrape and pay for it
 * again. `--again` reads such a post anew (and so retries a scrape that failed for a passing reason).
 */
export function writeSkipMarker(dir: string, postId: string, reason: SkipReason, at: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${postId}.skip`), `${JSON.stringify({ format: LAYER2_ANSWER_FORMAT, postId, reason, at })}
`, 'utf8');
}

export function readSkipMarker(dir: string, postId: string): SkipReason | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, `${postId}.skip`), 'utf8')) as { postId?: unknown; reason?: unknown };
    return parsed.postId === postId && (SKIP_REASONS as readonly unknown[]).includes(parsed.reason) ? (parsed.reason as SkipReason) : null;
  } catch {
    return null;
  }
}
