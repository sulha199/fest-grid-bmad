/**
 * Story 11.25 review patch (rules: i18n and RTL): the components of the event page body carry no English fallback for a label and no
 * physical left/right spacing class. A new `?? 'English'` on a `labels.*` value, or an `ml-*`/`mr-*`/`pl-*`/`pr-*` class, fails here.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const FILES = [
  'features/events/EventDetailView.tsx',
  'features/events/EventSourcePosts.tsx',
  'features/events/EventScheduleTimeline.tsx',
  'features/events/EventTitleBlock.tsx',
  'features/events/EventHighlightCallout.tsx',
  'features/events/EventDetailSkeleton.tsx',
  'features/subscriptions/SubscribedAccountCard.tsx',
];
const source = (file: string) => readFileSync(join(__dirname, '..', '..', file), 'utf8');

describe('event page body: no English fallbacks and no physical spacing classes', () => {
  it.each(FILES)('%s has no `labels.* ?? \'text\'` fallback', (file) => {
    expect(source(file).match(/labels\??\.\w+(\?\.\([^)]*\))?\s*\?\?\s*['"`][^'"`]*['"`]/g) ?? []).toEqual([]);
  });

  it.each(FILES)('%s has no ml-/mr-/pl-/pr- class (use ms-/me-/ps-/pe-)', (file) => {
    // Lines of the old list/related-events code that this story did not write are exempt only through the allow-list below.
    const allowed = ['pr-1'];
    const hits = (source(file).match(/(?<![\w-])(?:ml|mr|pl|pr)-(?:\d|auto|px)[\w./[\]-]*/g) ?? []).filter((c) => !allowed.includes(c));
    expect(hits).toEqual([]);
  });
});
