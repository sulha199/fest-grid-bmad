import { getTranslations } from 'next-intl/server';
import { AppHeader, Button, PageContainer, PageHeader } from '@festgrid/ui';
import { RateLimitedCountdown } from './RateLimitedCountdown';

/**
 * The calm "please wait a little" content (namespace `GoRateLimited`, Story 12.10 part B, U5), shared by the `link-rate-limited` page and by
 * the warning page when its own second resolve is rate-limited. `seconds` is an integer from 1 to 86 400, or null (no countdown, "try again in
 * a while"). Never red, never `role="alert"`, never echoes an id.
 */
export async function RateLimitedContent({ locale, seconds }: { locale: string; seconds: number | null }) {
  const t = await getTranslations({ locale, namespace: 'GoRateLimited' });
  return (
    <PageContainer fullWidth={false}>
      <AppHeader />
      <PageHeader title={t('title')} description={t('body')} />
      <RateLimitedCountdown
        seconds={seconds}
        actions={
          <Button asChild size="lg">
            <a href={`/${locale}`}>{t('backToEvents')}</a>
          </Button>
        }
      />
    </PageContainer>
  );
}
