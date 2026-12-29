// node --test .claude/skills/moderation-bridge/bridge.test.mjs
import test from 'node:test';
import assert from 'node:assert';
import { constants, createCipheriv, publicEncrypt, createPublicKey, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertOutsideRepo, emailHash, parseArgs, run, BridgeError } from './bridge.mjs';

/** What the runner does (apps/backend/src/lib/moderation-bridge/seal.ts); the real pair is checked there. */
function seal(payload, publicKeyB64, tag) {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(tag));
  const data = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  const publicKey = createPublicKey({ key: Buffer.from(publicKeyB64, 'base64'), format: 'der', type: 'spki' });
  const envelope = {
    ek: publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key).toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
  const encoded = Buffer.from(JSON.stringify(envelope)).toString('base64');
  return [`MODERATION_BRIDGE_BEGIN ${tag}`, encoded.slice(0, 100), encoded.slice(100), `MODERATION_BRIDGE_END ${tag}`]
    .map((line) => `2026-01-01T00:00:00.000Z ${line}`)
    .join('\n');
}

function fakeGitHub({ conclusion = 'success', log } = {}) {
  const calls = [];
  let inputs;
  const ghCall = (args, input) => {
    calls.push(args.join(' '));
    if (args.includes('POST')) {
      inputs = JSON.parse(input).inputs;
      return '';
    }
    if (args[1].includes('/runs?')) {
      const title = `Moderation Bridge ${inputs.op} ${inputs.queue} tag=${inputs.run_tag}`;
      return JSON.stringify({ workflow_runs: [{ id: 1, display_title: title, status: 'completed', conclusion, html_url: 'u' }] });
    }
    if (args[1].endsWith('/jobs')) return JSON.stringify({ jobs: [{ id: 2, conclusion: 'skipped' }, { id: 3, conclusion }] });
    return log ? log(inputs) : seal({ op: inputs.op, queue: inputs.queue, items: [{ id: 'x' }] }, inputs.public_key, inputs.run_tag);
  };
  return { ghCall, calls, inputs: () => inputs };
}

const env = { MODERATION_BRIDGE_REPO: 'o/r', MODERATOR_EMAIL: '  Mod@Example.com ' };
const out = () => join(mkdtempSync(join(tmpdir(), 'bridge-')), 'r.json');

test('export dispatches on master, finds its run by name and writes the opened result', async () => {
  const github = fakeGitHub();
  const target = out();
  await run(['export', '--queue', 'reports', '--out', target, '--limit', '5'], { env, ghCall: github.ghCall, wait: async () => {} });
  assert.deepStrictEqual(JSON.parse(readFileSync(target, 'utf8')).items, [{ id: 'x' }]);
  assert.strictEqual(github.inputs().limit, '5');
  assert.ok(!('invoker_hash' in github.inputs()));
  assert.ok(github.calls.some((c) => c.includes('/actions/jobs/3/logs')), 'reads the job that ran');
});

test('a failed run reports the printed reason', async () => {
  const github = fakeGitHub({ conclusion: 'failure', log: () => '2026-01-01T00:00:00.000Z Invalid input: apply is switched off' });
  await assert.rejects(
    run(['export', '--queue', 'reports', '--out', out()], { env, ghCall: github.ghCall, wait: async () => {} }),
    /apply is switched off/
  );
});

test('a gh that refuses a log with colour codes is asked again with the flag; any other error is thrown', async () => {
  const github = fakeGitHub();
  const refusing = (message) => (args, input) => {
    const answer = github.ghCall(args, input);
    if (args[1].endsWith('/logs') && !args.includes('--allow-escape-sequences')) throw Object.assign(new Error('Command failed'), { stderr: message });
    return answer;
  };
  const deps = (message) => ({ env, ghCall: refusing(message), wait: async () => {} });
  const target = out();
  await run(['export', '--queue', 'reports', '--out', target], deps('the response contains terminal escape sequences; pass --allow-escape-sequences to output it anyway'));
  assert.deepStrictEqual(JSON.parse(readFileSync(target, 'utf8')).items, [{ id: 'x' }]);
  await assert.rejects(run(['export', '--queue', 'reports', '--out', out()], deps('HTTP 502')), /Command failed/);
});

test('the email leaves only as a hash, normalised as the database normalises it', () => {
  assert.strictEqual(emailHash(env.MODERATOR_EMAIL), emailHash('mod@example.com'));
  assert.match(emailHash('a@b.c'), /^[0-9a-f]{64}$/);
  assert.throws(() => emailHash('nobody'), BridgeError);
});

test('arguments and the output place are checked', () => {
  assert.throws(() => parseArgs(['apply', '--queue', 'reports', '--out', 'x']), /--decisions/);
  assert.throws(() => parseArgs(['export', '--decisions', 'x']), BridgeError);
  const root = resolve(import.meta.dirname, '../../..');
  assert.throws(() => assertOutsideRepo(join(root, 'result.json'), root), BridgeError);
});
