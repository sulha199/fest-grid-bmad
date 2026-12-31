/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScoutBellButton } from './ScoutBellButton';
import { scoutBellProps } from './test-labels';

afterEach(cleanup);

describe('ScoutBellButton (Story 16.11, B2)', () => {
  it('has one fixed name with the number and PRO, the same in both states, and aria-pressed = requested', () => {
    const { rerender } = render(<ScoutBellButton {...scoutBellProps()} />);
    const off = screen.getByRole('button', { name: 'Notifications for filter 2, PRO' });
    expect(off).toHaveAttribute('aria-pressed', 'false');
    rerender(<ScoutBellButton {...scoutBellProps({ requested: true })} />);
    const on = screen.getByRole('button', { name: 'Notifications for filter 2, PRO' });
    expect(on).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the PRO mark visually but hides it from assistive tech (the name already says it)', () => {
    render(<ScoutBellButton {...scoutBellProps()} />);
    const mark = screen.getByText('PRO');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByText(/PRO/)).toHaveLength(1);
  });

  it('on and off differ in shape and fill, not only colour; only the on bell rings, and only motion-safe', () => {
    const { rerender, container } = render(<ScoutBellButton {...scoutBellProps()} />);
    const icon = () => container.querySelector('svg') as SVGElement;
    expect(icon().getAttribute('class')).not.toContain('fill-current');
    expect(icon().getAttribute('class')).not.toContain('animate-bell-ring');
    rerender(<ScoutBellButton {...scoutBellProps({ requested: true })} />);
    expect(icon().getAttribute('class')).toContain('fill-current');
    expect(icon().getAttribute('class')).toContain('motion-safe:animate-bell-ring');
    expect(icon().getAttribute('class')).not.toMatch(/(^|\s)animate-bell-ring/);
    expect(screen.getByRole('button').className).toContain('bg-ink');
    expect(screen.getByRole('button').className).toContain('forced-colors:border-4');
  });

  it('is at least 44 by 44 px, hidden from capture, and carries the bell id as data only', () => {
    render(<ScoutBellButton {...scoutBellProps({ bellId: 'abc' })} />);
    const button = screen.getByRole('button');
    expect(button.className).toContain('min-h-11');
    expect(button.className).toContain('min-w-11');
    expect(button.className).toContain('ph-no-capture');
    expect(button).toHaveAttribute('data-scout-bell-id', 'abc');
  });

  it('points at the waiting line only while on', () => {
    const { rerender } = render(
      <>
        <ScoutBellButton {...scoutBellProps()} waitingId="w" />
        <p id="w">Notifications are waiting for the feature</p>
      </>,
    );
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-describedby');
    rerender(
      <>
        <ScoutBellButton {...scoutBellProps({ requested: true })} waitingId="w" />
        <p id="w">Notifications are waiting for the feature</p>
      </>,
    );
    expect(screen.getByRole('button')).toHaveAccessibleDescription('Notifications are waiting for the feature');
  });

  it('calls onPress with the click event and never flips by itself', async () => {
    let target: EventTarget | null = null;
    const onPress = vi.fn((event: React.MouseEvent<HTMLButtonElement>) => {
      target = event.currentTarget;
    });
    render(<ScoutBellButton {...scoutBellProps({ onPress })} />);
    await userEvent.click(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(target).toBe(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  });
});
