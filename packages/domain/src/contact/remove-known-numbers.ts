import { normalizeCaption } from './normalize-caption.js';
import { PHONE_RE, WA_LINK_RE, toIndonesianE164Shape, trimWaNumberPart } from './patterns.js';
import { REMOVED } from './scrub-contact-data.js';

// The link form with its query string (`?text=...`, `&text=...`), so a removed link leaves no stray message text behind.
const WA_LINK_WITH_QUERY_RE = new RegExp(`${WA_LINK_RE.source}(?:[?&][^\\s)]*)?`, WA_LINK_RE.flags);

/**
 * Replaces, with `[removed]`, every written form of the given E.164 numbers in `text` (plain, dashed, `0`/`62`/`+62` prefixed, and inside
 * a `wa.me` link). Any other number stays: an office landline in `contactInfo` is data this story keeps (Story 3.6i). The match runs on the
 * normalized text the detector saw (NFKC, zero-width characters out, dashes unified), so a number written with full-width digits or
 * invisible characters is found too; when nothing is removed the original text is returned unchanged. Pure, no library: the numbers it
 * compares are the detector's Indonesian mobile numbers, which the shape comparison covers exactly.
 */
export function removeKnownNumbers(text: string, e164Numbers: readonly string[]): string {
  if (e164Numbers.length === 0) {
    return text;
  }
  return removeNumbers(text, new Set(e164Numbers));
}

/**
 * Replaces every written Indonesian mobile number (and `wa.me` number link) in `text` with `[removed]`, whatever the detector decided
 * about it; office landlines stay (they never match the mobile shape). This is what `contactInfo` gets (Story 12.8 AC 5): a number the
 * detector dropped (a recap, a payment cue, past the cap) is scrubbed from the other fields, so it must not stay here either. Same
 * normalized matching and same "unchanged when nothing is removed" rule as `removeKnownNumbers`.
 */
export function removeIndonesianMobileNumbers(text: string): string {
  return removeNumbers(text, 'all');
}

function removeNumbers(text: string, known: ReadonlySet<string> | 'all'): string {
  const isKnown = (shape: string): boolean => known === 'all' || known.has(shape);
  let removed = 0;
  const replaceIfKnown = (match: string, written: string): string => {
    if (!isKnown(toIndonesianE164Shape(written))) {
      return match;
    }
    removed += 1;
    return REMOVED;
  };
  // The link form first: its number part is then gone before the plain-number pass looks at the text.
  const withoutLinks = normalizeCaption(text).replace(WA_LINK_WITH_QUERY_RE, (match: string, written: string) => {
    const kept = trimWaNumberPart(written);
    if (!isKnown(toIndonesianE164Shape(kept))) {
      return match;
    }
    removed += 1;
    if (kept.length === written.length) {
      return REMOVED; // the whole link, query string included
    }
    // What `trimWaNumberPart` cut off ("500 peserta" after the number) is text, not number: it stays.
    return `${REMOVED}${match.slice(match.indexOf(written) + kept.length)}`;
  });
  const result = withoutLinks.replace(PHONE_RE, (match: string) => replaceIfKnown(match, match));
  return removed === 0 ? text : result;
}
