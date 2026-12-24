import '@testing-library/jest-dom/vitest';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, renderHook, screen, act, cleanup } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';

// Story 11.28 (AC 10, 18): the drawer hook and the settings page read ONE constant, so re-enabling is one switch for both entry points.
let mockAvailable = false;
vi.mock('./ai-filter-entry', () => ({
  get AI_FILTER_ENTRY_AVAILABLE() {
    return mockAvailable;
  },
}));

const mockResolve = vi.fn();
vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((key: string) => key, { raw: (key: string) => key }),
}));
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }),
}));
vi.mock('@/features/auth/use-require-session', () => ({ useRequireSession: () => undefined }));
vi.mock('@/features/onboarding/use-has-api-key', () => ({ useApiKeyStatus: () => ({ hasApiKey: true, isLoading: false }) }));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/graphql-client', () => ({ graphqlClient: {} }));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useQueryClient: () => ({ setQueryData: vi.fn() }),
}));
vi.mock('@festgrid/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSoftDeleteWithUndo: () => ({ isPending: () => false, markPending: vi.fn() }),
}));
vi.mock('@/generated/graphql', () => ({
  SoftDeleteAction: { Delete: 'DELETE', Restore: 'RESTORE' },
  useGetMyAiEventFiltersQuery: () => ({ data: { myAIEventFilters: [] }, isLoading: false, error: null }),
  useDeleteAiEventFilterMutation: () => ({ mutateAsync: vi.fn() }),
  useResolvePromptToEventFilterMutation: () => ({ mutate: mockResolve, isPending: false }),
  useSaveAiEventFilterMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { useAIFilter } from './use-ai-filter';
import { AiFiltersContent } from '@/app/[locale]/settings/ai-filters/ai-filters-content';

afterEach(() => {
  cleanup();
  mockAvailable = false;
  mockResolve.mockClear();
});

describe('AI_FILTER_ENTRY_AVAILABLE is the one switch of both entry points (Story 11.28)', () => {
  it('false: the drawer hook carries the coming-soon props and opens nothing; the settings page shows the note and no call to action', () => {
    mockAvailable = false;
    const { result } = renderHook(() => useAIFilter(), { wrapper: NuqsTestingAdapter });
    expect(result.current.filterHubProps.aiComingSoonMessage).toBe('aiComingSoonMessage');
    act(() => result.current.filterHubProps.onAITriggerClick());
    expect(result.current.overlayProps.isOpen).toBe(false);

    render(<AiFiltersContent />);
    expect(screen.getByTestId('ai-filters-coming-soon')).toHaveTextContent('comingSoonMessage');
    expect(screen.queryByText('ctaLabel')).not.toBeInTheDocument();
  });

  it('true: the hook carries no coming-soon props and its trigger opens the overlay; the settings page shows the call to action and no note', () => {
    mockAvailable = true;
    const { result } = renderHook(() => useAIFilter(), { wrapper: NuqsTestingAdapter });
    expect(result.current.filterHubProps.aiComingSoonMessage).toBeUndefined();
    expect(result.current.filterHubProps.aiComingSoonCloseLabel).toBeUndefined();
    act(() => result.current.filterHubProps.onAITriggerClick());
    expect(result.current.overlayProps.isOpen).toBe(true);

    render(<AiFiltersContent />);
    expect(screen.queryByTestId('ai-filters-coming-soon')).not.toBeInTheDocument();
    expect(screen.getByText('ctaLabel')).toBeInTheDocument();
  });
});
