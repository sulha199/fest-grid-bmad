import type { ScoutLocationDialogLabels } from './ScoutLocationDialog.types';
import type { ScoutFilterEditorLabels } from './ScoutFilterEditor.types';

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


// Story 16.8: English labels and fixtures of the filter editor (fictional data only).
export const scoutFilterEditorLabels: ScoutFilterEditorLabels = {
  title: 'Filter 1',
  description: 'Set the parts of this Scout filter. Changes apply when you save.',
  close: 'Close',
  rule: 'An event must match every part you fill in. Inside one part, one choice is enough.',
  keywordLabel: 'Keyword',
  keywordPlaceholder: 'Event name, performer, venue or #tag',
  timeLabel: 'Time',
  time: { ANYTIME: 'Anytime', TODAY: 'Today', NEXT_7_DAYS: 'Next 7 days', THIS_WEEKEND: 'This weekend', THIS_MONTH: 'This month' },
  locationLabel: 'Location',
  locationChoose: 'Choose',
  typeLabel: 'Type',
  categoryLabel: 'Category',
  save: 'Save filter',
  saving: 'Saving the filter...',
  deleting: 'Deleting the filter...',
  delete: 'Delete',
  reason: {
    EMPTY_FILTER: 'Fill in at least one part to save.',
    KEYWORD_INVALID: 'The keyword needs at least one letter or number.',
    KEYWORD_TOO_LONG: 'The keyword can have at most 100 characters.',
    RADIUS_OUT_OF_RANGE: 'The distance must be between 1 and 50 km.',
    PLACE_INVALID: 'The place is not valid. Choose it again.',
    LOCATION_SHAPE_INVALID: 'The saved place of this filter was deleted. Choose another place.',
    LOCATION_NOT_FOUND: 'That saved place no longer exists. Choose another place.',
  },
};

// Story 16.11: the bell of a filter (fictional wording; the real texts live in the web locale files).
export const scoutBellProps = (over: Partial<import('./ScoutBellButton.types').ScoutBellProps> = {}): import('./ScoutBellButton.types').ScoutBellProps => ({
  requested: false,
  name: 'Notifications for filter 2, PRO',
  waitingText: 'Notifications are waiting for the feature',
  proLabel: 'PRO',
  onPress: () => undefined,
  ...over,
});
