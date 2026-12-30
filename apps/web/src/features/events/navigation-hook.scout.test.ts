import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { useListNavigationForEvent } from './navigation-hook';

// Story 16.10 (AC 16, AD-72 rule 9, contracts 12.1): the `scout` branch of `useListNavigationForEvent`. New cases only, in their own file;
// the 16.9 hook is replaced by a probe so the test sees what the branch reads from it (its own behaviour is proved by its 16.9 tests).
let mockSearchParams = new URLSearchParams();
vi.mock('@/features/events/use-viewer-timezone', () => ({
  useViewerTimezone: () => 'Asia/Jakarta',
  useViewerTimezoneState: () => ({ timezone: 'Asia/Jakarta', settled: true }),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => mockSearchParams }));
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: { user: { id: 'user-1' } }, user: null, isLoading: false, signOut: async () => undefined }),
}));
const mockRequest = vi.fn();
vi.mock('@/lib/graphql-client', () => ({ graphqlClient: { request: (...args: unknown[]) => mockRequest(...args) } }));

const scoutState = vi.hoisted(() => ({
  enabledCalls: [] as boolean[],
  value: { events: [] as Array<{ id: string; slug: string; eventName: string; schedules?: unknown[] }>, hasNextPage: false, isFetchingNextPage: false, nextPageError: false, anchorEventId: null as string | null, fetchNextPage: vi.fn() },
}));
vi.mock('@/features/scout/use-scout-list-navigation', () => ({
  useScoutListNavigation: (enabled: boolean) => {
    scoutState.enabledCalls.push(enabled);
    return scoutState.value;
  },
}));

const dated = [{ id: 'row', isMainSchedule: true, eventStartDate: '2099-06-01', applicableDaysOfWeek: [] }];
const events = (...ids: string[]) => ids.map((id) => ({ id, slug: id, eventName: `Event ${id}`, schedules: dated }));
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(NuqsTestingAdapter, null, React.createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, children));

describe('useListNavigationForEvent: fromList=scout (Story 16.10)', () => {
  afterEach(cleanup);
  beforeEach(() => {
    mockSearchParams = new URLSearchParams();
    mockRequest.mockReset();
    scoutState.enabledCalls.length = 0;
    scoutState.value = { events: [], hasNextPage: false, isFetchingNextPage: false, nextPageError: false, anchorEventId: null, fetchNextPage: vi.fn() };
  });

  it('walks the pinned list for Next and Previous, with no request and no id in the URL', () => {
    mockSearchParams = new URLSearchParams('fromList=scout');
    scoutState.value.events = events('s1', 's2', 's3');
    const { result } = renderHook(() => useListNavigationForEvent('s2', false), { wrapper });
    expect(result.current.hasListContext).toBe(true);
    expect(result.current.previous.target?.id).toBe('s1');
    expect(result.current.next.target?.id).toBe('s3');
    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockSearchParams.toString()).toBe('fromList=scout');
    expect(scoutState.enabledCalls.every((enabled) => enabled)).toBe(true);
  });

  it('walks only the events the page shows: one with no displayable schedule row is left out, as groupEventsByDay leaves it out', () => {
    mockSearchParams = new URLSearchParams('fromList=scout');
    scoutState.value.events = [...events('s1'), { id: 's2', slug: 's2', eventName: 'Event s2', schedules: [] }, ...events('s3')];
    const { result } = renderHook(() => useListNavigationForEvent('s1', false), { wrapper });
    expect(result.current.next.target?.id).toBe('s3');
  });

  it('at the end of the loaded cards it asks the Scout hook for the next slice', async () => {
    mockSearchParams = new URLSearchParams('fromList=scout');
    scoutState.value.events = events('s1', 's2');
    scoutState.value.hasNextPage = true;
    scoutState.value.fetchNextPage.mockResolvedValue(undefined);
    const { result } = renderHook(() => useListNavigationForEvent('s2', false), { wrapper });
    // The probe never adds cards, so the request would wait for them for ever: it is started, not awaited.
    await act(async () => {
      void result.current.requestNext();
      await Promise.resolve();
    });
    expect(scoutState.value.fetchNextPage).toHaveBeenCalledTimes(1);
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('after a full reload the store is empty: no events, no list context, so Next and Previous are hidden', () => {
    mockSearchParams = new URLSearchParams('fromList=scout');
    const { result } = renderHook(() => useListNavigationForEvent('s2', false), { wrapper });
    expect(result.current.hasListContext).toBe(false);
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('an event that is not in the pinned list has no list context', () => {
    mockSearchParams = new URLSearchParams('fromList=scout');
    scoutState.value.events = events('s1');
    expect(renderHook(() => useListNavigationForEvent('zzz', false), { wrapper }).result.current.hasListContext).toBe(false);
  });

  it('the events query stays off in this context, also inside the modal', () => {
    mockSearchParams = new URLSearchParams('fromList=scout');
    scoutState.value.events = events('s1');
    renderHook(() => useListNavigationForEvent('s1', true), { wrapper });
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('any other list context never enables the Scout hook (no request on mount for the other lists) and ignores its cards', () => {
    scoutState.value.events = events('s1', 's2');
    for (const fromList of ['history', 'discovery', 'favorites', 'post', null]) {
      scoutState.enabledCalls.length = 0;
      mockSearchParams = new URLSearchParams(fromList ? `fromList=${fromList}` : '');
      const { result } = renderHook(() => useListNavigationForEvent('s2', false), { wrapper });
      expect(scoutState.enabledCalls.length).toBeGreaterThan(0);
      expect(scoutState.enabledCalls.every((enabled) => !enabled)).toBe(true);
      expect(result.current.hasListContext).toBe(false);
      cleanup();
    }
  });
});
