import { getCachedEmbed, setCachedEmbed } from './cache-store.js';
import { InstagramOEmbedAdapterResult } from './types.js';
import { trackExternalCall } from '../observability/request-tracker.js';

// Chosen because oEmbed content for a given Instagram post is effectively static day-to-day
// and even a single request per event-detail view stays trivially under Meta's ~1,000
// req/hour tokenless budget. Not mandated by any AC; safe to tune later.
export const INSTAGRAM_OEMBED_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const INSTAGRAM_OEMBED_ENDPOINT = 'https://graph.facebook.com/v25.0/instagram_oembed';
export const INSTAGRAM_OEMBED_TIMEOUT_MS = 8000;
// How long a timeout or a network error is remembered, so that repeated views of one post do not each wait and call again.
export const INSTAGRAM_OEMBED_FAILURE_TTL_MS = 2 * 60 * 1000;

/**
 * Resolves a post URL to its Instagram oEmbed HTML via Meta's tokenless oEmbed endpoint
 * (Meta reversed the access-token requirement 2026-06-15). Best-effort, non-throwing:
 * any non-2xx response, malformed JSON, missing/empty `html`, network error, or thrown
 * exception resolves to `{ status: 'UNAVAILABLE' }` rather than propagating -- mirroring
 * rehostPostImage's failure-handling pattern (log via console.error, never throw).
 *
 * What Meta answered is cached for a day; a timeout or a network error is not an answer, so it is cached only briefly.
 */
export async function resolveInstagramOEmbed(postUrl: string): Promise<InstagramOEmbedAdapterResult> {
  const cached = await getCachedEmbed(postUrl);
  if (cached) {
    return cached;
  }

  let result: InstagramOEmbedAdapterResult;
  let ttlMs = INSTAGRAM_OEMBED_CACHE_TTL_MS;
  try {
    // `omitscript=true` drops Meta's own inline <script src=".../embed.js"> tag from the
    // returned `html` (the blockquote stays). The frontend (InstagramEmbed.tsx's
    // loadInstagramEmbedScript) already loads embed.js once per page itself, so the inline
    // script would be redundant — and omitting it keeps the cached payload and the GraphQL
    // wire smaller. No behavior change: the embed still renders via the separately-loaded script.
    const url = `${INSTAGRAM_OEMBED_ENDPOINT}?url=${encodeURIComponent(postUrl)}&omitscript=true`;
    result = await trackExternalCall('oembed', fetchOEmbed(url));
  } catch (error) {
    console.error(`Instagram oEmbed resolution failed for post URL ${postUrl}:`, error);
    result = { status: 'UNAVAILABLE' };
    // A SyntaxError is a response that arrived and is not JSON; anything else thrown here means no complete response arrived.
    if (!(error instanceof SyntaxError)) {
      ttlMs = INSTAGRAM_OEMBED_FAILURE_TTL_MS;
    }
  }

  await setCachedEmbed(postUrl, result, ttlMs);

  return result;
}

async function fetchOEmbed(url: string): Promise<InstagramOEmbedAdapterResult> {
  // The signal also covers reading the body.
  const response = await fetch(url, { signal: AbortSignal.timeout(INSTAGRAM_OEMBED_TIMEOUT_MS) });
  if (!response.ok) {
    return { status: 'UNAVAILABLE' };
  }
  const body = await response.json();
  const html = body?.html;
  return typeof html === 'string' && html.length > 0 ? { status: 'AVAILABLE', html } : { status: 'UNAVAILABLE' };
}
