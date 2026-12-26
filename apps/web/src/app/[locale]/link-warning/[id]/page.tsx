import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { TriangleAlert } from 'lucide-react';
import { classifyOutboundHost, parseOutboundLinkId } from '@festgrid/domain/events';
import { AppHeader, Button, PageContainer, PageHeader } from '@festgrid/ui';
import { Link } from '@/i18n/navigation';
import { buildPageMetadata } from '@/lib/metadata';
import { resolveOutboundLinkViaApi } from '@/features/go/resolve-outbound-link';
import { toRegistrationMessageLocale } from '@/features/go/to-registration-message-locale';
import { UnavailableContent } from '@/features/go/UnavailableContent';
import { RateLimitedContent } from '@/features/go/RateLimitedContent';
import { CheckFailedContent } from '@/features/go/CheckFailedContent';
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

type WarningState = { kind: 'warn'; href: string } | { kind: 'unavailable' } | { kind: 'rate-limited'; seconds: number | null } | { kind: 'check-failed' };

/**
 * What this page shows. A `rate-limited` second resolve shows the calm wait content and a `failed` one the "could not check" content (a check that
 * could not be made is neither "no longer available" nor a limit to hide); everything else that is not an UNLISTED `https:` answer is unavailable.
 */
async function resolveWarningState(id: string, locale: string): Promise<WarningState> {
  if (parseOutboundLinkId(id) === null) {
    return { kind: 'unavailable' };
  }
  const incomingHeaders = (await headers()) as unknown as Headers;
  const result = await resolveOutboundLinkViaApi(id, { incomingHeaders, locale: toRegistrationMessageLocale(locale as GoLocale) });
  if (result.kind === 'rate-limited') {
    return { kind: 'rate-limited', seconds: result.retryAfterSeconds };
  }
  if (result.kind === 'failed') {
    return { kind: 'check-failed' };
  }
  if (result.kind !== 'redirect' || classifyOutboundHost(result.url) !== 'UNLISTED') {
    return { kind: 'unavailable' };
  }
  try {
    const parsed = new URL(result.url);
    return parsed.protocol === 'https:' ? { kind: 'warn', href: parsed.href } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export default async function LinkWarningPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const state = await resolveWarningState(id, locale);
  if (state.kind === 'rate-limited') {
    return await RateLimitedContent({ locale, seconds: state.seconds });
  }
  if (state.kind === 'check-failed') {
    return await CheckFailedContent({ locale });
  }
  if (state.kind !== 'warn') {
    return await UnavailableContent({ locale });
  }
  const { href } = state;
  const host = new URL(href).hostname;
  const t = await getTranslations({ locale, namespace: 'GoWarning' });
  const bodyId = 'link-warning-body';
  // Equal weight (owner answer 20): the same variant, size and width for both controls.
  const equalButton = 'h-auto min-h-11 w-full whitespace-normal break-all sm:flex-1';

  return (
    <PageContainer fullWidth={false}>
      <AppHeader />
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <TriangleAlert aria-hidden="true" className="mt-1 size-7 shrink-0 text-muted-foreground" />
          <PageHeader title={t('title')} />
        </div>
        <p id={bodyId} className="text-foreground">
          {t('body')}
        </p>
        <dl className="flex flex-col gap-2">
          <dt className="text-sm text-muted-foreground">{t('siteLabel')}</dt>
          <dd dir="ltr" className="break-all font-semibold">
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
