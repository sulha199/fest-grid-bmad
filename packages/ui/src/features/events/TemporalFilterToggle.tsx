"use client";

import * as React from 'react';
import { RadioGroup, RadioGroupItem } from '../../core/ui/radio-group';
import { cn } from '../../lib/utils';
import { TemporalFilterToggleProps, TemporalFilterValue } from './TemporalFilterToggle.types';

// Radix's RadioGroup.Item needs a non-empty string `value`: the component's `null`-means-Anytime
// contract is mapped to this sentinel at the Radix boundary only.
const ANYTIME = 'ANYTIME';

/**
 * The time filter as a three-way segmented toggle "Today | Next 7 days | Anytime" (owner prototype v3 "Advanced Filter",
 * 2026-12-22; it replaces the popover dropdown of Story 11.22 and the original three-way toggle before it). One `RadioGroup`: the
 * chosen segment is ink with a yellow word (`aria-checked`, the one state signal), arrow keys move the choice like any radio group,
 * and a choice is committed at once (there is no popover to close). A small mono caption names the group visually; the group's
 * accessible name stays `labels.groupLabel`.
 */
export function TemporalFilterToggle({ value, onChange, labels, className }: TemporalFilterToggleProps) {
  const radixValue = value ?? ANYTIME;

  // Prototype order: the narrowest range first.
  const options: { value: string; label: string }[] = [
    { value: 'TODAY', label: labels.today },
    { value: 'NEXT_7_DAYS', label: labels.next7Days },
    { value: ANYTIME, label: labels.anytime },
  ];
  const known = options.some((o) => o.value === radixValue);
  // An unlisted value (a legacy string through an untyped caller) reads, and is styled, as Anytime.
  const effectiveValue = known ? radixValue : ANYTIME;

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
        onValueChange={(next) => {
          if (next !== effectiveValue) onChange((next === ANYTIME ? null : next) as TemporalFilterValue);
        }}
        className="grid grid-cols-3 overflow-hidden rounded-md border-2 border-ink bg-background shadow-sm"
      >
        {options.map((option, index) => (
          <RadioGroupItem
            key={option.value}
            value={option.value}
            // `min-h-11`: the 44 px touch target (the prototype's segment is about 34 px tall).
            className={cn(
              'min-h-11 px-2 py-1.5 text-xs font-bold text-foreground outline-none transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[state=unchecked]:hover:bg-brand/40',
              'aria-checked:bg-ink aria-checked:text-brand dark:aria-checked:bg-background',
              index < options.length - 1 && 'border-e-2 border-ink'
            )}
          >
            {option.label}
          </RadioGroupItem>
        ))}
      </RadioGroup>
    </div>
  );
}
