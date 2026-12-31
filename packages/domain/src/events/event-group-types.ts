/** The facts, candidates and plans of event grouping. Types only. */
import type { EventGroupKind, EventGroupSource } from './event-group-config.js';

export interface EventGroupDetectorInstants {
  activity: Date | null;
  programmeTitle: Date | null;
  seriesSameAccount: Date | null;
  seriesCrossAccount: Date | null;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The planner
// ---------------------------------------------------------------------------------------------------------------------------------

export interface GroupEventFacts {
  id: string;
  /** The account of the primary post. */
  accountId: string | null;
  eventName: string;
  coreEventName: string | null;
  seriesKey: string | null;
  activityType: string | null;
  organizerName: string | null;
  /** `'stub'` or anything else. */
  detailLevel: string | null;
  /** ISO instant. */
  createdAt: string;
  /** First and last date of the `day`-precision rows, `YYYY-MM-DD`; `null` when the event has no such row. */
  firstDate: string | null;
  lastDate: string | null;
  placeText: string | null;
  locationResolution: string | null;
  countryCode: string | null;
}

export interface GroupCandidate extends GroupEventFacts {
  detectionState: string | null;
  /** The ACTIVE group the candidate is a member of. */
  group: { id: string; kind: EventGroupKind; windowStartDate: string | null; windowEndDate: string | null } | null;
  /** The id of the ACTIVE ACTIVITY group anchored at this candidate, if any. */
  activityGroupId: string | null;
  /** `pg_trgm` `similarity` of the two series keys (cross-account fetch only). */
  similarity: number | null;
}

export type GroupPlanNoneReason =
  | 'stub'
  | 'no-day-schedule'
  | 'unsettled-country'
  | 'detector-off'
  | 'no-main-event'
  | 'no-link'
  | 'linked-group-other-kind'
  | 'older-events-wait-for-backfill';

export type GroupPlan =
  | { action: 'none'; reason: GroupPlanNoneReason }
  | { action: 'attach'; groupId: string; source: EventGroupSource }
  | {
      action: 'create';
      kind: EventGroupKind;
      source: EventGroupSource;
      confidence: number;
      name: string;
      anchorEventId: string | null;
      memberEventIds: string[];
    };
