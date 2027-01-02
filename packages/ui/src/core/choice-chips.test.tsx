/// <reference types="@testing-library/jest-dom" />
import React, { useState } from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChoiceChips } from './choice-chips';

afterEach(cleanup);

const options = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'A very long label that has to wrap onto a second line instead of being cut off' },
];

describe('ChoiceChips multi', () => {
  it('keeps a stored value that is not an option when another chip is toggled', async () => {
    const onChange = vi.fn();
    render(<ChoiceChips mode="multi" legend="Type" options={options} value={['x', 'b']} onChange={onChange} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Alpha' }));
    expect(onChange).toHaveBeenCalledWith(['a', 'b', 'x']);
  });

  it('is a named group of buttons with aria-pressed both ways', () => {
    render(<ChoiceChips mode="multi" legend="Type" options={options} value={['b']} onChange={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Type' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alpha' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Beta' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('marks the chosen chip by more than colour (a check mark) and keeps a stable name', () => {
    const { container } = render(<ChoiceChips mode="multi" legend="Type" options={options} value={['b']} onChange={vi.fn()} />);
    const on = screen.getByRole('button', { name: 'Beta' });
    expect(on.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Alpha' }).querySelector('svg')).toBeNull();
    expect(on.className).toContain('text-background');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('Space and Enter toggle, and onChange returns values in option order', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ChoiceChips mode="multi" legend="Type" options={options} value={['c']} onChange={onChange} />);
    screen.getByRole('button', { name: 'Alpha' }).focus();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenLastCalledWith(['a', 'c']);
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('removes a value on a second press', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ChoiceChips mode="multi" legend="Type" options={options} value={['a', 'b']} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Alpha' }));
    expect(onChange).toHaveBeenCalledWith(['b']);
  });

  it('can be disabled', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ChoiceChips mode="multi" legend="Type" options={options} value={[]} onChange={onChange} disabled />);
    expect(screen.getByRole('button', { name: 'Alpha' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Alpha' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('readOnly keeps the chips focusable (no `disabled`), marks aria-disabled and ignores clicks', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ChoiceChips mode="multi" legend="Type" options={options} value={[]} onChange={onChange} readOnly />);
    const chip = screen.getByRole('button', { name: 'Alpha' });
    expect(chip).not.toBeDisabled();
    expect(chip).toHaveAttribute('aria-disabled', 'true');
    chip.focus();
    await user.click(chip);
    expect(onChange).not.toHaveBeenCalled();
    expect(chip).toHaveFocus();
  });

  it('wraps and never truncates a long label', () => {
    render(<ChoiceChips mode="multi" legend="Type" options={options} value={[]} onChange={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Type' }).className).toContain('flex-wrap');
    const long = screen.getByRole('button', { name: options[2].label });
    expect(long.className).not.toMatch(/truncate|whitespace-nowrap/);
    expect(long.className).toContain('min-h-11');
  });
});

describe('ChoiceChips single', () => {
  function Harness({ onChange }: { onChange?: (v: string) => void }) {
    const [value, setValue] = useState('a');
    return (
      <ChoiceChips
        mode="single"
        legend="Time"
        options={options}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
    );
  }

  it('is a named radio group with the checked state', () => {
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'Time' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Alpha' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Beta' })).not.toBeChecked();
    expect(screen.getAllByRole('radio')[0]).toHaveAttribute('type', 'radio');
  });

  it('has one tab stop and arrow keys move and choose', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <button>before</button>
        <Harness onChange={onChange} />
        <button>after</button>
      </>,
    );
    await user.tab();
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Beta' })).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith('b');
    await user.tab();
    expect(screen.getByRole('button', { name: 'after' })).toHaveFocus();
  });

  it('shows the chosen chip by fill and a check mark, not colour alone', () => {
    render(<Harness />);
    const chosen = screen.getByRole('radio', { name: 'Alpha' }).nextElementSibling!;
    expect(chosen.querySelector('svg')).not.toBeNull();
    expect(chosen.className).toContain('text-background');
    expect(screen.getByRole('radio', { name: 'Beta' }).nextElementSibling!.querySelector('svg')).toBeNull();
  });

  it('readOnly keeps the radios focusable and ignores changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ChoiceChips mode="single" legend="Time" options={options} value="a" onChange={onChange} readOnly />);
    const beta = screen.getByRole('radio', { name: 'Beta' });
    expect(beta).not.toBeDisabled();
    expect(beta).toHaveAttribute('aria-disabled', 'true');
    await user.click(beta);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Alpha' })).toBeChecked();
  });

  it('can be disabled', () => {
    render(<ChoiceChips mode="single" legend="Time" options={options} value="a" onChange={vi.fn()} disabled />);
    screen.getAllByRole('radio').forEach((r) => expect(r).toBeDisabled());
  });
});
