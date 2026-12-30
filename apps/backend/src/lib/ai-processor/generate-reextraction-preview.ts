import type { ProcessingJobMessage, ReextractionPreviewResult } from '@festgrid/domain/posts';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';
import type { callGemini as defaultCallGemini } from '../ai-gateway/adapter.js';
import { buildReextractionPreview } from './build-reextraction-preview.js';
import { extractEventsWithGemini } from './extract-events-with-gemini.js';
import { decideIsFree } from '@festgrid/domain';
import { applyMonthPrecision, formatMonthPrecisionLog, repairScheduleEndDates } from '@festgrid/domain/events';
import { runPostExtractionCall } from './post-extraction-call.js';

// AD-40 / Story 10.6 -- the moderator re-extract PREVIEW, from a message to a `ReextractionPreviewResult`: the Gemini extraction, the
// location keywords Apply will need (generated HERE so Apply, in the API Lambda's 28 s, never calls a model), and the dry-run of the
// ingestion dedup decision (`buildReextractionPreview`). Shared by `processManualExtractionJob` (the manual job) and the engine job's
// preview handler. Throws `ExtractionFailure` for an expected failure; writes nothing to `posts` or `events`.

export interface GenerateReextractionPreviewInput {
  message: ProcessingJobMessage;
  existingPostAccountId?: string;
  requestedByUserId: string;
  postStored: boolean;
  rescraped: boolean;
  /** Story 10.6a: the stored post's `image_url_expires_at`, when the post is stored. */
  coverExpiresAt?: Date | null;
  getRemainingTimeInMillis?: () => number;
  callGemini: typeof defaultCallGemini;
}

export async function generateReextractionPreview(input: GenerateReextractionPreviewInput): Promise<ReextractionPreviewResult> {
  const env = loadBackendEnv();
  const { message } = input;
  const { payload, imagesAvailable, imagesSent, imageOutcomes, usedSubscriberUserIds, decodedQrPayloads } = await extractEventsWithGemini({
    message,
    existingPostAccountId: input.existingPostAccountId,
    requestedByUserId: input.requestedByUserId,
    isPreview: true,
    coverExpiresAt: input.coverExpiresAt ?? null,
    getRemainingTimeInMillis: input.getRemainingTimeInMillis,
    callGemini: input.callGemini,
  });

  // "Not an event" is a valid, informative preview (zero events), not a failure.
  const rawEvents = payload.isEvent === false || !Array.isArray(payload.events) ? [] : payload.events;
  // Story 11.34: a month-only row becomes one whole month here, before the post-extraction call, so the raw events stored for Apply in the
  // job result are already normalised (the correction job does not call this function: a correction proposal is always a day).
  const monthPrecision = applyMonthPrecision(rawEvents);
  const previewEvents = repairScheduleEndDates(monthPrecision.events).events;
  const monthPrecisionLog = formatMonthPrecisionLog('generateReextractionPreview', message.postId, monthPrecision.counts);
  if (monthPrecisionLog) console.info(monthPrecisionLog);
  // The post-extraction call (Story 11.4): search keywords for the geocoder and the map link, the names, audience, mode and tiers. The preview's
  // raw events carry them to Apply, which has no time for a model call and no caption. Best-effort, never throws. Always regenerated, never
  // taken from the post's stored rows: a moderator who re-extracts because the keywords were wrong must get fresh ones.
  await runPostExtractionCall(previewEvents, {
    callGemini: input.callGemini,
    subscriberUserIds: usedSubscriberUserIds,
    sourceText: message.content,
    postId: message.postId,
  });
  // `is_free` is checked against the caption HERE, while it exists; Apply carries the checked value (gate item 1): a model `true` without a
  // free cue becomes absent.
  for (const event of previewEvents) {
    if (decideIsFree(event.isFree, message.content) === null) delete event.isFree;
  }
  return buildReextractionPreview({
    executor: db,
    payload: { events: previewEvents, groupingReason: payload.groupingReason, postTitle: payload.postTitle },
    message,
    postStored: input.postStored,
    rescraped: input.rescraped,
    maxEvents: env.maxExtractedEventsPerPost,
    imagesAvailable,
    imagesSent,
    imageOutcomes,
    imageCap: env.maxReextractCarouselImages,
    decodedQrPayloads,
  });
}
