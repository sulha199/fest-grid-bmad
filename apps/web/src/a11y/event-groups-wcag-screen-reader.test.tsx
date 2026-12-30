/// <reference types="@testing-library/jest-dom" />
/**
 * Screen-reader simulation (Guidepup virtual screen reader) for the "Event groups" tab (Story 13.1 part B): group names, kind, count and the
 * waiting mark, headings, unique Detach names, labels, the inline error, the dialog name, the live region. A simulation, not NVDA, JAWS or
 * VoiceOver; a real screen-reader pass stays NOT done.
 */
import React from 'react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { renderEventGroups, resetEventGroups } from './event-groups-support';

vi.mock('../app/[locale]/moderator/tools/event-groups-hooks', async () => (await import('./event-groups-mock-state')).eventGroupsHooksMock());
vi.mock('@/features/auth/use-require-moderator', () => ({ useRequireModerator: () => ({ status: 'authorized' }) }));
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
(globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

beforeEach(() => resetEventGroups());
afterEach(cleanup);

async function spoken(container: HTMLElement, steps = 120): Promise<string[]> {
  await virtual.start({ container });
  // The reader repeats its last phrase at the end of the document. Stop after three equal phrases in a row (the end), not after two: two
  // consecutive equal phrases can be real content, and stopping there would hide everything after them.
  let repeats = 0;
  for (let i = 0; i < steps && repeats < 2; i++) {
    const before = (await virtual.lastSpokenPhrase()) as string;
    await virtual.next();
    repeats = i > 0 && (await virtual.lastSpokenPhrase()) === before ? repeats + 1 : 0;
  }
  const log = (await virtual.spokenPhraseLog()) as string[];
  await virtual.stop();
  return log;
}
const has = (log: string[], text: string) => log.some((p) => p.includes(text));

describe('Event groups tab: screen reader (Story 13.1 part B)', () => {
  it.each([
    ['en', ['Sample Run', 'Series', '2 members', 'Waiting for review', 'Sample Fest', 'Activity group', '1 member']],
    ['id', ['Sample Run', 'Seri', '2 anggota', 'Menunggu tinjauan', 'Sample Fest', 'Grup kegiatan', '1 anggota']],
  ] as const)('the list reads names, kind, count and the waiting mark, %s', async (locale, texts) => {
    const { container } = renderEventGroups(locale);
    const log = await spoken(container);
    for (const text of texts) expect(has(log, text), text).toBe(true);
    expect(log.some((p) => /graphics-document/i.test(p))).toBe(false);
  });

  it.each([
    ['en', ['heading, Sample Run', 'Group name', 'Change kind', 'Dissolve group', 'Members', 'Detach: Sample Run One', 'Detach: Sample Run Two', 'Sample Run One, Event page, opens in a new tab']],
    ['id', ['heading, Sample Run', 'Nama grup', 'Ubah jenis', 'Bubarkan grup', 'Anggota', 'Lepaskan: Sample Run One', 'Lepaskan: Sample Run Two', 'Sample Run One, Halaman event, terbuka di tab baru']],
  ] as const)('the detail reads the heading, labels, members and unique Detach names, %s', async (locale, texts) => {
    const { container } = renderEventGroups(locale, 'detail');
    const log = await spoken(container);
    for (const text of texts) expect(has(log, text), text).toBe(true);
    expect(log.some((p) => /graphics-document/i.test(p))).toBe(false);
  });

  it('an invalid name reads the error text and marks the field invalid', async () => {
    const { container } = renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('Group name'));
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await screen.findByText('Enter a name of 1 to 120 characters.');
    const log = await spoken(container);
    expect(has(log, 'Enter a name of 1 to 120 characters.')).toBe(true);
    // The invalid mark belongs to the name field itself, not to any phrase that happens to contain the word.
    expect(log.some((p) => p.includes('Group name') && p.includes('invalid'))).toBe(true);
  });

  it('the invalid-name message is an alert, so it is spoken at once while focus stays on the button', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('Group name'));
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Enter a name of 1 to 120 characters.');
    expect(screen.getByRole('button', { name: 'Rename' })).toHaveFocus();
    expect(screen.getByLabelText('Group name')).toHaveAccessibleDescription('Enter a name of 1 to 120 characters.');
  });

  it('the dissolve dialog is named and the result of a detach goes to a polite live region', async () => {
    renderEventGroups('en', 'detail');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Dissolve group' }));
    expect(await screen.findByRole('alertdialog')).toHaveAccessibleName('Dissolve this group?');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Detach: Sample Run Two' }));
    await screen.findByText('Event detached.', { selector: '[role="status"] span' });
    expect(screen.getByTestId('event-groups-live')).toHaveAttribute('aria-live', 'polite');
  });

  it('the empty state and the skeleton are read as text and a labelled status', async () => {
    resetEventGroups({ list: [] });
    const { container, unmount } = renderEventGroups('en');
    expect(has(await spoken(container), 'No event groups yet.')).toBe(true);
    unmount();
    resetEventGroups({ isLoading: true });
    const second = renderEventGroups('en');
    expect(has(await spoken(second.container), 'Loading groups')).toBe(true);
  });
});
