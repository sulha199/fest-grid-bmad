#!/usr/bin/env tsx
/**
 * The CI side of the moderation bridge (`.github/workflows/moderation-bridge.yml`): an AI session with no database
 * credentials reads a moderation queue and applies its decisions through here.
 *
 *   tsx src/moderation-bridge.ts
 *
 * Everything comes from the environment (workflow inputs never reach the shell or the process list):
 *   BRIDGE_OP            export | validate | apply
 *   BRIDGE_QUEUE         reports | default-locations | account-types | unprocessed-payloads | ghost-posts | event-groups (export only)
 *                        | reextract (BRIDGE_DECISIONS carries its request and every op needs BRIDGE_INVOKER_HASH; it reads
 *                        REEXTRACT_SEAL_SECRET, REEXTRACT_APPLY_DISABLED and the vendor tokens)
 *   BRIDGE_RUN_TAG       names the run
 *   BRIDGE_PUBLIC_KEY    base64 DER RSA public key the output is sealed to
 *   BRIDGE_LIMIT, BRIDGE_SKIP_IDS                        export
 *   BRIDGE_DECISIONS, BRIDGE_INVOKER_HASH                validate and apply
 *   MODERATION_APPLY_DISABLED (must be `false` or `0` for apply), MODERATION_PER_RUN_CAP
 *   DATABASE_URL, BACKEND_PORT, and GEOAPIFY_API_KEY for a location correction
 *
 * THE LOG IS PUBLIC. It gets counts, fixed codes and the sealed block; whatever the backend code logs on the way is
 * captured into the sealed block instead.
 */
import {
  isModerationApplyEnabled,
  ModerationBridgeInputError,
  parseDecisions,
  parseExportLimit,
  parsePerRunCap,
  parseQueue,
  parseRunTag,
  parseSkipIds,
} from './lib/moderation-bridge/contract.js';
import { parseReextractRequest, REEXTRACT_QUEUE } from './lib/moderation-bridge/reextract/contract.js';
import { parsePublicKey, sealPayload } from './lib/moderation-bridge/seal.js';
import { DedupReviewInvokerError, DedupReviewRoleError } from './lib/events/dedup-review-errors.js';
import { describeUnexpectedFailure } from './lib/events/dedup-review-failure.js';

const captured: string[] = [];

/** Backend code logs with `console`, and its text can carry names or bound parameters. */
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
  const op = env.BRIDGE_OP;
  if (op !== 'export' && op !== 'validate' && op !== 'apply') throw new ModerationBridgeInputError('op must be export, validate or apply');
  // Every input is checked before the database client is imported.
  const reextract = env.BRIDGE_QUEUE === REEXTRACT_QUEUE;
  const killSwitch = reextract ? 'REEXTRACT_APPLY_DISABLED' : 'MODERATION_APPLY_DISABLED';
  if (op === 'apply' && !isModerationApplyEnabled(env[killSwitch])) {
    throw new ModerationBridgeInputError(`apply is switched off: ${killSwitch} must be exactly false or 0`);
  }
  if (reextract) return runReextract(op);
  const queue = parseQueue(env.BRIDGE_QUEUE);
  const runTag = parseRunTag(env.BRIDGE_RUN_TAG);
  const publicKey = parsePublicKey(env.BRIDGE_PUBLIC_KEY);
  const listOptions = op === 'export' ? { limit: parseExportLimit(env.BRIDGE_LIMIT), skipIds: parseSkipIds(env.BRIDGE_SKIP_IDS) } : null;
  const decisions = op === 'export' ? [] : parseDecisions(queue, env.BRIDGE_DECISIONS);
  const perRunCap = parsePerRunCap(env.MODERATION_PER_RUN_CAP);
  const invokerHash = env.BRIDGE_INVOKER_HASH ?? '';
  if (op !== 'export' && !/^[0-9a-f]{64}$/.test(invokerHash)) throw new ModerationBridgeInputError('invoker_hash must be a SHA-256 hex digest');

  captureConsole();
  const { db } = await import('./db/client.js');
  const { runInReadOnlyTransaction, assertRoleBypassesRls } = await import('./lib/events/dedup-review-export.js');
  const { listModerationItems, listFinishedCancelledReportEventIds } = await import('./lib/moderation-bridge/queues.js');

  const head = { schemaVersion: 1, op, queue, runTag, generatedAt: new Date().toISOString() };
  if (listOptions) {
    const { items, finishedSkipped } = await runInReadOnlyTransaction(db, async (tx) => {
      await assertRoleBypassesRls(tx);
      return {
        items: await listModerationItems(tx, queue, listOptions),
        // Only the report queue leaves finished events out; the session needs their ids so it does not close their escalations.
        finishedSkipped: queue === 'reports' ? await listFinishedCancelledReportEventIds(tx) : [],
      };
    });
    const leftOut = finishedSkipped.length > 0 ? `, ${finishedSkipped.length} finished event(s) left out` : '';
    await print([`moderation bridge: ${op} ${queue}: ${items.length} item(s)${leftOut}`, ...sealPayload({ ...head, items, finishedSkipped, logs: captured }, publicKey, runTag)]);
    return;
  }

  const { resolveInvokerUserId } = await import('./lib/events/dedup-review-apply.js');
  const { runModerationDecisions } = await import('./lib/moderation-bridge/apply.js');
  const input = { queue, decisions, mode: op as 'validate' | 'apply', perRunCap };
  const results =
    op === 'validate'
      ? await runInReadOnlyTransaction(db, async (tx) => {
          await assertRoleBypassesRls(tx);
          return runModerationDecisions({ ...input, moderatorId: await resolveInvokerUserId(tx, invokerHash) }, tx);
        })
      : await (async () => {
          await assertRoleBypassesRls(db);
          return runModerationDecisions({ ...input, moderatorId: await resolveInvokerUserId(db, invokerHash) });
        })();

  const counts = { applied: 0, eligible: 0, skipped: 0 };
  for (const result of results) counts[result.outcome] += 1;
  await print([
    `moderation bridge: ${op} ${queue}: applied ${counts.applied}, eligible ${counts.eligible}, skipped ${counts.skipped}`,
    ...sealPayload({ ...head, counts, results, logs: captured }, publicKey, runTag),
  ]);
}

/** The `reextract` queue: a request instead of decisions, and a moderator for every op, export included. */
async function runReextract(op: 'export' | 'validate' | 'apply'): Promise<void> {
  const env = process.env;
  const runTag = parseRunTag(env.BRIDGE_RUN_TAG);
  const publicKey = parsePublicKey(env.BRIDGE_PUBLIC_KEY);
  const invokerHash = env.BRIDGE_INVOKER_HASH ?? '';
  if (!/^[0-9a-f]{64}$/.test(invokerHash)) throw new ModerationBridgeInputError('invoker_hash must be a SHA-256 hex digest');
  const request = parseReextractRequest(op, env.BRIDGE_DECISIONS, env.REEXTRACT_SEAL_SECRET, runTag);

  captureConsole();
  const { db } = await import('./db/client.js');
  const { assertRoleBypassesRls } = await import('./lib/events/dedup-review-export.js');
  const { resolveInvokerUserId } = await import('./lib/events/dedup-review-apply.js');
  await assertRoleBypassesRls(db);
  const moderatorId = await resolveInvokerUserId(db, invokerHash);

  const { runReextractQueue } = await import('./lib/moderation-bridge/reextract/queue.js');
  const { summary, body } = await runReextractQueue(request, { moderatorId, runTag, secret: env.REEXTRACT_SEAL_SECRET });
  const head = { schemaVersion: 1, op, queue: REEXTRACT_QUEUE, runTag, generatedAt: new Date().toISOString() };
  await print([`moderation bridge: ${op} ${REEXTRACT_QUEUE}: ${summary}`, ...sealPayload({ ...head, ...body, logs: captured }, publicKey, runTag)]);
}

/** The typed errors' fixed messages; for anything else only the class and the code. */
function describeFailure(err: unknown): string {
  if (err instanceof ModerationBridgeInputError) return `Invalid input: ${err.message}`;
  if (err instanceof DedupReviewInvokerError) return `Refused: ${err.message}`;
  // The shared check's own message names the dedup review's secret.
  if (err instanceof DedupReviewRoleError) return 'Refused: the database role cannot bypass row level security (docs/infrastructure/8-moderation-bridge.md, 9-reextract-bridge.md).';
  return describeUnexpectedFailure(err, 'Moderation bridge');
}

main().then(
  () => process.exit(0),
  (err) => {
    process.stderr.write(`${describeFailure(err)}\n`);
    process.exit(1);
  }
);
