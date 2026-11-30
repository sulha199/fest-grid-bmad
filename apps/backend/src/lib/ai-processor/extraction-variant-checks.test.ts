import test from 'node:test';
import * as assert from 'node:assert';
import { checkExtractionVariant, formatExtractionVariantSizeReport, measureExtractionVariantSize } from './extraction-variant-checks.js';
import type { ExtractionVariant } from './extraction-variant.js';
import { PRODUCTION_EXTRACTION_VARIANT } from './production-extraction-variant.js';
import { makeCandidate } from './extraction-variant.test-support.js';

const env = { maxExtractedEventsPerPost: 10 };
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A candidate whose model-facing schema is changed by `mutate`, validated by a copy of production's AJV schema changed by `mutateValidator`. */
function candidateWith(
  mutate: (schema: { properties: Record<string, any> }) => void,
  mutateValidator: (schema: { properties: Record<string, any> }) => void = () => {}
): ExtractionVariant {
  const validationSchema = clone(PRODUCTION_EXTRACTION_VARIANT.validationSchema) as { properties: Record<string, any> };
  mutateValidator(validationSchema);
  return {
    ...makeCandidate(),
    maxOutputTokens: undefined,
    buildResponseSchema: () => {
      // deep copy: the per-event object is a shared module-level constant of the production module, never mutate it
      const schema = clone(PRODUCTION_EXTRACTION_VARIANT.buildResponseSchema()) as { properties: Record<string, any> };
      mutate(schema);
      return schema;
    },
    validationSchema: validationSchema as never
  };
}

test('checkExtractionVariant (Story 11.1, AC 5)', async (t) => {
  await t.test('production passes both checks', () => {
    assert.deepStrictEqual(checkExtractionVariant(PRODUCTION_EXTRACTION_VARIANT, env), []);
  });

  await t.test('negative control: a root property missing from the validator is named with its path', () => {
    const variant = candidateWith((s) => (s.properties.newRootField = { type: 'STRING' }));
    const problems = checkExtractionVariant(variant, env);
    assert.strictEqual(problems.length, 1);
    assert.ok(problems[0].includes('candidate-test') && problems[0].includes('newRootField'));
  });

  await t.test('negative control: a nested property missing from the validator is named with its path', () => {
    const variant = candidateWith((s) => (s.properties.events.items.properties.schedules.items.properties.roomName = { type: 'STRING' }));
    const problems = checkExtractionVariant(variant, env);
    assert.strictEqual(problems.length, 1);
    assert.ok(problems[0].includes('candidate-test') && problems[0].includes('events[].schedules[].roomName'), problems[0]);
  });

  await t.test('an extended validator copy makes the same candidate pass (never a mutation of the production schema)', () => {
    const variant = candidateWith(
      (s) => (s.properties.newRootField = { type: 'STRING' }),
      (s) => (s.properties.newRootField = { type: 'string', nullable: true })
    );
    assert.deepStrictEqual(checkExtractionVariant(variant, env), []);
    assert.ok(!('newRootField' in (PRODUCTION_EXTRACTION_VARIANT.validationSchema as { properties: object }).properties));
  });

  await t.test('the validator declaring more than the model-facing schema is fine (one direction only)', () => {
    assert.deepStrictEqual(checkExtractionVariant(candidateWith(() => {}), env), []);
  });

  await t.test('negative control: the publish-date line before the glossary produces one problem naming the variant', () => {
    const variant: ExtractionVariant = {
      ...PRODUCTION_EXTRACTION_VARIANT,
      id: 'date-first',
      buildSystemInstruction: (context) => `The social media post was published on ${context.publishDate}.\n${context.categoryGlossary}\nrest`
    };
    const problems = checkExtractionVariant(variant, env);
    assert.strictEqual(problems.length, 1);
    assert.ok(problems[0].includes('date-first') && problems[0].includes('AD-44 Rule 4'));
  });

  await t.test('a variant that never renders the glossary is a problem too', () => {
    const variant: ExtractionVariant = {
      ...PRODUCTION_EXTRACTION_VARIANT,
      id: 'no-glossary',
      buildSystemInstruction: (context) => `published on ${context.publishDate}`
    };
    const problems = checkExtractionVariant(variant, env);
    assert.strictEqual(problems.length, 1);
    assert.ok(problems[0].includes('no-glossary'));
  });
});

test('measureExtractionVariantSize (Story 11.1, AC 6)', async (t) => {
  await t.test('the production figure is pinned: a lock that changes only on purpose, not a limit', () => {
    const report = measureExtractionVariantSize(PRODUCTION_EXTRACTION_VARIANT);
    assert.deepStrictEqual(report.production, { enumValues: 52, nodes: 51, serializedChars: 2595 });
    assert.deepStrictEqual(report.size, report.production);
    assert.deepStrictEqual(report.delta, { enumValues: 0, nodes: 0, serializedChars: 0 });
    assert.strictEqual(report.largerThanProduction, false);
  });

  await t.test('a larger candidate is flagged, never refused, and the line says the size is not proven by a live call', () => {
    const variant = candidateWith((s) => (s.properties.padding = { type: 'STRING', enum: ['A', 'B', 'C'] }));
    const report = measureExtractionVariantSize(variant);
    assert.strictEqual(report.largerThanProduction, true);
    assert.strictEqual(report.delta.enumValues, 3);
    assert.strictEqual(report.delta.nodes, 1);
    assert.ok(report.delta.serializedChars > 0);
    const line = formatExtractionVariantSizeReport(report);
    assert.strictEqual(
      line,
      `variant candidate-test: schema 55 enum values, 52 nodes, ${report.size.serializedChars} chars (+${report.delta.serializedChars} vs production); size not proven by a live call`
    );
  });

  await t.test('a smaller candidate is not flagged', () => {
    const report = measureExtractionVariantSize(candidateWith((s) => delete s.properties.postTitle));
    assert.strictEqual(report.largerThanProduction, false);
    assert.ok(report.delta.serializedChars < 0);
  });
});
