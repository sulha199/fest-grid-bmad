// The `reextract` queue of the moderation bridge's client: `bridge.mjs --queue reextract` hands over to this file.
//
//   node bridge.mjs export   --queue reextract --slugs a,b --out DIR [--rescrape auto|always|never]
//   node bridge.mjs export   --queue reextract --pending 3 --out DIR [--exclude id,id]
//                            (the posts waiting for a Claude re-read, at most 5; --exclude leaves out the ids this run already saw)
//   node bridge.mjs validate --queue reextract --export DIR/export.json --shortcode X --payload payload.json --out FILE
//   node bridge.mjs apply    --queue reextract --export DIR/export.json --shortcode X --payload payload.json --out FILE
//
// Every op reads the moderator's email from MODERATOR_EMAIL; only its SHA-256 leaves this machine. --out must be outside
// the repository (or under private/): it holds captions, names and images.
import { createCipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { assertOutsideRepo, BridgeError, createRunKeys, dispatchAndRead, emailHash, gh, WORKFLOW } from '../moderation-bridge/bridge.mjs';

/** GitHub's limit on the inputs of one dispatch. */
const MAX_INPUT_CHARS = 65_000;
const DEFAULT_TIMEOUT_MINUTES = 65;

export function parseArgs(argv) {
  const [op, ...rest] = argv;
  if (!['export', 'validate', 'apply'].includes(op)) throw new BridgeError('usage: bridge.mjs <export|validate|apply> --queue reextract [...]');
  const required = op === 'export' ? ['queue', 'out'] : ['queue', 'export', 'shortcode', 'payload', 'out'];
  const known = [...required, 'timeout-minutes', ...(op === 'export' ? ['slugs', 'pending', 'exclude', 'rescrape'] : [])];
  const options = {};
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i].replace(/^--/, '');
    if (!rest[i].startsWith('--') || !known.includes(name) || rest[i + 1] === undefined) throw new BridgeError(`unexpected argument ${rest[i]}`);
    options[name] = rest[i + 1];
  }
  for (const name of required) if (!options[name]) throw new BridgeError(`--${name} is required`);
  if (op === 'export' && Boolean(options.slugs) === Boolean(options.pending)) throw new BridgeError('export takes --slugs or --pending');
  return { op, ...options };
}

/** base64 of iv (12) | tag (16) | AES-256-GCM(gzip(JSON)), bound to the shortcode: what `openInput` of the backend reads. */
export function sealInput(payload, key, shortcode) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(shortcode));
  const data = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(payload)))), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

/** The validate and apply request for one post: the payload file plus what the export knows, sealed with the post's key. */
export function payloadRequest(exported, shortcode, payload) {
  const post = exported.posts.find((p) => p.shortcode === shortcode);
  if (!post) throw new BridgeError(`the export holds no post ${shortcode}`);
  const full = {
    events: payload.events,
    groupingReason: payload.groupingReason,
    postTitle: payload.postTitle,
    caption: post.caption,
    imagesRead: post.images.filter((image) => image.file).length,
    imagesAvailable: post.slidesKnown,
    outcome: payload.outcome,
  };
  return { shortcode, keyTag: post.keyTag, payload: sealInput(full, Buffer.from(post.payloadKey, 'base64'), shortcode) };
}

/** Writes the images beside `export.json` and replaces their bytes with the file paths. */
export function writeImages(result, directory) {
  for (const post of result.posts) {
    const folder = join(directory, post.shortcode.replace(/[^A-Za-z0-9_-]/g, '_'));
    mkdirSync(folder, { recursive: true });
    post.images = post.images.map(({ slide, jpeg }) => {
      if (!jpeg) return { slide, file: null };
      const file = join(folder, `slide-${String(slide).padStart(2, '0')}.jpg`);
      writeFileSync(file, Buffer.from(jpeg, 'base64'), { mode: 0o600 });
      return { slide, file };
    });
  }
  return result;
}

export async function runReextract(argv, { env = process.env, ghCall = gh, wait, now = Date.now } = {}) {
  const options = parseArgs(argv);
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  let out = assertOutsideRepo(options.out, repoRoot);
  if (options.op === 'export') {
    mkdirSync(out, { recursive: true });
    out = assertOutsideRepo(join(out, 'export.json'), repoRoot);
  }
  if (!env.MODERATOR_EMAIL) throw new BridgeError('set MODERATOR_EMAIL to the account email of the invoking moderator');
  const repo = env.MODERATION_BRIDGE_REPO || ghCall(['api', 'repos/{owner}/{repo}', '--jq', '.full_name']).trim();

  const { runTag, publicKey, privateKey } = createRunKeys('mb', now);
  const request =
    options.op === 'export'
      ? {
          ...(options.pending ? { pending: options.pending } : { slugs: options.slugs }),
          ...(options.exclude ? { exclude: options.exclude } : {}),
          ...(options.rescrape ? { rescrape: options.rescrape } : {}),
        }
      : payloadRequest(JSON.parse(readFileSync(options.export, 'utf8')), options.shortcode, JSON.parse(readFileSync(options.payload, 'utf8')));
  const inputs = {
    op: options.op,
    queue: 'reextract',
    run_tag: runTag,
    public_key: publicKey,
    invoker_hash: emailHash(env.MODERATOR_EMAIL),
    decisions: JSON.stringify(request),
  };
  const size = JSON.stringify(inputs).length;
  if (size > MAX_INPUT_CHARS) {
    throw new BridgeError(`the sealed payload is too large for a workflow input (${size} characters, at most ${MAX_INPUT_CHARS}): use reextract-event-local`);
  }

  const timeoutMs = Number(options['timeout-minutes'] ?? DEFAULT_TIMEOUT_MINUTES) * 60_000;
  const title = `Moderation Bridge ${options.op} reextract tag=${runTag}`;
  const opened = await dispatchAndRead({ repo, workflow: WORKFLOW, inputs, title, runTag, privateKey, ghCall, wait, now, timeoutMs });
  const payload = options.op === 'export' ? writeImages(opened.payload, dirname(out)) : opened.payload;
  writeFileSync(out, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
  return { out, runUrl: opened.runUrl, payload, summary: summarize(payload) };
}

/** A short console summary; names and captions stay in the file. */
export function summarize(result) {
  if (result.op === 'export') {
    return [
      ...result.posts.map(
        (p) =>
          `#${p.index} ${p.url} shortcode=${p.shortcode} caption=${p.captionSource ?? 'none'} images=${p.images.filter((i) => i.file).length}/${p.slidesKnown} scrape=${p.rescrape.done ? p.rescrape.result : p.rescrape.result === 'refused' ? 'refused' : 'no'} events=${p.linkedEvents.length}${p.waiting ? ` id=${p.postId} waiting=${p.waiting.reason} claimed=${p.waiting.claimedEvents ?? 'unknown'}` : ''}${p.chainInFlight ? ' CHAIN IN FLIGHT' : ''}`
      ),
      ...(result.notFound.length ? [`slugs not found: ${result.notFound.join(', ')}`] : []),
      ...(result.noPost.length ? [`slugs with no post: ${result.noPost.join(', ')}`] : []),
      ...(result.failed?.length ? [`could not be exported, post ids: ${result.failed.join(', ')}`] : []),
      ...(result.posts.length === 0 && !result.notFound.length && !result.noPost.length && !result.failed?.length ? ['no post is waiting'] : []),
    ].join('\n');
  }
  if (result.dismissed) return result.applied ? `dismissed (${result.dismissed}): out of the queue` : `dismissal (${result.dismissed}) is valid, nothing written`;
  if (result.op === 'validate') {
    if (!result.valid) return `payload INVALID:\n${result.errors.join('\n')}`;
    const tiers = {};
    for (const event of result.preview.events) tiers[event.dedup.tier] = (tiers[event.dedup.tier] ?? 0) + 1;
    const count = (kind) => result.pairing.items.filter((i) => i.kind === kind).length;
    return `items=${result.preview.events.length} reuse=${count('reuse')} new=${count('new')} orphans=${result.pairing.orphanEventIds.length} dedup=${JSON.stringify(tiers)}`;
  }
  return result.applied ? `applied: ${result.rollback.createdEventIds.length} new event(s), ${result.events.length} linked${result.marked === false ? ' (still in the queue)' : ''}` : `NOT applied: ${result.errors.join('; ')}`;
}
