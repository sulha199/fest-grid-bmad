import React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import type { UserEvent } from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { graphqlClient } from '@/lib/graphql-client';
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
  settingsPending = false,
}: { optionalGroup?: boolean; personalizationConsented?: boolean; locale?: 'en' | 'id'; settingsPending?: boolean }) {
  const [client] = React.useState(() => {
    const c = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // `settingsPending`: nothing seeded, the test file's `graphqlClient.request` mock never answers, so the settings query stays pending.
    if (!settingsPending) seedSettings(c, optionalGroup);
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

/**
 * The three states the first version of the suites never reached (review patch): the accept call is made to fail with a consent code or
 * with a plain error (inline alert, version notice) or to stay pending (the "Saving..." blocking loader). The test files mock `graphqlClient`.
 */
export type AcceptOutcome = 'error' | 'version-mismatch' | 'saving';
export async function driveAccept(user: UserEvent, outcome: AcceptOutcome, { personal = false } = {}): Promise<void> {
  const request = vi.mocked(graphqlClient.request);
  if (outcome === 'saving') request.mockReturnValue(new Promise(() => undefined) as never);
  else if (outcome === 'error') request.mockRejectedValue(new Error('boom'));
  else request.mockRejectedValue({ response: { errors: [{ message: 'no', extensions: { code: 'LEGAL_VERSION_MISMATCH' } }] } });
  await user.click(await screen.findByRole('checkbox', { name: /I accept the Terms of Service/ }));
  const answer = screen.queryByRole('radio', { name: personal ? /By my interests/ : /General order/ });
  if (answer) await user.click(answer);
  await user.click(screen.getByRole('button', { name: 'Continue' }));
}
