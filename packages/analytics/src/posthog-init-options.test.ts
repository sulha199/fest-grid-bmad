import { describe, expect, it } from 'vitest';
import { buildPostHogInitOptions } from './posthog-init-options';

describe('buildPostHogInitOptions', () => {
  it('blocks the ph-no-capture class in session replay explicitly (Story 12.10 part B, G1-10)', () => {
    const options = buildPostHogInitOptions('https://example.test', '2026-05-30');
    expect(options.session_recording).toEqual({ blockClass: 'ph-no-capture' });
  });

  it('keeps the existing options', () => {
    expect(buildPostHogInitOptions('https://example.test', '2026-05-30')).toMatchObject({
      api_host: 'https://example.test',
      defaults: '2026-05-30',
      person_profiles: 'identified_only',
      capture_pageview: false,
      capture_pageleave: true,
    });
  });
});
