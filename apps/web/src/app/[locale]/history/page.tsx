import { Suspense } from 'react';
import { RouteLoader } from '@festgrid/ui';
import { getTranslations } from 'next-intl/server';

export const dynamic = 'force-dynamic';
import { buildPageMetadata } from '@/lib/metadata';
import { HistoryContent } from './history-content';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const resolvedParams = await params;
  const t = await getTranslations({ locale: resolvedParams.locale, namespace: 'Metadata' });

  return buildPageMetadata({
    title: t('historyTitle'),
    description: t('historyDescription'),
  });
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<RouteLoader />}>
      <HistoryContent />
    </Suspense>
  );
}
