import { beforeEach, describe, expect, it, vi } from 'vitest';
import { capturePostHogEvent } from '@festgrid/analytics';
import { trackComingSoonChange, trackComingSoonOpened } from './coming-soon-analytics';

vi.mock('@festgrid/analytics', () => ({ capturePostHogEvent: vi.fn() }));
const capture = vi.mocked(capturePostHogEvent);
const input = { featureId: 'scout_extra_filter', surface: 'scout_add_filter' } as const;

describe('coming-soon analytics (contracts 9)', () => {
  beforeEach(() => capture.mockClear());

  it('sends exactly featureId, surface and the score of the event, nothing else', () => {
    trackComingSoonOpened(input);
    trackComingSoonChange('CREATED', input);
    trackComingSoonChange('REMOVED', input);
    expect(capture.mock.calls).toEqual([
      ['coming_soon_opened', { featureId: 'scout_extra_filter', surface: 'scout_add_filter', interestScore: 1 }],
      ['coming_soon_subscribed', { featureId: 'scout_extra_filter', surface: 'scout_add_filter', interestScore: 5 }],
      ['coming_soon_unsubscribed', { featureId: 'scout_extra_filter', surface: 'scout_add_filter', interestScore: -5 }],
    ]);
    for (const [, props] of capture.mock.calls) expect(Object.keys(props as object).sort()).toEqual(['featureId', 'interestScore', 'surface']);
  });

  it('an UNCHANGED answer sends nothing', () => {
    trackComingSoonChange('UNCHANGED', input);
    expect(capture).not.toHaveBeenCalled();
  });
});
