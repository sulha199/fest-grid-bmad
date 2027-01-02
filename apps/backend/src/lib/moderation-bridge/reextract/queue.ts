/**
 * The `reextract` queue of the moderation bridge (`src/moderation-bridge.ts`), run for a verified moderator: `export` the post
 * behind each slug, `validate` (the write-free preview) or `apply` one post's payload.
 */
import { derivePayloadKey, type ReextractRequest } from './contract.js';
import { exportPost, resolvePostsBySlugs } from './export.js';
import { findPendingRereads } from './pending.js';
import { applyReextraction, dismissReread, previewReextraction, type ReextractPayload } from './run.js';

export async function runReextractQueue(
  request: ReextractRequest,
  { moderatorId, runTag, secret }: { moderatorId: string; runTag: string; secret: string | undefined }
): Promise<{ summary: string; body: Record<string, unknown> }> {
  if (request.op === 'export') {
    const pending = request.pending ? await findPendingRereads({ limit: request.pending, exclude: request.exclude }) : null;
    const resolved = pending
      ? { posts: pending.map((entry) => ({ postId: entry.postId, slugs: [] as string[] })), notFound: [], noPost: [] }
      : await resolvePostsBySlugs(request.slugs);
    const posts = [];
    const failed: string[] = [];
    for (const [index, entry] of resolved.posts.entries()) {
      try {
        const exported = await exportPost(entry.postId, entry.slugs, request.rescrape);
        const payloadKey = derivePayloadKey(secret, runTag, exported.shortcode).toString('base64');
        posts.push({ index: index + 1, postId: entry.postId, ...exported, ...(pending ? { waiting: pending[index] } : {}), payloadKey, keyTag: runTag });
      } catch (error) {
        // One broken post must not stop the queue; a request by slug still fails as a whole.
        if (!pending) throw error;
        console.warn(`[moderation-bridge:reextract] a waiting post could not be exported (${error instanceof Error ? error.name : 'error'})`);
        failed.push(entry.postId);
      }
    }
    return {
      summary: `${posts.length} post(s), ${posts.filter((p) => p.rescrape.done).length} scraped`,
      body: { posts, notFound: resolved.notFound, noPost: resolved.noPost, ...(failed.length ? { failed } : {}) },
    };
  }

  const payload = request.payload as ReextractPayload;
  if (payload.outcome !== undefined) {
    const result = await dismissReread(request.shortcode, payload, { write: request.op === 'apply' });
    return { summary: !result.valid ? 'payload invalid' : result.applied ? 'dismissed' : 'dismissal checked', body: result };
  }
  if (request.op === 'validate') {
    const result = await previewReextraction(request.shortcode, payload);
    if (!result.valid) return { summary: 'payload invalid', body: { valid: false, errors: result.errors } };
    return {
      summary: `${result.preview.events.length} item(s)`,
      body: { valid: true, preview: result.preview, pairing: result.pairing, existing: result.existing },
    };
  }
  const result = await applyReextraction(request.shortcode, payload, moderatorId);
  const summary = result.applied ? `applied, ${result.rollback.createdEventIds.length} new event(s)${result.marked ? '' : ', still waiting'}` : 'not applied';
  return { summary, body: result };
}
