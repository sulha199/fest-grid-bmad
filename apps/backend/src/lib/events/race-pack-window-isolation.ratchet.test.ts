import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DATE_WINDOW_DAYS, RACE_PACK_DATE_WINDOW_DAYS } from '@festgrid/domain/events';

// Story 11.10 (AC 4, 11): the race-pack window is read by the race-pack search only. The backlog drain and the AI reviewer's floor read the
// shared 2-day window, and the evidence the reviewer reads never carries a matching input (adding a field would change `evidenceHash`).
// The backend tests run with `apps/backend` as the working directory (the same convention as `suggested-match-resolve-ratchet.test.ts`).
const read = (fromBackend: string) => readFileSync(resolve(process.cwd(), fromBackend), 'utf8');
const DOMAIN_EVENTS = '../../packages/domain/src/events';

test('the shared date window is still 2 and the race-pack window is a separate constant', () => {
  assert.strictEqual(DATE_WINDOW_DAYS, 2);
  assert.notStrictEqual(RACE_PACK_DATE_WINDOW_DAYS, DATE_WINDOW_DAYS);
});

test('the drain, the AI reviewer floor and the scoring file never reference the race-pack window', () => {
  const files: Record<string, string> = {
    'drain-match-backlog.ts': read('src/lib/events/drain-match-backlog.ts'),
    'drain-event-match-backlog.ts': read('src/drain-event-match-backlog.ts'),
    'dedup-review-apply.ts (backend)': read('src/lib/events/dedup-review-apply.ts'),
    'dedup-review-apply.ts (domain)': read(`${DOMAIN_EVENTS}/dedup-review-apply.ts`),
    'match-scoring.ts': read(`${DOMAIN_EVENTS}/match-scoring.ts`),
    'match-signals.ts': read(`${DOMAIN_EVENTS}/match-signals.ts`),
  };
  for (const [name, source] of Object.entries(files)) {
    assert.ok(!source.includes('RACE_PACK_DATE_WINDOW_DAYS'), `${name} must keep reading DATE_WINDOW_DAYS`);
  }
});

test('the AI reviewer evidence names no matching input', () => {
  const files = [read('src/lib/events/dedup-review-export.ts'), read(`${DOMAIN_EVENTS}/dedup-review-evidence.ts`)];
  for (const source of files) {
    for (const input of ['coreEventName', 'core_event_name', 'activityType', 'activity_type']) {
      assert.ok(!source.includes(input), `evidence must not carry ${input}`);
    }
  }
});
