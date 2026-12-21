import { getTranslations } from 'next-intl/server';
import { Button, PageContainer, PageHeader } from '@festgrid/ui';
import { Link } from '@/i18n/navigation';

/**
 * The "link no longer available" content (the same words as the `link-unavailable` page, namespace `GoUnavailable`) for the first-party pages of
 * Story 12.10 part B that must show nothing else when their input is missing, expired, forged or not applicable: no id, no reason, no URL, no number.
 */
export async function UnavailableContent({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'GoUnavailable' });
  return (
    <PageContainer fullWidth={false}>
      <PageHeader title={t('title')} description={t('body')} />
      <Button asChild size="lg">
        <Link href="/">{t('backToEvents')}</Link>
      </Button>
    </PageContainer>
  );
}
