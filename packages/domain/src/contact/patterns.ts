// Number patterns shared by the detector, the scrub and the removal of known numbers, so there is one definition of "what a written
// Indonesian mobile number or a WhatsApp number link looks like". Global regexes: use them with `matchAll` or `replace` only (both
// restart at index 0), never with `exec` or `test`.

// Indonesian mobile: (+62 | 62 | 0) 8xx then 6-11 more digits; optional space/dash/dot/paren between digits, and optionally a space or
// dash right after the country code ("+62 857-...").
export const PHONE_RE = /(?<![\p{L}\p{N}_+])(?:\(?\+?[ ]?62\)?[ \-.]?|0)8\d(?:[ \-.()]?\d){6,11}(?!\d)/gu;

// wa.me/<digits> (also api.whatsapp.com/send?phone=<digits>). Group invites (chat.whatsapp.com) never match.
export const WA_LINK_RE =
  /(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com\/send\/?\?phone=|web\.whatsapp\.com\/send\?phone=)[/]*([+\d](?=[\d \-.+]{6})(?:[\d\-.+]| (?=\d{3}))*)/giu;

/**
 * The E.164 form of a written Indonesian number by shape alone (no library): `0812...` and `62812...` and `+62 812...` all give
 * `+62812...`. Only for numbers `PHONE_RE` or `WA_LINK_RE` matched; the library-checked form is the detector's.
 */
export function toIndonesianE164Shape(written: string): string {
  const digits = written.replace(/\D/g, '');
  return digits.startsWith('0') ? `+62${digits.slice(1)}` : `+${digits}`;
}
