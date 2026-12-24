import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../../locales/en.json';
import WidgetsPage from './page';

const mockRouterPush = vi.fn();
const mockRouter = { push: mockRouterPush, replace: vi.fn(), back: vi.fn() };

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => mockRouter,
}));

let mockSession: { user: { id: string } } | null = null;
let mockAuthLoading = true;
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

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return {
    graphqlClient: new GraphQLClient('http://localhost:4000/graphql'),
  };
});

const EMPTY_STATE_TEXT = /You haven't generated any widgets yet/;

let widgetRequests = 0;
const server = setupServer(
  graphql.query('myWidgets', () => {
    widgetRequests += 1;
    return HttpResponse.json({
      data: {
        myWidgets: [
          {
            __typename: 'Widget',
            id: 'abcdef12-0000-4000-8000-000000000001',
            filters: {},
            displayMode: 'CARD',
            theme: 'LIGHT',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    });
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  widgetRequests = 0;
  mockSession = null;
  mockAuthLoading = true;
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <WidgetsPage />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  return {
    queryClient,
    container: view.container,
    rerender: () => view.rerender(tree()),
  };
}

const skeletons = (container: HTMLElement) => container.querySelectorAll('.animate-pulse');

describe('WidgetsPage session gate', () => {
  it('sends no widgets request and shows the loading state while auth is loading', () => {
    const { container, queryClient } = renderPage();

    expect(queryClient.isFetching()).toBe(0);
    expect(widgetRequests).toBe(0);
    expect(skeletons(container)).toHaveLength(2);
    expect(screen.queryByText(EMPTY_STATE_TEXT)).not.toBeInTheDocument();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it('sends no widgets request without a session and asks to sign in', () => {
    mockAuthLoading = false;

    const { queryClient } = renderPage();

    expect(queryClient.isFetching()).toBe(0);
    expect(widgetRequests).toBe(0);
    expect(mockRequestLogin).toHaveBeenCalled();
  });

  it('sends the widgets request once the session exists', async () => {
    const { container, queryClient, rerender } = renderPage();
    expect(queryClient.isFetching()).toBe(0);

    mockSession = { user: { id: 'user-1' } };
    mockAuthLoading = false;
    rerender();

    // The request is in flight: still the loading state, never the empty state.
    expect(skeletons(container)).toHaveLength(2);
    expect(screen.queryByText(EMPTY_STATE_TEXT)).not.toBeInTheDocument();

    expect(await screen.findByText('Widget: abcdef12')).toBeInTheDocument();
    expect(widgetRequests).toBe(1);
    expect(mockRouterPush).not.toHaveBeenCalled();
  });
});
