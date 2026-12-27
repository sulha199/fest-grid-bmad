/**
 * The re-extract bridge's contract: how the workflow inputs are read, and how the extraction payload travels. Pure (no database),
 * so a bad input fails before any connection is opened.
 *
 * The inputs are PUBLIC (a workflow input of a public repository). Slugs are public page addresses and a shortcode is inside them;
 * the payload holds event names and a caption, so it travels encrypted: the export hands the caller a per-post key, derived from a
 * secret of the workflow's environment and sealed to the caller's one-run key, and the caller seals the payload with it.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ModerationBridgeInputError } from '../moderation-bridge/contract.js';

export const REEXTRACT_OPS = ['export', 'preview', 'apply'] as const;
export type ReextractOp = (typeof REEXTRACT_OPS)[number];

/** `auto` scrapes only for slides the stored data cannot give; `always` also looks for new slides; `never` uses stored data only. */
export const RESCRAPE_MODES = ['auto', 'always', 'never'] as const;
export type RescrapeMode = (typeof RESCRAPE_MODES)[number];

export const REEXTRACT_MAX_SLUGS = 10;
const MIN_SECRET_LENGTH = 32;
const MAX_PAYLOAD_BYTES = 5 * 1024 * 1024;

export function parseOp(value: string | undefined): ReextractOp {
  if (!REEXTRACT_OPS.includes(value as ReextractOp)) throw new ModerationBridgeInputError(`op must be one of: ${REEXTRACT_OPS.join(', ')}`);
  return value as ReextractOp;
}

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
