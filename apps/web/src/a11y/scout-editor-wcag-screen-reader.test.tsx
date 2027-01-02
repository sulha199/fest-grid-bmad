/// <reference types="@testing-library/jest-dom" />
/** Virtual screen reader (Guidepup) checks of the connected Scout filter editor (Story 16.8). */
import React from 'react';
import { screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { virtual } from '@guidepup/virtual-screen-reader';
import { renderEditor, editorServer, editorApi, existingFilter } from './scout-editor-support';

vi.mock("@/lib/graphql-client", async () => (await import("./scout-location-mocks")).scoutGraphqlClientMock());
vi.mock("@/lib/hooks/useViewerLocation", async () => (await import("./scout-location-mocks")).scoutViewerLocationMock());
vi.mock("@/components/providers/auth-session-provider", async () => (await import("./scout-location-mocks")).scoutAuthMock);
vi.mock("@/components/providers/login-prompt-provider", async () => (await import("./scout-editor-mocks")).loginPromptMock());
vi.mock('@festgrid/ui', async (importOriginal) => (await import('./scout-location-map-mock')).withMockMapPanel(await importOriginal<object>()));

beforeAll(() => editorServer.listen({ onUnhandledRequest: 'error' }));
afterAll(() => editorServer.close());
afterEach(() => {
  cleanup();
  editorApi.cap = false;
});


async function spoken(container: HTMLElement, steps = 160): Promise<string[]> {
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

describe('screen reader: Scout filter editor (connected)', () => {
  it('speaks the dialog name, the group names, the time radio state and Save with its reason', async () => {
    renderEditor({ filter: { ...existingFilter, keyword: null, types: ['FESTIVAL' as never] } });
    const dialog = await screen.findByRole('dialog', { name: 'Filter 1' });
    const log = await spoken(dialog);
    expect(log.some((p) => p.includes('Filter 1'))).toBe(true);
    expect(log.some((p) => p.includes('radiogroup') && p.includes('Time'))).toBe(true);
    expect(log.some((p) => p.startsWith('radio, Today') && p.includes('checked'))).toBe(true);
    expect(log.some((p) => p.includes('group') && p.includes('Type'))).toBe(true);
    expect(log.some((p) => p.startsWith('button, Festival') && p.includes('pressed'))).toBe(true);
    expect(log.some((p) => p.includes('graphics-document'))).toBe(false);
  });

  it('a new empty filter: Save is read with the reason as its description', async () => {
    renderEditor();
    await screen.findByRole('dialog', { name: 'Filter 1' });
    expect(screen.getByRole('button', { name: 'Save filter' })).toHaveAccessibleDescription('Fill in at least one part to save.');
  });

  it('a server error is an alert and the keyword stays', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), 'jazz');
    await user.click(screen.getByRole('button', { name: 'Save filter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the filter. Try again.');
    expect(screen.getByLabelText('Keyword')).toHaveValue('jazz');
  });
});
