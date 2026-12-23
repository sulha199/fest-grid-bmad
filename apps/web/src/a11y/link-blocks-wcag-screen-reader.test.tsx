/// <reference types="@testing-library/jest-dom" />
/**
 * Screen-reader simulation (Guidepup virtual screen reader) for the "Link blocks" tab (Story 12.4a): the legend and labels, the inline error,
 * the unique Remove names, the dialog name, the live region. A simulation, not NVDA, JAWS or VoiceOver; a real screen-reader pass stays NOT done.
 */
import React from 'react';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { EVENT_LINK_ID, FORBIDDEN_ERROR, linkBlocksCalls, MockResizeObserver, renderLinkBlocks, resetLinkBlocks } from './link-blocks-support';

vi.mock('../app/[locale]/moderator/tools/link-blocks-hooks', async () => (await import('./link-blocks-mock-state')).linkBlocksHooksMock());
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: 'authorized' }) }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/generated/graphql', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/generated/graphql')>()),
  useMeQuery: () => ({ data: { me: { id: 'user-me' } } }),
}));
(globalThis as any).ResizeObserver = MockResizeObserver;

beforeEach(() => resetLinkBlocks());
afterEach(cleanup);

async function spoken(container: HTMLElement, steps = 120): Promise<string[]> {
  await virtual.start({ container });
  for (let i = 0; i < steps; i++) {
    const before = (await virtual.lastSpokenPhrase()) as string;
    await virtual.next();
    if ((await virtual.lastSpokenPhrase()) === before && i > 0) break;
  }
  const log = (await virtual.spokenPhraseLog()) as string[];
  await virtual.stop();
  return log;
}
const has = (log: string[], text: string) => log.some((p) => p.includes(text));

describe('Link blocks tab: screen reader (Story 12.4a)', () => {
  it.each([
    ['en', 'What to block', 'A whole host', 'One link', 'Host or web address', 'Reason', 'Current blocks', 'Remove block blocked.example', 'Added by (user id)'],
    ['id', 'Apa yang diblokir', 'Satu host penuh', 'Satu tautan', 'Host atau alamat web', 'Alasan', 'Blokir saat ini', 'Hapus blokir blocked.example', 'Ditambahkan oleh (id pengguna)'],
  ] as const)('reads the group legend, both options, the labels, the heading, unique Remove names and the creator label, %s', async (locale, legend, host, link, hostLabel, reason, heading, remove, addedBy) => {
    const { container } = renderLinkBlocks(locale);
    const log = await spoken(container);
    for (const text of [legend, host, link, hostLabel, reason, heading, remove, addedBy]) expect(has(log, text), text).toBe(true);
    expect(log.filter((p) => p.includes(EVENT_LINK_ID) && p.includes('button')).length).toBeGreaterThan(0);
    expect(log.some((p) => /graphics-document/i.test(p))).toBe(false);
  });

  it('the first entry reads "You" for the caller and the user id for another moderator', async () => {
    const { container } = renderLinkBlocks('en');
    const log = await spoken(container);
    expect(has(log, 'Added by (user id): You')).toBe(true);
    expect(has(log, 'Added by (user id): user-other')).toBe(true);
  });

  it('an invalid form reads the error text and marks the field invalid', async () => {
    const { container } = renderLinkBlocks('en');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add block' }));
    await screen.findByText('Enter a host.');
    const log = await spoken(container);
    expect(has(log, 'Enter a host.')).toBe(true);
    expect(has(log, 'invalid')).toBe(true);
  });

  it('the empty state and the skeleton are read as text and a labelled status', async () => {
    resetLinkBlocks({ entries: [] });
    const { container, unmount } = renderLinkBlocks('en');
    expect(has(await spoken(container), 'No blocks yet.')).toBe(true);
    unmount();
    resetLinkBlocks({ isLoading: true });
    const second = renderLinkBlocks('en');
    expect(has(await spoken(second.container), 'Loading blocks')).toBe(true);
  });

  it('the live region speaks the result of a removal', async () => {
    renderLinkBlocks('en');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAccessibleName('Remove this block?');
    await user.click(screen.getByRole('button', { name: 'Remove block' }));
    await screen.findByText('Block removed.', { selector: '[role="status"] span' });
    expect(screen.getByTestId('link-blocks-live')).toHaveAttribute('aria-live', 'polite');
  });

  async function submitHost(user: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
    await user.type(container.querySelector('input[id$="-value"]') as HTMLInputElement, 'bad.example');
    await user.type(container.querySelector('input[id$="-reason"]') as HTMLInputElement, 'Scam');
    await user.click(screen.getByRole('button', { name: 'Add block' }));
  }

  it('the status line after an add is read as text of a polite status region', async () => {
    const { container } = renderLinkBlocks('en');
    await submitHost(userEvent.setup(), container);
    await screen.findByText('Block added. It applies at once.', { selector: '[role="status"] span' });
    expect(screen.getByTestId('link-blocks-live')).toHaveAttribute('aria-live', 'polite');
    expect(has(await spoken(container), 'Block added. It applies at once.')).toBe(true);
  });

  it('the form-level alert of a refused add is read, and it is the focused element', async () => {
    linkBlocksCalls.add.mockRejectedValue(FORBIDDEN_ERROR);
    const { container } = renderLinkBlocks('en');
    await submitHost(userEvent.setup(), container);
    const alert = await screen.findByRole('alert');
    await vi.waitFor(() => expect(alert).toHaveFocus());
    expect(alert).toHaveTextContent('You are not allowed to change blocks.');
    expect(has(await spoken(container), 'You are not allowed to change blocks.')).toBe(true);
  });

  it('the alert of a failed remove is read', async () => {
    linkBlocksCalls.remove.mockRejectedValue(FORBIDDEN_ERROR);
    const { container } = renderLinkBlocks('en');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Remove block blocked.example' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove block' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('You are not allowed to change blocks.');
    expect(has(await spoken(container), 'You are not allowed to change blocks.')).toBe(true);
  });
});
