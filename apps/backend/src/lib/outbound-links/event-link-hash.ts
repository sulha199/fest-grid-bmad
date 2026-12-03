import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EventLink } from '@festgrid/shared-types';
import { loadBackendEnv } from '../../env.js';

/**
 * The keyed hash behind an event-link id (Story 12.4, AD-57 Rule 3). Nothing is stored: the id is recomputed from the event id and the
 * STORED url (never the https-upgraded one) with a server secret. `crypto` is Node-only, so this is not in `packages/domain`, which holds
 * only the id's shape.
 */

/** The shortest secret accepted; the CDK-generated value has 32 characters. */
export const MIN_LINK_ID_SECRET_LENGTH = 32;
const HASH_BYTES = 16;
const MESSAGE_VERSION = 'el1';

let secretMissingLogged = false;

/** Test hook: lets a test see the once-per-process log again. */
export function resetLinkIdSecretLogForTests(): void {
  secretMissingLogged = false;
}

/** The secret, or `null` when it is missing, empty or shorter than 32 characters (fail closed). Logs `link_id_secret_missing` once per process, never the value. */
export function getLinkIdSecret(): string | null {
  const secret = loadBackendEnv().linkIdHmacSecret;
  if (secret !== undefined && secret.length >= MIN_LINK_ID_SECRET_LENGTH) {
    return secret;
  }
  if (!secretMissingLogged) {
    secretMissingLogged = true;
    console.error(JSON.stringify({ event: 'link_id_secret_missing' }));
  }
  return null;
}

/** HMAC-SHA256 over `el1\n<event id>\n<stored url>`, first 16 bytes, base64url without padding (22 characters). */
export function deriveEventLinkHash(secret: string, eventId: string, url: string): string {
  return createHmac('sha256', secret)
    .update(`${MESSAGE_VERSION}\n${eventId.toLowerCase()}\n${url}`)
    .digest()
    .subarray(0, HASH_BYTES)
    .toString('base64url');
}

/** The stored link of this event whose hash equals `hash`, compared in constant time; `null` when none does. */
export function findEventLinkByHash(secret: string, eventId: string, links: readonly EventLink[], hash: string): EventLink | null {
  const wanted = Buffer.from(hash);
  for (const link of links) {
    const candidate = Buffer.from(deriveEventLinkHash(secret, eventId, link.url));
    if (candidate.length === wanted.length && timingSafeEqual(candidate, wanted)) {
      return link;
    }
  }
  return null;
}
