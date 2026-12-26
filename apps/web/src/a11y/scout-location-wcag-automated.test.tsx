/// <reference types="@testing-library/jest-dom" />
/**
 * Automated WCAG 2.2 A/AA ratchet (axe-core, jsdom) for the connected Scout location dialog (Story 16.7), one case per
 * state of AC 14. No rule is switched off beyond what `axe-helper` documents.
 */
import React from 'react';
import { screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { describeViolations, wcagViolations } from './axe-helper';
import { renderScoutDialog, scoutServer } from './scout-location-support';
import { scoutApi, resetScoutApi, holdSavedLocations } from './scout-location-mocks';

vi.mock("@/lib/graphql-client", async () => (await import("./scout-location-mocks")).scoutGraphqlClientMock());
vi.mock("@/lib/hooks/useViewerLocation", async () => (await import("./scout-location-mocks")).scoutViewerLocationMock());
vi.mock("@/components/providers/auth-session-provider", async () => (await import("./scout-location-mocks")).scoutAuthMock);
vi.mock('@festgrid/ui', async (importOriginal) => (await import('./scout-location-map-mock')).withMockMapPanel(await importOriginal<object>()));

beforeAll(() => scoutServer.listen({ onUnhandledRequest: 'error' }));
afterAll(() => scoutServer.close());
afterEach(() => {
  cleanup();
  resetScoutApi();
});

async function expectNoViolations() {
  const violations = await wcagViolations(document.body);
  expect(violations, describeViolations(violations)).toEqual([]);
}

describe('Scout location dialog (connected): axe, every state', () => {
  it('ready, with the saved places', async () => {
    renderScoutDialog();
    await screen.findByRole('radio', { name: 'Home, 8 km' });
    await expectNoViolations();
  });
  it('saved places loading', async () => {
    holdSavedLocations();
    renderScoutDialog();
    await screen.findByText('Loading saved places...');
    await expectNoViolations();
    scoutApi.releaseSaved();
    await screen.findByRole('radio', { name: 'Home, 8 km' });
  });
  it('saved places error', async () => {
    scoutApi.saved = 'fail';
    renderScoutDialog();
    await screen.findByRole('alert');
    await expectNoViolations();
  });
  it('saved places empty', async () => {
    scoutApi.saved = 'empty';
    renderScoutDialog();
    await waitFor(() => expect(screen.queryByText('Loading saved places...')).toBeNull());
    // Loaded and empty: the three fixed rows stay and there is no orphan "Saved places" heading.
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByText('Saved places')).toBeNull();
    await expectNoViolations();
  });
  it('saved place gone', async () => {
    renderScoutDialog({ initial: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-gone', radiusMeters: 3000 } });
    await screen.findByText('The saved place of this filter was deleted. Choose another place.');
    await expectNoViolations();
  });
  it('device capturing', async () => {
    const user = userEvent.setup();
    scoutApi.devicePending = true;
    renderScoutDialog();
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }));
    await screen.findByText('Finding your position...');
    expect(screen.getByRole('radio', { name: /^My location now/ })).toHaveAttribute('aria-busy', 'true');
    await expectNoViolations();
  });
  it('device denied, then unavailable after the retry', async () => {
    const user = userEvent.setup();
    scoutApi.deviceError = 'permission-denied';
    renderScoutDialog();
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }));
    await screen.findByText(/Your position was refused/);
    await expectNoViolations();
    scoutApi.deviceError = 'timeout';
    await user.click(screen.getByRole('button', { name: 'Try finding my position again' }));
    await screen.findByText('Your device cannot give its position now.');
    await expectNoViolations();
  });
  it('picked place, with its address field, and the disabled reason', async () => {
    const user = userEvent.setup();
    renderScoutDialog({ initial: { kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: { latitude: -6.2, longitude: 106.8 }, radiusMeters: 3000 } });
    await screen.findByDisplayValue('Example Hall');
    await expectNoViolations();
    await user.click(screen.getByRole('radio', { name: /^Everywhere/ }));
    await user.click(screen.getByRole('radio', { name: /^Pick another place/ }));
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'ab' } });
    await screen.findByText('Search an address or pick a point on the map.');
    await expectNoViolations();
  });
  it('the address list states: searching or no results, announced in a status region', async () => {
    const user = userEvent.setup();
    renderScoutDialog();
    await user.click(await screen.findByRole('radio', { name: /^Pick another place/ }));
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'Exam' } });
    await waitFor(() => expect(screen.getByText('No results found')).toBeInTheDocument());
    expect(screen.getByText('No results found').closest('[role="status"]')).not.toBeNull();
    await expectNoViolations();
  });
  it('the map sheet open over the dialog', async () => {
    const user = userEvent.setup();
    renderScoutDialog();
    await user.click(await screen.findByRole('radio', { name: /^Pick another place/ }));
    await user.click(screen.getByRole('button', { name: 'Pick on map' }));
    await screen.findByTestId('mock-map');
    await expectNoViolations();
  });
  it('"My location now" chosen and not asked for yet: the disabled reason', async () => {
    const user = userEvent.setup();
    renderScoutDialog();
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }));
    // A click asks at once; an unasked state needs an arrow key, so check the reason after the arrow onto the row.
    await user.click(screen.getByRole('radio', { name: /^Everywhere/ }));
    screen.getByRole('radio', { name: /^Everywhere/ }).focus();
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    expect(screen.getByText('Press the row, or Enter, to find your position.')).toBeInTheDocument();
    await expectNoViolations();
  });
});
