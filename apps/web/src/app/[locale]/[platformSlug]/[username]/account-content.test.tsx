import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../../locales/en.json';
import AccountContent from './account-content';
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
    parseAsArrayOf: () => ({ withDefault: (val: any) => ({ defaultValue: val }) }),
    parseAsStringLiteral: (allowed: any) => ({ withDefault: (val: any) => ({ defaultValue: val }) }),
  };
});

let mockEventsItems: any[] = [
  {
    id: 'evt-1',
    eventName: 'Account Event 1',
    slug: 'account-event-1',
    isFavorited: false,
    imageUrl: 'http://test.com/event-cover.jpg',
    durableImageUrl: 'http://test.com/event-cover.jpg',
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

let mockRequestSpy = vi.fn().mockImplementation(async (document: any, variables: any) => {
  if (JSON.stringify(document).includes('toggleFavorite')) {
    // The client is called with one object ({ document, variables }).
    return { toggleFavorite: { eventId: document.variables?.eventId, isFavorited: true, favoriteCount: 1 } };
  }
  return {
    events: {
      items: mockEventsItems,
      hasMore: false,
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
  cleanup();
  mockRouterPush.mockClear();
  mockPosthogCapture.mockClear();
  mockRequestSpy.mockClear();
  if ((global as any).__resetNuqsStore) {
    (global as any).__resetNuqsStore();
  }
});

const defaultProfile = {
  id: 'profile-1',
  accountId: '17841400000',
  platform: 'instagram',
  displayName: 'Test Account Profile',
  username: 'test_username',
  profileImageUrl: 'http://test.com/avatar.png',
  description: 'Welcome to our festival account profile!',
};

describe('AccountContent', () => {
  let lastQueryClient: QueryClient | undefined;

const renderWithProviders = (ui: React.ReactElement) => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });

    lastQueryClient = queryClient;
    return render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <QueryClientProvider client={queryClient}>
          {ui}
        </QueryClientProvider>
      </NextIntlClientProvider>
    );
  };

  it('renders account profile header information correctly', async () => {
    renderWithProviders(
      <AccountContent platformSlug="ig" profile={defaultProfile} />
    );

    // Header displayName and description
    expect(screen.getByRole('heading', { level: 1, name: 'Test Account Profile' })).toBeInTheDocument();
    expect(screen.getByText('Welcome to our festival account profile!')).toBeInTheDocument();
    
    // Avatar image is rendered
    const img = screen.getByAltText('Test Account Profile');
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'http://test.com/avatar.png');
  });

  it('displays the list of events sourced from the account', async () => {
    renderWithProviders(
      <AccountContent platformSlug="ig" profile={defaultProfile} />
    );

    // Wait for infinite query to resolve and render the event card
    await waitFor(() => {
      expect(screen.getByText('Account Event 1')).toBeInTheDocument();
    });
  });

  it('a favorite written on an account page reaches the frozen Discovery card (slice review C17 round 2, item 2)', async () => {
    renderWithProviders(<AccountContent platformSlug="ig" profile={defaultProfile} />);
    await waitFor(() => expect(screen.getByText('Account Event 1')).toBeInTheDocument());
    lastQueryClient!.setQueryData(['discovery', { viewer: 'u1', list: 'ANYTIME' }], {
      pages: [{ events: { items: [{ id: 'evt-1', isFavorited: false, favoriteCount: 3 }] } }],
      pageParams: [],
    });
    fireEvent.click(screen.getAllByRole('button', { name: /favorite/i })[0]);
    await waitFor(() => {
      const card = (lastQueryClient!.getQueryData(['discovery', { viewer: 'u1', list: 'ANYTIME' }]) as any).pages[0].events.items[0];
      expect(card).toMatchObject({ isFavorited: true, favoriteCount: 4 });
    });
  });

  it('puts the viewer timezone in the list query key (Story 11.22, AC 15)', async () => {
    renderWithProviders(
      <AccountContent platformSlug="ig" profile={defaultProfile} />
    );
    await waitFor(() => {
      expect(screen.getByText('Account Event 1')).toBeInTheDocument();
    });
    const sent = mockRequestSpy.mock.calls.find((args: any) => args[1]?.timezone)![1].timezone;
    const key = lastQueryClient!.getQueryCache().findAll({ queryKey: ['events', 'account'] })[0].queryKey as any[];
    expect(key[2].timezone).toBe(sent);
  });

  it('sends the viewer timezone as a variable with the list request (Story 11.22)', async () => {
    renderWithProviders(
      <AccountContent platformSlug="ig" profile={defaultProfile} />
    );

    await waitFor(() => {
      expect(screen.getByText('Account Event 1')).toBeInTheDocument();
    });

    const call = mockRequestSpy.mock.calls.find((args: any) => args[1]?.limit === 10);
    expect(call?.[1].timezone).toEqual(expect.any(String));
  });

  // Story 11.40: the Story 11.39 web hold on PUBLIC_SERVICE is lifted; the account page offers the type and a pick reaches the query.
  it('offers Public Service in the type list and a pick reaches the list query as PUBLIC_SERVICE', async () => {
    renderWithProviders(
      <AccountContent platformSlug="ig" profile={defaultProfile} />
    );
    await waitFor(() => {
      expect(screen.getByText('Account Event 1')).toBeInTheDocument();
    });
    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: /^Type/ }));
    mockRequestSpy.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: 'Public Service' }));
    await waitFor(() => expect(JSON.stringify(mockRequestSpy.mock.calls.at(-1)?.[1])).toContain('PUBLIC_SERVICE'));
  });

  it('never renders the account profile avatar URL inside an event card image slot (Story 3.7c AC2)', async () => {
    renderWithProviders(
      <AccountContent platformSlug="ig" profile={defaultProfile} />
    );

    // Wait for infinite query to resolve and render the event card
    await waitFor(() => {
      expect(screen.getByText('Account Event 1')).toBeInTheDocument();
    });

    // The profile avatar URL is legitimately rendered exactly once — by the
    // AccountAvatar in the profile header (existing correct behavior).
    const allImages = Array.from(document.querySelectorAll('img'));
    const avatarImages = allImages.filter(
      (img) => img.getAttribute('src') === 'http://test.com/avatar.png'
    );
    expect(avatarImages).toHaveLength(1);

    // The rendered event card uses its own, deliberately-distinct cover image —
    // the profile avatar URL is never reused as an event-card image-slot prop.
    const cardImages = allImages.filter(
      (img) => img.getAttribute('src') === 'http://test.com/event-cover.jpg'
    );
    expect(cardImages.length).toBeGreaterThan(0);
    expect(
      allImages.some((img) => img.getAttribute('src') === 'http://test.com/avatar.png' &&
        img.closest('article'))
    ).toBe(false);
  });
});
