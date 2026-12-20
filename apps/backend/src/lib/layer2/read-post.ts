/**
 * Story 11.15 -- the per-post read of the layer 2 re-read. Builds the PRODUCTION extraction request (frozen prompt, schema, caption wrapper,
 * image fetch and the same face-blur detector, always blurred, never the stored thumbnail), sends it through a `LocalModelReader`, validates
 * the answer with the production schema, runs the production post-extraction call and the one normalizer, and keeps FACTS ONLY. The caption
 * lives in memory for this call; nothing returned or logged holds a caption, a URL or an image.
 */
import {
  matchesChildrensDataKeywordFilter,
  pairPostEventsToItems,
  stripMalformedLocationKeywords,
  transformGeminiResponseToEventInfo,
  type GeminiEventPayload,
  type PairableExistingEvent,
} from '@festgrid/domain';
import type { ProcessingJobMessage } from '@festgrid/domain/posts';
import { detectRegistrationPhones, scrubContactData } from '@festgrid/domain/contact';
import { compileValidator } from '../../validation/validate.js';
import { extractedEventSchema } from '../../validation/extracted-event.schema.js';
import { buildGeminiExtractionRequest, type BuildGeminiExtractionRequestResult } from '../ai-processor/build-gemini-request.js';
import { runPostExtractionCall, type PostExtractionGeminiCall } from '../ai-processor/post-extraction-call.js';
import { LAYER2_ANSWER_FORMAT, clampAnswer, type Layer2Answer, type Layer2AnswerEvent } from './layer2-answer.js';
import { DEFAULT_CLI_TIMEOUT_MS, LocalModelError, stripJsonFence, type LocalModelImage, type LocalModelReader, type LocalModelRequest } from './local-model-reader.js';

const validateExtractedEvent = compileValidator<any>(extractedEventSchema);

/**
 * Each request of a read gets this long (the CLI is slower than the gateway). LONGER than the CLI's own timeout, so the CLI gives up first
 * and its booked cost is on the ledger before the race in the post-extraction call gives up on a call that is still running.
 */
export const LAYER2_REQUEST_TIMEOUT_MS = DEFAULT_CLI_TIMEOUT_MS + 60_000;

/** No call is started with less than this left of the budget (the CLI would stop at once and the cap would be nominal). */
export const MIN_CALL_BUDGET_USD = 0.01;

export interface Layer2SourcePost {
  id: string;
  /** The caption to read: stored, or fetched by a re-scrape and held in memory. `''` or null is no caption. */
  content: string | null;
  /** The full-resolution cover link or re-hosted full copy, NEVER `durable_thumbnail_url`. */
  imageUrl: string | null;
  additionalImageUrls: string[];
  coverExpiresAt: Date | null;
  publishedAt: string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  curator: boolean;
}

export interface Layer2StoredEventRef extends PairableExistingEvent {
  /** The price strings stored on the event's schedule rows (the tier input of arm S, AC 5). */
  priceTexts: string[];
}

export interface ReadPostInput {
  post: Layer2SourcePost;
  storedEvents: Layer2StoredEventRef[];
  reader: LocalModelReader;
  now: Date;
  maxEvents: number;
  maxCarouselImages: number;
  /** The spending left for THIS post: no call starts once its cost (failed calls included) reaches it, and each call is capped at what remains. */
  maxCostUsd?: number;
  /** Test seam; default is the production builder. */
  buildRequest?: (message: ProcessingJobMessage, options: Record<string, unknown>) => Promise<BuildGeminiExtractionRequestResult>;
}

export type ReadPostOutcome = 'read' | 'no-input' | 'failed';

export interface ReadPostResult {
  outcome: ReadPostOutcome;
  answer?: Layer2Answer;
  costUsd: number;
  /** Requests sent to the reader (the main call, its retry and the post-extraction calls). */
  requests: number;
  /** Class only, never a message. */
  failure?: string;
}

function textOf(contents: unknown): { text: string; images: LocalModelImage[] } {
  if (typeof contents === 'string') return { text: contents, images: [] };
  const parts = Array.isArray(contents) ? (contents as Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>) : [];
  return {
    text: parts.find((part) => typeof part.text === 'string')?.text ?? '',
    images: parts.filter((part) => part.inlineData).map((part) => ({ mimeType: part.inlineData!.mimeType, dataBase64: part.inlineData!.data })),
  };
}

/** The production builder logs the image link of a failed fetch; no URL may reach this run's output. */
async function withQuietConsole<T>(work: () => Promise<T>): Promise<T> {
  const saved = { error: console.error, warn: console.warn, log: console.log, info: console.info };
  console.error = console.warn = console.log = console.info = () => undefined;
  try {
    return await work();
  } finally {
    Object.assign(console, saved);
  }
}

function startDatesOf(event: GeminiEventPayload): string[] {
  return [...new Set((event.schedules ?? []).map((s) => s.eventStartDate).filter((d): d is string => typeof d === 'string' && d !== ''))].sort();
}

export async function readPost(input: ReadPostInput): Promise<ReadPostResult> {
  const { post, reader } = input;
  const caption = post.content ?? '';
  let costUsd = 0;
  let requests = 0;
  const call = async (request: LocalModelRequest): Promise<string> => {
    const remaining = input.maxCostUsd === undefined ? undefined : input.maxCostUsd - costUsd;
    if (remaining !== undefined && remaining < MIN_CALL_BUDGET_USD) throw new LocalModelError('budget');
    requests += 1;
    try {
      const response = await reader.read(remaining === undefined ? request : { ...request, maxBudgetUsd: remaining });
      costUsd += response.costUsd;
      return response.text;
    } catch (error) {
      // A failed call may still have been billed: it goes on the ledger.
      if (error instanceof LocalModelError) costUsd += error.costUsd;
      throw error;
    }
  };

  try {
    // An in-memory message for the request builder only (never enqueued): `satisfies`, the form the ratchet in
    // `enqueue-post-for-processing.test.ts` lists for non-enqueue sites.
    const message = {
      postId: post.id,
      accountId: '',
      content: caption,
      imageUrl: post.imageUrl ?? undefined,
      additionalImageUrls: post.additionalImageUrls,
      postUrl: '',
      publishedAt: post.publishedAt,
      ownerUsername: post.ownerUsername,
      ownerDisplayName: post.ownerDisplayName,
    } satisfies ProcessingJobMessage;
    const build = input.buildRequest ?? buildGeminiExtractionRequest;
    // Always blurred (AD-28 Rule 10, owner answer 2026-11-28): the forced option does not depend on any environment switch.
    const built = await withQuietConsole(() =>
      build(message, {
        blurFacesBeforeAi: { isOwnerOptedIn: false },
        maxCarouselImages: input.maxCarouselImages,
        slidesWhenCoverFails: true,
        coverExpiresAt: post.coverExpiresAt,
      }),
    );
    const { text: userText, images: sentImages } = textOf(built.request.contents);
    // Only blurred images reach the model: anything else is dropped, never sent as the original.
    const images = built.aiImageInput === 'blurred' ? sentImages : [];
    if (caption.trim() === '' && images.length === 0) return { outcome: 'no-input', costUsd, requests };

    const mainRequest: LocalModelRequest = {
      systemInstruction: built.request.systemInstruction ?? '',
      text: userText,
      images,
      responseSchema: built.request.responseSchema,
    };
    let payload: any = null;
    for (let attempt = 0; attempt < 2 && payload === null; attempt++) {
      try {
        const parsed = JSON.parse(stripJsonFence(await call(mainRequest)));
        stripMalformedLocationKeywords(parsed);
        if (validateExtractedEvent(parsed)) payload = parsed;
      } catch (error) {
        if (error instanceof Error && error.name === 'LocalModelError') throw error;
        /* unparsable text: retried once */
      }
    }
    if (payload === null) return { outcome: 'failed', failure: 'invalid-answer', costUsd, requests };

    const extracted: GeminiEventPayload[] = payload.isEvent === false || !Array.isArray(payload.events) ? [] : payload.events.slice(0, input.maxEvents);

    // Pair to the stored events of the post: the one-event arm gets the STORED price strings (AC 5).
    const pairing = pairPostEventsToItems(
      input.storedEvents,
      extracted.map((event, index) => ({ index, eventName: event.eventName, startDates: startDatesOf(event) })),
    );
    const storedById = new Map(input.storedEvents.map((event) => [event.id, event]));
    const first = pairing.items[0];
    const storedPriceTexts =
      extracted.length === 1 ? [first && first.kind === 'reuse' ? storedById.get(first.eventId)?.priceTexts ?? [] : []] : undefined;

    // A call that returned a JSON object counts as answered, even when the object holds nothing ("the model found no name" is an answer);
    // a call that threw or returned text that is no JSON object is a failure.
    let postCallsAnswered = 0;
    const adapted: PostExtractionGeminiCall = async (request) => {
      const text = stripJsonFence(
        await call({
          systemInstruction: request.systemInstruction ?? '',
          text: typeof request.contents === 'string' ? request.contents : '',
          images: [],
          responseSchema: request.responseSchema,
        }),
      );
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) postCallsAnswered += 1;
      } catch {
        /* not JSON: the post-extraction call fails on it and the answer is not counted */
      }
      return { text };
    };
    const postCall = await withQuietConsole(() =>
      runPostExtractionCall(extracted, {
        callGemini: adapted,
        subscriberUserIds: [],
        sourceText: caption,
        postId: post.id,
        timeoutMs: LAYER2_REQUEST_TIMEOUT_MS,
        ...(storedPriceTexts ? { storedPriceTexts } : {}),
      }),
    );

    // A call that FAILED (it threw, timed out or returned no JSON object) must not be saved as a good read: the post would be skipped on
    // resume with no core name and no tiers. An answer that holds nothing is saved (its naming status reads 'failed' too, so the count of
    // answered calls decides, not the status).
    if (extracted.length > 0 && postCallsAnswered < postCall.requests) {
      return { outcome: 'failed', failure: 'post-call', costUsd, requests };
    }

    // An image-only read cannot be checked against the keyword filter, so it is treated as children's data (no performers kept).
    const childrensData = matchesChildrensDataKeywordFilter(caption) || (caption.trim() === '' && images.length > 0);
    const detectedPhones = detectRegistrationPhones(caption);
    const events: Layer2AnswerEvent[] = extracted.map((event) => {
      const info = transformGeminiResponseToEventInfo(event, {
        postId: post.id,
        sourceSocialMediaAccountId: '',
        resolvedScheduleLocations: new Map(),
        sourcePostText: caption,
        // Story 12.8: the same detector output the AI processor passes, so the local reader scrubs and attaches like production.
        detectedPhones,
        postEventCount: extracted.length,
        childrensDataMatch: childrensData,
      });
      return {
        eventName: scrubContactData(event.eventName).text,
        startDates: startDatesOf(event),
        coreEventName: info.coreEventName ?? null,
        activityType: info.activityType ?? null,
        prizes: info.prizes ?? [],
        promos: info.promos ?? [],
        inclusions: info.inclusions ?? [],
        isFree: info.isFree === true ? true : null,
        eventTiers: info.eventTiers ?? [],
        schedules: info.schedules.map((schedule) => ({
          eventStartDate: schedule.eventStartDate ?? null,
          title: schedule.title ?? null,
          performers: (schedule.performers ?? []).filter((name) => typeof name === 'string' && name.trim() !== '').map((name) => name.trim()),
        })),
      };
    });

    const answer: Layer2Answer = clampAnswer({
      format: LAYER2_ANSWER_FORMAT,
      postId: post.id,
      readAt: input.now.toISOString(),
      read: {
        caption: caption.trim() !== '',
        imagesRead: images.length,
        imagesAvailable: built.imagesAvailable,
        childrensData,
        curator: post.curator,
        partial: built.imageOutcomes.overCapSlides > 0,
      },
      events,
    });
    return { outcome: 'read', answer, costUsd, requests };
  } catch (error) {
    // The class only: an error text can quote a caption fragment or a link. A model error adds its kind (a closed list), so a missing binary,
    // a timeout and a budget stop can be told apart.
    const failure = error instanceof LocalModelError ? `LocalModelError:${error.kind}` : error instanceof Error ? error.name.slice(0, 40) : 'unknown';
    return { outcome: 'failed', failure, costUsd, requests };
  }
}
