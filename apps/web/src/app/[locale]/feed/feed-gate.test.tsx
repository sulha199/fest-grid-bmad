import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Story 16.12 (AD-75 rule 2): /feed is gated on the page by useRequireModerator(); nobody else mounts the Feed.
const mockReplace = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: mockReplace, back: vi.fn() }),
}));

let mockSession: unknown = null;
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false }),
}));

const mockRequestLogin = vi.fn((): Promise<boolean> => new Promise<boolean>(() => undefined));
vi.mock('@/components/providers/login-prompt-provider', () => ({
  useLoginPrompt: () => ({ requestLogin: mockRequestLogin }),
}));

let mockMe: { data?: { me: { role: string } }; status: string } = { status: 'pending' };
const mockMeEnabled = vi.fn();
vi.mock('@/generated/graphql', () => ({
  useMeQuery: (_client: unknown, _vars: unknown, options: { enabled: boolean }) => {
    mockMeEnabled(options.enabled);
    return mockMe;
  },
}));

const mockRequest = vi.fn();
vi.mock('@/lib/graphql-client', () => ({ graphqlClient: { request: (...args: unknown[]) => mockRequest(...args) } }));

// The content is the thing the gate keeps away: mounting it is what would start the Feed's requests.
const mockFeedMounted = vi.fn();
vi.mock('./feed-content', () => ({
  FeedContent: () => {
    mockFeedMounted();
    return <div>Feed content</div>;
  },
}));

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('@/lib/metadata', () => ({ buildPageMetadata: (m: unknown) => m }));

import FeedPage from './page';

describe('the /feed page gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = { access_token: 't' };
    mockMe = { status: 'pending' };
  });
  afterEach(cleanup);

  it('shows a signed-out visitor the sign-in popup and mounts nothing', async () => {
    mockSession = null;
    render(<FeedPage />);
    await waitFor(() => expect(mockRequestLogin).toHaveBeenCalled());
    expect(mockFeedMounted).not.toHaveBeenCalled();
    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockMeEnabled).toHaveBeenCalledWith(false);
  });

  it('sends a signed-in user home with replace, and makes no Feed request', async () => {
    mockMe = { status: 'success', data: { me: { role: 'user' } } };
    render(<FeedPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(screen.queryByText('Feed content')).not.toBeInTheDocument();
    expect(mockFeedMounted).not.toHaveBeenCalled();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('renders the Feed for a moderator', () => {
    mockMe = { status: 'success', data: { me: { role: 'moderator' } } };
    render(<FeedPage />);
    expect(screen.getByText('Feed content')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('keeps the loader while the role is pending: no Feed, no redirect', () => {
    render(<FeedPage />);
    expect(mockFeedMounted).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('sends a visitor whose role could not be read home, and never opens the Feed', async () => {
    mockMe = { status: 'error' };
    render(<FeedPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockFeedMounted).not.toHaveBeenCalled();
  });

  it('keeps a moderator whose role was already read when a refetch fails (useRequireModerator checks the role first)', () => {
    mockMe = { status: 'success', data: { me: { role: 'moderator' } } };
    const { rerender } = render(<FeedPage />);
    expect(screen.getByText('Feed content')).toBeInTheDocument();
    mockMe = { status: 'error', data: { me: { role: 'moderator' } } };
    rerender(<FeedPage />);
    expect(screen.getByText('Feed content')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
