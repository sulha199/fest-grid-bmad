"use client";

import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '../../core/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../../core/ui/popover';
import { RadioGroup, RadioGroupItem } from '../../core/ui/radio-group';
import { cn } from '../../lib/utils';
import { TemporalFilterDropdownProps, TemporalFilterValue } from './TemporalFilterDropdown.types';

// Radix's RadioGroup.Item needs a non-empty string `value`: the component's `null`-means-Anytime
// contract is mapped to this sentinel at the Radix boundary only.
const ANYTIME = 'ANYTIME';

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

const OPTION_CLASS =
  'flex w-full min-h-11 items-center rounded-sm px-3 py-2 text-left text-sm font-medium outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring aria-checked:bg-accent aria-checked:text-accent-foreground';

/**
 * Time dropdown "Anytime | Next 7 days | Today" (Story 11.22, replaces the three-way segmented
 * toggle). The trigger is the same facet trigger `FilterHub` uses (a `Button` in a `Popover`), its
 * visible text is the selected label (also its accessible name), and the content is a core
 * `RadioGroup` (one state signal: `aria-checked`). Arrow keys only move focus: the choice is
 * committed by click, Space or Enter, which closes the popover (Radix returns focus to the trigger)
 * -- including re-selecting the option that is already selected. No nested interactive element.
 */
export function TemporalFilterDropdown({ value, onChange, labels, className }: TemporalFilterDropdownProps) {
  const [open, setOpen] = React.useState(false);
  const lastKeyRef = React.useRef<string | null>(null);
  const radixValue = value ?? ANYTIME;

  const options: { value: string; label: string }[] = [
    { value: ANYTIME, label: labels.anytime },
    { value: 'NEXT_7_DAYS', label: labels.next7Days },
    { value: 'TODAY', label: labels.today },
  ];
  const known = options.some((o) => o.value === radixValue);
  // An unlisted value (a legacy string through an untyped caller) reads, and is styled, as Anytime.
  const effectiveValue = known ? radixValue : ANYTIME;
  const selectedLabel = options.find((o) => o.value === effectiveValue)?.label ?? labels.anytime;

  const commit = (next: string) => {
    if (next !== effectiveValue) onChange((next === ANYTIME ? null : next) as TemporalFilterValue);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant={effectiveValue === ANYTIME ? 'outline' : 'default'}
          className={cn('h-auto min-h-11 w-full justify-between gap-1.5 sm:w-auto', className)}
        >
          <span>{selectedLabel}</span>
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto min-w-[12rem] p-1"
        onOpenAutoFocus={(event) => {
          // Move focus to the selected option (the roving-tabindex stop), not the first one.
          event.preventDefault();
          const content = event.currentTarget as HTMLElement | null;
          content?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
        }}
      >
        <RadioGroup
          value={effectiveValue}
          aria-label={labels.groupLabel}
          onKeyDownCapture={(event) => {
            lastKeyRef.current = event.key;
          }}
          // An arrow press Radix does not turn into a click (a modifier arrow) must not swallow the
          // next genuine click: a pointer press always clears the remembered key. (Not cleared on
          // keyup: Radix's focus-click can land after it.)
          onPointerDownCapture={() => {
            lastKeyRef.current = null;
          }}
        >
          {options.map((option) => (
            <RadioGroupItem
              key={option.value}
              value={option.value}
              className={cn(OPTION_CLASS)}
              onClick={() => {
                // Radix clicks the newly focused item on an arrow key: that only moves focus here.
                if (lastKeyRef.current && ARROW_KEYS.has(lastKeyRef.current)) {
                  lastKeyRef.current = null;
                  return;
                }
                commit(option.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commit(option.value);
                }
              }}
            >
              {option.label}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </PopoverContent>
    </Popover>
  );
}
