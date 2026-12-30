/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ScoutFilterRow } from './ScoutFilterRow';
import type { ScoutFilterRowProps } from './ScoutFilterRow.types';

// Story 16.10 (AC 4, 8, 17). Fictional text only.
const labels = { edit: 'Edit filter 2: "jazz", Music', or: 'or', delete: 'Delete filter 2' };
const props = (over: Partial<ScoutFilterRowProps> = {}): ScoutFilterRowProps => ({
  number: 2, title: '"jazz", Music', detail: 'Today · Fictional Park · 5 km', problem: null, onEdit: vi.fn(), labels, ...over,
});

describe('ScoutFilterRow', () => {
  afterEach(() => cleanup());

  it('is one button named by labels.edit that opens the editor; the number and summary are shown', async () => {
    const onEdit = vi.fn();
    render(<ScoutFilterRow {...props({ onEdit })} />);
    const button = screen.getByRole('button', { name: 'Edit filter 2: "jazz", Music' });
    expect(button).toHaveTextContent('2');
    expect(button).toHaveTextContent('"jazz", Music');
    expect(button).toHaveTextContent('Today · Fictional Park · 5 km');
    expect(button.className).toContain('min-h-11');
    await userEvent.click(button);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('shows the word "or" only when asked, as text', () => {
    const { rerender, container } = render(<ScoutFilterRow {...props()} />);
    expect(screen.queryByText('or')).toBeNull();
    rerender(<ScoutFilterRow {...props({ showOr: true })} />);
    expect(screen.getByText('or')).toBeInTheDocument();
    expect(container.querySelector('[data-scout-filter-or]')).not.toBeNull();
  });

  it('shows the problem as a text line the button is described by', () => {
    render(<ScoutFilterRow {...props({ problem: 'Turn on your location to use this filter.' })} />);
    expect(screen.getByText('Turn on your location to use this filter.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit filter 2/ })).toHaveAccessibleDescription('Turn on your location to use this filter.');
  });

  it('has no detail line when the detail is empty', () => {
    render(<ScoutFilterRow {...props({ detail: '' })} />);
    expect(screen.getByRole('button')).not.toHaveTextContent('Today');
  });

  it('the unreadable variant has no edit button, only Delete', async () => {
    const onDelete = vi.fn();
    const onEdit = vi.fn();
    render(<ScoutFilterRow {...props({ variant: 'unreadable', title: 'This filter cannot be shown', detail: 'It uses a setting this version does not know.', onDelete, onEdit })} />);
    expect(screen.queryByRole('button', { name: /Edit filter/ })).toBeNull();
    expect(screen.getByText('This filter cannot be shown')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete filter 2' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('every row, also the unreadable one, is ph-no-capture', () => {
    const { container, rerender } = render(<ScoutFilterRow {...props()} />);
    expect(container.firstElementChild).toHaveClass('ph-no-capture');
    rerender(<ScoutFilterRow {...props({ variant: 'unreadable' })} />);
    expect(container.firstElementChild).toHaveClass('ph-no-capture');
  });
});
