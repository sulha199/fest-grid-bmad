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
import { KeepHistoryHarness } from './keep-history-support';
import { ModalHeaderHarness, PageHeaderHarness } from './event-page-header-support';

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
  it('with the kebab (layout fix L8): Tab order is Back, Previous, Next, then the kebab; Enter opens it, focus lands on the first item, Escape returns focus to the kebab', async () => {
    const user = userEvent.setup();
    render(<PageHeaderHarness listContext withKebab />);
    screen.getByRole('button', { name: 'Previous event' }).removeAttribute('disabled');
    screen.getByRole('button', { name: 'Next event' }).removeAttribute('disabled');
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      await user.tab();
      seen.push(document.activeElement?.getAttribute('aria-label') ?? '');
    }
    expect(seen).toEqual(['Back to Events', 'Previous event', 'Next event', 'More actions']);
    const kebab = screen.getByRole('button', { name: 'More actions' });
    await user.keyboard('{Enter}');
    await vi.waitFor(() => expect(screen.getByRole('menuitem', { name: 'Correct Data' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(kebab).toHaveFocus();
  });

  it('Not interested item (Story 15.8 AC 15): ArrowDown reaches it as the third item, Enter picks it and closes the menu, focus returns to the kebab', async () => {
    const user = userEvent.setup();
    render(<PageHeaderHarness listContext={false} withKebab withNotInterested />);
    const kebab = screen.getByRole('button', { name: 'More actions' });
    kebab.focus();
    await user.keyboard('{Enter}');
    await vi.waitFor(() => expect(screen.getByRole('menuitem', { name: 'Correct Data' })).toHaveFocus());
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Not interested' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await vi.waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(kebab).toHaveFocus();
  });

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

  it('with list context: the header separator is aria-hidden and not a tab stop, so exactly Back, Previous, Next are reachable', async () => {
    const user = userEvent.setup();
    const { container } = render(<PageHeaderHarness listContext />);
    const separator = container.querySelector('[data-testid="event-page-header"] > span[aria-hidden="true"]') as HTMLElement;
    expect(separator).not.toBeNull();
    expect(separator.hasAttribute('tabindex')).toBe(false);
    expect(separator.textContent).toBe('');
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      await user.tab();
      seen.push(document.activeElement?.getAttribute('aria-label') ?? '');
      expect(document.activeElement).not.toBe(separator);
    }
    expect(seen).toEqual(['Back to Events', 'Previous event', 'Next event']);
    await user.tab();
    expect(container.contains(document.activeElement) && document.activeElement !== document.body).toBe(false);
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

describe('event modal header (keyboard, layout fix L10)', () => {
  it('Tab order is Back, Previous, Next, the kebab, then Close; Back and Close both call the close handler on Enter', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<ModalHeaderHarness listContext onBack={onBack} />);
    for (const name of ['Back to Events', 'Previous event', 'Next event', 'More actions', 'Close modal']) {
      await user.tab();
      expect(screen.getByRole('button', { name })).toHaveFocus();
    }
    await user.click(screen.getByRole('button', { name: 'Back to Events' }));
    screen.getByRole('button', { name: 'Back to Events' }).focus();
    await user.keyboard('{Enter}');
    expect(onBack).toHaveBeenCalledTimes(2);
    // Close is activated too (review round 6): both controls call the handler.
    screen.getByRole('button', { name: 'Close modal' }).focus()
    await user.keyboard('{Enter}');
    expect(onBack).toHaveBeenCalledTimes(3);
  });
});

describe('keep-history dialog (keyboard, Story 15.3)', () => {
  it('Space on the switch opens the dialog with focus inside, Tab stays inside, Escape closes it and returns focus to the switch', async () => {
    const user = userEvent.setup();
    render(<KeepHistoryHarness />);
    const sw = screen.getByRole('switch', { name: 'Keep viewing history' });
    sw.focus();
    await user.keyboard(' ');
    const dialog = await screen.findByRole('dialog', { name: 'Also delete the saved history?' });
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sw).toHaveFocus();
    expect(sw).toBeChecked();
  });
});
