import { describe, it, expect, vi, beforeAll, afterAll, afterEach, beforeEach } from 'vitest';
import { render, waitFor, act, screen, cleanup } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { AuthSessionProvider, useAuthSession } from './auth-session-provider';
import { graphqlClient } from '@/lib/graphql-client';
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store';
import { DiscoveryList, DiscoverySource } from '@/generated/graphql';
import { SCOUT_LIST_STORAGE_KEY, useScoutListStore } from '@/lib/state/scout-list-store';

// Sign-out must empty the in-memory query cache (a shared device must not show the previous user's answers).
// Uses the REAL graphql-client so the automatic sign-out on UNAUTHENTICATED is exercised end to end.

const { mockGetSession, mockOnAuthStateChange, mockSignOut, mockToastError, mockReset } = vi.hoisted(() => ({
  mockReset: vi.fn(),
  mockGetSession: vi.fn(),
  mockOnAuthStateChange: vi.fn(),
  mockSignOut: vi.fn(),
  mockToastError: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => {
  const client = { auth: { getSession: mockGetSession, onAuthStateChange: mockOnAuthStateChange, signOut: mockSignOut } };
  return { getSupabaseBrowserClient: () => client };
});
// Story 17.2: only the reset helper is replaced; the rest of the package stays real.
vi.mock('@festgrid/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@festgrid/analytics')>()),
  resetPostHogIdentity: mockReset,
}));
vi.mock('sonner', () => ({ toast: { error: mockToastError, success: vi.fn() } }));

function makeSession(userId: string): Session {
  return {
    access_token: `token-${userId}`,
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'Bearer',
    user: { id: userId, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  } as Session;
}

let authCallback: (event: string, session: Session | null) => void = () => undefined;
let meCalls = 0;
let guardedCalls = 0;
let publicCalls = 0;

const server = setupServer(
  graphql.mutation('updateUserTimezone', () => HttpResponse.json({ data: { updateUserTimezone: true } })),
  graphql.query('me', () => {
    meCalls++;
    return HttpResponse.json({ data: { me: { id: 'user-a', email: 'a@example.test', role: 'user' } } });
  }),
  graphql.query('guardedUserList', ({ request }) => {
    guardedCalls++;
    if (!request.headers.get('authorization')) {
      return HttpResponse.json({ errors: [{ message: 'no', extensions: { code: 'UNAUTHENTICATED' } }], data: null });
    }
    return HttpResponse.json({ data: { list: ['user-a-secret'] } });
  }),
  graphql.query('publicList', () => {
    publicCalls++;
    return HttpResponse.json({ data: { list: ['public-item'] } });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

let client: QueryClient;

/** A page that needs a user: disabled while signed out, like every `use*Query` that is user-specific. */
function ProtectedPage() {
  const { session } = useAuthSession();
  const q = useQuery({
    queryKey: ['guarded-user-list'],
    enabled: !!session,
    retry: false,
    queryFn: () => graphqlClient.request<{ list: string[] }>('query guardedUserList { list }'),
  });
  return <div data-testid="guarded">{q.data?.list.join(',') ?? 'none'}</div>;
}

/** A discovery list: public, always enabled, carries per-user fields when a token is sent. */
function PublicList() {
  const q = useQuery({
    queryKey: ['public-list'],
    retry: false,
    queryFn: () => graphqlClient.request<{ list: string[] }>('query publicList { list }'),
  });
  return <div data-testid="public">{q.data?.list.join(',') ?? 'none'}</div>;
}

function mount(children: React.ReactNode = <><ProtectedPage /><PublicList /></>) {
  return render(
    <QueryClientProvider client={client}>
      <AuthSessionProvider>{children}</AuthSessionProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 }, mutations: { retry: false } } });
  meCalls = 0;
  guardedCalls = 0;
  publicCalls = 0;
  mockGetSession.mockResolvedValue({ data: { session: makeSession('user-a') } });
  mockOnAuthStateChange.mockImplementation((cb: typeof authCallback) => {
    authCallback = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  // The real Supabase client emits SIGNED_OUT after a successful signOut(); the provider's listener is the one place that reacts.
  mockSignOut.mockImplementation(async () => {
    authCallback('SIGNED_OUT', null);
    return { error: null };
  });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});

async function signedInAndLoaded() {
  mount();
  await waitFor(() => expect(screen.getByTestId('guarded').textContent).toBe('user-a-secret'));
  await waitFor(() => expect(client.getQueryData(['me'])).toBeDefined());
}

describe('AuthSessionProvider sign-out clears the query cache', () => {
  it('an event from another tab (SIGNED_OUT) removes the previous user\u2019s cached answers', async () => {
    await signedInAndLoaded();
    act(() => authCallback('SIGNED_OUT', null));
    await waitFor(() => expect(screen.getByTestId('guarded').textContent).toBe('none'));
    expect(client.getQueryData(['me'])).toBeUndefined();
    expect(client.getQueryData(['guarded-user-list'])).toBeUndefined();
  });

  it('the explicit signOut() reaches the same clear', async () => {
    let signOut: () => Promise<void> = async () => undefined;
    function Grab() {
      signOut = useAuthSession().signOut;
      return null;
    }
    mount(<><Grab /><ProtectedPage /></>);
    await waitFor(() => expect(screen.getByTestId('guarded').textContent).toBe('user-a-secret'));
    await act(async () => {
      await signOut();
    });
    expect(client.getQueryData(['guarded-user-list'])).toBeUndefined();
    expect(client.getQueryData(['me'])).toBeUndefined();
  });

  it('the automatic sign-out on UNAUTHENTICATED (graphql-client) reaches the same clear', async () => {
    await signedInAndLoaded();
    server.use(
      graphql.query('guardedUserList', () =>
        HttpResponse.json({ errors: [{ message: 'expired', extensions: { code: 'UNAUTHENTICATED' } }], data: null }),
      ),
    );
    await act(async () => {
      await client.refetchQueries({ queryKey: ['guarded-user-list'] });
    });
    await waitFor(() => expect(mockSignOut).toHaveBeenCalled());
    await waitFor(() => expect(client.getQueryData(['guarded-user-list'])).toBeUndefined());
    expect(client.getQueryData(['me'])).toBeUndefined();
  });

  it('cancels an in-flight query so a late answer for the old user cannot repopulate the cache', async () => {
    await signedInAndLoaded();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    void client.fetchQuery({
      queryKey: ['late-user-data'],
      queryFn: async () => {
        await gate;
        return 'old-user-late-answer';
      },
    }).catch(() => undefined);
    await waitFor(() => expect(client.isFetching({ queryKey: ['late-user-data'] })).toBe(1));
    act(() => authCallback('SIGNED_OUT', null));
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect(client.getQueryData(['late-user-data'])).toBeUndefined();
  });

  it('a protected page that stays mounted does not refetch without a token: no UNAUTHENTICATED, no "Session expired" toast', async () => {
    await signedInAndLoaded();
    const guardedBefore = guardedCalls;
    act(() => authCallback('SIGNED_OUT', null));
    await new Promise((r) => setTimeout(r, 150));
    expect(guardedCalls).toBe(guardedBefore);
    expect(screen.getByTestId('guarded').textContent).toBe('none');
    expect(mockToastError).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(client.getQueryData(['me'])).toBeUndefined();
  });

  it('an active public list is refetched without the old user\u2019s data after the clear', async () => {
    await signedInAndLoaded();
    await waitFor(() => expect(screen.getByTestId('public').textContent).toBe('public-item'));
    const before = publicCalls;
    act(() => authCallback('SIGNED_OUT', null));
    await waitFor(() => expect(publicCalls).toBeGreaterThan(before));
    await waitFor(() => expect(screen.getByTestId('public').textContent).toBe('public-item'));
  });

  it('a different account signing in without a SIGNED_OUT event (another tab) still drops the first account\u2019s cache', async () => {
    await signedInAndLoaded();
    client.setQueryData(['marker-a'], 'a');
    act(() => authCallback('SIGNED_IN', makeSession('user-b')));
    expect(client.getQueryData(['marker-a'])).toBeUndefined();
  });

  it('the same account refreshing its token keeps the cache', async () => {
    await signedInAndLoaded();
    client.setQueryData(['marker-a'], 'a');
    act(() => authCallback('TOKEN_REFRESHED', makeSession('user-a')));
    expect(client.getQueryData(['marker-a'])).toBe('a');
  });

  describe('the pinned Discovery list (Story 15.7 AC 2)', () => {
    const pinForUserA = () => {
      const store = useDiscoveryListStore.getState();
      store.clear();
      store.pin(DiscoveryList.Anytime, { ids: ['a', 'b'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'user-a', day: 'd' });
      store.setCurrentList(DiscoveryList.Anytime);
    };

    it('a sign-out empties the store (order, viewer, day, current list)', async () => {
      await signedInAndLoaded();
      pinForUserA();
      act(() => authCallback('SIGNED_OUT', null));
      const state = useDiscoveryListStore.getState();
      expect(state.lists).toEqual({});
      expect(state.viewer).toBeNull();
      expect(state.currentList).toBeNull();
    });

    it('an account switch without a SIGNED_OUT event empties it too', async () => {
      await signedInAndLoaded();
      pinForUserA();
      act(() => authCallback('SIGNED_IN', makeSession('user-b')));
      expect(useDiscoveryListStore.getState().lists).toEqual({});
    });
  });

  describe('the Scout list kept on the device (Story 16.9 AC 17)', () => {
    const storeForUserA = () => {
      window.localStorage.clear();
      useScoutListStore.getState().clear();
      useScoutListStore.getState().replace({
        userId: 'user-a',
        filtersHash: 'b'.repeat(64),
        day: '2026-12-25',
        catalogueVersion: 'v1',
        ids: ['e1', 'e2'],
        hasMore: false,
        devicePosition: null,
        request: { filters: [], places: { devicePosition: null, savedLocations: new Map() }, timezone: 'Asia/Jakarta' },
      });
      expect(window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)).not.toBeNull();
    };

    it('a sign-out (this tab, or another one: both arrive as SIGNED_OUT) empties memory and the stored entry', async () => {
      await signedInAndLoaded();
      storeForUserA();
      act(() => authCallback('SIGNED_OUT', null));
      expect(useScoutListStore.getState().ids).toEqual([]);
      expect(useScoutListStore.getState().userId).toBeNull();
      expect(window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)).toBeNull();
    });

    it('an account switch without a SIGNED_OUT event empties both too', async () => {
      await signedInAndLoaded();
      storeForUserA();
      act(() => authCallback('SIGNED_IN', makeSession('user-b')));
      expect(useScoutListStore.getState().ids).toEqual([]);
      expect(window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)).toBeNull();
    });

    it('the same account refreshing its token keeps the list', async () => {
      await signedInAndLoaded();
      storeForUserA();
      act(() => authCallback('TOKEN_REFRESHED', makeSession('user-a')));
      expect(useScoutListStore.getState().ids).toEqual(['e1', 'e2']);
      expect(window.localStorage.getItem(SCOUT_LIST_STORAGE_KEY)).not.toBeNull();
    });
  });
});

describe('AuthSessionProvider resets the analytics identity on sign-out (Story 17.2)', () => {
  it('a sign-out in another tab (SIGNED_OUT with no call here) resets once', async () => {
    await signedInAndLoaded();
    act(() => authCallback('SIGNED_OUT', null));
    expect(mockReset).toHaveBeenCalledTimes(1);
  });

  it('the explicit signOut() resets once', async () => {
    let signOut: () => Promise<void> = async () => undefined;
    function Grab() {
      signOut = useAuthSession().signOut;
      return null;
    }
    mount(<><Grab /><ProtectedPage /></>);
    await waitFor(() => expect(screen.getByTestId('guarded').textContent).toBe('user-a-secret'));
    await act(async () => {
      await signOut();
    });
    expect(mockReset).toHaveBeenCalledTimes(1);
  });

  it('the automatic sign-out on UNAUTHENTICATED resets once', async () => {
    await signedInAndLoaded();
    server.use(
      graphql.query('guardedUserList', () =>
        HttpResponse.json({ errors: [{ message: 'expired', extensions: { code: 'UNAUTHENTICATED' } }], data: null }),
      ),
    );
    await act(async () => {
      await client.refetchQueries({ queryKey: ['guarded-user-list'] });
    });
    await waitFor(() => expect(mockSignOut).toHaveBeenCalled());
    await waitFor(() => expect(mockReset).toHaveBeenCalledTimes(1));
  });

  it('is not called on mount with a session, SIGNED_IN, TOKEN_REFRESHED, USER_UPDATED or an INITIAL_SESSION without a session', async () => {
    await signedInAndLoaded();
    act(() => authCallback('SIGNED_IN', makeSession('user-a')));
    act(() => authCallback('TOKEN_REFRESHED', makeSession('user-a')));
    act(() => authCallback('USER_UPDATED', makeSession('user-a')));
    act(() => authCallback('INITIAL_SESSION', null));
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('a signed-out visitor loading a page (no session at start) is not reset', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mount();
    await waitFor(() => expect(screen.getByTestId('public').textContent).toBe('public-item'));
    act(() => authCallback('INITIAL_SESSION', null));
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('a helper that throws does not stop the rest of the sign-out (cache emptied, marker removed)', async () => {
    await signedInAndLoaded();
    localStorage.setItem('festgrid_has_session', 'true');
    mockReset.mockImplementationOnce(() => {
      throw new Error('analytics down');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    act(() => authCallback('SIGNED_OUT', null));
    expect(warn).toHaveBeenCalledWith('PostHog reset failed:', expect.any(Error));
    warn.mockRestore();
    expect(client.getQueryData(['guarded-user-list'])).toBeUndefined();
    expect(localStorage.getItem('festgrid_has_session')).toBeNull();
  });

  it('one call per sign-out: a second sign-out after signing in again calls it a second time', async () => {
    await signedInAndLoaded();
    act(() => authCallback('SIGNED_OUT', null));
    act(() => authCallback('SIGNED_IN', makeSession('user-a')));
    act(() => authCallback('SIGNED_OUT', null));
    expect(mockReset).toHaveBeenCalledTimes(2);
  });
});
