import { ReactNode } from 'react';
import localFont from 'next/font/local';
import '../globals.css';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { QueryProvider } from '@/components/providers/query-provider';
import { AuthSessionProvider } from '@/components/providers/auth-session-provider';
import { LoginPromptProvider } from '@/components/providers/login-prompt-provider';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { PostHogProvider } from '@festgrid/analytics';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale, getTranslations } from 'next-intl/server';
import { LocationNotSpecifiedProvider } from '@/components/providers/location-not-specified-provider';
import { ViewerCoordinateStoreProvider } from '@/components/providers/viewer-coordinate-provider';
import { routing } from '../../i18n/routing';
import { ScopedLocaleProvider, SoftDeleteToaster } from '@festgrid/ui';
import { AppShellWrapper } from '@/components/layout/AppShellWrapper';
import { buildPageMetadata } from '@/lib/metadata';
import { ConsentGate } from '@/features/consent/consent-gate';
import { AnalyticsConsentBanner } from '@/features/analytics-consent/analytics-consent-banner';
import { JobAnnouncerProvider } from '@/features/jobs/job-announcer-provider';

// Neobrutalist theme fonts (tailwind.config.ts: `font-sans` and `font-mono`). Self-hosted variable fonts (SIL OFL, Latin subset,
// weights 500-700) instead of `next/font/google`: CI's `next build` failed in the Google font loader when Google served
// extension-less font URLs to the runner ("Cannot read properties of null (reading '1')"), and a build must not depend on a font CDN.
const spaceGrotesk = localFont({
  src: './../fonts/SpaceGrotesk-latin-variable.woff2',
  weight: '500 700',
  display: 'swap',
  variable: '--font-space-grotesk',
});
const jetbrainsMono = localFont({
  src: './../fonts/JetBrainsMono-latin-variable.woff2',
  weight: '500 700',
  display: 'swap',
  variable: '--font-jetbrains-mono',
});

export async function generateMetadata({ params }: { params: Promise<{ locale: string }>; children?: ReactNode; modal?: ReactNode }) {
  const resolvedParams = await params;
  const t = await getTranslations({ locale: resolvedParams.locale, namespace: 'Metadata' });

  return {
    ...buildPageMetadata({
      title: t('defaultTitle'),
      description: t('defaultDescription'),
    }),
    // Google Search Console ownership proof. Public by design; removing it can drop the verification.
    verification: { google: 'KsElK4CTNooBstld9hgAtnTC2ABQbT5BdxXC2cS9RXs' },
  };
}

export function generateStaticParams() {
  return routing.locales.map((locale: string) => ({ locale }));
}

const localeDirectionMap: Record<string, 'ltr' | 'rtl'> = {
  en: 'ltr',
  id: 'ltr',
};

// next-intl's `routing.locales` are bare language subtags ('en', 'id'); map to a
// region-qualified BCP-47 tag for Intl-consuming components (ScopedLocaleProvider,
// EventCard's Intl.DateTimeFormat) so formatting is explicit rather than relying on
// the bare tag happening to match the desired region's conventions.
const localeIntlTagMap: Record<string, string> = {
  en: 'en-US',
  id: 'id-ID',
};

// BUG-010: wire a real, deterministic app-wide IANA timezone into the layout root's
// ScopedLocaleProvider so useScopedTimezone() (and everything downstream, e.g. EventCard's
// date/time formatting) actually receives a value server-side. The value is a compile-time
// constant derived from the route's bare locale, mirroring localeIntlTagMap above — because
// it is identical on server and browser, it removes the prior server/browser hydration
// mismatch (where EventCard fell back to the *runtime* default timezone, which can differ
// between the two and across request/rendering). Regional default chosen to match each
// locale's BCP-47 region (en-US → America/New_York, id-ID → Asia/Jakarta). This is an
// app-wide FALLBACK only: an event's own RESOLVED `Schedule.timezone` wins for that event's
// date/time (EventListView / calendar cards, via `resolveScheduleTimezone` + `useEventTimezone`);
// this default applies to an event with no RESOLVED timezone and to non-event timestamps.
const timezoneIntlMap: Record<string, string> = {
  en: 'America/New_York',
  id: 'Asia/Jakarta',
};

export default async function RootLayout({
  children,
  modal,
  params
}: {
  children: ReactNode;
  modal: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const resolvedParams = await params;
  const { locale } = resolvedParams;

  // Enable static rendering
  setRequestLocale(locale);

  // Providing all messages to the client side
  const messages = await getMessages();

  const dir = localeDirectionMap[locale] || 'ltr';

  return (
    <html lang={locale} dir={dir} suppressHydrationWarning>
      <body className={`${spaceGrotesk.variable} ${jetbrainsMono.variable} font-sans antialiased bg-background text-foreground`}>
        <NextIntlClientProvider messages={messages} locale={locale}>
          <PostHogProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="light"
              enableSystem
              disableTransitionOnChange
            >
              <QueryProvider>
                <NuqsAdapter>
                  <AuthSessionProvider>
                    <LoginPromptProvider>
                    <ScopedLocaleProvider
                      locale={localeIntlTagMap[locale] ?? locale}
                      timezone={timezoneIntlMap[locale]}
                    >
                      {/* Before the page in the DOM, so keyboard and screen reader users meet the question first (it is positioned fixed). */}
                      <AnalyticsConsentBanner />
                      <LocationNotSpecifiedProvider>
                        <ViewerCoordinateStoreProvider>
                          <JobAnnouncerProvider>
                            <AppShellWrapper>
                              {children}
                              {modal}
                            </AppShellWrapper>
                          </JobAnnouncerProvider>
                        </ViewerCoordinateStoreProvider>
                      </LocationNotSpecifiedProvider>
                      <SoftDeleteToaster />
                      <ConsentGate />
                    </ScopedLocaleProvider>
                    </LoginPromptProvider>
                  </AuthSessionProvider>
                </NuqsAdapter>
              </QueryProvider>
            </ThemeProvider>
          </PostHogProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
