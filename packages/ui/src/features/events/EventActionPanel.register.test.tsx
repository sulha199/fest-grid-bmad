import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { resolveEventActions } from '@festgrid/domain/events';
import { BAR_HEIGHT_CLASS, BAR_LIVE_HEIGHT_CLASS, BAR_REGISTER_MIN_HEIGHT_CLASS, EventActionPanel, EventActionPanelSkeleton } from './EventActionPanel';
import type { EventActionPanelLabels, EventActionRegistration } from './EventActionPanel.types';

// Story 12.5a: the Register primary, the pending skeleton and the three layouts of the left block. Fictional data only.
const labels: EventActionPanelLabels = {
  actionRegionLabel: 'Event actions',
  actionBarLoadingLabel: 'Loading event actions',
  actionFavoriteLabel: 'Favorite',
  actionCalendarLabel: 'Calendar',
  actionShareLabel: 'Share',
  addToCalendarButtonLabel: 'Add to Calendar',
  directionsButtonLabel: 'Directions',
  directionsTrustLine: 'Opens Google Maps',
  linkOpensNewTabLabel: '(opens in a new tab)',
  eventEndedLabel: 'Ended',
  registerLoadingLabel: 'Loading registration',
};

const register = resolveEventActions({ timeState: 'UPCOMING', hasPlace: true, canAddToCalendar: true, hasRegisterOption: true });
const ended = resolveEventActions({ timeState: 'ENDED', hasPlace: true, canAddToCalendar: true, hasRegisterOption: true });
const live = resolveEventActions({ timeState: 'LIVE', hasPlace: true, canAddToCalendar: true });

const plain: EventActionRegistration = {
  optionId: 'ro_00000000-0000-4000-8000-000000000001',
  buttonLabel: 'Register',
  hostText: 'Opens tickets.example',
  caution: null,
  lowConfidence: null,
  status: { caption: 'Registration status', text: 'Open until 11 Nov' },
};
const caution: EventActionRegistration = { ...plain, hostText: 'Opens short.example', caution: { kind: 'SHORTENER', label: 'Opens another page via short.example' } };
const lowConfidence: EventActionRegistration = {
  ...plain,
  lowConfidence: { markText: 'Read from an image', postHref: 'https://posts.example/p/1', postLinkLabel: 'View original post' },
};

function setup(over: Partial<React.ComponentProps<typeof EventActionPanel>> = {}) {
  const props = {
    variant: 'bar' as const,
    actions: register,
    favorite: { isFavorited: false, onToggle: vi.fn() },
    onAddToCalendar: vi.fn(),
    onShare: vi.fn(),
    registration: plain,
    labels,
    ...over,
  };
  return render(<EventActionPanel {...props} />);
}

describe('EventActionPanel: Register', () => {
  afterEach(cleanup);

  for (const variant of ['bar', 'aside', 'footer'] as const) {
    it(`${variant}: a plain /go/ anchor in a new tab; its name has the label, the host and "opens in a new tab"`, () => {
      setup({ variant });
      const link = screen.getByRole('link', { name: 'Register Opens tickets.example (opens in a new tab)' });
      expect(link).toHaveAttribute('href', '/go/ro_00000000-0000-4000-8000-000000000001');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(screen.getByRole('region', { name: 'Event actions' }).className).toContain('ph-no-capture');
    });
  }

  it('bar: one row, a minimum height (not the fixed 64 px or 70 px), status block left, button right, calendar icon kept', () => {
    setup();
    const region = screen.getByRole('region', { name: 'Event actions' });
    expect(region.className).toContain(BAR_REGISTER_MIN_HEIGHT_CLASS);
    const tokens = region.className.split(/\s+/);
    expect(tokens).not.toContain(BAR_HEIGHT_CLASS);
    expect(tokens).not.toContain(BAR_LIVE_HEIGHT_CLASS);
    expect(BAR_REGISTER_MIN_HEIGHT_CLASS).toBe('min-h-[calc(4.375rem+env(safe-area-inset-bottom))]');
    expect(within(region).getByText('Registration status')).toBeInTheDocument();
    expect(within(region).getByText('Open until 11 Nov')).toBeInTheDocument();
    expect(within(region).getByText('Opens tickets.example')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Calendar' })).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'Favorite' })).toBeNull();
  });

  it('bar: the skeleton keeps the 64 px class and the Register bar does not use it', () => {
    render(<EventActionPanelSkeleton variant="bar" label="Loading event actions" />);
    expect(screen.getByRole('status').className).toContain(BAR_HEIGHT_CLASS);
  });

  it('bar without a status line: host line only, no caption', () => {
    setup({ registration: { ...plain, status: null } });
    expect(screen.queryByText('Registration status')).toBeNull();
    expect(screen.getByText('Opens tickets.example')).toBeInTheDocument();
  });

  it('bar LIVE fallback: the status text without a caption', () => {
    setup({ registration: { ...plain, status: { caption: null, text: 'Live now · until 12 Nov' } } });
    expect(screen.getByText('Live now · until 12 Nov')).toBeInTheDocument();
    expect(screen.queryByText('Registration status')).toBeNull();
  });

  it('shortener or link hub: the caution text replaces the host line and keeps the host', () => {
    setup({ registration: caution });
    expect(screen.getByText('Opens another page via short.example')).toBeInTheDocument();
    expect(screen.queryByText('Opens short.example')).toBeNull();
  });

  it('low-confidence: the mark text and a link to the original post (new tab)', () => {
    setup({ registration: lowConfidence });
    expect(screen.getByText('Read from an image')).toBeInTheDocument();
    const post = screen.getByRole('link', { name: 'View original post' });
    expect(post).toHaveAttribute('href', 'https://posts.example/p/1');
    expect(post).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('low-confidence without a post address: the mark shows without a link', () => {
    setup({ registration: { ...lowConfidence, lowConfidence: { markText: 'Read from an image', postHref: null, postLinkLabel: 'View original post' } } });
    expect(screen.getByText('Read from an image')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View original post' })).toBeNull();
  });

  it('a registration without a host: the name has no host text', () => {
    setup({ registration: { ...plain, hostText: null } });
    expect(screen.getByRole('link', { name: 'Register (opens in a new tab)' })).toBeInTheDocument();
  });

  it('aside: the same lines sit under the button; the three secondary buttons stay', () => {
    setup({ variant: 'aside', registration: lowConfidence });
    const region = screen.getByRole('region', { name: 'Event actions' });
    expect(within(region).getByText('Open until 11 Nov')).toBeInTheDocument();
    expect(within(region).getByText('Opens tickets.example')).toBeInTheDocument();
    expect(within(region).getByText('Read from an image')).toBeInTheDocument();
    for (const name of ['Favorite', 'Calendar', 'Share']) expect(within(region).getByRole('button', { name })).toBeInTheDocument();
  });

  for (const variant of ['bar', 'aside'] as const) {
    it(`${variant}: pending is a skeleton in the primary slot (status, busy, localized label), no stale primary`, () => {
      setup({ variant, registrationPending: true, registration: null, actions: live, directionsHref: 'https://www.google.com/maps/search/?api=1&query=Hall' });
      const status = screen.getByRole('status', { name: 'Loading registration' });
      expect(status).toHaveAttribute('aria-busy', 'true');
      expect(screen.queryByRole('link')).toBeNull();
      if (variant === 'bar') expect(screen.getByRole('region', { name: 'Event actions' }).className.split(/\s+/)).toContain(BAR_HEIGHT_CLASS);
    });
  }

  it('an ended event has no bar and no Register', () => {
    const { container } = setup({ actions: ended, registrationPending: true });
    expect(container).toBeEmptyDOMElement();
  });

  it('an ended event in the side card shows the ended text, not Register or the skeleton', () => {
    setup({ variant: 'aside', actions: ended, registrationPending: true });
    expect(screen.getByText('Ended')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('REGISTER without registration data keeps the skeleton in the slot (never a broken link, never another primary)', () => {
    setup({ registration: null });
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });
});
