import type { DetectedRegistrationPhone } from '../contact/detect-registration-phones.js';
import type { PhoneRegistrationOptionDraft } from './select-registration-options.js';

/** At most this many phone options per event: a list of admin numbers is a pattern, not a registration (Story 12.8, decided at creation). */
export const MAX_REGISTRATION_PHONES_PER_EVENT = 5;

/** The closed label list (the owner decided 2026-11-20 that a label names a role, never a person or text from the post). */
export const REGISTRATION_PHONE_LABELS = { reg: 'Register', cp: 'Contact' } as const;

export interface SelectedRegistrationPhones {
  /** The phone options to store: empty unless the post yields exactly one event (D4). */
  drafts: PhoneRegistrationOptionDraft[];
  /** Every detected number (E.164, not capped, whatever D4 decided): removed from `contactInfo`, because FR133 stores it only in its option. */
  detectedE164: string[];
}

/**
 * Turns the detector's output into phone option drafts (Story 12.8 AC 2, 3). `postEventCount` is the number of events the post yields
 * after the per-post cap; the drafts are attached only when it is exactly 1 (D4). An absent count (the stepped extraction path, which
 * cannot know the final count) attaches none. The type follows the source (`wa-link` gives `WHATSAPP`, `text` gives `PHONE`), the
 * label follows the role, registration numbers come first, and the list is capped at `MAX_REGISTRATION_PHONES_PER_EVENT`.
 */
export function selectRegistrationPhones(
  detected: readonly DetectedRegistrationPhone[],
  options: { postEventCount?: number }
): SelectedRegistrationPhones {
  const detectedE164 = [...new Set(detected.map((phone) => phone.e164))];
  if (options.postEventCount !== 1) {
    return { drafts: [], detectedE164 };
  }
  const ordered = [...detected.filter((phone) => phone.role === 'reg'), ...detected.filter((phone) => phone.role === 'cp')];
  const drafts: PhoneRegistrationOptionDraft[] = ordered.slice(0, MAX_REGISTRATION_PHONES_PER_EVENT).map((phone) => ({
    type: phone.source === 'wa-link' ? 'WHATSAPP' : 'PHONE',
    phoneE164: phone.e164,
    url: null,
    label: REGISTRATION_PHONE_LABELS[phone.role],
    source: 'CAPTION',
    lowConfidence: false
  }));
  return { drafts, detectedE164 };
}
