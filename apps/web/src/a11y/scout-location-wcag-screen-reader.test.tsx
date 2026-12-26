/// <reference types="@testing-library/jest-dom" />
/**
 * Virtual screen reader checks (Guidepup) of the connected Scout location dialog (Story 16.7): the dialog name, rows
 * with their hints and radius, the live regions that exist before their text changes.
 */
import React from 'react';
import { screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { renderScoutDialog, scoutServer } from './scout-location-support';
import { scoutApi } from './scout-location-mocks';

vi.mock("@/lib/graphql-client", async () => (await import("./scout-location-mocks")).scoutGraphqlClientMock());
vi.mock("@/lib/hooks/useViewerLocation", async () => (await import("./scout-location-mocks")).scoutViewerLocationMock());
vi.mock("@/components/providers/auth-session-provider", async () => (await import("./scout-location-mocks")).scoutAuthMock);

beforeAll(() => scoutServer.listen({ onUnhandledRequest: 'bypass' }));
afterAll(() => scoutServer.close());
afterEach(() => {
  cleanup();
  scoutApi.saved = 'ok';
  scoutApi.deviceError = null;
});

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

describe('Scout location dialog (connected): screen reader', () => {
  it('speaks the dialog name, each row, the saved row with its radius, the checked state and no internal ids', async () => {
    renderScoutDialog();
    await screen.findByRole('radio', { name: 'Home, 8 km' });
    const log = await spoken(screen.getByRole('dialog'));
    expect(log.some((p) => p.includes('Choose event location'))).toBe(true);
    expect(log.some((p) => p.startsWith('radio, Everywhere') && p.includes('checked'))).toBe(true);
    expect(log.some((p) => p.startsWith('radio, Home, 8 km'))).toBe(true);
    expect(log.some((p) => p.includes('Pick another place...'))).toBe(true);
    expect(log.some((p) => p.includes('loc-home') || p.includes('graphics-document'))).toBe(false);
  });

  it('a refused device position is spoken in text, the row keeps its name and the button its reason', async () => {
    const user = userEvent.setup();
    scoutApi.deviceError = 'permission-denied';
    renderScoutDialog();
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }));
    await screen.findByText(/Your position was refused/);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('status').length).toBeGreaterThanOrEqual(2);
    const button = screen.getByRole('button', { name: 'Use this place' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Your position is not available. Choose another place.');
    expect(screen.getByText(/Your position was refused/).closest('[role="status"]')).not.toBeNull();
    const log = await spoken(dialog);
    expect(log.some((p) => p.includes('radio, My location now') && p.includes('checked'))).toBe(true);
  });

  it('the saved places error is an alert', async () => {
    scoutApi.saved = 'fail';
    renderScoutDialog();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your saved places could not be loaded.');
  });
});
