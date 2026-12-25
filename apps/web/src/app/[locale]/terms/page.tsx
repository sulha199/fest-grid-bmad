import { buildLegalMetadata, renderLegalPage } from '@/features/legal/legal-page';

export const dynamic = 'force-static';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return buildLegalMetadata('terms', (await params).locale);
}

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  return renderLegalPage('terms', (await params).locale);
}
