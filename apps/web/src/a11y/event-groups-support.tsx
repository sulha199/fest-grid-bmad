import React from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GROUP_ID, MESSAGES } from './event-groups-mock-state';
import { EventGroupsContent } from '../app/[locale]/moderator/tools/event-groups-content';

/**
 * Story 13.1 part B (Task 11): the "Event groups" tab rendered with the REAL EN and ID messages and fixed data. `view: 'list'` shows the list;
 * `'detail'` opens the group through `?group=` as a moderator would. The suites that import this file mock the tab's hooks, the moderator guard,
 * analytics and toasts with the helpers of `event-groups-mock-state.ts`.
 */
export * from './event-groups-mock-state';

export function renderEventGroups(locale: 'en' | 'id', view: 'list' | 'detail' = 'list', extra?: React.ReactNode): RenderResult {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
        <NuqsTestingAdapter hasMemory searchParams={view === 'detail' ? `?group=${GROUP_ID}` : ''}>
          {extra}
          <EventGroupsContent />
        </NuqsTestingAdapter>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
