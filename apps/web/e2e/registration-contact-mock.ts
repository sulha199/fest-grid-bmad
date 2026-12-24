import type { Page } from '@playwright/test';

/**
 * Network-layer mock of the two registration-contact operations (Story 12.10 part B), shared by the Playwright specs that cover the contact
 * section (CI only; the agent that wrote it never ran a browser). Fictional number, fictional message; nothing reaches the real API.
 */
export const CONTACT_EVENT_PATH = '/en/events/ongoing-culture-fest-2026-2027-fixed';
export const CONTACT_NUMBER = '+62800000001';
export const CONTACT_MESSAGE = 'Hello, I would like to register for this event. Could you share the details? Thank you.';
export const CONTACT_WHATSAPP_ID = 'ro_00000000-0000-4000-8000-000000000001';
export const CONTACT_PHONE_ID = 'ro_00000000-0000-4000-8000-000000000002';

export interface ContactMockOptions {
  reveal?: 'REVEALED' | 'RATE_LIMITED';
  /** Delays the descriptor answer, so the section appears late (layout check). */
  delayMs?: number;
  /** Delays the reveal answer, so the busy state can be observed. */
  revealDelayMs?: number;
  /**
   * A long fictional message and a long masked number (overflow check). The labels stay `Register` and `Contact`: the first row must stay the
   * main row (mark chip, mint icon, yellow action), which is the widest variant, and the label is not rendered anyway.
   */
  longContent?: boolean;
}

const LONG_MASK = '+62 8** **** ' + '** '.repeat(24) + '01';
const LONG = 'Registration and enquiries desk for the sample night market organizers ' + 'x'.repeat(120);

export async function mockContactApi(page: Page, opts: ContactMockOptions = {}): Promise<void> {
  const reveal = opts.reveal ?? 'REVEALED';
  await page.route('**/api/graphql', async (route) => {
    const body = route.request().postData() ?? '';
    if (/GetRegistrationContactOptions/.test(body)) {
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      return route.fulfill({
        json: {
          data: {
            registrationOptions: [
              {
                __typename: 'RegistrationOptionDescriptor',
                id: CONTACT_WHATSAPP_ID,
                type: 'WHATSAPP',
                label: 'Register',
                maskedPhone: opts.longContent ? LONG_MASK : '+62 8** **** 01',
                whatsAppMessage: opts.longContent ? `${CONTACT_MESSAGE} ${LONG}` : CONTACT_MESSAGE,
              },
              {
                __typename: 'RegistrationOptionDescriptor',
                id: CONTACT_PHONE_ID,
                type: 'PHONE',
                label: 'Contact',
                maskedPhone: opts.longContent ? LONG_MASK : '+62 8** **** 01',
                whatsAppMessage: null,
              },
            ],
          },
        },
      });
    }
    if (/RevealRegistrationContact/.test(body)) {
      if (opts.revealDelayMs) await new Promise((r) => setTimeout(r, opts.revealDelayMs));
      return route.fulfill({
        json: {
          data: {
            revealRegistrationContact:
              reveal === 'REVEALED'
                ? { __typename: 'RegistrationContactReveal', outcome: 'REVEALED', phoneE164: CONTACT_NUMBER, retryAfterSeconds: null }
                : { __typename: 'RegistrationContactReveal', outcome: 'RATE_LIMITED', phoneE164: null, retryAfterSeconds: 90 },
          },
        },
      });
    }
    return route.fallback();
  });
}
