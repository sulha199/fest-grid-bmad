import { EventLink } from '@festgrid/shared-types';
import { scrubContactData } from '../contact/scrub-contact-data.js';
import { stripLoneSurrogates } from './cut-text.js';
import { carriesPhoneNumber } from './phone-number-link.js';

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
 * - Scrubs the label with `scrubContactData` (a number or e-mail in a label becomes `[removed]`).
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
    if (carriesPhoneNumber(parsed.hostname.toLowerCase().replace(/^www\./, ''), parsed.pathname)) {
      continue;
    }

    const trimmedLabel = scrubContactData(stripLoneSurrogates(link.label ?? '').trim()).text.trim();
    const sanitizedLink: EventLink = trimmedLabel
      ? { url: link.url, label: trimmedLabel }
      : { url: link.url };

    sanitized.push(sanitizedLink);
  }

  return sanitized.length > 0 ? sanitized : undefined;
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
