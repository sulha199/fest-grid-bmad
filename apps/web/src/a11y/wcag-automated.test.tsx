/// <reference types="@testing-library/jest-dom" />
/**
 * Automated WCAG 2.2 A/AA ratchet (axe-core, jsdom) for the popups of the event list and event detail that live in
 * `apps/web` (the report dialog). The shared components are covered in `packages/ui/src/a11y/wcag-automated.test.tsx`.
 * See project-context.md "Accessibility" for what this cannot see (contrast, target size, focus order, screen readers).
 */
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReportDialog } from '../features/events/report-dialog';
import { ReextractPreviewResult } from '../features/moderation/reextract-preview-result';
import { PostGroupingReason, ReextractionDedupTier, RegistrationOptionType } from '@/generated/graphql';
import type { ReextractionPreview } from '../features/moderation/use-post-reextraction-preview';
import { describeViolations, wcagViolations } from './axe-helper';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
global.ResizeObserver = MockResizeObserver;

vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next-intl', () => ({ useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}` }));

describe('WCAG automated ratchet (apps/web popups)', () => {
  afterEach(cleanup);

  it('report dialog: open, and with a reason chosen', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ReportDialog isOpen onClose={vi.fn()} eventId="evt_1" onReported={vi.fn()} />
      </QueryClientProvider>,
    );
    let violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);

    fireEvent.click(document.getElementById('reason-personal') as HTMLButtonElement);
    expect(screen.getByRole('button', { name: 'EventReportForm.submitButtonLabel' })).not.toBeDisabled();
    violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  it('re-extract preview with registration options (Story 12.1a): a full row, a type-only row and a low-confidence row', async () => {
    const preview: ReextractionPreview = {
      groupingReason: PostGroupingReason.SingleEvent,
      postStored: true,
      rescraped: false,
      imagesAvailable: 1,
      imagesSent: 1,
      applicable: false,
      applied: null,
      events: [
        {
          extractionOrdinal: 0,
          eventName: 'Example Run 2026',
          alreadyRepresentedBySlug: null,
          isStub: false,
          links: [{ url: 'https://tickets.example.test/join', label: null }],
          registrationOptions: [
            { type: RegistrationOptionType.Link, label: 'Register now', destinationHost: 'tickets.example.test', maskedPhone: null, lowConfidence: false },
            { type: RegistrationOptionType.File, label: null, destinationHost: null, maskedPhone: null, lowConfidence: false },
            { type: RegistrationOptionType.Whatsapp, label: null, destinationHost: null, maskedPhone: '+62 8** **** 12', lowConfidence: true },
          ],
          schedules: [{ title: 'Race day', startDate: '2026-11-08', endDate: null, isMain: true }],
          dedup: { tier: ReextractionDedupTier.None, score: null, candidateSlug: null, candidateName: null },
        },
      ],
    };
    const { container } = render(<ReextractPreviewResult preview={preview} />);
    expect(screen.getByRole('list', { name: 'ReextractPreview.optionsHeading' })).toBeInTheDocument();
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });
});
