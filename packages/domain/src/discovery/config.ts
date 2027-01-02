import type { DiscoverySignalKind } from './types.js';

/**
 * Story 15.1 (AD-64 rule 3): every share, cap, score, window and slot order of the Discovery
 * ranking lives here. Every value is an untested start value. A change that alters the order of
 * any list bumps `DISCOVERY_ALGO_VERSION` (the golden-output test fails until it does).
 */
export const DISCOVERY_ALGO_VERSION = 2;

/** M match, S starting soon, N newly posted, X exploration, D date. */
export type BuildSlot = 'M' | 'S' | 'N' | 'X' | 'D';
/** Two sources: O the own (old) list, N the other one. */
export type MergeSlot = 'O' | 'N';
/** `rotateBySeen`: S from the events starting within `imminentDays`, R from the rest. */
export type RotationSlot = 'S' | 'R';

export interface DiscoveryConfig {
  /** Ids one ranking returns per list when the caller passes no `limit` (the next batch). */
  maxNewIdsPerList: number;
  /** The capacity of a user's stored list, and the most ids one answer carries. */
  maxListSize: number;
  /** The capacity of a list of the shared (anonymous) row. */
  maxSharedListSize: number;
  /** A stored list with no free room takes at most this many new ids per day, over all builds of that day. */
  maxNewIdsPerDayWhenFull: number;
  /** The device key of a shown event: this many leading characters of its id. */
  seenKeyLength: number;
  /** A device keeps and sends at most this many keys. */
  maxSeenKeys: number;
  /** The slot order of the shared list at read time (`rotateBySeen`). */
  rotationSlots: readonly RotationSlot[];
  /** A signed-in user with at least one counting signal (AD-64 rule 8). */
  slotsBuild: readonly BuildSlot[];
  /** A signed-in user with no counting signal (ranking example 9): date only, in area first. */
  slotsNoSignalUser: readonly BuildSlot[];
  /** The anonymous bucket (PRD FR154), exploration off. */
  slotsAnonymous: readonly BuildSlot[];
  /** `mergeBuckets`: O own, N anonymous. */
  slotsMerge: readonly MergeSlot[];
  /** `accumulateBucket` for a user: N today's build, O the previous list. */
  slotsAccumulateUser: readonly MergeSlot[];
  points: Record<DiscoverySignalKind, number>;
  startingSoonDays: number;
  /** FR152: a discovered event that starts within this many days (day precision) is not demoted. */
  imminentDays: number;
  /** The caps are checked over this many consecutive cards (the new card and the ones before it). */
  capWindowCards: number;
  accountCapPerWindow: number;
  accountCapPerList: number;
  neutralCapPerWindow: number;
  neutralCategories: readonly string[];
  lowering: {
    /** This many marks of one category ... */
    marks: number;
    /** ... within this many days lower the category ... */
    windowDays: number;
    /** ... for this many days after the last mark of that group. */
    durationDays: number;
    factor: number;
  };
  /** "In area" around the browser location; also the proximity radius of `orderByProximity`. */
  areaNearKm: number;
  staleAfterHours: number;
}

function deepFreeze<T extends object>(value: T): T {
  for (const child of Object.values(value)) {
    if (typeof child === 'object' && child !== null) deepFreeze(child);
  }
  return Object.freeze(value);
}

/** Frozen so a consumer cannot change the ranking without bumping `DISCOVERY_ALGO_VERSION`. */
export const DEFAULT_DISCOVERY_CONFIG: DiscoveryConfig = deepFreeze({
  maxNewIdsPerList: 200,
  maxListSize: 600,
  maxSharedListSize: 2000,
  maxNewIdsPerDayWhenFull: 200,
  seenKeyLength: 8,
  maxSeenKeys: 2000,
  rotationSlots: ['R', 'R', 'S', 'R', 'R', 'S', 'R', 'S', 'R', 'R'],
  slotsBuild: ['M', 'M', 'S', 'M', 'N', 'M', 'S', 'M', 'X', 'M'],
  slotsNoSignalUser: ['D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'D'],
  slotsAnonymous: ['D', 'D', 'S', 'D', 'N', 'D', 'S', 'D', 'D', 'D'],
  slotsMerge: ['O', 'N', 'O', 'N', 'N', 'O', 'N', 'O', 'N', 'N'],
  slotsAccumulateUser: ['N', 'N', 'O', 'N', 'N', 'O', 'N', 'N', 'O', 'N'],
  points: { FAVORITE: 5, CALENDAR: 5, READ_10S: 2, READ_5S: 1 },
  startingSoonDays: 7,
  imminentDays: 3,
  capWindowCards: 10,
  accountCapPerWindow: 2,
  accountCapPerList: 20,
  neutralCapPerWindow: 2,
  neutralCategories: ['HOLIDAY', 'RELIGION_AND_SPIRITUALITY'],
  lowering: { marks: 3, windowDays: 7, durationDays: 14, factor: 0.5 },
  areaNearKm: 30,
  staleAfterHours: 6,
});
