/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup, within, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ScoutFilterLocation } from '@festgrid/shared-types';
import { ScoutLocationDialog } from './ScoutLocationDialog';
import type { ScoutLocationDialogProps } from './ScoutLocationDialog.types';
import { scoutLocationLabels, exampleSaved } from './test-labels';
import { getScoutLocationConfirmReason } from './scout-location-confirm-reason';

afterEach(cleanup);

const picked = { label: 'Example Hall, Exampletown', coordinates: { latitude: -6.25, longitude: 106.85 } };

export function setup(overrides: Partial<ScoutLocationDialogProps> = {}) {
  const props: ScoutLocationDialogProps = {
    open: true,
    onOpenChange: vi.fn(),
    value: null,
    onConfirm: vi.fn(),
    savedLocations: exampleSaved,
    savedLocationsStatus: 'ready',
    devicePositionStatus: 'ready',
    onRequestDevicePosition: vi.fn(),
    placePicker: <div data-testid="place-picker">picker</div>,
    pickedPlace: null,
    labels: scoutLocationLabels,
    ...overrides,
  };
  const view = render(<ScoutLocationDialog {...props} />);
  return { props, ...view };
}

const radioNamed = (name: string | RegExp) => screen.getByRole('radio', { name });
const confirmButton = () => screen.getByRole('button', { name: 'Use this place' });

describe('ScoutLocationDialog rows', () => {
  it('shows the four kinds of row in order, each with its hint, titled by the dialog name', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Choose event location' })).toBeInTheDocument();
    const names = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label') ?? r.textContent);
    expect(names[0]).toBe('EverywhereNo distance limit');
    expect(names[1]).toBe('My location nowUses your device position');
    expect(names[2]).toBe('Home, 8 km');
    expect(names[names.length - 1]).toBe('Pick another place...Search an address or pick on the map');
    // The hint is the radius, and the accessible name holds the visible name and the visible hint (WCAG 2.5.3).
    expect(within(radioNamed('Home, 8 km')).getByText('8 km')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Saved places' })).toBeInTheDocument();
  });

  it('marks the row that matches the value', () => {
    const cases: Array<[ScoutFilterLocation | null, string | RegExp]> = [
      [null, /^Everywhere/],
      [{ kind: 'CURRENT_POSITION', radiusMeters: 3000 }, /^My location now/],
      [{ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 }, 'Home, 8 km'],
      [{ kind: 'PICKED_PLACE', label: 'x', coordinates: picked.coordinates, radiusMeters: 3000 }, /^Pick another place/],
    ];
    for (const [value, name] of cases) {
      const { unmount } = setup({ value });
      expect(radioNamed(name)).toBeChecked();
      unmount();
    }
  });

  it('gives the selected row the initial focus', () => {
    setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 } });
    expect(radioNamed(/^My location now/)).toHaveFocus();
  });

  it('renders the picker only inside "another place", with the optional-map sentence', async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.queryByTestId('place-picker')).toBeNull();
    await user.click(radioNamed(/^Pick another place/));
    expect(screen.getByTestId('place-picker')).toBeInTheDocument();
    expect(screen.getByText('The map is optional: you can search by address.')).toBeInTheDocument();
  });

  it('moves the choice with the arrow keys', async () => {
    const user = userEvent.setup();
    setup();
    radioNamed(/^Everywhere/).focus();
    // Radix checks the next radio only while the arrow key is still held (see wcag-keyboard.test.tsx).
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(radioNamed(/^My location now/)).toBeChecked());
    await user.keyboard('{/ArrowDown}');
  });

  it('truncates a long saved name visually and keeps the full name accessible', () => {
    setup();
    const long = exampleSaved[1].name;
    expect(screen.getByRole('radio', { name: `${long}, 50 km` })).toBeInTheDocument();
    expect(screen.getByText(long)).toHaveClass('truncate');
  });

  it('carries ph-no-capture on the picker wrapper too (the place the user types is never recorded)', () => {
    setup({ value: { kind: 'PICKED_PLACE', label: 'Example Hall', coordinates: { latitude: -6.25, longitude: 106.85 }, radiusMeters: 5000 }, pickedPlace: picked });
    expect(screen.getByTestId('place-picker').closest('.ph-no-capture')).not.toBeNull();
    expect(screen.getByTestId('place-picker').parentElement).toHaveClass('ph-no-capture');
  });

  it('keeps the saved-places heading (h3) under the dialog title (h2), inside the one radio group', () => {
    setup();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Choose event location');
    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading.closest('[role="radiogroup"]')).toBe(screen.getByRole('radiogroup'));
  });

  it('carries ph-no-capture on the overlay and the content', () => {
    setup();
    expect(screen.getByTestId('scout-location-dialog')).toHaveClass('ph-no-capture');
    expect(document.querySelector('.ph-no-capture.fixed.inset-0')).not.toBeNull();
  });
});

describe('ScoutLocationDialog result', () => {
  it('Everywhere gives null and closes', async () => {
    const user = userEvent.setup();
    const { props } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 } });
    await user.click(radioNamed(/^Everywhere/));
    expect(screen.queryByRole('slider')).toBeNull();
    await user.click(confirmButton());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledWith(null);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('device gives the kind and the radius in metres, and no coordinates', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(radioNamed(/^My location now/));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '12' } });
    await user.click(confirmButton());
    const result = (props.onConfirm as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(result).toEqual({ kind: 'CURRENT_POSITION', radiusMeters: 12000 });
    expect(Object.keys(result).sort()).toEqual(['kind', 'radiusMeters']);
  });

  it('a saved row gives its id and its radius, and no coordinates or label', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(radioNamed('Home, 8 km'));
    await user.click(confirmButton());
    const result = (props.onConfirm as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(result).toEqual({ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 });
    expect(Object.keys(result).sort()).toEqual(['kind', 'locationPreferenceId', 'radiusMeters']);
  });

  it('another place gives the picked label and coordinates', async () => {
    const user = userEvent.setup();
    const { props } = setup({ pickedPlace: picked });
    await user.click(radioNamed(/^Pick another place/));
    await user.click(confirmButton());
    expect(props.onConfirm).toHaveBeenCalledWith({
      kind: 'PICKED_PLACE',
      label: picked.label,
      coordinates: picked.coordinates,
      radiusMeters: 5000,
    });
  });

  it('Cancel, the close button and Escape close without onConfirm', async () => {
    const user = userEvent.setup();
    const { props } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 } });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.keyboard('{Escape}');
    expect(props.onOpenChange).toHaveBeenCalledTimes(3);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('a click on the overlay closes without onConfirm', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(document.querySelector('.ph-no-capture.fixed.inset-0') as HTMLElement);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('starts again from value at every opening: a half-changed draft is gone', async () => {
    const user = userEvent.setup();
    const value: ScoutFilterLocation = { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 };
    const { props, rerender } = setup({ value });
    await user.click(radioNamed(/^Everywhere/));
    rerender(<ScoutLocationDialog {...props} open={false} />);
    rerender(<ScoutLocationDialog {...props} open />);
    expect(radioNamed('Home, 8 km')).toBeChecked();
    expect(screen.getByRole('slider')).toHaveValue('8');
  });
});

describe('ScoutLocationDialog radius', () => {
  it('a saved row chosen with the slider untouched follows the radius of the list while the dialog is open', async () => {
    const user = userEvent.setup();
    const { props, rerender } = setup();
    await user.click(radioNamed('Home, 8 km'));
    expect(screen.getByRole('slider')).toHaveValue('8');
    const changed = exampleSaved.map((l) => (l.id === 'loc-home' ? { ...l, radiusMeters: 12000 } : l));
    rerender(<ScoutLocationDialog {...props} savedLocations={changed} />);
    expect(screen.getByRole('slider')).toHaveValue('12');
    await user.click(confirmButton());
    expect(props.onConfirm).toHaveBeenCalledWith({ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 12000 });
  });

  it('a touched slider is not moved by a refetch of the list', async () => {
    const user = userEvent.setup();
    const { props, rerender } = setup();
    await user.click(radioNamed('Home, 8 km'));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } });
    const changed = exampleSaved.map((l) => (l.id === 'loc-home' ? { ...l, radiusMeters: 12000 } : l));
    rerender(<ScoutLocationDialog {...props} savedLocations={changed} />);
    expect(screen.getByRole('slider')).toHaveValue('20');
  });

  it('opens with the radius of the value, rounded and clamped to 1 to 50', () => {
    const cases: Array<[number, string]> = [[8400, '8'], [500, '1'], [80000, '50'], [49600, '50']];
    for (const [meters, expected] of cases) {
      const { unmount } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: meters } });
      expect(screen.getByRole('slider')).toHaveValue(expected);
      unmount();
    }
  });

  it('has a label, a text value, aria-valuetext, whole-km steps and the 1 to 50 range', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(radioNamed(/^My location now/));
    const slider = screen.getByLabelText('Radius');
    expect(slider).toHaveAttribute('type', 'range');
    expect(slider).toHaveAttribute('min', '1');
    expect(slider).toHaveAttribute('max', '50');
    expect(slider).toHaveAttribute('step', '1');
    expect(slider).toHaveAttribute('aria-valuetext', '5 km');
    expect(screen.getByText('5 km')).toBeInTheDocument();
    expect(slider.className).toContain('h-11');
  });

  it('takes the radius of a saved row (clamped) and 5 km for any other row', async () => {
    const user = userEvent.setup();
    setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 12000 } });
    await user.click(radioNamed(`${exampleSaved[1].name}, 50 km`));
    expect(screen.getByRole('slider')).toHaveValue('50');
    await user.click(radioNamed('Near, 1 km'));
    expect(screen.getByRole('slider')).toHaveValue('1');
    await user.click(radioNamed(/^Pick another place/));
    expect(screen.getByRole('slider')).toHaveValue('5');
  });

  it('sends the stored radius as it is when the slider was not touched, the place is the same and the radius is an integer from 1000 to 50000 m (owner, 2026-12-26)', async () => {
    const user = userEvent.setup();
    const cases: ScoutFilterLocation[] = [
      { kind: 'CURRENT_POSITION', radiusMeters: 1000 },
      { kind: 'CURRENT_POSITION', radiusMeters: 50000 },
      { kind: 'CURRENT_POSITION', radiusMeters: 8400 },
      { kind: 'CURRENT_POSITION', radiusMeters: 1500 },
      { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8500 },
      { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 },
      { kind: 'PICKED_PLACE', label: 'Stored Hall', coordinates: picked.coordinates, radiusMeters: 12000 },
    ];
    for (const value of cases) {
      const { props, unmount } = setup({ value, pickedPlace: { label: 'Stored Hall', coordinates: picked.coordinates } });
      await user.click(confirmButton());
      expect(props.onConfirm).toHaveBeenCalledWith(value);
      unmount();
    }
  });

  it('sends the clamped slider value when the stored radius is a non-integer, NaN or outside 1000 to 50000 metres (review patch 2)', async () => {
    const user = userEvent.setup();
    const cases: Array<[number, number]> = [
      [500, 1000],
      [80000, 50000],
      [1500.5, 2000],
      [Number.NaN, 5000],
    ];
    for (const [stored, sent] of cases) {
      const { props, unmount } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: stored } });
      await user.click(confirmButton());
      expect(props.onConfirm).toHaveBeenCalledWith({ kind: 'CURRENT_POSITION', radiusMeters: sent });
      unmount();
    }
  });

  it('gives the same radius for a click and for Enter on the device row opened on (review patch 4)', async () => {
    const user = userEvent.setup();
    const value: ScoutFilterLocation = { kind: 'CURRENT_POSITION', radiusMeters: 8000 };
    const clicked = setup({ value });
    await user.click(radioNamed(/^My location now/));
    expect(screen.getByRole('slider')).toHaveValue('8');
    clicked.unmount();
    // Away from the row and back with Enter: the stored radius comes back through the same path.
    const entered = setup({ value });
    await user.click(radioNamed(/^Everywhere/));
    radioNamed(/^My location now/).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('slider')).toHaveValue('8');
    entered.unmount();
  });

  it('shows the stored km and sends it as stored, and sends the slider number once it is touched or the place changes', async () => {
    const user = userEvent.setup();
    const value: ScoutFilterLocation = { kind: 'CURRENT_POSITION', radiusMeters: 4000 };
    const first = setup({ value });
    expect(screen.getByRole('slider')).toHaveValue('4');
    // Away and back with the slider untouched: the stored radius again.
    await user.click(radioNamed(/^Everywhere/));
    await user.click(radioNamed(/^My location now/));
    expect(screen.getByRole('slider')).toHaveValue('4');
    await user.click(confirmButton());
    expect(first.props.onConfirm).toHaveBeenCalledWith(value);
    first.unmount();

    const touched = setup({ value });
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } });
    await user.click(confirmButton());
    expect(touched.props.onConfirm).toHaveBeenCalledWith({ kind: 'CURRENT_POSITION', radiusMeters: 3000 });
    touched.unmount();

    const otherRow = setup({ value: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8400 } });
    await user.click(radioNamed(/^My location now/));
    await user.click(confirmButton());
    expect(otherRow.props.onConfirm).toHaveBeenCalledWith({ kind: 'CURRENT_POSITION', radiusMeters: 5000 });
    otherRow.unmount();

    const otherPlace = setup({
      value: { kind: 'PICKED_PLACE', label: 'Stored Hall', coordinates: picked.coordinates, radiusMeters: 1500 },
      pickedPlace: { label: 'Another Hall', coordinates: { latitude: -7, longitude: 110 } },
    });
    await user.click(confirmButton());
    expect(otherPlace.props.onConfirm).toHaveBeenCalledWith({
      kind: 'PICKED_PLACE',
      label: 'Another Hall',
      coordinates: { latitude: -7, longitude: 110 },
      radiusMeters: 2000,
    });
  });

  it('never sends an empty or null location id: a saved value with no id is gone, and an unverified saved row cannot be confirmed', async () => {
    const user = userEvent.setup();
    for (const status of ['loading', 'error', 'ready'] as const) {
      const { props, unmount } = setup({
        value: { kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 3000 },
        savedLocations: [],
        savedLocationsStatus: status,
      });
      // A null id is gone by definition, whatever the list status says.
      expect(screen.getByText('The saved place of this filter was deleted. Choose another place.')).toBeInTheDocument();
      expect(confirmButton()).toBeDisabled();
      await user.click(confirmButton());
      expect(props.onConfirm).not.toHaveBeenCalled();
      unmount();
    }
    for (const status of ['loading', 'error'] as const) {
      const { props, unmount } = setup({
        value: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 3000 },
        savedLocations: [],
        savedLocationsStatus: status,
      });
      expect(confirmButton()).toBeDisabled();
      expect(screen.getByText('Your saved places must load first.')).toBeInTheDocument();
      await user.click(confirmButton());
      expect(props.onConfirm).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('keeps a number the user set by hand when the row changes', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(radioNamed(/^My location now/));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } });
    await user.click(radioNamed('Home, 8 km'));
    expect(screen.getByRole('slider')).toHaveValue('20');
    await user.click(radioNamed(/^Pick another place/));
    expect(screen.getByRole('slider')).toHaveValue('20');
  });
});

describe('ScoutLocationDialog device position', () => {
  it('asks nothing when it opens on the device row', () => {
    const { props } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 } });
    expect(props.onRequestDevicePosition).not.toHaveBeenCalled();
  });

  it('asks once per choosing, by tap and by Space or Enter', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(radioNamed(/^My location now/));
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
    // The same choosing does not ask again.
    await user.click(radioNamed(/^My location now/));
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
    await user.click(radioNamed(/^Everywhere/));
    radioNamed(/^My location now/).focus();
    await user.keyboard(' ');
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(2);
    expect(radioNamed(/^My location now/)).toBeChecked();
    await user.click(radioNamed(/^Everywhere/));
    radioNamed(/^My location now/).focus();
    await user.keyboard('{Enter}');
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(3);
    expect(radioNamed(/^My location now/)).toBeChecked();
  });

  it('an arrow key onto the device row selects it but does not ask; Space on it then asks (owner, 2026-12-26)', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    radioNamed(/^Everywhere/).focus();
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(radioNamed(/^My location now/)).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    expect(props.onRequestDevicePosition).not.toHaveBeenCalled();
    // Arrowing on past the row does not ask either.
    await user.keyboard('{ArrowDown>}');
    await user.keyboard('{/ArrowDown}');
    expect(props.onRequestDevicePosition).not.toHaveBeenCalled();
    await user.keyboard('{ArrowUp>}');
    await user.keyboard('{/ArrowUp}');
    expect(radioNamed(/^My location now/)).toBeChecked();
    expect(props.onRequestDevicePosition).not.toHaveBeenCalled();
    await user.keyboard(' ');
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
  });

  it('arrowing onto the device row and confirming is not possible: the button stays disabled with its reason until the position was asked for', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    radioNamed(/^Everywhere/).focus();
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(radioNamed(/^My location now/)).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    expect(props.onRequestDevicePosition).not.toHaveBeenCalled();
    expect(confirmButton()).toBeDisabled();
    expect(screen.getByText('Press the row, or Enter, to find your position.')).toBeInTheDocument();
    await user.click(confirmButton());
    expect(props.onConfirm).not.toHaveBeenCalled();
    // Asked: enabled again.
    radioNamed(/^My location now/).focus();
    await user.keyboard('{Enter}');
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
    expect(confirmButton()).toBeEnabled();
    // Away and back by arrow keys: it must be asked again.
    await user.click(radioNamed(/^Everywhere/));
    radioNamed(/^Everywhere/).focus();
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(radioNamed(/^My location now/)).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    expect(confirmButton()).toBeDisabled();
  });

  it('a filter that already uses the device position can be confirmed as it is, with no request', async () => {
    const user = userEvent.setup();
    const value: ScoutFilterLocation = { kind: 'CURRENT_POSITION', radiusMeters: 3000 };
    const { props } = setup({ value });
    expect(confirmButton()).toBeEnabled();
    await user.click(confirmButton());
    expect(props.onConfirm).toHaveBeenCalledWith(value);
    expect(props.onRequestDevicePosition).not.toHaveBeenCalled();
  });

  describe('the arrow-key guard (Radix clicks the row it moved to only while an arrow key is held)', () => {
    it('a detail-0 click while an arrow key is held only selects the row; with the key up it is a real activation, at once and with no timer', () => {
      vi.useFakeTimers();
      try {
        const { props } = setup();
        const group = screen.getByRole('radiogroup');
        const device = radioNamed(/^My location now/);
        fireEvent.keyDown(group, { key: 'ArrowDown' });
        // Held for a long time: still only selects (Radix's own flag does not expire either).
        vi.advanceTimersByTime(5000);
        fireEvent.click(device, { detail: 0 });
        expect(props.onRequestDevicePosition).not.toHaveBeenCalled();
        fireEvent.keyUp(group, { key: 'ArrowDown' });
        // A screen-reader activation right after the arrow key was released is not swallowed.
        fireEvent.click(device, { detail: 0 });
        expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('another key, a pointer press and a lost window focus end the held state', () => {
      const { props } = setup();
      const group = screen.getByRole('radiogroup');
      const device = radioNamed(/^My location now/);
      fireEvent.keyDown(group, { key: 'ArrowDown' });
      fireEvent.keyDown(group, { key: ' ' });
      fireEvent.click(device, { detail: 0 });
      expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
      cleanup();
      const second = setup();
      fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowDown' });
      fireEvent.pointerDown(screen.getByRole('radiogroup'));
      fireEvent.click(radioNamed(/^My location now/), { detail: 0 });
      expect(second.props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
      cleanup();
      const third = setup();
      fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowDown' });
      fireEvent(window, new Event('blur'));
      fireEvent.click(radioNamed(/^My location now/), { detail: 0 });
      expect(third.props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
    });
  });

  it('leaving the device row tells the caller (so a refusal or a late answer is dropped); leaving any other row does not', async () => {
    const user = userEvent.setup();
    const onLeaveDeviceRow = vi.fn();
    setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, devicePositionStatus: 'denied', onLeaveDeviceRow });
    await user.click(radioNamed(/^Everywhere/));
    expect(onLeaveDeviceRow).toHaveBeenCalledTimes(1);
    await user.click(radioNamed('Home, 8 km'));
    expect(onLeaveDeviceRow).toHaveBeenCalledTimes(1);
  });

  it('a retry whose status never changes does not latch: a later request shows no busy retry button', async () => {
    const user = userEvent.setup();
    const value: ScoutFilterLocation = { kind: 'CURRENT_POSITION', radiusMeters: 3000 };
    const { props, rerender } = setup({ value, devicePositionStatus: 'unavailable' });
    await user.click(screen.getByRole('button', { name: 'Try finding my position again' }));
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
    // The status stayed 'unavailable'. The user leaves the row and chooses it again: a fresh request, not a retry.
    await user.click(radioNamed(/^Everywhere/));
    await user.click(radioNamed(/^My location now/));
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="capturing" />);
    expect(screen.queryByRole('button', { name: 'Try finding my position again' })).toBeNull();
  });

  it('the refusal text sits in a status region that is in the DOM before the text, and the device and saved retries have distinct names', async () => {
    const { rerender, props } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 } });
    const regionsBefore = screen.getAllByRole('status').length;
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="denied" savedLocationsStatus="error" onRetrySavedLocations={vi.fn()} />);
    expect(screen.getAllByRole('status').length).toBe(regionsBefore);
    const denied = screen.getByText(/Your position was refused/);
    expect(denied.closest('[role="status"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Try finding my position again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload saved places' })).toBeInTheDocument();
  });

  it('capturing: a text status, busy row, and Use this place disabled with its reason', async () => {
    const user = userEvent.setup();
    setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, devicePositionStatus: 'capturing' });
    expect(screen.getByText('Finding your position...')).toBeInTheDocument();
    expect(radioNamed(/^My location now/)).toHaveAttribute('aria-busy', 'true');
    expect(confirmButton()).toBeDisabled();
    expect(screen.getByText('Waiting for your position.')).toBeInTheDocument();
    await user.click(radioNamed(/^Everywhere/));
    expect(confirmButton()).toBeEnabled();
    // Switched away mid-capture: the live region no longer announces it.
    expect(screen.queryByText('Finding your position...')).toBeNull();
  });

  it.each([
    ['denied', 'Your position was refused. Allow location for this site in your browser settings, then try again.'],
    ['unavailable', 'Your device cannot give its position now.'],
  ] as const)('%s: sentence, retry button, row stays chosen, button disabled with a reason', async (status, sentence) => {
    const user = userEvent.setup();
    const { props } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, devicePositionStatus: status });
    expect(screen.getByText(sentence)).toBeInTheDocument();
    expect(radioNamed(/^My location now/)).toBeChecked();
    expect(confirmButton()).toBeDisabled();
    expect(screen.getByText('Your position is not available. Choose another place.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try finding my position again' }));
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
  });
});

describe('ScoutLocationDialog focus', () => {
  it('device retry: the button stays mounted (busy) while its request runs, and focus goes back to the chosen row after a success', async () => {
    const user = userEvent.setup();
    const value: ScoutFilterLocation = { kind: 'CURRENT_POSITION', radiusMeters: 3000 };
    const { props, rerender } = setup({ value, devicePositionStatus: 'denied' });
    const retry = screen.getByRole('button', { name: 'Try finding my position again' });
    await user.click(retry);
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="capturing" />);
    const busy = screen.getByRole('button', { name: 'Try finding my position again' });
    expect(busy).toBe(retry);
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveFocus();
    // A click while it runs asks nothing more.
    await user.click(busy);
    expect(props.onRequestDevicePosition).toHaveBeenCalledTimes(1);
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="ready" />);
    expect(screen.queryByRole('button', { name: 'Try finding my position again' })).toBeNull();
    expect(radioNamed(/^My location now/)).toHaveFocus();
  });

  it('device retry that fails again keeps the button and its focus', async () => {
    const user = userEvent.setup();
    const { props, rerender } = setup({ value: { kind: 'CURRENT_POSITION', radiusMeters: 3000 }, devicePositionStatus: 'unavailable' });
    await user.click(screen.getByRole('button', { name: 'Try finding my position again' }));
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="capturing" />);
    rerender(<ScoutLocationDialog {...props} devicePositionStatus="denied" />);
    expect(screen.getByRole('button', { name: 'Try finding my position again' })).toHaveFocus();
  });

  it('saved retry: the button stays mounted while the list reloads, and focus goes back to a row after a success', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { props, rerender } = setup({ savedLocations: [], savedLocationsStatus: 'error', onRetrySavedLocations: onRetry });
    const retry = screen.getByRole('button', { name: 'Reload saved places' });
    await user.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<ScoutLocationDialog {...props} savedLocations={[]} savedLocationsStatus="loading" onRetrySavedLocations={onRetry} />);
    const busy = screen.getByRole('button', { name: 'Reload saved places' });
    expect(busy).toBe(retry);
    expect(busy).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<ScoutLocationDialog {...props} savedLocationsStatus="ready" onRetrySavedLocations={onRetry} />);
    expect(screen.queryByRole('button', { name: 'Reload saved places' })).toBeNull();
    expect(screen.getAllByRole('radio').some((r) => r === document.activeElement)).toBe(true);
  });

  it('returns focus to the control the caller names when it closes, also when the focus at opening was <body>', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    const ref = { current: opener };
    try {
      const { props, rerender } = setup({ restoreFocusTo: ref });
      rerender(<ScoutLocationDialog {...props} restoreFocusTo={ref} open={false} />);
      await waitFor(() => expect(opener).toHaveFocus());
    } finally {
      opener.remove();
    }
  });
});

describe('ScoutLocationDialog "Use this place" reasons', () => {
  it('ties the reason to the button and leaves the region empty when enabled', async () => {
    const user = userEvent.setup();
    setup();
    const button = confirmButton();
    const region = document.getElementById(button.getAttribute('aria-describedby') as string) as HTMLElement;
    expect(region).toHaveAttribute('role', 'status');
    await user.click(radioNamed(/^Everywhere/));
    expect(button).toBeEnabled();
    expect(region).toBeEmptyDOMElement();
  });

  it('nothing chosen, another place with nothing picked, resolving', async () => {
    const user = userEvent.setup();
    const { rerender, props } = setup({ value: { kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 3000 } });
    expect(screen.getByText('Choose where the filter looks.')).toBeInTheDocument();
    await user.click(radioNamed(/^Pick another place/));
    expect(screen.getByText('Search an address or pick a point on the map.')).toBeInTheDocument();
    rerender(<ScoutLocationDialog {...props} pickedPlaceStatus="resolving" />);
    expect(screen.getByText('Finding the address of this place.')).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
    rerender(<ScoutLocationDialog {...props} pickedPlaceStatus="failed" />);
    expect(screen.getByRole('alert')).toHaveTextContent('That place could not be found. Try another, or pick it on the map.');
    expect(confirmButton()).toBeDisabled();
    rerender(<ScoutLocationDialog {...props} pickedPlace={picked} />);
    expect(confirmButton()).toBeEnabled();
  });
});

describe('getScoutLocationConfirmReason (priority table)', () => {
  const base = {
    choice: 'device',
    devicePositionStatus: 'ready',
    deviceAsked: true,
    savedUnverified: false,
    hasPickedPlace: false,
    pickedPlaceStatus: 'none',
  } as const;
  it.each([
    [{ ...base, choice: 'none' }, 'NO_CHOICE'],
    [{ ...base, choice: 'none', devicePositionStatus: 'capturing' }, 'NO_CHOICE'],
    [{ ...base, devicePositionStatus: 'capturing' }, 'DEVICE_WAITING'],
    [{ ...base, devicePositionStatus: 'capturing', deviceAsked: false }, 'DEVICE_WAITING'],
    [{ ...base, deviceAsked: false }, 'DEVICE_NOT_ASKED'],
    [{ ...base, deviceAsked: false, devicePositionStatus: 'denied' }, 'DEVICE_NOT_ASKED'],
    [{ ...base, choice: 'saved', savedUnverified: true }, 'SAVED_UNVERIFIED'],
    [{ ...base, choice: 'saved', savedUnverified: true, devicePositionStatus: 'capturing' }, 'SAVED_UNVERIFIED'],
    [{ ...base, choice: 'saved' }, null],
    [{ ...base, choice: 'everywhere', deviceAsked: false, savedUnverified: true }, null],
    [{ ...base, choice: 'none', savedUnverified: true }, 'NO_CHOICE'],
    [{ ...base, devicePositionStatus: 'denied' }, 'DEVICE_FAILED'],
    [{ ...base, devicePositionStatus: 'unavailable' }, 'DEVICE_FAILED'],
    [{ ...base, choice: 'picked' }, 'NO_PLACE'],
    [{ ...base, choice: 'picked', pickedPlaceStatus: 'failed' }, 'NO_PLACE'],
    [{ ...base, choice: 'picked', pickedPlaceStatus: 'resolving' }, 'RESOLVING'],
    [{ ...base, choice: 'picked', hasPickedPlace: true }, null],
    [{ ...base, choice: 'picked', devicePositionStatus: 'denied', hasPickedPlace: true }, null],
    [base, null],
    [{ ...base, choice: 'everywhere', devicePositionStatus: 'denied' }, null],
    [{ ...base, choice: 'picked', deviceAsked: false, hasPickedPlace: true }, null],
    [{ ...base, choice: 'saved', devicePositionStatus: 'capturing' }, null],
  ] as const)('%j -> %s', (input, expected) => {
    expect(getScoutLocationConfirmReason(input)).toBe(expected);
  });
});

describe('ScoutLocationDialog saved places', () => {
  it('loading: a status line, busy group, the fixed rows stay usable, and the saved row of value is held', async () => {
    const user = userEvent.setup();
    const { props } = setup({
      savedLocations: [],
      savedLocationsStatus: 'loading',
      value: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 },
    });
    expect(screen.getByText('Loading saved places...')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('The saved place of this filter was deleted. Choose another place.')).toBeNull();
    // The saved row cannot be verified while the list loads: held, not confirmable.
    expect(confirmButton()).toBeDisabled();
    await user.click(radioNamed(/^Everywhere/));
    expect(confirmButton()).toBeEnabled();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('error: an alert, a retry button, and the fixed rows stay usable', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    setup({ savedLocations: [], savedLocationsStatus: 'error', onRetrySavedLocations: onRetry });
    expect(screen.getByRole('alert')).toHaveTextContent('Your saved places could not be loaded.');
    await user.click(screen.getByRole('button', { name: 'Reload saved places' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await user.click(radioNamed(/^Everywhere/));
    expect(confirmButton()).toBeEnabled();
  });

  it('error: no retry button without the callback', () => {
    setup({ savedLocations: [], savedLocationsStatus: 'error' });
    expect(screen.queryByRole('button', { name: 'Reload saved places' })).toBeNull();
  });

  it('ready and empty: no saved rows and no orphan heading', () => {
    setup({ savedLocations: [] });
    expect(screen.queryByText('Saved places')).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it.each([['loc-deleted'], [null]])('a gone saved place (%s): note, nothing selected, no slider, button disabled', (id) => {
    setup({ value: { kind: 'SAVED_LOCATION', locationPreferenceId: id, radiusMeters: 8000 } });
    expect(screen.getByText('The saved place of this filter was deleted. Choose another place.')).toBeInTheDocument();
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(confirmButton()).toBeDisabled();
    expect(screen.getByText('Choose where the filter looks.')).toBeInTheDocument();
  });

  it('a saved place that exists keeps its row selected', () => {
    setup({ value: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 } });
    expect(within(screen.getByRole('radiogroup')).getByRole('radio', { name: 'Home, 8 km' })).toBeChecked();
    expect(screen.queryByText('The saved place of this filter was deleted. Choose another place.')).toBeNull();
  });
});
