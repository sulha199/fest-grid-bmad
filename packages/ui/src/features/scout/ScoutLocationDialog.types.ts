import type * as React from 'react';
import type { Coordinates, ScoutFilterLocation } from '@festgrid/shared-types';

export type ScoutSavedLocationsStatus = 'loading' | 'error' | 'ready';
export type ScoutDevicePositionStatus = 'ready' | 'capturing' | 'denied' | 'unavailable';
/** What the wrapper knows about the "another place" picker while `pickedPlace` is `null`. */
export type ScoutPickedPlaceStatus = 'none' | 'resolving' | 'failed';

export interface ScoutSavedLocationOption {
  id: string;
  name: string;
  radiusMeters: number;
}

/** One required field per text the dialog shows, so a missing label is a type error (Story 16.7, AC 16). */
export interface ScoutLocationDialogLabels {
  title: string;
  close: string;
  everywhereLabel: string;
  everywhereHint: string;
  deviceLabel: string;
  deviceHint: string;
  deviceCapturing: string;
  deviceDenied: string;
  deviceUnavailable: string;
  deviceRetry: string;
  savedHeading: string;
  /** Accessible name of a saved row ("Home, 5 km"). */
  savedRowName: (name: string, km: number) => string;
  /** Hint line of a saved row ("Saved place · 5 km"). */
  savedRowHint: (km: number) => string;
  savedLoading: string;
  savedError: string;
  savedRetry: string;
  savedMissing: string;
  pickedLabel: string;
  pickedHint: string;
  pickedOptionalMap: string;
  pickedFailed: string;
  radiusLabel: string;
  /** "8 km", the number formatted by the active locale. */
  radiusValue: (km: number) => string;
  cancel: string;
  confirm: string;
  reasonNoChoice: string;
  reasonDeviceWaiting: string;
  reasonDeviceFailed: string;
  reasonNoPlace: string;
  reasonResolving: string;
}

export interface ScoutLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the filter holds now; `null` is Everywhere. */
  value: ScoutFilterLocation | null;
  /** Called once by "Use this place". The dialog then calls `onOpenChange(false)`. */
  onConfirm: (next: ScoutFilterLocation | null) => void;
  savedLocations: ScoutSavedLocationOption[];
  savedLocationsStatus: ScoutSavedLocationsStatus;
  /** Optional addition to contracts 8.4 (Story 16.7): retry of a failed saved-locations read. */
  onRetrySavedLocations?: () => void;
  devicePositionStatus: ScoutDevicePositionStatus;
  /** Called once per choosing of the device row, and by its "Try again" button. Never at opening. */
  onRequestDevicePosition: () => void;
  /** The address search and map button of the "another place" row, wired by the web (`showCurrentLocation={false}`). */
  placePicker: React.ReactNode;
  pickedPlace: { label: string; coordinates: Coordinates } | null;
  /** Optional addition (Story 16.7): why `pickedPlace` is `null`; default `'none'`. */
  pickedPlaceStatus?: ScoutPickedPlaceStatus;
  labels: ScoutLocationDialogLabels;
  /** Optional addition (Story 16.7): extra classes of the dialog content (the wrapper passes `ph-no-capture`). */
  className?: string;
}
