/*
 * Story 11.2 (AC 16): the facts of an extracted event through the production path with no database: `transformGeminiResponseToEventInfo` ->
 * `buildEventInsertValues` -> `buildHighlightFacts` -> `composeHighlightEntries`. The stored-shaped rows come from the shared helper
 * `buildStoredRowsForExtraction` (the moderator preview uses it too); the gate copies none of it.
 */
import { buildEventInsertValues, composeHighlightEntries, transformGeminiResponseToEventInfo, type GeminiEventPayload } from '@festgrid/domain/events';
import type { CardLine } from '@festgrid/domain/extraction-eval';
import { buildHighlightFacts, buildStoredRowsForExtraction } from '../events/event-derived-fields-input.js';

export interface DeriveCardLinesOptions {
  /** The caption: the free cue and the contact scrub read it, as in production. */
  caption: string;
  /** The stage switch: on, the model's stages are written and the highlight counts programme rows by stage (`--stage-writes`). */
  stageWrites: boolean;
}

/**
 * The card line (the first entry of the composer's ladder) of each event, in the order given, or null when the composer shows none. The
 * events are the first-look answer after the production second call has filled `eventTiers`, `coreEventName` and `activityType`.
 */
export function deriveCardLines(events: readonly GeminiEventPayload[], options: DeriveCardLinesOptions): Array<CardLine | null> {
  return events.map((event) => {
    const message = transformGeminiResponseToEventInfo(event, {
      postId: 'gate',
      sourceSocialMediaAccountId: 'gate',
      resolvedScheduleLocations: new Map(),
      sourcePostText: options.caption,
      postEventCount: events.length,
      stageWritesEnabled: options.stageWrites,
    });
    const { event: values, schedules } = buildEventInsertValues(message, null);
    const { event: stored, rows } = buildStoredRowsForExtraction(values.types, schedules, values);
    const [first] = composeHighlightEntries(buildHighlightFacts(stored, rows));
    return first ? { kind: first.kind, text: first.text } : null;
  });
}
