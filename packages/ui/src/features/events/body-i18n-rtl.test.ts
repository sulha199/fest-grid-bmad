/**
 * Story 11.25 review patch (rules: i18n and RTL): the components of the event page body carry no English fallback for a label (`??` or `||`)
 * and no physical left/right class. The four old English fallbacks of `SubscribedAccountCard` (list variant) are the only allowed ones.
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

/** A string literal after `labels.x ??` or `labels.x ||` (also with `?.` and a call), and after `labels?.x ||` in the card. */
const ENGLISH_FALLBACK = /labels\??\.\w+(\?\.\([^)]*\))?\s*(?:\?\?|\|\|)\s*['"`][^'"`]*['"`]/g;
/** Old code of `SubscribedAccountCard` (list variant, jobs and settings callers pass no labels): not this story's, pinned by its own tests. */
const OLD_ENGLISH_FALLBACKS = [
  "labels?.checkingSubscriptionLabel || 'Checking subscription status'",
  "labels?.unsubscribeLabel || 'Unsubscribe'",
  "labels?.subscribeLabel || 'Subscribe'",
  "labels?.unknownAccountLabel || 'Unknown account'",
];
/** Physical spacing and side classes: margin, padding, `text-left/right`, `border-l/r`, `rounded-l/r`, `left-/right-`, with a leading `-` or an arbitrary value. */
const PHYSICAL_CLASS = /(?<![\w-])-?(?:(?:ml|mr|pl|pr|left|right)-(?:\d|auto|px|\[)|text-(?:left|right)(?![\w-])|(?:border|rounded)-(?:l|r)(?:-|(?![\w-])))[\w./[\]%-]*/g;

describe('event page body: no English fallbacks and no physical spacing classes', () => {
  it.each(FILES)('%s has no `labels.* ?? \'text\'` or `labels.* || \'text\'` fallback', (file) => {
    const hits = (source(file).match(ENGLISH_FALLBACK) ?? []).filter((hit) => !OLD_ENGLISH_FALLBACKS.includes(hit));
    expect(hits).toEqual([]);
  });

  it('the ratchet itself sees both forms and the physical classes it is meant to forbid', () => {
    expect("labels.x ?? 'Hi'".match(ENGLISH_FALLBACK)).toHaveLength(1);
    expect("labels?.x || 'Hi'".match(ENGLISH_FALLBACK)).toHaveLength(1);
    expect('class="-ml-2 ml-[3px] mr-1 pl-2 text-left border-l rounded-r-lg left-0"'.match(PHYSICAL_CLASS)).toHaveLength(8);
    expect('class="ms-1 me-2 ps-3 pe-4 text-start border-s start-0 rounded-e"'.match(PHYSICAL_CLASS)).toBeNull();
  });

  it.each(FILES)('%s has no physical side classes (use ms-/me-/ps-/pe-/start-/end-/text-start/border-s/rounded-s)', (file) => {
    // Lines of the old list/related-events code that this story did not write are exempt only through the allow-list below.
    const allowed = ['pr-1'];
    const hits = (source(file).match(PHYSICAL_CLASS) ?? []).filter((c) => !allowed.includes(c));
    expect(hits).toEqual([]);
  });
});
