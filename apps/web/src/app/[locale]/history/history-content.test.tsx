import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import enMessages from '../../../../locales/en.json';
import { HistoryContent } from './history-content';
import { useHistoryOrderStore } from '@/features/history/history-order-store';

const mockPush = vi.fn();
const mockBack = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: mockBack }),
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

let mockSession: any = { user: { id: 'user-1' } };
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false }),
}));
vi.mock('@/components/providers/login-prompt-provider', () => ({
  useLoginPrompt: () => ({ requestLogin: vi.fn(() => new Promise<boolean>(() => undefined)) }),
}));
vi.mock('@/features/events/use-viewer-timezone', () => ({
  useViewerTimezoneState: () => ({ timezone: 'UTC', settled: true }),
  useViewerTimezone: () => 'UTC',
}));
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
});

// The sentinel observer does not exist in jsdom: capture the options and call `fetchNextPage` by hand.
let scrollOptions: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } | null = null;
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>();
  return {
    ...actual,
    useInfiniteScroll: (options: any) => {
      scrollOptions = options;
      return { sentinelRef: vi.fn() };
    },
  };
});

const HOUR = 3_600_000;
const iso = (hoursAgo: number) => new Date(Date.now() - hoursAgo * HOUR).toISOString();

const schedule = (start: string) => ({
  id: `sch-${start}`, isMainSchedule: true, stage: 'event', isDisplay: true, displayStartDate: null, displayEndDate: null, displayIsDummy: false,
  datePrecision: 'day', eventStartDate: start, eventStartTime: null, eventEndDate: start, eventEndTime: null, ticketPrice: null,
  timezone: 'Asia/Jakarta', timezoneStatus: 'RESOLVED', applicableDaysOfWeek: null, locationDetails: null,
});
const item = (id: string, name: string, hoursAgo: number, start = '2099-06-01') => ({
  id, eventName: name, slug: `slug-${id}`, isFavorited: false, favoriteCount: 0, imageUrl: null, durableImageUrl: null, durableThumbnailUrl: null,
  location: 'Somewhere', locationKeywords: null, types: [], categories: [], highlight: null, lastViewedAt: iso(hoursAgo), schedules: [schedule(start)],
});

let pages: Array<{ items: any[]; hasMore: boolean }> = [];
let keep = true;
let failHistory = false;
let failNextPage = false;
let failSettings = false;
const historyVariables: any[] = [];
const calls: string[] = [];

const server = setupServer(
  graphql.query('getViewHistory', ({ variables }) => {
    historyVariables.push(variables);
    if (failHistory || (failNextPage && variables.historyCursor)) return HttpResponse.json({ errors: [{ message: 'boom' }] });
    const index = variables.historyCursor ? 1 : 0;
    return HttpResponse.json({ data: { events: pages[index] ?? { items: [], hasMore: false } } });
  }),
  graphql.query('getMySettings', () =>
    failSettings ? HttpResponse.json({ errors: [{ message: 'boom' }] }) : HttpResponse.json({ data: { mySettings: { id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: keep, createdAt: 'x', updatedAt: 'x' } } }),
  ),
  graphql.mutation('clearViewHistory', () => {
    calls.push('clearViewHistory');
    pages = [];
    return HttpResponse.json({ data: { clearViewHistory: true } });
  }),
  graphql.mutation('updateUserSettings', ({ variables }) => {
    calls.push(`update:${JSON.stringify(variables.input)}`);
    keep = variables.input.keepViewHistory;
    return HttpResponse.json({ data: { updateUserSettings: { id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: keep, updatedAt: 'x' } } });
  }),
);

beforeAll(() => server.listen());
// Noon UTC: the fixtures are hours before it, so "today" does not depend on the hour the suite runs.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-26T12:00:00.000Z'));
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
  cleanup();
  pages = [];
  keep = true;
  failHistory = false;
  failNextPage = false;
  failSettings = false;
  historyVariables.length = 0;
  calls.length = 0;
  scrollOptions = null;
  mockSession = { user: { id: 'user-1' } };
  mockPush.mockClear();
  mockBack.mockClear();
  Reflect.deleteProperty(window.history, 'length');
  useHistoryOrderStore.getState().clear();
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <Toaster />
        <HistoryContent />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe('HistoryContent (Story 15.3, AC 9, 10, 13)', () => {
  it('asks for history: true with a limit and groups the entries by day, latest first, under the page title', async () => {
    pages = [{ items: [item('a', 'Alpha Fest', 1), item('b', 'Bravo Fest', 60), item('c', 'Charlie Fest', 24 * 20)], hasMore: false }];
    renderPage();
    expect(await screen.findByText('Alpha Fest')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Viewed history' })).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings[0]).toBe('Today');
    expect(headings[1]).toBe('This week');
    expect(headings).toHaveLength(3);
    expect(historyVariables[0]).toMatchObject({ historyCursor: null, limit: 20, timezone: 'UTC' });
    expect(screen.getByText('History is kept for 90 days.')).toBeInTheDocument();
  });

  it('carries ph-no-capture on the page', async () => {
    pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
    const { container } = renderPage();
    await screen.findByText('Alpha Fest');
    expect(container.querySelector('.ph-no-capture')).not.toBeNull();
  });

  it('marks an ended event "Already ended"', async () => {
    pages = [{ items: [item('a', 'Old Fest', 1, '2020-01-01')], hasMore: false }];
    renderPage();
    await screen.findByText('Old Fest');
    expect(screen.getByText('Already ended')).toBeInTheDocument();
  });

  it('loads the next page with the cursor built from the last item it holds, in the variables only', async () => {
    const first = [item('a', 'Alpha Fest', 1), item('b', 'Bravo Fest', 2)];
    pages = [{ items: first, hasMore: true }, { items: [item('c', 'Charlie Fest', 3)], hasMore: false }];
    renderPage();
    await screen.findByText('Bravo Fest');
    await waitFor(() => expect(scrollOptions?.hasNextPage).toBe(true));
    await act(async () => { await scrollOptions!.fetchNextPage(); });
    expect(await screen.findByText('Charlie Fest')).toBeInTheDocument();
    expect(historyVariables[1].historyCursor).toBe(`${first[1].lastViewedAt}|b`);
  });

  it('opens an event with fromList=history and no event id in the URL, and freezes the shown order in memory', async () => {
    const user = userEvent.setup();
    pages = [{ items: [item('a', 'Alpha Fest', 1), item('b', 'Bravo Fest', 2)], hasMore: false }];
    renderPage();
    await user.click(await screen.findByText('Bravo Fest'));
    expect(mockPush).toHaveBeenCalledWith('/events/slug-b?fromList=history');
    expect(mockPush.mock.calls[0][0]).not.toContain('id=');
    await waitFor(() => expect(useHistoryOrderStore.getState().entries.map((e) => e.id)).toEqual(['a', 'b']));
    expect(useHistoryOrderStore.getState().userId).toBe('user-1');
  });

  it('shows the empty state and no "Clear all" when there is nothing', async () => {
    renderPage();
    expect(await screen.findByText('Events you open will appear here')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('shows the error state with a retry that loads again', async () => {
    const user = userEvent.setup();
    failHistory = true;
    pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your viewed history.');
    failHistory = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Alpha Fest')).toBeInTheDocument();
  });

  it('Clear all asks first, Cancel deletes nothing', async () => {
    const user = userEvent.setup();
    pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
    renderPage();
    await screen.findByText('Alpha Fest');
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Clear all viewed history?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls).toEqual([]);
    expect(screen.getByText('Alpha Fest')).toBeInTheDocument();
  });

  it('Clear all, confirmed, calls clearViewHistory and then shows the empty state', async () => {
    const user = userEvent.setup();
    pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
    renderPage();
    await screen.findByText('Alpha Fest');
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    await user.click(await screen.findByRole('button', { name: 'Delete all' }));
    await waitFor(() => expect(calls).toEqual(['clearViewHistory']));
    expect(await screen.findByText('Events you open will appear here')).toBeInTheDocument();
    expect(useHistoryOrderStore.getState().entries).toEqual([]);
  });

  it('switch off with entries kept: the notice above the list and "Clear all" stays', async () => {
    keep = false;
    pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
    renderPage();
    expect(await screen.findByText('Alpha Fest')).toBeInTheDocument();
    expect(screen.getByTestId('history-off-notice')).toHaveTextContent('Viewed history is off');
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeInTheDocument();
  });

  it('switch off with nothing kept: the explanation and "Turn on history", which turns it on', async () => {
    const user = userEvent.setup();
    keep = false;
    renderPage();
    const turnOn = await screen.findByRole('button', { name: 'Turn on history' });
    expect(screen.getByTestId('history-off-notice')).toHaveTextContent(/we record the events you open/);
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
    expect(screen.queryByText('Events you open will appear here')).toBeNull();
    await user.click(turnOn);
    await waitFor(() => expect(calls).toContain('update:{"keepViewHistory":true}'));
    await waitFor(() => expect(screen.queryByTestId('history-off-notice')).toBeNull());
  });

  it('renders nothing and fetches nothing when signed out', async () => {
    mockSession = null;
    renderPage();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('heading')).toBeNull();
    expect(historyVariables).toHaveLength(0);
  });

  describe('review round 4 (patches)', () => {
    it('uses no undefined shadow-hard class: the header card and the notice carry the theme shadow', async () => {
      keep = false;
      pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
      const { container } = renderPage();
      await screen.findByTestId('history-off-notice');
      expect(container.querySelector('[class*="shadow-hard"]')).toBeNull();
      expect(container.querySelector('header')?.className).toMatch(/\bshadow\b/);
      expect(screen.getByTestId('history-off-notice').className).toMatch(/\bshadow\b/);
      expect(screen.getByRole('button', { name: 'Back' }).className).toContain('shadow-sm');
    });

    it('a failed next page shows an inline retry, stops the sentinel, and the retry loads it', async () => {
      const user = userEvent.setup();
      failNextPage = true;
      pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: true }, { items: [item('c', 'Charlie Fest', 3)], hasMore: false }];
      renderPage();
      await screen.findByText('Alpha Fest');
      await waitFor(() => expect(scrollOptions?.hasNextPage).toBe(true));
      await act(async () => { await scrollOptions!.fetchNextPage(); });
      expect(await screen.findByText('Could not load more events. Try again.')).toBeInTheDocument();
      expect(screen.getByText('Alpha Fest')).toBeInTheDocument();
      expect(scrollOptions?.hasNextPage).toBe(false);
      expect(screen.queryByText('History is kept for 90 days.')).toBeNull();
      failNextPage = false;
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Charlie Fest')).toBeInTheDocument();
      expect(screen.queryByText('Could not load more events. Try again.')).toBeNull();
    });

    it('keeps every group heading id unique when the same bucket comes back in an out-of-order list', async () => {
      pages = [{ items: [item('a', 'Alpha Fest', 1), item('b', 'Bravo Fest', 60), item('c', 'Charlie Fest', 2)], hasMore: false }];
      const { container } = renderPage();
      await screen.findByText('Charlie Fest');
      const ids = Array.from(container.querySelectorAll('[id]')).map((el) => el.id);
      expect(ids.filter((id) => id.startsWith('history-group-'))).toHaveLength(3);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('does not read as complete when the server has more but the last item gives no cursor; the retry reads the list again', async () => {
      const user = userEvent.setup();
      pages = [{ items: [{ ...item('a', 'Alpha Fest', 1), lastViewedAt: null }, item('b', 'Bravo Fest', 2)].reverse(), hasMore: true }];
      renderPage();
      await screen.findByText('Bravo Fest');
      expect(screen.queryByText('History is kept for 90 days.')).toBeNull();
      expect(screen.getByRole('alert')).toHaveTextContent('Could not load more events.');
      const before = historyVariables.length;
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(historyVariables.length).toBeGreaterThan(before));
      expect(historyVariables[before].historyCursor).toBeNull();
    });

    it('shows the empty state when the grouping leaves every entry out (no valid time)', async () => {
      pages = [{ items: [{ ...item('a', 'Alpha Fest', 1), lastViewedAt: null }], hasMore: false }];
      renderPage();
      expect(await screen.findByText('Events you open will appear here')).toBeInTheDocument();
      expect(screen.queryByText('Alpha Fest')).toBeNull();
    });

    it('Back goes to the previous page when there is one, and to the home page on a direct open', async () => {
      const user = userEvent.setup();
      pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
      renderPage();
      await screen.findByText('Alpha Fest');
      await user.click(screen.getByRole('button', { name: 'Back' }));
      expect(mockPush).toHaveBeenCalledWith('/');
      expect(mockBack).not.toHaveBeenCalled();
      Object.defineProperty(window.history, 'length', { configurable: true, value: 3 });
      await user.click(screen.getByRole('button', { name: 'Back' }));
      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('an emptied list replaces the frozen order of an earlier visit with an empty one', async () => {
      useHistoryOrderStore.getState().setOrder('user-1', [{ id: 'old', slug: 'old' } as any]);
      renderPage();
      await screen.findByText('Events you open will appear here');
      await waitFor(() => expect(useHistoryOrderStore.getState().entries).toEqual([]));
    });

    it('moves the focus to the page title when the button that held it goes away (Clear all, Turn on history)', async () => {
      const user = userEvent.setup();
      pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
      renderPage();
      await screen.findByText('Alpha Fest');
      await user.click(screen.getByRole('button', { name: 'Clear all' }));
      await user.click(await screen.findByRole('button', { name: 'Delete all' }));
      await screen.findByText('Events you open will appear here');
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    });

    it('moves the focus to the page title after "Turn on history"', async () => {
      const user = userEvent.setup();
      keep = false;
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Turn on history' }));
      await waitFor(() => expect(screen.queryByTestId('history-off-notice')).toBeNull());
      expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    });
  });

  describe('review round 2 (patches)', () => {
    it('does not refetch on window focus, so the order frozen for Next and Previous is not rewritten under the user', async () => {
      pages = [{ items: [item('a', 'Alpha Fest', 1), item('b', 'Bravo Fest', 2)], hasMore: false }];
      renderPage();
      await screen.findByText('Bravo Fest');
      await waitFor(() => expect(useHistoryOrderStore.getState().entries.map((e) => e.id)).toEqual(['a', 'b']));
      const before = historyVariables.length;
      // The server moved an opened event to the top; a focus refetch would now reorder the list.
      pages = [{ items: [item('b', 'Bravo Fest', 0), item('a', 'Alpha Fest', 1)], hasMore: false }];
      await act(async () => {
        window.dispatchEvent(new Event('visibilitychange'));
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(historyVariables.length).toBe(before);
      expect(useHistoryOrderStore.getState().entries.map((e) => e.id)).toEqual(['a', 'b']);
    });

    it('freezes only the entries the page shows: one the grouping leaves out is not in the order', async () => {
      pages = [{ items: [item('a', 'Alpha Fest', 1), { ...item('x', 'Ghost Fest', 2), lastViewedAt: null }, item('b', 'Bravo Fest', 3)], hasMore: false }];
      renderPage();
      await screen.findByText('Bravo Fest');
      await waitFor(() => expect(useHistoryOrderStore.getState().entries.map((e) => e.id)).toEqual(['a', 'b']));
    });

    it('draws no end-of-list line next to the "could not load more" alert', async () => {
      failNextPage = true;
      pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: true }];
      renderPage();
      await screen.findByText('Alpha Fest');
      await waitFor(() => expect(scrollOptions?.hasNextPage).toBe(true));
      await act(async () => { await scrollOptions!.fetchNextPage(); });
      await screen.findByText('Could not load more events. Try again.');
      expect(screen.queryByText("You've reached the end of the list.")).toBeNull();
    });

    it('a failed settings read shows the load error with a retry, not a page that reads the switch as on', async () => {
      const user = userEvent.setup();
      keep = false;
      failSettings = true;
      pages = [{ items: [item('a', 'Alpha Fest', 1)], hasMore: false }];
      renderPage();
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your viewed history.');
      expect(screen.queryByTestId('history-off-notice')).toBeNull();
      // The destructive button is not live beside the load error (review 2, patch 4).
      expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
      failSettings = false;
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Alpha Fest')).toBeInTheDocument();
      expect(screen.getByTestId('history-off-notice')).toHaveTextContent('Viewed history is off');
    });

    it('the stalled-list retry starts again from the first page only (the loaded pages are dropped)', async () => {
      const user = userEvent.setup();
      pages = [
        { items: [item('b', 'Bravo Fest', 2), { ...item('a', 'Alpha Fest', 1), lastViewedAt: null }], hasMore: true },
      ];
      renderPage();
      await screen.findByText('Bravo Fest');
      const before = historyVariables.length;
      pages = [{ items: [item('c', 'Charlie Fest', 1)], hasMore: false }];
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Charlie Fest')).toBeInTheDocument();
      expect(historyVariables.slice(before).map((v) => v.historyCursor)).toEqual([null]);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('every loaded entry without a valid time while the server has more: the stalled alert and retry show, and no "Clear all"', async () => {
      pages = [{ items: [{ ...item('a', 'Alpha Fest', 1), lastViewedAt: null }], hasMore: true }];
      renderPage();
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not load more events.');
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(screen.queryByText('Events you open will appear here')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
    });
  });
});
