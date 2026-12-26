import { getTranslations } from 'next-intl/server';
import { AppHeader, Button, PageContainer, PageHeader } from '@festgrid/ui';
import { RateLimitedCountdown } from './RateLimitedCountdown';

/** A short fixed wait before "Try again" (each retry reloads the warning page and spends a budget slot, so there is no instant retry). */
export const CHECK_FAILED_WAIT_SECONDS = 10;

/**
 * The warning page's content when its own second resolve FAILED (network, timeout, GraphQL error): a check that could not be made is not "this link
 * is gone" (Story 12.10 part B, B7 spirit). It says the check could not be made, offers "Try again" (after a short fixed wait, with its own wording) and the way back. A page cannot set a 503 status in the App Router; the words and the retry control carry the meaning. No id, no URL.
 */
export async function CheckFailedContent({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'GoWarning' });
  const r = await getTranslations({ locale, namespace: 'GoRateLimited' });
  return (
    <PageContainer fullWidth={false}>
      <AppHeader />
      <PageHeader title={t('checkFailedTitle')} description={t('checkFailedBody')} />
      <RateLimitedCountdown
        variant="checkFailed"
        seconds={CHECK_FAILED_WAIT_SECONDS}
        actions={
          <Button asChild size="lg">
            <a href={`/${locale}`}>{r('backToEvents')}</a>
          </Button>
        }
      />
    </PageContainer>
  );
}
