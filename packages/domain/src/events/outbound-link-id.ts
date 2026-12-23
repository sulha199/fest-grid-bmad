import { parseRegistrationOptionPublicId } from './registration-option-descriptor.js';

/**
 * The public ids `/go/` accepts (Story 12.4, AD-57 Rule 3): `ro_<uuid>` for a registration option (Story 12.3) and
 * `el_<event uuid>_<hash>` for an event link, where the hash is the keyed hash `apps/backend` derives from the event id and the stored URL.
 * The domain only knows the shape; the HMAC (Node's `crypto`) is in `apps/backend`.
 */

export type ParsedOutboundLinkId =
  | { kind: 'option'; optionId: string }
  | { kind: 'event_link'; eventId: string; hash: string };

const EVENT_LINK_ID_PATTERN = /^el_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_([A-Za-z0-9_-]{22})$/;

/** The public id of an event link: `el_`, the lower-case event uuid, `_` and the 22-character base64url hash. */
export function toEventLinkPublicId(eventId: string, hash: string): string {
  return `el_${eventId.toLowerCase()}_${hash}`;
}

/** The event id and hash of an `el_` id, or `null` for anything that is not exactly that form (never a bare uuid, an upper-case uuid or a URL). */
export function parseEventLinkPublicId(id: string): { eventId: string; hash: string } | null {
  const match = EVENT_LINK_ID_PATTERN.exec(id);
  return match ? { eventId: match[1], hash: match[2] } : null;
}

/** Which kind of id this is (`ro_` option or `el_` event link), or `null` for anything else. */
export function parseOutboundLinkId(id: string): ParsedOutboundLinkId | null {
  const optionId = parseRegistrationOptionPublicId(id);
  if (optionId !== null) {
    return { kind: 'option', optionId };
  }
  const eventLink = parseEventLinkPublicId(id);
  return eventLink === null ? null : { kind: 'event_link', ...eventLink };
}

export type OutboundLinkInputResult =
  | { ok: true; id: string; parsed: ParsedOutboundLinkId }
  | { ok: false; reason: 'empty' | 'not_a_go_address' | 'bad_id' };

const GO_PATH_PATTERN = /^\/go\/([^/]+)\/?$/;
const WEB_ADDRESS_PATTERN = /^https?:\/\//i;
/** Only used to resolve a relative `/go/...` path; the host of a pasted address is never checked or kept. */
const RELATIVE_BASE = 'https://base.invalid';

/**
 * Reads the outbound link id from what a moderator pastes (Story 12.4a): the bare id (`el_...` or `ro_...`), a full `http(s)` address
 * `https://<site>/go/<id>` or a path `/go/<id>`, each with an optional trailing slash, query or fragment. Pure and never throws; the host
 * of a pasted address is not checked (the API checks that the id exists). Whitespace inside the trimmed text (a tab or newline the URL parser would drop) is refused as `not_a_go_address`. Anything that is not one of those forms is `not_a_go_address`;
 * a `/go/` address whose id is not exactly a valid id (strict, lower case) is `bad_id`.
 */
export function readOutboundLinkIdFromInput(input: string): OutboundLinkInputResult {
  const text = input.trim();
  if (text === '') {
    return { ok: false, reason: 'empty' };
  }
  const bare = parseOutboundLinkId(text);
  if (bare !== null) {
    return { ok: true, id: text, parsed: bare };
  }
  // The URL parser silently removes a tab or a newline inside an address, so the id read could differ from the text the moderator saw.
  if (/\s/.test(text) || (!WEB_ADDRESS_PATTERN.test(text) && !text.startsWith('/go/'))) {
    return { ok: false, reason: 'not_a_go_address' };
  }
  let pathname: string;
  try {
    pathname = new URL(text, RELATIVE_BASE).pathname;
  } catch {
    return { ok: false, reason: 'not_a_go_address' };
  }
  const match = GO_PATH_PATTERN.exec(pathname);
  if (match === null) {
    return { ok: false, reason: 'not_a_go_address' };
  }
  const parsed = parseOutboundLinkId(match[1]);
  return parsed === null ? { ok: false, reason: 'bad_id' } : { ok: true, id: match[1], parsed };
}
