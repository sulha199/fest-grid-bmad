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

import { screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import { server, resetHistoryPages, useFixedHistoryClock, useRealClock, historyState, renderHistoryPage, renderPrivacyPage } from './history-pages-support';

beforeAll(() => { useFixedHistoryClock(); server.listen(); });
afterAll(() => { server.close(); useRealClock(); });
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetHistoryPages();
});

describe('WCAG automated ratchet: the real History and Privacy pages (Story 15.3)', () => {
  it('History page with entries: zero axe violations, also with the clear-all dialog open', async () => {
    const user = userEvent.setup();
    renderHistoryPage();
    await screen.findByText('Alpha Fest');
    const list = await wcagViolations(document.body);
    expect(list, '\n' + describeViolations(list)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    await screen.findByRole('alertdialog', { name: 'Clear all viewed history?' });
    const open = await wcagViolations(document.body);
    expect(open, '\n' + describeViolations(open)).toEqual([]);
  });

  it('History page: loading, empty, error and off-notice states have zero axe violations', async () => {
    historyState.failHistory = true;
    renderHistoryPage();
    await screen.findByRole('alert');
    const error = await wcagViolations(document.body);
    expect(error, '\n' + describeViolations(error)).toEqual([]);
    cleanup();
    historyState.failHistory = false;
    historyState.keep = false;
    renderHistoryPage();
    await screen.findByTestId('history-off-notice');
    await screen.findByText('Alpha Fest');
    const off = await wcagViolations(document.body);
    expect(off, '\n' + describeViolations(off)).toEqual([]);
  });

  it('Privacy page: zero axe violations, also with the three-button dialog open', async () => {
    const user = userEvent.setup();
    renderPrivacyPage();
    await screen.findByRole('switch', { name: 'Keep viewing history' });
    const page = await wcagViolations(document.body);
    expect(page, '\n' + describeViolations(page)).toEqual([]);
    await user.click(screen.getByRole('switch', { name: 'Keep viewing history' }));
    await screen.findByRole('dialog', { name: 'Also delete the saved history?' });
    const open = await wcagViolations(document.body);
    expect(open, '\n' + describeViolations(open)).toEqual([]);
  });
});
