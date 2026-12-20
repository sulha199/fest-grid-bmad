import { EventLink } from '@festgrid/shared-types';
import { PHONE_RE } from '../contact/patterns.js';
import { REMOVED, scrubContactData } from '../contact/scrub-contact-data.js';
import { stripLoneSurrogates } from './cut-text.js';
import { carriesPhoneNumber, decodeUrlPart } from './phone-number-link.js';

const MAX_LINKS = 10;

/**
 * Sanitizes a raw Gemini-extracted `links` payload before it is persisted (Story 0.37, AC2).
 *
 * Rules:
 * - Drops any entry whose `url` does not parse as an absolute URL with an `http:`/`https:`
 *   protocol (guards against `javascript:`/`data:`/relative/malformed values ever reaching a
 *   rendered `href`).
 * - Trims `label` after removing lone UTF-16 surrogates from it (Story 11.4 review round 3: a stored value that carries one breaks the raw
 *   `(links #>> '{}')::jsonb` cast of the dedup match query), treating an empty/whitespace-only label as absent.
 * - Drops an entry whose `url` holds a lone surrogate: a URL is never rewritten.
 * - Drops an entry whose URL carries a phone number (`carriesPhoneNumber`: `wa.me`, `api.whatsapp.com/send`, ...): a phone lives only in
 *   `registration_options.phone_e164`, where the retention sweep deletes it (Story 12.8, AC 2, AD-56); `events.links` is never swept.
 * - Drops an entry whose decoded path, query or fragment holds an Indonesian mobile number (`https://other.example/?phone=<digits>`): the
 *   host is not the only way a link carries a number. A trailing-dot host and a path in another case or percent-encoded are the same link.
 *   (This also applies to a link a user adds through `submitCorrection`, which calls this function: a `wa.me` link is dropped there too.)
 * - Scrubs the label with `scrubContactData` (a number or e-mail in a label becomes `[removed]`); a label that is nothing but `[removed]`
 *   is no label.
 * - Caps the result at the first 10 *valid* entries, in source order.
 * - Returns `undefined` (never `[]`) when no valid entries remain, matching this file's
 *   existing absent-not-empty convention (see `contactInfo`'s discard-at-classification
 *   handling in `transform-gemini-response-to-event-info.ts`).
 */
export function sanitizeEventLinks(links: EventLink[] | undefined): EventLink[] | undefined {
  if (!links || links.length === 0) {
    return undefined;
  }

  const sanitized: EventLink[] = [];

  for (const link of links) {
    if (sanitized.length >= MAX_LINKS) {
      break;
    }

    if (!isAllowedHttpUrl(link?.url) || stripLoneSurrogates(link.url) !== link.url) {
      continue;
    }

    const parsed = new URL(link.url);
    if (carriesPhoneNumber(parsed.hostname.replace(/^www\./i, ''), parsed.pathname) || hasNumberInTail(parsed)) {
      continue;
    }

    const scrubbedLabel = scrubContactData(stripLoneSurrogates(link.label ?? '').trim()).text.trim();
    const trimmedLabel = scrubbedLabel === REMOVED ? '' : scrubbedLabel;
    const sanitizedLink: EventLink = trimmedLabel
      ? { url: link.url, label: trimmedLabel }
      : { url: link.url };

    sanitized.push(sanitizedLink);
  }

  return sanitized.length > 0 ? sanitized : undefined;
}

/**
 * True when the decoded path, query or fragment of a link holds an Indonesian mobile number (any written form `PHONE_RE` knows). The
 * decoding is per ASCII escape and repeats until the text is stable (`decodeUrlPart`), so a malformed byte next to valid escapes, a `%zz` or a double or triple encoded `%252B62...` does not hide a number.
 * A path id of a mobile shape (`/event/0850123456789`) counts as a number: no code can tell it from one, and a number in `events.links`
 * is never swept, so privacy wins over keeping such a link.
 */
function hasNumberInTail(parsed: URL): boolean {
  return decodeUrlPart(`${parsed.pathname} ${parsed.search} ${parsed.hash}`).match(PHONE_RE) !== null;
}

export function isAllowedHttpUrl(url: string | undefined | null): url is string {
  if (!url) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
