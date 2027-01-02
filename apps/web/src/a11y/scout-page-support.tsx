import React from 'react';
import { vi } from 'vitest';
import { render, type RenderResult } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import enMessages from '../../locales/en.json';
import { ScoutContent } from '@/app/[locale]/scout/scout-content';
import { makeServer, newApi, pickedPlace, type FakeApi } from '@/app/[locale]/scout/scout-test-support';
import { useScoutListStore } from '@/lib/state/scout-list-store';

/**
 * Story 16.10 (AC 22): the REAL Scout page for the three accessibility suites (axe, keyboard, screen reader), over the fake API of
 * `scout-test-support.tsx` (fictional data only). The `vi.mock` factories are in `history-pages-mocks.tsx` (shared) and
 * `scout-page-mocks.tsx` (the editor probe). The coming-soon popup is the real one.
 */
export const SCOUT_NOW = new Date('2026-12-30T05:00:00.000Z');
export const useFixedScoutClock = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SCOUT_NOW);
};
export const useRealClock = () => { vi.useRealTimers(); };

export let api: FakeApi = newApi();
export const server = makeServer(() => api);
server.use(graphql.query('getMyFeatureInterests', () => HttpResponse.json({ data: { myFeatureInterests: [] } })));

type State = 'empty' | 'filled' | 'problem' | 'unreadable' | 'none-usable' | 'error' | 'at-limit' | 'bell-on';

const unreadable = { id: 'u1', position: 3, types: [], categories: [], keyword: 'x', time: 'NEXT_CENTURY', location: null, notificationRequested: false, createdAt: 'x', updatedAt: 'x' };

export function arrange(state: State) {
  api = newApi();
  useScoutListStore.getState().clear();
  window.localStorage.clear();
  const events = [
    { id: 'e1', schedules: [{ id: 's1', date: '2026-12-30', time: '19:00' }] },
    { id: 'e2', schedules: [{ id: 's2', date: '2026-12-31' }] },
  ];
  switch (state) {
    case 'empty': break;
    case 'error': api.failFilters = true; break;
    case 'none-usable':
      api.filters = [{ id: 'a', position: 1, location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: 'gone', label: null, coordinates: null } }];
      break;
    case 'problem':
      api.filters = [{ id: 'a', position: 1, keyword: 'jazz', time: 'TODAY', location: pickedPlace(5000) }, { id: 'b', position: 2, keyword: 'zine', location: { kind: 'SAVED_LOCATION', radiusMeters: 3000, locationPreferenceId: 'gone', label: null, coordinates: null } }];
      api.events = events;
      break;
    case 'unreadable':
      api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'u1', position: 3, raw: unreadable }];
      api.events = events;
      break;
    case 'bell-on':
      api.filters = [{ id: 'a', position: 1, keyword: 'jazz', time: 'TODAY', location: pickedPlace(5000) }, { id: 'b', position: 2, keyword: 'zine', types: ['WORKSHOP'], notificationRequested: true }];
      api.events = events;
      break;
    case 'at-limit':
      api.limit = 2;
      api.filters = [{ id: 'a', position: 1, keyword: 'jazz' }, { id: 'b', position: 2, keyword: 'zine' }];
      api.events = events;
      break;
    default:
      api.filters = [{ id: 'a', position: 1, keyword: 'jazz', time: 'TODAY', location: pickedPlace(5000) }, { id: 'b', position: 2, keyword: 'zine', types: ['WORKSHOP'] }];
      api.events = events;
  }
}

export function renderScoutPage(): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NuqsTestingAdapter>
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
          <ScoutContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </NuqsTestingAdapter>,
  );
}
