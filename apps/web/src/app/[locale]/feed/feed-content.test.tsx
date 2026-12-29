import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../locales/en.json';
import { FeedContent } from './feed-content';
import { graphqlClient } from '@/lib/graphql-client';

import { openFilterDrawer } from '@/test-utils/filter-drawer';
const mockRouterPush = vi.fn();
const mockPosthogCapture = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({
    push: mockRouterPush,
    replace: vi.fn(),
    back: vi.fn(),
  }),
  Link: ({ children, href, className }: any) => <a href={href} className={className}>{children}</a>,
}));

vi.mock('@festgrid/analytics', () => ({
  usePostHog: () => ({
    capture: mockPosthogCapture,
  }),
}));

let mockSession: any = { user: { id: 'user-1', email: 'user@test.dev' } };
let mockAuthLoading = false;
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({
    session: mockSession,
    isLoading: mockAuthLoading,
  }),
}));

const mockRequestLogin = vi.fn((): Promise<boolean> => new Promise<boolean>(() => undefined));
vi.mock('@/components/providers/login-prompt-provider', () => ({
  useLoginPrompt: () => ({ requestLogin: mockRequestLogin }),
}));

// Feed wires useAIFilter (via EventDiscoveryPanel's showAITrigger). Mock the API-key
// gate so the AI trigger actually renders under the same conditions Discovery's does.
vi.mock('@/features/onboarding/use-has-api-key', () => ({
  useApiKeyStatus: () => ({ hasApiKey: true, isLoading: false }),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('nuqs', () => {
  const React = require('react');
  const store: Record<string, any> = {};
  const listeners: Record<string, Set<Function>> = {};

  (global as any).__resetNuqsStore = () => {
    for (const key in store) delete store[key];
    for (const key in listeners) listeners[key].clear();
  };

  // Story 0.i5e: lets tests simulate a filter change (e.g. `q`) without driving actual UI,
  // matching home-content.test.tsx's own helper.
  (global as any).__setNuqsValue = (key: string, value: any) => {
    store[key] = value;
    if (listeners[key]) {
      listeners[key].forEach((listener: any) => listener(value));
    }
  };

  return {
    useQueryState: (key: string, options?: any) => {
      const defaultValue = options?.defaultValue ?? '';
      if (!(key in store)) {
        store[key] = defaultValue;
      }
      const [state, setState] = React.useState(store[key]);

      React.useEffect(() => {
        if (!listeners[key]) listeners[key] = new Set();
        listeners[key].add(setState);
        return () => {
          listeners[key].delete(setState);
        };
      }, [key]);

      const setSharedState = React.useCallback(
        (val: any) => {
          const newValue = typeof val === 'function' ? val(store[key]) : val;
          const resolvedValue = newValue === null ? defaultValue : newValue;
          store[key] = resolvedValue;
          if (listeners[key]) {
            listeners[key].forEach((listener: any) => listener(resolvedValue));
          }
        },
        [key, defaultValue]
      );

      return [state, setSharedState];
    },
    parseAsStringEnum: () => ({}),
    parseAsString: { withDefault: (val: any) => ({ defaultValue: val }) },
    parseAsInteger: { withDefault: (val: any) => ({ defaultValue: val }) },
    parseAsArrayOf: () => ({ withDefault: (val: any) => ({ defaultValue: val }) }),
    parseAsStringLiteral: (allowed: any) => ({ withDefault: (val: any) => ({ defaultValue: val }) }),
  };
});

let mockEventsItems: any[] = [
  {
    id: 'evt-1',
    eventName: 'Event Feed 1',
    slug: 'event-feed-1',
    isFavorited: false,
    imageUrl: null,
    location: 'Location 1',
    types: ['FESTIVAL'],
    categories: ['MUSIC'],
    schedules: [
      {
        id: 'evt-1-schedule',
        isMainSchedule: true,
        eventStartDate: new Date('2026-08-12T12:00:00Z').toISOString(),
        ticketPrice: '100',
      },
    ],
  },
];

let mockSubscriptions: any[] = [];
let mockHasMore = false;
let shouldRejectToggle = false;
let mockRole: 'user' | 'moderator' = 'user';

let mockRequestSpy = vi.fn().mockImplementation(async (document: any, variables: any) => {
  const queryStr = JSON.stringify(document);
  if (queryStr.includes('mySubscriptions') || queryStr.includes('GetMySubscriptions')) {
    return {
      mySubscriptions: mockSubscriptions,
    };
  }

  if (queryStr.includes('query me {')) {
    return { me: { id: 'user-1', email: 'user@test.dev', role: mockRole } };
  }

  if (queryStr.includes('toggleFavorite')) {
    if (shouldRejectToggle) {
      throw new Error('toggleFavorite mutation failed');
    }
    // The client is called with one object ({ document, variables }), so `variables` can be missing here.
    const eventId = variables?.eventId ?? document?.variables?.eventId;
    const item = mockEventsItems.find((e) => e.id === eventId);
    const nextFavorited = item ? !item.isFavorited : true;
    return {
      toggleFavorite: {
        eventId,
        isFavorited: nextFavorited,
        favoriteCount: Math.max(0, (item?.favoriteCount ?? 0) + (nextFavorited ? 1 : -1)),
      },
    };
  }

  return {
    events: {
      items: mockEventsItems,
      hasMore: mockHasMore,
      totalCount: mockEventsItems.length,
    },
  };
});

vi.mock('@/lib/graphql-client', () => {
  return {
    graphqlClient: {
      request: (...args: any[]) => mockRequestSpy(...args),
    },
  };
});

vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>();
  return {
    ...actual,
    useInfiniteScroll: ({ fetchNextPage, hasNextPage, isFetchingNextPage }: any) => {
      (window as any).triggerScroll = () => {
        if (hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      };
      return { sentinelRef: vi.fn() };
    },
  };
});

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
  mockRouterPush.mockReset();
  mockPosthogCapture.mockReset();
  mockSession = { user: { id: 'user-1', email: 'user@test.dev' } };
  mockAuthLoading = false;
  mockEventsItems = [
    {
      id: 'evt-1',
      eventName: 'Event Feed 1',
      slug: 'event-feed-1',
      isFavorited: false,
      imageUrl: null,
      location: 'Location 1',
      types: ['FESTIVAL'],
      categories: ['MUSIC'],
      schedules: [
        {
          id: 'evt-1-schedule',
          isMainSchedule: true,
          eventStartDate: new Date('2026-08-12T12:00:00Z').toISOString(),
          ticketPrice: '100',
        },
      ],
    },
  ];
  mockRequestSpy.mockClear();
  mockSubscriptions = [];
  mockHasMore = false;
  shouldRejectToggle = false;
  mockRole = 'user';
  if ((global as any).__resetNuqsStore) {
    (global as any).__resetNuqsStore();
  }
});

let lastQueryClient: QueryClient | undefined;

function renderWithProviders() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });

  lastQueryClient = queryClient;
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <QueryClientProvider client={queryClient}>
        <FeedContent />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

describe('FeedContent', () => {
  it('asks signed-out visitors to sign in, without leaving the page', async () => {
    mockSession = null;

    const { container } = renderWithProviders();

    await waitFor(() => {
      expect(mockRequestLogin).toHaveBeenCalled();
    });

    expect(mockRequestSpy).not.toHaveBeenCalled();
    expect(container.firstChild).toBeNull();
  });

  it('sends the viewer timezone as a variable with the list request (Story 11.22)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });

    const call = mockRequestSpy.mock.calls.find((args: any) => args[1]?.limit === 10);
    expect(call).toBeDefined();
    expect(call![1].timezone).toEqual(expect.any(String));
    expect(call![1].timezone.length).toBeGreaterThan(0);
  });

  it('puts the viewer timezone in the list query key (Story 11.22, AC 15)', async () => {
    renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });
    const sent = mockRequestSpy.mock.calls.find((args: any) => args[1]?.limit === 10)![1].timezone;
    const keys = lastQueryClient!.getQueryCache().findAll({ queryKey: ['events', 'feed'] }).map((q) => q.queryKey as any[]);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys[0][2].timezone).toBe(sent);
  });

  it('renders populated feed with event cards when authenticated', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });

    expect(mockRequestSpy).toHaveBeenCalled();
    expect(screen.getByText('My Feed')).toBeInTheDocument();

    // AC#1/#2 wiring: the nearby-location popover trigger and the AI filter trigger now
    // render in the authenticated feed (no longer permanently absent as before 1.3l).
    expect(screen.getByTestId('location-filter-trigger')).toBeInTheDocument();
    openFilterDrawer();
    expect(screen.getByRole('button', { name: 'Filter with AI' })).toBeInTheDocument();
  });

  // Story 11.28 (AC 6, 11): the AI button says "coming soon" and sends no mutation.
  it('shows the coming-soon message when the AI button is clicked and sends no resolvePromptToEventFilter request', async () => {
    renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });
    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Filter with AI' }));
    expect(await screen.findByText('AI filters are coming soon.')).toBeInTheDocument();
    expect(mockRequestSpy.mock.calls.some((args: any[]) => /resolvePromptToEventFilter/.test(String(args[0])))).toBe(false);
  });

  // Story 11.28 (Task 3.4, review patch): the new values are offered by the feed's lists and a pick reaches the feed query.
  it.each([
    [/^Type/, 'Activity', 'ACTIVITY'],
    [/^Category/, 'Parenting', 'PARENTING'],
    [/^Category/, 'Nature & Adventure', 'NATURE_AND_ADVENTURE'],
  ])('offers %s option "%s" and picking it reaches the feed query as %s', async (accordion, label, value) => {
    renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });
    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: accordion }));
    mockRequestSpy.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: label }));
    await waitFor(() => expect(JSON.stringify(mockRequestSpy.mock.calls.at(-1)?.[1]?.query)).toContain(value));
  });

  // Story 11.39: the web hold keeps PUBLIC_SERVICE out of the type list (Story 11.40 lifts it).
  it('does not offer Public Service in the type list while the web hold is on', async () => {
    renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });
    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: /^Type/ }));
    expect(await screen.findByRole('button', { name: 'Activity' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Public Service' })).not.toBeInTheDocument();
  });

  it('asks a regular user with an empty feed to browse events, never to follow accounts', async () => {
    mockEventsItems = [];

    renderWithProviders();

    const ctaButton = await screen.findByRole('link', { name: 'Browse events' });
    expect(ctaButton).toHaveAttribute('href', '/');
    expect(screen.getByText('Your feed is empty.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Manage Subscriptions' })).not.toBeInTheDocument();
  });

  it('renders empty feed state with subscribe CTA for a moderator when feed query returns no events', async () => {
    mockEventsItems = [];
    mockRole = 'moderator';

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Your feed is empty! Subscribe to social media accounts to see their events here.')).toBeInTheDocument();
    });

    const ctaButton = screen.getByRole('link', { name: 'Manage Subscriptions' });
    expect(ctaButton).toBeInTheDocument();
    expect(ctaButton).toHaveAttribute('href', '/settings/account');
  });

  it('renders SubscriptionPicker when there are multiple active subscriptions and filters feed on selection', async () => {
    mockSubscriptions = [
      {
        id: 'sub-1',
        accountId: 'acc-1',
        isNewlyAdded: false,
        createdAt: new Date().toISOString(),
        account: {
          id: 'acc-1',
          platform: 'instagram',
          displayName: 'Jakarta Festivals',
          username: 'jkt_festivals',
          profileImageUrl: null,
          hasPendingDefaultLocationReview: false,
          defaultLocation: null,
        },
      },
      {
        id: 'sub-2',
        accountId: 'acc-2',
        isNewlyAdded: false,
        createdAt: new Date().toISOString(),
        account: {
          id: 'acc-2',
          platform: 'instagram',
          displayName: 'Jakarta Exhibition',
          username: 'jkt_exhibitions',
          profileImageUrl: null,
          hasPendingDefaultLocationReview: false,
          defaultLocation: null,
        },
      },
    ];

    renderWithProviders();

    // Verify Subscription Picker renders
    await waitFor(() => {
      expect(screen.getByText('Subscriptions')).toBeInTheDocument();
    });

    expect(screen.getByText('Jakarta Festivals')).toBeInTheDocument();
    expect(screen.getByText('Jakarta Exhibition')).toBeInTheDocument();

    // Clear previous calls to focus on interaction-triggered calls
    mockRequestSpy.mockClear();

    // Toggle Jakarta Festivals
    const filterBtn = screen.getByRole('button', { name: /Jakarta Festivals/ });
    filterBtn.click();

    // Verify events query is sent with socialMediaAccountProfileId in condition
    await waitFor(() => {
      mockRequestSpy.mock.calls.forEach((c: any) => {
        console.log('CALL QUERY COND:', JSON.stringify(c[1]?.query, null, 2));
      });
      const call = mockRequestSpy.mock.calls.find((args: any) => {
        return args[1]?.query?.conditions?.some((c: any) => c.field === 'socialMediaAccountProfileId');
      });
      expect(call).toBeDefined();
      // Regression: the condition must carry the account PROFILE id ('acc-1'), never the
      // subscription row id ('sub-1'), or the feed matches no events.
      const accountCondition = call[1].query.conditions.find((c: any) => c.field === 'socialMediaAccountProfileId');
      expect(accountCondition.value).toEqual(['acc-1']);
    });
  });
});

// Story 0.i5e — FeedContent adopts useListPaginationController: resetToken-into-queryKey
// integration, scroll-to-top-on-reset, and the AC6-extension favorite-toggle rollback fix.
describe('FeedContent - Story 0.i5e (pagination controller)', () => {
  it('does not call window.scrollTo on initial mount', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('resets to offset 0 (not 10) and scrolls to top when a filter changes after a page-2 fetch', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    mockHasMore = true;

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });

    // Trigger a page-2 fetch (offset 10)
    await act(async () => {
      (window as any).triggerScroll();
    });

    await waitFor(() => {
      const calls = mockRequestSpy.mock.calls;
      expect(calls.some((c: any) => c[1]?.offset === 10)).toBe(true);
    });

    mockRequestSpy.mockClear();
    mockHasMore = false;
    expect(scrollToSpy).not.toHaveBeenCalled();

    // Simulate a filter change (search) via the shared nuqs store
    await act(async () => {
      (global as any).__setNuqsValue('q', 'jazz');
    });

    await waitFor(() => {
      const calls = mockRequestSpy.mock.calls;
      expect(calls.some((c: any) => c[1]?.offset === 0)).toBe(true);
    });

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: expect.stringMatching(/auto|smooth/) });
  });

  it('rolls back an optimistic favorite toggle when the mutation fails, under the real nearby/aiFilter/resetToken-bearing key (AC6 extension)', async () => {
    mockEventsItems = [
      {
        id: 'evt-1',
        eventName: 'Event Feed 1',
        slug: 'event-feed-1',
        isFavorited: true,
        favoriteCount: 5,
        imageUrl: null,
        location: 'Location 1',
        types: ['FESTIVAL'],
        categories: ['MUSIC'],
        schedules: [
          {
            id: 'evt-1-schedule',
            isMainSchedule: true,
            eventStartDate: new Date('2026-08-12T12:00:00Z').toISOString(),
            ticketPrice: '100',
          },
        ],
      },
    ];
    shouldRejectToggle = true;

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });

    // Pre-toggle state: favorited, count 5
    expect(screen.getByText('5')).toBeInTheDocument();

    const toggleButton = screen.getByRole('button', { name: /^Remove from Favorites/ });
    fireEvent.click(toggleButton);

    await waitFor(() => {
      const toggleCalls = mockRequestSpy.mock.calls.filter(([doc]: any) =>
        JSON.stringify(doc).includes('toggleFavorite')
      );
      expect(toggleCalls.length).toBe(1);
    });

    // The mutation rejects. Under the pre-existing exact-key bug (AC6 extension, readiness
    // correction 2026-09-30), onMutate's exact-key getQueryData never matched the real
    // (nearby/aiFilter/resetToken-bearing) cache entry, so onError's rollback silently no-op'd
    // and the optimistic count (4) was left stuck permanently. With the getQueriesData-snapshot
    // fix, onError correctly restores the pre-toggle value -- the settled state must be back to
    // 5, not stuck at the optimistically-applied 4.
    await waitFor(() => {
      expect(screen.getByText('5')).toBeInTheDocument();
      expect(screen.queryByText('4')).not.toBeInTheDocument();
    });
  });
});

// Story 9.4a (AC2, AC3) -- a seeded non-flat `ai_expression` must drive the request's `query`
// variable, and two different non-flat expressions sharing the same flattened `ai_filter` must
// produce distinct cache keys rather than being silently treated as the same query.
describe('FeedContent - Story 9.4a (AI filter expression wiring)', () => {
  const orOfTwoTypesExpression = {
    op: 'OR',
    children: [
      { field: 'type', value: ['FESTIVAL'] },
      { field: 'type', value: ['PERFORMANCE'] },
    ],
  };

  it('uses the compiled expression condition in the request query when ai_expression is seeded (AC2/AC3)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });

    mockRequestSpy.mockClear();

    await act(async () => {
      // Mirrors the real backend's own lossy flat projection of a non-flat expression ({}).
      (global as any).__setNuqsValue('ai_filter', JSON.stringify({}));
      (global as any).__setNuqsValue('ai_expression', JSON.stringify(orOfTwoTypesExpression));
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const call = mockRequestSpy.mock.calls[mockRequestSpy.mock.calls.length - 1];
    const query = call[1]?.query;
    // Epic 9 review P1: the OR stays a nested group beside the subscription scoping (ANDed), instead
    // of the scoping being OR-ed in with the filter's alternatives.
    expect(query.operator).toBe('and');
    expect(query.conditions).toEqual(
      expect.arrayContaining([
        { field: 'isFromSubscribedAccount', operator: 'eq', value: true },
        {
          operator: 'or',
          conditions: [
            { field: 'types', operator: 'in', value: ['FESTIVAL'] },
            { field: 'types', operator: 'in', value: ['PERFORMANCE'] },
          ],
        },
      ])
    );
  });

  it('treats two different non-flat expressions sharing the same flattened ai_filter as distinct cache keys (AC3 regression)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Feed 1')).toBeInTheDocument();
    });

    await act(async () => {
      (global as any).__setNuqsValue('ai_filter', JSON.stringify({}));
      (global as any).__setNuqsValue('ai_expression', JSON.stringify(orOfTwoTypesExpression));
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const firstQuery = mockRequestSpy.mock.calls[mockRequestSpy.mock.calls.length - 1][1]?.query;
    mockRequestSpy.mockClear();

    const secondExpression = {
      op: 'OR',
      children: [
        { field: 'type', value: ['WORKSHOP'] },
        { field: 'type', value: ['MARKET'] },
      ],
    };

    await act(async () => {
      (global as any).__setNuqsValue('ai_expression', JSON.stringify(secondExpression));
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const secondQuery = mockRequestSpy.mock.calls[mockRequestSpy.mock.calls.length - 1][1]?.query;
    expect(secondQuery).not.toEqual(firstQuery);
  });

  it('a favorite written on the feed reaches the frozen Discovery card (slice review C17 round 2, item 2)', async () => {
    mockEventsItems = [
      {
        id: 'evt-1', eventName: 'Event Feed 1', slug: 'event-feed-1', isFavorited: true, favoriteCount: 5, imageUrl: null, location: 'Location 1',
        types: ['FESTIVAL'], categories: ['MUSIC'],
        schedules: [{ id: 'evt-1-schedule', isMainSchedule: true, eventStartDate: new Date('2026-08-12T12:00:00Z').toISOString(), ticketPrice: '100' }],
      },
    ];
    renderWithProviders();
    await waitFor(() => expect(screen.getByText('Event Feed 1')).toBeInTheDocument());
    // A Discovery card of the same event, frozen for the visit (it never refetches): the favorite written on this page must reach it.
    lastQueryClient!.setQueryDefaults(['discovery'], { gcTime: Infinity });
    lastQueryClient!.setQueryData(['discovery', { viewer: 'u1', list: 'ANYTIME' }], {
      pages: [{ events: { items: [{ id: 'evt-1', isFavorited: true, favoriteCount: 5 }] } }],
      pageParams: [],
    });
    fireEvent.click(screen.getByRole('button', { name: /^Remove from Favorites/ }));
    await waitFor(() => {
      const card = (lastQueryClient!.getQueryData(['discovery', { viewer: 'u1', list: 'ANYTIME' }]) as any).pages[0].events.items[0];
      expect(card).toMatchObject({ isFavorited: false, favoriteCount: 4 }); // the server unfavorited it
    });
  });
});
