const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

/**
 * Masks a stored E.164 number: `+` and the first two digits, the third digit, then stars, then the last two digits
 * (`+6280012345678` gives `+62 8** **** 78`). At most five digits show and the middle ones never do. The shape assumes a two-digit country
 * code, as the owner's example does. Not valid E.164 (or no number) gives `null`. A library-aware mask could replace this one behind the same
 * contract (Story 12.8 kept this one: only Indonesian `+62` numbers are stored).
 */
export function maskPhoneE164(e164: string | null | undefined): string | null {
  if (e164 === null || e164 === undefined || !E164_PATTERN.test(e164)) {
    return null;
  }
  const digits = e164.slice(1);
  return `+${digits.slice(0, 2)} ${digits.charAt(2)}** **** ${digits.slice(-2)}`;
}
