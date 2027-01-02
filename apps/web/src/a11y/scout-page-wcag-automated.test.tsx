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
import { describeViolations, wcagViolations } from './axe-helper';
import { server, arrange, renderScoutPage, useFixedScoutClock, useRealClock } from './scout-page-support';

beforeAll(() => { useFixedScoutClock(); server.listen(); });
afterAll(() => { server.close(); useRealClock(); });
afterEach(() => { cleanup(); server.resetHandlers(); });

async function expectClean() {
  const violations = await wcagViolations(document.body);
  expect(violations, '\n' + describeViolations(violations)).toEqual([]);
}

describe('WCAG automated ratchet: the real Scout page (Story 16.10)', () => {
  it('filled: rows, day headings and cards have zero axe violations', async () => {
    arrange('filled');
    renderScoutPage();
    await screen.findByText('Fictional event e1');
    await expectClean();
  });

  it('a filter with a problem line, and the filters hidden', async () => {
    arrange('problem');
    renderScoutPage();
    await screen.findByText(/saved place of this filter was removed/);
    await expectClean();
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await expectClean();
  });

  it('a delete-only row for a filter the page cannot read', async () => {
    arrange('unreadable');
    renderScoutPage();
    await screen.findByText('This filter cannot be shown');
    await expectClean();
  });

  it('empty state, "no filter can run" state and the filters error state', async () => {
    for (const [state, text] of [['empty', 'No filters yet'], ['none-usable', 'No filter can run right now']] as const) {
      arrange(state);
      renderScoutPage();
      await screen.findByText(text);
      await expectClean();
      cleanup();
    }
    arrange('error');
    renderScoutPage();
    await screen.findByTestId('scout-filters-error');
    await expectClean();
  });

  it('the coming-soon popup open from the add button at the limit', async () => {
    arrange('at-limit');
    renderScoutPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Add a filter PRO' }));
    await screen.findByRole('dialog');
    await expectClean();
  });

  it('the bell popup open, for a bell that is off and for a bell that is on, and the page with a bell on', async () => {
    arrange('bell-on');
    renderScoutPage();
    await screen.findByText('Notifications are waiting for the feature');
    await expectClean();
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications for filter 1, PRO' }));
    await screen.findByRole('dialog');
    await expectClean();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications for filter 2, PRO' }));
    expect(within(await screen.findByRole('dialog')).getByRole('switch')).toBeChecked();
    await expectClean();
  });
});
