/// <reference types="@testing-library/jest-dom" />
/**
 * Automated WCAG 2.2 A/AA ratchet (axe-core, jsdom) for the popups of the event list and event detail that live in
 * `apps/web` (the report dialog). The shared components are covered in `packages/ui/src/a11y/wcag-automated.test.tsx`.
 * See project-context.md "Accessibility" for what this cannot see (contrast, target size, focus order, screen readers).
 */
import React from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EventCard } from '@festgrid/ui';
import { buildMonthDateCardLabels } from '@/features/events/month-date-card-label';
import { buildDummyDateCardLabel } from '../features/events/dummy-date-card-label';
import { ReportDialog } from '../features/events/report-dialog';
import { EventActionPanel, EventActionPanelSkeleton, EventDetailView, type EventActionPanelLabels } from '@festgrid/ui';
import { useEventDetailViewLabels } from '../features/events/mapper';
import { resolveEventActions } from '@festgrid/domain/events';
import { ReextractPreviewResult } from '../features/moderation/reextract-preview-result';
import { PostGroupingReason, ReextractionDedupTier, RegistrationOptionType } from '@/generated/graphql';
import type { ReextractionPreview } from '../features/moderation/use-post-reextraction-preview';
import { describeViolations, wcagViolations } from './axe-helper';
import { ModalHeaderHarness, PageHeaderHarness } from './event-page-header-support';
import { RegistrationContacts } from '../features/events/RegistrationContacts';
import LinkUnavailablePage from '../app/[locale]/link-unavailable/page';
import enMessages from '../../locales/en.json';
import idMessages from '../../locales/id.json';

// Story 12.10 part B (B7.2, review round 2): the page-level mount of the contact section (the web wrapper with its labels), options mocked at the
// hook, a fictional number at the reveal hook.
vi.mock('../features/events/use-registration-contact-options', () => ({
  registrationContactOptionsKey: () => ['registrationContactOptions'],
  useRegistrationContactOptions: () => ({
    data: [
      { id: 'ro_00000000-0000-4000-8000-000000000001', type: 'WHATSAPP', label: 'Register', maskedPhone: '+62 8** **** 01', whatsAppMessage: 'Hello, I would like to register. Thank you.' },
      { id: 'ro_00000000-0000-4000-8000-000000000002', type: 'PHONE', label: 'Contact', maskedPhone: '+62 8** **** 02', whatsAppMessage: null },
    ],
  }),
}));
vi.mock('../features/events/use-reveal-registration-contact', () => ({
  useRevealRegistrationContact: () => ({
    reveal: async () => ({ outcome: 'REVEALED', phoneE164: '+62800000001' }),
    onRevealed: vi.fn(),
  }),
}));
vi.mock('@festgrid/ui', async (importOriginal) => ({ ...(await importOriginal<typeof import('@festgrid/ui')>()), useCoarsePointer: () => false }));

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
// Stand-in text (`Namespace.key`) unless a case sets `realMessagesLocale`: then the real EN or ID wording, with the two ICU shapes the page body uses.
let realMessagesLocale: 'en' | 'id' | null = null;
vi.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: (namespace: string) => {
    const translate = (key: string, values?: Record<string, string | number>) => {
    if (!realMessagesLocale) return `${namespace}.${key}`;
    const messages = ({ en: enMessages, id: idMessages } as const)[realMessagesLocale] as unknown as Record<string, Record<string, string>>;
    let text = messages[namespace][key];
    if (text.includes(', plural,')) {
      const count = Number(values?.count);
      const match = text.match(new RegExp(`${count === 1 ? 'one' : 'other'} \\{([^}]*)\\}`));
      text = (match ? match[1] : text).replace('#', String(count));
    }
    return text.replace(/\{(\w+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
    };
    // `raw`: the message with its placeholders, for the views that fill them themselves.
    return Object.assign(translate, {
      raw: (key: string) =>
        realMessagesLocale
          ? (({ en: enMessages, id: idMessages } as const)[realMessagesLocale] as unknown as Record<string, Record<string, string>>)[namespace][key]
          : `${namespace}.${key}`,
    });
  },
}));

const BodyWithRealLabels = () => {
  const labels = useEventDetailViewLabels();
  return (
    <EventDetailView
      eventName="Example Run 2026"
      location="Gelora Bung Karno, Jakarta"
      description="A run through the city."
      labels={labels}
      highlightEntries={[{ kind: 'PRIZE', text: 'Prize pool 10 million' }, { kind: 'FREE', text: 'Free entry' }]}
      categories={[{ value: 'sports', label: 'Sports' }]}
      types={[{ value: 'race', label: 'Race' }]}
      onCategoryClick={vi.fn()}
      onTypeClick={vi.fn()}
      accountId="a1"
      accountUsername="organizer"
      accountPlatform="instagram"
      onSubscribeToAccount={vi.fn()}
      onAddToCalendar={vi.fn()}
      now={new Date('2026-08-10T00:00:00Z')}
      viewerTimezone="UTC"
      originalPostUrl="https://www.instagram.com/p/abc/"
      sourcePosts={[
        { postId: 'p1', isPrimary: true, originalPostUrl: 'https://www.instagram.com/p/abc/', sourcePostUrl: null, postedAt: '2026-08-01T00:00:00Z', account: { username: 'organizer', platform: 'instagram' }, coauthors: [] },
        { postId: 'p2', isPrimary: false, originalPostUrl: 'https://www.instagram.com/p/def/', sourcePostUrl: null, postedAt: '2026-08-02T00:00:00Z', account: { username: 'second', platform: 'instagram' }, coauthors: [] },
      ] as never}
      schedules={[
        { id: 's1', title: 'Sign-up', eventStartDate: '2026-08-01', eventEndDate: '2026-11-06', stage: 'registration', displayIsDummy: true },
        { id: 's2', title: 'Race day', eventStartDate: '2026-11-08T05:00:00Z', stage: 'event' },
      ] as never}
    />
  );
};

describe('WCAG automated ratchet (apps/web popups)', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it.each(['en', 'id'] as const)('first-party "link no longer available" page of /go/ (Story 12.4 part B), %s', async (locale) => {
    const { container } = render(await LinkUnavailablePage({ params: Promise.resolve({ locale }) }));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const violations = await wcagViolations(container);
    expect(violations, '\n' + describeViolations(violations)).toEqual([]);
  });

  // Story 11.14: the grid card's dummy-date label with the shipped EN and ID strings (the resolver and the message files, not test stand-ins).
  it.each([
    ['en', 'en-US', 'Due Nov 12', 'Tuesday'],
    ['id', 'id-ID', 'Submit s/d 12 Nov', 'Selasa'],
  ] as const)('grid card with the dummy-date label (Story 11.14), real %s strings: zero axe violations', async (locale, intlLocale, label, countdown) => {
    const messages = (locale === 'en' ? enMessages : idMessages).EventCard as Record<string, string>;
    const dummyDateLabel = buildDummyDateCardLabel((key, values) => messages[key].replace('{date}', values?.date ?? ''));
    // A fixed clock (Time in Tests rule), the start 3 days out: without the override the pill names the weekday in the card's locale.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T05:00:00Z'));
    const { container } = render(
      <EventCard
        eventName="Fictional Fest"
        startDate="2026-12-15"
        locale={intlLocale}
        timezone="UTC"
        dummyDate={{ stage: 'submission', day: '2999-11-12', lastDay: '2999-11-12' }}
        labels={{ dummyDateLabel, statusUpcoming: messages.statusUpcoming }}
        distanceKm={2.4}
        onFavoriteToggle={vi.fn()}
        href="/events/fictional"
      />
    );
    expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent(label);
    const pill = container.querySelector('[data-event-card-status-badge]');
    expect(pill?.textContent).toBe(messages.statusUpcoming);
    expect(pill).not.toHaveTextContent(countdown);
    expect(describeViolations(await wcagViolations(container))).toBe('');
  });

  // Story 11.33 part B: the grid card's month-date line with the shipped EN and ID strings: the short line, the pill word, and no axe violation.
  it.each([
    ['en', 'en-US', 'May 2999 · date TBC', 'This month'],
    ['id', 'id-ID', 'Mei 2999 · tgl menyusul', 'Bulan ini'],
  ] as const)('grid card with the month-date line (Story 11.33 part B), real %s strings: zero axe violations', async (locale, intlLocale, label, pillText) => {
    const messages = (locale === 'en' ? enMessages : idMessages).EventCard as Record<string, string>;
    const monthLabels = buildMonthDateCardLabels((key, values) => messages[key].replace('{month}', values?.month ?? ''));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2999-05-10T05:00:00Z'));
    const { container } = render(
      <EventCard
        eventName="Fictional Fest"
        startDate="2999-05-01"
        endDate="2999-05-31"
        locale={intlLocale}
        timezone="UTC"
        monthDate={{ stage: 'event', month: '2999-05-01', lastDay: '2999-05-31' }}
        labels={{ ...monthLabels, statusUpcoming: messages.statusUpcoming }}
        distanceKm={2.4}
        onFavoriteToggle={vi.fn()}
        href="/events/fictional"
      />
    );
    expect(container.querySelector('[data-event-card-meta] [aria-hidden="true"]')).toHaveTextContent(label);
    expect(container.querySelector('[data-event-card-status-badge]')?.textContent).toBe(pillText);
    expect(describeViolations(await wcagViolations(container))).toBe('');
  });

  // Story 11.25 (File Change Plan, review patch): the page body with the real EN and ID wording, collapsed and with the poster row open.
  it.each(['en', 'id'] as const)('event page body (Story 11.25) with the real %s labels: zero axe violations, collapsed and with the poster row open', async (locale) => {
    realMessagesLocale = locale;
    try {
      const { container } = render(<BodyWithRealLabels />);
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      // The kinds are the API's upper-case names: the prize row takes the green tile, the free row the neutral one.
      expect(container.querySelector('[data-kind="PRIZE"]')?.className).toContain('bg-emerald-100');
      expect(container.querySelector('[data-kind="FREE"]')?.className).not.toContain('bg-emerald-100');
      let violations = await wcagViolations(container);
      expect(violations, '\n' + describeViolations(violations)).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: ({ en: enMessages, id: idMessages } as const)[locale].EventDetailsPage.viewPosterButton }));
      violations = await wcagViolations(container);
      expect(violations, '\n' + describeViolations(violations)).toEqual([]);
    } finally {
      realMessagesLocale = null;
    }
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
      eventEndedLabel: ns.eventEndedLabel, registerLoadingLabel: ns.registerLoadingLabel,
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

  // Story 15.8 AC 15, AC 18 (review 2026-12-27): the new "Not interested" item in the detail page's menu.
  it('event page header kebab with the Not interested item: zero axe violations open, the item is third, named once, its icon hidden', async () => {
    render(<PageHeaderHarness listContext withKebab withNotInterested />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Correct Data', 'Report', 'Not interested']);
    expect(items[2]!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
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

  it('contact section (web wrapper): idle, number revealed, preview dialog open', async () => {
    realMessagesLocale = 'en';
    const queryClient = new QueryClient();
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <RegistrationContacts eventId="e1" />
      </QueryClientProvider>
    );
    await screen.findByRole('button', { name: /^Contacts \(\d+\)$/ });
    expect(describeViolations(await wcagViolations(container))).toBe('');
    fireEvent.click(await screen.findByRole('button', { name: /^Contacts \(\d+\)$/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Contact the organizer' });
    expect(describeViolations(await wcagViolations(document.body))).toBe('');
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Show number' })[0]);
    await screen.findAllByRole('group', { name: /phone number/i });
    expect(describeViolations(await wcagViolations(document.body))).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Message on WhatsApp' }));
    const dialog = await screen.findByRole('dialog', { name: /preview your message/i });
    expect(describeViolations(await wcagViolations(dialog))).toBe('');
    realMessagesLocale = null;
  });
});
