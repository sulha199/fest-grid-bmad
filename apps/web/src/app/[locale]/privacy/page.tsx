import { buildLegalMetadata, renderLegalPage } from '@/features/legal/legal-page';

export const dynamic = 'force-static';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return buildLegalMetadata('privacy', (await params).locale);
}

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  return renderLegalPage('privacy', (await params).locale);
}
