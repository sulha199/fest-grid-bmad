// node --test .claude/skills/moderator-reextract-event/reextract-bridge.test.mjs
import assert from 'node:assert/strict';
import { createDecipheriv } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { parseArgs, payloadInputs, summarize, writeImages } from './reextract-bridge.mjs';

const open = (sealed, key, shortcode) => {
  const raw = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(shortcode));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(gunzipSync(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()])).toString('utf8'));
};

test('arguments: each op takes only its own, and the required ones', () => {
  assert.equal(parseArgs(['export', '--slugs', 'a', '--out', 'd']).slugs, 'a');
  assert.throws(() => parseArgs(['export', '--out', 'd']));
  assert.throws(() => parseArgs(['preview', '--slugs', 'a']));
  assert.throws(() => parseArgs(['delete']));
});

test('the payload is sealed with the key of its post and carries the export caption and image counts', () => {
  const key = Buffer.alloc(32, 7);
  const exported = {
    posts: [{ shortcode: 'ABC', payloadKey: key.toString('base64'), keyTag: 'rx-1', caption: 'cap', slidesKnown: 3, images: [{ file: 'a' }, { file: null }] }],
  };
  const inputs = payloadInputs(exported, 'ABC', { events: [{ eventName: 'x' }], groupingReason: 'roundup', postTitle: 't' });
  assert.equal(inputs.key_tag, 'rx-1');
  assert.ok(!inputs.payload.includes('cap'));
  assert.deepEqual(open(inputs.payload, key, 'ABC'), {
    events: [{ eventName: 'x' }],
    groupingReason: 'roundup',
    postTitle: 't',
    caption: 'cap',
    imagesRead: 1,
    imagesAvailable: 3,
  });
  assert.throws(() => payloadInputs(exported, 'NOPE', { events: [] }));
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
