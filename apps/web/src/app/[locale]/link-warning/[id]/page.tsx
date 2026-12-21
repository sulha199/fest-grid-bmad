import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { TriangleAlert } from 'lucide-react';
import { classifyOutboundHost, parseOutboundLinkId } from '@festgrid/domain/events';
import { Button, PageContainer } from '@festgrid/ui';
import { Link } from '@/i18n/navigation';
import { buildPageMetadata } from '@/lib/metadata';
import { resolveOutboundLinkViaApi } from '@/features/go/resolve-outbound-link';
import { toRegistrationMessageLocale } from '@/features/go/to-registration-message-locale';
import { UnavailableContent } from '@/features/go/UnavailableContent';
import type { GoLocale } from '@/features/go/resolve-go-locale';

/**
 * The first-party warning step for a link to a site that is not on the allow list (Story 12.10 part B, B15, U7, owner answers 14 to 16, 20, 21).
 * `/go/{id}` reaches it by a 302 with the id only: the destination is NEVER in this page's address. The page resolves the id again server-side with
 * the visitor's headers, and shows the warning only for a `REDIRECT` to an absolute `https:` URL on an UNLISTED host; every other answer renders the
 * unavailable content (never a redirect, never a URL). Nothing is decided for the visitor: both controls have the same variant, size and width, no
 * autofocus, no timer, no automatic redirect, and the page never says a listed site is safe. No log line, no analytics. The one destination-bearing
 * anchor is "Continue", built only from the resolved URL after the `https:` re-check (exempt by name in `outbound-link-warning.ratchet.test.ts`).
 */

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return {
    ...buildPageMetadata({ title: t('goWarningTitle'), description: t('goWarningDescription') }),
    robots: { index: false, follow: false },
  };
}

/** The `https:` URL to warn about, or null when this page must show the unavailable content. */
async function resolveWarningUrl(id: string, locale: string): Promise<string | null> {
  if (parseOutboundLinkId(id) === null) {
    return null;
  }
  const incomingHeaders = (await headers()) as unknown as Headers;
  const result = await resolveOutboundLinkViaApi(id, { incomingHeaders, locale: toRegistrationMessageLocale(locale as GoLocale) });
  if (result.kind !== 'redirect' || classifyOutboundHost(result.url) !== 'UNLISTED') {
    return null;
  }
  try {
    const parsed = new URL(result.url);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export default async function LinkWarningPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const href = await resolveWarningUrl(id, locale);
  if (href === null) {
    return await UnavailableContent({ locale });
  }
  const host = new URL(href).hostname;
  const t = await getTranslations({ locale, namespace: 'GoWarning' });
  const bodyId = 'link-warning-body';
  // Equal weight (owner answer 20): the same variant, size and width for both controls.
  const equalButton = 'h-auto min-h-11 w-full whitespace-normal break-all sm:flex-1';

  return (
    <PageContainer fullWidth={false}>
      <div className="flex flex-col gap-4">
        <h1 className="flex items-center gap-2 text-3xl font-bold">
          <TriangleAlert aria-hidden="true" className="size-7 shrink-0 text-muted-foreground" />
          {t('title')}
        </h1>
        <p id={bodyId} className="text-foreground">
          {t('body')}
        </p>
        <dl className="flex flex-col gap-2">
          <dt className="text-sm text-muted-foreground">{t('siteLabel')}</dt>
          <dd dir="ltr" className="font-semibold">
            {host}
          </dd>
          <dt className="text-sm text-muted-foreground">{t('addressLabel')}</dt>
          <dd dir="ltr" className="break-all rounded-md border bg-muted p-3 text-sm text-foreground">
            {href}
          </dd>
        </dl>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" size="lg" className={equalButton}>
            <Link href="/">{t('backToEvents')}</Link>
          </Button>
          <Button asChild variant="outline" size="lg" className={equalButton}>
            <a href={href} rel="noopener noreferrer" aria-describedby={bodyId}>
              {t('continue', { host })}
            </a>
          </Button>
        </div>
      </div>
    </PageContainer>
  );
}
