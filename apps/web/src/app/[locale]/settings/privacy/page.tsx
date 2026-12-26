import { Suspense } from 'react';
import { RouteLoader } from '@festgrid/ui';
import { getTranslations } from 'next-intl/server';

export const dynamic = 'force-dynamic';
import { buildPageMetadata } from '@/lib/metadata';
import { PrivacyContent } from './privacy-content';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const resolvedParams = await params;
  const t = await getTranslations({ locale: resolvedParams.locale, namespace: 'Metadata' });

  return buildPageMetadata({
    title: t('privacySettingsTitle'),
    description: t('privacySettingsDescription'),
  });
}

// Story 15.3 (AC 11): open to every signed-in user, no role. A signed-out visitor gets the shared sign-in popup from `PrivacyContent`.
export default function PrivacySettingsPage() {
  return (
    <Suspense fallback={<RouteLoader />}>
      <PrivacyContent />
    </Suspense>
  );
}
