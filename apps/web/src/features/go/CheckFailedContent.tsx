import { getTranslations } from 'next-intl/server';
import { Button, PageContainer, PageHeader } from '@festgrid/ui';
import { Link } from '@/i18n/navigation';
import { RateLimitedCountdown } from './RateLimitedCountdown';

/**
 * The warning page's content when its own second resolve FAILED (network, timeout, GraphQL error): a check that could not be made is not "this link
 * is gone" (Story 12.10 part B, B7 spirit). It says the check could not be made, offers "Try again" (the countdown with no time: "try again in a
 * while") and the way back. A page cannot set a 503 status in the App Router; the words and the retry control carry the meaning. No id, no URL.
 */
export async function CheckFailedContent({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'GoWarning' });
  const r = await getTranslations({ locale, namespace: 'GoRateLimited' });
  return (
    <PageContainer fullWidth={false}>
      <PageHeader title={t('checkFailedTitle')} description={t('checkFailedBody')} />
      <RateLimitedCountdown
        seconds={null}
        actions={
          <Button asChild size="lg">
            <Link href="/">{r('backToEvents')}</Link>
          </Button>
        }
      />
    </PageContainer>
  );
}
