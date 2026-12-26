/// <reference types="@testing-library/jest-dom" />
/**
 * Keyboard checks of the connected Scout location dialog (Story 16.7): focus on open, Tab stays inside, arrow keys,
 * Escape and focus return, the whole flow by address search without the map.
 */
import React from 'react';
import { screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { renderScoutDialog, scoutServer } from './scout-location-support';
import { scoutApi, resetScoutApi } from './scout-location-mocks';

vi.mock("@/lib/graphql-client", async () => (await import("./scout-location-mocks")).scoutGraphqlClientMock());
vi.mock("@/lib/hooks/useViewerLocation", async () => (await import("./scout-location-mocks")).scoutViewerLocationMock());
vi.mock("@/components/providers/auth-session-provider", async () => (await import("./scout-location-mocks")).scoutAuthMock);

beforeAll(() => scoutServer.listen({ onUnhandledRequest: 'bypass' }));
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
});
