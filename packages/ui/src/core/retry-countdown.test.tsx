/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RetryCountdown } from './retry-countdown';

const labels = {
  countdownLabel: 'Try again in',
  unknownWait: 'Please try again in a while.',
  ready: 'You can try again now.',
  oneMinuteLeft: 'One minute left.',
  tryAgain: 'Try again',
};
const formatTime = (s: number) => `${Math.floor(s / 60)} min ${s % 60} s`;

function renderIt(seconds: number | null, onTryAgain = vi.fn()) {
  render(<RetryCountdown seconds={seconds} formatTime={formatTime} labels={labels} onTryAgain={onTryAgain} actions={<a href="/">Back</a>} />);
  return onTryAgain;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('RetryCountdown (Story 12.10 part B, U5)', () => {
  it('shows the label and the time in a role=timer, and no Try again button while counting', () => {
    renderIt(754);
    expect(screen.getByRole('timer')).toHaveTextContent('12 min 34 s');
    expect(screen.getByRole('timer')).toHaveAccessibleName('Try again in');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back' })).toBeInTheDocument();
  });

  it('is calm: no alert role, no assertive region, and the polite status is empty at load', () => {
    const { container } = render(<RetryCountdown seconds={754} formatTime={formatTime} labels={labels} onTryAgain={() => undefined} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.querySelector('[aria-live="assertive"]')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('announces once at one minute left (long wait only) and at zero, and inserts Try again at zero without reloading by itself', async () => {
    const onTryAgain = renderIt(65);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('One minute left.');
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('You can try again now.');
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getAllByText('You can try again now.').length).toBeGreaterThan(0);
    expect(onTryAgain).not.toHaveBeenCalled();
    const button = screen.getByRole('button', { name: 'Try again' });
    vi.useRealTimers();
    await userEvent.click(button);
    expect(onTryAgain).toHaveBeenCalledTimes(1);
  });

  it('a short wait never says one minute left', () => {
    renderIt(30);
    expect(screen.getByRole('status')).toHaveTextContent('');
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('an unknown wait shows the text, no timer, and Try again from the start', () => {
    renderIt(null);
    expect(screen.getByText('Please try again in a while.')).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('RetryCountdown with a non-finite wait (review round 2)', () => {
  it.each([NaN, Infinity])('%s shows the unknown wait and "Try again" at once, no timer and no NaN', (value) => {
    renderIt(value);
    expect(screen.getByText('Please try again in a while.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });
});
