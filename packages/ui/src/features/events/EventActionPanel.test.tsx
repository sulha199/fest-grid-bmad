import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resolveEventActions } from '@festgrid/domain/events';
import { EventActionPanel, EventActionPanelSkeleton } from './EventActionPanel';
import type { EventActionPanelLabels } from './EventActionPanel.types';
import fs from 'node:fs';
import path from 'node:path';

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
};

const live = resolveEventActions({ timeState: 'LIVE', hasPlace: true, canAddToCalendar: true });
const upcoming = resolveEventActions({ timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: true });
const ended = resolveEventActions({ timeState: 'ENDED', hasPlace: true, canAddToCalendar: true });

function setup(over: Partial<React.ComponentProps<typeof EventActionPanel>> = {}) {
  const props = {
    variant: 'aside' as const,
    actions: live,
    directionsHref: 'https://www.google.com/maps/search/?api=1&query=Hall',
    favorite: { isFavorited: false, count: 3, onToggle: vi.fn() },
    onAddToCalendar: vi.fn(),
    onShare: vi.fn(),
    onDirectionsOpen: vi.fn(),
    labels,
    ...over,
  };
  const utils = render(<EventActionPanel {...props} />);
  return { ...utils, props };
}

describe('EventActionPanel', () => {
  afterEach(cleanup);

  for (const variant of ['bar', 'aside', 'footer'] as const) {
    it(`${variant}: region by name, ph-no-capture, directions link with trust line`, () => {
      setup({ variant });
      const region = screen.getByRole('region', { name: 'Event actions' });
      expect(region.className).toContain('ph-no-capture');
      const link = within(region).getByRole('link', { name: /Directions/ });
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAttribute('href', expect.stringContaining('google.com/maps/search'));
      expect(within(region).getByText('Opens Google Maps')).toBeInTheDocument();
    });
  }

  it('the primary keeps its text and a direction click reports it', async () => {
    const { props } = setup({ variant: 'footer' });
    await userEvent.click(screen.getByRole('link', { name: /Directions/ }));
    expect(props.onDirectionsOpen).toHaveBeenCalledTimes(1);
  });

  it('add to calendar primary is a button and the calendar control is not repeated', async () => {
    const { props } = setup({ variant: 'aside', actions: upcoming });
    await userEvent.click(screen.getByRole('button', { name: 'Add to Calendar' }));
    expect(props.onAddToCalendar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Calendar' })).toBeNull();
  });

  it('aside: three labelled buttons whose names equal their text, 352px class', () => {
    setup({ variant: 'aside' });
    const region = screen.getByRole('region', { name: 'Event actions' });
    expect(region.className).toContain('lg:w-[352px]');
    for (const name of ['Favorite', 'Calendar', 'Share']) {
      const b = within(region).getByRole('button', { name });
      expect(b).toHaveTextContent(name);
    }
  });

  it('icon variants carry the same names', () => {
    setup({ variant: 'bar' });
    for (const name of ['Favorite', 'Calendar', 'Share']) {
      expect(screen.getByRole('button', { name }).className).toContain('min-h-11');
    }
  });

  it('favorite has a fixed name and aria-pressed that flips; the count is aria-hidden and described once', () => {
    const { rerender, props } = setup({ variant: 'bar' });
    const btn = screen.getByRole('button', { name: 'Favorite' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn).toHaveAccessibleDescription('3');
    expect(screen.getByText('3')).toHaveAttribute('aria-hidden', 'true');
    rerender(<EventActionPanel {...props} variant="bar" favorite={{ ...props.favorite, isFavorited: true }} />);
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('favorite and share handlers fire on every variant', async () => {
    for (const variant of ['bar', 'aside', 'footer', 'row'] as const) {
      const { props, unmount } = setup({ variant });
      await userEvent.click(screen.getByRole('button', { name: 'Favorite' }));
      await userEvent.click(screen.getByRole('button', { name: 'Share' }));
      expect(props.favorite.onToggle).toHaveBeenCalledTimes(1);
      expect(props.onShare).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('no count: no description', () => {
    setup({ variant: 'row', favorite: { isFavorited: false, onToggle: vi.fn() } });
    expect(screen.getByRole('button', { name: 'Favorite' })).not.toHaveAttribute('aria-describedby');
  });

  it('row: two buttons, no primary', () => {
    setup({ variant: 'row', actions: ended });
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('bar and footer render nothing for an ended event', () => {
    for (const variant of ['bar', 'footer'] as const) {
      const { container, unmount } = setup({ variant, actions: ended });
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it('ended aside: Ended text, labelled favorite and share, no primary, no calendar', () => {
    setup({ variant: 'aside', actions: ended });
    expect(screen.getByText('Ended')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Calendar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Favorite' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
  });

  it('no primary and no calendar handler: only favorite and share', () => {
    setup({ variant: 'bar', actions: resolveEventActions({ timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: false }), onAddToCalendar: undefined });
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Favorite', 'Share']);
  });

  it('directions without an href falls back to no primary', () => {
    setup({ variant: 'aside', directionsHref: null });
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('passes the clicked calendar control to the handler', async () => {
    const { props } = setup({ variant: 'bar' });
    const btn = screen.getByRole('button', { name: 'Calendar' });
    await userEvent.click(btn);
    expect(props.onAddToCalendar).toHaveBeenCalledWith(btn);
  });

  it('skeleton: status, busy, labelled, same bar height class as the real bar, lg:hidden', () => {
    const { container, unmount } = render(<EventActionPanelSkeleton variant="bar" label="Loading event actions" />);
    const sk = screen.getByRole('status', { name: 'Loading event actions' });
    expect(sk).toHaveAttribute('aria-busy', 'true');
    expect(sk.className).toContain('h-[calc(3.5rem+env(safe-area-inset-bottom))]');
    expect(sk.className).toContain('lg:hidden');
    unmount();
    expect(container).toBeEmptyDOMElement();
    for (const variant of ['aside', 'footer'] as const) {
      const r = render(<EventActionPanelSkeleton variant={variant} label="x" />);
      expect(screen.getByRole('status')).toBeInTheDocument();
      r.unmount();
    }
  });

  it('source: uses the z-overlay-sticky token and no raw tier, no fixed/bottom/ms offsets', () => {
    const src = fs.readFileSync(path.join(__dirname, 'EventActionPanel.tsx'), 'utf8');
    expect(src).toContain('z-overlay-sticky');
    expect(src).not.toMatch(/z-(40|45|50)\b/);
    expect(BAR_SRC(src)).not.toMatch(/\bfixed\b|\bms-|bottom-\d|\bm[bt]?-\d/);
  });
});

function BAR_SRC(src: string) {
  return /const BAR_CLASS = '([^']*)'/.exec(src)![1];
}
