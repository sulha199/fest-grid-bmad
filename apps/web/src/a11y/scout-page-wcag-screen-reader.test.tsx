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

import { screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { server, arrange, renderScoutPage, useFixedScoutClock, useRealClock } from './scout-page-support';

beforeAll(() => { useFixedScoutClock(); server.listen(); });
afterAll(() => { server.close(); useRealClock(); });
afterEach(() => { cleanup(); server.resetHandlers(); });

/** One pass of the virtual cursor over `container` (see `history-pages-wcag-screen-reader.test.tsx`): throws when it does not wrap in time. */
async function spoken(container: HTMLElement, maxSteps = 700): Promise<string[]> {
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

describe('screen reader: the real Scout page (Story 16.10)', () => {
  it('speaks the headings in order (h1, the filters h2, one h2 per day), the row names, the word or, and the hide button state', async () => {
    arrange('filled');
    renderScoutPage();
    await screen.findByText('Fictional event e1');
    const log = await spoken(document.body);
    const headings = log.filter((phrase) => phrase.startsWith('heading'));
    expect(headings[0]).toContain('level 1');
    expect(headings[0]).toContain('Scout');
    expect(headings.slice(1).map((phrase) => phrase.match(/level (\d)/)?.[1])).toEqual(['2', '2', '2']);
    expect(headings[1]).toContain('Your filters');
    expect(headings[2]).toContain('Today');
    expect(headings[3]).toContain('Tomorrow');
    expect(log.some((phrase) => phrase.startsWith('button, Edit filter 1:'))).toBe(true);
    expect(log.some((phrase) => phrase.startsWith('button, Edit filter 2:'))).toBe(true);
    expect(log).toContain('or');
    expect(log.some((phrase) => phrase.includes('Hide filters') && /expanded/.test(phrase) && !phrase.includes('not expanded'))).toBe(true);
    expect(log.some((phrase) => phrase.includes('graphics-document'))).toBe(false);
  });

  it('the hide button says it is not expanded after a press', async () => {
    arrange('filled');
    renderScoutPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Hide filters' }));
    const log = await spoken(screen.getByTestId('scout-filters'));
    expect(log.some((phrase) => phrase.includes('Show filters') && phrase.includes('not expanded'))).toBe(true);
  });

  it('speaks the problem text and the delete-only row; the problem text describes its row button', async () => {
    arrange('problem');
    renderScoutPage();
    await screen.findByText(/saved place of this filter was removed/);
    const log = await spoken(document.body);
    expect(has(log, 'The saved place of this filter was removed. Choose another place.')).toBe(true);
    expect(screen.getByRole('button', { name: /^Edit filter 2/ })).toHaveAccessibleDescription(/saved place of this filter was removed/);
    cleanup();
    arrange('unreadable');
    renderScoutPage();
    await screen.findByText('This filter cannot be shown');
    const second = await spoken(document.body);
    expect(has(second, 'This filter cannot be shown')).toBe(true);
    expect(second.some((phrase) => phrase.startsWith('button, Delete filter 2'))).toBe(true);
  });

  it('the empty state and the no-usable state speak their title and their one button or message', async () => {
    arrange('empty');
    renderScoutPage();
    await screen.findByText('No filters yet');
    const empty = await spoken(document.body);
    expect(empty.some((phrase) => phrase.startsWith('button, Add your first filter'))).toBe(true);
    cleanup();
    arrange('none-usable');
    renderScoutPage();
    await screen.findByText('No filter can run right now');
    expect(has(await spoken(document.body), 'Look at the lines under your filters')).toBe(true);
  });
});
