import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ModeratorToolsContent } from './moderator-tools-content';
import enMessages from '../../../../../locales/en.json';

// Mock useRouter/Link
const mockPush = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), back: vi.fn() }),
  Link: ({ children, href }: any) => <a href={href}>{children}</a>,
}));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));

vi.mock('@/features/auth/use-require-moderator', () => ({
  useRequireModerator: () => ({ status: 'authorized' }),
}));

let mockSession: { user: { id: string } } | null = { user: { id: 'u1' } };
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false }),
}));
const mockRequireSession = vi.fn();
vi.mock('@/features/auth/use-require-session', () => ({ useRequireSession: () => mockRequireSession() }));

// Mock sub-components so we don't need to mock all their internal queries/hooks
vi.mock('./actor-runs-content', () => ({
  ActorRunsContent: () => <div data-testid="actor-runs-content">Actor Runs Content Panel</div>,
}));
vi.mock('./unprocessed-payloads-content', () => ({
  UnprocessedPayloadsContent: () => <div data-testid="unprocessed-payloads-content">Unprocessed Payloads Content Panel</div>,
}));
vi.mock('./moderator-accounts-content', () => ({
  ModeratorAccountsContent: () => <div data-testid="moderator-accounts-content">Moderator Accounts Content Panel</div>,
}));

vi.mock('./link-blocks-content', () => ({
  LinkBlocksContent: () => <div data-testid="link-blocks-content">Link Blocks Content Panel</div>,
}));

vi.mock('./event-groups-content', () => ({
  EventGroupsContent: () => <div data-testid="event-groups-content">Event Groups Content Panel</div>,
}));

let mockTab = 'actor-runs';
// One call changes both URL parameters (`useQueryStates`): `{ tab, group }`.
const mockSetParams = vi.fn((val: { tab?: string; group?: string | null }) => { if (val.tab) mockTab = val.tab; });

vi.mock('nuqs', () => ({
  useQueryStates: () => [{ tab: mockTab, group: 'made-up-group-id' }, mockSetParams],
  parseAsString: {},
  parseAsStringEnum: () => ({ withDefault: (val: any) => ({ defaultValue: val }) }),
}));

const mergedMessages = {
  ...enMessages,
  ModeratorToolsPage: {
    ...enMessages.ModeratorToolsPage,
    pageDescription: 'Manage scraper operations, runs, and payloads.',
  },
};

describe('ModeratorToolsContent Integration', () => {
  let qc: QueryClient;
  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    mockTab = 'actor-runs';
    mockSession = { user: { id: 'u1' } };
  });

  it('signed out: asks for a sign-in and leaves the page empty', () => {
    mockSession = null;
    const { container } = render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    expect(mockRequireSession).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders all three tab triggers, matches active tab, and updates URL on tab switch', async () => {
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );

    // Verify page headers are rendered
    expect(screen.getByText('Moderator Tools')).toBeInTheDocument();
    expect(screen.getByText('Manage scraper operations, runs, and payloads.')).toBeInTheDocument();

    // Verify triggers are present
    const actorRunsTrigger = screen.getByRole('tab', { name: /actor runs/i });
    const unprocessedTrigger = screen.getByRole('tab', { name: /unprocessed payloads/i });
    const accountsTrigger = screen.getByRole('tab', { name: /accounts/i });
    expect(actorRunsTrigger).toBeInTheDocument();
    expect(unprocessedTrigger).toBeInTheDocument();
    expect(accountsTrigger).toBeInTheDocument();

    // Verify default active tab is Actor Runs
    expect(screen.getByTestId('actor-runs-content')).toBeInTheDocument();
    expect(screen.queryByTestId('unprocessed-payloads-content')).not.toBeInTheDocument();
    expect(screen.queryByTestId('moderator-accounts-content')).not.toBeInTheDocument();

    // Click unprocessed payloads trigger
    const user = userEvent.setup();
    await user.click(unprocessedTrigger);

    // Expect mockSetParams to have been called to update query param
    expect(mockSetParams).toHaveBeenCalledWith({ tab: 'unprocessed-payloads', group: null });

    // Simulate query param change
    mockTab = 'unprocessed-payloads';
    rerender(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );

    // Verify it changed panel
    expect(screen.queryByTestId('actor-runs-content')).not.toBeInTheDocument();
    expect(screen.getByTestId('unprocessed-payloads-content')).toBeInTheDocument();
    expect(screen.queryByTestId('moderator-accounts-content')).not.toBeInTheDocument();

    // Click accounts trigger
    await user.click(accountsTrigger);

    // Expect mockSetParams to have been called to update query param
    expect(mockSetParams).toHaveBeenCalledWith({ tab: 'accounts', group: null });

    // Simulate query param change
    mockTab = 'accounts';
    rerender(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );

    // Verify it changed panel to the Accounts tab
    expect(screen.queryByTestId('actor-runs-content')).not.toBeInTheDocument();
    expect(screen.queryByTestId('unprocessed-payloads-content')).not.toBeInTheDocument();
    expect(screen.getByTestId('moderator-accounts-content')).toBeInTheDocument();
  });

  it('switching tab clears ?group=, so an open group does not leak into the other tabs or come back later', async () => {
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    await userEvent.setup().click(screen.getByRole('tab', { name: /accounts/i }));
    expect(mockSetParams).toHaveBeenCalledWith({ tab: 'accounts', group: null });
  });

  it('a click on the tab that is already active changes nothing, so an open group stays open', async () => {
    mockTab = 'event-groups';
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Event groups' }));
    expect(mockSetParams).not.toHaveBeenCalled();
    mockTab = 'actor-runs';
  });

  it('has a Link Blocks tab that opens through ?tab=link-blocks', async () => {
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Link Blocks' }));
    expect(mockSetParams).toHaveBeenCalledWith({ tab: 'link-blocks', group: null });
    mockTab = 'link-blocks';
    rerender(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    expect(screen.getByTestId('link-blocks-content')).toBeInTheDocument();
    expect(screen.queryByTestId('actor-runs-content')).not.toBeInTheDocument();
  });

  it('has an Event groups tab that opens through ?tab=event-groups (Story 13.1 part B)', async () => {
    mockTab = 'actor-runs';
    const tree = () => (
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={mergedMessages}>
          <ModeratorToolsContent />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(tree());
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Event groups' }));
    expect(mockSetParams).toHaveBeenCalledWith({ tab: 'event-groups', group: null });
    mockTab = 'event-groups';
    rerender(tree());
    expect(screen.getByTestId('event-groups-content')).toBeInTheDocument();
    expect(screen.queryByTestId('actor-runs-content')).not.toBeInTheDocument();
  });
});
