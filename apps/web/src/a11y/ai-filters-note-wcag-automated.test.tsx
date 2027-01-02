/// <reference types="@testing-library/jest-dom" />
/**
 * Story 11.28 review patch (a11y rule 7; AC 16, AC 18): axe (WCAG 2.2 A/AA, jsdom) over the Settings > AI filters page while the entry is
 * closed, with the real EN and ID wording of the coming-soon note. The real AI_FILTER_ENTRY_AVAILABLE constant is read (false today): when
 * the entry is re-enabled the note is gone and this case must be revisited with the follow-up story. See project-context.md
 * "Accessibility" for what jsdom cannot see.
 */
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import enMessages from '../../locales/en.json';
import idMessages from '../../locales/id.json';

let locale: 'en' | 'id' = 'en';
const messages = { en: enMessages, id: idMessages };
vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => {
    const table = (messages[locale] as unknown as Record<string, Record<string, string>>)[ns] ?? {};
    return Object.assign((key: string) => table[key] ?? key, { raw: (key: string) => table[key] ?? key });
  },
}));
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }),
}));
vi.mock('@/features/auth/use-require-session', () => ({ useRequireSession: () => undefined }));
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
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('@/generated/graphql', () => ({
  SoftDeleteAction: { Delete: 'DELETE', Restore: 'RESTORE' },
  useGetMyAiEventFiltersQuery: () => ({ data: { myAIEventFilters: [] }, isLoading: false, error: null }),
  useDeleteAiEventFilterMutation: () => ({ mutateAsync: vi.fn() }),
}));

import { AiFiltersContent } from '@/app/[locale]/settings/ai-filters/ai-filters-content';

afterEach(cleanup);

describe('Settings > AI filters, coming-soon note (Story 11.28)', () => {
  it.each(['en', 'id'] as const)('real %s wording: the note is present, no call to action, zero axe violations', async (l) => {
    locale = l;
    const { container } = render(<AiFiltersContent />);
    const t = messages[l].MyAIFiltersPage;
    expect(screen.getByTestId('ai-filters-coming-soon')).toHaveTextContent(t.comingSoonMessage);
    expect(screen.queryByText(t.ctaLabel)).not.toBeInTheDocument();
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });
});
