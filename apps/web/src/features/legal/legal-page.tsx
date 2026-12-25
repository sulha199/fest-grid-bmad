import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { buildPageMetadata } from '@/lib/metadata';
import { LegalDocumentView } from './legal-document-view';
import { loadLegalDocument, type LegalDocumentName, type LegalLocale } from './load-legal-document';

const INTL_TAGS: Record<LegalLocale, string> = { en: 'en-US', id: 'id-ID' };

function toLegalLocale(locale: string): LegalLocale {
  const known = routing.locales.find((candidate) => candidate === locale);
  if (!known) notFound();
  return known;
}

export async function buildLegalMetadata(name: LegalDocumentName, locale: string) {
  const t = await getTranslations({ locale: toLegalLocale(locale), namespace: 'Metadata' });
  return buildPageMetadata({ title: t(`${name}Title`), description: t(`${name}Description`) });
}

/** The body of the `/terms` and `/privacy` pages: public, no sign-in, no client data. */
export async function renderLegalPage(name: LegalDocumentName, requestedLocale: string) {
  const locale = toLegalLocale(requestedLocale);
  setRequestLocale(locale);
  const [document, t] = await Promise.all([loadLegalDocument(name, locale), getTranslations({ locale, namespace: 'Legal' })]);
  const date = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${document.lastUpdated}T00:00:00Z`),
  );

  return <LegalDocumentView title={document.title} lastUpdatedText={t('lastUpdated', { date })} body={document.body} />;
}
