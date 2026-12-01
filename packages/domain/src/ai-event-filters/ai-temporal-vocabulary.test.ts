import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FilterLeafSchema } from './filter-node-schema.js';
import { transformGeminiResponseToEventFilter } from './transform-gemini-response-to-event-filter.js';
import { AI_TEMPORAL_FILTER_VALUES } from '../events/buildEventsQueryCondition.js';

// Story 11.22 (AC 12): NEXT_7_DAYS is a manual time-dropdown value only. These tests fail if it
// reaches the AI filter paths in packages/domain (the prompt and response schema are pinned by
// apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.test.ts).
describe('AI temporal vocabulary stays TODAY and UPCOMING', () => {
  it('the pinned list is exactly the pair, in order', () => {
    assert.deepEqual([...AI_TEMPORAL_FILTER_VALUES], ['TODAY', 'UPCOMING']);
  });

  it('the filter leaf schema accepts the pair and rejects NEXT_7_DAYS', () => {
    for (const value of ['TODAY', 'UPCOMING']) {
      assert.equal(FilterLeafSchema.safeParse({ field: 'temporalFilter', value }).success, true, value);
    }
    assert.equal(FilterLeafSchema.safeParse({ field: 'temporalFilter', value: 'NEXT_7_DAYS' }).success, false);
  });

  it('the Gemini transform drops NEXT_7_DAYS and reports the not-recognised caveat', () => {
    const caveats: string[] = [];
    const result = transformGeminiResponseToEventFilter({ temporalFilter: 'next_7_days' }, (m) => caveats.push(m));
    assert.equal(result.temporalFilter, undefined);
    assert.equal(caveats.length, 1);
    assert.match(caveats[0], /not recognised/);
  });
});
