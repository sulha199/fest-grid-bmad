import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../locales/en.json';
import idMessages from '../../../locales/id.json';
import { HomeContent, parseNearbyBadgeThreshold } from './home-content';

import { openFilterDrawer } from '@/test-utils/filter-drawer';
const mockRouterPush = vi.fn();
const mockPosthogCapture = vi.fn();

// Story 16.2: the card's row is picked in the VIEWER's zone (`viewerTimezone`), no longer in a scoped provider's zone. A test sets the zone here;
// unset, the real hook answers (the runner's zone).
const viewerZone = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock('@/features/events/use-viewer-timezone', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/events/use-viewer-timezone')>();
  return {
    ...actual,
    useViewerTimezoneState: () => (viewerZone.value ? { timezone: viewerZone.value, settled: true } : actual.useViewerTimezoneState()),
  };
});

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({
    push: mockRouterPush,
    replace: vi.fn(),
    back: vi.fn(),
  }),
  Link: ({ children, href, className }: any) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock('@festgrid/analytics', () => ({
  usePostHog: () => ({
    capture: mockPosthogCapture,
  }),
  capturePostHogEvent: vi.fn(),
  useFeatureFlagVariant: () => ({ settled: true, variant: null }),
}));

// Story 15.7: these tests are about the filtered list (the `['events', ...]` query, unchanged). The Discovery list has its own test file
// (`home-content.discovery.test.tsx`).
vi.mock('@/features/discovery/use-discovery-list-mode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/discovery/use-discovery-list-mode')>()),
  useDiscoveryListMode: () => ({ isDiscoveryList: false, list: 'ANYTIME' }),
}));

vi.mock('@/features/onboarding/use-has-api-key', () => ({
  useApiKeyStatus: () => ({ hasApiKey: mockHasApiKey, isLoading: false }),
}));
let mockHasApiKey = false;

let mockSession: any = null;
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({
    session: mockSession,
    isLoading: false,
  }),
}));

// FIND-059: supports the nearby-badge i18n assertion below. Mirrors nearby.test.tsx's own
// `mockCoordinate` pattern (the ambient-fallback path -- no `nearby` query param is ever set in
// this file, so `useNearbyFilter`'s `activeFilterCoord` resolves straight to this coordinate).
// Defaults to `null` so every other test in this file (no coordinate, no event location) is
// unaffected -- `home-content.tsx`'s `getCardProps` only computes a non-null `distanceKm` when
// both this coordinate AND the event's own schedule coordinates are present.
let mockCoordinate: { latitude: number; longitude: number } | null = null;
vi.mock('@/lib/hooks/useViewerLocation', () => ({
  useViewerLocation: () => ({
    coordinate: mockCoordinate,
    isCapturing: false,
    error: null,
    captureExplicit: vi.fn(),
  }),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

// Shared in-memory nuqs store keyed by query param, matching feed-content.test.tsx's pattern
// exactly so q/types/categories changes propagate like real URL state.
vi.mock('nuqs', () => {
  const React = require('react');
  const store: Record<string, any> = {};
  const listeners: Record<string, Set<Function>> = {};

  (global as any).__resetNuqsStore = () => {
    for (const key in store) delete store[key];
    for (const key in listeners) listeners[key].clear();
  };

  (global as any).__setNuqsValue = (key: string, value: any) => {
    store[key] = value;
    if (listeners[key]) {
      listeners[key].forEach((listener: any) => listener(value));
    }
  };

  return {
    useQueryState: (key: string, options?: any) => {
      const defaultValue = options?.defaultValue ?? null;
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
    parseAsString: { withDefault: (val: any) => ({ defaultValue: val }) },
    parseAsInteger: { withDefault: (val: any) => ({ defaultValue: val }) },
    parseAsArrayOf: () => ({ withDefault: (val: any) => ({ defaultValue: val }) }),
    // No `.withDefault(...)` call in home-content.tsx (AC7: absent/null means "All"), so this
    // mock never needs to supply one -- the shared store's own `defaultValue ?? null` fallback
    // already gives `temporal` a starting value of `null`.
    parseAsStringEnum: () => ({}),
  };
});

let mockEventsItems: any[] = [
  {
    id: 'evt-1',
    eventName: 'Event Home 1',
    slug: 'event-home-1',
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

let mockHasMore = false;

let mockRequestSpy = vi.fn().mockImplementation(async () => {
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
  mockSession = null;
  mockHasApiKey = false;
  mockEventsItems = [
    {
      id: 'evt-1',
      eventName: 'Event Home 1',
      slug: 'event-home-1',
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
  mockHasMore = false;
  mockCoordinate = null;
  mockRequestSpy.mockClear();
  if ((global as any).__resetNuqsStore) {
    (global as any).__resetNuqsStore();
  }
});

let lastQueryClient: QueryClient | undefined;

function renderWithProviders(locale: 'en' | 'id' = 'en', viewerTimezone?: string) {
  viewerZone.value = viewerTimezone;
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

  const messages = locale === 'id' ? idMessages : enMessages;

  lastQueryClient = queryClient;
  const page = (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <QueryClientProvider client={queryClient}>
        <HomeContent />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  return render(page);
}

describe('HomeContent', () => {
  it('renders populated event list on initial mount with offset 0', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    expect(mockRequestSpy).toHaveBeenCalled();
    const firstCall = mockRequestSpy.mock.calls[0];
    expect(firstCall[1].offset).toBe(0);
  });

  it('does not call window.scrollTo on initial mount', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('fetches page 2 at offset 10 when scrolling with hasMore true', async () => {
    mockHasMore = true;

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    mockRequestSpy.mockClear();
    mockHasMore = false;

    await act(async () => {
      (window as any).triggerScroll();
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const secondCall = mockRequestSpy.mock.calls[0];
    expect(secondCall[1].offset).toBe(10);
  });

  it('resets to offset 0 (not 20) and scrolls to top when a filter changes after a page-2 fetch', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    mockHasMore = true;

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    // Trigger a page-2 fetch (offset 10)
    await act(async () => {
      (window as any).triggerScroll();
    });

    await waitFor(() => {
      const calls = mockRequestSpy.mock.calls;
      expect(calls.some((c: any) => c[1].offset === 10)).toBe(true);
    });

    mockRequestSpy.mockClear();
    mockHasMore = false;
    expect(scrollToSpy).not.toHaveBeenCalled();

    // Simulate a filter change (search submit) via the shared nuqs store
    await act(async () => {
      (global as any).__setNuqsValue('q', 'jazz');
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const resetCall = mockRequestSpy.mock.calls[0];
    expect(resetCall[1].offset).toBe(0);

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: expect.stringMatching(/auto|smooth/) });
  });
});

// Story 0.i5d — the temporal filter's committed value (`temporal` nuqs query state, AC7).
describe('HomeContent - Story 0.i5d (temporal filter)', () => {
  it('resets offset to 0 (not 20) when the temporal filter changes after a page-2 fetch', async () => {
    mockHasMore = true;

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    // Trigger a page-2 fetch (offset 10)
    await act(async () => {
      (window as any).triggerScroll();
    });

    await waitFor(() => {
      const calls = mockRequestSpy.mock.calls;
      expect(calls.some((c: any) => c[1].offset === 10)).toBe(true);
    });

    mockRequestSpy.mockClear();
    mockHasMore = false;

    await act(async () => {
      (global as any).__setNuqsValue('temporal', 'TODAY');
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const resetCall = mockRequestSpy.mock.calls[0];
    expect(resetCall[1].offset).toBe(0);
  });

  it('includes a scheduleEndedBoundary/notEnded condition in the request query when temporal=TODAY', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    mockRequestSpy.mockClear();

    await act(async () => {
      (global as any).__setNuqsValue('temporal', 'TODAY');
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const call = mockRequestSpy.mock.calls[0];
    const query = call[1].query;
    const serialized = JSON.stringify(query);
    expect(serialized).toContain('scheduleEndedBoundary');
    expect(serialized).toContain('notEnded');
  });

  it('omits any temporal narrowing from the request query when the filter is null (All)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    const call = mockRequestSpy.mock.calls[0];
    const serialized = JSON.stringify(call[1].query ?? null);
    expect(serialized).not.toContain('scheduleEndedBoundary');
  });

  it('fires temporal_filter_changed with the correct payload for TODAY, TOMORROW, WEEKEND and "ALL" (Story 18.2)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    const choose = async (optionName: string) => {
      openFilterDrawer();
      const group = await screen.findByRole('radiogroup', { name: 'Filter events by time' });
      await act(async () => {
        within(group).getByRole('radio', { name: optionName }).click();
      });
    };

    await choose('Today');
    expect(mockPosthogCapture).toHaveBeenCalledWith('temporal_filter_changed', { value: 'TODAY' });

    mockPosthogCapture.mockClear();
    await choose('Tomorrow');
    expect(mockPosthogCapture).toHaveBeenCalledWith('temporal_filter_changed', { value: 'TOMORROW' });

    mockPosthogCapture.mockClear();
    await choose('Weekend');
    expect(mockPosthogCapture).toHaveBeenCalledWith('temporal_filter_changed', { value: 'WEEKEND' });

    mockPosthogCapture.mockClear();
    await choose('Any');
    expect(mockPosthogCapture).toHaveBeenCalledWith('temporal_filter_changed', { value: 'ALL' });
  });

  it('puts the viewer timezone in the list query key (Story 11.22, AC 15)', async () => {
    renderWithProviders();
    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });
    const sent = mockRequestSpy.mock.calls[0][1].timezone;
    const keys = lastQueryClient!.getQueryCache().findAll({ queryKey: ['events'] }).map((q) => q.queryKey as any[]);
    expect(keys[0][1].timezone).toBe(sent);
  });

  it('sends the viewer timezone as a variable and builds TOMORROW from it, inside a one-child or (Story 18.2)', async () => {
    renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });
    expect(mockRequestSpy.mock.calls[0][1].timezone).toEqual(expect.any(String));

    mockRequestSpy.mockClear();
    await act(async () => {
      (global as any).__setNuqsValue('temporal', 'TOMORROW');
    });
    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });
    const { query, timezone } = mockRequestSpy.mock.calls[0][1];
    expect(timezone).toEqual(expect.any(String));
    // The header value is a one-child `or` around one day, so the list keeps its default order (AC 9).
    const group = query.conditions.find((c: any) => c.operator === 'or');
    expect(group.conditions).toHaveLength(1);
    const { from, to } = group.conditions[0].value;
    expect(from).toBe(to);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    expect((new Date(from + 'T00:00:00Z').getTime() - new Date(today + 'T00:00:00Z').getTime()) / 86_400_000).toBe(1);
  });

  it('opens an old ?temporal=NEXT_7_DAYS link as Any (Story 18.2, AC 7)', async () => {
    renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });
    mockRequestSpy.mockClear();
    await act(async () => {
      (global as any).__setNuqsValue('temporal', 'NEXT_7_DAYS');
    });
    // Any is the same list as before: no new request narrows it by time, whether or not one is sent.
    for (const call of mockRequestSpy.mock.calls) {
      expect(JSON.stringify(call[1].query ?? null)).not.toContain('scheduleEndedBoundary');
    }
  });

  it('keeps no private copy of the temporal URL state or its analytics event (AC 7)', () => {
    const source = readFileSync(join(__dirname, 'home-content.tsx'), 'utf8');
    expect(source).not.toMatch(/['"]temporal['"]/);
    expect(source).not.toContain('temporal_filter_changed');
    expect(source).toContain('useTemporalFilter');
  });
});

// Story 1.i1o AC1/AC3 — the EventCard `favoriteToggle` label (rendered as the favorite
// button's aria-label) must come from the new shared `EventCard` next-intl namespace, not
// EventCard.tsx's hardcoded English `defaultLabels`, on any live locale.
describe('HomeContent - Story 1.i1o (EventCard label i18n)', () => {
  it('renders the translated Indonesian favorite-toggle label under the id locale', async () => {
    renderWithProviders('id');

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: 'Alihkan favorit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Toggle favorite' })).not.toBeInTheDocument();
  });

  it('renders the English favorite-toggle label under the en locale (unchanged)', async () => {
    renderWithProviders('en');

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: 'Toggle favorite' })).toBeInTheDocument();
  });

  // FIND-059 (review finding on this story): the above only ever asserted `favoriteToggle`,
  // leaving the TILL tag, status badge, and nearby-distance badge -- three more of the four
  // label groups this story wires -- unverified on a card-list page. English's translated
  // content happens to equal EventCard's own hardcoded `defaultLabels` for every key below, so
  // only the `id` locale (real, distinct Indonesian content) can actually distinguish "wired
  // through next-intl" from "silently fell through to the English default".
  it('renders the translated TILL tag and "happening now" status badge under the id locale', async () => {
    const now = Date.now();
    mockEventsItems = [
      {
        id: 'evt-till',
        eventName: 'Till Event',
        slug: 'event-till',
        isFavorited: false,
        imageUrl: null,
        location: 'Location Till',
        types: ['FESTIVAL'],
        categories: ['MUSIC'],
        schedules: [
          {
            id: 'evt-till-schedule',
            isMainSchedule: true,
            // Started yesterday, ends 3 days from now -- `started && endDayDiff > 0`, the one
            // state that produces both a TILL tag (EventCard.tsx) and a "happening now" status
            // badge (formatEventStatus) from the same schedule.
            eventStartDate: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
            eventEndDate: new Date(now + 3 * 24 * 60 * 60 * 1000).toISOString(),
            ticketPrice: '100',
          },
        ],
      },
    ];

    renderWithProviders('id');

    await waitFor(() => {
      expect(screen.getByText('Till Event')).toBeInTheDocument();
    });

    // id.json EventCard.tillLabel / statusHappeningNow -- not the English "till"/"Now" default.
    expect(screen.getByText(/^s\.d\./)).toBeInTheDocument();
    // (the drawer's time toggle also has a "Hari ini" segment: the status badge is the plain text, the segment is a radio)
    expect(screen.getAllByText('Hari ini').some((node) => node.getAttribute('role') !== 'radio')).toBe(true);
  });

  it('renders the translated "upcoming" status badge under the id locale', async () => {
    const now = Date.now();
    mockEventsItems = [
      {
        id: 'evt-upcoming',
        eventName: 'Upcoming Event',
        slug: 'event-upcoming',
        isFavorited: false,
        imageUrl: null,
        location: 'Location Upcoming',
        types: ['FESTIVAL'],
        categories: ['MUSIC'],
        schedules: [
          {
            id: 'evt-upcoming-schedule',
            isMainSchedule: true,
            // Starts 20 days from now -- `startDayDiff >= 14`, the `statusUpcoming` branch.
            eventStartDate: new Date(now + 20 * 24 * 60 * 60 * 1000).toISOString(),
            ticketPrice: '100',
          },
        ],
      },
    ];

    renderWithProviders('id');

    await waitFor(() => {
      expect(screen.getByText('Upcoming Event')).toBeInTheDocument();
    });

    // id.json EventCard.statusUpcoming -- not the English "Upcoming" default.
    expect(screen.getByText('Akan Datang')).toBeInTheDocument();
  });

  it('renders the translated (locale-formatted) nearby-distance badge under the id locale', async () => {
    // Ambient-fallback coordinate (no `nearby` filter selected) -- same mechanism nearby.test.tsx
    // already exercises in English; here it also proves the id-locale comma-decimal formatting
    // (`formatLocalizedNearbyBadgeDistance`, AC4) flows through on a card-list page.
    mockCoordinate = { latitude: -6.2, longitude: 106.8 };
    mockEventsItems = [
      {
        id: 'evt-nearby',
        eventName: 'Nearby Event',
        slug: 'event-nearby',
        isFavorited: false,
        imageUrl: null,
        location: 'Location Nearby',
        types: ['FESTIVAL'],
        categories: ['MUSIC'],
        schedules: [
          {
            id: 'evt-nearby-schedule',
            isMainSchedule: true,
            eventStartDate: new Date('2026-08-12T12:00:00Z').toISOString(),
            ticketPrice: '100',
            // Same coordinates as the viewer's ambient location -- 0km away.
            locationDetails: { coordinates: { lat: -6.2, lng: 106.8 } },
          },
        ],
      },
    ];

    renderWithProviders('id');

    await waitFor(() => {
      expect(screen.getByText('Nearby Event')).toBeInTheDocument();
    });

    // Indonesian comma-decimal separator (vs English's "0.0 km", asserted in nearby.test.tsx).
    expect(screen.getByText(/0,0 km/)).toBeInTheDocument();
  });
});

// Story 11.14: the distance after the bullet comes from the row the card shows, which follows the venue day for a flagged dummy date.
describe('HomeContent - Story 11.14 (distance from the displayed row)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // The registration row (closing day Nov 6) sits on the viewer, the event row about 11 km south of it.
  function mockFlaggedEvent(timezoneStatus: 'RESOLVED' | 'NEEDS_CLARIFICATION') {
    mockCoordinate = { latitude: -6.2, longitude: 106.8 };
    const zone = { timezone: 'Asia/Jakarta', timezoneStatus };
    mockEventsItems = [
      {
        id: 'evt-flagged',
        eventName: 'Flagged Event',
        slug: 'event-flagged',
        isFavorited: false,
        imageUrl: null,
        location: 'Location Flagged',
        types: ['FESTIVAL'],
        categories: ['MUSIC'],
        schedules: [
          {
            id: 'evt-flagged-registration',
            ...zone,
            isMainSchedule: false,
            isDisplay: true,
            stage: 'registration',
            displayIsDummy: true,
            eventStartDate: '2026-11-01',
            eventEndDate: '2026-11-06',
            displayStartDate: '2026-11-06',
            displayEndDate: null,
            locationDetails: { coordinates: { lat: -6.2, lng: 106.8 } },
          },
          {
            id: 'evt-flagged-main',
            ...zone,
            isMainSchedule: true,
            isDisplay: true,
            stage: 'event',
            displayIsDummy: false,
            eventStartDate: '2026-11-20',
            displayStartDate: '2026-11-20',
            locationDetails: { coordinates: { lat: -6.3, lng: 106.8 } },
          },
        ],
      },
    ];
  }

  async function metaLineAt(instant: string, timezoneStatus: 'RESOLVED' | 'NEEDS_CLARIFICATION', viewerTimezone?: string) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(instant));
    mockFlaggedEvent(timezoneStatus);
    const { container } = renderWithProviders('en', viewerTimezone);
    await waitFor(() => {
      expect(screen.getByText('Flagged Event')).toBeInTheDocument();
    });
    return container.querySelector('[data-event-card-meta]')?.textContent;
  }

  // Both instants are on Nov 6 in UTC; the second one is already Nov 7 at the venue.
  it.each([
    ['23:59 on the closing day at the venue', '2026-11-06T16:59:00Z', 'Reg. by Nov 6 • 0.0 km'],
    ['00:00 the next day at the venue', '2026-11-06T17:00:00Z', 'Nov 20 • 11 km'],
  ])('at %s the date and the distance come from one row', async (_when, instant, line) => {
    expect(await metaLineAt(instant, 'RESOLVED')).toBe(line);
  });

  it('a row without a resolved zone is picked in the viewer zone, as the list picks it', async () => {
    // Story 16.2: this case used a scoped provider's zone; the list now takes the viewer's zone (`viewerTimezone`) from the page.
    // Nov 7 in the viewer zone (UTC+14), still Nov 6 in the zone of the test runner.
    expect(await metaLineAt('2026-11-06T12:00:00Z', 'NEEDS_CLARIFICATION', 'Pacific/Kiritimati')).toBe('Nov 20 • 11 km');
  });
});

// Story 1.i1f review finding 7 — the env-var threshold parser is a pure function,
// so it is asserted directly rather than through a full HomeContent render.
describe('parseNearbyBadgeThreshold (Story 1.i1f review finding 7)', () => {
  it('honours an intentionally-configured 0 instead of falling back to the default', () => {
    expect(parseNearbyBadgeThreshold('0')).toBe(0);
  });

  it('accepts positive and fractional overrides', () => {
    expect(parseNearbyBadgeThreshold('12')).toBe(12);
    expect(parseNearbyBadgeThreshold('2.5')).toBe(2.5);
  });

  it.each([undefined, '', '   ', 'abc', '-3', 'NaN', 'Infinity'])(
    'falls back to the built-in default of 8 for %s',
    (raw) => {
      expect(parseNearbyBadgeThreshold(raw as string | undefined)).toBe(8);
    }
  );
});

// Story 9.4a (AC2, AC3) -- a seeded non-flat `ai_expression` must drive the request's `query`
// variable, and two different non-flat expressions sharing the same flattened `ai_filter` must
// produce distinct cache keys rather than being silently treated as the same query.
describe('HomeContent - Story 9.4a (AI filter expression wiring)', () => {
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
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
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
    const query = call[1].query;
    expect(query.operator).toBe('or');
    expect(query.conditions).toEqual([
      { field: 'types', operator: 'in', value: ['FESTIVAL'] },
      { field: 'types', operator: 'in', value: ['PERFORMANCE'] },
    ]);
  });

  it('treats two different non-flat expressions sharing the same flattened ai_filter as distinct cache keys (AC3 regression)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event Home 1')).toBeInTheDocument();
    });

    await act(async () => {
      (global as any).__setNuqsValue('ai_filter', JSON.stringify({}));
      (global as any).__setNuqsValue('ai_expression', JSON.stringify(orOfTwoTypesExpression));
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const firstQuery = mockRequestSpy.mock.calls[mockRequestSpy.mock.calls.length - 1][1].query;
    mockRequestSpy.mockClear();

    const secondExpression = {
      op: 'OR',
      children: [
        { field: 'type', value: ['WORKSHOP'] },
        { field: 'type', value: ['MARKET'] },
      ],
    };

    await act(async () => {
      // Same (still-empty) flattened ai_filter -- only the expression differs.
      (global as any).__setNuqsValue('ai_expression', JSON.stringify(secondExpression));
    });

    await waitFor(() => {
      expect(mockRequestSpy).toHaveBeenCalled();
    });

    const secondQuery = mockRequestSpy.mock.calls[mockRequestSpy.mock.calls.length - 1][1].query;
    expect(secondQuery).not.toEqual(firstQuery);
  });
});

describe('HomeContent - Story 11.28 (the three new values are offered)', () => {
  async function openAccordion(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
    renderWithProviders();
    await waitFor(() => expect(screen.getByText('Event Home 1')).toBeInTheDocument());
    // The filters sit in the collapsed drawer of the discovery header.
    await user.click(screen.getByTestId('filter-drawer-toggle'));
    await user.click(screen.getByRole('button', { name }));
  }

  it('offers Activity, Parenting and Nature & Adventure next to the old values', async () => {
    const user = userEvent.setup();
    await openAccordion(user, /^Type/);
    expect(await screen.findByText('Competition')).toBeInTheDocument();
    expect(screen.getByText('Activity')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: /^Category/ }));
    expect(await screen.findByText('Family & Kids')).toBeInTheDocument();
    expect(screen.getByText('Parenting')).toBeInTheDocument();
    expect(screen.getByText('Nature & Adventure')).toBeInTheDocument();
  });

  // Story 11.40: the Story 11.39 web hold on PUBLIC_SERVICE is lifted; the type is offered and a pick reaches the query.
  it('offers Public Service as a type', async () => {
    const user = userEvent.setup();
    await openAccordion(user, /^Type/);
    expect(await screen.findByText('Competition')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Public Service' })).toBeInTheDocument();
  });

  it('picking the type Public Service reaches the query as PUBLIC_SERVICE', async () => {
    const user = userEvent.setup();
    await openAccordion(user, /^Type/);
    mockRequestSpy.mockClear();
    await user.click(await screen.findByRole('button', { name: 'Public Service' }));
    await waitFor(() => expect(JSON.stringify(mockRequestSpy.mock.calls.at(-1)?.[1]?.query)).toContain('PUBLIC_SERVICE'));
  });

  it('picking the type Activity reaches the query', async () => {
    const user = userEvent.setup();
    await openAccordion(user, /^Type/);
    mockRequestSpy.mockClear();
    await user.click(await screen.findByRole('button', { name: 'Activity' }));
    await waitFor(() => expect(JSON.stringify(mockRequestSpy.mock.calls.at(-1)?.[1]?.query)).toContain('ACTIVITY'));
  });

  it.each([
    ['Parenting', 'PARENTING'],
    ['Nature & Adventure', 'NATURE_AND_ADVENTURE'],
  ])('picking the category %s reaches the query', async (label, value) => {
    const user = userEvent.setup();
    await openAccordion(user, /^Category/);
    mockRequestSpy.mockClear();
    await user.click(await screen.findByRole('button', { name: label }));
    await waitFor(() => expect(JSON.stringify(mockRequestSpy.mock.calls.at(-1)?.[1]?.query)).toContain(value));
  });
});

describe('HomeContent - Story 11.40 (a Public Service event is shown mixed with the others)', () => {
  const eventAt = (n: number, types: string[]) => ({
    id: `evt-mixed-${n}`,
    eventName: `Fictional Mixed Event ${n}`,
    slug: `fictional-mixed-event-${n}`,
    isFavorited: false,
    imageUrl: null,
    location: 'Location 1',
    types,
    categories: ['MUSIC'],
    schedules: [
      { id: `evt-mixed-${n}-schedule`, isMainSchedule: true, eventStartDate: new Date('2026-08-12T12:00:00Z').toISOString(), ticketPrice: '100' },
    ],
  });

  it('renders it as an ordinary card at its returned position, with no default condition that would exclude it', async () => {
    mockEventsItems = [eventAt(1, ['FESTIVAL']), eventAt(2, ['PUBLIC_SERVICE']), eventAt(3, ['WORKSHOP'])];
    renderWithProviders();
    await waitFor(() => expect(screen.getByText('Fictional Mixed Event 2')).toBeInTheDocument());

    const titles = ['Fictional Mixed Event 1', 'Fictional Mixed Event 2', 'Fictional Mixed Event 3'].map((name) => screen.getByText(name));
    expect(titles[0].compareDocumentPosition(titles[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(titles[1].compareDocumentPosition(titles[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Same card markup as its neighbours: each title sits in an article card, and the cards are three distinct elements.
    const cards = titles.map((title) => title.closest('article'));
    expect(cards.every((card) => card !== null)).toBe(true);
    expect(new Set(cards).size).toBe(3);

    const listCall = mockRequestSpy.mock.calls.find((args: any[]) => args[1]?.timezone);
    const serialized = JSON.stringify(listCall?.[1]);
    expect(serialized).toContain('"timezone"');
    expect(serialized).not.toContain('PUBLIC_SERVICE');
    expect(serialized).not.toContain('"types"');
    expect(serialized).not.toContain('"categories"');
  });
});

describe('HomeContent - Story 11.28 (the AI button says coming soon)', () => {
  it('shows the message on click and sends no resolvePromptToEventFilter request', async () => {
    mockHasApiKey = true;
    const user = userEvent.setup();
    renderWithProviders();
    await waitFor(() => expect(screen.getByText('Event Home 1')).toBeInTheDocument());
    await user.click(screen.getByTestId('filter-drawer-toggle'));
    await user.click(screen.getByRole('button', { name: 'Filter with AI' }));
    expect(await screen.findByText('AI filters are coming soon.')).toBeInTheDocument();
    expect(mockRequestSpy.mock.calls.some((args: any[]) => /resolvePromptToEventFilter/.test(String(args[0])))).toBe(false);
  });
});
