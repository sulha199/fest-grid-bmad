import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('bar: stacked, a minimum height (not the fixed 64 px or 70 px), full-width button with the host as its second line, calendar kept, no registration status', () => {
    setup();
    const region = screen.getByRole('region', { name: 'Event actions' });
    expect(region.className).toContain(BAR_REGISTER_MIN_HEIGHT_CLASS);
    const tokens = region.className.split(/\s+/);
    expect(tokens).toContain('flex-col');
    expect(tokens).not.toContain(BAR_HEIGHT_CLASS);
    expect(tokens).not.toContain(BAR_LIVE_HEIGHT_CLASS);
    expect(BAR_REGISTER_MIN_HEIGHT_CLASS).toBe('min-h-[calc(4.375rem+env(safe-area-inset-bottom))]');
    const link = within(region).getByRole('link', { name: 'Register Opens tickets.example (opens in a new tab)' });
    const host = within(link).getByText('Opens tickets.example');
    expect(host.parentElement?.className).toContain('text-[8px]');
    expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(['gap-1', 'w-full', 'min-h-11']));
    expect(within(region).queryByText('Registration status')).toBeNull();
    expect(within(region).queryByText('Open until 11 Nov')).toBeNull();
    expect(within(region).getByRole('button', { name: 'Calendar' })).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'Favorite' })).toBeNull();
  });

  it('bar: the skeleton keeps the 64 px class and the Register bar does not use it', () => {
    render(<EventActionPanelSkeleton variant="bar" label="Loading event actions" />);
    expect(screen.getByRole('status').className).toContain(BAR_HEIGHT_CLASS);
  });

  it('bar, shortener or link hub: the second line is the caution text (it keeps the host), and the link name says it', () => {
    setup({ registration: caution });
    const link = screen.getByRole('link', { name: 'Register Opens another page via short.example (opens in a new tab)' });
    expect(within(link).getByText('Opens another page via short.example')).toBeInTheDocument();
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

describe('EventActionPanel: several registration options (Story 12.6)', () => {
  afterEach(cleanup);
  const multi: EventActionRegistration = { ...lowConfidence, ...{ hostText: 'Opens a.example', caution: { kind: 'SHORTENER', label: 'Opens another page via a.example' } }, optionCount: 2, optionsButtonLabel: 'Choose registration (2)' };

  for (const variant of ['bar', 'aside', 'footer'] as const) {
    it(`${variant}: N = 2 is a button that opens the sheet, never a link; no host, caution or low-confidence line`, async () => {
      const onOpen = vi.fn();
      setup({ variant, registration: multi, onOpenRegistrationSheet: onOpen });
      const button = screen.getByRole('button', { name: 'Choose registration (2)' });
      expect(button).toHaveAttribute('aria-haspopup', 'dialog');
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('link')).toBeNull();
      expect(screen.queryByText(/Opens a\.example/)).toBeNull();
      expect(screen.queryByText(/Opens another page/)).toBeNull();
      expect(screen.queryByText('Read from an image')).toBeNull();
      expect(screen.getByRole('region', { name: 'Event actions' }).className).toContain('ph-no-capture');
      await userEvent.setup().click(button);
      expect(onOpen).toHaveBeenCalledWith(button);
    });
  }

  it('N = 3 reads the count it is given; the expanded state follows the sheet', () => {
    setup({ registration: { ...multi, optionsButtonLabel: 'Choose registration (3)', optionCount: 3 }, onOpenRegistrationSheet: vi.fn(), registrationSheetExpanded: true });
    expect(screen.getByRole('button', { name: 'Choose registration (3)' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('bar: keeps the stacked layout and its minimum height, and the calendar control', () => {
    setup({ registration: multi, onOpenRegistrationSheet: vi.fn() });
    const region = screen.getByRole('region', { name: 'Event actions' });
    expect(region.className.split(/\s+/)).toContain(BAR_REGISTER_MIN_HEIGHT_CLASS);
    expect(within(region).getByRole('button', { name: 'Calendar' })).toBeInTheDocument();
  });

  it('the popup bar (lg:flex override) renders the same button', () => {
    setup({ registration: multi, onOpenRegistrationSheet: vi.fn(), className: 'lg:flex' });
    expect(screen.getByRole('region', { name: 'Event actions' }).className).toContain('lg:flex');
    expect(screen.getByRole('button', { name: 'Choose registration (2)' })).toBeInTheDocument();
  });

  it('side card: keeps the registration status text, drops the host, caution and mark lines', () => {
    setup({ variant: 'aside', registration: multi, onOpenRegistrationSheet: vi.fn() });
    expect(screen.getByText('Registration status')).toBeInTheDocument();
    expect(screen.getByText('Open until 11 Nov')).toBeInTheDocument();
    expect(screen.queryByText(/Opens a\.example/)).toBeNull();
  });

  it('N = 1 (or no count) keeps the 12.5a anchor even when the opener is given', () => {
    setup({ registration: { ...plain, optionCount: 1 }, onOpenRegistrationSheet: vi.fn() });
    expect(screen.getByRole('link', { name: 'Register Opens tickets.example (opens in a new tab)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Choose registration/ })).toBeNull();
  });

  it('pending is still the skeleton (the sheet never opens while the options are read)', () => {
    setup({ registrationPending: true, registration: null, onOpenRegistrationSheet: vi.fn() });
    expect(screen.getByRole('status', { name: 'Loading registration' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Choose registration/ })).toBeNull();
  });

  it('two options but no visible label for the options button: the single Register anchor stays (a button without a name is never drawn)', () => {
    setup({ registration: { ...plain, optionCount: 2, optionsButtonLabel: '' }, onOpenRegistrationSheet: vi.fn() });
    expect(document.querySelector('[data-registration-options-trigger]')).toBeNull();
    expect(screen.getAllByRole('link', { hidden: true }).some((a) => a.getAttribute('href')?.startsWith('/go/'))).toBe(true);
  });

  // Story 12.6 Part B: the "from" line sits in the side card only; buttons carry no price.
  it('side card: the "from" line inside the status block under the call to action; the bar and the footer never draw it, and no button name carries it', () => {
    setup({ variant: 'aside', fromPriceText: 'From Rp50.000' });
    const region = screen.getByRole('region', { name: 'Event actions' });
    const line = within(region).getByText('From Rp50.000');
    // The parity anchor of the side card (`registration-sheet-aside-prototype-parity.ts`) selects this marker.
    expect(line).toHaveAttribute('data-from-price');
    // The frame draws the line regular with an 18 px line; no bold, no faded text (Story 12.6 review round 2).
    expect(line.className).toContain('font-normal');
    expect(line.className).toContain('leading-normal');
    expect(line.className).not.toMatch(/font-(bold|semibold|medium)|opacity-/);
    const register = within(region).getByRole('link', { name: /Register/ });
    // The frame's order inside the status block: caption, status text, then the "from" line; the block sits under the button.
    expect(line.compareDocumentPosition(register) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    const block = line.closest('[data-registration-status-block]');
    expect(block).not.toBeNull();
    const statusText = within(block as HTMLElement).getByText('Open until 11 Nov');
    expect(statusText.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    for (const variant of ['bar', 'footer'] as const) {
      setup({ variant, fromPriceText: 'From Rp50.000' });
      expect(screen.queryByText('From Rp50.000')).toBeNull();
      cleanup();
    }
    setup({ variant: 'aside', fromPriceText: 'From Rp50.000' });
    for (const control of [...screen.getAllByRole('button'), ...screen.getAllByRole('link')]) expect(control.textContent).not.toContain('Rp');
  });

  it('side card: no line without a "from" price, and none for an ended event', () => {
    setup({ variant: 'aside' });
    expect(screen.queryByText(/From/)).toBeNull();
    cleanup();
    setup({ variant: 'aside', actions: ended, fromPriceText: 'From Rp50.000' });
    expect(screen.queryByText('From Rp50.000')).toBeNull();
  });

  // Story 12.6 slice review 1: the standalone "from" line (no status block) is drawn exactly once.
  it('side card: a pending read, a failed read and a non-REGISTER primary each draw the "from" line exactly once', () => {
    setup({ variant: 'aside', registrationPending: true, registration: null, fromPriceText: 'From Rp50.000' });
    expect(document.querySelectorAll('[data-from-price]')).toHaveLength(1);
    cleanup();
    setup({ variant: 'aside', registration: null, fromPriceText: 'From Rp50.000' });
    expect(document.querySelectorAll('[data-from-price]')).toHaveLength(1);
    cleanup();
    setup({ variant: 'aside', actions: live, registration: null, fromPriceText: 'From Rp50.000' });
    expect(document.querySelectorAll('[data-from-price]')).toHaveLength(1);
    expect(screen.getAllByText('From Rp50.000')).toHaveLength(1);
  });
});
