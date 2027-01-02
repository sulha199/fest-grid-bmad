/// <reference types="@testing-library/jest-dom" />
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EventTiersSection } from './EventTiersSection';
import type { EventTierRowProps, EventTiersSectionLabels } from './EventTiersSection.types';

afterEach(cleanup);

const tiersLabels: EventTiersSectionLabels = {
  pricesHeading: 'Price',
  pricesVendorGroup: 'For vendors & sponsors',
  pricesEndedGroup: 'Ended',
  pricesEndedBadge: 'Over',
  pricesFree: 'Free',
  pricesLowConfidenceMark: 'Read from the image, please check',
  pricesShowAll: (count) => `Show all prices (${count})`,
  pricesShowLess: 'Show less',
};
const row = (id: string, label: string, over: Partial<EventTierRowProps> = {}): EventTierRowProps => ({
  id,
  label,
  conditions: null,
  priceText: null,
  lowConfidence: false,
  group: 'active',
  ...over,
});

describe('EventTiersSection', () => {
  it('draws nothing without rows', () => {
    const { container } = render(<EventTiersSection rows={[]} labels={tiersLabels} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('with two rows or fewer: every row, no toggle, the heading and the "from" line', () => {
    render(<EventTiersSection rows={[row('0', 'Early bird', { priceText: 'Rp50.000', conditions: 'Until 1 March' }), row('1', 'Regular')]} fromPriceText="From Rp50.000" labels={tiersLabels} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Price' })).toBeInTheDocument();
    expect(screen.getByText('From Rp50.000')).toBeInTheDocument();
    // Same regular weight and 18 px line as the side card's line (the frame of the side card draws it so).
    expect(screen.getByText('From Rp50.000').className).toContain('font-normal');
    expect(screen.getByText('From Rp50.000').className).not.toMatch(/font-(bold|semibold|medium)/);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Until 1 March')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a tier without a price shows its label only, no chip', () => {
    render(<EventTiersSection rows={[row('0', 'Open to all')]} labels={tiersLabels} />);
    expect(screen.getByText('Open to all')).toBeInTheDocument();
    expect(screen.queryByText(/Rp/)).toBeNull();
  });

  it('collapsed by default: two rows and a toggle that names the total; hidden rows are not in the document', async () => {
    const user = userEvent.setup();
    const rows = [row('0', 'A', { priceText: 'Rp1' }), row('1', 'B'), row('2', 'C'), row('3', 'D', { group: 'vendor' }), row('4', 'E', { group: 'ended' })];
    render(<EventTiersSection rows={rows} labels={tiersLabels} />);
    const toggle = screen.getByRole('button', { name: 'Show all prices (5)' });
    expect(toggle).not.toHaveAttribute('aria-expanded');
    expect(toggle).toHaveAttribute('aria-controls');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('C')).toBeNull();

    await user.click(toggle);
    const open = screen.getByRole('button', { name: 'Show less' });
    expect(open).not.toHaveAttribute('aria-expanded');
    expect(document.getElementById(open.getAttribute('aria-controls') ?? '')).toContainElement(screen.getAllByRole('list')[0]);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);

    await user.click(open);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('E')).toBeNull();
  });

  it('the toggle is a 44 px control reachable by keyboard', async () => {
    const user = userEvent.setup();
    render(<EventTiersSection rows={[row('0', 'A'), row('1', 'B'), row('2', 'C')]} labels={tiersLabels} />);
    await user.tab();
    const toggle = screen.getByRole('button');
    expect(toggle).toHaveFocus();
    expect(toggle.className).toContain('min-h-11');
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAccessibleName('Show less');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('groups: a caption above the first vendor row and the first ended row, an ended row is struck with a badge in words', () => {
    const rows = [row('0', 'A'), row('1', 'V1', { group: 'vendor' }), row('2', 'V2', { group: 'vendor' }), row('3', 'Old', { group: 'ended', priceText: 'Rp9' })];
    render(<EventTiersSection rows={rows} labels={tiersLabels} collapsedCount={4} />);
    expect(screen.getAllByText('For vendors & sponsors')).toHaveLength(1);
    expect(screen.getAllByText('Ended')).toHaveLength(1);
    // The caption names its own list; it is not inside a row.
    expect(screen.getByRole('list', { name: 'For vendors & sponsors' })).toHaveTextContent(/V1.*V2/);
    expect(screen.getByRole('list', { name: 'Ended' })).toHaveTextContent('Old');
    expect(screen.getByRole('list', { name: 'Ended' }).querySelectorAll('li')).toHaveLength(1);
    expect(screen.getAllByRole('list')[0]).not.toHaveAccessibleName();
    expect(screen.getAllByRole('listitem')[0]).not.toHaveTextContent('For vendors');
    expect(screen.getByText('Old').className).toContain('line-through');
    expect(screen.getByText('Over')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a low-confidence tier carries the dashed mark, a sentence at 12 px', () => {
    render(<EventTiersSection rows={[row('0', 'Poster price', { priceText: 'Rp10', lowConfidence: true })]} labels={tiersLabels} />);
    const mark = screen.getByText('Read from the image, please check');
    expect(mark.className).toContain('border-dashed');
    expect(mark.className).toContain('text-xs');
  });

  it('no opacity class on any text and no raw colour', () => {
    const { container } = render(<EventTiersSection rows={[row('0', 'A', { group: 'ended', priceText: 'Rp1', lowConfidence: true }), row('1', 'B'), row('2', 'C')]} labels={tiersLabels} collapsedCount={3} />);
    expect(container.innerHTML).not.toMatch(/opacity-|slate-|#[0-9a-f]{3,6}/i);
    // The slash form (`text-foreground/70`) fades text too; a border may use it (`border-ink/60`), a text colour may not.
    expect(container.innerHTML).not.toMatch(/\btext-[a-z-]+\/\d+/);
  });

  it('a long unbroken label wraps instead of widening the card', () => {
    render(<EventTiersSection rows={[row('0', 'X'.repeat(120))]} labels={tiersLabels} />);
    expect(screen.getByText('X'.repeat(120)).className).toContain('[overflow-wrap:anywhere]');
  });
});
