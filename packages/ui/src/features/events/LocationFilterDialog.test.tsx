import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import { LocationFilterDialog } from './LocationFilterDialog';

const labels = {
  filterLabel: 'Nearby',
  offOptionLabel: 'All locations',
  currentLocationOptionLabel: 'Current location',
  radiusLabel: 'Radius',
  radiusUnit: (count: number) => `${count} km`,
  detectingLocationLabel: 'Detecting your location...',
  permissionDeniedLabel: 'Location access denied — showing all events.',
  unavailableLabel: "Couldn't detect your location — showing all events.",
  locationsErrorLabel: "Couldn't load your saved locations.",
  noSavedLocationsHint: 'Save a location in My Locations to filter by a specific place.',
  caption: 'Location',
  title: 'Choose event location',
  allHint: 'Everywhere',
  currentHint: 'Uses your device position',
  reset: 'Reset location',
  close: 'Close',
};

const saved = [
  { id: 'loc-1', name: 'Home', radiusKm: 10 },
  { id: 'loc-2', name: 'Work', radiusKm: 25 },
];

function setup(overrides: Partial<React.ComponentProps<typeof LocationFilterDialog>> = {}) {
  const props = {
    isLoadingLocations: false,
    locationsError: false,
    savedLocations: saved,
    selectedValue: 'off' as string | null,
    radiusKm: 5,
    isCapturingCurrentLocation: false,
    currentLocationError: null,
    onSelectLocation: vi.fn(),
    onRadiusChange: vi.fn(),
    labels,
    ...overrides,
  };
  render(<LocationFilterDialog {...props} />);
  return props;
}

const open = () => fireEvent.click(screen.getByTestId('location-filter-trigger'));

describe('LocationFilterDialog', () => {
  afterEach(() => cleanup());

  it('shows a caption and a full-width trigger with the chosen place (All locations when off), a pin and a chevron, both hidden from assistive tech', () => {
    setup();
    const trigger = screen.getByRole('button', { name: 'All locations' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveClass('min-h-11');
    expect(screen.getByText('Location')).toBeInTheDocument();
    for (const svg of trigger.querySelectorAll('svg')) expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('names the chosen saved place with its radius on the trigger, and "Current location" for the browser position', () => {
    setup({ selectedValue: 'loc-2', radiusKm: 12 });
    expect(screen.getByTestId('location-filter-trigger')).toHaveTextContent('Work · 12 km');
    cleanup();
    setup({ selectedValue: 'current', radiusKm: 7 });
    expect(screen.getByTestId('location-filter-trigger')).toHaveTextContent('Current location · 7 km');
  });

  it('opens a titled dialog with one radio per choice, in order: all, saved places, current', () => {
    setup();
    open();
    const dialog = screen.getByRole('dialog', { name: 'Choose event location' });
    const group = within(dialog).getByRole('radiogroup', { name: 'Choose event location' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual([
      'All locationsEverywhere',
      'Home10 km',
      'Work25 km',
      'Current locationUses your device position',
    ]);
    for (const radio of within(group).getAllByRole('radio')) expect(radio).toHaveClass('min-h-11');
  });

  it('marks the chosen row checked with the yellow fill and a check icon', () => {
    setup({ selectedValue: 'loc-1' });
    open();
    const home = screen.getByRole('radio', { name: /^Home/ });
    expect(home).toHaveAttribute('aria-checked', 'true');
    expect(home).toHaveClass('bg-brand');
    expect(screen.getByRole('radio', { name: /^Work/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('closing "All locations" reports off and closes the popup at once', () => {
    const props = setup({ selectedValue: 'loc-1' });
    open();
    fireEvent.click(screen.getByRole('radio', { name: /^All locations/ }));
    expect(props.onSelectLocation).toHaveBeenCalledWith('off');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('choosing a place reports it and keeps the popup open so the radius can be set', () => {
    const props = setup();
    open();
    fireEvent.click(screen.getByRole('radio', { name: /^Home/ }));
    expect(props.onSelectLocation).toHaveBeenCalledWith('loc-1');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('hides the radius slider while off, shows it for a place or the current position, and reports its changes', () => {
    setup();
    open();
    expect(screen.queryByLabelText('Radius')).not.toBeInTheDocument();
    cleanup();
    const props = setup({ selectedValue: 'current', radiusKm: 5 });
    open();
    const slider = screen.getByLabelText('Radius');
    fireEvent.change(slider, { target: { value: '20' } });
    expect(props.onRadiusChange).toHaveBeenCalledWith(20);
  });

  it('"Reset location" switches the filter off and closes; "Close" only closes', () => {
    const props = setup({ selectedValue: 'loc-1' });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Reset location' }));
    expect(props.onSelectLocation).toHaveBeenCalledWith('off');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    props.onSelectLocation.mockClear();
    open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
    expect(props.onSelectLocation).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes with the title bar x and with Escape', () => {
    setup();
    open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the no-saved-places hint, but not while a saved place is still resolving', () => {
    setup({ savedLocations: [] });
    open();
    expect(screen.getByText(labels.noSavedLocationsHint)).toBeInTheDocument();
    cleanup();
    setup({ savedLocations: [], isSelectedLocationPending: true });
    open();
    expect(screen.queryByText(labels.noSavedLocationsHint)).not.toBeInTheDocument();
  });

  it('shows the loading and error states and disables the place rows while loading', () => {
    setup({ isLoadingLocations: true, locationsError: true, savedLocations: [] });
    open();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(labels.locationsErrorLabel);
    expect(screen.getByRole('radio', { name: /^Current location/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /^All locations/ })).not.toBeDisabled();
  });

  it('announces detecting, permission-denied and unavailable messages in a polite region', () => {
    setup({ isCapturingCurrentLocation: true, currentLocationError: 'permission-denied' });
    open();
    expect(screen.getByText(labels.detectingLocationLabel)).toBeInTheDocument();
    expect(screen.getByText(labels.permissionDeniedLabel).closest('[aria-live="polite"]')).not.toBeNull();
    cleanup();
    setup({ currentLocationError: 'timeout' });
    open();
    expect(screen.getByText(labels.unavailableLabel)).toBeInTheDocument();
  });

  describe('signed out (onLoginRequest)', () => {
    it('asks to sign in instead of opening, and leaves focus on the button when the visitor gives up', async () => {
      const onLoginRequest = vi.fn().mockResolvedValue(false);
      setup({ onLoginRequest, labels: { ...labels, loginHint: 'Sign in to choose a location' } });
      const trigger = screen.getByTestId('location-filter-trigger');
      expect(trigger).toHaveAccessibleDescription(/Location.*Sign in to choose a location/);
      open();
      expect(onLoginRequest).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('opens the location popup once sign-in succeeds', async () => {
      const onLoginRequest = vi.fn().mockResolvedValue(true);
      setup({ onLoginRequest });
      open();
      expect(await screen.findByRole('dialog', { name: 'Choose event location' })).toBeInTheDocument();
    });

    it('opens at once, without asking, when no sign-in is needed', () => {
      const onLoginRequest = vi.fn();
      setup();
      open();
      expect(screen.getByRole('dialog', { name: 'Choose event location' })).toBeInTheDocument();
      expect(onLoginRequest).not.toHaveBeenCalled();
    });
  });
});
