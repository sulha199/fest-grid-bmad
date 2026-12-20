import { PHONE_RE, WA_LINK_RE, toIndonesianE164Shape } from './patterns.js';
import { REMOVED } from './scrub-contact-data.js';

// The link form with its query string (`?text=...`, `&text=...`), so a removed link leaves no stray message text behind.
const WA_LINK_WITH_QUERY_RE = new RegExp(`${WA_LINK_RE.source}(?:[?&][^\\s)]*)?`, WA_LINK_RE.flags);

/**
 * Replaces, with `[removed]`, every written form of the given E.164 numbers in `text` (plain, dashed, `0`/`62`/`+62` prefixed, and inside
 * a `wa.me` link). Any other number stays: an office landline in `contactInfo` is data this story keeps (Story 3.6i). Pure, no library:
 * the numbers it compares are the detector's Indonesian mobile numbers, which the shape comparison covers exactly.
 */
export function removeKnownNumbers(text: string, e164Numbers: readonly string[]): string {
  if (e164Numbers.length === 0) {
    return text;
  }
  const known = new Set(e164Numbers);
  const replaceIfKnown = (match: string, written: string): string =>
    known.has(toIndonesianE164Shape(written)) ? REMOVED : match;
  // The link form first: its number part is then gone before the plain-number pass looks at the text.
  const withoutLinks = text.replace(WA_LINK_WITH_QUERY_RE, (match: string, written: string) => replaceIfKnown(match, written));
  return withoutLinks.replace(PHONE_RE, (match: string) => replaceIfKnown(match, match));
}
