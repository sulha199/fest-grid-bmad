import { scrubContactData } from '../contact/scrub-contact-data.js';
import { cutText } from './cut-text.js';

/**
 * The WhatsApp message and the contact destinations of Story 12.10 (AD-57, readiness G1-4). The server composes the text from the event
 * name and a closed locale; the client never passes text, so the preview (the descriptor's `whatsAppMessage`) and `/go/` (the `text`
 * parameter of the `wa.me` link) are built by the same function and cannot differ. Pure: no database, no environment.
 */

export const REGISTRATION_MESSAGE_LOCALES = ['EN', 'ID'] as const;
export type RegistrationMessageLocale = (typeof REGISTRATION_MESSAGE_LOCALES)[number];

export const REGISTRATION_MESSAGE_NAME_MAX_LENGTH = 80;

const WITH_NAME: Record<RegistrationMessageLocale, (name: string) => string> = {
  ID: (name) => `Halo, saya ingin mendaftar untuk acara "${name}". Boleh minta informasinya? Terima kasih.`,
  EN: (name) => `Hello, I would like to register for "${name}". Could you share the details? Thank you.`
};

const WITHOUT_NAME: Record<RegistrationMessageLocale, string> = {
  ID: 'Halo, saya ingin mendaftar untuk acara ini. Boleh minta informasinya? Terima kasih.',
  EN: 'Hello, I would like to register for this event. Could you share the details? Thank you.'
};

// Control (Cc) and format (Cf: bidi overrides, zero-width, isolates) characters: an invisible or spoofed name must not enter the message.
const CONTROL_CHARACTER = /[\p{Cc}\p{Cf}]/u;
const WHITESPACE_RUN = /[\s\u0085]+/gu;
// A URL or a bare domain in a name: `scrubContactData` finds e-mails, numbers and WhatsApp URLs, not an ordinary link.
const URL_LIKE = /(?:https?:\/\/|www\.)\S|[\p{L}\p{N}-]\.(?:com|net|org|id|me|link|co|io|app|xyz|site|online|ly|gl)(?![\p{L}\p{N}])/iu;

/** The event name as it may stand inside the message, or `null` when the generic text must be used. */
function toSafeName(eventName: string): string | null {
  // Line breaks and tabs are ordinary whitespace in a scraped name: collapse them first, then refuse what is still a control character.
  const collapsed = eventName.replace(WHITESPACE_RUN, ' ').trim();
  if (CONTROL_CHARACTER.test(collapsed) || collapsed === '' || URL_LIKE.test(collapsed) || scrubContactData(collapsed).removed > 0) {
    return null;
  }
  const quoted = collapsed.replace(/"/g, "'");
  return quoted.length > REGISTRATION_MESSAGE_NAME_MAX_LENGTH
    ? `${cutText(quoted, REGISTRATION_MESSAGE_NAME_MAX_LENGTH).trimEnd()}…`
    : quoted;
}

/** The message a visitor sends to the organizer. A name that carries contact data, is empty or holds control characters is left out. */
export function composeWhatsAppMessage(input: { locale: RegistrationMessageLocale; eventName: string }): string {
  const name = toSafeName(input.eventName);
  return name === null ? WITHOUT_NAME[input.locale] : WITH_NAME[input.locale](name);
}

/**
 * The ONE definition of a strict E.164 number (`+`, 8 to 15 digits, no leading zero). The reveal path (API destinations, the web reveal hook,
 * the `/go/` re-check, the signed call token, the revealed block) all use this, never a copy (Story 12.10 review patch).
 */
export const E164_PHONE_PATTERN = /^\+[1-9][0-9]{7,14}$/;

export function isE164Phone(value: unknown): value is string {
  return typeof value === 'string' && E164_PHONE_PATTERN.test(value);
}

/** `https://wa.me/<digits>?text=<encoded message>`, or `null` when the value is not an E.164 number. */
export function buildWhatsAppDestination(phoneE164: string, message: string): string | null {
  return isE164Phone(phoneE164) ? `https://wa.me/${phoneE164.slice(1)}?text=${encodeURIComponent(message)}` : null;
}

/** `tel:<E.164>`, or `null` when the value is not an E.164 number. */
export function buildPhoneDestination(phoneE164: string): string | null {
  return isE164Phone(phoneE164) ? `tel:${phoneE164}` : null;
}
