/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Switch } from './switch';

afterEach(cleanup);

describe('Switch (moved from apps/web, Story 16.5)', () => {
  it('is a role=switch that reports its state and calls onCheckedChange', async () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="Example" checked={false} onCheckedChange={onCheckedChange} />);
    const toggle = screen.getByRole('switch', { name: 'Example' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.setup().click(toggle);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
  // BUG-261230-6hx: the two states once shared the ink colour (`bg-primary` and `bg-input`), so only the knob moved.
  it('gives the two states a different track fill and knob colour, and the knob no shadow', () => {
    const { rerender } = render(<Switch aria-label="Example" checked={false} />);
    const toggle = screen.getByRole('switch');
    const knob = toggle.firstElementChild as HTMLElement;
    expect(toggle).toHaveClass('data-[state=unchecked]:bg-muted', 'data-[state=unchecked]:border-ink', 'data-[state=checked]:bg-primary');
    expect(knob).toHaveClass('data-[state=unchecked]:bg-ink', 'data-[state=checked]:bg-background');
    expect(knob.className).not.toMatch(/shadow/);
    expect(knob).toHaveAttribute('data-state', 'unchecked');
    rerender(<Switch aria-label="Example" checked />);
    expect(knob).toHaveAttribute('data-state', 'checked');
  });
  it('does not call back when disabled', async () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="Example" disabled onCheckedChange={onCheckedChange} />);
    await userEvent.setup().click(screen.getByRole('switch'));
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});
