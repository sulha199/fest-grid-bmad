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
