import type { Page } from '@playwright/test';

/**
 * Network-layer mock of the registration read with several `LINK` options (Story 12.6 Part A), shared by the Playwright specs that cover the
 * sheet of options (CI only; the agent that wrote it never ran a browser). Fictional hosts and labels only (`daftar.contoh.id`, `bit.ly` as the
 * shortener example); nothing reaches the real API. The seeded event is the one the contact section specs use.
 */
export const SHEET_EVENT_PATH = '/en/events/ongoing-culture-fest-2026-2027-fixed';
export const SHEET_OPTION_IDS = [
  'ro_00000000-0000-4000-8000-0000000000a1',
  'ro_00000000-0000-4000-8000-0000000000a2',
  'ro_00000000-0000-4000-8000-0000000000a3',
] as const;

const LONG = 'Early bird registration for the sample night market ' + 'x'.repeat(100);

export interface SheetMockOptions {
  /** One more option, read from an image (low-confidence mark and the link to the original post). */
  lowConfidence?: boolean;
  /** A long fictional label (overflow check). */
  longLabel?: boolean;
}

export async function mockRegistrationSheetApi(page: Page, opts: SheetMockOptions = {}): Promise<void> {
  await page.route('**/api/graphql', async (route) => {
    const body = route.request().postData() ?? '';
    // Only the one operation, by its `query` definition, in a POST: a batched body or another operation that merely mentions the name is left alone.
    if (route.request().method() !== 'POST' || !/query\s+GetRegistrationContactOptions\b/.test(body)) return route.fallback();
    const option = (id: string, label: string | null, destinationHost: string | null, lowConfidence = false) => ({
      __typename: 'RegistrationOptionDescriptor',
      id,
      type: 'LINK',
      label,
      destinationHost,
      lowConfidence,
      maskedPhone: null,
      whatsAppMessage: null,
    });
    return route.fulfill({
      json: {
        data: {
          registrationOptions: [
            option(SHEET_OPTION_IDS[0], opts.longLabel ? LONG : 'Early bird', 'daftar.contoh.id'),
            option(SHEET_OPTION_IDS[1], 'Regular ticket', 'bit.ly'),
            ...(opts.lowConfidence ? [option(SHEET_OPTION_IDS[2], null, 'tiket.contoh.id', true)] : []),
          ],
        },
      },
    });
  });
}
