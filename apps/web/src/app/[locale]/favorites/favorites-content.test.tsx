import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SoftDeleteToaster } from '@festgrid/ui';
import enMessages from '../../../../locales/en.json';
import { FavoritesContent } from './favorites-content';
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

// Favorites wires useAIFilter (via EventDiscoveryPanel's showAITrigger). Mock the
// API-key gate so the AI trigger actually renders under the same conditions Discovery's does.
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

  // Story 9.4a: lets tests seed/simulate a query-param change (e.g. `ai_expression`) without
  // driving actual UI, matching home-content.test.tsx/feed-content.test.tsx's own helper.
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

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return {
    graphqlClient: new GraphQLClient('http://localhost:4000/graphql'),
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

const snapshotCalls: any[] = [];
const eventsCalls: any[] = [];
let toggleFavoriteCalls = 0;

const FAVORITE_IDS = Array.from({ length: 11 }).map((_, i) => `evt-${i + 1}`);
const mockFavoritesSet = new Set<string>(FAVORITE_IDS);

const server = setupServer(
  graphql.query('getFavoritedEventIds', ({ variables }) => {
    snapshotCalls.push(variables);
    return HttpResponse.json({
      data: {
        events: {
          items: FAVORITE_IDS.map((id) => ({ id })),
          totalCount: FAVORITE_IDS.length,
        },
      },
    });
  }),
  graphql.query('getEvents', ({ variables }) => {
    eventsCalls.push(variables);
    const conditions = (variables as any)?.query?.conditions ?? [];
    const idCondition = conditions.find((c: any) => c?.field === 'id');
    const batchIds = (idCondition?.value ?? []) as string[];
    const items = [...batchIds].reverse().map((id) => ({
      id,
      eventName: `Event ${id}`,
      slug: `slug-${id}`,
      isFavorited: true,
      imageUrl: null,
      location: `Location ${id}`,
      types: ['FESTIVAL'],
      categories: ['MUSIC'],
      schedules: [
        {
          id: `${id}-schedule`,
          isMainSchedule: true,
          eventStartDate: new Date('2026-08-12T12:00:00Z').toISOString(),
          ticketPrice: '100',
        },
      ],
    }));

    return HttpResponse.json({
      data: {
        events: {
          items,
          hasMore: false,
          totalCount: items.length,
        },
      },
    });
  }),
  graphql.mutation('toggleFavorite', ({ variables }) => {
    toggleFavoriteCalls += 1;
    const eventId = String((variables as any).eventId);
    let isFavorited = false;
    if (mockFavoritesSet.has(eventId)) {
      mockFavoritesSet.delete(eventId);
      isFavorited = false;
    } else {
      mockFavoritesSet.add(eventId);
      isFavorited = true;
    }
    return HttpResponse.json({
      data: {
        toggleFavorite: {
          eventId,
          isFavorited,
        },
      },
    });
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterAll(() => server.close());

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
  server.resetHandlers();
  snapshotCalls.length = 0;
  eventsCalls.length = 0;
  toggleFavoriteCalls = 0;
  mockRouterPush.mockReset();
  mockPosthogCapture.mockReset();
  mockSession = { user: { id: 'user-1', email: 'user@test.dev' } };
  mockAuthLoading = false;
  mockFavoritesSet.clear();
  FAVORITE_IDS.forEach(id => mockFavoritesSet.add(id));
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
        <FavoritesContent />
        <SoftDeleteToaster />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

describe('FavoritesContent', () => {
  it('asks signed-out visitors to sign in, without leaving the page, and fetches nothing', async () => {
    mockSession = null;

    renderWithProviders();

    await waitFor(() => {
      expect(mockRequestLogin).toHaveBeenCalled();
    });

    expect(snapshotCalls).toHaveLength(0);
    expect(eventsCalls).toHaveLength(0);
  });

  it('fetches snapshot ids and paginates locally while preserving frozen id order', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    expect(snapshotCalls.length).toBeGreaterThan(0);
    expect(eventsCalls.length).toBeGreaterThan(0);

    // AC#4/#5 wiring: the nearby-location popover trigger and the AI filter trigger now
    // render in the authenticated favorites page (no longer permanently absent as before 1.3l).
    expect(screen.getByTestId('location-filter-trigger')).toBeInTheDocument();
    openFilterDrawer();
    expect(screen.getByRole('button', { name: 'Filter with AI' })).toBeInTheDocument();

    const firstBatchTitleNodes = screen.getAllByRole('heading', { level: 3 });
    expect(firstBatchTitleNodes[0]).toHaveTextContent('Event evt-1');

    (window as any).triggerScroll();

    await waitFor(() => {
      expect(screen.getByText('Event evt-11')).toBeInTheDocument();
    });

    expect(eventsCalls.length).toBeGreaterThan(1);
  });

  // Story 11.28 (AC 6, 11): the AI button says "coming soon" and sends no mutation.
  it('shows the coming-soon message when the AI button is clicked and sends no resolvePromptToEventFilter request', async () => {
    const requestSpy = vi.spyOn(graphqlClient, 'request');
    renderWithProviders();
    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });
    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Filter with AI' }));
    expect(await screen.findByText('AI filters are coming soon.')).toBeInTheDocument();
    expect(requestSpy.mock.calls.some((args: any[]) => /resolvePromptToEventFilter/.test(String(args[0])))).toBe(false);
  });

  it('puts the viewer timezone in the id snapshot query key (Story 11.22, AC 15)', async () => {
    renderWithProviders();
    await waitFor(() => {
      expect(snapshotCalls.length).toBeGreaterThan(0);
    });
    const sent = snapshotCalls[0].timezone;
    const key = lastQueryClient!.getQueryCache().findAll({ queryKey: ['favoriteIds'] })[0].queryKey as any[];
    expect(key[1].timezone).toBe(sent);
  });

  it('sends the same viewer timezone with the id snapshot and the list request (Story 11.22)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    const snapshotZone = snapshotCalls[0].timezone;
    const listZone = eventsCalls[0].timezone;
    expect(snapshotZone).toEqual(expect.any(String));
    expect(listZone).toBe(snapshotZone);
  });

  // Owner prototype (frame `grid-favorit-tab`): the title row sits under the header with the count pill and the filter summary.
  it('shows the title row with the match count pill and the "Favorite events" summary, and no second h1', async () => {
    // The nuqs mock has no parser defaults: the real default of `nearby` is "off".
    (global as any).__setNuqsValue('nearby', 'off');
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByTestId('discovery-event-count')).toHaveTextContent('11');
    });
    expect(screen.getByRole('heading', { level: 1, name: 'My Favorites' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByTestId('discovery-event-count')).toHaveTextContent('11 events');
    expect(screen.getByTestId('discovery-filter-summary')).toHaveTextContent('Favorite events');
  });

  it('counts the active filters in the summary and offers a reset when nothing matches', async () => {
    server.use(
      graphql.query('getFavoritedEventIds', () =>
        HttpResponse.json({ data: { events: { items: [], totalCount: 0 } } })
      )
    );
    (global as any).__setNuqsValue('nearby', 'off');
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByTestId('discovery-empty-state')).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'No favorites found' })).toBeInTheDocument();
    expect(screen.getByText('You have no favorited events yet.')).toBeInTheDocument();
    expect(screen.getByTestId('discovery-event-count')).toHaveTextContent('0');
    // No filter is active, so there is nothing to reset.
    expect(screen.queryByRole('button', { name: 'Reset filters' })).not.toBeInTheDocument();

    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Type' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Festival' }));

    await waitFor(() => {
      expect(screen.getByTestId('discovery-filter-summary')).toHaveTextContent('1 Active filters');
    });
    expect(await screen.findByText('Try another keyword or reset the filters.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset filters' })).toBeInTheDocument();
  });

  // Story 11.40: the Story 11.39 web hold on PUBLIC_SERVICE is lifted; the type is offered and a pick refetches with it.
  it('offers Public Service in the type list and a pick reaches the snapshot request', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(snapshotCalls.length).toBeGreaterThan(0);
    });

    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Type' }));
    expect(await screen.findByRole('button', { name: 'Festival' })).toBeInTheDocument();
    const before = snapshotCalls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Public Service' }));
    await waitFor(() => {
      expect(snapshotCalls.length).toBeGreaterThan(before);
    });
    expect(JSON.stringify(snapshotCalls.at(-1))).toContain('PUBLIC_SERVICE');
  });

  it('refetches a fresh snapshot when filters change', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(snapshotCalls.length).toBeGreaterThan(0);
    });

    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Type' }));

    const festivalOption = await screen.findByRole('button', { name: 'Festival' });
    fireEvent.click(festivalOption);

    await waitFor(() => {
      expect(snapshotCalls.length).toBeGreaterThan(1);
    });

    const lastSnapshotQuery = snapshotCalls[snapshotCalls.length - 1]?.query;
    const hasTypesFilter = JSON.stringify(lastSnapshotQuery).includes('"field":"types"');
    expect(hasTypesFilter).toBe(true);
  });

  it('marks item pending, supports undo, and fires mutations immediately', async () => {
    // Story 1.i1o: `cardLabels.favoriteToggle` keeps this page's own "Remove from Favorites"
    // wording (FavoritesPage.favoriteButtonLabel) rather than the shared EventCard namespace's
    // generic "Toggle favorite" -- every card here is by definition already favorited, so
    // "Remove" is the more accurate, actionable label. User-directed exception (2026-09-27) to
    // this story's otherwise-uniform wording; every other EventCard label on this page (till,
    // status, nearby) still comes from the shared namespace.
    const requestSpy = vi.spyOn(graphqlClient, 'request');
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    const removeButton = screen.getAllByRole('button', { name: /^Remove from Favorites/ })[0];
    fireEvent.click(removeButton);

    await waitFor(() => {
      const article = screen.getAllByRole('article').find((el) => el.getAttribute('data-pending-removal') === 'true');
      expect(article).toBeTruthy();
    });

    // Under immediate mutation, clicking unfavorite fires mutation immediately (await async execution)
    await waitFor(() => {
      const toggleCalls = requestSpy.mock.calls.filter(([doc]) => 
        JSON.stringify(doc).includes('toggleFavorite')
      );
      expect(toggleCalls.length).toBe(1);
    });

    const undoButton = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoButton);

    await waitFor(() => {
      const pendingArticles = screen.getAllByRole('article').filter((el) => el.getAttribute('data-pending-removal') === 'true');
      expect(pendingArticles).toHaveLength(0);
    });

    // Clicking Undo fires another mutation to re-favorite immediately
    await waitFor(() => {
      const toggleCalls = requestSpy.mock.calls.filter(([doc]) => 
        JSON.stringify(doc).includes('toggleFavorite')
      );
      expect(toggleCalls.length).toBe(2);
    });
  });

  it('supports re-favoriting by clicking the heart button again, firing mutation immediately', async () => {
    const requestSpy = vi.spyOn(graphqlClient, 'request');
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    const removeButton = screen.getAllByRole('button', { name: /^Remove from Favorites/ })[0];
    fireEvent.click(removeButton);

    await waitFor(() => {
      const article = screen.getAllByRole('article').find((el) => el.getAttribute('data-pending-removal') === 'true');
      expect(article).toBeTruthy();
    });

    await waitFor(() => {
      const toggleCalls = requestSpy.mock.calls.filter(([doc]) => 
        JSON.stringify(doc).includes('toggleFavorite')
      );
      expect(toggleCalls.length).toBe(1);
    });

    // Clicking the same toggle button (heart) again should trigger Undo/re-favorite
    fireEvent.click(removeButton);

    await waitFor(() => {
      const pendingArticles = screen.getAllByRole('article').filter((el) => el.getAttribute('data-pending-removal') === 'true');
      expect(pendingArticles).toHaveLength(0);
    });

    await waitFor(() => {
      const toggleCalls = requestSpy.mock.calls.filter(([doc]) => 
        JSON.stringify(doc).includes('toggleFavorite')
      );
      expect(toggleCalls.length).toBe(2);
    });
  });

  it('does not fire additional mutations on unmount', async () => {
    const requestSpy = vi.spyOn(graphqlClient, 'request');
    const rendered = renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    const removeButton = screen.getAllByRole('button', { name: /^Remove from Favorites/ })[0];
    fireEvent.click(removeButton);

    await waitFor(() => {
      const toggleCalls = requestSpy.mock.calls.filter(([doc]) => 
        JSON.stringify(doc).includes('toggleFavorite')
      );
      expect(toggleCalls.length).toBe(1);
    });

    rendered.unmount();

    // Ensure no additional unmount mutation calls were fired (since it was already committed)
    await new Promise((resolve) => setTimeout(resolve, 50));
    const toggleCalls = requestSpy.mock.calls.filter(([doc]) =>
      JSON.stringify(doc).includes('toggleFavorite')
    );
    expect(toggleCalls.length).toBe(1);
  });
});

// Story 0.i5e — FavoritesContent adopts useListPaginationController on the `favoriteEvents`
// query only: resetToken-into-queryKey integration, scroll-to-top-on-reset, and rewiring
// unfavoritedIds' reset from the old ref-comparison effect to pagination.resetToken (AC3).
describe('FavoritesContent - Story 0.i5e (pagination controller)', () => {
  it('does not call window.scrollTo on initial mount', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('scrolls to top when a filter change resets pagination', async () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    expect(scrollToSpy).not.toHaveBeenCalled();

    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Type' }));
    const festivalOption = await screen.findByRole('button', { name: 'Festival' });
    fireEvent.click(festivalOption);

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: expect.stringMatching(/auto|smooth/) });
    });
  });

  it('resets favoriteEvents pagination to the first batch (not continuing from page 2) when a filter changes after a page-2 fetch', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    (window as any).triggerScroll();

    await waitFor(() => {
      expect(screen.getByText('Event evt-11')).toBeInTheDocument();
    });

    eventsCalls.length = 0;

    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Type' }));
    const festivalOption = await screen.findByRole('button', { name: 'Festival' });
    fireEvent.click(festivalOption);

    await waitFor(() => {
      expect(eventsCalls.length).toBeGreaterThan(0);
    });

    // The first post-reset batch's id condition must be the FIRST page of ids (offset 0
    // again), not a continuation from the page-2 batch already fetched above.
    const firstNewCall = eventsCalls[0];
    const idCondition = firstNewCall?.query?.conditions?.find((c: any) => c?.field === 'id');
    expect(idCondition?.value?.length).toBeLessThanOrEqual(10);
    expect(idCondition?.value).toContain('evt-1');
  });

  it('finalizes a pendingRemoval favorite immediately when a filter change triggers a reset (AC3)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    const removeButton = screen.getAllByRole('button', { name: /^Remove from Favorites/ })[0];
    fireEvent.click(removeButton);

    await waitFor(() => {
      const article = screen.getAllByRole('article').find((el) => el.getAttribute('data-pending-removal') === 'true');
      expect(article).toBeTruthy();
    });

    // A filter-driven reset finalizes the pending removal immediately (AC3 -- user-confirmed
    // via AskUserQuestion during story creation) rather than blocking/deferring the reset until
    // the undo toast window closes.
    openFilterDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Type' }));
    const festivalOption = await screen.findByRole('button', { name: 'Festival' });
    fireEvent.click(festivalOption);

    await waitFor(() => {
      const pendingArticles = screen.getAllByRole('article').filter((el) => el.getAttribute('data-pending-removal') === 'true');
      expect(pendingArticles).toHaveLength(0);
    });
  });
});

// Story 9.4a (AC2, AC3) -- a seeded non-flat `ai_expression` must drive the `getEvents` request's
// `query` variable, and two different non-flat expressions sharing the same flattened `ai_filter`
// must produce distinct cache keys rather than being silently treated as the same query.
describe('FavoritesContent - Story 9.4a (AI filter expression wiring)', () => {
  const orOfTwoTypesExpression = {
    op: 'OR',
    children: [
      { field: 'type', value: ['FESTIVAL'] },
      { field: 'type', value: ['PERFORMANCE'] },
    ],
  };

  it('uses the compiled expression condition in the getEvents request query when ai_expression is seeded (AC2/AC3)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    eventsCalls.length = 0;

    await act(async () => {
      // Mirrors the real backend's own lossy flat projection of a non-flat expression ({}).
      (global as any).__setNuqsValue('ai_filter', JSON.stringify({}));
      (global as any).__setNuqsValue('ai_expression', JSON.stringify(orOfTwoTypesExpression));
    });

    await waitFor(() => {
      expect(eventsCalls.length).toBeGreaterThan(0);
    });

    const call = eventsCalls[eventsCalls.length - 1];
    const conditions = (call as any)?.query?.conditions ?? [];
    const expressionCondition = conditions.find((c: any) => c?.operator === 'or');
    expect(expressionCondition?.conditions).toEqual([
      { field: 'types', operator: 'in', value: ['FESTIVAL'] },
      { field: 'types', operator: 'in', value: ['PERFORMANCE'] },
    ]);
  });

  it('treats two different non-flat expressions sharing the same flattened ai_filter as distinct cache keys (AC3 regression)', async () => {
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByText('Event evt-1')).toBeInTheDocument();
    });

    await act(async () => {
      (global as any).__setNuqsValue('ai_filter', JSON.stringify({}));
      (global as any).__setNuqsValue('ai_expression', JSON.stringify(orOfTwoTypesExpression));
    });

    await waitFor(() => {
      expect(eventsCalls.length).toBeGreaterThan(0);
    });

    const firstQuery = eventsCalls[eventsCalls.length - 1]?.query;
    eventsCalls.length = 0;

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
      expect(eventsCalls.length).toBeGreaterThan(0);
    });

    const secondQuery = eventsCalls[eventsCalls.length - 1]?.query;
    expect(secondQuery).not.toEqual(firstQuery);
  });

  it('a favorite removed on Favorites reaches the frozen Discovery card (slice review C17 round 2, item 2)', async () => {
    renderWithProviders();
    await waitFor(() => expect(screen.getByText('Event evt-1')).toBeInTheDocument());
    // A Discovery card of the same event, frozen for the visit (it never refetches): the favorite written on this page must reach it.
    lastQueryClient!.setQueryData(['discovery', { viewer: 'u1', list: 'ANYTIME' }], {
      pages: [{ events: { items: [{ id: 'evt-1', isFavorited: true, favoriteCount: 5 }] } }],
      pageParams: [],
    });
    fireEvent.click(screen.getAllByRole('button', { name: /^Remove from Favorites/ })[0]);
    await waitFor(() => {
      const card = (lastQueryClient!.getQueryData(['discovery', { viewer: 'u1', list: 'ANYTIME' }]) as any).pages[0].events.items[0];
      expect(card).toMatchObject({ isFavorited: false, favoriteCount: 4 });
    });
  });
});