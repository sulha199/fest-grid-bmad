import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildPageMetadata } from '@/lib/metadata';
import { GO_RETRY_AFTER_HEADER } from '@/features/go/go-response';
import { parseRetryAfterHeader } from '@/features/go/parse-retry-after-header';
import { RateLimitedContent } from '@/features/go/RateLimitedContent';

/**
 * The first-party "please wait a little" page (Story 12.10 part B, B7, U5). The `/go/[id]` route answers 429 with this page's HTML, fetched from
 * its own origin; the wait reaches it in ONE internal header the route sets (an integer from 1 to 86 400, else no countdown). It carries nothing
 * secret: a visitor who sends it to this address can only change their own display. Calm by design: no `role="alert"`, never red, never the words
 * "error", "failed" or "blocked", and it never echoes the id.
 */

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return {
    ...buildPageMetadata({ title: t('goRateLimitedTitle'), description: t('goRateLimitedDescription') }),
    robots: { index: false, follow: false },
  };
}

export default async function LinkRateLimitedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const seconds = parseRetryAfterHeader((await headers()).get(GO_RETRY_AFTER_HEADER));
  return await RateLimitedContent({ locale, seconds });
}
