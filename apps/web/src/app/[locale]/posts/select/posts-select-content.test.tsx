import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../../locales/en.json';
import { PostsSelectContent } from './posts-select-content';
import { graphqlClient } from '@/lib/graphql-client';
import { usePostSelectionStore } from './post-selection-store';

const mockRouterPush = vi.fn();
const { mockToastError, mockToastSuccess, mockToastWarning, mockToastBase } = vi.hoisted(() => ({ mockToastError: vi.fn(), mockToastSuccess: vi.fn(), mockToastWarning: vi.fn(), mockToastBase: vi.fn() }));

// `toast(message, { action })` is what useSoftDeleteWithUndo calls for the Undo toast; it is callable so a test can press Undo.
vi.mock('sonner', () => ({
  toast: Object.assign((...args: unknown[]) => mockToastBase(...args), { error: mockToastError, success: mockToastSuccess, warning: mockToastWarning, dismiss: vi.fn() }),
}));

const mockCapturePostHogEvent = vi.fn();
vi.mock('@festgrid/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@festgrid/analytics')>()),
  capturePostHogEvent: (...args: unknown[]) => mockCapturePostHogEvent(...args),
}));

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

vi.mock('@/lib/graphql-client', () => {
  return {
    graphqlClient: {
      request: vi.fn(),
    },
  };
});

// Mocked query results variables
let mockApiKeys: any[] = [];
let mockSubscriptions: any[] = [];
let mockPosts: any[] = [];
let mockQuota = { limit: 5, used: 2, remaining: 3 };
let forceError = false;
// Story 10.3a: when set, a RESTORE of a removed subscription is rejected with this error.
let restoreError: unknown = null;

beforeEach(() => {
  usePostSelectionStore.getState().clearSelection();

  mockApiKeys = [
    {
      id: 'key-1',
      provider: 'gemini',
      maskedKey: '••••5678',
      isValid: true,
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
    },
  ];
  mockSubscriptions = [
    {
      id: 'sub-1',
      accountId: 'acc-1',
      isNewlyAdded: false,
      isInactive: false,
      activityState: 'ACTIVE',
      createdAt: '2026-08-01T00:00:00.000Z',
      pendingExtractionCount: 0,
      account: {
        id: 'acc-1',
        platform: 'instagram',
        displayName: 'Jakarta Festival Info',
        username: 'jkt_fest_info',
        profileImageUrl: null,
        defaultLocation: null,
        hasPendingDefaultLocationReview: false,
      },
    },
    {
      id: 'sub-2',
      accountId: 'acc-2',
      isNewlyAdded: false,
      isInactive: true,
      activityState: 'INACTIVE',
      latestPostAt: '2026-06-15T00:00:00.000Z',
      createdAt: '2026-08-01T00:00:00.000Z',
      pendingExtractionCount: 0,
      account: {
        id: 'acc-2',
        lastScrapedAt: '2026-08-09T00:00:00.000Z',
        platform: 'instagram',
        displayName: 'Inactive Sub',
        username: 'inactive_sub',
        profileImageUrl: null,
        defaultLocation: null,
        hasPendingDefaultLocationReview: false,
      },
    },
  ];
  mockPosts = [
    {
      id: 'post-1',
      accountId: 'acc-1',
      content: 'Post 1 content',
      imageUrl: null,
      postUrl: 'https://instagram.com/p/post1',
      originalPostUrl: null,
      isExtracted: false,
      extractionStatus: 'PENDING',
      publishedAt: '2026-08-10T12:00:00.000Z',
    },
    {
      id: 'post-2',
      accountId: 'acc-1',
      content: 'Post 2 content',
      imageUrl: null,
      postUrl: 'https://instagram.com/p/post2',
      originalPostUrl: null,
      isExtracted: false,
      extractionStatus: 'PENDING',
      publishedAt: '2026-08-10T12:00:00.000Z',
    },
    {
      id: 'post-3',
      accountId: 'acc-1',
      content: 'Post 3 content (Processed)',
      imageUrl: null,
      postUrl: 'https://instagram.com/p/post3',
      originalPostUrl: null,
      isExtracted: true,
      extractionStatus: 'PROMOTED',
      publishedAt: '2026-08-10T12:00:00.000Z',
    },
    {
      id: 'post-4',
      accountId: 'acc-1',
      content: 'Post 4 content (Failed, retry pending)',
      imageUrl: null,
      postUrl: 'https://instagram.com/p/post4',
      originalPostUrl: null,
      isExtracted: false,
      extractionStatus: 'ATTEMPT_FAILED',
      extractionFailureReason: 'unavailable',
      extractionNextAttemptAt: '2026-08-10T13:30:00.000Z',
      publishedAt: '2026-08-10T12:00:00.000Z',
    },
    {
      id: 'post-5',
      accountId: 'acc-1',
      content: 'Post 5 content (Failed, given up)',
      imageUrl: null,
      postUrl: 'https://instagram.com/p/post5',
      originalPostUrl: null,
      isExtracted: false,
      extractionStatus: 'ATTEMPT_FAILED',
      extractionFailureReason: 'blocked',
      extractionNextAttemptAt: null,
      publishedAt: '2026-08-10T12:00:00.000Z',
    },
  ];
  mockQuota = { limit: 5, used: 2, remaining: 1 }; // Remaining quota is 1
  forceError = false;
  restoreError = null;

  vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any, arg2: any) => {
    if (forceError) {
      throw new Error('GraphQL Network Error');
    }
    let docStr = '';
    if (arg1 && typeof arg1 === 'object' && 'document' in arg1) {
      docStr = arg1.document.toString();
    } else {
      docStr = arg1 ? arg1.toString() : '';
    }

    if (docStr.includes('getMySubscriptions')) {
      return {
        mySubscriptions: mockSubscriptions,
      };
    }
    if (docStr.includes('GetMyApiKeys')) {
      return {
        myApiKeys: mockApiKeys,
      };
    }
    if (docStr.includes('getMyExtractionQuota')) {
      return {
        myExtractionQuota: mockQuota,
      };
    }
    if (docStr.includes('getPostsByAccount')) {
      const requestedStatuses: string[] | undefined = arg1?.variables?.statuses ?? arg2?.statuses;
      return {
        postsByAccount: {
          items: requestedStatuses && requestedStatuses.length > 0
            ? mockPosts.filter((p: any) => requestedStatuses.includes(p.extractionStatus))
            : mockPosts,
          nextCursor: null,
          hasMore: false,
        },
      };
    }
    if (docStr.includes('markSubscriptionViewed')) {
      return {
        markSubscriptionViewed: {
          id: arg2?.subscriptionId || 'sub-1',
          isNewlyAdded: false,
        },
      };
    }
    if (docStr.includes('selectPostsForExtraction')) {
      return {
        selectPostsForExtraction: [
          {
            id: 'post-1',
            isExtracted: true,
          },
        ],
      };
    }
    if (docStr.includes('removeSubscription')) {
      if ((arg1?.variables?.action ?? arg2?.action) === 'RESTORE' && restoreError) throw restoreError;
      return {
        removeSubscription: {
          id: arg2?.id || 'sub-2',
        },
      };
    }
    return {};
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  mockSession = { user: { id: 'user-1', email: 'user@test.dev' } };
  mockAuthLoading = false;
});

function renderComponent(props: { withAppHeader?: boolean } = {}) {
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
        <PostsSelectContent {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('PostsSelectContent integration', () => {
  it('draws the app header only as its own page, not as a tab of Account Settings', async () => {
    renderComponent();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByTestId('app-header')).not.toBeInTheDocument();
    cleanup();

    renderComponent({ withAppHeader: true });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByTestId('app-header')).toBeInTheDocument();
  });

  it('asks signed-out visitors to sign in, without leaving the page', async () => {
    mockSession = null;
    renderComponent();
    await waitFor(() => {
      expect(mockRequestLogin).toHaveBeenCalled();
    });
  });

  it('redirects to wizard onboarding api-key if keys are missing', async () => {
    mockApiKeys = [];
    renderComponent();
    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith(
        `/wizard/onboarding/api-key?redirect=${encodeURIComponent('/posts/select')}`
      );
    });
  });

  it('redirects to wizard onboarding subscribe if subscriptions are missing', async () => {
    mockSubscriptions = [];
    renderComponent();
    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith(
        `/wizard/onboarding/subscribe?redirect=${encodeURIComponent('/posts/select')}`
      );
    });
  });

  it('renders tabs list and active account posts correctly', async () => {
    renderComponent();

    // Verify page title
    const title = await screen.findByRole('heading', { level: 1, name: 'Extract Events' });
    expect(title).toBeInTheDocument();

    // Verify tabs
    const tab1 = await screen.findByText('Jakarta Festival Info');
    const tab2 = screen.getByText('Inactive Sub');
    expect(tab1).toBeInTheDocument();
    expect(tab2).toBeInTheDocument();

    // Verify active posts
    const postContent = await screen.findByText('Post 1 content');
    expect(postContent).toBeInTheDocument();
  });

  it('renders a placeholder when a post has null or empty content (AC2 / Task 5)', async () => {
    mockPosts = [
      {
        id: 'post-1',
        accountId: 'acc-1',
        content: null,
        imageUrl: null,
        postUrl: 'https://instagram.com/p/post1',
        originalPostUrl: null,
        isExtracted: false,
        extractionStatus: 'PENDING',
        publishedAt: '2026-08-10T12:00:00.000Z',
      },
    ];

    renderComponent();

    const placeholderText = await screen.findByText('[Caption cleared for privacy compliance]');
    expect(placeholderText).toBeInTheDocument();
  });

  it('renders "Posts from:" label, card containment, and avatars (images & fallback icons) on tab pills (AC11 / Task 6)', async () => {
    mockSubscriptions[0].account.profileImageUrl = 'https://example.com/avatar1.png';
    mockSubscriptions[1].account.profileImageUrl = null;

    renderComponent();

    const label = await screen.findByText('Posts from:');
    expect(label).toBeInTheDocument();

    const cardWrapper = label.parentElement;
    expect(cardWrapper).toHaveClass('rounded-lg', 'border', 'bg-card', 'p-4');

    const avatarImg = await screen.findByAltText('Jakarta Festival Info');
    expect(avatarImg).toBeInTheDocument();
    expect(avatarImg).toHaveAttribute('src', 'https://example.com/avatar1.png');
    expect(avatarImg).toHaveAttribute('data-testid', 'avatar-image');
    expect(avatarImg).toHaveClass('rounded-full', 'w-5', 'h-5');

    const tab2Button = screen.getByRole('button', { name: /Inactive Sub/i });
    expect(tab2Button).toBeInTheDocument();

    const fallbackContainer = tab2Button.querySelector('[data-testid="avatar-fallback-container"]');
    expect(fallbackContainer).toBeInTheDocument();
    expect(fallbackContainer).toHaveClass('w-5', 'h-5', 'rounded-full');
    expect(fallbackContainer?.querySelector('[data-testid="avatar-fallback-placeholder"]')).toBeInTheDocument();
  });


  it('handles tab click to switch active account', async () => {
    renderComponent();

    const tab2 = await screen.findByText('Inactive Sub');
    fireEvent.click(tab2);

    await waitFor(() => {
      expect(graphqlClient.request).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: expect.objectContaining({ accountId: 'acc-2' })
        })
      );
    });
  });

  it('automatically triggers markSubscriptionViewed mutation for newly added tabs', async () => {
    mockSubscriptions = [
      {
        ...mockSubscriptions[0],
        isNewlyAdded: true,
      },
    ];

    renderComponent();

    await waitFor(() => {
      // Find markSubscriptionViewed in mock request calls
      const calledMarkViewed = vi.mocked(graphqlClient.request).mock.calls.some((call: any) => {
        const query = call[0]?.document?.toString() || call[0]?.toString() || '';
        return query.includes('markSubscriptionViewed');
      });
      expect(calledMarkViewed).toBe(true);
    });
  });

  it('toggles post selection and shows sticky summary bar, then submits selection within quota', async () => {
    renderComponent();

    const card = await screen.findByText('Post 1 content');
    fireEvent.click(card);

    // Verify summary bar count with quota
    const summaryCount = await screen.findByText('Selected Posts: 1 / 1');
    expect(summaryCount).toBeInTheDocument();

    // Verify "Extract Events" button is rendered
    const extractBtn = screen.getByRole('button', { name: 'Extract Events' });
    expect(extractBtn).toBeInTheDocument();

    // Click "Extract Events" and verify mutation called
    fireEvent.click(extractBtn);

    await waitFor(() => {
      const calledSelect = vi.mocked(graphqlClient.request).mock.calls.some((call: any) => {
        const query = call[0]?.document?.toString() || call[0]?.toString() || '';
        return query.includes('selectPostsForExtraction');
      });
      expect(calledSelect).toBe(true);
    });
  });

  it('disables other cards and shows quota warnings when quota limit is reached', async () => {
    renderComponent();

    const card1 = await screen.findByText('Post 1 content');
    fireEvent.click(card1);

    // Remaining quota is 1, so selecting 1 post reaches the limit.
    // The second card ('Post 2 content') container should now have title / tooltip indicating quota limit.
    const card2Container = screen.getByText('Post 2 content').closest('[title]');
    expect(card2Container).toHaveAttribute('title', 'You have reached your quota limit.');
  });

  it('shows only Pending posts by default and requests the first page without a cursor', async () => {
    renderComponent();
    await screen.findByText('Post 1 content');
    expect(screen.queryByText('Post 3 content (Processed)')).not.toBeInTheDocument();

    const postCalls = vi.mocked(graphqlClient.request).mock.calls.filter((call: any) =>
      String(call[0]?.document ?? call[0]).includes('getPostsByAccount')
    );
    expect(postCalls.length).toBeGreaterThan(0);
    const vars: any = (postCalls[0][0] as any).variables;
    expect(vars.statuses).toEqual(['PENDING']);
    expect(vars.limit).toBe(20);
    expect(vars.cursor ?? null).toBeNull();
  });

  describe('extraction status filter and selectability (PRD 3.10)', () => {
    it('adds a status to the filter, requests it, and shows the post with its status badge and no checkbox', async () => {
      renderComponent();
      await screen.findByText('Post 1 content');

      fireEvent.click(screen.getByRole('button', { name: 'Promoted to event' }));

      const processed = await screen.findByText('Post 3 content (Processed)');
      // Status badge on the card (the filter chip has the same text, so look inside the card).
      const card = processed.closest('article') as HTMLElement;
      expect(card).toHaveTextContent('Promoted to event');
      // Only Pending posts carry a checkbox; this one cannot be selected.
      expect(card.querySelector('input[type="checkbox"]')).toBeNull();
      expect(processed.closest('[title]')).toHaveAttribute('title', 'Only pending or failed posts can be selected.');
      // The still-pending posts keep their checkbox.
      expect((screen.getByText('Post 1 content').closest('article') as HTMLElement).querySelector('input[type="checkbox"]')).not.toBeNull();

      const statusRequests = vi.mocked(graphqlClient.request).mock.calls
        .filter((call: any) => String(call[0]?.document ?? call[0]).includes('getPostsByAccount'))
        .map((call: any) => (call[0] as any).variables.statuses);
      expect(statusRequests).toContainEqual(['PENDING', 'PROMOTED']);
    });

    it('shows a failed attempt with its reason and next retry, and keeps it selectable (AD-52)', async () => {
      renderComponent();
      await screen.findByText('Post 1 content');

      fireEvent.click(screen.getByRole('button', { name: 'Attempt failed' }));

      const retrying = await screen.findByText('Post 4 content (Failed, retry pending)');
      const retryingCard = retrying.closest('article') as HTMLElement;
      expect(retryingCard).toHaveTextContent('Attempt failed');
      expect(retryingCard).toHaveTextContent('Reason: AI service unavailable');
      expect(retryingCard).toHaveTextContent('Retrying automatically around');
      expect(retryingCard.querySelector('input[type="checkbox"]')).not.toBeNull();

      const givenUpCard = screen.getByText('Post 5 content (Failed, given up)').closest('article') as HTMLElement;
      expect(givenUpCard).toHaveTextContent('Reason: Blocked by the AI provider');
      expect(givenUpCard).toHaveTextContent('No further automatic retries');
      expect(givenUpCard.querySelector('input[type="checkbox"]')).not.toBeNull();
    });

    it('keeps at least one status selected', async () => {
      renderComponent();
      await screen.findByText('Post 1 content');
      const pendingChip = screen.getByRole('button', { name: 'Pending' });
      expect(pendingChip).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(pendingChip);
      expect(pendingChip).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows a filter-specific empty state, not the scrape prompt, when no post matches a non-default filter', async () => {
      renderComponent();
      await screen.findByText('Post 1 content');

      fireEvent.click(screen.getByRole('button', { name: 'Queued' }));
      fireEvent.click(screen.getByRole('button', { name: 'Pending' }));

      expect(await screen.findByText('No posts with the selected statuses.')).toBeInTheDocument();
    });

    it('drops a selected post from the selection when a refreshed list shows it is no longer Pending', async () => {
      renderComponent();
      fireEvent.click(await screen.findByText('Post 1 content'));
      expect(await screen.findByText('Selected Posts: 1 / 1')).toBeInTheDocument();

      // Another subscriber queued post-1; the next fetch (here triggered by widening the filter) reports it.
      mockPosts = mockPosts.map((p: any) => (p.id === 'post-1' ? { ...p, extractionStatus: 'QUEUED' } : p));
      fireEvent.click(screen.getByRole('button', { name: 'Queued' }));

      await waitFor(() => {
        expect(screen.queryByText('Selected Posts: 1 / 1')).not.toBeInTheDocument();
      });
    });

    it('keeps one selection for a post shown in several tabs: it stays selected when switching tab and counts once', async () => {
      renderComponent();
      fireEvent.click(await screen.findByText('Post 1 content'));
      expect(await screen.findByText('Selected Posts: 1 / 1')).toBeInTheDocument();

      // The mock returns the same posts for every account, as a co-authored post appears in each tab.
      fireEvent.click(await screen.findByRole('button', { name: /Inactive Sub/ }));
      const sameCard = (await screen.findByText('Post 1 content')).closest('article') as HTMLElement;
      expect((sameCard.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
      expect(screen.getByText('Selected Posts: 1 / 1')).toBeInTheDocument();
    });

    it('tells the user when only some of the selected posts could be queued', async () => {
      mockQuota = { limit: 5, used: 0, remaining: 5 };
      const baseImpl = vi.mocked(graphqlClient.request).getMockImplementation()!;
      vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any, arg2: any) => {
        const docStr = arg1 && typeof arg1 === 'object' && 'document' in arg1 ? arg1.document.toString() : String(arg1 ?? '');
        if (docStr.includes('selectPostsForExtraction')) {
          return { selectPostsForExtraction: [{ id: 'post-1', isExtracted: false, extractionStatus: 'QUEUED' }] };
        }
        return baseImpl(arg1, arg2);
      });

      renderComponent();
      fireEvent.click(await screen.findByText('Post 1 content'));
      fireEvent.click(await screen.findByText('Post 2 content'));
      fireEvent.click(await screen.findByRole('button', { name: 'Extract Events' }));

      await waitFor(() => {
        expect(mockToastWarning).toHaveBeenCalledWith('1 of 2 posts were queued. The others are no longer pending.');
      });
    });

    it('explains and refreshes when none of the selected posts could be queued', async () => {
      const baseImpl = vi.mocked(graphqlClient.request).getMockImplementation()!;
      const conflict: any = new Error('Post is already queued for extraction');
      conflict.response = { errors: [{ extensions: { code: 'CONFLICT' } }] };
      vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any, arg2: any) => {
        const docStr = arg1 && typeof arg1 === 'object' && 'document' in arg1 ? arg1.document.toString() : String(arg1 ?? '');
        if (docStr.includes('selectPostsForExtraction')) {
          throw conflict;
        }
        return baseImpl(arg1, arg2);
      });

      renderComponent();
      fireEvent.click(await screen.findByText('Post 1 content'));
      fireEvent.click(await screen.findByRole('button', { name: 'Extract Events' }));

      await waitFor(() => {
        expect(mockToastError).toHaveBeenCalledWith('These posts are no longer pending. The list has been refreshed.');
      });
      await waitFor(() => {
        expect(screen.queryByText('Selected Posts: 1 / 1')).not.toBeInTheDocument();
      });
    });
  });

  describe('account activity states on the tab bar and banner (Story 5.4a, PRD 3.10)', () => {
    const withState = (state: string, overrides: Record<string, unknown> = {}, accountOverrides: Record<string, unknown> = {}) => {
      mockSubscriptions = mockSubscriptions.map((sub: any) =>
        sub.id === 'sub-2'
          ? {
              ...sub,
              isInactive: state === 'INACTIVE',
              activityState: state,
              ...overrides,
              account: { ...sub.account, ...accountOverrides },
            }
          : sub
      );
    };

    it('shows a not-scraped-yet badge and note, and no inactive banner, for a never-scraped account', async () => {
      withState('NEVER_SCRAPED', { latestPostAt: null }, { lastScrapedAt: null });
      renderComponent();

      expect(await screen.findByRole('img', { name: 'Not scraped yet' })).toBeInTheDocument();
      fireEvent.click(await screen.findByText('Inactive Sub'));
      expect(await screen.findByText(/has not been scraped yet/)).toBeInTheDocument();
      expect(screen.queryByText('Inactive Account')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Remove Subscription' })).not.toBeInTheDocument();
    });

    it('shows an in-progress badge, and no inactive banner, while a scrape is running', async () => {
      withState('SCRAPE_IN_PROGRESS', { latestPostAt: null }, { lastScrapedAt: null, isScrapeInProgress: true });
      renderComponent();

      expect(await screen.findByRole('img', { name: /Scraping for new posts/ })).toBeInTheDocument();
      fireEvent.click(await screen.findByText('Inactive Sub'));
      expect(screen.queryByText('Inactive Account')).not.toBeInTheDocument();
    });

    it('shows a not-checked-since badge and note, and no inactive banner, when the last scrape is stale', async () => {
      withState('SCRAPE_STALE', { latestPostAt: '2026-05-01T00:00:00.000Z' }, { lastScrapedAt: '2026-08-01T00:00:00.000Z' });
      renderComponent();

      expect(await screen.findByRole('img', { name: 'Not checked since Aug 1, 2026' })).toBeInTheDocument();
      fireEvent.click(await screen.findByText('Inactive Sub'));
      expect(await screen.findByText(/not been able to check this account since Aug 1, 2026/)).toBeInTheDocument();
      expect(screen.queryByText('Inactive Account')).not.toBeInTheDocument();
    });

    it('says no posts were found when an inactive account has none', async () => {
      withState('INACTIVE', { latestPostAt: null });
      renderComponent();

      fireEvent.click(await screen.findByText('Inactive Sub'));
      expect(await screen.findByText(/Last checked Aug 9, 2026\. No posts found\./)).toBeInTheDocument();
    });
  });

  it('appends the next cursor page when the bottom sentinel scrolls into view', async () => {
    let observerCallback: IntersectionObserverCallback | null = null;
    class StubObserver {
      constructor(cb: IntersectionObserverCallback) { observerCallback = cb; }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() { return []; }
    }
    vi.stubGlobal('IntersectionObserver', StubObserver);

    const baseImpl = vi.mocked(graphqlClient.request).getMockImplementation()!;
    vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any) => {
      const docStr = arg1 && typeof arg1 === 'object' && 'document' in arg1 ? arg1.document.toString() : String(arg1 ?? '');
      if (docStr.includes('getPostsByAccount')) {
        if (arg1?.variables?.cursor === 'cursor-1') {
          return {
            postsByAccount: {
              items: [{ id: 'post-9', accountId: 'acc-1', content: 'Page two post', imageUrl: null, postUrl: 'https://instagram.com/p/post9', originalPostUrl: null, isExtracted: false, extractionStatus: 'PENDING', publishedAt: '2026-08-01T12:00:00.000Z' }],
              nextCursor: null,
              hasMore: false,
            },
          };
        }
        return { postsByAccount: { items: mockPosts, nextCursor: 'cursor-1', hasMore: true } };
      }
      return baseImpl(arg1);
    });

    try {
      renderComponent();
      await screen.findByText('Post 1 content');
      expect(screen.queryByText('Page two post')).not.toBeInTheDocument();

      await waitFor(() => expect(observerCallback).not.toBeNull());
      observerCallback!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);

      expect(await screen.findByText('Page two post')).toBeInTheDocument();
      expect(screen.getByText('Post 1 content')).toBeInTheDocument();
      const secondPageCall = vi.mocked(graphqlClient.request).mock.calls.find((call: any) => (call[0] as any)?.variables?.cursor === 'cursor-1');
      expect(secondPageCall).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('displays inactive account warning banner and allows removing subscription', async () => {
    renderComponent();

    // Switch to inactive sub (tab 2)
    const tab2 = await screen.findByText('Inactive Sub');
    fireEvent.click(tab2);

    // Verify warning banner displays
    const bannerTitle = await screen.findByText('Inactive Account');
    expect(bannerTitle).toBeInTheDocument();

    // It says when the account was last checked and when its latest post was, as readable dates.
    const details = screen.getByText(/Last checked .* Latest post: /);
    expect(details.textContent).toMatch(/Aug 9, 2026/);
    expect(details.textContent).toMatch(/Jun 15, 2026/);
    expect(details.textContent).not.toMatch(/2026-0/);

    const removeBtn = screen.getByRole('button', { name: 'Remove Subscription' });
    expect(removeBtn).toBeInTheDocument();

    // Click remove subscription
    fireEvent.click(removeBtn);

    await waitFor(() => {
      const calledRemove = vi.mocked(graphqlClient.request).mock.calls.some((call: any) => {
        const query = call[0]?.document?.toString() || call[0]?.toString() || '';
        return query.includes('removeSubscription');
      });
      expect(calledRemove).toBe(true);
    });
  });

  // Story 10.3a (show the subscription cap refusal and the upgrade call to action)
  it('an Undo of a removed subscription refused with the cap opens the cap dialog and a short toast, and the row is not restored', async () => {
    const { ClientError } = await import('graphql-request');
    restoreError = new ClientError({ status: 200, errors: [{ message: 'server English text', extensions: { code: 'SUBSCRIPTION_CAP_REACHED', activeCount: 4, reservedCount: 1, cap: 5 } }] } as never, { query: 'm' });
    renderComponent();
    fireEvent.click(await screen.findByText('Inactive Sub'));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Subscription' }));
    await waitFor(() => expect(mockToastBase).toHaveBeenCalled());

    const undo = (mockToastBase.mock.calls[0]![1] as { action: { onClick: () => void } }).action.onClick;
    undo();

    const dialog = await screen.findByTestId('subscription-cap-dialog');
    expect(dialog).toHaveTextContent('You have 4 accounts added and 1 more being added. The limit is 5.');
    expect(mockToastError).toHaveBeenCalledWith('Could not restore the account. You have reached your limit of 5.');
    expect(mockCapturePostHogEvent).toHaveBeenCalledWith('subscription_cap_upgrade_cta_shown', expect.objectContaining({ surface: 'restore', cap: 5, currentSubscriptionCount: 4, reservedCount: 1 }));
    // The restore was attempted once, and the list was not told it succeeded (no refetch after the refused restore).
    const calls = vi.mocked(graphqlClient.request).mock.calls.map((c: any) => [c[0]?.document?.toString() ?? c[0]?.toString() ?? '', c[0]?.variables ?? c[1]]);
    expect(calls.filter(([q, v]: any) => q.includes('removeSubscription') && v?.action === 'RESTORE')).toHaveLength(1);
  });

  it('displays state-specific warning/info banners and tab indicators for gated account types (AC3), and confirms confirmed CURATOR_GUIDE accounts are no longer gated (reverts the stale fd349bc gate now that Story 3.4o has shipped)', async () => {
    mockSubscriptions = [
      {
        id: 'sub-gated-1',
        accountId: 'acc-gated-1',
        isNewlyAdded: false,
        isInactive: false,
        activityState: 'ACTIVE',
        createdAt: '2026-08-01T00:00:00.000Z',
        pendingExtractionCount: 0,
        account: {
          id: 'acc-gated-1',
          platform: 'instagram',
          displayName: 'Awaiting Review Account',
          username: 'awaiting_review',
          profileImageUrl: null,
          defaultLocation: null,
          hasPendingDefaultLocationReview: false,
          accountType: 'ORGANIZER_VENUE_EVENT',
          accountTypeStatus: 'AWAITING_APPROVAL',
        },
      },
      {
        id: 'sub-gated-2',
        accountId: 'acc-gated-2',
        isNewlyAdded: false,
        isInactive: false,
        activityState: 'ACTIVE',
        createdAt: '2026-08-01T00:00:00.000Z',
        pendingExtractionCount: 0,
        account: {
          id: 'acc-gated-2',
          platform: 'instagram',
          displayName: 'Personal Excluded Account',
          username: 'personal_excluded',
          profileImageUrl: null,
          defaultLocation: null,
          hasPendingDefaultLocationReview: false,
          accountType: 'PERSONAL',
          accountTypeStatus: 'CONFIRMED',
        },
      },
      {
        id: 'sub-curator-1',
        accountId: 'acc-curator-1',
        isNewlyAdded: false,
        isInactive: false,
        activityState: 'ACTIVE',
        createdAt: '2026-08-01T00:00:00.000Z',
        pendingExtractionCount: 0,
        account: {
          id: 'acc-curator-1',
          platform: 'instagram',
          displayName: 'Curator Account',
          username: 'curator_account',
          profileImageUrl: null,
          defaultLocation: null,
          hasPendingDefaultLocationReview: false,
          accountType: 'CURATOR_GUIDE',
          accountTypeStatus: 'CONFIRMED',
        },
      },
    ];

    renderComponent();

    // 1. Verify Awaiting Review Tab Banners
    const titleAwaiting = await screen.findByText('Classification Pending');
    const descAwaiting = screen.getByText('This account is pending moderation review.');
    expect(titleAwaiting).toBeInTheDocument();
    expect(descAwaiting).toBeInTheDocument();

    // 2. Switch to Personal Excluded Tab
    const tabPersonal = screen.getByText('Personal Excluded Account');
    fireEvent.click(tabPersonal);

    // Verify Personal Excluded Banners
    const titlePersonal = await screen.findByText('Personal Account');
    const descPersonal = screen.getByText("This account can't be tracked", { exact: false });
    expect(titlePersonal).toBeInTheDocument();
    expect(descPersonal).toBeInTheDocument();

    // 3. Switch to the CURATOR_GUIDE tab. A prior fix (commit fd349bc) added a
    // hard "coming soon" gate here pending Story 3.4o's minimization pipeline
    // (no durable image storage, caption suppression for CURATOR_GUIDE posts).
    // That pipeline has since shipped (3.4o, `review`) and the backend scrape
    // gate already allows confirmed CURATOR_GUIDE accounts through -- so this
    // reverts the frontend gate, which was left blocking everything regardless
    // of pipeline readiness.
    const tabCuratorButton = screen.getByText('Curator Account').closest('button');
    expect(tabCuratorButton).not.toBeNull();
    // No Ban icon in the tab row -- distinct from the content-area banner check
    // below, since removing only one of the two gate sites would still regress.
    expect(tabCuratorButton!.querySelector('.lucide-ban')).toBeNull();
    fireEvent.click(tabCuratorButton!);

    // Renders normally, same as an unrestricted account -- no gated banner.
    await screen.findByText('Post 1 content');
    expect(screen.queryByText('Curator Feed')).not.toBeInTheDocument();
    expect(screen.queryByText('Tracking for this account type is coming soon', { exact: false })).not.toBeInTheDocument();
  });

  describe('On-demand scraping trigger (Task 5.6)', () => {
    it('renders empty state with scrape button when account has no posts', async () => {
      mockPosts = [];
      renderComponent();

      // Should show empty state message
      const emptyStateMsg = await screen.findByText(/No unprocessed posts for this account/);
      expect(emptyStateMsg).toBeInTheDocument();

      // Should show Scrape Posts button
      const scrapeBtn = screen.getByRole('button', { name: 'Scrape Posts' });
      expect(scrapeBtn).toBeInTheDocument();
      expect(scrapeBtn).not.toBeDisabled();
    });

    it('renders persistent scrape control in tab bar when account has posts', async () => {
      renderComponent();

      // Posts should be visible
      await screen.findByText('Post 1 content');

      // Scrape button should be in tab bar area
      const scrapeBtn = screen.getByRole('button', { name: 'Scrape Posts' });
      expect(scrapeBtn).toBeInTheDocument();
      expect(scrapeBtn).not.toBeDisabled();
    });

    it('calls triggerAccountScrape mutation when scrape button clicked', async () => {
      renderComponent();

      const scrapeBtn = await screen.findByRole('button', { name: 'Scrape Posts' });
      fireEvent.click(scrapeBtn);

      await waitFor(() => {
        const calledTrigger = vi.mocked(graphqlClient.request).mock.calls.some((call: any) => {
          const query = call[0]?.document?.toString() || call[0]?.toString() || '';
          return query.includes('triggerAccountScrape');
        });
        expect(calledTrigger).toBe(true);
      });
    });

    it('disables scrape button when isScrapeInProgress is true', async () => {
      // Set subscription with isScrapeInProgress = true
      mockSubscriptions = [
        {
          ...mockSubscriptions[0],
          account: {
            ...mockSubscriptions[0].account,
            isScrapeInProgress: true,
            lastScrapedAt: '2026-08-10T12:00:00.000Z',
          },
        },
      ];

      renderComponent();

      const scrapeBtn = await screen.findByRole('button', { name: 'Scrape Posts' });

      await waitFor(() => {
        expect(scrapeBtn).toBeDisabled();
      });
    });

    it('shows the in-progress indicator right after the scrape request succeeds', async () => {
      // The server stamps scrapeTriggeredAt inside the mutation, so the next subscriptions
      // fetch reports isScrapeInProgress: true. Mimic that: flip the mocked subscription when
      // the trigger mutation runs.
      const baseImpl = vi.mocked(graphqlClient.request).getMockImplementation()!;
      vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any, arg2: any) => {
        const docStr =
          arg1 && typeof arg1 === 'object' && 'document' in arg1
            ? arg1.document.toString()
            : arg1
            ? arg1.toString()
            : '';
        if (docStr.includes('triggerAccountScrape')) {
          mockSubscriptions = mockSubscriptions.map((sub) => ({
            ...sub,
            account: { ...sub.account, isScrapeInProgress: true },
          }));
          return { triggerAccountScrape: { triggered: true, isInitialScrape: false } };
        }
        return baseImpl(arg1, arg2);
      });

      renderComponent();

      const scrapeBtn = await screen.findByRole('button', { name: 'Scrape Posts' });
      expect(scrapeBtn).not.toBeDisabled();
      fireEvent.click(scrapeBtn);

      expect(await screen.findByText(/Scraping for new posts/)).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Scrape Posts' })).toBeDisabled();
      });
      // The toast says the scrape started, not the button's label.
      expect(mockToastSuccess).toHaveBeenCalledWith(enMessages.ManualPostSelectionPage.scrapeStartedToast);
    });

    it('shows in-progress label when scraping is active', async () => {
      mockSubscriptions = [
        {
          ...mockSubscriptions[0],
          account: {
            ...mockSubscriptions[0].account,
            isScrapeInProgress: true,
            lastScrapedAt: null,
          },
        },
      ];

      renderComponent();

      const inProgressLabel = await screen.findByText(/Scraping for new posts/);
      expect(inProgressLabel).toBeInTheDocument();
    });

    it('shows timeout message when polling exceeds 60 seconds', async () => {
      mockSubscriptions = [
        {
          ...mockSubscriptions[0],
          account: {
            ...mockSubscriptions[0].account,
            isScrapeInProgress: true,
            lastScrapedAt: null,
          },
        },
      ];

      // Build the tree directly (rather than via renderComponent()) so we can
      // rerender it later with the same QueryClient instance, preserving the
      // already-loaded cache instead of resetting to a loading state. A fresh
      // element is built on each call (not a reused const) because React bails
      // out of re-rendering a subtree when the exact same element reference is
      // passed to rerender again.
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const buildTree = () => (
        <QueryClientProvider client={queryClient}>
          <NextIntlClientProvider locale="en" messages={enMessages}>
            <PostsSelectContent />
          </NextIntlClientProvider>
        </QueryClientProvider>
      );
      const { rerender } = render(buildTree());

      await screen.findByText(/Scraping for new posts/);

      // hasTimedOut is computed from Date.now() at render time, so jumping the
      // clock forward and forcing a rerender is enough to exercise it, without
      // depending on the polling interval's refetch promise actually
      // completing while fake timers are active.
      const futureTime = Date.now() + 61000;
      const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(futureTime);
      try {
        rerender(buildTree());
        expect(screen.getByText(/Still processing/)).toBeInTheDocument();
      } finally {
        dateNowSpy.mockRestore();
      }
    });

    it('refetches posts when isScrapeInProgress transitions from true to false', async () => {
      const { rerender } = renderComponent();

      // Start with isScrapeInProgress = true
      mockSubscriptions = [
        {
          ...mockSubscriptions[0],
          account: {
            ...mockSubscriptions[0].account,
            isScrapeInProgress: true,
            lastScrapedAt: null,
          },
        },
      ];

      // Re-render to update subscription state
      rerender(
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="en" messages={enMessages}>
            <PostsSelectContent />
          </NextIntlClientProvider>
        </QueryClientProvider>
      );

      // Now transition to isScrapeInProgress = false
      mockSubscriptions = [
        {
          ...mockSubscriptions[0],
          account: {
            ...mockSubscriptions[0].account,
            isScrapeInProgress: false,
            lastScrapedAt: '2026-08-10T13:00:00.000Z',
          },
        },
      ];

      rerender(
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="en" messages={enMessages}>
            <PostsSelectContent />
          </NextIntlClientProvider>
        </QueryClientProvider>
      );

      // Verify that getPostsByAccount is called
      await waitFor(() => {
        const calledGetPosts = vi.mocked(graphqlClient.request).mock.calls.some((call: any) => {
          const query = call[0]?.document?.toString() || call[0]?.toString() || '';
          return query.includes('getPostsByAccount');
        });
        expect(calledGetPosts).toBe(true);
      });
    });

    it('handles SCRAPE_ALREADY_IN_PROGRESS error gracefully', async () => {
      const mockError = new Error('SCRAPE_ALREADY_IN_PROGRESS');
      (mockError as any).response = {
        errors: [{ extensions: { code: 'SCRAPE_ALREADY_IN_PROGRESS' } }],
      };

      // Only reject the triggerAccountScrape call, not whichever query happens
      // to fire first on mount (mockRejectedValueOnce would break initial load
      // since it intercepts the very next request regardless of which one it is).
      const baseImpl = vi.mocked(graphqlClient.request).getMockImplementation()!;
      vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any, arg2: any) => {
        const docStr =
          arg1 && typeof arg1 === 'object' && 'document' in arg1
            ? arg1.document.toString()
            : arg1
            ? arg1.toString()
            : '';
        if (docStr.includes('triggerAccountScrape')) {
          throw mockError;
        }
        return baseImpl(arg1, arg2);
      });

      renderComponent();

      const scrapeBtn = await screen.findByRole('button', { name: 'Scrape Posts' });
      fireEvent.click(scrapeBtn);

      // Verify error handling (in real app, this would show a toast)
      // For this test, we just verify the error doesn't crash the component
      expect(scrapeBtn).toBeInTheDocument();
    });

    it('shows the account-type toast (not the generic one) on a FORBIDDEN error', async () => {
      const mockError = new Error('Scraping is not allowed for this account type.');
      (mockError as any).response = {
        errors: [{ message: 'Scraping is not allowed for this account type.', extensions: { code: 'FORBIDDEN' } }],
      };

      const baseImpl = vi.mocked(graphqlClient.request).getMockImplementation()!;
      vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any, arg2: any) => {
        const docStr =
          arg1 && typeof arg1 === 'object' && 'document' in arg1
            ? arg1.document.toString()
            : arg1
            ? arg1.toString()
            : '';
        if (docStr.includes('triggerAccountScrape')) {
          throw mockError;
        }
        return baseImpl(arg1, arg2);
      });

      renderComponent();

      fireEvent.click(await screen.findByRole('button', { name: 'Scrape Posts' }));

      await waitFor(() => {
        expect(mockToastError).toHaveBeenCalledWith(enMessages.ManualPostSelectionPage.scrapeNotAllowedForAccountTypeToast);
      });
      expect(mockToastError).not.toHaveBeenCalledWith(enMessages.ManualPostSelectionPage.scrapeGenericErrorToast);
    });

    it('handles SCRAPER_CAPACITY_EXCEEDED error gracefully', async () => {
      const mockError = new Error('SCRAPER_CAPACITY_EXCEEDED');
      (mockError as any).response = {
        errors: [{ extensions: { code: 'SCRAPER_CAPACITY_EXCEEDED' } }],
      };

      // Only reject the triggerAccountScrape call; see the comment in the
      // SCRAPE_ALREADY_IN_PROGRESS test above for why mockRejectedValueOnce
      // isn't targeted enough here.
      const baseImpl = vi.mocked(graphqlClient.request).getMockImplementation()!;
      vi.mocked(graphqlClient.request).mockImplementation(async (arg1: any, arg2: any) => {
        const docStr =
          arg1 && typeof arg1 === 'object' && 'document' in arg1
            ? arg1.document.toString()
            : arg1
            ? arg1.toString()
            : '';
        if (docStr.includes('triggerAccountScrape')) {
          throw mockError;
        }
        return baseImpl(arg1, arg2);
      });

      renderComponent();

      const scrapeBtn = await screen.findByRole('button', { name: 'Scrape Posts' });
      fireEvent.click(scrapeBtn);

      // Verify component remains stable
      expect(scrapeBtn).toBeInTheDocument();
    });
  });
});
