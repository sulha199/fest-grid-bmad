/// <reference types="@testing-library/jest-dom" />
/** Automated WCAG 2.2 A/AA ratchet (axe, jsdom) for the connected Scout filter editor (Story 16.8): ready, new and empty, keyword issue, saved place gone, server error, the discard dialog, the location dialog over the sheet and the cap popup. */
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
  editorApi.hold = null;
});

import { describeViolations, wcagViolations } from './axe-helper';

async function expectNoViolations() {
  const violations = await wcagViolations(document.body);
  expect(violations, describeViolations(violations)).toEqual([]);
}

describe('Scout filter editor (connected): axe', () => {
  it('new and empty, with the calm reason', async () => {
    renderEditor();
    await screen.findByRole('dialog', { name: 'Filter 1' });
    expect(screen.getByRole('status')).toHaveTextContent('Fill in at least one part to save.');
    await expectNoViolations();
  });
  it('existing and ready', async () => {
    renderEditor({ filter: existingFilter });
    await screen.findByRole('button', { name: 'Delete' });
    await expectNoViolations();
  });
  it('keyword issue', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), '#');
    await expectNoViolations();
  });
  it('saved place gone', async () => {
    renderEditor({ filter: { ...existingFilter, location: { kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 5000 } } });
    await screen.findAllByText('The saved place of this filter was deleted. Choose another place.');
    await expectNoViolations();
  });
  it('server error', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), 'jazz');
    await user.click(screen.getByRole('button', { name: 'Save filter' }));
    await screen.findByRole('alert');
    await expectNoViolations();
  });
  it('saving: the Blocking loader over the sheet, the controls inert', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    editorApi.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), 'jazz');
    await user.click(screen.getByRole('button', { name: 'Save filter' }));
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull());
    expect(screen.getByRole('button', { name: 'Save filter', hidden: true })).toHaveAttribute('aria-disabled', 'true');
    await expectNoViolations();
    release();
    await screen.findByRole('alert'); // the mock refuses with a generic error: the sheet stays, the loader is gone
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
  });
  it('the discard dialog over the sheet', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), 'jazz');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' });
    await expectNoViolations();
  });
  it('the location dialog over the sheet', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(await screen.findByRole('button', { name: /Location/ }));
    await screen.findByRole('dialog', { name: 'Choose event location' });
    await expectNoViolations();
  });
  it('the cap popup', async () => {
    const user = userEvent.setup();
    editorApi.cap = true;
    renderEditor();
    await user.type(await screen.findByLabelText('Keyword'), 'jazz');
    await user.click(screen.getByRole('button', { name: 'Save filter' }));
    await screen.findByRole('dialog', { name: 'More saved filters are coming soon' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filter 1' })).toBeNull());
    await expectNoViolations();
  });
});
