import React from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../locales/en.json';
import idMessages from '../../locales/id.json';
import { signGoCallToken } from '../features/go/go-call-token';
import RateLimitedPage from '../app/[locale]/link-rate-limited/page';
import CallPage from '../app/[locale]/link-call/page';
import WarningPage from '../app/[locale]/link-warning/[id]/page';

/**
 * Story 12.10 part B (B7.7): the three first-party pages of `/go/` rendered with the REAL EN and ID messages, for the three accessibility suites
 * (axe, keyboard, screen reader). The suites that import this file mock `next/headers`, `next-intl/server`, `@/i18n/navigation` and the API call
 * with the helpers below. Fictional fixtures only.
 */
export const MESSAGES = { en: enMessages, id: idMessages } as const;
export const GO_TEST_SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
export const GO_TEST_PHONE = '+62800000001';
export const GO_TEST_ID = 'ro_123e4567-e89b-42d3-a456-426614174000';
export const GO_TEST_URL = `https://example.test/${'a-very-long-path-segment-'.repeat(12)}?ref=sample`;

/** What the mocked `resolveOutboundLinkViaApi` answers; `renderGoPage` sets it from the page kind. */
export const goApi: { result: unknown } = { result: { kind: 'redirect', url: GO_TEST_URL } };

export const goHeaders: { retryAfter: string | null; call: string | null } = { retryAfter: '754', call: null };

export function goHeadersObject(): Headers {
  const headers = new Headers();
  if (goHeaders.retryAfter !== null) headers.set('x-festgrid-go-retry-after', goHeaders.retryAfter);
  if (goHeaders.call !== null) headers.set('x-festgrid-go-call', goHeaders.call);
  return headers;
}

export function serverTranslations({ locale, namespace }: { locale: 'en' | 'id'; namespace: string }) {
  const messages = (MESSAGES[locale] as unknown as Record<string, Record<string, string>>)[namespace];
  return (key: string, values?: Record<string, string>) => (values ? messages[key].replace('{host}', values.host) : messages[key]);
}

/** `warning-rate-limited`: the warning page's second resolve was refused by the budget; `check-failed`: that second resolve failed. */
export type GoPageKind = 'rate-limited' | 'call' | 'warning' | 'warning-rate-limited' | 'check-failed';

export async function renderGoPage(kind: GoPageKind, locale: 'en' | 'id'): Promise<RenderResult> {
  goApi.result =
    kind === 'warning-rate-limited'
      ? { kind: 'rate-limited', retryAfterSeconds: 754 }
      : kind === 'check-failed'
        ? { kind: 'failed', reason: 'network' }
        : { kind: 'redirect', url: GO_TEST_URL };
  if (kind === 'call') {
    process.env.GRAPHQL_PROXY_SECRET = GO_TEST_SECRET;
    goHeaders.call = signGoCallToken(GO_TEST_PHONE, GO_TEST_SECRET, Date.now());
  }
  const element =
    kind === 'rate-limited'
      ? await RateLimitedPage({ params: Promise.resolve({ locale }) })
      : kind === 'call'
        ? await CallPage({ params: Promise.resolve({ locale }) })
        : await WarningPage({ params: Promise.resolve({ locale, id: GO_TEST_ID }) });
  return render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      {element}
    </NextIntlClientProvider>,
  );
}
