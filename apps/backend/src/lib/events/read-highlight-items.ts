import { inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { composeHighlightEntries, type HighlightEntry } from '@festgrid/domain';
import { db } from '../../db/client.js';
import { buildHighlightFacts, type StoredScheduleFacts } from './event-derived-fields-input.js';

/**
 * Story 11.13 (AD-59 Rule 1, AD-17): `Event.highlightItems`, the detail list, composed at READ time from the stored rows. One batched `IN (...)`
 * read of the events' facts and one of their schedules for the whole page, never a per-row query; the resolvers call it only when the field
 * is requested. The same stored-row reader and composer the refresh function uses, so the card text and the first item always agree.
 *
 * Story 11.25 (Task 12, decision HA): the one read returns the entries (`{ kind, text }`) and `Event.highlightItems` is derived from them, so
 * `highlightItems` and `highlightEntries` cannot disagree.
 */
export async function readHighlightEntriesForEvents(eventIds: readonly string[]): Promise<Map<string, HighlightEntry[]>> {
  const result = new Map<string, HighlightEntry[]>();
  if (eventIds.length === 0) return result;
  const ids = [...new Set(eventIds)];

  const eventRows = await db
    .select({
      id: events.id,
      types: events.types,
      activityType: events.activityType,
      prizes: events.prizes,
      promos: events.promos,
      inclusions: events.inclusions,
      isFree: events.isFree,
      registrationAudience: events.registrationAudience,
      eventTiers: events.eventTiers,
    })
    .from(events)
    .where(inArray(events.id, ids));

  const scheduleRows = await db
    .select({
      id: schedules.id,
      eventId: schedules.eventId,
      stage: schedules.stage,
      title: schedules.title,
      eventStartDate: schedules.eventStartDate,
      eventEndDate: schedules.eventEndDate,
      eventStartTime: schedules.eventStartTime,
      performers: schedules.performers,
      ticketPrice: schedules.ticketPrice,
    })
    .from(schedules)
    .where(inArray(schedules.eventId, ids));

  const byEvent = new Map<string, StoredScheduleFacts[]>();
  for (const row of scheduleRows) {
    const list = byEvent.get(row.eventId) ?? [];
    list.push(row);
    byEvent.set(row.eventId, list);
  }
  for (const event of eventRows) {
    result.set(event.id, composeHighlightEntries(buildHighlightFacts(event, byEvent.get(event.id) ?? [])));
  }
  return result;
}

/** The texts only: `Event.highlightItems`. */
export async function readHighlightItemsForEvents(eventIds: readonly string[]): Promise<Map<string, string[]>> {
  const entries = await readHighlightEntriesForEvents(eventIds);
  return new Map([...entries].map(([id, list]) => [id, list.map((entry) => entry.text)]));
}
