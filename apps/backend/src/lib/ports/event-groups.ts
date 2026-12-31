/*
 * The event group port: the only path by which the production pipeline derives a series key or plans which group an event joins.
 *
 * Data in, data out, and async, so another implementation can be put behind it (also one across a network) without touching the callers.
 * The in-process implementation is the pure functions of `@festgrid/domain`. The candidate queries and the writes stay with the caller.
 * Both calls are made while the caller holds the group write lock, so the series keys take an array. Guarded by
 * ports-single-import.ratchet.test.ts.
 */
import {
  buildSeriesKey,
  planGroupAssignment,
  type EventGroupDetectorInstants,
  type GroupCandidate,
  type GroupEventFacts,
  type GroupPlan,
} from '@festgrid/domain/events';

export interface EventGroupsPort {
  /** The series key of each event name, `''` when a name has none. Each answer is at the index of its name. */
  seriesKeys(names: readonly string[]): Promise<string[]>;
  /** What to do with one event, given the candidates the caller fetched. */
  planGroup(event: GroupEventFacts, candidates: GroupCandidate[], instants: EventGroupDetectorInstants): Promise<GroupPlan>;
}

export const eventGroupsPort: EventGroupsPort = {
  async seriesKeys(names) {
    return names.map((name) => buildSeriesKey(name));
  },
  async planGroup(event, candidates, instants) {
    return planGroupAssignment(event, candidates, instants);
  },
};
