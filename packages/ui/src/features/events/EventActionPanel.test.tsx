import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resolveEventActions } from '@festgrid/domain/events';
import { BAR_HEIGHT_CLASS, BAR_LIVE_HEIGHT_CLASS, EventActionPanel, EventActionPanelSkeleton } from './EventActionPanel';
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
  registerLoadingLabel: 'Loading registration',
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
      const trust = within(region).getByText('Opens Google Maps');
      expect(trust).toBeInTheDocument();
      // Visible to everyone in every variant (AC 5, AC 13): never sr-only, never faded.
      expect(trust.className).not.toContain('sr-only');
      expect(trust.className).not.toMatch(/opacity-|\bhidden\b/);
      if (variant === 'bar' || variant === 'footer') {
        // G2 option A (bar) and layout fix L4 (footer): the second line INSIDE the 44 px primary, the primary's own colour; the link's name carries both texts.
        expect(link).toContainElement(trust);
        expect(link).toHaveAccessibleName(/Directions.*Opens Google Maps/);
        expect(link.className).toContain('h-11');
        expect(link.className).toContain('text-brand-foreground');
        expect(trust.className).not.toContain('text-muted-foreground');
      } else {
        // The card keeps the line below the primary, muted.
        expect(link).not.toContainElement(trust);
        expect(trust.className).toContain('text-muted-foreground');
      }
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
    setup({ variant: 'footer' });
    for (const name of ['Favorite', 'Calendar', 'Share']) {
      expect(screen.getByRole('button', { name }).className).toContain('min-h-11');
    }
  });

  it('favorite has a fixed name and aria-pressed that flips; the count is aria-hidden and described once', () => {
    const { rerender, props } = setup({ variant: 'footer' });
    const btn = screen.getByRole('button', { name: 'Favorite' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn).toHaveAccessibleDescription('3');
    expect(btn.querySelector('[data-count]')).toHaveAttribute('data-count', '3');
    rerender(<EventActionPanel {...props} variant="footer" favorite={{ ...props.favorite, isFavorited: true }} />);
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('favorite and share handlers fire on every variant that carries them (the phone bar has neither: they are in the header)', async () => {
    for (const variant of ['aside', 'footer', 'row'] as const) {
      const { props, unmount } = setup({ variant });
      await userEvent.click(screen.getByRole('button', { name: 'Favorite' }));
      await userEvent.click(screen.getByRole('button', { name: 'Share' }));
      expect(props.favorite.onToggle).toHaveBeenCalledTimes(1);
      expect(props.onShare).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  for (const variant of ['aside', 'footer', 'row'] as const) {
    it(`${variant}: the favorite count is drawn inside the button from a data attribute, not as text (F7)`, () => {
      setup({ variant });
      const btn = screen.getByRole('button', { name: 'Favorite' });
      const figure = btn.querySelector('[data-count]') as HTMLElement;
      expect(figure).not.toBeNull();
      expect(figure).toHaveAttribute('data-count', '3');
      expect(figure).toHaveAttribute('aria-hidden', 'true');
      expect(figure.className).toContain('after:content-[attr(data-count)]');
      // Not DOM text: nothing inside the button carries the digit, so the visible label is just "Favorite" (WCAG 2.5.3).
      expect(btn.textContent).not.toMatch(/\d/);
      expect(btn).toHaveAccessibleName('Favorite');
      expect(btn).toHaveAccessibleDescription('3');
      expect(btn).toHaveAttribute('aria-pressed', 'false');
      // The one text node holding the figure is the hidden description, outside the button.
      const described = screen.getAllByText('3');
      expect(described).toHaveLength(1);
      expect(btn).not.toContainElement(described[0]);
      expect(described[0]).toHaveAttribute('hidden');
    });
  }

  it('card: the figure follows the label; icon variants: beside the heart, never a badge over it (L2)', () => {
    setup({ variant: 'aside' });
    const card = screen.getByRole('button', { name: 'Favorite' });
    expect(card.textContent?.trim()).toBe('Favorite');
    expect(card.lastElementChild).toHaveAttribute('data-count', '3');
    for (const variant of ['footer', 'row'] as const) {
      cleanup();
      setup({ variant, actions: variant === 'row' ? ended : live });
      const btn = screen.getByRole('button', { name: 'Favorite' });
      const figure = btn.querySelector('[data-count]')!;
      expect(figure.className).not.toContain('absolute');
      expect(figure.previousElementSibling?.tagName.toLowerCase()).toBe('svg');
      expect(btn.className).toContain('w-auto');
      expect(btn.className).toContain('min-w-11');
      expect(btn.textContent).toBe('');
      // The count is the hidden description outside the button, pointed at by aria-describedby.
      const describedBy = btn.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      const description = document.getElementById(describedBy!)!;
      expect(description).toHaveAttribute('hidden');
      expect(description.textContent).toBe('3');
      expect(btn).not.toContainElement(description);
    }
  });

  it('L2: a count of 0 is a real count: drawn beside the heart and described as 0, never as text in the button', () => {
    for (const variant of ['footer', 'row'] as const) {
      setup({ variant, actions: variant === 'row' ? ended : live, favorite: { isFavorited: false, count: 0, onToggle: vi.fn() } });
      const btn = screen.getByRole('button', { name: 'Favorite' });
      expect(btn.querySelector('[data-count]')).toHaveAttribute('data-count', '0');
      expect(btn.textContent).toBe('');
      expect(btn).toHaveAccessibleDescription('0');
      expect(document.getElementById(btn.getAttribute('aria-describedby')!)).toHaveAttribute('hidden');
      cleanup();
    }
  });

  it('L3: the LIVE status line is the left of one row with the call to action (owner prototype 2026-12-21), plain text, two pinned heights', () => {
    setup({ variant: 'bar', statusLine: 'Happening now · until 12 Dec' });
    const region = screen.getByRole('region', { name: 'Event actions' });
    const line = region.querySelector('p')!.lastElementChild as HTMLElement;
    // Below `md` the date is its own line and nothing is truncated; from `md` one line with the separator.
    const [head, separator, tail] = Array.from(line.children) as HTMLElement[];
    expect([head!.textContent, tail!.textContent]).toEqual(['Happening now', 'until 12 Dec']);
    expect([head!.className, tail!.className]).toEqual(['block md:inline', 'block md:inline']);
    expect(separator!.className).toBe('hidden md:inline');
    expect(line.className.split(/\s+/)).not.toContain('truncate');
    expect(line.closest('p')!.className).toContain('text-cta-bar-foreground');
    expect(line.closest('p')!.className).toContain('font-bold'); // as the prototype: bold sentence case, not uppercase mono
    expect(line.closest('p')!.className).not.toContain('uppercase');
    expect(line.closest('p')!.className).not.toContain('animate-pulse');
    expect(line.closest('[aria-live]')).toBeNull();
    // One row: the line first, then the call to action, at the width of its content (it does not fill the bar).
    expect(region.className).toContain('justify-between');
    const link = screen.getByRole('link', { name: /Directions/ });
    expect(link.className).toContain('shrink-0');
    // The 40 px button keeps a 48 px touch target through an invisible ::after (the owner chose the prototype size, 2026-12-21).
    expect(link.className).toContain('after:-inset-y-1');
    expect(link.className).not.toContain('w-full');
    expect(link).toHaveAccessibleName(/Opens Google Maps/); // the trust line is read, not shown, in the row
    expect(link.className).not.toContain('h-11'); // 40 px: px-5 py-2.5 around a 16 px line and the 2 px borders
    // Reading order: the line, then the primary.
    expect(line.compareDocumentPosition(screen.getByRole('link', { name: /Directions/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(region.className).toContain(BAR_LIVE_HEIGHT_CLASS);
    expect(region.className).not.toContain(BAR_HEIGHT_CLASS);
    expect(BAR_LIVE_HEIGHT_CLASS).toBe('h-[calc(4.375rem+env(safe-area-inset-bottom))]');
    // Narrow phones: the status never shrinks below its longer line and takes its own row; the call to action tightens.
    expect(region.className).toContain('max-md:flex-wrap');
    expect(line.closest('p')!.className).toContain('max-md:min-w-max');
    expect(line.closest('p')!.className).toContain('max-[374px]:w-full');
    expect(screen.getByRole('link', { name: /Directions/ }).className).toContain('max-md:px-3');
    cleanup();
    // The skeleton keeps the 64 px class: the owner-accepted AC 11 deviation, pinned.
    render(<EventActionPanelSkeleton variant="bar" label="x" />);
    expect(screen.getByRole('status').className).toContain(BAR_HEIGHT_CLASS);
    expect(screen.getByRole('status').className).not.toContain(BAR_LIVE_HEIGHT_CLASS);
    cleanup();
    setup({ variant: 'bar' });
    expect(screen.getByRole('region', { name: 'Event actions' }).className).toContain(BAR_HEIGHT_CLASS);
    expect(screen.queryByText(/Happening/)).toBeNull();
  });

  it('L3: only the bar shows the status line', () => {
    for (const variant of ['aside', 'footer', 'row'] as const) {
      setup({ variant, statusLine: 'Happening now' });
      expect(screen.queryByText('Happening now')).toBeNull();
      cleanup();
    }
  });

  it('L11: the footer and its skeleton are the last row of a flex column: shrink-0, rounded bottom corners, not sticky, no negative margins', () => {
    setup({ variant: 'footer', actions: live });
    const footer = screen.getByRole('region', { name: 'Event actions' });
    for (const c of ['shrink-0', 'rounded-b-xl', 'bg-background', 'border-t-2', 'border-ink', 'px-6']) expect(footer.className).toContain(c);
    expect(footer.className).not.toMatch(/sticky|-mb-6|-mx-6|mt-6|bg-background\//);
    cleanup();
    render(<EventActionPanelSkeleton variant="footer" label="x" />);
    const skeleton = screen.getByRole('status');
    for (const c of ['shrink-0', 'rounded-b-xl', 'bg-background', 'border-t']) expect(skeleton.className).toContain(c);
    expect(skeleton.className).not.toMatch(/sticky|-mb-6|-mx-6|mt-6/);
  });

  it('L4: the footer is one 70 px row for every primary, with the same height as its skeleton', () => {
    for (const actions of [live, upcoming]) {
      setup({ variant: 'footer', actions });
      const footer = screen.getByRole('region', { name: 'Event actions' });
      expect(footer.className).toContain('h-[calc(4.375rem+env(safe-area-inset-bottom))]');
      expect(footer.querySelector('p')).toBeNull();
      cleanup();
      render(<EventActionPanelSkeleton variant="footer" label="x" />);
      const skeleton = screen.getByRole('status');
      expect(skeleton.className).toContain('h-[calc(4.375rem+env(safe-area-inset-bottom))]');
      expect(skeleton.className).toContain(footer.className.match(/h-\[calc\(4\.375rem[^\]]*\]/)![0]);
      cleanup();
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
    setup({ variant: 'footer', actions: resolveEventActions({ timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: false }), onAddToCalendar: undefined });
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
    expect(sk.className).toContain('h-[calc(4rem+2px+env(safe-area-inset-bottom))]');
    expect(sk.className).toContain('lg:hidden');
    unmount();
    expect(container).toBeEmptyDOMElement();
    for (const variant of ['aside', 'footer'] as const) {
      const r = render(<EventActionPanelSkeleton variant={variant} label="x" />);
      expect(screen.getByRole('status')).toBeInTheDocument();
      r.unmount();
    }
  });

  it('skeletons carry the same height class as the real bar and footer (no layout shift on the swap)', () => {
    for (const variant of ['bar', 'footer'] as const) {
      const real = setup({ variant });
      const realClass = screen.getByRole('region', { name: 'Event actions' }).className;
      real.unmount();
      const sk = render(<EventActionPanelSkeleton variant={variant} label="x" />);
      const skClass = screen.getByRole('status').className;
      const height = (c: string) => c.split(/\s+/).find((t) => t.startsWith('h-['));
      expect(height(skClass)).toBeDefined();
      expect(height(skClass)).toBe(height(realClass));
      sk.unmount();
    }
  });

  it('the bar content is 64 px plus the inset (10 + 44 + 10), the primary is at least 44 px, the footer line has spacing below', () => {
    setup({ variant: 'bar' });
    const bar = screen.getByRole('region', { name: 'Event actions' });
    expect(bar.className).toContain('pt-2.5');
    expect(bar.className).toContain('pb-[calc(0.625rem+env(safe-area-inset-bottom))]');
    expect(screen.getByRole('link', { name: /Directions/ }).className).toMatch(/\b(h-11|min-h-11)\b/);
    cleanup();
    setup({ variant: 'footer' });
    expect(screen.getByRole('region', { name: 'Event actions' }).className).toContain('pb-[calc(0.75rem+env(safe-area-inset-bottom))]');
  });

  it('the aside is a sticky card and its skeleton is the same 352 px column', () => {
    setup({ variant: 'aside' });
    expect(screen.getByRole('region', { name: 'Event actions' }).className).toContain('sticky');
    cleanup();
    render(<EventActionPanelSkeleton variant="aside" label="x" />);
    expect(screen.getByRole('status').className).toContain('lg:w-[352px]');
  });

  it('the aside skeleton has the common-case card height (calendar primary, 136 px)', () => {
    render(<EventActionPanelSkeleton variant="aside" label="x" />);
    expect(screen.getByRole('status').className).toContain('h-[8.5rem]');
  });

  it('source: uses the z-overlay-sticky token and no raw tier, no fixed/bottom/ms offsets', () => {
    const src = fs.readFileSync(path.join(__dirname, 'EventActionPanel.tsx'), 'utf8');
    expect(src).toContain('z-overlay-sticky');
    expect(src).not.toMatch(/z-(40|45|50)\b/);
    expect(BAR_SRC(src)).not.toMatch(/\bfixed\b|\bms-|bottom-\d|\bm[bt]?-\d/);
  });
  describe('neobrutalist look (owner prototype event-detail-timeline, 2026-12-20)', () => {
    it('the phone bar is the dark coral bar with a 2px ink top border', () => {
      setup({ variant: 'bar' });
      const region = screen.getByRole('region', { name: 'Event actions' });
      for (const c of ['bg-cta-bar', 'text-cta-bar-foreground', 'border-t-2', 'border-ink']) expect(region.className).toContain(c);
    });

    it('the desktop side card is an outlined card with a hard shadow', () => {
      setup({ variant: 'aside' });
      const region = screen.getByRole('region', { name: 'Event actions' });
      for (const c of ['rounded-lg', 'border-2', 'border-ink', 'shadow', 'bg-card']) expect(region.className).toContain(c);
    });

    it.each(['bar', 'aside', 'footer'] as const)('the %s primary is a bold capital call-to-action that stamps, and wiggles when scrolling stops', (variant) => {
      setup({ variant, actions: upcoming, directionsHref: undefined });
      const primary = screen.getByRole('button', { name: /add to calendar/i });
      for (const c of ['uppercase', 'font-bold', 'motion-safe:animate-cta-stamp', 'hover:animate-none', 'motion-safe:data-[wiggle=true]:animate-cta-wiggle']) {
        expect(primary.className).toContain(c);
      }
    });

    it('the primary gets data-wiggle when the page stops scrolling', () => {
      vi.useFakeTimers();
      try {
        setup({ variant: 'bar', actions: upcoming, directionsHref: undefined });
        const primary = screen.getByRole('button', { name: /add to calendar/i });
        act(() => {
          Object.defineProperty(window, 'scrollY', { value: 300, writable: true, configurable: true });
          window.dispatchEvent(new Event('scroll'));
          vi.advanceTimersByTime(200);
        });
        expect(primary).toHaveAttribute('data-wiggle', 'true');
      } finally {
        vi.useRealTimers();
        Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
      }
    });

    it('the bar icon button (Calendar, when it is not the primary) is an ink-outlined square on the dark bar', () => {
      setup({ variant: 'bar', actions: live });
      const calendar = screen.getByRole('button', { name: 'Calendar' });
      for (const c of ['border-2', 'border-ink', 'bg-card']) expect(calendar.className).toContain(c);
    });

    it('the phone bar has neither Favorite nor Share: they live in the floating header (EventHeaderActions)', () => {
      setup({ variant: 'bar', actions: live });
      expect(screen.queryByRole('button', { name: 'Favorite' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    });
  });
});

function BAR_SRC(src: string) {
  return /const BAR_BASE_CLASS = '([^']*)'/.exec(src)![1];
}
