import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Button, PageContainer, PageHeader } from '@festgrid/ui';
import { Link } from '@/i18n/navigation';
import { buildPageMetadata } from '@/lib/metadata';
import { GO_RETRY_AFTER_HEADER } from '@/features/go/go-response';
import { parseRetryAfterHeader } from '@/features/go/parse-retry-after-header';
import { RateLimitedCountdown } from '@/features/go/RateLimitedCountdown';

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
  const t = await getTranslations({ locale, namespace: 'GoRateLimited' });
  const seconds = parseRetryAfterHeader((await headers()).get(GO_RETRY_AFTER_HEADER));

  return (
    <PageContainer fullWidth={false}>
      <PageHeader title={t('title')} description={t('body')} />
      <RateLimitedCountdown
        seconds={seconds}
        actions={
          <Button asChild size="lg">
            <Link href="/">{t('backToEvents')}</Link>
          </Button>
        }
      />
    </PageContainer>
  );
}
