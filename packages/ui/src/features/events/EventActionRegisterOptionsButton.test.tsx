/// <reference types="@testing-library/jest-dom" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EventActionRegisterOptionsButton } from './EventActionRegisterOptionsButton';

afterEach(cleanup);

describe('EventActionRegisterOptionsButton', () => {
  it('is a button (not a link) named by its visible text, with the dialog state', () => {
    render(<EventActionRegisterOptionsButton variant="bar" label="Choose registration (2)" expanded={false} onOpen={() => {}} />);
    const button = screen.getByRole('button', { name: 'Choose registration (2)' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button.getAttribute('aria-label')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('reports expanded and passes the clicked control to onOpen', async () => {
    const onOpen = vi.fn();
    render(<EventActionRegisterOptionsButton variant="aside" label="Choose registration (3)" expanded onOpen={onOpen} />);
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.setup().click(button);
    expect(onOpen).toHaveBeenCalledWith(button);
  });

  it('is at least 44 px tall and exposes the ref', () => {
    let node: HTMLElement | null = null;
    render(<EventActionRegisterOptionsButton variant="footer" label="x" expanded={false} onOpen={() => {}} setRef={(n) => (node = n)} />);
    expect(screen.getByRole('button')).toHaveClass('min-h-11');
    expect(node).toBe(screen.getByRole('button'));
  });
});
