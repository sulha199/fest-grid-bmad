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
  it('does not call back when disabled', async () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="Example" disabled onCheckedChange={onCheckedChange} />);
    await userEvent.setup().click(screen.getByRole('switch'));
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});
