import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventHighlightCallout } from './EventHighlightCallout';

afterEach(cleanup);

const ENTRIES = [
  { kind: 'PRIZE', text: 'Hadiah: Rp 5 juta' },
  { kind: 'PERFORMERS', text: 'Penampil: Band A' },
  { kind: 'FREE', text: 'Gratis masuk' },
];

describe('EventHighlightCallout (Story 11.25, PB3; icons by kind: Z2 and decision HA, 2026-12-18)', () => {
  it('lists the entries in order in an ordered list inside a region named by regionLabel; the first row is the title row', () => {
    render(<EventHighlightCallout highlightEntries={ENTRIES} regionLabel="Highlights" />);
    const region = screen.getByRole('region', { name: 'Highlights' });
    expect(region.querySelector('ol')).not.toBeNull();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(ENTRIES.map((e) => e.text));
    const [first, second] = ENTRIES.map((e) => screen.getByText(e.text));
    expect(first).toHaveClass('text-base', 'font-bold');
    expect(second).toHaveClass('text-sm', 'text-muted-foreground');
    expect(region.querySelector('p')).toBeNull();
  });

  it('shows no separate title line: the text of the first entry appears once, even when `highlight` repeats it', () => {
    render(<EventHighlightCallout highlightEntries={ENTRIES} highlight="Hadiah: Rp 5 juta" highlightItems={['Hadiah: Rp 5 juta']} regionLabel="Highlights" />);
    expect(screen.getAllByText('Hadiah: Rp 5 juta')).toHaveLength(1);
  });

  it('green is used only for the prize tile; every other kind has the neutral tile; the container stays bg-muted', () => {
    const { container } = render(<EventHighlightCallout highlightEntries={ENTRIES} regionLabel="Highlights" />);
    expect(screen.getByRole('region')).toHaveClass('bg-muted', 'text-foreground');
    const tiles = Array.from(container.querySelectorAll('[data-kind]')) as HTMLElement[];
    expect(tiles.map((t) => t.getAttribute('data-kind'))).toEqual(['PRIZE', 'PERFORMERS', 'FREE']);
    expect(tiles[0]).toHaveClass('bg-emerald-100', 'text-emerald-800');
    for (const tile of tiles.slice(1)) {
      expect(tile).toHaveClass('bg-background', 'text-foreground', 'border');
      expect(tile.className).not.toContain('emerald');
    }
    expect(screen.getByRole('region').innerHTML).not.toMatch(/text-gray|emerald-600|text-white/);
  });

  it('every known kind draws its own icon and an unknown or missing kind draws the neutral fallback', () => {
    const kinds = ['TIERS', 'PROGRAMME', 'PRIZE', 'PERFORMERS', 'PROMO', 'FREE', 'PRICE_HOOK', 'INCLUSIONS'];
    const { container } = render(
      <EventHighlightCallout highlightEntries={[...kinds.map((kind) => ({ kind, text: `t-${kind}` })), { kind: 'NEW_KIND', text: 'x' }, { kind: null, text: 'y' }]} regionLabel="Highlights" />,
    );
    const classes = Array.from(container.querySelectorAll('li svg')).map((svg) => svg.getAttribute('class') ?? '');
    const lucide = classes.map((c) => /lucide-([a-z-]+)/.exec(c)?.[1]);
    expect(new Set(lucide.slice(0, 8)).size).toBe(8);
    expect(lucide[8]).toBe(lucide[9]);
    expect(lucide[8]).toBe('sparkles');
    expect(lucide.slice(0, 8)).not.toContain('sparkles');
  });

  it('a kind named like an inherited Object member draws the neutral fallback, never a non-component (review 2026-12-18)', () => {
    const { container } = render(
      <EventHighlightCallout highlightEntries={['toString', 'constructor', 'hasOwnProperty', '__proto__'].map((kind) => ({ kind, text: `t-${kind}` }))} regionLabel="Highlights" />,
    );
    const lucide = Array.from(container.querySelectorAll('li svg')).map((svg) => /lucide-([a-z-]+)/.exec(svg.getAttribute('class') ?? '')?.[1]);
    expect(lucide).toEqual(['sparkles', 'sparkles', 'sparkles', 'sparkles']);
  });

  it('icons are decorative and the screen reader reads each text once, with no icon name', () => {
    const { container } = render(<EventHighlightCallout highlightEntries={ENTRIES} regionLabel="Highlights" />);
    for (const svg of Array.from(container.querySelectorAll('svg'))) expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('region')).toHaveTextContent(/^Hadiah: Rp 5 jutaPenampil: Band AGratis masuk$/);
  });

  it('falls back to the strings of highlightItems with the neutral icon when there are no entries', () => {
    const { container } = render(<EventHighlightCallout highlightEntries={[]} highlight="Free entry" highlightItems={['Live band', 'Food stalls']} regionLabel="Highlights" />);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Live band', 'Food stalls']);
    expect(container.querySelector('[class*="emerald"]')).toBeNull();
  });

  it('falls back to the card text alone when there are neither entries nor items', () => {
    render(<EventHighlightCallout highlight="Free entry" highlightItems={[]} regionLabel="Highlights" />);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Free entry']);
  });

  it('renders nothing without entries, items or a title (blank strings count as empty)', () => {
    const { container } = render(<EventHighlightCallout highlightEntries={[{ kind: 'PRIZE', text: ' ' }]} highlight="  " highlightItems={[' ', '']} regionLabel="Highlights" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names no kind of highlight in words', () => {
    render(<EventHighlightCallout highlightEntries={ENTRIES} regionLabel="Highlights" />);
    expect(screen.getByRole('region')).not.toHaveTextContent(/trophy|prize label/i);
  });
});
