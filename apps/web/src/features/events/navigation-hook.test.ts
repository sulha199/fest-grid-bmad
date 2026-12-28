import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { useListNavigationForEvent } from './navigation-hook';
import { useHistoryOrderStore, type HistoryOrderEntry } from '@/features/history/history-order-store';
import { DiscoveryList, DiscoverySource } from '@/generated/graphql';
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store';

// Story 3.6x (AC5) -- new `'post'` branch on `useListNavigationForEvent`, a structural sibling of
// the pre-existing `'favorites'` branch (frozenFavoriteIds/favoriteIds URL param). Covers: context
// detected only when `fromList=post` AND `postEventIds` is non-empty; Next/Previous paginates
// correctly over the frozen ids; no interference with the existing `'favorites'`/generic-filter
// branches.

let mockSearchParams = new URLSearchParams();
vi.mock('@/features/events/use-viewer-timezone', () => ({
  useViewerTimezone: () => 'Asia/Jakarta',
  useViewerTimezoneState: () => ({ timezone: 'Asia/Jakarta', settled: true }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

let mockUserId: string | undefined = 'user-1';
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockUserId ? { user: { id: mockUserId } } : null, user: null, isLoading: false, signOut: async () => undefined }),
}));

const mockRequest = vi.fn();
vi.mock('@/lib/graphql-client', () => ({
  graphqlClient: {
    request: (...args: unknown[]) => mockRequest(...args),
  },
}));

function makeEvents(ids: string[]) {
  return ids.map((id) => ({ id, eventName: `Event ${id}`, slug: id }));
}

function buildWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(
      NuqsTestingAdapter,
      null,
      React.createElement(QueryClientProvider, { client: queryClient }, children)
    );
  };
}

describe('useListNavigationForEvent', () => {
  // Mounted hooks of earlier tests would re-render on the Discovery store changes below and read the reset mocks.
  afterEach(cleanup);

  beforeEach(() => {
    mockSearchParams = new URLSearchParams();
    mockRequest.mockReset();
    mockUserId = 'user-1';
    useHistoryOrderStore.getState().clear();
    useDiscoveryListStore.getState().clear();
  });

  it('has no list context when fromList=post but postEventIds is empty', async () => {
    mockSearchParams = new URLSearchParams('fromList=post');

    const { result } = renderHook(() => useListNavigationForEvent('evt_1', false), {
      wrapper: buildWrapper(),
    });

    expect(result.current.hasListContext).toBe(false);
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('has no list context when postEventIds is present but fromList is not post', async () => {
    mockSearchParams = new URLSearchParams('postEventIds=evt_1,evt_2,evt_3');

    const { result } = renderHook(() => useListNavigationForEvent('evt_1', false), {
      wrapper: buildWrapper(),
    });

    expect(result.current.hasListContext).toBe(false);
  });

  it('detects post list context and resolves Next/Previous over the frozen postEventIds, batch-fetched via events(id in [...])', async () => {
    mockSearchParams = new URLSearchParams('fromList=post&postEventIds=evt_1,evt_2,evt_3');
    mockRequest.mockResolvedValue({
      events: { items: makeEvents(['evt_1', 'evt_2', 'evt_3']), hasMore: false, totalCount: 3 },
    });

    const { result } = renderHook(() => useListNavigationForEvent('evt_2', false), {
      wrapper: buildWrapper(),
    });

    await waitFor(() => expect(result.current.hasListContext).toBe(true));

    expect(mockRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: {
          operator: 'and',
          conditions: [{ field: 'id', operator: 'in', value: ['evt_1', 'evt_2', 'evt_3'] }],
        },
      })
    );

    expect(result.current.previous.target?.id).toBe('evt_1');
    expect(result.current.next.target?.id).toBe('evt_3');
  });

  it('reports no context when the current event id is not found in the frozen postEventIds list', async () => {
    mockSearchParams = new URLSearchParams('fromList=post&postEventIds=evt_1,evt_2,evt_3');
    mockRequest.mockResolvedValue({
      events: { items: makeEvents(['evt_1', 'evt_2', 'evt_3']), hasMore: false, totalCount: 3 },
    });

    const { result } = renderHook(() => useListNavigationForEvent('evt_unrelated', false), {
      wrapper: buildWrapper(),
    });

    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    await waitFor(() => expect(result.current.hasListContext).toBe(false));
  });

  it('does not interfere with the existing favorites branch -- favoriteIds context resolves independently of postEventIds', async () => {
    mockSearchParams = new URLSearchParams('fromList=favorites&favoriteIds=fav_1,fav_2');
    mockRequest.mockResolvedValue({
      events: { items: makeEvents(['fav_1', 'fav_2']), hasMore: false, totalCount: 2 },
    });

    const { result } = renderHook(() => useListNavigationForEvent('fav_1', false), {
      wrapper: buildWrapper(),
    });

    await waitFor(() => expect(result.current.hasListContext).toBe(true));
    expect(result.current.next.target?.id).toBe('fav_2');

    // Only one batched-IN request fired -- the generic/favorites branches don't also fire.
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        query: {
          operator: 'and',
          conditions: [{ field: 'id', operator: 'in', value: ['fav_1', 'fav_2'] }],
        },
      })
    );
  });

  it('does not interfere with the generic/deep-link branch -- no list context and no fetch without fromList or filter params, on a full-page load', async () => {
    mockSearchParams = new URLSearchParams();

    const { result } = renderHook(() => useListNavigationForEvent('evt_1', false), {
      wrapper: buildWrapper(),
    });

    expect(result.current.hasListContext).toBe(false);
    expect(mockRequest).not.toHaveBeenCalled();
  });

  // Story 15.3 (AC 9): `fromList=history` walks the order the History page froze in memory; no event id is in the URL.
  describe("fromList=history", () => {
    const entries = (ids: string[]) => ids.map((id) => ({ id, slug: `slug-${id}`, eventName: `Event ${id}` })) as unknown as HistoryOrderEntry[];

    it('walks the frozen order for Next and Previous with no request and no id in the URL', () => {
      mockSearchParams = new URLSearchParams('fromList=history');
      useHistoryOrderStore.getState().setOrder('user-1', entries(['h1', 'h2', 'h3']));

      const { result } = renderHook(() => useListNavigationForEvent('h2', false), { wrapper: buildWrapper() });

      expect(result.current.hasListContext).toBe(true);
      expect(result.current.previous.target?.item.slug).toBe('slug-h1');
      expect(result.current.next.target?.item.slug).toBe('slug-h3');
      expect(mockRequest).not.toHaveBeenCalled();
      expect(mockSearchParams.toString()).toBe('fromList=history');
    });

    it('has no next at the end of the frozen list (the detail page fetches no further page)', () => {
      mockSearchParams = new URLSearchParams('fromList=history');
      useHistoryOrderStore.getState().setOrder('user-1', entries(['h1', 'h2']));

      const { result } = renderHook(() => useListNavigationForEvent('h2', false), { wrapper: buildWrapper() });

      expect(result.current.next.disabled).toBe(true);
      expect(result.current.previous.target?.id).toBe('h1');
    });

    it('has no list context with an empty store (a reload, a shared link) and fires no request', () => {
      mockSearchParams = new URLSearchParams('fromList=history');

      const { result } = renderHook(() => useListNavigationForEvent('h2', false), { wrapper: buildWrapper() });

      expect(result.current.hasListContext).toBe(false);
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it("never uses another user's frozen list, nor any list when signed out", () => {
      mockSearchParams = new URLSearchParams('fromList=history');
      useHistoryOrderStore.getState().setOrder('user-2', entries(['h1', 'h2']));
      expect(renderHook(() => useListNavigationForEvent('h2', false), { wrapper: buildWrapper() }).result.current.hasListContext).toBe(false);

      mockUserId = undefined;
      useHistoryOrderStore.getState().setOrder('user-1', entries(['h1', 'h2']));
      expect(renderHook(() => useListNavigationForEvent('h2', false), { wrapper: buildWrapper() }).result.current.hasListContext).toBe(false);
    });

    it('does not run the generic list query in the modal when the link says history', () => {
      mockSearchParams = new URLSearchParams('fromList=history');
      useHistoryOrderStore.getState().setOrder('user-1', entries(['h1', 'h2']));

      renderHook(() => useListNavigationForEvent('h1', true), { wrapper: buildWrapper() });

      expect(mockRequest).not.toHaveBeenCalled();
    });
  });

  // Story 15.7 (AC 9): `fromList=discovery` walks the pinned Discovery list, read from the same query cache as the page.
  describe('fromList=discovery', () => {
    const page = (ids: string[]) => ({ events: { items: makeEvents(ids), hasMore: false, totalCount: 99, discovery: null } });
    const key = { viewer: 'user-1', list: 'ANYTIME', day: '2026-12-27', timezone: 'Asia/Jakarta', personalized: true };

    function seed(shown: string[], pinnedIds: string[] = shown, requested = shown.length) {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const store = useDiscoveryListStore.getState();
      store.pin(DiscoveryList.Anytime, { ids: pinnedIds, source: DiscoverySource.Own, generatedAt: null }, { viewer: 'user-1', day: '2026-12-27', personalized: true });
      store.markRequested(DiscoveryList.Anytime, requested);
      store.setCurrentList(DiscoveryList.Anytime);
      queryClient.setQueryData(['discovery', key], { pages: [page(shown)], pageParams: [{ kind: 'first' }] });
      const wrapper = ({ children }: { children: React.ReactNode }) =>
        React.createElement(NuqsTestingAdapter, null, React.createElement(QueryClientProvider, { client: queryClient }, children));
      return wrapper;
    }

    it('walks the same order as the page for Next and Previous, with no request on mount and no id in the URL', () => {
      mockSearchParams = new URLSearchParams('fromList=discovery');
      const wrapper = seed(['d1', 'd2', 'd3']);
      const { result } = renderHook(() => useListNavigationForEvent('d2', false), { wrapper });
      expect(result.current.hasListContext).toBe(true);
      expect(result.current.previous.target?.id).toBe('d1');
      expect(result.current.next.target?.id).toBe('d3');
      expect(mockRequest).not.toHaveBeenCalled();
      expect(mockSearchParams.toString()).toBe('fromList=discovery');
    });

    it('fetches the next slice of the pinned ids at the end of the loaded cards', async () => {
      mockSearchParams = new URLSearchParams('fromList=discovery');
      const shown = Array.from({ length: 10 }, (_, i) => `d${i + 1}`);
      const wrapper = seed(shown, [...shown, 'd11', 'd12']);
      mockRequest.mockResolvedValue(page(['d11', 'd12']));
      const { result } = renderHook(() => useListNavigationForEvent('d10', false), { wrapper });
      let target: { id: string } | null | undefined;
      await act(async () => {
        const next = await result.current.requestNext();
        target = next?.item;
      });
      expect(mockRequest).toHaveBeenCalledTimes(1);
      expect(mockRequest.mock.calls[0]![1]).toMatchObject({ input: { list: 'ANYTIME', ids: ['d11', 'd12'] }, limit: 10, offset: 0 });
      expect(target?.id).toBe('d11');
    });

    it('has no list context for a direct link (empty store) and sends no request', () => {
      mockSearchParams = new URLSearchParams('fromList=discovery');
      const { result } = renderHook(() => useListNavigationForEvent('d2', false), { wrapper: buildWrapper() });
      expect(result.current.hasListContext).toBe(false);
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it("has no list context for another viewer's list or when the event is not in it", () => {
      mockSearchParams = new URLSearchParams('fromList=discovery');
      const wrapper = seed(['d1', 'd2']);
      expect(renderHook(() => useListNavigationForEvent('zzz', false), { wrapper }).result.current.hasListContext).toBe(false);
      mockUserId = 'user-2';
      expect(renderHook(() => useListNavigationForEvent('d1', false), { wrapper }).result.current.hasListContext).toBe(false);
    });

    it('keeps the events query off for this context, also inside the modal', () => {
      mockSearchParams = new URLSearchParams('fromList=discovery');
      renderHook(() => useListNavigationForEvent('d1', true), { wrapper: seed(['d1']) });
      expect(mockRequest).not.toHaveBeenCalled();
    });
  });
});
