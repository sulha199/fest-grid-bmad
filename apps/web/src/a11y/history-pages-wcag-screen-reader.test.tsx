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
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { server, resetHistoryPages, useFixedHistoryClock, useRealClock, historyState, renderHistoryPage, renderPrivacyPage } from './history-pages-support';

beforeAll(() => { useFixedHistoryClock(); server.listen(); });
afterAll(() => { server.close(); useRealClock(); });
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetHistoryPages();
});

/**
 * Everything the virtual cursor speaks while it walks `container` from start to end (one pass). The cursor wraps to the start after
 * the last node, so the walk ends when the first phrase is spoken again (one pass = the log up to it), never on two equal phrases in a
 * row (a page repeats "separator" or a label). It throws when no wrap came within `maxSteps`, instead of returning a truncated log that
 * a `has(...)` could pass or fail on.
 */
async function spoken(container: HTMLElement, maxSteps = 600): Promise<string[]> {
  await virtual.start({ container });
  let wrapAt = -1;
  let all: string[] = [];
  for (let i = 0; i < maxSteps && wrapAt === -1; i++) {
    await virtual.next();
    all = (await virtual.spokenPhraseLog()) as string[];
    wrapAt = all.indexOf(all[0], 1);
  }
  await virtual.stop();
  if (wrapAt === -1) throw new Error(`the virtual cursor did not reach the end of the page in ${maxSteps} steps`);
  return all.slice(0, wrapAt);
}
const has = (log: string[], text: string) => log.some((phrase) => phrase.includes(text));

describe('screen reader: the real History and Privacy pages (Story 15.3)', () => {
  it('History: the title, the day group headings, the events and the end line are spoken; no icon is spoken as a graphic', async () => {
    const { container } = renderHistoryPage();
    await screen.findByText('Alpha Fest');
    const log = await spoken(container);
    expect(has(log, 'Viewed history')).toBe(true);
    expect(has(log, 'Today')).toBe(true);
    expect(has(log, 'Alpha Fest')).toBe(true);
    expect(has(log, 'Bravo Fest')).toBe(true);
    expect(has(log, 'History is kept for 90 days.')).toBe(true);
    expect(log.some((phrase) => phrase.includes('button') && phrase.includes('Back'))).toBe(true);
    expect(log.some((phrase) => /graphics-document/.test(phrase))).toBe(false);
  });

  it('History: the failed load is spoken as an alert with a Try again button', async () => {
    historyState.failHistory = true;
    const { container } = renderHistoryPage();
    await screen.findByRole('alert');
    const log = await spoken(container);
    // The virtual reader speaks the role and its content as separate phrases: the alert opens, then the text, then the button.
    const alertAt = log.indexOf('alert');
    expect(alertAt).toBeGreaterThan(-1);
    expect(log.indexOf('Could not load your viewed history.')).toBeGreaterThan(alertAt);
    expect(log.indexOf('button, Try again')).toBeGreaterThan(alertAt);
    expect(log.indexOf('end of alert')).toBeGreaterThan(log.indexOf('button, Try again'));
  });

  it('History: the off notice is a labelled region with its explanation and a Turn on button', async () => {
    historyState.keep = false;
    const { container } = renderHistoryPage();
    await screen.findByTestId('history-off-notice');
    await screen.findByText('Alpha Fest');
    const log = await spoken(container);
    expect(has(log, 'Viewed history is off')).toBe(true);
    expect(log.some((phrase) => phrase.includes('button') && phrase.includes('Turn on history'))).toBe(true);
  });

  it('Privacy: the switch is spoken with its name and its help text, and the history text and link are read', async () => {
    const { container } = renderPrivacyPage();
    await screen.findByRole('switch', { name: 'Keep viewing history' });
    const log = await spoken(container);
    expect(has(log, 'Privacy')).toBe(true);
    expect(log.some((phrase) => phrase.includes('switch') && phrase.includes('Keep viewing history'))).toBe(true);
    expect(has(log, 'Kept for 90 days. Only you can see it.')).toBe(true);
    expect(has(log, 'View history')).toBe(true);
    expect(has(log, 'Viewed history:')).toBe(true);
  });
});
