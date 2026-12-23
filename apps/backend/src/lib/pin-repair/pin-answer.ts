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

/** The tuple of a row, or null when the row has no text. Production's rule: the hint is the platform default (no string code is stored), the bias is the default location of the deciding account (`PinRow.accountDefaultLocation`: the post's verified publisher, else the posting account). */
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

/** Every key of `LocationDetails`: `satisfies` makes a new field of the type a compile error here until it is listed, so the allow-list follows the type. */
const DETAILS_KEYS = {
  coordinates: true,
  placeName: true,
  placeId: true,
  formattedAddress: true,
  timezone: true,
  provider: true,
  city: true,
  province: true,
  adminArea: true,
  venueType: true,
  confidence: true,
  matchType: true,
  countryCode: true,
} satisfies Record<keyof LocationDetails, true>;
const DETAILS_ALLOWED_KEYS: ReadonlySet<string> = new Set(Object.keys(DETAILS_KEYS));
const MAX_DETAILS_FIELD_LENGTH = 500;
const MAX_DETAILS_JSON_LENGTH = 4000;
/** An answer file is a few hundred bytes; anything larger is not one (a stray or hand-made file is never read whole). */
const MAX_ANSWER_FILE_BYTES = 16 * 1024;

/**
 * The provider fields of a `LocationDetails`, of the right type and size, or null when a known field is wrong. An UNKNOWN key is dropped, not a
 * reason to refuse the file (the folder is the owner's; a stray key must not make the tuple be looked up and paid for again): a junk field never
 * reaches `schedules.location_details`.
 */
export function cleanDetails(value: unknown): LocationDetails | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!isCoordinates(record.coordinates)) return null;
  const kept: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(record)) {
    if (!DETAILS_ALLOWED_KEYS.has(key)) continue;
    if (key === 'coordinates') kept[key] = { latitude: (field as Coordinates).latitude, longitude: (field as Coordinates).longitude };
    else if (key === 'confidence') {
      if (typeof field !== 'number' || !Number.isFinite(field)) return null;
      kept[key] = field;
    } else {
      if (typeof field !== 'string' || field.length > MAX_DETAILS_FIELD_LENGTH) return null;
      kept[key] = field;
    }
  }
  return JSON.stringify(kept).length <= MAX_DETAILS_JSON_LENGTH ? (kept as unknown as LocationDetails) : null;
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
  const details = found ? cleanDetails(record.details) : null;
  if (found && !details) return null;
  if (record.cityRejected !== undefined && typeof record.cityRejected !== 'boolean') return null;
  return {
    format: PIN_ANSWER_FORMAT,
    key: expectedKey,
    resolution,
    ...(details ? { details } : {}),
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
  try {
    fs.writeFileSync(temporary, serializePinAnswer(answer), 'utf8');
    fs.renameSync(temporary, target);
  } catch (error) {
    // No `*.tmp` file is left behind (the folder is read by name, but a stray file is noise the owner would have to clean up).
    try {
      fs.rmSync(temporary, { force: true });
    } catch {
      // Nothing more to do; the original error is the one to report.
    }
    throw error;
  }
}

export interface ReadPinAnswers {
  answers: Map<string, PinAnswer>;
  malformed: number;
}

/** One answer file: a regular file (not a link, folder or device) no larger than `MAX_ANSWER_FILE_BYTES`, else null. */
function readAnswerFile(file: string, key: string): PinAnswer | null {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > MAX_ANSWER_FILE_BYTES) return null;
    return parsePinAnswer(fs.readFileSync(file, 'utf8'), key);
  } catch {
    return null;
  }
}

export function readPinAnswers(dir: string): ReadPinAnswers {
  const answers = new Map<string, PinAnswer>();
  let malformed = 0;
  if (!fs.existsSync(dir)) return { answers, malformed };
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()) {
    const key = name.slice(0, -'.json'.length);
    const answer = readAnswerFile(path.join(dir, name), key);
    if (answer) answers.set(key, answer);
    else malformed += 1;
  }
  return { answers, malformed };
}

/** One answer for a key, or null when there is none (or it is malformed). */
export function readPinAnswer(dir: string, key: string): PinAnswer | null {
  try {
    return readAnswerFile(answerPath(dir, key), key);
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
  // A path that exists must be a folder (a link is followed: `pinAnswersDirAllowed` judged its real path).
  if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) {
    throw new Error('Refused: the pin-repair answers path exists but is not a folder.');
  }
  return dir;
}

const MAX_LINK_HOPS = 16;

/**
 * The real path of a target that may not exist yet: the deepest existing ancestor is resolved (symlinks and junctions followed), the rest is
 * appended. A link whose target is missing (dangling) is followed by hand, so a dangling link into the repository is judged by where it points,
 * not by where the link sits. A loop of links throws (the caller refuses).
 */
function realPathLoose(target: string, hops = 0): string {
  if (hops > MAX_LINK_HOPS) throw new Error('too many links');
  let existing = path.resolve(target);
  const rest: string[] = [];
  for (;;) {
    let stat: fs.Stats | null = null;
    try {
      stat = fs.lstatSync(existing);
    } catch {
      stat = null;
    }
    if (stat) {
      if (stat.isSymbolicLink()) {
        try {
          return path.join(fs.realpathSync(existing), ...rest);
        } catch {
          return realPathLoose(path.resolve(path.dirname(existing), fs.readlinkSync(existing), ...rest), hops + 1);
        }
      }
      return path.join(fs.realpathSync(existing), ...rest);
    }
    const parent = path.dirname(existing);
    if (parent === existing) return path.resolve(target);
    rest.unshift(path.basename(existing));
    existing = parent;
  }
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
  try {
    if (!insideRepositoryOutsidePrivate(dir, repoRoot)) return true;
    return path.relative(realPathLoose(repoRoot), realPathLoose(dir)) === path.join('apps', 'backend', '.pin-repair-answers');
  } catch {
    // A loop of links (or a path that cannot be resolved) is never allowed.
    return false;
  }
}
