import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AppHeader, Button, PageContainer, PageHeader } from '@festgrid/ui';
import { buildPageMetadata } from '@/lib/metadata';
import { GO_CALL_HEADER, verifyGoCallToken } from '@/features/go/go-call-token';
import { CallNumberBlock } from '@/features/go/CallNumberBlock';
import { UnavailableContent } from '@/features/go/UnavailableContent';

/**
 * The first-party "Call the organizer" page (Story 12.10 part B, B9, owner answers 5 and 17, U6). The `/go/[id]` route serves its HTML IN PLACE at
 * the `/go/{id}` address for a `tel:` answer (no redirect, no second API call: that request already spent its slot). It has no id and no number in its
 * path and reads ONE input: the signed, 30-second token in the internal header `x-festgrid-go-call` that the route sets on its own fetch (made and
 * checked by `go-call-token.ts` with a key derived from `GRAPHQL_PROXY_SECRET`). Nothing from the visitor's request (query, cookie, other headers)
 * is read, so a client cannot fake or leak it; a missing, expired, malformed or forged token renders the unavailable content (without the `data-go-call-ready` marker, so the route answers 503 and not a quiet 200). The number is never
 * in the title, a meta tag, a heading or an `aria-label`; the page is `noindex`.
 */

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return {
    ...buildPageMetadata({ title: t('goCallTitle'), description: t('goCallDescription') }),
    robots: { index: false, follow: false },
  };
}

export default async function LinkCallPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const token = (await headers()).get(GO_CALL_HEADER);
  const phoneE164 = verifyGoCallToken(token, process.env.GRAPHQL_PROXY_SECRET, Date.now());
  if (phoneE164 === null) {
    return await UnavailableContent({ locale });
  }
  const t = await getTranslations({ locale, namespace: 'GoCall' });
  const contact = await getTranslations({ locale, namespace: 'RegistrationContact' });

  return (
    <PageContainer fullWidth={false}>
      <AppHeader />
      <div className="flex flex-col gap-4" data-go-call-ready="true">
        <PageHeader title={t('title')} description={t('body')} />
        <CallNumberBlock
          phoneE164={phoneE164}
          labels={{
            phoneNumberLabel: contact('phoneNumberLabel'),
            copyNumber: contact('copyNumber'),
            copied: contact('copied'),
            copyFailed: contact('copyFailed'),
            callAction: contact('callAction'),
            hideNumber: contact('hideNumber'),
            invalidNumber: contact('revealError'),
          }}
        />
        <div>
          <Button asChild variant="outline" size="lg">
            <a href={`/${locale}`}>{t('backToEvents')}</a>
          </Button>
        </div>
      </div>
    </PageContainer>
  );
}
