import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { TemporalFilterDropdown } from './TemporalFilterDropdown';
import type { TemporalFilterValue } from './TemporalFilterDropdown.types';

afterEach(() => {
  cleanup();
});

const labels = {
  anytime: 'Anytime',
  next7Days: 'Next 7 days',
  today: 'Today',
  groupLabel: 'Filter events by time',
};

function setup(value: TemporalFilterValue = null) {
  const onChange = vi.fn();
  render(<TemporalFilterDropdown value={value} onChange={onChange} labels={labels} />);
  return { onChange, trigger: screen.getByRole('button', { name: labels[value === 'TODAY' ? 'today' : value === 'NEXT_7_DAYS' ? 'next7Days' : 'anytime'] }) };
}

describe('TemporalFilterDropdown', () => {
  it('shows the selected label as the trigger text and accessible name, and hides the chevron from assistive tech', () => {
    const { trigger } = setup('NEXT_7_DAYS');
    expect(trigger).toHaveTextContent('Next 7 days');
    expect(trigger).not.toHaveAttribute('aria-label');
    expect(trigger.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(trigger.querySelector('[role="button"], button, a, input')).toBeNull();
  });

  it('uses the outline variant for Anytime and the filled variant for an active choice', () => {
    cleanup();
    const { trigger: anytime } = setup(null);
    expect(anytime).toHaveClass('border-input');
    cleanup();
    const { trigger: today } = setup('TODAY');
    expect(today).toHaveClass('bg-primary');
    expect(today).toHaveClass('min-h-11');
  });

  it('opens a named radiogroup with the options in order: Anytime, Next 7 days, Today', () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    expect(screen.getByRole('radiogroup', { name: labels.groupLabel })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Anytime', 'Next 7 days', 'Today']);
    for (const radio of screen.getAllByRole('radio')) expect(radio).toHaveClass('min-h-11');
  });

  it('marks the committed option checked and moves focus to it on open', async () => {
    const { trigger } = setup('TODAY');
    fireEvent.click(trigger);
    const today = await screen.findByRole('radio', { name: 'Today' });
    expect(today).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Anytime' })).toHaveAttribute('aria-checked', 'false');
    expect(document.activeElement).toBe(today);
  });

  it('reports NEXT_7_DAYS, TODAY and null (never the sentinel) and closes the popover', () => {
    const { trigger, onChange } = setup('TODAY');
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('radio', { name: 'Next 7 days' }));
    expect(onChange).toHaveBeenLastCalledWith('NEXT_7_DAYS');
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('radio', { name: 'Anytime' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('selects the Today option', () => {
    const { trigger, onChange } = setup(null);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('radio', { name: 'Today' }));
    expect(onChange).toHaveBeenLastCalledWith('TODAY');
  });

  it('re-selecting the already selected option closes without reporting a change', () => {
    const { trigger, onChange } = setup('TODAY');
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('radio', { name: 'Today' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('Enter on an option selects it and closes', () => {
    const { trigger, onChange } = setup(null);
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Next 7 days' }), { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('NEXT_7_DAYS');
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('an arrow key only moves focus: it neither reports a change nor closes', () => {
    const { trigger, onChange } = setup(null);
    fireEvent.click(trigger);
    const group = screen.getByRole('radiogroup');
    const next = screen.getByRole('radio', { name: 'Next 7 days' });
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    // Radix clicks the newly focused item on an arrow key.
    fireEvent.click(next);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    // The next plain click commits again.
    fireEvent.click(next);
    expect(onChange).toHaveBeenCalledWith('NEXT_7_DAYS');
  });

  it('Escape closes without reporting a change', () => {
    const { trigger, onChange } = setup(null);
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Anytime' }), { key: 'Escape' });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('a pointer press clears a remembered arrow key, so the next genuine click commits', () => {
    const { trigger, onChange } = setup();
    fireEvent.click(trigger);
    const group = screen.getByRole('radiogroup');
    // An arrow press Radix does not follow with a click (a modifier arrow) leaves the key remembered.
    fireEvent.keyDown(group, { key: 'ArrowDown', altKey: true });
    const today = screen.getByRole('radio', { name: 'Today' });
    fireEvent.pointerDown(today);
    fireEvent.click(today);
    expect(onChange).toHaveBeenCalledWith('TODAY');
  });

  it('an unlisted value reads and is styled as Anytime', () => {
    cleanup();
    const onChange = vi.fn();
    render(<TemporalFilterDropdown value={'UPCOMING' as unknown as TemporalFilterValue} onChange={onChange} labels={labels} />);
    const trigger = screen.getByRole('button', { name: 'Anytime' });
    expect(trigger).toHaveClass('border-input');
    expect(trigger).not.toHaveClass('bg-primary');
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('radio', { name: 'Anytime' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
