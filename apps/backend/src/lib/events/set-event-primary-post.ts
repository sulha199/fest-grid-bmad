import { and, eq, inArray, sql } from 'drizzle-orm';
import { events, eventPosts, eventSlugAliases, schedules, posts, corrections, calendarAdditions } from '@festgrid/database';
import { db } from '../../db/client.js';
import { isUnfilledValue, LOCATION_NOT_SPECIFIED, RACE_PACK_NEVER_WRITTEN_FIELDS, normalizeLocationText, readStoredEventTiers, unionEventTiers } from '@festgrid/domain/events';
import type { EventInsertValues, ScheduleInsertValues, ProposedEventCorrection } from '@festgrid/domain/events';
import { isOrganizerAuthoredPost } from '../posts/is-organizer-authored-post.js';
import { activeOnly } from '@festgrid/graphql-select';
import { DATE_PRECISIONS } from '@festgrid/shared-types';
import { gainedFirstDayRowFromMonth, readHasDisplayedDayRow } from './event-notification-eligibility.js';
import { findScheduleByStartDate } from './schedule-date-match.js';
import { deleteRegistrationPhonesNotListed, unionRegistrationOptions } from './registration-options.js';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';
import type { PhoneRegistrationOptionDraft, RegistrationOptionDraft } from '@festgrid/domain/events';

/**
 * AD-30 Rule 2's "drift guard" -- a single backend module owns every write to `events.postId`.
 * `insertEventWithPrimaryPost` and `setEventPrimaryPost` below are, together, the only two call
 * sites in the codebase allowed to write `postId` into an `events` insert or update, enforced by
 * `apps/backend/src/schema/events-postid-write-ratchet.test.ts` (AC3/Task 8).
 *
 * Both functions take an injected `executor` so a caller can compose either one inside its own
 * larger transaction (required by AC4/Task 7, where promotion must run in the same transaction as
 * the eventual post delete). There is no prior precedent in this codebase for a shared helper
 * accepting an injected transaction client -- `Pick<typeof db, ...>` is a pragmatic, minimal-
 * surface typing choice that works against both the module-level `db` and a real `tx` from
 * `db.transaction(async (tx) => ...)`.
 */
export type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;

type EventInsertRow = typeof events.$inferInsert;
type EventRow = typeof events.$inferSelect;

/**
 * Inserts a new `events` row and, when it carries a non-null `postId`, the matching `event_posts`
 * link row -- in one call, so the two tables can never drift apart. The conflict target is the
 * composite `(postId, extractionOrdinal)` unique (not `postId` alone, AD-30 Rule 1/3) -- a hit
 * means "this item is already represented" and is treated as an idempotent skip, never a failure,
 * matching `processIngestionJob`'s existing observable contract.
 *
 * `extractionOrdinal` defaults to `0` at this DB-write boundary when `values.postId` is set and
 * no ordinal was supplied -- correct for every ingestion caller today, since real per-event
 * ordinal plumbing (`ExtractedEventMessage`/`EventInsertValues`) is Story 3.6t's scope, not this
 * one's (see this story's Dev Notes).
 *
 * Returns the inserted row, or `null` when `onConflictDoNothing` skipped the insert.
 */
export async function insertEventWithPrimaryPost(
  executor: DbExecutor,
  values: EventInsertRow
): Promise<EventRow | null> {
  const extractionOrdinal =
    values.postId != null ? (values.extractionOrdinal ?? 0) : (values.extractionOrdinal ?? null);

  const insertedRows = await executor
    .insert(events)
    .values({ ...values, extractionOrdinal })
    .onConflictDoNothing({ target: [events.postId, events.extractionOrdinal] })
    .returning();

  if (insertedRows.length === 0) {
    return null;
  }

  const insertedEvent = insertedRows[0];

  if (insertedEvent.postId != null) {
    await executor
      .insert(eventPosts)
      .values({
        eventId: insertedEvent.id,
        postId: insertedEvent.postId,
        extractionOrdinal: insertedEvent.extractionOrdinal ?? 0,
      })
      .onConflictDoNothing();
  }

  return insertedEvent;
}

export interface SetEventPrimaryPostParams {
  eventId: string;
  postId: string | null;
  extractionOrdinal: number | null;
}

/**
 * Updates an existing event's primary-post pointer (used by the deletion-triggered promotion
 * path -- Task 7 -- and, later, Story 3.6v's match-driven promotion) and upserts the matching
 * `event_posts` row. The `event_posts` upsert uses a bare `onConflictDoNothing()` scoped to the
 * `(event_id, post_id)` primary key, since a promotion target may already have a manually-created
 * link row (in which case the caller is expected to have already resolved the correct ordinal to
 * pass here -- this function does not re-derive it).
 *
 * Re-slugging and alias recording (AD-16 Rules 10-11) are deliberately NOT wired in here -- this
 * bare primitive is used by the deletion-triggered promotion path (Task 7, Story 3.6r), which
 * has no re-slug need. `enrichAndPromoteEvent` below (Story 3.6v) is the full promotion +
 * enrichment + re-slug write that this function's own prior doc comment deferred to.
 */
export async function setEventPrimaryPost(executor: DbExecutor, params: SetEventPrimaryPostParams): Promise<void> {
  await executor
    .update(events)
    .set({ postId: params.postId, extractionOrdinal: params.extractionOrdinal })
    .where(eq(events.id, params.eventId));

  if (params.postId != null) {
    await executor
      .insert(eventPosts)
      .values({
        eventId: params.eventId,
        postId: params.postId,
        extractionOrdinal: params.extractionOrdinal,
      })
      .onConflictDoNothing();
  }
}

/**
 * Parking ordinals for a re-numbering (the moderator re-extract Apply, AD-40). `events` has a CHECK
 * (`events_post_id_extraction_ordinal_check`): a non-null `post_id` needs a non-null ordinal, so an
 * event cannot be parked at `NULL`; it is parked at one of these instead. Far above any real ordinal
 * (a post is capped at ~10 events) and inside `smallint`.
 */
export const PARKED_ORDINAL_BASE = 30_000;

/**
 * Moves one event's `(post, extraction_ordinal)` slot: the `event_posts` row and, when this post is
 * the event's primary, `events.extraction_ordinal`, in one call, so the two tables stay consistent
 * (the check below). Both are unique on `(post_id, extraction_ordinal)`, so a re-numbering that could
 * collide with a sibling's slot first parks each moving event at a distinct `PARKED_ORDINAL_BASE + n`
 * and then sets the real ordinals.
 */
export async function setEventPostOrdinal(
  executor: DbExecutor,
  params: { eventId: string; postId: string; extractionOrdinal: number }
): Promise<void> {
  await executor
    .update(eventPosts)
    .set({ extractionOrdinal: params.extractionOrdinal })
    .where(and(eq(eventPosts.eventId, params.eventId), eq(eventPosts.postId, params.postId)));

  // Only the primary post's ordinal lives on the event row itself.
  await executor
    .update(events)
    .set({ extractionOrdinal: params.extractionOrdinal })
    .where(and(eq(events.id, params.eventId), eq(events.postId, params.postId)));
}

/**
 * AD-30 Rule 2's consistency check: every non-null `events.postId` must have a matching
 * `event_posts` row with an equal `extractionOrdinal`. Returns the list of offending event ids
 * (empty when consistent) -- a direct query, not a DB-level constraint, since Drizzle cannot
 * express a deferrable composite FK across the two tables.
 */
export async function findEventsInconsistentWithEventPosts(executor: DbExecutor): Promise<string[]> {
  const rows = await executor.execute(sql`
    SELECT e.id
    FROM events e
    WHERE e.post_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM event_posts ep
        WHERE ep.event_id = e.id
          AND ep.post_id = e.post_id
          AND ep.extraction_ordinal IS NOT DISTINCT FROM e.extraction_ordinal
      )
  `);
  return (rows as unknown as Array<{ id: string }>).map((r) => r.id);
}

type ScheduleRow = typeof schedules.$inferSelect;

export interface EnrichAndPromoteResult {
  event: EventRow;
  /** True only when primary selection just flipped the event from not-organizer-authored to
   * organizer-authored (AC7) -- drives whether `processIngestionJob` calls `notifyNewEvent`. */
  becameOrganizerAuthored: boolean;
  /** Story 11.33: the event was month-only before this write (a `month` row, no displayed `day` row) and has a displayed `day` row after it (the second notification trigger). */
  gainedFirstDisplayedDayRow: boolean;
}

/** Fields of `events` this story's enrichment pass may overwrite from a new extraction -- a
 * fixed, known list (never `proposedData`'s own `schedules` key, which the schedule-merge step
 * below handles separately, scoped per-schedule). */
const ENRICHABLE_EVENT_FIELDS = [
  'eventName',
  'types',
  'categories',
  'location',
  'organizerName',
  'contactInfo',
  'description',
  'links',
  // Story 11.4 (AC 10): the facts and post-extraction results enrich like the fields above (a new non-null value replaces unless a
  // correction named the field; additive only fills). `eventTiers` is NOT here: it is unioned by label (see `mergeEventTiers`).
  'prizes',
  'promos',
  'inclusions',
  'isFree',
  'coreEventName',
  'activityType',
  'registrationAudience',
  'participationMode',
] as const satisfies readonly (keyof EventInsertValues)[];

/**
 * Location keywords belong to the location TEXT, so enrichment moves them with it. Returns the value to write, or `undefined` to
 * leave the column alone:
 * - the text is being replaced by a different one: the new extraction's keywords, or null (never the old ones next to new text);
 * - the text stays (protected, additive, or the same string again): the new keywords are taken only when the new extraction
 *   says the same text (they describe it), and a repeat that omits them (the model is not deterministic) keeps the old ones;
 *   additive only fills keywords that are still empty.
 */
function resolveKeywordsPatch(args: {
  currentText: string | null | undefined;
  newText: string | null | undefined;
  /** What the text column is being set to; undefined when it is not part of the patch. */
  patchedText: string | null | undefined;
  currentKeywords: string[] | null | undefined;
  newKeywords: string[] | null | undefined;
  additive: boolean;
}): string[] | null | undefined {
  // The same place respelled (case, spacing) is not a replaced text: its keywords still describe it.
  const sameText = (a: string | null | undefined, b: string | null | undefined) => normalizeLocationText(a) === normalizeLocationText(b);
  const textReplaced = args.patchedText !== undefined && !sameText(args.patchedText, args.currentText);
  if (textReplaced) return args.newKeywords ?? null;
  if (!sameText(args.newText, args.currentText)) return undefined;
  if (!args.newKeywords) return undefined;
  if (args.additive && args.currentKeywords && args.currentKeywords.length > 0) return undefined;
  return args.newKeywords;
}

/** `events.location` is NOT NULL, so an unknown location is stored as this placeholder, not null. */
const UNFILLED_PLACEHOLDERS: Partial<Record<(typeof ENRICHABLE_EVENT_FIELDS)[number], readonly string[]>> = {
  location: [LOCATION_NOT_SPECIFIED],
};

/** Stage sources a new model stage may replace (owner answer 2026-12-14). A `moderator` stage is never replaced. */
const REPLACEABLE_STAGE_SOURCES: readonly string[] = ['default', 'model', 'rule_v2'];

/**
 * Story 11.4 (AC 8, 19): the stage patch for a matched stored schedule row, or `null` for none. The new schedule carries a stage only while
 * the stage switch is on; with it off (no stage on the new row) nothing is patched here. `moderator` is never replaced; an additive link (a
 * stub repeat) replaces only a `default` source; otherwise `default`, `model` and `rule_v2` give way to the new stage.
 */
function resolveStagePatch(
  stored: { stage: string; stageSource: string },
  incoming: { stage?: string; stageSource?: string },
  additive: boolean
): { stage: string; stageSource: string } | null {
  if (incoming.stage === undefined || incoming.stageSource === undefined) return null;
  if (stored.stageSource === 'moderator') return null;
  if (additive ? stored.stageSource !== 'default' : !REPLACEABLE_STAGE_SOURCES.includes(stored.stageSource)) return null;
  if (stored.stage === incoming.stage && stored.stageSource === incoming.stageSource) return null;
  return { stage: incoming.stage, stageSource: incoming.stageSource };
}

export interface EnrichOptions {
  /**
   * AD-30 Rule 7 (2026-10-25), stub repeat: the link only ADDS. Event and schedule fields take the
   * new value only where the existing one is unfilled, and a schedule the new post omits is kept.
   * The default (false) is the organizer-authoritative behavior: the new post overwrites and prunes.
   */
  additive?: boolean;
  /**
   * Story 12.1 (AD-55): the registration options the new extraction picked. They are UNIONED into the event's existing ones (never deleted,
   * never overwriting a better one), unless an applied correction named `links` (the same protection `links` has). Absent = none.
   */
  registrationOptions?: RegistrationOptionDraft[];
  /**
   * Story 12.8 (AC 8): set only by the moderator re-extract Apply when it re-detected the event's phones from a stored caption: the event's
   * `CAPTION` phone options that `registrationOptions` no longer lists are hard-deleted ("a re-extract no longer finds it"). Never set
   * without a stored caption or for a multi-event post: those leave the phone options exactly as they are.
   */
  replaceCaptionPhones?: boolean;
  /**
   * Story 11.10 (owner answer 2026-12-16): the new post is a race-pack pickup linked to its main event. The write is additive (fills empty
   * fields only, never overwrites, never deletes a schedule), NEVER promotes the new post to primary (no re-slug, no alias; the post is only
   * linked), adds the pickup's schedules as non-main rows, and never writes `RACE_PACK_NEVER_WRITTEN_FIELDS` or the location keywords, even
   * when empty on the main event. It still unions registration options and tiers (Story 12.1 path) and skips fields a correction named.
   */
  racePackLink?: boolean;
}

function hasCompleteDateAndLocation(s: { eventStartDate?: string | null; location?: string | null }): boolean {
  return Boolean(s.eventStartDate) && Boolean(s.location);
}

/**
 * AC2/AD-30 Rule 7's primary-post selection order, evaluated in this exact order: (1) organizer-
 * authored beats roundup/aggregator/curator-sourced; (2) more schedules with a complete date AND
 * location; (3) earlier post (`publishedAt` ascending); (4) lower post id (deterministic
 * tie-break). Returns `true` when the NEW post wins (should become primary).
 */
async function shouldNewPostBecomePrimary(
  executor: DbExecutor,
  currentPrimaryPostId: string | null,
  currentSchedules: ScheduleRow[],
  newPostId: string,
  newSchedules: ScheduleInsertValues[]
): Promise<boolean> {
  if (currentPrimaryPostId === null) {
    return true; // no current primary at all -- the new post trivially wins
  }

  const [currentIsOrganizerAuthored, newIsOrganizerAuthored] = await Promise.all([
    isOrganizerAuthoredPost(currentPrimaryPostId, executor),
    isOrganizerAuthoredPost(newPostId, executor),
  ]);
  if (currentIsOrganizerAuthored !== newIsOrganizerAuthored) {
    return newIsOrganizerAuthored;
  }

  const currentCompleteness = currentSchedules.filter(hasCompleteDateAndLocation).length;
  const newCompleteness = newSchedules.filter(hasCompleteDateAndLocation).length;
  if (currentCompleteness !== newCompleteness) {
    return newCompleteness > currentCompleteness;
  }

  const [currentPostRow] = await executor.select({ publishedAt: posts.publishedAt }).from(posts).where(eq(posts.id, currentPrimaryPostId)).limit(1);
  const [newPostRow] = await executor.select({ publishedAt: posts.publishedAt }).from(posts).where(eq(posts.id, newPostId)).limit(1);
  if (currentPostRow && newPostRow) {
    const currentTime = currentPostRow.publishedAt.getTime();
    const newTime = newPostRow.publishedAt.getTime();
    if (currentTime !== newTime) {
      return newTime < currentTime; // earlier wins
    }
  }

  return newPostId < currentPrimaryPostId; // deterministic tie-break
}

export interface ProtectedFields {
  /** Top-level `events` column names (never `'schedules'`) protected by an applied correction. */
  event: Set<string>;
  /** Per-schedule protected field names, keyed by the schedule row id a correction named. */
  byScheduleId: Map<string, Set<string>>;
  /** Field names a schedule entry WITHOUT an `id` named (Story 11.16: not scoped to a row, so only a reader that protects a whole event uses it). */
  unscoped: Set<string>;
  /** An applied correction whose `proposedData` could not be read as an object: what it named is unknown (Story 11.16: a reader that protects a whole event treats it as naming everything). */
  unreadable: boolean;
}

/** `proposedData` in either stored form: a real jsonb object, or the double-encoded string the application's drizzle path writes. `null` = not an object. */
function proposedDataOf(raw: unknown): ProposedEventCorrection | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as ProposedEventCorrection) : null;
}

/**
 * AC4's field-protection sets, computed from a single `corrections` read: every top-level
 * `events` column name named as a key in any `applied` correction's `proposedData` for this
 * event (enrichment must never overwrite these -- they are left for moderation exactly as an
 * unmatched correction would be), plus the equivalent per-schedule map for
 * `proposedData.schedules` entries. A schedule-correction entry with no `id` cannot be
 * confidently scoped to one row and is skipped (a documented scope limit -- `id` is already
 * optional on `ProposedScheduleCorrection` precisely because not every correction names one).
 */
export async function getProtectedFields(executor: DbExecutor, eventId: string): Promise<ProtectedFields> {
  const rows = await executor
    .select({ proposedData: corrections.proposedData })
    .from(corrections)
    .where(and(eq(corrections.eventId, eventId), eq(corrections.status, 'applied')));

  const event = new Set<string>();
  const byScheduleId = new Map<string, Set<string>>();
  const unscoped = new Set<string>();
  let unreadable = false;

  for (const row of rows) {
    const proposed = proposedDataOf(row.proposedData);
    if (!proposed) {
      unreadable = true;
      continue;
    }
    for (const key of Object.keys(proposed)) {
      if (key !== 'schedules') {
        event.add(key);
      }
    }
    for (const scheduleCorrection of Array.isArray(proposed.schedules) ? proposed.schedules : []) {
      // A null or non-object entry names nothing; it must not stop the read of the others.
      if (scheduleCorrection === null || typeof scheduleCorrection !== 'object') continue;
      if (!scheduleCorrection.id) {
        for (const key of Object.keys(scheduleCorrection)) unscoped.add(key);
        continue;
      }
      const existing = byScheduleId.get(scheduleCorrection.id) ?? new Set<string>();
      for (const key of Object.keys(scheduleCorrection)) {
        if (key !== 'id') existing.add(key);
      }
      byScheduleId.set(scheduleCorrection.id, existing);
    }
  }

  return { event, byScheduleId, unscoped, unreadable };
}

/** Story 11.10 (review): schedule fields about the place; a race-pack pickup never fills them on a schedule the main event already holds. */
const RACE_PACK_SCHEDULE_PLACE_FIELDS: ReadonlySet<string> = new Set(['location', 'locationDetails', 'latitude', 'longitude', 'timezone', 'timezoneStatus']);

/**
 * AC4's schedule merge: an existing candidate schedule with the same `eventStartDate` as a new
 * schedule (and the same `datePrecision`, Story 11.33: the precision is never patched, a stored `month` row stays `month`) is updated in
 * place (respecting per-field correction protection); a new schedule with
 * no date match is inserted. A candidate schedule absent from the new extraction is deleted --
 * UNLESS a `calendar_additions` row still references it (AD-30 Rule 9), in which case it is left
 * untouched (orphaned but never deleted).
 */
async function mergeSchedules(
  executor: DbExecutor,
  eventId: string,
  currentSchedules: ScheduleRow[],
  newSchedules: ScheduleInsertValues[],
  protectedFieldsByScheduleId: Map<string, Set<string>>,
  additive = false,
  racePackLink = false
): Promise<void> {
  const matchedCurrentIds = new Set<string>();

  for (const newSchedule of newSchedules) {
    const match = findScheduleByStartDate(currentSchedules, newSchedule.eventStartDate, newSchedule.datePrecision ?? DATE_PRECISIONS[0], matchedCurrentIds);

    if (!match) {
      // A brand-new schedule inserted during enrichment is never auto-promoted to main --
      // `isMainSchedule` is a structural/application concern, not extracted data, and the
      // event's existing main schedule (if any) already satisfies the one-main-per-event
      // partial unique index (idx_schedules_one_main_per_event); blindly carrying over the new
      // extraction's own isMainSchedule flag here would violate it whenever the event already
      // has an (unmatched, orphaned-but-undeleted) main schedule.
      // Story 11.10 (owner answer 2026-12-16): a date a race-pack pickup adds is a preparation date, whatever stage the message carried
      // (absent with the stage switch off, or `event`): an `event` row would let `computeDisplayFlags` make the pickup the main row and
      // the display date, and the race day must stay both. The pickup's stage is a `default` source: only the rule decided it.
      const pickupStage =
        racePackLink && (newSchedule.stage == null || newSchedule.stage === 'event')
          ? ({ stage: 'preparation', stageSource: 'default' } as const)
          : {};
      await executor.insert(schedules).values({ ...newSchedule, ...pickupStage, eventId, isMainSchedule: false });
      continue;
    }

    matchedCurrentIds.add(match.id);
    const protectedFields = protectedFieldsByScheduleId.get(match.id) ?? new Set<string>();
    const patch: Partial<ScheduleRow> = {};
    // isMainSchedule is deliberately excluded from the enrichable set for the same reason as
    // the insert-path above -- which schedule is "main" is never re-derived by a merge.
    const candidates: Array<[string, unknown]> = [
      ['eventEndDate', newSchedule.eventEndDate],
      ['eventStartTime', newSchedule.eventStartTime],
      ['eventEndTime', newSchedule.eventEndTime],
      ['title', newSchedule.title],
      ['performers', newSchedule.performers],
      ['location', newSchedule.location],
      ['ticketPrice', newSchedule.ticketPrice],
      ['locationDetails', newSchedule.locationDetails],
      ['latitude', newSchedule.latitude],
      ['longitude', newSchedule.longitude],
      ['timezone', newSchedule.timezone],
      ['timezoneStatus', newSchedule.timezoneStatus],
      ['applicableDaysOfWeek', newSchedule.applicableDaysOfWeek],
    ];
    for (const [field, value] of candidates) {
      if (protectedFields.has(field)) continue;
      // Story 11.10 (review): a pickup dated on a day the main event already has a schedule is not the place for the pickup's venue:
      // the race day keeps its own location and coordinates, the same rule as the event-level `location` exclusion.
      if (racePackLink && RACE_PACK_SCHEDULE_PLACE_FIELDS.has(field)) continue;
      if (value === null || value === undefined) continue;
      // Additive (stub repeat): a filled value is never overwritten.
      if (additive && !isUnfilledValue((match as Record<string, unknown>)[field])) continue;
      (patch as Record<string, unknown>)[field] = value;
    }
    // How the coordinates were found follows the coordinates: replaced together, left alone when `locationDetails` is protected or
    // kept (a lookup that found nothing, or was skipped, leaves the stored details and their resolution as they are).
    if ('locationDetails' in patch) patch.locationResolution = newSchedule.locationResolution ?? null;
    // Story 11.4 (AC 8): the stage and its source move together, under the moderator-protection rule.
    // A pickup never changes the stage of a schedule the main event already holds (the race day stays the race day).
    const stagePatch = racePackLink ? null : resolveStagePatch(match, newSchedule, additive);
    if (stagePatch) Object.assign(patch, stagePatch);
    // Same rule as the event-level keywords: they follow the schedule's location text, whichever way it went.
    const scheduleKeywords = racePackLink ? undefined : resolveKeywordsPatch({
      currentText: match.location,
      newText: newSchedule.location,
      patchedText: 'location' in patch ? (patch.location as string | null) : undefined,
      currentKeywords: match.locationKeywords,
      newKeywords: newSchedule.locationKeywords,
      additive,
    });
    if (scheduleKeywords !== undefined) patch.locationKeywords = scheduleKeywords;
    if (Object.keys(patch).length > 0) {
      await executor.update(schedules).set(patch).where(eq(schedules.id, match.id));
    }
  }

  // Additive (stub repeat): a thin repost that omits a schedule must not erase it.
  if (additive) return;

  // Story 11.33 (review round, owner 2026-12-24, "protect the confirmed date"): a post that names only a month (every new row is a
  // `month` row) never deletes a stored `day` row. A post with a `day` row still replaces a stored `month` row it does not mention,
  // as it replaces day rows it does not mention.
  const postNamesOnlyMonths = newSchedules.length > 0 && newSchedules.every((s) => (s.datePrecision ?? DATE_PRECISIONS[0]) !== DATE_PRECISIONS[0]);
  const unmatchedCurrent = currentSchedules.filter(
    (s) => !matchedCurrentIds.has(s.id) && !(postNamesOnlyMonths && s.datePrecision === DATE_PRECISIONS[0])
  );
  if (unmatchedCurrent.length === 0) return;

  const unmatchedIds = unmatchedCurrent.map((s) => s.id);
  const referencedRows = await executor
    .select({ scheduleId: calendarAdditions.scheduleId })
    .from(calendarAdditions)
    .where(and(inArray(calendarAdditions.scheduleId, unmatchedIds), activeOnly(calendarAdditions)));
  const referencedIds = new Set(referencedRows.map((r) => r.scheduleId));

  const deletableIds = unmatchedIds.filter((id) => !referencedIds.has(id));
  if (deletableIds.length > 0) {
    await executor.delete(schedules).where(inArray(schedules.id, deletableIds));
  }
}

/**
 * Re-keys `event` from its current `slug` to `newSlug`, recording the old slug as a permanent
 * `event_slug_aliases` row so an already-shared/bookmarked old link keeps resolving (AD-16 Rule
 * 10/AD-30 Rule 2). Extracted (Story 3.22, Task 2) out of `enrichAndPromoteEvent`'s inline
 * primary-post-promotion re-slug block so this exact "record an alias, handle the R-O-R
 * exception, swap the canonical slug" write logic has exactly one implementation -- Story 3.22's
 * legacy-event-slugs backfill script is the second caller, re-keying events for a different
 * trigger (identity healing of an old post, not a new primary-post promotion) but needing the
 * identical write behavior. Behavior-preserving: `enrichAndPromoteEvent`'s own re-slug/R-O-R test
 * cases in `set-event-primary-post.test.ts` are unchanged and must stay green.
 *
 * Takes the minimal `{ id, slug }` shape (not the full `EventRow`) so a caller with a narrower
 * select (e.g. the backfill script's own event query) doesn't need to fetch every `events` column
 * just to call this.
 */
export async function reslugEventAndRecordAlias(
  executor: DbExecutor,
  event: { id: string; slug: string },
  newSlug: string
): Promise<void> {
  // Normal step: record the event's current (pre-change) slug as a permanent alias -- skip
  // only if that exact row somehow already exists (a plain duplicate-insert guard, distinct
  // from the R-O-R exception below, which concerns the NEW slug, not this one).
  const [existingAliasForOldSlug] = await executor
    .select()
    .from(eventSlugAliases)
    .where(eq(eventSlugAliases.slug, event.slug))
    .limit(1);
  if (!existingAliasForOldSlug) {
    await executor.insert(eventSlugAliases).values({ slug: event.slug, eventId: event.id });
  }

  // AD-16 Rule 10 R-O-R exception: the slug we're moving TO already exists as an alias
  // pointing at THIS same event (a primary reverting to a post it held before) -- that
  // alias row is now redundant (the slug is becoming canonical/primary again), so delete it
  // instead of leaving a stale alias that points an already-canonical slug at itself.
  const [existingAliasForNewSlug] = await executor
    .select()
    .from(eventSlugAliases)
    .where(eq(eventSlugAliases.slug, newSlug))
    .limit(1);
  if (existingAliasForNewSlug && existingAliasForNewSlug.eventId === event.id) {
    await executor.delete(eventSlugAliases).where(eq(eventSlugAliases.id, existingAliasForNewSlug.id));
  }

  await executor.update(events).set({ slug: newSlug }).where(eq(events.id, event.id));
}

/**
 * AC2/AC4/AC5/AC7/AC9 -- the full promotion + enrichment-in-place write, extending
 * `setEventPrimaryPost` above into the work its own doc comment deferred to this story. Called
 * by `processIngestionJob` (Task 4) on a 'high'-confidence match instead of
 * `insertEventWithPrimaryPost`.
 *
 * `newEvent.slug` is reused as-is (never recomputed here): `buildEventInsertValues()` already
 * calls the platform-prefixed slug builder with the exact same inputs (the new post's identity +
 * extraction ordinal) before this function is ever reached, so recomputing it here would be the
 * exact duplicate work the domain layer's own "reuse, do not duplicate" rule warns against. When
 * `newEvent.slug` is absent (no resolvable platform post for the new post), no re-slug happens --
 * the candidate's existing slug is left unchanged, matching `buildEventInsertValues()`'s own
 * "omit the key, let the legacy default stand" convention for that same case.
 */
export async function enrichAndPromoteEvent(
  executor: DbExecutor,
  candidateEvent: EventRow,
  newEvent: EventInsertValues,
  newSchedules: ScheduleInsertValues[],
  newPostId: string,
  newExtractionOrdinal: number | null,
  options: EnrichOptions = {}
): Promise<EnrichAndPromoteResult> {
  const racePackLink = options.racePackLink === true;
  const additive = options.additive === true || racePackLink;
  const previousOrganizerAuthored = candidateEvent.postId
    ? await isOrganizerAuthoredPost(candidateEvent.postId, executor)
    : false;

  const currentSchedules = await executor.select().from(schedules).where(eq(schedules.eventId, candidateEvent.id));

  // A race-pack pickup never takes the primary post of the main event it joins (skip the ordering entirely).
  const shouldPromote = racePackLink
    ? false
    : await shouldNewPostBecomePrimary(executor, candidateEvent.postId, currentSchedules, newPostId, newSchedules);

  // Field-level enrichment (AC4) -- every other field takes the new extraction's value when
  // non-null; a field named by an applied correction is skipped (candidate's value wins).
  const protectedFields = await getProtectedFields(executor, candidateEvent.id);
  const eventPatch: Record<string, unknown> = {};
  for (const field of ENRICHABLE_EVENT_FIELDS) {
    if (protectedFields.event.has(field)) continue;
    if (racePackLink && (RACE_PACK_NEVER_WRITTEN_FIELDS as readonly string[]).includes(field)) continue;
    const value = newEvent[field];
    if (value === null || value === undefined) continue;
    // Additive (stub repeat): fill only a field the candidate has not filled; an incoming placeholder
    // ("Location not specified") never fills anything.
    if (additive) {
      const candidateValue = (candidateEvent as Record<string, unknown>)[field];
      if (!isUnfilledValue(candidateValue, UNFILLED_PLACEHOLDERS[field]) || isUnfilledValue(value, UNFILLED_PLACEHOLDERS[field])) continue;
    }
    eventPatch[field] = value;
  }
  // The location keywords belong to the location text, which a pickup never writes, so they are left alone too.
  const eventKeywords = racePackLink ? undefined : resolveKeywordsPatch({
    currentText: candidateEvent.location,
    newText: newEvent.location,
    patchedText: 'location' in eventPatch ? (eventPatch.location as string) : undefined,
    currentKeywords: candidateEvent.locationKeywords,
    newKeywords: newEvent.locationKeywords,
    additive: !!additive,
  });
  if (eventKeywords !== undefined) eventPatch.locationKeywords = eventKeywords;
  // Story 11.4 (AC 10, gate item 7): tiers are unioned by case-insensitive label, the stored price wins, a correction that named
  // `eventTiers` is respected; additive adds only labels that are missing (the union rule is the same). One new tier never removes any.
  if (!protectedFields.event.has('eventTiers') && newEvent.eventTiers && newEvent.eventTiers.length > 0) {
    const stored = readStoredEventTiers(candidateEvent.eventTiers);
    const merged = unionEventTiers(stored, newEvent.eventTiers);
    if (merged && JSON.stringify(merged) !== JSON.stringify(stored)) eventPatch.eventTiers = merged;
  }
  if (Object.keys(eventPatch).length > 0) {
    await executor.update(events).set(eventPatch).where(eq(events.id, candidateEvent.id));
  }

  if (shouldPromote) {
    // Re-slug + alias (AC5) -- only on an actual primary-post change, and only in the same
    // transaction as the pointer change below.
    if (newEvent.slug && newEvent.slug !== candidateEvent.slug) {
      await reslugEventAndRecordAlias(executor, candidateEvent, newEvent.slug);
    }

    // The same transaction as the pointer change (AD-30 Rule 2's single-writer primitive).
    await setEventPrimaryPost(executor, {
      eventId: candidateEvent.id,
      postId: newPostId,
      extractionOrdinal: newExtractionOrdinal,
    });
  } else {
    // Enrichment-only: the event still always gains the new post's link (no re-slug, no
    // pointer change) -- setEventPrimaryPost is not called in this branch, so insert directly.
    await executor
      .insert(eventPosts)
      .values({ eventId: candidateEvent.id, postId: newPostId, extractionOrdinal: newExtractionOrdinal })
      .onConflictDoNothing();
  }

  // Story 12.1: registration options union (never `events.links`'s overwrite). Skipped when a correction named `links` (the same protection
  // `links` has) and on an additive enrich (a stub repeat): that path leaves `events.links` alone by design, so it must not put a link from a
  // thin repost into the future call-to-action bar either (PR review of Story 12.1, the Q3b reasoning).
  // A race-pack link is additive too but still unions them (owner answer 2026-12-16): the pickup's options only ever add.
  // Story 12.8: a phone draft follows the same additive rule but NOT the `links` protection (a correction names no phone); the link drafts
  // keep both. `replaceCaptionPhones` (the moderator re-extract Apply only, AC 8) then deletes the CAPTION phone options this run no longer found.
  const phoneDrafts = (options.registrationOptions ?? []).filter((draft): draft is PhoneRegistrationOptionDraft => draft.url === null);
  const linkDrafts = (options.registrationOptions ?? []).filter((draft) => draft.url !== null);
  if (!additive || racePackLink) {
    await unionRegistrationOptions(executor, candidateEvent.id, protectedFields.event.has('links') ? phoneDrafts : [...linkDrafts, ...phoneDrafts]);
  }
  if (options.replaceCaptionPhones) {
    await deleteRegistrationPhonesNotListed(
      executor,
      candidateEvent.id,
      phoneDrafts.map((draft) => ({ type: draft.type, phoneE164: draft.phoneE164 }))
    );
  }

  // Schedule merge (AC4), using the pre-enrichment snapshot fetched above.
  await mergeSchedules(executor, candidateEvent.id, currentSchedules, newSchedules, protectedFields.byScheduleId, additive, racePackLink);

  // Story 11.13 (AD-58 Rule 2): the schedules and facts changed, so the flags, the main row and the highlight are derived again.
  await refreshEventDerivedFields(executor, candidateEvent.id);

  const [updatedEvent] = await executor.select().from(events).where(eq(events.id, candidateEvent.id)).limit(1);

  const becameOrganizerAuthored =
    shouldPromote && !previousOrganizerAuthored && (await isOrganizerAuthoredPost(newPostId, executor));

  // Story 11.33: the transition is read from the pre-write snapshot and the refreshed rows. `currentSchedules` flags are the stored ones.
  const gainedFirstDisplayedDayRow = gainedFirstDayRowFromMonth(currentSchedules, await readHasDisplayedDayRow(executor, candidateEvent.id));

  return { event: updatedEvent, becameOrganizerAuthored, gainedFirstDisplayedDayRow };
}
