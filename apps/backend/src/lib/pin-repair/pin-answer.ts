/**
 * Story 11.16 (Task 7.1) -- the answers file of the pin repair. The geocoding runs in the operator script (`scripts/pin-repair-geocode.ts`),
 * which writes ONE JSON file per distinct query tuple; the re-geocode definition only READS the folder (Design Decision 2, the shape of
 * Story 11.15). The file name is a hash of the tuple: no text, caption, URL or place is in a file name or in the key. The file CONTENT holds the
 * provider's answer (a real address), so the folder lives outside the repository (or in the git-ignored default).
 *
 * Canonical form (same content, same bytes), atomic write (a temporary file, then a rename), a malformed, truncated or wrong-version file is
 * skipped and counted, a file whose name is not its own key is refused. A `skipped` answer ("could not look") is stored, but never read as a result.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { normalizeLocationKeywords, normalizeLocationText } from '@festgrid/domain/events';
import { resolveCountryHint } from '@festgrid/domain/geolocation';
import type { Coordinates, LocationDetails } from '@festgrid/shared-types';
import { REPO_ROOT, isInsideRepository } from '../layer2/layer2-answer.js';
import { proximityFor } from '../ai-processor/resolve-location-source.js';
import type { PinRow } from './select-pin-rows.js';

export const PIN_ANSWER_FORMAT = 'pin-answer-v1';
export const PIN_ANSWER_RESOLUTIONS = ['kw1', 'kw2', 'fb1', 'fb2', 'none', 'skipped'] as const;
export type PinAnswerResolution = (typeof PIN_ANSWER_RESOLUTIONS)[number];
const KEY_PATTERN = /^[0-9a-f]{64}$/;
const PROXIMITY_DECIMALS = 4;

export interface PinAnswer {
  format: typeof PIN_ANSWER_FORMAT;
  key: string;
  resolution: PinAnswerResolution;
  details?: LocationDetails;
  /** At least one keyword step found a candidate in another city than the keywords name and the ladder moved on (AC 2). Optional: absent = no rejection. */
  cityRejected?: boolean;
}

/** What one lookup depends on: the text, its keywords, the country hint and the (rounded) proximity point the account default gives. */
export interface PinQueryTuple {
  text: string;
  keywords: string[] | null;
  hintCode: string | null;
  hintSource: string;
  proximity: Coordinates | null;
}

const round = (value: number): number => Number(value.toFixed(PROXIMITY_DECIMALS));

/** The tuple of a row, or null when the row has no text. Production's rule: the hint is the platform default (no string code is stored), the bias is the posting account's default. */
export function buildPinQueryTuple(row: Pick<PinRow, 'source' | 'accountDefaultLocation'>, defaultCountryCode: string | null): PinQueryTuple | null {
  if (!row.source) return null;
  const hint = resolveCountryHint({ stringCountryCode: undefined, platformDefault: defaultCountryCode });
  const proximity = proximityFor(row.accountDefaultLocation ?? undefined, hint);
  return {
    text: normalizeLocationText(row.source.text),
    keywords: normalizeLocationKeywords(row.source.keywords)?.map((keyword) => keyword.toLowerCase()) ?? null,
    hintCode: hint.code ?? null,
    hintSource: hint.source,
    proximity: proximity ? { latitude: round(proximity.latitude), longitude: round(proximity.longitude) } : null,
  };
}

export function pinQueryKey(tuple: PinQueryTuple): string {
  return createHash('sha256').update(JSON.stringify({ v: 1, ...tuple })).digest('hex');
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter((key) => record[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function serializePinAnswer(answer: PinAnswer): string {
  return `${canonical(answer)}\n`;
}

function isCoordinates(value: unknown): value is Coordinates {
  const c = value as Coordinates | null;
  return !!c && typeof c === 'object' && Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && Math.abs(c.latitude) <= 90 && Math.abs(c.longitude) <= 180;
}

const DETAILS_STRING_FIELDS = ['placeName', 'placeId', 'formattedAddress', 'timezone', 'provider', 'city', 'province', 'adminArea', 'venueType', 'matchType', 'countryCode'] as const;
const DETAILS_ALLOWED_KEYS: ReadonlySet<string> = new Set(['coordinates', 'confidence', ...DETAILS_STRING_FIELDS]);
const MAX_DETAILS_FIELD_LENGTH = 500;
const MAX_DETAILS_JSON_LENGTH = 4000;

/**
 * Only the fields of a `LocationDetails` the provider mapper writes, of the right type and size: a hand-edited or corrupt file must not
 * put a junk field, a huge value or a wrong type into `schedules.location_details`.
 */
export function isWellFormedDetails(value: unknown): value is LocationDetails {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (!isCoordinates(record.coordinates)) return false;
  for (const [key, field] of Object.entries(record)) {
    if (!DETAILS_ALLOWED_KEYS.has(key)) return false;
    if (key === 'coordinates') continue;
    if (key === 'confidence') {
      if (typeof field !== 'number' || !Number.isFinite(field)) return false;
    } else if (typeof field !== 'string' || field.length > MAX_DETAILS_FIELD_LENGTH) return false;
  }
  return JSON.stringify(value).length <= MAX_DETAILS_JSON_LENGTH;
}

/** Parses a file's text; null for anything that is not a well-formed answer of this version whose key is `expectedKey`. */
export function parsePinAnswer(text: string, expectedKey: string): PinAnswer | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  if (record.format !== PIN_ANSWER_FORMAT || record.key !== expectedKey || !KEY_PATTERN.test(expectedKey)) return null;
  if (!(PIN_ANSWER_RESOLUTIONS as readonly unknown[]).includes(record.resolution)) return null;
  const resolution = record.resolution as PinAnswerResolution;
  const found = resolution !== 'none' && resolution !== 'skipped';
  if (found !== (record.details !== undefined)) return null;
  if (found && !isWellFormedDetails(record.details)) return null;
  if (record.cityRejected !== undefined && typeof record.cityRejected !== 'boolean') return null;
  return {
    format: PIN_ANSWER_FORMAT,
    key: expectedKey,
    resolution,
    ...(found ? { details: record.details as LocationDetails } : {}),
    ...(record.cityRejected === true ? { cityRejected: true } : {}),
  };
}

export function answerPath(dir: string, key: string): string {
  if (!KEY_PATTERN.test(key)) throw new Error('A pin answer key is a 64-character hex hash.');
  return path.join(dir, `${key}.json`);
}

/** Atomic and canonical: a temporary file in the same folder, then a rename. */
export function writePinAnswer(dir: string, answer: PinAnswer): void {
  fs.mkdirSync(dir, { recursive: true });
  const target = answerPath(dir, answer.key);
  const temporary = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, serializePinAnswer(answer), 'utf8');
  fs.renameSync(temporary, target);
}

export interface ReadPinAnswers {
  answers: Map<string, PinAnswer>;
  malformed: number;
}

export function readPinAnswers(dir: string): ReadPinAnswers {
  const answers = new Map<string, PinAnswer>();
  let malformed = 0;
  if (!fs.existsSync(dir)) return { answers, malformed };
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()) {
    const key = name.slice(0, -'.json'.length);
    let answer: PinAnswer | null = null;
    try {
      answer = parsePinAnswer(fs.readFileSync(path.join(dir, name), 'utf8'), key);
    } catch {
      answer = null;
    }
    if (answer) answers.set(key, answer);
    else malformed += 1;
  }
  return { answers, malformed };
}

/** One answer for a key, or null when there is none (or it is malformed). */
export function readPinAnswer(dir: string, key: string): PinAnswer | null {
  try {
    return parsePinAnswer(fs.readFileSync(answerPath(dir, key), 'utf8'), key);
  } catch {
    return null;
  }
}

export const DEFAULT_PIN_ANSWERS_DIR = path.join(REPO_ROOT, 'apps', 'backend', '.pin-repair-answers');

/** The answers folder: `PIN_REPAIR_ANSWERS_DIR`, else the git-ignored default. */
export function pinAnswersDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.PIN_REPAIR_ANSWERS_DIR;
  const dir = configured && configured.trim() !== '' ? path.resolve(configured) : DEFAULT_PIN_ANSWERS_DIR;
  if (!pinAnswersDirAllowed(dir)) {
    throw new Error('Refused: the pin-repair answers folder must be outside the repository (or in a private folder, or the git-ignored default).');
  }
  return dir;
}

/** The real path of a target that may not exist yet: the deepest existing ancestor is resolved (symlinks followed), the rest is appended. */
function realPathLoose(target: string): string {
  let existing = path.resolve(target);
  const rest: string[] = [];
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) return path.resolve(target);
    rest.unshift(path.basename(existing));
    existing = parent;
  }
  return path.join(fs.realpathSync(existing), ...rest);
}

/**
 * A path inside the repository that is NOT under `<repo>/private/` (the git-ignored folder), symlinks resolved. Stricter than
 * `insideRepositoryUnprotected` of the layer 2 tools, which accepts any segment named `private` (so `src/private/` too); that older helper is
 * Story 11.15's and is left alone.
 */
export function insideRepositoryOutsidePrivate(target: string, repoRoot: string = REPO_ROOT): boolean {
  const root = realPathLoose(repoRoot);
  const resolved = realPathLoose(target);
  if (!isInsideRepository(resolved, root)) return false;
  return path.relative(root, resolved).split(path.sep)[0] !== 'private';
}

/** Outside the repository, under `<repo>/private/`, or exactly the git-ignored default. */
export function pinAnswersDirAllowed(dir: string, repoRoot: string = REPO_ROOT): boolean {
  if (!insideRepositoryOutsidePrivate(dir, repoRoot)) return true;
  return path.relative(realPathLoose(repoRoot), realPathLoose(dir)) === path.join('apps', 'backend', '.pin-repair-answers');
}
