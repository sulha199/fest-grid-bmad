/**
 * The contract of the moderation bridge's `reextract` queue: how its request is read from the `decisions` input, and how the
 * extraction payload travels. Pure (no database), so a bad input fails before any connection is opened.
 *
 * The inputs are PUBLIC (a workflow input of a public repository). Slugs are public page addresses and a shortcode is inside them;
 * the payload holds event names and a caption, so it travels encrypted: the export hands the caller a per-post key, derived from a
 * secret of the workflow's environment and sealed to the caller's one-run key, and the caller seals the payload with it.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ModerationBridgeInputError, parseRunTag } from '../contract.js';

/** The queue of the moderation bridge this contract belongs to. */
export const REEXTRACT_QUEUE = 'reextract';

/** `auto` scrapes only for slides the stored data cannot give; `always` also looks for new slides; `never` uses stored data only. */
export const RESCRAPE_MODES = ['auto', 'always', 'never'] as const;
export type RescrapeMode = (typeof RESCRAPE_MODES)[number];

export const REEXTRACT_MAX_SLUGS = 10;
/** Posts of one export of the pending queue: each carries its images in the job log. */
export const REEXTRACT_MAX_PENDING = 5;
const MIN_SECRET_LENGTH = 32;
const MAX_PAYLOAD_BYTES = 5 * 1024 * 1024;
/** GitHub's limit on the inputs of one dispatch. */
const MAX_REQUEST_BYTES = 65_536;

export function parseRescrapeMode(value: string | undefined): RescrapeMode {
  if (!value) return 'auto';
  if (!RESCRAPE_MODES.includes(value as RescrapeMode)) throw new ModerationBridgeInputError(`rescrape must be one of: ${RESCRAPE_MODES.join(', ')}`);
  return value as RescrapeMode;
}

export function parseSlugs(value: string | undefined): string[] {
  const slugs = [...new Set((value ?? '').split(',').map((slug) => slug.trim()).filter(Boolean))];
  if (slugs.length === 0 || slugs.length > REEXTRACT_MAX_SLUGS || !slugs.every((slug) => /^[A-Za-z0-9_~-]{1,100}$/.test(slug))) {
    throw new ModerationBridgeInputError(`slugs must be 1 to ${REEXTRACT_MAX_SLUGS} comma-separated event slugs`);
  }
  return slugs;
}

export function parsePending(value: string): number {
  if (!/^[1-9][0-9]?$/.test(value) || Number(value) > REEXTRACT_MAX_PENDING) {
    throw new ModerationBridgeInputError(`pending must be 1 to ${REEXTRACT_MAX_PENDING}`);
  }
  return Number(value);
}

/** The ids a run of the pending queue has already handled or had to leave. */
export function parseExclude(value: string | undefined): string[] {
  if (value === undefined) return [];
  const ids = value.split(',').map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0 || ids.length > 50 || ids.some((id) => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    throw new ModerationBridgeInputError('exclude must be 1 to 50 post ids');
  }
  return ids;
}

export function parseShortcode(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9_-]{3,64}$/.test(value)) throw new ModerationBridgeInputError('shortcode must be a post shortcode');
  return value;
}

export function derivePayloadKey(secret: string | undefined, keyTag: string, shortcode: string): Buffer {
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new ModerationBridgeInputError(`REEXTRACT_SEAL_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  return Buffer.from(hkdfSync('sha256', secret, keyTag, `reextract:${shortcode}`, 32));
}

/** base64 of iv (12) | tag (16) | AES-256-GCM(gzip(JSON)), bound to the shortcode. The caller's client does the same. */
export function sealInput(payload: unknown, key: Buffer, shortcode: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(shortcode));
  const data = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(payload)))), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export function openInput(sealed: string | undefined, key: Buffer, shortcode: string): unknown {
  try {
    const raw = Buffer.from(sealed ?? '', 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    decipher.setAAD(Buffer.from(shortcode));
    decipher.setAuthTag(raw.subarray(12, 28));
    const zipped = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    return JSON.parse(gunzipSync(zipped, { maxOutputLength: MAX_PAYLOAD_BYTES }).toString('utf8'));
  } catch {
    throw new ModerationBridgeInputError('payload could not be opened: seal it with the key of the export of this post');
  }
}

export type ReextractRequest =
  /** Either the posts behind `slugs`, or the first `pending` posts waiting for a Claude re-read (`pending.ts`). */
  | { op: 'export'; slugs: string[]; pending?: number; exclude?: string[]; rescrape: RescrapeMode }
  | { op: 'validate' | 'apply'; shortcode: string; payload: unknown };

/** `export`: `{ slugs: "a,b", rescrape? }` or `{ pending: "3", exclude?, rescrape? }`. `validate` and `apply`: `{ shortcode, keyTag, payload }`. No other key. */
export function parseReextractRequest(
  op: 'export' | 'validate' | 'apply',
  json: string | undefined,
  secret: string | undefined,
  runTag: string
): ReextractRequest {
  if (!json || Buffer.byteLength(json) > MAX_REQUEST_BYTES) throw new ModerationBridgeInputError('decisions is missing or too large');
  let record: Record<string, unknown>;
  try {
    record = JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new ModerationBridgeInputError('decisions is not valid JSON');
  }
  const allowed = op === 'export' ? ['slugs', 'pending', 'exclude', 'rescrape'] : ['shortcode', 'keyTag', 'payload'];
  if (record === null || typeof record !== 'object' || Object.entries(record).some(([key, value]) => !allowed.includes(key) || typeof value !== 'string')) {
    throw new ModerationBridgeInputError(`decisions of reextract ${op} takes the text keys: ${allowed.join(', ')}`);
  }
  const text = record as Record<string, string | undefined>;
  if (op === 'export') {
    derivePayloadKey(secret, runTag, 'check'); // fail before any scrape when the secret is missing
    if (text.pending !== undefined) {
      if (text.slugs !== undefined) throw new ModerationBridgeInputError('export takes slugs or pending, not both');
      const exclude = parseExclude(text.exclude);
      return { op, slugs: [], pending: parsePending(text.pending), ...(exclude.length ? { exclude } : {}), rescrape: parseRescrapeMode(text.rescrape) };
    }
    if (text.exclude !== undefined) throw new ModerationBridgeInputError('exclude goes with pending only');
    return { op, slugs: parseSlugs(text.slugs), rescrape: parseRescrapeMode(text.rescrape) };
  }
  const shortcode = parseShortcode(text.shortcode);
  return { op, shortcode, payload: openInput(text.payload, derivePayloadKey(secret, parseRunTag(text.keyTag), shortcode), shortcode) };
}
