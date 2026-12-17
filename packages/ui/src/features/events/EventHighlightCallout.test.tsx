import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { EventHighlightCallout } from './EventHighlightCallout';

afterEach(cleanup);

describe('EventHighlightCallout (Story 11.25, PB3)', () => {
  it('shows the title line and the ordered list in a region named by regionLabel', () => {
    render(<EventHighlightCallout highlight="Free entry" highlightItems={['Live band', 'Food stalls']} regionLabel="Highlights" />);
    const region = screen.getByRole('region', { name: 'Highlights' });
    expect(region).toHaveTextContent('Free entry');
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['Live band', 'Food stalls']);
    expect(region.querySelector('ol')).not.toBeNull();
  });

  it('shows the list alone when there is no title, promoting no item', () => {
    render(<EventHighlightCallout highlight={null} highlightItems={['Live band']} regionLabel="Highlights" />);
    const region = screen.getByRole('region', { name: 'Highlights' });
    expect(region.querySelector('p')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the title alone without a list', () => {
    render(<EventHighlightCallout highlight="Free entry" highlightItems={[]} regionLabel="Highlights" />);
    expect(screen.getByText('Free entry')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('renders nothing without a title and without items (blank strings count as empty)', () => {
    const { container } = render(<EventHighlightCallout highlight="  " highlightItems={[' ', '']} regionLabel="Highlights" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('uses tokens only and names no kind of highlight; the icon is decorative', () => {
    const { container } = render(<EventHighlightCallout highlight="Free entry" highlightItems={['a']} regionLabel="Highlights" />);
    const region = screen.getByRole('region');
    expect(region).toHaveClass('bg-muted', 'text-foreground');
    expect(region.innerHTML).not.toMatch(/text-gray|emerald-600|text-white/);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(region).not.toHaveTextContent(/prize|hadiah/i);
  });
});
