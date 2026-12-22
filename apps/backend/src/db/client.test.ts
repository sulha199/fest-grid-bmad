import test from 'node:test';
import assert from 'node:assert/strict';
import { postgresClientOptions } from './client.js';

test('the postgres client bounds opening a connection', () => {
  assert.equal(postgresClientOptions.connect_timeout, 5);
});
