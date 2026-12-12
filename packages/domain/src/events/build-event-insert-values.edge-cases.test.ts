import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEventInsertValues } from './build-event-insert-values.js';
import type { ExtractedEventMessage } from './types.js';

test('buildEventInsertValues defaults the optional message fields a malformed payload may omit', () => {
  const sparse = {
    postId: 'post-1',
    sourceSocialMediaAccountId: 'account-1',
    eventName: 'Gig',
  } as unknown as ExtractedEventMessage;

  const { event, schedules } = buildEventInsertValues(sparse, null);

  assert.deepEqual(event.types, []);
  assert.deepEqual(event.categories, []);
  assert.equal(event.confidenceScore, null);
  assert.equal(event.hasPrivateContact, false);
  assert.deepEqual(schedules, []);
});
