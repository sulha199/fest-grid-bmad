import React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConsentScreen } from '@/features/consent/consent-screen';
import { PersonalizationPanel } from '@/app/[locale]/settings/privacy/personalization-panel';
import enMessages from '../../locales/en.json';
import idMessages from '../../locales/id.json';

/**
 * Story 17.1a (AC 19): the real consent screen and the real Settings panel for the three accessibility suites. The settings answer is seeded
 * into the cache (the screen reads it with a 5 minute `staleTime`, so no request is made); the test files mock `@/i18n/navigation` and the
 * Supabase client themselves (`vi.mock` is hoisted per file).
 */
export function seedSettings(client: QueryClient, personalizationAvailable: boolean): void {
  client.setQueryData(['getMySettings', {}], {
    mySettings: {
      id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: true,
      personalizationEnabled: false, personalizationAvailable, createdAt: '2026-08-01', updatedAt: '2026-08-01',
    },
  });
}

export function ConsentScreenHarness({
  optionalGroup = true,
  personalizationConsented = false,
  locale = 'en',
}: { optionalGroup?: boolean; personalizationConsented?: boolean; locale?: 'en' | 'id' }) {
  const [client] = React.useState(() => {
    const c = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seedSettings(c, optionalGroup);
    return c;
  });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={locale === 'id' ? idMessages : enMessages}>
        <ConsentScreen legalVersion={1} personalizationConsented={personalizationConsented} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

export function SettingsConfirmHarness() {
  const [client] = React.useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PersonalizationPanel enabled={false} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
