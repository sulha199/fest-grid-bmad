#!/usr/bin/env node
// The caller side of the re-extract bridge (.github/workflows/reextract-bridge.yml). Node built-ins and `gh` only.
//
//   node reextract-bridge.mjs export  --slugs a,b --out DIR [--rescrape auto|always|never]
//   node reextract-bridge.mjs preview --export DIR/export.json --shortcode X --payload payload.json --out FILE
//   node reextract-bridge.mjs apply   --export DIR/export.json --shortcode X --payload payload.json --out FILE
//
// Every op reads the moderator's email from MODERATOR_EMAIL; only its SHA-256 leaves this machine. --out must be outside
// the repository (or under private/): it holds captions, names and images.
import { createCipheriv, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { assertOutsideRepo, BridgeError, createRunKeys, dispatchAndRead, emailHash } from '../moderation-bridge/bridge.mjs';

export const WORKFLOW = 'reextract-bridge.yml';
/** GitHub's limit on the inputs of one dispatch. */
const MAX_INPUT_CHARS = 65_000;
const DEFAULT_TIMEOUT_MINUTES = 65;

export function parseArgs(argv) {
  const [op, ...rest] = argv;
  if (!['export', 'preview', 'apply'].includes(op)) throw new BridgeError('usage: reextract-bridge.mjs <export|preview|apply> [...] (see the header)');
  const required = op === 'export' ? ['slugs', 'out'] : ['export', 'shortcode', 'payload', 'out'];
  const known = [...required, 'timeout-minutes', ...(op === 'export' ? ['rescrape'] : [])];
  const options = {};
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i].replace(/^--/, '');
    if (!rest[i].startsWith('--') || !known.includes(name) || rest[i + 1] === undefined) throw new BridgeError(`unexpected argument ${rest[i]}`);
    options[name] = rest[i + 1];
  }
  for (const name of required) if (!options[name]) throw new BridgeError(`--${name} is required`);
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

/** The preview and apply inputs for one post: the payload file plus what the export knows, sealed with the post's key. */
export function payloadInputs(exported, shortcode, payload) {
  const post = exported.posts.find((p) => p.shortcode === shortcode);
  if (!post) throw new BridgeError(`the export holds no post ${shortcode}`);
  const full = {
    events: payload.events,
    groupingReason: payload.groupingReason,
    postTitle: payload.postTitle,
    caption: post.caption,
    imagesRead: post.images.filter((image) => image.file).length,
    imagesAvailable: post.slidesKnown,
  };
  return { shortcode, key_tag: post.keyTag, payload: sealInput(full, Buffer.from(post.payloadKey, 'base64'), shortcode) };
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

function gh(args, input) {
  return execFileSync('gh', args, { encoding: 'utf8', input, maxBuffer: 256 * 1024 * 1024 });
}

export async function run(argv, { env = process.env, ghCall = gh, wait, now = Date.now } = {}) {
  const options = parseArgs(argv);
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  let out = assertOutsideRepo(options.out, repoRoot);
  if (options.op === 'export') {
    mkdirSync(out, { recursive: true });
    out = assertOutsideRepo(join(out, 'export.json'), repoRoot);
  }
  if (!env.MODERATOR_EMAIL) throw new BridgeError('set MODERATOR_EMAIL to the account email of the invoking moderator');
  const repo = env.MODERATION_BRIDGE_REPO || ghCall(['api', 'repos/{owner}/{repo}', '--jq', '.full_name']).trim();

  const { runTag, publicKey, privateKey } = createRunKeys('rx', now);
  const inputs = { op: options.op, run_tag: runTag, public_key: publicKey, invoker_hash: emailHash(env.MODERATOR_EMAIL) };
  if (options.op === 'export') {
    inputs.slugs = options.slugs;
    if (options.rescrape) inputs.rescrape = options.rescrape;
  } else {
    const exported = JSON.parse(readFileSync(options.export, 'utf8'));
    Object.assign(inputs, payloadInputs(exported, options.shortcode, JSON.parse(readFileSync(options.payload, 'utf8'))));
  }
  const size = JSON.stringify(inputs).length;
  if (size > MAX_INPUT_CHARS) {
    throw new BridgeError(`the sealed payload is too large for a workflow input (${size} characters, at most ${MAX_INPUT_CHARS}): use reextract-event-local`);
  }

  const timeoutMs = Number(options['timeout-minutes'] ?? DEFAULT_TIMEOUT_MINUTES) * 60_000;
  const title = `Reextract Bridge ${options.op} tag=${runTag}`;
  const { payload, runUrl } = await dispatchAndRead({ repo, workflow: WORKFLOW, inputs, title, runTag, privateKey, ghCall, wait, now, timeoutMs });
  const result = options.op === 'export' ? writeImages(payload, dirname(out)) : payload;
  writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600 });
  return { out, runUrl, result };
}

/** A short console summary; names and captions stay in the file. */
export function summarize(result) {
  if (result.op === 'export') {
    return [
      ...result.posts.map(
        (p) =>
          `#${p.index} ${p.url} shortcode=${p.shortcode} caption=${p.captionSource ?? 'none'} images=${p.images.filter((i) => i.file).length}/${p.slidesKnown} scrape=${p.rescrape.done ? p.rescrape.result : p.rescrape.result === 'refused' ? 'refused' : 'no'} events=${p.linkedEvents.length}${p.chainInFlight ? ' CHAIN IN FLIGHT' : ''}`
      ),
      ...(result.notFound.length ? [`slugs not found: ${result.notFound.join(', ')}`] : []),
      ...(result.noPost.length ? [`slugs with no post: ${result.noPost.join(', ')}`] : []),
    ].join('\n');
  }
  if (result.op === 'preview') {
    if (!result.valid) return `payload INVALID:\n${result.errors.join('\n')}`;
    const tiers = {};
    for (const event of result.preview.events) tiers[event.dedup.tier] = (tiers[event.dedup.tier] ?? 0) + 1;
    const count = (kind) => result.pairing.items.filter((i) => i.kind === kind).length;
    return `items=${result.preview.events.length} reuse=${count('reuse')} new=${count('new')} orphans=${result.pairing.orphanEventIds.length} dedup=${JSON.stringify(tiers)}`;
  }
  return result.applied ? `applied: ${result.rollback.createdEventIds.length} new event(s), ${result.events.length} linked` : `NOT applied: ${result.errors.join('; ')}`;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).then(
    ({ out, runUrl, result }) => console.log(`${summarize(result)}\nresult: ${out}\nrun: ${runUrl}`),
    (err) => {
      console.error(err instanceof BridgeError ? err.message : err);
      process.exit(1);
    }
  );
}
