import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DestinationCaution } from './DestinationCaution';

afterEach(cleanup);

describe('DestinationCaution', () => {
  it('shows the text it is given, with a decorative icon', () => {
    const { container } = render(<DestinationCaution kind="SHORTENER" label="Opens another page via tickets.example.test" />);
    expect(screen.getByText('Opens another page via tickets.example.test')).toBeInTheDocument();
    const icon = container.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('marks its kind for tests and styling hooks without changing the text', () => {
    const { container, rerender } = render(<DestinationCaution kind="SHORTENER" label="x" />);
    expect(container.firstElementChild).toHaveAttribute('data-destination-kind', 'SHORTENER');
    rerender(<DestinationCaution kind="LINK_HUB" label="x" />);
    expect(container.firstElementChild).toHaveAttribute('data-destination-kind', 'LINK_HUB');
  });

  it('is not a control: no button, no link, not focusable', () => {
    const { container } = render(<DestinationCaution kind="LINK_HUB" label="Opens another page via hub.example.test" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('[tabindex]')).toBeNull();
  });

  it('does not stop or handle the click of its parent control', async () => {
    const onClick = vi.fn();
    render(
      <button type="button" onClick={onClick}>
        <DestinationCaution kind="SHORTENER" label="Opens another page via tickets.example.test" />
      </button>
    );
    await userEvent.click(screen.getByText('Opens another page via tickets.example.test'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('wraps a long host instead of truncating it', () => {
    const label = 'Opens another page via a-very-long-subdomain.of-some-hub.example.test';
    render(<DestinationCaution kind="LINK_HUB" label={label} />);
    const text = screen.getByText(label);
    expect(text.className).toContain('break-words');
    expect(text.className).not.toContain('truncate');
  });

  it('merges a caller class name', () => {
    const { container } = render(<DestinationCaution kind="SHORTENER" label="x" className="mt-1" />);
    expect(container.firstElementChild?.className).toContain('mt-1');
  });
});
