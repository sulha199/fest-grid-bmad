/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { DiscoveryEmptyState, DiscoveryResetProvider } from './DiscoveryEmptyState';

const props = { title: 'No events found', message: 'Try another keyword.', resetLabel: 'Reset filters' };

describe('DiscoveryEmptyState', () => {
  afterEach(() => cleanup());

  it('shows the tile, the heading and the hint, with no button when the panel offers no reset', () => {
    render(<DiscoveryEmptyState {...props} />);
    expect(screen.getByRole('heading', { level: 2, name: 'No events found' })).toBeInTheDocument();
    expect(screen.getByText('Try another keyword.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByTestId('discovery-empty-state').className).toContain('border-ink');
  });

  it('shows the reset button while the panel offers a reset and runs it on click', () => {
    const reset = vi.fn();
    render(
      <DiscoveryResetProvider value={reset}>
        <DiscoveryEmptyState {...props} />
      </DiscoveryResetProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('shows no button without a label even when a reset is offered', () => {
    render(
      <DiscoveryResetProvider value={() => {}}>
        <DiscoveryEmptyState title="t" message="m" />
      </DiscoveryResetProvider>,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
