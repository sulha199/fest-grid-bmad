import { getTranslations } from 'next-intl/server';
import { AppHeader, Button, PageContainer, PageHeader } from '@festgrid/ui';

/**
 * The "link no longer available" content (the same words as the `link-unavailable` page, namespace `GoUnavailable`) for the first-party pages of
 * Story 12.10 part B that must show nothing else when their input is missing, expired, forged or not applicable: no id, no reason, no URL, no number.
 */
export async function UnavailableContent({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'GoUnavailable' });
  return (
    <PageContainer fullWidth={false}>
      <AppHeader />
      <PageHeader title={t('title')} description={t('body')} />
      <Button asChild size="lg">
        <a href={`/${locale}`}>{t('backToEvents')}</a>
      </Button>
    </PageContainer>
  );
}
