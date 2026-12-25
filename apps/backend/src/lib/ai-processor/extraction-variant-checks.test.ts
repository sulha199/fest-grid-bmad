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

  // Story 11.2 (AC 4, FIND-261130-24y): enum and type parity at a path, one direction.
  await t.test('negative control: an enum value the model-facing schema declares and the validator lacks is named with its path', () => {
    const variant = candidateWith((s) => s.properties.groupingReason.enum.push('new-reason'));
    const problems = checkExtractionVariant(variant, env);
    assert.strictEqual(problems.length, 1);
    assert.ok(problems[0].includes('enum value(s) at groupingReason') && problems[0].includes('new-reason'), problems[0]);
  });

  await t.test('negative control: a new enum value on a nested array item is caught at its path', () => {
    const variant = candidateWith((s) => s.properties.events.items.properties.types.items.enum.push('NEW_TYPE'));
    const problems = checkExtractionVariant(variant, env);
    assert.strictEqual(problems.length, 1);
    assert.ok(problems[0].includes('events[].types[]') && problems[0].includes('NEW_TYPE'), problems[0]);
  });

  await t.test('the same enum value added to the validator copy as well makes the candidate pass (an added value is a superset)', () => {
    const variant = candidateWith(
      (s) => s.properties.groupingReason.enum.push('new-reason'),
      (s) => s.properties.groupingReason.enum.push('new-reason')
    );
    assert.deepStrictEqual(checkExtractionVariant(variant, env), []);
  });

  await t.test('negative control: a changed type is named; INTEGER against a number validator and a type list that includes the type are fine', () => {
    const changed = candidateWith((s) => (s.properties.groupingReason.type = 'NUMBER'));
    const problems = checkExtractionVariant(changed, env);
    assert.strictEqual(problems.length, 1);
    assert.ok(problems[0].includes('type NUMBER at groupingReason') && problems[0].includes('string'), problems[0]);
    // production's own confidenceScore: NUMBER against a validator number; an INTEGER there is allowed by a number validator
    assert.deepStrictEqual(checkExtractionVariant(candidateWith((s) => (s.properties.events.items.properties.confidenceScore.type = 'INTEGER')), env), []);
    assert.deepStrictEqual(checkExtractionVariant(candidateWith(() => {}, (s) => (s.properties.groupingReason.type = ['string', 'null'])), env), []);
  });

  await t.test('a validator that declares no enum or no type at a path allows anything there (one direction only)', () => {
    assert.deepStrictEqual(
      checkExtractionVariant(
        candidateWith(
          (s) => s.properties.groupingReason.enum.push('new-reason'),
          (s) => {
            delete s.properties.groupingReason.enum;
          }
        ),
        env
      ),
      []
    );
    assert.deepStrictEqual(
      checkExtractionVariant(
        candidateWith(
          (s) => (s.properties.groupingReason.type = 'NUMBER'),
          (s) => {
            delete s.properties.groupingReason.type;
          }
        ),
        env
      ),
      []
    );
  });

  await t.test('a model-facing type name the table does not know is compared in lower case', () => {
    const variant = candidateWith((s) => (s.properties.groupingReason.type = 'string'));
    assert.deepStrictEqual(checkExtractionVariant(variant, env), []);
    const unknown = candidateWith((s) => (s.properties.groupingReason.type = 'WEIRD'));
    assert.strictEqual(checkExtractionVariant(unknown, env).length, 1);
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
    assert.deepStrictEqual(report.production, { enumValues: 75, nodes: 66, serializedChars: 3397 });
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
      `variant candidate-test: schema 78 enum values, 67 nodes, ${report.size.serializedChars} chars (+${report.delta.serializedChars} vs production); size not proven by a live call`
    );
  });

  await t.test('a smaller candidate is not flagged', () => {
    const report = measureExtractionVariantSize(candidateWith((s) => delete s.properties.postTitle));
    assert.strictEqual(report.largerThanProduction, false);
    assert.ok(report.delta.serializedChars < 0);
  });
});
