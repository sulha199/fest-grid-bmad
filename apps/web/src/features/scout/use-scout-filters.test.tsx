import React from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { useScoutFilters } from './use-scout-filters';

const mockSession = vi.hoisted(() => ({ value: { user: { id: 'u1' } } as unknown }));
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: mockSession.value, isLoading: false }) }));

const requests = { count: 0 };
const item = (id: string, position: number) => ({
  id, position, types: [], categories: [], keyword: `kw${position}`, time: null, location: null,
  notificationRequested: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});
let answer: unknown = { myScoutFilters: { items: [item('b', 2), item('a', 1)], limit: 3 } };
const server = setupServer(
  http.post('*/api/graphql', () => {
    requests.count++;
    return HttpResponse.json({ data: answer });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  requests.count = 0;
  mockSession.value = { user: { id: 'u1' } };
});
afterAll(() => server.close());

const wrapper = ({ children }: { children: React.ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

describe('useScoutFilters', () => {
  it('returns the filters in position order with the server limit', async () => {
    const { result } = renderHook(() => useScoutFilters(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.filters.map((f) => f.id)).toEqual(['a', 'b']);
    expect(result.current.limit).toBe(3);
  });

  it('leaves out an unreadable row and counts it, instead of failing the whole list', async () => {
    const broken = { ...item('x', 3), location: { kind: 'PICKED_PLACE', radiusMeters: 5000, locationPreferenceId: null, label: null, coordinates: null } };
    const unknownKind = { ...item('y', 4), location: { kind: 'FUTURE_KIND', radiusMeters: 5000, locationPreferenceId: null, label: null, coordinates: null } };
    const unknownTime = { ...item('z', 5), time: 'NEXT_CENTURY' };
    answer = { myScoutFilters: { items: [item('b', 2), broken, unknownKind, unknownTime, item('a', 1)], limit: 3 } };
    const { result } = renderHook(() => useScoutFilters(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.filters.map((f) => f.id)).toEqual(['a', 'b']);
    expect(result.current.unreadableCount).toBe(3);
  });

  it('limit is null for a moderator', async () => {
    answer = { myScoutFilters: { items: [], limit: null } };
    const { result } = renderHook(() => useScoutFilters(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.limit).toBeNull();
    expect(result.current.filters).toEqual([]);
  });

  it('sends no request without a session', async () => {
    mockSession.value = null;
    const { result } = renderHook(() => useScoutFilters(), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(requests.count).toBe(0);
    expect(result.current.status).toBe('pending');
  });
});

describe('useScoutFilters unreadable ids (Story 16.10, owner 2026-12-30)', () => {
  it('returns the id and position of each unreadable row, in position order, equal to unreadableCount', async () => {
    const unknownKind = { ...item('y', 4), location: { kind: 'FUTURE_KIND', radiusMeters: 5000, locationPreferenceId: null, label: null, coordinates: null } };
    const unknownTime = { ...item('z', 2), time: 'NEXT_CENTURY' };
    answer = { myScoutFilters: { items: [unknownKind, item('a', 1), unknownTime], limit: 3 } };
    const { result } = renderHook(() => useScoutFilters(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.unreadable).toEqual([{ id: 'z', position: 2 }, { id: 'y', position: 4 }]);
    expect(result.current.unreadableCount).toBe(result.current.unreadable.length);
    expect(result.current.filters.map((f) => f.id)).toEqual(['a']);
  });
});
