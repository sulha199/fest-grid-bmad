"use client"

import { type KeyboardEvent } from 'react';
import { SolidIcon, MAGNIFYING_GLASS_ICON, XMARK_ICON } from './SolidIcon';

export interface SearchBarProps {
  query: string;
  onChange: (query: string) => void;
  onSubmit: (query: string) => void;
  onEnter?: (query: string) => void;
  placeholder: string;
  clearLabel: string;
  className?: string;
}

import { useState, useEffect, useRef } from 'react';
import { useDebounce } from '../../hooks/useDebounce';

export function SearchBar({
  query,
  onChange,
  onSubmit,
  onEnter,
  placeholder,
  clearLabel,
  className = '',
}: SearchBarProps) {
  const [inputValue, setInputValue] = useState(query);
  const debouncedValue = useDebounce(inputValue, 400);
  const mounted = useRef(false);

  useEffect(() => {
    setInputValue(query);
  }, [query]);

  useEffect(() => {
    if (mounted.current) {
      const trimmed = debouncedValue.trim();
      onSubmit(trimmed);
    } else {
      mounted.current = true;
    }
  }, [debouncedValue, onSubmit]);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const trimmed = inputValue.trim();
      onSubmit(trimmed);
      if (onEnter) {
        onEnter(trimmed);
      }
    }
  };

  const handleClear = () => {
    setInputValue('');
    onChange('');
    onSubmit('');
  };

  const handleChange = (val: string) => {
    setInputValue(val);
    onChange(val);
  };

  return (
    <div className={`relative flex items-center w-full ${className}`}>
      <SolidIcon aria-hidden="true" icon={MAGNIFYING_GLASS_ICON} className="pointer-events-none absolute left-3 text-xs text-muted-foreground" />
      {/* Owner prototype (frame `grid-filter-drawer-open`): 12 px semibold text, ink border, a page-coloured fill that turns yellow on focus; 44 px tall for the touch-target rule (the prototype's is 36 px). */}
      <input
        type="text"
        value={inputValue}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="flex h-11 w-full rounded-md border-2 border-ink bg-background py-2 pl-8 pr-11 text-xs font-semibold ring-offset-background placeholder:text-muted-foreground focus-visible:bg-brand/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      />
      {inputValue.length > 0 && (
        <button
          type="button"
          onClick={handleClear}
          aria-label={clearLabel}
          className="absolute right-1 inline-flex size-9 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <SolidIcon aria-hidden="true" icon={XMARK_ICON} className="text-xs" />
        </button>
      )}
    </div>
  );
}
