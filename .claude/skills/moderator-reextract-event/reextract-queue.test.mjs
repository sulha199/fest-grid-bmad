// node --test .claude/skills/moderator-reextract-event/reextract-queue.test.mjs
import assert from 'node:assert/strict';
import { constants, createCipheriv, createDecipheriv, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { run } from '../moderation-bridge/bridge.mjs';
import { parseArgs, payloadRequest, summarize, writeImages } from './reextract-queue.mjs';

const open = (sealed, key, shortcode) => {
  const raw = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(shortcode));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(gunzipSync(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()])).toString('utf8'));
};

test('arguments: each op takes only its own, and the required ones', () => {
  assert.equal(parseArgs(['export', '--queue', 'reextract', '--slugs', 'a', '--out', 'd']).slugs, 'a');
  assert.throws(() => parseArgs(['export', '--queue', 'reextract', '--out', 'd']));
  assert.equal(parseArgs(['export', '--queue', 'reextract', '--pending', '3', '--out', 'd']).pending, '3');
  assert.throws(() => parseArgs(['export', '--queue', 'reextract', '--slugs', 'a', '--pending', '3', '--out', 'd']));
  assert.throws(() => parseArgs(['validate', '--queue', 'reextract', '--slugs', 'a']));
  assert.throws(() => parseArgs(['delete', '--queue', 'reextract']));
});

test('bridge.mjs hands the reextract queue over: one workflow, the request in `decisions`, a moderator hash on export', async () => {
  const seal = (payload, publicKeyB64, tag) => {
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
    return `MODERATION_BRIDGE_BEGIN ${tag}\n${Buffer.from(JSON.stringify(envelope)).toString('base64')}\nMODERATION_BRIDGE_END ${tag}`;
  };
  let inputs;
  let dispatched;
  const ghCall = (args, input) => {
    if (args.includes('POST')) {
      dispatched = args[3];
      inputs = JSON.parse(input).inputs;
      return '';
    }
    if (args[1].includes('/runs?')) {
      const title = `Moderation Bridge ${inputs.op} reextract tag=${inputs.run_tag}`;
      return JSON.stringify({ workflow_runs: [{ id: 1, display_title: title, status: 'completed', conclusion: 'success', html_url: 'u' }] });
    }
    if (args[1].endsWith('/jobs')) return JSON.stringify({ jobs: [{ id: 2, conclusion: 'skipped' }, { id: 3, conclusion: 'success' }] });
    return seal({ op: 'export', queue: 'reextract', posts: [], notFound: ['a'], noPost: [] }, inputs.public_key, inputs.run_tag);
  };
  const env = { MODERATION_BRIDGE_REPO: 'o/r', MODERATOR_EMAIL: 'mod@example.com' };
  const directory = mkdtempSync(join(tmpdir(), 'rx-'));
  const done = await run(['export', '--queue', 'reextract', '--slugs', 'a', '--out', directory], { env, ghCall, wait: async () => {} });
  assert.match(dispatched, /workflows\/moderation-bridge\.yml\/dispatches$/);
  assert.deepEqual(JSON.parse(inputs.decisions), { slugs: 'a' });
  assert.equal(inputs.queue, 'reextract');
  assert.match(inputs.invoker_hash, /^[0-9a-f]{64}$/);
  assert.match(done.summary, /slugs not found: a/);
  assert.equal(done.out, join(directory, 'export.json'));
  await run(['export', '--queue', 'reextract', '--pending', '3', '--exclude', 'a-b', '--out', directory], { env, ghCall, wait: async () => {} });
  assert.deepEqual(JSON.parse(inputs.decisions), { pending: '3', exclude: 'a-b' });
});

test('the payload is sealed with the key of its post and carries the export caption and image counts', () => {
  const key = Buffer.alloc(32, 7);
  const exported = {
    posts: [{ shortcode: 'ABC', payloadKey: key.toString('base64'), keyTag: 'rx-1', caption: 'cap', slidesKnown: 3, images: [{ file: 'a' }, { file: null }] }],
  };
  const inputs = payloadRequest(exported, 'ABC', { events: [{ eventName: 'x' }], groupingReason: 'roundup', postTitle: 't' });
  assert.equal(inputs.keyTag, 'rx-1');
  assert.ok(!inputs.payload.includes('cap'));
  assert.deepEqual(open(inputs.payload, key, 'ABC'), {
    events: [{ eventName: 'x' }],
    groupingReason: 'roundup',
    postTitle: 't',
    caption: 'cap',
    imagesRead: 1,
    imagesAvailable: 3,
  });
  assert.throws(() => payloadRequest(exported, 'NOPE', { events: [] }));
  assert.equal(open(payloadRequest(exported, 'ABC', { events: [], outcome: 'no_events' }).payload, key, 'ABC').outcome, 'no_events');
});

test('images are written to files and the summary names no caption', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rx-'));
  const result = writeImages(
    {
      op: 'export',
      notFound: [],
      noPost: [],
      posts: [
        {
          index: 1,
          shortcode: 'ABC',
          url: 'https://www.instagram.com/p/ABC/',
          caption: 'secret caption',
          captionSource: 'run_output',
          slidesKnown: 2,
          rescrape: { done: false, result: 'not_needed' },
          linkedEvents: [],
          images: [{ slide: 0, jpeg: Buffer.from('x').toString('base64') }, { slide: 1 }],
        },
      ],
    },
    directory
  );
  assert.equal(readFileSync(result.posts[0].images[0].file, 'utf8'), 'x');
  assert.equal(result.posts[0].images[1].file, null);
  const line = summarize(result);
  assert.match(line, /caption=run_output images=1\/2 scrape=no/);
  assert.doesNotMatch(line, /secret/);
});

test('the summary of a queue export says why each post waits, and of a dismissal what it did', () => {
  const post = {
    index: 1, shortcode: 'ABC', url: 'u', captionSource: 'post', slidesKnown: 1, rescrape: { done: false, result: 'not_needed' },
    linkedEvents: [], images: [], waiting: { reason: 'over_limit', claimedEvents: 30, extractedEvents: 10 },
  };
  assert.match(summarize({ op: 'export', posts: [post], notFound: [], noPost: [] }), /waiting=over_limit claimed=30/);
  assert.match(summarize({ op: 'export', posts: [], notFound: [], noPost: [] }), /no post is waiting/);
  assert.match(summarize({ op: 'apply', valid: true, applied: true, dismissed: 'unreadable' }), /dismissed \(unreadable\)/);
});
