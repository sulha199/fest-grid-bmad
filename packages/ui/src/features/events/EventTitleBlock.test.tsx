import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventTitleBlock } from './EventTitleBlock';

afterEach(cleanup);

const base = {
  eventName: 'Contoh Festival',
  categoriesAndTypesAriaLabel: 'Categories and types',
  placeLabels: { mapTrustLabel: 'Opens Google Maps', newTabLabel: 'opens in a new tab' },
};

describe('EventTitleBlock (Story 11.25, PB2)', () => {
  it('shows the place as a white ink-bordered chip with a pin (owner decision 2026-12-21), the title classes and the tiles', () => {
    render(
      <EventTitleBlock
        {...base}
        place="Gedung Contoh"
        categories={[{ value: 'MUSIC', label: 'Music' }]}
        types={[{ value: 'FESTIVAL', label: 'Festival' }]}
      />,
    );
    const line = screen.getByRole('link', { name: /^Gedung Contoh/ });
    expect(line).toHaveClass('text-xs', 'font-bold', 'text-foreground', 'border-2', 'border-ink', 'bg-card', 'rounded-md', 'px-2.5', 'py-1');
    expect(line).not.toHaveClass('rounded-full');
    expect(line.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const h1 = screen.getByRole('heading', { level: 1, name: 'Contoh Festival' });
    for (const c of ['text-2xl', 'font-bold', 'tracking-tight', 'leading-snug', 'break-words']) expect(h1).toHaveClass(c);
    const list = screen.getByRole('list', { name: 'Categories and types' });
    // Stage 4 (prototype `event-detail-timeline`): ink-bordered mono pills, categories pink and types white.
    const [cat, type] = Array.from(list.querySelectorAll('span.inline-block')) as HTMLElement[];
    for (const c of ['rounded-md', 'border-2', 'border-ink', 'px-2.5', 'py-1', 'font-mono', 'text-[11px]', 'font-bold']) {
      expect(cat).toHaveClass(c);
      expect(type).toHaveClass(c);
    }
    expect(cat).toHaveClass('bg-pastel-pink', 'text-pastel-foreground');
    expect(type).toHaveClass('bg-card', 'text-foreground');
  });

  it('omits the place line without a place, the tiles without tags, and never draws a status chip', () => {
    const { container } = render(<EventTitleBlock {...base} place={null} />);
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('the pin icon is decorative', () => {
    const { container } = render(<EventTitleBlock {...base} place="Gedung Contoh" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('a filter tile stays a button with its handler and a 44 px hit area, and keeps its look', () => {
    const onCategoryClick = vi.fn();
    const onTypeClick = vi.fn();
    render(
      <EventTitleBlock
        {...base}
        categories={[{ value: 'MUSIC', label: 'Music' }]}
        types={[{ value: 'FESTIVAL', label: 'Festival' }]}
        onCategoryClick={onCategoryClick}
        onTypeClick={onTypeClick}
      />,
    );
    const music = screen.getByRole('button', { name: 'Music' });
    fireEvent.click(music);
    fireEvent.click(screen.getByRole('button', { name: 'Festival' }));
    expect(onCategoryClick).toHaveBeenCalledWith('MUSIC');
    expect(onTypeClick).toHaveBeenCalledWith('FESTIVAL');
    // 26 px tile + 2 x 9 px of the pseudo-element = 44 px.
    expect(music.className).toContain("after:-inset-y-[9px]");
    expect(music).toHaveClass('rounded-md', 'border-2', 'border-ink', 'bg-pastel-pink', 'rotate-1', 'font-mono');
  });

  it('renders the under-title slot right after the title', () => {
    render(<EventTitleBlock {...base} underTitle={<div data-testid="under" />} types={[{ value: 'A', label: 'A' }]} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.compareDocumentPosition(screen.getByTestId('under')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a long address shows only its short form (the administrative tail and long segments dropped), and the link keeps the whole address (owner 2026-12-23)', () => {
    const full = 'Balai Contoh Yogyakarta, Jalan Contoh No. 1, Kecamatan Contoh 55000, Daerah Istimewa Yogyakarta, Indonesia';
    render(<EventTitleBlock {...base} place={full} />);
    const link = screen.getByRole('link', { name: /^Balai Contoh Yogyakarta/ });
    expect(link.querySelector('span.truncate')).toHaveTextContent(/^Balai Contoh Yogyakarta$/);
    expect(link).toHaveAttribute('href', `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(full)}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAccessibleName(`${full}. Opens Google Maps, opens in a new tab`);
  });

  it('an online-only place stays plain text, whole, with no link', () => {
    render(<EventTitleBlock {...base} place="Zoom Meeting, Online" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Zoom Meeting, Online')).toBeInTheDocument();
  });

  it('a blank place draws no row', () => {
    const { container } = render(<EventTitleBlock {...base} place="   " />);
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('the badge row (tiles and place) comes before the title', () => {
    render(<EventTitleBlock {...base} place="Gedung Contoh" types={[{ value: 'A', label: 'A' }]} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.compareDocumentPosition(screen.getByRole('list')) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(h1.compareDocumentPosition(screen.getByText('Gedung Contoh')) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });
});

describe('EventTitleBlock registration chip (Story 12.5a, AC 8)', () => {
  it('shows one yellow chip with a decorative dot, first in the badge row, as plain text (no live region)', () => {
    const { container } = render(
      <EventTitleBlock {...base} place="Gedung Contoh" types={[{ value: 'FESTIVAL', label: 'Festival' }]} registrationChip={{ label: 'Registration open' }} />,
    );
    const chip = screen.getByText('Registration open').closest('p') as HTMLElement;
    expect(chip.className).toContain('bg-brand');
    expect(chip.className).toContain('text-[11px]');
    expect(chip.querySelector('[aria-hidden="true"]')?.className).toContain('motion-safe:animate-pulse');
    expect(chip.closest('[aria-live]')).toBeNull();
    const row = chip.parentElement as HTMLElement;
    expect(row.firstElementChild).toBe(chip);
    expect(container.querySelectorAll('[data-registration-chip]')).toHaveLength(1);
  });

  it('renders the row when the chip is the only badge', () => {
    render(<EventTitleBlock {...base} registrationChip={{ label: 'Registration open' }} />);
    expect(screen.getByText('Registration open')).toBeInTheDocument();
  });

  it('no chip when none is given or it is null', () => {
    const { container, rerender } = render(<EventTitleBlock {...base} place="Gedung Contoh" />);
    expect(container.querySelector('[data-registration-chip]')).toBeNull();
    rerender(<EventTitleBlock {...base} place="Gedung Contoh" registrationChip={null} />);
    expect(container.querySelector('[data-registration-chip]')).toBeNull();
  });
});
