import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNonPostRecord } from './is-non-post-record.js';

const empty = (postUrl: string, vendorError?: unknown) => isNonPostRecord({ postUrl, vendorError, hasPostData: false });

test('isNonPostRecord - a bare profile page holds no post', () => {
  assert.equal(empty('https://www.instagram.com/example_profile'), true);
  assert.equal(empty('https://instagram.com/example_profile/'), true);
});

test('isNonPostRecord - a permalink built from no short code holds no post', () => {
  assert.equal(empty('https://www.instagram.com/p//'), true);
});

test('isNonPostRecord - a vendor error on a post URL holds no post', () => {
  assert.equal(empty('https://www.instagram.com/p/abc123/', 'not_found'), true);
});

test('isNonPostRecord - a permalink without an error is kept, even with no caption or media', () => {
  assert.equal(empty('https://www.instagram.com/p/abc123/'), false);
  assert.equal(empty('https://www.instagram.com/reel/abc123'), false);
});

test('isNonPostRecord - another host or an unparseable URL is left to the schema', () => {
  assert.equal(empty('https://example.com/post'), false);
  assert.equal(empty('not-a-url'), false);
});

test('isNonPostRecord - a record with a caption or media is never dropped', () => {
  assert.equal(
    isNonPostRecord({ postUrl: 'https://www.instagram.com/example_profile', vendorError: 'no_items', hasPostData: true }),
    false,
  );
});
