/*
 * The event group port: the only path by which the production pipeline derives a series key or plans which group an event joins.
 *
 * Data in, data out, and async, so another implementation can be put behind it (also one across a network) without touching the callers.
 * The in-process implementation is the pure functions of `@festgrid/domain`. The candidate queries and the writes stay with the caller.
 * Both calls are made while the caller holds the group write lock, so the series keys take an array. Guarded by
 * ports-single-import.ratchet.test.ts.
 * `PORTS_MODE` can ask a remote function instead, or as well (remote.ts).
 */
import { buildSeriesKey, planGroupAssignment } from '@festgrid/domain/events';
import type { EventGroupsPort } from '@festgrid/domain/port-contract';
import { wrapPort } from './remote.js';

export type { EventGroupsPort } from '@festgrid/domain/port-contract';

export const eventGroupsPort: EventGroupsPort = wrapPort<EventGroupsPort>('eventGroups', {
  async seriesKeys(names) {
    return names.map((name) => buildSeriesKey(name));
  },
  async planGroup(event, candidates, instants) {
    return planGroupAssignment(event, candidates, instants);
  },
});
