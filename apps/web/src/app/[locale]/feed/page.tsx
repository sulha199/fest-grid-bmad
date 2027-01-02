import { Suspense } from 'react';
import { RouteLoader } from '@festgrid/ui';
import { getTranslations } from 'next-intl/server';

export const dynamic = 'force-dynamic';
import { buildPageMetadata } from '@/lib/metadata';
import { FeedContent } from './feed-content';
import { ModeratorGate } from '@/features/auth/moderator-gate';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const resolvedParams = await params;
  const t = await getTranslations({ locale: resolvedParams.locale, namespace: 'Metadata' });

  return buildPageMetadata({
    title: t('feedTitle'),
    description: t('feedDescription'),
  });
}

export default function FeedPage() {
  return (
    <Suspense fallback={<RouteLoader />}>
      {/* Story 16.12 (AD-75 rule 2): a gate on the page. FeedContent mounts, and so fetches, for a moderator only. */}
      <ModeratorGate>
        <FeedContent />
      </ModeratorGate>
    </Suspense>
  );
}
