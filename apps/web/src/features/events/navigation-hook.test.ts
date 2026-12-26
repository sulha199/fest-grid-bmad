import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { useListNavigationForEvent } from './navigation-hook';
import { useHistoryOrderStore, type HistoryOrderEntry } from '@/features/history/history-order-store';

// Story 3.6x (AC5) -- new `'post'` branch on `useListNavigationForEvent`, a structural sibling of
// the pre-existing `'favorites'` branch (frozenFavoriteIds/favoriteIds URL param). Covers: context
// detected only when `fromList=post` AND `postEventIds` is non-empty; Next/Previous paginates
// correctly over the frozen ids; no interference with the existing `'favorites'`/generic-filter
// branches.

let mockSearchParams = new URLSearchParams();
vi.mock('@/features/events/use-viewer-timezone', () => ({ useViewerTimezone: () => 'Asia/Jakarta' }));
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
  beforeEach(() => {
    mockSearchParams = new URLSearchParams();
    mockRequest.mockReset();
    mockUserId = 'user-1';
    useHistoryOrderStore.getState().clear();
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
});
