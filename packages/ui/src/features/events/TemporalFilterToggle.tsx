"use client";

import * as React from 'react';
import { isCalendarDate, resolveTodayISO } from '@festgrid/domain/events';
import { RadioGroup, RadioGroupItem } from '../../core/ui/radio-group';
import { cn } from '../../lib/utils';
import { useScopedLocale, useScopedTimezone } from '../../hooks/useScopedLocale';
import { TemporalFilterToggleProps, TemporalFilterValue } from './TemporalFilterToggle.types';

// Radix's RadioGroup.Item needs a non-empty string `value`: the component's `null`-means-Any contract is mapped to this
// sentinel at the Radix boundary only. `DATE` stands for "one chosen day" (the value itself is the yyyy-mm-dd string).
const ANYTIME = 'ANYTIME';
const DATE = 'DATE';

/** `5 Jan` in the viewer's locale for a `yyyy-mm-dd` day (UTC parts, never a local `Date`); the raw text when `Intl` cannot. */
function formatChosenDay(day: string, locale: string): string {
  const [year, month, date] = day.split('-').map(Number);
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, date)));
  } catch {
    return day;
  }
}

/**
 * The time choices of an event list: Any, Today, Tomorrow, Weekend and Date (Story 18.2, AD-78; owner prototype v3 "Advanced Filter"
 * set the look, 2026-12-22). One `RadioGroup`: the chosen chip is ink with a yellow word (`aria-checked`, the one state signal), arrow
 * keys move the choice like any radio group, and a choice is committed at once. The chips scroll inside their own box on a narrow
 * screen (the page never scrolls sideways) and the focused chip scrolls into view. Choosing Date reveals a native
 * `<input type="date">` right after the group (no focus theft); it holds one day, today or later. A small mono caption names the group
 * visually; the group's accessible name stays `labels.groupLabel`.
 */
export function TemporalFilterToggle({ value, onChange, labels, todayISO, className }: TemporalFilterToggleProps) {
  const locale = useScopedLocale();
  const timezone = useScopedTimezone();
  const today = todayISO ?? resolveTodayISO(new Date(), timezone);
  const inputId = React.useId();
  // Date was pressed and no day is chosen yet: the chip reads as chosen and the input is open, but nothing is committed.
  const [datePending, setDatePending] = React.useState(false);
  const [notice, setNotice] = React.useState('');

  // A committed value from outside (a chip, the URL, a reset) ends the pending Date state.
  React.useEffect(() => {
    if (value !== null) setDatePending(false);
  }, [value]);

  const chosenDay = value !== null && isCalendarDate(value) ? value : null;
  const datePicked = chosenDay !== null || datePending;
  let radixValue: string = value ?? ANYTIME;
  if (chosenDay !== null || datePending) radixValue = DATE;
  const known = ['TODAY', 'TOMORROW', 'WEEKEND', DATE, ANYTIME].includes(radixValue);
  // An unlisted value (a legacy string through an untyped caller) reads, and is styled, as Any.
  const effectiveValue = known ? radixValue : ANYTIME;
  const chosenDayText = chosenDay ? formatChosenDay(chosenDay, locale) : null;

  const options: { value: string; label: string; ariaLabel?: string }[] = [
    { value: ANYTIME, label: labels.anytime },
    { value: 'TODAY', label: labels.today },
    { value: 'TOMORROW', label: labels.tomorrow },
    { value: 'WEEKEND', label: labels.weekend },
    // The chosen day is text, not colour alone, and the name carries it.
    { value: DATE, label: chosenDayText ?? labels.date, ariaLabel: chosenDayText ? `${labels.date}: ${chosenDayText}` : undefined },
  ];

  const handleValueChange = (next: string) => {
    setNotice('');
    if (next === DATE) {
      // Reveal the input; the list changes when a day is picked.
      if (!datePicked) setDatePending(true);
      return;
    }
    setDatePending(false);
    const committed = (next === ANYTIME ? null : next) as TemporalFilterValue;
    if (committed !== value) onChange(committed);
  };

  const handleDateInput = (picked: string) => {
    if (!isCalendarDate(picked)) return; // a cleared or half-typed field commits nothing
    if (picked < today) {
      // iOS ignores `min`: an earlier day falls back to Any and says so politely.
      setDatePending(false);
      setNotice(labels.pastDateNotice);
      if (value !== null) onChange(null);
      return;
    }
    setNotice('');
    setDatePending(false);
    if (picked !== value) onChange(picked as TemporalFilterValue);
  };

  return (
    <div className={cn('min-w-0 flex-1', className)}>
      {labels.caption && (
        <span aria-hidden="true" className="mb-1 block font-mono text-[11px] font-bold uppercase text-muted-foreground">
          {labels.caption}
        </span>
      )}
      <RadioGroup
        value={effectiveValue}
        aria-label={labels.groupLabel}
        onValueChange={handleValueChange}
        // The chips scroll inside this box (320 px and 200% text zoom): the page never scrolls sideways.
        className="flex max-w-full overflow-x-auto overflow-y-hidden rounded-md border-2 border-ink bg-background shadow-sm"
      >
        {options.map((option, index) => (
          <RadioGroupItem
            key={option.value}
            value={option.value}
            aria-label={option.ariaLabel}
            // Keep the focused chip visible inside the scrolling box; the focus ring is inset so the box never clips it.
            onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })}
            // `min-h-11`: the 44 px touch target (the prototype's segment is about 34 px tall).
            className={cn(
              'min-h-11 shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-bold text-foreground outline-none transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[state=unchecked]:hover:bg-brand/40',
              'aria-checked:bg-ink aria-checked:text-brand dark:aria-checked:bg-background',
              index < options.length - 1 && 'border-e-2 border-ink'
            )}
          >
            {option.label}
          </RadioGroupItem>
        ))}
      </RadioGroup>
      {datePicked && (
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
          <label htmlFor={inputId} className="text-xs font-bold text-foreground">
            {labels.dateInputLabel}
          </label>
          <input
            id={inputId}
            type="date"
            min={today}
            value={chosenDay ?? ''}
            onChange={(event) => handleDateInput(event.target.value)}
            className="min-h-11 min-w-0 rounded-md border-2 border-field-border bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {notice}
      </p>
    </div>
  );
}
