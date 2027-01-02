import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { TemporalFilterToggle } from './TemporalFilterToggle';
import { ScopedLocaleProvider } from '../../hooks/useScopedLocale';
import type { TemporalFilterValue } from './TemporalFilterToggle.types';

afterEach(() => {
  cleanup();
});

const labels = {
  anytime: 'Any',
  today: 'Today',
  tomorrow: 'Tomorrow',
  weekend: 'Weekend',
  date: 'Date',
  dateInputLabel: 'Pick a date',
  pastDateNotice: 'That date has passed, so all dates are shown.',
  groupLabel: 'Filter events by time',
  caption: 'Time',
};
const TODAY = '2027-01-02';

function setup(value: TemporalFilterValue = null, withCaption = true) {
  const onChange = vi.fn();
  const view = render(
    <TemporalFilterToggle value={value} onChange={onChange} todayISO={TODAY} labels={withCaption ? labels : { ...labels, caption: undefined }} />
  );
  return { onChange, ...view };
}

describe('TemporalFilterToggle (Story 18.2)', () => {
  it('is one named radiogroup with the five choices: Any, Today, Tomorrow, Weekend, Date (no Next 7 days)', () => {
    setup();
    expect(screen.getByRole('radiogroup', { name: labels.groupLabel })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Any', 'Today', 'Tomorrow', 'Weekend', 'Date']);
    expect(screen.queryByText(/7/)).toBeNull();
  });

  it('gives every chip the 44 px touch target and no category colour', () => {
    setup();
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toHaveClass('min-h-11');
      expect(radio.className).not.toMatch(/category/);
    }
  });

  it('keeps the chips inside their own scrolling box and not wider than the page (320 px)', () => {
    setup();
    const group = screen.getByRole('radiogroup');
    expect(group).toHaveClass('overflow-x-auto');
    expect(group).toHaveClass('max-w-full');
    for (const radio of screen.getAllByRole('radio')) expect(radio).toHaveClass('shrink-0');
  });

  it('marks exactly the committed chip checked (Any for null) and gives it the ink fill with a yellow word', () => {
    setup(null);
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    const any = screen.getByRole('radio', { name: 'Any' });
    expect(any.className).toContain('aria-checked:bg-ink');
    expect(any.className).toContain('aria-checked:text-brand');
    expect(any.className).toContain('dark:aria-checked:bg-background');
  });

  it.each(['TODAY', 'TOMORROW', 'WEEKEND'] as const)('checks the chip of %s', (value) => {
    setup(value);
    const label = { TODAY: 'Today', TOMORROW: 'Tomorrow', WEEKEND: 'Weekend' }[value];
    expect(screen.getByRole('radio', { name: label })).toHaveAttribute('aria-checked', 'true');
  });

  it('treats an unlisted value as Any', () => {
    setup('NEXT_7_DAYS' as unknown as TemporalFilterValue);
    expect(screen.getByRole('radio', { name: 'Any' })).toHaveAttribute('aria-checked', 'true');
  });

  it('reports the keyword values and null (never the sentinels) at once', () => {
    const { onChange } = setup('TODAY');
    fireEvent.click(screen.getByRole('radio', { name: 'Tomorrow' }));
    expect(onChange).toHaveBeenLastCalledWith('TOMORROW');
    fireEvent.click(screen.getByRole('radio', { name: 'Weekend' }));
    expect(onChange).toHaveBeenLastCalledWith('WEEKEND');
    fireEvent.click(screen.getByRole('radio', { name: 'Any' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('does not report a change when the chosen chip is pressed again', () => {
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

  it('keeps the chips free of nested interactive elements', () => {
    setup();
    for (const radio of screen.getAllByRole('radio')) expect(radio.querySelector('button, a, input, [role="button"]')).toBeNull();
  });

  it('scrolls the focused chip into view', () => {
    setup();
    const scrollIntoView = vi.fn();
    const chip = screen.getByRole('radio', { name: 'Weekend' });
    chip.scrollIntoView = scrollIntoView;
    fireEvent.focus(chip);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    // A browser without scrollIntoView does not throw.
    const other = screen.getByRole('radio', { name: 'Today' });
    (other as unknown as { scrollIntoView?: unknown }).scrollIntoView = undefined;
    expect(() => fireEvent.focus(other)).not.toThrow();
  });
});

describe('TemporalFilterToggle date choice (Story 18.2, AC 13)', () => {
  it('shows no date input until Date is chosen, and then reveals it after the group without taking focus', () => {
    const { onChange } = setup(null);
    expect(screen.queryByLabelText('Pick a date')).toBeNull();
    const dateChip = screen.getByRole('radio', { name: 'Date' });
    dateChip.focus();
    fireEvent.click(dateChip);
    const input = screen.getByLabelText('Pick a date') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveAttribute('min', TODAY);
    expect(input.closest('div')).not.toBeNull();
    expect(input).not.toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Date' })).toHaveAttribute('aria-checked', 'true');
    // The input comes right after the group in tab order.
    expect(screen.getByRole('radiogroup').compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Nothing is committed until a day is picked.
    expect(onChange).not.toHaveBeenCalled();
    // A visible label names the input.
    expect(screen.getByText('Pick a date').tagName).toBe('LABEL');
  });

  it('reports a picked day, today or later', () => {
    const { onChange } = setup(null);
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    const input = screen.getByLabelText('Pick a date');
    fireEvent.change(input, { target: { value: '2027-03-05' } });
    expect(onChange).toHaveBeenLastCalledWith('2027-03-05');
    // The parent commits the value: the input then stays and can pick again.
    cleanup();
    const second = setup('2027-03-05');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: TODAY } });
    expect(second.onChange).toHaveBeenLastCalledWith(TODAY);
  });

  it('ignores a cleared field', () => {
    const { onChange } = setup('2027-03-05');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '' } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not report the day that is already chosen', () => {
    const { onChange } = setup('2027-03-05');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2027-03-06' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Pick a date')).toHaveValue('2027-03-05');
  });

  it('a day earlier than today falls back to Any with a polite message (iOS ignores min)', () => {
    const { onChange } = setup('2027-03-05');
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-12-31' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent(labels.pastDateNotice);
  });

  it('a past day picked while no day is chosen says so and commits nothing', () => {
    const { onChange } = setup(null);
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2020-01-01' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(labels.pastDateNotice);
    expect(screen.queryByLabelText('Pick a date')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Any' })).toHaveAttribute('aria-checked', 'true');
  });

  it('the Date chip shows the chosen day as localized text and its name includes the day', () => {
    render(
      <ScopedLocaleProvider locale="id-ID">
        <TemporalFilterToggle value="2027-03-05" onChange={vi.fn()} todayISO={TODAY} labels={labels} />
      </ScopedLocaleProvider>
    );
    const chip = screen.getByRole('radio', { name: /Date: / });
    expect(chip).toHaveAttribute('aria-checked', 'true');
    expect(chip.textContent).toMatch(/5/);
    expect(chip.textContent).toMatch(/Mar/);
    expect(chip).toHaveAccessibleName(`Date: ${chip.textContent}`);
    expect(screen.getByLabelText('Pick a date')).toHaveValue('2027-03-05');
  });

  it('falls back to the plain day text when Intl cannot format the locale', () => {
    render(
      <ScopedLocaleProvider locale="not a locale!!">
        <TemporalFilterToggle value="2027-03-05" onChange={vi.fn()} todayISO={TODAY} labels={labels} />
      </ScopedLocaleProvider>
    );
    expect(screen.getByRole('radio', { name: 'Date: 2027-03-05' })).toHaveTextContent('2027-03-05');
  });

  it('leaves the Date state when another chip is chosen, and when a value comes from outside', () => {
    const { onChange, rerender } = setup(null);
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    expect(screen.getByLabelText('Pick a date')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Today' }));
    expect(onChange).toHaveBeenLastCalledWith('TODAY');
    expect(screen.queryByLabelText('Pick a date')).toBeNull();
    // Pending Date, then the parent commits Tomorrow (the URL changed): the chip follows the value.
    rerender(<TemporalFilterToggle value={null} onChange={onChange} todayISO={TODAY} labels={labels} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    rerender(<TemporalFilterToggle value="TOMORROW" onChange={onChange} todayISO={TODAY} labels={labels} />);
    expect(screen.getByRole('radio', { name: 'Tomorrow' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByLabelText('Pick a date')).toBeNull();
  });

  it('pressing Date again while a day is chosen keeps that day', () => {
    const { onChange } = setup('2027-03-05');
    fireEvent.click(screen.getByRole('radio', { name: /Date: / }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Pick a date')).toHaveValue('2027-03-05');
  });

  it('uses the scoped timezone for today when no todayISO is given', () => {
    render(
      <ScopedLocaleProvider locale="en-US" timezone="UTC">
        <TemporalFilterToggle value={null} onChange={vi.fn()} labels={labels} />
      </ScopedLocaleProvider>
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    expect(screen.getByLabelText('Pick a date')).toHaveAttribute('min', new Date().toISOString().slice(0, 10));
  });
});
