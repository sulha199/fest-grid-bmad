import type { ScheduleStage } from '@festgrid/shared-types';
import { and, eq } from 'drizzle-orm';
import { composeHighlight, computeDisplayFlags } from '@festgrid/domain';
import { buildDisplayFlagInput, buildHighlightFacts } from '../events/event-derived-fields-input.js';
import { eventPosts, events, posts, socialMediaAccountProfiles } from '@festgrid/database';
import { assignExtractionOrdinals } from '@festgrid/domain';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import { transformGeminiResponseToEventInfo } from '@festgrid/domain/events';
import { matchesChildrensDataKeywordFilter, scrubExtractedEvent, scrubPostText, toRegistrationOptionPreview } from '@festgrid/domain/events';
import { detectRegistrationPhones } from '@festgrid/domain/contact';
import { parsePlatformPostIdentity } from '@festgrid/domain/scraper';
import { buildReextractImageReport, type ProcessingJobMessage, type ReextractImageOutcomes, type ReextractionPreviewResult } from '@festgrid/domain/posts';
import { loadBackendEnv } from '../../env.js';
import type { DbExecutor } from '../events/set-event-primary-post.js';
import { evaluateIngestionMatch, type IngestionSourcePost } from '../ingestor/evaluate-ingestion-match.js';
import { countEventsAfterTierMerge } from './tier-merge-step.js';

// AD-40 -- the moderator re-extract preview. Turns a validated Gemini payload into what ingestion
// WOULD decide for each event, by calling the same `evaluateIngestionMatch` ingestion calls. It
// performs no writes: no events, schedules, event_posts, posts, audit-log or queue messages, and
// no geocoder or timezone calls (the venue signal is the location string only).

export interface ReextractionPayload {
  events: GeminiEventPayload[];
  groupingReason?: string | null;
  /** The post-level headline the model reported (`posts.title`), kept for Apply. */
  postTitle?: string | null;
}

export interface BuildReextractionPreviewInput {
  executor: DbExecutor;
  payload: ReextractionPayload;
  message: ProcessingJobMessage;
  postStored: boolean;
  rescraped: boolean;
  maxEvents: number;
  /** The tier merge switch (Story 11.23); read from the env when absent. Only decides the event count that gates registration phones. */
  tierMergeEnabled?: boolean;
  /** BUG-099 -- from the Gemini request builder: images the post lists / images actually sent. */
  imagesAvailable: number;
  imagesSent: number;
  /** Story 10.6a -- what became of each image, and the slide cap the request used. Both are kept on the preview (no URL). */
  imageOutcomes?: ReextractImageOutcomes;
  imageCap?: number;
  /** Story 11.4 (AC 16, 19): the stage switch, read as `buildExtractedEventMessage` reads it. Omitted = `env.stageWritesEnabled`. Tests pass it. */
  stageWritesEnabled?: boolean;
}

/**
 * Story 11.13 (AD-58, AD-59): what `refreshEventDerivedFields` would store for these rows, computed by the same pure functions, with the
 * position in the list standing in for the id. Writes nothing. A previewed row has the stage the extraction would write (Story 11.4: only
 * while the stage switch is on; otherwise `event`, which is what the stored rows hold) and the event facts are the ones the extraction
 * would write, so the preview and the stored result agree. A row with no start date is not a date row: it takes no part in the
 * flags or the facts and previews as not main and not flagged (an empty date would sort first and become the main row).
 */
export function previewDerivedFields(
  types: string[] | null | undefined,
  scheduleValues: Array<{ title?: string | null; eventStartDate?: string | null; eventEndDate?: string | null; eventStartTime?: string | null; performers?: string[] | null; ticketPrice?: string | null; stage?: ScheduleStage }>,
  eventFacts: { activityType?: string | null; prizes?: unknown; promos?: unknown; inclusions?: string[] | null; isFree?: boolean | null; registrationAudience?: string | null; eventTiers?: unknown } = {},
) {
  const event = {
    types: types ?? null,
    activityType: eventFacts.activityType ?? null,
    prizes: eventFacts.prizes ?? null,
    promos: eventFacts.promos ?? null,
    inclusions: eventFacts.inclusions ?? null,
    isFree: eventFacts.isFree ?? null,
    registrationAudience: eventFacts.registrationAudience ?? null,
    eventTiers: eventFacts.eventTiers ?? null,
  };
  const rows = scheduleValues.flatMap((s, index) =>
    s.eventStartDate
      ? [
          {
            id: String(index).padStart(4, '0'),
            stage: s.stage ?? ('event' as const),
            title: s.title ?? null,
            eventStartDate: s.eventStartDate,
            eventEndDate: s.eventEndDate ?? null,
            eventStartTime: s.eventStartTime ?? null,
            performers: s.performers ?? null,
            ticketPrice: s.ticketPrice ?? null,
          },
        ]
      : [],
  );
  const flagsById = new Map(computeDisplayFlags(buildDisplayFlagInput(event, rows)).map((f) => [f.id, f]));
  const facts = buildHighlightFacts(event, rows);
  return {
    highlight: composeHighlight(facts, 'card'),
    highlightItems: composeHighlight(facts, 'detail'),
    schedules: scheduleValues.map((s, index) => {
      const flag = flagsById.get(String(index).padStart(4, '0'));
      return {
        title: s.title ?? null,
        startDate: s.eventStartDate ?? null,
        endDate: s.eventEndDate ?? null,
        isMain: flag?.isMainSchedule ?? false,
        isDisplay: flag?.isDisplay ?? false,
      };
    }),
  };
}

/** The post as ingestion sees it (with the in-memory platform-identity healing, minus the write). Shared with Apply. */
export async function loadSourcePost(executor: DbExecutor, postId: string): Promise<IngestionSourcePost | null> {
  const [row] = await executor
    .select({
      accountId: posts.accountId,
      platform: posts.platform,
      platformPostId: posts.platformPostId,
      platformPostType: posts.platformPostType,
      postUrl: posts.postUrl,
      originalPostUrl: posts.originalPostUrl,
      groupingReason: posts.groupingReason,
    })
    .from(posts)
    .where(eq(posts.id, postId))
    .limit(1);
  if (!row) return null;
  // Same in-memory healing ingestion does, minus the write: it only changes the derived slug.
  if (row.platformPostId === null || row.platformPostType === null) {
    const derived = parsePlatformPostIdentity({ postUrl: row.postUrl, originalPostUrl: row.originalPostUrl });
    if (derived.platformPostId !== null && derived.platformPostType !== null) {
      row.platformPostId = derived.platformPostId;
      row.platformPostType = derived.platformPostType;
    }
  }
  return row;
}

export async function buildReextractionPreview(input: BuildReextractionPreviewInput): Promise<ReextractionPreviewResult> {
  const { executor, payload, message, rescraped } = input;
  const keptEvents = payload.events.slice(0, input.maxEvents);
  // The same switch Apply reads (`buildExtractedEventMessage`): with it on, the preview shows the stages Apply would write, so the flags
  // and the highlight the moderator approves are the ones that get stored (AC 16).
  const stageWritesEnabled = input.stageWritesEnabled ?? loadBackendEnv().stageWritesEnabled;

  const sourcePost = input.postStored ? await loadSourcePost(executor, message.postId) : null;
  // A post that was deleted between the start and the run is reported as not stored.
  const postStored = sourcePost !== null;
  // The extraction message carries the platform `account_id` string, not the profile uuid.
  let sourceSocialMediaAccountId = '';
  if (message.accountId) {
    const [profile] = await executor
      .select({ accountId: socialMediaAccountProfiles.accountId })
      .from(socialMediaAccountProfiles)
      .where(eq(socialMediaAccountProfiles.id, message.accountId))
      .limit(1);
    sourceSocialMediaAccountId = profile?.accountId ?? '';
  }

  // Story 12.8: the phones of the caption, found now while it exists (the preview shows them masked; its stored copy holds no number).
  const detectedPhones = message.content !== undefined ? detectRegistrationPhones(message.content) : [];
  const detectedE164 = [...new Set(detectedPhones.map((phone) => phone.e164))];
  const postEventCount = countEventsAfterTierMerge(keptEvents, { sourceText: message.content, tierMergeEnabled: input.tierMergeEnabled });
  const eventMessages = keptEvents.map((event) =>
    transformGeminiResponseToEventInfo(event, {
      postId: message.postId,
      sourceSocialMediaAccountId,
      resolvedScheduleLocations: new Map(),
      sourcePostText: message.content,
      detectedPhones,
      // The count `processAiJob` passes: after the per-post cap and after the tier merge (Story 11.23, AD-62) when its switch is on. The preview
      // does not merge (its events stay as extracted); it only counts, so a post a merge would join to one event shows the same phone as ingest.
      postEventCount,
      stageWritesEnabled,
    })
  );
  const ordered = assignExtractionOrdinals(eventMessages);

  const previewEvents: ReextractionPreviewResult['events'] = [];
  for (const eventMessage of ordered) {
    const ordinal = eventMessage.extractionOrdinal ?? 0;
    const evaluation = await evaluateIngestionMatch(executor, eventMessage, sourcePost, {
      matchWithoutSourcePost: !postStored,
      groupingReason: payload.groupingReason ?? null,
    });

    let alreadyRepresentedBySlug: string | null = null;
    if (postStored) {
      const [existing] = await executor
        .select({ slug: events.slug })
        .from(eventPosts)
        .innerJoin(events, eq(events.id, eventPosts.eventId))
        .where(and(eq(eventPosts.postId, message.postId), eq(eventPosts.extractionOrdinal, ordinal)))
        .limit(1);
      alreadyRepresentedBySlug = existing?.slug ?? null;
    }

    const { match } = evaluation;
    previewEvents.push({
      extractionOrdinal: ordinal,
      eventName: evaluation.event.eventName,
      alreadyRepresentedBySlug,
      isStub: evaluation.isStub,
      links: (evaluation.event.links ?? []).map((link) => ({ url: link.url, label: link.label ?? null })),
      // Story 12.1 (AD-40, write-free): what the extraction would store, as host only, never a URL; a phone is shown masked (Story 12.8).
      registrationOptions: (eventMessage.registrationOptions ?? []).map(toRegistrationOptionPreview),
      ...previewDerivedFields(evaluation.event.types, evaluation.scheduleValues, evaluation.event),
      dedup: match
        ? { tier: match.tier, score: match.score, candidateSlug: match.candidate.slug, candidateName: match.candidate.eventName }
        : { tier: 'none', score: null, candidateSlug: null, candidateName: null },
    });
  }

  return {
    groupingReason: payload.groupingReason ?? null,
    postStored,
    rescraped,
    imagesAvailable: input.imagesAvailable,
    imagesSent: input.imagesSent,
    ...(input.imageOutcomes ? { images: buildReextractImageReport(input.imageOutcomes), imageCap: input.imageCap } : {}),
    events: previewEvents,
    // AD-40 (Apply): what a later Apply needs, with the one caption-derived fact computed now, while
    // the caption exists. The caption itself is never kept.
    extracted: (() => {
      const childrensDataMatch = matchesChildrensDataKeywordFilter(message.content);
      return {
        // Stored for Apply, so it gets the same discard-at-classification the event builder applies
        // (transformGeminiResponseToEventInfo): a raw private contact or a child performer's name
        // must not sit in a job row, applied or not. Apply's transform repeats both rules.
        // Story 12.8 (AC 7): the events are scrubbed as the transform scrubs them (free text, and the detected numbers out of `contactInfo`),
        // so no number sits in `jobs.result_data`.
        events: keptEvents.map((rawEvent) => scrubExtractedEvent(rawEvent, detectedE164)).map((event) => ({
          ...event,
          contactInfo: event.hasPrivateContact === true ? undefined : event.contactInfo,
          schedules: childrensDataMatch ? event.schedules.map((schedule) => ({ ...schedule, performers: undefined })) : event.schedules,
        })),
        groupingReason: payload.groupingReason ?? null,
        // Model text outside the event fields: scrubbed like them (Story 12.8, AC 7). `groupingReason` is an enum.
        postTitle: scrubPostText(payload.postTitle?.trim())?.slice(0, 200) || null, // scrub first, then cut: a number cut in half would survive as a prefix
        childrensDataMatch,
        // The count the phones were decided with (AC 3); Apply uses the same one.
        postEventCount,
        // Story 12.1: the drafts computed from the caption NOW (Apply has none), index-aligned with `events` (payload order, before the
        // ordinals reorder `ordered`). Never a phone number (Story 12.8: Apply re-detects from the stored caption, if there is one), never the caption.
        registrationOptions: eventMessages.map((message) => (message.registrationOptions ?? []).filter((draft) => draft.url !== null)),
      };
    })(),
  };
}
