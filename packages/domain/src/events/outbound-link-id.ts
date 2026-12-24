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
/** An optional `http(s)://<authority>` (never checked), then the raw path, then an optional query or fragment. */
const ADDRESS_PATTERN = /^(?:https?:\/\/[^/?#]+)?(\/[^?#]*)(?:[?#].*)?$/i;
/** Text that starts like an id (any case) was meant as one: when it is not exactly valid the truthful message is `bad_id`. */
const ID_PREFIX_PATTERN = /^(?:el|ro)_/i;

/**
 * Reads the outbound link id from what a moderator pastes (Story 12.4a): the bare id (`el_...` or `ro_...`), a full `http(s)` address
 * `https://<site>/go/<id>` or a path `/go/<id>`, each with an optional trailing slash, query or fragment. Pure and never throws; the host
 * of a pasted address is not checked (the API checks that the id exists). The raw path is matched as written and never normalized by a URL
 * parser, so the id read is always text the moderator saw: a tab or newline inside the text, a backslash (`/go\<id>`), a dot segment
 * (`/go/x/../<id>`) and a percent-encoded id all fail (`not_a_go_address`, or `bad_id` for an id-shaped segment). Anything that is not one
 * of those forms is `not_a_go_address`; a `/go/` address whose id is not exactly a valid id (strict, lower case) is `bad_id`, and so is
 * a bare text that starts with `el_` or `ro_` (any case) and is not a valid id.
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
  if (ID_PREFIX_PATTERN.test(text)) {
    return { ok: false, reason: 'bad_id' };
  }
  const address = /\s/.test(text) ? null : ADDRESS_PATTERN.exec(text);
  const match = address === null ? null : GO_PATH_PATTERN.exec(address[1]);
  if (match === null) {
    return { ok: false, reason: 'not_a_go_address' };
  }
  const parsed = parseOutboundLinkId(match[1]);
  return parsed === null ? { ok: false, reason: 'bad_id' } : { ok: true, id: match[1], parsed };
}
