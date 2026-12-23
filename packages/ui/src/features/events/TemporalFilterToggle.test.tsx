import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { TemporalFilterToggle } from './TemporalFilterToggle';
import type { TemporalFilterValue } from './TemporalFilterToggle.types';

afterEach(() => {
  cleanup();
});

const labels = {
  anytime: 'Anytime',
  next7Days: 'Next 7 days',
  today: 'Today',
  groupLabel: 'Filter events by time',
  caption: 'Time',
};

function setup(value: TemporalFilterValue = null, withCaption = true) {
  const onChange = vi.fn();
  render(<TemporalFilterToggle value={value} onChange={onChange} labels={withCaption ? labels : { ...labels, caption: undefined }} />);
  return { onChange };
}

describe('TemporalFilterToggle', () => {
  it('is one named radiogroup with the three segments in the prototype order: Today, Next 7 days, Anytime', () => {
    setup();
    expect(screen.getByRole('radiogroup', { name: labels.groupLabel })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Today', 'Next 7 days', 'Anytime']);
  });

  it('gives every segment the 44 px touch target', () => {
    setup();
    for (const radio of screen.getAllByRole('radio')) expect(radio).toHaveClass('min-h-11');
  });

  it('marks exactly the committed segment checked (Anytime for null) and gives it the ink fill with a yellow word', () => {
    setup(null);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(screen.getByRole('radio', { name: 'Anytime' }).className).toContain('aria-checked:bg-ink');
    expect(screen.getByRole('radio', { name: 'Anytime' }).className).toContain('aria-checked:text-brand');
    // dark theme: ink is light there, so the chosen segment takes the page colour instead
    expect(screen.getByRole('radio', { name: 'Anytime' }).className).toContain('dark:aria-checked:bg-background');
  });

  it('checks Today and Next 7 days for their values', () => {
    setup('TODAY');
    expect(screen.getByRole('radio', { name: 'Today' })).toHaveAttribute('aria-checked', 'true');
    cleanup();
    setup('NEXT_7_DAYS');
    expect(screen.getByRole('radio', { name: 'Next 7 days' })).toHaveAttribute('aria-checked', 'true');
  });

  it('treats an unlisted value as Anytime', () => {
    const onChange = vi.fn();
    render(<TemporalFilterToggle value={'LEGACY' as unknown as TemporalFilterValue} onChange={onChange} labels={labels} />);
    expect(screen.getByRole('radio', { name: 'Anytime' })).toHaveAttribute('aria-checked', 'true');
  });

  it('reports TODAY, NEXT_7_DAYS and null (never the sentinel) at once', () => {
    const { onChange } = setup('TODAY');
    fireEvent.click(screen.getByRole('radio', { name: 'Next 7 days' }));
    expect(onChange).toHaveBeenLastCalledWith('NEXT_7_DAYS');
    fireEvent.click(screen.getByRole('radio', { name: 'Anytime' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('does not report a change when the chosen segment is pressed again', () => {
    const { onChange } = setup('TODAY');
    fireEvent.click(screen.getByRole('radio', { name: 'Today' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('draws the visible caption only when given, hidden from assistive tech (the group keeps its own name)', () => {
    setup(null, true);
    const caption = screen.getByText('Time');
    expect(caption).toHaveAttribute('aria-hidden', 'true');
    expect(caption.className).toContain('text-[11px]');
    cleanup();
    setup(null, false);
    expect(screen.queryByText('Time')).not.toBeInTheDocument();
  });

  it('keeps the segments free of nested interactive elements', () => {
    setup();
    for (const radio of screen.getAllByRole('radio')) expect(radio.querySelector('button, a, input, [role="button"]')).toBeNull();
  });
});
