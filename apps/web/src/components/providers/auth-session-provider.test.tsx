import type { ReactElement } from 'react';
import { describe, it, expect, vi, beforeAll, afterEach, beforeEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthSessionProvider } from './auth-session-provider';
import { Session } from '@supabase/supabase-js';
import { useConsentGateStore } from '@/lib/state/consent-gate-store';

const { mockGetSession, mockOnAuthStateChange } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockOnAuthStateChange: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseBrowserClient: () => ({
    auth: {
      getSession: mockGetSession,
      onAuthStateChange: mockOnAuthStateChange,
    },
  }),
}));

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return {
    graphqlClient: new GraphQLClient('http://localhost:4000/graphql'),
  };
});

function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

let updateUserTimezoneVariables: any = null;
let updateUserTimezoneCallCount = 0;

const server = setupServer(
  graphql.mutation('updateUserTimezone', ({ variables }) => {
    updateUserTimezoneCallCount++;
    updateUserTimezoneVariables = variables;
    return HttpResponse.json({
      data: {
        updateUserTimezone: true,
      },
    });
  }),
  graphql.query('me', () => {
    return HttpResponse.json({
      data: {
        me: {
          id: 'user-1',
          email: 'test@example.com',
          role: 'user',
        },
      },
    });
  })
);

beforeAll(() => server.listen());

afterEach(() => {
  server.resetHandlers();
  updateUserTimezoneVariables = null;
  updateUserTimezoneCallCount = 0;
  vi.clearAllMocks();
});

describe('AuthSessionProvider timezone capture', () => {
  let authStateChangeCallback: any;

  beforeEach(() => {
    const mockSession: Session = {
      access_token: 'test-token',
      refresh_token: 'refresh-token',
      expires_in: 3600,
      expires_at: Date.now() + 3600000,
      token_type: 'Bearer',
      user: {
        id: 'user-1',
        email: 'test@example.com',
        aud: 'authenticated',
        role: 'authenticated',
        email_confirmed_at: new Date().toISOString(),
        phone: '',
        confirmed_at: new Date().toISOString(),
        last_sign_in_at: new Date().toISOString(),
        app_metadata: { provider: 'email' },
        user_metadata: {},
        identities: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_anonymous: false,
      },
    };

    mockGetSession.mockResolvedValue({ data: { session: mockSession } });

    mockOnAuthStateChange.mockImplementation((callback: any) => {
      authStateChangeCallback = callback;
      return {
        data: {
          subscription: {
            unsubscribe: vi.fn(),
          },
        },
      };
    });
  });

  it('waits for the consent gate and saves the time zone once after it ends (Story 17.1a AC 10c)', async () => {
    useConsentGateStore.getState().setPhase('pending');
    renderWithProviders(
      <AuthSessionProvider>
        <div>Test</div>
      </AuthSessionProvider>
    );
    // A later auth event while the screen is up does not add a second call.
    await waitFor(() => expect(authStateChangeCallback).toBeDefined());
    await act(async () => {
      authStateChangeCallback('TOKEN_REFRESHED', (await mockGetSession()).data.session);
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(updateUserTimezoneCallCount).toBe(0);

    await act(async () => {
      useConsentGateStore.getState().setPhase('answered');
    });
    await waitFor(() => expect(updateUserTimezoneCallCount).toBe(1));
    useConsentGateStore.getState().reset();
  });

  it('does not wait on a failed status read (Story 17.1a AC 10c)', async () => {
    useConsentGateStore.getState().setPhase('failed-open');
    renderWithProviders(
      <AuthSessionProvider>
        <div>Test</div>
      </AuthSessionProvider>
    );
    await waitFor(() => expect(updateUserTimezoneCallCount).toBeGreaterThan(0));
    useConsentGateStore.getState().reset();
  });

  it('should capture timezone on initial session establishment', async () => {
    renderWithProviders(
      <AuthSessionProvider>
        <div>Test</div>
      </AuthSessionProvider>
    );

    await waitFor(() => {
      expect(updateUserTimezoneCallCount).toBeGreaterThan(0);
    });

    expect(updateUserTimezoneVariables).toBeDefined();
    expect(updateUserTimezoneVariables.timezone).toBeDefined();
  });

  it('should capture timezone on subsequent auth state changes with a session', async () => {
    const mockSession2: Session = {
      access_token: 'test-token-2',
      refresh_token: 'refresh-token-2',
      expires_in: 3600,
      expires_at: Date.now() + 3600000,
      token_type: 'Bearer',
      user: {
        id: 'user-1',
        email: 'test@example.com',
        aud: 'authenticated',
        role: 'authenticated',
        email_confirmed_at: new Date().toISOString(),
        phone: '',
        confirmed_at: new Date().toISOString(),
        last_sign_in_at: new Date().toISOString(),
        app_metadata: { provider: 'email' },
        user_metadata: {},
        identities: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_anonymous: false,
      },
    };

    renderWithProviders(
      <AuthSessionProvider>
        <div>Test</div>
      </AuthSessionProvider>
    );

    const initialCallCount = updateUserTimezoneCallCount;

    // Simulate auth state change with a session
    if (authStateChangeCallback) {
      authStateChangeCallback('USER_UPDATED', mockSession2);
    }

    await waitFor(() => {
      expect(updateUserTimezoneCallCount).toBeGreaterThan(initialCallCount);
    });
  });

  it('should fail silently if mutation error occurs', async () => {
    server.use(
      graphql.mutation('updateUserTimezone', () => {
        return HttpResponse.json(
          {
            errors: [{ message: 'Network error' }],
          },
          { status: 500 }
        );
      })
    );

    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    renderWithProviders(
      <AuthSessionProvider>
        <div>Test</div>
      </AuthSessionProvider>
    );

    await waitFor(() => {
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Timezone capture failed'),
        expect.anything()
      );
    });

    consoleWarnSpy.mockRestore();
  });

  it('should not call mutation excessively on re-renders (AC4: useCallback memoization)', async () => {
    const mockSession: Session = {
      access_token: 'test-token',
      refresh_token: 'refresh-token',
      expires_in: 3600,
      expires_at: Date.now() + 3600000,
      token_type: 'Bearer',
      user: {
        id: 'user-1',
        email: 'test@example.com',
        aud: 'authenticated',
        role: 'authenticated',
        email_confirmed_at: new Date().toISOString(),
        phone: '',
        confirmed_at: new Date().toISOString(),
        last_sign_in_at: new Date().toISOString(),
        app_metadata: { provider: 'email' },
        user_metadata: {},
        identities: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_anonymous: false,
      },
    };

    mockGetSession.mockResolvedValue({ data: { session: mockSession } });

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <AuthSessionProvider>
          <div>Test</div>
        </AuthSessionProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(updateUserTimezoneCallCount).toBeGreaterThan(0);
    });

    const callCountAfterInitial = updateUserTimezoneCallCount;

    // Force re-render by rendering the same component again
    rerender(
      <QueryClientProvider client={queryClient}>
        <AuthSessionProvider>
          <div>Test</div>
        </AuthSessionProvider>
      </QueryClientProvider>
    );

    // Wait a moment to allow any spurious effect runs to occur
    await waitFor(() => {
      expect(updateUserTimezoneCallCount).toBeLessThanOrEqual(callCountAfterInitial + 1);
    }, { timeout: 1000 });

    // Verify mutation was not called excessively during re-render
    expect(updateUserTimezoneCallCount).toBe(callCountAfterInitial);
  });

  it('drops the cached answers when a different account signs in without a sign-out here, not when the same one comes back', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AuthSessionProvider>
          <div>Test</div>
        </AuthSessionProvider>
      </QueryClientProvider>
    );
    const sessionOf = (id: string) => ({ access_token: id, user: { id } });
    await act(async () => authStateChangeCallback('SIGNED_IN', sessionOf('user-1')));
    queryClient.setQueryData(['mine'], 'of user-1');
    useConsentGateStore.getState().setPhase('answered');

    // Same account again, no sign-out in between (a token refresh or another tab): the cache and the consent gate stay.
    await act(async () => authStateChangeCallback('SIGNED_IN', sessionOf('user-1')));
    expect(queryClient.getQueryData(['mine'])).toBe('of user-1');
    expect(useConsentGateStore.getState().phase).toBe('answered');

    // A different account arrives without a SIGNED_OUT event here (sign-in finished in another tab): the cache goes.
    // (A SIGNED_OUT in this tab empties the cache by itself: auth-session-provider.signout.test.tsx.)
    await act(async () => authStateChangeCallback('SIGNED_IN', sessionOf('user-2')));
    expect(queryClient.getQueryData(['mine'])).toBeUndefined();
    // Story 17.1a (review patch): the first account's `answered` gate is not the second account's.
    expect(useConsentGateStore.getState().phase).toBe('idle');
    useConsentGateStore.getState().reset();
  });
});
