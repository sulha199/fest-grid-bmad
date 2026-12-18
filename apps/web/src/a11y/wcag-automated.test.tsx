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
import { EventActionPanel, EventActionPanelSkeleton, type EventActionPanelLabels } from '@festgrid/ui';
import { resolveEventActions } from '@festgrid/domain/events';
import { ReextractPreviewResult } from '../features/moderation/reextract-preview-result';
import { PostGroupingReason, ReextractionDedupTier, RegistrationOptionType } from '@/generated/graphql';
import type { ReextractionPreview } from '../features/moderation/use-post-reextraction-preview';
import { describeViolations, wcagViolations } from './axe-helper';
import { ModalHeaderHarness, PageHeaderHarness } from './event-page-header-support';
import LinkUnavailablePage from '../app/[locale]/link-unavailable/page';
import enMessages from '../../locales/en.json';
import idMessages from '../../locales/id.json';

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
// Story 12.4 part B: the unavailable page reads its text through next-intl's server API; serve the real messages.
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'en' | 'id'; namespace: 'GoUnavailable' | 'Metadata' }) => {
    const messages = ({ en: enMessages, id: idMessages } as const)[locale][namespace] as Record<string, string>;
    return (key: string) => messages[key];
  },
  setRequestLocale: vi.fn(),
}));
vi.mock('next-intl', () => ({ useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}` }));

describe('WCAG automated ratchet (apps/web popups)', () => {
  afterEach(cleanup);

  it.each(['en', 'id'] as const)('first-party "link no longer available" page of /go/ (Story 12.4 part B), %s', async (locale) => {
    const { container } = render(await LinkUnavailablePage({ params: Promise.resolve({ locale }) }));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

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
          schedules: [{ title: 'Race day', startDate: '2026-11-08', endDate: null, isMain: true, isDisplay: true }],
          dedup: { tier: ReextractionDedupTier.None, score: null, candidateSlug: null, candidateName: null },
        },
      ],
    };
    const { container } = render(<ReextractPreviewResult preview={preview} />);
    expect(screen.getByRole('list', { name: 'ReextractPreview.optionsHeading' })).toBeInTheDocument();
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  // Story 12.5: the host's panel with the real EN and ID wording (the real labels, not the `key` stand-ins).
  it.each(['en', 'id'] as const)('event action panel, every variant with the real %s labels', async (locale) => {
    const ns = ({ en: enMessages, id: idMessages } as const)[locale].EventDetailsPage as Record<string, string>;
    const labels: EventActionPanelLabels = {
      actionRegionLabel: ns.actionRegionLabel, actionBarLoadingLabel: ns.actionBarLoadingLabel, actionFavoriteLabel: ns.actionFavoriteLabel,
      actionCalendarLabel: ns.actionCalendarLabel, actionShareLabel: ns.actionShareLabel, addToCalendarButtonLabel: ns.addToCalendarButtonLabel,
      directionsButtonLabel: ns.directionsButtonLabel, directionsTrustLine: ns.directionsTrustLine, linkOpensNewTabLabel: ns.linkOpensNewTabLabel,
      eventEndedLabel: ns.eventEndedLabel,
    };
    const base = { directionsHref: 'https://www.google.com/maps/search/?api=1&query=Hall', favorite: { isFavorited: true, count: 2, onToggle: vi.fn() }, onAddToCalendar: vi.fn(), onShare: vi.fn(), labels };
    for (const actions of [resolveEventActions({ timeState: 'LIVE', hasPlace: true, canAddToCalendar: true }), resolveEventActions({ timeState: 'ENDED', hasPlace: true, canAddToCalendar: true })]) {
      for (const variant of ['bar', 'aside', 'footer', 'row'] as const) {
        const { container, unmount } = render(<EventActionPanel {...base} variant={variant} actions={actions} />);
        const violations = await wcagViolations(container);
        expect(violations, `${variant}\n` + describeViolations(violations)).toEqual([]);
        unmount();
      }
    }
    const { container } = render(<EventActionPanelSkeleton variant="bar" label={labels.actionBarLoadingLabel} />);
    expect(await wcagViolations(container)).toEqual([]);
  });

  // Layout fix L8: the kebab at the right end of the page header, closed and open (the panel is a portal, so audit the whole body).
  it.each([true, false])('event page header with the kebab, list context %s: zero axe violations closed and open, the kebab is named once', async (listContext) => {
    render(<PageHeaderHarness listContext={listContext} withKebab />);
    expect(await wcagViolations(document.body)).toEqual([]);
    const kebab = screen.getByRole('button', { name: 'More actions' });
    expect(kebab.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(kebab);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    const violations = await wcagViolations(document.body);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  // Review patch 3 (slice C6a): the event page route's sticky header (Back, Previous, Next as round icon buttons).
  it.each([true, false])('event page header, list context %s: zero axe violations, every control named, decorative icons hidden', async (listContext) => {
    const { container } = render(<PageHeaderHarness listContext={listContext} />);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(listContext ? ['Back to Events', 'Previous event', 'Next event'] : ['Back to Events']);
    for (const svg of Array.from(container.querySelectorAll('svg'))) expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  // Layout fix L10: the modal's header row (Back below md, Close from md, kebab, Previous and Next).
  it.each([true, false])('event modal header, list context %s: zero axe violations, every control named once, decorative icons hidden', async (listContext) => {
    const { container } = render(<ModalHeaderHarness listContext={listContext} />);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(listContext ? ['Back to Events', 'Previous event', 'Next event', 'More actions', 'Close modal'] : ['Back to Events', 'More actions', 'Close modal']);
    for (const svg of Array.from(container.querySelectorAll('svg'))) expect(svg).toHaveAttribute('aria-hidden', 'true');
  });
});
