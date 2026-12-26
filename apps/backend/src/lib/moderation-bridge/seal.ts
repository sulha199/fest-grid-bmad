/**
 * The bridge's output is read from a PUBLIC Actions log, so it leaves the runner encrypted to a key that only the
 * caller holds: the caller makes an RSA key pair for one run and sends the public half as a workflow input; the
 * runner encrypts the payload with a fresh AES-256-GCM key and wraps that key with RSA-OAEP-SHA256.
 * `.claude/skills/moderation-bridge/bridge.mjs` is the other side.
 */
import { constants, createCipheriv, createPublicKey, publicEncrypt, randomBytes, type KeyObject } from 'node:crypto';
import { ModerationBridgeInputError } from './contract.js';

export const SEAL_BEGIN = 'MODERATION_BRIDGE_BEGIN';
export const SEAL_END = 'MODERATION_BRIDGE_END';
const LINE_LENGTH = 4000;
const MIN_RSA_BITS = 3072;

/** `publicKey` is the base64 of the DER (SPKI) form. */
export function parsePublicKey(publicKey: string | undefined): KeyObject {
  let key: KeyObject;
  try {
    if (!publicKey || publicKey.length > 2000) throw new Error('missing');
    key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
  } catch {
    throw new ModerationBridgeInputError('public_key must be a base64 DER (SPKI) RSA public key');
  }
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < MIN_RSA_BITS) {
    throw new ModerationBridgeInputError(`public_key must be an RSA key of at least ${MIN_RSA_BITS} bits`);
  }
  return key;
}

/** The lines to print: the two markers around the base64 envelope, cut into lines. */
export function sealPayload(payload: unknown, publicKey: KeyObject, runTag: string): string[] {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(runTag));
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const envelope = {
    v: 1,
    ek: publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key).toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
  const encoded = Buffer.from(JSON.stringify(envelope)).toString('base64');
  const lines: string[] = [`${SEAL_BEGIN} ${runTag}`];
  for (let i = 0; i < encoded.length; i += LINE_LENGTH) lines.push(encoded.slice(i, i + LINE_LENGTH));
  lines.push(`${SEAL_END} ${runTag}`);
  return lines;
}
