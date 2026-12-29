#!/usr/bin/env node
// The caller side of the moderation bridge (.github/workflows/moderation-bridge.yml): dispatch one run, wait, read
// the job log and open the sealed block with a key that exists only in this process. Node built-ins and `gh` only.
//
//   node bridge.mjs export   --queue Q --out FILE [--limit N] [--skip-ids a,b]
//   node bridge.mjs validate --queue Q --decisions FILE --out FILE
//   node bridge.mjs apply    --queue Q --decisions FILE --out FILE
//
// `--queue reextract` takes other arguments; its part is ../moderator-reextract-event/reextract-queue.mjs.
//
// validate and apply read the moderator's email from MODERATOR_EMAIL; only its SHA-256 leaves this machine.
// --out must be outside the repository: it holds names and user text.
import { execFileSync } from 'node:child_process';
import { constants, createDecipheriv, createHash, generateKeyPairSync, privateDecrypt, randomBytes } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKFLOW = 'moderation-bridge.yml';
const POLL_MS = 10_000;
const TIMEOUT_MS = 9 * 60_000;

export class BridgeError extends Error {}

export function emailHash(email) {
  const normalized = email.replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, '').toLowerCase();
  if (!normalized.includes('@')) throw new BridgeError('MODERATOR_EMAIL is not an email address');
  return createHash('sha256').update(normalized).digest('hex');
}

export function parseArgs(argv) {
  const [op, ...rest] = argv;
  if (!['export', 'validate', 'apply'].includes(op)) throw new BridgeError('usage: bridge.mjs <export|validate|apply> --queue Q --out FILE [...]');
  const known = op === 'export' ? ['queue', 'out', 'limit', 'skip-ids'] : ['queue', 'out', 'decisions'];
  const options = {};
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i].replace(/^--/, '');
    if (!rest[i].startsWith('--') || !known.includes(name) || rest[i + 1] === undefined) throw new BridgeError(`unexpected argument ${rest[i]}`);
    options[name] = rest[i + 1];
  }
  for (const name of op === 'export' ? ['queue', 'out'] : ['queue', 'out', 'decisions']) {
    if (!options[name]) throw new BridgeError(`--${name} is required`);
  }
  return { op, ...options };
}

/** The sealed block of a job log. Each log line starts with a timestamp, which is dropped. */
export function openSealed(log, privateKey, runTag) {
  const lines = log.split('\n').map((line) => line.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z /, '').trimEnd());
  const begin = lines.indexOf(`MODERATION_BRIDGE_BEGIN ${runTag}`);
  const end = lines.indexOf(`MODERATION_BRIDGE_END ${runTag}`);
  if (begin === -1 || end <= begin) throw new BridgeError('the job log holds no complete sealed block for this run');
  const envelope = JSON.parse(Buffer.from(lines.slice(begin + 1, end).join(''), 'base64').toString('utf8'));
  const key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(envelope.ek, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
  decipher.setAAD(Buffer.from(runTag));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString('utf8'));
}

export function assertOutsideRepo(out, repoRoot) {
  const target = resolve(out);
  const real = realpathSync(dirname(target)) + sep;
  if (real.startsWith(realpathSync(repoRoot) + sep) && !target.startsWith(resolve(repoRoot, 'private') + sep)) {
    throw new BridgeError('--out must be outside the repository (or under private/): the result holds names and user text');
  }
  return target;
}

export function gh(args, input) {
  // stderr is kept in the thrown error, not echoed: a refusal that `readJobLog` retries is not worth a line.
  return execFileSync('gh', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * A job log holds the runner's colour codes. Newer `gh` (seen with 2.98) refuses to print them without
 * `--allow-escape-sequences`, and older `gh` does not know that flag, so it is added only when asked for.
 */
function readJobLog(ghCall, path) {
  try {
    return ghCall(['api', path]);
  } catch (err) {
    if (!String(err.stderr ?? err.message).includes('--allow-escape-sequences')) throw err;
    return ghCall(['api', path, '--allow-escape-sequences']);
  }
}

export async function run(argv, deps = {}) {
  if (argv.includes('--queue') && argv[argv.indexOf('--queue') + 1] === 'reextract') {
    const { runReextract } = await import('../moderator-reextract-event/reextract-queue.mjs');
    return runReextract(argv, deps);
  }
  const { env = process.env, ghCall = gh, wait = sleep, now = Date.now } = deps;
  const options = parseArgs(argv);
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const out = assertOutsideRepo(options.out, repoRoot);
  const repo = env.MODERATION_BRIDGE_REPO || ghCall(['api', 'repos/{owner}/{repo}', '--jq', '.full_name']).trim();

  const { runTag, publicKey, privateKey } = createRunKeys('mb', now);
  const inputs = { op: options.op, queue: options.queue, run_tag: runTag, public_key: publicKey };
  if (options.op === 'export') {
    if (options.limit) inputs.limit = options.limit;
    if (options['skip-ids']) inputs.skip_ids = options['skip-ids'];
  } else {
    if (!env.MODERATOR_EMAIL) throw new BridgeError('set MODERATOR_EMAIL to the account email of the invoking moderator');
    inputs.invoker_hash = emailHash(env.MODERATOR_EMAIL);
    inputs.decisions = JSON.stringify(JSON.parse(readFileSync(options.decisions, 'utf8')));
  }

  const title = `Moderation Bridge ${options.op} ${options.queue} tag=${runTag}`;
  const { payload, runUrl } = await dispatchAndRead({ repo, workflow: WORKFLOW, inputs, title, runTag, privateKey, ghCall, wait, now });
  writeFileSync(out, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
  return { out, runUrl, payload };
}

/** A tag that names one run and the key pair its output is sealed to; `publicKey` is the workflow input. */
export function createRunKeys(prefix, now = Date.now) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  const runTag = `${prefix}-${new Date(now()).toISOString().slice(0, 16).replace(/\D/g, '')}-${randomBytes(3).toString('hex')}`;
  return { runTag, publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), privateKey };
}

/** Dispatches a workflow on master, waits for the run named `title`, and opens the sealed block of its log. */
export async function dispatchAndRead({ repo, workflow, inputs, title, runTag, privateKey, ghCall = gh, wait = sleep, now = Date.now, timeoutMs = TIMEOUT_MS }) {
  ghCall(['api', '-X', 'POST', `repos/${repo}/actions/workflows/${workflow}/dispatches`, '--input', '-'], JSON.stringify({ ref: 'master', inputs }));

  const started = now();
  let found;
  while (now() - started < timeoutMs) {
    await wait(POLL_MS);
    const listed = JSON.parse(ghCall(['api', `repos/${repo}/actions/workflows/${workflow}/runs?event=workflow_dispatch&branch=master&per_page=30`]));
    found = listed.workflow_runs.find((r) => r.display_title === title);
    if (found?.status === 'completed') break;
  }
  if (!found) throw new BridgeError(`no run named "${title}" appeared`);
  if (found.status !== 'completed') {
    throw new BridgeError(`the run is still ${found.status}: ${found.html_url}. Do not dispatch it again.`);
  }

  const { jobs } = JSON.parse(ghCall(['api', `repos/${repo}/actions/runs/${found.id}/jobs`]));
  const job = jobs.find((j) => j.conclusion !== 'skipped');
  if (!job) throw new BridgeError(`the run has no job that ran: ${found.html_url}`);
  const log = readJobLog(ghCall, `repos/${repo}/actions/jobs/${job.id}/logs`);
  if (found.conclusion !== 'success') {
    const reason = log.split('\n').filter((line) => /Invalid input:|Refused:| failed: |##\[error\]/.test(line)).slice(-5).join('\n');
    throw new BridgeError(`the run ended ${found.conclusion}: ${found.html_url}\n${reason}`);
  }
  return { payload: openSealed(log, privateKey, runTag), runUrl: found.html_url };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).then(
    ({ out, runUrl, payload, summary }) => {
      const leftOut = payload.finishedSkipped?.length ? `, ${payload.finishedSkipped.length} finished event(s) left out` : '';
      const counted = summary ?? (payload.items ? `${payload.items.length} item(s)${leftOut}` : JSON.stringify(payload.counts));
      console.log(`${payload.op} ${payload.queue}: ${counted}\nresult: ${out}\nrun: ${runUrl}`);
    },
    (err) => {
      console.error(err instanceof BridgeError ? err.message : err);
      process.exit(1);
    }
  );
}
