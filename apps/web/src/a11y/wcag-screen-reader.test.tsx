/// <reference types="@testing-library/jest-dom" />
/**
 * Screen-reader simulation (Guidepup virtual screen reader) for the event page route's sticky header: Back, Previous and Next
 * as round icon buttons. Catches what axe cannot: an icon spoken as an unnamed graphic, a name spoken twice, a missing role.
 * It is a simulation, not NVDA, JAWS or VoiceOver; the manual pass in project-context.md "Accessibility" is still required.
 * The shared components are covered in `packages/ui/src/a11y/wcag-screen-reader.test.tsx`.
 */
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { KeepHistoryHarness } from './keep-history-support';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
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

/** Everything the virtual cursor speaks while it walks `container` from start to end. */
async function spoken(container: HTMLElement, steps = 40): Promise<string[]> {
  await virtual.start({ container });
  for (let i = 0; i < steps; i++) {
    const before = (await virtual.lastSpokenPhrase()) as string;
    await virtual.next();
    if ((await virtual.lastSpokenPhrase()) === before && i > 0) break;
  }
  const all = (await virtual.spokenPhraseLog()) as string[];
  await virtual.stop();
  // The virtual cursor wraps round at the end of the tree: keep one pass only.
  const wrap = all.indexOf(all[0], 1);
  return wrap === -1 ? all : all.slice(0, wrap);
}

describe('event page header (screen reader)', () => {
  it('with the kebab (layout fix L8): spoken last, once, as a button with a popup menu, and no icon as a graphic', async () => {
    const { container } = render(<PageHeaderHarness listContext withKebab />);
    container.querySelectorAll('button[disabled]').forEach((b) => b.removeAttribute('disabled'));
    const log = await spoken(container);
    const buttons = [...new Set(log.filter((p) => p.startsWith('button')))];
    expect(buttons.map((p) => ['Back to Events', 'Previous event', 'Next event', 'More actions'].find((n) => p.includes(n)))).toEqual(['Back to Events', 'Previous event', 'Next event', 'More actions']);
    expect(buttons[3]).toContain('has popup menu');
    expect(log.filter((p) => p.includes('graphics-document') || p.includes('img'))).toEqual([]);
  });

  it('Not interested item (Story 15.8 AC 15): spoken once, as a menu item by name, after Report, with no icon spoken as a graphic', async () => {
    const user = userEvent.setup();
    render(<PageHeaderHarness listContext={false} withKebab withNotInterested />);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    const log = await spoken(document.body);
    const items = log.filter((p) => p.startsWith('menuitem'));
    expect(items.map((p) => ['Correct Data', 'Report', 'Not interested'].find((n) => p.includes(n)))).toEqual(['Correct Data', 'Report', 'Not interested']);
    expect(log.filter((p) => p.includes('graphics-document') || p.includes('img'))).toEqual([]);
  });

  it('with list context: Back, Previous and Next are each spoken once as a button by name, and no icon is spoken as a graphic', async () => {
    const { container } = render(<PageHeaderHarness listContext />);
    // Previous and Next are disabled by the carousel when there is nothing to scroll to; a disabled button is spoken as such.
    container.querySelectorAll('button[disabled]').forEach((b) => b.removeAttribute('disabled'));
    const log = await spoken(container);
    for (const name of ['Back to Events', 'Previous event', 'Next event']) {
      expect(log.filter((p) => p.startsWith('button') && p.includes(name))).toHaveLength(1);
      expect(log.filter((p) => p.includes(name))).toHaveLength(1);
    }
    expect(log.filter((p) => p.includes('graphics-document') || p.includes('img'))).toEqual([]);
  });

  it('with list context: the header separator is not spoken (no separator role, no empty phrase)', async () => {
    const { container } = render(<PageHeaderHarness listContext />);
    const separator = container.querySelector('[data-testid="event-page-header"] > span[aria-hidden="true"]');
    expect(separator).not.toBeNull();
    const log = await spoken(container);
    expect(log.some((p) => p.includes('separator'))).toBe(false);
    expect(log.some((p) => p.trim() === '')).toBe(false);
    // Only the three buttons are spoken, in order.
    const buttons = log.filter((p) => p.startsWith('button'));
    expect(buttons.map((p) => ['Back to Events', 'Previous event', 'Next event'].find((n) => p.includes(n)))).toEqual(['Back to Events', 'Previous event', 'Next event']);
  });

  it('without list context: only Back is spoken', async () => {
    const { container } = render(<PageHeaderHarness listContext={false} />);
    const log = await spoken(container);
    expect(log.filter((p) => p.includes('Back to Events'))).toHaveLength(1);
    expect(log.some((p) => p.includes('Previous event') || p.includes('Next event'))).toBe(false);
  });
});

describe('event modal header (screen reader, layout fix L10)', () => {
  it('speaks Back, Previous, Next, the kebab and Close once each, in order, and not the separator', async () => {
    const { container } = render(<ModalHeaderHarness listContext />);
    const log = await spoken(container);
    const buttons = log.filter((p) => p.includes('button'));
    expect(buttons.map((p) => ['Back to Events', 'Previous event', 'Next event', 'More actions', 'Close modal'].find((n) => p.includes(n)))).toEqual(['Back to Events', 'Previous event', 'Next event', 'More actions', 'Close modal']);
    expect(log.some((p) => /separator/i.test(p))).toBe(false);
  });
});

describe('keep-history dialog (screen reader, Story 15.3)', () => {
  it('speaks the switch with its name and state, then the dialog with its title and the three buttons by name', async () => {
    const { container } = render(<KeepHistoryHarness />);
    const closed = (await spoken(container)).join(' | ');
    expect(closed).toContain('switch');
    expect(closed).toContain('Keep viewing history');
    expect(closed).toContain('checked');

    const user = userEvent.setup();
    await user.click(screen.getByRole('switch', { name: 'Keep viewing history' }));
    const dialog = await screen.findByRole('dialog', { name: 'Also delete the saved history?' });
    await virtual.start({ container: dialog });
    for (let i = 0; i < 12; i++) await virtual.next();
    const log = ((await virtual.spokenPhraseLog()) as string[]).join(' | ');
    await virtual.stop();
    for (const name of ['Cancel', 'Turn off, keep history', 'Turn off and delete']) expect(log).toContain(name);
    expect(log).not.toContain('graphics-document');
  });
});
