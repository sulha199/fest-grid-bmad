/**
 * Story 11.13 (AD-58 Rule 2, FR136 item 7): a registration row that is a call for tenants, booths, vendors, sponsors or UMKM is not a
 * participant registration, so its end date must never pose as the event's date. Whole word, case-insensitive: `sponsorship` and `booths`
 * do not match. Pure and dependency-free.
 */
const VENDOR_REGISTRATION_WORD_RE = /\b(?:tenant|booth|vendor|sponsor|umkm)\b/i;

/** True when the title contains `tenant`, `booth`, `vendor`, `sponsor` or `UMKM` as a whole word. A null title is not a vendor title. */
export function isVendorRegistrationTitle(title: string | null): boolean {
  return title !== null && VENDOR_REGISTRATION_WORD_RE.test(title);
}
