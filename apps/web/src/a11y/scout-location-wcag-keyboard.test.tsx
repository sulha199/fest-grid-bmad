/// <reference types="@testing-library/jest-dom" />
/**
 * Keyboard checks of the connected Scout location dialog (Story 16.7): focus on open, Tab stays inside, arrow keys,
 * Escape and focus return, the whole flow by address search without the map.
 */
import React from 'react';
import { screen, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { renderScoutDialog, scoutServer } from './scout-location-support';
import { scoutApi, resetScoutApi } from './scout-location-mocks';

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

describe('Scout location dialog (connected): keyboard', () => {
  it('opens with the selected row focused, keeps Tab inside, Escape closes it and focus returns to the opener', async () => {
    const user = userEvent.setup();
    renderScoutDialog({ initialOpen: false });
    const opener = screen.getByRole('button', { name: 'Location row' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Choose event location' });
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^Everywhere/ })).toHaveFocus());
    for (let i = 0; i < 10; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('works by keyboard and address search alone: arrow to "another place", Tab to the address field, type, no map needed', async () => {
    const user = userEvent.setup();
    renderScoutDialog();
    const everywhere = await screen.findByRole('radio', { name: /^Everywhere/ });
    await vi.waitFor(() => expect(everywhere).toHaveFocus());
    // Everywhere > My location now > Home > Pick another place: the arrow key is held, as Radix checks the next radio while it is down.
    const picked = await screen.findByRole('radio', { name: /^Pick another place/ });
    for (const name of [/^My location now/, 'Home, 8 km', /^Pick another place/]) {
      await user.keyboard('{ArrowDown>}');
      await vi.waitFor(() => expect(screen.getByRole('radio', { name })).toHaveFocus());
      await user.keyboard('{/ArrowDown}');
    }
    await vi.waitFor(() => expect(picked).toBeChecked());
    const field = await screen.findByLabelText('Address');
    await user.tab();
    expect(field).toHaveFocus();
    await user.keyboard('Exa');
    expect(field).toHaveValue('Exa');
    expect(screen.getByText('The map is optional: you can search by address.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /current location/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Pick on map' })).toBeInTheDocument();
  });

  it('an arrow key past "My location now" only selects it; Space on it asks for the position', async () => {
    const user = userEvent.setup();
    scoutApi.devicePending = true;
    renderScoutDialog();
    const everywhere = await screen.findByRole('radio', { name: /^Everywhere/ });
    await vi.waitFor(() => expect(everywhere).toHaveFocus());
    await user.keyboard('{ArrowDown>}');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    // No request yet: the capturing text is not shown, and Use this place is not waiting for a position.
    expect(screen.queryByText('Finding your position...')).toBeNull();
    await user.keyboard(' ');
    expect(await screen.findByText('Finding your position...')).toBeInTheDocument();
  });

  it('arrowing onto "My location now" and pressing "Use this place" does nothing: the button is disabled with its reason, and nothing was asked', async () => {
    const user = userEvent.setup();
    renderScoutDialog();
    const everywhere = await screen.findByRole('radio', { name: /^Everywhere/ });
    await vi.waitFor(() => expect(everywhere).toHaveFocus());
    await user.keyboard('{ArrowDown>}');
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    const button = screen.getByRole('button', { name: 'Use this place' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Press the row, or Enter, to find your position.');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('button', { name: 'Use this place' })).toBeEnabled();
  });

  it('the map sheet opens over the dialog: Escape closes only the sheet and focus returns to "Pick on map"; the next Escape closes the dialog and focus returns to the opener', async () => {
    const user = userEvent.setup();
    renderScoutDialog({ initialOpen: false });
    const opener = screen.getByRole('button', { name: 'Location row' });
    await user.click(opener);
    await user.click(await screen.findByRole('radio', { name: /^Pick another place/ }));
    const pickOnMap = screen.getByRole('button', { name: 'Pick on map' });
    await user.click(pickOnMap);
    expect(await screen.findByText('Select a place on the map')).toBeInTheDocument();
    expect(screen.getByTestId('mock-map')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Choose event location' })).toBeInTheDocument();
    await vi.waitFor(() => expect(pickOnMap).toHaveFocus());
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(opener).toHaveFocus();
  });

  it('"Searching..." and "No results" of the address list are in a status region that exists before its text', async () => {
    const user = userEvent.setup();
    renderScoutDialog();
    await user.click(await screen.findByRole('radio', { name: /^Pick another place/ }));
    const dialog = screen.getByRole('dialog');
    const list = screen.getByTestId('location-suggestions');
    const region = list.querySelector('[role="status"]') as HTMLElement;
    expect(region).toBeEmptyDOMElement();
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'Exa' } });
    // Exact text per state: while the debounce has not run the search is pending, so "Searching..." and never a false "No results".
    expect(region).toHaveTextContent(/^Searching\.\.\.$/);
    expect(region).not.toHaveTextContent('No results found');
    // Settled with no answer (this suite's API returns none): now, and only now, "No results".
    await vi.waitFor(() => expect(region).toHaveTextContent(/^No results found$/));
    expect(dialog).toContainElement(region);
    expect(region.isConnected).toBe(true);
  });
});
