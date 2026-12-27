import type { ScoutDevicePositionStatus, ScoutPickedPlaceStatus } from './ScoutLocationDialog.types';

export type ScoutLocationChoice = 'none' | 'everywhere' | 'device' | 'saved' | 'picked';

export type ScoutLocationConfirmReason =
  | 'NO_CHOICE'
  | 'SAVED_UNVERIFIED'
  | 'DEVICE_WAITING'
  | 'DEVICE_NOT_ASKED'
  | 'DEVICE_FAILED'
  | 'NO_PLACE'
  | 'RESOLVING';

/**
 * Why "Use this place" is disabled, in the order of priority (Story 16.7, AC 9); `null` when it is enabled.
 * Pure, so a table test covers every row.
 */
export function getScoutLocationConfirmReason(input: {
  choice: ScoutLocationChoice;
  devicePositionStatus: ScoutDevicePositionStatus;
  /** The device position was asked for by click, Space, Enter or the retry button (or the filter already uses it). */
  deviceAsked: boolean;
  /** The chosen saved row is not in the list and the list is not read yet (loading or failed): it cannot be verified. */
  savedUnverified: boolean;
  hasPickedPlace: boolean;
  pickedPlaceStatus: ScoutPickedPlaceStatus;
}): ScoutLocationConfirmReason | null {
  if (input.choice === 'none') return 'NO_CHOICE';
  if (input.choice === 'saved' && input.savedUnverified) return 'SAVED_UNVERIFIED';
  if (input.choice === 'device') {
    if (input.devicePositionStatus === 'capturing') return 'DEVICE_WAITING';
    if (!input.deviceAsked) return 'DEVICE_NOT_ASKED';
    if (input.devicePositionStatus === 'denied' || input.devicePositionStatus === 'unavailable') return 'DEVICE_FAILED';
  }
  if (input.choice === 'picked' && !input.hasPickedPlace) {
    return input.pickedPlaceStatus === 'resolving' ? 'RESOLVING' : 'NO_PLACE';
  }
  return null;
}
