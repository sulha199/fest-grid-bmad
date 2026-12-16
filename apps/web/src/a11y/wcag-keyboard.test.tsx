/// <reference types="@testing-library/jest-dom" />
/**
 * Keyboard checks (user-event) for the event page route's sticky header: Back, Previous and Next as round icon buttons.
 * Proves names, Tab order and Enter in the DOM; not focus visibility or on-screen order (see project-context.md "Accessibility").
 * The shared components are covered in `packages/ui/src/a11y/wcag-keyboard.test.tsx`.
 */
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { PageHeaderHarness } from './event-page-header-support';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
global.ResizeObserver = MockResizeObserver;
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })),
});

afterEach(cleanup);

describe('event page header (keyboard)', () => {
  it('with list context: Tab reaches Back, then Previous, then Next, in that order, and each has its name', async () => {
    const user = userEvent.setup();
    render(<PageHeaderHarness listContext />);
    const back = screen.getByRole('button', { name: 'Back to Events' });
    const previous = screen.getByRole('button', { name: 'Previous event' });
    const next = screen.getByRole('button', { name: 'Next event' });
    // Previous and Next are disabled by the carousel when there is nothing to scroll to: a disabled control is skipped by Tab.
    previous.removeAttribute('disabled');
    next.removeAttribute('disabled');
    await user.tab();
    expect(back).toHaveFocus();
    await user.tab();
    expect(previous).toHaveFocus();
    await user.tab();
    expect(next).toHaveFocus();
    await user.tab({ shift: true });
    expect(previous).toHaveFocus();
  });

  it('without list context: Back is the only control in the header, and Enter and Space activate it', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<PageHeaderHarness listContext={false} onBack={onBack} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Back to Events' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onBack).toHaveBeenCalledTimes(2);
  });
});
