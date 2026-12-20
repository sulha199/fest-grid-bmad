import type { RegistrationOptionType } from '@festgrid/shared-types';
import { getDestinationHost } from './select-registration-options.js';
import { classifyDestinationHost, type DestinationKind } from './classify-destination-host.js';

/**
 * What a visitor may read of a registration option (Story 12.3, AD-55 Rule 3, PRD FR131). It has no field that could hold a URL or a
 * number besides the two derived strings: a host and a masked phone.
 */
export interface RegistrationOptionDescriptor {
  /** The opaque public id, `ro_<row uuid>` (`toRegistrationOptionPublicId`). */
  id: string;
  type: RegistrationOptionType;
  /** The stored label, or `null` when it looks like a number or a link (`toSafeRegistrationLabel`). */
  label: string | null;
  destinationHost: string | null;
  /**
   * Whether the destination host hides its target (a shortener or a link hub), derived from `destinationHost` at read time (Story 12.3a).
   * `DIRECT` means "not known to hide its target", never "checked"; a row with no host is `DIRECT`.
   */
  destinationKind: DestinationKind;
  /** For example `+62 8** **** 12`; `null` when the row has no (valid) number. */
  maskedPhone: string | null;
  lowConfidence: boolean;
}

/** A registration option row as read from the database, before the descriptor drops the URL and the number. */
export interface RegistrationOptionRow {
  id: string;
  type: RegistrationOptionType;
  label: string | null;
  url: string | null;
  phoneE164: string | null;
  lowConfidence: boolean;
}

const PUBLIC_ID_PREFIX = 'ro_';
const PUBLIC_ID_PATTERN = /^ro_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const URL_LIKE_PATTERN = /https?:\/\/|www\.|[\p{L}\p{N}-]+\.[a-z]{2,}/iu;
// Any decimal digit of any script (fullwidth digits become ASCII under NFKC; Arabic-Indic and others stay), so a number cannot hide in them.
const LONG_DIGIT_RUN_PATTERN = /\p{Nd}{6,}/u;
// Every separator class, not a fixed list: whitespace, punctuation (dashes of any width, middle dot, ...), symbols (`|`, `+`), marks (keycap and
// variation selectors) and format characters (zero-width space), so digits split by any of them still count as one run.
const DIGIT_SEPARATORS = /[\s\p{P}\p{S}\p{M}\p{Cf}]/gu;

/**
 * The public id of an option: `ro_` plus the lower-case row uuid. The uuid is random, so the id discloses nothing about the option.
 * Story 12.4's `/go/` parses it with `parseRegistrationOptionPublicId`; event-link ids take another prefix.
 */
export function toRegistrationOptionPublicId(uuid: string): string {
  return `${PUBLIC_ID_PREFIX}${uuid.toLowerCase()}`;
}

/** The row uuid of a public id, or `null` for anything that is not exactly the `ro_<lower-case uuid>` form (never a bare uuid or a URL). */
export function parseRegistrationOptionPublicId(id: string): string | null {
  const match = PUBLIC_ID_PATTERN.exec(id);
  return match ? match[1] : null;
}

/**
 * Masks a stored E.164 number: `+` and the first two digits, the third digit, then stars, then the last two digits
 * (`+6280012345678` gives `+62 8** **** 78`). At most five digits show and the middle ones never do. The shape assumes a two-digit country
 * code, as the owner's example does. Not valid E.164 (or no number) gives `null`. Story 12.8 may swap in a library-aware mask behind the
 * same contract.
 */
export function maskPhoneE164(e164: string | null | undefined): string | null {
  if (e164 === null || e164 === undefined || !E164_PATTERN.test(e164)) {
    return null;
  }
  const digits = e164.slice(1);
  return `+${digits.slice(0, 2)} ${digits.charAt(2)}** **** ${digits.slice(-2)}`;
}

/**
 * The label a visitor may see: the stored label trimmed, or `null` when it is empty, contains a URL-like token (a scheme, `www.` or a
 * domain-like word) or holds a run of six or more digits (any script, NFKC-normalised) once spaces and the separators `. - ( ) + / , _ * :`
 * are ignored. Conservative on
 * purpose: a price or a date can become `null` and the client falls back to the type and the host. It is not a phone detector (AD-56's
 * detector is Story 12.8's, which this rule should then call).
 */
export function toSafeRegistrationLabel(label: string | null | undefined): string | null {
  if (label === null || label === undefined) {
    return null;
  }
  const trimmed = label.trim();
  if (trimmed === '' || URL_LIKE_PATTERN.test(trimmed)) {
    return null;
  }
  if (LONG_DIGIT_RUN_PATTERN.test(trimmed.normalize('NFKC').replace(DIGIT_SEPARATORS, ''))) {
    return null;
  }
  return trimmed;
}

/** The safe shape of an option row: opaque id, type, safe label, destination host and kind, masked phone and the confidence flag. */
export function toRegistrationOptionDescriptor(row: RegistrationOptionRow): RegistrationOptionDescriptor {
  // A URL with no host (`mailto:`, `tel:`, `data:`) parses with an empty hostname: that is no host.
  const destinationHost = row.url === null ? null : getDestinationHost(row.url) || null;
  return {
    id: toRegistrationOptionPublicId(row.id),
    type: row.type,
    label: toSafeRegistrationLabel(row.label),
    destinationHost,
    // Derived from the host the descriptor returns, so the host a visitor sees and the kind never disagree.
    destinationKind: classifyDestinationHost(destinationHost),
    maskedPhone: maskPhoneE164(row.phoneE164),
    lowConfidence: row.lowConfidence
  };
}
