// `@festgrid/domain/scout` (Story 16.4): a sub-path export only, like `discovery`, `geolocation` and `shared`;
// it is not re-exported from the package root.
export * from './config.js';
export * from './scout-filter-input.js';
export * from './scout-filter-cap.js';
export { buildScoutCondition, findScoutFilterProblem, SCOUT_CONDITION_FIELDS } from './build-scout-condition.js';
export type { ScoutPlaces, ScoutFilterProblem } from './build-scout-condition.js';
export { buildScoutListKey, hasDeviceMoved } from './scout-list-key.js';
export { buildPickedPlaceLabel } from './picked-place-label.js';
export type { PickedPlaceLabelInput } from './picked-place-label.js';
export {
  isUsableCoordinates,
  evaluateScoutEntry,
  canCheckScoutList,
  shouldRefreshDevicePosition,
  isScoutPositionWaitOver,
  deriveScoutListInputs,
  pickScoutAnchor,
  isHeldScoutListCurrent,
} from './scout-list-policy.js';
export type { ScoutEntryResult, ScoutDevicePermission, ScoutListInputs } from './scout-list-policy.js';
export { collectScoutDistancePlaces, resolveScoutCardDistanceKm } from './scout-card-distance.js';
export type { ScoutDistancePlace } from './scout-card-distance.js';
