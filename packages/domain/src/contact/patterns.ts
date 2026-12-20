// Number patterns shared by the detector, the scrub and the removal of known numbers, so there is one definition of "what a written
// Indonesian mobile number or a WhatsApp number link looks like". Global regexes: use them with `matchAll` or `replace` only (both
// restart at index 0), never with `exec` or `test`.

// Indonesian mobile: (+62 | 62 | 0) 8xx then 6-11 more digits; optional space/dash/dot/paren between digits (a dash or dot may have a space on each side: "0812 - 3456 - 7890"), optionally a space or
// dash right after the country code ("+62 857-...") and the written-out trunk zero ("+62 (0)812 ..."). A dot before the number is fine
// ("Telp.0812-..."): the detector, the scrub and the removal of known numbers all use this one shape.
export const PHONE_RE =
  /(?<![\p{L}\p{N}_+])(?:\(?\+?[ ]?62\)?[ \-.]?(?:\(0\)[ \-.]?)?|0)8\d(?:(?: ?[-.] ?|[ ()])?\d){6,11}(?!\d)/gu;

// wa.me/<digits> (also api.whatsapp.com/send?phone=<digits>). Group invites (chat.whatsapp.com) never match.
export const WA_LINK_RE =
  /(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com\/send\/?\?phone=|web\.whatsapp\.com\/send\?phone=)[/]*([+\d](?=[\d \-.+]{6})(?:[\d\-.+]| (?=\d{3}))*)/giu;

/**
 * The E.164 form of a written Indonesian number by shape alone (no library): `0812...` and `62812...` and `+62 812...` all give
 * `+62812...`. Only for numbers `PHONE_RE` or `WA_LINK_RE` matched; the library-checked form is the detector's.
 */
export function toIndonesianE164Shape(written: string): string {
  const digits = written.replace(/\(0\)/g, '').replace(/\D/g, '');
  return digits.startsWith('0') ? `+62${digits.slice(1)}` : `+${digits}`;
}

/**
 * The part of a `wa.me` number text that can belong to the number. The link patterns let a single space plus three digits continue a
 * number ("wa.me/+62 812 3456 7890"), which also swallows "wa.me/628123456789 500 peserta" or "... 2026". Space-separated groups are dropped
 * from the end while the digits are more than an Indonesian number (`62` + 12 = 14) or any E.164 number (15) can hold. Returns the kept
 * prefix; the caller treats the rest as ordinary text. Pure; used by the detector, the scrub and the removal of known numbers.
 */
export function trimWaNumberPart(part: string): string {
  const groups = part.split(' ');
  const digitCount = (count: number): number => groups.slice(0, count).join('').replace(/\D/g, '').length;
  const maxDigits = part.replace(/^\+/, '').startsWith('62') ? 14 : 15;
  let kept = groups.length;
  while (kept > 1 && digitCount(kept) > maxDigits) {
    kept -= 1;
  }
  return groups.slice(0, kept).join(' ');
}
