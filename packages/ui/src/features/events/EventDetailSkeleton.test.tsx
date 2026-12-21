import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { EventDetailSkeleton } from './EventDetailSkeleton';
import { EventDetailView } from './EventDetailView';

describe('EventDetailSkeleton', () => {
  afterEach(cleanup);

  it('is a busy, labelled placeholder', () => {
    render(<EventDetailSkeleton label="Loading event details..." />);
    const el = screen.getByLabelText('Loading event details...');
    expect(el).toHaveAttribute('aria-busy', 'true');
    expect(el).toHaveClass('animate-pulse');
  });

  it("is exactly what EventDetailView renders in its own loading state (one shape, no drift)", () => {
    const labels = { loadingText: 'Loading event details...' } as never;
    const { container: standalone } = render(<EventDetailSkeleton label="Loading event details..." />);
    const { container: inView } = render(
      <EventDetailView loading labels={labels} eventName="" location="" schedules={[]} />,
    );
    expect(inView.innerHTML).toBe(standalone.innerHTML);
  });

  it('is one column in the order of the real page (Story 11.25, PB1): no media/details grid, no image box', () => {
    const { container } = render(<EventDetailSkeleton label="Loading event details..." />);
    expect(container.innerHTML).not.toContain('lg:grid-cols-5');
    expect(container.innerHTML).not.toContain('lg:col-span');
    expect(container.innerHTML).not.toContain('aspect-video');
    // badge row + title, organizer row, About, information tiles, schedule, sources
    expect((container.firstChild as HTMLElement).children).toHaveLength(6);
  });

  it('draws the badge row (28 px tiles and the place chip) above the title, as the real title block does', () => {
    const { container } = render(<EventDetailSkeleton label="Loading event details..." />);
    const titleBlock = (container.firstChild as HTMLElement).firstElementChild as HTMLElement;
    const row = titleBlock.firstElementChild as HTMLElement;
    expect(row.children).toHaveLength(3);
    for (const chip of Array.from(row.children)) expect(chip.className).toContain('h-7');
    expect((titleBlock.lastElementChild as HTMLElement).className).toContain('h-8');
  });

  it('stage 5: the blocks carry the real cards\' outline and radius (softened ink, no hard shadow), and no block uses the old gray palette', () => {
    const { container } = render(<EventDetailSkeleton label="Loading event details..." />);
    expect(container.innerHTML).not.toContain('bg-gray-');
    expect(container.innerHTML).not.toContain('rounded-xl');
    const blocks = Array.from(container.querySelectorAll('.border-2')) as HTMLElement[];
    expect(blocks.length).toBeGreaterThanOrEqual(8);
    for (const block of blocks.filter((el) => el.className.includes('border-ink/25') && el.className.includes('bg-muted'))) {
      expect(block.className).not.toContain('shadow');
      expect(block.className).toMatch(/rounded-(md|lg)/);
    }
    // The schedule block has its rail, and the sources block its top rule.
    expect(container.querySelector('.bg-ink\\/25')).not.toBeNull();
    expect(container.querySelector('.border-t-2.border-ink\\/25')).not.toBeNull();
  });

  it('is a status region with no spinner', () => {
    const { container } = render(<EventDetailSkeleton label="Loading event details..." />);
    expect(screen.getByRole('status', { name: 'Loading event details...' })).toBeInTheDocument();
    expect(container.querySelector('.animate-spin')).toBeNull();
  });
});
