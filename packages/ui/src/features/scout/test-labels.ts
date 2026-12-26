import type { ScoutLocationDialogLabels } from './ScoutLocationDialog.types';

// English labels and fixtures for the tests and the accessibility suites (fictional data only).
export const scoutLocationLabels: ScoutLocationDialogLabels = {
  title: 'Choose event location',
  close: 'Close',
  everywhereLabel: 'Everywhere',
  everywhereHint: 'No distance limit',
  deviceLabel: 'My location now',
  deviceHint: 'Uses your device position',
  deviceCapturing: 'Finding your position...',
  deviceDenied: 'Your position was refused. Allow location for this site in your browser settings, then try again.',
  deviceUnavailable: 'Your device cannot give its position now.',
  deviceRetry: 'Try finding my position again',
  choiceGroupLabel: 'Where the filter looks',
  savedHeading: 'Saved places',
  savedRowName: (name, km) => `${name}, ${km} km`,
  savedRowHint: (km) => `${km} km`,
  savedLoading: 'Loading saved places...',
  savedError: 'Your saved places could not be loaded.',
  savedRetry: 'Reload saved places',
  savedMissing: 'The saved place of this filter was deleted. Choose another place.',
  pickedLabel: 'Pick another place...',
  pickedHint: 'Search an address or pick on the map',
  pickedOptionalMap: 'The map is optional: you can search by address.',
  pickedFailed: 'That place could not be found. Try another, or pick it on the map.',
  radiusLabel: 'Radius',
  radiusValue: (km) => `${km} km`,
  cancel: 'Cancel',
  confirm: 'Use this place',
  reasonNoChoice: 'Choose where the filter looks.',
  reasonDeviceWaiting: 'Waiting for your position.',
  reasonDeviceNotAsked: 'Press the row, or Enter, to find your position.',
  reasonSavedUnverified: 'Your saved places must load first.',
  reasonDeviceFailed: 'Your position is not available. Choose another place.',
  reasonNoPlace: 'Search an address or pick a point on the map.',
  reasonResolving: 'Finding the address of this place.',
};

export const exampleSaved = [
  { id: 'loc-home', name: 'Home', radiusMeters: 8000 },
  { id: 'loc-office', name: 'A very long saved place name that must be cut visually but stay whole for assistive tech', radiusMeters: 80000 },
  { id: 'loc-near', name: 'Near', radiusMeters: 500 },
];

