import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { buildGeminiExtractionRequest } from './build-gemini-request.js';
import { callGeminiGenerateContent } from '../ai-gateway/gemini-client.js';
import { type ProcessingJobMessage } from '@festgrid/domain/posts';
import type { GeminiEventPayload } from '@festgrid/domain';
import { runPostExtractionCall } from './post-extraction-call.js';
import { EVENT_CATEGORY_GOLDEN_CORPUS } from './event-category-golden-corpus.fixtures.js';

// Story 0.52 (AD-44 Rule 10, AC7) -- OPT-IN live regression test against the real Gemini API,
// gated exactly like the existing build-gemini-request.live-cc024-regression.test.ts precedent
// (RUN_LIVE_GEMINI_TESTS=true + a real SYSTEM_GEMINI_API_KEY, t.skip(...) otherwise). Excluded
// from CI and from default `pnpm --filter backend test` -- AD-44 Rule 10 states this corpus runs
// as "a manual or nightly step... never a CI gate" (non-deterministic LLM output, real quota).
//
// Run manually with:
//   RUN_LIVE_GEMINI_TESTS=true SYSTEM_GEMINI_API_KEY=<key> pnpm --filter backend test
//
// Story 0.54 re-derived the fixtures for the full 23-value taxonomy, including the amended
// cardinality rule (safety cap 6, non-exclusive OTHER) and three rewritten boundary rules (see
// event-category-golden-corpus.fixtures.ts's header and
// 0-54-amend-event-category-cardinality-and-add-science-and-engineering.md's Dev Notes --
// resolves backlog finding FIND-098). As of that re-derivation, fixture #11 (wedding-expo) is
// still the one flagged "CONFIRM ON NEXT LIVE RUN": the live run that triggered this amendment
// returned the three named subject categories but not OTHER, while this fixture still expects
// OTHER for the uncovered venue subject per AD-44's own worked example -- if the next live run
// disagrees with this story's derived expected/mustNotInclude for exactly that one, the fixture
// should be adjusted (not the prompt) -- any other mismatch should be investigated as a real
// prompt/boundary-text defect first.

test('EventCategory golden corpus (opt-in live Gemini eval, Story 0.52/0.53/0.54 AC7/AC12/AC15)', async (t) => {
  if (process.env.RUN_LIVE_GEMINI_TESTS !== 'true' || !process.env.SYSTEM_GEMINI_API_KEY) {
    t.skip('RUN_LIVE_GEMINI_TESTS/SYSTEM_GEMINI_API_KEY not set — live Gemini golden-corpus eval opted out');
    return;
  }

  const apiKey = process.env.SYSTEM_GEMINI_API_KEY;

  // The free tier of the *-flash-lite model allows only 15 requests PER MINUTE (and a separate
  // per-DAY cap); 16+ back-to-back fixture calls trip the per-minute limit with a 429. Space the
  // calls out (override with LIVE_EVAL_CALL_SPACING_MS) so a full run stays under 15 RPM.
  const callSpacingMs = Number(process.env.LIVE_EVAL_CALL_SPACING_MS ?? 5000);
  let callCount = 0;

  // LIVE_EVAL_FIXTURES=7,14,15 runs only fixtures whose id starts with one of those numbers
  // (matched as '<n>-' or '<n>b-'); unset runs the whole corpus. Saves RPD when re-checking one fixture.
  const onlyFixtures = (process.env.LIVE_EVAL_FIXTURES ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const selected = onlyFixtures.length
    ? EVENT_CATEGORY_GOLDEN_CORPUS.filter((f) => onlyFixtures.some((n) => f.id.startsWith(`${n}-`) || f.id.startsWith(`${n}b-`)))
    : EVENT_CATEGORY_GOLDEN_CORPUS;

  for (const fixture of selected) {
    await t.test(fixture.id, async () => {
      const message: ProcessingJobMessage = {
        postId: randomUUID(),
        accountId: 'golden-corpus-live-account',
        content: fixture.caption,
        postUrl: `https://test.com/golden-corpus/${fixture.id}`,
        publishedAt: new Date().toISOString()
      };

      const { request } = await buildGeminiExtractionRequest(message);

      if (callCount++ > 0 && callSpacingMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, callSpacingMs));
      }

      const result = await callGeminiGenerateContent(apiKey, request);
      const payload: any = JSON.parse(result.text);

      const events: any[] = Array.isArray(payload.events) ? payload.events : [];
      assert.ok(events.length >= 1, `Expected at least one extracted event for fixture ${fixture.id}, got isEvent=${payload.isEvent}`);

      // Union of categories across every extracted event -- the fixture's expectations describe
      // the post's overall subject, not any single sub-event's.
      const actualCategories = new Set<string>();
      for (const event of events) {
        for (const category of event.categories ?? []) {
          actualCategories.add(category);
        }
      }

      for (const expected of fixture.expected) {
        assert.ok(
          actualCategories.has(expected),
          `Fixture ${fixture.id}: expected category ${expected} to be present, got [${[...actualCategories].join(', ')}]. Rationale: ${fixture.rationale}`
        );
      }

      for (const forbidden of fixture.mustNotInclude) {
        assert.ok(
          !actualCategories.has(forbidden),
          `Fixture ${fixture.id}: expected category ${forbidden} to be ABSENT, got [${[...actualCategories].join(', ')}]. Rationale: ${fixture.rationale}`
        );
      }

      // Story 11.39 (gate A-4): a fixture with a type axis also goes through the post-extraction call, because `PUBLIC_SERVICE` is set by code
      // from that call's `publicService` answer and the main call never offers it. Owner-run, opt-in, never a CI gate (AD-44 Rule 10).
      if (fixture.expectedTypes || fixture.mustNotIncludeTypes) {
        if (callSpacingMs > 0) await new Promise((resolve) => setTimeout(resolve, callSpacingMs));
        await runPostExtractionCall(events as GeminiEventPayload[], {
          callGemini: (secondRequest) => callGeminiGenerateContent(apiKey, secondRequest),
          subscriberUserIds: [],
          sourceText: fixture.caption,
          postId: fixture.id,
        });
        const actualTypes = new Set<string>();
        for (const event of events) for (const type of event.types ?? []) actualTypes.add(type);
        for (const expected of fixture.expectedTypes ?? []) {
          assert.ok(actualTypes.has(expected), `Fixture ${fixture.id}: expected type ${expected} to be present, got [${[...actualTypes].join(', ')}]. Rationale: ${fixture.rationale}`);
        }
        for (const forbidden of fixture.mustNotIncludeTypes ?? []) {
          assert.ok(!actualTypes.has(forbidden), `Fixture ${fixture.id}: expected type ${forbidden} to be ABSENT, got [${[...actualTypes].join(', ')}]. Rationale: ${fixture.rationale}`);
        }
      }
    });
  }
});
