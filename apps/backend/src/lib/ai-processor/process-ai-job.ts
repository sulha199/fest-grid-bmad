import {
  type ProcessingJobMessage,
  PER_CALL_EVENT_CAP,
  decideNextStep,
  isAtRisk,
  newEventsByKey,
  usesLargeOutputCap,
  type PostGroupingReason,
} from '@festgrid/domain/posts';
import { EventCategory } from '@festgrid/shared-types';
import { getActiveSubscriberUserIdsForPost } from '../subscriptions/get-active-subscriber-user-ids-for-post.js';
import { buildGeminiExtractionRequest } from './build-gemini-request.js';
import { callGemini as defaultCallGemini } from '../ai-gateway/adapter.js';
import { classifyGeminiOutput } from '../ai-gateway/gemini-output-signals.js';
import { classifyGeminiUnusableResponse } from '../ai-gateway/gemini-situation.js';
import { classifyAiJobError } from './classify-ai-job-error.js';
import { processExtractionStep } from './process-extraction-step.js';
import { buildFirstCursor, buildStepMessage, enqueueStepMessage } from './extraction-chain.js';
import { readExtractionCursor, startExtractionCursor } from '../posts/extraction-cursor-store.js';
import { recordExtractionFailure } from '../posts/extraction-ledger.js';
import { decideRetry, formatRetryDecisionLog, type RetryDecision, type RetryHint } from '@festgrid/domain/retry';
import { compileValidator } from '../../validation/validate.js';
import { extractedEventSchema } from '../../validation/extracted-event.schema.js';
import {
  type GeminiExtractionPayload,
  transformGeminiResponseToEventInfo,
  type ScrapedPost,
  computeLatestScheduleEnd,
  isThumbnailStillRelevant,
} from '@festgrid/domain';
import { resolveAccountAndLocations } from './resolve-account-and-locations.js';
import { buildExtractedEventMessage } from './build-extracted-event-message.js';
import { createGeocodeSession } from '../geolocation/geocode-session.js';
import { markPostExtracted as defaultMarkPostExtracted } from '../posts/mark-post-extracted.js';
import { sendSqsMessageWithRetry } from '../aws/send-sqs-message-with-retry.js';
import { processIngestionJob } from '../ingestor/process-ingestion-job.js';
import { loadBackendEnv } from '../../env.js';
import { rehostPostImage as defaultRehostPostImage } from './rehost-post-image.js';
import { backfillAccountProfileAndInferDefaultLocation } from '../accounts/backfill-account-profile-and-infer-location.js';
import { db } from '../../db/client.js';
import { eq } from 'drizzle-orm';
import { socialMediaAccountProfiles, posts } from '@festgrid/database';
import { assignExtractionOrdinals } from '@festgrid/domain';
import { scrubPostText, stripMalformedLocationKeywords, applyMonthPrecision, formatMonthPrecisionLog, repairScheduleEndDates } from '@festgrid/domain/events';
import { runPostExtractionCall } from './post-extraction-call.js';
import { runTierMergeStep } from './tier-merge-step.js';
import { writeExtractionAuditLog } from './write-extraction-audit-log.js';
import { scrubContactData } from '@festgrid/domain/contact';
import type { ExtractionAuditEventCompleteness } from '@festgrid/domain/events';
import { logExtractionScheduleCounts, logEnqueueScheduleCounts, logEnqueueTotals } from '../events/schedule-count-log.js';
// 2026-10-04 prod incident -- these stay a STATIC import, deliberately, unlike the edges cut in
// enqueue-post-for-processing.ts/build-gemini-request.ts. This file is only ever reachable from
// apiLambda/scraperLambda via enqueue-post-for-processing.ts's own `await import('./process-ai-job.js')`
// (local-dev-only inline-fallback branch) -- cutting THAT one edge already keeps this file, and
// everything it statically imports, out of both Lambdas' cold-start path entirely (confirmed:
// esbuild still bundles this file's code as part of that dynamic import's target, but never
// EXECUTES it unless the branch runs, which it never does in prod). Making these two imports
// dynamic as well would buy nothing for apiLambda/scraperLambda, but WOULD regress
// aiProcessorLambda (the Lambda that actually calls this code on every invocation): it would
// shift sharp/tfjs/face-api's module-load cost from Lambda init (its own separate, unmetered
// budget) to the first real invocation reaching this branch, and would turn a genuine future
// bundling regression there from a loud cold-start crash into a silently-caught error inside the
// try/catch below -- caught during this fix's own review (Edge Case Hunter + Blind Hunter).
import { detectAndBlurFacesSeam } from './detect-and-blur-faces.js';
import { logFaceBlurMem } from './face-blur-mem-log.js';
import { uploadFaceBlurThumbnailSeam } from './upload-face-blur-thumbnail.js';
import { backfillFaceDetectionAuditResultSeam } from './backfill-face-detection-audit-result.js';
import { resolvePostPublisherOptIn } from '../posts/resolve-post-publisher-opt-in.js';


export let callGeminiSeam = defaultCallGemini;
export function setCallGeminiSeam(fn: typeof defaultCallGemini) {
  callGeminiSeam = fn;
}

export let markPostExtractedSeam = defaultMarkPostExtracted;
export function setMarkPostExtractedSeam(fn: typeof defaultMarkPostExtracted) {
  markPostExtractedSeam = fn;
}

export let rehostPostImageSeam = defaultRehostPostImage;
export function setRehostPostImageSeam(fn: typeof defaultRehostPostImage) {
  rehostPostImageSeam = fn;
}

export let backfillAccountProfileAndInferDefaultLocationSeam = backfillAccountProfileAndInferDefaultLocation;
export function setBackfillAccountProfileAndInferDefaultLocationSeam(fn: typeof backfillAccountProfileAndInferDefaultLocation) {
  backfillAccountProfileAndInferDefaultLocationSeam = fn;
}

export interface ProcessAiJobDeps {
  // Story 3.6n (AC5) -- the Lambda Context's getRemainingTimeInMillis, threaded down from
  // ai-processor.ts's handler. Optional and defaulting to unbounded/no-guard: the existing 33
  // direct processAiJob(message) call sites in tests (no second argument) continue to work
  // unchanged.
  getRemainingTimeInMillis?: () => number;
}

// One greppable line per post describing what the face-blur thumbnail stage did, so a thumbnail
// that is missing because the upload FAILED can be told apart in CloudWatch from one that is
// missing by design (relevance gate, no image, fail-closed pre-AI blur). console.info on purpose:
// several test files assert exact console.log/console.warn counts for unrelated features.
// `pre_ai_blur_failed_closed` posts are recoverable with the thumbnail backfill
// (apps/backend/src/backfill-post-thumbnails.ts) while the original image URL is still valid.
type FaceBlurThumbnailOutcome =
  | 'stored'
  | 'upload_failed'
  | 'relevance_gated'
  | 'pre_ai_blur_failed_closed'
  | 'detection_failed'
  | 'skipped_low_time_budget'
  | 'not_attempted';

function logFaceBlurThumbnailOutcome(postId: string, outcome: FaceBlurThumbnailOutcome): void {
  console.info(`[processAiJob] face-blur-thumbnail outcome=${outcome} post=${postId}`);
}

interface FirstRequestChainInput {
  message: ProcessingJobMessage;
  /** The first request's label, or null when it has none worth keeping (a post with nothing found: the label is neutral). */
  groupingReason: PostGroupingReason | null;
  claimedItemCount: number | null;
  atRisk: Parameters<typeof isAtRisk>[0];
  unreadImageUrls: string[];
  firstWindowImageCount: number;
  /** Dedupe keys and number of the events the first request produced (after the per-call cap), and the next free ordinal. */
  eventKeys: string[];
  eventsFound: number;
  nextOrdinal: number;
}

type FirstRequestChainResult = { started: true } | { started: false; partial: boolean };

/**
 * AD-46: after the first request of a post that left slides unread, decide in code (never from the model's plan) whether to
 * continue in steps, and start the chain if so: a persisted cursor and a step message. A post with nothing found is not
 * finished either (a text-free cover is not a stop signal): its first window counts as one empty step.
 */
async function decideAndStartChain(input: FirstRequestChainInput): Promise<FirstRequestChainResult> {
  const { message, unreadImageUrls, firstWindowImageCount } = input;
  const itemsPerSlide = input.eventsFound > 0 && firstWindowImageCount > 0 ? input.eventsFound / firstWindowImageCount : null;
  const decision = decideNextStep({
    killSwitchOn: true,
    groupingReason: input.groupingReason,
    unreadSlides: unreadImageUrls.length,
    imagesRead: firstWindowImageCount,
    eventsFound: input.eventsFound,
    lastStepNewEvents: input.eventsFound,
    emptySteps: input.eventsFound === 0 ? 1 : 0,
    followUpMade: false,
    requestsMade: 0,
    unreadAtStart: unreadImageUrls.length,
    itemsPerSlide,
    leafTruncated: isAtRisk(input.atRisk),
  });
  console.info(
    `[extraction-step] post=${message.postId} first-request unread=${unreadImageUrls.length} eventsFound=${input.eventsFound} ` +
      `decision=${decision.action}:${decision.reason}${decision.action === 'stop' ? ` partial=${decision.partial}` : ''}`
  );
  if (decision.action === 'stop') {
    return { started: false, partial: decision.partial };
  }
  const cursor = buildFirstCursor({
    postId: message.postId,
    totalImages: firstWindowImageCount + unreadImageUrls.length,
    firstWindowImageCount,
    unreadImageUrls,
    eventKeys: input.eventKeys,
    nextOrdinal: input.nextOrdinal,
    groupingReason: input.groupingReason,
    windowSize: decision.windowSize,
    itemsPerSlide,
    claimedItemCount: input.claimedItemCount,
  });
  const chainCursor = decision.action === 'follow_up' ? { ...cursor, followUpMade: true } : cursor;
  if (await startExtractionCursor(message.postId, chainCursor)) {
    await enqueueStepMessage(buildStepMessage(message, chainCursor));
    return { started: true };
  }
  // The chain could not start: either a redelivery of this very job (the cursor is already there, only the step message may be
  // missing) or the post is already extracted. Re-enqueue the stored cursor, never finish the post as a single request with
  // slides unread.
  const existing = await readExtractionCursor(message.postId);
  if (existing !== null) {
    console.warn(`[extraction-step] post=${message.postId} already has a chain; re-enqueueing its step instead of starting another`);
    await enqueueStepMessage(buildStepMessage(message, existing));
    return { started: true };
  }
  console.warn(`[extraction-step] post=${message.postId} could not start a chain (the post is already extracted); finishing as a single request`);
  return { started: false, partial: false };
}

// Brackets every exit path (return or throw) with `post-start` / `post-end` memory lines so the next prod logs show
// which post grows the process and whether the growth is retained (measurement only; no flow change).
export async function processAiJob(message: ProcessingJobMessage, deps?: ProcessAiJobDeps): Promise<void> {
  logFaceBlurMem('post-start', { postId: message.postId });
  try {
    await processAiJobUnbracketed(message, deps);
  } finally {
    logFaceBlurMem('post-end', { postId: message.postId });
  }
}

async function processAiJobUnbracketed(message: ProcessingJobMessage, deps?: ProcessAiJobDeps): Promise<void> {
  const env = loadBackendEnv();

  // AD-47: a step message of a stepped extraction carries the cursor; it reads its slides from there and runs on its own.
  if (message.cursor) {
    await processExtractionStep(message, {
      callGemini: callGeminiSeam,
      getRemainingTimeInMillis: deps?.getRemainingTimeInMillis,
    });
    return;
  }

  // PRD 3.10 (2026-10-16): mark the post EXTRACTING. Purely observational (the manual extract
  // screen reads it), so a failure here must never fail the extraction itself.
  // The same write returns the post's failure record, which decides the output cap of this request.
  let largeOutputCap = false;
  try {
    const [ledger] = await db
      .update(posts)
      .set({ extractionStartedAt: new Date() })
      .where(eq(posts.id, message.postId))
      .returning({ failureReason: posts.extractionFailureReason, attempts: posts.extractionAttempts });
    largeOutputCap = ledger !== undefined && usesLargeOutputCap(ledger);
  } catch (startMarkErr) {
    console.error(`[processAiJob] Failed to record extraction start for post ${message.postId}:`, startMarkErr);
  }

  // 1. Get active subscriber user IDs: those of every account the post is associated with, not only
  // posts.account_id (PRD 3.7, 2026-10-16).
  const subscriberUserIds = await getActiveSubscriberUserIdsForPost(message.postId, message.accountId);

  const [accountRow] = await db
    .select({
      accountType: socialMediaAccountProfiles.accountType,
      isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
    })
    .from(socialMediaAccountProfiles)
    .where(eq(socialMediaAccountProfiles.id, message.accountId))
    .limit(1);

  const isCuratorGuide = accountRow?.accountType === 'CURATOR_GUIDE';
  const isOptedIntoImageStorage = accountRow?.isImageStorageOptedIn === true;

  // Story 3.20 (AC2, Task 4.1) -- a fresh, dedicated read of the post's PUBLISHER opt-in,
  // deliberately NOT the isOptedIntoImageStorage value above (that one is sourced from
  // message.accountId = posts.accountId, which is not reliably the PUBLISHER -- see
  // resolve-post-publisher-opt-in.ts's own module comment). Only queried when the setting is on,
  // since the result would otherwise be unused.
  const isPublisherOptedIn = env.blurFacesBeforeAi ? await resolvePostPublisherOptIn(message.postId) : false;

  // 2. Build Gemini extraction request
  const {
    request,
    imageBytes,
    imageContentType,
    blurredCoverImageBytes,
    aiImageInput,
    totalFaceDetectionCount,
    unreadImageUrls,
    firstWindowImageCount,
    decodedQrPayloads,
  } = await buildGeminiExtractionRequest(message, {
    ...(env.blurFacesBeforeAi
      ? {
          blurFacesBeforeAi: {
            isOwnerOptedIn: isPublisherOptedIn,
            getRemainingTimeInMillis: deps?.getRemainingTimeInMillis,
          },
        }
      : {}),
    // Story 12.2 (AD-57 Rule 4): decode QR codes only behind the switch (off by default); with it off the options are exactly what they were.
    ...(env.qrDecodeEnabled ? { qrDecode: { getRemainingTimeInMillis: deps?.getRemainingTimeInMillis } } : {}),
  });

  // 3. Call Gemini via AI Gateway
  let result: Awaited<ReturnType<typeof callGeminiSeam>>;
  try {
    result = await callGeminiSeam({
      ...request,
      // Cut off twice with the normal cap: this answer may really be that long (the first request itself is unchanged).
      ...(largeOutputCap ? { maxOutputTokens: env.geminiTruncationRetryMaxOutputTokens } : {}),
      provider: 'gemini',
      subscriberUserIds
    });
  } catch (error) {
    // AD-52 Rule 4: a failure of the Gemini stage is recorded on the post (attempts, reason, next attempt, claim
    // released) and the retry is owned by the resume pass, not by the queue. When there is nothing to record
    // (the post is unknown or already extracted) the error propagates as before.
    const classified = classifyAiJobError(error);
    const plan = await recordExtractionFailure({
      postId: message.postId,
      situation: classified.situation,
      ...(classified.retryAfterSeconds !== undefined ? { hint: { retryAfterSeconds: classified.retryAfterSeconds } } : {}),
    });
    if (!plan) {
      throw error;
    }
    console.warn(
      `[processAiJob] Gemini stage failed for post ${message.postId} (${classified.situation}); failure recorded:`,
      error instanceof Error ? error.message : error
    );
    return;
  }

  // AD-49 (cursor extraction, slice 1): one greppable line per request, and a flag when the output may have
  // been cut off. Log-only: nothing splits or retries on it yet.
  const maxOutputTokens = largeOutputCap ? env.geminiTruncationRetryMaxOutputTokens : request.maxOutputTokens ?? env.geminiMaxOutputTokens;
  const atRisk = classifyGeminiOutput({
    finishReason: result.finishReason,
    outputTokens: result.usage?.outputTokens,
    thinkingTokens: result.usage?.thinkingTokens,
    maxOutputTokens,
  });
  const signals =
    `finishReason=${result.finishReason ?? 'unknown'} blockReason=${result.blockReason ?? 'none'} ` +
    `promptTokens=${result.usage?.promptTokens ?? 'unknown'} outputTokens=${result.usage?.outputTokens ?? 'unknown'} ` +
    `thinkingTokens=${result.usage?.thinkingTokens ?? 'unknown'} maxOutputTokens=${maxOutputTokens} ` +
    `atRisk=${atRisk.length > 0 ? atRisk.join(',') : 'none'}`;
  console.info(`[gemini-extraction] post=${message.postId} ${signals}`);
  // The model text is a string; a seam or adapter that returns anything else is treated as empty.
  const responseText = typeof result.text === 'string' ? result.text : '';

  // 4. Parse & validate response with AJV
  let payload: GeminiExtractionPayload;
  try {
    payload = JSON.parse(responseText);
  } catch (err) {
    // The raw text can be thousands of tokens: log its length, a short head and tail, and the cause signals.
    // V8's parse error can embed model text and newlines, so it is flattened and bounded to keep one line.
    const errorText = (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').slice(0, 200);
    console.warn(
      `[gemini-response-unparseable] post=${message.postId} ${signals} length=${responseText.length} ` +
        `head=${JSON.stringify(responseText.slice(0, 200))} tail=${JSON.stringify(responseText.slice(-100))} error=${errorText}`
    );
    // AD-52: the shared policy decides, the failure is recorded on the post (attempts, reason, next attempt, claim
    // released) and the resume pass retries it. `recorded=no` means nothing could be recorded (unknown post).
    const unusableSituation = classifyGeminiUnusableResponse({
      finishReason: result.finishReason,
      blockReason: result.blockReason,
      outputNearLimit: atRisk.includes('output_near_limit'),
    });
    // A cut-off answer is rerun (the model was usually repeating one value); one cut off with the large cap is given up.
    const hint: RetryHint | undefined =
      unusableSituation === 'truncated' ? { wholeRequestRerun: largeOutputCap ? 'spent' : 'available' } : undefined;
    const plan = await recordExtractionFailure({ postId: message.postId, situation: unusableSituation, ...(hint ? { hint } : {}) });
    // The line says what was recorded (the ledger schedules every retry itself); with nothing recorded, what the policy says.
    const decision: RetryDecision = plan
      ? {
          action: plan.nextAttemptAt ? 'retry_later' : 'give_up',
          delayMs: plan.nextAttemptAt ? Math.max(0, plan.nextAttemptAt.getTime() - Date.now()) : 0,
          reason: plan.givenUpBecause ?? unusableSituation,
        }
      : decideRetry(unusableSituation, 1, hint);
    console.info(
      `${formatRetryDecisionLog(`post:${message.postId}`, unusableSituation, plan?.attempts ?? 1, decision)} ` +
        `recorded=${plan ? 'yes' : 'no'}`
    );
    // Return successfully without throwing/enqueueing/marking: the post stays unextracted.
    return;
  }

  // An optional, advisory field must not fail the whole extraction: drop malformed location keywords first.
  stripMalformedLocationKeywords(payload);
  const validate = compileValidator<GeminiExtractionPayload>(extractedEventSchema);
  const isValid = validate(payload);
  if (!isValid) {
    console.error(`Gemini response failed AJV validation for post ${message.postId} (${signals}):`, validate.errors);
    // AD-52: recorded like an unparseable response, so the resume pass retries it and the status shows it.
    await recordExtractionFailure({ postId: message.postId, situation: 'unparseable' });
    // Return successfully without throwing/enqueueing/marking (AC4/AC8)
    return;
  }

  // Story 11.34 (FR147): month-only dates. Code, not the model, makes a row marked `month` one whole month with no times, here and before the
  // per-post cap and the post-extraction call (the stepped path and the re-extract preview call the same function at their own validation).
  const monthPrecision = applyMonthPrecision(payload.events);
  const monthPrecisionLog = formatMonthPrecisionLog('processAiJob', message.postId, monthPrecision.counts);
  if (monthPrecisionLog) console.info(monthPrecisionLog);

  // An end date before the start would fail the insert and lose the post; it is repaired here, so the thumbnail relevance below also
  // reads the repaired day. After the month rule, which replaces both dates of a month row (the stepped path and the re-extract preview
  // keep the same order).
  const endDates = repairScheduleEndDates(monthPrecision.events);
  payload.events = endDates.events;
  if (endDates.counts.moved || endDates.counts.dropped) {
    console.warn(`[processAiJob] schedule-end-date post=${message.postId} moved=${endDates.counts.moved} dropped=${endDates.counts.dropped}`);
  }

  // AD-46 Rule 2: one greppable line with the advisory post plan, when the model gave one. Log-only here: the
  // continue decision that reads it is a later slice.
  const planParts = [
    payload.claimedItemCount !== undefined && payload.claimedItemCount !== null ? `claimedItemCount=${payload.claimedItemCount}` : null,
    payload.slideRoles && payload.slideRoles.length > 0 ? `slideRoles=${payload.slideRoles.join(',')}` : null,
    payload.itemsPerListSlide !== undefined && payload.itemsPerListSlide !== null ? `itemsPerListSlide=${payload.itemsPerListSlide}` : null,
    payload.dateRangeCovered ? `dateRangeCovered=${payload.dateRangeCovered}` : null,
    payload.moreItemsLikely !== undefined && payload.moreItemsLikely !== null ? `moreItemsLikely=${payload.moreItemsLikely}` : null,
  ].filter((part): part is string => part !== null);
  if (planParts.length > 0) {
    console.info(`[post-plan] post=${message.postId} groupingReason=${payload.groupingReason ?? 'none'} ${planParts.join(' ')}`);
  }

  // 5. If not an event, mark extracted and return -- unless slides were left unread and stepped extraction is on: a text-free
  // first window is not a stop signal (continue-rules.md rows 5-6), so the chain may go on and look at the later slides.
  let partialWhenNothingFound = false;
  const nothingFoundInput = () => ({
    message,
    groupingReason: null,
    claimedItemCount: payload.claimedItemCount ?? null,
    atRisk: {
      outputSignals: atRisk,
      eventCount: 0,
      minEventCount: payload.minEventCount ?? null,
      skippedItemCount: payload.skippedItems?.length ?? 0,
    },
    unreadImageUrls,
    firstWindowImageCount,
    eventKeys: [] as string[],
    eventsFound: 0,
    nextOrdinal: 0,
  });
  if (payload.isEvent === false) {
    if (env.cursorExtractionEnabled && unreadImageUrls.length > 0) {
      const chain = await decideAndStartChain(nothingFoundInput());
      if (chain.started) return;
      partialWhenNothingFound = chain.partial;
    }
    // Story 3.6p (AD-29) -- write the audit-log row for this attempt before this path's own
    // terminal action (markPostExtractedSeam below). Defensive try/catch: a failure to write
    // this purely-observational row must never fail the extraction attempt itself.
    try {
      await writeExtractionAuditLog({
        postId: message.postId,
        geminiModel: env.geminiModel,
        isEvent: false,
        hasFaceImage: payload.hasFaceImage ?? null,
        faceImageCount: payload.faceImageCount ?? null,
        minEventCount: payload.minEventCount ?? null,
        actualEventCount: 0,
        // null, not the model's value: the response schema requires groupingReason even for a
        // non-event post (neutral "single-event"), which would otherwise pollute this log.
        groupingReason: null,
        eventsCompleteness: [],
        aiImageInput,
        actualFaceDetectionCount: aiImageInput === 'blurred' ? (totalFaceDetectionCount ?? 0) : null,
      });
    } catch (auditErr) {
      console.error(`[processAiJob] Failed to write extraction_audit_logs row for post ${message.postId}:`, auditErr);
    }
    if (isCuratorGuide) {
      await db.update(posts).set({ content: null }).where(eq(posts.id, message.postId));
    }
    if (partialWhenNothingFound) {
      await db.update(posts).set({ extractionPartial: true }).where(eq(posts.id, message.postId));
    }
    await markPostExtractedSeam(message.postId);
    return;
  }

  // 5.5. Defensive edge case (Task 7.1): the model reported isEvent: true but returned zero
  // events. Not expected in practice, but treated identically to isEvent === false since there
  // is nothing to extract (and, like it, it continues in steps when slides were left unread).
  if (payload.events.length === 0) {
    if (env.cursorExtractionEnabled && unreadImageUrls.length > 0) {
      const chain = await decideAndStartChain(nothingFoundInput());
      if (chain.started) return;
      partialWhenNothingFound = chain.partial;
    }
    console.warn(
      `[processAiJob] Gemini reported isEvent: true with zero events for post ${message.postId}; treating as a no-event post.`
    );
    // Story 3.6p (AD-29) -- same shape as the isEvent === false branch above, isEvent: true.
    try {
      await writeExtractionAuditLog({
        postId: message.postId,
        geminiModel: env.geminiModel,
        isEvent: true,
        hasFaceImage: payload.hasFaceImage ?? null,
        faceImageCount: payload.faceImageCount ?? null,
        minEventCount: payload.minEventCount ?? null,
        actualEventCount: 0,
        groupingReason: payload.groupingReason ?? null,
        eventsCompleteness: [],
        aiImageInput,
        actualFaceDetectionCount: aiImageInput === 'blurred' ? (totalFaceDetectionCount ?? 0) : null,
      });
    } catch (auditErr) {
      console.error(`[processAiJob] Failed to write extraction_audit_logs row for post ${message.postId}:`, auditErr);
    }
    if (isCuratorGuide) {
      await db.update(posts).set({ content: null }).where(eq(posts.id, message.postId));
    }
    if (partialWhenNothingFound) {
      await db.update(posts).set({ extractionPartial: true }).where(eq(posts.id, message.postId));
    }
    await markPostExtractedSeam(message.postId);
    return;
  }

  // 5.6. Defensive truncation (Task 7.2/3.2/4.2): the AJV schema deliberately has no `maxItems`
  // on `events` (see extracted-event.schema.ts) -- the actual cap enforcement point is here,
  // keeping the first N entries and logging rather than discarding the whole payload.
  // AD-46 Rule 5: with stepped extraction on, the per-call cap (about 25) replaces the per-post cap of 10 on every request,
  // the first included; a first request that reaches it is at risk (its items may have been cut off).
  const eventCap = env.cursorExtractionEnabled ? PER_CALL_EVENT_CAP : env.maxExtractedEventsPerPost;
  let events = payload.events;
  if (events.length > eventCap) {
    console.warn(
      `[processAiJob] Post ${message.postId} returned ${events.length} events, ` +
        `truncating to the configured cap of ${eventCap}.`
    );
    events = events.slice(0, eventCap);
  }

  // Story 11.4 (AD-60): the post-extraction call (best-effort, never throws): location keywords, the core name, activity type, registration
  // audience, participation mode and the tiers (a post with two or more events also gets the per-event tier request). Done here, not in
  // the API Lambda's Apply, which has no time for a model call.
  await runPostExtractionCall(events, {
    callGemini: callGeminiSeam,
    subscriberUserIds,
    sourceText: message.content,
    postId: message.postId,
  });

  // Story 11.23 (AD-62): the tier merge, in shadow mode unless TIER_MERGE_ENABLED is "true" (off: decided and logged, `events` unchanged).
  // Single-pass path only. The audit counts below describe what the model extracted, so they use the count from before the merge.
  const extractedEventCount = events.length;
  events = await runTierMergeStep(events, { postId: message.postId, sourceText: message.content, tierMergeEnabled: env.tierMergeEnabled });

  // 6-7. Per-event loop (Task 7.3/7.4, AC4): resolveAccountAndLocations/resolveScheduleTimezones
  // and transformGeminiResponseToEventInfo are unchanged functions -- calling them once per
  // event, each with that event's own schedules/location, is what makes AC4's "per event"
  // guards (timezone inference 3.6a, private-contact classification 3.6i, performer-leakage
  // guard 3.6j) genuinely run per event. This loop always runs for every event, regardless of
  // the final branch taken below (Task 7.5), so the guards are exercised and testable even for
  // the deferred multi-event case.
  const eventMessages: Awaited<ReturnType<typeof transformGeminiResponseToEventInfo>>[] = [];
  let defaultLocationForBackfill: Awaited<ReturnType<typeof resolveAccountAndLocations>>['defaultLocation'];
  // One geocode session for the post: a place used by several of its events is looked up once (no budget on the AI Lambda).
  const geocodeSession = createGeocodeSession();
  // Story 3.6p (AD-29 Rule 6) -- per-event completeness signals collected during this loop,
  // written into the success-path extraction_audit_logs row's eventsCompleteness jsonb array.
  const eventsCompleteness: ExtractionAuditEventCompleteness[] = [];
  // Story 11.4 (AC 19): model stages dropped because the stage switch is off, for one log line below.
  let discardedNonEventStages = 0;

  for (let i = 0; i < events.length; i++) {
    const event = events[i];

    // Story 0.52 (AD-44 Rule 10), extended by Story 0.54 (AD-44 Rule 2/10): inspect the RAW
    // (pre-transform) category list -- already AJV-enum-validated by this point (see this file's
    // own isValid check above), so the only way it's empty is a genuinely empty model response,
    // the only way it's exactly ['OTHER'] is a deliberate model choice, and a deduped/OTHER-excluded
    // count above the safety cap of 6 is the only way the real-category truncation applies.
    // console.info on purpose, matching logFaceBlurThumbnailOutcome's convention above -- several
    // test files assert exact console.log/console.warn counts for unrelated features. These three
    // outcomes are mutually exclusive (empty, solo OTHER, >6 real categories can never co-occur).
    // Deduped first, mirroring transformGeminiResponseToEventInfo, so a raw ['OTHER','OTHER']
    // (which the transform collapses to a solo OTHER) is logged as deliberate_other too.
    const distinctCategories = Array.from(new Set(event.categories));
    if (distinctCategories.length === 0) {
      console.info(`[processAiJob] category-fallback post=${message.postId} event=${i} outcome=empty_list_fallback_to_other`);
    } else if (distinctCategories.length === 1 && distinctCategories[0] === EventCategory.OTHER) {
      console.info(`[processAiJob] category-fallback post=${message.postId} event=${i} outcome=deliberate_other`);
    } else {
      const realCategoryCount = distinctCategories.filter((c) => c !== EventCategory.OTHER).length;
      if (realCategoryCount > 6) {
        console.info(
          `[processAiJob] category-fallback post=${message.postId} event=${i} outcome=truncated_to_safety_cap realCategoryCount=${realCategoryCount}`
        );
      }
    }

    // Location + timezone resolution and the transform live in buildExtractedEventMessage, shared
    // with the moderator re-extract Apply (AD-40).
    const { eventMessage, defaultLocation, discardedStages } = await buildExtractedEventMessage(event, {
      postId: message.postId,
      accountId: message.accountId,
      subscriberUserIds,
      sourcePostText: message.content,
      // Story 12.8 (D4): the count after the per-post cap; one event only gets its registration phones.
      postEventCount: events.length,
      // Story 12.2: a post that goes on in steps (slides beyond the carousel cap) cannot know its final event count, so it attaches no decoded link.
      decodedQrPayloads: env.cursorExtractionEnabled && unreadImageUrls.length > 0 ? undefined : decodedQrPayloads,
      geocodeSession,
    });
    eventMessages.push(eventMessage);
    discardedNonEventStages += discardedStages;
    defaultLocationForBackfill = defaultLocation;
    // Diagnostic only: the model's schedule count vs the built message's (see schedule-count-log.ts).
    logExtractionScheduleCounts({
      postId: message.postId,
      eventIndex: i,
      eventName: event.eventName,
      modelSchedules: event.schedules.length,
      messageSchedules: eventMessage.schedules.length,
    });

    // Per-event completeness logging signal (Story 3.6l, replaces the old single post-level
    // check). Logging-only -- no additional Gemini call, no automatic re-trigger.
    if (event.minScheduleCount !== undefined && event.schedules.length < event.minScheduleCount) {
      console.warn(
        `[processAiJob] Incomplete extraction for post ${message.postId}, event ${i}: ` +
          `minScheduleCount=${event.minScheduleCount}, actual schedules=${event.schedules.length}, ` +
          `expectedScheduleNames=${JSON.stringify((event.expectedScheduleNames ?? []).map((name) => scrubContactData(name).text))}`
      );
    }

    // Story 3.6p (AD-29) -- one eventsCompleteness entry per extracted event. actualScheduleCount
    // is the extraction-time count (event.schedules.length in the AJV-accepted payload), not the
    // later DB-persisted count (confirmed with the user, see Dev Notes "Design Decisions").
    eventsCompleteness.push({
      eventIndex: i,
      minScheduleCount: event.minScheduleCount ?? null,
      expectedScheduleNames: event.expectedScheduleNames ?? null,
      confidenceScore: event.confidenceScore,
      actualScheduleCount: event.schedules.length,
    });
  }

  // Story 11.4 (AC 19): one line per post while stage writes are off: how many non-`event` model stages a switch-on would have written.
  if (!env.stageWritesEnabled) {
    console.info(`[processAiJob] stage_writes=off post=${message.postId} discarded_non_event_stages=${discardedNonEventStages}`);
  }

  // Post-level completeness logging signal (Task 7.4).
  if (payload.minEventCount !== undefined && extractedEventCount < payload.minEventCount) {
    console.warn(
      `[processAiJob] Post ${message.postId} may be incompletely grouped: ` +
        `minEventCount=${payload.minEventCount}, actual events=${extractedEventCount}`
    );
  }

  // Story 3.6m (AD-28 Rule 1) — model self-reported face-signal, logged for correlation with
  // Story 3.6n's eventual ground-truth comparison. This value is also now persisted into
  // extraction_audit_logs below (Story 3.6p); this console.log is kept as-is (unchanged
  // behavior, per this story's own scope) in addition to that persistence. Guarded on
  // `!== undefined` (not truthiness) so a legitimate `hasFaceImage === false` result still
  // logs (AC4 distinguishes "absent" from "present but false" — a plain
  // `if (payload.hasFaceImage)` would incorrectly skip the false case).
  if (payload.hasFaceImage !== undefined) {
    console.log(
      `[processAiJob] Post ${message.postId} face signal: ` +
        `hasFaceImage=${payload.hasFaceImage}, faceImageCount=${payload.faceImageCount ?? null}`
    );
  }

  // Story 3.6p (AD-29) -- success-path audit-log write, after the per-event loop (every
  // eventsCompleteness entry is only knowable once that loop has run) and before step 7.5's
  // db.update(posts) call, still well before step 8's DataIngestionQueue enqueue. actualEventCount
  // is the post-truncation, pre-merge count, matching step 7.5's own extractedEventCount
  // exactly. auditLogId captures the inserted row's id for Story 3.6n/3.6o's own later backfill
  // call sites further down this same function body -- stays null if the write itself throws.
  let auditLogId: string | null = null;
  try {
    const { id } = await writeExtractionAuditLog({
      postId: message.postId,
      geminiModel: env.geminiModel,
      isEvent: true,
      hasFaceImage: payload.hasFaceImage ?? null,
      faceImageCount: payload.faceImageCount ?? null,
      minEventCount: payload.minEventCount ?? null,
      actualEventCount: extractedEventCount,
      groupingReason: payload.groupingReason ?? null,
      eventsCompleteness,
      aiImageInput,
      actualFaceDetectionCount: aiImageInput === 'blurred' ? (totalFaceDetectionCount ?? 0) : null,
    });
    auditLogId = id;
  } catch (auditErr) {
    console.error(`[processAiJob] Failed to write extraction_audit_logs row for post ${message.postId}:`, auditErr);
  }

  // 7.5. Persist post-level grouping facts (Task 5.1) -- the hidden prerequisite this story
  // must also do: posts.grouping_reason/extracted_event_count have existed since Story 3.6r
  // but nothing has written them until now. extractedEventCount here is the post-truncation, pre-merge count
  // (events kept after truncation, before any tier merge), not the model's raw count.
  await db
    .update(posts)
    .set({
      groupingReason: payload.groupingReason ?? null,
      extractedEventCount,
      title: scrubPostText(payload.postTitle?.trim())?.slice(0, 200) || null, // scrub first, then cut (a number cut in half would survive)
    })
    .where(eq(posts.id, message.postId));

  const defaultLocation = defaultLocationForBackfill;

  // 7.5a. Best-effort image rehosting to durable S3 -- post-level (one cover image per post,
  // Story 3.6e/3.6h/3.6l), runs unconditionally regardless of event count.
  const skipImageRehost = !isOptedIntoImageStorage;
  if (imageBytes && imageContentType && !skipImageRehost) {
    try {
      await rehostPostImageSeam(message.postId, imageBytes, imageContentType, env);
    } catch (rehostError) {
      console.error(
        `Post image re-hosting defensive wrapper caught an unexpected error for post ${message.postId}:`,
        rehostError
      );
    }
  }

  // 7.5b. Face-blurred durable thumbnail (Story 3.6n, AD-28) -- independent of
  // isImageStorageOptedIn (unlike the rehost block above); runs once per post, before the
  // per-event fan-out. Best-effort: any failure (including the timeout guard below) is caught,
  // logged, and leaves durableThumbnailUrl null without affecting extraction/ingestion.
  // AD-29 backfill ownership (AC9): this story owns the 'no_face_reported' and real-count
  // outcomes below; Story 3.6o's 'event_relevance_gate' outcome is one more nested condition
  // (now present in both the 'blurred' branch and the legacy branch below).
  // Story 3.21 (AC1/AC2, Task 6) -- three branches, checked in this order:
  //   a. aiImageInput === 'blurred': pre-AI detection (Story 3.20) already ran on the cover
  //      before the Gemini call -- reuse its result, never call detectAndBlurFacesSeam again.
  //   b. aiImageInput === 'text_only_fail_closed': the cover's own pre-AI blur failed/timed out
  //      -- do nothing, no retry against the original bytes (the same failure would repeat).
  //   c. otherwise ('original_mode_off' | 'original_owner_opted_in' | 'no_image_sent'): the
  //      existing Story 3.6n/3.6o pipeline, completely unchanged.
  if (aiImageInput === 'blurred') {
    // 7.5b (Story 3.6n, AD-28), continued -- Story 3.6o's relevance gate. Distinct from
    // Event.isExpiredForCurrentUser/computePastEventThreshold (a runtime, grace-period
    // visibility check re-evaluated per request for an already-viewing user, packages/domain) --
    // this is a one-time, build-time relevance check computed once here, with no grace period.
    const [postExpiryRow] = await db
      .select({ imageUrlExpiresAt: posts.imageUrlExpiresAt })
      .from(posts)
      .where(eq(posts.id, message.postId))
      .limit(1);
    const imageUrlExpiresAt = postExpiryRow?.imageUrlExpiresAt ?? null;
    const latestScheduleEnd = computeLatestScheduleEnd(events);
    // AD-12 Rule 3's "null is already-expired" convention: a null imageUrlExpiresAt, or an
    // unparseable/absent schedule end, can never prove the event is safe to skip -- fail open.
    const isStillRelevant = isThumbnailStillRelevant(imageUrlExpiresAt, latestScheduleEnd);

    // AC2: the face count is already known either way (detection already ran pre-AI), so
    // faceDetectionSkippedReason is never 'event_relevance_gate' for this branch -- only the
    // resize/upload/storage step is skipped when not relevant. The count is the whole-request
    // total (AD-29 Rule 7: cover + every surviving slide), the same value already written at
    // insert -- never the cover-only coverFaceCount, which would overwrite it for a carousel.
    await backfillFaceDetectionAuditResultSeam(auditLogId, {
      actualFaceDetectionCount: totalFaceDetectionCount ?? 0,
      faceDetectionSkippedReason: null,
    });

    if (isStillRelevant && blurredCoverImageBytes) {
      // Reuse the ALREADY-BLURRED cover bytes (Story 3.20) for the thumbnail -- never call
      // detectAndBlurFacesSeam again (AC1: one detection pass per image, not two).
      logFaceBlurMem('thumbnail-upload-before', { postId: message.postId });
      try {
        const storedUrl = await uploadFaceBlurThumbnailSeam(message.postId, blurredCoverImageBytes, env);
        logFaceBlurThumbnailOutcome(message.postId, storedUrl ? 'stored' : 'upload_failed');
      } catch (uploadError) {
        console.error(`Face-blur thumbnail upload failed for post ${message.postId}:`, uploadError);
        logFaceBlurThumbnailOutcome(message.postId, 'upload_failed');
      }
      logFaceBlurMem('thumbnail-upload-after', { postId: message.postId });
    } else {
      logFaceBlurThumbnailOutcome(message.postId, isStillRelevant ? 'not_attempted' : 'relevance_gated');
    }
  } else if (aiImageInput === 'text_only_fail_closed') {
    // The cover's own pre-AI blur failed or timed out (Story 3.20) -- no backfill, no
    // thumbnail upload, and explicitly no retry against the original imageBytes: the same
    // failure would repeat, and a timeout fallback would burn the budget again.
    console.warn(
      `[processAiJob] Skipping face-blur thumbnail for post ${message.postId}: ` +
        `the pre-AI cover blur failed closed (aiImageInput=text_only_fail_closed); not retrying.`
    );
    logFaceBlurThumbnailOutcome(message.postId, 'pre_ai_blur_failed_closed');
  } else if (imageBytes && imageContentType && payload.hasFaceImage === true) {
    // --- Story 3.6n/3.6o's existing pipeline, UNCHANGED below (aiImageInput is
    // 'original_mode_off', 'original_owner_opted_in', or 'no_image_sent' here) ---
    const [postExpiryRow] = await db
      .select({ imageUrlExpiresAt: posts.imageUrlExpiresAt })
      .from(posts)
      .where(eq(posts.id, message.postId))
      .limit(1);
    const imageUrlExpiresAt = postExpiryRow?.imageUrlExpiresAt ?? null;
    const latestScheduleEnd = computeLatestScheduleEnd(events);
    const isStillRelevant = isThumbnailStillRelevant(imageUrlExpiresAt, latestScheduleEnd);

    if (!isStillRelevant) {
      await backfillFaceDetectionAuditResultSeam(auditLogId, {
        actualFaceDetectionCount: null,
        faceDetectionSkippedReason: 'event_relevance_gate',
      });
      logFaceBlurThumbnailOutcome(message.postId, 'relevance_gated');
    } else {
      const remainingMs = deps?.getRemainingTimeInMillis ? deps.getRemainingTimeInMillis() : Infinity;
      if (remainingMs < env.faceBlurMinRemainingTimeMs) {
        console.warn(
          `[processAiJob] Skipping face-blur thumbnail for post ${message.postId}: ` +
            `only ${remainingMs}ms remaining (floor ${env.faceBlurMinRemainingTimeMs}ms).`
        );
        // No extraction_audit_logs backfill here -- documented residual gap, AC9.
        logFaceBlurThumbnailOutcome(message.postId, 'skipped_low_time_budget');
      } else {
        // Detection (Task 2) and the resize/upload step (Task 3) are kept as two separate steps
        // here, deliberately, so AC9's exact contract holds: the real detected face count is
        // backfilled as soon as detection itself succeeds, even if the LATER resize/upload step
        // then fails -- only a failure inside detection itself leaves both audit columns null
        // (the documented, accepted gap).
        let detectionResult: { buffer: Buffer; faceCount: number } | null = null;
        logFaceBlurMem('thumbnail-build-before', { postId: message.postId });
        try {
          detectionResult = await detectAndBlurFacesSeam(imageBytes, imageContentType);
        } catch (detectError) {
          console.error(`Face detection failed for post ${message.postId}:`, detectError);
          // No extraction_audit_logs backfill here -- documented residual gap, AC9 (an unexpected
          // failure inside detection itself leaves both columns null/null).
          logFaceBlurThumbnailOutcome(message.postId, 'detection_failed');
        }
        if (detectionResult) {
          await backfillFaceDetectionAuditResultSeam(auditLogId, {
            actualFaceDetectionCount: detectionResult.faceCount,
            faceDetectionSkippedReason: null,
          });
          // uploadFaceBlurThumbnailSeam is itself best-effort in production (its own try/catch,
          // Task 3, never throws) -- this outer try/catch is defense-in-depth matching AC6's
          // explicit wording ("if ... upload fails at any step ... the failure is caught"), so a
          // failure here (production or a test double) never propagates out of processAiJob and
          // never undoes the audit backfill already written above.
          try {
            const storedUrl = await uploadFaceBlurThumbnailSeam(message.postId, detectionResult.buffer, env);
            logFaceBlurThumbnailOutcome(message.postId, storedUrl ? 'stored' : 'upload_failed');
          } catch (uploadError) {
            console.error(`Face-blur thumbnail upload failed for post ${message.postId}:`, uploadError);
            logFaceBlurThumbnailOutcome(message.postId, 'upload_failed');
          }
        }
        logFaceBlurMem('thumbnail-build-after', { postId: message.postId });
      }
    }
  } else {
    await backfillFaceDetectionAuditResultSeam(auditLogId, {
      actualFaceDetectionCount: null,
      faceDetectionSkippedReason: 'no_face_reported',
    });
    logFaceBlurThumbnailOutcome(message.postId, 'not_attempted');
  }

  // 8. Assign deterministic extraction ordinals (Task 5.4/Task 2, AC7) -- by earliest schedule
  // start date, then normalized event name, then original index, never raw model-response
  // order, so a re-extraction that yields the same set of events produces the same ordinals.
  const orderedEventMessages = assignExtractionOrdinals(eventMessages);
  // Diagnostic only: post-level totals, to compare with the ingestor's per-event insert counts.
  logEnqueueTotals({
    postId: message.postId,
    events: orderedEventMessages.length,
    modelSchedules: events.reduce((total, e) => total + e.schedules.length, 0),
    enqueuedSchedules: orderedEventMessages.reduce((total, m) => total + m.schedules.length, 0),
  });

  // 8.1. Enqueue to DataIngestionQueue (or process inline in local dev) -- one message per
  // event (AC1). Best-effort (AC7): attempts every event's send even after one fails, retrying
  // each failed send up to 2 more times with a short backoff before giving up on it, so a
  // transient SQS error does not cost a second Gemini call. Only if a send still fails after
  // its retries does this throw -- the post is NOT marked extracted below, and the whole post
  // re-extracts on AIProcessingQueue redelivery (already-enqueued ordinals from the failed
  // attempt are harmless idempotent no-ops next time, per AC1/AC6).
  if (env.dataIngestionQueueUrl) {
    const enqueueErrors: unknown[] = [];
    for (const eventMessage of orderedEventMessages) {
      try {
        // Built once: the exact string sent is also what the diagnostic body size is measured on.
        const body = JSON.stringify(eventMessage);
        logEnqueueScheduleCounts({
          postId: message.postId,
          ordinal: eventMessage.extractionOrdinal,
          eventName: eventMessage.eventName,
          schedules: eventMessage.schedules.length,
          bodyBytes: Buffer.byteLength(body, 'utf8'),
        });
        await sendSqsMessageWithRetry(env.dataIngestionQueueUrl, body, {
          onAttemptFailed: (attempt, maxAttempts, err) =>
            console.warn(
              `[processAiJob] Enqueue attempt ${attempt}/${maxAttempts} failed for post ${message.postId}, ` +
                `ordinal ${eventMessage.extractionOrdinal}:`,
              err
            ),
        });
      } catch (err) {
        enqueueErrors.push(err);
      }
    }
    if (enqueueErrors.length > 0) {
      throw new Error(
        `[processAiJob] ${enqueueErrors.length}/${orderedEventMessages.length} event(s) failed to enqueue ` +
          `(after retries) for post ${message.postId}`
      );
    }
  } else if (env.dataIngestionInlineFallbackEnabled) {
    // No queue configured and inline fallback explicitly opted into (local dev only,
    // via DATA_INGESTION_INLINE_FALLBACK_ENABLED in a personal .env): process ingestion
    // inline instead of enqueuing, since there's no Lambda locally to drain the queue.
    // Fire-and-forget per event, mirroring the async decoupling of the real queue path above —
    // this is a local-dev-only convenience with no real queue to drain, not the production
    // failure surface AC7 is about, so no retry/best-effort bookkeeping is added here.
    for (const eventMessage of orderedEventMessages) {
      processIngestionJob(eventMessage).catch((err) => {
        console.error(
          `Failed to process ingestion job inline for post ${message.postId}, ordinal ${eventMessage.extractionOrdinal}:`,
          err
        );
      });
    }
  } else {
    throw new Error('DATA_INGESTION_QUEUE_URL is not configured');
  }

  // 8.5. If resolved defaultLocation is falsy, trigger location inference.
  // Runs after this post's events were already enqueued/ingested at step 8 using the
  // falsy defaultLocation resolved at step 6, so a successful inference here can only
  // benefit this account's *future* posts, never backfill the triggering event itself —
  // mirrors the same after-the-fact pattern already used in process-scrape-job.ts.
  if (!defaultLocation) {
    try {
      const post: ScrapedPost = {
        content: message.content,
        imageUrl: message.imageUrl,
        postUrl: message.postUrl,
        publishedAt: message.publishedAt,
        ownerDisplayName: message.ownerDisplayName,
        ownerUsername: message.ownerUsername,
      };
      await backfillAccountProfileAndInferDefaultLocationSeam(message.accountId, [post]);
    } catch (backfillErr) {
      console.warn(
        `[processAiJob] backfillAccountProfileAndInferDefaultLocation failed for ${message.accountId}:`,
        backfillErr
      );
    }
  }

  // 8.9. AD-46: with stepped extraction on, a post whose first window left slides unread may continue in steps. The
  // decision is made in code from what this request found (the model's plan never decides). A chain starts with a cursor
  // and a step message; the post stays unextracted (and a curator's caption stays readable) until the chain ends.
  let partialAfterFirstRequest = false;
  if (env.cursorExtractionEnabled && unreadImageUrls.length > 0) {
    const chain = await decideAndStartChain({
      message,
      groupingReason: payload.groupingReason ?? null,
      claimedItemCount: payload.claimedItemCount ?? null,
      atRisk: {
        outputSignals: atRisk,
        eventCount: payload.events.length,
        minEventCount: payload.minEventCount ?? null,
        skippedItemCount: payload.skippedItems?.length ?? 0,
      },
      unreadImageUrls,
      firstWindowImageCount,
      eventKeys: newEventsByKey([], events).keys,
      eventsFound: orderedEventMessages.length,
      nextOrdinal: orderedEventMessages.length,
    });
    if (chain.started) return;
    partialAfterFirstRequest = chain.partial;
  }

  // 9. Mark post extracted only after every event's message was successfully enqueued (AC7) --
  // a thrown enqueue failure above skips this entirely (and skips nulling a CURATOR_GUIDE
  // caption: Story 3.4o's nulling is meant to run only once extraction has actually completed).
  if (isCuratorGuide) {
    await db.update(posts).set({ content: null }).where(eq(posts.id, message.postId));
  }
  if (partialAfterFirstRequest) {
    // AD-50: slides were left unread (the chain was not allowed to go on); the post says so. Written before the post
    // is marked extracted, so a crash between the two writes cannot leave a finished post that hides the loss.
    await db.update(posts).set({ extractionPartial: true }).where(eq(posts.id, message.postId));
  }
  await markPostExtractedSeam(message.postId);
}
