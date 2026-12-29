import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../../locales/en.json';
import { AiFiltersContent } from './ai-filters-content';
import { Toaster } from 'sonner';

const mockRouterPush = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({
    push: mockRouterPush,
    replace: vi.fn(),
    back: vi.fn(),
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

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return {
    graphqlClient: new GraphQLClient('http://localhost:4000/graphql'),
  };
});

const mockFilters = [
  {
    id: 'filter-1',
    prompt: 'free rock concerts',
    resolvedFilter: {
      keyword: 'rock',
      categories: ['MUSIC'],
      isFree: true,
    },
    // Story 9.5 Task 10: an internally-consistent AND-of-leaves mirroring resolvedFilter exactly
    // -- the row now reads `.expression` (Task 9), so a drifted fixture here would silently lose
    // assertions once the renderer switches off `.resolvedFilter`.
    expression: {
      op: 'AND',
      children: [
        { field: 'keyword', value: 'rock' },
        { field: 'category', value: ['MUSIC'] },
        { field: 'isFree', value: true },
      ],
    },
    createdAt: '2026-08-01',
    updatedAt: '2026-08-01',
  },
  {
    id: 'filter-2',
    prompt: 'events in sleman or bantul',
    resolvedFilter: {},
    // Genuinely non-flat expression -- the concrete, user-visible proof that a saved grouped
    // filter's row summary is no longer silently flattened to "All events" (Story 9.4a's gap).
    expression: {
      op: 'OR',
      children: [
        { field: 'locationAdminArea', value: 'Sleman' },
        { field: 'locationAdminArea', value: 'Bantul' },
      ],
    },
    createdAt: '2026-08-02',
    updatedAt: '2026-08-02',
  },
];

let deleteCalls: { id: string; action: string }[] = [];
const aiCalls: string[] = [];

const server = setupServer(
  graphql.query('getMyAIEventFilters', () => {
    return HttpResponse.json({
      data: {
        myAIEventFilters: mockFilters,
      },
    });
  }),
  // Story 11.28: nothing on this page may call the AI. These handlers only record a call (and answer with an error).
  graphql.mutation('resolvePromptToEventFilter', () => {
    aiCalls.push('resolvePromptToEventFilter');
    return HttpResponse.json({ errors: [{ message: 'must not be called' }] });
  }),
  graphql.mutation('saveAIEventFilter', () => {
    aiCalls.push('saveAIEventFilter');
    return HttpResponse.json({ errors: [{ message: 'must not be called' }] });
  }),
  graphql.mutation('deleteAIEventFilter', ({ variables }) => {
    deleteCalls.push({ id: variables.id, action: variables.action });
    return HttpResponse.json({
      data: {
        deleteAIEventFilter: { id: variables.id },
      },
    });
  })
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.clearAllMocks();
  deleteCalls = [];
  aiCalls.length = 0;
  mockAuthLoading = false;
});
// Sonner removes a dismissed toast 200 ms later with a timer it does not clear on unmount. Let it fire while `window` still exists, or the
// run fails with "window is not defined" after the last test.
afterAll(async () => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  server.close();
});

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <Toaster />
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('AiFiltersContent', () => {
  it('asks signed-out visitors to sign in, without leaving the page', async () => {
    mockSession = null;
    renderWithProviders(<AiFiltersContent />);
    expect(mockRequestLogin).toHaveBeenCalled();
  });

  it('renders loading states and then displays saved filters', async () => {
    mockSession = { user: { id: 'user-1' } };
    renderWithProviders(<AiFiltersContent />);

    await waitFor(() => {
      expect(screen.getByText(/free rock concerts/i)).toBeInTheDocument();
    });

    // Verify it renders the summary via the shared renderer (e.g., contains 'rock' and 'free')
    expect(screen.getByText(/about 'rock'/i)).toBeInTheDocument();
    expect(screen.getByText(/free events only/i)).toBeInTheDocument();
  });

  // Story 9.5 Task 9/10: a non-flat saved filter's row summary renders its real grouped logic
  // instead of silently collapsing to "All events" (the bug this story and 9.4a together close).
  it('renders a non-flat saved filter row with the locale "or" word and both location names', async () => {
    mockSession = { user: { id: 'user-1' } };
    renderWithProviders(<AiFiltersContent />);

    await waitFor(() => {
      expect(screen.getByText(/events in sleman or bantul/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/in Sleman or in Bantul/i)).toBeInTheDocument();
  });

  it('navigates to Discovery with filter params when row is clicked', async () => {
    mockSession = { user: { id: 'user-1' } };
    renderWithProviders(<AiFiltersContent />);

    await waitFor(() => {
      expect(screen.getByText(/free rock concerts/i)).toBeInTheDocument();
    });

    const row = screen.getByText(/free rock concerts/i).closest('.cursor-pointer');
    expect(row).toBeInTheDocument();
    fireEvent.click(row!);

    const expectedParam = encodeURIComponent(JSON.stringify(mockFilters[0].resolvedFilter));
    const expectedExpressionParam = encodeURIComponent(JSON.stringify(mockFilters[0].expression));
    expect(mockRouterPush).toHaveBeenCalledWith(`/?ai_filter=${expectedParam}&ai_expression=${expectedExpressionParam}`);
  });

  // Epic 9 review P6: GraphQL returns EVERY declared FilterNode key, absent ones as explicit null.
  // The page used to hand that straight to the renderer and crashed for any user with a saved filter.
  describe('GraphQL null-padded rows (the real wire shape)', () => {
    const pad = (node: any): any =>
      node.op === 'AND' || node.op === 'OR'
        ? { op: node.op, field: null, value: null, children: node.children.map(pad), child: null }
        : { op: null, field: node.field, value: node.value, children: null, child: null };

    function useDefaultsPadded(rows: any[]) {
      server.use(
        graphql.query('getMyAIEventFilters', () =>
          HttpResponse.json({
            data: {
              myAIEventFilters: rows.map((row) => ({
                ...row,
                // A padded flat projection too: unset EventFilter fields arrive as null.
                resolvedFilter: row.resolvedFilter && Object.keys(row.resolvedFilter).length > 0
                  ? { accountId: null, types: null, categories: null, keyword: null, ...row.resolvedFilter }
                  : null,
                expression: pad(row.expression),
              })),
            },
          })
        )
      );
    }

    it('renders both a flat and a compound saved filter without crashing', async () => {
      mockSession = { user: { id: 'user-1' } };
      useDefaultsPadded(mockFilters);
      renderWithProviders(<AiFiltersContent />);

      await waitFor(() => {
        expect(screen.getByText(/free rock concerts/i)).toBeInTheDocument();
      });
      expect(screen.getByText(/events in sleman or bantul/i)).toBeInTheDocument();
      expect(screen.getByText(/in Sleman or in Bantul/i)).toBeInTheDocument();
    });

    it('opens a compound saved filter with a compact null-free expression and an {} ai_filter marker, never "null"', async () => {
      mockSession = { user: { id: 'user-1' } };
      useDefaultsPadded(mockFilters);
      renderWithProviders(<AiFiltersContent />);

      await waitFor(() => {
        expect(screen.getByText(/events in sleman or bantul/i)).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText(/events in sleman or bantul/i).closest('.cursor-pointer')!);

      expect(mockRouterPush).toHaveBeenCalledTimes(1);
      const url = mockRouterPush.mock.calls[0][0] as string;
      expect(url).toContain(`ai_filter=${encodeURIComponent('{}')}`);
      expect(url).not.toContain('null');
      expect(url).toContain(`ai_expression=${encodeURIComponent(JSON.stringify(mockFilters[1].expression))}`);
    });
  });

  it('triggers soft delete immediately and RESTORE on Undo', async () => {
    mockSession = { user: { id: 'user-1' } };
    renderWithProviders(<AiFiltersContent />);

    await waitFor(() => {
      expect(screen.getByText(/free rock concerts/i)).toBeInTheDocument();
    });

    const deleteButton = screen.getAllByLabelText('Delete')[0];
    fireEvent.click(deleteButton);

    await waitFor(() => {
      expect(deleteCalls).toContainEqual({ id: 'filter-1', action: 'DELETE' });
    });

    const undoButton = await screen.findByText('Undo');
    fireEvent.click(undoButton);

    await waitFor(() => {
      expect(deleteCalls).toContainEqual({ id: 'filter-1', action: 'RESTORE' });
    });
  });
});

// Story 11.28 (AC 16, 18): the entry is closed. The page shows the coming-soon note, keeps the list, offers no way to create a filter.
describe('AiFiltersContent - coming soon (Story 11.28)', () => {
  const NOTE = 'AI filters are coming soon.';

  it('shows the note under the header, above a saved list that stays usable, and calls no AI mutation', async () => {
    mockSession = { user: { id: 'user-1' } };
    renderWithProviders(<AiFiltersContent />);
    await waitFor(() => expect(screen.getByText(/free rock concerts/i)).toBeInTheDocument());

    const note = screen.getByTestId('ai-filters-coming-soon');
    expect(note).toHaveTextContent(NOTE);
    const heading = screen.getByRole('heading', { name: enMessages.MyAIFiltersPage.title });
    expect(heading.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const firstRow = screen.getByText(/free rock concerts/i);
    expect(note.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Not a button or a dialog: a static note with no close button.
    expect(note.querySelector('button')).toBeNull();
    expect(screen.queryByRole('button', { name: enMessages.MyAIFiltersPage.ctaLabel })).not.toBeInTheDocument();

    // A saved filter can still be applied, with no AI call.
    fireEvent.click(screen.getByText(/free rock concerts/i).closest('.cursor-pointer')!);
    expect(mockRouterPush).toHaveBeenCalledTimes(1);
    expect(aiCalls).toEqual([]);
  });

  it('shows the note with the empty state and does not render the "Try AI Filtering" button', async () => {
    mockSession = { user: { id: 'user-1' } };
    server.use(graphql.query('getMyAIEventFilters', () => HttpResponse.json({ data: { myAIEventFilters: [] } })));
    renderWithProviders(<AiFiltersContent />);
    await waitFor(() => expect(screen.getByText(enMessages.MyAIFiltersPage.emptyState)).toBeInTheDocument());

    expect(screen.getByTestId('ai-filters-coming-soon')).toHaveTextContent(NOTE);
    expect(screen.queryByRole('button', { name: enMessages.MyAIFiltersPage.ctaLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(aiCalls).toEqual([]);
  });

  it('shows the note in the error state', async () => {
    mockSession = { user: { id: 'user-1' } };
    server.use(graphql.query('getMyAIEventFilters', () => HttpResponse.json({ errors: [{ message: 'boom' }] })));
    renderWithProviders(<AiFiltersContent />);
    await waitFor(() => expect(screen.getByText(enMessages.MyAIFiltersPage.errorState)).toBeInTheDocument());
    expect(screen.getByTestId('ai-filters-coming-soon')).toHaveTextContent(NOTE);
    expect(aiCalls).toEqual([]);
  });

  it('shows no note while loading, and nothing for a signed-out visitor', async () => {
    mockSession = { user: { id: 'user-1' } };
    mockAuthLoading = true;
    const { unmount } = renderWithProviders(<AiFiltersContent />);
    expect(screen.queryByTestId('ai-filters-coming-soon')).not.toBeInTheDocument();
    unmount();

    mockAuthLoading = false;
    mockSession = null;
    renderWithProviders(<AiFiltersContent />);
    expect(screen.queryByTestId('ai-filters-coming-soon')).not.toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});
