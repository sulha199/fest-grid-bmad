#!/usr/bin/env tsx
/**
 * The CI side of the re-extract bridge (`.github/workflows/reextract-bridge.yml`): a moderator's AI session with no database or
 * vendor credentials re-extracts the post behind an event. Skill: `.claude/skills/moderator-reextract-event`; runbook:
 * `docs/infrastructure/9-reextract-bridge.md`.
 *
 *   tsx src/reextract-bridge.ts
 *
 * Everything comes from the environment (workflow inputs never reach the shell or the process list):
 *   BRIDGE_OP            export | preview | apply
 *   BRIDGE_RUN_TAG, BRIDGE_PUBLIC_KEY, BRIDGE_INVOKER_HASH     every op; the invoker must be a moderator
 *   BRIDGE_SLUGS, BRIDGE_RESCRAPE                              export
 *   BRIDGE_SHORTCODE, BRIDGE_KEY_TAG, BRIDGE_PAYLOAD           preview and apply
 *   REEXTRACT_SEAL_SECRET, REEXTRACT_APPLY_DISABLED (must be `false` or `0` for apply)
 *   DATABASE_URL, BACKEND_PORT, the vendor tokens (export) and GEOAPIFY_API_KEY (apply)
 *
 * THE LOG IS PUBLIC. It gets counts, fixed codes and the sealed block; whatever the backend code logs on the way is captured into
 * the sealed block instead.
 */
import { isModerationApplyEnabled, ModerationBridgeInputError, parseRunTag } from './lib/moderation-bridge/contract.js';
import { parsePublicKey, sealPayload } from './lib/moderation-bridge/seal.js';
import { derivePayloadKey, openInput, parseOp, parseRescrapeMode, parseShortcode, parseSlugs } from './lib/reextract-bridge/contract.js';
import { DedupReviewInvokerError, DedupReviewRoleError } from './lib/events/dedup-review-errors.js';
import { describeUnexpectedFailure } from './lib/events/dedup-review-failure.js';

const captured: string[] = [];

/** Backend code logs with `console`, and its text can carry names, URLs or bound parameters. */
function captureConsole(): void {
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    console[method] = (...args: unknown[]) => {
      if (captured.length < 50) captured.push(args.map((a) => (a instanceof Error ? (a.stack ?? a.message) : String(a))).join(' ').slice(0, 500));
    };
  }
}

function print(lines: string[]): Promise<void> {
  return new Promise((done, reject) => process.stdout.write(`${lines.join('\n')}\n`, (err) => (err ? reject(err) : done())));
}

async function main(): Promise<void> {
  const env = process.env;
  const op = parseOp(env.BRIDGE_OP);
  // Every input is checked before the database client is imported.
  if (op === 'apply' && !isModerationApplyEnabled(env.REEXTRACT_APPLY_DISABLED)) {
    throw new ModerationBridgeInputError('apply is switched off: REEXTRACT_APPLY_DISABLED must be exactly false or 0');
  }
  const runTag = parseRunTag(env.BRIDGE_RUN_TAG);
  const publicKey = parsePublicKey(env.BRIDGE_PUBLIC_KEY);
  const invokerHash = env.BRIDGE_INVOKER_HASH ?? '';
  if (!/^[0-9a-f]{64}$/.test(invokerHash)) throw new ModerationBridgeInputError('invoker_hash must be a SHA-256 hex digest');
  const slugs = op === 'export' ? parseSlugs(env.BRIDGE_SLUGS) : [];
  const rescrape = parseRescrapeMode(env.BRIDGE_RESCRAPE);
  const shortcode = op === 'export' ? '' : parseShortcode(env.BRIDGE_SHORTCODE);
  const payload =
    op === 'export' ? null : openInput(env.BRIDGE_PAYLOAD, derivePayloadKey(env.REEXTRACT_SEAL_SECRET, parseRunTag(env.BRIDGE_KEY_TAG), shortcode), shortcode);
  if (op === 'export') derivePayloadKey(env.REEXTRACT_SEAL_SECRET, runTag, 'check'); // fail before any scrape when the secret is missing

  captureConsole();
  const { db } = await import('./db/client.js');
  const { assertRoleBypassesRls } = await import('./lib/events/dedup-review-export.js');
  const { resolveInvokerUserId } = await import('./lib/events/dedup-review-apply.js');
  await assertRoleBypassesRls(db);
  const moderatorId = await resolveInvokerUserId(db, invokerHash);

  const head = { schemaVersion: 1, op, runTag, generatedAt: new Date().toISOString() };
  const send = async (summary: string, body: Record<string, unknown>) =>
    print([`re-extract bridge: ${op}: ${summary}`, ...sealPayload({ ...head, ...body, logs: captured }, publicKey, runTag)]);

  if (op === 'export') {
    const { exportPost, resolvePostsBySlugs } = await import('./lib/reextract-bridge/export.js');
    const resolved = await resolvePostsBySlugs(slugs);
    const posts = [];
    for (const [index, entry] of resolved.posts.entries()) {
      const exported = await exportPost(entry.postId, entry.slugs, rescrape);
      const payloadKey = derivePayloadKey(env.REEXTRACT_SEAL_SECRET, runTag, exported.shortcode).toString('base64');
      posts.push({ index: index + 1, ...exported, payloadKey, keyTag: runTag });
    }
    await send(`${posts.length} post(s), ${posts.filter((p) => p.rescrape.done).length} scraped`, {
      posts,
      notFound: resolved.notFound,
      noPost: resolved.noPost,
    });
    return;
  }

  const { previewReextraction, applyReextraction } = await import('./lib/reextract-bridge/run.js');
  if (op === 'preview') {
    const result = await previewReextraction(shortcode, payload as never);
    if (!result.valid) {
      await send('payload invalid', { valid: false, errors: result.errors });
      return;
    }
    await send(`${result.preview.events.length} item(s)`, { valid: true, preview: result.preview, pairing: result.pairing, existing: result.existing });
    return;
  }
  const result = await applyReextraction(shortcode, payload as never, moderatorId);
  await send(result.applied ? `applied, ${result.rollback.createdEventIds.length} new event(s)` : 'not applied', result);
}

/** The typed errors' fixed messages; for anything else only the class and the code. */
function describeFailure(err: unknown): string {
  if (err instanceof ModerationBridgeInputError) return `Invalid input: ${err.message}`;
  if (err instanceof DedupReviewInvokerError) return `Refused: ${err.message}`;
  if (err instanceof DedupReviewRoleError) return 'Refused: the database role cannot bypass row level security (docs/infrastructure/9-reextract-bridge.md).';
  return describeUnexpectedFailure(err, 'Re-extract bridge');
}

main().then(
  () => process.exit(0),
  (err) => {
    process.stderr.write(`${describeFailure(err)}\n`);
    process.exit(1);
  }
);
