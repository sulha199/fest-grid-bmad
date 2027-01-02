import type { DiscoveryConfig } from './config.js';

/**
 * Story 15.1 (AD-64): the types of the pure Discovery ranking module.
 *
 * `DiscoveryCandidate` has exactly the fields the candidate loader of Story 15.4 returns, so the
 * loader fits it without mapping. Do not add or rename a field here without changing that loader.
 */

export interface DiscoveryVenue {
  latitude: number;
  longitude: number;
}

export interface DiscoveryCandidate {
  id: string;
  /** Never null; may be empty. */
  categories: string[];
  /** Never null; may be empty. */
  types: string[];
  /** The primary post's account, or null (a null account has no cap). */
  accountId: string | null;
  /** The post's full ISO 8601 time in UTC, or null. */
  postedAt: string | null;
  /** The display start date `yyyy-mm-dd` the list sorts by, or null (never "starting soon", sorts last). */
  startDate: string | null;
  datePrecision: 'day' | 'month';
  /** Only venues with both numbers. */
  venues: DiscoveryVenue[];
}

export type DiscoveryList = 'ANYTIME' | 'TODAY' | 'NEXT_7_DAYS';

/** One value per list; the keys map to the columns `anytime_ids`, `today_ids`, `next7_ids`. */
export interface DiscoveryLists<T> {
  anytime: T;
  today: T;
  next7: T;
}

export type DiscoveryBuildMode = 'USER' | 'ANONYMOUS';

export type DiscoverySignalKind = 'FAVORITE' | 'CALENDAR' | 'READ_10S' | 'READ_5S';

/** One row per favorite, calendar addition, or read of level 1 or 2. */
export interface DiscoverySignal {
  eventId: string;
  categories: string[];
  types: string[];
  kind: DiscoverySignalKind;
  /** When it happened (a favorite or calendar addition restores a lowered category). */
  at: string;
}

export interface DiscoveryNotInterested {
  eventId: string;
  categories: string[];
  markedAt: string;
}

/** A saved location of the user. */
export interface DiscoveryArea {
  latitude: number;
  longitude: number;
  radiusKm: number;
}

export interface BuildBucketInput {
  mode: DiscoveryBuildMode;
  /**
   * One candidate array per list, already visible and already inside the list's window: the
   * module writes no time filter (AD-64 rule 9).
   */
  candidates: DiscoveryLists<DiscoveryCandidate[]>;
  signals: DiscoverySignal[];
  notInterested: DiscoveryNotInterested[];
  discoveredIds: readonly string[];
  /**
   * Events the user opened at any length (history, FR156), also under 5 s: like a signal event they
   * are not demoted (FR152). Ignored for `ANONYMOUS`.
   */
  openedIds?: readonly string[];
  areas: DiscoveryArea[];
  browserLocation?: { latitude: number; longitude: number } | null;
  /** The user id; 'anonymous' for the anonymous bucket. */
  userSeed: string;
  now: Date;
  /** The viewer's zone, already resolved by `resolveViewerTimezone`. */
  timeZone: string;
  /** Ids ranked per list; default `config.maxNewIdsPerList`. A bucket build passes the capacity of the list it fills. */
  limit?: number;
  /** Default `DEFAULT_DISCOVERY_CONFIG`. */
  config?: DiscoveryConfig;
}

export type DiscoveryBuiltBy = 'DAILY' | 'ON_DEMAND' | 'INLINE';

export interface DiscoveryRowMeta {
  /** ISO 8601 time. */
  generatedAt: string;
  /** `yyyy-mm-dd`. */
  forDay: string;
  builtBy: DiscoveryBuiltBy;
  algoVersion: number;
}
