import { logFaceBlurMem } from './face-blur-mem-log.js';
import {
  type ProcessingJobMessage,
  type AiImageInput,
  type ReextractFetchedImageState,
  type ReextractImageOutcomes,
  classifyUnreadImage,
  dedupeImageUrlsByFileName,
} from '@festgrid/domain/posts';
import { type GeminiCallRequest } from '../ai-gateway/gemini-client.js';
import { renderEventCategoryGlossary } from '../ai-gateway/render-event-category-glossary.js';
import { loadBackendEnv } from '../../env.js';
import { buildExtractionRequestParts, type ExtractionVariant } from './extraction-variant.js';
// Story 11.1 (AD-61): the production prompt and response schema live in production-extraction-variant.ts, and nowhere else.
// The builder reaches them through the extraction port.
import { extractionPort } from '../ports/extraction.js';
// Story 3.20 (Task 3.6) -- detect-and-blur-faces.ts imports `@tensorflow/tfjs`/
// `tfjs-backend-wasm`/`sharp`/`@vladmandic/face-api` at module top level. Fixed 2026-10-04
// (prod incident): this is deliberately NOT a static import -- see `blurImageForRequest`
// below, which dynamic-imports it instead, only on the branch real callers gate behind
// `options.blurFacesBeforeAi`. A static import here was reachable from `resolvers.ts`'s
// `extractEventDataFromUrl` (apiLambda) even though that resolver never passes the option,
// crashing apiLambda at cold start since it has no sharp native binary.

export interface BuildGeminiExtractionRequestResult {
  request: GeminiCallRequest;
  // Always the ORIGINAL, unblurred cover bytes (AC4) -- Story 3.6e's re-host reads this
  // unconditionally, regardless of whether blurFacesBeforeAiOptions below ran.
  imageBytes?: Buffer;
  imageContentType?: string;
  // Story 3.20 (AC5) -- additive, optional fields populated only when the cover was actually
  // routed through detectAndBlurFacesSeam (i.e. blurFacesBeforeAi was on and the owner was not
  // opted in), regardless of whether a face was found (detectAndBlurFaces already returns the
  // original bytes with faceCount: 0 when none is found -- these fields are still meaningful).
  // Never required/consumed by this story's own callers -- Story 3.21 reuses them to avoid a
  // second detection for the Story 3.6n thumbnail stage.
  blurredCoverImageBytes?: Buffer;
  coverFaceCount?: number;
  // Story 3.21 (AC1/AC3) -- always set, every branch: which image shape the AI actually
  // received for this attempt. See this function's own derivation logic below for the exact
  // precedence (no image sent; cover fetch failed; mode off; owner opted in; cover blur
  // failed closed; cover blurred successfully).
  aiImageInput: AiImageInput;
  // Story 3.21 (AC3, AD-29 Rule 7) -- present ONLY when aiImageInput === 'blurred'. The sum of
  // detectAndBlurFacesSeam's own faceCount across every image actually sent (cover + every
  // surviving slide) -- never just the cover alone, and never 0 when detection didn't run.
  totalFaceDetectionCount?: number;
  // AD-40 amendment (BUG-099) -- images the post lists (cover plus every slide, before the cap) and
  // images actually inlined into the request, so a caller can report a shortfall instead of
  // silently reading fewer images than the post has.
  imagesAvailable: number;
  imagesSent: number;
  // AD-46: the slides this request did not read (those beyond the carousel cap, in slide order), and how many images
  // (cover included) the first window covers. A stepped extraction continues from them (AD-47).
  unreadImageUrls: string[];
  firstWindowImageCount: number;
  // Story 10.6a -- what became of each image, in order: the cover, the slides tried and the count of slides beyond the cap. No URL
  // leaves this function (the unread links are classified inside it). Existing callers ignore it.
  imageOutcomes: ReextractImageOutcomes;
  // Story 12.2 -- present ONLY when the caller passed `qrDecode`: the raw strings the QR decoder read from the images this request fetched (cover
  // and inlined slides), in image order. Never part of `request`, never logged; the domain rules decide what becomes a registration option.
  decodedQrPayloads?: string[];
}

export interface BuildGeminiExtractionRequestOptions {
  // Story 3.20 (AC1/AC2) -- when present and isOwnerOptedIn is false, every image sent to
  // Gemini (cover + each carousel slide) is blurred before being inlined into the request.
  // Absent, or isOwnerOptedIn: true, leaves every one of this function's four call sites'
  // existing byte-for-byte behavior completely unchanged (AC4) -- this is a structural property
  // of the signature (an optional second argument no other caller passes), not a runtime branch
  // that could drift.
  blurFacesBeforeAi?: {
    isOwnerOptedIn: boolean;
    // Lambda Context's getRemainingTimeInMillis, threaded through from the same
    // ProcessAiJobDeps.getRemainingTimeInMillis Story 3.6n already added to processAiJob -- no
    // second Lambda-context plumbing path. Absent (e.g. no Lambda context, as in a script/test)
    // is treated as unlimited remaining time (Infinity), never as "time's up".
    getRemainingTimeInMillis?: () => number;
  };
  // AD-40 amendment (BUG-099) -- moderator re-extract only. Overrides env.maxCarouselImages (the
  // ingestion cap) for this one request.
  maxCarouselImages?: number;
  // AD-40 amendment (BUG-099) -- moderator re-extract only. When the cover cannot be FETCHED (an
  // expired hotlink), still try the carousel slides instead of going text-only. Off by default so
  // ingestion's request shape, aiImageInput and thumbnail/blur bookkeeping stay exactly as before:
  // a slides-only request would carry aiImageInput 'blurred' with no cover bytes for them to read.
  slidesWhenCoverFails?: boolean;
  // Story 10.6a -- moderator re-extract only. The stored post's `image_url_expires_at`: the cover's fallback expiry when its link has no `oe`
  // parameter, so a failed cover reads as expired exactly when the refresh rule (`postImagesNeedRefresh`) calls it expired.
  coverExpiresAt?: Date | null;
  // Story 11.1 (AD-61) -- the prompt and response schema this request carries. Absent: the production variant. Only the
  // system instruction, the response schema and the output cap come from it; contents (images, blur, caption wrapper) never do.
  variant?: ExtractionVariant;
  // Story 12.2 (AD-57 Rule 4) -- opt-in: decode the QR codes of every image this request fetches (on the original bytes, before the blur, one image at
  // a time) and return them as `decodedQrPayloads`. Absent: no decoder module is loaded and the function behaves exactly as before. A decode problem
  // is skipped (fail open) and never reaches the cover's or a slide's catch. The request the model receives is never changed by it.
  qrDecode?: {
    getRemainingTimeInMillis?: () => number;
  };
}

export async function buildGeminiExtractionRequest(
  message: ProcessingJobMessage,
  options?: BuildGeminiExtractionRequestOptions
): Promise<BuildGeminiExtractionRequestResult> {
  const env = loadBackendEnv();
  // Story 0.52 (AD-44 Rule 4): rendered once here, the one place that formats it. A variant's text places it before the publish
  // date, so any provider-side prefix caching still sees a stable prompt prefix (checked by extraction-variant-checks.ts).
  const categoryGlossary = renderEventCategoryGlossary();

  const publishDate = message.publishedAt.substring(0, 10);

  const maxEvents = env.maxExtractedEventsPerPost;

  // A candidate variant (replay gate, tests) builds its own parts; production asks the port.
  const promptContext = { publishDate, maxEvents, categoryGlossary };
  const parts = options?.variant
    ? buildExtractionRequestParts(options.variant, promptContext, env)
    : await extractionPort.mainRequestParts(promptContext, { geminiMaxOutputTokens: env.geminiMaxOutputTokens });

  const accountName = message.ownerDisplayName?.trim() || message.ownerUsername?.trim() || '';
  // A post with no caption (the event is in its image) must not send an empty text part, which Gemini rejects.
  const captionText = message.content.trim() === '' ? '(no caption)' : message.content;
  const captionWithAccountContext = accountName
    ? `Account Name Metadata: "${accountName}"\nPost Content:\n"${captionText}"`
    : captionText;

  // BUG-101 -- a stored post's slide list can repeat the cover (file name, not whole URL,
  // matches a different signed query) when it was ingested by the pre-fix Apify adapter.
  // De-duplicate cover + slides by file name here, at read time, so the already-stored rows are
  // covered without a backfill: a repeated slide is never fetched, never spends one of the
  // caller's MAX_REEXTRACT_CAROUSEL_IMAGES slots, and is never double-counted in imagesAvailable.
  const dedupedImageUrls = dedupeImageUrlsByFileName([message.imageUrl, ...(message.additionalImageUrls ?? [])]);
  const dedupedAdditionalImageUrls = message.imageUrl ? dedupedImageUrls.slice(1) : dedupedImageUrls;

  const unreadImageUrls = dedupedAdditionalImageUrls.slice(options?.maxCarouselImages ?? env.maxCarouselImages);

  let contents: any = captionWithAccountContext;
  let imageBytes: Buffer | undefined;
  let imageContentType: string | undefined;
  let blurredCoverImageBytes: Buffer | undefined;
  let coverFaceCount: number | undefined;
  // Story 3.21 (AC3) -- defaults to 'no_image_sent' and is only ever advanced forward below,
  // never reset backward by the outer catch: a cover-fetch failure (never reaches past the
  // fetch) leaves this at its default; a cover blur failure (reaches past the fetch, throws
  // inside blurImageForRequest) is tagged 'text_only_fail_closed' BEFORE the throw, so the
  // outer catch's text-only fallback does not need to -- and must not -- touch this value.
  let aiImageInput: AiImageInput = 'no_image_sent';
  let totalFaceDetectionCount: number | undefined;

  // Story 3.20 (AC1/AC2) -- only active when the caller passed the option AND the post's
  // PUBLISHER has not opted in to image storage. Both conditions collapse to false (skip all
  // blur calls, AC4) when options.blurFacesBeforeAi is absent (the three other callers) or
  // isOwnerOptedIn is true.
  const blurGate = options?.blurFacesBeforeAi;
  const shouldBlur = blurGate !== undefined && !blurGate.isOwnerOptedIn;

  // Story 3.20 (Task 3.2/3.3) -- blurs imageBuffer in place of the original before it is
  // base64-inlined. Fails closed: throws (never returns the original) when the remaining-time
  // budget is too low, or when detectAndBlurFacesSeam itself throws -- letting the caller's own
  // try/catch decide what "drop this image" means (text-only fallback for the cover, `continue`
  // for a slide), so the original is NEVER the fallback (AC3).
  async function blurImageForRequest(imageBuffer: Buffer, contentType: string): Promise<{ data: string; blurred: Buffer; faceCount: number }> {
    const remainingMs = blurGate?.getRemainingTimeInMillis?.() ?? Infinity;
    if (remainingMs < env.faceBlurMinRemainingTimeMs) {
      throw new Error(
        `Face-blur time budget too low for post ${message.postId}: ${remainingMs}ms remaining, need at least ${env.faceBlurMinRemainingTimeMs}ms`
      );
    }
    // Dynamic import, deliberately only here (see this file's top-of-file comment) -- only
    // reached when `shouldBlur` is true, i.e. a caller passed `blurFacesBeforeAi` AND the owner
    // isn't opted in. A test that overrides the seam via `setDetectAndBlurFacesSeam` before
    // calling into this file still works: that override mutates the SAME module binding this
    // dynamic import resolves to. This import() runs AFTER the remainingMs budget check above,
    // but that's not a time-budget leak for the one real caller (processAiJob): process-ai-job.ts
    // keeps its OWN import of detect-and-blur-faces.ts static and deliberately so (see that
    // file's top comment) -- by the time processAiJob ever calls into this function, Node has
    // already loaded/cached this exact module at that earlier static import, so this is a cache
    // hit, not fresh module-load cost (raised and verified during this fix's own review).
    const { detectAndBlurFacesSeam } = await import('./detect-and-blur-faces.js');
    // Sequential by construction (AD-28 Rule 10, Task 3.3) -- every call site below awaits this
    // one image at a time, cover first then each slide in order, never concurrently.
    logFaceBlurMem('pre-ai-blur-before', { postId: message.postId });
    const result = await detectAndBlurFacesSeam(imageBuffer, contentType);
    return { data: result.buffer.toString('base64'), blurred: result.buffer, faceCount: result.faceCount };
  }

  let slideFailedClosed = false;

  // Story 12.2 -- one decode session per request, created on the first image (a dynamic import, like the blur module: the decoder and its
  // WebAssembly module load only when a caller asked for them). Fail open: whatever goes wrong here is swallowed, so the image still goes on.
  const qrDecodeGate = options?.qrDecode;
  let qrSession: import('./decode-qr-codes.js').QrDecodeSession | undefined;
  async function decodeQrOfFetchedImage(imageBuffer: Buffer): Promise<void> {
    if (!qrDecodeGate) return;
    try {
      if (!qrSession) {
        const { createQrDecodeSession } = await import('./decode-qr-codes.js');
        qrSession = createQrDecodeSession({ postId: message.postId, getRemainingTimeInMillis: qrDecodeGate.getRemainingTimeInMillis });
      }
      await qrSession.decodeImage(imageBuffer);
    } catch {
      // Nothing is logged: an error text could carry image or payload detail. The image is read by the model as usual.
    }
  }

  // Story 10.6a -- one outcome per image. A slide that is never attempted (the cover failed and `slidesWhenCoverFails` is off, or the
  // cover's blur failed closed so the request went text-only) counts as unavailable; a failed fetch or blur is classified by the
  // image's own link expiry. The read outcomes are set only where an image is inlined, so their number equals `imagesSent`.
  const coverUrl = message.imageUrl || undefined;
  let coverOutcome: ReextractFetchedImageState | null = coverUrl ? 'NOT_READ_UNAVAILABLE' : null;
  const slideOutcomes: ReextractFetchedImageState[] = dedupedAdditionalImageUrls
    .slice(0, options?.maxCarouselImages ?? env.maxCarouselImages)
    .map(() => 'NOT_READ_UNAVAILABLE');
  const unreadOutcome = (url: string, storedExpiry: Date | null = null): ReextractFetchedImageState => classifyUnreadImage(url, new Date(), storedExpiry);

  // Story 3.6l: batch any additional carousel (Sidecar) slide images into the SAME request,
  // in slide order, stopping at the cap (MAX_CAROUSEL_IMAGES, or the caller's override). AD-13:
  // batched not sequential -- a carousel post still costs exactly ONE MAIN extraction request (Story 11.4 adds the post-extraction
  // call after it: a post now costs 2 requests with one event and 3 with two or more). Each slide is
  // fetched inside its OWN try/catch so a single slide failure can never trigger the outer
  // cover-failure fallback below (which would otherwise wipe out the already-succeeded cover image
  // and switch to text-only). Extracted into a function (BUG-099) so the cover-fetch-failed path of
  // a moderator re-extract can run the same loop; every line of the per-slide behavior is unchanged.
  async function appendSlideImages(): Promise<void> {
    if (!dedupedAdditionalImageUrls.length) return;
    const slidesToFetch = dedupedAdditionalImageUrls.slice(0, options?.maxCarouselImages ?? env.maxCarouselImages);
    for (const [slideIndex, slideUrl] of slidesToFetch.entries()) {
      let blurAttempted = false;
      try {
        const slideResponse = await fetch(slideUrl);
        if (!slideResponse.ok) {
          console.error(`Carousel slide-fetch failed for post ${message.postId} (image index ${slideIndex + 1}, status ${slideResponse.status}); skipping slide`, slideUrl);
          slideOutcomes[slideIndex] = unreadOutcome(slideUrl);
          continue;
        }
        const slideContentType = slideResponse.headers.get('content-type') || 'image/jpeg';
        if (!slideContentType.startsWith('image/')) {
          console.error(`Carousel slide content-type is not an image: ${slideContentType}; skipping slide for post ${message.postId} (image index ${slideIndex + 1})`, slideUrl);
          slideOutcomes[slideIndex] = unreadOutcome(slideUrl);
          continue;
        }
        const slideArrayBuffer = await slideResponse.arrayBuffer();
        const slideBuffer = Buffer.from(slideArrayBuffer);
        await decodeQrOfFetchedImage(slideBuffer);

        // Story 3.20 (Task 3.3/7.2) -- blurImageForRequest's own time-budget check (above)
        // throws BEFORE ever calling detectAndBlurFacesSeam when the floor isn't met, so the
        // catch below drops this slide without having invoked the seam for it -- the same
        // fail-closed outcome as the seam itself throwing, no separate pre-check needed.
        let slideDataForRequest = slideBuffer.toString('base64');
        if (shouldBlur) {
          blurAttempted = true;
          const blurResult = await blurImageForRequest(slideBuffer, slideContentType);
          slideDataForRequest = blurResult.data;
          // Story 3.21 (AC3, Task 2.3, AD-29 Rule 7) -- add this slide's own faceCount into
          // the running total. On the normal path the cover already succeeded, so aiImageInput is
          // already 'blurred' and the total already seeded; on the cover-fetch-failed path
          // (BUG-099) this is the first image, so both are set here.
          aiImageInput = 'blurred';
          totalFaceDetectionCount = (totalFaceDetectionCount ?? 0) + blurResult.faceCount;
        } else if (aiImageInput === 'no_image_sent') {
          // Only reachable on the cover-fetch-failed path: no cover ever set the label.
          aiImageInput = blurGate === undefined ? 'original_mode_off' : 'original_owner_opted_in';
        }

        contents.push({
          inlineData: {
            mimeType: slideContentType,
            data: slideDataForRequest
          }
        });
        slideOutcomes[slideIndex] = 'READ';
      } catch (error) {
        // Best-effort: skip only this slide (whether the failure was the fetch or the blur);
        // the cover and all other successfully-processed slides remain in the request (AC2/AC3).
        // Only a failed BLUR is fail-closed; a fetch error is just a missing slide.
        if (blurAttempted) slideFailedClosed = true;
        slideOutcomes[slideIndex] = unreadOutcome(slideUrl);
        console.error(`Carousel slide-fetch/blur failed for post ${message.postId} (image index ${slideIndex + 1}); skipping slide`, slideUrl, error);
      }
    }
  }

  // BUG-099 (moderator re-extract only) -- no usable cover: try the slides alone. With none inlined
  // the request stays text-only exactly as without this option.
  async function sendSlidesWithoutCover(): Promise<void> {
    if (!options?.slidesWhenCoverFails || !dedupedAdditionalImageUrls.length) return;
    contents = [{ text: captionWithAccountContext }];
    await appendSlideImages();
    if (contents.length === 1) {
      contents = captionWithAccountContext;
      if (slideFailedClosed) aiImageInput = 'text_only_fail_closed';
    }
  }

  if (message.imageUrl) {
    try {
      const response = await fetch(message.imageUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch image: Status ${response.status}`);
      }
      const contentType = response.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        throw new Error(`Fetch response content-type is not an image: ${contentType}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // AC4: imageBytes always carries the ORIGINAL, unblurred cover bytes, unconditionally --
      // set here, before any blur attempt, and never reassigned below.
      imageBytes = buffer;
      imageContentType = contentType;
      await decodeQrOfFetchedImage(buffer);

      let coverDataForRequest = buffer.toString('base64');
      if (shouldBlur) {
        // Story 3.21 (AC3, Task 2.2e) -- tentatively tag as the fail-closed outcome BEFORE
        // calling the seam: if blurImageForRequest throws (budget too low, or
        // detectAndBlurFacesSeam itself failing), execution jumps straight to this function's
        // outer catch below (which falls back to text-only and never reaches the carousel loop
        // for the cover's own failure, Task 3.2) -- leaving aiImageInput at this tagged value,
        // never back at the 'no_image_sent' default. Overwritten to 'blurred' only once the
        // seam call below actually returns successfully.
        aiImageInput = 'text_only_fail_closed';
        const blurResult = await blurImageForRequest(buffer, contentType);
        coverDataForRequest = blurResult.data;
        blurredCoverImageBytes = blurResult.blurred;
        coverFaceCount = blurResult.faceCount;
        // Story 3.21 (AC3, Task 2.2f/2.3) -- the cover's own detection succeeded: this attempt's
        // aiImageInput is 'blurred', and the running sum (AD-29 Rule 7: across every image sent)
        // starts from the cover's own count.
        aiImageInput = 'blurred';
        totalFaceDetectionCount = blurResult.faceCount;
      } else {
        // Story 3.21 (AC3, Task 2.2c/2.2d) -- cover fetched OK, no blur attempted: disambiguate
        // "the option was never passed" (mode off) from "passed, but this owner opted in".
        aiImageInput = blurGate === undefined ? 'original_mode_off' : 'original_owner_opted_in';
      }

      contents = [
        { text: captionWithAccountContext },
        {
          inlineData: {
            mimeType: contentType,
            data: coverDataForRequest
          }
        }
      ];
      coverOutcome = 'READ';

      // Story 3.6l: batch any additional carousel (Sidecar) slide images into the SAME request
      // (see appendSlideImages above).
      await appendSlideImages();
    } catch (error) {
      console.error(`Multimodal extraction image processing failed for post ${message.postId} (image index 0, cover):`, error);
      coverOutcome = unreadOutcome(message.imageUrl!, options?.coverExpiresAt ?? null);
      // Fallback to text-only caption extraction. Never the original, unblurred cover bytes
      // (AC3) -- `contents` is reset to the caption text only.
      contents = captionWithAccountContext;

      // BUG-099 (moderator re-extract only) -- an expired cover hotlink says nothing about the
      // slides, which are separate URLs. `aiImageInput === 'no_image_sent'` identifies a cover
      // FETCH failure (a blur failure is tagged 'text_only_fail_closed' before it throws and stays
      // text-only, fail-closed).
      if (aiImageInput === 'no_image_sent') await sendSlidesWithoutCover();
    }
  } else {
    // A post that lists slides but no cover (BUG-099, moderator re-extract only).
    await sendSlidesWithoutCover();
  }

  const request: GeminiCallRequest = {
    contents,
    systemInstruction: parts.systemInstruction,
    responseSchema: parts.responseSchema,
    responseMimeType: 'application/json',
    // Story 3.6s (AC3) — explicit response-size cap (the variant's, else GEMINI_MAX_OUTPUT_TOKENS).
    maxOutputTokens: parts.maxOutputTokens,
  };

  logFaceBlurMem('gemini-request-built', { postId: message.postId, imagesSent: Array.isArray(contents) ? contents.length - 1 : 0 });

  return {
    request,
    imageBytes,
    imageContentType,
    blurredCoverImageBytes,
    coverFaceCount,
    aiImageInput,
    totalFaceDetectionCount,
    // BUG-101 -- counts the de-duplicated list (cover + distinct slides), never a repeated cover twice.
    imagesAvailable: (message.imageUrl ? 1 : 0) + dedupedAdditionalImageUrls.length,
    imagesSent: Array.isArray(contents) ? contents.length - 1 : 0,
    unreadImageUrls,
    firstWindowImageCount: dedupedImageUrls.length - unreadImageUrls.length,
    imageOutcomes: { cover: coverOutcome, slides: slideOutcomes, overCapSlides: unreadImageUrls.length },
    // Absent-not-empty for a caller that did not ask: its result is byte for byte what it was.
    ...(qrDecodeGate ? { decodedQrPayloads: qrSession ? qrSession.finish() : [] } : {})
  };
}
