import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AppHeader, Button, PageContainer, PageHeader } from '@festgrid/ui';
import { buildPageMetadata } from '@/lib/metadata';

/**
 * The first-party "link no longer available" page (Story 12.4 part B, AD-57 Rule 1, PRD FR132). The `/go/[id]` route handler cannot render a
 * page itself, so it fetches this one from its own origin and answers it with status 404 or 503 and `X-Robots-Tag: noindex`. It never echoes
 * the id or a reason: an unknown, expired, blocked and removed link all read the same (no oracle). One `h1`, one focusable action.
 */

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return {
    ...buildPageMetadata({ title: t('goUnavailableTitle'), description: t('goUnavailableDescription') }),
    robots: { index: false, follow: false },
  };
}

export default async function LinkUnavailablePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'GoUnavailable' });

  return (
    <PageContainer fullWidth={false}>
      <AppHeader />
      <PageHeader title={t('title')} description={t('body')} />
      <Button asChild>
        <a href={`/${locale}`}>{t('backToEvents')}</a>
      </Button>
    </PageContainer>
  );
}
