'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../lib/utils';
import type { ChoiceChipsProps } from './choice-chips.types';

// Story 16.8 (Gate 2): one chip look for the Scout editor (2 px ink outline, 44 px tall, wrapping row; chosen = ink fill with
// `text-background` AND a check mark, so the state is never colour alone). Domain-agnostic: no domain types, no URL.
const CHIP_CLASS = [
  'inline-flex min-h-11 items-center gap-1.5 rounded-md border-2 border-ink px-3 py-1.5 text-start text-sm font-semibold leading-tight',
  'transition-colors motion-reduce:transition-none',
].join(' ');
const OFF_CLASS = 'bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground';
const ON_CLASS = 'bg-ink text-background';
const RING_CLASS = 'ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
// No `opacity-*` on text (frontend-ui rule 6): a chip that cannot be changed keeps its colours, the cursor and the native state say so.
const DISABLED_CLASS = 'cursor-not-allowed';

const CheckMark = ({ on }: { on: boolean }) =>
  on ? <Check aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={3} /> : null;

export function ChoiceChips<T extends string = string>(props: ChoiceChipsProps<T>) {
  const { options, legend, disabled = false, readOnly = false, className } = props;
  const groupName = React.useId();
  const wrap = cn('flex flex-wrap gap-2', className);

  if (props.mode === 'single') {
    const { value, onChange } = props;
    return (
      <div role="radiogroup" aria-label={legend} className={wrap}>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label key={option.value} className={cn('relative', (disabled || readOnly) && DISABLED_CLASS)}>
              {/* Native radio: arrow keys move and choose, one tab stop. Visually hidden, the span below is the chip. */}
              <input
                type="radio"
                name={groupName}
                value={option.value}
                checked={checked}
                disabled={disabled}
                aria-disabled={readOnly || undefined}
                onChange={() => {
                  if (!readOnly) onChange(option.value);
                }}
                className="peer sr-only"
              />
              <span
                className={cn(
                  CHIP_CLASS,
                  checked ? ON_CLASS : OFF_CLASS,
                  'cursor-pointer peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
                  (disabled || readOnly) && 'cursor-not-allowed',
                )}
              >
                <CheckMark on={checked} />
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    );
  }

  const { value, onChange } = props;
  const toggle = (optionValue: T) => {
    if (readOnly) return;
    const next = new Set(value);
    if (next.has(optionValue)) next.delete(optionValue);
    else next.add(optionValue);
    // A stored value that is not an option is not ours to drop: it stays, after the options, untouched.
    const known = new Set<string>(options.map((o) => o.value));
    const unknown = value.filter((v) => !known.has(v));
    onChange([...options.map((o) => o.value).filter((v) => next.has(v)), ...unknown]);
  };
  return (
    <div role="group" aria-label={legend} className={wrap}>
      {options.map((option) => {
        const pressed = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            disabled={disabled}
            aria-disabled={readOnly || undefined}
            onClick={() => toggle(option.value)}
            className={cn(CHIP_CLASS, RING_CLASS, pressed ? ON_CLASS : OFF_CLASS, (disabled || readOnly) && DISABLED_CLASS)}
          >
            <CheckMark on={pressed} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export * from './choice-chips.types';
