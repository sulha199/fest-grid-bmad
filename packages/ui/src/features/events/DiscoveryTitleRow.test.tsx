import '@testing-library/jest-dom/vitest';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DiscoveryTitleRow } from './DiscoveryTitleRow';

describe('DiscoveryTitleRow', () => {
  afterEach(cleanup);

  it('keeps the heading name to the title and puts the count pill and summary beside it', () => {
    render(<DiscoveryTitleRow title="Discover Events" count={6} countLabel="6 events" summary="All events" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Discover Events' })).toBeInTheDocument();
    const pill = screen.getByTestId('discovery-event-count');
    expect(pill).toHaveTextContent('6');
    expect(pill).toHaveTextContent('6 events');
    expect(pill.className).toContain('-rotate-3');
    expect(screen.getByTestId('discovery-filter-summary')).toHaveTextContent('All events');
  });

  it('shows no pill while the count is not known, and shows a count of zero', () => {
    const { rerender } = render(<DiscoveryTitleRow title="Discover" summary="All events" />);
    expect(screen.queryByTestId('discovery-event-count')).not.toBeInTheDocument();
    rerender(<DiscoveryTitleRow title="Discover" count={0} countLabel="0 events" summary="2 active filters" />);
    expect(screen.getByTestId('discovery-event-count')).toHaveTextContent('0');
  });

  it('omits the summary when none is given', () => {
    render(<DiscoveryTitleRow title="Discover" count={3} />);
    expect(screen.queryByTestId('discovery-filter-summary')).not.toBeInTheDocument();
  });

  it('places the actions slot at the right end, after the summary', () => {
    render(<DiscoveryTitleRow title="Discover" summary="All events" actions={<button type="button">List options</button>} />);
    const actions = screen.getByTestId('discovery-title-actions');
    expect(actions).toContainElement(screen.getByRole('button', { name: 'List options' }));
    const summary = screen.getByTestId('discovery-filter-summary');
    expect(summary.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Discover' })).toBeInTheDocument();
  });

  it('shows the actions even with no summary, and nothing when none is given', () => {
    const { rerender } = render(<DiscoveryTitleRow title="Discover" actions={<button type="button">List options</button>} />);
    expect(screen.getByTestId('discovery-title-actions')).toBeInTheDocument();
    rerender(<DiscoveryTitleRow title="Discover" />);
    expect(screen.queryByTestId('discovery-title-actions')).not.toBeInTheDocument();
  });
});
