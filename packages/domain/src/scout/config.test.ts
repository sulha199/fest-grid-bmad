import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as config from './config.js';

test('every Scout constant has the value of scout-shared-contracts.md section 5', () => {
  assert.deepEqual({ ...config }, {
    SCOUT_KEYWORD_MAX_LENGTH: 100,
    SCOUT_PLACE_LABEL_MAX_LENGTH: 200,
    SCOUT_ID_BLOCK_SIZE: 1000,
    SCOUT_CARD_PAGE_SIZE: 20,
    SCOUT_CHECK_MIN_INTERVAL_MS: 60_000,
    SCOUT_POSITION_MAX_AGE_MS: 600_000,
    SCOUT_MOVE_MIN_METERS: 500,
    SCOUT_MOVE_RADIUS_SHARE: 0.1,
    SCOUT_DELETED_FILTER_RETENTION_DAYS: 30,
  });
});
