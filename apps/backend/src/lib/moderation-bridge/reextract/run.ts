/**
 * Preview and Apply of the moderation bridge's `reextract` queue: the payload the moderator's AI session wrote from the post's images goes through the
 * same extraction schema, month handling, preview (`buildReextractionPreview`) and AD-40 Apply as the app's re-extract (the API's
 * own `applyPostReextraction` mutation, as every write of the bridge). No model is called here. Apply never deletes or notifies, and reuses the post's events by name and date.
 */
import { eq, inArray } from 'drizzle-orm';
import { eventPosts, events, manualExtractionJobs, posts, schedules } from '@festgrid/database';
import { decideIsFree } from '@festgrid/domain';
import { applyMonthPrecision, pairPostEventsToItems, repairScheduleEndDates, type GeminiEventPayload } from '@festgrid/domain/events';
import type { ProcessingJobMessage } from '@festgrid/domain/posts';
import { db } from '../../../db/client.js';
import { compileValidator } from '../../../validation/validate.js';
import { extractedEventSchema } from '../../../validation/extracted-event.schema.js';
import { buildReextractionPreview } from '../../ai-processor/build-reextraction-preview.js';
import { mutate } from '../apply.js';
import { ModerationBridgeInputError } from '../contract.js';
import { DISMISS_OUTCOMES, recordClaudeReread, type DismissOutcome } from './pending.js';

const validatePayload = compileValidator<Record<string, unknown>>(extractedEventSchema);

export interface ReextractPayload {
  events: GeminiEventPayload[];
  groupingReason?: string | null;
  postTitle?: string | null;
  /** The caption of the export, used when the post stores none (dedup and registration signals). */
  caption?: string | null;
  /** How many slides were read, for the preview's image note. */
  imagesRead?: number;
  imagesAvailable?: number;
  /** Set, with no events, when the re-read found nothing to write: the post only leaves the pending queue. */
  outcome?: DismissOutcome;
}

type PostRow = typeof posts.$inferSelect;

const APPLY = `mutation($jobId: ID!) { applyPostReextraction(jobId: $jobId) { errorCode errorMessage summary {
  groupingReason queuedForReview skippedDeleted
  reused { slug eventName ordinal } created { slug eventName ordinal }
  linkedToExisting { slug eventName } orphans { slug eventName }
} } }`;

async function loadPost(shortcode: string): Promise<PostRow> {
  const found = await db.select().from(posts).where(eq(posts.platformPostId, shortcode)).limit(2);
  if (found.length !== 1) throw new ModerationBridgeInputError(found.length === 0 ? 'no stored post has this shortcode' : 'several posts have this shortcode');
  if (found[0].extractionCursor !== null) throw new ModerationBridgeInputError('the post has a stepped extraction in flight');
  return found[0];
}

/** The errors of an invalid payload (paths and messages), or null. */
export function payloadErrors(payload: ReextractPayload): string[] | null {
  const candidate = { isEvent: true, events: structuredClone(payload.events), groupingReason: payload.groupingReason, postTitle: payload.postTitle };
  if (validatePayload(candidate) && Array.isArray(candidate.events) && candidate.events.length > 0) return null;
  const errors = (validatePayload.errors ?? []).slice(0, 10).map((e) => `${e.instancePath} ${e.message}`);
  return errors.length > 0 ? errors : ['events must be a non-empty list'];
}

/** What Apply would pair: which of the post's events each item reuses, which are new, which stay untouched. */
export async function pairWithStoredEvents(postId: string, items: GeminiEventPayload[]) {
  const links = await db
    .select({ id: events.id, eventName: events.eventName, deleted: events.deletedAt, merged: events.mergedIntoEventId })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(eq(eventPosts.postId, postId));
  const dates = links.length
    ? await db.select({ eventId: schedules.eventId, start: schedules.eventStartDate }).from(schedules).where(inArray(schedules.eventId, links.map((l) => l.id)))
    : [];
  const existing = links.map((l) => ({
    id: l.id,
    eventName: l.eventName,
    startDates: dates.filter((d) => d.eventId === l.id && d.start).map((d) => String(d.start)),
    deleted: l.deleted !== null || l.merged !== null,
  }));
  const pairing = pairPostEventsToItems(
    existing,
    items.map((event, index) => ({
      index,
      eventName: String(event.eventName),
      startDates: event.schedules.map((s) => s.eventStartDate).filter((d): d is string => Boolean(d)),
    }))
  );
  return { pairing, existing };
}

export async function previewReextraction(shortcode: string, payload: ReextractPayload) {
  const errors = payloadErrors(payload);
  if (errors) return { valid: false as const, errors };
  const post = await loadPost(shortcode);
  const caption = post.content ?? payload.caption ?? '';
  const previewEvents = repairScheduleEndDates(applyMonthPrecision(structuredClone(payload.events)).events).events;
  for (const event of previewEvents) {
    if (decideIsFree(event.isFree, caption) === null) delete event.isFree;
  }
  const message = {
    postId: post.id,
    accountId: post.accountId,
    content: caption,
    imageUrl: post.imageUrl ?? undefined,
    postUrl: post.postUrl,
    publishedAt: post.publishedAt.toISOString(),
    ownerDisplayName: post.ownerDisplayName ?? undefined,
    ownerUsername: post.ownerUsername ?? undefined,
  } satisfies ProcessingJobMessage;
  const preview = await buildReextractionPreview({
    executor: db,
    payload: { events: previewEvents, groupingReason: payload.groupingReason, postTitle: payload.postTitle },
    message,
    postStored: true,
    rescraped: false,
    maxEvents: Math.max(previewEvents.length, 10),
    imagesAvailable: payload.imagesAvailable ?? 0,
    imagesSent: payload.imagesRead ?? 0,
  });
  const { pairing, existing } = await pairWithStoredEvents(post.id, previewEvents);
  return { valid: true as const, post, preview, pairing, existing };
}

/**
 * A re-read that wrote no event (`payload.outcome`, with an empty `events` list): nothing to preview or apply, the post only leaves the
 * pending queue (and, for `no_events`, is finished like any post that announces nothing). Writes only with `write`.
 */
export async function dismissReread(shortcode: string, payload: ReextractPayload, { write }: { write: boolean }) {
  const outcome = payload.outcome;
  if (outcome === undefined || !DISMISS_OUTCOMES.includes(outcome)) {
    return { valid: false as const, errors: [`outcome must be one of: ${DISMISS_OUTCOMES.join(', ')}`] };
  }
  if (!Array.isArray(payload.events) || payload.events.length !== 0) {
    return { valid: false as const, errors: ['a payload with an outcome carries an empty events list'] };
  }
  const post = await loadPost(shortcode);
  const applied = write && (await recordClaudeReread(post, { eventCount: 0, dismissed: outcome }));
  return { valid: true as const, dismissed: outcome, applied, postId: post.id };
}

export async function applyReextraction(shortcode: string, payload: ReextractPayload, moderatorId: string) {
  const result = await previewReextraction(shortcode, payload);
  if (!result.valid) return { applied: false as const, errors: result.errors };
  const { post, preview } = result;
  const before = await db
    .select({ id: events.id, slug: events.slug })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(eq(eventPosts.postId, post.id));

  // The row Apply reads its preview from, in the shape the app stores one (no caption).
  const [job] = await db
    .insert(manualExtractionJobs)
    .values({
      requestedByUserId: moderatorId,
      sourceUrl: post.postUrl,
      requestPayload: {
        message: {
          postId: post.id,
          accountId: post.accountId,
          content: '',
          imageUrl: post.imageUrl ?? undefined,
          postUrl: post.postUrl,
          publishedAt: post.publishedAt.toISOString(),
        },
        existingPostAccountId: post.accountId,
        mode: 'REEXTRACT_PREVIEW',
        postStored: true,
        rescraped: false,
      },
      status: 'SUCCEEDED',
      resultData: preview,
      completedAt: new Date(),
    })
    .returning({ id: manualExtractionJobs.id });

  const { applyPostReextraction: outcome } = (await mutate(moderatorId, APPLY, { jobId: job.id })) as {
    applyPostReextraction: { errorCode: string | null; errorMessage: string | null; summary: Record<string, unknown> | null };
  };
  if (outcome.errorCode) return { applied: false as const, errors: [`${outcome.errorCode} ${outcome.errorMessage}`] };
  // Takes the post out of the pending queue, and finishes one the automatic extraction never finished. The events are written by now,
  // so a failure here is reported (`marked: false`) and never costs the caller the rollback data below.
  let marked = false;
  try {
    marked = await recordClaudeReread(post, { eventCount: payload.events.length, groupingReason: payload.groupingReason });
  } catch (error) {
    console.warn(`[moderation-bridge:reextract] the post stays in the queue (${error instanceof Error ? error.name : 'error'})`);
  }

  const after = await db
    .select({ id: events.id, slug: events.slug, name: events.eventName })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(eq(eventPosts.postId, post.id));
  const beforeIds = new Set(before.map((b) => b.id));
  return {
    applied: true as const,
    marked,
    summary: outcome.summary,
    events: after.map((a) => ({ slug: a.slug, name: a.name, isNew: !beforeIds.has(a.id) })),
    rollback: {
      previewJobId: job.id,
      postId: post.id,
      postBefore: { groupingReason: post.groupingReason, title: post.title },
      eventsBefore: before,
      createdEventIds: after.filter((a) => !beforeIds.has(a.id)).map((a) => a.id),
      note: 'To undo: soft-delete the events in createdEventIds, then restore posts.grouping_reason and posts.title from postBefore.',
    },
  };
}
