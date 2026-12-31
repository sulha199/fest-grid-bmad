/// <reference types="@testing-library/jest-dom" />
import React from "react";
import { vi } from "vitest";

vi.mock("@/i18n/navigation", async () => (await import("./history-pages-mocks")).navigationMock);
vi.mock("@/components/providers/auth-session-provider", async () => (await import("./history-pages-mocks")).authMock);
vi.mock("@/components/providers/login-prompt-provider", async () => (await import("./history-pages-mocks")).loginPromptMock);
vi.mock("@/features/events/use-viewer-timezone", async () => (await import("./history-pages-mocks")).timezoneMock);
vi.mock("@/lib/graphql-client", async () => (await import("./history-pages-mocks")).graphqlClientMock());
vi.mock("@/lib/hooks/useViewerLocation", () => ({ useViewerLocation: () => ({ captureExplicit: () => undefined, captureAmbient: () => undefined }) }));
vi.mock("@/features/scout/ScoutFilterEditorConnected", async () => (await import("./scout-page-mocks")).editorMock);
// The sentinel observer does not exist in jsdom.
vi.mock("@festgrid/ui", async (importOriginal) => ({ ...(await importOriginal<typeof import("@festgrid/ui")>()), useInfiniteScroll: () => ({ sentinelRef: vi.fn() }) }));
class MockResizeObserver { observe() {} unobserve() {} disconnect() {} }
global.ResizeObserver = MockResizeObserver;
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })),
});

import { screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import { server, arrange, renderScoutPage, useFixedScoutClock, useRealClock } from './scout-page-support';

beforeAll(() => { useFixedScoutClock(); server.listen(); });
afterAll(() => { server.close(); useRealClock(); });
afterEach(() => { cleanup(); server.resetHandlers(); });

describe('keyboard: the real Scout page (Story 16.10)', () => {
  it('Tab order is the filter block (hide button, rows, add) and then the list; Enter and Space on a row open the editor', async () => {
    arrange('filled');
    const user = userEvent.setup();
    renderScoutPage();
    await screen.findByText('Fictional event e1');
    const block = screen.getByTestId('scout-filters');
    const list = screen.getByTestId('scout-list');
    const order = Array.from(document.body.querySelectorAll<HTMLElement>('button, a[href]')).filter((el) => block.contains(el) || list.contains(el));
    const names = order.map((el) => el.getAttribute('aria-label') ?? el.textContent ?? '');
    // Story 16.11: each row is its edit button, then its bell (a sibling control, never inside the edit button).
    expect(names.slice(0, 6)).toEqual(['Filters', expect.stringMatching(/^Edit filter 1/), 'Notifications for filter 1, PRO', expect.stringMatching(/^Edit filter 2/), 'Notifications for filter 2, PRO', 'Add a filter']);
    expect(order.findIndex((el) => list.contains(el))).toBeGreaterThan(5);

    const second = screen.getByRole('button', { name: /^Edit filter 2/ });
    second.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('editor-probe')).toHaveAttribute('data-open', 'true');
    expect(screen.getByTestId('editor-probe')).toHaveAttribute('data-number', '2');
    cleanup();
    arrange('filled');
    renderScoutPage();
    const first = await screen.findByRole('button', { name: /^Edit filter 1/ });
    first.focus();
    await user.keyboard(' ');
    expect(screen.getByTestId('editor-probe')).toHaveAttribute('data-filter-id', 'a');
  });

  it('the hide and show button works from the keyboard and keeps focus', async () => {
    arrange('filled');
    const user = userEvent.setup();
    renderScoutPage();
    const toggle = await screen.findByRole('button', { name: 'Filters' });
    toggle.focus();
    await user.keyboard('{Enter}');
    const shown = screen.getByRole('button', { name: 'Filters' });
    expect(shown).toHaveAttribute('aria-expanded', 'false');
    expect(shown).toHaveFocus();
    await user.keyboard(' ');
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('the popup opened from the add button at the limit takes focus, closes on Escape and gives focus back to the button', async () => {
    arrange('at-limit');
    const user = userEvent.setup();
    renderScoutPage();
    const add = await screen.findByRole('button', { name: 'Add a filter PRO' });
    add.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(add).toHaveFocus());
  });

  it('the bell popup: Enter on the bell opens it with focus inside, Escape gives focus back to that bell, and a bell that is on shows its switch on', async () => {
    arrange('bell-on');
    const user = userEvent.setup();
    renderScoutPage();
    const bell = await screen.findByRole('button', { name: 'Notifications for filter 2, PRO' });
    expect(bell).toHaveAttribute('aria-pressed', 'true');
    bell.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(within(dialog).getByRole('switch')).toBeChecked();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(bell).toHaveFocus());
    // The bell that is off, opened with Space.
    const off = screen.getByRole('button', { name: 'Notifications for filter 1, PRO' });
    off.focus();
    await user.keyboard(' ');
    expect(within(await screen.findByRole('dialog')).getByRole('switch')).not.toBeChecked();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(off).toHaveFocus());
  });

  it('the delete-only row is reached by Tab and has a Delete button, no edit stop', async () => {
    arrange('unreadable');
    const user = userEvent.setup();
    renderScoutPage();
    const del = await screen.findByRole('button', { name: 'Delete filter 2' });
    const row = del.closest('[data-scout-filter-row]') as HTMLElement;
    expect(within(row).getAllByRole('button')).toHaveLength(1);
    del.focus();
    expect(del).toHaveFocus();
    // Tab order: rows (filter 1's edit button and bell, then this Delete), then the add button. Forward goes to the add button, back to filter 1's bell.
    await user.tab();
    expect(screen.getByRole('button', { name: /^Add a filter/ })).toHaveFocus();
    await user.tab({ shift: true });
    expect(del).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Notifications for filter 1, PRO' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: /^Edit filter 1/ })).toHaveFocus();
  });
});
