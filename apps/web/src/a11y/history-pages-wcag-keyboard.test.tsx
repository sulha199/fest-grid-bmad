/// <reference types="@testing-library/jest-dom" />
import React from "react";
import { vi } from "vitest";

vi.mock("@/i18n/navigation", async () => (await import("./history-pages-mocks")).navigationMock);
vi.mock("@/components/providers/auth-session-provider", async () => (await import("./history-pages-mocks")).authMock);
vi.mock("@/components/providers/login-prompt-provider", async () => (await import("./history-pages-mocks")).loginPromptMock);
vi.mock("@/features/events/use-viewer-timezone", async () => (await import("./history-pages-mocks")).timezoneMock);
vi.mock("@/lib/graphql-client", async () => (await import("./history-pages-mocks")).graphqlClientMock());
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
import { routerCalls } from './history-pages-mocks';
import { server, resetHistoryPages, useFixedHistoryClock, useRealClock, renderHistoryPage, renderPrivacyPage } from './history-pages-support';

beforeAll(() => { useFixedHistoryClock(); server.listen(); });
afterAll(() => { server.close(); useRealClock(); });
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetHistoryPages();
});

describe('keyboard: the real History and Privacy pages (Story 15.3)', () => {
  it('History: Tab reaches Back, then Clear all; Enter opens the confirmation, focus stays inside it, Escape returns focus to Clear all', async () => {
    const user = userEvent.setup();
    renderHistoryPage();
    await screen.findByText('Alpha Fest');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Back' })).toHaveFocus();
    await user.tab();
    const clearAll = screen.getByRole('button', { name: 'Clear all' });
    expect(clearAll).toHaveFocus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('alertdialog');
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(clearAll).toHaveFocus();
  });

  it('History: Enter on Back goes back or home, with no keyboard trap on the page', async () => {
    const user = userEvent.setup();
    renderHistoryPage();
    await screen.findByText('Alpha Fest');
    screen.getByRole('button', { name: 'Back' }).focus();
    // A direct open (jsdom has one history entry): Enter goes to the home page, not back.
    await user.keyboard('{Enter}');
    expect(routerCalls.push).toEqual(['/']);
    expect(routerCalls.back).toBe(0);
    // With an earlier page to return to, Enter goes back.
    Object.defineProperty(window.history, 'length', { configurable: true, value: 3 });
    try {
      await user.keyboard('{Enter}');
      expect(routerCalls.back).toBe(1);
    } finally {
      Reflect.deleteProperty(window.history, 'length');
    }
    const seen = new Set<Element | null>();
    for (let i = 0; i < 12; i++) {
      await user.tab();
      seen.add(document.activeElement);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('Privacy: Space on the switch opens the question, focus stays in it, Escape leaves the switch on and returns focus to it', async () => {
    const user = userEvent.setup();
    renderPrivacyPage();
    const sw = await screen.findByRole('switch', { name: 'Keep viewing history' });
    sw.focus();
    await user.keyboard(' ');
    const dialog = await screen.findByRole('dialog', { name: 'Also delete the saved history?' });
    for (let i = 0; i < 4; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sw).toHaveFocus();
    expect(sw).toBeChecked();
  });

  it('Privacy: choosing "Turn off, keep history" with the keyboard leaves the focus on the switch', async () => {
    const user = userEvent.setup();
    renderPrivacyPage();
    const sw = await screen.findByRole('switch', { name: 'Keep viewing history' });
    sw.focus();
    await user.keyboard(' ');
    const dialog = await screen.findByRole('dialog');
    within(dialog).getByRole('button', { name: 'Turn off, keep history' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sw).not.toBeChecked());
    await waitFor(() => expect(sw).toHaveFocus());
  });
});
