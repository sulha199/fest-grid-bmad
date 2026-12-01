import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveViewerTimezone, DEFAULT_VIEWER_TIMEZONE } from './resolveViewerTimezone.js';

describe('resolveViewerTimezone', () => {
  it('defaults to Asia/Jakarta', () => {
    assert.equal(DEFAULT_VIEWER_TIMEZONE, 'Asia/Jakarta');
  });
  it('requested wins when valid', () => {
    assert.equal(resolveViewerTimezone({ requested: 'Asia/Tokyo', stored: 'Europe/Paris', browser: 'America/New_York' }), 'Asia/Tokyo');
  });
  it('stored wins over browser when requested is absent', () => {
    assert.equal(resolveViewerTimezone({ stored: 'Europe/Paris', browser: 'America/New_York' }), 'Europe/Paris');
  });
  it('browser is used when requested and stored are absent', () => {
    assert.equal(resolveViewerTimezone({ requested: null, stored: null, browser: 'America/New_York' }), 'America/New_York');
  });
  it('skips an invalid or empty value and falls to the next source', () => {
    assert.equal(resolveViewerTimezone({ requested: 'Not/AZone', stored: '', browser: 'Asia/Makassar' }), 'Asia/Makassar');
    assert.equal(resolveViewerTimezone({ requested: 'bogus', stored: 'Europe/Paris' }), 'Europe/Paris');
  });
  it('skips a non-string value', () => {
    assert.equal(resolveViewerTimezone({ requested: 5 as unknown as string, stored: 'Europe/Paris' }), 'Europe/Paris');
  });
  it('gives Asia/Jakarta when every source is missing or invalid', () => {
    assert.equal(resolveViewerTimezone({}), 'Asia/Jakarta');
    assert.equal(resolveViewerTimezone({ requested: 'x', stored: 'y', browser: 'z' }), 'Asia/Jakarta');
  });
});
