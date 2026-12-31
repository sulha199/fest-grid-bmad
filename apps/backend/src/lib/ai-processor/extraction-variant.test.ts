import test from 'node:test';
import * as assert from 'node:assert';
import { buildGeminiExtractionRequest } from './build-gemini-request.js';
import { buildGeminiExtractionResponseSchema, geminiExtractionResponseSchema } from './production-extraction-variant.js';
import { buildExtractionRequestParts } from './extraction-variant.js';
import { makeCandidate } from './extraction-variant.test-support.js';
import { PRODUCTION_EXTRACTION_VARIANT } from './production-extraction-variant.js';
import { extractedEventSchema } from '../../validation/extracted-event.schema.js';
import { renderEventCategoryGlossary } from '../ai-gateway/render-event-category-glossary.js';
import { detectAndBlurFacesSeam, setDetectAndBlurFacesSeam } from './detect-and-blur-faces.js';
import { LOCK_CASES, stubFetch, fakeBlurredBytes } from './build-gemini-request.request-lock.cases.js';

test('extraction variant seam (Story 11.1)', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalSeam = detectAndBlurFacesSeam;
  t.afterEach(() => {
    globalThis.fetch = originalFetch;
    setDetectAndBlurFacesSeam(originalSeam);
  });

  await t.test('the production variant validates with the very object production callers import', () => {
    assert.strictEqual(PRODUCTION_EXTRACTION_VARIANT.validationSchema, extractedEventSchema);
    assert.strictEqual(PRODUCTION_EXTRACTION_VARIANT.id, 'production');
    assert.strictEqual(PRODUCTION_EXTRACTION_VARIANT.maxOutputTokens, 8192, 'Story 11.4: the frozen main call carries its own cap');
  });

  await t.test('the two schema names are still exported by the builder, with the same values', () => {
    assert.deepStrictEqual(geminiExtractionResponseSchema, buildGeminiExtractionResponseSchema());
    assert.deepStrictEqual(PRODUCTION_EXTRACTION_VARIANT.buildResponseSchema(), buildGeminiExtractionResponseSchema());
    assert.notStrictEqual(PRODUCTION_EXTRACTION_VARIANT.buildResponseSchema(), PRODUCTION_EXTRACTION_VARIANT.buildResponseSchema(), 'a fresh object per call');
  });

  await t.test('buildExtractionRequestParts applies the variant cap, else the env cap', () => {
    const context = { publishDate: '2026-08-10', maxEvents: 7, categoryGlossary: renderEventCategoryGlossary() };
    const prod = buildExtractionRequestParts(PRODUCTION_EXTRACTION_VARIANT, context, { geminiMaxOutputTokens: 8192 });
    assert.strictEqual(prod.maxOutputTokens, 8192);
    assert.strictEqual(buildExtractionRequestParts(PRODUCTION_EXTRACTION_VARIANT, context, { geminiMaxOutputTokens: 4096 }).maxOutputTokens, 8192, 'the variant cap wins over the env cap');
    assert.match(prod.systemInstruction, /Do not extract more than 7 events total/);
    assert.match(prod.systemInstruction, /published on 2026-08-10/);
    const cand = buildExtractionRequestParts(makeCandidate(), context, { geminiMaxOutputTokens: 8192 });
    assert.strictEqual(cand.maxOutputTokens, 1234);
  });

  await t.test('parts for production equal the request fields the builder produces (no variant passed)', async () => {
    const c = LOCK_CASES[0];
    globalThis.fetch = stubFetch([]);
    const built = await buildGeminiExtractionRequest(c.message);
    const parts = buildExtractionRequestParts(
      PRODUCTION_EXTRACTION_VARIANT,
      { publishDate: '2026-08-10', maxEvents: 10, categoryGlossary: renderEventCategoryGlossary() },
      { geminiMaxOutputTokens: 8192 }
    );
    assert.strictEqual(built.request.systemInstruction, parts.systemInstruction);
    assert.deepStrictEqual(built.request.responseSchema, parts.responseSchema);
    assert.strictEqual(built.request.maxOutputTokens, parts.maxOutputTokens);
    const explicit = await buildGeminiExtractionRequest(c.message, { variant: PRODUCTION_EXTRACTION_VARIANT });
    assert.deepStrictEqual(explicit.request, built.request);
  });

  await t.test('a candidate and the production arm carry identical contents for the same post; only the three variant fields differ', async () => {
    const c = LOCK_CASES[5]; // cover + two slides, blur on
    globalThis.fetch = stubFetch([]);
    setDetectAndBlurFacesSeam((async (buffer: Buffer) => ({ buffer: fakeBlurredBytes(buffer), faceCount: 1 })) as never);
    const production = await buildGeminiExtractionRequest(c.message, c.options);
    const candidate = await buildGeminiExtractionRequest(c.message, { ...c.options, variant: makeCandidate() });
    assert.deepStrictEqual(candidate.request.contents, production.request.contents);
    assert.strictEqual(candidate.request.responseMimeType, production.request.responseMimeType);
    assert.notStrictEqual(candidate.request.systemInstruction, production.request.systemInstruction);
    assert.ok(String(candidate.request.systemInstruction).endsWith('\nCANDIDATE LINE'));
    assert.ok('candidateNote' in (candidate.request.responseSchema as { properties: object }).properties);
    assert.ok(!('candidateNote' in (production.request.responseSchema as { properties: object }).properties));
    assert.strictEqual(candidate.request.maxOutputTokens, 1234);
    assert.notStrictEqual(production.request.maxOutputTokens, 1234);
    // everything else the result reports is the same too
    assert.strictEqual(candidate.aiImageInput, production.aiImageInput);
    assert.strictEqual(candidate.imagesSent, production.imagesSent);
    assert.strictEqual(candidate.totalFaceDetectionCount, production.totalFaceDetectionCount);
  });
});
