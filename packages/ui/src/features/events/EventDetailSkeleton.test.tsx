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
    // chip row + title + tiles, organizer row, About, information tiles, schedule, sources
    expect((container.firstChild as HTMLElement).children).toHaveLength(6);
  });

  it('is a status region with no spinner', () => {
    const { container } = render(<EventDetailSkeleton label="Loading event details..." />);
    expect(screen.getByRole('status', { name: 'Loading event details...' })).toBeInTheDocument();
    expect(container.querySelector('.animate-spin')).toBeNull();
  });
});
