import React from 'react';
import { vi } from 'vitest';
import { render, type RenderResult } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../locales/en.json';
import { HistoryContent } from '@/app/[locale]/history/history-content';
import { routerCalls } from './history-pages-mocks';
import { PrivacyContent } from '@/app/[locale]/settings/privacy/privacy-content';

/**
 * Story 15.3 (review round 4): the REAL History page and the REAL Privacy settings page for the three accessibility suites (axe,
 * keyboard, screen reader), over a mock GraphQL server. The keep-history dialog alone is covered by `keep-history-support.tsx`.
 * The `vi.mock` factories are in `history-pages-mocks.tsx`; `routerCalls` is there too.
 */
const schedule = {
  id: 'sch-1', isMainSchedule: true, stage: 'event', isDisplay: true, displayStartDate: null, displayEndDate: null, displayIsDummy: false,
  datePrecision: 'day', eventStartDate: '2099-06-01', eventStartTime: null, eventEndDate: '2099-06-01', eventEndTime: null, ticketPrice: null,
  timezone: 'Asia/Jakarta', timezoneStatus: 'RESOLVED', applicableDaysOfWeek: null, locationDetails: null,
};
/** The fixed clock of the suites (testing.md "Time in Tests"): noon, so "Today" and "This week" never depend on the minute the run starts. */
export const HISTORY_NOW = new Date('2026-12-26T12:00:00.000Z');
/** Fakes only `Date` (timers stay real, so waitFor and user-event work); the suites call it in `beforeAll` and `useRealClock` in `afterAll`. */
export const useFixedHistoryClock = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(HISTORY_NOW);
};
export const useRealClock = () => { vi.useRealTimers(); };
const entry = (id: string, name: string, hoursAgo: number) => ({
  id, eventName: name, slug: `slug-${id}`, isFavorited: false, favoriteCount: 0, imageUrl: null, durableImageUrl: null, durableThumbnailUrl: null,
  location: 'Somewhere', locationKeywords: null, types: [], categories: [], highlight: null,
  lastViewedAt: new Date(HISTORY_NOW.getTime() - hoursAgo * 3_600_000).toISOString(), schedules: [{ ...schedule, id: `sch-${id}` }],
});

export const historyState = { keep: true, failHistory: false };

export const server = setupServer(
  graphql.query('getViewHistory', () => {
    if (historyState.failHistory) return HttpResponse.json({ errors: [{ message: 'boom' }] });
    return HttpResponse.json({ data: { events: { items: [entry('a', 'Alpha Fest', 0.01), entry('b', 'Bravo Fest', 24 * 30)], hasMore: false } } });
  }),
  graphql.query('getMySettings', () =>
    HttpResponse.json({ data: { mySettings: { id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: historyState.keep, createdAt: 'x', updatedAt: 'x' } } }),
  ),
  graphql.mutation('updateUserSettings', ({ variables }) => {
    historyState.keep = variables.input.keepViewHistory;
    return HttpResponse.json({ data: { updateUserSettings: { id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: historyState.keep, updatedAt: 'x' } } });
  }),
  graphql.mutation('clearViewHistory', () => HttpResponse.json({ data: { clearViewHistory: true } })),
);

export function resetHistoryPages() {
  historyState.keep = true;
  historyState.failHistory = false;
  routerCalls.push.length = 0;
  routerCalls.back = 0;
}

function renderWithProviders(ui: React.ReactElement): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

export const renderHistoryPage = (): RenderResult => renderWithProviders(<HistoryContent />);
export const renderPrivacyPage = (): RenderResult => renderWithProviders(<PrivacyContent />);
