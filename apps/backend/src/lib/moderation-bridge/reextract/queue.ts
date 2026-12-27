/**
 * The `reextract` queue of the moderation bridge (`src/moderation-bridge.ts`), run for a verified moderator: `export` the post
 * behind each slug, `validate` (the write-free preview) or `apply` one post's payload.
 */
import { derivePayloadKey, type ReextractRequest } from './contract.js';
import { exportPost, resolvePostsBySlugs } from './export.js';
import { applyReextraction, previewReextraction, type ReextractPayload } from './run.js';

export async function runReextractQueue(
  request: ReextractRequest,
  { moderatorId, runTag, secret }: { moderatorId: string; runTag: string; secret: string | undefined }
): Promise<{ summary: string; body: Record<string, unknown> }> {
  if (request.op === 'export') {
    const resolved = await resolvePostsBySlugs(request.slugs);
    const posts = [];
    for (const [index, entry] of resolved.posts.entries()) {
      const exported = await exportPost(entry.postId, entry.slugs, request.rescrape);
      const payloadKey = derivePayloadKey(secret, runTag, exported.shortcode).toString('base64');
      posts.push({ index: index + 1, ...exported, payloadKey, keyTag: runTag });
    }
    return {
      summary: `${posts.length} post(s), ${posts.filter((p) => p.rescrape.done).length} scraped`,
      body: { posts, notFound: resolved.notFound, noPost: resolved.noPost },
    };
  }

  const payload = request.payload as ReextractPayload;
  if (request.op === 'validate') {
    const result = await previewReextraction(request.shortcode, payload);
    if (!result.valid) return { summary: 'payload invalid', body: { valid: false, errors: result.errors } };
    return {
      summary: `${result.preview.events.length} item(s)`,
      body: { valid: true, preview: result.preview, pairing: result.pairing, existing: result.existing },
    };
  }
  const result = await applyReextraction(request.shortcode, payload, moderatorId);
  return { summary: result.applied ? `applied, ${result.rollback.createdEventIds.length} new event(s)` : 'not applied', body: result };
}
