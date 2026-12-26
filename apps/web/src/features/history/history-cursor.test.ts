import { describe, expect, it } from 'vitest';
import { buildHistoryCursor } from './history-cursor';

describe('buildHistoryCursor', () => {
  it('joins the last item time and id with a pipe', () => {
    expect(buildHistoryCursor({ id: 'e1', lastViewedAt: '2026-12-26T01:02:03.004Z' })).toBe('2026-12-26T01:02:03.004Z|e1');
  });

  it('is null without an item or without a view time', () => {
    expect(buildHistoryCursor(undefined)).toBeNull();
    expect(buildHistoryCursor({ id: 'e1', lastViewedAt: null })).toBeNull();
    expect(buildHistoryCursor({ id: 'e1' })).toBeNull();
  });
});
