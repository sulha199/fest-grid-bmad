/// <reference types="@testing-library/jest-dom" />
/** Keyboard checks for the connected Scout filter editor (Story 16.8): stacked layers, focus return on discard-cancel and on the cap path. */
import React from 'react';
import { screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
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


describe('keyboard: Scout filter editor (connected)', () => {
  it('focus enters the sheet and Escape closes it; focus goes back to the opener', async () => {
    const user = userEvent.setup();
    renderEditor({ filter: existingFilter });
    const dialog = await screen.findByRole('dialog', { name: 'Filter 1' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus();
  });

  it('three layers stacked: sheet, location dialog, discard dialog; Escape closes only the top one each time', async () => {
    const user = userEvent.setup();
    renderEditor({ filter: existingFilter });
    await user.type(await screen.findByLabelText('Keyword'), 'x');
    await user.click(screen.getByRole('button', { name: /Location/ }));
    await screen.findByRole('dialog', { name: 'Choose event location' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Choose event location' })).toBeNull());
    expect(screen.getByRole('button', { name: /Location/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Filter 1' }).contains(document.activeElement)).toBe(true);
  });

  it('a cancelled discard puts focus back inside the sheet', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), 'jazz');
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Filter 1' }).contains(document.activeElement)).toBe(true);
  });

  it('on the cap path focus returns to the opener when the popup closes, never to body', async () => {
    const user = userEvent.setup();
    editorApi.cap = true;
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), 'jazz');
    await user.click(screen.getByRole('button', { name: 'Save filter' }));
    await screen.findByRole('dialog', { name: 'More saved filters are coming soon' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus();
  });
});
