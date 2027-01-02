import React from 'react';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventDetailView } from './EventDetailView';
import type { EventDetailViewProps } from './EventDetailView.types';
import { bodyTestLabels } from './test-body-labels';

afterEach(cleanup);

const NOW = new Date('2026-12-10T05:00:00Z');

const labels = {
  ...bodyTestLabels,
  loadingText: 'Loading event details...',
  errorText: 'Failed',
  locationLabel: 'Location',
  performersLabel: 'Performers',
  ticketPriceLabel: 'Ticket price',
  noSchedulesLabel: 'No schedules',
  defaultScheduleTitle: 'Schedule',
  addToCalendarButtonLabel: 'Add to Calendar',
  viewOriginalPostLabel: 'View original post',
  viewSourceLabel: 'View source',
  addToCalendarDialogTitle: 'Select',
  addToCalendarConfirmLabel: 'Confirm',
  addToCalendarCancelLabel: 'Cancel',
  timezoneClarificationLabel: 'tz',
  timezoneSelectLabel: 'tz',
  timezoneSelectPlaceholder: 'tz',
  timezoneSubmitLabel: 'tz',
  timezoneSubmitSuccessAnnouncement: 'tz',
  timezoneSubmitErrorAnnouncement: 'tz',
  privateContactMessageLabel: 'Contact is private; see the original post.',
  publishedLabel: 'Published',
  categoriesAndTypesAriaLabel: 'Categories and types',
  hashtagsListAriaLabel: 'Hashtags',
  subscribeButtonLabel: 'Subscribe to this account',
  unsubscribeButtonLabel: 'Unsubscribe from this account',
  highlightsHeading: 'Highlights',
  aboutHeading: 'About this event',
  informationHeading: 'Information and files',
  scheduleHeading: 'Schedule and stages',
  sourcesHeading: 'Sources',
  sourcePostsPrimaryLabel: 'Main post',
  viewPosterButton: 'View poster',
  hidePosterButton: 'Hide poster',
  relatedEventsSectionAriaLabel: 'Related events',
  linkOpensNewTabLabel: 'opens in a new tab',
  directionsTrustLine: 'Opens Google Maps',
  linkFallbackLabel: 'Event link',
} as unknown as EventDetailViewProps['labels'];

const full: EventDetailViewProps = {
  eventName: 'Contoh Festival',
  description: 'Line one.\nLine two.',
  highlight: 'Free entry',
  highlightItems: ['Live band', 'Food stalls'],
  highlightEntries: [
    { kind: 'FREE', text: 'Free entry' },
    { kind: 'PERFORMERS', text: 'Live band' },
  ],
  location: 'Gedung Contoh',
  schedules: [{ id: 's1', title: 'Main day', eventStartDate: '2026-12-20', eventEndDate: '2026-12-21', stage: 'event' }],
  categories: [{ value: 'MUSIC', label: 'Music' }],
  types: [{ value: 'FESTIVAL', label: 'Festival' }],
  hashtags: ['contoh'],
  links: [
    { id: 'lnk_1', label: 'Tickets', host: 'tiket.example.test' },
    { id: 'lnk_2', label: null, host: 'daftar.example.test' },
    { id: 'lnk_3', label: null, host: null },
  ],
  contactInfo: '+62 000 0000',
  originalPostUrl: 'https://instagram.com/p/aaa',
  publishedAt: '2026-12-01T10:00:00Z',
  accountId: 'a1',
  accountName: 'Akun Contoh',
  accountUsername: 'akun_contoh',
  accountPlatform: 'instagram',
  accountHref: '/en/ig/akun_contoh',
  onSubscribeToAccount: vi.fn(),
  relatedEventGroups: [],
  relatedEventsSentinelRef: () => {},
  now: NOW,
  viewerTimezone: 'UTC',
  labels,
};

const view = (over: Partial<EventDetailViewProps> = {}) => render(<EventDetailView {...full} {...over} />);

describe('EventDetailView page body (Story 11.25)', () => {
  it('PB1: renders one column in the order title, highlight, About, Information, Schedule, Sources, hashtags (owner request 2026-12-24: under the Sources header), related', () => {
    view({ endedNotice: 'This event has ended.' });
    const order = [
      screen.getByText('This event has ended.'),
      screen.getByRole('heading', { level: 1 }),
      screen.getByRole('region', { name: 'Highlights' }),
      screen.getByRole('heading', { name: 'About this event' }),
      screen.getByRole('heading', { name: 'Information and files' }),
      screen.getByRole('heading', { name: 'Schedule and stages' }),
      screen.getByRole('heading', { name: 'Sources' }),
      screen.getByRole('list', { name: 'Hashtags' }),
      screen.getByRole('region', { name: 'Related events' }),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING, `block ${i}`).toBeTruthy();
    }
  });

  it('Part B: the price section sits between About and Information, and is omitted without a tiers prop', () => {
    const tiersSection = {
      rows: [{ id: '0', label: 'Early bird', conditions: null, priceText: 'Rp50.000', lowConfidence: false, group: 'active' as const }],
      fromPriceText: 'From Rp50.000',
      labels: { pricesHeading: 'Price', pricesVendorGroup: 'V', pricesEndedGroup: 'E', pricesEndedBadge: 'B', pricesFree: 'F', pricesLowConfidenceMark: 'M', pricesShowAll: (n: number) => `All ${n}`, pricesShowLess: 'Less' },
    };
    view({ tiersSection });
    const order = [screen.getByRole('heading', { name: 'About this event' }), screen.getByRole('heading', { name: 'Price' }), screen.getByRole('heading', { name: 'Information and files' }), screen.getByRole('heading', { name: 'Schedule and stages' })];
    for (let i = 1; i < order.length; i++) expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING, `block ${i}`).toBeTruthy();
    cleanup();
    view({ tiersSection: null });
    expect(screen.queryByRole('heading', { name: 'Price' })).toBeNull();
  });

  it('PB1: no media/details grid, and no poster or embed above the title or anywhere before the expand', () => {
    const { container } = view({ imageUrl: 'https://example.com/p.jpg', instagramEmbedStatus: 'AVAILABLE', instagramEmbedHtml: '<blockquote class="instagram-media">x</blockquote>' });
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toContain('instagram-media');
    expect(container.innerHTML).not.toContain('lg:grid-cols-5');
  });

  it('hashtags: one chip row directly under the Sources header, above the first source row (owner request 2026-12-24)', () => {
    view({ hashtags: ['festival-contoh', 'kampung-contoh'] });
    const sources = screen.getByRole('heading', { name: 'Sources' }).closest('section') as HTMLElement;
    const list = within(sources).getByRole('list', { name: 'Hashtags' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    const firstRow = sources.querySelector('ol > li') as HTMLElement;
    expect(list.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // none left in the title block
    const header = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;
    expect(within(header).queryByRole('list', { name: 'Hashtags' })).toBeNull();
  });

  it('hashtags without any source post still draw the Sources section, with the chips and no count badge', () => {
    view({ hashtags: ['festival-contoh'], originalPostUrl: null, sourcePostUrl: null, imageUrl: null, imageFallbackUrl: null, videoUrl: null, coauthors: [], sourcePosts: undefined });
    const sources = screen.getByRole('heading', { name: 'Sources' }).closest('section') as HTMLElement;
    expect(within(sources).getByRole('list', { name: 'Hashtags' })).toBeInTheDocument();
    expect(sources.querySelector('ol')).toBeNull();
  });

  it('source posts without hashtags: no hashtag list', () => {
    view({ hashtags: [] });
    expect(screen.queryByRole('list', { name: 'Hashtags' })).toBeNull();
  });

  it('every block is omitted without data', () => {
    view({
      description: null,
      highlight: null,
      highlightEntries: null,
      highlightItems: null,
      links: null,
      contactInfo: null,
      hasPrivateContact: false,
      accountId: null,
      hashtags: null,
      originalPostUrl: null,
      sourcePostUrl: null,
      imageUrl: null,
      categories: [],
      types: [],
      location: '',
      relatedEventsSentinelRef: undefined,
    });
    for (const name of ['About this event', 'Information and files', 'Sources']) expect(screen.queryByRole('heading', { name })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Highlights' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Follow/ })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Hashtags' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Categories and types' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Schedule and stages' })).toBeInTheDocument();
  });

  it('PB2: the place line is omitted for the stored placeholder and for a blank place', () => {
    const { rerender } = view({ location: 'Location not specified' });
    expect(screen.queryByText('Location not specified')).toBeNull();
    rerender(<EventDetailView {...full} location="" />);
    expect(screen.queryByText('Gedung Contoh')).toBeNull();
  });

  it('PB4 (removed, owner 2026-12-23): no organizer row below the highlight, whatever account props are passed', () => {
    view({ onSubscribeToAccount: vi.fn(), onUnsubscribeFromAccount: vi.fn(), isSubscribedToAccount: true, isSubscriptionStatusLoading: true });
    expect(screen.queryByTestId('subscribe-toggle')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Following' })).toBeNull();
    expect(screen.queryByTestId('avatar-fallback-container')).toBeNull();
    // The highlight callout is followed directly by the About card.
    const highlight = screen.getByRole('region', { name: 'Highlights' });
    const about = screen.getByRole('heading', { name: 'About this event' });
    expect(highlight.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('PB5: About shows the description with its line breaks kept, in a card under a heading', () => {
    view();
    const heading = screen.getByRole('heading', { name: 'About this event' });
    const text = screen.getByText(/Line one\./);
    expect(heading.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(text).toHaveClass('whitespace-pre-wrap', 'text-sm', 'text-foreground', 'leading-relaxed');
    // Stage 4: the heading sits inside the neobrutalist card (ink border and shadow) with the text.
    expect(heading.closest('div')).toHaveClass('rounded-lg', 'border-2', 'border-ink', 'shadow', 'bg-card');
    expect(heading.closest('div')).toContainElement(text);
    expect(text.textContent).toBe('Line one.\nLine two.');
  });

  it('PB5/PB6: the contact line is the first tile of Information and files; the private-contact message wins over a stored value', () => {
    const { rerender } = view();
    const info = screen.getByRole('heading', { name: 'Information and files' }).parentElement as HTMLElement;
    const tiles = within(info).getAllByRole('listitem');
    expect(tiles[0]).toHaveTextContent('+62 000 0000');
    expect(tiles).toHaveLength(4);
    rerender(<EventDetailView {...full} hasPrivateContact />);
    const tiles2 = within(screen.getByRole('heading', { name: 'Information and files' }).parentElement as HTMLElement).getAllByRole('listitem');
    expect(tiles2[0]).toHaveTextContent('Contact is private; see the original post.');
    expect(screen.queryByText('+62 000 0000')).toBeNull();
    expect(within(tiles2[0]).getByRole('link')).toHaveAttribute('href', 'https://instagram.com/p/aaa');
  });

  it('PB6: one tile per link under the AD-57 rules: /go/{id}, label else host else generic, host beside a different label, new tab, no destination URL', () => {
    const { container } = view();
    const links = within(screen.getByRole('heading', { name: 'Information and files' }).parentElement as HTMLElement).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/go/lnk_1', '/go/lnk_2', '/go/lnk_3']);
    for (const a of links) {
      expect(a).toHaveAttribute('target', '_blank');
      expect(a).toHaveAttribute('rel', 'noopener noreferrer');
      expect(a).toHaveTextContent('opens in a new tab');
      expect(a).toHaveClass('min-h-11');
    }
    expect(links[0]).toHaveTextContent('Tickets');
    expect(links[0]).toHaveTextContent('tiket.example.test');
    expect(links[1]).toHaveTextContent('daftar.example.test');
    expect(links[2]).toHaveTextContent('Event link');
    expect(container.innerHTML).not.toMatch(/href="https?:\/\/(tiket|daftar)/);
  });

  it('PB6: the block is absent when there is neither a link nor a contact row', () => {
    view({ links: [], contactInfo: null });
    expect(screen.queryByRole('heading', { name: 'Information and files' })).toBeNull();
  });

  it('PB3: the highlight callout reads highlightEntries from the props, with no separate title line', () => {
    view();
    const region = screen.getByRole('region', { name: 'Highlights' });
    expect(region).toHaveTextContent('Free entry');
    expect(within(region).getAllByRole('listitem')).toHaveLength(2);
    expect(within(region).getAllByText('Free entry')).toHaveLength(1);
  });

  it('PB3: without entries the callout falls back to highlightItems (neutral icons)', () => {
    view({ highlightEntries: null });
    const region = screen.getByRole('region', { name: 'Highlights' });
    expect(within(region).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Live band', 'Food stalls']);
  });

  it('PB7: the schedule block uses the badge and the stage label of the stored stage', () => {
    view({
      schedules: [
        { id: 'r', title: 'Sign-up', eventStartDate: '2026-12-01', eventEndDate: '2026-12-05', stage: 'registration', displayIsDummy: true, displayStartDate: '2026-12-01', displayEndDate: '2026-12-05' },
        { id: 'e', title: 'The show', eventStartDate: '2026-12-20', stage: 'event' },
      ],
      labels: {
        ...labels,
        scheduleStatusEnded: 'Ended',
        scheduleStatusUpcoming: 'Upcoming',
        stageLabels: { registration: 'Registration', event: 'Main event' },
        dummyDateSentence: (_stage, date) => `Registration until ${date}`,
      },
    });
    const [reg, show] = within(screen.getByRole('heading', { name: 'Schedule and stages' }).closest('section') as HTMLElement).getAllByRole('listitem');
    expect(reg).toHaveTextContent('Ended');
    expect(reg).toHaveTextContent('Registration until December 5, 2026');
    // The climax row of a not yet started stage shows only its "Main event" pill (the prototype's star row), no state badge.
    expect(show).not.toHaveTextContent('Upcoming');
    expect(show).toHaveTextContent('Main event');
  });

  it('PB8: expanding the primary row reports the expand once and shows the image', () => {
    const onExpand = vi.fn();
    view({ imageUrl: 'https://example.com/p.jpg', imageAlt: 'Poster', onExpandPrimarySource: onExpand });
    fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
    expect(onExpand).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('img', { name: 'Poster' })).toBeInTheDocument();
  });

  it('PB8: the page renders completely while the embed status is still unknown (pending) after the expand', () => {
    view({ imageUrl: 'https://example.com/p.jpg', imageAlt: 'Poster', instagramEmbedStatus: null });
    fireEvent.click(screen.getByRole('button', { name: 'View poster' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Contoh Festival' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Schedule and stages' })).toBeInTheDocument();
  });

  it('PB2: the skeleton and the loading state of the view are the same one-column shape', () => {
    const { container } = view({ loading: true });
    expect(container.querySelector('[role="status"]')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.animate-spin')).toBeNull();
  });

  it('uses no z-45/z-50 literal or white-on-emerald in the new body, and no raw gray outside the shared account card', () => {
    const { container } = view({ imageUrl: 'https://example.com/p.jpg', accountId: null });
    const html = container.innerHTML;
    expect(html).not.toMatch(/text-gray-\d/);
    expect(html).not.toMatch(/\bz-(45|50)\b/);
    expect(html).not.toMatch(/emerald-600/);
  });
});
